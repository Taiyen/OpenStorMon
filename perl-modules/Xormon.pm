package Xormon;

use strict;
use warnings;

use LWP;
use Data::Dumper;
use JSON;
use POSIX qw(strftime ceil);
use Date::Parse;
use Time::Local;
use Scalar::Util qw(looks_like_number);
use File::Temp qw/tempdir/;
use File::Basename;
use Exporter;

our @ISA       = qw(Exporter);
our @EXPORT_OK = qw(VrDump calculate_weighted_avg_from_arrays);

my $BACKEND_PORT        = defined $ENV{'APP_PORT'} ? $ENV{'APP_PORT'} : 8443;
my $METRICS_SERVER_PORT = defined $ENV{'METRICS_SERVER_PORT'} ? $ENV{'METRICS_SERVER_PORT'} : 3030;
my $MICROSERVICE_HOST   = '127.0.0.1';
my $DEFAULT_TIMEOUT     = 120;
my $DESTINATION_TIMEOUT = 10;

my $protocol_https = 'https://';
#my $protocol_http = 'http://';

my $PERF_JSON_API        = "/api/metrics/v3/data/store";
my $PERF_CSV_API         = "/api/metrics/v2/data/store";
my $HEALTH_STATUS_API_MS = "/api/health_status/v1/store";
my $MS_VARIABLES_API     = "/api/configuration/v1/microservices/variables";
my $CONNTEST_API_MS      = "/api/health_status/v1/conntest";
my $DATATEST_API_MS      = "/api/health_status/v1/datatest";
my $ARCHITECTURE_API     = "/api/configuration/v1/architecture";
my $HS_MIRROR_API        = "/api/health_status_mirror/v1/group/mirrors";
my $SNAPSHOTS_API        = "/api/health_status_mirror/v1/snapshots";

#my $PERF_JSON_API = "/perf/json";
#my $PERF_CSV_API = "/perf/csv";

my $splice_data_by = 250;

my $md5module                                       = 1;
my $password                                        = "";
eval "use Digest::MD5 qw(md5_hex); 1" or $md5module = 0;

if( !$md5module ) { # binary MD5 module not found, use bundled pure Perl one
  #use Digest::Perl::MD5 qw(md5_hex);
  require Digest::Perl::MD5;

  # print STDERR "Bundled MD5\n";
}

sub new {
  my ( $self, $url, $token, $microservice, $hostcfg_id, $hostalias, $debug ) = @_;

  # if the url contains a port
  my @host = split(/:/, $url);

  my $o                  = {};
  $o->{'url'}            = $host[0] . ":" . $BACKEND_PORT;
  $o->{'metrics-server'} = $host[0] . ":" . $METRICS_SERVER_PORT;
  $o->{'token'}          = $token;
  $o->{'microservice'}   = $microservice;
  if( defined $hostcfg_id && $hostcfg_id ne '' ) {
    $o->{'hostcfg_id'} = $hostcfg_id;
  }
  if( defined $hostalias && $hostalias ne '' ) {
    $o->{'hostalias'} = $hostalias;
  }
  $o->{'destinations'} = ();
  $o->{'mapping'} = ();
  $o->{'debug'} = $debug ||= 0;
  bless $o, $self;

  return $o;
}

sub setDestinations {
  my ( $self, $destinations ) = @_;

  if( defined $self->{'hostcfg_id'} ) {

    $self->{'destinations'} = $destinations;

    for my $destination ( @{$destinations} ) {
      registerDestination($destination->{'destination'},
                          $destination->{'port'},
                          $destination->{'token'},
                          $self->{'hostcfg_id'},
                          $self->{'hostalias'},
                          $self->{'microservice'},
                          $destination->{'data'});
    }

  } else {
    Xormon::error("hostcfg_id is not defined");
  }
}

sub validateJSON {
  my ( $self, $data ) = @_;

}

sub validateCSV {
  my ( $self, $data ) = @_;

}

sub JSONtoCSV {
  my ( $self, $data ) = @_;

  my %metrics;

  foreach my $uuid ( keys %{$data} ) {
    foreach my $time ( keys %{$data->{$uuid}} ) {
      foreach my $metric ( keys %{$data->{$uuid}{$time}} ) {
        if( !defined $metrics{$metric} ) {
          $metrics{$metric} = 1;
        }
      }
    }
  }
  my $csv = "uuid;timestamp;";
  foreach my $metric ( keys %metrics ) {
    $csv .= "$metric;";
  }
  foreach my $uuid ( keys %{$data} ) {
    foreach my $time ( keys %{$data->{$uuid}} ) {
      $csv .= "\n$uuid;$time;";
      foreach my $metric ( keys %metrics ) {
        if( defined $data->{$uuid}{$time}{$metric} ) {
          $csv .= $data->{$uuid}{$time}{$metric} . ";";
        } else {
          $csv .= "U;";
        }
      }
    }
  }

  return $csv;
}

sub CSVtoJSON {
  my ( $self, $data ) = @_;
  my %data;
  my @rows    = split(/\n/, $data);
  my @metrics = split(/;/, $rows[0]);
  my $i       = 0;
  foreach my $row ( @rows ) {
    if( $i eq "0" ) {
      $i++;
      next;
    }
    my @values = split(/;/, $row);
    my $c      = 0;
    foreach my $value ( @values ) {
      if( $c <= 1 || $values[$c] eq "U" ) {
        $c++;
        next;
      }
      $data{$values[0]}{$values[1]}{$metrics[$c]} = $values[$c];
      $c++;
    }
    $i++;
  }

  return \%data;
}

sub split_hash {
  my ( $hash, $val ) = @_;
  $val               = defined $val ? $val : $splice_data_by;
  my @keys           = keys %{$hash};
  my @hashes;

  while( my @subset = splice(@keys, 0, $val) ) {
    push @hashes, {map { $_ => $hash->{$_} } @subset};
  }
  return \@hashes;
}

sub keepLastResponse {
  my $data       = shift;
  my $hw_type    = shift;
  my $hostcfg_id = shift;
  my $filename  = shift;

  my $logdir   = dirname( $ENV{pm_err_log_path} );
  my $fileout  = "$logdir/$hw_type/$hostcfg_id/$filename.json";

  if ( !-d "$logdir/$hw_type" ) {
    mkdir( "$logdir/$hw_type", 0755 ) || Xormon::error( "Cannot mkdir $logdir/$hw_type $!" . __FILE__ . ":" . __LINE__ ) && return 0;
  }
  if ( !-d "$logdir/$hw_type/$hostcfg_id" ) {
    mkdir( "$logdir/$hw_type/$hostcfg_id", 0755 ) || Xormon::error( "Cannot mkdir $logdir/$hw_type/$hostcfg_id $!" . __FILE__ . ":" . __LINE__ ) && return 0;
  }

  save_as_json($fileout,$data);

  return 1;
}

sub keepLastFiles {
  my $type       = shift;
  my $format     = shift;
  my $data       = shift;
  my $hw_type    = shift;
  my $hostcfg_id = shift;
  my $debug      = shift;

  use Time::HiRes; # current timestamp in ms

  my $logdir   = dirname($ENV{'pm_err_log_path'});
  my $filename = $type . "-" . sprintf('%.6f', Time::HiRes::time()) . "." . $format;
  my $fileout  = "$logdir/$hw_type/$hostcfg_id/$filename";

  if( !-d "$logdir/$hw_type" ) {
    mkdir("$logdir/$hw_type",
          0755) || Xormon::error("Cannot mkdir $logdir/$hw_type $!" . __FILE__ . ":" . __LINE__) && return 0;
  }
  if( !-d "$logdir/$hw_type/$hostcfg_id" ) {
    mkdir("$logdir/$hw_type/$hostcfg_id",
          0755) || Xormon::error("Cannot mkdir $logdir/$hw_type/$hostcfg_id $!" . __FILE__ . ":" . __LINE__) && return 0;
  }

  if( $format eq "json" ) {
    save_as_json($fileout, $data);
  } else {
    open(my $file, '>', $fileout) || error("Couldn't open file $fileout $!" . __FILE__ . ":" . __LINE__) && return 0;
    print $file $data;
    close($file);
  }

  # once per 15 minutes remove files older than 15 minutes
  my $last_check_file = "$logdir/$hw_type/$hostcfg_id/last_check";
  if( -f $last_check_file ) {
    if( file_time_diff($last_check_file) > 900 ) {
      open(my $file,
           '>',
           $last_check_file) || error("Couldn't open file $last_check_file $!" . __FILE__ . ":" . __LINE__) && return 0;
      close($file);

      removeFiles("$logdir/$hw_type/$hostcfg_id/", $debug);
    }
  } else {
    open(my $file,
         '>',
         $last_check_file) || error("Couldn't open file $last_check_file $!" . __FILE__ . ":" . __LINE__) && return 0;
    close($file);

    removeFiles("$logdir/$hw_type/$hostcfg_id/", $debug);
  }

  return 1;
}

sub keepErrorFile {
  my $type       = shift;
  my $format     = shift;
  my $data       = shift;
  my $hw_type    = shift;
  my $hostcfg_id = shift;
  my $debug      = shift;

  my $logdir   = dirname($ENV{'pm_err_log_path'});
  my $filename = "error-$type.$format";
  my $fileout  = "$logdir/$hw_type/$hostcfg_id/$filename";

  if( !-d "$logdir/$hw_type" ) {
    mkdir("$logdir/$hw_type", 0755) || error("Cannot mkdir $logdir/$hw_type $!" . __FILE__ . ":" . __LINE__) && return 0;
  }
  if( !-d "$logdir/$hw_type/$hostcfg_id" ) {
    mkdir("$logdir/$hw_type/$hostcfg_id", 0755) || error("Cannot mkdir $logdir/$hw_type/$hostcfg_id $!" . __FILE__ . ":" . __LINE__) && return 0;
  }

  if ( -f $fileout ) { unlink($fileout); }

  if( $format eq "json" ) {
    save_as_json($fileout, $data);
  } else {
    open(my $file, '>', $fileout) || error("Couldn't open file $fileout $!" . __FILE__ . ":" . __LINE__) && return 0;
    print $file $data;
    close($file);
  }

  return 1;
}

sub removeFiles {
  my $path = shift;
  my $debug = shift;

  opendir(my $dir, "$path") || Xormon::error("Cannot open directory '$path' " . __FILE__ . ":" . __LINE__) && return 0;
  my @files = grep !/^\.\.?$/, readdir($dir);
  chomp @files;
  closedir($dir);

  my @perf_files = grep /^perf-/, @files;
  my @conf_files = grep /^conf-/, @files;
  my @arch_files = grep /^arch-/, @files;
  my @hs_files   = grep /^hs-/, @files;
  my @mirror_files = grep /^mirror-/, @files;
  my @snapshot_files = grep /^snapshot-/, @files;
  my $perf_last_time = 900;
  if ($debug){
    $perf_last_time = 86400;
    #keep perf,conf,hs files for last day
  }

  # keep perf files only for the last 15 minutes
  foreach my $filename ( @perf_files ) {
    my $file = $path . $filename;
    if( file_time_diff($file) > $perf_last_time ) {
      # remove older files than 15 minutes
      unlink($file);
    }
  }

  # keep last conf file
  my $idx     = 0;
  if ($debug){$idx = -288;} #keep conf files for last day
  @conf_files = sort @conf_files;
  @conf_files = reverse @conf_files;
  foreach my $filename ( @conf_files ) {
    my $file = $path . $filename;
    if( $idx > 0 ) {
      unlink($file);
    }
    $idx++;
  }

  # keep last arch file
  $idx        = 0;
  @arch_files = sort @arch_files;
  @arch_files = reverse @arch_files;
  foreach my $filename ( @arch_files ) {
    my $file = $path . $filename;
    if( $idx > 0 ) {
      unlink($file);
    }
    $idx++;
  }

  # keep last hs file
  $idx      = 0;
  if ($debug){$idx = -288;} #keep hs files for last day
  @hs_files = sort @hs_files;
  @hs_files = reverse @hs_files;
  foreach my $filename ( @hs_files ) {
    my $file = $path . $filename;
    if( $idx > 0 ) {
      unlink($file);
    }
    $idx++;
  }

  # keep last mirror file
  $idx        = 0;
  @mirror_files = sort @mirror_files;
  @mirror_files = reverse @mirror_files;
  foreach my $filename ( @mirror_files ) {
    my $file = $path . $filename;
    if( $idx > 0 ) {
      unlink($file);
    }
    $idx++;
  }

  # keep last snapshot file
  $idx        = 0;
  @snapshot_files = sort @snapshot_files;
  @snapshot_files = reverse @snapshot_files;
  foreach my $filename ( @snapshot_files ) {
    my $file = $path . $filename;
    if( $idx > 0 ) {
      unlink($file);
    }
    $idx++;
  }

  return 1;
}

sub saveJSON2 {
  my ( $self, $data ) = @_;

  if( exists $self->{'microservice'} && $self->{'microservice'} ne '' && exists $self->{'hostcfg_id'} && $self->{'hostcfg_id'} ne '' && defined $data && $data ne "" ) {
    keepLastFiles("perf", "json", $data, $self->{'microservice'}, $self->{'hostcfg_id'}, $self->{'debug'});
  }

  my $resp_all   = 0;
  my $error_code = 0;

  for( keys %{$data} ) {
    my $hw_type = $_;
    for( keys %{$data->{$hw_type}} ) {
      my $subsystem     = $_;
      my $item_id       = $_;
      my $hash_to_split = $data->{$hw_type}{$subsystem};
      my $hashes        = split_hash($hash_to_split);

      for( @{$hashes} ) {
        my $out->{$hw_type}{$subsystem} = ( scalar keys %{$_} > 0 ) ? $_ : {};

        my $json = JSON->new;

        my $req = HTTP::Request->new('POST' => $protocol_https . $self->{'metrics-server'} . $PERF_JSON_API);
        $req->content_type('application/json');
        $req->content(encode_json($out));
        my $ua = LWP::UserAgent->new(
          'timeout'  => $DEFAULT_TIMEOUT,
          'ssl_opts' => {'SSL_cipher_list' => 'DEFAULT:!DH', 'verify_hostname' => 0, 'SSL_verify_mode' => 0},
        );

        $ua->default_header('Authorization' => 'Bearer ' . $self->{'token'});

        my $resp = ();
        eval {
          $resp = $ua->request($req);
        };

        if( $@ ) {
          my $error = $@;
          print STDERR $error;
        }

        if( $resp->code == 500 || $resp->code == 400 ) {
          Xormon:
          error("[savePerfJSON2] [" . $self->{'hostalias'} . "] Error: " . $resp->content);
          $error_code++;
        }

        $resp_all = $resp->code > $resp_all ? $resp->code : $resp_all;

        # target destinations
        if( defined $self->{'destinations'} ) {
          for my $destination ( @{$self->{'destinations'}} ) {
            my $destUrl = $protocol_https . $destination->{'destination'} . ":" . $destination->{'port'} . $PERF_JSON_API;
            # debug print
            print "[DestinationTarget] [Perf]: " . $destination->{'destination'}. " " . $destUrl . " " . sendPostData($destUrl, $destination->{'token'}, $out);;
          }
        }
      }
    }
  }

  if ( $error_code > 0 ) {
    if( exists $self->{'microservice'} && $self->{'microservice'} ne '' && exists $self->{'hostcfg_id'} && $self->{'hostcfg_id'} ne '' && defined $data && $data ne "" ) {
      keepErrorFile("perf", "json", $data, $self->{'microservice'}, $self->{'hostcfg_id'}, $self->{'debug'});
    }
  }

  return $resp_all;
}

sub getMicroserviceVariables {
  my ( $self, $hw_type, $hostcfg_id ) = @_;

  my $json = JSON->new;

  my $req_url = "$protocol_https" . "$self->{'url'}" . "$MS_VARIABLES_API?";
  $req_url    .= defined $hw_type ? "hw_type=$hw_type" : "";
  $req_url    .= defined $hostcfg_id ? "hw_type=$hostcfg_id" : "";

  my $req = HTTP::Request->new('GET' => $req_url);

  $req->content_type('application/json');
  my $ua = LWP::UserAgent->new(
    'timeout'  => $DEFAULT_TIMEOUT,
    'ssl_opts' => {'SSL_cipher_list' => 'DEFAULT:!DH', 'verify_hostname' => 0, 'SSL_verify_mode' => 0},
  );

  $ua->default_header('Authorization' => 'Bearer ' . $self->{'token'});

  my $response = ();
  eval {
    $response = $ua->request($req);
  };
  if( $@ ) {
    my $error = $@;
    error("[getMicroserviceVariables] error response from API Error: $error");
  }

  my $resp;
  eval {
    $resp = $json->decode($response->content);
  };

  if( defined $resp->{'status'} ) {
    if( $resp->{'status'} eq "Failure" ) {
      error("[getData] API Request Failure: " . $resp->{'message'} . " (bad token?)");
    }
  }

  if( $resp->{'statusCode'} eq "404" || !defined $resp->{'data'} ) {
    return ();
  }

  return $resp->{'data'};
}

sub saveJSON {
  my ( $self, $data, $hw_type, $subsystem ) = @_;

  my $json = JSON->new;

  my $param = '';
  if( defined $hw_type && defined $subsystem ) {
    $param = "?hw_type=$hw_type&subsystem=$subsystem";
  }
  my $req = HTTP::Request->new('POST' =>
                               $protocol_https . $self->{'metrics-server'} . "/api/metrics/v1/data/store" . $param);
  $req->content_type('application/json');
  $req->content(encode_json($data));
  my $ua = LWP::UserAgent->new(
    'timeout'  => $DEFAULT_TIMEOUT,
    'ssl_opts' => {'SSL_cipher_list' => 'DEFAULT:!DH', 'verify_hostname' => 0, 'SSL_verify_mode' => 0},
  );

  $ua->default_header('Authorization' => 'Bearer ' . $self->{'token'});

  my $resp = ();

  eval {
    $resp = $ua->request($req);
  };

  if( $@ ) {
    my $error = $@;
    print STDERR $error;
  }

  if( $resp->code == 500 || $resp->code == 400 ) {
    Xormon:
    error("[savePerfJSON] [" . $self->{'hostalias'} . "] Error: " . $resp->content);
  }

  # target destinations
  if( defined $self->{'destinations'} ) {
    for my $destination ( @{$self->{'destinations'}} ) {
      my $destUrl = $protocol_https . $destination->{'destination'} . ":" . $destination->{'port'} . "/api/metrics/v1/data/store" . $param;
      # debug print
      print "[DestinationTarget] [Perf]: " . $destination->{'destination'} . " " . $destUrl . " " . sendPostData($destUrl, $destination->{'token'}, $data);
    }
  }

  return $resp->code;
}

sub saveCSV {
  my ( $self, $data, $hw_type, $subsystem ) = @_;

  if( exists $self->{'microservice'} && $self->{'microservice'} ne '' && exists $self->{'hostcfg_id'} && $self->{'hostcfg_id'} ne '' ) {
    keepLastFiles("perf", "csv", $data, $self->{'microservice'}, $self->{'hostcfg_id'}, $self->{'debug'});
  }

  my $json = JSON->new;

  my $param = '';
  if( defined $hw_type && defined $subsystem ) {
    $param = "?hw_type=$hw_type&subsystem=$subsystem";
  }

  my $code = 0;
  my @rows = split("\n", $data);
  my $legendRow = $rows[0];
  shift(@rows);
  my $length = scalar(@rows);
  my $chunk_size = 1000;

  for (my $i = 1; $i <= $length; $i += $chunk_size) {

    my $max = $i+$chunk_size < $length ? $i+$chunk_size : $length;
    my @chunk = splice @rows, 0, $chunk_size;

    if (scalar(@chunk) == 0) {
      next; # skip empty chunks
    }

    unshift(@chunk, $legendRow);
    my $chunk_data = join("\n", @chunk);

    my $req = HTTP::Request->new('POST' => $protocol_https . $self->{'metrics-server'} . $PERF_CSV_API . $param);
    $req->content_type('text/plain');
    $req->content($chunk_data);

    my $ua = LWP::UserAgent->new(
      'timeout'  => $DEFAULT_TIMEOUT,
      'ssl_opts' => {'SSL_cipher_list' => 'DEFAULT:!DH', 'verify_hostname' => 0, 'SSL_verify_mode' => 0},
    );

    $ua->default_header('Authorization' => 'Bearer ' . $self->{'token'});

    my $resp = ();

    eval {
      $resp = $ua->request($req);
    };

    if ($resp->code > $code) {
      $code = $resp->code;
    }

    if( $@ ) {
      my $error = $@;
      print STDERR $error;
    }

    if( $resp->code == 500 || $resp->code == 400 ) {
      Xormon:
      error("[savePerfCSV] [" . $self->{'hostalias'} . "] Error: " . $resp->content);

      if( exists $self->{'microservice'} && $self->{'microservice'} ne '' && exists $self->{'hostcfg_id'} && $self->{'hostcfg_id'} ne '' ) {
        keepErrorFile("perf", "csv", $data + "_" + $i, $self->{'microservice'}, $self->{'hostcfg_id'}, $self->{'debug'});
      }
    }

    # target destinations
    if( defined $self->{'destinations'} ) {
      for my $destination ( @{$self->{'destinations'}} ) {
        my $destUrl = $protocol_https . $destination->{'destination'} . ":" . $destination->{'port'} . $PERF_CSV_API . $param;
        # debug print
        print "[DestinationTarget] [Perf]: " . $destination->{'destination'} . " " . $destUrl. " " . sendPostData($destUrl, $destination->{'token'}, $chunk_data, 1);
      }
    }
  }

  return $code;
}

sub saveConfJSON {
  my ( $self, $data, $hs_data ) = @_;

  if( exists $self->{'microservice'} && $self->{'microservice'} ne '' && exists $self->{'hostcfg_id'} && $self->{'hostcfg_id'} ne '' ) {
    if( defined $hs_data && $hs_data eq "1" ) {
      keepLastFiles("hs", "json", $data, $self->{'microservice'}, $self->{'hostcfg_id'}, $self->{'debug'});
    } else {
      keepLastFiles("conf", "json", $data, $self->{'microservice'}, $self->{'hostcfg_id'}, $self->{'debug'});
    }
  }

  my $resp_all = 0;
  my @withoutMapping;
  if (defined $self->{mapping}) {
    my %mappedHash;
    for my $itemId (keys %{$data}) {
      if ($self->{mapping}{$itemId}) {
        $mappedHash{$self->{mapping}{$itemId}}{$itemId} = $data->{$itemId};
      } else {
        push(@withoutMapping, $itemId);
      }
    }

    for my $subsystem (keys %mappedHash) {
      my $subsysData = $mappedHash{$subsystem};
      my $hashes   = split_hash($subsysData);
      for my $split ( @{$hashes} ) {
        my $rc = $self->sendConfChunk($split, $subsystem);
        $resp_all = $rc > $resp_all ? $rc : $resp_all;
      }
    }
  }

  my $hashes;
  if (scalar @withoutMapping > 0) {
    my $othersHash;
    for my $itemId (@withoutMapping) {
      $othersHash->{$itemId} = $data->{$itemId};
    }
    $hashes = split_hash($othersHash);
  } elsif ($resp_all == 0) {
    $hashes = split_hash($data);
  }

  for( @{$hashes} ) {
    my $rc = $self->sendConfChunk($_);
    $resp_all = $rc > $resp_all ? $rc : $resp_all;
  }
  return $resp_all;
}

sub saveCustomTable {
  my ($self, $data, $subsystem) = @_;
  my $query = defined $subsystem
    ? "?hw_type=$self->{microservice}&subsystem=".lc($subsystem)
    : '';
  my $json = JSON->new;
  my $req  = HTTP::Request->new('POST' => $protocol_https . $self->{'metrics-server'} . "/api/configuration/v1/custom_tables");
  $req->content_type('application/json');

  $req->content(encode_json($data));

  my $ua = LWP::UserAgent->new(
    'timeout'  => $DEFAULT_TIMEOUT,
    'ssl_opts' => {'SSL_cipher_list' => 'DEFAULT:!DH', 'verify_hostname' => 0, 'SSL_verify_mode' => 0},
  );

  $ua->default_header('Authorization' => 'Bearer ' . $self->{'token'});

  my $resp = ();

  eval {
    $resp = $ua->request($req);
  };

  if( $@ ) {
    my $error = $@;
    print STDERR $error;
  }
  if( $resp->code == 500 || $resp->code == 400 ) {
      Xormon::error("[saveConfJSON] [" . $self->{'hostalias'} . "] Error: " . $resp->content);
  }

  # target destinations
  if( defined $self->{'destinations'} ) {
    for my $destination ( @{$self->{'destinations'}} ) {
      my $destUrl = $protocol_https . $destination->{'destination'} . ":" . $destination->{'port'} . "/api/configuration/v1/custom_tables";
      # debug print
      print "[DestinationTarget] [Conf]: " . $destination->{'destination'} . " " . $destUrl;

      sendPostData($destUrl, $destination->{'token'}, $data);
    }
  }

  return $resp->code;
}

sub sendConfChunk {
  my ($self, $data, $subsystem) = @_;

  my $query = defined $subsystem
    ? "?hw_type=$self->{microservice}&subsystem=".lc($subsystem)
    : '';

  my $json = JSON->new;
  my $req  = HTTP::Request->new('POST' => $protocol_https . $self->{'metrics-server'} . "/api/configuration/v1/properties$query");
  $req->content_type('application/json');
  $req->content(encode_json($data));

  my $ua = LWP::UserAgent->new(
    'timeout'  => $DEFAULT_TIMEOUT,
    'ssl_opts' => {'SSL_cipher_list' => 'DEFAULT:!DH', 'verify_hostname' => 0, 'SSL_verify_mode' => 0},
  );

  $ua->default_header('Authorization' => 'Bearer ' . $self->{'token'});

  my $resp = ();

  eval {
    $resp = $ua->request($req);
  };

  if( $@ ) {
    my $error = $@;
    print STDERR $error;
  }
  if( $resp->code == 500 || $resp->code == 400 ) {
      Xormon::error("[saveConfJSON] [" . $self->{'hostalias'} . "] Error: " . $resp->content);
  }

  # target destinations
  if( defined $self->{'destinations'} ) {
    for my $destination ( @{$self->{'destinations'}} ) {
      my $destUrl = $protocol_https . $destination->{'destination'} . ":" . $destination->{'port'} . "/api/configuration/v1/properties$query";
      # debug print
      print "[DestinationTarget] [Conf]: " . $destination->{'destination'} . " " . $destUrl;

      sendPostData($destUrl, $destination->{'token'}, $data);
    }
  }

  return $resp->code;
}

sub deleteArchitecture {
  my ( $self, $hostcfg_id ) = @_;

  my $json = JSON->new;
  my $req  = HTTP::Request->new('DELETE' => $protocol_https . $self->{'metrics-server'} . $ARCHITECTURE_API);
  $req->content_type('application/json');

  my %data = (
    "hostcfg_id" => $hostcfg_id,
  );

  $req->content(encode_json(\%data));

  my $ua = LWP::UserAgent->new(
    'timeout'  => $DEFAULT_TIMEOUT,
    'ssl_opts' => {'SSL_cipher_list' => 'DEFAULT:!DH', 'verify_hostname' => 0, 'SSL_verify_mode' => 0},
  );

  $ua->default_header('Authorization' => 'Bearer ' . $self->{'token'});

  my $resp = ();

  eval {
    $resp = $ua->request($req);
  };

  if( $@ ) {
    my $error = $@;
    print STDERR $error;
  }

  return $resp->code;
}

sub saveArchitecture {
  my ( $self, $data ) = @_;

  if( exists $self->{'microservice'} && $self->{'microservice'} ne '' && exists $self->{'hostcfg_id'} && $self->{'hostcfg_id'} ne '' && ( defined $data && $data ne "" ) ) {
    keepLastFiles("arch", "json", $data, $self->{'microservice'}, $self->{'hostcfg_id'}, $self->{'debug'});
  }

  my $data_orig;
  my $error_code = 0;

  # item mapping
  for my $arch (@{$data}) {
    $self->{mapping}{$arch->{item_id}} = $arch->{subsystem};
  }

  my $resp_all = 0;

  while( my @next_n = splice @{$data}, 0, $splice_data_by ) {
    push(@{ $data_orig }, @next_n);
    my $json        = JSON->new;
    my $req         = HTTP::Request->new('POST' => $protocol_https . $self->{'metrics-server'} . $ARCHITECTURE_API);
    $req->content_type('application/json');
    $req->content(encode_json(\@next_n));

    my $ua = LWP::UserAgent->new(
      'timeout'  =>
      60, #$DEFAULT_TIMEOUT, change has been made to reduce number of timeout errs as architectures tend to be quite large
      'ssl_opts' =>
      {'SSL_cipher_list' => 'DEFAULT:!DH', 'verify_hostname' => 0, 'SSL_verify_mode' => 0},
    );

    $ua->default_header('Authorization' => 'Bearer ' . $self->{'token'});

    my $resp = ();
    eval {
      $resp = $ua->request($req);
    };
    if( $@ ) {
      my $error = $@;
      print STDERR $error;
    }

    if( $resp->code == 500 || $resp->code == 400 ) {
      Xormon:
      error("[saveArchitecture] [" . $self->{'hostalias'} . "] Error: " . $resp->content);
      $error_code++;
    }

    $resp_all = $resp->code > $resp_all ? $resp->code : $resp_all;

    # target destinations
    if( defined $self->{'destinations'} ) {
      for my $destination ( @{$self->{'destinations'}} ) {
        my $destUrl = $protocol_https . $destination->{'destination'} . ":" . $destination->{'port'} . $ARCHITECTURE_API;
        # debug print
        print "[DestinationTarget] [Arch]: " . $destination->{'destination'}. " " . $destUrl . " " . sendPostData($destUrl, $destination->{'token'}, \@next_n);
      }
    }
    #print "save partial architecture: ".$resp->code."\n";
  }

  if ( $error_code > 0 ) {
    if( exists $self->{'microservice'} && $self->{'microservice'} ne '' && exists $self->{'hostcfg_id'} && $self->{'hostcfg_id'} ne '' && defined $data && $data ne "" ) {
      keepErrorFile("arch", "json", $data_orig, $self->{'microservice'}, $self->{'hostcfg_id'}, $self->{'debug'});
    }
  }

  return $resp_all;
}

sub saveArchitectureAgent {
  my ( $self, $data ) = @_;

  if( exists $self->{'microservice'} && $self->{'microservice'} ne '' && exists $self->{'hostcfg_id'} && $self->{'hostcfg_id'} ne '' ) {
    keepLastFiles("arch", "json", $data, $self->{'microservice'}, $self->{'hostcfg_id'}, $self->{'debug'});
  }

  my $json = JSON->new;

  # item mapping
  for my $arch (@{$data}) {
    $self->{mapping}{$arch->{item_id}} = $arch->{subsystem};
  }

  my $req = HTTP::Request->new('POST' => $protocol_https . $self->{'metrics-server'} . $ARCHITECTURE_API . "?agent=1");
  $req->content_type('application/json');
  $req->content(encode_json($data));

  my $ua = LWP::UserAgent->new(
    'timeout'  => $DEFAULT_TIMEOUT,
    'ssl_opts' => {'SSL_cipher_list' => 'DEFAULT:!DH', 'verify_hostname' => 0, 'SSL_verify_mode' => 0},
  );

  $ua->default_header('Authorization' => 'Bearer ' . $self->{'token'});

  my $resp = ();

  eval {
    $resp = $ua->request($req);
  };

  if( $@ ) {
    my $error = $@;
    print STDERR $error;
  }

  if( $resp->code == 500 || $resp->code == 400 ) {
    Xormon:

    if( exists $self->{'microservice'} && $self->{'microservice'} ne '' && exists $self->{'hostcfg_id'} && $self->{'hostcfg_id'} ne '' && defined $data && $data ne "" ) {
      keepErrorFile("arch", "json", $data, $self->{'microservice'}, $self->{'hostcfg_id'}, $self->{'debug'});
    }
  }

  # target destinations
  if( defined $self->{'destinations'} ) {
    for my $destination ( @{$self->{'destinations'}} ) {
      my $destUrl = $protocol_https . $destination->{'destination'} . ":" . $destination->{'port'} . $ARCHITECTURE_API . "?agent=1";
      # debug print
      print "[DestinationTarget] [AgentArch]: " . $destination->{'destination'}. " " . $destUrl;

      sendPostData($destUrl, $destination->{'token'}, $data);
    }
  }

  return $resp->code;
}

sub saveMirrors {
  my ( $self, $data ) = @_;
  my $resp_all = 0;

  if( exists $self->{'microservice'} && $self->{'microservice'} ne '' && exists $self->{'hostcfg_id'} && $self->{'hostcfg_id'} ne '' && defined $data && $data ne "" ) {
    keepLastFiles("mirror", "json", $data, $self->{'microservice'}, $self->{'hostcfg_id'}, $self->{'debug'});
  }

  my $json_payload = { mirrors => $data->{'mirrors'} };

  # Include consistencyGroups only if they are present
  if ( exists $data->{'consistencyGroups'} && ref($data->{'consistencyGroups'}) eq 'ARRAY' ) {
    $json_payload->{'consistencyGroups'} = $data->{'consistencyGroups'};
  }

  my $json = JSON->new;
  my $req = HTTP::Request->new('POST' => $protocol_https . $self->{'metrics-server'} . $HS_MIRROR_API);
  $req->content_type('application/json');
  $req->content(encode_json($json_payload));

  my $ua = LWP::UserAgent->new(
    'timeout'  => 60,
    'ssl_opts' => { 'SSL_cipher_list' => 'DEFAULT:!DH', 'verify_hostname' => 0, 'SSL_verify_mode' => 0 },
  );

  $ua->default_header('Authorization' => 'Bearer ' . $self->{'token'});

  my $resp = ();
  eval {
    $resp = $ua->request($req);
  };
  if ($@) {
    my $error = $@;
    print STDERR $error;
  }

  if ($resp->code == 500 || $resp->code == 400) {
    Xormon::error("[saveMirrors] [" . $self->{'hostalias'} . "] Error: " . $resp->content);

    if( exists $self->{'microservice'} && $self->{'microservice'} ne '' && exists $self->{'hostcfg_id'} && $self->{'hostcfg_id'} ne '' && defined $data && $data ne "" ) {
      keepErrorFile("mirror", "json", $data, $self->{'microservice'}, $self->{'hostcfg_id'}, $self->{'debug'});
    }
  }

  $resp_all = $resp->code > $resp_all ? $resp->code : $resp_all;

  # Handle target destinations
  if ( defined $self->{'destinations'} ) {
    for my $destination ( @{$self->{'destinations'}} ) {
      print "[DestinationTarget] [Mirrors]: " . $destination->{'destination'} . "\n";

      my $destUrl = $protocol_https . $destination->{'destination'} . ":" . $destination->{'port'} . $HS_MIRROR_API;
      sendPostData($destUrl, $destination->{'token'}, $json_payload);
    }
  }

  return $resp_all;
}

sub saveSnapshots {
  my ( $self, $data ) = @_;
  my $resp_all = 0;

  if( exists $self->{'microservice'} && $self->{'microservice'} ne '' && exists $self->{'hostcfg_id'} && $self->{'hostcfg_id'} ne '' && defined $data && $data ne "" ) {
    keepLastFiles("snapshot", "json", $data, $self->{'microservice'}, $self->{'hostcfg_id'}, $self->{'debug'});
  }

  my $json_payload = { snapshots => $data->{'snapshots'} };

  my $json = JSON->new;
  my $req = HTTP::Request->new('POST' => $protocol_https . $self->{'metrics-server'} . $SNAPSHOTS_API);
  $req->content_type('application/json');
  $req->content(encode_json($json_payload));

  my $ua = LWP::UserAgent->new(
    'timeout'  => 60,
    'ssl_opts' => { 'SSL_cipher_list' => 'DEFAULT:!DH', 'verify_hostname' => 0, 'SSL_verify_mode' => 0 },
  );

  $ua->default_header('Authorization' => 'Bearer ' . $self->{'token'});

  my $resp = ();
  eval {
    $resp = $ua->request($req);
  };
  if ($@) {
    my $error = $@;
    print STDERR $error;
  }

  if ($resp->code == 500 || $resp->code == 400) {
    Xormon::error("[saveSnapshots] [" . $self->{'hostalias'} . "] Error: " . $resp->content);

    if( exists $self->{'microservice'} && $self->{'microservice'} ne '' && exists $self->{'hostcfg_id'} && $self->{'hostcfg_id'} ne '' && defined $data && $data ne "" ) {
      keepErrorFile("snapshot", "json", $data, $self->{'microservice'}, $self->{'hostcfg_id'}, $self->{'debug'});
    }
  }

  $resp_all = $resp->code > $resp_all ? $resp->code : $resp_all;

  # Handle target destinations
  if ( defined $self->{'destinations'} ) {
    for my $destination ( @{$self->{'destinations'}} ) {
      print "[DestinationTarget] [Snapshots]: " . $destination->{'destination'} . "\n";

      my $destUrl = $protocol_https . $destination->{'destination'} . ":" . $destination->{'port'} . $SNAPSHOTS_API;
      sendPostData($destUrl, $destination->{'token'}, $json_payload);
    }
  }

  return $resp_all;
}

sub linuxHwTypeMapping {
  my ( $self, $uuid, $hw_type ) = @_;

  my $json = JSON->new;

  my $req = HTTP::Request->new('GET' => $protocol_https . $self->{'metrics-server'} . "/api/mapping/v1/$hw_type/$uuid");
  $req->content_type('application/json');

  my $ua = LWP::UserAgent->new(
    'timeout'  => $DEFAULT_TIMEOUT,
    'ssl_opts' => {'SSL_cipher_list' => 'DEFAULT:!DH', 'verify_hostname' => 0, 'SSL_verify_mode' => 0},
  );

  $ua->default_header('Authorization' => 'Bearer ' . $self->{'token'});

  my $resp = ();
  my $response;

  eval {
    $response = $ua->request($req);
  };

  if( $@ ) {
    my $error = $@;
    print STDERR $error;
  }

  eval {
    $resp = $json->decode($response->content);
  };

  if( $@ ) {
    my $error = $@;
    error("JSON decode response from API Error: $error");
    print Dumper($response->content);
  }

  return $resp->{'data'};
}

sub linuxAgentMapping {
  my ( $self, $uuid ) = @_;

  my $json = JSON->new;

  my $req = HTTP::Request->new('GET' => $protocol_https . $self->{'metrics-server'} . "/api/mapping/v1/linux/$uuid");
  $req->content_type('application/json');

  my $ua = LWP::UserAgent->new(
    'timeout'  => $DEFAULT_TIMEOUT,
    'ssl_opts' => {'SSL_cipher_list' => 'DEFAULT:!DH', 'verify_hostname' => 0, 'SSL_verify_mode' => 0},
  );

  $ua->default_header('Authorization' => 'Bearer ' . $self->{'token'});

  my $resp = ();
  my $response;

  eval {
    $response = $ua->request($req);
  };

  if( $@ ) {
    my $error = $@;
    print STDERR $error;
  }

  eval {
    $resp = $json->decode($response->content);
  };

  if( $@ ) {
    my $error = $@;
    error("JSON decode response from API Error: $error");
    print Dumper($response->content);
  }

  return $resp->{'data'};
}

sub powerAgentMapping {
  my ( $self, $serial, $label, $lpar_id ) = @_;

  $label   = urlencode($label);
  $lpar_id = urlencode($lpar_id);
  my $json = JSON->new;

  my $req = HTTP::Request->new('GET' => $protocol_https . $self->{'metrics-server'} . "/api/mapping/v1/power/$serial/$label/$lpar_id");
  $req->content_type('application/json');

  my $ua = LWP::UserAgent->new(
    'timeout'  => $DEFAULT_TIMEOUT,
    'ssl_opts' => {'SSL_cipher_list' => 'DEFAULT:!DH', 'verify_hostname' => 0, 'SSL_verify_mode' => 0},
  );

  $ua->default_header('Authorization' => 'Bearer ' . $self->{'token'});

  my $resp = ();
  my $response;
  my $rc;

  eval {
    $response = $ua->request($req);
    $rc = $response->code;
  };

  if( $@ ) {
    my $error = $@;
    print STDERR $error;
  }

  if ($rc == 404) {
    error("[powerAgentMapping] HTTP $rc mapping not found: serial=$serial label=$label lpar_id=$lpar_id");
    return ();
  }

  eval {
    $resp = $json->decode($response->content);
  };

  if( $@ ) {
    my $error = $@;
    error("JSON decode response from API Error: $error");
    print Dumper($response->content);
  }

  return $resp->{'data'};
}

sub solarisZoneMapping {
  my ( $self, $hostId, $label ) = @_;

  my $json = JSON->new;

  my $req = HTTP::Request->new('GET' =>
                               $protocol_https . $self->{'metrics-server'} . "/api/mapping/v1/solaris/$hostId/$label");
  $req->content_type('application/json');

  my $ua = LWP::UserAgent->new(
    'timeout'  => $DEFAULT_TIMEOUT,
    'ssl_opts' => {'SSL_cipher_list' => 'DEFAULT:!DH', 'verify_hostname' => 0, 'SSL_verify_mode' => 0},
  );

  $ua->default_header('Authorization' => 'Bearer ' . $self->{'token'});

  my $resp = ();
  my $response;

  eval {
    $response = $ua->request($req);
  };

  if( $@ ) {
    my $error = $@;
    print STDERR $error;
  }

  eval {
    $resp = $json->decode($response->content);
  };

  if( $@ ) {
    my $error = $@;
    error("JSON decode response from API Error: $error");
    print Dumper($response->content);
  }

  return $resp->{'data'};
}

sub saveStatus {
  my ( $self, $data ) = @_;

  if ( exists $self->{microservice} && $self->{microservice} ne '' && exists $self->{hostcfg_id} && $self->{hostcfg_id} ne '' && defined $data && $data ne "") {
    keepLastFiles("hs","json",$data,$self->{microservice},$self->{hostcfg_id},$self->{'debug'});
  }

  my $json = JSON->new;

  my $req = HTTP::Request->new('POST' =>
                               $protocol_https . $self->{'metrics-server'} . ":" . $METRICS_SERVER_PORT . $HEALTH_STATUS_API_MS);
  $req->content_type('application/json');
  $req->content(encode_json($data));

  my $ua = LWP::UserAgent->new(
    'timeout'  => $DEFAULT_TIMEOUT,
    'ssl_opts' => {'SSL_cipher_list' => 'DEFAULT:!DH', 'verify_hostname' => 0, 'SSL_verify_mode' => 0},
  );

  $ua->default_header('Authorization' => 'Bearer ' . $self->{'token'});

  my $resp = ();

  eval {
    $resp = $ua->request($req);
  };

  if( $@ ) {
    my $error = $@;
    print STDERR $error;
  }

  if( $resp->code == 500 || $resp->code == 400 ) {
    Xormon:

    if( exists $self->{'microservice'} && $self->{'microservice'} ne '' && exists $self->{'hostcfg_id'} && $self->{'hostcfg_id'} ne '' && defined $data && $data ne "" ) {
      keepErrorFile("hs","json",$data,$self->{microservice},$self->{hostcfg_id},$self->{'debug'});
    }
  }

  # target destinations
  if( defined $self->{'destinations'} ) {
    for my $destination ( @{$self->{'destinations'}} ) {
      my $destUrl = $protocol_https . $destination->{'destination'} . ":" . $destination->{'port'} . "/api/health_status/v1/store";
      # debug print
      print "[DestinationTarget] [HealthStatus]: " . $destination->{'destination'} . " " . $destUrl. sendPostData($destUrl, $destination->{'token'}, $data);
    }
  }

  return $resp->code;
}

sub isConnected {
  my ( $self, $status, $message ) = @_;

  my %data;
  $data{'hostcfg_id'} = $self->{'hostcfg_id'};
  $data{'connection'} = $status;

  if( defined $message ) {
    $data{'message'} = $message;
  }

  my $json = JSON->new;
  my $req  = HTTP::Request->new('POST' =>
                                $protocol_https . $self->{'metrics-server'} . ":" . $METRICS_SERVER_PORT . $CONNTEST_API_MS);
  $req->content_type('application/json');
  $req->content(encode_json(\%data));

  my $ua = LWP::UserAgent->new(
    'timeout'  => $DEFAULT_TIMEOUT,
    'ssl_opts' => {'SSL_cipher_list' => 'DEFAULT:!DH', 'verify_hostname' => 0, 'SSL_verify_mode' => 0},
  );

  $ua->default_header('Authorization' => 'Bearer ' . $self->{'token'});

  my $resp = ();
  eval {
    $resp = $ua->request($req);
  };

  if( $@ ) {
    my $error = $@;
    print STDERR $error;
  }
  eval{
    if( defined $self->{'destinations'} ) {
      for my $destination ( @{$self->{'destinations'}} ) {
        my $destUrl = $protocol_https . $destination->{'destination'} . ":" . $destination->{'port'} . $CONNTEST_API_MS;
        # debug print
        print "[DestinationTarget] [HasConnection]: " . $destination->{'destination'} . " " . $destUrl. sendPostData($destUrl, $destination->{'token'}, \%data);
      }
    }
  };

  return $resp->code;
}

sub isConnectedForHostcfgId {
  # Used for Power to send Status for servers connected to inactive HMC.
  # Sends hostcfg_id, code is same as isConnected => combine later (?)
  # Possible extension: send subsystem
  my ( $self, $data ) = @_;

  my $json = JSON->new;
  my $req  = HTTP::Request->new('POST' =>
                                $protocol_https . $self->{'metrics-server'} . ":" . $METRICS_SERVER_PORT . $CONNTEST_API_MS);
  $req->content_type('application/json');
  $req->content(encode_json($data));

  my $ua = LWP::UserAgent->new(
    'timeout'  => $DEFAULT_TIMEOUT,
    'ssl_opts' => {'SSL_cipher_list' => 'DEFAULT:!DH', 'verify_hostname' => 0, 'SSL_verify_mode' => 0},
  );

  $ua->default_header('Authorization' => 'Bearer ' . $self->{'token'});

  my $resp = ();
  eval {
    $resp = $ua->request($req);
  };

  if( $@ ) {
    my $error = $@;
    print STDERR $error;
  }

  eval{
    if( defined $self->{'destinations'} ) {
      for my $destination ( @{$self->{'destinations'}} ) {
        my $destUrl = $protocol_https . $destination->{'destination'} . ":" . $destination->{'port'} . $CONNTEST_API_MS;
        # debug print
        print "[DestinationTarget] [HasConnection]: " . $destination->{'destination'} . " " . $destUrl. sendPostData($destUrl, $destination->{'token'}, $data);
      }
    }
  };

  return $resp->code;
}

sub hasDataForHostcfgId {
  # Used for Power to send Status for servers connected to inactive HMC.
  # Sends hostcfg_id, code is same as isConnected => combine later (?)
  # Possible extension: send subsystem
  my ( $self, $data ) = @_;

  my $json = JSON->new;
  my $req  = HTTP::Request->new('POST' =>
                                $protocol_https . $self->{'metrics-server'} . ":" . $METRICS_SERVER_PORT . $DATATEST_API_MS);
  $req->content_type('application/json');
  $req->content(encode_json($data));

  my $ua = LWP::UserAgent->new(
    'timeout'  => $DEFAULT_TIMEOUT,
    'ssl_opts' => {'SSL_cipher_list' => 'DEFAULT:!DH', 'verify_hostname' => 0, 'SSL_verify_mode' => 0},
  );

  $ua->default_header('Authorization' => 'Bearer ' . $self->{'token'});

  my $resp = ();
  eval {
    $resp = $ua->request($req);
  };

  if( $@ ) {
    my $error = $@;
    print STDERR $error;
  }

  eval{
    if( defined $self->{'destinations'} ) {
      for my $destination ( @{$self->{'destinations'}} ) {
        my $destUrl = $protocol_https . $destination->{'destination'} . ":" . $destination->{'port'} . $DATATEST_API_MS;
        # debug print
        print "[DestinationTarget] [HasData]: " . $destination->{'destination'} . " " . $destUrl. sendPostData($destUrl, $destination->{'token'}, $data);
      }
    }
  };

  return $resp->code;
}

sub hasData {
  my ( $self, $status, $message ) = @_;

  # so someone doesnt send two hasData call HMMM
  if ( defined $self->{'lastHasData'} && $self->{'lastHasData'} == -1 ) {
    return;
  }

  $self->{'lastHasData'} = $status;

  my %data;
  $data{'hostcfg_id'} = $self->{'hostcfg_id'};
  $data{'data'}       = $status;

  if( defined $message ) {
    $data{'message'} = $message;
  }

  my $json = JSON->new;
  my $req  = HTTP::Request->new('POST' =>
                                $protocol_https . $self->{'metrics-server'} . ":" . $METRICS_SERVER_PORT . $DATATEST_API_MS);
  $req->content_type('application/json');
  $req->content(encode_json(\%data));

  my $ua = LWP::UserAgent->new(
    'timeout'  => $DEFAULT_TIMEOUT,
    'ssl_opts' => {'SSL_cipher_list' => 'DEFAULT:!DH', 'verify_hostname' => 0, 'SSL_verify_mode' => 0},
  );

  $ua->default_header('Authorization' => 'Bearer ' . $self->{'token'});

  my $resp = ();

  eval {
    $resp = $ua->request($req);
  };

  if( $@ ) {
    my $error = $@;
    print STDERR $error;
  }

  eval{
    if( defined $self->{'destinations'} ) {
      for my $destination ( @{$self->{'destinations'}} ) {
        my $destUrl = $protocol_https . $destination->{'destination'} . ":" . $destination->{'port'} . $DATATEST_API_MS;
        # debug print
        print "[DestinationTarget] [HasData]: " . $destination->{'destination'} . " " . $destUrl. sendPostData($destUrl, $destination->{'token'}, \%data);
      }
    }
  };

  return $resp->code;
}

sub checkLinuxItemID {
  my ( $self, $uuid ) = @_;

  my $json = JSON->new;

  my $req = HTTP::Request->new('GET' => $protocol_https . $self->{'metrics-server'} . "/api/configuration/v1/uuid/check/$uuid");
  $req->content_type('application/json');

  my $ua = LWP::UserAgent->new(
    'timeout'  => $DEFAULT_TIMEOUT,
    'ssl_opts' => {'SSL_cipher_list' => 'DEFAULT:!DH', 'verify_hostname' => 0, 'SSL_verify_mode' => 0},
  );

  $ua->default_header('Authorization' => 'Bearer ' . $self->{'token'});

  my $resp = ();
  my $response;

  eval {
    $response = $ua->request($req);
  };

  if( $@ ) {
    my $error = $@;
    print STDERR $error;
  }

  eval {
    $resp = $json->decode($response->content);
  };

  if( $@ ) {
    my $error = $@;
    error("JSON decode response from API Error: $error");
    print Dumper($response->content);
  }

  return $resp->{'data'};
}


sub getData {
  my ( $self ) = @_;

  if( !defined $self->{'hostcfg_id'} ) {
    Xormon::error("hostcfg_id is not defined");
    return ();
  }

  my $json = JSON->new;

  my $req = HTTP::Request->new('GET' =>
                               $protocol_https . $self->{'url'} . "/api/microservices/" . $self->{'microservice'} . "/data/" . $self->{'hostcfg_id'});
  $req->content_type('application/json');

  my $ua = LWP::UserAgent->new(
    'timeout'  => $DEFAULT_TIMEOUT,
    'ssl_opts' => {'SSL_cipher_list' => 'DEFAULT:!DH', 'verify_hostname' => 0, 'SSL_verify_mode' => 0},
  );

  $ua->default_header('Authorization' => 'Bearer ' . $self->{'token'});

  my $resp = ();
  my $response;

  eval {
    $response = $ua->request($req);
  };

  if( $@ ) {
    my $error = $@;
    print STDERR $error;
  }

  eval {
    $resp = $json->decode($response->content);
  };

  if( $@ ) {
    my $error = $@;
    error("[getData] JSON decode response from API Error: $error");
    print Dumper($response->content);
  }

  if( defined $resp->{'status'} ) {
    if( $resp->{'status'} eq "Failure" ) {
      error("[getData] API Request Failure: " . $resp->{'message'} . " (bad token?)");
    }
  }

  if( $resp->{'statusCode'} eq "404" || !defined $resp->{'data'} ) {
    return ();
  }
  return $resp->{'data'};
}

sub saveData {
  my ( $self, $data ) = @_;

  if( !defined $self->{'hostcfg_id'} ) {
    Xormon::error("hostcfg_id is not defined");
    return ();
  }

  my $json = JSON->new;

  my %body;
  $body{'microservice'} = $self->{'microservice'};
  $body{'hostcfg_id'}   = $self->{'hostcfg_id'};
  $body{'value'}        = $data;

  my $req = HTTP::Request->new('PUT' =>
                               $protocol_https . $self->{'url'} . "/api/microservices/" . $self->{'microservice'} . "/data");
  $req->content_type('application/json');
  $req->content(encode_json(\%body));

  my $ua = LWP::UserAgent->new(
    'timeout'  => $DEFAULT_TIMEOUT,
    'ssl_opts' => {'SSL_cipher_list' => 'DEFAULT:!DH', 'verify_hostname' => 0, 'SSL_verify_mode' => 0},
  );

  $ua->default_header('Authorization' => 'Bearer ' . $self->{'token'});

  my $resp = ();

  eval {
    $resp = $ua->request($req);
  };

  if( $@ ) {
    my $error = $@;
    print STDERR $error;
  }

  return $resp->code;
}

sub saveAixLog {
  my ( $self, $data) = @_;

  my $json = JSON->new;


  my $req = HTTP::Request->new('POST' => $protocol_https . $self->{'metrics-server'} . "/api/log/aix");
  $req->content_type('application/json');
  $req->content(encode_json($data));
  my $ua = LWP::UserAgent->new(
    'timeout'  => $DEFAULT_TIMEOUT,
    'ssl_opts' => {'SSL_cipher_list' => 'DEFAULT:!DH', 'verify_hostname' => 0, 'SSL_verify_mode' => 0},
  );

  $ua->default_header('Authorization' => 'Bearer ' . $self->{'token'});

  my $resp = ();

  eval {
    $resp = $ua->request($req);
  };

  if( $@ ) {
    my $error = $@;
    print STDERR $error;
  }

  if( $resp->code == 500 || $resp->code == 400 ) {
    Xormon::error("[saveAixLog] [" . $self->{'hostalias'} . "] Error: " . $resp->content);
  }

  # target destinations
  if( defined $self->{'destinations'} ) {
    for my $destination ( @{$self->{'destinations'}} ) {
      my $destUrl = $protocol_https . $destination->{'destination'} . ":" . $destination->{'port'} . "/api/log/aix";
      # debug print
      print "[DestinationTarget] [saveAixLog]: " . $destination->{'destination'} . " " . $destUrl . " " . sendPostData($destUrl, $destination->{'token'}, $data);
    }
  }

  return $resp->code;
}

sub saveLog {
  my ( $self, $data) = @_;

  my $json = JSON->new;
  # print Dumper \$data;

  my $req = HTTP::Request->new('POST' => $protocol_https . $self->{'metrics-server'} . "/api/log/");
  $req->content_type('application/json');
  $req->content(encode_json($data));
  my $ua = LWP::UserAgent->new(
    'timeout'  => $DEFAULT_TIMEOUT,
    'ssl_opts' => {'SSL_cipher_list' => 'DEFAULT:!DH', 'verify_hostname' => 0, 'SSL_verify_mode' => 0},
  );

  $ua->default_header('Authorization' => 'Bearer ' . $self->{'token'});

  my $resp = ();

  eval {
    $resp = $ua->request($req);
  };

  if( $@ ) {
    my $error = $@;
    print STDERR $error;
  }

  if( $resp->code == 500 || $resp->code == 400 ) {
    Xormon::error("[saveLog] [" . $self->{'hostalias'} . "] Error: " . $resp->content);
  }

  # target destinations
  if( defined $self->{'destinations'} ) {
    for my $destination ( @{$self->{'destinations'}} ) {
      my $destUrl = $protocol_https . $destination->{'destination'} . ":" . $destination->{'port'} . "/api/log/";
      # debug print
      print "[DestinationTarget] [saveLog]: " . $destination->{'destination'} . " " . $destUrl . " " . sendPostData($destUrl, $destination->{'token'}, $data);
    }
  }

  return $resp->code;
}

sub saveEvents {
  my ( $self, $data) = @_;

  my $json = JSON->new;
  # print Dumper \$data;

  my $req = HTTP::Request->new('POST' => $protocol_https . $self->{'metrics-server'} . "/api/event/");
  $req->content_type('application/json');
  $req->content(encode_json($data));
  my $ua = LWP::UserAgent->new(
    'timeout'  => $DEFAULT_TIMEOUT,
    'ssl_opts' => {'SSL_cipher_list' => 'DEFAULT:!DH', 'verify_hostname' => 0, 'SSL_verify_mode' => 0},
  );

  $ua->default_header('Authorization' => 'Bearer ' . $self->{'token'});

  my $resp = ();

  eval {
    $resp = $ua->request($req);
  };

  if( $@ ) {
    my $error = $@;
    print STDERR $error;
  }

  if( $resp->code == 500 || $resp->code == 400 ) {
    Xormon::error("[saveEvent] [" . $self->{'hostalias'} . "] Error: " . $resp->content);
  }

  # target destinations
  if( defined $self->{'destinations'} ) {
    for my $destination ( @{$self->{'destinations'}} ) {
      my $destUrl = $protocol_https . $destination->{'destination'} . ":" . $destination->{'port'} . "/api/event/";
      # debug print
      print "[DestinationTarget] [saveEvent]: " . $destination->{'destination'} . " " . $destUrl . " " . sendPostData($destUrl, $destination->{'token'}, $data);
    }
  }

  return $resp->code;
}

sub startJob {
  my ( $self, $job, $identification, $pid ) = @_;

  my $json = JSON->new;

  my %data;
  $data{'microservice'}   = $self->{'microservice'};
  $data{'job'}            = $job;
  $data{'identification'} = $identification;
  $data{'hostcfg_id'}     = $self->{'hostcfg_id'};
  $data{'start'}          = time();
  $data{'pid'}            = $pid ? $pid : 0;

  my $req = HTTP::Request->new('POST' =>
                               $protocol_https . $self->{'url'} . "/api/configuration/v1/microservices/job/status");
  $req->content_type('application/json');
  $req->content(encode_json(\%data));

  my $ua = LWP::UserAgent->new(
    'timeout'  => $DEFAULT_TIMEOUT,
    'ssl_opts' => {'SSL_cipher_list' => 'DEFAULT:!DH', 'verify_hostname' => 0, 'SSL_verify_mode' => 0},
  );

  $ua->default_header('Authorization' => 'Bearer ' . $self->{'token'});

  my $resp = ();

  eval {
    $resp = $ua->request($req);
  };

  if( $@ ) {
    my $error = $@;
    print STDERR $error;
  }

  return $resp->code;
}

sub endJob {
  my ( $self, $job, $identification, $status, $pid ) = @_;

  my $json = JSON->new;

  my %data;
  $data{'microservice'}   = $self->{'microservice'};
  $data{'job'}            = $job;
  $data{'identification'} = $identification;
  $data{'hostcfg_id'}     = $self->{'hostcfg_id'};
  $data{'end'}            = time();
  $data{'status'}         = $status;
  $data{'pid'}            = $pid ? $pid : 0;

  my $req = HTTP::Request->new('POST' =>
                               $protocol_https . $self->{'url'} . "/api/configuration/v1/microservices/job/status");
  $req->content_type('application/json');
  $req->content(encode_json(\%data));

  my $ua = LWP::UserAgent->new(
    'timeout'  => $DEFAULT_TIMEOUT,
    'ssl_opts' => {'SSL_cipher_list' => 'DEFAULT:!DH', 'verify_hostname' => 0, 'SSL_verify_mode' => 0},
  );

  $ua->default_header('Authorization' => 'Bearer ' . $self->{'token'});

  my $resp = ();

  eval {
    $resp = $ua->request($req);
  };

  if( $@ ) {
    my $error = $@;
    print STDERR $error;
  }

  return $resp->code;
}

sub registerMetrics {
  my ( $self, $data ) = @_;

  my $json = JSON->new;

  my $req = HTTP::Request->new('POST' => $protocol_https . $self->{'url'} . "/api/metrics/v1/definitions");
  $req->content_type('application/json');
  $req->content(encode_json($data));

  my $ua = LWP::UserAgent->new(
    'timeout'  => $DEFAULT_TIMEOUT,
    'ssl_opts' => {'SSL_cipher_list' => 'DEFAULT:!DH', 'verify_hostname' => 0, 'SSL_verify_mode' => 0},
  );

  $ua->default_header('Authorization' => 'Bearer ' . $self->{'token'});

  my $resp = ();

  eval {
    $resp = $ua->request($req);
  };

  if( $@ ) {
    my $error = $@;
    print STDERR $error;
  }

  return $resp->code;
}

sub log {
  my $text = shift;
  # my $act_time = localtime();
  chomp($text);

  # Task payloads are decoded to characters, so $text may hold wide chars while
  # STDOUT stays a byte handle (raw device output is printed to it as well).
  # Encode character strings only; byte strings are passed through untouched.
  utf8::encode($text) if utf8::is_utf8($text);

  $| = 1;
  binmode( STDOUT, ':utf8' );
  print STDOUT "$text\n";
  return 1;
}

sub error {
  my $text = shift;
  # my $act_time = localtime();
  chomp($text);

  utf8::encode($text) if utf8::is_utf8($text);

  $| = 1;
  binmode( STDERR, ':utf8' );
  print STDERR "$text\n";
  return 1;
}

sub conn_test {
  my $success = shift;
  my $data    = shift;

  my %conn;
  $conn{'message'} = $data;
  if( $success eq "1" ) {
    $conn{'connected'} = \1;
  } else {
    $conn{'connected'} = \0;
  }

  return encode_json(\%conn);
}

sub unobscure_password {
  my $string    = shift;
  my $unobscure = DecodeBase64($string);
  $unobscure    = unpack(chr(ord("a") + 19 + print ""), $unobscure);
  return $unobscure;
}

sub DecodeBase64 {
  my $d = shift;
  $d =~ tr!A-Za-z0-9+/!!cd;
  $d =~ s/=+$//;
  $d =~ tr!A-Za-z0-9+/! -_!;
  my $r = '';
  while( $d =~ /(.{1,60})/gs ) {
    my $len = chr(32 + length($1) * 3 / 4);
    $r      .= unpack("u", $len . $1);
  }
  $r;
}


sub round {
  my $number         = shift;
  my $decimal_plates = shift;
  if ( !defined $decimal_plates ) {
    $decimal_plates = 3;
  }
  my $num = $number;
  if ( $number =~ /\./ ) {
    $number =~ s/.*\.//g;
    my $length = length($number);
    if ( $length > $decimal_plates ) {
      my $rounded = sprintf( "%.$decimal_plates" . "f", $num );
      return $rounded;
    }
    else {
      return $num;
    }
  }
  else {
    return $num;
  }
}

sub isdigit {
  my $digit = shift;

  if( !defined($digit) ) {
    return 0;
  }
  if( $digit eq '' ) {
    return 0;
  }

  if( $digit eq '-' || $digit eq '--' ) {
    return 0;
  }

  my $digit_work = $digit;
  $digit_work =~ s/[0-9]//g;
  $digit_work =~ s/\.//;
  $digit_work =~ s/^-//;
  $digit_work =~ s/e|E//;
  $digit_work =~ s/\+//;
  $digit_work =~ s/\-//;

  if( length($digit_work) == 0 ) {

    # is a number
    return 1;
  }

  # NOT a number
  return 0;
} ## end sub isdigit

sub isAscii {
  my $string = shift;

  if( !defined $string || $string eq '' ) {
    return 1;
  }

  if( $string =~ /[^!-~\s]/g ) {
    return 0; #Non-ASCII character found
  } else {
    return 1;
  }
}

sub save_as_json {
  my $path        = shift;
  my $hash_ref    = shift;
  my $path_suffix = "$path-tmp";
  my $json        = JSON->new->utf8;

  if( ref($hash_ref) ne "HASH" && ref($hash_ref) ne "ARRAY" ) {
    warn("Hash ref or array ref expected, got: \"$hash_ref\" (Ref:" . ref($hash_ref) . ") in " . __FILE__ . ":" . __LINE__ . "\n");
    return 0;
  }

  $json->pretty([1]);
  $json->canonical([1]);

  open(FILE,
       ">",
       "$path_suffix") || error("Couldn't open file $path_suffix $!" . __FILE__ . ":" . __LINE__) && return 0;
  print FILE $json->encode($hash_ref);
  #print to_json($hash_ref, {utf8 => 1, pretty => 1});
  close(FILE);
  rename($path_suffix, $path);

  return 1;
}

sub read_json {
  my $file   = shift;
  my $encode = shift;
  my $relaxed = shift; # If true, json can contain comments "#" and a comma after the last element
  my $json   = JSON->new;
  my $string;
  my $output;

  if(defined($relaxed) and $relaxed){
    $json->relaxed(1);
  }

  {
    local $/ = undef;
    if( !defined $encode ) {
      open(FILE, '<', $file) or error("Couldn't open file $file $!" . __FILE__ . ":" . __LINE__) && return {};
    } else {
      open(FILE,
           '<:encoding(UTF-8)',
           $file) or error("Couldn't open file $file $!" . __FILE__ . ":" . __LINE__) && return {};
    }
    $string = <FILE>;
    close FILE;
  }

  if( $string ) {
    eval {
      $output = $json->decode($string);
      1;
    } or do {
      error("Couldn't parse json file $file $@ " . __FILE__ . ":" . __LINE__) && return {};
    };
  }

  return $output;
}

sub create_hash_key {
  my $string = shift;
  my $hash   = substr(md5_hex($string), 0, 10);
  #print "$string : $hash\n";

  return $hash;
}

sub create_hash_key_long {
  my $string = shift;
  my $hash   = md5_hex($string);
  #print "$string : $hash\n";

  return $hash;
}

sub file_time_diff {
  my $file = shift;

  my $act_time  = time();
  my $file_time = $act_time;
  my $time_diff = 0;

  if( -f $file ) {
    $file_time = ( stat($file) )[9];
    $time_diff = $act_time - $file_time;
  }

  return ( $time_diff );
}

sub parse_CSV_line_by_header {
  my $separator   = shift;
  my $header_line = shift;
  my $data_line   = shift;

  my $data_out;

  #parse header
  my @header = split(/$separator/, $header_line);

  # parse data lines
  my @values    = split(/$separator/, $data_line);
  my $value_idx = 0;
  foreach my $value ( @values ) {
    if( defined $header[$value_idx] && $header[$value_idx] ne '' ) {
      if( $header[$value_idx] ne "" && $value ne '' ) {
        $data_out->{ $header[$value_idx] } = $value;
      }
    }
    $value_idx++;
  }

  return $data_out;
}

# Calculates weighted average from two arrays of counts and values
sub calculate_weighted_avg_from_arrays {
  my $count_ref = shift;  # Array reference with count values
  my $values_ref = shift; # Array reference with metric values
  my $deb = shift;        # Debug flag (optional)
  my @data;
  if(ref ($count_ref) eq 'ARRAY' and ref ($values_ref) eq 'ARRAY' ) {
    for my $i (0 .. $#{$count_ref}) {
      push @data, {
          count => $count_ref->[$i],
          value => $values_ref->[$i],
      };
    }
    return calculate_weighted_avg(\@data, $deb);
  }
}


sub calculate_weighted_avg {
  my $data = shift;
  my $deb  = shift; # is not mandatory

  # data must be in this format (array of hashes):
  #$VAR1 = [
  #          {
  #            'count' => '3.413',
  #            'value' => '3.660'
  #          },
  #          ...
  #          {
  #            'value' => '0.902',
  #            'count' => '663.150'
  #          }
  #        ];

  my $sum         = "";
  my $value_total = "";
  my $value_idx   = 0;

  if( ref($data) eq "ARRAY" ) {
    foreach( @{$data} ) {
      #if ( exists $_->{count} && isdigit($_->{count}) && exists $_->{value} && isdigit($_->{value}) ) {
      if( exists $_->{'count'} && isdigit($_->{'count'}) && $_->{'count'} != 0 && exists $_->{'value'} && isdigit($_->{'value'}) ) {
        if( isdigit($sum) ) {
          $sum += $_->{'count'};
        } else {
          $sum = $_->{'count'};
        }

        if( isdigit($value_total) ) {
          $value_total += $_->{'value'} * $_->{'count'};
        } else {
          $value_total = $_->{'value'} * $_->{'count'};
        }
        $value_idx++;
      }
    }
  }
  if( defined $sum && $sum eq "0" ) {
    # when IO is zero, then latency is also zero
    return 0;
  }
  if( $value_idx > 0 ) {
    my $weighted_avg = sprintf('%.4f', $value_total / $sum);

    # debug
    #$deb = 1;
    if( $deb ) {
      print Dumper $data;
      print "$weighted_avg = $value_total / $sum\n";
    }

    return $weighted_avg;
  } else {
    return undef;
  }
}

sub calculate_avg {
  my $data = shift;
  my $deb  = shift; # is not mandatory

  # data must be an array
  #$VAR1 = [
  #          '30.434',
  #          '1.744',
  #          '0.000'
  #        ];

  my $sum       = "";
  my $value_idx = 0;

  if( ref($data) eq "ARRAY" ) {
    foreach my $value_act ( @{$data} ) {
      if( isdigit($value_act) ) {
        if( isdigit($sum) ) {
          $sum += $value_act;
        } else {
          $sum = $value_act;
        }
        $value_idx++;
      }
    }
  }
  if( $value_idx > 0 ) {
    my $avg = sprintf('%.4f', $sum / $value_idx);

    # debug example:
    #$VAR1 = [
    #          '30.434',
    #          '1.744',
    #          '0.000'
    #        ];
    # 10.7260 = 32.178 / 3
    #$deb = 1;
    if( $deb ) {
      print Dumper $data;
      print "$avg = $sum / $value_idx\n";
    }

    return $avg;
  } else {
    return undef;
  }
}

# accepts two arguments, e.g. returnBytes (100, "GiB"), returnBytes (10, "MB"), returnBytes (10, "kB"), returnBytes (10, "KB")
# and returns number of bytes
# 1 KB = 1 KiB = 1024 B #weird but seems valid
# 1 kB = 1000 B
# 1 KiB = 1024 B #weird but seems valid
# 1 kiB (= 1 KiB?) = 1024 B
sub returnBytes {
  my $number = shift;
  my $suffix = shift;

  unless( defined $number && isdigit($number) && defined $suffix && $suffix ne '' ) { return ""; }

  my $last_char = chop($suffix);

  my ( $power, $base ) = get_power_and_base($suffix);
  if( $power == -1 || $base == -1 ) {
    #warn "Wrong intput number: $number, suffix: $suffix\n";
    return "";
  }
  if( $last_char eq "b" ) {
    $number /= 8; #bits to bytes
  }
  return $number * ( $base ** $power );
}

#accepts the suffix e.g. "MB", "GiB" etc and returns base and power to calculate the bytes in returnBytes()
sub get_power_and_base {
  my $suffix     = shift;
  my @arr1       = ( "", "k", "M", "G", "T", "P", "E", "Z", "Y", "R", "Q" );
  my @arr2       = ( "", "ki", "Mi", "Gi", "Ti", "Pi", "Ei", "Zi", "Yi", "Ri", "Qi" );
  my @target_arr = ();
  if( grep(/^$suffix$/, @arr1) ) {
    for( 0 .. $#arr1 ) {
      return ( $_, 1000 ) if( $suffix eq $arr1[$_] );
    }
  } elsif( grep(/^$suffix$/, @arr2) ) {
    for( 0 .. $#arr2 ) {
      return ( $_, 1024 ) if( $suffix eq $arr2[$_] );
    }
  } elsif( $suffix eq "K" ) {
    return ( 1, 1024 );
  } elsif( $suffix eq "Ki" ) {
    return ( 1, 1024 );
  } else {
    #warn "Error, cannot continue with $suffix\n";
    return ( -1, -1 );
  }
}

sub formatNumberByType {
  my $type  = shift;
  my $value = shift;

  if( !defined $value || $value eq '' || !isdigit($value) || !defined $type || $type eq '' ) {
    return "";
  }

  if( $type eq "int" || $type eq "int2" || $type eq "int4" || $type eq "int8" ) {
    return sprintf('%.0f', $value);
  } elsif( $type eq "float" || $type eq "float4" || $type eq "float8" ) {
    return sprintf('%.4f', $value);
  } else {
    # unsupported types
    return "";
  }
}

sub formatWWN {
  my $wwn = shift;

  unless( defined $wwn ) { return ""; }

  $wwn =~ s/://g;
  $wwn =~ s/-//g;
  $wwn =~ s/\s//g;
  $wwn = uc($wwn);

  return $wwn;
}

sub openssh_new_keyfile {
  my ( $host, $port, $user, $timeout, $keyfile ) = @_;
  my $ssh     = "";
  my $ctl_dir = "";
  my $error   = "";
  require Net::OpenSSH;

  eval {
    #Set alarm
    my $act_time = localtime();
    local $SIG{'ALRM'} = sub { die "$act_time: died in SIG ALRM"; };
    alarm($timeout);
    if ( !defined($ctl_dir) || $ctl_dir eq '' ) {
      $ctl_dir = tempdir( 'CLEANUP' => 1 );    # It must be there because of : too long for Unix domain socket
    }
    $ssh = Net::OpenSSH->new(
      $host, 'user' => $user, 'strict_mode' => 0, 'ctl_dir' => $ctl_dir, 'key_path' => $keyfile,
      'master_opts' => [
        '-q', '-o' => 'NumberOfPasswordPrompts=1',
        '-p' => $port,
        '-o' => 'StrictHostKeyChecking=no',
        '-o' => 'ConnectTimeout=80',
      ],
    );
    if ( $ssh->error ) {

      #print STDERR ("Error: Unable to connect to remote machine. ".$ssh->error."\n");
      #error("Error: Unable to connect to remote machine " . $ssh->error);
      my $error_local = $ssh->error;
      if ( !defined $error_local ) { $error_local = ""; }
      $error = "Error: Unable to connect to remote machine $error_local";
    }
    alarm(0);
  };
  if ($@) {
    if ( $@ =~ /died in SIG ALRM/ ) {
      return "Error command: ssh login timed out after : $timeout seconds";
    }
    return "Error command: ssh login failed $ssh $@";
  }
  if ( defined $error && $error ne "" ) {
    return $error;
  }
  return $ssh;
}

sub openssh_new {
  my ( $host, $port, $user, $timeout, $passwd, $ctl_dir, $st_type ) = @_;
  my $ssh                                                 = "";
  if( !defined $ctl_dir ) {
    $ctl_dir = "";
  }
  my $error = "";
  require Net::OpenSSH;

  eval {
    #Set alarm
    my $act_time       = localtime();
    local $SIG{'ALRM'} = sub { die "$act_time: died in SIG ALRM"; };
    alarm($timeout);
    $password = $passwd;
    if( !defined($ctl_dir) || $ctl_dir eq '' ) {
      $ctl_dir = tempdir('CLEANUP' => 1); # It must be there because of : too long for Unix domain socket
    }
    if (defined $st_type && $st_type eq "ETERNUS"){
      $ssh = Net::OpenSSH->new(
        $host, 'user'   => $user, 'strict_mode' => 0, 'ctl_dir' => $ctl_dir,
        'master_opts'   => [
          '-q', '-o' => 'NumberOfPasswordPrompts=1',
          '-p'       => $port,
          '-o'       => 'StrictHostKeyChecking=no',
          '-o'       => 'ConnectTimeout=80',
          '-o'       => 'PreferredAuthentications=keyboard-interactive,password',
          '-o'       => 'HostKeyAlgorithms=+ssh-rsa',
          '-o'       => 'PubkeyAcceptedKeyTypes=+ssh-rsa',
          '-o'       => 'Ciphers=+aes128-cbc',
          '-tt'
        ],
        'login_handler' => \&mi_login_handler,
      );
    }
    else{
      $ssh = Net::OpenSSH->new(
        $host, 'user'   => $user, 'strict_mode' => 0, 'ctl_dir' => $ctl_dir,
        'master_opts'   => [
          '-q', '-o' => 'NumberOfPasswordPrompts=1',
          '-p'       => $port,
          '-o'       => 'StrictHostKeyChecking=no',
          '-o'       => 'ConnectTimeout=80',
          '-o'       => 'PreferredAuthentications=keyboard-interactive,password',
        ],
        'login_handler' => \&mi_login_handler,
      );
    }
    if( $ssh->error ) {

      #print STDERR ("Error: Unable to connect to remote machine. ".$ssh->error."\n");
      #error("Error: Unable to connect to remote machine " . $ssh->error);
      my $error_local                            = $ssh->error;
      if( !defined $error_local ) { $error_local = ""; }
      $error                                     = "Error: Unable to connect to remote machine $error_local";
    }
    alarm(0);
  };
  if( $@ ) {
    if( $@ =~ /died in SIG ALRM/ ) {
      return "Error command: ssh login timed out after : $timeout seconds";
    }
    return "Error command: ssh login failed $ssh $@";
  }
  if( defined $error && $error ne "" ) {
    return $error;
  }
  return $ssh;
}

sub mi_login_handler {
  my ( $ssh, $pty, $data ) = @_;

  # print "custom login handler called!";
  my $read = sysread($pty, ${$data}, 1024, length ${$data});
  if( $read ) {

    # print "buffer: >$$data<\n";
    if( ${$data} =~ s/.*://s ) {
      print $pty "$password\n";
      return 1;
    }
  }
  return 0;
}

sub openssh_disconnect {
  my ( $ssh, $timeout ) = @_;
  require Net::OpenSSH;

  my $async = 0;
  my $rc    = 0;
  eval {
    #Set alarm
    my $act_time       = localtime();
    local $SIG{'ALRM'} = sub { die "$act_time: died in SIG ALRM"; };
    alarm($timeout);
    my $pid;
    $ssh->disconnect($async);
    if( $ssh->error ) {
      if( $ssh->error =~ /aborted/ ) { # async==0 -> aborted
        #print STDERR ("openssh_disconnect: ".$ssh->error."\n");
        $rc = 1;
      } elsif( $ssh->error =~ /exit/ ) { # async==0 -> exit
        #print STDERR ("openssh_disconnect: ".$ssh->error."\n");
        $rc = 1;
      } else {
        #print STDERR ("Error: openssh_disconnect failed. ".$ssh->error."\n");
        $rc = 0;
      }
    }
    alarm(0);
  };
  if( $@ ) {
    if( $@ =~ /died in SIG ALRM/ ) {
      my $act_time = localtime();

      #print STDERR "Error: Session clossing on timed out after : $timeout seconds\n";
      return 0;
    }

    #print STDERR "Error: ".$@."\n";
    return 0;
  }
  return $rc;
}

sub openssh_runcmd {
  my ( $ssh, $cmd, $timeout, $type_data, $st_type ) = ( shift, shift, shift, shift, shift );
  require Net::OpenSSH;

  my $data = {};
  my @data = ();
  my $error = "";
  eval {
    #Set alarm
    my $act_time       = localtime();
    local $SIG{'ALRM'} = sub { die "$act_time: died in SIG ALRM"; };
    alarm($timeout);
    if( $cmd =~ /^scp,/ ) {
      my %param;
      my ( undef, $remote_file, $local_file ) = split(",", $cmd);
      $data                                   = $ssh->scp_get(\%param, $remote_file, $local_file);
    } else {
      if( defined $type_data && $type_data eq "ARRAY" ) {

        #{stderr_discard => 0},
        @data = $ssh->capture({'stderr_discard' => 1}, $cmd);
      } else {
        if( !defined $st_type ) { $data = $ssh->capture({'stderr_discard' => 1},$cmd);}
        elsif( $st_type eq "MACROSAN" ) { $data = $ssh->capture({'stderr_discard' => 1,'stdin_data' => $cmd}); }
        elsif ($st_type eq "ETERNUS"){
          ($data, $error) = $ssh->capture2($cmd);
          if (!defined $data){$data = "";}
          if ($ssh->error && (!defined $error || $error eq "")){
            $error = $ssh->error;
          }
        }
      }
    }
    alarm(0);
  };
  if( $@ ) {
    if( $@ =~ /died in SIG ALRM/ ) {
      my $act_time = localtime();
      if( defined $type_data && $type_data eq "ARRAY" ) {
        return "(Error command: $cmd timed out after : $timeout seconds)";
      } else {
        return "Error command: $cmd timed out after : $timeout seconds";
      }
    }
    if( defined $type_data && $type_data eq "ARRAY" ) {
      my $scal = join("", @data);
      return "(Error command: $cmd : $scal)\n";
    } else {
      my @output = %{$data};
      my $scal   = join("", @output);
      return "Error command: $cmd : $scal\n";
    }
  }
  if( defined $type_data && $type_data eq "ARRAY" ) {
    return @data;
  }
  if (defined $error && $error ne ""){
    if (defined $st_type && $st_type eq "ETERNUS" ) {
      if (defined $data && $data !~ /(?:^|\R)\s*Error:\s+/i && $error =~ m/mux_client_request_session: exitval sent twice/) {
        return $data; # it is ok
      }
      else{
        return "Error: command $cmd : output: $data error: $error\n";
      }
    }
    return "Error: command $cmd : $error\n";
  }
  return $data;
}

sub openssh_getfile {
  my ( $ssh, $files, $dir, $timeout ) = @_;

  my %output = (); # hash with return message for each file
                   # /home/lpar2rrd/file1 => "success"
                   # /home/lpar2rrd/file2 => "Error: Couldnt download"

  foreach my $fl ( @{$files} ) {
    eval {
      #Set alarm
      my $act_time = localtime();
      local $SIG{ALRM} = sub { die "$act_time: died in SIG ALRM"; };
      alarm($timeout);

      #https://metacpan.org/pod/Net::OpenSSH#scp_get
      #"Both "scp_get" and "scp_put" methods return a true value when all the files are transferred correctly,
      #otherwise they return undef."
      my $result = $ssh->scp_get( { glob => 1 }, $fl, $dir );

      if ( defined $result and $result ) {
        $output{$fl} = "success";
      } else {
        $output{$fl} = "Error: Couldn't download file";
      }
      alarm(0);
    };
    if ($@) {
      if ( $@ =~ /died in SIG ALRM/ ) {
        my $act_time = localtime();
        $output{$fl} = "Error: Command: scp_get for file $fl timed out after : " . $timeout . " seconds";
      }

      $output{$fl} = "Error: " . $@;
    }
  }

  return \%output;
}

sub conntest_tcp {
  my $host    = shift;
  my $port    = shift;
  my $timeout = shift;
  if( !Xormon::isdigit($timeout) ) {
    $timeout = 5;
  }
  my $sock;

  use IO::Socket::INET;
  eval {
    local $SIG{'ALRM'} = sub { die 'Timed Out'; };
    alarm($timeout + 5);
    $sock = new IO::Socket::INET(
      'PeerAddr' => $host,
      'PeerPort' => $port,
      'Proto'    => 'tcp',
      'Timeout'  => $timeout,
    );
    alarm 0;
  };
  if( $@ && $@ =~ /Timed Out/ ) {
    return ( 0, "TCP connection to $host:$port timed out after 10 seconds!" )
  } elsif( $sock ) {
    return ( 1, "TCP connection to $host:$port is OK" );
  } else {
    return ( 0, "TCP connection to $host:$port has failed! Open it on the firewall." );
  }

}

sub conntest_udp {
  my $host    = shift;
  my $port    = shift;
  my $timeout = shift;
  if( !Xormon::isdigit($timeout) ) {
    $timeout = 5;
  }
  my $socket;
  my @sock;

  use IO::Socket::INET;
  use IO::Select;

  my $ret = scanUDP($host, $port);

  if( $ret ) {
    return ( 1, "UDP connection to $host:$port is OK" );
  } else {
    return ( 0, "UDP connection to $host:$port has failed! Open it on the firewall." );
  }
}

sub scanUDP {
  my $address  = shift;
  my $port     = shift;
  my $socket   = new IO::Socket::INET(
    'PeerAddr' => $address,
    'PeerPort' => $port,
    'Proto'    => 'udp',
  ) or return 0;
  $socket->send('Hello', 0);
  my $select = new IO::Select();
  $select->add($socket);
  my @socket = $select->can_read(1);
  if( @socket == 1 ) {
    $socket->recv(my $temp, 1, 0) or return 0;
    return 1;
  }
  return 1;
}

sub getServiceHost {
  return $MICROSERVICE_HOST;
}

sub checkPrefixPort {
  my $default_port = shift;
  my $prefix_port  = defined $ENV{'MS_PORT_PREFIX'} ? $ENV{'MS_PORT_PREFIX'} : ();
  return defined $prefix_port ? ( $prefix_port * 1000 ) + substr($default_port, 1) : $default_port;
}

# Listen backlog for collector sockets. The backend sends tasks one-way, so a connection dropped
# by a full accept queue is lost without an error on either side; the kernel clamps this to
# net.core.somaxconn.
our $LISTEN_BACKLOG = 4096;

# Read one task message from a backend connection. The backend writes the JSON followed by "\n"
# and closes ~100 ms later, so a single recv() can return only part of a large payload.
sub recvTask {
  my ( $socket, $timeout ) = @_;
  $timeout //= 10;

  require IO::Select;
  my $select   = IO::Select->new($socket);
  my $data     = "";
  my $deadline = time() + $timeout;

  while ( index( $data, "\n" ) < 0 ) {
    my $left = $deadline - time();
    last if $left <= 0 || !$select->can_read($left);
    my $read = sysread( $socket, my $chunk, 65536 );
    last unless $read;    # EOF or error
    $data .= $chunk;
  }

  return $data;
}

sub isPortOpen {
  my $port = shift;
  #my $netstat = `lsof -nP -i4TCP:$port | grep LISTEN`; # MacOS
  my $netstat = `netstat -an | egrep " *LISTEN"| egrep ":$port *"`;
  if( $netstat =~ m/$port/ ) {
    return 0;
  } else {
    return 1;
  }
}

sub registerDestination {
  my $destination   = shift;
  my $port          = shift;
  my $token         = shift;
  my $hostcfg_id    = shift;
  my $hostcfg_label = shift;
  my $hw_type       = shift;
  my $data          = shift;

  my %hostcfg = (
    "hostcfg_id" => $hostcfg_id,
    "label"      => $hostcfg_label,
    "hw_type"    => $hw_type,
    "data"       => $data,
  );

  print "Registering destination: $destination:$port ". sendPostData($protocol_https . $destination . ':' . $port . '/api/configuration/v1/hostcfg', $token, \%hostcfg) . "\n";

}

sub sendPostData {
  my $url       = shift;
  my $token     = shift;
  my $data      = shift;
  my $plainData = shift;

  my $req = HTTP::Request->new('POST' => $url);

  if( defined $plainData && $plainData eq "1" ) {
    $req->content_type('text/plain');
    $req->content($data);
  } else {
    $req->content_type('application/json');
    $req->content(encode_json($data));
  }

  my $ua = LWP::UserAgent->new(
    'timeout'  => $DESTINATION_TIMEOUT,
    'ssl_opts' => {'SSL_cipher_list' => 'DEFAULT:!DH', 'verify_hostname' => 0, 'SSL_verify_mode' => 0},
  );

  $ua->default_header('Authorization' => 'Bearer ' . $token);
  $ua->default_header('x-xormon-license' => 'true');

  my $resp = ();

  eval {
    $resp = $ua->request($req);
  };

  if( $@ ) {
    my $error = $@;
    print STDERR "[SendPostData] error: " . $error;
  }

  return $resp->code;
}

# improved Data::Dumper provides more information
# @param
#  @var mixed $data - the variable I want to dump
#  @var string $title - title of the dump
#  @var bool $trace - if true print trace information
#  @var bool $callerLevel - function call level default=1
#  @var bool $noPrint - if true the text is not sent to the output but is returned in the return value
sub VrDump {
  my $data        = shift;
  my $title       = shift;
  my $trace       = shift;
  my $callerLevel = shift;
  my $noPrint     = shift;
  $callerLevel = $callerLevel // 1;

  my ( $package, $filename, $line )                                                                                 = caller;
  my ( $package1, $filename1, $line1, $subroutine, $hasargs, $wantarray, $evaltext, $is_require, $hints, $bitmask ) = caller($callerLevel);

  my $hr = '-' x 78;
  my $txt;
  if(!defined($subroutine)){
    $subroutine = '';
  }

  $txt = '[' . $callerLevel . '] ' . $subroutine . ' | ' . $filename . '#' . $line . "\n";
  $txt .= "$hr\n";
  if( length($title) ) {
    $txt .= $title . "\n";
    $txt .= "$hr\n";
  }
  {
    local $Data::Dumper::Purity = 1;
    local $Data::Dumper::Indent = 1;
    local $Data::Dumper::Pair = ': ';
    local $Data::Dumper::Sortkeys = sub { [ sort { lc($a) cmp lc($b) } keys %{$_[0]} ] };
    $txt .=  Dumper($data);
  }
  # $txt .=  Dumper($data);
  if( $trace ) {
    $txt  .= "$hr\n";
    my $i = 0;
    while( 1 ) {
      my ( $package1, $filename1, $line1, $subroutine, $hasargs, $wantarray, $evaltext, $is_require, $hints, $bitmask ) = caller($i);
      if( $subroutine ) {
        $txt .= sprintf("[%s] %-30s | %s#%s\n", $i, $subroutine, $filename1, $line1);
      } else {
        last;
      }
      $i++;
    }
  }
  $txt =~ s/^/| /gm;
  $txt = "\n/-$hr\n" . $txt . "\\-$hr\n\n";

  if( !$noPrint ) {
    print($txt);
  }
  return $txt;
}

sub urlencode {
  my $s = shift;

  # $s =~ s/ /+/g;
  $s =~ s/([^a-zA-Z0-9_.!~*()'\''-])/sprintf("%%%02X", ord($1))/ge;

  # $s =~ s/([^A-Za-z0-9\+-_])/sprintf("%%%02X", ord($1))/seg;
  return $s;
}

sub urldecode {
  my $s = shift;
  $s =~ s/\%([A-Fa-f0-9]{2})/pack('C', hex($1))/seg;

  # $s =~ s/\+/ /g;
  return $s;
}

sub get_tz_offset {
  my $tz = shift;

  # Time Zone
  my %tzoffset = (
    "A"     => "-0100", "ACDT"    => "+1030", "ACST"    => "+0930", "ACT"    => "-0500", "ACWDT"   => "+0945", "ACWST"   => "+0845", "ADDT"   => "-0200", "ADT"     => "-0300", "AEDT"   => "+1100",
    "AEST"  => "+1000", "AFT"     => "+0430", "AHDT"    => "-0900", "AHST"   => "-1000", "AKDT"    => "-0800", "AKST"    => "-0900", "AKTST"  => "+0600", "AKTT"    => "+0500", "ALMST"  => "+0700",
    "ALMT"  => "+0600", "AMST"    => "-0300", "AMT"     => "-0400", "ANAST"  => "+1200", "ANAT"    => "+1200", "ANT"     => "-0430", "APT"    => "-0300", "AQTST"   => "+0500", "AQTT"   => "+0500",
    "ARST"  => "-0200", "ART"     => "-0300", "ASHST"   => "+0500", "ASHT"   => "+0400", "AST"     => "-0400", "AT-0200" => "",      "AWDT"   => "+0900", "AWST"    => "+0800", "AWT"    => "-0300",
    "AZOMT" => "+0000", "AZOST"   => "+0000", "AZOT"    => "-0100", "AZST"   => "+0500", "AZT"     => "+0400", "B"       => "-0200", "BAKST"  => "+0400", "BAKT"    => "+0400", "BDST"   => "+0700",
    "BDT"   => "+0600", "BEAT"    => "+0230", "BEAUT"   => "+0245", "BNT"    => "+0800", "BORT"    => "+0800", "BORTST"  => "+0820", "BOT"    => "-0400", "BRST"    => "-0200", "BRT"    => "-0300",
    "BST"   => "+0100", "BT+0300" => "",      "BTT"     => "+0600", "BURT"   => "+0630", "C"       => "-0300", "CADT"    => "+1030", "CANT"   => "-0100", "CAPT"    => "-0900", "CAST"   => "+1100", "CAT"   => "+0200",
    "CAWT"  => "-0900", "CCT"     => "+0630", "CDDT"    => "-0400", "CDT"    => "-0500", "CEMT"    => "+0300", "CEST"    => "+0200", "CET"    => "+0100", "CGST"    => "-0100", "CGT"    => "-0200", "CHADT" => "+1345",
    "CHAST" => "+1245", "CHDT"    => "-0530", "CHOST"   => "+1000", "CHOT"   => "+0800", "CHST"    => "+1000", "CHUT"    => "+1000", "CKHST"  => "-0930", "CKT"     => "-1000", "CLDT"   => "-0300", "CLST"  => "-0300",
    "CLT"   => "-0300", "CMT"     => "+0155", "COST"    => "-0400", "COT"    => "-0500", "CPT"     => "-0500", "CST"     => "-0600", "CUT"    => "+0220", "CVST"    => "-0100", "CVT"    => "-0100", "CWT"   => "-0500",
    "CXT"   => "+0700", "D"       => "-0400", "DACT"    => "+0600", "DAVT"   => "+0700", "DDUT"    => "+1000", "DUSST"   => "+0600", "DUST"   => "+0600", "E"       => "-0500", "EADT"   => "+1100", "EASST" => "-0500",
    "EAST"  => "-0500", "EAT"     => "+0300", "ECT"     => "-0500", "EDDT"   => "-0300", "EDT"     => "-0400", "EEST"    => "+0300", "EET"    => "+0200", "EETDST"  => "+0300", "EETEDT" => "+0300",
    "EGST"  => "+0000", "EGT"     => "-0100", "EHDT"    => "-0430", "EPT"    => "-0400", "EST"     => "-0500", "EWT"     => "-0400", "F"      => "-0600", "FET"     => "+0300", "FJST"   => "+1300", "FJT" => "+1200",
    "FKST"  => "-0300", "FKT"     => "-0400", "FNST"    => "-0100", "FNT"    => "-0200", "FORT"    => "+0500", "FRUST"   => "+0600", "FRUT"   => "+0600", "FST"     => "+0200", "FWT"    => "+0100", "G"   => "-0700",
    "GALT"  => "-0600", "GAMT"    => "-0900", "GB+0100" => "",      "GBGT"   => "-0345", "GEST"    => "+0400", "GET"     => "+0400", "GFT"    => "-0300", "GHST"    => "+0020", "GILT"   => "+1200", "GMT" => "+0000",
    "GMT+1" => "+0100", "GMT+10"  => "+1000", "GMT+11"  => "+1100", "GMT+12" => "+1200", "GMT+2"   => "+0200", "GMT+3"   => "+0300", "GMT+4"  => "+0400", "GMT+5"   => "+0500", "GMT+6"  => "+0600",
    "GMT+7" => "+0700", "GMT+8"   => "+0800", "GMT+9"   => "+0900", "GMT-1"  => "-0100", "GMT-10"  => "-1000", "GMT-11"  => "-1100", "GMT-12" => "-1200", "GMT-13"  => "-1300", "GMT-14" => "-1400",
    "GMT-2" => "-0200", "GMT-3"   => "-0300", "GMT-4"   => "-0400", "GMT-5"  => "-0500", "GMT-6"   => "-0600", "GMT-7"   => "-0700", "GMT-8"  => "-0800", "GMT-9"   => "-0900", "GST"    => "-0200",
    "GYT"   => "-0400", "H"       => "-0800", "HADT"    => "-0900", "HAST"   => "-1000", "HDT"     => "-0930", "HKST"    => "+0900", "HKT"    => "+0800", "HOVST"   => "+0800", "HOVT"   => "+0700", "HST"   => "-1000",
    "I"     => "-0900", "ICT"     => "+0700", "IDDT"    => "+0400", "IDLE"   => "+1200", "IDLW"    => "-1200", "IDT"     => "+0300", "IHST"   => "+0600", "IOT"     => "+0600", "IRDT"   => "+0430", "IRKST" => "+0900",
    "IRKT"  => "+0800", "IRST"    => "+0330", "ISST"    => "+0000", "IST"    => "+0200", "IT+0330" => "",      "JAVT"    => "+0720", "JCST"   => "+0900", "JDT"     => "+1000", "JST"    => "+0900", "JWST"  => "+0800",
    "K"     => "-1000", "KART"    => "+0500", "KDT"     => "+1000", "KGST"   => "+0600", "KGT"     => "+0600", "KIZST"   => "+0600", "KIZT"   => "+0500", "KOST"    => "+1100", "KRAST"  => "+0800", "KRAT"  => "+0700",
    "KST"   => "+0900", "KUYST"   => "+0500", "KUYT"    => "+0300", "KWAT"   => "-1200", "L"       => "-1100", "LHDT"    => "+1100", "LHST"   => "+1030", "LINT"    => "+1400", "LKT"    => "+0600", "M"     => "-1200",
    "MADMT" => "+0100", "MADST"   => "+0000", "MADT"    => "-0100", "MAGST"  => "+1200", "MAGT"    => "+1000", "MALST"   => "+0720", "MALT"   => "+0730", "MART"    => "-0930", "MAWT"   => "+0500", "MDDT"  => "-0500",
    "MDT"   => "-0600", "MEST"    => "+0200", "MESZ"    => "+0200", "MET"    => "+0100", "METDST"  => "+0200", "MEWT"    => "+0100", "MEZ"    => "+0100", "MHT"     => "+1200", "MIST"   => "+1100", "MMT"   => "+0630",
    "MOST"  => "+0900", "MOT"     => "+0800", "MPT"     => "+1000", "MSD"    => "+0400", "MSK"     => "+0300", "MSM"     => "+0500", "MST"    => "-0700", "MUST"    => "+0500", "MUT"    => "+0400", "MVT"   => "+0500",
    "MWT"   => "-0600", "MYT"     => "+0800", "N"       => "+0100", "NCST"   => "+1200", "NCT"     => "+1100", "NDDT"    => "-0130", "NDT"    => "-0230", "NEGT"    => "-0330", "NEST"   => "+0120", "NET"   => "+0020",
    "NFT"   => "+1130", "NMT"     => "+1112", "NOVST"   => "+0700", "NOVT"   => "+0600", "NPT"     => "+0545", "NRT"     => "+1200", "NST"    => "-0330", "NT-1100" => "",      "NUT"    => "-1100", "NWT"   => "-1000",
    "NZDT"  => "+1300", "NZMT"    => "+1130", "NZST"    => "+1200", "NZT"    => "+1200", "O"       => "+0200", "OMSST"   => "+0700", "OMST"   => "+0600", "ORAST"   => "+0500", "ORAT"   => "+0500", "P"     => "+0300",
    "PDDT"  => "-0600", "PDT"     => "-0700", "PEST"    => "-0400", "PET"    => "-0500", "PETST"   => "+1200", "PETT"    => "+1200", "PGT"    => "+1000", "PHOT"    => "+1300", "PHST"   => "+0900", "PHT"   => "+0800",
    "PKST"  => "+0600", "PKT"     => "+0500", "PMDT"    => "-0200", "PMST"   => "-0300", "PMT"     => "+1000", "PNT"     => "-0830", "PONT"   => "+1100", "PPMT"    => "-0449", "PPT"    => "-0700", "PST"   => "-0800",
    "PWT"   => "+0900", "PYST"    => "-0300", "PYT"     => "-0400", "Q"      => "+0400", "QMT"     => "-0514", "QYZST"   => "+0700", "QYZT"   => "+0600", "R"       => "+0500", "RET"    => "+0400", "ROK"   => "+0900",
    "ROTT"  => "-0300", "S"       => "+0600", "SAKST"   => "+1100", "SAKT"   => "+1000", "SAMST"   => "+0400", "SAMT"    => "+0400", "SAST"   => "+0200", "SAT"     => "-0400", "SBT"    => "+1100", "SCT"   => "+0400",
    "SDMT"  => "-0440", "SDT"     => "-1000", "SGT"     => "+0800", "SHEST"  => "+0600", "SHET"    => "+0500", "SMT"     => "+0216", "SRET"   => "+1100", "SRT"     => "-0300", "SST"    => "-1100", "STAT"  => "+0400",
    "SVEST" => "+0500", "SVET"    => "+0400", "SWAT"    => "+0130", "SWT"    => "+0100", "SYOT"    => "+0300", "T"       => "+0700", "TAHT"   => "-1000", "TASST"   => "+0600", "TAST"   => "+0600", "TBIST" => "+0400",
    "TBIT"  => "+0400", "TFT"     => "+0500", "TJT"     => "+0500", "TKT"    => "+1300", "TLT"     => "+0900", "TMT"     => "+0500", "TOST"   => "+1400", "TOT"     => "+1300", "TRST"   => "+0400", "TRT"   => "+0300",
    "TSAT"  => "+0300", "TVT"     => "+1200", "U"       => "+0800", "ULAST"  => "+0900", "ULAT"    => "+0800", "URAST"   => "+0500", "URAT"   => "+0400", "UT+0000" => "",      "UTC"    => "+0000", "UYHST" => "-0230",
    "UYST"  => "-0200", "UYT"     => "-0300", "UZST"    => "+0600", "UZT"    => "+0500", "V"       => "+0900", "VET"     => "-0430", "VLAST"  => "+1100", "VLAT"    => "+1000", "VOLST"  => "+0400", "VOLT"  => "+0400",
    "VOST"  => "+0600", "VUST"    => "+1200", "VUT"     => "+1100", "W"      => "+1000", "WAKT"    => "+1200", "WARST"   => "-0300", "WART"   => "-0400", "WAST"    => "+0200", "WAT"    => "+0100", "WEMT"  => "+0200",
    "WEST"  => "+0100", "WET"     => "+0000", "WFT"     => "+1200", "WGST"   => "-0200", "WGT"     => "-0300", "WIB"     => "+0700", "WIT"    => "+0900", "WITA"    => "+0800", "WMT"    => "+0124", "WSDT"  => "+1400",
    "WSST"  => "+1300", "X"       => "+1100", "XJT"     => "+0600", "Y"      => "+1200", "YAKST"   => "+1000", "YAKT"    => "+0900", "YDDT"   => "-0700", "YDT"     => "-0800", "YEKST"  => "+0600", "YEKT"  => "+0500",
    "YERST" => "+0400", "YERT"    => "+0400", "YPT"     => "-0800", "YST"    => "-0900", "YWT"     => "-0800", "Z"       => "+0000", "ZP4"    => "+0400", "ZP5"     => "+0500", "ZP6"    => "+0600",
  );

  if ( defined $tz && $tz ne '' && exists $tzoffset{$tz} && $tzoffset{$tz} ne '' ) {
    return $tzoffset{$tz};
  }

  return undef;
}

# Convert RFC 4122 big-endian UUID back to SMBIOS/DMI mixed-endian format.
# (Inverse of smbiosUuidToRfc4122 — the transform is its own inverse,
# since reversing byte order twice restores the original order.)
sub rfc4122_to_smbios_uuid {
    my ($uuid) = @_;
    my @parts = split /-/, lc($uuid);
    return undef unless scalar(@parts) == 5;

    my $reverse_bytes = sub {
        my ($hex) = @_;
        return join('', reverse($hex =~ /(..)/g));
    };

    return join('-',
        $reverse_bytes->($parts[0]),
        $reverse_bytes->($parts[1]),
        $reverse_bytes->($parts[2]),
        $parts[3],
        $parts[4],
    );
}

sub shell_quote {
  my $value = shift;
  require Net::OpenSSH::ShellQuoter::POSIX;
  return Net::OpenSSH::ShellQuoter::POSIX->quote( defined $value ? $value : "" );
}

1;
