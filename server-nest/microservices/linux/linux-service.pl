# vim: set autoindent tabstop=2 shiftwidth=2 expandtab softtabstop=2 :
use LWP;
use JSON;
use strict;
use warnings;
use Data::Dumper;
use FindBin;
use lib "$FindBin::Bin/";    # use lib in this folder
use lib "../../../perl-modules";
use Xormon;
use Digest::MD5 qw(md5 md5_hex);
use File::Copy;
use Date::Parse;
use Storable;
use CPAN::Version;

use Time::HiRes qw( gettimeofday );

# store \%table, 'file';
# $hashref = retrieve('file');

$SIG{CHLD} = 'IGNORE';

use IO::Socket qw(AF_INET AF_UNIX SOCK_STREAM SHUT_WR);
use IO::Socket::SSL;
use List::Util qw(min);
use Socket qw(MSG_PEEK MSG_WAITALL);

# Optional PROXY protocol v2 signature.
my $PROXY_V2_SIG = "\x0D\x0A\x0D\x0A\x00\x0D\x0A\x51\x55\x49\x54\x0A";

# try_read_proxy_v2 peeks for a PROXY v2 signature on $client. If present,
# the full header is consumed and the carried client IP is returned.
# Returns undef if there is no header, so the caller falls back to
# $client->peerhost().
sub try_read_proxy_v2 {
  my ($client) = @_;
  # MSG_PEEK|MSG_WAITALL: block until 12 bytes are buffered, then return them
  # without consuming. If the signature doesn't match, the bytes are left
  # untouched for the normal protocol read to pick up.
  my $peek = "";
  my $ok = eval { $client->recv($peek, 12, MSG_PEEK | MSG_WAITALL) };
  return undef unless defined $ok;
  return undef if length($peek) < 12 || $peek ne $PROXY_V2_SIG;

  # Signature confirmed — consume the full 16-byte fixed part. MSG_WAITALL
  # so we don't have to loop on short reads.
  my $head = "";
  my $r = $client->recv($head, 16, MSG_WAITALL);
  return undef unless defined $r && length($head) == 16;
  my ($ver_cmd, $fam, $addr_len) = unpack("x12 C C n", $head);

  my $addr = "";
  if ($addr_len > 0) {
    $r = $client->recv($addr, $addr_len, MSG_WAITALL);
    return undef unless defined $r && length($addr) == $addr_len;
  }

  # LOCAL command -> use real socket peer.
  return undef if (($ver_cmd & 0x0F) == 0x00);

  if ($fam == 0x11 && length($addr) >= 12) {           # TCPv4
    return join(".", unpack("C4", substr($addr, 0, 4)));
  } elsif ($fam == 0x21 && length($addr) >= 36) {      # TCPv6
    my @parts = unpack("n8", substr($addr, 0, 16));
    return sprintf("%x:%x:%x:%x:%x:%x:%x:%x", @parts);
  }
  return undef;
}

my $pwd = `pwd`;
chomp $pwd;

# print "PWD = $pwd\n";
#my $TMPDIR = "$pwd/../../logs";

my $TMPDIR = join('/', (split(m[/],$pwd))[0..(split(m[/],$pwd)-3)])."/logs";
my $log_dir = $TMPDIR;
# print "35 \$TMPDIR $TMPDIR\n";
my $inputdir = "$TMPDIR"."/linux";
if ( !-d $TMPDIR ) { mkdir $TMPDIR || die "Cant create dir $TMPDIR: $@"; }
$TMPDIR = "$TMPDIR/linux";
if ( !-d $TMPDIR ) { mkdir $TMPDIR || die "Cant create dir $TMPDIR: $@"; }
$TMPDIR = "$TMPDIR/tmp";
if ( !-d $TMPDIR ) { mkdir $TMPDIR || die "Cant create dir $TMPDIR: $@"; }

my $linux_arch_conf        = "$TMPDIR/LINUX_ARCH_CONF";    # is global

# (-f "$TMPDIR/print_linux_perf_data") # prints perf data to log
# (-f "$TMPDIR/print_as400_perf_data") # prints incoming & perf data to log
# (-f "$TMPDIR/print_linux_conf_data") # prints conf data to log
# (-f "$TMPDIR/print_solaris_data") # prints all to log

my $print_as400_perf_data;
my $print_solaris_data;
my $cpu_not_number_data_0 = 0;

# microservice port
my $port     = defined $ENV{"PORT"} ? $ENV{"PORT"} + 0 : 8163;
my $xormon   = Xormon->new( "127.0.0.1", "", 'linux', "", "", 0 );
my $vars     = $xormon->getMicroserviceVariables("linux");
my $varsHash = ();
if ( defined $vars->{"microserviceVariables"} ) {
  for my $value ( @{ $vars->{"microserviceVariables"} } ) {
    $varsHash->{ $value->{"key"} } = $value->{"value"};
  }
}

if ( defined $varsHash->{"PORT"} ) {
  $port = $varsHash->{"PORT"} + 0;
}

my $forkLimit = 100;
if ( defined $varsHash->{"FORK_LIMIT"} ) {
  $forkLimit = $varsHash->{"FORK_LIMIT"} + 0;
}

if ( Xormon::isPortOpen($port) == 0 ) {
  Xormon::log("The port [$port] is in use by another process. Is the lpar2rrd daemon running? Docs: https://xormon.com/port_conflict.php");
  exit(1);
}

my $server = IO::Socket->new(
  Domain    => AF_INET,
  Type      => SOCK_STREAM,
  Proto     => 'tcp',
  LocalHost => Xormon::getServiceHost(),
  LocalPort => $port,
  ReusePort => 1,
  Listen    => 10000,
) || die "Can't open socket: $@";
Xormon::log("Service listening on port $port");
Xormon::log("Fork limit: $forkLimit");

my $client;

my $xormon_address = "127.0.0.1";
my $xormon_token   = defined $ENV{"XORMON_TOKEN"} && $ENV{"XORMON_TOKEN"} ne ""
  ? $ENV{"XORMON_TOKEN"}
  : undef;
my $address;

### definitions

my $minutes                     = 5;      # every XX minutes send architecture to DB
my $windows_data_dir_name       = "";     # if ! empty call windows routine
my $max_data_delay              = 302;    # max delay for agent perf data, a little more than 5 mins
my $timeout                     = 300;
my $transfer_rows_lim_per_alert = 1440;
my $mapping                     = "";
my $first_mapping               = 1;      #call mapping only once in session
my $first_power_check           = 1;      #call uuid check only once in power session
my $nmon_lines                  = 0;
my $nohmc_No_mapping_log        = 1; # print info only once

### global variables
my %perf = ();
my %conf;
my @architecture     = ();
my %linux_arch       = ();                # this is only one
my %job_arch_list    = ();
my @architecture_job = ();
my %lan_arch_list    = ();
my @architecture_lan = ();
my %san_arch_list    = ();
my @architecture_sea = ();
my %sea_arch_list    = ();
my @architecture_san = ();
my %fs_arch_list     = ();
my @architecture_fs  = ();
my %nfs_io_arch_list = ();
my %pgs_dev_arch_list = ();
my @architecture_pgs  = ();
my @architecture_nfs_io     = ();
my @architecture_zfs        = ();
my @architecture_zfs_pool   = ();
my @architecture_zfs_volume = ();
my @architecture_zfs_disk   = ();


my %counter_data;

#my %san_power_arch_list = ();
my @architecture_san_power = ();
my %wlm_arch_list          = ();
my @architecture_wlm       = ();

my $read_rec          = 0;                                 # for debug
my $last_but_one_line = "";

my $uuid = "";
my $client_label = "";
my $general_type = "";
my $last_agent_counter_data_file;
my $linux_queue_cpu_not_number = 0; # only 1st occur is logged
my %new_agent_ids = ();
my $blocked_by_new_agent = 0;

# check if we can use Compress
my $using_compress = 0;
eval {
  require Compress::Zlib;
};
if ($@) {
  Xormon::error("Compress::Zlib module not found, ignoring it and work line by line");
}
else {
  Xormon::log("Compress::Zlib module OK");
  import Compress::Zlib;
  $using_compress = 1;
}

# waiting for a new client connection
while ( $client = $server->accept() ) {

  my $agent = 0;
  my $data  = "";

  # If the connection arrived via the router it carries a PROXY v2 header
  # with the original agent IP. Direct connections fall through to peerhost.
  # Bounded by a short alarm so a silent peer can't hang accept().
  my $proxy_ip;
  eval {
    local $SIG{ALRM} = sub { die "proxy peek timeout\n" };
    alarm(5);
    $proxy_ip = try_read_proxy_v2($client);
    alarm(0);
  };
  alarm(0);
  my $client_address = defined $proxy_ip ? $proxy_ip : $client->peerhost();
  my $client_port    = $client->peerport();
  my @ps             = "";
  my $pscmd          = `which ps`;
  chomp $pscmd;
  my $target = readlink($pscmd);
  if ( $target && $target =~ "busybox" ) {
    @ps = `ps w`;

    #@ps = `ps w 2>>$error_log`;
  }
  else {
    @ps = `ps -ef`;

    #@ps = `ps -ef 2>>$error_log`;
  }

  # flush after every write
  $| = $client;

  # use alert here to be sure it does not hang due to 1 hanging connection
  eval {
    my $act_time = localtime();
    local $SIG{ALRM} = sub { die "$act_time: died in SIG ALRM: after : $timeout seconds - client: $client_address ($client_port)"; };
    alarm($timeout);

    # Xormon::log("before client->recv $client_address:$client_port ".localtime());
    # $client->recv($data, 2048);
    chomp( $data = <$client> );

    # warn "Start of communication: $data";

    alarm(0);
  };
  alarm(0);

  chomp($@);
  if ($@) {
    if ( $@ =~ m/died in SIG ALRM/ ) {
      Xormon::log( "Client connection timed out after : $timeout seconds - client: $client_address ($client_port) " . __FILE__ . ":" . __LINE__ );
      Xormon::error( "Client connection timed out after : $timeout seconds - client: $client_address ($client_port) " . __FILE__ . ":" . __LINE__ );
    }
    else {
      Xormon::log("timeout result - client: $client_address ($client_port) $@");
      Xormon::error("timeout result - client: $client_address ($client_port) $@");
    }
    next;
  }
  my $decoded = eval { decode_json($data) };
  if ( $@ || ref($decoded) ne "HASH" ) {
    $agent = 1;
  }
  else {
    # token from xormon server
    # only override the seeded token when one was actually sent, otherwise a
    # payload without a jwt key would clobber the environment token
    $xormon_address = $client->peerhost();
    $xormon_token   = $decoded->{jwt} if defined $decoded->{jwt};
    Xormon::log("Server data updated");

    #if (defined $decoded->{task} && $decoded->{task} eq "metrics") {
    #    my $xormon = Xormon->new("$xormon_address:3000", $xormon_token, 'linux');
    #    &metrics_def($xormon);
    #}

    print $client "Server data updated";
    $client->close();
  }
  if ( $agent == 1 ) {
    if ( process_limits( $0, $forkLimit, \@ps ) == 1 ) {
      Xormon::log("Exiting as more than $forkLimit forks is already running");
      $agent = 0;
      $client->autoflush(1);
    }
  }
  if ( $agent == 1 ) {

    my $pid;
    unless ( defined( $pid = fork() ) ) {
      Xormon::error("Wait for fork");
      sleep 5;
    }

    if ( $pid == 0 ) {
      if ( process_limits( $0, $forkLimit, \@ps ) == 1 ) {
        Xormon::log("Exiting as more than $forkLimit forks is running");
        exit();
      }

      # flush after every write
      $| = 1;

      chomp $data;

      my $perf_line;

      if ( $data eq 'STARTTLS' ) {
        print $client "OK\n";

        # SSL upgrade client (in new process/thread)
        IO::Socket::SSL->start_SSL(
          $client,
          SSL_server         => 1,
          SSL_cert_file      => "$ENV{APP_CERT}",
          SSL_key_file       => "$ENV{APP_KEY}",
          SSL_startHandshake => 0,
          )
          or do {
          Xormon::error("failed to ssl handshake: $SSL_ERROR!");
          return 1;
          };
        $client->accept_SSL() or do {
          Xormon::error("failed SSL handshake: $SSL_ERROR\n");
          return 1;
        };
        chomp( $data = <$client> );
      }

      # sometimes there are two lines like:  Argument "4.1\nLinux:vm-jindra:FF884D5..." isn't numeric in numeric ge (>=)
      # this is always the case, otherwise some err like small buffer or so, but not AS400
      #( $data, my $perf_line ) = split "\n", $data;
      #chomp $data;
      $data = substr( $data, 0, 3 );
      my $actprogsize = -s "$pwd/linux-service.pl";

      if ( isdigit($data) == 0 ) {
        $data =~ s/([^A-Za-z0-9\+-_])/sprintf("%%%02X",ord($1))/seg;    # to make it readable in logs
        Xormon::log("Connection from $client_address:$client_port exit for bad data ,$data,");
        Xormon::error("Connection from $client_address:$client_port exit for bad data ,$data,");
        $client->close();
        exit();
      }
      if ( $data < 2 ) {
        Xormon::log("Connection from $client_address:$client_port exit for unknown protocol ,$data,");
        Xormon::error("Connection from $client_address:$client_port exit for unknown protocol ,$data,");
        $client->close();
        exit();
      }
      if ( $data > 5 && $data < 6 ) {    # AS400 (5.0)
                                         # Xormon::log("Connection from $client_address:$client_port exit for not supported protocol (AS400) ,$data,");
                                         # Xormon::error("Connection from $client_address:$client_port exit for not supported protocol (AS400) ,$data,");
        Xormon::log("Connection from $client_address:$client_port  protocol (AS400) ,$data, ($actprogsize)");
        $print_as400_perf_data = -f "$TMPDIR/print_as400_perf_data";
        $general_type = "as400";

        # Xormon::error("Connection from $client_address:$client_port protocol (AS400) ,$data,");
        my $prot_version = $data;
        chomp($prot_version);
        $prot_version = substr( $prot_version, 0, 3 );
        print $client "$prot_version\n";    # return the protocol
        #Xormon::log("Return protocol: $client_address:$client_port protocol:$prot_version,");

        #if ($client_address eq "10.22.33.105") {
        # $client->shutdown(SHUT_WR);
        # exit();
        #}
      }

      #my $actprogsize = -s "$pwd/linux-service.pl";

      # $client_address / $client_port were captured at accept() above
      # (PROXY-aware) and inherited through fork — don't refetch peerhost
      # here or we'd lose the original peer.
      $address = $client_address;
      Xormon::log("Connection from $client_address:$client_port protocol:$data, ($actprogsize)");

      if( !defined $xormon_token && defined $varsHash->{"token"} ) {
        $xormon_token = $varsHash->{"token"};
      }

      if ( !defined $xormon_token ) {
        Xormon::error("No token is specified");
        $client->close();
        exit();
      }
      if ( $data eq "" ) {
        Xormon::log("Connection from $client_address:$client_port empty PROTOCOL->exit");
        Xormon::error("Connection from $client_address:$client_port empty PROTOCOL->exit");
        $client->close();
        exit();
      }

      # if you want to stop one client
      #if ($client_address eq "10.22.33.105") {
        #$client->shutdown(SHUT_WR);
        #exit();
      #}

      if (! defined $xormon_address) {
        Xormon::error("Undefined \$xormon_address ->exit");
        $client->close();
        exit();
      }
      my $xormon = Xormon->new( "$xormon_address", $xormon_token, 'linux' );

      if ( $data >= 6 ) {    # WIN agent (6.3)
        print $client "$data\n";    # return the protocol
        # Xormon::log("Return protocol: $client_address:$client_port protocol:$data,");
      }
      if ( defined $perf_line and $perf_line ne "" ) {
        Xormon::log( "ATT imm line : $client_address:$client_port protocol:$data," . substr( $perf_line, 0, 90 ) . "," . substr( $perf_line, -10 ) . "," );
        my $saved = &process_line( $xormon, $perf_line, $client_address );
        if ( defined $saved ) {
          print $client "$saved\n";
          Xormon::log("\$saved ,$saved,");
        }
        else {
          Xormon::log("\$saved is not defined");
        }
      }
      # else {
      #  Xormon::log("EMPTY line : $client_address:$client_port protocol:$data,");
      #}

      %new_agent_ids = fetch_new_agent_ids();
      $blocked_by_new_agent = 0;

      # use alert here to be sure it does not hang
      eval {
        my $act_time     = localtime();
        my $timeout_glob = $timeout;
        local $SIG{ALRM} = sub { die "$act_time: died in SIG ALRM: after : $timeout_glob seconds - client: $client_address ($client_port)"; };
        alarm($timeout);

        # my $read_rec = 0;
        $read_rec = 0;

        while (<$client>) {
          last if $blocked_by_new_agent;
          if ( $read_rec > $transfer_rows_lim_per_alert ) {
            Xormon::log("while->last: $read_rec > $transfer_rows_lim_per_alert client: $client_address ($client_port)");
            Xormon::error("while->last: $read_rec > $transfer_rows_lim_per_alert client: $client_address ($client_port)");
            last;

            # set new alarm for comming data to let proccess even big amount of stored data on the client
            $read_rec = 0;
            alarm($timeout);
            $timeout_glob = $timeout_glob + $timeout;
          }
          #my ($seconds, $microseconds) = gettimeofday;
          #print "- - -  396 $seconds, $microseconds\n";

          my $saved = &process_line( $xormon, $_, $client_address, $data );    #data is a protocol
          #($seconds, $microseconds) = gettimeofday;
          #print "- - -  401 $seconds, $microseconds\n";

          if ( defined $saved ) {
            print $client "$saved\n";
          }
          $read_rec++;
          $last_but_one_line = $_;
        }

        alarm(0);
      };
      alarm(0);

      chomp($@);
      if ($@) {
        if ( $@ =~ m/died in SIG ALRM/ ) {
          Xormon::log( "Client connection timed out after : $timeout seconds - client: $client_address ($client_port) " . __FILE__ . ":" . __LINE__ );
          Xormon::error( "Client connection timed out after : $timeout seconds - client: $client_address ($client_port) " . __FILE__ . ":" . __LINE__ );
        }
        else {
          Xormon::log("timeout result - client: $client_address ($client_port) $@");
          Xormon::error("timeout result - client: $client_address ($client_port) $@");
        }
      }

      $client->close();

      if ( $nmon_lines > 0 ) {
        Xormon::log("NMON connection finished & $nmon_lines NMON lines left out.");
        exit();
      }

      # exit() if ($type eq "???" ); # $type is not known

      # possible windows data
      if ($windows_data_dir_name) {
        # Xormon::log("WIN new data in $windows_data_dir_name");
        #$ENV{INPUTDIR}           = "$pwd/../../logs/linux";
        $ENV{INPUTDIR}           = "$inputdir";
        $ENV{WIN_DATA}           = $windows_data_dir_name;
        $ENV{WIN_CLIENT_ADDRESS} = $client_address;
        require "$pwd/bin/hyp2rrd.pl";

        #eval "hyp2rrd.pl";
        hyp2rrd_main($xormon,$windows_data_dir_name);
        if ($@) {
          my $ret = $@;
          chomp($ret);
          Xormon::log("hyp2rrd failed when called: $ret ");
        }
        exit();
      }
      if ($general_type eq "as400") {
        print "425 ------ saving AS400 $client_address:$client_port\n";
        #save architecture
        my %dupl = ();
        if (@architecture) {

          # print Dumper ("430",@architecture);
          # remove duplicate arch items
          my $total          = scalar @architecture;
          my @d_architecture = ();
          %dupl = ();
          my $dupl_count = 0;
          foreach (@architecture) {
            if ( !exists $dupl{ $_->{item_id} } ) {
              push( @d_architecture, $_ );
              $dupl{ $_->{item_id} } = 1;
            }
            else {
              $dupl_count++;
              # print Dumper $_; # if you want to see duplicated items
            }
          }
          Xormon::log("446:Removed $dupl_count arch duplicated items from total $total for $client_address:$client_port") if $dupl_count > 0;
          print Dumper ("449",@d_architecture) if ($print_as400_perf_data);

          my $rc = $xormon->saveArchitectureAgent( \@d_architecture );

          # status code
          if ( $rc eq "401" ) {
            Xormon::error("line 452: Unauthorized (401) $client_address:$client_port");

          }
          elsif ( $rc ne "201" ) {
            Xormon::error("line 457 Error from $client_address:$client_port \$rc $rc");
            # print Dumper ( "458", \@d_architecture );

          }
          else {
             print "463 seems to be ok \$rc $rc $client_address:$client_port\n";
          }
        }
        #save configuration
        if (%conf) {

          print Dumper ("2475",\%conf) if ($print_as400_perf_data);
          my $rc = $xormon->saveConfJSON( \%conf );

          # status code
          if ( $rc eq "401" ) {
            Xormon::error("2523 Unauthorized $client_address:$client_port");

          }
          elsif ( $rc ne "201" ) {
            Xormon::error("Error 2526 from $client_address:$client_port \$rc $rc");
            print Dumper ( "2527", \%conf );

          }
          else {
             print "483 seems to be ok \$rc $rc $client_address:$client_port\n";
          }
        }

        # send data to backend
        if (%perf) {

          print Dumper ("493",\%perf) if ($print_as400_perf_data);
          my $rc = $xormon->saveJSON2( \%perf );

          # status code
          if ( $rc eq "401" ) {
            Xormon::error("498 Unauthorized $client_address:$client_port");

          }
          elsif ( $rc ne "201" ) {
            Xormon::error("Error 502 from $client_address:$client_port \$rc $rc");
            print Dumper ( "502", \%perf );

          }
          else {
            print "504 seems to be ok \$rc $rc $client_address:$client_port\n";
            if (%counter_data) {
              if ( Storable::store \%counter_data, "$last_agent_counter_data_file" ) {

                # print "511 data stored to $last_agent_counter_data_file\n";
              }
              else {
                print "514 data NOT stored to $last_agent_counter_data_file $client_address:$client_port\n";
              }
            }
            print Dumper ("----print_as400_perf_data----",\%perf) if ($print_as400_perf_data);
          }
        }
        exit();
      }

      if ( $general_type =~ /Solaris|SOLARIS/ ) {
        print "524 ------ saving Solaris $client_address:$client_port\n";
        #save architecture
        my %dupl = ();
        if (@architecture) {

          #print Dumper ("529",@architecture);
          # remove duplicate arch items
          my $total          = scalar @architecture;
          my @d_architecture = ();
          %dupl = ();
          my $dupl_count = 0;
          foreach (@architecture) {
            if ( !exists $dupl{ $_->{item_id} } ) {
              push( @d_architecture, $_ );
              $dupl{ $_->{item_id} } = 1;
            }
            else {
              $dupl_count++;
              # print Dumper $_; # if you want to see duplicated items
            }
          }
          Xormon::log("545:Removed $dupl_count arch duplicated items from total $total for $client_address:$client_port") if $dupl_count > 0;
          print Dumper ("546",@d_architecture) if ($print_solaris_data);

          my $rc = $xormon->saveArchitectureAgent( \@d_architecture );

          # status code
          if ( $rc eq "401" ) {
            Xormon::error("line 554: Unauthorized (401) $client_address:$client_port");

          }
          elsif ( $rc ne "201" ) {
            Xormon::error("line 558 Error from $client_address:$client_port \$rc $rc");
            # print Dumper ( "558", \@d_architecture );

          }
          else {
             print "563 seems to be ok $client_address:$client_port\n";
          }
        }
        #save configuration
        if (%conf) {

          # print Dumper ("567",\%conf);
          my $rc = $xormon->saveConfJSON( \%conf );

          # status code
          if ( $rc eq "401" ) {
            Xormon::error("Solaris conf: Unauthorized $client_address:$client_port");

          }
          elsif ( $rc ne "201" ) {
            Xormon::error("line 576 Solaris conf from $client_address:$client_port \$rc $rc");
            # print Dumper ( "Solaris-conf-error", \%conf );

          }
          else {
            print "Solaris conf seems to be ok $client_address:$client_port\n";
          }
        }

        # send data to backend
        if (%perf) {

          print Dumper ("588",\%perf) if ($print_solaris_data);
          my $rc = $xormon->saveJSON2( \%perf );

          # status code
          if ( $rc eq "401" ) {
            Xormon::error("Solaris perf: Unauthorized $client_address:$client_port");
          }
          elsif ( $rc ne "201" ) {
            Xormon::error("Solaris perf error from $client_address:$client_port \$rc $rc");
            print Dumper ( "SOLARIS-PERF-ERROR", \%perf ) if ($print_solaris_data);
          }
          else {
            # print "600 seems to be ok \$rc $rc\n";
            if (%counter_data) {
              if ( Storable::store \%counter_data, "$last_agent_counter_data_file" ) {
                print "Solaris perf data stored to $last_agent_counter_data_file\n" if ($print_solaris_data);
              }
              else {
                print "Solaris perf data NOT stored to $last_agent_counter_data_file\n" if ($print_solaris_data);
              }
            }
          }
        }
        exit();
      }

      if ($blocked_by_new_agent) {
        $client->close();
        exit();
      }

      # save architecture
      my @architecture = ();

      # my $linux_arch_conf = "$TMPDIR/LINUX_ARCH_CONF"; # is global
      if ( !-d "$linux_arch_conf" ) { mkdir "$linux_arch_conf" || die "Cant create dir $linux_arch_conf: $@"; }
      if ( (not defined $uuid) or ($uuid eq "")) {
        Xormon::error("no \$uuid for $client_address:$client_port, possible more server destinations in crontab agent line, exiting");
        $client->close();
        exit();
      }

      my $file_to_save_snd  = "$linux_arch_conf/arch_$uuid.storable.snd";
      my $file_to_save_tmp  = "$linux_arch_conf/arch_$uuid.storable.tmp";
      my $file_time_to_send = "$linux_arch_conf/time_to_send";
      my $hashref           = "";

      # touch that file to start period after that arch & conf is sent
      if ( !-f $file_time_to_send ) { open my $fh, '>', $file_time_to_send || die "Cant create file $file_time_to_send: $@"; }

      # get previous architecture if any
      if ( -f $file_to_save_snd ) {
        move $file_to_save_snd, $file_to_save_tmp;
        #$hashref = Storable::retrieve("$file_to_save_tmp");
        eval {
          $hashref = Storable::retrieve($file_to_save_tmp);
        };
        if ($@ or !$hashref) {
          Xormon::error("$@ Corrupted storable file $file_to_save_tmp will be deleted");
          unlink $file_to_save_tmp;
        }
      }
      @architecture = @$hashref if $hashref;

      # add actual architecture
      push( @architecture, \%linux_arch ) if %linux_arch;
      @architecture = ( @architecture, @architecture_lan )       if @architecture_lan;
      @architecture = ( @architecture, @architecture_job )       if @architecture_job;
      @architecture = ( @architecture, @architecture_sea )       if @architecture_sea;
      @architecture = ( @architecture, @architecture_san )       if @architecture_san;
      @architecture = ( @architecture, @architecture_san_power ) if @architecture_san_power;
      @architecture = ( @architecture, @architecture_wlm )       if @architecture_wlm;
      @architecture = ( @architecture, @architecture_fs )        if @architecture_fs;
      @architecture = ( @architecture, @architecture_pgs )        if @architecture_pgs;
      @architecture = ( @architecture, @architecture_nfs_io )    if @architecture_nfs_io;
      @architecture = ( @architecture, @architecture_zfs )       if @architecture_zfs;
      @architecture = ( @architecture, @architecture_zfs_pool )  if @architecture_zfs_pool;
      @architecture = ( @architecture, @architecture_zfs_volume )if @architecture_zfs_volume;
      @architecture = ( @architecture, @architecture_zfs_disk )  if @architecture_zfs_disk;
      #print "===ARCH====\n";
      #print Dumper \@architecture;

      if ( Storable::store \@architecture, "$file_to_save_tmp" ) {

        # Xormon::log("343 data stored to $file_to_save_tmp\n");
        move $file_to_save_tmp, $file_to_save_snd || Xormon::error("Cant rename file $file_to_save_tmp to $file_to_save_snd");
      }
      else {
        Xormon::log("369 data NOT stored to $file_to_save_tmp\n");
      }

      # save conf if exists
      my $conf_file_to_save_snd = "$linux_arch_conf/conf_$uuid.snd";
      my $conf_file_to_save_tmp = "$linux_arch_conf/conf_$uuid.tmp";
      if ( %conf && Xormon::save_as_json( "$conf_file_to_save_tmp", \%conf ) ) {

        # Xormon::log("359 conf stored as json to $conf_file_to_save_tmp\n");
        move $conf_file_to_save_tmp, $conf_file_to_save_snd || Xormon::error("Cant rename file $conf_file_to_save_tmp to $conf_file_to_save_snd");
      }

      # store perf data temporarily to files
      if (%perf) {

        # print Dumper ("698",\%perf) if $client_address eq "10.22.111.238";
        # save file with job data if exists
        # get uuid to create perf file name
        my @key = ();
        @key = ( keys %{ $perf{"linux"}{"server"} } );

        # print "@key $client_address\n";
        # print "471,$key[0],\n";
        my $job_perf_file = "$TMPDIR/linux_perf_" . "$key[0]" . ".storable";
        # print "473,$job_perf_file\n";

        if ($general_type eq "Linux") {
          if ($perf{"linux"}{"job"}) {
            # store jobs perf for later sending

            if ( Storable::store \$perf{'linux'}{'job'}, "$job_perf_file" ) {

                # print "1417 perf data stored to $job_perf_file\n";
            }
            else {
              print "601 perf data NOT stored to $job_perf_file\n";
            }
          }
        }

        # test if exists file with job data and is older than 6 minutes, then join it with other perf data

        if ( -f $job_perf_file ) {
          # print "475 file exists $job_perf_file\n";
          my $mtime   = "";
          my $minutes = 6;
          $mtime = ( stat($job_perf_file) )[9] if -f $job_perf_file;
          if ( $mtime && ( time - $mtime > ( $minutes * 60 ) ) ) {
            #my $hashref = Storable::retrieve("$job_perf_file");
            my $hashref = "";
            eval {
              $hashref = Storable::retrieve($job_perf_file);
            };
            if ($@ or !$hashref) {
              Xormon::error("$@ Corrupted storable file $job_perf_file will be deleted");
              unlink $job_perf_file;
            }

# print Dumper ("481",\$perf{"linux"}{"job"});
            $perf{"linux"}{"job"} = $$hashref if $hashref;

            # print Dumper ("483",\$perf{"linux"}{"job"});
            unlink $job_perf_file;
            print "483 joined & unlinked $job_perf_file\n";
          }
        }
        else {
          # print "489 file DOES not exist $job_perf_file\n";
        }

        # store counter data for next loop
        if ($general_type eq "Linux") {
          if (%counter_data) {
            if ( Storable::store \%counter_data, "$last_agent_counter_data_file" ) {

              # print "754 counter data stored to $last_agent_counter_data_file\n";
            }
            else {
              print "757 counter data NOT stored to $last_agent_counter_data_file\n";
            }
          }
        }

        # save all perf data for later sending
        # new system save perf data as CSV lines
        my $ng_uuid = "$key[0]";

        # SERVER data
        my $csv_perf_file = "$linux_arch_conf/linux_perf_server_" . "$ng_uuid" . ".csv";
        my @sorted_time = sort keys %{$perf{linux}{server}{$ng_uuid}};
        # print "\@sorted_time @sorted_time\n";
        my @metrics = keys %{$perf{'linux'}{'server'}{$ng_uuid}{$sorted_time[0]}};
        # print "\@metrics @metrics\n";

        # following line must have same items as file from /entity - Linux
        my $server_line = ";cpu_idle;cpu_sys;cpu_usr;cpu_wait;cpu_util;received_bytes;send_bytes;mem_total;mem2;mem_free;mem4;mem_used;mem_fs_cache;mem_util;cpu_physical;pgs1;pgs2;pgs3;pgs4;load_avrg;logical_processors;blocked_processes;blocked_raw;blocked_direct;read_iops;read_data;read_latency;write_iops;write_data;write_latency;st_cpu;ame_compres;ame_deficit;ame_ratio;cpu_core;san_received_bytes;san_send_bytes;phys_processors;hit_percent;ioh_percent;miss_percent;l2hit_percent;l2miss_percent;l2miss_pref;load_avrg_perc;psi_cpu_full;psi_cpu_some;psi_io_full;psi_io_some;psi_memory_full;psi_memory_some;";

        my $head_line = "uuid;time" . $server_line . "\n";
        my $head_ng_uuid = "$ng_uuid;";
        my $csv_line_all = "";
        my $print_metric_item = 1;
        # Xormon::error ("858 $ng_uuid, @sorted_time\n"); 
        foreach my $key_time (@sorted_time) {
          my $act_data_line = $server_line;
          $csv_line_all .= "$key_time";
          foreach my $metric_item (@metrics) {
            if (exists $perf{'linux'}{'server'}{$ng_uuid}{$key_time}{$metric_item} and defined $perf{'linux'}{'server'}{$ng_uuid}{$key_time}{$metric_item}) {
              if ($metric_item eq "received_bytes") {
                my $rec_byt = int($perf{'linux'}{'server'}{$ng_uuid}{$key_time}{$metric_item});
                $act_data_line =~ s/;$metric_item;/;$rec_byt;/;
              }
              else {
                $act_data_line =~ s/;$metric_item;/;$perf{'linux'}{'server'}{$ng_uuid}{$key_time}{$metric_item};/;
              }
            }
            else {
              if ($print_metric_item) {
                print "867 not defined $metric_item and maybe more\n";
                $print_metric_item = 0;
              }
            }
            # print "----- 782 \$metric_item $metric_item ".$perf{'linux'}{'server'}{$ng_uuid}{$key_time}{$metric_item}."\n";
            # print "865 $key_time, $metric_item,\n";
            # print "866 $act_data_line\n";
          }
          # print "------- 784 $act_data_line\n";
          $act_data_line =~ s/[a-z]//g;
          $act_data_line =~ s/_//g;
          $csv_line_all .= "$act_data_line|";
        }
        $csv_line_all =~ s/\|$//;
        # followind 2 lines just for debugging
        # print "\n \$csv_line_all $csv_line_all\n";
        # Xormon::error( "\n \$csv_line_all $csv_line_all\n");


        #my $rc = $xormon->saveCSV($csv_line_all,"linux","server");
        #print "785 - - - \$rc $rc\n";
        if (-f $csv_perf_file) { # attention 2nd write
          if (open( my $PERF_FILE, ">>", $csv_perf_file )) {
            print $PERF_FILE "|$csv_line_all";    # "$file_content\n";
            close($PERF_FILE);
          }
          else {
            Xormon::error( "Can't re-open $csv_perf_file: $!" . __FILE__ . ":" . __LINE__ );
          }
        }
        else {
          if (open( my $PERF_FILE, ">", $csv_perf_file )) {
            print $PERF_FILE "$head_line$head_ng_uuid$csv_line_all";    # "$file_content\n";
            close($PERF_FILE);
          }
          else {
            Xormon::error( "Can't open $csv_perf_file: $!" . __FILE__ . ":" . __LINE__ );
          }
        }
        #print "@key server $client_address\n";
        my $indicating_line = "@key $client_address: server";

        # LAN data
        $csv_perf_file = "$linux_arch_conf/linux_perf_lan_" . "$ng_uuid" . ".csv";
        my @lans = keys %{$perf{linux}{lan}};
        if (@lans) {
          # following line must have same items as file from /entity - Linux
          my $lan_line = "recv_bytes;trans_bytes;recv_packets;trans_packets;lan_error;";
          $head_line = "uuid;time;$lan_line\n";
          $csv_line_all = "";
          foreach my $lan_uuid (@lans) {
            @sorted_time = sort keys %{$perf{linux}{lan}{$lan_uuid}};
            if (@sorted_time) {
              # print "LAN \$lan_uuid $lan_uuid \@sorted_time @sorted_time\n";
              @metrics = keys %{$perf{'linux'}{'lan'}{$lan_uuid}{$sorted_time[0]}};
              # print "LAN \$lan_uuid $lan_uuid \@metrics @metrics\n";
              $csv_line_all .= "$lan_uuid;";
              foreach my $key_time (@sorted_time) {
                my $act_data_line = $lan_line;
                $csv_line_all .= "$key_time";
                foreach my $metric_item (@metrics) {
                  $act_data_line =~ s/$metric_item/$perf{'linux'}{'lan'}{$lan_uuid}{$key_time}{$metric_item}/;
                  # print "----- 816 \$metric_item $metric_item ".$perf{'linux'}{'lan'}{$lan_uuid}{$key_time}{$metric_item}."\n";
                }
                # print "------- 818 $act_data_line\n";
                $act_data_line =~ s/[a-z]//g;
                $act_data_line =~ s/_//g;
                $csv_line_all .= ";$act_data_line|";
              }
              $csv_line_all =~ s/\|$//;
              # $csv_line_all .= "\n";
              # print "\n LAN \$csv_line_all $csv_line_all\n";
            }
            $csv_line_all .= "\n";
          }

          if (-f $csv_perf_file) { # attention 2nd write
            if (open( my $PERF_FILE, ">>", $csv_perf_file )) {
              print $PERF_FILE "$csv_line_all";    # "$file_content\n";
              close($PERF_FILE);
            }
            else {
              Xormon::error( "Can't re-open $csv_perf_file: $!" . __FILE__ . ":" . __LINE__ );
            }
          }
          else {
            if (open( my $PERF_FILE, ">", $csv_perf_file )) {
              print $PERF_FILE "$head_line$csv_line_all";    # "$file_content\n";
              close($PERF_FILE);
            }
            else {
              error( "Can't open $csv_perf_file: $!" . __FILE__ . ":" . __LINE__ );
            }
          }
          #print "@key LAN $client_address\n";
          $indicating_line .= " LAN";
        }
        # SAN data
        $csv_perf_file = "$linux_arch_conf/linux_perf_san_" . "$ng_uuid" . ".csv";
        my @sans = keys %{$perf{linux}{san}};
        if (@sans) {
          # following line must have same items as file from /entity - Linux
          my $san_line = "recv_bytes;trans_bytes;iops_write;iops_read;san_error;resp_t_r;resp_t_w;rx_power;tx_power;";
          $head_line = "uuid;time;$san_line\n";
          $csv_line_all = "";
          foreach my $san_uuid (@sans) {
            @sorted_time = sort keys %{$perf{linux}{san}{$san_uuid}};
            if (@sorted_time) {
              # print "LAN \$lan_uuid $lan_uuid \@sorted_time @sorted_time\n";
              @metrics = keys %{$perf{'linux'}{'san'}{$san_uuid}{$sorted_time[0]}};
              # print "LAN \$lan_uuid $lan_uuid \@metrics @metrics\n";
              $csv_line_all .= "$san_uuid;";
              foreach my $key_time (@sorted_time) {
                my $act_data_line = $san_line;
                $csv_line_all .= "$key_time";
                foreach my $metric_item (@metrics) {
                  $act_data_line =~ s/$metric_item/$perf{'linux'}{'san'}{$san_uuid}{$key_time}{$metric_item}/;
                  # print "----- 816 \$metric_item $metric_item ".$perf{'linux'}{'san'}{$san_uuid}{$key_time}{$metric_item}."\n";
                }
                # print "------- 818 $act_data_line\n";
                $act_data_line =~ s/[a-z]//g;
                $act_data_line =~ s/_//g;
                $csv_line_all .= ";$act_data_line|";
              }
              $csv_line_all =~ s/\|$//;
              # $csv_line_all .= "\n";
              # print "\n SAN \$csv_line_all $csv_line_all\n";
            }
            $csv_line_all .= "\n";
          }

          if (-f $csv_perf_file) { # attention 2nd write
            if (open( my $PERF_FILE, ">>", $csv_perf_file )) {
              print $PERF_FILE "$csv_line_all";    # "$file_content\n";
              close($PERF_FILE);
            }
            else {
              error( "Can't re-open $csv_perf_file: $!" . __FILE__ . ":" . __LINE__ );
            }
          }
          else {
            if (open( my $PERF_FILE, ">", $csv_perf_file )) {
              print $PERF_FILE "$head_line$csv_line_all";    # "$file_content\n";
              close($PERF_FILE);
            }
            else {
              error( "Can't open $csv_perf_file: $!" . __FILE__ . ":" . __LINE__ );
            }
          }
          #print "@key SAN $client_address\n";
          $indicating_line .= " SAN";
        }
        # FS data     fs_total;fs_used;fs_available;fs_usage;
        $csv_perf_file = "$linux_arch_conf/linux_perf_fs_" . "$ng_uuid" . ".csv";
        my @fss = keys %{$perf{linux}{fs}};
        if (@fss) {
          # following line must have same items as file from /entity - Linux
          my $fs_line = "fs_total;fs_used;fs_available;fs_usage;";
          $head_line = "uuid;time;$fs_line\n";
          $csv_line_all = "";
          foreach my $fs_uuid (@fss) {
            @sorted_time = sort keys %{$perf{linux}{fs}{$fs_uuid}};
            if (@sorted_time) {
              # print "LAN \$lan_uuid $lan_uuid \@sorted_time @sorted_time\n";
              @metrics = keys %{$perf{'linux'}{'fs'}{$fs_uuid}{$sorted_time[0]}};
              # print "LAN \$lan_uuid $lan_uuid \@metrics @metrics\n";

              $csv_line_all .= "$fs_uuid;";
              foreach my $key_time (@sorted_time) {
                my $act_data_line = $fs_line;
                $csv_line_all .= "$key_time";
                foreach my $metric_item (@metrics) {
                  $act_data_line =~ s/$metric_item/$perf{'linux'}{'fs'}{$fs_uuid}{$key_time}{$metric_item}/;
                  # print "----- 816 \$metric_item $metric_item ".$perf{'linux'}{'san'}{$san_uuid}{$key_time}{$metric_item}."\n";
                }
                # print "------- 818 $act_data_line\n";
                $act_data_line =~ s/[a-z]//g;
                $act_data_line =~ s/_//g;
                $csv_line_all .= ";$act_data_line|";
              }
              $csv_line_all =~ s/\|$//;
              # $csv_line_all .= "\n";
              # print "\n SAN \$csv_line_all $csv_line_all\n";
            }
            $csv_line_all .= "\n";
          }

          if (-f $csv_perf_file) { # attention 2nd write
            if (open( my $PERF_FILE, ">>", $csv_perf_file )) {
              print $PERF_FILE "$csv_line_all";    # "$file_content\n";
              close($PERF_FILE);
            }
            else {
              error( "Can't re-open $csv_perf_file: $!" . __FILE__ . ":" . __LINE__ );
            }
          }
          else {
            if (open( my $PERF_FILE, ">", $csv_perf_file )) {
              print $PERF_FILE "$head_line$csv_line_all";    # "$file_content\n";
              close($PERF_FILE);
            }
            else {
              error( "Can't open $csv_perf_file: $!" . __FILE__ . ":" . __LINE__ );
            }
          }
          #print "@key FS $client_address\n";
          $indicating_line .= " FS";
        }
        # SEA data
        $csv_perf_file = "$linux_arch_conf/linux_perf_sea_" . "$ng_uuid" . ".csv";
        my @seas = keys %{$perf{linux}{sea}};
        if (@seas) {
          # following line must have same items as file from /entity - Linux
          my $sea_line = "recv_bytes;trans_bytes;recv_packets;trans_packets;";
          $head_line = "uuid;time;$sea_line\n";
          $csv_line_all = "";
          foreach my $sea_uuid (@seas) {
            @sorted_time = sort keys %{$perf{linux}{sea}{$sea_uuid}};
            if (@sorted_time) {
              # print "SEA \$lan_uuid $sea_uuid \@sorted_time @sorted_time\n";
              @metrics = keys %{$perf{'linux'}{'sea'}{$sea_uuid}{$sorted_time[0]}};
              # print "SEA \$sea_uuid $sea_uuid \@metrics @metrics\n";

              $csv_line_all .= "$sea_uuid;";
              foreach my $key_time (@sorted_time) {
                my $act_data_line = $sea_line;
                $csv_line_all .= "$key_time";
                foreach my $metric_item (@metrics) {
                  $act_data_line =~ s/$metric_item/$perf{'linux'}{'sea'}{$sea_uuid}{$key_time}{$metric_item}/;
                  # print "----- 816 \$metric_item $metric_item ".$perf{'linux'}{'san'}{$san_uuid}{$key_time}{$metric_item}."\n";
                }
                # print "------- 818 $act_data_line\n";
                $act_data_line =~ s/[a-z]//g;
                $act_data_line =~ s/_//g;
                $csv_line_all .= ";$act_data_line|";
              }
              $csv_line_all =~ s/\|$//;
              # $csv_line_all .= "\n";
              # print "\n SEA \$csv_line_all $csv_line_all\n";
            }
            $csv_line_all .= "\n";
          }

          if (-f $csv_perf_file) { # attention 2nd write
            if (open( my $PERF_FILE, ">>", $csv_perf_file )) {
              print $PERF_FILE "$csv_line_all";    # "$file_content\n";
              close($PERF_FILE);
            }
            else {
              error( "Can't re-open $csv_perf_file: $!" . __FILE__ . ":" . __LINE__ );
            }
          }
          else {
            if (open( my $PERF_FILE, ">", $csv_perf_file )) {
              print $PERF_FILE "$head_line$csv_line_all";    # "$file_content\n";
              close($PERF_FILE);
            }
            else {
              error( "Can't open $csv_perf_file: $!" . __FILE__ . ":" . __LINE__ );
            }
          }
          #print "@key SEA $client_address\n";
          $indicating_line .= " SEA";
        }
        # NFS IOSTAT
        $csv_perf_file = "$linux_arch_conf/linux_perf_nfs_iostat_" . "$ng_uuid" . ".csv";
        my @nfs_iostats = keys %{$perf{linux}{nfs_iostat}};
        if (@nfs_iostats) {
          # following line must have same items as file from /entity - Linux
          my $nfs_iostat_line = "read_iops;read_data;read_retrans;read_exec_ms;read_queue_ms;read_errors;write_iops;write_data;write_retrans;write_exec_ms;write_queue_ms;write_errors;";
          $head_line = "uuid;time;$nfs_iostat_line\n";
          $csv_line_all = "";
          foreach my $nfs_iostat_uuid (@nfs_iostats) {
            @sorted_time = sort keys %{$perf{linux}{nfs_iostat}{$nfs_iostat_uuid}};
            if (@sorted_time) {
              @metrics = keys %{$perf{'linux'}{'nfs_iostat'}{$nfs_iostat_uuid}{$sorted_time[0]}};

              $csv_line_all .= "$nfs_iostat_uuid;";
              foreach my $key_time (@sorted_time) {
                my $act_data_line = $nfs_iostat_line;
                $csv_line_all .= "$key_time";
                foreach my $metric_item (@metrics) {
                  $act_data_line =~ s/$metric_item/$perf{'linux'}{'nfs_iostat'}{$nfs_iostat_uuid}{$key_time}{$metric_item}/;
                  # print "----- 816 \$metric_item $metric_item ".$perf{'linux'}{'san'}{$san_uuid}{$key_time}{$metric_item}."\n";
                }
                # print "------- 818 $act_data_line\n";
                $act_data_line =~ s/[a-z]//g;
                $act_data_line =~ s/_//g;
                $csv_line_all .= ";$act_data_line|";
              }
              $csv_line_all =~ s/\|$//;
              # $csv_line_all .= "\n";
              # print "\n nfs_iostat \$csv_line_all $csv_line_all\n";
            }
            $csv_line_all .= "\n";
          }

          if (-f $csv_perf_file) { # attention 2nd write
            if (open( my $PERF_FILE, ">>", $csv_perf_file )) {
              print $PERF_FILE "$csv_line_all";    # "$file_content\n";
              close($PERF_FILE);
            }
            else {
              error( "Can't re-open $csv_perf_file: $!" . __FILE__ . ":" . __LINE__ );
            }
          }
          else {
            if (open( my $PERF_FILE, ">", $csv_perf_file )) {
              print $PERF_FILE "$head_line$csv_line_all";    # "$file_content\n";
              close($PERF_FILE);
            }
            else {
              error( "Can't open $csv_perf_file: $!" . __FILE__ . ":" . __LINE__ );
            }
          }
          #print "@key NFS IOSTAT $client_address\n";
          $indicating_line .= " NFS_IOSTAT";
        }
        # WLM     wlm_cpu;wlm_mem;wlm_dkio;
        $csv_perf_file = "$linux_arch_conf/linux_perf_wlm_" . "$ng_uuid" . ".csv";
        my @wlms = keys %{$perf{linux}{wlm}};
        if (@wlms) {
          # following line must have same items as file from /entity - Linux
          my $wlm_line = "wlm_cpu;wlm_mem;wlm_dkio;";
          $head_line = "uuid;time;$wlm_line\n";
          $csv_line_all = "";
          foreach my $wlm_uuid (@wlms) {
            @sorted_time = sort keys %{$perf{linux}{wlm}{$wlm_uuid}};
            if (@sorted_time) {
              @metrics = keys %{$perf{'linux'}{'wlm'}{$wlm_uuid}{$sorted_time[0]}};

              $csv_line_all .= "$wlm_uuid;";
              foreach my $key_time (@sorted_time) {
                my $act_data_line = $wlm_line;
                $csv_line_all .= "$key_time";
                foreach my $metric_item (@metrics) {
                  $act_data_line =~ s/$metric_item/$perf{'linux'}{'wlm'}{$wlm_uuid}{$key_time}{$metric_item}/;
                  # print "----- 816 \$metric_item $metric_item ".$perf{'linux'}{'san'}{$san_uuid}{$key_time}{$metric_item}."\n";
                }
                # print "------- 818 $act_data_line\n";
                $act_data_line =~ s/[a-z]//g;
                $act_data_line =~ s/_//g;
                $csv_line_all .= ";$act_data_line|";
              }
              $csv_line_all =~ s/\|$//;
              # $csv_line_all .= "\n";
              # print "\n wlm \$csv_line_all $csv_line_all\n";
            }
            $csv_line_all .= "\n";
          }

          if (-f $csv_perf_file) { # attention 2nd write
            if (open( my $PERF_FILE, ">>", $csv_perf_file )) {
              print $PERF_FILE "$csv_line_all";    # "$file_content\n";
              close($PERF_FILE);
            }
            else {
              error( "Can't re-open $csv_perf_file: $!" . __FILE__ . ":" . __LINE__ );
            }
          }
          else {
            if (open( my $PERF_FILE, ">", $csv_perf_file )) {
              print $PERF_FILE "$head_line$csv_line_all";    # "$file_content\n";
              close($PERF_FILE);
            }
            else {
              error( "Can't open $csv_perf_file: $!" . __FILE__ . ":" . __LINE__ );
            }
          }
          #print "@key WLM $client_address\n";
          $indicating_line .= " WLM";
        }
        # ZFS VOLUME     memory_allocated;memory_free;read_iops;write_iops;read_data;write_data;
        $csv_perf_file = "$linux_arch_conf/linux_perf_zfs_volume_" . "$ng_uuid" . ".csv";
        my @zfs_volumes = keys %{$perf{linux}{zfs_volume}};
        if (@zfs_volumes) {
          # following line must have same items as file from /entity - Linux
          my $zfs_volume_line = "memory_allocated;memory_free;read_iops;write_iops;read_data;write_data;";
          $head_line = "uuid;time;$zfs_volume_line\n";
          $csv_line_all = "";
          foreach my $zfs_volume_uuid (@zfs_volumes) {
            @sorted_time = sort keys %{$perf{linux}{zfs_volume}{$zfs_volume_uuid}};
            if (@sorted_time) {
              @metrics = keys %{$perf{'linux'}{'zfs_volume'}{$zfs_volume_uuid}{$sorted_time[0]}};

              $csv_line_all .= "$zfs_volume_uuid;";
              foreach my $key_time (@sorted_time) {
                my $act_data_line = $zfs_volume_line;
                $csv_line_all .= "$key_time";
                foreach my $metric_item (@metrics) {
                  $act_data_line =~ s/$metric_item/$perf{'linux'}{'zfs_volume'}{$zfs_volume_uuid}{$key_time}{$metric_item}/;
                  # print "----- 816 \$metric_item $metric_item ".$perf{'linux'}{'san'}{$san_uuid}{$key_time}{$metric_item}."\n";
                }
                # print "------- 818 $act_data_line\n";
                $act_data_line =~ s/[a-z]//g;
                $act_data_line =~ s/_//g;
                $csv_line_all .= ";$act_data_line|";
              }
              $csv_line_all =~ s/\|$//;
              # $csv_line_all .= "\n";
              # print "\n wlm \$csv_line_all $csv_line_all\n";
            }
            $csv_line_all .= "\n";
          }

          if (-f $csv_perf_file) { # attention 2nd write
            if (open( my $PERF_FILE, ">>", $csv_perf_file )) {
              print $PERF_FILE "$csv_line_all";    # "$file_content\n";
              close($PERF_FILE);
            }
            else {
              error( "Can't re-open $csv_perf_file: $!" . __FILE__ . ":" . __LINE__ );
            }
          }
          else {
            if (open( my $PERF_FILE, ">", $csv_perf_file )) {
              print $PERF_FILE "$head_line$csv_line_all";    # "$file_content\n";
              close($PERF_FILE);
            }
            else {
              error( "Can't open $csv_perf_file: $!" . __FILE__ . ":" . __LINE__ );
            }
          }
          #print "@key ZFS VOLUME $client_address\n";
          $indicating_line .= " ZFS_VOLUME";
        }
        # ZFS DISK  read_iops;write_iops;read_data;write_data;
        $csv_perf_file = "$linux_arch_conf/linux_perf_zfs_disk_" . "$ng_uuid" . ".csv";
        my @zfs_disks = keys %{$perf{linux}{zfs_disk}};
        if (@zfs_disks) {
          # following line must have same items as file from /entity - Linux
          my $zfs_disk_line = "read_iops;write_iops;read_data;write_data;";
          $head_line = "uuid;time;$zfs_disk_line\n";
          $csv_line_all = "";
          foreach my $zfs_disk_uuid (@zfs_disks) {
            @sorted_time = sort keys %{$perf{linux}{zfs_disk}{$zfs_disk_uuid}};
            if (@sorted_time) {
              @metrics = keys %{$perf{'linux'}{'zfs_disk'}{$zfs_disk_uuid}{$sorted_time[0]}};

              $csv_line_all .= "$zfs_disk_uuid;";
              foreach my $key_time (@sorted_time) {
                my $act_data_line = $zfs_disk_line;
                $csv_line_all .= "$key_time";
                foreach my $metric_item (@metrics) {
                  $act_data_line =~ s/$metric_item/$perf{'linux'}{'zfs_disk'}{$zfs_disk_uuid}{$key_time}{$metric_item}/;
                  # print "----- 816 \$metric_item $metric_item ".$perf{'linux'}{'san'}{$san_uuid}{$key_time}{$metric_item}."\n";
                }
                # print "------- 818 $act_data_line\n";
                $act_data_line =~ s/[a-z]//g;
                $act_data_line =~ s/_//g;
                $csv_line_all .= ";$act_data_line|";
              }
              $csv_line_all =~ s/\|$//;
              # $csv_line_all .= "\n";
              # print "\n wlm \$csv_line_all $csv_line_all\n";
            }
            $csv_line_all .= "\n";
          }

          if (-f $csv_perf_file) { # attention 2nd write
            if (open( my $PERF_FILE, ">>", $csv_perf_file )) {
              print $PERF_FILE "$csv_line_all";    # "$file_content\n";
              close($PERF_FILE);
            }
            else {
              error( "Can't re-open $csv_perf_file: $!" . __FILE__ . ":" . __LINE__ );
            }
          }
          else {
            if (open( my $PERF_FILE, ">", $csv_perf_file )) {
              print $PERF_FILE "$head_line$csv_line_all";    # "$file_content\n";
              close($PERF_FILE);
            }
            else {
              error( "Can't open $csv_perf_file: $!" . __FILE__ . ":" . __LINE__ );
            }
          }
          #print "@key ZFS DISK $client_address\n";
          $indicating_line .= " ZFS_DISK";
        }
        # ZFS POOL  memory_size;memory_allocated;memory_free;capacity_used_percent;fragmentation_percent;read_iops;write_iops;read_data;write_data;
        $csv_perf_file = "$linux_arch_conf/linux_perf_zfs_pool_" . "$ng_uuid" . ".csv";
        my @zfs_pools = keys %{$perf{linux}{zfs_pool}};
        if (@zfs_pools) {
          # following line must have same items as file from /entity - Linux
          my $zfs_pool_line = "memory_size;memory_allocated;memory_free;capacity_used_percent;fragmentation_percent;read_iops;write_iops;read_data;write_data;";
          $head_line = "uuid;time;$zfs_pool_line\n";
          $csv_line_all = "";
          foreach my $zfs_pool_uuid (@zfs_pools) {
            @sorted_time = sort keys %{$perf{linux}{zfs_pool}{$zfs_pool_uuid}};
            if (@sorted_time) {
              @metrics = keys %{$perf{'linux'}{'zfs_pool'}{$zfs_pool_uuid}{$sorted_time[0]}};

              $csv_line_all .= "$zfs_pool_uuid;";
              foreach my $key_time (@sorted_time) {
                my $act_data_line = $zfs_pool_line;
                $csv_line_all .= "$key_time";
                foreach my $metric_item (@metrics) {
                  my $val = $perf{'linux'}{'zfs_pool'}{$zfs_pool_uuid}{$key_time}{$metric_item} // 0;
                  $act_data_line =~ s/$metric_item/$val/;
                  # print "----- 816 \$metric_item $metric_item ".$perf{'linux'}{'san'}{$san_uuid}{$key_time}{$metric_item}."\n";
                }
                # print "------- 818 $act_data_line\n";
                $act_data_line =~ s/[a-z]//g;
                $act_data_line =~ s/_//g;
                $csv_line_all .= ";$act_data_line|";
              }
              $csv_line_all =~ s/\|$//;
              # $csv_line_all .= "\n";
              # print "\n wlm \$csv_line_all $csv_line_all\n";
            }
            $csv_line_all .= "\n";
          }

          if (-f $csv_perf_file) { # attention 2nd write
            if (open( my $PERF_FILE, ">>", $csv_perf_file )) {
              print $PERF_FILE "$csv_line_all";    # "$file_content\n";
              close($PERF_FILE);
            }
            else {
              error( "Can't re-open $csv_perf_file: $!" . __FILE__ . ":" . __LINE__ );
            }
          }
          else {
            if (open( my $PERF_FILE, ">", $csv_perf_file )) {
              print $PERF_FILE "$head_line$csv_line_all";    # "$file_content\n";
              close($PERF_FILE);
            }
            else {
              error( "Can't open $csv_perf_file: $!" . __FILE__ . ":" . __LINE__ );
            }
          }
          #print "@key ZFS POOL $client_address\n";
          $indicating_line .= " ZFS_POOL";
        }
        # PGS DEVICE
        $csv_perf_file = "$linux_arch_conf/linux_perf_pgs_device_" . "$ng_uuid" . ".csv";
        my @pgs_devices = keys %{$perf{linux}{pgs_device}};
        if (@pgs_devices) {
          my $pgs_line = "paging_usage_percent;";
          $csv_line_all = "uuid;time;$pgs_line\n";
          foreach my $pgs_dev_uuid (@pgs_devices) {
            @sorted_time = sort keys %{$perf{linux}{pgs_device}{$pgs_dev_uuid}};
            if (@sorted_time) {
              @metrics = keys %{$perf{'linux'}{'pgs_device'}{$pgs_dev_uuid}{$sorted_time[0]}};
              $csv_line_all .= "$pgs_dev_uuid;";
              foreach my $key_time (@sorted_time) {
                my $act_data_line = $pgs_line;
                $csv_line_all .= "$key_time";
                foreach my $metric_item (@metrics) {
                  $act_data_line =~ s/$metric_item/$perf{'linux'}{'pgs_device'}{$pgs_dev_uuid}{$key_time}{$metric_item}/;
                }
                $act_data_line =~ s/[a-z]//g;
                $act_data_line =~ s/_//g;
                $csv_line_all .= ";$act_data_line|";
              }
              $csv_line_all =~ s/\|$//;
            }
            $csv_line_all .= "\n";
          }
          if (open( my $PERF_FILE, ">", $csv_perf_file )) {
            print $PERF_FILE $csv_line_all;
            close($PERF_FILE);
          }
          else {
            error( "Can't open $csv_perf_file: $!" . __FILE__ . ":" . __LINE__ );
          }
          $indicating_line .= " PGS_DEVICE";
        }
        # JOB rss;vzs;time_difference;time_1_sec;
        $csv_perf_file = "$linux_arch_conf/linux_perf_job_" . "$ng_uuid" . ".csv";
        my @jobs = keys %{$perf{linux}{job}};
        if (@jobs) {
          # following line must have same items as file from /entity - Linux
          my $job_line = "rss;vzs;time_difference;time_1_sec";
          $head_line = "uuid;time;$job_line\n";
          $csv_line_all = "";
          foreach my $job_uuid (@jobs) {
            @sorted_time = sort keys %{$perf{linux}{job}{$job_uuid}};
            if (@sorted_time) {
              @metrics = keys %{$perf{'linux'}{'job'}{$job_uuid}{$sorted_time[0]}};

              $csv_line_all .= "$job_uuid;";
              foreach my $key_time (@sorted_time) {
                my $act_data_line = $job_line;
                $csv_line_all .= "$key_time";
                foreach my $metric_item (@metrics) {
                  $act_data_line =~ s/$metric_item/$perf{'linux'}{'job'}{$job_uuid}{$key_time}{$metric_item}/;
                  # print "----- 816 \$metric_item $metric_item ".$perf{'linux'}{'san'}{$san_uuid}{$key_time}{$metric_item}."\n";
                }
                # print "------- 818 $act_data_line\n";
                $act_data_line =~ s/[a-z]//g;
                $act_data_line =~ s/_//g;
                $csv_line_all .= ";$act_data_line|";
              }
              $csv_line_all =~ s/\|$//;
              # $csv_line_all .= "\n";
              # print "\n job \$csv_line_all $csv_line_all\n";
            }
            $csv_line_all .= "\n";
          }

          if (-f $csv_perf_file) { # attention 2nd write
            if (open( my $PERF_FILE, ">>", $csv_perf_file )) {
              print $PERF_FILE "$csv_line_all";    # "$file_content\n";
              close($PERF_FILE);
            }
            else {
              error( "Can't re-open $csv_perf_file: $!" . __FILE__ . ":" . __LINE__ );
            }
          }
          else {
            if (open( my $PERF_FILE, ">", $csv_perf_file )) {
              print $PERF_FILE "$head_line$csv_line_all";    # "$file_content\n";
              close($PERF_FILE);
            }
            else {
              error( "Can't open $csv_perf_file: $!" . __FILE__ . ":" . __LINE__ );
            }
          }
          #print "@key JOB $client_address\n";
          $indicating_line .= " JOB";
        }
        print "$indicating_line\n";
      }
      # it is necessary every XX minutes to collect architecture & conf & perf from all linuxes and send it to DB, perf is NOT send in every call
      my $mtime = "";
      $mtime = ( stat($file_time_to_send) )[9] if -f $file_time_to_send;
      if ( $mtime && ( time - $mtime > ( $minutes * 60 ) ) ) {
        unlink $file_time_to_send;    # signal for other agents to not send arch conf and perf

        opendir( DIR, "$linux_arch_conf" ) || Xormon::log( "Cant read directory $linux_arch_conf " . __FILE__ . ":" . __LINE__ ) && exit();
        my @all_send_files = readdir(DIR);
        closedir(DIR);
        my @send_files = grep(/\.snd$/,@all_send_files);

        unlink $file_time_to_send;    # signal for other agents to not send arch conf and perf

        my $number_of_files = scalar @send_files;
        Xormon::log("388:files to send $number_of_files : \$linux_arch_conf is $linux_arch_conf\n");

        @architecture = ();

        @send_files = grep(/arch_/,@send_files);
        foreach (@send_files) {
          my $file = "$linux_arch_conf/" . $_;

          # Xormon::log("361 \$file is $file");
          # my $hashref = Storable::retrieve("$file") || Xormon::log("Cant read file $file\n") && next;
          my $hashref = "";
          if (-f $file) {
            eval {
              $hashref = Storable::retrieve($file);
            };
            if ($@ or !$hashref) {
              Xormon::error("$@ Corrupted storable file $file will be deleted");
              unlink $file;
            }
          }
          unlink $file;
          @architecture = ( @architecture, @$hashref ) if $hashref;
        }

        #save architecture
        my %dupl = ();
        if (@architecture) {

          #print Dumper ("339",@architecture);
          # remove duplicate arch items
          my $total          = scalar @architecture;
          my @d_architecture = ();
          %dupl = ();
          my $dupl_count = 0;
          foreach (@architecture) {
            if ( !exists $dupl{ $_->{item_id} } ) {
              push( @d_architecture, $_ );
              $dupl{ $_->{item_id} } = 1;
            }
            else {
              $dupl_count++;
              # print Dumper $_; # if you want to see duplicated items, when agent send 2x data in less than 7 minutes
            }
          }
          Xormon::log("421:Removed $dupl_count arch duplicated items from total $total") if $dupl_count > 0;

          my $time_taken = time();
          my $rc = $xormon->saveArchitectureAgent( \@d_architecture );
          $time_taken = time() - $time_taken;

          # status code
          if ( $rc eq "401" ) {
            Xormon::error("line 426: Unauthorized (401)");

            # return ();
          }
          elsif ( $rc ne "201" ) {
            Xormon::error("line 429 Error from $client_address \$rc $rc");
            # print Dumper ( "429", \@architecture );

            # return ();
          }
          else {
            $total = $total - $dupl_count;
            print "---- architecture from $total items sent in $time_taken secs\n";
            # print "434 seems to be ok \$rc $rc\n";
          }
        }

        # save configuration immediately in one hash, save only those conf files which have arch file
        my $files_count = scalar @send_files;
        # print "---- \$files_count $files_count of configuration files\n";
        my $hashref;
        foreach (@send_files) {
          my $s_file = $_;
          $s_file =~ s/arch_/conf_/;
          $s_file =~ s/storable\.//;
          my $file = "$linux_arch_conf/" . $s_file;

          # Xormon::log("441 \$file is $file");
          my $hashref1 = Xormon::read_json("$file") || Xormon::log("Cant read file $file\n") && unlink $file && next;
          if (! (unlink $file)) {
            Xormon::error("line 547: file $file cannot be removed");
          }
          else {
            # print "---- 550 \$file $file has been removed\n";
          }
          my $first_key = (keys %$hashref1)[0];
          if (!exists $dupl{$first_key}) {
            Xormon::error("line 535: this conf $first_key has no architecture");
            if (open(my $fh, '>', "$log_dir/linux-conf.log")) {
             print $fh Dumper (\%$hashref1);
             print $fh Dumper (@architecture);
             close $fh;
            }
            else {
              Xormon::error("line 1344: cannot open file $log_dir/linux-conf.log");
            }
            next;
          }
          if (defined $hashref) {
            %$hashref = (%$hashref,%$hashref1);
          }
          else {
            $hashref = $hashref1;
          }
        }
        # print "---- send configuration from $files_count files\n";
        if ($hashref) {
          my $time_taken = time();
          my $rc = $xormon->saveConfJSON($hashref);
          $time_taken = time() - $time_taken;
          # status code
          if ( $rc eq "401" ) {
            Xormon::error("line 447: Unauthorized");
            # return ();
          }
          elsif ( $rc ne "201" ) {
            Xormon::error("456 Error from $client_address \$rc $rc");
            if (-f "$TMPDIR/print_linux_conf_data") {
              print Dumper ( "456", $hashref );
            }
            # return ();
          }
          else {
            print "---- configuration from $files_count files sent in $time_taken secs\n";
          }
        }

        # send multipath health status, files are kept and resent in every cycle to keep HS fresh
        # (the agent sends multipath data only once per hour), files older than 2 hours are removed
        my @multipath_hs = ();
        foreach my $hs_file ( grep( /^hs_multipath_.*\.json$/, @all_send_files ) ) {
          my $file     = "$linux_arch_conf/$hs_file";
          my $hs_mtime = ( stat($file) )[9];
          if ( !defined $hs_mtime || time - $hs_mtime > 7200 ) {
            unlink $file;
            next;
          }
          my $hs = Xormon::read_json($file);
          if ( ref($hs) eq "HASH" && $hs->{item_id} && $hs->{status} ) {
            push( @multipath_hs, $hs );
          }
        }
        if (@multipath_hs) {
          my $rc = $xormon->saveStatus( \@multipath_hs );
          if ( $rc ne "201" ) {
            Xormon::error("Multipath health status from $client_address not saved: \$rc $rc");
          }
          else {
            print "---- multipath health status of " . scalar(@multipath_hs) . " servers sent\n";
          }
        }

        # send all perf data via CSV
        # server files
        my @all_perf_send_files = grep(/\.csv$/,@all_send_files);
        my @perf_send_files = grep(/^linux_perf_server/,@all_send_files);
        $number_of_files = scalar @perf_send_files;
        # Xormon::log("972:files linux_perf_server to send $number_of_files : \$linux_arch_conf is $linux_arch_conf\n");

        my $all_perf_csv_data = "";
        my $first_file = 0;
        foreach (@perf_send_files) {
          my $file = "$linux_arch_conf/" . $_; # add path

          # Xormon::log("881 \$file is $file");
          if (open(my $fh, '<', $file)) {
            my @arr = <$fh>;
            chomp @arr;
            close $fh;
            shift @arr if $first_file; # for all except 1st file, only one headline remains as 1st line
            $all_perf_csv_data .= join "\n",@arr;
            $all_perf_csv_data .= "\n";
            $first_file++;
          }
          else {
            Xormon::log("Cant read file $file\n") && unlink $file && next;
          }
          unlink $file;
        }
        # print "964 \$all_perf_csv_data $all_perf_csv_data\n";
        my $time_taken = time();
        # my $rc = "xxx"; # $xormon->saveCSV( $all_perf_csv_data,"linux","server");
        my $rc = $xormon->saveCSV( $all_perf_csv_data,"linux","server");
        $time_taken = time() - $time_taken;
        print "912 \$rc $rc for linux/power perf data server saved to DB of $number_of_files files in $time_taken secs\n";
        # status code
        if ( $rc eq "401" ) {
          Xormon::error("Unauthorized");

          # return ();
        }
        elsif ( $rc ne "201" ) {
          Xormon::error("line 902: from $client_address \$rc $rc");
          if (-f "$TMPDIR/print_linux_perf_data") {
            print Dumper ( "904", $all_perf_csv_data );
          }
        }
        # LAN files
        @perf_send_files = grep(/^linux_perf_lan/,@all_send_files);
        $number_of_files = scalar @perf_send_files;
        # Xormon::log("1051:files linux_perf_lan to send $number_of_files : \$linux_arch_conf is $linux_arch_conf\n");

        $all_perf_csv_data = "";
        $first_file = 0;
        foreach (@perf_send_files) {
          my $file = "$linux_arch_conf/" . $_; # add path

          # Xormon::log("1022 \$file is $file");
          if (open(my $fh, '<', $file)) {
            my @arr = <$fh>;
            chomp @arr;
            close $fh;
            shift @arr if $first_file;
            $all_perf_csv_data .= join "\n",@arr;
            $all_perf_csv_data .= "\n";
            $first_file++;
          }
          else {
            Xormon::log("Cant read file $file\n") && unlink $file && next;
          }
          unlink $file;
        }
        # print "964 \$all_perf_csv_data $all_perf_csv_data\n";
        $time_taken = time();
        # my $rc = "xxx"; # $xormon->saveCSV( $all_perf_csv_data,"linux","lan");
        $rc = $xormon->saveCSV( $all_perf_csv_data,"linux","lan");
        $time_taken = time() - $time_taken;
        print "1042 \$rc $rc for linux/power perf data LAN saved to DB of $number_of_files files in $time_taken secs\n";
        # status code
        if ( $rc eq "401" ) {
          Xormon::error("Unauthorized");

          # return ();
        }
        elsif ( $rc ne "201" ) {
          Xormon::error("line 1050: from $client_address \$rc $rc");
          if (-f "$TMPDIR/print_linux_perf_data") {
            print Dumper ( "1052", $all_perf_csv_data );
          }
        }
        # SAN files
        @perf_send_files = grep(/^linux_perf_san/,@all_send_files);
        $number_of_files = scalar @perf_send_files;
        # Xormon::log("1102:files linux_perf_san to send $number_of_files : \$linux_arch_conf is $linux_arch_conf\n");

        $all_perf_csv_data = "";
        $first_file = 0;
        foreach (@perf_send_files) {
          my $file = "$linux_arch_conf/" . $_; # add path

          # Xormon::log("1109 \$file is $file");
          if (open(my $fh, '<', $file)) {
            my @arr = <$fh>;
            chomp @arr;
            close $fh;
            shift @arr if $first_file;
            $all_perf_csv_data .= join "\n",@arr;
            $all_perf_csv_data .= "\n";
            $first_file++;
          }
          else {
            Xormon::log("Cant read file $file\n") && unlink $file && next;
          }
          unlink $file;
        }
        # print "1124 \$all_perf_csv_data $all_perf_csv_data\n";
        if ($number_of_files) {
          $time_taken = time();
          # my $rc = "xxx"; # $xormon->saveCSV( $all_perf_csv_data,"linux","san");
          $rc = $xormon->saveCSV( $all_perf_csv_data,"linux","san");
          $time_taken = time() - $time_taken;
          print "1129 \$rc $rc for linux/power perf data SAN saved to DB of $number_of_files files in $time_taken secs\n";
          # status code
          if ( $rc eq "401" ) {
            Xormon::error("Unauthorized");

            # return ();
          }
          elsif ( $rc ne "201" ) {
            Xormon::error("line 1137: \@perf_send_files @perf_send_files from $client_address \$rc $rc");
            if (-f "$TMPDIR/print_linux_perf_data") {
              print Dumper ( "1139", $all_perf_csv_data );
            }
          }
        }
        # FS files
        @perf_send_files = grep(/^linux_perf_fs/,@all_send_files);
        $number_of_files = scalar @perf_send_files;
        # Xormon::log("1190:files linux_perf_fs to send $number_of_files : \$linux_arch_conf is $linux_arch_conf\n");

        $all_perf_csv_data = "";
        $first_file = 0;
        foreach (@perf_send_files) {
          my $file = "$linux_arch_conf/" . $_; # add path

          # Xormon::log("1197 \$file is $file");
          if (open(my $fh, '<', $file)) {
            my @arr = <$fh>;
            chomp @arr;
            close $fh;
            shift @arr if $first_file;
            $all_perf_csv_data .= join "\n",@arr;
            $all_perf_csv_data .= "\n";
            $first_file++;
          }
          else {
            Xormon::log("Cant read file $file\n") && unlink $file && next;
          }
          unlink $file;
        }
        if ($number_of_files) {
          # print "1212 \$all_perf_csv_data $all_perf_csv_data\n";
          $time_taken = time();
          # my $rc = "xxx"; # $xormon->saveCSV( $all_perf_csv_data,"linux","san");
          $rc = $xormon->saveCSV( $all_perf_csv_data,"linux","fs");
          $time_taken = time() - $time_taken;
          print "1217 \$rc $rc for linux/power perf data FS saved to DB of $number_of_files files in $time_taken secs\n";
          # status code
          if ( $rc eq "401" ) {
            Xormon::error("Unauthorized");

            # return ();
          }
          elsif ( $rc ne "201" ) {
            Xormon::error("line 1225: from $client_address \$rc $rc");
            if (-f "$TMPDIR/print_linux_perf_data") {
              print Dumper ( "1227", $all_perf_csv_data );
            }
          }
        }
        # SEA files
        @perf_send_files = grep(/^linux_perf_sea/,@all_send_files);
        $number_of_files = scalar @perf_send_files;
        # Xormon::log("1276:files linux_perf_sea to send $number_of_files : \$linux_arch_conf is $linux_arch_conf\n") if $number_of_files;

        $all_perf_csv_data = "";
        $first_file = 0;
        foreach (@perf_send_files) {
          my $file = "$linux_arch_conf/" . $_; # add path

          # Xormon::log("1283 \$file is $file");
          if (open(my $fh, '<', $file)) {
            my @arr = <$fh>;
            chomp @arr;
            close $fh;
            shift @arr if $first_file;
            $all_perf_csv_data .= join "\n",@arr;
            $all_perf_csv_data .= "\n";
            $first_file++;
          }
          else {
            Xormon::log("Cant read file $file\n") && unlink $file && next;
          }
          unlink $file;
        }
        # print "1298 \$all_perf_csv_data $all_perf_csv_data\n";
        if ($number_of_files) {
          $time_taken = time();
          # my $rc = "xxx"; # $xormon->saveCSV( $all_perf_csv_data,"linux","sea");
          $rc = $xormon->saveCSV( $all_perf_csv_data,"linux","sea");
          $time_taken = time() - $time_taken;
          print "1303 \$rc $rc for linux/power perf data SEA saved to DB of $number_of_files files in $time_taken secs\n";
          # status code
          if ( $rc eq "401" ) {
            Xormon::error("Unauthorized");

            # return ();
          }
          elsif ( $rc ne "201" ) {
            Xormon::error("line 1311: from $client_address \$rc $rc");
            if (-f "$TMPDIR/print_linux_perf_data") {
              print Dumper ( "1313", $all_perf_csv_data );
            }
          }
        }
        # NFS IOSTAT files
        @perf_send_files = grep(/^linux_perf_nfs_iostat/,@all_send_files);
        $number_of_files = scalar @perf_send_files;
        # Xormon::log("1363:files linux_perf_nfs_iostat to send $number_of_files : \$linux_arch_conf is $linux_arch_conf\n") if $number_of_files;

        $all_perf_csv_data = "";
        $first_file = 0;
        foreach (@perf_send_files) {
          my $file = "$linux_arch_conf/" . $_; # add path

          # Xormon::log("1370 \$file is $file");
          if (open(my $fh, '<', $file)) {
            my @arr = <$fh>;
            chomp @arr;
            close $fh;
            shift @arr if $first_file;
            $all_perf_csv_data .= join "\n",@arr;
            $all_perf_csv_data .= "\n";
            $first_file++;
          }
          else {
            Xormon::log("Cant read file $file\n") && unlink $file && next;
          }
          unlink $file;
        }
        # print "1385 \$all_perf_csv_data $all_perf_csv_data\n";
        if ($number_of_files) {
          $time_taken = time();
          # my $rc = "xxx"; # $xormon->saveCSV( $all_perf_csv_data,"linux","nfs_iostat");
          $rc = $xormon->saveCSV( $all_perf_csv_data,"linux","nfs_iostat");
          $time_taken = time() - $time_taken;
          print "1391 \$rc $rc for linux/power perf data NFS IOSTAT saved to DB of $number_of_files files in $time_taken secs\n";
          # status code
          if ( $rc eq "401" ) {
            Xormon::error("Unauthorized");

            # return ();
          }
          elsif ( $rc ne "201" ) {
            Xormon::error("line 1399: from $client_address \$rc $rc");
            if (-f "$TMPDIR/print_linux_perf_data") {
              print Dumper ( "1401", $all_perf_csv_data );
            }
          }
        }
        # WLM files
        @perf_send_files = grep(/^linux_perf_wlm/,@all_send_files);
        $number_of_files = scalar @perf_send_files;
        # Xormon::log("1449:files linux_perf_wlm to send $number_of_files : \$linux_arch_conf is $linux_arch_conf\n") if $number_of_files;

        $all_perf_csv_data = "";
        $first_file = 0;
        foreach (@perf_send_files) {
          my $file = "$linux_arch_conf/" . $_; # add path

          # Xormon::log("1456 \$file is $file");
          if (open(my $fh, '<', $file)) {
            my @arr = <$fh>;
            chomp @arr;
            close $fh;
            shift @arr if $first_file;
            $all_perf_csv_data .= join "\n",@arr;
            $all_perf_csv_data .= "\n";
            $first_file++;
          }
          else {
            Xormon::log("Cant read file $file\n") && unlink $file && next;
          }
          unlink $file;
        }
        # print "1471 \$all_perf_csv_data $all_perf_csv_data\n";
        if ($number_of_files) {
          $time_taken = time();
          # my $rc = "xxx"; # $xormon->saveCSV( $all_perf_csv_data,"linux","wlm");
          $rc = $xormon->saveCSV( $all_perf_csv_data,"linux","wlm");
          $time_taken = time() - $time_taken;
          print "1477 \$rc $rc for linux/power perf data WLM saved to DB of $number_of_files files in $time_taken secs\n";
          # status code
          if ( $rc eq "401" ) {
            Xormon::error("Unauthorized");

            # return ();
          }
          elsif ( $rc ne "201" ) {
            Xormon::error("line 1485: from $client_address \$rc $rc");
            if (-f "$TMPDIR/print_linux_perf_data") {
              print Dumper ( "1487", $all_perf_csv_data );
            }
          }
        }
        # ZFS VOLUME files
        @perf_send_files = grep(/^linux_perf_zfs_volume/,@all_send_files);
        $number_of_files = scalar @perf_send_files;
        # Xormon::log("1582:files linux_perf_zfs_volume to send $number_of_files : \$linux_arch_conf is $linux_arch_conf\n") if $number_of_files;

        $all_perf_csv_data = "";
        $first_file = 0;
        foreach (@perf_send_files) {
          my $file = "$linux_arch_conf/" . $_; # add path

          # Xormon::log("1589 \$file is $file");
          if (open(my $fh, '<', $file)) {
            my @arr = <$fh>;
            chomp @arr;
            close $fh;
            shift @arr if $first_file;
            $all_perf_csv_data .= join "\n",@arr;
            $all_perf_csv_data .= "\n";
            $first_file++;
          }
          else {
            Xormon::log("Cant read file $file\n") && unlink $file && next;
          }
          unlink $file;
        }
        # print "1604 \$all_perf_csv_data $all_perf_csv_data\n";
        if ($number_of_files) {
          $time_taken = time();
          # my $rc = "xxx"; # $xormon->saveCSV( $all_perf_csv_data,"linux","wlm");
          $rc = $xormon->saveCSV( $all_perf_csv_data,"linux","zfs_volume");
          $time_taken = time() - $time_taken;
          print "1477 \$rc $rc for linux/power perf data zfs_volume saved to DB of $number_of_files files in $time_taken secs\n";
          # status code
          if ( $rc eq "401" ) {
            Xormon::error("Unauthorized");

            # return ();
          }
          elsif ( $rc ne "201" ) {
            Xormon::error("line 1618: from $client_address \$rc $rc");
            if (-f "$TMPDIR/print_linux_perf_data") {
              print Dumper ( "1620", $all_perf_csv_data );
            }
          }
        }
        # ZFS DISK files
        @perf_send_files = grep(/^linux_perf_zfs_disk/,@all_send_files);
        $number_of_files = scalar @perf_send_files;
        # Xormon::log("1627:files linux_perf_zfs_volume to send $number_of_files : \$linux_arch_conf is $linux_arch_conf\n") if $number_of_files;

        $all_perf_csv_data = "";
        $first_file = 0;
        foreach (@perf_send_files) {
          my $file = "$linux_arch_conf/" . $_; # add path

          # Xormon::log("1634 \$file is $file");
          if (open(my $fh, '<', $file)) {
            my @arr = <$fh>;
            chomp @arr;
            close $fh;
            shift @arr if $first_file;
            $all_perf_csv_data .= join "\n",@arr;
            $all_perf_csv_data .= "\n";
            $first_file++;
          }
          else {
            Xormon::log("Cant read file $file\n") && unlink $file && next;
          }
          unlink $file;
        }
        # print "1649 \$all_perf_csv_data $all_perf_csv_data\n";
        if ($number_of_files) {
          $time_taken = time();
          # my $rc = "xxx"; # $xormon->saveCSV( $all_perf_csv_data,"linux","wlm");
          $rc = $xormon->saveCSV( $all_perf_csv_data,"linux","zfs_disk");
          $time_taken = time() - $time_taken;
          print "1659 \$rc $rc for linux/power perf data zfs_disk saved to DB of $number_of_files files in $time_taken secs\n";
          # status code
          if ( $rc eq "401" ) {
            Xormon::error("Unauthorized");

            # return ();
          }
          elsif ( $rc ne "201" ) {
            Xormon::error("line 1663: from $client_address \$rc $rc");
            if (-f "$TMPDIR/print_linux_perf_data") {
              print Dumper ( "1665", $all_perf_csv_data );
            }
          }
        }
        # ZFS POOL files
        @perf_send_files = grep(/^linux_perf_zfs_pool/,@all_send_files);
        $number_of_files = scalar @perf_send_files;
        # Xormon::log("1756:files linux_perf_zfs_volume to send $number_of_files : \$linux_arch_conf is $linux_arch_conf\n") if $number_of_files;

        $all_perf_csv_data = "";
        $first_file = 0;
        foreach (@perf_send_files) {
          my $file = "$linux_arch_conf/" . $_; # add path

          # Xormon::log("1763 \$file is $file");
          if (open(my $fh, '<', $file)) {
            my @arr = <$fh>;
            chomp @arr;
            close $fh;
            shift @arr if $first_file;
            $all_perf_csv_data .= join "\n",@arr;
            $all_perf_csv_data .= "\n";
            $first_file++;
          }
          else {
            Xormon::log("Cant read file $file\n") && unlink $file && next;
          }
          unlink $file;
        }
        # print "1778 \$all_perf_csv_data $all_perf_csv_data\n";
        if ($number_of_files) {
          $time_taken = time();
          # my $rc = "xxx"; # $xormon->saveCSV( $all_perf_csv_data,"linux","wlm");
          $rc = $xormon->saveCSV( $all_perf_csv_data,"linux","zfs_pool");
          $time_taken = time() - $time_taken;
          print "1784 \$rc $rc for linux/power perf data zfs_pool saved to DB of $number_of_files files in $time_taken secs\n";
          # status code
          if ( $rc eq "401" ) {
            Xormon::error("Unauthorized");

            # return ();
          }
          elsif ( $rc ne "201" ) {
            Xormon::error("line 1792: from $client_address \$rc $rc");
            if (-f "$TMPDIR/print_linux_perf_data") {
              print Dumper ( "1794", $all_perf_csv_data );
            }
          }
        }
        # PGS Usage per device
        @perf_send_files = grep(/^linux_perf_pgs_device/,@all_send_files);
        $number_of_files = scalar @perf_send_files;
        # Xormon::log("1756:files linux_perf_zfs_volume to send $number_of_files : \$linux_arch_conf is $linux_arch_conf\n") if $number_of_files;

        $all_perf_csv_data = "";
        $first_file = 0;
        foreach (@perf_send_files) {
          my $file = "$linux_arch_conf/" . $_; # add path

          # Xormon::log("1763 \$file is $file");
          if (open(my $fh, '<', $file)) {
            my @arr = <$fh>;
            chomp @arr;
            close $fh;
            shift @arr if $first_file;
            $all_perf_csv_data .= join "\n",@arr;
            $all_perf_csv_data .= "\n";
            $first_file++;
          }
          else {
            Xormon::log("Cant read file $file\n") && unlink $file && next;
          }
          unlink $file;
        }
        # print "1778 \$all_perf_csv_data $all_perf_csv_data\n";
        if ($number_of_files) {
          $time_taken = time();
          $rc = $xormon->saveCSV( $all_perf_csv_data,"linux","pgs_device");
          $time_taken = time() - $time_taken;
          print "1784 \$rc $rc for linux/power perf data pgs_device saved to DB of $number_of_files files in $time_taken secs\n";
          # status code
          if ( $rc eq "401" ) {
            Xormon::error("Unauthorized");

            # return ();
          }
          elsif ( $rc ne "201" ) {
            Xormon::error("line 1792: from $client_address \$rc $rc");
            if (-f "$TMPDIR/print_linux_perf_data") {
              print Dumper ( "1794", $all_perf_csv_data );
            }
          }
        }
        # JOB files
        @perf_send_files = grep(/^linux_perf_job/,@all_send_files);
        $number_of_files = scalar @perf_send_files;
        # Xormon::log("1535:files linux_perf_job to send $number_of_files : \$linux_arch_conf is $linux_arch_conf\n") if $number_of_files;

        $all_perf_csv_data = "";
        $first_file = 0;
        foreach (@perf_send_files) {
          my $file = "$linux_arch_conf/" . $_; # add path

          # Xormon::log("1542 \$file is $file");
          if (open(my $fh, '<', $file)) {
            my @arr = <$fh>;
            chomp @arr;
            close $fh;
            shift @arr if $first_file;
            $all_perf_csv_data .= join "\n",@arr;
            $all_perf_csv_data .= "\n";
            $first_file++;
          }
          else {
            Xormon::log("Cant read file $file\n") && unlink $file && next;
          }
          unlink $file;
        }
        # print "1557 \$all_perf_csv_data $all_perf_csv_data\n";
        if ($number_of_files) {
          $time_taken = time();
          # my $rc = "xxx"; # $xormon->saveCSV( $all_perf_csv_data,"linux","job");
          $rc = $xormon->saveCSV( $all_perf_csv_data,"linux","job");
          $time_taken = time() - $time_taken;
          print "1563 \$rc $rc for linux/power perf data JOB saved to DB of $number_of_files files in $time_taken secs\n";
          # status code
          if ( $rc eq "401" ) {
            Xormon::error("Unauthorized");

            # return ();
          }
          elsif ( $rc ne "201" ) {
            Xormon::error("line 1571: from $client_address \$rc $rc");
            if (-f "$TMPDIR/print_linux_perf_data") {
              print Dumper ( "1487", $all_perf_csv_data );
            }
          }
        }
      }
      exit();
    }
    else {
      $client->autoflush(1);
    }
  }
  $agent = 0;
}

$server->close();

sub process_line() {
  my $xormon     = shift;
  my $line       = shift;
  my $ip_address = shift;
  my $protocol   = shift;

  my @parts = split( '\|', $line, 2 );
  if ( !defined $parts[1] ) {
  }
  my @confs = split( ':', $parts[0] );

  # Xormon::log("151 process_line \$ip_address $ip_address:$line,") if $ip_address eq "10.22.33.105";
  # type
  my $type = $confs[0];

  # test NMON & refuse it
  # LINUX-RedHat:vm-jindra:0:1718920803:Fri Jun 21 00:00:03 2024 version 6.11-0::300::N:mem:::3865497.6
  # UX-Solaris (Solaris NMON) is accepted and processed by solaris()
  if ( defined $confs[10] && $confs[10] eq "N" && $type ne "UX-Solaris" ) {
    $nmon_lines++;
    return $confs[3];
  }

  $general_type = $type if $general_type ne "as400";

  if ( $type eq "Linux" ) {
    return &linux( $xormon, $line, $ip_address );
  }
  elsif ( substr( $type, 4, 1 ) eq "-" && substr( $type, 8, 1 ) eq "*" ) {
    return &power( $xormon, $line, $ip_address, $protocol );
  }
  elsif ( $type eq "Docker" || $type eq "Docker-container" ) {
    return &docker( $xormon, $line, 'container' );
  }
  elsif ( $type eq "Docker-volume" ) {
    return &docker( $xormon, $line, 'volume' );
  }
  elsif ( $type eq "HYPERV" ) {
    return &store_data_63( $xormon, \$line );
  }
  elsif ( $type =~ /Solaris|SOLARIS/ ) {
    return &solaris( $xormon, $line, $ip_address, $type );
  }
  elsif ($using_compress && ($line =~ /^compressed:string:follows/)) {
    $line =~ s/^compressed:string:follows://;
    $line =~ s/\|/\n/g;
    $line =~ s/---svislitko---/\|/g;
    $line = uncompress($line);
    my @coming_data = ();
    @coming_data = split( /\n/, $line );
    # print "656 \@coming_data @coming_data\n";
    my $lines = scalar @coming_data;
    # Xormon::log("659 \@coming_data has $lines \$lines \$ip_address $ip_address \$protocol $protocol\n @coming_data");

    my $return_value = "";
    for my $i (0 .. $#coming_data) { # here can be 1 or more lines if bulk data came
      my $line = $coming_data[$i];
      chomp($line);

      my @parts = split( '\|', $line );
      #if ( !defined $parts[1] ) {
        #Xormon::error("667 not defined \$parts[1] \$ip_address $ip_address:$line,"); #not necessary
      #}
      my @confs = split( ':', $parts[0] );

      # Xormon::log("671 process_line \$ip_address $ip_address:$line,");
      my $type = $confs[0];

      # test NMON & refuse it
      # LINUX-RedHat:vm-jindra:0:1718920803:Fri Jun 21 00:00:03 2024 version 6.11-0::300::N:mem:::3865497.6
      if ( defined $confs[10] && $confs[10] eq "N" && $type ne "UX-Solaris" ) {
        $return_value = $confs[3];
      }
      if ( $type eq "Linux" ) {
        $return_value = &linux( $xormon, $line, $ip_address );
      }
      elsif ( substr( $type, 4, 1 ) eq "-" && substr( $type, 8, 1 ) eq "*" ) {
        $return_value = &power( $xormon, $line, $ip_address, $protocol );
      }
      elsif ( $type eq "Docker" || $type eq "Docker-container" ) {
        $return_value = &docker( $xormon, $line, 'container' );
      }
      elsif ( $type eq "Docker-volume" ) {
        $return_value = &docker( $xormon, $line, 'volume' );
      }
      elsif ( $type eq "HYPERV" ) {
        $return_value = &store_data_63( $xormon, \$line );
      }
      elsif ( $type =~ /Solaris|SOLARIS/ ) {
        $return_value =  &solaris( $xormon, $line, $ip_address );
      }
      else {
        Xormon::log("698 unknown type my \$read_rec $read_rec $type\n");    # \$line $line\n");
        Xormon::error("698 unknown type $type\nline $line\n\$last_but_one_line $last_but_one_line\n");
        $return_value = "";
      }
    }
    return $return_value;
  }
  else {
    Xormon::log("706 unknown type my \$read_rec $read_rec $type\n");    # \$line $line\n");
    Xormon::error("706 unknown type $type\nline $line\n\$last_but_one_line $last_but_one_line\n");
    return ();
  }
}

sub process_limits {
  my ( $cmd, $limit, $ps_all_tmp ) = @_;
  my @ps_all   = @{$ps_all_tmp};
  my $ps_count = 0;
  foreach my $ps_line (@ps_all) {
    if ( $ps_line =~ m/$cmd/ && $ps_line !~ m/grep/ ) {
      $ps_count++;
    }
  }

  if ( $ps_count > $limit ) {
    return 1;
  }
  return 0;
}

sub solaris {
  my $xormon     = shift;
  my $line       = shift;
  my $ip_address = shift;
  my $type       = shift;
  #my %perf;
  #my %conf;
  #my @architecture;
  #my %counter_data;
  #my %last_agent_counter_data = ();
  #my $last_agent_counter_data_file;
  #my $hashref = \%counter_data;

  my @parts = split( '\|', $line, 2 );
  my @confs = split( ':',  $parts[0] );

  # Data from CDOM example
  # Solaris11:<ldom_name>:cdom/<uuid_cdom>/<host_id>:1718094721:Tue Jun 11 10:32:01 2024 version 7.00-0:

  # Data from LDOM under CDOM example
  # <name>_ldom:<uuid_ldom>/<host_id>:active:256:412316860416:2.0:41966532:2.0::

  # Data from ZONE
  # Solaris11:zone01:zone/-/860cfd96:1729592488

  # mem:::32898904:28391560:4507344:0:0:16366352.8125:
  # pgs:::0:0:32767:0.0:::
  # cpu:::0:1:0:0:::
  # san_l:b7a7d20e-dc35-e588-7984-4420fa45a8:c0:0:117000:0.0:17.5:::
  # san_tresp:b7a7d20e-dc35-e588-7984-4420fa45a8:c0:2.8::::::
  # san_l:b7a7d20e-dc35-e588-7984-4420fa45a8:c10:9083100:1395300:233.4:78.5:::
  # san_tresp:b7a7d20e-dc35-e588-7984-4420fa45a8:c10:1.0::::::
  # total/b7a7d20e-dc35-e588-7984-4420fa45a8:U:33554432:0.46:0.72:12652853:37.70:19.78:0.38:
  # system/b7a7d20e-dc35-e588-7984-4420fa45a8:U:33554432:0.32:0.50:11366541:33.87:17.70:U:
  # global/b7a7d20e-dc35-e588-7984-4420fa45a8:U:33554432:0.13:0.21:1286312:3.83:2.07:0.38:
  # netstat:b7a7d20e-dc35-e588-7984-4420fa45a8/865d12c8:net8:0:0:0:0:::
  # netstat:b7a7d20e-dc35-e588-7984-4420fa45a8/865d12c8:net7:0:0:0:0:::
  # path_sol:5000c500179bc65b/c0t5000C500179BC65Bd0s2/SEAGATE/ST914603SSUN146G/0868/unknowntype/no/shortest-path:0/:no/:OK/:::::
  #print "=======PARTS=============\n";
  #print "@parts\n";
  #print "=======CONFS=============\n";
  #print "@confs\n";

  my $type_of_solaris = $confs[0];
  my $ldom_name       = $confs[1];

  # time
  my $time            = $confs[3];
  my $type_of_ldom    = "";
  my $id              = "";
  my $host_id         = "";
  my $uuid            = "";
  my $subsystem_zone  = "";

  if ($confs[2]=~ /\//){
    ($type_of_ldom,$id,$host_id) = split ("/",$confs[2]);
    if ($host_id =~ /^0+$/) {
      my $hash_key = Xormon::create_hash_key("$ldom_name" . "$type_of_ldom"); $hash_key = lc($hash_key);
      $host_id = $hash_key;
    }
  }

  if ( $type_of_ldom eq "no_ldom" ) {
    $uuid = "Solaris_" . "$id" . "_osagent";
  }
  elsif (($id eq "-" || $id eq "") && $type_of_ldom ne "zone") { # when Solaris does not provide uuid info (UX-Solaris has none at all)
    my $hash_key = Xormon::create_hash_key("Solaris".$ldom_name); $hash_key = lc($hash_key);
    $id          = $hash_key;
    $uuid = "Solaris_" . "$id" . "_osagent";
  }
  elsif ($type_of_ldom eq "zone") {
    my $hash_key = Xormon::create_hash_key("Solaris".$ldom_name); $hash_key = lc($hash_key);
    $id          = $hash_key;
    $uuid = "Solaris_" . "$id" . "_osagent_zone";
    $subsystem_zone = "_zone";
  }
  else{
    $uuid = "Solaris_" . $id;
  }

  my @metrics = ();
  if ( defined $parts[1] ) {
    @metrics = split( ':', $parts[1] );
    shift @metrics;
    shift @metrics;
    shift @metrics;
    shift @metrics;    # so start with the first atom info most probably with 'mem'
  }
  elsif ( $parts[0] =~ /^.*?:N:(.*)$/ ) {    # UX-Solaris (NMON) has no '|', atoms follow the 'N' flag
    @metrics = split( ':', $1 );
  }

  # CPU and MEM from CDOM (this data is only provided by the CDOM)
  # CDOM provided data about LDOMs too
  my %cpu       = ();
  my %mem       = ();
  my %perf_test = ();

  # Sometime LDOM does not have data about CPU/MEM, so we have to modify the uuid
  my (@index_arr) = grep { $metrics[$_] =~ /_ldom/ } (0 .. @metrics-1);
  if ($type_of_ldom ne "zone") {
    if (!@index_arr) {
      $uuid = "Solaris_" . "$id" . "_osagent";
    }
  }
  Xormon::log( "201 \$uuid $uuid from $ip_address ($type_of_solaris,$ldom_name,$type_of_ldom)\n") if ($print_solaris_data);

  # conf data
  my @split1 = split( / version /, $line );
  my @split2 = split( /:/,         $split1[1] );    # not /:|:/ just /:/
                                                    # version of lpar2rrd-agent.pl
  if ( defined $split2[0] ) {
    $conf{$uuid}{version} = $split2[0];
  }
  if ($type_of_ldom =~ /cdom|ldom/ && defined $host_id){
    $conf{$uuid}{host_id} = $host_id;
  }
  my $mapping_zone = ( defined $host_id && $host_id ne "" ) ? $xormon->solarisZoneMapping($host_id, $ldom_name) : {};    # UX-Solaris has no host_id

  $conf{$uuid}{ip_address} = $ip_address;
  #print "====================MAPPING ZONE from $host_id, $ldom_name, $type_of_ldom========================\n";
  #print Dumper $mapping_zone;
  #print "=======================================================================================\n";


  #$last_agent_counter_data_file = "$TMPDIR/" . "$uuid" . ".storable";
  #$hashref                      = retrieve($last_agent_counter_data_file) if -f $last_agent_counter_data_file;
  #%counter_data                 = %{$hashref};
  $last_agent_counter_data_file = "$TMPDIR/" . "$uuid" . ".storable";
  eval {
    if (-f $last_agent_counter_data_file and (-s $last_agent_counter_data_file > 0)) {
      my $hashref = "";
      $hashref = Storable::retrieve($last_agent_counter_data_file);
      %counter_data = %{$hashref} if defined $hashref and $hashref ne "";
      unlink ($last_agent_counter_data_file) or Xormon::error("Cannot delete the file $last_agent_counter_data_file");
    }
  };
  if ($@) {
    chomp $@;
    Xormon::error("$@, file will be deleted");
    unlink ($last_agent_counter_data_file) or Xormon::error("Cannot delete the file $last_agent_counter_data_file");
  }

  # LDOM data
  my $type_ldom = "";
  foreach my $index (@index_arr) {
    if ( $index % 9 > 0 ) {    # skip possible coincidence
      Xormon::log("skip coincidence \$index $index $metrics[$index+0],$metrics[$index+1],$metrics[$index+2],$metrics[$index+3],$metrics[$index+4]");
      next;
    }

    # <name>_ldom:a7600e-dc25-e478-0284-85661152dfb7/865504c8:active:64:34359738368:1.3:41973190:1.3::
    # LDOM arch
    my $label_ldom_name = $metrics[ $index + 0 ];
    $label_ldom_name =~ s/_ldom//g;
    my ( $uuid_ldom, $host_id ) = split( "/", $metrics[ $index + 1 ] );
    $uuid_ldom = "Solaris_" . "$uuid_ldom";
    if ( $label_ldom_name ne "$ldom_name" ) {    # only LDOMs to arch
      $type_ldom = "ldom";
      my %ldom_arch = (
        "item_id"   => $uuid_ldom,
        "label"     => $label_ldom_name,
        "hw_type"   => "solaris",
        "subsystem" => "ldom",
        "parents"   => [$uuid]             # CDOM uuid
      );
      push( @architecture, \%ldom_arch );
    }
    else {    # Architecture for CDOM
      $type_ldom = "cdom";
      my %cdom_arch = (
        "item_id"   => $uuid,
        "label"     => $ldom_name,
        "hw_type"   => "solaris",
        "subsystem" => "cdom",
        "parents"   => []
      );
      push( @architecture, \%cdom_arch );
    }
    if ( Xormon::isdigit( $metrics[ $index + 3 ] ) and Xormon::isdigit( $metrics[ $index + 5 ] ) and Xormon::isdigit( $metrics[ $index + 4 ] ) ) {
      $perf{'solaris'}{$type_ldom}{$uuid_ldom}{$time}{'virtual_cpu'}      = $metrics[ $index + 3 ];
      $conf{"$uuid"}{"cpu_count"} = $metrics[$index+3];
      $perf{'solaris'}{$type_ldom}{$uuid_ldom}{$time}{'cpu_utilization'}  = $metrics[ $index + 5 ];
      $perf{'solaris'}{$type_ldom}{$uuid_ldom}{$time}{'memory_allocated'} = $metrics[ $index + 4 ];
    }
    else {
      Xormon::error("Solaris $uuid($ldom_name) $time agent cpu/mem($type_ldom data) not number data $metrics[$index+3] $metrics[$index+5] $metrics[$index+4]");
    }
  }

  # CPU OS
  my %cpu_os = ();
  (@index_arr) = grep { $metrics[$_] eq 'cpu' } ( 0 .. @metrics - 1 );
  foreach my $index (@index_arr) {
	  if ($index % 9 > 0) { # skip possible coincidence
		  Xormon::log("skip coincidence \$index $index $metrics[$index+0],$metrics[$index+1],$metrics[$index+2],$metrics[$index+3],$metrics[$index+4]");
		  next;
	  }
    my $uuid_os_agent = "Solaris_" . "$id" . "_osagent" . "$subsystem_zone";
    my %os_agent_arch = (
      "item_id" => $uuid_os_agent,
      "label" => $ldom_name,
      "hw_type" => "solaris",
      "subsystem" => "osagent" . "$subsystem_zone",
      "parents" => []
    );
    if ($type_of_ldom ne "zone"){
      push(@architecture, \%os_agent_arch);
    }
	  if (Xormon::isdigit($metrics[$index+3]) and Xormon::isdigit($metrics[$index+4]) and Xormon::isdigit($metrics[$index+5])) {
      %cpu_os = (
        "cpu_idle"     => ( 100 - ( $metrics[ $index + 3 ] + $metrics[ $index + 4 ] + $metrics[ $index + 5 ] ) ),
        "cpu_entitled" => $metrics[ $index + 3 ],
        "cpu_system"   => $metrics[ $index + 4 ],
        "cpu_user"     => $metrics[ $index + 5 ],
        "cpu_wait"     => $metrics[ $index + 6 ]
      );
    }
    else {
      Xormon::error("Solaris $uuid($ldom_name) $time agent cpu not number data $metrics[$index+3] $metrics[$index+4] $metrics[$index+5]");
    }
    if (defined $metrics[ $index + 7 ] && $metrics[ $index + 7 ] ne '') {
      $conf{"$uuid"}{"uptime"} = $metrics[$index+7];
    }
  }

  #print Dumper \%cpu_os;

  # CPU QUEUE
  my %cpu_queue = ();
  (@index_arr) = grep { $metrics[$_] eq 'queue_cpu' } ( 0 .. @metrics - 1 );
  foreach my $index (@index_arr) {
    if ( $index % 9 > 0 ) {    # skip possible coincidence
      Xormon::log("skip coincidence \$index $index $metrics[$index+0],$metrics[$index+1],$metrics[$index+2],$metrics[$index+3],$metrics[$index+4]");
      next;
    }
    if ( Xormon::isdigit( $metrics[ $index + 3 ] ) and Xormon::isdigit( $metrics[ $index + 4 ] ) and Xormon::isdigit( $metrics[ $index + 5 ] ) ) {
      %cpu_queue = (
        "load"      => $metrics[ $index + 3 ],
        "virtual_p" => $metrics[ $index + 4 ],
        "blocked_p" => $metrics[ $index + 5 ]
      );

      if ( Xormon::isdigit($cpu_queue{"load"}) and Xormon::isdigit($cpu_queue{"virtual_p"}) and $cpu_queue{"virtual_p"} > 0 ) {
         $cpu_queue{"load_avrg_perc"} = ($cpu_queue{"load"} / $cpu_queue{"virtual_p"}) * 100;
      }
    }
    else {
      Xormon::error("Solaris $uuid($ldom_name) $time agent cpu queue not number data $metrics[$index+3] $metrics[$index+4] $metrics[$index+5]");
    }
  }

  #print Dumper \%cpu_queue;

  # MEM
  my %mem_os = ();
  (@index_arr) = grep { $metrics[$_] eq 'mem' } ( 0 .. @metrics - 1 );
  foreach my $index (@index_arr) {
    if ( $index % 9 > 0 ) {    # skip possible coincidence
      Xormon::log("skip coincidence \$index $index $metrics[$index+0],$metrics[$index+1],$metrics[$index+2],$metrics[$index+3],$metrics[$index+4]");
      next;
    }

    #print "$index $metrics[$index+0],$metrics[$index+1],$metrics[$index+2],$metrics[$index+3],$metrics[$index+4],$metrics[$index+5],$metrics[$index+8]\n";
    if ( Xormon::isdigit( $metrics[ $index + 3 ] ) and Xormon::isdigit( $metrics[ $index + 4 ] ) and Xormon::isdigit( $metrics[ $index + 5 ] ) and Xormon::isdigit( $metrics[ $index + 8 ] ) ) {
      %mem_os = (
        "mem_size"          => Xormon::returnBytes( $metrics[ $index + 3 ], "KB" ),
        "mem_used"          => Xormon::returnBytes( $metrics[ $index + 4 ], "KB" ) - Xormon::returnBytes( $metrics[ $index + 8 ], "KB" ),
        "mem_free"          => Xormon::returnBytes( $metrics[ $index + 5 ], "KB" ),
        "mem_in_use_client" => Xormon::returnBytes( $metrics[ $index + 8 ], "KB" ),
        "mem_percent"  => ((Xormon::returnBytes($metrics[$index + 4], "kiB") - Xormon::returnBytes($metrics[$index + 8], "kiB")) / Xormon::returnBytes($metrics[$index + 3], "kiB")) * 100,
      );
      if ( Xormon::isdigit( $metrics[ $index + 3 ] ) ) {
        $conf{"$uuid"}{"mem_total"} = Xormon::returnBytes( $metrics[ $index + 3 ], "kiB" );
      }
    }
    else {
      Xormon::error("Solaris $uuid($ldom_name) $time agent mem not number data $metrics[$index+3] $metrics[$index+4] $metrics[$index+5] $metrics[$index+8]");
    }
  }

  #print Dumper \%mem_os;

  # Solaris pool
  (@index_arr) = grep { $metrics[$_] eq 'pool-sol' } ( 0 .. @metrics - 1 );
  foreach my $index (@index_arr) {
    if ( $index % 9 > 0 ) {    # skip possible coincidence
      Xormon::log("skip coincidence \$index $index $metrics[$index+0],$metrics[$index+1],$metrics[$index+2],$metrics[$index+3],$metrics[$index+4]");
      next;
    }
    #print "$type_of_ldom,$ldom_name,$metrics[$index+0],$metrics[$index+1],$metrics[$index+2]\n";
    my (@index_arr) = grep { $metrics[$_] =~ /_ldom/ } (0 .. @metrics-1);
    my $pool_metric = "";
    if (!@index_arr && $type_of_ldom =~ /cdom|ldom/  ) {
      $pool_metric = "pool";
    }
    elsif (@index_arr && $type_of_ldom eq "cdom") {
      $pool_metric = "pool_cdom";
    }
    else {
      $pool_metric = "pool";
    }

    # architecture;
    my $pool_uuid     = "Solaris_" . "$id" . "_$metrics[$index+1]";
    my %sol_pool_arch = (
      "item_id"   => $pool_uuid,
      "label"     => $metrics[ $index + 1 ],
      "hw_type"   => "solaris",
      "subsystem" => $pool_metric,
      "parents"   => [$uuid]
    );
    push( @architecture, \%sol_pool_arch );
    if ( Xormon::isdigit( $metrics[ $index + 3 ] ) and Xormon::isdigit( $metrics[ $index + 4 ] ) and Xormon::isdigit( $metrics[ $index + 5 ] ) ) {
      $perf{'solaris'}{$pool_metric}{$pool_uuid}{$time}{'size'} = $metrics[ $index + 3 ];
      $perf{'solaris'}{$pool_metric}{$pool_uuid}{$time}{'used'} = $metrics[ $index + 4 ];
      $perf{'solaris'}{$pool_metric}{$pool_uuid}{$time}{'load'} = $metrics[ $index + 5 ];
    }
    else {
      Xormon::error("Solaris $uuid($ldom_name) $time agent pool not number data $metrics[$index+3] $metrics[$index+4] $metrics[$index+5]");
    }
  }

  #print Dumper \%cpu_queue;

  # SAN from LDOM
  (@index_arr) = grep { $metrics[$_] eq 'san_l' } ( 0 .. @metrics - 1 );
  foreach my $index (@index_arr) {
    if ( $index % 9 > 0 ) {    # skip possible coincidence
      Xormon::log("skip coincidence \$index $index $metrics[$index+0],$metrics[$index+1],$metrics[$index+2],$metrics[$index+3],$metrics[$index+4]");
      next;
    }
    # check if CDOM or LDOM
    # san_l:b7a7d20e-dc35-e588-7984-4420fa45a8:c0:0:117000:0.0:17.5:::
    my (@index_arr) = grep { $metrics[$_] =~ /_ldom/ } (0 .. @metrics-1);
    my $san_metric = "";
    if (!@index_arr && $type_of_ldom =~ /cdom|ldom/  ) {
      $san_metric = "sanldom";
    }
    elsif (@index_arr && $type_of_ldom eq "cdom") {
      $san_metric = "sancdom";
    }
    else {
      $san_metric = "sanldom";
    }
    my $san_ldom_uuid = "";
    if ( $type_of_ldom eq "no_ldom" ) {
      $san_ldom_uuid = "Solaris_" . "$id" . "_$metrics[$index+2]";
      $san_metric = "sanldom";
    }
    else {
      $san_ldom_uuid = "Solaris_" . "$metrics[$index+1]" . "_$metrics[$index+2]";
    }
    #print "$san_metric---$metrics[ $index + 2 ]---$ldom_name($type_of_ldom---$metrics[$index+3],$metrics[$index+4],$metrics[$index+5],$metrics[$index+6]\n";
    # architecture;
    my %san_ldom_arch = (
      "item_id"   => $san_ldom_uuid,
      "label"     => $metrics[ $index + 2 ],
      "hw_type"   => "solaris",
      "subsystem" => $san_metric,
      "parents"   => [$uuid]
    );
    push( @architecture, \%san_ldom_arch );
    if ( Xormon::isdigit( $metrics[ $index + 3 ] ) and Xormon::isdigit( $metrics[ $index + 4 ] ) and Xormon::isdigit( $metrics[ $index + 5 ] ) and Xormon::isdigit( $metrics[ $index + 6 ] ) ) {
      $perf{'solaris'}{$san_metric}{$san_ldom_uuid}{$time}{'bytes_read'}  = $metrics[ $index + 3 ];
      $perf{'solaris'}{$san_metric}{$san_ldom_uuid}{$time}{'bytes_write'} = $metrics[ $index + 4 ];
      $perf{'solaris'}{$san_metric}{$san_ldom_uuid}{$time}{'io_read'}     = $metrics[ $index + 5 ];
      $perf{'solaris'}{$san_metric}{$san_ldom_uuid}{$time}{'io_write'}    = $metrics[ $index + 6 ];
    }
    else {
      Xormon::error("Solaris $uuid($ldom_name) $time agent san from ldom not number data $metrics[$index+3] $metrics[$index+4] $metrics[$index+5]");
    }
  }

  # SAN response time from LDOM
  my %san_resp_ldom = ();
  (@index_arr) = grep { $metrics[$_] eq 'san_tresp' } ( 0 .. @metrics - 1 );
  foreach my $index (@index_arr) {
    if ( $index % 9 > 0 ) {    # skip possible coincidence
      Xormon::log("skip coincidence \$index $index $metrics[$index+0],$metrics[$index+1],$metrics[$index+2],$metrics[$index+3]");
      next;
    }
    my (@index_arr) = grep { $metrics[$_] =~ /_ldom/ } (0 .. @metrics-1);
    my $san_metric = "";
    if (!@index_arr && $type_of_ldom =~ /cdom|ldom/  ) {
      $san_metric = "sanldom";
    }
    elsif (@index_arr && $type_of_ldom eq "cdom") {
      $san_metric = "sancdom";
    }
    else {
      $san_metric = "sanldom";
    }
    my $san_ldom_uuid = "";
    if ( $type_of_ldom eq "no_ldom" ) {
      $san_metric = "sanldom";
      $san_ldom_uuid = "Solaris_" . "$id" . "_$metrics[$index+2]";
    }
    else {
      $san_ldom_uuid = "Solaris_" . "$metrics[$index+1]" . "_$metrics[$index+2]";
    }
    if ( Xormon::isdigit( $metrics[ $index + 3 ] ) ) {
      $perf{'solaris'}{$san_metric}{$san_ldom_uuid}{$time}{'resp_time'} = $metrics[ $index + 3 ];
    }
    else {
      Xormon::error("Solaris $uuid($ldom_name) $time agent san resp from ldom not number data $metrics[$index+3]");
    }
  }

  # NETSTAT from LDOM
  my %net_ldom       = ();
  my %all_net_ip_s   = ();
  my $net_ip_s       = "";
  (@index_arr) = grep { $metrics[$_] eq 'netstat' } ( 0 .. @metrics - 1 );
  foreach my $index (@index_arr) {
    if ( $index % 9 > 0 ) {    # skip possible coincidence
      Xormon::log("skip coincidence \$index $index $metrics[$index+0],$metrics[$index+1],$metrics[$index+2],$metrics[$index+3]");
      next;
    }

    my $test_id = $metrics[$index+1];
    $test_id =~ s{/.*}{};
    my $net_metric = "";
    if ($test_id eq "$id"){ # test ldom under cdom
      $net_metric = "netcdom";
    }
    else{
      $net_metric = "netldom";
    }

    # netstat:c7b5a20e-dc25-e478-8404-8631a852dfb7/865d12c8:net8:0:0:0:0:::
    my ( $net_uuid, $host_id, $net_ip_address ) = split( "/", $metrics[ $index + 1 ] );
    my $net_ldom_uuid   = "Solaris_" . "$net_uuid" . "_$metrics[$index+2]";
    my $net_parent_uuid = "Solaris_" . "$net_uuid";

    #print "$test_ldom --- $net_ldom_uuid --- $ldom_name ($test_id vs $id) --- $type_of_ldom\n";

    # Configuration
    if (defined $net_ip_address && ! exists $all_net_ip_s{$net_ip_address}) {
      if ($net_ip_address eq "-") {next}
      $all_net_ip_s{$net_ip_address} = $net_ip_address;
      if ($net_ip_s eq "") {
        $net_ip_s = $net_ip_address;
      }
      else {
        $net_ip_s = "$net_ip_s".",$net_ip_address";
      }
    }

    # architecture;
    my %net_ldom_arch = (
      "item_id"   => $net_ldom_uuid,
      "label"     => $metrics[ $index + 2 ],
      "hw_type"   => "solaris",
      "subsystem" => $net_metric,
      "parents"   => [$net_parent_uuid]
    );
    push( @architecture, \%net_ldom_arch );
    my $net_uuid_perf = "Solaris_" . "$net_uuid" . "_$metrics[$index+2]";
    if ( Xormon::isdigit( $metrics[ $index + 3 ] ) and Xormon::isdigit( $metrics[ $index + 4 ] ) and Xormon::isdigit( $metrics[ $index + 5 ] ) and Xormon::isdigit( $metrics[ $index + 6 ] ) ) {
      $perf{'solaris'}{$net_metric}{$net_uuid_perf}{$time}{'ipacket'}     = $metrics[ $index + 3 ];
      $perf{'solaris'}{$net_metric}{$net_uuid_perf}{$time}{'opacket'}     = $metrics[ $index + 5 ];
      $perf{'solaris'}{$net_metric}{$net_uuid_perf}{$time}{'read_bytes'}  = $metrics[ $index + 4 ];
      $perf{'solaris'}{$net_metric}{$net_uuid_perf}{$time}{'write_bytes'} = $metrics[ $index + 6 ];
    }
    else {
      Xormon::error("Solaris $uuid($ldom_name) $time agent netstat from ldom not number data $metrics[$index+3],$metrics[$index+5],$metrics[$index+4],$metrics[$index+6]");
    }
  }

  if ($net_ip_s ne "") {
    $conf{$uuid}{ip_address} = "$net_ip_s";
  }

  # IP saving only when Solaris does not provide netstat
  my $net_ip           = "";
  my %all_net_ip_add   = ();
  (@index_arr) = grep { $metrics[$_] eq 'ip_net' } ( 0 .. @metrics - 1 );
  foreach my $index (@index_arr) {
    if ( $index % 9 > 0 ) {    # skip possible coincidence
      Xormon::log("skip coincidence \$index $index $metrics[$index+0],$metrics[$index+1],$metrics[$index+2],$metrics[$index+3]");
      next;
    }
    if ($metrics[$index+2] eq "$ip_address"){next}
    my $net_ip_address = "$metrics[$index+2]";
    # Configuration
    if (defined $net_ip_address && ! exists $all_net_ip_add{$net_ip_address}) {
      if ($net_ip_address eq "-") {next}
      $all_net_ip_add{$net_ip_address} = $net_ip_address;
      if ($net_ip  eq "") {
        $net_ip  = $net_ip_address;
      }
      else {
        $net_ip  = "$net_ip".",$net_ip_address";
      }
    }
  }

  if ($net_ip ne "") {
    $conf{$uuid}{ip_address} = "$net_ip";
  }


  # VNETSTAT from LDOM
  my %vnet_ldom = ();
  (@index_arr) = grep { $metrics[$_] eq 'vnetstat' } ( 0 .. @metrics - 1 );
  foreach my $index (@index_arr) {
    if ( $index % 9 > 0 ) {    # skip possible coincidence
      Xormon::log("skip coincidence \$index $index $metrics[$index+0],$metrics[$index+1],$metrics[$index+2],$metrics[$index+3]");
      next;
    }

    my $test_id = $metrics[$index+1];
    $test_id =~ s{/.*}{};
    my $net_metric = "";
    if ($test_id eq "$id"){ # test ldom under cdom
      $net_metric = "vnetcdom";
    }
    else{
      $net_metric = "vnetldom";
    }

    # vnetstat:519a073a-5292-47f8-ff23453ac212:ldoms-vsw4.vport1:23:1563:47:342147:::
    my ( $vnet_uuid, $host_id ) = split( "/", $metrics[ $index + 1 ] );
    my $vnet_ldom_uuid   = "Solaris_" . "$vnet_uuid" . "_$metrics[$index+2]";
    my $vnet_parent_uuid = "Solaris_" . "$vnet_uuid";

    # architecture;
    my %vnet_ldom_arch = (
      "item_id"   => $vnet_ldom_uuid,
      "label"     => $metrics[ $index + 2 ],
      "hw_type"   => "solaris",
      "subsystem" => $net_metric,
      "parents"   => [$vnet_parent_uuid]
    );
    push( @architecture, \%vnet_ldom_arch );
    my $vnet_uuid_perf = "Solaris_" . "$vnet_uuid" . "_$metrics[$index+2]";
    if ( Xormon::isdigit( $metrics[ $index + 3 ] ) and Xormon::isdigit( $metrics[ $index + 4 ] ) and Xormon::isdigit( $metrics[ $index + 5 ] ) and Xormon::isdigit( $metrics[ $index + 6 ] ) ) {
      $perf{'solaris'}{$net_metric}{$vnet_uuid_perf}{$time}{'ipacket'}     = $metrics[ $index + 3 ];
      $perf{'solaris'}{$net_metric}{$vnet_uuid_perf}{$time}{'opacket'}     = $metrics[ $index + 5 ];
      $perf{'solaris'}{$net_metric}{$vnet_uuid_perf}{$time}{'read_bytes'}  = $metrics[ $index + 4 ];
      $perf{'solaris'}{$net_metric}{$vnet_uuid_perf}{$time}{'write_bytes'} = $metrics[ $index + 6 ];
    }
    else {
      Xormon::error("Solaris $uuid($ldom_name) $time agent vnetstat from ldom not number data $metrics[$index+3],$metrics[$index+5],$metrics[$index+4],$metrics[$index+6]");
    }
  }

  # PGS
  my %pgs             = ();
  my $INPUT_LIMIT_PGS = 500000;    # 500MB/sec
  (@index_arr) = grep { $metrics[$_] eq 'pgs' } ( 0 .. @metrics - 1 );
  foreach my $index (@index_arr) {
    if ( $index % 9 > 0 ) {        # skip possible coincidence
      Xormon::log("skip coincidence \$index $index $metrics[$index+0],$metrics[$index+1],$metrics[$index+2],$metrics[$index+3],$metrics[$index+4]");
      next;
    }
    if ( Xormon::isdigit( $metrics[ $index + 3 ] ) and Xormon::isdigit( $metrics[ $index + 4 ] ) and Xormon::isdigit( $metrics[ $index + 5 ] ) and Xormon::isdigit( $metrics[ $index + 6 ] ) ) {
      if ( exists $counter_data{$uuid}{time} ) {
        if ( ( $time - $counter_data{$uuid}{time} ) < $max_data_delay ) {    # last data not older x minutes ?
                                                                             # pg1 & pg2 are in 4096 B pages
          %pgs = (
            "pgs1" => min( ( $metrics[ $index + 3 ] - $counter_data{$uuid}{pgs1} ) / 60, $INPUT_LIMIT_PGS ) * 4096,    # page in
            "pgs2" => min( ( $metrics[ $index + 4 ] - $counter_data{$uuid}{pgs2} ) / 60, $INPUT_LIMIT_PGS ) * 4096,    # page out
            "pgs3" => $metrics[ $index + 5 ],                                                                          # paging space
            "pgs4" => $metrics[ $index + 6 ]                                                                           # paging in %
          );
          $pgs{pgs1} = 0 if $pgs{pgs1} < 0;
          $pgs{pgs2} = 0 if $pgs{pgs2} < 0;
        }
        else {
          print "probably longer interval actual: $time last " . $counter_data{$uuid}{time} . " for Linux pgs $uuid\n";
        }
      }
      else {
        print "probably 1st write to Solaris pgs $uuid($ldom_name)\n";
      }

      # save for next run
      $counter_data{$uuid}{pgs1} = $metrics[ $index + 3 ];
      $counter_data{$uuid}{pgs2} = $metrics[ $index + 4 ];
      $counter_data{$uuid}{time} = $time;

      #print Dumper %counter_data;
    }
    else {
      Xormon::error("Solaris $uuid($ldom_name) $time agent pgs not number data $metrics[$index+3] $metrics[$index+4] $metrics[$index+5] $metrics[$index+6]");
    }
  }

  # Solaris zones
  # total/9303b6f8-fcfe-438a-8ab3-98cfff840ff3:U:8388608:0.54:6.83:3210549:38.27:27.88:0.00:
  # standalone (no_ldom) Solaris10 zones don't have LDOM UUID info, so the agent sends
  # "zone_name:host_id:..." (no "/") instead of "zone_name/uuid:...", e.g.:
  # global:421c0e10-51e1-9e80-8ff7-bcf219d259de::0:8.3:0.5::::
  # FS mountpoint/pool fields also contain "/", which can be misdetected as an
  # untagged zone record if the field count drifts onto a %9==0 boundary -- exclude
  # anything that belongs to an FS record first.
  my %claimed_zone_idx = ();
  for my $fs_idx ( grep { $metrics[$_] eq 'FS' } ( 0 .. @metrics - 1 ) ) {
    next if $fs_idx % 9 > 0;    # skip possible coincidence
    $claimed_zone_idx{$_} = 1 for ( $fs_idx .. $fs_idx + 8 );
  }
  (@index_arr) = grep {
    !$claimed_zone_idx{$_} &&
    ( $metrics[$_] =~ /(.*)\// || ( $type_of_ldom eq "no_ldom" && defined $metrics[$_+1] && $metrics[$_+1] eq $id ) )
  } ( 0 .. @metrics - 1 );
  foreach my $index (@index_arr) {
    if ( $index % 9 > 0 ) {    # skip possible coincidence
      next;
    }
    my (@index_arr) = grep { $metrics[$_] =~ /_ldom/ } (0 .. @metrics-1);
    my $zone_metric = "";
    if (!@index_arr && $type_of_ldom =~ /cdom|ldom/  ) {
      $zone_metric = "zone";
    }
    elsif (@index_arr && $type_of_ldom eq "cdom") {
      $zone_metric = "zone_cdom";
    }
    else {
      $zone_metric = "zone";
    }
    my ($zone_name) = split( "/", $metrics[ $index + 0 ] );
    #print "$type,$zone_name,$ldom_name,$metrics[$index+0],$metrics[$index+1],$metrics[$index+2],$metrics[$index+3],$metrics[$index+4],$metrics[$index+5],$metrics[$index+6],$metrics[$index+7],$metrics[$index+8]\n";
    # architecture;
    my $zone_uuid = "Solaris_" . "$id" . "_$zone_name";
    my %zone_arch = (
      "item_id"   => $zone_uuid,
      "label"     => $zone_name,
      "hw_type"   => "solaris",
      "subsystem" => $zone_metric,
      "parents"   => [$uuid]
    );
    push( @architecture, \%zone_arch );
    $conf{$zone_uuid}{SOLARIS_TYPE} = $type;    # "Solaris10" or "Solaris11"
    my $total_memory      = "";
    my $used_memory       = "";
    my $cpu_used_in_cores = "";
    my $cpu_used_in_perc  = "";
    my $net_used_in_perc  = "";
    if ( $metrics[ $index + 8 ] eq "U" ) {
      $metrics[ $index + 8 ] = "";
    }
    my @zone_missing = ();
    if ( $type_of_ldom eq "no_ldom" ) {
      # standalone Solaris10 zone report (no "/" in the name field, see detection above):
      # index+3=zone_id, index+4=memory%, index+5=cpu% -- everything else is unavailable
      if ( Xormon::isdigit( $metrics[ $index + 5 ] ) ) {
        $perf{'solaris'}{$zone_metric}{$zone_uuid}{$time}{'cpu_used_in_perc'} = $metrics[ $index + 5 ];
      }
      else {
        push( @zone_missing, "cpu_used_in_perc" );
      }
      if ( Xormon::isdigit( $metrics[ $index + 4 ] ) ) {
        $perf{'solaris'}{$zone_metric}{$zone_uuid}{$time}{'memory_used_in_perc'} = $metrics[ $index + 4 ];
      }
      else {
        push( @zone_missing, "memory_used_in_perc" );
      }
    }
    elsif ( $type eq "Solaris10" ) {
      # Solaris10 zones only report cpu% and memory%, shifted one position earlier than Solaris11
      if ( Xormon::isdigit( $metrics[ $index + 4 ] ) ) {
        $perf{'solaris'}{$zone_metric}{$zone_uuid}{$time}{'cpu_used_in_perc'} = $metrics[ $index + 4 ];
      }
      else {
        push( @zone_missing, "cpu_used_in_perc" );
      }
      if ( Xormon::isdigit( $metrics[ $index + 5 ] ) ) {
        $perf{'solaris'}{$zone_metric}{$zone_uuid}{$time}{'memory_used_in_perc'} = $metrics[ $index + 5 ];
      }
      else {
        push( @zone_missing, "memory_used_in_perc" );
      }
    }
    else {
      if ( Xormon::isdigit( $metrics[ $index + 2 ] ) ) {
        $perf{'solaris'}{$zone_metric}{$zone_uuid}{$time}{'total_memory'} = Xormon::returnBytes( $metrics[ $index + 2 ], "KB" );
      }
      else {
        push( @zone_missing, "total_memory" );
      }
      if ( Xormon::isdigit( $metrics[ $index + 3 ] ) ) {
        $perf{'solaris'}{$zone_metric}{$zone_uuid}{$time}{'cpu_used_in_cores'} = $metrics[ $index + 3 ];
      }
      else {
        push( @zone_missing, "cpu_used_in_cores" );
      }
      if ( Xormon::isdigit( $metrics[ $index + 4 ] ) ) {
        $perf{'solaris'}{$zone_metric}{$zone_uuid}{$time}{'cpu_used_in_perc'} = $metrics[ $index + 4 ];
      }
      else {
        push( @zone_missing, "cpu_used_in_perc" );
      }
      if ( Xormon::isdigit( $metrics[ $index + 5 ] ) ) {
        $perf{'solaris'}{$zone_metric}{$zone_uuid}{$time}{'used_memory'} = Xormon::returnBytes( $metrics[ $index + 5 ], "KB" );
      }
      else {
        push( @zone_missing, "used_memory" );
      }
      if ( Xormon::isdigit( $metrics[ $index + 6 ] ) ) {
        $perf{'solaris'}{$zone_metric}{$zone_uuid}{$time}{'memory_used_in_perc'} = $metrics[ $index + 6 ];
      }
      else {
        push( @zone_missing, "memory_used_in_perc" );
      }
      if ( Xormon::isdigit( $metrics[ $index + 7 ] ) ) {
        $perf{'solaris'}{$zone_metric}{$zone_uuid}{$time}{'virt_memory_used_in_perc'} = $metrics[ $index + 7 ];
      }
      else {
        push( @zone_missing, "virt_memory_used_in_perc" );
      }
      $perf{'solaris'}{$zone_metric}{$zone_uuid}{$time}{'net_used_in_perc'} = $metrics[ $index + 8 ];
    }
    #if (@zone_missing) {
    #  Xormon::error( "Solaris $uuid($ldom_name) $time agent zone($zone_name) not number data for: " . join( ",", @zone_missing ) . " ($metrics[$index+2] $metrics[$index+3] $metrics[$index+4] $metrics[$index+5] $metrics[$index+6] $metrics[$index+7] $metrics[$index+8])" );
    #}
  }

  # Solaris multipath
  # path_sol:5000c500179bc65b/c0t5000C500179BC65Bd0s2/SEAGATE/ST914603SSUN146G/0868/unknowntype/no/shortest-path:0/:no/:OK/:::::
  my %multi_sol = ();
  (@index_arr) = grep { $metrics[$_] eq 'path_sol' } ( 0 .. @metrics - 1 );    # get all indexes
  foreach my $index (@index_arr) {
    if ( $index % 9 > 0 ) {                                                    # skip possible coincidence
      Xormon::log("skip coincidence \$index $index $metrics[$index+0],$metrics[$index+1],$metrics[$index+2],$metrics[$index+3],$metrics[$index+4]");
      next;
    }

    #print "437 multipath_solaris \$index $index\n";
    my ( $disk_id, $disk_alias, $vendor, $product, $revision, $name_type, $asymmetric, $curr_load_balance ) = split( '/', $metrics[ $index + 1 ] );
    my $string1 = "$metrics[$index+2]";
    my $string2 = "$metrics[$index+3]";
    my $string3 = "$metrics[$index+4]";
    $string1 =~ s|/|,ID:|g;
    $string2 =~ s|/|,Disabled:|g;
    $string3 =~ s|/|,Path:|g;
    $string1 =~ s|,ID:$||g;
    $string2 =~ s|,Disabled:$||g;
    $string3 =~ s|,Path:$||g;
    $multi_sol{$index} = {
      'disk_name'       => $disk_id,
      'disk_alias'      => $disk_alias,
      'path_properties' => "$vendor," . "$product," . "$revision," . "$name_type," . "$asymmetric," . "$curr_load_balance",
      'path_info'       => "ID:$string1" . " Disabled:$string2" . " Path:$string3\n",
    };
  }
  if (%multi_sol) {
    $conf{"$uuid"}{PATHSOL} = encode_json( \%multi_sol );

    #print Dumper \%conf;
  }


  # Solaris err log from /var/adm/messages
  # Jul  8 23:21:46 sol10 mount[2567]: [ID 801593 user.error] 192.168.188.1: : RPC: Rpcbind failure - RPC: Timed out
  # solaris_err:Jul  8 14:34:34:sol10:mount[2567]:user.error:192.168.188.1=====double-colon===== =====double-colon===== RPC=====double-colon===== Rpcbind failure - RPC=====double-colon===== Timed out:
  my @solaris_log_data = ();
  (@index_arr) = grep { $metrics[$_] eq 'sol_err' } ( 0 .. $#metrics );  # get all indexes
  foreach my $index (@index_arr) {
    if ( $index % 9 > 0 ) {  # skip possible coincidence
      Xormon::log("skip coincidence $index $metrics[$index+0],$metrics[$index+1],$metrics[$index+2],$metrics[$index+3],$metrics[$index+4]");
      next;
    }
    if ( defined $metrics[$index+1] && $metrics[$index+1] ne '' && defined $metrics[$index+2] && $metrics[$index+2] ne '') {
      my $time_message = $metrics[$index+1];
      my $message_sys  = $metrics[$index+2];
      my $severity     = $metrics[$index+3];
      $message_sys     =~ s/=====double-colon=====/\:/g;

      push @solaris_log_data, {
        "item_id"   => $uuid,
        "time"      => $time_message,
        "message"   => $message_sys,
        "severity"  => $severity,
      };
    }
  }
  if (@solaris_log_data) {
    #print Dumper @solaris_log_data;
    $xormon->saveLog(\@solaris_log_data);
  }

  # FS:/var:rpool/ROOT/be-name/var:133.88:2.95:87.67:4:::
  # FS:/system/volatile:swap:4.02:0.01:4.01:1:::
  my %fs = ();
  my %fs_perf = ();
  (@index_arr) = grep { $metrics[$_] eq 'FS' } ( 0 .. @metrics - 1 );    # get all indexes
  foreach my $index (@index_arr) {
    if ( $index % 9 > 0 ) {                                              # skip possible coincidence
      Xormon::log("skip coincidence \$index $index $metrics[$index+0],$metrics[$index+1],$metrics[$index+2],$metrics[$index+3],$metrics[$index+4]");
      next;
    }
    $fs{$index} = {
      'mounted_on' => $metrics[ $index + 1 ],
      'label'      => $metrics[ $index + 2 ],
      'total'      => $metrics[ $index + 3 ],
      'used'       => $metrics[ $index + 4 ],
      'available'  => $metrics[ $index + 5 ],
      'usage'      => $metrics[ $index + 6 ]
    };

    my $hash_key_mounted = Xormon::create_hash_key("Solaris".$metrics[$index+1]); $hash_key_mounted = lc($hash_key_mounted);
    my $hash_key_fs      = Xormon::create_hash_key("Solaris".$metrics[$index+2]); $hash_key_fs = lc($hash_key_fs);
    my $ng_uuid_fs    = "$uuid" . "_" . "$hash_key_mounted" . "_" . "$hash_key_fs";

    if ( !exists $fs_arch_list{$ng_uuid_fs} ) {
      $fs_arch_list{$ng_uuid_fs} = "1";
      # architecture;
      my %fs_arch = (
        "item_id"   => $ng_uuid_fs,
        "label"     => $metrics[$index+1],
        "hw_type"   => "solaris",
        "subsystem" => "fs",
        "parents"   => [$uuid]
      );
      push(@architecture, \%fs_arch);
    }
    if ( Xormon::isdigit( $metrics[ $index + 3 ] ) and Xormon::isdigit( $metrics[ $index + 4 ] ) and Xormon::isdigit( $metrics[ $index + 5 ] ) and Xormon::isdigit( $metrics[ $index + 6 ] ) ) {
      %fs_perf = (
        'fs_total'      => $metrics[ $index + 3 ] * 1024 ** 3,
        'fs_used'       => $metrics[ $index + 4 ] * 1024 ** 3,
        'fs_available'  => $metrics[ $index + 5 ] * 1024 ** 3,
        'fs_usage'      => $metrics[ $index + 6 ]
      );
      $conf{"$ng_uuid_fs"}{'mounted_on'} = $metrics[ $index + 1 ];
      $conf{"$ng_uuid_fs"}{'filesystem'} = $metrics[ $index + 2 ];
    }
    else {
      Xormon::error("solaris $uuid $time agent fs not number data $metrics[$index+3] $metrics[$index+4] $metrics[$index+5] $metrics[$index+6]");
    }
    $perf{'solaris'}{'fs'}{$ng_uuid_fs}{$time} = { %fs_perf } if %fs_perf;
  }
  if (%fs) {
    $conf{"$uuid"}{FS_SOL} = encode_json( \%fs );
  }

  my $os_agent_uuid = "Solaris_" . "$id" . "_osagent" . "$subsystem_zone";
  my %solaris_ldom_data = (%cpu_os, %mem_os, %pgs, %cpu_queue);
  if ($type_of_ldom eq "zone"){
    $perf{'solaris'}{'osagent_zone'}{$os_agent_uuid}{$time} = (\%solaris_ldom_data);
  }
  else {
    $perf{'solaris'}{'osagent'}{$os_agent_uuid}{$time} = (\%solaris_ldom_data);
  }

  # Architecture only for zone
  if ($type_of_ldom eq "zone"){
    my %solaris_zone_arch = (
      "item_id"   => $uuid,
      "label"     => $ldom_name,
      "hw_type"   => "solaris",
      "subsystem" => "osagent_zone",
      "parents"   => []
    );

    $solaris_zone_arch{'agent_mapping'} = $mapping_zone->{item_id} if defined $mapping_zone->{item_id};
    #print Dumper \%solaris_zone_arch;
    push( @architecture, \%solaris_zone_arch );
  }

  #print "====ARCH=====\n";
  #print Dumper \@architecture;
  #print "====PERF $ldom_name=====\n";
  #print Dumper %perf;
  #print "====CONF=====\n";
  #print Dumper %conf;
  #save architecture

  return $time;
}

sub linux() {
  my $xormon     = shift;
  my $line       = shift;
  my $ip_address = shift;

  # my %perf; # is global
  # my %conf; # is global
  # my @architecture;
  # my %counter_data;
  # my $last_agent_counter_data_file;

  # It must be there to avoid peaks caused by reseting counters
  my $INPUT_LIMIT_PGS     = 500000;         # 500MB/sec
  my $INPUT_LIMIT_LAN     = 12500000000;    # 125Gbits/sec
  my $INPUT_LIMIT_PCK_LAN = 125000000;      # Packets
  my $INPUT_LIMIT_SAN1    = 12800000000;    # 128Gbits/sec
  my $INPUT_LIMIT_SAN2    = 1000000;        # IOPS

  # Linux:vm-jindra:FF884D56-C6AD-8B59-80DA-337B507DA56B:1699601401:Fri Nov 10 08:30:01 2023 version 6.11-0:|::::
  # mem:::3865536:3064884:800652:-1:462388:2602496:pgs:::9832:36531:3968.99609375:2.4:::lan:ens192:10.22.11.101:5283961007:73939659438:14076119:26233974:::
  # cpu:::0:0:2:0:::st-cpu:::0::::::disk-total:0.00:0.00:0.00:6.50:223095.47:5.24:::queue_cpu:::0.0:4:0::::
  # CPUTOP:412:root:[btrfs-transacti]:2178:2:0:0::linux_cpu:4:2296.878:1:1::::
  # Linux:turda-ThinkCentre-M75q-Gen-2:ad10cc28-b131-11eb-bf90-5a367cb05700:1741676041:Tue Mar 11 07:54:01 2025 version 6.11-0:||::::
  # mem:::7520124:6538068:982056:-1:5172756:1365312:pgs:::1233926:1889667:2047.99609375:60.1:::lan:enp1s0f1:10.22.33.105:940241211:7731467784:4540908:7919059:::
  # lan:wlp2s0:10.22.33.114:19330977:58167639:153163:509138:::cpu:::0:1:4:0:4 days::st-cpu:::0::::::disk-total:6.42:45670.40:0.47:38.02:2008064.00:2.29:::
  # queue_cpu:::0.9:12:0::::linux_cpu:12:4241.608:2:6:AMD Ryzen 5 PRO 4650GE with Radeon Graphics:::

  my @parts = ();
  if (index ($line,"||") > -1) {
    # print "1525 old diff agent\n";
    @parts = split( '\|\|', $line );
  }
  else {
    @parts = split( '\|', $line, 2 );
  }
  my @confs = split( ':',  $parts[0] );

  # time test: data older 2 days are skipped 172800
  # time test: data older 3 hours are skipped 10800
  # enough is 20 minutes
  if ($confs[3] < (time - 1200)) {
    #Xormon::log( "1808 incoming data line time is older 2 days: $confs[3]\n");
    return ($confs[3]);
  }

  # uuid
  my $id = $confs[2];
  if ( !$id ) {
    $id = $confs[1];
  }
  # print "$line\n" if $confs[1] eq "rl9-zfs";
  #uuid and ng_uuid will always be the same
  #unless it is selfmonitoring in docker
  $uuid = "Linux_" . $id;    # is global
  my $ng_uuid = "Linux_" . $id;

  if ( exists $new_agent_ids{$uuid} ) {
    $blocked_by_new_agent = 1;
    Xormon::log("Skipping $uuid: handled by new Linux agent");
    return $confs[3];
  }

  if ( $ip_address eq '127.0.0.1' or $ip_address eq 'localhost' ) {    #for the sake of Brian Frank triplecheck that this is not changed
    $ip_address = '127.0.0.1';
    # $conf{$ng_uuid}{selfmonitoring} = "yes";
    if ( defined $ENV{DOCKER} and $ENV{DOCKER} eq "1" ) {
      $ng_uuid = 'Linux_selfmonitoring';
    }
    $conf{$ng_uuid}{selfmonitoring} = "yes";
  }

  # Xormon::log( "201 \$uuid $uuid from $ip_address\n");

  # get previous conf if exists
  my $conf_file_to_save_snd = "$linux_arch_conf/conf_$uuid.snd";
  my $conf_file_to_save_tmp = "$linux_arch_conf/conf_$uuid.tmp";
  my $hashref_conf          = "";

  # this is done only for 1st data line
  if ( -f $conf_file_to_save_snd ) {
    move $conf_file_to_save_snd, $conf_file_to_save_tmp;
    $hashref_conf = Xormon::read_json("$conf_file_to_save_tmp") || Xormon::log("Cant read file $conf_file_to_save_tmp\n");
  }
  %conf = %$hashref_conf if $hashref_conf;

  my @metrics = split( ':', $parts[1] );
  shift @metrics;
  shift @metrics;
  shift @metrics;
  shift @metrics;                                   # so start with the first atom info most probably with 'mem'

  my $partition_uuid = "";
  my $skytap_uuid    = "";

  my (@index_arr) = grep { $metrics[$_] eq 'system_info' } ( 0 .. @metrics - 1 );
  if (@index_arr){
    foreach my $index (@index_arr) {
      $partition_uuid = "$metrics[$index+1]";
      $partition_uuid = lc($partition_uuid);
    }
  }

  my $agent_uuid;
  if ($first_mapping) {
    $first_mapping = 0;
    $mapping       = $xormon->linuxAgentMapping($id);
    # if you want to see 1st line
    # print "3208 $line\n";

    # sometimes it is neccessary to try big endian uuid format
    if ( !defined $mapping->{item_id} ) {
      my $id_be = "";
      if ( length($id) == 36 ) {
        $id_be = uuid_big_endian_format( $id, '-' );

        # print "332 get big endian uuid for $id is $id_be\n";
        $mapping = $xormon->linuxAgentMapping("$id_be");
      }
    }
    if (!defined $mapping->{item_id} && $partition_uuid ne "") {
      if($partition_uuid =~ /^i-/i){
        $mapping = $xormon->linuxHwTypeMapping($partition_uuid, "aws");
      }else {
        $mapping = $xormon->linuxHwTypeMapping($partition_uuid, "ibmcloud");
      }
    }
    my $resolved_ng_uuid = $xormon->checkLinuxItemID($ng_uuid);
    if (defined $resolved_ng_uuid && $resolved_ng_uuid ne '') {
      $ng_uuid = $resolved_ng_uuid;
    }
  }
  $agent_uuid = $mapping->{item_id} if defined $mapping->{item_id};

  $last_agent_counter_data_file = "$TMPDIR/" . "$uuid" . ".storable";
  eval {
    if (-f $last_agent_counter_data_file and (-s $last_agent_counter_data_file > 0)) {
      my $hashref = "";
      $hashref = Storable::retrieve($last_agent_counter_data_file);
      %counter_data = %{$hashref} if defined $hashref and $hashref ne "";
      unlink ($last_agent_counter_data_file) or Xormon::error("Cannot delete the file $last_agent_counter_data_file");
    }
  };
  if ($@) {
    chomp $@;
    Xormon::error("$@, file will be deleted");
    unlink ($last_agent_counter_data_file) or Xormon::error("Cannot delete the file $last_agent_counter_data_file");
  }

  #print "last \%counter_data\n";
  #print Dumper \%counter_data;

  # label
  my $label     = $confs[1];
  my $host_name = $confs[1]; # hostname
  $client_label = $label;

  # time
  my $time = $confs[3];

  # conf data
  my @split1 = split( / version /, $line );
  my @split2 = split( /:/,         $split1[1] );    # not /:|:/ just /:/
  if ( defined $split2[0] ) {
    $conf{$ng_uuid}{version} = $split2[0];
  }

  $conf{$ng_uuid}{ip_address} = $ip_address;

  if (defined $host_name && $host_name ne '') {
    $conf{$ng_uuid}{hostname} = $host_name;
  }

  # print Dumper ("1602",\@metrics)  if $ip_address eq "10.22.33.105";;
  # linux_info_cpu:4:2296.722:1:1:Intel(R) Xeon(R) CPU E5-2698 v3 @ 2.30GHz:x86_64:2:VMware
  # linux_info_cpu:$cpu_count:$cpu_mhz:$threads_per_core:$cores_per_socket:$model_name:$architecture/$distro_name:$sockets:$hyper_vendor";
  # cpu_core util [alias stog2] = (cpusy + cpuus + cpuwa) * cpu_count / 100
  # see below CPU part
  my $logical_processors = 0;
  (@index_arr) = grep { $metrics[$_] eq 'linux_info_cpu' } ( 0 .. @metrics - 1 );
  foreach my $index (@index_arr) {
    if ( $index % 9 > 0 ) {    # skip possible coincidence
      Xormon::log("skip coincidence \$index $index $metrics[$index+0],$metrics[$index+1],$metrics[$index+2],$metrics[$index+3],$metrics[$index+4],$metrics[$index+5],$metrics[$index+6],$metrics[$index+7],$metrics[$index+8]");
      next;
    }
    if ( Xormon::isdigit( $metrics[ $index + 1 ] ) ) {
      $logical_processors = $metrics[ $index + 1 ];
      $conf{"$ng_uuid"}{"cpu_count"} = $metrics[$index+1];
    }
    else {
      if ($cpu_not_number_data_0 == 0) {
        Xormon::error("Linux $uuid $time agent cpu not number data $metrics[$index+0] $metrics[$index+1]");
        $cpu_not_number_data_0++;
      }
    }
    chomp $metrics[$index+8] if defined $metrics[$index+8];
    # CPU info to configuration (for overview)
    if ( Xormon::isdigit( $metrics[ $index + 2 ] ) ) {
      $metrics[$index+2] = sprintf("%.0f", $metrics[$index+2]);
      $conf{"$ng_uuid"}{"cpu_mhz"} = $metrics[$index+2];
    }
    if ( Xormon::isdigit( $metrics[ $index + 3 ] ) ) {
      $conf{"$ng_uuid"}{"threads_per_core"} = $metrics[$index+3];
    }
    if ( Xormon::isdigit( $metrics[ $index + 4 ] ) ) {
      $conf{"$ng_uuid"}{"cores_per_socket"} = $metrics[$index+4];
    }
    if (defined $metrics[ $index + 5 ] && $metrics[ $index + 5 ] ne '') {
      my ($model_name, $linux_distro) = split('/', $metrics[$index+5], 2);
      $conf{"$ng_uuid"}{"model_name"} = $model_name if $model_name;
      $conf{"$ng_uuid"}{"OS"}         = $linux_distro if $linux_distro;
    }
    if (defined $metrics[ $index + 6 ] && $metrics[ $index + 6 ] ne '') {
      $conf{"$ng_uuid"}{"architecture"} = $metrics[$index+6];
    }
    if (defined $metrics[ $index + 7 ] && Xormon::isdigit( $metrics[ $index + 7 ] ) ) {
      $conf{"$ng_uuid"}{"sockets"} = $metrics[$index+7];
    }
    if (defined $metrics[ $index + 8 ] && $metrics[ $index + 8 ] ne '') {
      if ($metrics[$index + 8] eq '1') { next } # sometimes return "1"
      $conf{$ng_uuid}{"hypervisor_vendor"} = $metrics[ $index + 8 ];
    }
  }

  (@index_arr) = grep { $metrics[$_] eq 'virtualization' } ( 0 .. @metrics - 1 );
  foreach my $index (@index_arr) {
    if (defined $metrics[ $index + 1 ] && $metrics[ $index + 1 ] ne '') {
      $conf{$ng_uuid}{"virtualization"} = $metrics[ $index + 1 ];
    }
  }

  # queue_cpu
  #  "DS:load:GAUGE:$no_time:0:U"
  #  "DS:virtual_p:GAUGE:$no_time:0:U"
  #  "DS:blocked_p:GAUGE:$no_time:0:U"

  my %qca = ();
  (@index_arr) = grep { $metrics[$_] eq 'queue_cpu' } ( 0 .. @metrics - 1 );
  foreach my $index (@index_arr) {
    if ( $index % 9 > 0 ) {    # skip possible coincidence
      Xormon::log("skip coincidence \$index $index $metrics[$index+0],$metrics[$index+1],$metrics[$index+2],$metrics[$index+3],$metrics[$index+4]");
      next;
    }
    if ( Xormon::isdigit( $metrics[ $index + 3 ] ) and Xormon::isdigit( $metrics[ $index + 4 ] ) and Xormon::isdigit( $metrics[ $index + 5 ] ) ) {
      %qca = (
        "load_avrg"          => $metrics[ $index + 3 ],
        "logical_processors" => $metrics[ $index + 4 ],
        "blocked_processes"  => $metrics[ $index + 5 ],
      );
      #if ($logical_processors == 0) {
      #  print "1538 ---------- \$logical_processors $logical_processors\n";
      #}
      $logical_processors = $metrics[ $index + 4 ] if $logical_processors == 0;

      if ( Xormon::isdigit($qca{"load_avrg"}) and Xormon::isdigit($qca{"logical_processors"}) and $qca{"logical_processors"} > 0 ) {
         $qca{"load_avrg_perc"} = ($qca{"load_avrg"} / $qca{"logical_processors"}) * 100;
      }

    }
    else {
      if (! $linux_queue_cpu_not_number) {
        Xormon::error("Linux $uuid $time agent queue_cpu not number (1st occur only logged) data $metrics[$index+3] $metrics[$index+4] $metrics[$index+5]");
        $linux_queue_cpu_not_number++;
      }
    }
  }

  # CPU
  my %cpu = ();
  (@index_arr) = grep { $metrics[$_] eq 'cpu' } ( 0 .. @metrics - 1 );
  foreach my $index (@index_arr) {
    if ( $index % 9 > 0 ) {    # skip possible coincidence
      Xormon::log("skip coincidence \$index $index $metrics[$index+0],$metrics[$index+1],$metrics[$index+2],$metrics[$index+3],$metrics[$index+4]");
      next;
    }
    if ( Xormon::isdigit( $metrics[ $index + 4 ] ) and Xormon::isdigit( $metrics[ $index + 5 ] ) and Xormon::isdigit( $metrics[ $index + 6 ] ) ) {
      %cpu = (
        "cpu_idle" => ( 100 - ( $metrics[ $index + 4 ] + $metrics[ $index + 5 ] + $metrics[ $index + 6 ] ) ),
        "cpu_sys"  => $metrics[ $index + 4 ],
        "cpu_usr"  => $metrics[ $index + 5 ],
        "cpu_wait" => $metrics[ $index + 6 ],
        "cpu_util" => ( $metrics[ $index + 4 ] + $metrics[ $index + 5 ] + $metrics[ $index + 6 ] ),
        "cpu_core" => ( ( $metrics[ $index + 4 ] + $metrics[ $index + 5 ] + $metrics[ $index + 6 ] ) * $logical_processors / 100 )
      );
    }
    else {
      Xormon::error("Linux $uuid $time agent cpu not number data $metrics[$index+4] $metrics[$index+5] $metrics[$index+6]");
    }
    if (defined $metrics[ $index + 7 ] && $metrics[ $index + 7 ] ne '') {
      $conf{"$ng_uuid"}{"uptime"} = $metrics[$index+7];
    }
  }

  # CPU Stolen st-cpu:::0::::::
  (@index_arr) = grep { $metrics[$_] eq 'st-cpu' } ( 0 .. @metrics - 1 );
  foreach my $index (@index_arr) {
    if ( $index % 9 > 0 ) {    # skip possible coincidence
      Xormon::log("skip coincidence \$index $index $metrics[$index+0],$metrics[$index+1],$metrics[$index+2],$metrics[$index+3]");
      next;
    }
    if ( Xormon::isdigit( $metrics[ $index + 3 ] ) ) {

      # $metrics[$index+3] = 15; # for debug
      $cpu{"st_cpu"} = $metrics[ $index + 3 ];
    }
    else {
      Xormon::error("Linux $uuid $time agent st-cpu not number data $metrics[$index+3]");
    }
  }

  # MEM
  my %mem = ();
  (@index_arr) = grep { $metrics[$_] eq 'mem' } ( 0 .. @metrics - 1 );
  foreach my $index (@index_arr) {
    if ( $index % 9 > 0 ) {    # skip possible coincidence
      Xormon::log("skip coincidence \$index $index $metrics[$index+0],$metrics[$index+1],$metrics[$index+2],$metrics[$index+3],$metrics[$index+4]");
      next;
    }

    # rank: size, nuse, free, pin, in_use_work, in_use_clnt
    if ( Xormon::isdigit( $metrics[ $index + 3 ] ) and Xormon::isdigit( $metrics[ $index + 4 ] ) and Xormon::isdigit( $metrics[ $index + 5 ] ) and Xormon::isdigit( $metrics[ $index + 6 ] ) and Xormon::isdigit( $metrics[ $index + 7 ] ) and Xormon::isdigit( $metrics[ $index + 8 ] ) ) {
      %mem = (
        "mem_total"    => Xormon::returnBytes( $metrics[ $index + 3 ], "kiB" ),
        "mem2"         => Xormon::returnBytes( $metrics[ $index + 4 ], "kiB" ),
        "mem_free"     => Xormon::returnBytes( $metrics[ $index + 5 ], "kiB" ),
        "mem4"         => Xormon::returnBytes( $metrics[ $index + 6 ], "kiB" ),
        "mem_used"     => Xormon::returnBytes( $metrics[ $index + 7 ], "kiB" ),
        "mem_fs_cache" => Xormon::returnBytes( $metrics[ $index + 8 ], "kiB" ),
        "mem_util"     => ($metrics[$index + 7] / $metrics[$index + 3]) * 100
      );
    }
    else {
      Xormon::error("Linux $uuid $time agent mem not number data $metrics[$index+3] $metrics[$index+4] $metrics[$index+5] $metrics[$index+6] $metrics[$index+7]");
    }
    # information to configuration for Overview
    if ( Xormon::isdigit( $metrics[ $index + 3 ] ) ) {
      $conf{"$ng_uuid"}{"mem_total"} = Xormon::returnBytes( $metrics[ $index + 3 ], "kiB" );
    }
  }

  # PGS
  my %pgs = ();
  (@index_arr) = grep { $metrics[$_] eq 'pgs' } ( 0 .. @metrics - 1 );
  foreach my $index (@index_arr) {
    if ( $index % 9 > 0 ) {    # skip possible coincidence
      Xormon::log("skip coincidence \$index $index $metrics[$index+0],$metrics[$index+1],$metrics[$index+2],$metrics[$index+3],$metrics[$index+4]");
      next;
    }
    if ( Xormon::isdigit( $metrics[ $index + 3 ] ) and Xormon::isdigit( $metrics[ $index + 4 ] ) and Xormon::isdigit( $metrics[ $index + 5 ] ) and Xormon::isdigit( $metrics[ $index + 6 ] ) ) {
      if ( exists $counter_data{$uuid}{time} ) {
        if ( ( $time - $counter_data{$uuid}{time} ) < $max_data_delay ) {    # last data not older x minutes ?
                                                                             # pg1 & pg2 are in 4096 B pages
          %pgs = (
            "pgs1" => min( ( $metrics[ $index + 3 ] - $counter_data{$uuid}{pgs1} ) / 60, $INPUT_LIMIT_PGS ) * 4096,
            "pgs2" => min( ( $metrics[ $index + 4 ] - $counter_data{$uuid}{pgs2} ) / 60, $INPUT_LIMIT_PGS ) * 4096,
            "pgs3" => $metrics[ $index + 5 ] * 1024 * 1024,
            "pgs4" => $metrics[ $index + 6 ]
          );
          $pgs{pgs1} = 0 if $pgs{pgs1} < 0;
          $pgs{pgs2} = 0 if $pgs{pgs2} < 0;
        }
        else {
          print "267 probably longer interval actual: $time last " . $counter_data{$uuid}{time} . " for Linux pgs $uuid\n";
        }
      }
      else {
        print "519 probably 1st write to Linux pgs $uuid\n";
      }

      # save for next run
      $counter_data{$uuid}{pgs1} = $metrics[ $index + 3 ];
      $counter_data{$uuid}{pgs2} = $metrics[ $index + 4 ];
      $counter_data{$uuid}{time} = $time;
      $conf{$ng_uuid}{pgs}       = $metrics[ $index + 6 ];
    }
    else {
      Xormon::error("Linux $uuid $time agent pgs not number data $metrics[$index+3] $metrics[$index+4] $metrics[$index+5] $metrics[$index+6]");
    }
  }

  # PGS usage per device
  my %pgs_dev_perf = ();

  (@index_arr) = grep { $metrics[$_] eq 'pgs_usage_device' } ( 0 .. @metrics - 1 );

  foreach my $index (@index_arr) {

    my $dev            = $metrics[ $index + 1 ];
    my $pgs_usage_perc = $metrics[ $index + 2 ];

    # unique uuid per device
    my $hash_key_dev = Xormon::create_hash_key("Linux" . $dev);
    $hash_key_dev = lc($hash_key_dev);

    my $ng_uuid_dev = "$ng_uuid" . "_" . "$hash_key_dev";

    # architecture
    if ( !exists $pgs_dev_arch_list{$ng_uuid_dev} ) {
      $pgs_dev_arch_list{$ng_uuid_dev} = "1";

      my %pgs_dev_arch = (
        "item_id"   => $ng_uuid_dev,
        "label"     => $dev,
        "hw_type"   => "linux",
        "subsystem" => "pgs_device",
        "parents"   => [$ng_uuid]
      );
      push( @architecture_pgs, \%pgs_dev_arch );
    }

    if ( Xormon::isdigit($pgs_usage_perc) ) {
      %pgs_dev_perf = (
        'paging_usage_percent' => $pgs_usage_perc
      );
      $pgs_dev_perf{'paging_usage_percent'} = 0 if $pgs_dev_perf{'paging_usage_percent'} < 0;
      # conf (metadata)
      $conf{"$ng_uuid_dev"}{'pgs_device'} = $dev;
      # perf data
      $perf{'linux'}{'pgs_device'}{$ng_uuid_dev}{$time} = { %pgs_dev_perf } if %pgs_dev_perf;
    }
    else {
      Xormon::error("Linux $uuid $time agent pgs_usage_device not number $pgs_usage_perc");
    }
  }

  # JOBS rss is in kBytes
  # data format ":CPUTOP:$pid:$user:$command_out:$time_1_sec:$time_difference:$rss:$vzs\:";
  #              :CPUTOP:109944:lpar2rrd:yes:3635:1792:608:107900::

  (@index_arr) = grep { $metrics[$_] eq 'CPUTOP' } ( 0 .. @metrics - 1 );    # get all indexes
  if ( scalar @index_arr ) {
    my $linux_perf_file = "$TMPDIR/" . "linux_perf_$ng_uuid" . ".storable";

    # print "1347 test if file $linux_perf_file\n";
    if ( -f $linux_perf_file and (-s $linux_perf_file > 0)) {
      # my $hashref = Storable::retrieve("$linux_perf_file");
      my $hashref = "";
      eval {
        $hashref = Storable::retrieve($linux_perf_file);
      };
      if ($@ or !$hashref) {
        Xormon::error("$@ Corrupted storable file $linux_perf_file will be deleted");
        unlink $linux_perf_file;
      }
      unlink "$linux_perf_file" or Xormon::error("cannot remove \$linux_perf_file $linux_perf_file");

# print Dumper ("1349",$hashref_job);
      $perf{"linux"}{"job"} = $$hashref if $hashref;
    }
  }

  # (@index_arr) = grep { $metrics[$_] eq 'CPUTOP' } ( 0 .. @metrics - 1 );    # get all indexes
  foreach my $index (@index_arr) {
    if ( $index % 9 > 0 ) {    # skip possible coincidence
      Xormon::log("skip coincidence \$index $index $metrics[$index+0],$metrics[$index+1],$metrics[$index+2],$metrics[$index+3],$metrics[$index+4]");
      next;
    }

    # print "655 JOBS \$index $index \$metrics[$index] $metrics[$index] $metrics[$index+1]\n";

    if ( !( Xormon::isdigit( $metrics[ $index + 4 ] ) and Xormon::isdigit( $metrics[ $index + 5 ] ) and Xormon::isdigit( $metrics[ $index + 6 ] ) and Xormon::isdigit( $metrics[ $index + 7 ] ) ) ) {

      #Xormon::error("Linux $uuid $time agent job $metrics[$index+1] not number data $metrics[$index+4] $metrics[$index+5] $metrics[$index+6] $metrics[$index+7]");
      #Xormon::error("Linux $uuid $time agent job $metrics[$index+1] not number data $line\n METRICS\n@metrics\n");
      Xormon::error("Linux $uuid $time agent job $metrics[$index+1] not number data");
      next;
    }

    my $uuid_job    = "$uuid" . "_job." . "$metrics[$index+1]";
    my $ng_uuid_job = "$ng_uuid" . "_job." . "$metrics[$index+1]";

    if ( !exists $job_arch_list{$ng_uuid_job} ) {
      $job_arch_list{$ng_uuid_job} = "1";

      # architecture;
      my %job_arch = (
        "item_id"   => $ng_uuid_job,
        "label"     => $metrics[ $index + 1 ],
        "hw_type"   => "linux",
        "subsystem" => "job",
        "parents"   => [$ng_uuid]
      );
      push( @architecture_job, \%job_arch );
    }

    # Configuration
    $conf{$ng_uuid_job}{pid}     = $metrics[ $index + 1 ];
    $conf{$ng_uuid_job}{user}    = $metrics[ $index + 2 ];
    $conf{$ng_uuid_job}{command} = $metrics[ $index + 3 ];

    # time_difference is divided 1/2 an hour because data is scanned every 30 minutes
    # rss from kB changed to B
    my %job_perf = (
      "time_1_sec"      => $metrics[ $index + 4 ],
      "time_difference" => ( $metrics[ $index + 5 ] / 1800 ),
      "rss"             => ( $metrics[ $index + 6 ] * 1024 ),
      "vzs"             => $metrics[ $index + 7 ]
    );
    $perf{'linux'}{'job'}{$ng_uuid_job}{$time} = ( \%job_perf ) if %job_perf;

    # print Dumper ("1389",\%perf);
  }

  # store jobs perf for later sending unlink - it is done only once after finish of communication

  # LAN
  # lan:ens192:10.22.11.101:6001783686:84639757273:16334884:30214499:::
  # lan:ens192:10.22.11.101:6001806237:84639789293:16335048:30214834:::
  # data are COUNTER type so it is necessary to make from them GAUGE type, it is difference 'this_value - last_value'
  # older agents do not send packets - last 2 data are empty (not numbers)

  my %total_lan_perf = ();
  my %all_lan_ip_s   = ();
  my @mac_line       = ();
  my $lan_ip_s = ""; # csv ip_address of all LANs
  my @interfaces;

  (@index_arr) = grep { $metrics[$_] eq 'lan' } ( 0 .. @metrics - 1 );    # get all indexes
  foreach my $index (@index_arr) {
    if ( $index % 9 > 0 ) {                                               # skip possible coincidence
      Xormon::log("skip coincidence \$index $index $metrics[$index+0],$metrics[$index+1],$metrics[$index+2],$metrics[$index+3],$metrics[$index+4]");
      next;
    }

    # print "369 \$index $index \$metrics[$index] $metrics[$index]\n";
    my $uuid_lan    = "$uuid" . "." . "$metrics[$index+1]";
    my $ng_uuid_lan = "$ng_uuid" . "." . "$metrics[$index+1]";

    # architecture;
    if ( !exists $lan_arch_list{$ng_uuid_lan} ) {
      $lan_arch_list{$ng_uuid_lan} = "1";

      my %lan_arch = (
        "item_id"   => $ng_uuid_lan,
        "label"     => $metrics[ $index + 1 ],
        "hw_type"   => "linux",
        "subsystem" => "lan",
        "parents"   => [$ng_uuid]
      );
      push( @architecture_lan, \%lan_arch );
    }
    my $mac_address = "";
    if (defined $metrics[ $index + 7 ] && $metrics[ $index + 7 ] ne ""){
      $mac_address = $metrics[ $index + 7 ];
      $mac_address =~ s/=====double-colon=====/\:/g;
      if ( $mac_address =~ /^([0-9a-fA-F]{2}:){5}[0-9a-fA-F]{2}$/ ) {
        push @mac_line, $mac_address;
      }
    }

    # Configuration
    # $conf{$uuid_lan}{ip} = $metrics[$index+2]; # it is not here
    if (! exists $all_lan_ip_s{$metrics[$index+2]}) {
      $all_lan_ip_s{$metrics[$index+2]} = $metrics[$index+2];
      if ($lan_ip_s eq "") {
        $lan_ip_s = $metrics[$index+2];
      }
      else {
        $lan_ip_s = "$lan_ip_s".",$metrics[$index+2]";
      }
    }

    # MATEJ - INTERFACES
    if ($mac_address ne "" && $lan_ip_s ne "" && $mac_address =~ /^([0-9a-fA-F]{2}:){5}[0-9a-fA-F]{2}$/) {
      push @interfaces, {
        'item_id' => $ng_uuid,
        'interface_name' => $metrics[ $index + 1 ],
        'interface_item_id' => $ng_uuid_lan,
        'ips' => [ split( ',', $metrics[$index+2] ) ], # currently only sends 1 ip address, but in the future it will hopefully send more
        'mac' => $mac_address,
      };
    }

    # "DS:recv_bytes:$ds_mode:$no_time:0:$INPUT_LIMIT_LAN"
    # "DS:trans_bytes:$ds_mode:$no_time:0:$INPUT_LIMIT_LAN"
    # "DS:recv_packets:$ds_mode:$no_time:0:$INPUT_LIMIT_PCK_LAN"
    # "DS:trans_packets:$ds_mode:$no_time:0:$INPUT_LIMIT_PCK_LAN"

    my %lan_perf;
    if ( Xormon::isdigit( $metrics[ $index + 3 ] ) and Xormon::isdigit( $metrics[ $index + 4 ] ) ) {
      if ( exists $counter_data{$uuid_lan}{time} ) {
        if ( ( $time - $counter_data{$uuid_lan}{time} ) < $max_data_delay ) {    # last data not older x minutes ?
          %lan_perf = (
            "trans_bytes" => min( ( $metrics[ $index + 3 ] - $counter_data{$uuid_lan}{trans_bytes} ) / 60, $INPUT_LIMIT_LAN ),
            "recv_bytes"  => min( ( $metrics[ $index + 4 ] - $counter_data{$uuid_lan}{recv_bytes} ) / 60,  $INPUT_LIMIT_LAN )
          );
          $lan_perf{"trans_bytes"} = 0 if $lan_perf{"trans_bytes"} < 0;
          $lan_perf{"recv_bytes"}  = 0 if $lan_perf{"recv_bytes"} < 0;
          if ( exists $total_lan_perf{"received_bytes"} ) {
            $total_lan_perf{"received_bytes"} += $lan_perf{"recv_bytes"};
            $total_lan_perf{"send_bytes"}     += $lan_perf{"trans_bytes"};
          }
          else {
            $total_lan_perf{"received_bytes"} = $lan_perf{"recv_bytes"};
            $total_lan_perf{"send_bytes"}     = $lan_perf{"trans_bytes"};
          }
          if ( Xormon::isdigit( $metrics[ $index + 5 ] ) and Xormon::isdigit( $metrics[ $index + 6 ] ) ) {
            $lan_perf{"trans_packets"} = min( ( $metrics[ $index + 5 ] - $counter_data{$uuid_lan}{trans_packets} ) / 60, $INPUT_LIMIT_PCK_LAN );
            $lan_perf{"recv_packets"}  = min( ( $metrics[ $index + 6 ] - $counter_data{$uuid_lan}{recv_packets} ) / 60,  $INPUT_LIMIT_PCK_LAN );
            $lan_perf{trans_packets}   = 0 if $lan_perf{trans_packets} < 0;
            $lan_perf{recv_packets}    = 0 if $lan_perf{recv_packets} < 0;
          }
        }
        else {
          print "672 probably longer interval actual: $time last " . $counter_data{$uuid_lan}{time} . " for LAN $uuid_lan\n";
        }
      }
      else {
        print "676 probably 1st write to $uuid_lan\n";
      }
      $perf{'linux'}{'lan'}{$ng_uuid_lan}{$time} = ( \%lan_perf ) if %lan_perf;

      # save for next run
      $counter_data{$uuid_lan}{trans_bytes}   = $metrics[ $index + 3 ];
      $counter_data{$uuid_lan}{recv_bytes}    = $metrics[ $index + 4 ];
      $counter_data{$uuid_lan}{trans_packets} = $metrics[ $index + 5 ];
      $counter_data{$uuid_lan}{recv_packets}  = $metrics[ $index + 6 ];
      $counter_data{$uuid_lan}{time}          = $time;
    }
    else {
      Xormon::error("$uuid $time agent lan not number data $metrics[$index+3] $metrics[$index+4]");
    }
  }
  # $conf{$ng_uuid}{ip_address} = $ip_address;
  # print "1732 ".$conf{$ng_uuid}{ip_address}."\n";
  if ($lan_ip_s ne "") {
    $conf{$ng_uuid}{ip_address} = $lan_ip_s;
  }
  # print "1736 ".$conf{$ng_uuid}{ip_address}."\n";
  # MAC address table
  if (@mac_line) {
    my $mac_addresses_string = @mac_line == 1 ? $mac_line[0] : join(',', @mac_line);
    $conf{"$ng_uuid"}{mac_address} = $mac_addresses_string;
    #print "2254 - - - - \$mac_addresses_string $mac_addresses_string\n";
    #this is not probably necessary to do for every line = for every $lan_arch_list{$ng_uuid_lan}
  }

  # SAN
  # san:vscsi0::0:4000:0:1:::
  # san:vscsi1::0:5000:0:1:::
  # vscsi is absolute value (not COUNTER)
  # san:sissas1::0.0:94300:0:21.6:::
  # san:sissas2::0.0:76500:0:9.4:::
  # sissas is absolute value (not COUNTER)
  # san:fcs0:0x20000120FA109998:122204787990:2316970070528:10017993:211681877:::
  # san:fcs1:0x20000120FA109999:126146287845:2397674542592:10039004:220953662:::
  # fcs is COUNTER type so it is necessary to make from them GAUGE type, it is difference 'this_value - last_value'
  # all others than vscsi0/sissas1 are counter ?

  my $longer_interval_error = "";
  my %total_san_perf = ();
  my @san_host_wwns;
  (@index_arr) = grep { $metrics[$_] eq 'san' } ( 0 .. @metrics - 1 );    # get all indexes
  foreach my $index (@index_arr) {
    if ( $index % 9 > 0 ) {                                               # skip possible coincidence
      Xormon::log("skip coincidence \$index $index $metrics[$index+0],$metrics[$index+1],$metrics[$index+2],$metrics[$index+3],$metrics[$index+4]");
      next;
    }
    if ( $metrics[ $index + 1 ] =~ "vscsi" or $metrics[ $index + 1 ] =~ "sissas" ) {

      # print "729 \$index $index \$metrics[$index] $metrics[$index] $metrics[$index+1]\n";
      my $uuid_san = "$ng_uuid" . "." . "$metrics[$index+1]";

      # architecture;
      if ( !exists $san_arch_list{$uuid_san} ) {
        $san_arch_list{$uuid_san} = "1";

        my %san_arch = (
          "item_id"   => $uuid_san,
          "label"     => $metrics[ $index + 1 ],
          "hw_type"   => "linux",
          "subsystem" => "san",
          "parents"   => [$ng_uuid]
        );

        # WWN
        if (defined $metrics[ $index + 2 ] && $metrics[ $index + 2 ] ne '' && $metrics[ $index + 2 ] !~ /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/) {
          my $wwn = $metrics[ $index + 2 ];
          $wwn    =~ s/0x//g;
          $wwn    = Xormon::formatWWN($wwn);
          $san_arch{'wwn'} = $wwn;
          $conf{$uuid_san}{'wwn'} = $wwn;
          push @san_host_wwns, $wwn;
        }
        push( @architecture_san, \%san_arch );

        # print Dumper ("740", \%san_arch);
      }

      # Configuration
      if ($metrics[ $index + 2 ] =~ /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/) {
        $conf{$uuid_san}{ip} = $metrics[ $index + 2 ];
      }

      #"DS:recv_bytes:GAUGE:$no_time:0:$INPUT_LIMIT_SAN1"
      #"DS:trans_bytes:GAUGE:$no_time:0:$INPUT_LIMIT_SAN1"
      #"DS:iops_in:GAUGE:$no_time:0:$INPUT_LIMIT_SAN2"
      #"DS:iops_out:GAUGE:$no_time:0:$INPUT_LIMIT_SAN2"
      # the limit is not necessary JK

      my %san_perf;
      if ( Xormon::isdigit( $metrics[ $index + 3 ] ) and Xormon::isdigit( $metrics[ $index + 4 ] ) and Xormon::isdigit( $metrics[ $index + 5 ] ) and Xormon::isdigit( $metrics[ $index + 6 ] ) ) {
        %san_perf = (
          "recv_bytes"  => $metrics[ $index + 3 ],
          "trans_bytes" => $metrics[ $index + 4 ],
          "iops_read"   => $metrics[ $index + 5 ],
          "iops_write"  => $metrics[ $index + 6 ]
        );
        $perf{'linux'}{'san'}{$uuid_san}{$time} = ( \%san_perf ) if %san_perf;

        if ( exists $total_san_perf{"san_received_bytes"} ) {
          $total_san_perf{"san_received_bytes"} += $san_perf{"recv_bytes"};
          $total_san_perf{"san_send_bytes"}     += $san_perf{"trans_bytes"};
        }
        else {
          $total_san_perf{"san_received_bytes"} = $san_perf{"recv_bytes"};
          $total_san_perf{"san_send_bytes"}     = $san_perf{"trans_bytes"};
        }

        # print Dumper \%perf;
      }
      else {
        Xormon::error("$ng_uuid $time agent san $metrics[$index+1] not number data $metrics[$index+3] $metrics[$index+4] $metrics[$index+5] $metrics[$index+6]");
      }
    }

    # elsif ($metrics[$index+1] =~ "fcs") left_curly # & host are counter, but only fcs has mixed IO in/IO out
    else {
      # print "759 \$index $index \$metrics[$index] $metrics[$index] $metrics[$index+1]\n";
      my $uuid_san = "$ng_uuid" . "." . "$metrics[$index+1]";

      # architecture;
      if ( !exists $san_arch_list{$uuid_san} ) {
        $san_arch_list{$uuid_san} = "1";

        my %san_arch = (
          "item_id"   => $uuid_san,
          "label"     => $metrics[ $index + 1 ],
          "hw_type"   => "linux",
          "subsystem" => "san",
          "parents"   => [$ng_uuid]
        );

        # WWN
        if (defined $metrics[ $index + 2 ] && $metrics[ $index + 2 ] ne '' && $metrics[ $index + 2 ] !~ /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/) {
          my $wwn = $metrics[ $index + 2 ];
          $wwn    =~ s/0x//g;
          $wwn    = Xormon::formatWWN($wwn);
          $san_arch{'wwn'} = $wwn;
          $conf{$uuid_san}{'wwn'} = $wwn;
          push @san_host_wwns, $wwn;
        }
        push( @architecture_san, \%san_arch );
      }

      # Configuration
      if ($metrics[ $index + 2 ] =~ /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/) {
        $conf{$uuid_san}{ip} = $metrics[ $index + 2 ];
      }

      #"DS:recv_bytes:$ds_mode:$no_time:0:$INPUT_LIMIT_SAN1"
      #"DS:trans_bytes:$ds_mode:$no_time:0:$INPUT_LIMIT_SAN1"
      #"DS:iops_in:$ds_mode:$no_time:0:$INPUT_LIMIT_SAN2"
      #"DS:iops_out:$ds_mode:$no_time:0:$INPUT_LIMIT_SAN2"

      ###  !!! Attention !!! data from lpar2rrd-agent.pl iops_in and iops_out are swapped only for fcs, see notice in lpar2rrd-agent.pl
      my %san_perf;
      if ( Xormon::isdigit( $metrics[ $index + 3 ] ) and Xormon::isdigit( $metrics[ $index + 4 ] ) and Xormon::isdigit( $metrics[ $index + 5 ] ) and Xormon::isdigit( $metrics[ $index + 6 ] ) ) {
        if ( exists $counter_data{$uuid_san}{time} ) {
          if ( ( $time - $counter_data{$uuid_san}{time} ) < $max_data_delay ) {    # last data not older x minutes ?
            if ( $metrics[ $index + 1 ] =~ "fcs" ) {
              %san_perf = (
                "recv_bytes"  => min( ( $metrics[ $index + 3 ] - $counter_data{$uuid_san}{recv_bytes} ) / 60,    $INPUT_LIMIT_SAN1 ),
                "trans_bytes" => min( ( $metrics[ $index + 4 ] - $counter_data{$uuid_san}{trans_bytes} ) / 60,   $INPUT_LIMIT_SAN1 ),
                "iops_read"   => min( ( $metrics[ $index + 5 ] - $counter_data{$uuid_san}{recv_packets} ) / 60,  $INPUT_LIMIT_SAN2 ),
                "iops_write"  => min( ( $metrics[ $index + 6 ] - $counter_data{$uuid_san}{trans_packets} ) / 60, $INPUT_LIMIT_SAN2 )
              );
            }
            else {    # for host & other
              %san_perf = (
                "recv_bytes"  => min( ( $metrics[ $index + 3 ] - $counter_data{$uuid_san}{recv_bytes} ) / 60,    $INPUT_LIMIT_SAN1 ),
                "trans_bytes" => min( ( $metrics[ $index + 4 ] - $counter_data{$uuid_san}{trans_bytes} ) / 60,   $INPUT_LIMIT_SAN1 ),
                "iops_write"  => min( ( $metrics[ $index + 5 ] - $counter_data{$uuid_san}{recv_packets} ) / 60,  $INPUT_LIMIT_SAN2 ),
                "iops_read"   => min( ( $metrics[ $index + 6 ] - $counter_data{$uuid_san}{trans_packets} ) / 60, $INPUT_LIMIT_SAN2 )
              );
            }
            $san_perf{trans_bytes} = 0 if $san_perf{trans_bytes} < 0;
            $san_perf{recv_bytes}  = 0 if $san_perf{recv_bytes} < 0;
            $san_perf{iops_write}  = 0 if $san_perf{iops_write} < 0;
            $san_perf{iops_read}   = 0 if $san_perf{iops_read} < 0;

            if ( exists $total_san_perf{"san_received_bytes"} ) {
              $total_san_perf{"san_received_bytes"} += $san_perf{"recv_bytes"};
              $total_san_perf{"san_send_bytes"}     += $san_perf{"trans_bytes"};
            }
            else {
              $total_san_perf{"san_received_bytes"} = $san_perf{"recv_bytes"};
              $total_san_perf{"san_send_bytes"}     = $san_perf{"trans_bytes"};
            }
          }
          else {
            # print "792 probably longer interval actual: $time last " . $counter_data{$uuid_san}{time} . " for $uuid_san\n";
            $longer_interval_error = "792 probably longer interval actual: $time last " . $counter_data{$uuid_san}{time} . " for $uuid_san";
          }
        }
        else {
          print "796 probably 1st write to $uuid_san\n";
        }
        $perf{'linux'}{'san'}{$uuid_san}{$time} = ( \%san_perf ) if %san_perf;

        # save for next run
        $counter_data{$uuid_san}{recv_bytes}    = $metrics[ $index + 3 ];
        $counter_data{$uuid_san}{trans_bytes}   = $metrics[ $index + 4 ];
        $counter_data{$uuid_san}{recv_packets}  = $metrics[ $index + 5 ];
        $counter_data{$uuid_san}{trans_packets} = $metrics[ $index + 6 ];
        $counter_data{$uuid_san}{time}          = $time;
      }
      else {
        Xormon::error("$ng_uuid $time agent san not number data $metrics[$index+3] $metrics[$index+4] $metrics[$index+5] $metrics[$index+6]");
      }
    }
  }
  #Xormon::log("$longer_interval_error") if $longer_interval_error;

  # IOPS, DATA, LATENCY
  # "DS:read_iops:GAUGE:$no_time:0:U"
  # "DS:read_data:GAUGE:$no_time:0:U"
  # "DS:read_latency:GAUGE:$no_time:0:U"
  # "DS:write_iops:GAUGE:$no_time:0:U"
  # "DS:write_data:GAUGE:$no_time:0:U"
  # "DS:write_latency:GAUGE:$no_time:0:U"
  # disk-total:0.00:0.00:0.00:1.70:66355.20:1.95:::
  # disk-total:0.00:0.00:0.00:6.32:272725.33:4.68:::
  my %disk_total_perf = ();
  (@index_arr) = grep { $metrics[$_] eq 'disk-total' } ( 0 .. @metrics - 1 );    # get all indexes, here should be only one
  foreach my $index (@index_arr) {
    if ( $index % 9 > 0 ) {                                                      # skip possible coincidence
      Xormon::log("skip coincidence \$index $index $metrics[$index+0],$metrics[$index+1],$metrics[$index+2],$metrics[$index+3],$metrics[$index+4]");
      next;
    }

    # print "438 \$index $index \$metrics[$index] $metrics[$index],$metrics[$index+1],$metrics[$index+2],$metrics[$index+3],$metrics[$index+4],$metrics[$index+5]\n";
    %disk_total_perf = (
      'read_iops'     => $metrics[ $index + 1 ],
      'read_data'     => $metrics[ $index + 2 ],
      'read_latency'  => $metrics[ $index + 3 ],
      'write_iops'    => $metrics[ $index + 4 ],
      'write_data'    => $metrics[ $index + 5 ],
      'write_latency' => $metrics[ $index + 6 ]
    );
    $conf{"$ng_uuid"}{"disk-total"} = $time;
  }

  # Linux option - disk space
  # capacity_disk_lin:/dev/loop0:3.3G:::::::
  my %disk_hash = ();
  my $total_bytes = 0;
  (@index_arr) = grep { $metrics[$_] eq 'capacity_disk_lin' } ( 0 .. @metrics - 1 );    # get all indexes
  foreach my $index (@index_arr) {
    if ( $index % 9 > 0 ) { # skip possible coincidence
      Xormon::log("skip coincidence \$index $index $metrics[$index+0],$metrics[$index+1],$metrics[$index+2],$metrics[$index+3],$metrics[$index+4]");
      next;
    }
    if (defined $metrics[ $index + 1 ] && $metrics[ $index + 1 ] ne '') {
      $conf{"$ng_uuid"}{"path_disk"} = $metrics[ $index + 1 ];
      if ($metrics[ $index + 1 ] =~ m{^/dev/(?:zd\d+|sr\d+)$}) { # skip ZFS zvols and optical drives
        next;
      }
    }
    my $bytes = 0;
    if (defined $metrics[ $index + 2 ] && $metrics[ $index + 2 ] ne '') {
      my $val = $metrics[ $index + 2 ];
      if ($val =~ /^(\d+(?:\.\d+)?)([KMGT])B?$/i) {
        my ($num, $unit) = ($1, uc($2));
        my %factors = (
          K => 1024,
          M => 1024 ** 2,
          G => 1024 ** 3,
          T => 1024 ** 4,
        );
        $bytes = $num * $factors{$unit};
      }
      $total_bytes += $bytes;
    }
    $disk_hash{$index} = {
      'path_disk'  => $metrics[ $index + 1 ],
      'disk_space' => $bytes
    };
  }
  if (%disk_hash) {
    $conf{"$ng_uuid"}{disk_table} = encode_json( \%disk_hash );
    $conf{"$ng_uuid"}{"disk_space"} = $total_bytes;  # total capacity for Summary
  }

  # FS:/:/dev/hd4:1.00:0.17:0.83:18:::FS:/usr:/dev/hd2:4.00:1.91:2.09:48:::FS:/var:/dev/hd9var:3.00:0.93:2.07:31::: and so on
  # FS:/:/dev/sda3:95.12:76.42:17.91:82:::FS:/home:/dev/sda3:95.12:76.42:17.91:82:::FS:/boot:/dev/sda1:0.99:0.13:0.86:14::
  my %fs = ();
  my %fs_perf = ();
  (@index_arr) = grep { $metrics[$_] eq 'FS' } ( 0 .. @metrics - 1 );    # get all indexes
  foreach my $index (@index_arr) {
    if ( $index % 9 > 0 ) {                                              # skip possible coincidence
      Xormon::log("skip coincidence \$index $index $metrics[$index+0],$metrics[$index+1],$metrics[$index+2],$metrics[$index+3],$metrics[$index+4]");
      next;
    }

    $fs{$index} = {
      'mounted_on' => $metrics[ $index + 1 ],
      'label'      => $metrics[ $index + 2 ],
      'total'      => $metrics[ $index + 3 ],
      'used'       => $metrics[ $index + 4 ],
      'available'  => $metrics[ $index + 5 ],
      'usage'      => $metrics[ $index + 6 ]
    };

    my $hash_key_mounted = Xormon::create_hash_key("Linux".$metrics[$index+1]); $hash_key_mounted = lc($hash_key_mounted);
    my $hash_key_fs      = Xormon::create_hash_key("Linux".$metrics[$index+2]); $hash_key_fs = lc($hash_key_fs);
    my $ng_uuid_fs    = "$ng_uuid" . "_" . "$hash_key_mounted" . "_" . "$hash_key_fs";

    if ( !exists $fs_arch_list{$ng_uuid_fs} ) {
      $fs_arch_list{$ng_uuid_fs} = "1";
      # architecture;
      my %fs_arch = (
        "item_id"   => $ng_uuid_fs,
        "label"     => $metrics[$index+1],
        "hw_type"   => "linux",
        "subsystem" => "fs",
        "parents"   => [$ng_uuid]
      );
      push( @architecture_fs, \%fs_arch );
    }
    if ( Xormon::isdigit( $metrics[ $index + 3 ] ) and Xormon::isdigit( $metrics[ $index + 4 ] ) and Xormon::isdigit( $metrics[ $index + 5 ] ) and Xormon::isdigit( $metrics[ $index + 6 ] ) ) {
      %fs_perf = (
        'fs_total'      => $metrics[ $index + 3 ] * 1024 ** 3,
        'fs_used'       => $metrics[ $index + 4 ] * 1024 ** 3,
        'fs_available'  => $metrics[ $index + 5 ] * 1024 ** 3,
        'fs_usage'      => $metrics[ $index + 6 ]
      );
      $conf{"$ng_uuid_fs"}{'mounted_on'} = $metrics[ $index + 1 ];
      $conf{"$ng_uuid_fs"}{'filesystem'} = $metrics[ $index + 2 ];
    }
    else {
      Xormon::error("Linux $uuid $time agent fs not number data $metrics[$index+3] $metrics[$index+4] $metrics[$index+5] $metrics[$index+6]");
    }
    $perf{'linux'}{'fs'}{$ng_uuid_fs}{$time} = { %fs_perf } if %fs_perf;
  }
  if (%fs) {
    $conf{"$ng_uuid"}{FS} = encode_json( \%fs );
    if (%conf) {

      # my $file_to_save = "$tmpdir/conf_$host_ip"."_$datacenter_uuid"."_$index_from"."_mounted.json";
      # if ( !Xormon::save_as_json( $file_to_save, \%ds_conf ) ) {
      #   error( "Cannot save $file_to_save: " . __FILE__ . ":" . __LINE__ );
      # }
    }
  }

  # MULTIPATH
  # path_lin:compellent-demo02 (36000d3100377ce000000000000000011) dm-3 COMPELNT:size=100G ...:policy=.../:paths.../:OK:::
  my %multi_lin = ();
  (@index_arr) = grep { $metrics[$_] eq 'path_lin' } ( 0 .. @metrics - 1 );    # get all indexes
  foreach my $index (@index_arr) {
    if ( $index % 9 > 0 ) {                                                    # skip possible coincidence
      Xormon::log("skip coincidence \$index $index $metrics[$index+0],$metrics[$index+1],$metrics[$index+2],$metrics[$index+3],$metrics[$index+4]");
      next;
    }
    my ( $alias, $wwid ) = split( /\(/, $metrics[ $index + 1 ] );
    $metrics[ $index + 4 ] =~ s/=====double-colon=====/\:/g;
    $wwid                  =~ s/\(//g;
    $wwid                  =~ s/\)//g;
    $multi_lin{$index} = {
      'wwid'       => $wwid,
      'alias'      => $alias,
      'attributes' => $metrics[ $index + 2 ],
      # newer agents send path groups with their paths in the paths field and leave the policy field empty,
      # older agents send all policy lines (ending with "/") separately from all paths
      'paths'      => ( $metrics[ $index + 3 ] eq '' ? $metrics[ $index + 4 ] : "$metrics[$index+3]$metrics[$index+4]" )
    };
    # older agents don't send this field yet - only set it when a newer agent provides it
    if ( defined $metrics[ $index + 5 ] && $metrics[ $index + 5 ] ne '' ) {
      $multi_lin{$index}{'status'} = $metrics[ $index + 5 ];
    }
  }
  if (%multi_lin) {
    $conf{"$ng_uuid"}{MULTILIN} = encode_json( \%multi_lin );
    save_multipath_hs( $ng_uuid, \%multi_lin, {} );
  }
  else {
    save_no_multipath_hs( $ng_uuid, $conf{$ng_uuid}{version} );
  }

  #Linux syslog - dmesg
  #dmesg:Thu Jul 17 13=====double-colon=====26=====double-colon=====59 2025:Fake test error from lpar2rrd 2025-07-17 13=====double-colon=====07=====double-colon=====44:warn:::::
  my @linux_log_data = ();
  (@index_arr) = grep { $metrics[$_] eq 'dmesg' } ( 0 .. $#metrics );  # get all indexes
  foreach my $index (@index_arr) {
    if ( $index % 9 > 0 ) {  # skip possible coincidence
      Xormon::log("skip coincidence $index $metrics[$index+0],$metrics[$index+1],$metrics[$index+2],$metrics[$index+3],$metrics[$index+4]");
      next;
    }

    if ( defined $metrics[$index+1] && $metrics[$index+1] ne '' && defined $metrics[$index+2] && $metrics[$index+2] ne '' && defined $metrics[$index+3] && $metrics[$index+3] ne '') {
      my $time_message = $metrics[$index+1];
      my $message_sys  = $metrics[$index+2];
      my $severity     = $metrics[$index+3];
      $message_sys     =~ s/=====double-colon=====/\:/g;

      push @linux_log_data, {
        "item_id"   => $ng_uuid,
        "time"      => $time_message,
        "message"   => $message_sys,
        "severity"  => $severity,
      };
    }
  }
  if (@linux_log_data) {
    #print Dumper @linux_log_data;
    $xormon->saveLog(\@linux_log_data);
  }

  # NFSTAT IOSTAT READ
  my %nfs_io_data = ();
  (@index_arr) = grep { $metrics[$_] eq 'nfs_iostat_read' } ( 0 .. @metrics - 1 );
  foreach my $index (@index_arr) {
    if ( $index % 9 > 0 ) {
      Xormon::log("skip coincidence \$index $index $metrics[$index+0],$metrics[$index+1],...");
      next;
    }

    my $mount_point = $metrics[$index+1];
    my $hash_key_mounted = lc(Xormon::create_hash_key("Linux" . $mount_point));
    my $uuid = "$ng_uuid" . "_" . "$hash_key_mounted";

    if ( !exists $nfs_io_arch_list{$uuid} ) {
      $nfs_io_arch_list{$uuid} = "1";

      # architecture
      my %nfs_io_arch = (
        "item_id"   => $uuid,
        "label"     => $mount_point,
        "hw_type"   => "linux",
        "subsystem" => "nfs_iostat",
        "parents"   => [$ng_uuid]
      );
      push(@architecture_nfs_io, \%nfs_io_arch);
    }

    $nfs_io_data{$uuid}{'read_iops'}     = sanitize($metrics[ $index + 2 ]);
    $nfs_io_data{$uuid}{'read_data'}     = sanitize($metrics[ $index + 3 ]) * 1024;
    $nfs_io_data{$uuid}{'read_retrans'}  = sanitize($metrics[ $index + 4 ]);
    $nfs_io_data{$uuid}{'read_exec_ms'}  = sanitize($metrics[ $index + 5 ]);
    $nfs_io_data{$uuid}{'read_queue_ms'} = sanitize($metrics[ $index + 6 ]);
    $nfs_io_data{$uuid}{'read_errors'}   = sanitize($metrics[ $index + 7 ]);
    if ( Xormon::isdigit($metrics[ $index + 6 ]) ) {
      $conf{$uuid}{'has_queue_tab'} = 1;
    } else {$conf{$uuid}{'has_queue_tab'} = 0}
      if ( Xormon::isdigit($metrics[ $index + 7 ]) ) {
      $conf{$uuid}{'has_errors_tab'} = 1;
    } else {$conf{$uuid}{'has_errors_tab'} = 0}
  }

  # NFSTAT IOSTAT WRITE
  (@index_arr) = grep { $metrics[$_] eq 'nfs_iostat_write' } ( 0 .. @metrics - 1 );
  foreach my $index (@index_arr) {
    if ( $index % 9 > 0 ) {
      Xormon::log("skip coincidence \$index $index $metrics[$index+0],$metrics[$index+1],...");
      next;
    }

    my $mount_point = $metrics[$index+1];
    my $hash_key_mounted = lc(Xormon::create_hash_key("Linux" . $mount_point));
    my $uuid = "$ng_uuid" . "_" . "$hash_key_mounted";

    $nfs_io_data{$uuid}{'write_iops'}     = sanitize($metrics[ $index + 2 ]);
    $nfs_io_data{$uuid}{'write_data'}     = sanitize($metrics[ $index + 3 ]) * 1024;
    $nfs_io_data{$uuid}{'write_retrans'}  = sanitize($metrics[ $index + 4 ]);
    $nfs_io_data{$uuid}{'write_exec_ms'}  = sanitize($metrics[ $index + 5 ]);
    $nfs_io_data{$uuid}{'write_queue_ms'} = sanitize($metrics[ $index + 6 ]);
    $nfs_io_data{$uuid}{'write_errors'}   = sanitize($metrics[ $index + 7 ]);
  }

  # Save all nfs (read & write)
  foreach my $uuid (keys %nfs_io_data) {
    $perf{'linux'}{'nfs_iostat'}{$uuid}{$time} = $nfs_io_data{$uuid};
    #print Dumper $nfs_io_data{$uuid};
  }

  my %linux_volumes = ();
  (@index_arr) = grep { $metrics[$_] eq 'linux_lvm' } ( 0 .. @metrics - 1 );
  foreach my $index (@index_arr) {
    if ( $index % 9 > 0 ) {
      Xormon::log("skip coincidence \$index $index $metrics[$index+0],$metrics[$index+1],$metrics[$index+2],$metrics[$index+3]...");
      next;
    }

    my $vg   = $metrics[$index+1];
    my $lv   = $metrics[$index+2];
    my $fs   = $metrics[$index+3];
    my $lun  = $metrics[$index+4];
    my $disk = $metrics[$index+5];
    $lun     = '-' if $lun eq '' || $lun eq 'unknown';
    next unless $vg && $lv && $disk;

    $linux_volumes{$vg}{'disks'}{$disk} = $lun;
    $linux_volumes{$vg}{'logical_volumes'}{$lv}{'filesystem'} = $fs;
    $linux_volumes{$vg}{'logical_volumes'}{$lv}{'_disks_tmp'}{$disk} = 1;
  }
  foreach my $vg (keys %linux_volumes) {
    foreach my $lv (keys %{ $linux_volumes{$vg}{'logical_volumes'} }) {
      $linux_volumes{$vg}{'logical_volumes'}{$lv}{'disks'} =
        [ sort keys %{ $linux_volumes{$vg}{'logical_volumes'}{$lv}{'_disks_tmp'} } ];
      delete $linux_volumes{$vg}{'logical_volumes'}{$lv}{'_disks_tmp'};
    }
  }

  if (%linux_volumes) {
    $conf{"$uuid"}{'linux_volgroup_list'} = encode_json( \%linux_volumes );
  }

  #
  # ZFS MAP PARSING
  #
  my %zfs_map_hash = ();
  my %zfs_table    = ();
  @index_arr = grep { $metrics[$_] eq 'zfs_map' } (0 .. $#metrics);
  foreach my $index (@index_arr) {

    my $pool_name   = $metrics[$index + 1] // '';
    my $mapping_str = $metrics[$index + 2] // '';

    next unless $pool_name;

    # always create pool
    $zfs_map_hash{$pool_name} ||= {
      vdevs    => [],
      disks    => [],
      vdev_map => {},
    };

    $zfs_table{$pool_name}{'vdevs'} ||= {};
    next unless $mapping_str;
    my @vdevs = split /,(?=[^()]*\()/, $mapping_str;

    foreach my $vdev (@vdevs) {
      $vdev =~ s/^\s+|\s+$//g;

      if ( $vdev =~ /^([^()]+)\(([^)]*)\)$/ ) {
        my ($vdev_name, $disk_list) = ($1, $2);
        my @disks = grep { length $_ } split /,/, $disk_list;

        push @{ $zfs_map_hash{$pool_name}{'vdevs'} }, $vdev_name;
        push @{ $zfs_map_hash{$pool_name}{'disks'} }, @disks;

        $zfs_map_hash{$pool_name}{'vdev_map'}{$vdev_name} = \@disks;
        $zfs_table{$pool_name}{'vdevs'}{$vdev_name} = \@disks;
      }
    }
  }
  if (%zfs_table) {
    $conf{"$uuid"}{'ZFS'} = encode_json(\%zfs_table);
  }

  foreach my $pool (sort keys %zfs_map_hash) {
    my $pool_item = "$uuid.$pool";

    # POOL
    push @architecture_zfs_pool, {
      item_id   => $pool_item,
      label     => $pool,
      hw_type   => 'linux',
      subsystem => 'zfs_pool',
      parents   => [$ng_uuid],
    };

    my $vdevs = $zfs_map_hash{$pool}{'vdevs'} // [];
    my $vmap  = $zfs_map_hash{$pool}{'vdev_map'} // {};

    foreach my $vdev (@$vdevs) {

      $vdev =~ s/===forward-slash===/\//g;
      my $vdev_item = "$uuid.$pool.$vdev";
      # VDEV
      push @architecture_zfs_volume, {
        item_id   => $vdev_item,
        label     => $vdev,
        hw_type   => 'linux',
        subsystem => 'zfs_volume',
        parents   => [$pool_item],
      };

      my @disks = @{ $vmap->{$vdev} // [] };

      foreach my $disk (@disks) {
        my $disk_item = "$uuid.$disk";
        # DISK
        push @architecture_zfs_disk, {
          item_id   => $disk_item,
          label     => $disk,
          hw_type   => 'linux',
          subsystem => 'zfs_disk',
          parents   => [$vdev_item],
        };
      }
    }
  }

  #
  # POOL
  #
  my %zfs_pool_data = ();
  (@index_arr) = grep { $metrics[$_] eq 'zfs_pool' } ( 0 .. @metrics - 1 );    # get all indexes
  foreach my $index (@index_arr) {
    if ( $index % 9 > 0 ) {                                                     # skip possible coincidence
      Xormon::log("skip coincidence \$index $index $metrics[$index+0],$metrics[$index+1],$metrics[$index+2],$metrics[$index+3],$metrics[$index+4]");
      next;
    }
    my $uuid_pool    = "$uuid" . "." . "$metrics[$index+1]";
    if ( Xormon::isdigit( $metrics[ $index + 2 ] ) ) {;
      $zfs_pool_data{$uuid_pool}{'memory_size'}           = $metrics[ $index + 2 ];
    }
    if ( Xormon::isdigit( $metrics[ $index + 3 ] ) ) {
      $zfs_pool_data{$uuid_pool}{'memory_allocated'}      = $metrics[ $index + 3 ];
    }
    if ( Xormon::isdigit( $metrics[ $index + 4 ] ) ) {
      $zfs_pool_data{$uuid_pool}{'memory_free'}           = $metrics[ $index + 4 ];
    }
    if ( Xormon::isdigit( $metrics[ $index + 5 ] ) ) {
      $zfs_pool_data{$uuid_pool}{'capacity_used_percent'} = $metrics[ $index + 5 ];
    }
    if ( Xormon::isdigit( $metrics[ $index + 6 ] ) ) {
      $zfs_pool_data{$uuid_pool}{'fragmentation_percent'} = $metrics[ $index + 6 ];
    }
    if (%zfs_map_hash){
      $conf{$uuid}{"zfs-pool"} = $time;
      if ( Xormon::isdigit( $metrics[ $index + 2 ] ) ) {
        $conf{$uuid_pool}{"size-pool"} = sprintf("%.1f", $metrics[$index + 2] / 1024**3);
      }
      if (defined $metrics[ $index + 8 ] && $metrics[ $index + 8 ] ne '') {
        $conf{$uuid_pool}{"health-pool"} = $metrics[$index + 8];
      }
    }
  }

  #
  # POOL IOSTAT
  #
  (@index_arr) = grep { $metrics[$_] eq 'zfs_pool_iostat' } ( 0 .. @metrics - 1 );    # get all indexes
  foreach my $index (@index_arr) {
    if ( $index % 9 > 0 ) {                                                     # skip possible coincidence
      Xormon::log("skip coincidence \$index $index $metrics[$index+0],$metrics[$index+1],$metrics[$index+2],$metrics[$index+3],$metrics[$index+4]");
      next;
    }
    my $uuid_pool    = "$uuid" . "." . "$metrics[$index+1]";
    if ( Xormon::isdigit( $metrics[ $index + 2 ] ) ) {
      $zfs_pool_data{$uuid_pool}{'read_iops'}     = $metrics[ $index + 2 ];
    }
    if ( Xormon::isdigit( $metrics[ $index + 3 ] ) ) {
      $zfs_pool_data{$uuid_pool}{'write_iops'}    = $metrics[ $index + 3 ];
    }
    if ( Xormon::isdigit( $metrics[ $index + 4 ] ) ) {
      $zfs_pool_data{$uuid_pool}{'read_data'}     = $metrics[ $index + 4 ];
    }
    if ( Xormon::isdigit( $metrics[ $index + 5 ] ) ) {
      $zfs_pool_data{$uuid_pool}{'write_data'}    = $metrics[ $index + 5 ];
    }
  }
  # Save all pool data
  foreach my $uuid (keys %zfs_pool_data) {
    $perf{'linux'}{'zfs_pool'}{$uuid}{$time}   = $zfs_pool_data{$uuid};
    #print Dumper $zfs_pool_data{$uuid};
  }
  #
  # VOLUME
  #
  my %zfs_volume_data = ();
  (@index_arr) = grep { $metrics[$_] eq 'zfs_volume' } ( 0 .. @metrics - 1 );    # get all indexes
  foreach my $index (@index_arr) {
    if ( $index % 9 > 0 ) {                                                     # skip possible coincidence
      Xormon::log("skip coincidence \$index $index $metrics[$index+0],$metrics[$index+1],$metrics[$index+2],$metrics[$index+3],$metrics[$index+4]");
      next;
    }
    my ($vdev,$pool) = split /\//, ($metrics[$index+1] // '');
    $vdev =~ s/===forward-slash===/\//g;
    my $uuid_volume = "$uuid.$pool.$vdev";
    if ( Xormon::isdigit( $metrics[ $index + 2 ] ) ) {
      $zfs_volume_data{$uuid_volume}{'memory_allocated'}  = $metrics[ $index + 2 ];
    }
    if ( Xormon::isdigit( $metrics[ $index + 3 ] ) ) {
      $zfs_volume_data{$uuid_volume}{'memory_free'}       = $metrics[ $index + 3 ];
    }
    if ( Xormon::isdigit( $metrics[ $index + 4 ] ) ) {
      $zfs_volume_data{$uuid_volume}{'read_iops'}         = $metrics[ $index + 4 ];
    }
    if ( Xormon::isdigit( $metrics[ $index + 5 ] ) ) {
      $zfs_volume_data{$uuid_volume}{'write_iops'}        = $metrics[ $index + 5 ];
    }
    if ( Xormon::isdigit( $metrics[ $index + 6 ] ) ) {
      $zfs_volume_data{$uuid_volume}{'read_data'}         = $metrics[ $index + 6 ];
    }
    if ( Xormon::isdigit( $metrics[ $index + 7 ] ) ) {
      $zfs_volume_data{$uuid_volume}{'write_data'}        = $metrics[ $index + 7 ];
    }
  }
  # Save all volume data
  foreach my $uuid (keys %zfs_volume_data) {
    $perf{'linux'}{'zfs_volume'}{$uuid}{$time}   = $zfs_volume_data{$uuid};
    #print Dumper $zfs_volume_data{$uuid};
  }

  #
  # DISK
  # zfs_disk:sdb:0:0:0:0:21.0:ONLINE::zfs_disk:sdc:0:0:0:0:21.0:ONLINE::zfs_volume:mirror-1:1282347520:20729359872:0:0:0:0::zfs_disk:sdd:0:0:0:0:21.0:ONLINE::zfs_disk:sde:0:0:0:0:21.0:ONLINE::zfs_disk:sdj:0:0:0:0:21.0:FAULTED::
  my %zfs_disk_data = ();
  (@index_arr) = grep { $metrics[$_] eq 'zfs_disk' } ( 0 .. @metrics - 1 );    # get all indexes
  foreach my $index (@index_arr) {
    if ( $index % 9 > 0 ) {                                                     # skip possible coincidence
      Xormon::log("skip coincidence \$index $index $metrics[$index+0],$metrics[$index+1],$metrics[$index+2],$metrics[$index+3],$metrics[$index+4]");
      next;
    }
    my $uuid_disk    = "$uuid" . "." . "$metrics[$index+1]";
    if ( Xormon::isdigit( $metrics[ $index + 2 ] ) ) {
      $zfs_disk_data{$uuid_disk}{'read_iops'}         = $metrics[ $index + 2 ];
    }
    if ( Xormon::isdigit( $metrics[ $index + 3 ] ) ) {
      $zfs_disk_data{$uuid_disk}{'write_iops'}        = $metrics[ $index + 3 ];
    }
    if ( Xormon::isdigit( $metrics[ $index + 4 ] ) ) {
      $zfs_disk_data{$uuid_disk}{'read_data'}         = $metrics[ $index + 4 ];
    }
    if ( Xormon::isdigit( $metrics[ $index + 5 ] ) ) {
      $zfs_disk_data{$uuid_disk}{'write_data'}        = $metrics[ $index + 5 ];
    }
    if (%zfs_map_hash){
      if ( Xormon::isdigit( $metrics[ $index + 6 ] ) ) {
        $conf{$uuid_disk}{"size-disk"}   = $metrics[$index + 6];
      }
      if (defined $metrics[ $index + 7 ] && $metrics[ $index + 7 ] ne '') {
        $conf{$uuid_disk}{"health-disk"} = $metrics[$index + 7];
      }
    }
  }
  # Save all disk data
  foreach my $uuid (keys %zfs_disk_data) {
    $perf{'linux'}{'zfs_disk'}{$uuid}{$time}   = $zfs_disk_data{$uuid};
    #print Dumper $zfs_disk_data{$uuid};
  }

  #
  # ARCSTAT
  #
  my %zfs_arcstat_data = ();
  (@index_arr) = grep { $metrics[$_] eq 'zfs_arc' } (0 .. @metrics - 1);
  foreach my $index (@index_arr) {
    if ($index % 9 > 0) {
      Xormon::log("skip coincidence \$index $index $metrics[$index+0],$metrics[$index+1],$metrics[$index+2],$metrics[$index+3],$metrics[$index+4]");
      next;
    }
    next unless Xormon::isdigit($metrics[$index + 1]);
    next unless Xormon::isdigit($metrics[$index + 2]);
    next unless Xormon::isdigit($metrics[$index + 3]);
    %zfs_arcstat_data = (
      "hit_percent"  => $metrics[$index + 1],
      "ioh_percent"  => $metrics[$index + 2],
      "miss_percent" => $metrics[$index + 3],
      "l2hit_percent"  => Xormon::isdigit($metrics[$index + 4]) ? $metrics[$index + 4] : undef,
      "l2miss_percent" => Xormon::isdigit($metrics[$index + 5]) ? $metrics[$index + 5] : undef,
      "l2miss_pref"    => Xormon::isdigit($metrics[$index + 6]) ? $metrics[$index + 6] : undef,
    );
  }

  #
  # PSI
  #
  my %psi = ();
  (@index_arr) = grep { $metrics[$_] eq 'psi' } ( 0 .. @metrics - 1 );
  foreach my $index (@index_arr) {
    if ( $index % 9 > 0 ) {    # skip possible coincidence
      Xormon::log("skip coincidence \$index $index $metrics[$index+0],$metrics[$index+1],$metrics[$index+2],$metrics[$index+3],$metrics[$index+4]");
      next;
    }
    if ( Xormon::isdigit( $metrics[ $index + 1 ] ) and Xormon::isdigit( $metrics[ $index + 2 ] ) and Xormon::isdigit( $metrics[ $index + 3 ] ) and Xormon::isdigit( $metrics[ $index + 4 ] ) and Xormon::isdigit( $metrics[ $index + 5 ] ) and Xormon::isdigit( $metrics[ $index + 6 ] ) ) {
      %psi = (
        "psi_cpu_full"      => $metrics[ $index + 1 ],
        "psi_cpu_some"      => $metrics[ $index + 2 ],
        "psi_io_full"       => $metrics[ $index + 3 ],
        "psi_io_some"       => $metrics[ $index + 4 ],
        "psi_memory_full"   => $metrics[ $index + 5 ],
        "psi_memory_some"   => $metrics[ $index + 6 ],
      );
      $conf{$ng_uuid}{"psi-stat"} = $time;
    }
    else {
      Xormon::error("$uuid $time agent psi not number data $metrics[$index+1] $metrics[$index+2] $metrics[$index+3] $metrics[$index+4] $metrics[$index+5] $metrics[$index+6]");
    }
  }

  my %linux_data = ( %cpu, %mem, %pgs, %qca, %disk_total_perf, %total_lan_perf, %total_san_perf, %zfs_arcstat_data, %psi);

  $perf{'linux'}{'server'}{$ng_uuid}{$time} = ( \%linux_data );

  # Architecture
  %linux_arch = (
    "item_id"   => $ng_uuid,
    "label"     => $label,
    "hw_type"   => "linux",
    "subsystem" => "server",
    "parents"   => []
  );
  $linux_arch{'agent_mapping'} = $agent_uuid if $agent_uuid;

  if (scalar @interfaces > 0) {
    $linux_arch{'interfaces'} = \@interfaces;
  }

  # push(@architecture, \%linux_arch);

  #save architecture in upper level
  #save configuration in upper level

  # store counter data for next loop
  if (%perf) {
#
#    if (%counter_data) {
#      if ( Storable::store \%counter_data, "$last_agent_counter_data_file" ) {
#
#        # print "2369 data stored to $last_agent_counter_data_file\n";
#      }
#      else {
#       print "2369 data NOT stored to $last_agent_counter_data_file\n";
#      }
#    }
    return $time;
  }
}

sub power() {
  my $xormon     = shift;
  my $line       = shift;
  my $ip_address = shift;
  my $protocol   = shift;

  #
  # AS400 test
  #
  if ( defined $protocol and $protocol >= 5 and $protocol < 6 ) {
    return as400( $xormon, \$line, $ip_address );
  }
  # test as400
  #
  # my $message ="9117-MMC*44K8102:as401:8:1716235534:May 20 2024 22:05:34.440 version 1.1.8.2024-07-27:2024-07-27::::IFCD0100PAR1:::ETHLINE:Active:ELAN:B6xC5xD5x19x43x02:1:2:IFCD0100PAR2:::1:2:3:4:5:6:IFCD0100PAR1:::ETHLINE:Active:ELAN:B6xC5xD5x19x43x02:1:2:IFCD0100PAR2:::1:2:3:4:5:6";
  # my $as400_res = as400( $xormon, \$message, $ip_address );
  # print Dumper ("2181 as400_res",$as400_res);

  # my %perf; #global
  # my %conf; #global
  # my @architecture;
  my %last_agent_counter_data = ();
  my $last_agent_counter_data_file;
  my %counter_data;
  my $hashref = \%counter_data;
  my $longer_interval_error = "";

  # It must be there to avoid peaks caused by reseting counters
  my $INPUT_LIMIT_PGS     = 500000;         # 500MB/sec
  my $INPUT_LIMIT_LAN     = 12500000000;    # 125Gbits/sec
  my $INPUT_LIMIT_PCK_LAN = 125000000;      # Packets
  my $INPUT_LIMIT_SEA     = 12500000000;    # 125Gbits/sec
  my $INPUT_LIMIT_PCK_SEA = 12500000;       # Packets
  my $INPUT_LIMIT_SAN1    = 12800000000;    # 128Gbits/sec
  my $INPUT_LIMIT_SAN2    = 1000000;        # IOPS

  # 9117-MMC*44K8102:p770-aix2:6:1695016501:Mon Sep 18 07:55:01 2023 version 6.11-0:3724000000|4:p770-aix2:0::mem:::10485760:4415440:6070320:2191056:0:2002468:pgs:::0:0:512:3:::lan:en0:10.22.11.82:6859254716:59387509045:27115214:145955225:::cpu:::0:2:3:0:::san:vscsi0::0:9500:0:2.1:::san_resp:vscsi0::0.0:0.6:::::queue_cpu_aix:::1.6:8:0:0:0:1:lsdisk:hdisk0:0:810000000000:vscsi0:Available:Enabled:::FS:/:/dev/hd4:1.00:0.17:0.83:18:::FS:/usr:/dev/hd2:4.00:1.91:2.09:48:::FS:/var:/dev/hd9var:3.00:0.93:2.07:31:::FS:/tmp:/dev/hd3:3.00:0.11:2.89:4:::FS:/home:/dev/hd1:20.00:1.63:18.37:9:::FS:/admin:/dev/hd11admin:0.12:0.00:0.12:1:::FS:/opt:/dev/hd10opt:2.00:1.18:0.82:59:::FS:/var/adm/ras/livedump:/dev/livedump:0.25:0.00:0.25:1::
  # 9117-MMC*44K8102:Accept:10:1708511161:Wed Feb 21 11:26:01 2024 version 6.11-0:|:Accept:::mem:::51307200:15829376:35477824:-1:2936192:12893184:pgs:::0:0:3071.9375:0.0:::lan:eth0:10.22.11.31:2704726101:10944762449:12951710:145735035:::cpu:::0:0:0:0:546 days::st-cpu:::0::::::disk-total:0.00:0.00:0.00:0.43:7475.20:75.77:::queue_cpu:::0.0:16:0:::1:capacity_disk_lin:/dev/loop0:3.3G:::::::capacity_disk_lin:/dev/sda:30G:::::::capacity_disk_lin:/dev/sdb:50G:::::::FS:/:/dev/mapper/rhel-root:25.98:9.11:16.87:36:::FS:/boot:/dev/sda2:0.99:0.18:0.81:19:::FS:/home:/dev/mapper/compellent--vg-home--lv:49.94:16.39:33.55:33::
  # 9117-MMC*44K8102:Accept:10:1708511401:Wed Feb 21 11:30:01 2024 version 6.11-0:|:Accept:::mem:::51307200:15841152:35466048:-1:2948352:12892800:pgs:::0:0:3071.9375:0.0:::lan:eth0:10.22.11.31:2704730245:10944797595:12951750:145735525:::cpu:::0:0:0:2:546 days::st-cpu:::0::::::disk-total:0.00:0.00:0.00:0.43:6809.60:18056.92:::queue_cpu:::0.3:16:0::::CPUTOP:1:root:/usr/lib/systemd/systemd --switched-root --system --deserialize 21:7784:2:10816:159616::CPUTOP:1167:dbus:/bin/dbus-daemon --system --address=systemd --nofork --nopidfile --systemd-activation:5972:2:5760:7104:
  # 9117-MMC*44K8102:p770-aix3:11:1708512421:Wed Feb 21 11:47:01 2024 version 6.11-0:3724000000|4:p770-aix3:0::mem:::10485760:9968064:517696:2905868:0:6777208:pgs:::0:0:512:4:::lan:en0:10.22.11.84:17123122844:106508390803:142060701:298744338:::cpu:::0:1:2:0:::san:vscsi0::0:18600:0:3.6:::san_resp:vscsi0::0.0:0.6:::::queue_cpu_aix:::1.8:40:0:0:0:1:lsdisk:hdisk0:0:810000000000:vscsi0:Available:Enabled:::FS:/:/dev/hd4:1.00:0.19:0.81:20:::FS:/usr:/dev/hd2:4.00:2.31:1.69:58:::FS:/var:/dev/hd9var:3.00:2.40:0.60:80:::FS:/tmp:/dev/hd3:3.00:1.18:1.82:40:::FS:/home:/dev/hd1:20.00:14.81:5.19:75:::FS:/admin:/dev/hd11admin:0.12:0.00:0.12:1:::FS:/opt:/dev/hd10opt:2.00:1.56:0.44:79:::FS:/var/adm/ras/livedump:/dev/livedump:0.25:0.00:0.25:1::
  # 9105-41B*7889C11:p10-vios:3:1708533060:Wed Feb 21 10:31:00 2024 version 7.60-12:3000000000|8:p10-vios:0::mem:::6291456:6221948:69508:2334132:0:3617944:pgs:::0:0:2048:1:::sea:ent3:ent5:7130605237:103608363317:34955370:112412013:::lan:en5:10.22.11.40:27540973114:109048390904:82202694:132978885:::lan_error:en5:10.22.11.40:0::::::cpu:::0:1:2:0:45 days::san:fcs0:0x20000090FAA05B46:1886879424:215730729472:195521:7392951:::san_error:fcs0:22:::::::san:fcs1:0x20000090FAA05B47:3068027572:239287425024:215865:10851417:::san_error:fcs1:19:::::::san_resp:fcs0::0.0:0.9:::::san_resp:fcs1::0.0:0.9:::::queue_cpu_aix:::0.4:16:0:0:0:1:lsdisk:hdisk2:0:pdisk0:5000d3100377ce22,1000000000000:Available:Enabled:102400:OK:lsdisk:hdisk2:1:pdisk1:5000d3100377ce22,1000000000000:Available:Enabled:102400:OK:lsdisk:hdisk1:0:nvme1:1:Available:Enabled:763097:OK:lsdisk:hdisk0:0:nvme0:1:Available:Enabled:763097:OK:FS:/:/dev/hd4:1.00:0.06:0.94:7:::FS:/usr:/dev/hd2:4.00:2.82:1.18:71:::FS:/var:/dev/hd9var:3.00:0.79:2.21:27:::FS:/tmp:/dev/hd3:5.00:0.00:5.00:1:::FS:/home:/dev/hd1:10.00:0.34:9.66:4:::FS:/admin:/dev/hd11admin:1.00:0.00:1.00:1:::FS:/opt:/dev/hd10opt:1.00:0.04:0.96:5:::FS:/var/adm/ras/livedump:/dev/livedump:1.00:0.00:1.00:1:::FS:/iso:/dev/fslv00:50.00:32.82:17.18:66:::FS:/var/vio/VMLibrary:/dev/VMLibrary:55.00:25.93:29.07:48::
  # next line see cpu::0.03:0:2:2:1:1001 days: cpu_physical
  # 2025-05-22 08:54:18: 901 $line 9117-MMC*44K8102:vios-770:1:1747896240:Thu May 22 08:44:00 2025 version 8.10-0:3724000000|4:vios-770:0::mem:::11796480:7727872:4068608:2294772:0:4683876:pgs:::0:0:1536:1:::sea:ent0:ent8:849963805516:1367819469511:1933229875:2712435751:::sea:ent1:ent9:0:54102487222:0:384567929:::lan:en8:10.22.11.16:2128615889624:1995787885979:4331475333:4325100909:6c=====double-colon=====ae=====double-colon=====8b=====double-colon=====01=====double-colon=====4e=====double-colon=====a0::lan_error:en8:10.22.11.16:2::::::cpu::0.03:0:2:2:1:1001 days::san:fcs0:10000090FA109998:122204787990:2316970070528:10017993:211681877:::san_error:fcs0:204:::::::san_power:fcs0:0:0::::::san:fcs1:10000090FA109999:501278055271:11326244269568:49046895:1064527564:::san_error:fcs1:52:::::::san_power:fcs1:0:0::::::san_resp:fcs0::16.2:0.5:::::san_resp:fcs1::16.2:0.5:::::san:sissas1::0.0:105800:0:25.6:::san_resp:sissas1::0.0:9.8:::::san:sissas2::0.0:356400:0:11.8:::san_resp:sissas2::0.0:9.5:::::queue_cpu_aix:::2.0:4:1:0:0::volumes_list:rootvg:/;/usr;/var;/tmp;/home;/opt;/admin;/var/adm/ras/livedump;/var/vio/VMLibrary:2A1135000C5006B33410F0BST9300653SS03IBMsas:hdisk0:::::volumes_list:rootvg:/;/usr;/var;/tmp;/home;/opt;/admin;/var/adm/ras/livedump;/var/vio/VMLibrary:2A1135000C5006B33410F0BST9300653SS03IBMsas:hdisk0;hdisk1:::::volumes_list:workvg:/workvg-user;/workvg-temp;/workvg-prod:291135000039528217C040AMK3001GRRB03IBMsas:hdisk3:::::volumes_list:rootvg:/;/usr;/var;/tmp;/home;/opt;/admin;/var/adm/ras/livedump;/var/vio/VMLibrary:2A1135000C5006B33410F0BST9300653SS03IBMsas:hdisk0;hdisk1:::::volumes_list:workvg:/workvg-user;/workvg-temp;/workvg-prod:291135000039528217C040AMK3001GRRB03IBMsas:hdisk3:::::volumes_list:comp-vg::3211000377ce-0000000e0ECompellent Vol08COMPELNTfcp:hdisk4:::::volumes_list:rootvg:/;/usr;/var;/tmp;/home;/opt;/admin;/var/adm/ras/livedump;/var/vio/VMLibrary:2A1135000C5006B33410F0BST9300653SS03IBMsas:hdisk0;hdisk1:::::volumes_list:workvg:/workvg-user;/workvg-temp;/workvg-prod:291135000039528217C040AMK3001GRRB03IBMsas:hdisk3;hdisk5:::::volumes_list:comp-vg::3211000377ce-0000000e0ECompellent Vol08COMPELNTfcp:hdisk4:::::volumes_list:rootvg:/;/usr;/var;/tmp;/home;/opt;/admin;/var/adm/ras/livedump;/var/vio/VMLibrary:2A1135000C5006B33410F0BST9300653SS03IBMsas:hdisk0;hdisk1::::
  # skytap example with cpu physical
  # 2025-05-22 09:26:40: 471,skytap_9cc137a630714cb4a3ca304aca945f29,
  # 2025-05-22 09:27:41: 901 $line 9009-22G*7870DC1:vm-88816406-126009301:8:1747898880:Thu May 22 02:28:00 2025 version 6.11-0:2500000000|8:localhost:0::mem:::4194304:1875240:2319064:1536896:0:216716:pgs:::0:0:512:2:::lan:en0:10.0.0.1:464615048:413948971:4164463:4067124:02=====double-colon=====00=====double-colon=====5a=====double-colon=====f4=====double-colon=====76=====double-colon=====38::lan_error:en0:10.0.0.1:0::::::cpu::0.99:0:1:33:0:9 days::san:vscsi0::0:8200:0:2:::san_resp:vscsi0::0.0:0.3:::::san:vscsi1::0:0:0:0:::san_resp:vscsi1::0.0:0.0:::::queue_cpu_aix:::1.4:8:0:0:0::volumes_list:rootvg:/;/usr;/var;/tmp;/home;/opt;/admin;/var/adm/ras/livedump::hdisk0:::::system_info:skytap_88816406-126009301:::::::
  # 2025-05-22 09:27:42: 471,skytap_9cc137a630714cb4a3ca304aca945f29,
  # 2025-05-22 09:27:50: 901 $line 9009-22G*7870DC1:vm-88816406-129738211:10:1747898280:Thu May 22 02:18:00 2025 version 6.11-0:2500000000|8:localhost:0::mem:::4194304:1626244:2568060:1328208:0:186744:pgs:::0:0:512:2:::lan:en0:10.0.0.2:197338346:176609349:1982010:1870646:02=====double-colon=====00=====double-colon=====cb=====double-colon=====33=====double-colon=====8b=====double-colon=====03::lan_error:en0:10.0.0.2:0::::::cpu::1.00:0:1:43:0:5 days::san:vscsi0::0:9300:0:2:::san_resp:vscsi0::0.0:0.3:::::san:vscsi1::0:0:0:0:::san_resp:vscsi1::0.0:0.0:::::queue_cpu_aix:::2.0:8:0:0:0::volumes_list:rootvg:/;/usr;/var;/tmp;/home;/opt;/admin;/var/adm/ras/livedump::hdisk0:::::
  #
  #this is linux on power
  #9117-MMC*44K8102:aix1:5:1755683700:Wed Aug 20 11:55:00 2025 version 8.10-0:3724000000|4:p770-aix1:0::mem:::10485760:3367112:7118648:2113704:0:1061612:pgs:::0:0:512:3:::lan:en0:10.22.11.30:19032269044:21382437794:65356492:155786572:b6=====double-colon=====c5=====double-colon=====d5=====double-colon=====cb=====double-colon=====55=====double-colon=====02::lan_error:en0:10.22.11.30:0::::::cpu::2:1:1:5:0:432 days::san_power:fcs0:0:0::::::san_power:fcs1:0:0::::::san:vscsi0::750.9:15800:0.2:3.5:::san_resp:vscsi0::3.0:10.5:::::wlm:Unclassified:0.00:2:0.00:sup::::wlm:Unmanaged:0.00:0:0.00:sup::::wlm:Default:0.00:5:0.00:sup::::wlm:Shared:0.00:75:0.00:sup::::wlm:System:0.83:1454:0.33:sup::::wlm:test1lpar2rrd:37.25:59:0.00:sup::::wlm:test2lpar2rrd:9.80:2:0.00:sup::::wlm:test3lpar2rrd:0.00:0:0.00:sup::::wlm:TOTAL:47.88:1597:0.33:sup::::queue_cpu_aix:::2.6:4:0:0:0::volumes_list:rootvg:/;/usr;/var;/tmp;/opt;/admin;/var/adm/ras/livedump;/home::hdisk0::::
  # also is possible
  # queue_cpu:::0.1:16:0:::1: eg for p770-demo it is linux on power
  # san:host1::3469348779008:2245584051200:1029485299:1752626694:::san:host2::3384845092864:871251380224:365009291:1709537979:::
  # san:host1::3469348909056:2245595314176:1029492548:1752629785:::san:host2::3384845220864:871262986240:365016682:1709541023:::
  # disk-total:0.00:0.00:0.00:1.35:27340.80:135.56::: # only for demo? it is linux on power read_io,read_data,read_latency,write_io,write_data,write_latency
  # path_lin:compellent-demo02 (36000d3100377ce000000000000000011) dm-3 COMPELNT:size=100G features='1 queue_if_no_path' hwhandler='0' wp=rw:policy='service-time 0' prio=1 status=active/:- 1=====double-colon=====0=====double-colon=====0=====double-colon=====2 sdb 8=====double-colon=====16 active ready running/2=====double-colon=====0=====double-colon=====1=====double-colon=====2 sde 8=====double-colon=====64 active ready running/:::::
  # disk_id:hdisk0:60050768138101F0580000000000080F:::::::
  # disk_id:hdisk1:60050768138101F05800000000000822:::::::
  # disk_id:hdisk2:60050768138101F05800000000000828::::::1
  # lsdisk:hdisk0:0:5005076813153e0c,0:fscsi0:Available:Enabled:::lsdisk:hdisk0:1:5005076813153e0b,0:fscsi0:Available:Enabled:::
  # lsdisk:hdisk0:2:5005076813163e0c,0:fscsi1:Available:Enabled:::lsdisk:hdisk0:3:5005076813163e0b,0:fscsi1:Available:Enabled:::
  # lsdisk:hdisk1:0:5005076813153e0c,1000000000000:fscsi0:Available:Enabled:::
  # lsdisk:hdisk1:1:5005076813153e0b,1000000000000:fscsi0:Available:Enabled:::lsdisk:hdisk1:2:5005076813163e0c,
  # ame:::$comem:$coratio:$codefic:::
  # wlm:Unclassified:0.00:3:0.00:sup::::wlm:TOTAL:94.71:30514:3.77:sup::::wlm:bip1dev1:3.82:126:0.19:sup::::wlm:bip1int1:5.55:142:0.12:sup::::

  # Xormon::log( "241 \$line $line\n");

  my @parts = split( '\|', $line );
  my @confs = split( ':',  $parts[0] );
  my @interfaces;

  # time test: data older 2 days are skipped
  # time test: data older 3 hours are skipped 10800
  # enough is 20 minutes
  if ($confs[3] < (time - 10800)) {
    #Xormon::log( "3133 incoming data line time is older 2 days: $confs[3]\n");
    return ($confs[3]);
  }

  # label
  my $label     = $confs[1];
  my $lpar_id   = $confs[2];
  $client_label = $label;
  # time
  my $time = $confs[3];

  # Xormon::log( "901 \$line $line\n");
  my @metrics = split( ':', $parts[1] );
  my $multithreading = $metrics[0]; # used for CPU Core Util
  my $host_name      = $metrics[1]; # hostname
  shift @metrics;
  shift @metrics;
  shift @metrics;
  shift @metrics;                                   # so start with the first atom info most probably with 'mem'

  my $partition_uuid = "";
  my $skytap_uuid    = "";

  my (@index_arr) = grep { $metrics[$_] eq 'system_info' } ( 0 .. @metrics - 1 );
  if (@index_arr){
    foreach my $index (@index_arr) {
      $partition_uuid = "$metrics[$index+1]";
      if ($partition_uuid eq "nocloud") {next} # some instances returning string 'nocloud'
      if ($partition_uuid =~ /^skytap_(.*)/) {
        $skytap_uuid = $partition_uuid;
        $skytap_uuid =~ s/^skytap_//;
        $partition_uuid = "";
      }else {
        $partition_uuid = uc($partition_uuid);
      }
    }
  }

  my $agent_uuid = "";
  my $agent_type = "";

  my $serial = substr( $confs[0], 9, 7 );
  my $serial_num = $confs[0];
  $serial_num =~ s/\*/-/g;
  if ($first_mapping && $agent_uuid eq "") {
    $first_mapping = 0;

    # Cloud option
    if (defined $partition_uuid && $partition_uuid ne ""){
      my $mapping_linux = $xormon->linuxHwTypeMapping($partition_uuid, "ibmcloud");
      if (defined $mapping_linux->{item_id}){
        $agent_uuid = $mapping_linux->{item_id};
        $uuid       = "cloud_power_$agent_uuid";
        $agent_type        = "ibmcloud";
        $label      = $mapping_linux->{label};
      }
    }

    # Skytap option
    if (defined $skytap_uuid && $skytap_uuid ne ""){
      my $mapping_skytap = $xormon->linuxHwTypeMapping($skytap_uuid, "skytap");
      if (defined $mapping_skytap->{item_id}){
        $agent_uuid = $mapping_skytap->{item_id};
        $uuid       = "skytap_$agent_uuid";
        $agent_type       = "skytap";
        $label      = $mapping_skytap->{label};
      }
    }
    if ($agent_uuid eq "") {
      $mapping       = $xormon->powerAgentMapping( $serial, $label, $lpar_id );
    }
    if ( $ip_address !~ /^127/ ) {    # do not test localhost as it is internal monitoring
      if ( !defined $mapping->{item_id} ) {
        if (defined $partition_uuid && $partition_uuid ne ''){

        $uuid = "nohmc_" . "$serial_num" . "_$partition_uuid";
        Xormon::log("3149 No mapping for $serial, $label\n");
        #Xormon::error("1091 No mapping for $serial, $label\n");
        #return ($time);               # as symbol of success, to not store many data on agent side
        }
      }
    }
  }
  if ( $ip_address !~ /^127/ && $agent_uuid eq "" ) {    # do not test localhost as it is internal monitoring
    if ( !defined $mapping->{item_id} && $partition_uuid eq '') {
      $uuid = "nohmc_" . "$serial_num" . "_$lpar_id";
      if ($nohmc_No_mapping_log){
        Xormon::log("3159 No mapping for $serial, $label\n");
        $nohmc_No_mapping_log = 0;
      #return ($time);               # as symbol of success, to not store many data on agent side
      }
    }
  }

  # uuid
  if($mapping && defined $mapping->{item_id}){
    $agent_uuid = $mapping->{item_id};
    $uuid = $mapping->{item_id};    # is global
    $uuid = "power_$uuid";          # diff from power LPAR uuid
                                    #Xormon::log( "662 \$uuid $uuid from $ip_address\n");
    $agent_type = "power";
  }
  # in case NG is on linux on power
  if ( $ip_address eq '127.0.0.1' or $ip_address eq 'localhost' ) {    #for the sake of Brian Frank triplecheck that this is not changed
    $ip_address = '127.0.0.1';
    # $conf{$ng_uuid}{selfmonitoring} = "yes";
    if ( defined $ENV{DOCKER} and $ENV{DOCKER} eq "1" ) {
      $uuid = 'Linux_selfmonitoring';
    }
    $conf{$uuid}{selfmonitoring} = "yes";
  }

  if ($first_power_check) {
    $first_power_check = 0;
    my $resolved = $xormon->checkLinuxItemID($uuid);
    if (defined $resolved && $resolved ne '') {
      $uuid = $resolved;
    }
  }

  # print "====POWER AGENT MAPPING======\n";
  # print Dumper $mapping;
  # print "$agent_uuid,$uuid,$first_mapping,$label\n";


  $last_agent_counter_data_file = "$TMPDIR/agent_$serial" . "_" . "$uuid" . ".storable";
  if (-f $last_agent_counter_data_file) {
    eval {
      $hashref = Storable::retrieve($last_agent_counter_data_file);
    };
    if ($@ or !$hashref) {
      Xormon::error("$@ Corrupted storable file $last_agent_counter_data_file will be deleted");
      unlink $last_agent_counter_data_file;
    }
    else {
      %counter_data = %{$hashref};
    }
  }
  %counter_data = %{$hashref} if defined $hashref and $hashref ne "";

  #print "last \%counter_data\n";
  #print Dumper \%counter_data;

  # conf data
  my @split1 = split( / version /, $line );
  my @split2 = split( /:/,         $split1[1] );    # not /:|:/ just /:/
  if ( defined $split2[0] ) {
    $conf{$uuid}{version} = $split2[0];
  }
  $conf{$uuid}{ip_address} = $ip_address;

  if (defined $host_name && $host_name ne '') {
    $conf{$uuid}{hostname} = $host_name;
  }

  # cpu_freq & smt
  if ( defined $split2[1] && $split2[1] =~ /\|/ ) {
    my ($cpu_freq, $smt) = split(/\|/, $split2[1], 2);

    if (defined $cpu_freq && $cpu_freq ne '') {
      my $cpu_freq_mhz = int($cpu_freq / 1_000_000);
      $conf{$uuid}{'cpu_mhz'} = $cpu_freq_mhz;
    }

    if (defined $smt && $smt ne '') {
      $conf{$uuid}{'smt'} = $smt;
    }
  }

  # CPU
  my %cpu = ();
  (@index_arr) = grep { $metrics[$_] eq 'cpu' } ( 0 .. @metrics - 1 );
  foreach my $index (@index_arr) {
    if ( $index % 9 > 0 ) {                         # skip possible coincidence
      Xormon::log("skip coincidence \$index $index $metrics[$index+0],$metrics[$index+1],$metrics[$index+2],$metrics[$index+3],$metrics[$index+4]");
      next;
    }
    if ( Xormon::isdigit( $metrics[ $index + 4 ] ) and Xormon::isdigit( $metrics[ $index + 5 ] ) and Xormon::isdigit( $metrics[ $index + 6 ] ) ) {
      %cpu = (
        "cpu_idle" => ( 100 - ( $metrics[ $index + 4 ] + $metrics[ $index + 5 ] + $metrics[ $index + 6 ] ) ),
        "cpu_sys"  => $metrics[ $index + 4 ],
        "cpu_usr"  => $metrics[ $index + 5 ],
        "cpu_wait" => $metrics[ $index + 6 ],
        "cpu_util" => ( $metrics[ $index + 4 ] + $metrics[ $index + 5 ] + $metrics[ $index + 6 ])
      );
      if ( defined $metrics[ $index + 2 ] and Xormon::isdigit( $metrics[ $index + 2 ] ) ) {
        $cpu{"cpu_physical"} = $metrics[ $index + 2 ];
      }
    }
    else {
      Xormon::error("$serial $uuid $time agent cpu not number data $metrics[$index+4] $metrics[$index+5] $metrics[$index+6]");
    }
    if (defined $metrics[ $index + 7 ] && $metrics[ $index + 7 ] ne '') {
      $conf{"$uuid"}{"uptime"} = $metrics[$index+7];
    }
  }

  # AME
  my %ame = ();
  (@index_arr) = grep { $metrics[$_] eq 'ame' } ( 0 .. @metrics - 1 );
  foreach my $index (@index_arr) {
    if ( $index % 9 > 0 ) {    # skip possible coincidence
      Xormon::log("skip coincidence \$index $index $metrics[$index+0],$metrics[$index+1],$metrics[$index+2],$metrics[$index+3],$metrics[$index+4]");
      next;
    }
    if ( Xormon::isdigit( $metrics[ $index + 3 ] ) and Xormon::isdigit( $metrics[ $index + 4 ] ) and Xormon::isdigit( $metrics[ $index + 5 ] ) ) {
      %ame = (
        "ame_compres" => ( $metrics[ $index + 3 ] * 1024 * 1024 ),
        "ame_deficit" => ( $metrics[ $index + 5 ] * 1024 * 1024 ),
        "ame_ratio"   => ( $metrics[ $index + 4 ] / 100 )
      );
      $ame{ame_compres}         = 0 if $ame{ame_compres} < 0;
      $ame{ame_deficit}         = 0 if $ame{ame_deficit} < 0;
      $ame{ame_ratio}           = 0 if $ame{ame_ratio} < 0;
      $conf{"$uuid"}{ame_ratio} = $ame{ame_ratio};
    }
    else {
      Xormon::error("$serial $uuid $time agent AME not number data $metrics[$index+3] $metrics[$index+4] $metrics[$index+5]");
    }
  }

  # CPU Stolen st-cpu:::0::::::
  (@index_arr) = grep { $metrics[$_] eq 'st-cpu' } ( 0 .. @metrics - 1 );
  foreach my $index (@index_arr) {
    if ( $index % 9 > 0 ) {    # skip possible coincidence
      Xormon::log("skip coincidence \$index $index $metrics[$index+0],$metrics[$index+1],$metrics[$index+2],$metrics[$index+3]");
      next;
    }
    if ( Xormon::isdigit( $metrics[ $index + 3 ] ) ) {
      $cpu{"st_cpu"} = $metrics[ $index + 3 ];
    }
    else {
      Xormon::error("$serial $uuid $time agent st-cpu not number data $metrics[$index+3]");
    }
  }

  # MEM
  my %mem = ();
  (@index_arr) = grep { $metrics[$_] eq 'mem' } ( 0 .. @metrics - 1 );
  foreach my $index (@index_arr) {
    if ( $index % 9 > 0 ) {    # skip possible coincidence
      Xormon::log("skip coincidence \$index $index $metrics[$index+0],$metrics[$index+1],$metrics[$index+2],$metrics[$index+3],$metrics[$index+4]");
      next;
    }

    # rank: size, nuse, free, pin, in_use_work, in_use_clnt
    if ( Xormon::isdigit( $metrics[ $index + 3 ] ) and Xormon::isdigit( $metrics[ $index + 4 ] ) and Xormon::isdigit( $metrics[ $index + 5 ] ) and Xormon::isdigit( $metrics[ $index + 6 ] ) and Xormon::isdigit( $metrics[ $index + 7 ] ) and Xormon::isdigit( $metrics[ $index + 8 ] ) ) {
      %mem = (
        "mem_total"    => Xormon::returnBytes( $metrics[ $index + 3 ], "kiB" ),
        "mem_used"     => ( Xormon::returnBytes( $metrics[ $index + 4 ], "kiB" ) - Xormon::returnBytes( $metrics[ $index + 8 ], "kiB" ) ),
        "mem_fs_cache" => Xormon::returnBytes( $metrics[ $index + 8 ], "kiB" ),
        "mem_free"     => Xormon::returnBytes( $metrics[ $index + 5 ], "kiB" ),
        "mem2"         => Xormon::returnBytes( $metrics[ $index + 6 ], "kiB" ),
        "mem_util"     => (($metrics[$index + 4] - $metrics[ $index + 8 ]) / $metrics[$index + 3]) * 100
      );

      # "pin" (mem2/Pinned) is only reported by AIX agents - Linux/VIOS agents
      # send -1 as "not available", so plain isdigit is not enough here
      if ( Xormon::isdigit( $metrics[ $index + 6 ] ) and $metrics[ $index + 6 ] >= 0 ) {
        $conf{$uuid}{'has_pinned'} = 1;
      } else {$conf{$uuid}{'has_pinned'} = 0}
    }
    else {
      Xormon::error("$serial $uuid $time agent mem not number data $metrics[$index+3] $metrics[$index+4] $metrics[$index+5] $metrics[$index+6] $metrics[$index+7]");
    }

    # print "288 \$index $index\n";
  }

  # PGS
  my %pgs = ();
  (@index_arr) = grep { $metrics[$_] eq 'pgs' } ( 0 .. @metrics - 1 );
  foreach my $index (@index_arr) {
    if ( $index % 9 > 0 ) {    # skip possible coincidence
      Xormon::log("skip coincidence \$index $index $metrics[$index+0],$metrics[$index+1],$metrics[$index+2],$metrics[$index+3],$metrics[$index+4]");
      next;
    }
    if ( Xormon::isdigit( $metrics[ $index + 3 ] ) and Xormon::isdigit( $metrics[ $index + 4 ] ) and Xormon::isdigit( $metrics[ $index + 5 ] ) and Xormon::isdigit( $metrics[ $index + 6 ] ) ) {
      if ( exists $counter_data{$uuid}{time} ) {
        if ( ( $time - $counter_data{$uuid}{time} ) < $max_data_delay ) {    # last data not older x minutes ?
          %pgs = (
            "pgs1" => min( ( $metrics[ $index + 3 ] - $counter_data{$uuid}{pgs1} ) / 60, $INPUT_LIMIT_PGS ) * 4096,
            "pgs2" => min( ( $metrics[ $index + 4 ] - $counter_data{$uuid}{pgs2} ) / 60, $INPUT_LIMIT_PGS ) * 4096,
            "pgs3" => $metrics[ $index + 5 ] * 1024 * 1024,
            "pgs4" => $metrics[ $index + 6 ]
          );
          $pgs{pgs1} = 0 if $pgs{pgs1} < 0;
          $pgs{pgs2} = 0 if $pgs{pgs2} < 0;
        }
        else {
          # print "515 probably longer interval actual: $time last " . $counter_data{$uuid}{time} . " for Linux pgs $uuid\n";
        }
      }
      else {
        print "519 probably 1st write to Linux pgs $uuid\n";
      }

      # save for next run
      $counter_data{$uuid}{pgs1} = $metrics[ $index + 3 ];
      $counter_data{$uuid}{pgs2} = $metrics[ $index + 4 ];
      $counter_data{$uuid}{time} = $time;
    }
    else {
      Xormon::error("Linux $uuid $time agent pgs not number data $metrics[$index+3] $metrics[$index+4] $metrics[$index+5] $metrics[$index+6]");
    }
  }

  # PGS usage per device
  my %pgs_dev_perf = ();

  (@index_arr) = grep { $metrics[$_] eq 'pgs_usage_device' } ( 0 .. @metrics - 1 );

  foreach my $index (@index_arr) {

    my $dev            = $metrics[ $index + 1 ];
    my $pgs_usage_perc = $metrics[ $index + 2 ];

    # unique uuid per device
    my $hash_key_dev = Xormon::create_hash_key("Linux" . $dev);
    $hash_key_dev = lc($hash_key_dev);

    my $uuid_dev = "$uuid" . "_" . "$hash_key_dev";

    # architecture
    if ( !exists $pgs_dev_arch_list{$uuid_dev} ) {
      $pgs_dev_arch_list{$uuid_dev} = "1";

      my %pgs_dev_arch = (
        "item_id"   => $uuid_dev,
        "label"     => $dev,
        "hw_type"   => "linux",
        "subsystem" => "pgs_device",
        "parents"   => [$uuid]
      );
      push( @architecture_pgs, \%pgs_dev_arch );
    }

    if ( Xormon::isdigit($pgs_usage_perc) ) {
      %pgs_dev_perf = (
        'paging_usage_percent' => $pgs_usage_perc
      );
      $pgs_dev_perf{'paging_usage_percent'} = 0 if $pgs_dev_perf{'paging_usage_percent'} < 0;
      # conf (metadata)
      $conf{"$uuid_dev"}{'pgs_device'} = $dev;
      # perf data
      $perf{'linux'}{'pgs_device'}{$uuid_dev}{$time} = { %pgs_dev_perf } if %pgs_dev_perf;
    }
    else {
      Xormon::error("Linux on power $uuid $time agent pgs_usage_device not number $pgs_usage_perc");
    }
  }

  (@index_arr) = grep { $metrics[$_] eq 'linux_info_cpu' } ( 0 .. @metrics - 1 );
  foreach my $index (@index_arr) {
    if ( $index % 9 > 0 ) {    # skip possible coincidence
      Xormon::log("skip coincidence \$index $index $metrics[$index+0],$metrics[$index+1],$metrics[$index+2],$metrics[$index+3],$metrics[$index+4],$metrics[$index+5],$metrics[$index+6],$metrics[$index+7],$metrics[$index+8]");
      next;
    }
    if ( Xormon::isdigit( $metrics[ $index + 1 ] ) ) {
      $conf{$uuid}{"cpu_count"} = $metrics[$index+1];
    }

    chomp $metrics[$index+8] if defined $metrics[$index+8];
    # CPU info to configuration (for overview)
    if ( Xormon::isdigit( $metrics[ $index + 2 ] ) ) {
      $metrics[$index+2] = sprintf("%.0f", $metrics[$index+2]);
      $conf{$uuid}{"cpu_mhz"} = $metrics[$index+2];
    }
    if ( Xormon::isdigit( $metrics[ $index + 3 ] ) ) {
      $conf{$uuid}{"threads_per_core"} = $metrics[$index+3];
    }
    if ( Xormon::isdigit( $metrics[ $index + 4 ] ) ) {
      $conf{$uuid}{"cores_per_socket"} = $metrics[$index+4];
    }
    if (defined $metrics[ $index + 5 ] && $metrics[ $index + 5 ] ne '') {
      my ($model_name, $linux_distro) = split('/', $metrics[$index+5], 2);
      $conf{$uuid}{"model_name"}             = $model_name if $model_name;
      $conf{$uuid}{"OperatingSystemVersion"} = $linux_distro if $linux_distro;
    }
    if (defined $metrics[ $index + 6 ] && $metrics[ $index + 6 ] ne '') {
      $conf{$uuid}{"architecture"} = $metrics[$index+6];
    }
    if (defined $metrics[ $index + 7 ] && Xormon::isdigit( $metrics[ $index + 7 ] ) ) {
      $conf{$uuid}{"sockets"} = $metrics[$index+7];
    }
    if (defined $metrics[ $index + 8 ] && $metrics[ $index + 8 ] ne '') {
      if ($metrics[$index + 8] eq '1') { next } # sometimes return "1"
      $conf{$uuid}{"hypervisor_vendor"} = $metrics[ $index + 8 ];
    }
  }

  (@index_arr) = grep { $metrics[$_] eq 'virtualization' } ( 0 .. @metrics - 1 );
  foreach my $index (@index_arr) {
    if (defined $metrics[ $index + 1 ] && $metrics[ $index + 1 ] ne '') {
      $conf{$uuid}{"virtualization"} = $metrics[ $index + 1 ];
    }
  }

  # queue_cpu_aix
  #  "DS:load:GAUGE:$no_time:0:U"
  #  "DS:virtual_p:GAUGE:$no_time:0:U"
  #  "DS:blocked_p:GAUGE:$no_time:0:U"
  #  "DS:blocked_raw:GAUGE:$no_time:0:U"
  #  "DS:blocked_IO:GAUGE:$no_time:0:U"

  my %qca = ();
  (@index_arr) = grep { $metrics[$_] eq 'queue_cpu_aix' } ( 0 .. @metrics - 1 );
  foreach my $index (@index_arr) {
    if ( $index % 9 > 0 ) {    # skip possible coincidence
      Xormon::log("skip coincidence \$index $index $metrics[$index+0],$metrics[$index+1],$metrics[$index+2],$metrics[$index+3],$metrics[$index+4]");
      next;
    }
    if ( Xormon::isdigit( $metrics[ $index + 3 ] ) and Xormon::isdigit( $metrics[ $index + 4 ] ) and Xormon::isdigit( $metrics[ $index + 5 ] ) and Xormon::isdigit( $metrics[ $index + 6 ] ) and Xormon::isdigit( $metrics[ $index + 7 ] ) ) {
      %qca = (
        "load_avrg"          => $metrics[ $index + 3 ],
        "logical_processors" => $metrics[ $index + 4 ],
        "blocked_processes"  => $metrics[ $index + 5 ],
        "blocked_raw"        => $metrics[ $index + 6 ],
        "blocked_direct"     => $metrics[ $index + 7 ],
      );
      if ( $metrics[ $index + 6 ] > 0 or $metrics[ $index + 7 ] > 0 ) {
        #print "1899 blocked_raw => $metrics[ $index + 6 ] blocked_direct => $metrics[ $index + 7 ] for $time\n";
      }
      if ( Xormon::isdigit($qca{"load_avrg"}) and Xormon::isdigit($qca{"logical_processors"}) and $qca{"logical_processors"} > 0 ) {
        $qca{"load_avrg_perc"} = ($qca{"load_avrg"} / $qca{"logical_processors"}) * 100;
      }

      #"blocked_raw"        => $metrics[ $index + 6 ],
      #"blocked_direct"     => $metrics[ $index + 7 ],
    }
    else {
      Xormon::error("$serial $uuid $time agent queue_cpu_aix not number data $metrics[$index+3] $metrics[$index+4] $metrics[$index+5] $metrics[$index+6] $metrics[$index+7]");
    }
  }

  if ( !@index_arr ) {
    (@index_arr) = grep { $metrics[$_] eq 'queue_cpu' } ( 0 .. @metrics - 1 );

    foreach my $index (@index_arr) {
      if ( $index % 9 > 0 ) {    # skip possible coincidence
        Xormon::log("skip coincidence \$index $index $metrics[$index+0],$metrics[$index+1],$metrics[$index+2],$metrics[$index+3],$metrics[$index+4]");
        next;
      }
      if ( Xormon::isdigit( $metrics[ $index + 3 ] ) and Xormon::isdigit( $metrics[ $index + 4 ] ) and Xormon::isdigit( $metrics[ $index + 5 ] ) ) {
        %qca = (
          "load_avrg"          => $metrics[ $index + 3 ],
          "logical_processors" => $metrics[ $index + 4 ],
          "blocked_processes"  => $metrics[ $index + 5 ],
          "blocked_raw"        => 0,
          "blocked_direct"     => 0,
        );

        if ( Xormon::isdigit($qca{"load_avrg"}) and Xormon::isdigit($qca{"logical_processors"}) and $qca{"logical_processors"} > 0 ) {
          $qca{"load_avrg_perc"} = ($qca{"load_avrg"} / $qca{"logical_processors"}) * 100;
        }
      }
      else {
        Xormon::error("$serial $uuid $time agent queue_cpu not number data $metrics[$index+3] $metrics[$index+4] $metrics[$index+5]");
      }
    }
  }

  # prepare CPU Core Util & store phys_processors too
  $cpu{"cpu_core"} = 0;
  $cpu{"phys_processors"} = 0;
  if ((exists $qca{"logical_processors"} and Xormon::isdigit($qca{"logical_processors"})) and (exists $cpu{"cpu_util"} and Xormon::isdigit($cpu{"cpu_util"})) and Xormon::isdigit($multithreading)) {
    $cpu{"cpu_core"} = $qca{"logical_processors"} / $multithreading * $cpu{"cpu_util"} / 100;
    $cpu{"phys_processors"} = $qca{"logical_processors"} / $multithreading;
    # print "2566 \$multithreading $multithreading ".$qca{"logical_processors"}." ".$cpu{"cpu_util"}." ".$cpu{"cpu_core"}."\n";
  }

  my %disk_total_perf = ();
  (@index_arr) = grep { $metrics[$_] eq 'disk-total' } ( 0 .. @metrics - 1 );    # get all indexes, here should be only one
  foreach my $index (@index_arr) {
    if ( $index % 9 > 0 ) {                                                      # skip possible coincidence
      Xormon::log("skip coincidence \$index $index $metrics[$index+0],$metrics[$index+1],$metrics[$index+2],$metrics[$index+3],$metrics[$index+4]");
      next;
    }

    # print "787 \$index $index \$metrics[$index] $metrics[$index],$metrics[$index+1],$metrics[$index+2],$metrics[$index+3],$metrics[$index+4],$metrics[$index+5]\n";
    my $write_data = defined $metrics[ $index + 5 ] ? $metrics[ $index + 5 ] : 0;
    my $write_latency = defined $metrics[ $index + 6 ] ? $metrics[ $index + 6 ] : 0;
    %disk_total_perf = (
      'read_iops'     => $metrics[ $index + 1 ],
      'read_data'     => $metrics[ $index + 2 ],
      'read_latency'  => $metrics[ $index + 3 ],
      'write_iops'    => $metrics[ $index + 4 ],
      'write_data'    => $write_data,
      'write_latency' => $write_latency
    );
    $conf{$uuid}{"disk-total"} = $time;
  }

  # JOBS rss is in kBytes
  # data format ":CPUTOP:$pid:$user:$command_out:$time_1_sec:$time_difference:$rss:$vzs\:";
  #              :CPUTOP:109944:lpar2rrd:yes:3635:1792:608:107900::

  (@index_arr) = grep { $metrics[$_] eq 'CPUTOP' } ( 0 .. @metrics - 1 );    # get all indexes
  if ( scalar @index_arr ) {
    my $linux_perf_file = "$TMPDIR/" . "linux_perf_$uuid" . ".storable";

    # print "2792 test if file $linux_perf_file\n";
    if ( -f $linux_perf_file and (-s $linux_perf_file > 0)) {
      # my $hashref = Storable::retrieve("$linux_perf_file");
      my $hashref = "";
      eval {
        $hashref = Storable::retrieve($linux_perf_file);
      };
      if ($@ or !$hashref) {
        Xormon::error("$@ Corrupted storable file $linux_perf_file will be deleted");
        unlink $linux_perf_file;
      }
      unlink "$linux_perf_file" or Xormon::error("cannot remove \$linux_perf_file $linux_perf_file");

      # print Dumper ("1349",$hashref_job);
      $perf{"linux"}{"job"} = $$hashref if $hashref;
    }
  }

  foreach my $index (@index_arr) {
    if ( $index % 9 > 0 ) {                                                  # skip possible coincidence
      Xormon::log("skip coincidence \$index $index $metrics[$index+0],$metrics[$index+1],$metrics[$index+2],$metrics[$index+3],$metrics[$index+4]");
      next;
    }

    # print "1317 JOBS \$index $index \$metrics[$index] $metrics[$index] $metrics[$index+1]\n";

    if ( !( Xormon::isdigit( $metrics[ $index + 4 ] ) and Xormon::isdigit( $metrics[ $index + 5 ] ) and Xormon::isdigit( $metrics[ $index + 6 ] ) and Xormon::isdigit( $metrics[ $index + 7 ] ) ) ) {
      Xormon::error("$serial $uuid $time agent job $metrics[$index+1] not number data $metrics[$index+4] $metrics[$index+5] $metrics[$index+6] $metrics[$index+7]");
      next;
    }

    my $uuid_job = "$uuid" . "_job." . "$metrics[$index+1]";
    if ( !exists $job_arch_list{$uuid_job} ) {
      $job_arch_list{$uuid_job} = "1";

      # architecture;
      my %job_arch = (
        "item_id"   => $uuid_job,
        "label"     => $metrics[ $index + 1 ],
        "hw_type"   => "linux",
        "subsystem" => "job",
        "parents"   => [$uuid]
      );
      push( @architecture_job, \%job_arch );
    }

    # Configuration
    $conf{$uuid_job}{pid}     = $metrics[ $index + 1 ];
    $conf{$uuid_job}{user}    = $metrics[ $index + 2 ];
    $conf{$uuid_job}{command} = $metrics[ $index + 3 ];

    # time_difference is devided 1/2 an hour because data is scanned every 30 minutes
    # rss from kB changed to B
    my %job_perf = (
      "time_1_sec"      => $metrics[ $index + 4 ],
      "time_difference" => ( $metrics[ $index + 5 ] / 1800 ),
      "rss"             => ( $metrics[ $index + 6 ] * 1024 ),
      "vzs"             => $metrics[ $index + 7 ]
    );
    $perf{'linux'}{'job'}{$uuid_job}{$time} = ( \%job_perf ) if %job_perf;

    # print Dumper \%perf;
  }

  # store jobs perf for later sending
  my $linux_perf_file = "$TMPDIR/" . "linux_perf_$uuid" . ".storable";

  #$last_agent_counter_data_file = "$TMPDIR/"."$uuid".".storable";
  if ( $perf{'linux'}{'job'} ) {
    if ( Storable::store \$perf{'linux'}{'job'}, "$linux_perf_file" ) {

      # print Dumper ("2854 before delete from perf",\%perf);
      delete $perf{'linux'}{'job'};

      # print "2857 perf data stored to $linux_perf_file\n";
    }
    else {
      print "2860 perf data NOT stored to $linux_perf_file\n";
    }
  }

  # wlm:bip1dev1:3.82:126:0.19:sup::::
  # "DS:wlm_cpu:GAUGE:$no_time:0:100"
  # "DS:wlm_mem:GAUGE:$no_time:0:U"
  #  "DS:wlm_dkio:GAUGE:$no_time:0:100"

  (@index_arr) = grep { $metrics[$_] eq 'wlm' } ( 0 .. @metrics - 1 );    # get all indexes
  foreach my $index (@index_arr) {
    if ( $index % 9 > 0 ) {                                               # skip possible coincidence
      Xormon::log("skip coincidence \$index $index $metrics[$index+0],$metrics[$index+1],$metrics[$index+2],$metrics[$index+3],$metrics[$index+4]");
      next;
    }

    # print "1366 wlm \$index $index \$metrics[$index] $metrics[$index] $metrics[$index+1]\n";
    my $uuid_wlm = "$uuid" . "_wlm_" . "$metrics[$index+1]";
    if ( !exists $wlm_arch_list{$uuid_wlm} ) {
      $wlm_arch_list{$uuid_wlm} = "1";

      # architecture;
      my %wlm_arch = (
        "item_id"   => $uuid_wlm,
        "label"     => $metrics[ $index + 1 ],
        "hw_type"   => "linux",
        "subsystem" => "wlm",
        "parents"   => [$uuid]
      );
      push( @architecture_wlm, \%wlm_arch );
    }

    my %wlm_perf = ();
    $wlm_perf{"wlm_cpu"} = $metrics[ $index + 2 ] if isdigit( $metrics[ $index + 2 ] );
    print "2052 wlm_cpu is U(ndefined)\n"                           if $metrics[ $index + 2 ] eq "U";
    $wlm_perf{"wlm_mem"} = ( $metrics[ $index + 3 ] * 1024 * 1024 ) if isdigit( $metrics[ $index + 3 ] );
    print "2054 wlm_mem is U(ndefined)\n"                           if $metrics[ $index + 3 ] eq "U";
    $wlm_perf{"wlm_dkio"} = $metrics[ $index + 4 ]                  if isdigit( $metrics[ $index + 4 ] );
    print "2056 wlm_dkio is U(ndefined)\n"                          if $metrics[ $index + 4 ] eq "U";

    $perf{'linux'}{'wlm'}{$uuid_wlm}{$time} = ( \%wlm_perf ) if %wlm_perf;
  }

  # FS:/:/dev/hd4:1.00:0.17:0.83:18:::FS:/usr:/dev/hd2:4.00:1.91:2.09:48:::FS:/var:/dev/hd9var:3.00:0.93:2.07:31::: and so on
  my %fs = ();
  my %fs_perf = ();
  (@index_arr) = grep { $metrics[$_] eq 'FS' } ( 0 .. @metrics - 1 );    # get all indexes
  foreach my $index (@index_arr) {
    if ( $index % 9 > 0 ) {                                              # skip possible coincidence
      Xormon::log("skip coincidence \$index $index $metrics[$index+0],$metrics[$index+1],$metrics[$index+2],$metrics[$index+3],$metrics[$index+4]");
      next;
    }
    $fs{$index} = {
      'mounted_on' => $metrics[ $index + 1 ],
      'label'      => $metrics[ $index + 2 ],
      'total'      => $metrics[ $index + 3 ],
      'used'       => $metrics[ $index + 4 ],
      'available'  => $metrics[ $index + 5 ],
      'usage'      => $metrics[ $index + 6 ]
    };

    my $hash_key_mounted = Xormon::create_hash_key("power".$metrics[$index+1]); $hash_key_mounted = lc($hash_key_mounted);
    my $hash_key_fs      = Xormon::create_hash_key("power".$metrics[$index+2]); $hash_key_fs = lc($hash_key_fs);
    my $ng_uuid_fs    = "$uuid" . "_" . "$hash_key_mounted" . "_" . "$hash_key_fs";

    # architecture;
    my %fs_arch = (
      "item_id"   => $ng_uuid_fs,
      "label"     => $metrics[$index+1],
      "hw_type"   => "linux",
      "subsystem" => "fs",
      "parents"   => [$uuid]
    );
    push( @architecture_fs, \%fs_arch );
    if ( Xormon::isdigit( $metrics[ $index + 3 ] ) and Xormon::isdigit( $metrics[ $index + 4 ] ) and Xormon::isdigit( $metrics[ $index + 5 ] ) and Xormon::isdigit( $metrics[ $index + 6 ] ) ) {
      %fs_perf = (
        'fs_total'      => $metrics[ $index + 3 ] * 1024 ** 3,
        'fs_used'       => $metrics[ $index + 4 ] * 1024 ** 3,
        'fs_available'  => $metrics[ $index + 5 ] * 1024 ** 3,
        'fs_usage'      => $metrics[ $index + 6 ]
      );
      $conf{"$ng_uuid_fs"}{'mounted_on'} = $metrics[ $index + 1 ];
      $conf{"$ng_uuid_fs"}{'filesystem'} = $metrics[ $index + 2 ];
    }
    else {
      Xormon::error("Linux $uuid $time agent fs not number data $metrics[$index+3] $metrics[$index+4] $metrics[$index+5] $metrics[$index+6]");
    }
    $perf{'linux'}{'fs'}{$ng_uuid_fs}{$time} = { %fs_perf } if %fs_perf;
  }
  if (%fs) {
    $conf{"$uuid"}{FS} = encode_json( \%fs );
    if (%conf) {

      # my $file_to_save = "$tmpdir/conf_$host_ip"."_$datacenter_uuid"."_$index_from"."_mounted.json";
      # if ( !Xormon::save_as_json( $file_to_save, \%ds_conf ) ) {
      #   error( "Cannot save $file_to_save: " . __FILE__ . ":" . __LINE__ );
      # }
    }
  }

  # MULTIPATH
  # AIX option
  # lsdisk:hdisk0:0:810000000000:vscsi0:Available:Enabled:::
  my %lsdisk = ();
  (@index_arr) = grep { $metrics[$_] eq 'lsdisk' } ( 0 .. @metrics - 1 );    # get all indexes
  foreach my $index (@index_arr) {
    if ( $index % 9 > 0 ) {                                                  # skip possible coincidence
      Xormon::log("skip coincidence \$index $index $metrics[$index+0],$metrics[$index+1],$metrics[$index+2],$metrics[$index+3],$metrics[$index+4]");
      next;
    }

    # print "1211 lsdisk \$index $index\n";
    $lsdisk{$index} = {
      'disk_size' => $metrics[ $index + 7 ],
      'label'     => $metrics[ $index + 1 ],
      'path_prop' => "$metrics[$index+4] , $metrics[$index+3]",
      'path_info' => $metrics[ $index + 5 ],
      'path_stat' => $metrics[ $index + 6 ],
      'status'    => $metrics[ $index + 8 ]
    };
  }
  if (%lsdisk) {
    $conf{"$uuid"}{LSDISK} = encode_json( \%lsdisk );

    # print Dumper \%conf;
    if (%conf) {

      # my $file_to_save = "$tmpdir/conf_$host_ip"."_$datacenter_uuid"."_$index_from"."_mounted.json";
      # if ( !Xormon::save_as_json( $file_to_save, \%ds_conf ) ) {
      #   error( "Cannot save $file_to_save: " . __FILE__ . ":" . __LINE__ );
      # }
    }
  }

  # Linux option
  my %multi_lin = ();
  (@index_arr) = grep { $metrics[$_] eq 'path_lin' } ( 0 .. @metrics - 1 );    # get all indexes
  foreach my $index (@index_arr) {
    if ( $index % 9 > 0 ) {                                                    # skip possible coincidence
      Xormon::log("skip coincidence \$index $index $metrics[$index+0],$metrics[$index+1],$metrics[$index+2],$metrics[$index+3],$metrics[$index+4]");
      next;
    }
    my ( $alias, $wwid ) = split( /\(/, $metrics[ $index + 1 ] );
    $metrics[ $index + 4 ] =~ s/=====double-colon=====/\:/g;
    $wwid                  =~ s/\(//g;
    $wwid                  =~ s/\)//g;

    # print "1211 path_lin \$index $index\n";
    $multi_lin{$index} = {
      'wwid'       => $wwid,
      'alias'      => $alias,
      'attributes' => $metrics[ $index + 2 ],
      # newer agents send path groups with their paths in the paths field and leave the policy field empty,
      # older agents send all policy lines (ending with "/") separately from all paths
      'paths'      => ( $metrics[ $index + 3 ] eq '' ? $metrics[ $index + 4 ] : "$metrics[$index+3]$metrics[$index+4]" )
    };
    # older agents don't send this field yet - only set it when a newer agent provides it
    if ( defined $metrics[ $index + 5 ] && $metrics[ $index + 5 ] ne '' ) {
      $multi_lin{$index}{'status'} = $metrics[ $index + 5 ];
    }
  }
  if (%multi_lin) {
    $conf{"$uuid"}{MULTILIN} = encode_json( \%multi_lin );

    #print Dumper \%multi_lin;

  }
  # multipath health status (AIX lsdisk and/or Linux on Power path_lin), only when this message carries multipath data
  if ( %lsdisk || %multi_lin ) {
    save_multipath_hs( $uuid, \%multi_lin, \%lsdisk );
  }

  # AIX option - volume grouping FS
  # volumes_list:rootvg:/;/usr;/var;/tmp;/home;/opt;/admin;/var/adm/ras/livedump;/var/vio/VMLibrary:00f781aad1920119;00f781aad191ecf3:hdisk0;hdisk1
  my %volumes = ();
  (@index_arr) = grep { $metrics[$_] eq 'volumes_list' } ( 0 .. @metrics - 1 );    # get all indexes
  foreach my $index (@index_arr) {
    if ( $index % 9 > 0 ) {                                                    # skip possible coincidence
      Xormon::log("skip coincidence \$index $index $metrics[$index+0],$metrics[$index+1],$metrics[$index+2],$metrics[$index+3],$metrics[$index+4]");
      next;
    }
    my $volume_group = $metrics[$index+1];
    my @filesystems  = split /;/, $metrics[$index+2];
    my @lun_id      = split /;/, $metrics[$index+3];
    my @disks        = split /;/, $metrics[$index+4];
    my %disk_lun_map;
    for (my $i = 0; $i < @disks; $i++) {
      my $disk = $disks[$i];
      my $lun = $lun_id[$i] // '-';
      $lun = '-' if $lun eq '' || $lun eq 'unknown';
      $disk_lun_map{$disk} = $lun;
    }
    $volumes{$volume_group} = {
      'filesystems' => \@filesystems,
      'lun_id'      => \@lun_id,
      'disks'       => \@disks,
      'disk-lun_id'   => \%disk_lun_map,
    };
  }
  if (%volumes) {
    $conf{"$uuid"}{'volgroup_list'} = encode_json( \%volumes );
  }

  # LAN
  # lan:en2:172.31.241.171:1418275448:444418173::::: # probably older version
  # lan:en0:10.22.11.82:6859254716:59387509045:27115214:145955225:::
  # data are COUNTER type so it is necessary to make from them GAUGE type, it is difference 'this_value - last_value'

  my %total_lan_perf = ();
  my %all_lan_ip_s   = ();
  my @mac_line       = ();
  my $lan_ip_s = ""; # csv ip_address of all LANs

  (@index_arr) = grep { $metrics[$_] eq 'lan' } ( 0 .. @metrics - 1 );    # get all indexes
  foreach my $index (@index_arr) {
    if ( $index % 9 > 0 ) {                                               # skip possible coincidence
      Xormon::log("skip coincidence \$index $index $metrics[$index+0],$metrics[$index+1],$metrics[$index+2],$metrics[$index+3],$metrics[$index+4]");
      next;
    }

    # print "379 \$index $index \$metrics[$index] $metrics[$index]\n";
    my $uuid_lan = "$uuid" . "." . "$metrics[$index+1]";

    # architecture;
    if ( !exists $lan_arch_list{$uuid_lan} ) {
      $lan_arch_list{$uuid_lan} = "1";

      my %lan_arch = (
        "item_id"   => $uuid_lan,
        "label"     => $metrics[ $index + 1 ],
        "hw_type"   => "linux",
        "subsystem" => "lan",
        "parents"   => [$uuid]
      );
      push( @architecture_lan, \%lan_arch );
    }

    # Configuration
    $conf{$uuid_lan}{ip} = $metrics[ $index + 2 ];

    if (! exists $all_lan_ip_s{$metrics[$index+2]}) {
      $all_lan_ip_s{$metrics[$index+2]} = $metrics[$index+2];
      if ($lan_ip_s eq "") {
        $lan_ip_s = $metrics[$index+2];
      }
      else {
        $lan_ip_s = "$lan_ip_s".",$metrics[$index+2]";
      }
    }

    #MAC address to conf
    my $mac_address = "";
    if (defined $metrics[ $index + 7 ] && $metrics[ $index + 7 ] ne ""){
      $mac_address = $metrics[ $index + 7 ];
      $mac_address =~ s/=====double-colon=====/\:/g;
      if ( $mac_address =~ /^([0-9a-fA-F]{2}:){5}[0-9a-fA-F]{2}$/ ) {
        push @mac_line, $mac_address;
      }
    }

    if ($mac_address ne "" && $lan_ip_s ne "" && $mac_address =~ /^([0-9a-fA-F]{2}:){5}[0-9a-fA-F]{2}$/) {
      push @interfaces, {
        'item_id' => $uuid,
        'interface_name' => $metrics[ $index + 1 ],
        'interface_item_id' => $uuid_lan,
        'ips' => [ split( ',', $metrics[$index+2] ) ], # currently only sends 1 ip address, but in the future it will hopefully send more
        'mac' => $mac_address,
      };
    }

    # "DS:recv_bytes:$ds_mode:$no_time:0:$INPUT_LIMIT_LAN"
    # "DS:trans_bytes:$ds_mode:$no_time:0:$INPUT_LIMIT_LAN"
    # "DS:recv_packets:$ds_mode:$no_time:0:$INPUT_LIMIT_PCK_LAN"
    # "DS:trans_packets:$ds_mode:$no_time:0:$INPUT_LIMIT_PCK_LAN"

    $longer_interval_error = "";
    my %lan_perf;
    if ( Xormon::isdigit( $metrics[ $index + 3 ] ) and Xormon::isdigit( $metrics[ $index + 4 ] ) ) {
      if ( exists $counter_data{$uuid_lan}{time} ) {
        if ( ( $time - $counter_data{$uuid_lan}{time} ) < $max_data_delay ) {    # last data not older x minutes ?
          %lan_perf = (
            "trans_bytes" => min( ( $metrics[ $index + 3 ] - $counter_data{$uuid_lan}{trans_bytes} ) / 60, $INPUT_LIMIT_LAN ),
            "recv_bytes"  => min( ( $metrics[ $index + 4 ] - $counter_data{$uuid_lan}{recv_bytes} ) / 60,  $INPUT_LIMIT_LAN )
          );
          $lan_perf{"trans_bytes"} = 0 if $lan_perf{"trans_bytes"} < 0;
          $lan_perf{"recv_bytes"}  = 0 if $lan_perf{"recv_bytes"} < 0;
          if ( exists $total_lan_perf{"received_bytes"} ) {
            $total_lan_perf{"received_bytes"} += $lan_perf{"recv_bytes"};
            $total_lan_perf{"send_bytes"}     += $lan_perf{"trans_bytes"};
          }
          else {
            $total_lan_perf{"received_bytes"} = $lan_perf{"recv_bytes"};
            $total_lan_perf{"send_bytes"}     = $lan_perf{"trans_bytes"};
          }

          if ( Xormon::isdigit( $metrics[ $index + 5 ] ) and Xormon::isdigit( $metrics[ $index + 6 ] ) ) {
            $lan_perf{"trans_packets"} = min( ( $metrics[ $index + 5 ] - $counter_data{$uuid_lan}{trans_packets} ) / 60, $INPUT_LIMIT_PCK_LAN );
            $lan_perf{"recv_packets"}  = min( ( $metrics[ $index + 6 ] - $counter_data{$uuid_lan}{recv_packets} ) / 60,  $INPUT_LIMIT_PCK_LAN );
            $lan_perf{trans_packets}   = 0 if $lan_perf{trans_packets} < 0;
            $lan_perf{recv_packets}    = 0 if $lan_perf{recv_packets} < 0;
          }
        }
        else {
          # print "1166 probably longer interval actual: $time last " . $counter_data{$uuid_lan}{time} . " for $uuid_lan\n";
          $longer_interval_error = "1166 probably longer interval actual: $time last " . $counter_data{$uuid_lan}{time} . " for $uuid_lan";
        }
      }
      else {
        print "1169 probably 1st write to $uuid_lan\n";
      }
      $perf{'linux'}{'lan'}{$uuid_lan}{$time} = ( \%lan_perf ) if %lan_perf;

      # save for next run
      $counter_data{$uuid_lan}{trans_bytes}   = $metrics[ $index + 3 ];
      $counter_data{$uuid_lan}{recv_bytes}    = $metrics[ $index + 4 ];
      $counter_data{$uuid_lan}{trans_packets} = $metrics[ $index + 5 ];
      $counter_data{$uuid_lan}{recv_packets}  = $metrics[ $index + 6 ];
      $counter_data{$uuid_lan}{time}          = $time;
    }
    else {
      Xormon::error("$serial $uuid $time agent lan not number data $metrics[$index+3] $metrics[$index+4]");
    }
  }
  # Xormon::log("$longer_interval_error") if $longer_interval_error;

  # $conf{$uuid}{ip_address} = $ip_address;
  # print "2473 ".$conf{$uuid}{ip_address}."\n";
  if ($lan_ip_s ne "") {
    $conf{$uuid}{ip_address} = $lan_ip_s;
  }
  # print "2477 ".$conf{$uuid}{ip_address}."\n";
  # MAC address table
  if (@mac_line) {
    my $mac_addresses_string = @mac_line == 1 ? $mac_line[0] : join(',', @mac_line);
    $conf{"$uuid"}{mac_address} = $mac_addresses_string;
  }

  $longer_interval_error = "";
  # lan_error
  # lan_error:en0:10.22.11.41:0::::::
  # data are COUNTER type so it is necessary to make from them GAUGE type, it is difference 'this_value - last_value'
  (@index_arr) = grep { $metrics[$_] eq 'lan_error' } ( 0 .. @metrics - 1 );    # get all indexes
  foreach my $index (@index_arr) {
    if ( $index % 9 > 0 ) {                                                     # skip possible coincidence
      Xormon::log("skip coincidence \$index $index $metrics[$index+0],$metrics[$index+1],$metrics[$index+2],$metrics[$index+3],$metrics[$index+4]");
      next;
    }

    #print "1033 \$index $index \$metrics[$index] $metrics[$index]\n";
    my $uuid_lan_error = "$uuid" . "_lan_error." . "$metrics[$index+1]";
    my $uuid_lan       = "$uuid" . "." . "$metrics[$index+1]";

    my $lan_error_perf = 0;
    if ( Xormon::isdigit( $metrics[ $index + 3 ] ) ) {
      if ( exists $counter_data{$uuid_lan_error}{time} ) {
        if ( ( $time - $counter_data{$uuid_lan_error}{time} ) < $max_data_delay ) {    # last data not older x minutes ?
          $lan_error_perf = ( $metrics[ $index + 3 ] - $counter_data{$uuid_lan_error}{lan_error} ) / 60;
        }
        else {
          #print "1058 probably longer interval actual: $time last " . $counter_data{$uuid_lan_error}{time} . " for $uuid_lan_error\n";
          $longer_interval_error = "1058 probably longer interval actual: $time last " . $counter_data{$uuid_lan_error}{time} . " for $uuid_lan_error";
        }
      }
      else {
        print "1062 probably 1st write to $uuid_lan_error\n";
      }
      if ( exists $perf{'linux'}{'lan'}{$uuid_lan}{$time} and $lan_error_perf >= 0 ) {
        $perf{'linux'}{'lan'}{$uuid_lan}{$time}{lan_error} = $lan_error_perf;

        #print "1097 add lan_error $lan_error_perf\n";
      }

      # save for next run
      $counter_data{$uuid_lan_error}{lan_error} = $metrics[ $index + 3 ];
      $counter_data{$uuid_lan_error}{time}      = $time;
    }
    else {
      Xormon::error("$serial $uuid $time agent lan_error not number data $metrics[$index+3]");
    }
  }
  #Xormon::log("$longer_interval_error") if $longer_interval_error;

  # SEA
  # sea:ent0:ent8:325816622569:654717158475:689140597:1060578023:::sea:ent1:ent9:0:8863354964:0:129032545:::
  # data are COUNTER type so it is necessary to make from them GAUGE type, it is difference 'this_value - last_value'

  $longer_interval_error = "";
  (@index_arr) = grep { $metrics[$_] eq 'sea' } ( 0 .. @metrics - 1 );    # get all indexes
  foreach my $index (@index_arr) {
    if ( $index % 9 > 0 ) {                                               # skip possible coincidence
      Xormon::log("skip coincidence \$index $index $metrics[$index+0],$metrics[$index+1],$metrics[$index+2],$metrics[$index+3],$metrics[$index+4]");
      next;
    }

    # print "588 \$index $index \$metrics[$index] $metrics[$index]\n";
    my $uuid_sea = "$uuid" . "_sea_" . "$metrics[$index+1]";

    # architecture;
    if ( !exists $sea_arch_list{$uuid_sea} ) {
      $sea_arch_list{$uuid_sea} = "1";

      my %sea_arch = (
        "item_id"   => $uuid_sea,
        "label"     => "$metrics[$index+1]" . "($metrics[$index+2])",
        "hw_type"   => "linux",
        "subsystem" => "sea",
        "parents"   => [$uuid]
      );
      push( @architecture_sea, \%sea_arch );

      # print Dumper ("599",\%sea_arch);
    }

    # Configuration
    $conf{$uuid_sea}{ip} = $metrics[ $index + 2 ];

    # "DS:recv_bytes:$ds_mode:$no_time:0:$INPUT_LIMIT_SEA"
    # "DS:trans_bytes:$ds_mode:$no_time:0:$INPUT_LIMIT_SEA"
    # "DS:recv_packets:$ds_mode:$no_time:0:$INPUT_LIMIT_PCK_SEA"
    # "DS:trans_packets:$ds_mode:$no_time:0:$INPUT_LIMIT_PCK_SEA"

    my %sea_perf;
    if ( Xormon::isdigit( $metrics[ $index + 3 ] ) and Xormon::isdigit( $metrics[ $index + 4 ] ) and Xormon::isdigit( $metrics[ $index + 5 ] ) and Xormon::isdigit( $metrics[ $index + 6 ] ) ) {
      if ( exists $counter_data{$uuid_sea}{time} ) {
        if ( ( $time - $counter_data{$uuid_sea}{time} ) < $max_data_delay ) {    # last data not older x minutes ?
          %sea_perf = (
            "recv_bytes"    => min( ( $metrics[ $index + 3 ] - $counter_data{$uuid_sea}{recv_bytes} ) / 60,    $INPUT_LIMIT_SEA ),
            "trans_bytes"   => min( ( $metrics[ $index + 4 ] - $counter_data{$uuid_sea}{trans_bytes} ) / 60,   $INPUT_LIMIT_SEA ),
            "recv_packets"  => min( ( $metrics[ $index + 5 ] - $counter_data{$uuid_sea}{recv_packets} ) / 60,  $INPUT_LIMIT_PCK_SEA ),
            "trans_packets" => min( ( $metrics[ $index + 6 ] - $counter_data{$uuid_sea}{trans_packets} ) / 60, $INPUT_LIMIT_PCK_SEA )
          );
          $sea_perf{trans_bytes}   = 0 if $sea_perf{trans_bytes} < 0;
          $sea_perf{recv_bytes}    = 0 if $sea_perf{recv_bytes} < 0;
          $sea_perf{trans_packets} = 0 if $sea_perf{trans_packets} < 0;
          $sea_perf{recv_packets}  = 0 if $sea_perf{recv_packets} < 0;
        }
        else {
          # print "626 probably longer interval actual: $time last " . $counter_data{$uuid_sea}{time} . " for $uuid_sea\n";
          $longer_interval_error = "626 probably longer interval actual: $time last " . $counter_data{$uuid_sea}{time} . " for $uuid_sea";
        }
      }
      else {
        print "630 probably 1st write to $uuid_sea\n";
      }
      $perf{'linux'}{'sea'}{$uuid_sea}{$time} = ( \%sea_perf ) if %sea_perf;

      # save for next run
      $counter_data{$uuid_sea}{recv_bytes}    = $metrics[ $index + 3 ];
      $counter_data{$uuid_sea}{trans_bytes}   = $metrics[ $index + 4 ];
      $counter_data{$uuid_sea}{recv_packets}  = $metrics[ $index + 5 ];
      $counter_data{$uuid_sea}{trans_packets} = $metrics[ $index + 6 ];
      $counter_data{$uuid_sea}{time}          = $time;
    }
    else {
      Xormon::error("$serial $uuid $time agent sea not number data $metrics[$index+3] $metrics[$index+4] $metrics[$index+5] $metrics[$index+6]");
    }
  }
  #Xormon::log("$longer_interval_error") if $longer_interval_error;

  #    if (%fs) {
  #      $conf{"$uuid"}{FS} = encode_json(\%fs);
  #      if (%conf) {
  #        # my $file_to_save = "$tmpdir/conf_$host_ip"."_$datacenter_uuid"."_$index_from"."_mounted.json";
  #        # if ( !Xormon::save_as_json( $file_to_save, \%ds_conf ) ) {
  #        #   error( "Cannot save $file_to_save: " . __FILE__ . ":" . __LINE__ );
  #        # }
  #      }
  #    }

  # SAN
  # san:vscsi0::0:4000:0:1:::
  # san:vscsi1::0:5000:0:1:::
  # vscsi is absolute value (not COUNTER)
  # san:sissas1::0.0:94300:0:21.6:::
  # san:sissas2::0.0:76500:0:9.4:::
  # sissas is absolute value (not COUNTER)
  # san:fcs0:0x20000120FA109998:122204787990:2316970070528:10017993:211681877:::
  # san:fcs1:0x20000120FA109999:126146287845:2397674542592:10039004:220953662:::
  # fcs is COUNTER type so it is necessary to make from them GAUGE type, it is difference 'this_value - last_value'
  # all others than vscsi0/sissas1 are counter ?

  $longer_interval_error = "";
  my %total_san_perf = ();
  my @san_host_wwns;
  (@index_arr) = grep { $metrics[$_] eq 'san' } ( 0 .. @metrics - 1 );    # get all indexes
  foreach my $index (@index_arr) {
    if ( $index % 9 > 0 ) {                                               # skip possible coincidence
      Xormon::log("skip coincidence \$index $index $metrics[$index+0],$metrics[$index+1],$metrics[$index+2],$metrics[$index+3],$metrics[$index+4]");
      next;
    }
    if ( $metrics[ $index + 1 ] =~ "vscsi" or $metrics[ $index + 1 ] =~ "sissas" ) {

      # print "729 \$index $index \$metrics[$index] $metrics[$index] $metrics[$index+1]\n";
      my $uuid_san = "$uuid" . "." . "$metrics[$index+1]";

      # architecture;
      if ( !exists $san_arch_list{$uuid_san} ) {
        $san_arch_list{$uuid_san} = "1";

        my %san_arch = (
          "item_id"   => $uuid_san,
          "label"     => $metrics[ $index + 1 ],
          "hw_type"   => "linux",
          "subsystem" => "san",
          "parents"   => [$uuid]
        );

        # WWN
        if (defined $metrics[ $index + 2 ] && $metrics[ $index + 2 ] ne '' && $metrics[ $index + 2 ] !~ /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/) {
          my $wwn = $metrics[ $index + 2 ];
          $wwn    =~ s/0x//g;
          $wwn    = Xormon::formatWWN($wwn);
          $san_arch{'wwn'} = $wwn;
          $conf{$uuid_san}{'wwn'} = $wwn;
          push @san_host_wwns, $wwn;
        }
        push( @architecture_san, \%san_arch );

        # print Dumper ("740", \%san_arch);
      }

      # Configuration
      if ($metrics[ $index + 2 ] =~ /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/) {
        $conf{$uuid_san}{ip} = $metrics[ $index + 2 ];
      }

      #"DS:recv_bytes:GAUGE:$no_time:0:$INPUT_LIMIT_SAN1"
      #"DS:trans_bytes:GAUGE:$no_time:0:$INPUT_LIMIT_SAN1"
      #"DS:iops_in:GAUGE:$no_time:0:$INPUT_LIMIT_SAN2"
      #"DS:iops_out:GAUGE:$no_time:0:$INPUT_LIMIT_SAN2"
      # the limit is not necessary JK

      my %san_perf;
      if ( Xormon::isdigit( $metrics[ $index + 3 ] ) and Xormon::isdigit( $metrics[ $index + 4 ] ) and Xormon::isdigit( $metrics[ $index + 5 ] ) and Xormon::isdigit( $metrics[ $index + 6 ] ) ) {
        %san_perf = (
          "recv_bytes"  => $metrics[ $index + 3 ],
          "trans_bytes" => $metrics[ $index + 4 ],
          "iops_read"   => $metrics[ $index + 5 ],
          "iops_write"  => $metrics[ $index + 6 ]
        );
        $perf{'linux'}{'san'}{$uuid_san}{$time} = ( \%san_perf ) if %san_perf;

        if ( exists $total_san_perf{"san_received_bytes"} ) {
          $total_san_perf{"san_received_bytes"} += $san_perf{"recv_bytes"};
          $total_san_perf{"san_send_bytes"}     += $san_perf{"trans_bytes"};
        }
        else {
          $total_san_perf{"san_received_bytes"} = $san_perf{"recv_bytes"};
          $total_san_perf{"san_send_bytes"}     = $san_perf{"trans_bytes"};
        }

        # print Dumper \%perf;
      }
      else {
        Xormon::error("$serial $uuid $time agent san $metrics[$index+1] not number data $metrics[$index+3] $metrics[$index+4] $metrics[$index+5] $metrics[$index+6]");
      }
    }

    # elsif ($metrics[$index+1] =~ "fcs") left_curly # & host are counter, but only fcs has mixed IO in/IO out
    else {
      # print "759 \$index $index \$metrics[$index] $metrics[$index] $metrics[$index+1]\n";
      my $uuid_san = "$uuid" . "." . "$metrics[$index+1]";

      # architecture;
      if ( !exists $san_arch_list{$uuid_san} ) {
        $san_arch_list{$uuid_san} = "1";

        my %san_arch = (
          "item_id"   => $uuid_san,
          "label"     => $metrics[ $index + 1 ],
          "hw_type"   => "linux",
          "subsystem" => "san",
          "parents"   => [$uuid]
        );

        # WWN
        if (defined $metrics[ $index + 2 ] && $metrics[ $index + 2 ] ne '' && $metrics[ $index + 2 ] !~ /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/) {
          my $wwn = $metrics[ $index + 2 ];
          $wwn    =~ s/0x//g;
          $wwn    = Xormon::formatWWN($wwn);
          $san_arch{'wwn'} = $wwn;
          $conf{$uuid_san}{'wwn'} = $wwn;
          push @san_host_wwns, $wwn;
        }
        push( @architecture_san, \%san_arch );
      }

      # Configuration
      if ($metrics[ $index + 2 ] =~ /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/) {
        $conf{$uuid_san}{ip} = $metrics[ $index + 2 ];
      }

      #"DS:recv_bytes:$ds_mode:$no_time:0:$INPUT_LIMIT_SAN1"
      #"DS:trans_bytes:$ds_mode:$no_time:0:$INPUT_LIMIT_SAN1"
      #"DS:iops_in:$ds_mode:$no_time:0:$INPUT_LIMIT_SAN2"
      #"DS:iops_out:$ds_mode:$no_time:0:$INPUT_LIMIT_SAN2"

      ###  !!! Attention !!! data from lpar2rrd-agent.pl iops_in and iops_out are swapped only for fcs, see notice in lpar2rrd-agent.pl
      my %san_perf;
      if ( Xormon::isdigit( $metrics[ $index + 3 ] ) and Xormon::isdigit( $metrics[ $index + 4 ] ) and Xormon::isdigit( $metrics[ $index + 5 ] ) and Xormon::isdigit( $metrics[ $index + 6 ] ) ) {
        if ( exists $counter_data{$uuid_san}{time} ) {
          if ( ( $time - $counter_data{$uuid_san}{time} ) < $max_data_delay ) {    # last data not older x minutes ?
            if ( $metrics[ $index + 1 ] =~ "fcs" ) {
              %san_perf = (
                "recv_bytes"  => min( ( $metrics[ $index + 3 ] - $counter_data{$uuid_san}{recv_bytes} ) / 60,    $INPUT_LIMIT_SAN1 ),
                "trans_bytes" => min( ( $metrics[ $index + 4 ] - $counter_data{$uuid_san}{trans_bytes} ) / 60,   $INPUT_LIMIT_SAN1 ),
                "iops_read"   => min( ( $metrics[ $index + 5 ] - $counter_data{$uuid_san}{recv_packets} ) / 60,  $INPUT_LIMIT_SAN2 ),
                "iops_write"  => min( ( $metrics[ $index + 6 ] - $counter_data{$uuid_san}{trans_packets} ) / 60, $INPUT_LIMIT_SAN2 )
              );
            }
            else {    # for host & other
              %san_perf = (
                "recv_bytes"  => min( ( $metrics[ $index + 3 ] - $counter_data{$uuid_san}{recv_bytes} ) / 60,    $INPUT_LIMIT_SAN1 ),
                "trans_bytes" => min( ( $metrics[ $index + 4 ] - $counter_data{$uuid_san}{trans_bytes} ) / 60,   $INPUT_LIMIT_SAN1 ),
                "iops_write"  => min( ( $metrics[ $index + 5 ] - $counter_data{$uuid_san}{recv_packets} ) / 60,  $INPUT_LIMIT_SAN2 ),
                "iops_read"   => min( ( $metrics[ $index + 6 ] - $counter_data{$uuid_san}{trans_packets} ) / 60, $INPUT_LIMIT_SAN2 )
              );
            }
            $san_perf{trans_bytes} = 0 if $san_perf{trans_bytes} < 0;
            $san_perf{recv_bytes}  = 0 if $san_perf{recv_bytes} < 0;
            $san_perf{iops_write}  = 0 if $san_perf{iops_write} < 0;
            $san_perf{iops_read}   = 0 if $san_perf{iops_read} < 0;

            if ( exists $total_san_perf{"san_received_bytes"} ) {
              $total_san_perf{"san_received_bytes"} += $san_perf{"recv_bytes"};
              $total_san_perf{"san_send_bytes"}     += $san_perf{"trans_bytes"};
            }
            else {
              $total_san_perf{"san_received_bytes"} = $san_perf{"recv_bytes"};
              $total_san_perf{"san_send_bytes"}     = $san_perf{"trans_bytes"};
            }
          }
          else {
            # print "792 probably longer interval actual: $time last " . $counter_data{$uuid_san}{time} . " for $uuid_san\n";
            $longer_interval_error = "792 probably longer interval actual: $time last " . $counter_data{$uuid_san}{time} . " for $uuid_san";
          }
        }
        else {
          print "796 probably 1st write to $uuid_san\n";
        }
        $perf{'linux'}{'san'}{$uuid_san}{$time} = ( \%san_perf ) if %san_perf;

        # save for next run
        $counter_data{$uuid_san}{recv_bytes}    = $metrics[ $index + 3 ];
        $counter_data{$uuid_san}{trans_bytes}   = $metrics[ $index + 4 ];
        $counter_data{$uuid_san}{recv_packets}  = $metrics[ $index + 5 ];
        $counter_data{$uuid_san}{trans_packets} = $metrics[ $index + 6 ];
        $counter_data{$uuid_san}{time}          = $time;
      }
      else {
        Xormon::error("$serial $uuid $time agent san not number data $metrics[$index+3] $metrics[$index+4] $metrics[$index+5] $metrics[$index+6]");
      }
    }

    #      else {
    #        Xormon::error("unknow SAN type adapter $serial $metrics[$index+1]");
    #        next;
    #      }
  }
  #Xormon::log("$longer_interval_error") if $longer_interval_error;

  # san_error
  # san_error:fcs0:104:::::::san_error:fcs1:52:::::::
  # data are COUNTER type so it is necessary to make from them GAUGE type, it is difference 'this_value - last_value'

  $longer_interval_error = "";
  (@index_arr) = grep { $metrics[$_] eq 'san_error' } ( 0 .. @metrics - 1 );    # get all indexes
  foreach my $index (@index_arr) {
    if ( $index % 9 > 0 ) {                                                     # skip possible coincidence
      Xormon::log("skip coincidence \$index $index $metrics[$index+0],$metrics[$index+1],$metrics[$index+2],$metrics[$index+3],$metrics[$index+4]");
      next;
    }

    # print "658 \$index $index \$metrics[$index] $metrics[$index]\n";
    my $uuid_san_error = "$uuid" . "_san_error." . "$metrics[$index+1]";
    my $uuid_san       = "$uuid" . "." . "$metrics[$index+1]";

    # "DS:error_fcs:COUNTER:$no_time:0:U"

    my $san_error_perf = 0;
    if ( Xormon::isdigit( $metrics[ $index + 2 ] ) ) {
      if ( exists $counter_data{$uuid_san_error}{time} ) {
        if ( ( $time - $counter_data{$uuid_san_error}{time} ) < $max_data_delay ) {    # last data not older x minutes ?
          $san_error_perf = ( $metrics[ $index + 2 ] - $counter_data{$uuid_san_error}{san_error} ) / 60;

          # print "1208 new san_error ,$san_error_perf,\n";
        }
        else {
          # print "683 probably longer interval actual: $time last " . $counter_data{$uuid_san_error}{time} . " for $uuid_san_error\n";
          $longer_interval_error = "683 probably longer interval actual: $time last " . $counter_data{$uuid_san_error}{time} . " for $uuid_san_error";
        }
      }
      else {
        print "687 probably 1st write to $uuid_san_error\n";
      }
      if ( exists $perf{'linux'}{'san'}{$uuid_san}{$time} and ( $san_error_perf >= 0 ) ) {
        $perf{'linux'}{'san'}{$uuid_san}{$time}{san_error} = $san_error_perf;

        #print "1219 add san_error $san_error_perf\n";
      }

      # save for next run
      $counter_data{$uuid_san_error}{san_error} = $metrics[ $index + 2 ];
      $counter_data{$uuid_san_error}{time}      = $time;
    }
    else {
      Xormon::error("$serial $uuid $time agent san_error not number data $metrics[$index+2]");
    }
  }
  #Xormon::log("$longer_interval_error") if $longer_interval_error;

  # SAN RESP
  # san_resp:vscsi0::0.0:0.6:::::
  # san_resp:fcs0::8.6:0.0:::::san_resp:fcs1::8.6:0.0:::::san_resp:sissas1::0.0:4.3:::::san_resp:sissas2::0.0:13.3:::::
  # absolute value (not COUNTER)

  (@index_arr) = grep { $metrics[$_] eq 'san_resp' } ( 0 .. @metrics - 1 );    # get all indexes
  foreach my $index (@index_arr) {
    if ( $index % 9 > 0 ) {                                                    # skip possible coincidence
      Xormon::log("skip coincidence \$index $index $metrics[$index+0],$metrics[$index+1],$metrics[$index+2],$metrics[$index+3],$metrics[$index+4]");
      next;
    }

    # print "769 \$index $index \$metrics[$index] $metrics[$index] $metrics[$index+1]\n";
    # my $uuid_san_resp = "$uuid"."_resp."."$metrics[$index+1]";
    my $uuid_san = "$uuid" . "." . "$metrics[$index+1]";

    # "DS:resp_t_r:GAUGE:$no_time:0:$INPUT_LIMIT_SAN1"
    # "DS:resp_t_w:GAUGE:$no_time:0:$INPUT_LIMIT_SAN1"
    # the limit is not necessary JK

    my %san_resp_perf;
    if ( Xormon::isdigit( $metrics[ $index + 3 ] ) and Xormon::isdigit( $metrics[ $index + 4 ] ) ) {
      if ( exists $perf{'linux'}{'san'}{$uuid_san} ) {
        $perf{'linux'}{'san'}{$uuid_san}{$time}{resp_t_r} = $metrics[ $index + 3 ];
        $perf{'linux'}{'san'}{$uuid_san}{$time}{resp_t_w} = $metrics[ $index + 4 ];

        # print "1399 add san_resp $metrics[$index+3] $metrics[$index+4]\n";
      }

      # print Dumper \%perf;
    }
    else {
      Xormon::error("$serial $uuid $time agent san_resp $metrics[$index+1] not number data $metrics[$index+3] $metrics[$index+4]");
    }
  }

  # san_power
  # san_power:fcs0:-2.3225:-5.1698::::::
  # san_power:fcs0:UNKNOWN:UNKNOWN::::::
  # absolute value (not COUNTER)
  my %power_of_san = ();
  (@index_arr) = grep { $metrics[$_] eq 'san_power' } ( 0 .. @metrics - 1 );    # get all indexes
  foreach my $index (@index_arr) {
    if ( $index % 9 > 0 ) {                                                     # skip possible coincidence
      Xormon::log("skip coincidence \$index $index $metrics[$index+0],$metrics[$index+1],$metrics[$index+2],$metrics[$index+3],$metrics[$index+4]");
      next;
    }

    my $uuid_san = "$uuid" . "." . "$metrics[$index+1]";

    if ( Xormon::isdigit( $metrics[ $index + 2 ] ) and Xormon::isdigit( $metrics[ $index + 3 ] ) ) {
      if ( exists $perf{'linux'}{'san'}{$uuid_san} ) {
        $perf{'linux'}{'san'}{$uuid_san}{$time}{rx_power} = $metrics[ $index + 2 ];
        $perf{'linux'}{'san'}{$uuid_san}{$time}{tx_power} = $metrics[ $index + 3 ];

        # print "1399 add san_resp $metrics[$index+3] $metrics[$index+4]\n";
      }
    }
    else {
      if ( !( ( $metrics[ $index + 2 ] eq "UNKNOWN" ) && ( $metrics[ $index + 3 ] eq "UNKNOWN" ) ) ) {
        Xormon::error("$serial $uuid $time agent san_power not number data $metrics[$index+2] & $metrics[$index+3]");
      }
    }
  }

  # Linux option - disk space
  # capacity_disk_lin:/dev/loop0:3.3G:::::::
  my %disk_hash = ();
  my $total_bytes = 0;
  (@index_arr) = grep { $metrics[$_] eq 'capacity_disk_lin' } ( 0 .. @metrics - 1 ); # get all indexes
  foreach my $index (@index_arr) {
    if ( $index % 9 > 0 ) { # skip possible coincidence
      Xormon::log("skip coincidence \$index $index $metrics[$index+0],$metrics[$index+1],$metrics[$index+2],$metrics[$index+3],$metrics[$index+4]");
      next;
    }
    my $bytes = 0;
    if ($metrics[ $index + 1 ] =~ m{^/dev/(?:zd\d+|sr\d+)$}) { # skip ZFS zvols and optical drives
      next;
    }
    if (defined $metrics[ $index + 2 ] && $metrics[ $index + 2 ] ne '') {
      my $val = $metrics[ $index + 2 ];
      if ($val =~ /^(\d+(?:\.\d+)?)([KMGT])B?$/i) {
        my ($num, $unit) = ($1, uc($2));
        my %factors = (
          K => 1024,
          M => 1024 ** 2,
          G => 1024 ** 3,
          T => 1024 ** 4,
        );
        $bytes = $num * $factors{$unit};
        $total_bytes += $bytes;
      }
    }
    if (defined $metrics[ $index + 1 ] && $metrics[ $index + 1 ] ne '' && defined $bytes && $bytes != 0) {
      $disk_hash{$index} = {
        'path_disk'  => $metrics[ $index + 1 ],
        'disk_space' => $bytes
      };
    }
  }

  # AIX option - disk space
  # disk_id:hdisk1:2C0202203648483057a017320025384100000002nvme::763097:::::
  (@index_arr) = grep { $metrics[$_] eq 'disk_id' } ( 0 .. @metrics - 1 ); # get all indexes
  foreach my $index (@index_arr) {
    if ( $index % 9 > 0 ) { # skip possible coincidence
      Xormon::log("skip coincidence \$index $index $metrics[$index+0],$metrics[$index+1],$metrics[$index+2],$metrics[$index+3],$metrics[$index+4]");
      next;
    }
    my $bytes = 0;
    if (defined $metrics[ $index + 4 ] && $metrics[ $index + 4 ] ne '') {
      my $val = $metrics[ $index + 4 ];
      if ($val =~ /^\d+(?:\.\d+)?$/) {
        $bytes = $val * 1024 * 1024;
        $total_bytes += $bytes;
      }
    }
    if (defined $metrics[ $index + 1 ] && $metrics[ $index + 1 ] ne '' && defined $metrics[ $index + 2 ] && $metrics[ $index + 2 ] ne '' && defined $bytes && $bytes != 0) {
      $disk_hash{$index} = {
        'path_disk' => $metrics[ $index + 1 ],
        'wwn_id'  => $metrics[ $index + 2 ],
        'disk_space' => $bytes
      };
    }
  }

  if (%disk_hash) {
    $conf{"$uuid"}{"disk_table"} = encode_json( \%disk_hash );
    $conf{"$uuid"}{"disk_space"} = $total_bytes;  # total capacity for Summary
  }

  # AIX Error log
  # aix_err:Thu Apr 24 11:30:25 CEST 2025::fcs0:ADAPTER ERROR:FCA_ERR2:5000D3100377CE01|5000D3100377CE2B|10000090FA109998::
  # aix_err:DateTime:Node Id:Resource Name:Resource Type:Description:LABEL:SENSE DATA
  my %aix_error_logs = ();
  my @aix_log_data = ();
  (@index_arr) = grep { $metrics[$_] eq 'aix_err' } ( 0 .. @metrics - 1 ); # get all indexes
  foreach my $index (@index_arr) {
    if ( $index % 9 > 0 ) {  # skip possible coincidence
      Xormon::log("skip coincidence \$index $index $metrics[$index+0],$metrics[$index+1],$metrics[$index+2],$metrics[$index+3],$metrics[$index+4]");
      next;
    }
    my $datetime = $metrics[$index+1];
    $datetime =~ s/=====double-colon=====/\:/g;
    my $timestamp;
    if (defined $datetime && $datetime =~ /^\d+$/) {
      # new agent - alredy sent unix timestamp
      $timestamp = $datetime;
    }
    else {
      # old agent - send datetime text
      $datetime =~ s/\s+USAST\s+/ /; # workaround for AIX custom timezone
      $timestamp = str2time($datetime);
    }
    my $node_id       = $metrics[$index+2];
    my $resource_name = $metrics[$index+3];
    my $resource_type = $metrics[$index+4];
    my $description   = $metrics[$index+5];
    my $label         = $metrics[$index+6];
    my $seq_number    = $metrics[$index+7];
    my $sense_data    = $metrics[$index+8];
    my ($remote_wwnn, $remote_wwpn, $local_wwpn) = split /\//, $sense_data;
    #{ sequence_number => 24, item_id => "3FC43EEA-4489-40FB-8BDD-4FD4FA53BF3D", time => 1745565347, label => "FCP_ERR14", resource_name => "fscsi1", resource_type => "emfscsi", description => "ATTACHED SCSI TARGET DEVICE ERROR", sense_data => { FCP_ERR => { 'Remote WWNN' => '50050760440BCE0A', 'Local WWPN' => 'C050760592F600B2', 'Remote WWPN' => '50050760448BCE0A' } } },
    my $sense_data_hash = ();

    if ($remote_wwnn || $remote_wwpn || $local_wwpn) {
      $sense_data_hash = {
        "FCP_ERR" => {
          'Remote WWNN' => $remote_wwnn,
          'Remote WWPN' => $remote_wwpn,
          'Local WWPN'  => $local_wwpn,
        }
      };
    }

    push @aix_log_data, {
      "sequence_number" => $seq_number,
      "item_id"         => $uuid,
      "time"            => $timestamp,
      "label"           => $label,
      "resource_name"   => $resource_name,
      "resource_type"   => $resource_type,
      "description"     => $description,
      "sense_data"      => $sense_data_hash,
    };
  }
  if (@aix_log_data) {
    #print Dumper \@aix_log_data;
    $xormon->saveAixLog(\@aix_log_data);
  }

  # NFSTAT IOSTAT READ
  my %nfs_io_data = ();
  (@index_arr) = grep { $metrics[$_] eq 'nfs_iostat_read' } ( 0 .. @metrics - 1 );
  foreach my $index (@index_arr) {
    if ( $index % 9 > 0 ) {
      Xormon::log("skip coincidence \$index $index $metrics[$index+0],$metrics[$index+1],...");
      next;
    }

    my $mount_point = $metrics[$index+1];
    my $hash_key_mounted = lc(Xormon::create_hash_key("Linux" . $mount_point));
    my $uuid_nfs = "$uuid" . "_" . "$hash_key_mounted";

    if ( !exists $nfs_io_arch_list{$uuid_nfs} ) {
      $nfs_io_arch_list{$uuid_nfs} = "1";

      # architecture
      my %nfs_io_arch = (
        "item_id"   => $uuid_nfs,
        "label"     => $mount_point,
        "hw_type"   => "linux",
        "subsystem" => "nfs_iostat",
        "parents"   => [$uuid]
      );
      push(@architecture_nfs_io, \%nfs_io_arch);
    }

    $nfs_io_data{$uuid_nfs}{'read_iops'}     = sanitize($metrics[ $index + 2 ]);
    $nfs_io_data{$uuid_nfs}{'read_data'}     = sanitize($metrics[ $index + 3 ]) * 1024;
    $nfs_io_data{$uuid_nfs}{'read_retrans'}  = sanitize($metrics[ $index + 4 ]);
    $nfs_io_data{$uuid_nfs}{'read_exec_ms'}  = sanitize($metrics[ $index + 5 ]);
    $nfs_io_data{$uuid_nfs}{'read_queue_ms'} = sanitize($metrics[ $index + 6 ]);
    $nfs_io_data{$uuid_nfs}{'read_errors'}   = sanitize($metrics[ $index + 7 ]);
    if ( Xormon::isdigit($metrics[ $index + 6 ]) ) {
      $conf{$uuid_nfs}{'has_queue_tab'} = 1;
    } else {$conf{$uuid_nfs}{'has_queue_tab'} = 0}
      if ( Xormon::isdigit($metrics[ $index + 7 ]) ) {
      $conf{$uuid_nfs}{'has_errors_tab'} = 1;
    } else {$conf{$uuid_nfs}{'has_errors_tab'} = 0}
  }

  # NFSTAT IOSTAT WRITE
  (@index_arr) = grep { $metrics[$_] eq 'nfs_iostat_write' } ( 0 .. @metrics - 1 );
  foreach my $index (@index_arr) {
    if ( $index % 9 > 0 ) {
      Xormon::log("skip coincidence \$index $index $metrics[$index+0],$metrics[$index+1],...");
      next;
    }

    my $mount_point = $metrics[$index+1];
    my $hash_key_mounted = lc(Xormon::create_hash_key("Linux" . $mount_point));
    my $uuid_nfs = "$uuid" . "_" . "$hash_key_mounted";

    $nfs_io_data{$uuid_nfs}{'write_iops'}     = sanitize($metrics[ $index + 2 ]);
    $nfs_io_data{$uuid_nfs}{'write_data'}     = sanitize($metrics[ $index + 3 ]) * 1024;
    $nfs_io_data{$uuid_nfs}{'write_retrans'}  = sanitize($metrics[ $index + 4 ]);
    $nfs_io_data{$uuid_nfs}{'write_exec_ms'}  = sanitize($metrics[ $index + 5 ]);
    $nfs_io_data{$uuid_nfs}{'write_queue_ms'} = sanitize($metrics[ $index + 6 ]);
    $nfs_io_data{$uuid_nfs}{'write_errors'}   = sanitize($metrics[ $index + 7 ]);
  }

  # Save all nfs (read & write)
  foreach my $uuid (keys %nfs_io_data) {
    $perf{'linux'}{'nfs_iostat'}{$uuid}{$time} = $nfs_io_data{$uuid};
    #print Dumper $nfs_io_data{$uuid};
  }

  # Info about eth adapters - physical location
  my %adapters;
  (@index_arr) = grep { $metrics[$_] eq 'eth-hw-path' } ( 0 .. @metrics - 1 ); # get all indexes, here should be only one
  foreach my $index (@index_arr) {
    if ( $index % 9 > 0 ) { # skip possible coincidence
      Xormon::log("skip coincidence \$index $index $metrics[$index+0],$metrics[$index+1]");
      next;
    }

    my $payload = $metrics[$index+1] // '';
    next if $payload eq '';
    my @tokens = split /,/, $payload;
    @tokens = grep { defined $_ && $_ ne '' } map { s/^\s+|\s+$//gr } @tokens;

    # entXX, physical_location  ->  { physical_location => entX }
    for ( my $i = 0; $i + 1 < @tokens; $i += 2 ) {
      my $ent = $tokens[$i];
      my $loc = $tokens[$i+1];
      next unless $ent =~ /^ent\d+$/ && $loc ne '';
      $adapters{$loc} = $ent;
    }
  }
  if (%adapters){
    #print Dumper \%adapters;
    $conf{$uuid}{'adapters'} = \%adapters;
  }

  my %linux_volumes = ();
  (@index_arr) = grep { $metrics[$_] eq 'linux_lvm' } ( 0 .. @metrics - 1 );
  foreach my $index (@index_arr) {
    if ( $index % 9 > 0 ) {
        Xormon::log("skip coincidence \$index $index $metrics[$index+0],$metrics[$index+1],$metrics[$index+2],$metrics[$index+3]...");
        next;
    }
    my $volume_group = $metrics[$index+1];
    my $lv           = $metrics[$index+2];
    my $filesystem   = $metrics[$index+3];
    my $lun          = $metrics[$index+4];
    $lun             = '-' if $lun eq '' || $lun eq 'unknown';
    my $disk         = $metrics[$index+5];
    next unless $volume_group && $lv && $disk;

    $linux_volumes{$volume_group}{'disks'}{$disk} = $lun;
    $linux_volumes{$volume_group}{'logical_volumes'}{$lv}{'filesystem'} = $filesystem;
    $linux_volumes{$volume_group}{'logical_volumes'}{$lv}{'_disks_tmp'}{$disk} = 1;
  }
  foreach my $vg (keys %linux_volumes) {
    foreach my $lv (keys %{ $linux_volumes{$vg}{'logical_volumes'} }) {
      $linux_volumes{$vg}{'logical_volumes'}{$lv}{'disks'} =
        [ sort keys %{ $linux_volumes{$vg}{'logical_volumes'}{$lv}{'_disks_tmp'} } ];
      delete $linux_volumes{$vg}{'logical_volumes'}{$lv}{'_disks_tmp'};
    }
  }
  if (%linux_volumes) {
    $conf{"$uuid"}{'linux_volgroup_list'} = encode_json( \%linux_volumes );
  }

  #
  # PSI
  #
  my %psi = ();
  (@index_arr) = grep { $metrics[$_] eq 'psi' } ( 0 .. @metrics - 1 );
  foreach my $index (@index_arr) {
    if ( $index % 9 > 0 ) {    # skip possible coincidence
      Xormon::log("skip coincidence \$index $index $metrics[$index+0],$metrics[$index+1],$metrics[$index+2],$metrics[$index+3],$metrics[$index+4]");
      next;
    }
    if ( Xormon::isdigit( $metrics[ $index + 1 ] ) and Xormon::isdigit( $metrics[ $index + 2 ] ) and Xormon::isdigit( $metrics[ $index + 3 ] ) and Xormon::isdigit( $metrics[ $index + 4 ] ) and Xormon::isdigit( $metrics[ $index + 5 ] ) and Xormon::isdigit( $metrics[ $index + 6 ] ) ) {
      %psi = (
        "psi_cpu_full"      => $metrics[ $index + 1 ],
        "psi_cpu_some"      => $metrics[ $index + 2 ],
        "psi_io_full"       => $metrics[ $index + 3 ],
        "psi_io_some"       => $metrics[ $index + 4 ],
        "psi_memory_full"   => $metrics[ $index + 5 ],
        "psi_memory_some"   => $metrics[ $index + 6 ],
      );
      $conf{$uuid}{"psi-stat"} = $time;
    }
    else {
      Xormon::error("$uuid $time agent psi not number data $metrics[$index+1] $metrics[$index+2] $metrics[$index+3] $metrics[$index+4] $metrics[$index+5] $metrics[$index+6]");
    }
  }

  # all server data
  my %linux_data;
  if (%ame) {
    %linux_data = ( %cpu, %mem, %pgs, %qca, %disk_total_perf, %ame, %total_lan_perf, %total_san_perf, %psi );
  }
  else {
    %linux_data = ( %cpu, %mem, %pgs, %qca, %disk_total_perf, %total_lan_perf, %total_san_perf, %psi );
  }

  $perf{'linux'}{'server'}{$uuid}{$time} = ( \%linux_data );

  #Volumes Disk WWNs
  my @disk_wwns;
  my @disk_array = split( ":", $line );
  for ( my $i = 0; $i < scalar(@disk_array); $i++ ) {
    push @disk_wwns, $disk_array[ $i + 2 ] if ( $disk_array[$i] eq "disk_id" );
  }

  my @wwns = (@disk_wwns, @san_host_wwns);

  # Architecture
  %linux_arch = (
    "item_id"   => $uuid,
    "label"     => $label,
    "hw_type"   => "linux",
    "subsystem" => "server",
    "parents"   => []
  );

  $linux_arch{"wwns"} = \@wwns if @disk_wwns; # disk id wwn coming only once a day, fc port wwn every run, send all wwn only when disk id exists
  if (scalar @interfaces > 0) {
    $linux_arch{'interfaces'} = \@interfaces;
  }
  $linux_arch{'agent_mapping'} = $agent_uuid if $agent_uuid;
  $linux_arch{'agent_type'} = $agent_type if $agent_type;

  #push(@architecture, \%linux_arch);

  #save architecture
  #if (@architecture) {
  #  # print Dumper ("1335",@architecture);
  #  my $rc = $xormon->saveArchitectureAgent(\@architecture);
  #  # status code
  #  if ($rc eq "401") {
  #    Xormon::error("1339 Unauthorized");
  #    # return ();
  #  } elsif ($rc ne "201" ) {
  #    Xormon::error("Error 1342 from $ip_address \$rc $rc");
  #    print Dumper ("1342",@architecture);
  #    # return ();
  #  }
  #  else {
  #    # print "1347 seems to be ok \$rc $rc\n";
  #  }
  #}

  #save configuration
  #if (%conf) {
  #  # print Dumper ("1353",\%conf);
  #  my $rc = $xormon->saveConfJSON(\%conf);
  #  # status code
  #  if ($rc eq "401") {
  #    Xormon::error("1357 Unauthorized");
  #    # return ();
  #  } elsif ($rc ne "201" ) {
  #    Xormon::error("Error 1360 from $ip_address \$rc $rc");
  #    print Dumper ("1360",\%conf);
  #    # return ();
  #  }
  #  else {
  #    # print "1365 seems to be ok \$rc $rc\n";
  #  }
  #}

  # send data to backend
  if (%perf) {

    #print Dumper ("1371",\%perf);
    # my $rc = $xormon->saveJSON2(\%perf);
    my $rc = "201";

    # status code
    if ( $rc eq "401" ) {
      Xormon::error("Unauthorized");
      return ();
    }
    elsif ( $rc ne "201" ) {
      Xormon::error("Error 1379 from $ip_address \$rc $rc");
      print Dumper ( "1379", \%perf );
      return ();
    }
    else {
      # print "1384 seems to be ok \$rc $rc\n";
      if (%counter_data) {
        if ( Storable::store \%counter_data, "$last_agent_counter_data_file" ) {

          # print "1387 data stored to $last_agent_counter_data_file\n";
        }
        else {
          print "1390 data NOT stored to $last_agent_counter_data_file\n";
        }
      }
      return $time;
    }
  }
}

#
# this protocol accepts perf data file (from hyperv), stores it to tmpdir/< 1st atom contain >/< 2nd atom contain >/<filename is 8th atom contain>
# for future: you can use 1st & 2nd atom as a config and on this base you can choose dir for saving files
#
sub store_data_63 {
  my $xormon = shift;
  my $data   = shift;    # this is pointer !!

  # print $$data;
  # print "data_end\n";

  #example of $data here incl item names for docum purpose ! data is one line !
  # HYPERV:Notebook:::Wed Feb 12 11:58:34 2014:file_name:file_length:::file_content i.e. data to transfer
  # data to transfer is test file but char pipe"|" is used as eol because of different eol in Windows and Linux
  # char pipe"|" in orig data is hardcoded as "=====svislitko====="

  ( my $folder_name, my $subfolder_name, undef, undef, my $date1, my $date2, my $date3, my $filename, my $file_length ) = split( ":", $$data );

  my $dir_name = "$TMPDIR/$folder_name";
  if ( !-d $dir_name ) {
    mkdir( $dir_name, 0777 ) || error( "Can't mkdir $dir_name: $!" . __FILE__ . ":" . __LINE__ ) && return 0;
  }
  $subfolder_name =~ s/=====colon=====/:/g;
  $dir_name = "$TMPDIR/$folder_name/$subfolder_name";
  if ( !-d $dir_name ) {
    mkdir( $dir_name, 0777 ) || error( "Can't mkdir $dir_name: $!" . __FILE__ . ":" . __LINE__ ) && return 0;
  }
  my $perf_file   = "$dir_name/$filename";
  my $perf_string = ( split( ":", $$data, 12 ) )[11];
  my $size        = length $perf_string;

  # create linux eol
  $perf_string =~ tr/\|/\n/;
  $perf_string =~ s/=====svislitko=====/\|/g;

  open( PERF_FILE, ">", $perf_file ) || error( "Can't open $perf_file: $!" . __FILE__ . ":" . __LINE__ ) && return 0;
  print PERF_FILE $perf_string;    # "$file_content\n";
  close(PERF_FILE);

  #$windows_data_dir_name = $dir_name; # signal to call win routine
  $windows_data_dir_name = $subfolder_name;
  return $size;
}

sub docker() {
  my $xormon = shift;
  my $line   = shift;
  my $type   = shift;
  my %perf;

  my @parts = split( '\|', $line );
  my @confs = split( ':',  $parts[0] );

  # uuid
  my $uuid = $confs[2];

  # label
  my $label = $confs[1];

  # time
  my $time = $confs[3];

  my $data = from_json( $parts[1] );
  $perf{'docker'}{$type}{$uuid}{$time} = $data->{metrics} ? $data->{metrics} : $data;

  # Arch
  my @architecture;
  my %docker_arch = (
    "item_id"   => $uuid,
    "label"     => $label,
    "hw_type"   => "docker",
    "subsystem" => lc($type),
    "parents"   => $data->{parents}  ? $data->{parents}  : [],
    "children"  => $data->{children} ? $data->{children} : []
  );
  push( @architecture, \%docker_arch );

  if ( $data->{hostname} ) {
    my $toCheck = md5_hex( 'docker-' . $data->{hostname}{label} );
    my $check   = md5_hex('docker-Others');
    if ( $check eq $toCheck ) {
      my $address_uuid  = md5_hex( 'docker-' . $address );
      my %hostname_arch = (
        "item_id"   => $address_uuid,
        "label"     => $address,
        "hw_type"   => "docker",
        "subsystem" => "host",
        "children"  => [$uuid]
      );
      push( @architecture, \%hostname_arch );
    }
    else {
      my %hostname_arch = (
        "item_id"   => $data->{hostname}{uuid},
        "label"     => $data->{hostname}{label},
        "hw_type"   => "docker",
        "subsystem" => "host",
        "children"  => [$uuid]
      );
      push( @architecture, \%hostname_arch );
    }
  }

  #save architecture
  $xormon->saveArchitecture( \@architecture );

  # send data to backend
  my $rc = $xormon->saveJSON2( \%perf );

  # status code
  if ( $rc eq "401" ) {
    Xormon::error("Unauthorized");
    return ();
  }
  elsif ( $rc ne "201" ) {
    Xormon::error("Error");
    return ();
  }
  else {
    return $time;
  }
}

# Multipath HS of one server 
# the file is sent (and resent) in the periodic send block, the agent sends multipath data only once per 20min
sub save_multipath_hs {
  my $item_id   = shift;
  my $multi_lin = shift;    # parsed path_lin atoms
  my $lsdisk    = shift;    # parsed lsdisk atoms

  my %hs_status = ( 'ok' => 'ok', 'warning' => 'warning', 'critical' => 'error' );

  # status per disk, older agents do not send the status field -> skip these disks
  my %disks = ();
  foreach my $disk ( values %{$multi_lin} ) {
    next unless defined $disk->{status} && exists $hs_status{ lc( $disk->{status} ) };
    my $alias = defined $disk->{alias} ? $disk->{alias} : '';
    $alias =~ s/=====double-colon=====/\:/g;
    $alias =~ s/^\s+|\s+$//g;
    $alias = $disk->{wwid} if $alias eq '' && defined $disk->{wwid};
    $disks{$alias} = $hs_status{ lc( $disk->{status} ) };
  }
  foreach my $disk ( values %{$lsdisk} ) {
    next unless defined $disk->{status} && exists $hs_status{ lc( $disk->{status} ) };
    my $label = defined $disk->{label} ? $disk->{label} : '';
    $label =~ s/=====double-colon=====/\:/g;
    $disks{$label} = $hs_status{ lc( $disk->{status} ) };    # all paths of one hdisk have the same status
  }

  ( my $file_id = $item_id ) =~ s/[^A-Za-z0-9_.-]/_/g;
  my $hs_file = "$linux_arch_conf/hs_multipath_$file_id.json";

  if ( !%disks ) {
    unlink $hs_file if -f $hs_file;    # never send fake ok
    return 0;
  }

  my @error   = sort grep { $disks{$_} eq 'error' } keys %disks;
  my @warning = sort grep { $disks{$_} eq 'warning' } keys %disks;
  my $status  = @error ? 'error' : @warning ? 'warning' : 'ok';
  my $data    = "";
  if ( $status eq 'ok' ) {
    $data = "Multipath: all " . scalar( keys %disks ) . " disks OK";
  }
  else {
    my @parts = ();
    push( @parts, "Critical: " . join( ", ", @error ) )   if @error;
    push( @parts, "Warning: " . join( ", ", @warning ) ) if @warning;
    $data = "Multipath: " . join( "; ", @parts );
  }

  my %hs = ( 'item_id' => $item_id, 'type' => 'health', 'status' => $status, 'data' => $data );
  if ( !Xormon::save_as_json( $hs_file, \%hs ) ) {
    Xormon::error( "Cannot save multipath health status to $hs_file " . __FILE__ . ":" . __LINE__ );
    return 0;
  }

  return 1;
}

# Multipath HS "ok" for a Linux server without multipath
# agents 8.50-0+ send multipath status, so no path_lin from them means no multipath devices,
# path_lin comes only once per 20min, so a file with real multipath data is kept until it expires (2h) in the send block
sub save_no_multipath_hs {
  my $item_id = shift;
  my $version = shift;

  my $no_multipath_data = "Multipath: no multipath devices";

  return 0 unless defined $version && $version =~ /^(\d+)\.(\d+)/ && ( $1 > 8 || ( $1 == 8 && $2 >= 50 ) );

  ( my $file_id = $item_id ) =~ s/[^A-Za-z0-9_.-]/_/g;
  my $hs_file = "$linux_arch_conf/hs_multipath_$file_id.json";

  if ( -f $hs_file ) {
    my $hs = Xormon::read_json($hs_file);
    return 0 if ref($hs) eq "HASH" && ( !defined $hs->{data} || $hs->{data} ne $no_multipath_data );    # real multipath data
  }

  my %hs = ( 'item_id' => $item_id, 'type' => 'health', 'status' => 'ok', 'data' => $no_multipath_data );
  if ( !Xormon::save_as_json( $hs_file, \%hs ) ) {
    Xormon::error( "Cannot save multipath health status to $hs_file " . __FILE__ . ":" . __LINE__ );
    return 0;
  }

  return 1;
}

sub isdigit {
  my $digit = shift;
  my $text  = shift;

  if ( !defined $digit || $digit eq '' ) {
    return 0;
  }

  #if ( $digit eq 'U' ) {
  #  return 1;
  #}

  my $digit_work = $digit;
  $digit_work =~ s/[0-9]//g;
  $digit_work =~ s/\.//;
  $digit_work =~ s/^-//;
  $digit_work =~ s/e//;
  $digit_work =~ s/\+//;
  $digit_work =~ s/\-//;

  if ( length($digit_work) == 0 ) {

    # is a number
    return 1;
  }

  #if (($digit * 1) eq $digit){
  #  # is a number
  #  return 1;
  #}

  # NOT a number
  return 0;
}

sub uuid_big_endian_format {
  my $uuid       = uc shift;
  my $delimiter  = shift;
  my @uuid_parts = ();

  if ($delimiter) {
    if ( $uuid =~ /(.{8})$delimiter(.{4})$delimiter(.{4})$delimiter(.{4})$delimiter(.{12})/ ) {
      @uuid_parts = ( $1, $2, $3, $4, $5 );
    }
  }
  else {
    @uuid_parts = unpack( "a8 a4 a4 a4 a12", $uuid );
  }

  for ( my $i = 0; $i < 3; $i++ ) {
    $uuid_parts[$i] = join( '', reverse( split /(..)/, $uuid_parts[$i] ) );
  }
  return join( '-', @uuid_parts );
}

#
# AS400 part
# training data
#my $message ="9117-MMC*44K8102:as401:8:1716235534:May 20 2024 22:05:34.440 version 1.1.8.2024-07-27:2024-07-27::::S0200INFO:::AS401:000100:0:0.0:13:8:S0200PROCS:::0.3:1.00:2:1:0.0:672:S0200ASPJOB:::246:93177:59.0274:102125:193:163520:S0200ADDR:::0.013:0.073:0.000:0.000:0.000:0.000:S0200STORAGE:::6351:6425:5201408:0:0.3:5201408:S0400STORAGE:::AS401:000100:5201408:300308:260070::S040001Parm1:::*FIXED:*MACHINE:575988:291968:::S040001Parm2:::32767:0.0:0.0:0.0:0.0:14.9:S040001Parm3:::0.0:0.0:575988:97:0::S040001Parm4:::1:8.08:100.00:10.00:0.00:10.00:S040001Parm5:::0:0:575988:575988:::S040002Parm1:::*CALC:*BASE:4053288:4600:::S040002Parm2:::89:0.0:0.0:0.0:0.0:3912.0:S040002Parm3:::0.0:0.0:0:573:0::S040002Parm4:::1:4.99:100.00:12.00:1.00:200.00:S040002Parm5:::5:32767:4053288:0:::S040003Parm1:::*CALC:*INTERACT:520120:0:::S040003Parm2:::127:0.0:0.0:0.0:0.0:0.0:S040003Parm3:::0.0:0.0:520120:2:0::S040003Parm4:::1:10.00:100.00:12.00:1.00:200.00:S040003Parm5:::5:32767:520120:520120:::S040004Parm1:::*CALC:*SPOOL:52012:0:::S040004Parm2:::5:0.0:0.0:0.0:0.0:0.0:S040004Parm3:::0.0:0.0:52012:0:0::S040004Parm4:::2:1.00:100.00:5.00:1.00:100.00:S040004Parm5:::5:32767:52012:52012:::ASP001Parm1:::::not known:no status:::ASP002Parm1:::::not known:no status:::ASP033Parm1:::IASP001:IASP001:primary iASP:vary off:IASP001::ASP001Parm2:::1:44:0:90:system ASP::ASP001Parm3:::93177:38177:0:0:93177:38177:ASP002Parm2:::1:2:0:90:user ASP not contain library::ASP002Parm3:::8948:8945:0:0:8948:8945:ASP033Parm2:::1:2:0:90:user ASP contain library::ASP033Parm3:::8948:0:0:0:8948:0:ASP001Parm4:::0:32:0:3:24:2:ASP001Parm5:::0::::::ASP002Parm4:::0:0:0:0:0:0:ASP002Parm5:::0::::::ASP033Parm4:::0:0:0:0:0:0:ASP033Parm5:::0::::::ASPParm7:::1:SV-YA9GTJG:0:0:3:2:ASPParm7:::2:KT-S4HDLYS:0:0:0:0:ASPParm7:::33:SY-GEFHTM4:0:0:0:0:IFCD0100PAR1:::ETHLINE:Active:ELAN:B6xC5xD5x19x43x02:4:2:IFCD0100PAR2:::0:0:0:0:0:0:IFCD0100PAR1:::*LOOPBACK:Active:LOOPBACK:00x00x00x00x00x00:0:0:IFCD0100PAR2:::0:0:0:0:0:0:LTCParm1:::1:0:0:5.733:0.000::LTCParm1:::2:0:0:0.000:0.000::S040005Parm1:::*FIXED:1:256:0:MILAN:QGPL:S040005Parm2:::1:0.0:0.0:0.0:0.0:0.0:S040005Parm3:::0.0:0.0:256:0:0::S040005Parm4:::0:0.00:0.00:0.00:0.00:0.00:S040005Parm5:::0:0:256:256:::LST300JOB1:::Q1ACPDST   QBRMS      226828:Q1ABRMNET:QBRMS:PJ :0.1:DLYW:LST300JOB2:::04.59.492:1:DLY-60:39:*BASE:30:LST300JOB3:::193:0006.16.32.006:0:0:0000.00.00.337:0:LST300JOB4:::1:106977:1:0:::LST300JOB1:::SCPF       QSYS       000000::QSYS:SYS:0.0:EVTW:LST300JOB2:::04.59.492:1::25:*BASE:40:LST300JOB3:::193:0000.00.04.133:0:0:0000.00.00.000:0:LST300JOB4:::0:113725:0:0:::LST300JOB1:::QSYSARB3   QSYS       226678::QSYS:SYS:0.0:EVTW:LST300JOB2:::04.59.492:1::0:*BASE:00:LST300JOB3:::193:0000.00.00.039:0:0:0000.00.00.000:0:LST300JOB4:::0:2013:0:0:::LST300JOB1:::QDBSRV01   QSYS       226684::QSYS:SYS:0.0:EVTW:LST300JOB2:::04.59.492:1::5:*BASE:09:LST300JOB3:::193:0000.00.56.329:0:0:0000.00.00.001:0:LST300JOB4:::0:21044:0:0:::LST300JOB1:::QDBSRV02   QSYS       226685::QSYS:SYS:0.0:DEQW:LST300JOB2:::04.59.492:1::5:*BASE:16:LST300JOB3:::193:0000.00.00.036:0:0:0000.00.00.000:0:LST300JOB4:::0:927:0:0:::LST300JOB1:::QDBSRV03   QSYS       226686::QSYS:SYS:0.0:DEQW:LST300JOB2:::04.59.492:1::5:*BASE:16:LST300JOB3:::193:0000.00.00.040:0:0:0000.00.00.000:0:LST300JOB4:::0:1039:0:0:::LST300JOB1:::QDBSRV04   QSYS       226687::QSYS:SYS:0.0:DEQW:LST300JOB2:::04.59.492:1::9:*BASE:52:LST300JOB3:::193:0000.08.50.045:0:0:0000.00.00.008:0:LST300JOB4:::0:14454:0:0:::LST300JOB1:::QDBSRV05   QSYS       226688::QSYS:SYS:0.0:DEQW:LST300JOB2:::04.59.492:5::10:*BASE:52:LST300JOB3:::193:0000.08.57.117:0:0:0000.00.00.010:0:LST300JOB4:::0:147589:0:0:::LST300JOB1:::QDCPOBJ1   QSYS       226689::QSYS:SYS:0.0:EVTW:LST300JOB2:::04.59.492:1::0:*BASE:60:LST300JOB3:::193:0000.00.00.001:0:0:0000.00.00.000:0:LST300JOB4:::0:7:0:0:::LST300JOB1:::QDCPOBJ2   QSYS       226690::QSYS:SYS:0.0:EVTW:LST300JOB2:::04.59.492:1::0:*BASE:60:LST300JOB3:::193:0000.00.00.001:0:0:0000.00.00.000:0:LST300JOB4:::0:7:0:0:::";

#line2 example - pools counted from 01 to 64
# 8203-E4A*0659DC4:prg2i:4:1450041258:Dec 13 2015 21:14:18.360 version 1.0.0:::::
# S0220PARAM1:::PRG2I:000001:0:2:1.6:305:
# S0220PARAM2:::3:0.80:1:261:821:163520:
# S0400STORAGE:::PRG2I:000001:7396352:270016:422656::
# S0400STORAGEL:::7396352:270016:422656:::
# S040001Parm1:::*FIXED:*MACHINE:716800:355164:::
# S040001Parm2:::32767:0.0:0.0:0.0:0.0:28.0:
# S040001Parm3:::0.0:0.0:716800:95:0::
# S040001Parm4:::1:6.02:100.00:10.00:0.00:10.00:
# S040001Parm5:::0:0:716800:716800:::
# S040002Parm1:::*CALC:*BASE:6609664:4528:::S040002Parm2:::100:0.1:0.6:0.2:2.5:6752.9:S040002Parm3:::0.0:0.0:0:599:0::
# S040002Parm4:::1:6.16:100.00:12.00:1.00:200.00:S040002Parm5:::5:32767:6609664:0:::
# S040003Parm1:::*FIXED:*INTERACT:1024000:0:::S040003Parm2:::7:0.0:0.0:0.1:1.3:143.4:S040003Parm3:::0.0:0.0:1024000:12:0::
# S040003Parm4:::1:10.00:100.00:12.00:1.00:200.00:S040003Parm5:::5:32767:1024000:1024000:::
# S040004Parm1:::*FIXED:*SPOOL:102400:0:::S040004Parm2:::2:0.0:0.0:0.0:0.0:0.0:S040004Parm3:::0.0:0.0:102400:1:0::
# S040004Parm4:::2:1.00:100.00:5.00:1.00:100.00:S040004Parm5:::5:32767:102400:102400:::
# S040005Parm1:::*FIXED:1:256:0:MILAN:QGPL:
# S040005Parm2:::1:0.0:0.0:0.0:0.0:0.0:
# S040005Parm3:::0.0:0.0:256:0:0::
# S040005Parm4:::0:0.00:0.00:0.00:0.00:0.00:
# S040005Parm5:::0:0:256:256:::
#line4 example
# 8203-E4A*0659DC4:prg2i:4:1454495512:Feb 03 2016 10:31:52.720 version 1.0.0:::::
# LST300JOB1:::RTV_SYSSTS CZ50257PH  177793:PH_SBS:CZ50257PH:BCH:0.5:RUN:
# LST300JOB2:::01.056:1:PGM-C_RTVSTS:10:*BASE:50:
# LST300JOB3:::258:0000.00.00.429:0:0:0000.00.00.005:0:
# LST300JOB4:::5:340:2:3:::
#line5 example
# ASP123Parm1:::resource:device:1:1:database:primary:ASP123Parm1:::
# ASP123Parm2:::1:2:3:4:5::
# ASP123Parm3:::1:2:3:4:5:6:
# ASP123Parm4:::1:2:3:4:5:6:
#line6 example
# IFCD0100PAR1:::ETHLINE:Active:ELAN:00x21x5Ex19x76xA1:134458:6512106:IFCD0100PAR1:::
# IFCD0100PAR2:::2586:0:0:2385:0:0:IFCD0100PAR2:::
#line7 example
# ASPParm7:::1:68-0ECD5C0:1:1:2:2:
#line8 example - latency
# LTCParm1:::ASP number:Buffer overruns:Buffer underruns:Disk service time:Disk wait time::
# LTCParm1:::1:0:0:2.971:0.013::
# LTCParm1:::2:0:0:1.696:0.000::
# LTCParm1:::33:0:0:1.340:0.000::
# MultiPath
# MultiPath:::sql_hardware_status:sql_host_wwpn:sql_resource_name:sql_protection_status:sql_serial_number:sql_mirrored_unit_status:
# MultiPath:::ACTIVE::DD001::YMQDJNBK3ZSF::

sub as400 {
  my $xormon     = shift;
  my $line_ref   = shift;
  my $ip_address = shift;

  my $line = $$line_ref;
  #my %perf;
  #my %conf;
  #my @architecture;

  if ($print_as400_perf_data) {
    Xormon::log( "3350 \$line $line\n");
  }

  my @atoms   = split( ':', $line );
  my @confs   = @atoms[ 0 .. 10 ];
  my @metrics = @atoms[ 11 .. $#atoms ];

  # label
  my $label = $confs[1];
  my $lpar_id = $confs[2];
  # time
  my $time = $confs[3];

  my $serial = substr( $confs[0], 9, 7 );
  if ($first_mapping) {
    $first_mapping = 0;
    $mapping       = $xormon->powerAgentMapping( $serial, $label, $lpar_id );
    my $subs = substr $line, 0, 150;
    print "6760 my time ".time()." \$subs $subs\n"; # if ($print_as400_perf_data);
    # $subs 9105-42A*7891C81:ACC01PRD:1:1790730691:Sep 30 2026 05:11:31.180 version 1.1.7:2099-01-01::::S0200INFO:::SI.....
  }
  if ( $ip_address !~ /^127/ ) {    # do not test localhost as it is internal monitoring
    if ( !defined $mapping->{item_id} ) {
      Xormon::log("2026 No mapping for $serial, $label, $lpar_id\n");
      Xormon::error("2026 No mapping for $serial, $label, $lpar_id\n");
      return ($time);               # as symbol of success, to not store many data on agent side
    }
  }

  # uuid
  my $agent_uuid = $mapping->{item_id};
  my $uuid       = $mapping->{item_id};
  my $agent_type = "as400";
  $uuid = "as400_$uuid";    # diff from power LPAR uuid
                            # Xormon::log( "2036 \$uuid $uuid from $ip_address\n");

  $last_agent_counter_data_file = "$TMPDIR/" . "$uuid" . ".storable";
  my $hashref = "";
  if (-f $last_agent_counter_data_file and (-s $last_agent_counter_data_file > 0)) {
    eval {
      $hashref = Storable::retrieve($last_agent_counter_data_file) if -f $last_agent_counter_data_file and (-s $last_agent_counter_data_file > 0);
    };
    if ($@) {
      chomp $@;
      Xormon::error("$@, file will be deleted");
    }
    unlink ($last_agent_counter_data_file) or Xormon::error("Cannot delete the file $last_agent_counter_data_file");
  }
  # my %counter_data = ();
  %counter_data = %{$hashref} if defined $hashref and $hashref ne "";

  #print "last \%counter_data\n";
  print Dumper ("2039",\%counter_data) if %counter_data and $print_as400_perf_data;

  # conf data
  # there are 2 types of incoming data from older or newer agents
  # 6th and 7th atom is
  # :22.290 version 1.1.9d2099-01-01:2099-01-01::::LTCPa
  # :34.440 version 1.1.8.2024-07-27:2024-07-27:
  # :31.180 version 1.1.7:2099-01-01:
  # :32.720 version 1.0.0::::
  #
  # for some trouble with unix time -> convert human time to unix for version under 1.1.9d
  # or always take unix time for new IBMi agent starting 1.1.9d
  # ( $time, undef ) = split( " ", $confs[6] );
  # $time = "$confs[4]:$confs[5]:$time";
  # $time = str2time($time);
  #
  # do it for every line of communication cus the time can change - communication can last more seconds
  # but analyze version only for 1st line

  if (! exists $conf{$uuid}) { # apparently 1st line
    (undef, my $version, undef)  = split( / version /, $confs[6] );
    if (length($version) > 5) {
      $version = substr ($version, 0, -10);
    }
    $version = "none" if (! defined $version) or $version eq "";
    $conf{$uuid}{version} = $version;
    if ( defined $confs[7] ) {
      $conf{$uuid}{version_date} = $confs[7];
    }
    else {
      #$conf{$uuid}{version_date} = substr( $confs[6], 6, 10 );
      $conf{$uuid}{version_date} = "none";
    }
    $conf{$uuid}{ip_address} = $ip_address;
    my $new_version = "1.1.9d";
    # CPAN::Version->vcmp returns values as well as operator <=>
    if (CPAN::Version->vcmp($version, $new_version) < 0) {
      # older version
      ( $time, undef ) = split( " ", $confs[6] );
      $time = "$confs[4]:$confs[5]:$time";
      $time = str2time($time);
      print "6819 older version $version time is set for $time\n"; 
    }
  }
  # $conf{$uuid}{ip_address} = $ip_address;

  my $version = $conf{$uuid}{version};
  my $new_version = "1.1.9d";
  # CPAN::Version->vcmp returns values as well as operator <=>
  if (CPAN::Version->vcmp($version, $new_version) < 0) {
    # older version
    ( $time, undef ) = split( " ", $confs[6] );
    $time = "$confs[4]:$confs[5]:$time";
    $time = str2time($time);
    # print "6819 older version $version time is set for $time\n"; 
  }

  # server
  my %server = ();
  my %cpu    = ();

  # Architecture
  my %as400_arch = (
    "item_id"   => $uuid,
    "label"     => $label,
    "hw_type"   => "as400",
    "subsystem" => "server",
    "parents"   => []
  );

  $as400_arch{'agent_mapping'} = $agent_uuid if $agent_uuid;
  $as400_arch{'agent_type'}    = $agent_type if $agent_type;

  push( @architecture, \%as400_arch );

  my (@index_arr) = grep { $metrics[$_] eq 'S0200PROCS' } ( 0 .. @metrics - 1 );
  foreach my $index (@index_arr) {
    if ( $index % 9 > 0 ) {    # skip possible coincidence

      #            Xormon::log("skip coincidence \$index $index $metrics[$index+0],$metrics[$index+1],$metrics[$index+2],$metrics[$index+3]");
      next;
    }
    if ( Xormon::isdigit( $metrics[ $index + 8 ] ) ) {
      $cpu{"active_threads_in_system"} = $metrics[ $index + 8 ];
    }
    else {
      Xormon::error("AS400 $uuid $time active_threads_in_system not number data $metrics[$index+8]");
    }
  }

  (@index_arr) = grep { $metrics[$_] eq 'S0200ASPJOB' } ( 0 .. @metrics - 1 );
  foreach my $index (@index_arr) {
    if ( $index % 9 > 0 ) {    # skip possible coincidence

      #            Xormon::log("skip coincidence \$index $index $metrics[$index+0],$metrics[$index+1],$metrics[$index+2],$metrics[$index+3]");
      next;
    }
    if ( Xormon::isdigit( $metrics[ $index + 3 ] ) and Xormon::isdigit( $metrics[ $index + 7 ] ) ) {

      $cpu{"jobs_in_system"}        = $metrics[ $index + 3 ];
      #$cpu{"jobs_in_system"}        = 0;
      $cpu{"active_jobs_in_system"} = $metrics[ $index + 7 ];
    }
    else {
      Xormon::error("AS400 $uuid $time (active_)jobs_in_system not number data $metrics[$index+3] $metrics[$index+7]");
    }
  }
  $perf{'as400'}{'server'}{$uuid}{$time} = ( \%cpu ) if %cpu;

  # ASP
  # ASP latency (srv & wait), prepare it in at once, save cus it is coming not in same line as other ASP data

  my (@index_asplat) = grep { $metrics[$_] eq "LTCParm1" } ( 0 .. @metrics - 1 );

  #print "178 LTCParm1 \@index_asplat @index_asplat\n" if (scalar @index_asplat);
  my %asplat = ();

  foreach my $index (@index_asplat) {

    # print "182 \$index $index\n";
    if ( $index % 9 > 0 ) {    # skip possible coincidence

      #       Xormon::log("skip coincidence \$index $index $metrics[$index,$metrics[$index+1],$metrics[$index+2],$metrics[$index+3]");
      next;
    }
    if ( Xormon::isdigit( $metrics[ $index + 3 ] ) and Xormon::isdigit( $metrics[ $index + 6 ] ) and Xormon::isdigit( $metrics[ $index + 7 ] ) ) {    #pool number, SVC time, wait time
      $asplat{ $metrics[ $index + 3 ] }{svc_time}  = $metrics[ $index + 6 ];
      $asplat{ $metrics[ $index + 3 ] }{wait_time} = $metrics[ $index + 7 ];
    }
  }

  print Dumper ("2115",\%asplat) if (%asplat and $print_as400_perf_data);

  my $last_agent_asplat_data_file = "$TMPDIR/" . "$uuid" . "_ASP.storable";
  if (%asplat) {
    if ( Storable::store \%asplat, "$last_agent_asplat_data_file" ) {
     # print "2119 data stored to $last_agent_asplat_data_file\n";
    }
    else {
      print "2122 data NOT stored to $last_agent_asplat_data_file\n";
    }
  }

  if ( !%asplat ) {
    #my $hashref = Storable::retrieve($last_agent_asplat_data_file) if -f $last_agent_asplat_data_file;
    #%asplat = %{$hashref} if defined $hashref;
    if (-f $last_agent_asplat_data_file and (-s $last_agent_asplat_data_file > 0)) {
      my $hashref = "";
      eval {
        $hashref = Storable::retrieve($last_agent_asplat_data_file);
      };
      if ($@) {
        chomp $@;
        Xormon::error("$@, corrupted file $last_agent_asplat_data_file will be deleted");
        unlink $last_agent_asplat_data_file;
      }
      unlink ($last_agent_counter_data_file) or Xormon::error("Cannot delete the file $last_agent_counter_data_file");
      %asplat = %{$hashref} if $hashref;
    }

    #print "last \%asplat_data\n";
    #print Dumper \%asplat_data;
  }
  # print "----- \$last_agent_asplat_data_file $last_agent_asplat_data_file\n";

  #
  # ASP disk_busy & disk IO aggregated), prepare it in at once
  # ASPParm7:::1:SV-YA9GTJG:0:0:3:2:ASPParm7:::2:KT-S4HDLYS:0:0:0:0:ASPParm7:::33:SY-GEFHTM4:0:0:0:0:

  (@index_asplat) = grep { $metrics[$_] eq "ASPParm7" } ( 0 .. @metrics - 1 );

  # print "193 \@index_asplat @index_asplat\n" if (scalar @index_asplat);
  my $indexes = "";
  foreach my $index (@index_asplat) {

    # print "196 \$index $index\n";
    $indexes .= ",$index";
    if ( $index % 9 > 0 ) {    # skip possible coincidence

      Xormon::log("skip coincidence ASPParm7 \$index $index $metrics[$index],$metrics[$index+1],$metrics[$index+2],$metrics[$index+3]");
      next;
    }
    if ( Xormon::isdigit( $metrics[ $index + 3 ] ) and Xormon::isdigit( $metrics[ $index + 5 ] ) and Xormon::isdigit( $metrics[ $index + 6 ] ) and Xormon::isdigit( $metrics[ $index + 7 ] ) ) {    # busy, IO in, IO out
      $asplat{ $metrics[ $index + 3 ] }{disk_busy}      = $metrics[ $index + 5 ];
      $asplat{ $metrics[ $index + 3 ] }{disk_io_aggreg} = $metrics[ $index + 6 ] + $metrics[ $index + 7 ];
      $asplat{ $metrics[ $index + 3 ] }{disk_serial}    = $metrics[ $index + 4 ];
    }
  }
  print "196 \$indexes $indexes\n" if ($indexes ne "") and ($print_as400_perf_data);

  # print Dumper ("207",\%asplat) if ($indexes ne "");

  #
  # ASP cycle
  #
  (@index_arr) = grep { $metrics[$_] =~ "ASP...Parm3" } ( 0 .. @metrics - 1 );
  my $aspcycle = "";

  # print "195: @index_arr\n";
  foreach my $index (@index_arr) {
    if ( $index % 9 > 0 ) {    # skip possible coincidence

      Xormon::log("skip coincidence \$index $index $metrics[$index+0],$metrics[$index+1],$metrics[$index+2],$metrics[$index+3]");
      next;
    }
    if ( Xormon::isdigit( $metrics[ $index + 3 ] ) and Xormon::isdigit( $metrics[ $index + 4 ] ) ) {
      #ASP capacity total, ASP capacity available total
      # ASP001Parm3:::93177:38177:0:0:93177:38177:ASP002Parm3:::8948:8945:0:0:8948:8945:ASP033Parm3:::8948:0:0:0:8948:0
      my $pool_number      = substr( $metrics[$index], 3, 3 );
      my $orig_pool_number = $pool_number;
      my $uuid_asp         = "$uuid" . "_ASP" . "$pool_number";

      #print "2177: \$pool_number $pool_number\n";
      $aspcycle .= "2177: \$pool_number $pool_number ";
      my $asp_label = substr( $metrics[$index], 0, 6 );
      $asp_label = "*SYSTEM" if $pool_number eq "001";
      if ( $pool_number > 32 ) {
        $pool_number -= 32;
        if ( $pool_number < 10 ) {
          $asp_label = "iASP00$pool_number";
        }
        else {
          $asp_label = "iASP0$pool_number";
        }
      }

      #print "2189 \$asp_label $asp_label\n";
      $aspcycle .= "2189 \$asp_label $asp_label ";
      my %asp_perf = ();
      $asp_perf{mem_alloc}      = ( $metrics[ $index + 3 ] - $metrics[ $index + 4 ] ) * 1024 * 1024;                                                  #Bytes
      $asp_perf{mem_free}       = $metrics[ $index + 4 ] * 1024 * 1024;
      $asp_perf{mem_alloc_perc} = 0;
      $asp_perf{mem_alloc_perc} = ( $metrics[ $index + 3 ] - $metrics[ $index + 4 ] ) / $metrics[ $index + 3 ] * 100 if $metrics[ $index + 3 ] > 0;

      # data flow and IOPS

      my (@index_asppar4) = grep { $metrics[$_] eq "ASP$orig_pool_number" . "Parm4" } ( 0 .. @metrics - 1 );

      # print "2198 \@index_asppar4 @index_asppar4\n";
      $aspcycle .= "2198 \@index_asppar4 @index_asppar4 ";

      next if !defined $index_asppar4[0];

      if ( $index_asppar4[0] % 9 > 0 ) {    # skip possible coincidence

        #           Xormon::log("skip coincidence \$index_asppar4[0] $index_asppar4[0] $metrics[$index_asppar4[0]],$metrics[+$index_asppar4[0]1],$metrics[+$index_asppar4[0]2],$metrics[$index_asppar4[0]+3]");
        next;
      }
      if ( Xormon::isdigit( $metrics[ $index_asppar4[0] + 3 ] ) and Xormon::isdigit( $metrics[ $index_asppar4[0] + 4 ] ) and Xormon::isdigit( $metrics[ $index_asppar4[0] + 5 ] ) and Xormon::isdigit( $metrics[ $index_asppar4[0] + 6 ] ) ) {    #data tranfered to, data tranfered from, IO to, TO from
        $asp_perf{data_to_memory}   = $metrics[ $index_asppar4[0] + 3 ] * 512;
        $asp_perf{data_from_memory} = $metrics[ $index_asppar4[0] + 4 ] * 512;
        $asp_perf{io_to_memory}     = $metrics[ $index_asppar4[0] + 5 ];
        $asp_perf{io_from_memory}   = $metrics[ $index_asppar4[0] + 6 ];
      }

      # ASP latency (srv & wait) & disk_busy & disk IO aggreg + conf
      my $orig_pool_num = $orig_pool_number * 1;
      $asp_perf{svc_time}       = $asplat{$orig_pool_num}{svc_time}                                          if exists $asplat{$orig_pool_num}{svc_time};
      $asp_perf{wait_time}      = $asplat{$orig_pool_num}{wait_time}                                         if exists $asplat{$orig_pool_num}{wait_time};
      $asp_perf{latency_time}   = ( $asplat{$orig_pool_num}{svc_time} + $asplat{$orig_pool_num}{wait_time} ) if exists $asplat{$orig_pool_num}{svc_time};
      $asp_perf{disk_busy}      = $asplat{$orig_pool_num}{disk_busy}                                         if exists $asplat{$orig_pool_num}{disk_busy};
      $asp_perf{disk_io_aggreg} = $asplat{$orig_pool_num}{disk_io_aggreg}                                    if exists $asplat{$orig_pool_num}{disk_io_aggreg};

      $perf{'as400'}{'asp'}{$uuid_asp}{$time} = ( \%asp_perf ) if %asp_perf;

      # Architecture
      my %as400_asp_arch = (
        "item_id"   => $uuid_asp,
        "label"     => $asp_label,
        "hw_type"   => "as400",
        "subsystem" => "asp",
        "parents"   => [$uuid]
      );
      push( @architecture, \%as400_asp_arch );

      # ASP conf is in Parm1
      # ASP001Parm1:::::not known:no status:::
      # ASP033Parm1:::IASP001:IASP001:primary iASP:vary off:IASP001::ASP001Parm2:::1:44:0:90:system ASP::
      my (@index_asppar1) = grep { $metrics[$_] eq "ASP$orig_pool_number" . "Parm1" } ( 0 .. @metrics - 1 );

      # print "2235 \@index_asppar1 @index_asppar1 ASP$orig_pool_number\n";
      $aspcycle .= "2235 \@index_asppar1 @index_asppar1 ASP$orig_pool_number\n";
      print $aspcycle if ($print_as400_perf_data);

      if ( $index_asppar1[0] % 9 > 0 ) {    # skip possible coincidence

        #           Xormon::log("skip coincidence \$index_asppar1[0] $index_asppar1[0] $metrics[$index_asppar1[0]],$metrics[$index_asppar1[0]+1],$metrics[$index_asppar1[0]+2],$metrics[$index_asppar1[0]+3]");
        next;
      }
      my $asp_config = "";
      if ( ( !($metrics[ $index_asppar1[0] + 3 ] eq '' )) && $metrics[ $index_asppar1[0] + 3 ] !~ m/not known/ && $metrics[ $index_asppar1[0] + 3 ] !~ m/no status/ ) {
        $asp_config .= "Res name: $metrics[$index_asppar1[0]+3],";
      }
      if ( ( !($metrics[ $index_asppar1[0] + 4 ] eq '' )) && $metrics[ $index_asppar1[0] + 4 ] !~ m/not known/ && $metrics[ $index_asppar1[0] + 4 ] !~ m/no status/ ) {
        $asp_config .= "Dev name: $metrics[$index_asppar1[0]+4],";
      }
      if ( ( !($metrics[ $index_asppar1[0] + 5 ] eq '' )) && $metrics[ $index_asppar1[0] + 5 ] !~ m/not known/ && $metrics[ $index_asppar1[0] + 5 ] !~ m/no status/ ) {
        $asp_config .= "Usage: $metrics[$index_asppar1[0]+5],";
      }
      if ( ( !($metrics[ $index_asppar1[0] + 6 ] eq '' )) && $metrics[ $index_asppar1[0] + 6 ] !~ m/not known/ && $metrics[ $index_asppar1[0] + 6 ] !~ m/no status/ ) {
        $asp_config .= "Status: $metrics[$index_asppar1[0]+6],";
      }
      if ( ( !($metrics[ $index_asppar1[0] + 7 ] eq '' )) && $metrics[ $index_asppar1[0] + 7 ] !~ m/not known/ && $metrics[ $index_asppar1[0] + 7 ] !~ m/no status/ ) {
        $asp_config .= "Db name: $metrics[$index_asppar1[0]+7],";
      }

      #if ( (!$metrics[$index_asppar1[0]+8] eq '') && $metrics[$index_asppar1[0]+8] !~ m/not known/ && $metrics[$index_asppar1[0]+8] !~ m/no status/ ) {
      #  $asp_config .= "Asp number: $metrics[$index_asppar1[0]+8],";
      #}
      if ( length($asp_config) > 0 ) {
        $asp_config .= "Asp number:$orig_pool_number";
      }

      $conf{$uuid_asp}{bubble}      = $asp_config;
      $conf{$uuid_asp}{time}        = $time;
      $conf{$uuid_asp}{disk_serial} = $asplat{$orig_pool_num}{disk_serial} if exists $asplat{$orig_pool_num}{disk_serial};
    }
    else {
      Xormon::error("AS400 $uuid $time $metrics[$index] not number data $metrics[$index+3] $metrics[$index+4]");
    }
  }

  #
  # S0400 share pools
  # get all cfg files -> cycle on them
  # S040001Parm1:::*FIXED:*MACHINE:575988:291968:::
  # S040005Parm1:::*FIXED:1:256:0:MILAN:QGPL:

  (@index_arr) = grep { $metrics[$_] =~ "S0400..Parm1" } ( 0 .. @metrics - 1 );
  print "2280 S0400..Parm1: @index_arr\n" if @index_arr and ($print_as400_perf_data);
  my $parm1s = "";
  foreach my $index (@index_arr) {
    if ( $index % 9 > 0 ) {    # skip possible coincidence

      #            Xormon::log("skip coincidence \$index $index $metrics[$index+0],$metrics[$index+1],$metrics[$index+2],$metrics[$index+3]");
      next;
    }
    if ( !Xormon::isdigit( $metrics[ $index + 5 ] ) ) {    # pool size
      Xormon::error(" $metrics[$index] ($index) not number data $metrics[$index+5]");
      next;
    }
    my $pool_number = substr( $metrics[$index], 5, 2 );

    #print "2291 \$pool_number $pool_number\n";
    $parm1s .= "2291 \$pool_number $pool_number ";

    my $uuid_shpool = "$uuid" . "_$pool_number";

    #        # Architecture
    #        my %as400_shpool_arch = (
    #          "item_id" => $uuid_shpool,
    #          "label" => $metrics[$index+4],
    #          "hw_type" => "as400",
    #          "subsystem" => "shrpool",
    #          "parents" => [$uuid]
    #        );
    #        push(@architecture, \%as400_shpool_arch);

    my %pool_perf = ();

    # data POOL SIZE
    $pool_perf{size} = $metrics[ $index + 5 ] * 1024;    #Bytes

    # data THREADS
    my (@index_threads) = grep { $metrics[$_] eq "S0400$pool_number" . "Parm3" } ( 0 .. @metrics - 1 );

    #print "305 \@index_threads @index_threads\n";

    if ( $index_threads[0] % 9 > 0 ) {                   # skip possible coincidence

      #           Xormon::log("skip coincidence \$index_threads[0] $index_threads[0] $metrics[$index_threads[0]],$metrics[$index_threads[0]+1],$metrics[$index_threads[0]+2],$metrics[$index_threads[0]+3]");
      next;
    }
    if ( Xormon::isdigit( $metrics[ $index_threads[0] + 6 ] ) ) {    #data threads
      $pool_perf{threads} = $metrics[ $index_threads[0] + 6 ];
    }

    # data FAULTS & PAGES
    my (@index_f_p) = grep { $metrics[$_] eq "S0400$pool_number" . "Parm2" } ( 0 .. @metrics - 1 );

    #print "318 \@index_f_p @index_f_p\n";

    if ( $index_f_p[0] % 9 > 0 ) {                                   # skip possible coincidence

      #           Xormon::log("skip coincidence \$index_f_p[0] $index_f_p[0] $metrics[$index_f_p[0]],$metrics[$index_f_p[0]+1],$metrics[$index_f_p[0]+2],$metrics[$index_f_p[0]+3]");
      next;
    }
    if ( Xormon::isdigit( $metrics[ $index_f_p[0] + 4 ] ) && Xormon::isdigit( $metrics[ $index_f_p[0] + 5 ] ) && Xormon::isdigit( $metrics[ $index_f_p[0] + 6 ] ) && Xormon::isdigit( $metrics[ $index_f_p[0] + 7 ] ) ) {    #data fault and pages
      $pool_perf{database_faults}     = $metrics[ $index_f_p[0] + 4 ];
      $pool_perf{non_database_faults} = $metrics[ $index_f_p[0] + 6 ];
      $pool_perf{database_pages}      = $metrics[ $index_f_p[0] + 5 ];
      $pool_perf{non_database_pages}  = $metrics[ $index_f_p[0] + 7 ];
    }

    $perf{'as400'}{'shrpool'}{$uuid_shpool}{$time} = ( \%pool_perf ) if %pool_perf;

    # label
    # my $shrpool_config = $datar[ $cycle_var + 4 ] . " " . $datar[ $cycle_var + 7 ] . " " . $datar[ $cycle_var + 8 ]; # it is label
    my (@index_asppar1) = grep { $metrics[$_] eq "S0400$pool_number" . "Parm1" } ( 0 .. @metrics - 1 );

    # print "2340 \@index_asppar1 @index_asppar1 S0400$pool_number\n";
    $parm1s .= "2340 S0400$pool_number ";

    if ( $index_asppar1[0] % 9 > 0 ) {    # skip possible coincidence

      #         Xormon::log("skip coincidence \$index_asppar1[0] $index_asppar1[0] $metrics[$index_asppar1[0]],$metrics[$index_asppar1[0]+1],$metrics[$index_asppar1[0]+2],$metrics[$index_asppar1[0]+3]");
      next;
    }
    my $shrpool_config = "$pool_number" . " " . $metrics[ $index_asppar1[0] + 4 ] . " " . $metrics[ $index_asppar1[0] + 7 ] . " " . $metrics[ $index_asppar1[0] + 8 ];

    # Architecture
    my %as400_shpool_arch = (
      "item_id"   => $uuid_shpool,
      "label"     => $shrpool_config,
      "hw_type"   => "as400",
      "subsystem" => "shrpool",
      "parents"   => [$uuid]
    );
    push( @architecture, \%as400_shpool_arch );

    # config
    $conf{$uuid_shpool}{paging_option} = $metrics[ $index_asppar1[0] + 3 ];
    $conf{$uuid_shpool}{time}          = $time;
  }
  print "$parm1s\n" if ($parm1s ne "") and ($print_as400_perf_data);

  #
  # JOB WRKACTJOB CPUTOP IOTOP
  # LST300JOB1:::RTV_SYSSTS CZ50257PH  177793:PH_SBS:CZ50257PH:BCH:0.5:RUN:

  (@index_arr) = grep { $metrics[$_] =~ "LST300JOB1" } ( 0 .. @metrics - 1 );
  print "2366 LST300JOB1: @index_arr\n" if @index_arr and ($print_as400_perf_data);
  foreach my $index (@index_arr) {
    if ( $index % 9 > 0 ) {    # skip possible coincidence

      #            Xormon::log("skip coincidence \$index $index $metrics[$index+0],$metrics[$index+1],$metrics[$index+2],$metrics[$index+3]");
      next;
    }

    # we use actually only 3 values
    # my $job_update_pattern = ":percent_used:diskIO_total:proctime_total_ms";
    # in JOB1
    # s/percent_used/$datar[$cycle_var + 7]/;
    # in JOB3
    #  my $proctime_total_ms = 0;
    #  ( my $hours, my $mins, my $secs ) = split( /\./, $datar[ $cycle_var + 4 ], 3 );
    #  my $milis = ( $secs + ( $mins * 60 ) + ( $hours * 3600 ) ) * 1000;
    #  print_as400_debug("$datar[$cycle_var + 4] $hours $mins $secs $milis\n") if $DEBUG == 2;
    #  $job_update =~ s/proctime_total_ms/$milis/;
    # in JOB4
    # s/diskIO_total/$datar[$cycle_var + 4]/;

    my $trio_atom = $metrics[ $index + 3 ];
    $trio_atom =~ s/\s+/_/g;
    my ( $jobname, $job_user, $jobnumber ) = split( "_", $trio_atom );
    print "2388 ,$trio_atom,$jobname,$job_user,$jobnumber,\n" if ($print_as400_perf_data);
    my $uuid_job = "$uuid" . "$trio_atom";    # same as in lpar2rrd, repl spaces for underscore

    if ( !Xormon::isdigit( $metrics[ $index + 7 ] ) ) {    # percent used
      Xormon::error(" $metrics[$index] ($index) not number data $metrics[$index+7]");
      print "2393 $metrics[$index] ($index) not number data $metrics[$index+7]\n";
      next;
    }
    my $proctime = $metrics[ $index + 22 ];
    ( my $hours, my $mins, my $secs ) = split( /\./, $proctime, 3 );
    my $proctime_s = ( $secs + ( $mins * 60 ) + ( $hours * 3600 ) );

    # Architecture
    my %as400_job_arch = (
      "item_id"   => $uuid_job,
      "label"     => $jobnumber,
      "hw_type"   => "as400",
      "subsystem" => "job",
      "parents"   => [$uuid]
    );
    push( @architecture, \%as400_job_arch );

    # config
    $conf{$uuid_job}{jobname}     = $jobname;
    # $conf{$uuid_job}{job_user}    = $job_user;
    $conf{$uuid_job}{job_user}    = $metrics[ $index + 5 ];
    $conf{$uuid_job}{jobnumber}   = $jobnumber;
    $conf{$uuid_job}{jobtype}     = $metrics[ $index + 6 ];
    $conf{$uuid_job}{jobstatus}   = $metrics[ $index + 8 ];
    $conf{$uuid_job}{jobfunction} = $metrics[ $index + 14 ];
    $conf{$uuid_job}{time}        = $time;

    my %job_perf = ();
    $job_perf{percent_used} = $metrics[ $index + 7 ];

    if ( exists $counter_data{$uuid_job}{time} ) {
      if ( ( $time - $counter_data{$uuid_job}{time} ) < $max_data_delay ) {    # last data not older x minutes ?
        $job_perf{proctime_total} = ( $proctime_s - $counter_data{$uuid_job}{proctime_total} ) / 300;        # 5 minutes
        $job_perf{diskIO_total}   = ( $metrics[ $index + 31 ] - $counter_data{$uuid_job}{diskIO_total} );    # /60 ?
        $job_perf{proctime_total} = 0 if $job_perf{proctime_total} < 0;
        $job_perf{diskIO_total}   = 0 if $job_perf{diskIO_total} < 0;
      }
      else {
        #print "2431 probably longer interval actual: $time last " . $counter_data{$uuid_job}{time} . " for AS400 job $uuid_job\n";
      }
    }
    else {
      #print "2435 probably 1st write to AS400 job $uuid_job\n";
    }

    # save for next run
    $counter_data{$uuid_job}{proctime_total} = $proctime_s;
    $counter_data{$uuid_job}{diskIO_total}   = $metrics[ $index + 31 ];
    $counter_data{$uuid_job}{time}           = $time;

    $perf{'as400'}{'job'}{$uuid_job}{$time} = ( \%job_perf ) if %job_perf;
  }

  #
  # LAN
  # IFCD0100PAR1:::ETHLINE:Active:ELAN:B6xC5xD5x19x43x02:4:2:IFCD0100PAR2:::0:0:0:0:0:0:
  # IFCD0100PAR1:::*LOOPBACK:Active:LOOPBACK:00x00x00x00x00x00:0:0:IFCD0100PAR2:::0:0:0:0:0:0:
  # Attention: in one time in one line there can be more same LANs, it differs inside by IP
  # create sum of all same LANs and save architecture only once
  # IFCD0100PAR1:::ETHUSR:Active:ELAN:94x6DxAExF3x14x05:48718:91802:IFCD0100PAR2:::301:2:0:13:0:0:
  # IFCD0100PAR1:::ETHUSR:Active:ELAN:94x6DxAExF3x14x05:2178895:1539966:IFCD0100PAR2:::28597:0:0:21472:0:0:

  (@index_arr) = grep { $metrics[$_] =~ "IFCD0100PAR1" } ( 0 .. @metrics - 1 );
  print "2451 IFCD0100PAR1: @index_arr\n" if @index_arr and ($print_as400_perf_data);
  my $ifcd = "";
  foreach my $index (@index_arr) {
    if ( $index % 9 > 0 ) {    # skip possible coincidence
      #            Xormon::log("skip coincidence \$index $index $metrics[$index+0],$metrics[$index+1],$metrics[$index+2],$metrics[$index+3]");
      next;
    }

    # leave out *LOOPBACK
    # print "2458 ,$metrics[$index+3],\n";
    $ifcd .= "2458 ,$metrics[$index+3], ";
    if ( $metrics[ $index + 3 ] eq "*LOOPBACK" ) {
      next;
    }
    if ( Xormon::isdigit( $metrics[ $index + 7 ] ) && Xormon::isdigit( $metrics[ $index + 8 ] ) && Xormon::isdigit( $metrics[ $index + 12 ] ) && Xormon::isdigit( $metrics[ $index + 13 ] ) && Xormon::isdigit( $metrics[ $index + 14 ] ) && Xormon::isdigit( $metrics[ $index + 15 ] ) && Xormon::isdigit( $metrics[ $index + 16 ] ) && Xormon::isdigit( $metrics[ $index + 17 ] ) ) {
      my $uuid_lan = "$uuid" . "_ifc_$metrics[$index+3]";
      if (! exists $perf{'as400'}{'lan'}{$uuid_lan}{$time}{total_bytes_recv}) { # 1st time
        my %lan_perf = ();
        $lan_perf{total_bytes_recv}                 = $metrics[ $index + 7 ];
        $lan_perf{total_bytes_sent}                 = $metrics[ $index + 8 ];
        $lan_perf{total_inbound_packets_discarded}  = $metrics[ $index + 14 ];
        $lan_perf{total_outbound_packets_discarded} = $metrics[ $index + 17 ];
        $lan_perf{total_packets_recv}               = $metrics[ $index + 12 ] + $metrics[ $index + 13 ];
        $lan_perf{total_packets_sent}               = $metrics[ $index + 15 ] + $metrics[ $index + 16 ];

        $perf{'as400'}{'lan'}{$uuid_lan}{$time} = ( \%lan_perf ) if %lan_perf;

        # Architecture
        my %as400_lan_arch = (
          "item_id"   => $uuid_lan,
          "label"     => $metrics[ $index + 3 ],
          "hw_type"   => "as400",
          "subsystem" => "lan",
          "parents"   => [$uuid]
        );
        push( @architecture, \%as400_lan_arch );
        # print Dumper ("4160", \%as400_lan_arch);

        # config
        $conf{$uuid_lan}{status}    = $metrics[ $index + 4 ];
        $conf{$uuid_lan}{line_type} = $metrics[ $index + 5 ];
        $conf{$uuid_lan}{mac_addr}  = $metrics[ $index + 6 ];
        $conf{$uuid_lan}{time}      = $time;
      }
      else {
        # do summ of bytes and packets for all IP address
        $perf{'as400'}{'lan'}{$uuid_lan}{$time}{total_bytes_recv}                 += $metrics[ $index + 7 ];
        $perf{'as400'}{'lan'}{$uuid_lan}{$time}{total_bytes_sent}                 += $metrics[ $index + 8 ];
        $perf{'as400'}{'lan'}{$uuid_lan}{$time}{total_inbound_packets_discarded}  += $metrics[ $index + 14 ];
        $perf{'as400'}{'lan'}{$uuid_lan}{$time}{total_outbound_packets_discarded} += $metrics[ $index + 17 ];
        $perf{'as400'}{'lan'}{$uuid_lan}{$time}{total_packets_recv}               += $metrics[ $index + 12 ] + $metrics[ $index + 13 ];
        $perf{'as400'}{'lan'}{$uuid_lan}{$time}{total_packets_sent}               += $metrics[ $index + 15 ] + $metrics[ $index + 16 ];
      }
    }
    else {
      Xormon::error("AS400 $uuid $time $metrics[$index] not number data IFCD LAN $metrics[$index+7] $metrics[$index+8] $metrics[$index+12] $metrics[$index+13] $metrics[$index+14] $metrics[$index+15] $metrics[$index+16] $metrics[$index+17]");
    }
  }
  #print Dumper ("4177", \$perf{'as400'}{'lan'});
  #delete $perf{'as400'};

  print "$ifcd\n" if $ifcd ne "" and ($print_as400_perf_data);

  # MultiPath
  # MultiPath:::sql_hardware_status:sql_host_wwpn:sql_resource_name:sql_protection_status:sql_serial_number:sql_mirrored_unit_status:
  my %multi_lin = ();
  (@index_arr) = grep { $metrics[$_] eq 'MultiPath' } ( 0 .. @metrics - 1 );    # get all indexes
  foreach my $index (@index_arr) {
    if ( $index % 9 > 0 ) {                                                    # skip possible coincidence
      Xormon::log("skip coincidence \$index $index $metrics[$index+0],$metrics[$index+1],$metrics[$index+2],$metrics[$index+3],$metrics[$index+4]");
      next;
    }
    # print "1211 MultiPath \$index $index\n";
    $multi_lin{$index} = {
      'sql_hardware_status'      => $metrics[$index+3],
      'sql_host_wwpn'            => $metrics[$index+4],
      'sql_resource_name'        => $metrics[$index+5],
      'sql_protection_status'    => $metrics[$index+6],
      'sql_serial_number'        => $metrics[$index+7],
      'sql_mirrored_unit_status' => $metrics[$index+8]
    };
  }
  if (%multi_lin) {
    $conf{"$uuid"}{MultiPath} = encode_json( \%multi_lin );
    #print Dumper ("4217",\%multi_lin);
  }

  print "-----------\n" if ($print_as400_perf_data);

  #    print Dumper ("architecture",@architecture);
  #    print Dumper ("conf",\%conf);
  #    print Dumper ("perf",\%perf);

  return $confs[3];
}

sub fetch_new_agent_ids {
  my %ids = ();
  my $port = defined $ENV{CONCURRENCY_HTTP_PORT} ? $ENV{CONCURRENCY_HTTP_PORT} : 8167;
  my $ua = LWP::UserAgent->new( timeout => 2 );
  my $response = eval { $ua->get("http://127.0.0.1:$port/concurrency/active-item-ids") };
  if ( $@ || !defined $response || !$response->is_success ) {
    Xormon::log("fetch_new_agent_ids: new Linux service unreachable on port $port, failing open");
    return %ids;
  }
  my $data = eval { decode_json( $response->content ) };
  if ( $@ || ref($data) ne 'ARRAY' ) {
    Xormon::log("fetch_new_agent_ids: invalid response from new Linux service");
    return %ids;
  }
  for my $id (@$data) {
    $ids{$id} = 1;
  }
  my $count = scalar keys %ids;
  Xormon::log("fetch_new_agent_ids: $count active new-agent item IDs loaded") if $count > 0;
  return %ids;
}

sub sanitize {
  my $val = shift;
  return ($val eq '-' ? '' : $val);
}
