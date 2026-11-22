#!/usr/bin/env perl
#
# Prepares an Oracle ZFS appliance for the collector: creates the STOR2RRD_* analytics worksheets,
# creates the datasets the collector reads, attaches them to their worksheets and activates them.
#
#     ZFS_PASSWORD=secret perl oraclezfs-setup.pl --check --user xormon --host 10.0.0.1
#
# Options:
#   --host <ip>      node address, repeat for the second cluster node (port 215 is appended)
#   --user <name>    REST API user
#   --password <pw>  REST API password; prefer the ZFS_PASSWORD env var, it stays out of `ps`
#   --check          only report which worksheets and datasets are present, change nothing;
#                    exits 1 when anything the collector needs is missing
#   --refresh        delete the STOR2RRD_* worksheets first, then recreate them; cleans worksheets that
#                    older collectors polluted with uuid entries (the appliance BUI fails to open those).
#                    Only the worksheets go, the datasets and their collected data stay
#   --dry-run        only report what would be created or deleted, change nothing on the appliance
#   --timeout <s>    per-request timeout in seconds, default 30
#   --debug          timestamped progress output

use strict;
use warnings;
use Getopt::Long;
use LWP::UserAgent();
use HTTP::Request;
use IO::Socket::INET;
use JSON qw(encode_json decode_json);

my %stor = (
  "STOR2RRD_node" => [
    "cpu.utilization",       "cpu.utilization[cpu]", "nic.kilobytes",
    "nic.kilobytes[device]", "nic.kilobytes[direction]"
  ],

  "STOR2RRD_iscsi" => [
    "iscsi.ops",            "iscsi.ops[op]",      "iscsi.ops[lun]",         "iscsi.ops[initiator]",
    "iscsi.bytes",          "iscsi.bytes[lun]",   "iscsi.bytes[initiator]", "iscsi.avglatency",
    "iscsi.avglatency[op]", "iscsi.ops[latency]"
  ],

  "STOR2RRD_fc" => [
    "fc.ops",        "fc.ops[op]",          "fc.ops[lun]",   "fc.ops[initiator]", "fc.bytes",
    "fc.bytes[lun]", "fc.bytes[initiator]", "fc.avglatency", "fc.avglatency[op]", "fc.ops[latency]"
  ],

  "STOR2RRD_nfs" => [
    "nfs3.bytes",   "nfs3.bytes[op]",   "nfs3.bytes[share]",
    "nfs4-1.bytes", "nfs4-1.bytes[op]", "nfs4-1.bytes[share]",
    "nfs4.bytes", "nfs4.bytes[op]", "nfs4.bytes[share]", "nfs4.ops[project]"
  ],

  "STOR2RRD_smb" => [
    "smb2.bytes", "smb2.bytes[op]", "smb2.bytes[share]",
    "smb3.bytes", "smb3.bytes[op]", "smb3.bytes[share]"
  ],

  "STOR2RRD_disk" => [ "io.ops", "io.ops[op]", "io.ops[disk]", "io.bytes", "io.bytes[op]", "io.bytes[disk]" ],

  "STOR2RRD_arc" => [
    "arc.size",    "arc.size[component]", "arc.hitratio", "arc.accesses[hit/miss]",
    "arc.l2_size", "arc.l2_accesses[hit/miss]"
  ],
);

my @hosts;
my $username;
my $password = $ENV{ZFS_PASSWORD};
my $check    = 0;
my $refresh  = 0;
my $dry_run  = 0;
my $debug    = 0;
my $timeout  = 30;

GetOptions(
  "host=s"     => \@hosts,
  "user=s"     => \$username,
  "password=s" => \$password,
  "check"      => \$check,
  "refresh"    => \$refresh,
  "dry-run"    => \$dry_run,
  "debug"      => \$debug,
  "timeout=i"  => \$timeout,
) or usage();
usage() if ( !@hosts or !defined $username or !defined $password or ( $check and $refresh ) );

my $ip      = "";
my $version = "";
my $cookie  = "";
my %datasets;
my %worksheet_uuid;
my %deleted_uuid;
my $failed = 0;

foreach my $currentip (@hosts) {
  $ip = "$currentip:215";

  # an unreachable address would otherwise sit in each login attempt for the full request timeout
  if ( !IO::Socket::INET->new( PeerAddr => $ip, Proto => 'tcp', Timeout => 5 ) ) {
    error("Cannot connect to $ip: $@");
    $failed++;
    next;
  }

  # v2.0 first, then v1 for older firmware; "not found" means that API version is absent
  my $api_check = 0;
  foreach my $c_version ( "v2.0", "v1" ) {
    $version = $c_version;
    my $message = lc( login( $username, $password, 1 ) );
    if ( $message ne "not found" ) {
      $api_check = 1;
      last;
    }
  }
  if ( $api_check == 0 ) {
    error("Probably no REST API support. IP: $ip");
    $failed++;
    next;
  }

  $cookie = login( $username, $password );
  if ( !defined $cookie || $cookie eq "" ) {
    error("Cookie is not defined IP: $ip");
    $failed++;
    next;
  }
  info("Logged in to $ip, API $version");

  %worksheet_uuid = ();
  %deleted_uuid   = ();

  if ($refresh) {
    debug("Deleting worksheets");
    if ( !delete_worksheets() ) {
      error("$ip: refresh failed, not recreating worksheets");
      logout();
      $failed++;
      next;
    }
    debug("Worksheets deleted");
  }

  if ($check) {
    my $missing = check_worksheets();
    logout();
    if ($missing) {
      info("$ip: $missing item(s) missing, run without --check to create them");
      $failed++;
    }
    else {
      info("$ip: all worksheets and datasets present");
    }
    next;
  }

  debug("Getting datasets start");
  %datasets = get_datasets();
  debug("Getting datasets end");

  debug("Adding worksheets");
  add_worksheets();
  debug("Worksheets added");

  debug("Adding and activating datasets");
  add_byservices();
  add_therest();
  debug("Datasets added and activated");

  logout();
  info("Setup done for $ip");
}

exit( $failed ? 1 : 0 );

sub usage {
  print STDERR "Usage: ZFS_PASSWORD=<pw> $0 --user <name> --host <ip> [--host <ip2>] [--check | --refresh] [--dry-run] [--timeout <s>] [--debug]\n";
  exit 2;
}

# deletes every worksheet named like one of ours (duplicates included), returns 0 when any delete failed #
sub delete_worksheets {
  my $url  = "https://$ip/api/analytics/$version/worksheets";
  my $data = get_data($url);
  if ( $data eq "" ) { error("Couldnt get worksheets"); return 0; }

  my $ok = 1;
  for my $sheet ( @{ $data->{worksheets} } ) {
    next if ( !exists $stor{ $sheet->{name} } or !$sheet->{uuid} );
    info("Deleting worksheet $sheet->{name} ($sheet->{uuid})");
    if ( delete_data("$url/$sheet->{uuid}") ) {
      $deleted_uuid{ $sheet->{uuid} } = 1;
    }
    else {
      $ok = 0;
    }
  }
  return $ok;
}

# reports each STOR2RRD worksheet and its datasets, returns the number of missing ones
sub check_worksheets {
  my $url  = "https://$ip/api/analytics/$version/worksheets";
  my $data = get_data($url);
  if ( $data eq "" ) { error("Couldnt get worksheets"); return 1; }

  for my $sheet ( @{ $data->{worksheets} } ) {
    $worksheet_uuid{ $sheet->{name} } = $sheet->{uuid} if ( exists $stor{ $sheet->{name} } );
  }

  # the protocol worksheets are only filled while their service is online, see add_byservices
  my %expected = map { ( "STOR2RRD_$_" => 1 ) } ( "node", "disk", "fc", "arc" );
  my $services = get_data("https://$ip/api/service/$version/services");
  if ( $services eq "" ) {
    error("Couldn't get services");
  }
  else {
    for my $service ( @{ $services->{services} } ) {
      next if ( !defined $service->{name} or !exists $stor{"STOR2RRD_$service->{name}"} );
      $expected{"STOR2RRD_$service->{name}"} = 1 if ( $service->{'<status>'} eq "online" );
    }
  }

  my $missing = 0;
  for my $worksheet ( sort keys %stor ) {
    if ( !$expected{$worksheet} ) {
      info( "  $worksheet: " . ( $worksheet_uuid{$worksheet} ? "present" : "missing" ) . ", service not online, not needed" );
      next;
    }
    if ( !$worksheet_uuid{$worksheet} ) {
      info("  $worksheet: MISSING");
      $missing++;
      next;
    }

    my $ds = get_data("https://$ip/api/analytics/$version/worksheets/$worksheet_uuid{$worksheet}/datasets");
    if ( $ds eq "" ) { error("Couldnt get worksheet datasets"); $missing++; next; }
    my %attached = map { ( $_->{name} => 1 ) } @{ $ds->{datasets} // [] };

    my %seen;
    my @absent = grep { !$attached{$_} } grep { !$seen{$_}++ } @{ $stor{$worksheet} };
    if (@absent) {
      info( "  $worksheet: present, missing datasets: " . join( ", ", @absent ) );
      $missing += scalar(@absent);
    }
    else {
      info("  $worksheet: present, all " . scalar( keys %seen ) . " datasets attached");
    }
  }
  return $missing;
}

sub add_byservices {
  my $url  = "https://$ip/api/service/$version/services";
  my $data = get_data($url);

  if ( $data eq "" ) {
    error("Couldn't get services");
    return;
  }

  my @arr = @{ $data->{services} };
  for my $i ( 0 .. $#arr ) {
    next if ( !defined $arr[$i]->{name} );
    if ( $arr[$i]->{name} eq "iscsi"
      or $arr[$i]->{name} eq "nfs"
      or $arr[$i]->{name} eq "smb" )
    {
      if ( $arr[$i]->{'<status>'} eq "online" ) {
        add_statistic( $arr[$i]->{name} );
      }
      else {
        info("Service $arr[$i]->{name} is not online, skipping its datasets");
      }
    }
  }
}

sub add_therest {
  my @arr = ( "node", "disk", "fc", "arc" );
  foreach my $stat (@arr) {
    add_statistic($stat);
  }
}

sub get_datasets {
  my $url  = "https://$ip/api/analytics/$version/datasets";
  my $data = get_data($url);
  my %ds;
  if ( $data eq "" ) { error("Couldnt get datasets"); return; }

  my @arr = @{ $data->{datasets} };
  for my $i ( 0 .. $#arr ) {
    $ds{ $arr[$i]->{name} } = {};
  }
  return %ds;
}

sub add_statistic {
  my $url       = "https://$ip/api/analytics/$version/datasets";
  my $foo       = shift;
  my $worksheet = "STOR2RRD_" . "$foo";
  my @arr       = @{ $stor{$worksheet} };
  my $uuid      = $worksheet_uuid{$worksheet};

  if ( !defined $uuid ) {
    error("No uuid for worksheet $worksheet, skipping its datasets");
    return;
  }

  for my $i ( 0 .. $#arr ) {
    if ( !exists $datasets{ $arr[$i] } ) {
      info("Creating dataset $arr[$i]");
      post_data( $url, { statistic => $arr[$i] } );
      $datasets{ $arr[$i] } = {};
    }
    my $bool = stat_to_worksheet( $arr[$i], $worksheet, $uuid );
    my $purl = "https://$ip/api/analytics/$version/datasets/$arr[$i]/data";
    if ( defined $bool and $bool eq "0" ) {
      info("Activating dataset $arr[$i]");
      put_data($purl);
    }
  }
}

# returns "0" when the stat was just attached to the worksheet, so the caller activates it
sub stat_to_worksheet {
  my $stat      = shift;
  my $worksheet = shift;
  my $uuid      = shift;
  my $foo       = { name => $stat };
  my $url       = "https://$ip/api/analytics/$version/worksheets/$uuid/datasets";
  my $data      = get_data($url);
  my $bool      = "1";

  if ( $data eq "" ) { error("Couldnt get worksheet datasets"); return; }

  if ( !defined $data->{datasets} ) {
    $bool = "0";
    info("Attaching $stat to $worksheet");
    post_data( $url, $foo );
    return $bool;
  }
  my @arr = @{ $data->{datasets} };
  if ( scalar(@arr) < scalar( @{ $stor{$worksheet} } ) ) {
    $bool = "0";
    for my $i ( 0 .. $#arr ) {
      if ( $arr[$i]->{name} eq $stat ) {
        $bool = "1";
        last;
      }
    }
    if ( $bool eq "0" ) {
      info("Attaching $stat to $worksheet");
      post_data( $url, $foo );
    }
  }
  return $bool;
}

sub add_worksheets {
  my $url  = "https://$ip/api/analytics/$version/worksheets";
  my $data = get_data($url);
  if ( $data eq "" ) { error("Couldnt get worksheets"); return; }

  # worksheets --refresh deleted still show up here during a dry run
  my %currentsheets;
  for my $sheet ( @{ $data->{worksheets} } ) {
    next if ( $deleted_uuid{ $sheet->{uuid} // "" } );
    $currentsheets{ $sheet->{name} } = $sheet->{uuid};
  }

  for my $worksheet ( sort keys %stor ) {
    if ( !exists $currentsheets{$worksheet} ) {
      info("Creating worksheet $worksheet");
      post_data( $url, { name => $worksheet } );
    }
  }

  # re-read so the worksheets created above get their uuids
  my $dat = get_data($url);
  if ( $dat eq "" ) { return; }
  for my $sheet ( @{ $dat->{worksheets} } ) {
    next if ( $deleted_uuid{ $sheet->{uuid} // "" } );
    $worksheet_uuid{ $sheet->{name} } = $sheet->{uuid} if ( exists $stor{ $sheet->{name} } );
  }

  # a dry run creates nothing, so give the missing worksheets a placeholder to keep reporting
  if ($dry_run) {
    for my $worksheet ( keys %stor ) {
      $worksheet_uuid{$worksheet} //= "<new:$worksheet>";
    }
  }
}

sub user_agent {
  return LWP::UserAgent->new(
    timeout  => $timeout,
    ssl_opts => {
      SSL_cipher_list => 'DEFAULT:!DH',
      verify_hostname => 0,
      SSL_verify_mode => 0
    }
  );
}

# universal sub that returns json data using session #
sub get_data {
  my $url = shift;

  # a placeholder worksheet from a dry run has no datasets yet
  return {} if ( $dry_run and $url =~ /<new:/ );

  my $req = HTTP::Request->new( GET => $url );
  $req->header( 'Content-Type'   => 'application/json' );
  $req->header( 'Accept'         => 'application/json' );
  $req->header( 'Connection'     => 'keep-alive' );
  $req->header( 'X-Auth-Session' => $cookie );

  my $res = user_agent()->request($req);
  if ( !$res->is_success ) {
    error( "GET $url failed: " . $res->status_line );
    error( $res->content );
    return "";
  }
  return decode_json( $res->content );
}

sub post_data {
  my $url     = shift;
  my $content = shift;
  return "posted" if ($dry_run);

  my $req = HTTP::Request->new( POST => $url );
  $req->header( 'Content-Type'   => 'application/json' );
  $req->header( 'X-Auth-Session' => $cookie );
  $req->content( encode_json($content) );

  my $res = user_agent()->request($req);
  if ( !$res->is_success ) {
    error( "POST $url failed: " . $res->status_line );
    error( $res->content );
    return "";
  }
  return "posted";
}

sub put_data {
  my $url = shift;
  return "put" if ($dry_run);

  my $req = HTTP::Request->new( PUT => $url );
  $req->header( 'Content-Type'   => 'application/json' );
  $req->header( 'X-Auth-Session' => $cookie );

  my $res = user_agent()->request($req);
  if ( !$res->is_success ) {
    error( "PUT $url failed: " . $res->status_line );
    error( $res->content );
    return "";
  }
  return "put";
}

sub delete_data {
  my $url = shift;
  return "deleted" if ($dry_run);

  my $req = HTTP::Request->new( DELETE => $url );
  $req->header( 'Accept'         => 'application/json' );
  $req->header( 'X-Auth-Session' => $cookie );

  my $res = user_agent()->request($req);
  if ( !$res->is_success ) {
    error( "DELETE $url failed: " . $res->status_line );
    error( $res->content );
    return "";
  }
  return "deleted";
}

# logs in with credentials and returns session if successful #
sub login {
  my $username = shift;
  my $password = shift;
  my $check    = shift;
  my $url      = "https://$ip/api/access/$version";

  my $req = HTTP::Request->new( POST => $url );
  $req->header( 'Content-Type' => 'application/json' );
  $req->header( 'Accept'       => 'application/json' );
  $req->header( 'Connection'   => 'keep-alive' );
  # env/argv credentials are already raw bytes; encoding them again would double-encode non-ASCII
  $req->authorization_basic( $username, $password );
  my $res = user_agent()->request($req);

  if ( !$res->is_success ) {
    return $res->message if ($check);
    error("Login to API failed");
    error( $res->content );
    return "";
  }
  return $res->headers->{"x-auth-session"};
}

# logs out and closes session access #
sub logout {
  my $url = "https://$ip/api/access/$version";
  my $req = HTTP::Request->new( DELETE => $url );
  $req->header( 'Content-Type'   => 'application/json' );
  $req->header( 'Accept'         => 'application/json' );
  $req->header( 'Connection'     => 'keep-alive' );
  $req->header( 'X-Auth-Session' => $cookie );

  my $res = user_agent()->request($req);
  error("Logout from API failed") if ( !$res->is_success );
}

sub timestamp {
  my ( $sec, $min, $hour, $mday, $mon, $year ) = gmtime( time() );
  return sprintf( "%04d-%02d-%02dT%02d:%02d:%02dZ", $year + 1900, $mon + 1, $mday, $hour, $min, $sec );
}

sub info {
  my $msg = shift;
  print( ( $dry_run ? "[dry-run] " : "" ) . "$msg\n" );
}

sub debug {
  my $msg = shift;
  print( timestamp() . " $msg\n" ) if ($debug);
}

sub error {
  my $msg = shift;
  print STDERR "ERROR: $msg\n";
}
