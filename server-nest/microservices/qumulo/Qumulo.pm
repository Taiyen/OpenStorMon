package Qumulo;
use constant 'HW_TYPE' => "qumulo";
use strict;
use warnings;

use FindBin;
use lib "$FindBin::Bin/";    # use lib in this folder
use lib "../../../perl-modules";

use Data::Dumper;
use Xormon qw(VrDump calculate_weighted_avg_from_arrays);
use XormonLogger;            # for this microservice
use QumuloApi;
use List::Util qw( sum );

sub avg {
  if (@_) { sum(@_) / @_ }
}
use Test;
use JSON;
use Time::Piece;
use POSIX qw(strftime);
use Socket;
use Storable qw(dclone);

use Time::Local;
use POSIX qw(tzset);
use Date::Parse;
use HTTP::Status qw(:constants);
use constant 'POOL_NAME' => 'ArrayTotal';    #Qumulo has only one pool

$ENV{'TZ'} = 'Europe/Prague';
tzset();

my $perf_data_step          = 5;
my $perf_data_count         = 6;
my $perf_data_aggregate_sec = 300;
my $perf_data_end;
my $perf_data_start;

my $cfg;
my $last_perf_timestamp;
my $logger;
my %data;
my %uuid_cache;
my %uuid_cache_reverse;
my $api_client;
my $act_time;
my $DEBUG;
my $xormon;
my $service_data_in_ref;
my $list     = list();
my $api_list = metric_process_conf();
my %activeNode;
my %nodeId2Uuid;

# constructor, initializes the loggeer and the $cmd basic settings
sub init {

  $cfg                 = shift;
  $last_perf_timestamp = shift;
  $xormon              = shift;
  $service_data_in_ref = shift;
  $DEBUG               = defined( $cfg->{'debug'} ) ? $cfg->{'debug'} : 0;
  $logger              = XormonLogger->new( 'qumulo', $cfg->{'hostcfg_id'}, $cfg->{'hostalias'}, 0, $DEBUG );

  # basic settings of the client cli application
  $api_client = QumuloApi->new($DEBUG);
  $api_client->set_logger($logger);
  $api_client->set_servername( $cfg->{'apiHost'} );
  $api_client->set_proto( $cfg->{'proto'} );
  $api_client->set_port( defined( $cfg->{'apiPort'} ) ? $cfg->{'apiPort'} : ( $cfg->{'proto'} eq 'http' ? 80 : 443 ) );
  $api_client->set_username( $cfg->{'apiUsername'} );
  $api_client->set_password( $cfg->{'apiPassword'} );
  $api_client->login();

  return 1;

}

sub add_health_status {
  my $uuid      = shift;
  my $condition = shift;
  my $message   = shift;
  my %hs;
  $hs{'item_id'} = $uuid;
  $hs{'status'}  = $condition ? 'ok' : 'error';
  if ($message) {
    $hs{'data'} = $message;
  }
  push( @{ $data{'health_status'} }, \%hs );
}

# basic function to collect data from unity storage # performs basic setup and collection of all data # @Param #   @var $xormon XORMON - xormon service #   @var $cfg hash - microservice configuration data #   @var $service_name - string -micro service name #
sub collect {
  if ( $api_client->is_authorised() ) {
    $logger->info("Starting collect conf information");

    $act_time = time();
    $perf_data_end = $act_time;

    if (!defined($last_perf_timestamp) or ($act_time - $last_perf_timestamp) > 3600) {
      $logger->info("the time of the last data is unknown or older than one hour");
      $perf_data_start = $perf_data_end - ($perf_data_step * $perf_data_count);
    }
    else {
      $perf_data_start = $last_perf_timestamp;
    }
    $logger->info("last  data (UTC): " . strftime("%Y-%m-%d %H:%M:%S", gmtime($last_perf_timestamp // 0)));
    $logger->info("start data (UTC): " . strftime("%Y-%m-%d %H:%M:%S", gmtime($perf_data_start)));
    $logger->info("end   data (UTC): " . strftime("%Y-%m-%d %H:%M:%S", gmtime($perf_data_end)));

    # Conf DATA
    $logger->info('Collecting data: Pool');
    collect_pool();
    collect_pool_perf();
    $logger->info('Collecting data: Node');
    collect_node();
    $logger->info('Collecting data: Port');
    collect_port();
    $logger->info('Collecting data: System');
    collect_device();
    $logger->info('Collecting data: Drive');
    collect_drive();
    $logger->info('Collecting data: Quota');
    collect_quota();
    $logger->info('Agregating data: Pool');
    agregate_pool_perf();
    $logger->info('Agregating data: Device');
    agregate_device_perf();
    $logger->info('Collecting data: Health status');
    collect_hs();

    # AFTER FETH DATA
    $logger->info('Generating architecture');

    gen_architecture();

    clean_conf();
    clean_perf();

    return \%data;
  } else {
    $logger->error("Collecting data API ERROR :  " . $api_client->{'error'}{'status_line'});
    return {};
  }
}

sub collect_hs {
  my %hsData;
  my $device_hs = 1;
  my $message   = '';
  my $device    = $data{'CONF'}{'device'}{ $cfg->{'hostcfg_id'} };
  $hsData{'Drive'}     = !exists $device->{'max_drive_failures'} || $device->{'max_drive_failures'} > $device->{'remaining_drive_failures'}              ? 0 : 1;
  $hsData{'Node'}      = !exists $device->{'max_node_failures'}  || $device->{'max_node_failures'} > $device->{'remaining_node_failures'}                ? 0 : 1;
  $hsData{'Restriper'} = !exists $device->{'restriper_status'}   || ( $device->{'restriper_status'} ne "NOT_RUNNING" && $device->{'data_at_risk'} != 0 ) ? 0 : 1;

  foreach my $key ( keys %hsData ) {
    if ( !$hsData{$key} ) {
      $device_hs = 0;
      $message .= $message ? ", $key Error" : "$key Error";
    }
  }
  add_health_status( $cfg->{hostcfg_id}, $device_hs, $message );
}

sub collect_pool {
  my $url          = "v1/analytics/capacity-history/?begin-time=$perf_data_start&interval=hourly";
  my $api_data_ref = $api_client->get($url);
  my %out;
  $out{'name'} = POOL_NAME;
  $out{'uuid'} = get_UUID( 'pool', $out{'name'} );

  if ( ref($api_data_ref) eq 'HASH' ) {
    foreach my $metric ( @{ $list->{conf}{POOL}{metric}{cap} } ) {
      next if !exists $metric->{api} || !exists $api_data_ref->{'result'}[0]{ $metric->{api} };
      $out{ $metric->{name} } = $api_data_ref->{'result'}[0]{ $metric->{api} };
    }
  }
  $out{'capacity_free'} = $out{'capacity_total'} - $out{'capacity_used'};
  $data{'CONF'}{'pool'}{ $out{'uuid'} } = \%out;
}

sub collect_pool_perf {
  my $url = 'v1/analytics/time-series/?begin-time=' . ($perf_data_start);
  my %out_tmp;
  my $uuid         = get_UUID( 'pool', POOL_NAME );
  my $api_data_ref = $api_client->get($url);
  if ( ref($api_data_ref) eq 'HASH' ) {
    foreach my $perf_data ( @{ $api_data_ref->{'result'} } ) {
      my $api_metric_name = $perf_data->{'id'};
      if ( exists( $api_list->{perf}{POOL}{$api_metric_name} ) ) {
        my $metric_name = $api_list->{perf}{POOL}{$api_metric_name}{'name'};
        my $i           = 0;
        foreach my $timestamp ( @{ $perf_data->{'times'} } ) {
          if ( defined( $perf_data->{'values'}[$i] ) ) {
            my $time_block = get_last_time_block($timestamp);
            my $value      = ( $api_list->{perf}{POOL}{$api_metric_name}{'unit'} // '' ) eq 'ms' ? $perf_data->{'values'}[$i] / 1000 : $perf_data->{'values'}[$i];
            push( @{ $out_tmp{$time_block}{$metric_name} }, $value );
          }
          $i++;
        }
      }
    }
  }
  $data{'PERF_TMP'}{'pool'}{$uuid} = \%out_tmp;
}

sub collect_port {
  my $url = 'v2/network/interfaces/';
  my %out;
  my $api_data_ref = $api_client->get($url);
  if ( ref($api_data_ref) eq 'HASH' ) {
    foreach my $port ( @{ $api_data_ref->{'result'} } ) {

      collect_port_detail( $port->{'id'}, $port->{'name'} );
    }
  }
}

sub collect_port_detail {
  my $port_id        = shift;
  my $port_base_name = shift;
  my $url            = 'v2/network/interfaces/' . $port_id . '/status/';
  my $api_data_ref   = $api_client->get($url);

  if ( ref($api_data_ref) eq 'HASH' ) {
    foreach my $port ( @{ $api_data_ref->{'result'} } ) {
      next if !exists $port->{node_name};

      my $port_name = "$port->{node_name}-$port_base_name";
      my $port_uuid = get_UUID( 'port', $port_name );
      my $out       = $data{'CONF'}{'port'}{$port_uuid};
      $out->{'name'} = $port_name;

      # Process metrics
      foreach my $metric ( values( %{ $api_list->{'conf'}{'PORT'} } ) ) {
        my @keys = split( /\//, $metric->{'api'} );
        $out->{ $metric->{'name'} } =
          ( @keys == 2 )
          ? $port->{ $keys[0] }{ $keys[1] } // ""
          : $port->{ $keys[0] } // "";
      }

      $out->{'node_uuid'} = get_UUID( 'node', $out->{'node_name'} );
      add_item_subsystem( 'port', $port_uuid, 'node', $out->{'node_uuid'} );

      # Process network statuses
      foreach my $network_status ( @{ $port->{network_statuses} } ) {
        $activeNode{'id'} = $port->{'node_id'} if $network_status->{address} eq $cfg->{'apiHost'};
        push( @{ $out->{'ip_address'} },                                          $network_status->{'address'} );
        push( @{ $data{'CONF'}{'node'}{ $out->{'node_uuid'} }{'ip_address'} },    $network_status->{'address'} );
        push( @{ $data{'CONF'}{'device'}{ $cfg->{'hostcfg_id'} }{'ip_address'} }, $network_status->{'address'} );
      }
      add_health_status( $port_uuid, $out->{'status'} eq 'UP' );
      $data{'CONF'}{'port'}{$port_uuid} = $out;

      # Process performance data
      my $timestamp = int( $port->{interface_details}{timestamp} / 1000 );
      my $read      = $port->{interface_details}{bytes_received};
      my $write     = $port->{interface_details}{bytes_sent};

      $data{'service_data_out'}{'port_data'}{$port_uuid} = {
        timestamp => $timestamp,
        read      => $read,
        write     => $write
      };

      # Calculate performance metrics if historical data exists
      if ( ref $service_data_in_ref->{'port_data'}{$port_uuid} eq 'HASH' ) {
        my $last         = $service_data_in_ref->{'port_data'}{$port_uuid};
        my $duration_sec = $timestamp - $last->{'timestamp'};

        if ( $duration_sec > 0 ) {
          my $read_per_sec  = ( $read - $last->{'read'} ) / $duration_sec;
          my $write_per_sec = ( $write - $last->{'write'} ) / $duration_sec;

          $data{'PERF'}{'port'}{$port_uuid}{$timestamp} = {
            read      => $read_per_sec,
            write     => $write_per_sec,
            data_rate => $read_per_sec + $write_per_sec
          };
        }
      }
    }
  }
}

sub collect_node {
  my $url = 'v1/cluster/nodes/';

  my $api_data_ref = $api_client->get($url);
  if ( ref($api_data_ref) eq 'HASH' ) {
    foreach my $node ( @{ $api_data_ref->{'result'} } ) {
      my $out;
      foreach my $metric ( values( %{ $api_list->{'conf'}{'NODE'} } ) ) {
        $out->{ $metric->{'name'} } = $node->{ $metric->{'api'} } // "";
      }
      $out->{'label'} = $out->{'node_name'};
      $out->{'name'}  = $out->{'node_name'};
      my $uuid = get_UUID( 'node', $out->{'node_name'}, $out->{'uuid'} );
      add_health_status( $uuid, $out->{'status'} eq 'online' );
      $nodeId2Uuid{ $out->{'id'} } = $uuid;
      $data{'CONF'}{'node'}{$uuid} = $out;
    }
  }
}

sub collect_device {
  my $out;
  my $url          = 'v1/cluster/settings';
  my $api_data_ref = $api_client->get($url);
  if ( ref($api_data_ref) eq 'HASH' ) {
    $out->{'cluster_name'} = $api_data_ref->{'cluster_name'};
    $out->{'name'}         = $api_data_ref->{'cluster_name'};
  }

  $url          = 'v1/node/state';
  $api_data_ref = $api_client->get($url);
  if ( ref($api_data_ref) eq 'HASH' ) {
    $out->{'cluster_uuid'} = $api_data_ref->{'cluster_id'} // "";
  }

  $url          = 'v1/version';
  $api_data_ref = $api_client->get($url);
  if ( ref($api_data_ref) eq 'HASH' ) {
    $out->{'build_id'}   = $api_data_ref->{'build_id'};
    $out->{'build_date'} = $api_data_ref->{'build_date'};
    $out->{'flavor'}     = $api_data_ref->{'flavor'};
    $out->{'version'}    = $api_data_ref->{'revision_id'};
  }
  for my $node ( values( %{ $data{'CONF'}{node} } ) ) {
    if ( $activeNode{'id'} eq $node->{'id'} ) {
      $out->{'node_name'} = $node->{'name'};
      $out->{'serial'}    = $node->{'serial'};
      $out->{'model'}     = $node->{'model'};
    }
  }

  $url          = "v1/cluster/protection/status";
  $api_data_ref = $api_client->get($url);
  if ( ref($api_data_ref) eq 'HASH' ) {
    $out->{'max_drive_failures'}       = $api_data_ref->{'max_drive_failures'};
    $out->{'max_drive_spares'}         = $api_data_ref->{'max_drive_spares'};
    $out->{'max_node_failures'}        = $api_data_ref->{'max_node_failures'};
    $out->{'remaining_drive_failures'} = $api_data_ref->{'remaining_drive_failures'};
    $out->{'remaining_node_failures'}  = $api_data_ref->{'remaining_node_failures'};
  }

  $url          = "v1/cluster/restriper/status";
  $api_data_ref = $api_client->get($url);
  if ( ref($api_data_ref) eq 'HASH' ) {
    $out->{'restriper_status'} = $api_data_ref->{'status'};
    $out->{'data_at_risk'}     = $api_data_ref->{'data_at_risk'};
  }

  $data{'CONF'}{'device'}{ $cfg->{'hostcfg_id'} } = { %{$data{'CONF'}{'device'}{ $cfg->{'hostcfg_id'} } // {}}, %$out };
  # ip addresses were collected in the collect_port() function
  my @ip_address_sorted = sort @{ $data{'CONF'}{'device'}{ $cfg->{'hostcfg_id'} }{'ip_address'} // [] };
  $data{'CONF'}{'device'}{ $cfg->{'hostcfg_id'} }{'ip_address'} = \@ip_address_sorted;
}

sub collect_drive {
  my $url = 'v1/cluster/slots/';

  my $api_data_ref = $api_client->get($url);
  if ( ref($api_data_ref) eq 'HASH' ) {
    foreach my $drive ( @{ $api_data_ref->{'result'} } ) {
      my $out;
      foreach my $metric ( values( %{ $api_list->{'conf'}{'DRIVE'} } ) ) {
        $out->{ $metric->{'name'} } = $drive->{ $metric->{'api'} } // "";
      }
      my $uuid = get_UUID( 'drive', $out->{'id'} );
      $out->{'name'}      = $out->{'id'};
      $out->{'node_uuid'} = $nodeId2Uuid{ $out->{'node_id'} } // undef;
      add_health_status( $uuid, $out->{'status'} eq 'healthy' );
      $data{'CONF'}{'drive'}{$uuid} = $out;
    }
  }
}

sub collect_quota {
  my $url = 'v1/files/quotas/status/?limit=4294967295';

  my $api_data_ref = $api_client->get($url);
  if ( ref($api_data_ref) eq 'HASH' ) {
    foreach my $quota ( @{ $api_data_ref->{'quotas'} } ) {
      next if ( !$quota->{limit} || !$quota->{id} );
      my $out;
      foreach my $metric ( values( %{ $api_list->{'conf'}{'QUOTA'} } ) ) {
        $out->{ $metric->{'name'} } = $quota->{ $metric->{'api'} } // "";
      }
      my $uuid = get_UUID( 'quota', $out->{'id'} );
      $data{'CONF'}{'quota'}{$uuid} = $out;

      # Add capacity metrics
      my $perf_data = ( $data{'PERF'}{'quota'}{$uuid}{$act_time} //= {} );
      my $conf_data = $data{'CONF'}{'quota'}{$uuid};

      $conf_data->{'capacity_free'} = $conf_data->{'quota'} - $conf_data->{'capacity_used'};
      $perf_data->{'capacity_used'} = $conf_data->{'capacity_used'};
      $perf_data->{'quota'}         = $conf_data->{'quota'};
      $perf_data->{'capacity_free'} = $conf_data->{'capacity_free'};

      if ( $conf_data->{'quota'} != 0 ) {
        $perf_data->{'capacity_used_percent'} = ( $perf_data->{'capacity_used'} / $conf_data->{'quota'} ) * 100;
      }
    }
  }
}

sub agregate_pool_perf {
  foreach my $pool_uuid ( keys( %{ $data{'PERF_TMP'}{'pool'} } ) ) {
    foreach my $timestamp ( keys( %{ $data{'PERF_TMP'}{'pool'}{$pool_uuid} } ) ) {

      # Calculate averages for non-response time metrics
      foreach my $metric_name ( keys( %{ $data{'PERF_TMP'}{'pool'}{$pool_uuid}{$timestamp} } ) ) {
        my @values = @{ $data{'PERF_TMP'}{'pool'}{$pool_uuid}{$timestamp}{$metric_name} };
        if ( $metric_name !~ /^resp*/ && @values ) {
          $data{'PERF'}{'pool'}{$pool_uuid}{$timestamp}{$metric_name} = avg(@values);
        }
      }

      my $perf_data = ( $data{'PERF'}{'pool'}{$pool_uuid}{$timestamp} //= {} );
      my $tmp_data  = $data{'PERF_TMP'}{'pool'}{$pool_uuid}{$timestamp};

      # Calculate IO rates and response times
      $perf_data->{'io_rate'}  = ( avg( @{ $tmp_data->{'read_io'} } ) + avg( @{ $tmp_data->{'write_io'} } ) );
      $perf_data->{'resp_t_r'} = calculate_weighted_avg_from_arrays( $tmp_data->{'read_io'},  $tmp_data->{'resp_t_r'} );
      $perf_data->{'resp_t_w'} = calculate_weighted_avg_from_arrays( $tmp_data->{'write_io'}, $tmp_data->{'resp_t_w'} );
      my @merged_io   = ( @{ $tmp_data->{'read_io'} },  @{ $tmp_data->{'write_io'} } );
      my @merged_resp = ( @{ $tmp_data->{'resp_t_r'} }, @{ $tmp_data->{'resp_t_w'} } );
      $perf_data->{'resp_t'} = calculate_weighted_avg_from_arrays( \@merged_io, \@merged_resp );

      $perf_data->{'metadata_resp_t'} = avg( @{ $tmp_data->{'metadata_resp_t'} } );

      # Add capacity metrics
      my $conf_data = $data{'CONF'}{'pool'}{$pool_uuid};

      $perf_data->{'capacity_free'}         = $conf_data->{'capacity_free'};
      $perf_data->{'capacity_used'}         = $conf_data->{'capacity_used'};
      $perf_data->{'capacity_total'}        = $conf_data->{'capacity_total'};
      $perf_data->{'capacity_used_percent'} = ( $perf_data->{'capacity_used'} / $conf_data->{'capacity_total'} ) * 100;

      # Calculate block_size
      if ( exists $perf_data->{io_rate} && Xormon::isdigit( $perf_data->{io_rate} ) && exists $perf_data->{data_rate} ) {
        if ( $perf_data->{io_rate} == 0 ) {
          $perf_data->{block_size} = 0;
        }
        else {
          $perf_data->{block_size} = Xormon::formatNumberByType( "float4", $perf_data->{data_rate} / $perf_data->{io_rate} );
        }
      }

      if ( exists $perf_data->{read_io} && Xormon::isdigit( $perf_data->{read_io} ) && exists $perf_data->{read} ) {
        if ( $perf_data->{read_io} == 0 ) {
          $perf_data->{block_size_r} = 0;
        }
        else {
          $perf_data->{block_size_r} = Xormon::formatNumberByType( "float4", $perf_data->{read} / $perf_data->{read_io} );
        }
      }

      if ( exists $perf_data->{write_io} && Xormon::isdigit( $perf_data->{write_io} ) && exists $perf_data->{write} ) {
        if ( $perf_data->{write_io} == 0 ) {
          $perf_data->{block_size_w} = 0;
        }
        else {
          $perf_data->{block_size_w} = Xormon::formatNumberByType( "float4", $perf_data->{write} / $perf_data->{write_io} );
        }
      }

    }
  }
}

sub agregate_device_perf {

  my $uuid = $cfg->{'hostcfg_id'};

  # the device has only one pool, so I copy data from the pool to the device
  foreach my $pool ( values( %{ $data{'PERF'}{'pool'} } ) ) {
    $data{'PERF'}{'device'}{$uuid} = dclone($pool);
  }
  foreach my $timestamp ( keys( %{ $data{'PERF'}{'device'}{$uuid} } ) ) {
    foreach my $port_uuid ( keys( %{ $data{'PERF'}{'port'} } ) ) {
      foreach my $port ( values( %{ $data{'PERF'}{'port'}{$port_uuid} } ) ) {
        $data{'PERF'}{'device'}{$uuid}{$timestamp}{'network_rate'} += $port->{'data_rate'};
        $data{'PERF'}{'device'}{$uuid}{$timestamp}{'network_rx'}   += $port->{'read'};
        $data{'PERF'}{'device'}{$uuid}{$timestamp}{'network_tx'}   += $port->{'write'};
      }
    }
  }
}

sub add_item_subsystem {
  my $source_subsystem = shift;
  my $source_uuid      = shift;
  my $target_subsystem = shift;
  my $target_uuid      = shift;
  $source_subsystem .= "s";
  push( @{ $data{'CONF'}{$target_subsystem}{$target_uuid}{$source_subsystem} }, $source_uuid );
}

sub calculate_block_size {
  my ( $io_rate, $data_rate ) = @_;
  my $block_size;

  if ( defined $io_rate && Xormon::isdigit($io_rate) && defined $data_rate ) {
    $block_size = $io_rate == 0 ? 0 : Xormon::formatNumberByType( "float4", $data_rate / $io_rate );
  }
  return $block_size;
}

sub test_connection {
  my $test   = shift;
  my $config = shift;
  my $host   = $config->{'apiHost'};

  $api_client->set_servername($host);
  if ( $api_client->is_authorised() ) {
    my $message = "Login to REST API OK \n";
    $test->addSection( "REST API: login", 1, $message );
    $logger->info("REST API: Login: OK");
  }
  else {
    my $message = "Error login to REST API: " . $api_client->{error}{'status_line'} . "\n" . $api_client->{error}{'result_decoded'}{'description'};
    $test->addSection( "REST API: login", 0, $message );
    $logger->error( "REST API: login :" . $message );
    return 0;
  }

  my %api_data         = %{ $api_client->get('v1/version') };
  my $request_duration = int( $api_client->get_last_request_duration() + 0.5 );

  $logger->info( "REST API: status: " . $api_client->get_status_line() );

  if ( %api_data and defined( $api_data{'revision_id'} ) ) {
    my $message = "Version: " . $api_data{'revision_id'} . "\n";
    $message .= "Request duration : " . $request_duration . "ms";
    $test->addSection( "REST API, version check: " . $host, 1, $message );
    $logger->info("REST API, version check: $host OK:  $message");
  }
  elsif ( defined( $api_data{'errorCode'} ) ) {
    my $error = "Error: " . $api_data{'errorCode'} . " - " . $api_data{'errorMessage'} . "\n" . join(
      "\n",
      @{ $api_data{'errorDetails'} }
    );
    $test->addSection( "REST API, version check: " . $host, 0, $error );
    $logger->error("REST API, version check: $host ERROR: $error");
    return 0;
  }
  else {
    my $error = "Error: Not an expected API response";
    $test->addSection( "REST API, version test: " . $host, 0, $error );
    $logger->error("REST API, version test: $host ERROR: $error");
    return 0;
  }

  collect_node();
  if ( exists( $data{'CONF'}{'node'} ) ) {
    my $message = "Nodes:\n";
    foreach my $node ( values( %{ $data{'CONF'}{'node'} } ) ) {
      $message .= 'id: ' . $node->{'id'}  . " status: " . $node->{'status'}  . " name: " . $node->{'label'}  . "\n";
    }
    $test->addSection( "REST API, nodes config data test: ", 1, $message );
    $logger->info("REST API, nodes config data test: OK:  $message");
  }
  else {
    my $error = "Error: Not an expected API response";
    $test->addSection( "REST API, nodes config data test: ", 0, $error );
    $logger->error("REST API, nodes config data test: ERROR: $error");
    return 0;
  }
  return 1;
}

# the connection test performs a basic query using uemcli to determine if there is a functional connection to the device
sub test_ip_connection {

  my $test   = shift;
  my $config = shift;

  my $host = $config->{'apiHost'};

  my ( $code, $text ) = Xormon::conntest_tcp( $host, defined( $cfg->{'apiPort'} ) ? $cfg->{'apiPort'} : ( defined( $cfg->{'proto'} ) and $cfg->{'proto'} eq 'http' ? 80 : 443 ) );
  $test->addSection( "Device network connection $host", $code, $text );
  if ( $code != 0 ) {
    $logger->info("TEST: Device network connection OK, $code, $text");
  }
  else {
    $logger->error("TEST: Device network connection ERROR, $code, $text");
    return 0;
  }
  return 1;
}

# test whether unity is configured
sub test_configuration {

  my $test   = shift;
  my $config = shift;    # test configuration values

  my @variables = ( "apiHost", "apiUsername", "apiPassword" );
  foreach my $variable (@variables) {
    unless ( defined $config->{$variable} && $config->{$variable} ne '' ) {
      $test->addSection( "Configuration check", 0, "Cannot continue, $variable is not configured!" );
      $logger->error('TEST: Configuration check ERROR - Cannot continue, $variable is not configured! ');
      return 0;
    }
  }

  foreach my $node ( @{ $config->{'nodes'} } ) {
    unless ( defined $node->{host} && $node->{host} ne '' ) {
      $test->addSection( "Configuration check", 0, "Cannot continue, node hostname is not configured!" );
      $logger->error('TEST: Configuration check ERROR - Cannot continue, node hostname is not configured! ');
      return 0;
    }
  }

  $test->addSection( "Configuration check", 1, "" );
  $logger->info('TEST: Configuration check OK');
  return 1;

}

# encrypts the unique call to Xormon::create_hash_key and returns the unique uuid
sub get_UUID {

  my $subsystem  = shift;
  my $id         = shift;
  my $force_uuid = shift;
  my $uuid;
  if ( defined($subsystem) and defined($id) ) {
    if ( !defined( $uuid_cache{$subsystem}{$id} ) ) {
      if ( !defined($force_uuid) ) {
        $uuid = lc( Xormon::create_hash_key( $cfg->{'hostcfg_id'} . $subsystem . $id ) );
      }
      else {
        $uuid = $force_uuid;
      }
      $uuid_cache{$subsystem}{$id} = $uuid;
      $uuid_cache_reverse{$uuid} = { 'subsystem' => $subsystem, 'id' => $id };
    }
    else {
      $uuid = $uuid_cache{$subsystem}{$id};
    }
    return $uuid;
  }
  else {
    $logger->info( "WARN:  SUBSYSTEM or ID not defined, subsystem: " . ( defined($subsystem) ? $subsystem : "undef" ) . " id: " . ( defined($id) ? $id : "undef" ) );
  }

}

sub get_id_from_uuid {
  my $uuid = shift();
  return $uuid_cache_reverse{$uuid} // {};
}

sub gen_architecture {
  my %arch = (
    "hw_type"    => HW_TYPE,
    "subsystem"  => "device",
    "hostcfg_id" => $cfg->{'hostcfg_id'},
    "item_id"    => $cfg->{'hostcfg_id'},
    "label"      => $cfg->{'hostalias'},
    "parents"    => [],

  );
  push( @{ $data{'architecture'} }, \%arch );

  ## my @subsystems = keys( %{ $data{'CONF'} } ); - the order of the subsystem is important, so you need to create a list, it can be read from $data{'CONF'}
  my @subsystems = (
    'device',
    'system',
    'pool',
    'node',
    'drive',
    'port',
    'quota',
  );
  for my $subsystem_name (@subsystems) {

    if ( $subsystem_name ne 'device' ) {
      for my $uuid ( keys( %{ $data{'CONF'}{$subsystem_name} } ) ) {
        my $item_ref  = $data{'CONF'}{$subsystem_name}{$uuid};
        my %arch_item = (
          "hw_type"    => HW_TYPE,
          "subsystem"  => $subsystem_name,
          "hostcfg_id" => $cfg->{'hostcfg_id'},
          "item_id"    => $uuid,
          "parents"    => [ $cfg->{'hostcfg_id'} ],

        );
        if ( defined( $item_ref->{'name'} ) ) {
          $arch_item{'label'} = $item_ref->{'name'};
        }
        elsif ( $item_ref->{'hostName'} ) {
          $arch_item{'label'} = $item_ref->{'hostName'};
        }
        else {
          $arch_item{'label'} = $subsystem_name;
        }

        if ( $subsystem_name eq 'port' or $subsystem_name eq 'drive' ) {
          push( @{ $arch_item{'parents'} }, $item_ref->{'node_uuid'} );
        }
        push( @{ $data{'architecture'} }, \%arch_item );
      }
    }
  }
}

sub clean_conf() {
  for my $subsystem_name ( keys( %{ $data{'CONF'} } ) ) {
    for my $uuid ( keys( %{ $data{'CONF'}{$subsystem_name} } ) ) {
      my %clean_item;
      my $item_ref = $data{'CONF'}{$subsystem_name}{$uuid};
      for my $key ( keys( %{$item_ref} ) ) {
        my $value = $item_ref->{$key};
        if ( defined($value) and ref($value) eq 'ARRAY' ) {
          if ( @{$value} > 0 ) {
            $clean_item{$key} = join( ",", map { defined($_) ? $_ : '' } @{$value} );
          }
        }
        else {
          $clean_item{$key} = $value;
        }
      }
      $data{'configuration'}{$uuid} = \%clean_item;
    }
  }
}

sub clean_perf {

  delete( $data{'PERF_TMP'} );
}

sub metric_process_conf {
  my %api_metric;
  foreach my $type ( keys( %{$list} ) ) {
    foreach my $subsystem ( keys( %{ $list->{$type} } ) ) {
      foreach my $metric_type ( keys( %{ $list->{$type}{$subsystem}{'metric'} } ) ) {
        for my $list_metric ( @{ $list->{$type}{$subsystem}{'metric'}{$metric_type} } ) {
          if ( exists( $list_metric->{'api'} ) ) {
            $api_metric{$type}{$subsystem}{ $list_metric->{'api'} } = $list_metric;
            $api_metric{$type}{$subsystem}{ $list_metric->{'api'} }{'metric_type'} = $metric_type;
          }
        }
      }
    }
  }
  return \%api_metric;
}

sub get_last_time_block {
  my $timestamp = shift;
  $timestamp = $timestamp - ( $timestamp % $perf_data_aggregate_sec );
  return $timestamp;
}

sub list {
  return {
    perf => {
      PORT => {
        names  => [qw(id name read write data_rate)],
        metric => {
          stats => [
            { name => 'read',      api  => 'interface_details/bytes_received', unit  => 'mb', round => 2 },
            { name => 'write',     api  => 'interface_details/bytes_sent',     unit  => 'mb', round => 2 },
            { name => 'data_rate', unit => 'mb',                               round => 2 }
          ]
        }
      },
      POOL => {
        metric => {
          stats => [
            { name => 'read',            api => 'throughput.read.rate',  unit => 'mb', round => 2 },
            { name => 'write',           api => 'throughput.write.rate', unit => 'mb', round => 2 },
            { name => 'data_rate',       api => 'throughput.total.rate', unit => 'mb', round => 2 },
            { name => 'resp_t_r',        api => 'latency.read.rate',     unit => 'ms' },
            { name => 'resp_t_w',        api => 'latency.write.rate',    unit => 'ms' },
            { name => 'metadata_resp_t', api => 'latency.metadata.rate', unit => 'ms', round => 2 },
            { name => 'read_io',         api => 'iops.read.rate' },
            { name => 'write_io',        api => 'iops.write.rate' },
          ],
          cap => [
            { name => 'capacity_free',  unit => 'TB',            round => 3 },
            { name => 'capacity_used',  api  => 'capacity_used', unit  => 'TB', round => 3 },
            { name => 'capacity_total', api  => 'total_usable',  unit  => 'TB', round => 3 }
          ]
        }
      }
    },
    conf => {
      HS   => { names => [qw(Node Drive Port Restriper)] },
      POOL => {
        metric => {
          cap => [
            { name => 'capacity_used',  api => 'capacity_used', unit => 'TB', round => 3 },
            { name => 'capacity_total', api => 'total_usable',  unit => 'TB', round => 3 }
          ]
        }
      },
      NODE => {
        metric => {
          stats => [
            { name => 'id',          api => 'id' },
            { name => 'node_name',   api => 'node_name' },
            { name => 'uuid',        api => 'uuid' },
            { name => 'hw_label',    api => 'label' },
            { name => 'serial',      api => 'serial_number' },
            { name => 'model',       api => 'model_number' },
            { name => 'mac_address', api => 'mac_address' },
            { name => 'status',      api => 'node_status' }
          ]
        }
      },
      DRIVE => {
        metric => {
          stats => [
            { name => 'id',             api => 'id' },
            { name => 'node_id',        api => 'node_id' },
            { name => 'slot_type',      api => 'slot_type' },
            { name => 'type',           api => 'disk_type' },
            { name => 'model',          api => 'disk_model' },
            { name => 'serial',         api => 'disk_serial_number' },
            { name => 'high_endurance', api => 'high_endurance' },
            { name => 'drive_bay',      api => 'drive_bay' },
            { name => 'led_pattern',    api => 'led_pattern' },
            { name => 'disk_capacity',  api => 'capacity' },
            { name => 'status',         api => 'state' }
          ]
        }
      },
      PORT => {
        metric => {
          stats => [
            { name => 'node_id',              api => 'node_id' },
            { name => 'node_name',            api => 'node_name' },
            { name => 'cable_status',         api => 'interface_details/cable_status' },
            { name => 'bonding_mode',         api => 'interface_status/bonding_mode' },
            { name => 'default_gateway_ipv6', api => 'interface_status/default_gateway_ipv6' },
            { name => 'default_gateway',      api => 'interface_status/default_gateway' },
            { name => 'mtu',                  api => 'interface_status/mtu' },
            { name => 'status',               api => 'interface_details/interface_status' },
            { name => 'id',                   api => 'interface_status/interface_id' },
            { name => 'interface_name',       api => 'interface_status/name' },
          ]
        }
      },
      QUOTA => {
        metric => {
          stats => [
            { name => 'id',            api => 'id' },
            { name => 'name',          api => 'path' },
            { name => 'capacity_used', api => 'capacity_usage', unit => 'TB', round => 3 },
            { name => 'quota',         api => 'limit',          unit => 'TB', round => 3 },
          ]
        }
      }
    }
  };
}

1;
