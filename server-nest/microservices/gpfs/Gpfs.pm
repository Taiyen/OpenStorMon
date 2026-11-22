package Gpfs;
use constant 'HW_TYPE' => "gpfs";
## the cluster subsystem used to be called 'system' and its item_id is hashed from that name,
## so the old name stays the hash seed to keep existing item_ids (and their history) stable
use constant 'CLUSTER_UUID_SEED' => "system";
use strict;
use warnings;

use FindBin;
use lib "$FindBin::Bin/";    # use lib in this folder
use lib "../../../perl-modules";

use Data::Dumper;
use Xormon qw(VrDump);
use XormonLogger;            # for this microservice
use GpfsApi;

use Test;
use JSON;
use Time::Piece;
use POSIX qw(strftime);
use Socket;

use Time::Local;
use POSIX qw(tzset);
use Date::Parse;
use HTTP::Status qw(:constants);

$ENV{'TZ'} = 'Europe/Prague';
tzset();

my $start_time      = time();
my $sec_offset      = gmtime($start_time);
my $perf_data_step  = 60;
my $perf_data_count = 8;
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
my %sensors;
my %metrics;
my %list;

## API metrics that carry an instantaneous value instead of an increment over the
## bucket: CPU shares and load averages are already averaged by the API, waiter
## counts are a snapshot and the rpcs *_av metrics are averages. Dividing any of
## them by the bucket length is wrong - see gpfs-metrics.md, finding 6. The CPU
## sensor mixes both kinds (cpu_contexts / cpu_interrupts are real counters), so
## this has to be decided per metric rather than per sensor.
my %instant_metrics = map { $_ => 1 } qw(
  cpu_hiq cpu_idle cpu_iowait cpu_nice cpu_siq cpu_steal cpu_system cpu_user
  jobs load1 load5
  gpfs_rpcs_chn_av gpfs_rpcs_lat_tcp_av gpfs_rpcs_rcv_tcp_av gpfs_rpcs_snd_tcp_av
  gpfs_wt_count_all gpfs_wt_count_delay gpfs_wt_count_local_io gpfs_wt_count_network_io
  gpfs_wt_count_syscall gpfs_wt_count_thcond gpfs_wt_count_thmutex
);
my %raw_perf_data;
my $xormon;
my $service_data_in_ref;

# constructor, initializes the loggeer and the $cmd basic settings
sub init {

  $cfg                 = shift;
  $last_perf_timestamp = shift;
  $xormon              = shift;
  $service_data_in_ref = shift;
  $DEBUG               = defined( $cfg->{'debug'} ) ? $cfg->{'debug'} : 0;
  $logger              = XormonLogger->new( 'gpfs', $cfg->{'hostcfg_id'}, $cfg->{'hostalias'}, 0, $DEBUG );

  # basic settings of the client cli application
  $api_client = GpfsApi->new($DEBUG);
  $api_client->set_logger($logger);
  $api_client->set_servername( $cfg->{'apiHost'} );
  $api_client->set_proto( $cfg->{'proto'} );
  $api_client->set_port( defined( $cfg->{'apiPort'} ) ? $cfg->{'apiPort'} : ( $cfg->{'proto'} eq 'http' ? 80 : 443 ) );
  $api_client->set_username( $cfg->{'apiUsername'} );
  $api_client->set_password( $cfg->{'apiPassword'} );
  $api_client->set_hostcfg_id( $cfg->{'hostcfg_id'} );

  return 1;

}

sub get_the_fastest_node {
  my %last_fastest;
  foreach my $node ( @{ $cfg->{'nodes'} } ) {
    my $host = $node->{'host'};
    $api_client->set_servername($host);
    $api_client->get('info');
    my $duration = $api_client->get_last_request_duration();

    $logger->info( 'Speed test. Response rate: ' . sprintf( '%3d', $duration ) . 'ms  server: ' . $host );
    if ( $api_client->get_status_code() == HTTP_OK and ( !defined( $last_fastest{'time'} ) or $last_fastest{'time'} > $duration ) ) {
      $last_fastest{'time'} = $api_client->get_last_request_duration();
      $last_fastest{'host'} = $host;
    }
  }
  $logger->info( 'Read the data from: ' . $last_fastest{'host'} );
  return $last_fastest{'host'};
}

sub add_health_status {
  my $uuid      = shift;
  my $condition = shift;
  my %hs;
  $hs{'item_id'} = $uuid;
  $hs{'status'}  = $condition ? 'ok' : 'error';
  push( @{ $data{'health_status'} }, \%hs );
}

# basic function to collect data from unity storage # performs basic setup and collection of all data # @Param #   @var $xormon XORMON - xormon service #   @var $cfg hash - microservice configuration data #   @var $service_name - string -micro service name #
sub collect {

  $logger->info("Starting collect conf information");

  $act_time      = time();
  $perf_data_end = $act_time - $sec_offset;
  if ( !defined($last_perf_timestamp) or ( $act_time - $last_perf_timestamp ) > 3600 ) {
    $logger->info("the time of the last data is unknown or older than one hour");
    $perf_data_start = $perf_data_end - ( $perf_data_step * $perf_data_count );
  }
  else {
    $perf_data_start = $last_perf_timestamp;
  }

  $logger->info( "last  data (UTC): " . strftime( "%Y-%m-%d %H:%M:%S", gmtime( $last_perf_timestamp // 0 ) ) );
  $logger->info( "start data (UTC): " . strftime( "%Y-%m-%d %H:%M:%S", gmtime($perf_data_start) ) );
  $logger->info( "end   data (UTC): " . strftime( "%Y-%m-%d %H:%M:%S", gmtime($perf_data_end) ) );
  my $host = get_the_fastest_node();
  if ( defined($host) ) {
    $api_client->set_servername($host);

    # Conf DATA
    $logger->info('Collecting data: Device');
    collect_cluster();
    $logger->info('Collecting data: Nodes');
    collect_nodes();
    $logger->info('Collecting data: CES');
    collect_ces();
    $logger->info('Collecting data: GUI');
    collect_gui();
    $logger->info('Collecting data: Filesystems');
    collect_filesystems();
    $logger->info('Collecting data: Drives');
    collect_drives();
    $logger->info('Collecting data: Thresholds');
    collect_thresholds();
    $logger->info('Collecting data: Ports');
    collect_port();
    $logger->info('Collecting data: Cluster');
    collect_cluster_item();

    #PERF DATA
    list();
    $logger->info('Collecting data: Sensor');
    collect_sensors();
    $logger->info('Collecting data: Performance');
    collect_perf();
    $logger->info('Transform performance data');
    transform_perf_data();

    #Agregate
    $logger->info('Aggregate data  : Node');
    aggregate_perf_data_node();
    $logger->info('Aggregate data  : Pool & Drive');
    aggregate_perf_data_pool_drive();
    $logger->info('Aggregate data  : Port');
    aggregate_perf_data_port();
    $logger->info('Aggregate data  : FS');
    aggregate_perf_data_fs();
    $logger->info('Aggregate data  : Device');
    aggregate_perf_data_device();

    # AFTER FETH DATA
    $logger->info('Generating architecture');
    gen_architecture();

    clean_conf();
    clean_perf();

    return \%data;

  }
  else {
    $logger->error("No functional REST API Node found");
    return undef;
  }

}

sub collect_cluster_item {
  my %out;
  $out{'uuid'}                             = get_UUID( CLUSTER_UUID_SEED, $cfg->{'hostcfg_id'} );
  $out{'id'}                               = $out{'uuid'};
  $out{'name'}                             = $data{'CONF'}{'device'}{ $cfg->{'hostcfg_id'} }{'name'};
  $data{'CONF'}{'cluster'}{ $out{'uuid'} } = \%out;

  my $health_status = 'ok';
  my @ip_list;

  for my $uuid_node ( keys %{ $data{'CONF'}{'node'} } ) {
    my $node_status = $data{'CONF'}{'node'}{$uuid_node}{'status'};
    if ( $node_status ne 'ok' ) {
      $health_status = 'error';
    }

    push @ip_list, $data{'CONF'}{'node'}{$uuid_node}{'ip_address'};
  }

  my @sorted_ip = sort @ip_list;
  $data{'CONF'}{'device'}{ $cfg->{'hostcfg_id'} }{'ip_address'} = join( ',', @sorted_ip );

  add_health_status( $cfg->{'hostcfg_id'}, $health_status );
}

sub collect_cluster {
  my $api_data_ref = $api_client->get( 'cluster', 'conf-cluster' );
  if ($api_data_ref) {
    my $item = $api_data_ref->{cluster}{clusterSummary};
    my $uuid = $cfg->{'hostcfg_id'};
    $data{'CONF'}{'device'}{$uuid} = {};
    my $conf = $data{'CONF'}{'device'}{$uuid};
    $conf->{'name'}         = $item->{'clusterName'};
    $conf->{'cluster_guid'} = $item->{'clusterId'};
  }
}

sub collect_nodes {
  my $api_data_ref = $api_client->get( 'nodes', 'conf-nodes' );
  if ( ref($api_data_ref) eq 'HASH' ) {
    for my $node ( @{ $api_data_ref->{'nodes'} } ) {
      my $node_name     = $node->{'adminNodeName'};
      my $node_data_ref = $api_client->get( 'nodes/' . $node_name, 'conf-node-' );
      if ( ref($node_data_ref) eq 'HASH' ) {
        my $item = $node_data_ref->{nodes}[0];
        my $uuid = get_UUID( 'node', $item->{adminNodeName} );
        # adds the name from osHostName to the uuid_cache and can be used as a unique identifier for perf
        my $uuid_osname = get_UUID( 'node', $item->{'network'}->{'osHostName'}, $uuid );
        my $conf        = collect_node_item( $uuid, $item );
        my $alerts_ref  = get_alerts($node_name);
        if ( ref($alerts_ref) eq 'ARRAY' ) {
          $conf->{'events'} = JSON::to_json($alerts_ref);
        }
        add_health_status( $uuid, $conf->{'status'} );
      }
    }
  }
}

sub collect_node_item {
  my $uuid = shift;
  my $item = shift;
  $data{'CONF'}{'node'}{$uuid} = {};
  my $conf = $data{'CONF'}{'node'}{$uuid};
  $conf->{'name'}       = $item->{'network'}{'osHostName'};
  $conf->{'node_name'}  = $item->{'network'}{'osHostName'};
  $conf->{'label'}      = $item->{'network'}{'osHostName'};
  $conf->{'ip_address'} = $item->{'network'}{'adminIPAddress'};
  $conf->{'host'}       = $item->{'network'}{'adminIPAddress'};
  $conf->{'os'}         = $item->{'status'}{'osName'};
  $conf->{'model'}      = $item->{'status'}{'osName'};
  $conf->{'version'}    = $item->{'status'}{'productVersion'};
  $conf->{'status'}     = $item->{'status'}{'nodeState'} eq 'HEALTHY' ? 1      : 0;
  $conf->{'gpfsStatus'} = $item->{'status'}{'gpfsState'} eq 'HEALTHY' ? 1      : 0;
  $conf->{'ces'}        = $item->{'roles'}{'cesNode'}                 ? 'True' : 'False';
  $conf->{'quorum'}     = $item->{'roles'}{'quorumNode'}              ? 'True' : 'False';
  $conf->{'license'}    = $item->{'roles'}{'designation'};

  # I set NSD and GUI to default false, and it will be overwritten in the functions for GUI and NSD
  $conf->{'nsd'} = 'False';
  $conf->{'gui'} = 'False';
  return $conf;
}

sub get_alerts {
  my $node_name    = shift;
  my $api_data_ref = $api_client->get( "/nodes/$node_name/health/events", 'conf-alert' );
  if ( ref($api_data_ref) eq 'HASH' ) {
    my @alerts;
    for my $events_ref ( @{ $api_data_ref->{events} } ) {
      next if $events_ref->{severity} =~ m/INFO|TIP/;
      my %alert;
      $alert{'id'} = $events_ref->{'oid'};
      $events_ref->{activeSince} =~ s/,\d+$//;
      $alert{'datetime'} = $events_ref->{'activeSince'};
      $alert{'entity'}   = $events_ref->{'entityName'};
      $alert{'level'}    = $events_ref->{'severity'};
      $alert{'msg'}      = $events_ref->{'message'};
      push( @alerts, \%alert );
    }
    return \@alerts;
  }
}

sub collect_gui {
  my $api_data_ref = $api_client->get( 'nodeclasses/GUI_MGMT_SERVERS', 'conf-gui' );
  if ( ref($api_data_ref) eq 'HASH' ) {
    for my $nodeName ( @{ $api_data_ref->{nodeclasses}[0]{allMembers} } ) {
      my $node_uuid = get_UUID( 'node', $nodeName );
      $data{'CONF'}{'node'}{$node_uuid}{'gui'} = 'True';
    }
  }
}

sub collect_filesystems {
  my $api_data_ref = $api_client->get( 'filesystems', 'conf-fs' );
  if ( ref($api_data_ref) eq 'HASH' ) {
    for my $filesystem ( @{ $api_data_ref->{'filesystems'} } ) {
      my $fs_name = $filesystem->{'name'};
      my $fs_uuid = get_UUID( 'filesystem', $fs_name );
      my $fs_conf = $data{'CONF'}{'filesystem'}{$fs_uuid} = {};
      $fs_conf->{'name'} = $fs_name;
      my $api_filesystem_set_ref = $api_client->get( 'filesystems/' . $fs_name . '/filesets', 'conf-fs-set' );
      if ( ref($api_filesystem_set_ref) eq 'HASH' ) {
        my $fs_set_mame = $api_filesystem_set_ref->{'filesets'}[0]{'filesetName'};
        my $fs_set_uuid = get_UUID( 'filesystemset', $fs_set_mame );
        $fs_conf->{'filesystemset'}      = $fs_set_mame;
        $fs_conf->{'filesystemset_uuid'} = $fs_set_uuid;
        my $fs_set_conf = $data{'CONF'}{'filesystemset'}{$fs_set_uuid} = {};
        $fs_set_conf->{'name'} = $fs_set_mame;
        push( @{ $fs_set_conf->{'filesystems'} }, $fs_uuid );
      }
    }
  }
}

sub collect_drives {
  my $api_data_ref = $api_client->get( 'nsds', 'conf-nsds' );
  if ( ref($api_data_ref) eq 'HASH' ) {
    for my $nsds ( @{ $api_data_ref->{'nsds'} } ) {
      my $fs_name   = $nsds->{'fileSystem'};
      my $fs_uuid   = get_UUID( 'filesystem', $fs_name );
      my $disk_name = $nsds->{'name'};
      my $drive     = $api_client->get( 'nsds/' . $disk_name, 'conf-drive-' );
      if ( ref($drive) eq 'HASH' ) {
        $drive = $drive->{'nsds'}[0];
        my $disk_uuid = get_UUID( 'drive', $disk_name, $drive->{'nsdVolumeId'} );
        my $disk_conf = $data{'CONF'}{'drive'}{$disk_uuid} = {};
        $disk_conf->{'name'}            = $disk_name;
        $disk_conf->{'nsdVolumeId'}     = $drive->{'nsdVolumeId'};
        $disk_conf->{'filesystem_name'} = $fs_name;
        $disk_conf->{'filesystem_uuid'} = $fs_uuid;
        $disk_conf->{'pool'}            = $drive->{'storagePool'};
        my $pool_uuid = get_UUID( 'pool', $disk_conf->{'pool'} );
        $data{'CONF'}{'pool'}{$pool_uuid}{'name'} = $disk_conf->{'pool'};
        $disk_conf->{'pool_uuid'} = $pool_uuid;
        add_item_subsystem( 'drive', $disk_uuid, 'pool', $pool_uuid );
        $disk_conf->{'status'} = $drive->{'status'} eq 'ready' ? 1 : 0;
        add_health_status( $disk_uuid, $disk_conf->{'status'} );
        my @nodeNsds = split( /,/, $drive->{'nsdServers'} );

        foreach my $nodeName (@nodeNsds) {
          my $node_uuid = get_UUID( 'node', $nodeName );
          $data{'CONF'}{'node'}{$node_uuid}{'nsd'} = 'True';
          add_item_subsystem( 'drive', $disk_uuid, 'node', $node_uuid );
        }
      }
    }
  }
  else {
    $logger->error('Disk list wasn`t retrieved by API');
  }
}

sub collect_thresholds {
  my $api_data_ref = $api_client->get( 'thresholds', 'conf-thresholds' );
  if ( ref($api_data_ref) eq 'HASH' ) {
    for my $rule_ref ( @{ $api_data_ref->{'thresholds'} } ) {
      if ( exists( $rule_ref->{'ruleName'} ) ) {

        # my $api_treshold_ref = $api_client->get( 'thresholds/' . $rule_ref->{'ruleName'} );
        my $threshold_uuid = get_UUID( 'threshold', $rule_ref->{'ruleName'} );
        $data{'CONF'}{'threshold'}{$threshold_uuid}{'name'} = $rule_ref->{'ruleName'};
      }
    }
  }
}

# CES (Cluster Export Services): protocol service state (NFS/SMB running) per
# protocol node, the CES export IPs assigned to each node, and the cluster-wide
# list of enabled protocols. Runs after collect_nodes so the node CONF exists.
sub collect_ces {
  my $svc_ref = $api_client->get( 'ces/services', 'conf-ces-services' );
  if ( ref($svc_ref) eq 'HASH' && ref( $svc_ref->{'cesservices'} ) eq 'HASH' ) {
    my $ces = $svc_ref->{'cesservices'};
    for my $pn ( @{ $ces->{'protocolNodes'} || [] } ) {
      my $node_uuid = get_UUID( 'node', $pn->{'nodeName'} );
      next if !exists( $data{'CONF'}{'node'}{$node_uuid} );
      for my $s ( @{ $pn->{'serviceStates'} || [] } ) {
        my $state = ( ( $s->{'running'} || '' ) eq 'yes' ) ? 'Running' : 'Stopped';
        if    ( $s->{'service'} eq 'NFS' ) { $data{'CONF'}{'node'}{$node_uuid}{'nfs_state'} = $state; }
        elsif ( $s->{'service'} eq 'SMB' ) { $data{'CONF'}{'node'}{$node_uuid}{'smb_state'} = $state; }
      }
    }
    my @enabled = map { $_->{'service'} } grep { ( $_->{'enabled'} || '' ) eq 'yes' } @{ $ces->{'protocolStates'} || [] };
    $data{'CONF'}{'device'}{ $cfg->{'hostcfg_id'} }{'ces_protocols'} = join( ', ', @enabled ) if @enabled;
  }

  my $addr_ref = $api_client->get( 'ces/addresses', 'conf-ces-addresses' );
  if ( ref($addr_ref) eq 'HASH' ) {
    my %by_node;
    for my $a ( @{ $addr_ref->{'cesaddresses'} || [] } ) {
      push( @{ $by_node{ $a->{'nodeName'} } }, $a->{'cesAddress'} ) if $a->{'nodeName'};
    }
    for my $node_name ( keys %by_node ) {
      my $node_uuid = get_UUID( 'node', $node_name );
      next if !exists( $data{'CONF'}{'node'}{$node_uuid} );
      $data{'CONF'}{'node'}{$node_uuid}{'ces_address'} = join( ', ', @{ $by_node{$node_name} } );
    }
  }
}

sub collect_port {
  my $query        = queryEncode("query=metrics netdev_bytes_r last 1 bucket_size 1");
  my $api_data_ref = $api_client->get( 'perfmon/data?' . $query );

  foreach my $legend ( @{ $api_data_ref->{performanceData}{legend} } ) {
    my ( $node, undef, $port ) = split( /\|/, $legend->{keys}[0] );
    next if $port eq "lo";
    my $portName  = "$port-$node";
    my $port_uuid = get_UUID( 'port', $portName );
    my $node_uuid = get_UUID( 'node', $node );
    $data{'CONF'}{'port'}{$port_uuid}{'name'}      = $portName;
    $data{'CONF'}{'port'}{$port_uuid}{'node_name'} = $node;

    if ( exists( $data{'CONF'}{'node'}{$node_uuid} ) ) {
      $data{'CONF'}{'port'}{$port_uuid}{'node_uuid'} = $node_uuid;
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

sub queryEncode {
  my $query = shift;
  $query =~ s/\s/\%20/g;

  return $query;
}

sub collect_perf {
  my @activeSenzor = ( keys %metrics );

  if (%sensors) {
    foreach my $sensor ( keys %sensors ) {

      next if !grep( /$sensor/, @activeSenzor );

      my ( $senName, $bucketSize ) = ( $sensor, $sensors{$sensor} );
      my $last;

      $bucketSize = 300 if $bucketSize <= 300;

      my $metNeeded;

      for ( @{ $metrics{$senName} } ) {
        $metNeeded .= "$_, ";
      }
      $metNeeded =~ s/, $//;

      my $query = queryEncode("query=metrics $metNeeded last 1 bucket_size $bucketSize");

      my $api_data_ref = $api_client->get( 'perfmon/data?' . $query, 'perf_' . $senName );

      if ( defined $api_data_ref ) {

        ### Sensor GPFSDiskCap doesn`t provide data whole time. For some unknown reasons values are undef.
        if ( $sensor eq 'GPFSDiskCap' ) {
          my $defVal;
          foreach ( @{ $api_data_ref->{performanceData}{rows}[0]{values} } ) {
            if ( defined $_ ) {
              $defVal++;
              last;
            }
          }
          if ( !$defVal ) {
            $logger->info('GPFSDiskCap: N/A');
            if ( defined( $service_data_in_ref->{'GPFSDiskCap'} ) ) {
              $api_data_ref = $service_data_in_ref->{'GPFSDiskCap'};

              ## service_data_out is rebuilt from scratch every cycle, so the cached
              ## response has to be handed back or the next save drops it and every
              ## further N/A cycle reports no capacity at all
              $data{'service_data_out'}{'GPFSDiskCap'} = $api_data_ref;
            }
          }
          else {
            $logger->info('GPFSDiskCap: OK');
            $data{'service_data_out'}{'GPFSDiskCap'} = $api_data_ref;
          }
        }

        for ( 0 .. $#{ $api_data_ref->{performanceData}{legend} } ) {
          my $value;
          foreach my $snapshot ( @{ $api_data_ref->{performanceData}{rows} } ) {
            $value += $snapshot->{values}[$_] if defined $snapshot->{values}[$_];
          }

          my $metric = \$api_data_ref->{performanceData}{legend}[$_]{caption};

          ## per second rate - the divisor has to be the bucket length asked for above,
          ## not a constant, or a sensor with a period over 300 s reads too high.
          ## Instantaneous metrics are left alone, they are no increment to spread out.
          $value /= $bucketSize
            if $value
            && !$instant_metrics{$$metric}
            && !grep( /$sensor/, @{ [qw(GPFSPool GPFSFileset Memory GPFSDiskCap)] } );

          my @sensorItems = split( /\|/, $api_data_ref->{performanceData}{legend}[$_]{keys}[0] );

          splice( @sensorItems, 1, 1 );    ### no need sensor name
          pop @sensorItems;                ### no need metric name

          if ( $sensor eq 'Network' ) {
            push( @sensorItems, "$sensorItems[1]-$sensorItems[0]" );    ### port name is made: portName-node_name
            splice( @sensorItems, 1, 1 );
          }
          elsif ( $sensor eq 'GPFSFilesystem' || $sensor eq 'GPFSWaiters' || $sensor eq 'GPFSFilesystemAPI' ) {
            splice( @sensorItems, 1, 1 );
          }
          elsif ( $sensor eq 'GPFSPool' || $sensor eq 'GPFSFileset' ) {
            splice( @sensorItems, 0, 1 );                               ### no need host name
            splice( @sensorItems, 0, 1 );                               ### no need filesystem name
          }

          foreach (@sensorItems) {
            if ( defined $value ) {
              if ( $raw_perf_data{$sensor}{$$metric}{$_} ) {
                $raw_perf_data{$sensor}{$$metric}{$_} += $value;
              }
              else {
                $raw_perf_data{$sensor}{$$metric}{$_} = $value;
              }
            }
            elsif ( !defined $value && !$raw_perf_data{$sensor}{$$metric}{$_} ) {
              $raw_perf_data{$sensor}{$$metric}{$_} = undef;
            }
          }
        }
      }
    }
  }
  else {
    ## no enabled sensor (exit)
    # Xorux_lib::error( "No sensor enabled for monitoring (exit): " . __FILE__ . ":" . __LINE__ ) && exit;
  }
}

sub collect_sensors {
  my $api_data_ref = $api_client->get('perfmon/sensors');

  foreach my $sensor ( @{ $api_data_ref->{sensorConfig} } ) {
    next if $sensor->{period} == 0;    ### sensor with periot 0 is disabled, no data will be found
    $sensors{ $sensor->{sensorName} } = $sensor->{period};
  }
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
  foreach my $node ( @{ $config->{'nodes'} } ) {
    my $host = $node->{'host'};
    my $rc = test_connection_node( $test, $host );
    return 0 unless $rc;
  }
  return 1;
}

# the connection test performs a basic query using uemcli to determine if there is a functional connection to the device
sub test_connection_node {
  my $test = shift;
  my $host = shift;

  $api_client->set_servername($host);
  my %api_data = %{ $api_client->get('info') };

  my $request_duration = int( $api_client->get_last_request_duration() + 0.5 );

  $logger->info( "TEST: status: " . $api_client->get_status_line() );

  # Check for authentication errors
  if ( $api_client->is_auth_error() ) {
    my $error = $api_client->get_error_message() . "\n";
    $error .= "Please check that the username and password in the configuration are correct.";




    $test->addSection( "Connection test node: " . $host, 0, $error );
    $logger->error("TEST: Connection test node: $host ERROR: $error");
    return 0;
  }

  if ( %api_data and defined( $api_data{'info'}{'restApiVersion'} ) and defined( $api_data{'info'}{'serverVersion'} ) ) {
    my $message = "Server version: " . $api_data{'info'}{'serverVersion'} . "\n";
    $message .= "REST API version: " . $api_data{'info'}{'restApiVersion'} . "\n";
    $message .= "Request duration : " . $request_duration . "ms";

    $test->addSection( "Connection test node: " . $host, 1, $message );
    $logger->info("TEST: Connection test node: $host OK:  $message");
    return 1;
  }
  elsif ( defined( $api_data{'errorCode'} ) ) {
    my $error = "Error: " . $api_data{'errorCode'} . " - " . $api_data{'errorMessage'} . "\n" . join(
      "\n",
      @{ $api_data{'errorDetails'} }
    );
    $test->addSection( "Connection test node: " . $host, 0, $error );
    $logger->error("TEST: Connection test node: $host ERROR: $error");
    return 0;
  }
  else {
    my $error = "Error: Not an expected API response";
    $test->addSection( "Connection test node: " . $host, 0, $error );
    $logger->error("TEST: Connection test node: $host ERROR: $error");
    return 0;
  }

}

# the connection test performs a basic query using uemcli to determine if there is a functional connection to the device
sub test_ip_connection {

  my $test   = shift;
  my $config = shift;
  foreach my $node ( @{ $config->{'nodes'} } ) {
    my $host = $node->{'host'};

    my (
      $code,
      $text
    ) = Xormon::conntest_tcp( $host, defined( $cfg->{'apiPort'} ) ? $cfg->{'apiPort'} : ( defined( $cfg->{'proto'} ) and $cfg->{'proto'} eq 'http' ? 80 : 443 ) );
    $test->addSection( "Device network connection node $host", $code, $text );
    if ( $code != 0 ) {
      $logger->info("TEST: Device network connection OK, $code, $text");
    }
    else {
      $logger->error("TEST: Device network connection ERROR, $code, $text");
      return 0;
    }
  }
  return 1;
}

# test whether unity is configured
sub test_configuration {

  my $test   = shift;
  my $config = shift;    # test configuration values

  my @variables = ( "apiUsername", "apiPassword" );
  foreach my $variable (@variables) {
    unless ( defined $config->{$variable} && $config->{$variable} ne '' ) {
      $test->addSection( "Configuration check", 0, "Cannot continue, $variable is not configured!" );
      $logger->error("TEST: Configuration check ERROR - Cannot continue, $variable is not configured! ");
      return 0;
    }
  }

  # Check that at least one node is configured
  unless ( defined $config->{'nodes'} && ref($config->{'nodes'}) eq 'ARRAY' && scalar(@{ $config->{'nodes'} }) > 0 ) {
    $test->addSection( "Configuration check", 0, "Cannot continue, no nodes are configured!" );
    $logger->error('TEST: Configuration check ERROR - Cannot continue, no nodes are configured!');
    return 0;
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
    'cluster',
    'filesystemset',
    'filesystem',
    'pool',
    'drive',
    'node',
    'port',
    'threshold',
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

        if ( $subsystem_name eq 'filesystem' ) {
          push( @{ $arch_item{'parents'} }, $item_ref->{'filesystemset_uuid'} );
        }

        if ( $subsystem_name eq 'drive' ) {
          push( @{ $arch_item{'parents'} }, $item_ref->{'pool_uuid'} );
          push( @{ $arch_item{'parents'} }, $item_ref->{'filesystem_uuid'} );
        }

        if ( $subsystem_name eq 'node' ) {
          foreach my $disk_uuid ( @{ $item_ref->{'drives'} } ) {
            if ( defined($disk_uuid) ) {
              push( @{ $arch_item{'children'} }, $disk_uuid );
            }
          }
        }

        if ( $subsystem_name eq 'port' ) {
          if ( exists( $item_ref->{'node_uuid'} ) ) {
            push( @{ $arch_item{'parents'} }, $item_ref->{'node_uuid'} );
          }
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
            $clean_item{$key} = join( ", ", map { defined($_) ? $_ : '' } @{$value} );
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

  # delete( $data{'PERF'}{'memory'} );
  # delete( $data{'PERF'}{'cache'} );
}

sub transform_perf_data {
  for my $subsystem (qw (node pool drive filesystem filesystemset threshold port)) {
    foreach my $uuid ( keys %{ $data{'CONF'}{$subsystem} } ) {
      my $id_data = get_id_from_uuid($uuid);
      my $entit   = $id_data->{'id'};
      foreach my $sensor ( @{ $list{$subsystem}{sensor} } ) {
        foreach my $metric_name ( keys %{ $list{$subsystem}{metrics} } ) {
          my $metric = \%{ $list{$subsystem}{metrics}{$metric_name} };
          if ( exists $metric->{api} && exists $raw_perf_data{$sensor}{ $metric->{api} }{$entit} ) {
            $data{'PERF'}{$subsystem}{$uuid}{$act_time}{ $metric->{name} } = ( defined $raw_perf_data{$sensor}{ $metric->{api} }{$entit} ) ? $raw_perf_data{$sensor}{ $metric->{api} }{$entit} : undef;
            if ( defined( $data{'PERF'}{$subsystem}{$uuid}{$act_time}{ $metric->{name} } ) ) {
              if ( defined( $metric->{'unit'} ) and $metric->{'unit'} eq 'kb' ) {
                $data{'PERF'}{$subsystem}{$uuid}{$act_time}{ $metric->{name} } *= 1024;
              }
              elsif ( defined( $metric->{'unit'} ) and $metric->{'unit'} eq 'percent' ) {
                $data{'PERF'}{$subsystem}{$uuid}{$act_time}{ $metric->{name} } *= 100;
              }
            }
          }
          else {
            next;
          }    ## metric is not obtained from API
        }
      }
    }
  }

}

sub aggregate_perf_data_node {

  for my $uuid ( keys( %{ $data{'PERF'}{'node'} } ) ) {
    my $node = $data{'PERF'}{'node'}{$uuid}{$act_time};
    ## mem_used
    $node->{memory_used} = ( defined $node->{memory_total} && defined $node->{memory_free} ) ? $node->{memory_total} - $node->{memory_free} : "";

    ## mem_swapused
    $node->{swap_used} = ( defined $node->{swap_total} && defined $node->{swap_free} ) ? $node->{swap_total} - $node->{swap_free} : "";

    ## mem
    if ( defined $node->{memory_used} && defined $node->{memory_total} ) {
      $node->{memory_used_percent} = $node->{memory_used} / ( $node->{memory_total} / 100 );
    }
    else {
      $node->{memory_used_percent} = "";
    }

    ## cpu_used
    if ( defined $node->{cpu_hiq} && defined $node->{cpu_iowait} && defined $node->{cpu_nice} && defined $node->{cpu_siq} && defined $node->{cpu_steal} && defined $node->{cpu_system} && defined $node->{cpu_user} ) {
      $node->{cpu_used} = $node->{cpu_hiq} + $node->{cpu_iowait} + $node->{cpu_nice} + $node->{cpu_siq} + $node->{cpu_steal} + $node->{cpu_system} + $node->{cpu_user};
    }
    else {
      $node->{cpu_used} = "";
    }

    ## port_data_rate
    $node->{network_rate} = ( defined $node->{network_tx} && defined $node->{network_rx} ) ? $node->{network_tx} + $node->{network_rx} : "";

    ## packet_rate
    $node->{packet_rate} = ( defined $node->{write_packet} && defined $node->{read_packet} ) ? $node->{write_packet} + $node->{read_packet} : "";

    ## data_rate
    $node->{data_rate} = ( defined $node->{write} && defined $node->{read} ) ? $node->{write} + $node->{read} : "";

    ## io_rate
    $node->{io_rate} = ( defined $node->{write_io} && defined $node->{read_io} ) ? $node->{write_io} + $node->{read_io} : "";

    ## disk_data_rate
    $node->{disk_data_rate} = ( defined $node->{disk_write} && defined $node->{disk_read} ) ? $node->{disk_write} + $node->{disk_read} : "";

    ## disk_io_rate
    $node->{disk_io_rate} = ( defined $node->{disk_write_io} && defined $node->{disk_read_io} ) ? $node->{disk_write_io} + $node->{disk_read_io} : "";

    ## disk_resp_t_r
    if ( defined $node->{wait_read} && defined $node->{disk_read_io} ) {
      if ( $node->{disk_read_io} ) {
        $node->{resp_t_r} = $node->{wait_read} / $node->{disk_read_io};
      }
      else {
        $node->{resp_t_r} = 0;
      }
    }
    else {
      $node->{resp_t_r} = "";
    }

    ## disk_resp_t_w
    if ( defined $node->{wait_write} && defined $node->{disk_write_io} ) {
      if ( $node->{disk_write_io} ) {
        $node->{resp_t_w} = $node->{wait_write} / $node->{disk_write_io};
      }
      else {
        $node->{resp_t_w} = 0;
      }
    }
    else {
      $node->{resp_t_w} = "";
    }

    ## disk_resp_t - total disk wait over total disk ops, not a sum of the two rates
    if ( defined $node->{wait_read} && defined $node->{wait_write} && defined $node->{disk_read_io} && defined $node->{disk_write_io} ) {
      my $io_sum = $node->{disk_read_io} + $node->{disk_write_io};
      if ($io_sum) {
        $node->{resp_t} = ( $node->{wait_read} + $node->{wait_write} ) / $io_sum;
      }
      else {
        $node->{resp_t} = 0;
      }
    }
    else {
      $node->{resp_t} = "";
    }

    ## nsd_data_rate
    $node->{nsd_data_rate} = ( defined $node->{nsd_write} && defined $node->{nsd_read} ) ? $node->{nsd_write} + $node->{nsd_read} : "";

    ## nsd_io_rate
    $node->{nsd_io_rate} = ( defined $node->{nsd_write_io} && defined $node->{nsd_read_io} ) ? $node->{nsd_write_io} + $node->{nsd_read_io} : "";

    ## nsd_resp_t_r
    if ( defined $node->{nsd_wait_read} && defined $node->{nsd_read_io} ) {
      if ( $node->{nsd_read_io} ) {
        $node->{nsd_resp_t_r} = $node->{nsd_wait_read} / $node->{nsd_read_io};
      }
      else {
        $node->{nsd_resp_t_r} = 0;
      }
    }
    else {
      $node->{nsd_resp_t_r} = "";
    }

    ## nsd_resp_t_w
    if ( defined $node->{nsd_wait_write} && defined $node->{nsd_write_io} ) {
      if ( $node->{nsd_write_io} ) {
        $node->{nsd_resp_t_w} = $node->{nsd_wait_write} / $node->{nsd_write_io};
      }
      else {
        $node->{nsd_resp_t_w} = 0;
      }
    }
    else {
      $node->{nsd_resp_t_w} = "";
    }

    ## fs_data_rate
    $node->{fs_data_rate} = ( defined $node->{fs_write} && defined $node->{fs_read} ) ? $node->{fs_write} + $node->{fs_read} : "";

    ## fs_io_rate
    $node->{fs_io_rate} = ( defined $node->{fs_write_io} && defined $node->{fs_read_io} ) ? $node->{fs_write_io} + $node->{fs_read_io} : "";

    ## fs_disk_data_rate
    $node->{fs_disk_data_rate} = ( defined $node->{fs_disk_write} && defined $node->{fs_disk_read} ) ? $node->{fs_disk_write} + $node->{fs_disk_read} : "";

    ## fs_disk_io_rate
    $node->{fs_disk_io_rate} = ( defined $node->{fs_disk_write_io} && defined $node->{fs_disk_read_io} ) ? $node->{fs_disk_write_io} + $node->{fs_disk_read_io} : "";

    ## fs_disk_resp_t_r
    if ( defined $node->{fs_disk_wait_read} && defined $node->{fs_disk_read_io} ) {
      if ( $node->{fs_disk_read_io} ) {
        $node->{fs_disk_resp_t_r} = $node->{fs_disk_wait_read} / $node->{fs_disk_read_io};
      }
      else {
        $node->{fs_disk_resp_t_r} = 0;
      }
    }
    else {
      $node->{fs_disk_resp_t_r} = "";
    }

    ## fs_disk_resp_t_w
    if ( defined $node->{fs_disk_wait_write} && defined $node->{fs_disk_write_io} ) {
      if ( $node->{fs_disk_write_io} ) {
        $node->{fs_disk_resp_t_w} = $node->{fs_disk_wait_write} / $node->{fs_disk_write_io};
      }
      else {
        $node->{fs_disk_resp_t_w} = 0;
      }
    }
    else {
      $node->{fs_disk_resp_t_w} = "";
    }
  }
}

sub aggregate_perf_data_pool_drive {
  for my $type (qw(drive pool)) {
    for my $uuid ( keys( %{ $data{'PERF'}{$type} } ) ) {
      my $item_perf_data = $data{'PERF'}{$type}{$uuid}{$act_time};

      ## data_rate
      $item_perf_data->{data_rate} = ( defined $item_perf_data->{write} && defined $item_perf_data->{read} ) ? $item_perf_data->{write} + $item_perf_data->{read} : "";

      ## io_rate
      $item_perf_data->{io_rate} = ( defined $item_perf_data->{write_io} && defined $item_perf_data->{read_io} ) ? $item_perf_data->{write_io} + $item_perf_data->{read_io} : "";

      ## resp_t_r
      if ( defined $item_perf_data->{wait_read} && defined $item_perf_data->{read_io} ) {
        if ( $item_perf_data->{read_io} ) {
          $item_perf_data->{resp_t_r} = $item_perf_data->{wait_read} / $item_perf_data->{read_io};
        }
        else { $item_perf_data->{resp_t_r} = 0; }
      }
      else { $item_perf_data->{resp_t_r} = ""; }

      ## resp_t_w
      if ( defined $item_perf_data->{wait_write} && defined $item_perf_data->{write_io} ) {
        if ( $item_perf_data->{write_io} ) {
          $item_perf_data->{resp_t_w} = $item_perf_data->{wait_write} / $item_perf_data->{write_io};
        }
        else {
          $item_perf_data->{resp_t_w} = 0;
        }
      }
      else {
        $item_perf_data->{resp_t_w} = "";
      }
      ## used
      $item_perf_data->{capacity_used} = ( defined $item_perf_data->{capacity_free} && defined $item_perf_data->{capacity_total} ) ? $item_perf_data->{capacity_total} - $item_perf_data->{capacity_free} : undef;
      if ( $item_perf_data->{'capacity_total'} ) {
        $item_perf_data->{'capacity_used_percent'} = ( $item_perf_data->{'capacity_used'} / $item_perf_data->{'capacity_total'} ) * 100;
      }

      if ( $type eq 'pool' ) {

        ## used meta
        $item_perf_data->{metadata_capacity_used} = ( defined $item_perf_data->{metadata_capacity_free} && defined $item_perf_data->{metadata_capacity_total} ) ? $item_perf_data->{metadata_capacity_total} - $item_perf_data->{metadata_capacity_free} : "";
      }

      ## resp_t - total wait over total ops; dividing the sum of the two per-op
      ## latencies by the op count gives a number that falls as load rises
      if ( defined $item_perf_data->{wait_read} && defined $item_perf_data->{wait_write} && defined $item_perf_data->{read_io} && defined $item_perf_data->{write_io} ) {
        my $io_sum = $item_perf_data->{read_io} + $item_perf_data->{write_io};

        if ( $io_sum != 0 ) {
          $item_perf_data->{resp_t} = ( $item_perf_data->{wait_read} + $item_perf_data->{wait_write} ) / $io_sum;
        }
        else {
          $item_perf_data->{resp_t} = 0;
        }
      }
      else {
        $item_perf_data->{resp_t} = "";
      }

      if ( $type eq 'drive' ) {    ### aggregate pool metrics
        my $pool_uuid = $data{'CONF'}{'drive'}{$uuid}{'pool_uuid'};
        if ( !defined( $data{'PERF'}{'pool'}{$pool_uuid}{$act_time} ) ) {
          $data{'PERF'}{'pool'}{$pool_uuid}{$act_time} = {};
        }
        my $pool_perf = $data{'PERF'}{'pool'}{$pool_uuid}{$act_time};
        foreach my $metric ( keys %{$item_perf_data} ) {
          ## resp_* is skipped on purpose: wait_* and *_io are summed here, and the
          ## pool pass of this same loop derives the pool latency from those sums,
          ## which weights every drive by its own op count
          next if $metric =~ m/capacity/ or $metric =~ m/resp/;
          if ( Xormon::isdigit( $item_perf_data->{$metric} ) ) {
            $pool_perf->{$metric} += $item_perf_data->{$metric};
          }
        }
      }

    }
  }
}

sub aggregate_perf_data_port {
  for my $uuid ( keys( %{ $data{'PERF'}{'port'} } ) ) {
    my $item_perf_data = $data{'PERF'}{'port'}{$uuid}{$act_time};

    ## data_rate
    $item_perf_data->{data_rate} = ( defined $item_perf_data->{write} && defined $item_perf_data->{read} ) ? $item_perf_data->{write} + $item_perf_data->{read} : "";

    ## packet_rate
    $item_perf_data->{packet_rate} = ( defined $item_perf_data->{write_packet} && defined $item_perf_data->{read_packet} ) ? $item_perf_data->{write_packet} + $item_perf_data->{read_packet} : "";

    ## error_rate
    $item_perf_data->{error_rate} = ( defined $item_perf_data->{write_error} && defined $item_perf_data->{read_error} ) ? $item_perf_data->{write_error} + $item_perf_data->{read_error} : "";

    ## drop_rate
    $item_perf_data->{drop_rate} = ( defined $item_perf_data->{write_drop} && defined $item_perf_data->{read_drop} ) ? $item_perf_data->{write_drop} + $item_perf_data->{read_drop} : "";
  }
}

sub aggregate_perf_data_fs {
  for my $uuid ( keys( %{ $data{'CONF'}{'filesystem'} } ) ) {

    my $item_perf_data = $data{'PERF'}{'filesystem'}{$uuid}{$act_time};

    ## used meta
    $item_perf_data->{metadata_capacity_used} = ( defined $item_perf_data->{metadata_capacity_free} && defined $item_perf_data->{metadata_capacity_total} ) ? $item_perf_data->{metadata_capacity_total} - $item_perf_data->{metadata_capacity_free} : "";

    ## used
    $item_perf_data->{capacity_used} = ( defined $item_perf_data->{capacity_free} && defined $item_perf_data->{capacity_total} ) ? $item_perf_data->{capacity_total} - $item_perf_data->{capacity_free} : "";

    ## used percent
    if ( $item_perf_data->{'capacity_total'} ) {
      $item_perf_data->{'capacity_used_percent'} = ( $item_perf_data->{'capacity_used'} / $item_perf_data->{'capacity_total'} ) * 100;
    }

    ## data_rate
    $item_perf_data->{data_rate} = ( defined $item_perf_data->{write} && defined $item_perf_data->{read} ) ? $item_perf_data->{write} + $item_perf_data->{read} : "";

    ## io_rate
    $item_perf_data->{io_rate} = ( defined $item_perf_data->{write_io} && defined $item_perf_data->{read_io} ) ? $item_perf_data->{write_io} + $item_perf_data->{read_io} : "";

    ## disk_data_rate
    $item_perf_data->{disk_data_rate} = ( defined $item_perf_data->{disk_write} && defined $item_perf_data->{disk_read} ) ? $item_perf_data->{disk_write} + $item_perf_data->{disk_read} : "";

    ## disk_io_rate
    $item_perf_data->{disk_io_rate} = ( defined $item_perf_data->{disk_write_io} && defined $item_perf_data->{disk_read_io} ) ? $item_perf_data->{disk_write_io} + $item_perf_data->{disk_read_io} : "";

    ## disk_resp_t_r
    if ( defined $item_perf_data->{wait_read} && defined $item_perf_data->{disk_read_io} ) {
      if ( $item_perf_data->{disk_read_io} ) {
        $item_perf_data->{disk_resp_t_r} = $item_perf_data->{wait_read} / $item_perf_data->{disk_read_io};
      }
      else { $item_perf_data->{disk_resp_t_r} = 0; }
    }
    else { $item_perf_data->{disk_resp_t_r} = ""; }

    ## disk_resp_t_w
    if ( defined $item_perf_data->{wait_write} && defined $item_perf_data->{disk_write_io} ) {
      if ( $item_perf_data->{disk_write_io} ) {
        $item_perf_data->{disk_resp_t_w} = $item_perf_data->{wait_write} / $item_perf_data->{disk_write_io};
      }
      else { $item_perf_data->{disk_resp_t_w} = 0; }
    }
    else { $item_perf_data->{disk_resp_t_w} = ""; }
  }
}

sub aggregate_perf_data_device {
  my $cluster_uuid = get_UUID( CLUSTER_UUID_SEED, $cfg->{'hostcfg_id'} );
  my $device_uuid = $cfg->{'hostcfg_id'};

  ## Latency is not additive and averaging the per-node rates would weight an idle
  ## node the same as a busy one, so the raw NSD wait totals are accumulated here
  ## and divided by the summed op counts once every node has been seen.
  my %nsd_wait = ( read => 0, write => 0 );

  for my $uuid_node ( keys( %{ $data{'PERF'}{'node'} } ) ) {
    my $node = $data{'PERF'}{'node'}{$uuid_node}{$act_time};
    foreach my $metric ( @{ $list{'cluster'}{names} } ) {
      next if $metric =~ m/resp/;    ## derived below from the summed waits
      if ( defined( $node->{$metric} ) and Xormon::isdigit( $node->{$metric} ) ) {
        $data{'PERF'}{'cluster'}{$cluster_uuid}{$act_time}{$metric} += $node->{$metric};
        $data{'PERF'}{'device'}{$device_uuid}{$act_time}{$metric} += $node->{$metric};
      }
    }
    $nsd_wait{'read'}  += $node->{'nsd_wait_read'}  if defined( $node->{'nsd_wait_read'} )  and Xormon::isdigit( $node->{'nsd_wait_read'} );
    $nsd_wait{'write'} += $node->{'nsd_wait_write'} if defined( $node->{'nsd_wait_write'} ) and Xormon::isdigit( $node->{'nsd_wait_write'} );
  }

  for my $target ( [ 'cluster', $cluster_uuid ], [ 'device', $device_uuid ] ) {
    my ( $subsystem, $target_uuid ) = @{$target};
    my $perf = $data{'PERF'}{$subsystem}{$target_uuid}{$act_time};
    next if !defined($perf);

    $perf->{'nsd_resp_t_r'} = $perf->{'nsd_read_io'}  ? $nsd_wait{'read'} / $perf->{'nsd_read_io'}   : 0;
    $perf->{'nsd_resp_t_w'} = $perf->{'nsd_write_io'} ? $nsd_wait{'write'} / $perf->{'nsd_write_io'} : 0;
  }

  my $uuid = $cfg->{'hostcfg_id'};
  for my $uuid_pool ( keys( %{ $data{'PERF'}{'pool'} } ) ) {
    my $pool = $data{'PERF'}{'pool'}{$uuid_pool}{$act_time};

    $data{'PERF'}{'device'}{$uuid}{$act_time}{'capacity_free'}  += $pool->{'capacity_free'}  // 0;
    $data{'PERF'}{'device'}{$uuid}{$act_time}{'capacity_used'}  += $pool->{'capacity_used'}  // 0;
    $data{'PERF'}{'device'}{$uuid}{$act_time}{'capacity_total'} += $pool->{'capacity_total'} // 0;
  }
  if ( $data{'PERF'}{'device'}{$uuid}{$act_time}{'capacity_total'} ) {
    $data{'PERF'}{'device'}{$uuid}{$act_time}{'capacity_used_percent'} = ( $data{'PERF'}{'device'}{$uuid}{$act_time}{'capacity_used'} / $data{'PERF'}{'device'}{$uuid}{$act_time}{'capacity_total'} ) * 100;
  }
}

sub list {
  %metrics = (
    Memory => [
      qw(
        mem_active
        mem_buffers
        mem_cached
        mem_available
        mem_memfree
        mem_memtotal
        mem_swapfree
        mem_swaptotal
      )
    ],
    CPU => [
      qw(
        cpu_contexts
        cpu_interrupts
        cpu_hiq
        cpu_idle
        cpu_iowait
        cpu_nice
        cpu_siq
        cpu_steal
        cpu_system
        cpu_user
      )
    ],
    Network => [
      qw(
        netdev_bytes_r
        netdev_bytes_s
        netdev_drops_r
        netdev_drops_s
        netdev_errors_r
        netdev_errors_s
        netdev_packets_r
        netdev_packets_s
      )
    ],
    Load => [
      qw(
        jobs
        load1
        load5
      )
    ],
    GPFSNode => [
      qw(
        gpfs_ns_bytes_read
        gpfs_ns_bytes_written
        gpfs_ns_read_ops
        gpfs_ns_write_ops
        gpfs_ns_tot_disk_wait_rd
        gpfs_ns_tot_disk_wait_wr
      )
    ],
    GPFSNSDDisk => [
      qw(
        gpfs_nsdds_bytes_read
        gpfs_nsdds_bytes_written
        gpfs_nsdds_read_ops
        gpfs_nsdds_write_ops
        gpfs_nsdds_tot_disk_wait_rd
        gpfs_nsdds_tot_disk_wait_wr
      )
    ],
    GPFSWaiters => [
      qw(
        gpfs_wt_count_all
        gpfs_wt_count_delay
        gpfs_wt_count_local_io
        gpfs_wt_count_network_io
        gpfs_wt_count_syscall
        gpfs_wt_count_thcond
        gpfs_wt_count_thmutex
      )
    ],
    GPFSFilesystemAPI => [
      qw(
        gpfs_fis_bytes_read
        gpfs_fis_bytes_written
        gpfs_fis_read_calls
        gpfs_fis_write_calls
      )
    ],
    GPFSRPCS => [
      qw(
        gpfs_rpcs_chn_av
        gpfs_rpcs_lat_tcp_av
        gpfs_rpcs_rcv_tcp_av
        gpfs_rpcs_snd_tcp_av

      )
    ],
    GPFSNodeAPI => [
      qw(
        gpfs_is_bytes_read
        gpfs_is_bytes_written
        gpfs_is_inodes_written
        gpfs_is_read_calls
        gpfs_is_write_calls
      )
    ],
    GPFSFilesystem => [
      qw(
        gpfs_fs_bytes_read
        gpfs_fs_bytes_written
        gpfs_fs_read_ops
        gpfs_fs_write_ops
        gpfs_fs_tot_disk_wait_rd
        gpfs_fs_tot_disk_wait_wr
      )
    ],
    GPFSFileset => [
      qw(
        gpfs_fset_allocInodes
        gpfs_fset_freeInodes
        gpfs_fset_maxInodes
      )
    ],
    GPFSPool => [
      qw(
        gpfs_pool_free_dataKB
        gpfs_pool_free_metaKB
        gpfs_pool_total_dataKB
        gpfs_pool_total_metaKB
      )
    ],
    GPFSDiskCap => [
      qw(
        gpfs_disk_free_fullkb
        gpfs_disk_disksize
      )
    ]
  );

  %list = (
    cluster => {
      ## the only names list that is read: aggregate_perf_data_device walks it to
      ## roll the node metrics up into cluster and device
      names   => [qw( network_rx network_tx network_rate read_io write_io io_rate read write data_rate read_io write_io io_rate fs_read fs_write fs_data_rate fs_read_io fs_write_io fs_io_rate nsd_read nsd_write nsd_data_rate nsd_read_io nsd_write_io nsd_io_rate nsd_resp_t_r nsd_resp_t_w )],
      sensor  => [],
      metrics => {
        network_rx   => { name => 'network_rx',   unit => '', round => 2 },
        network_tx   => { name => 'network_tx',   unit => '', round => 2 },
        network_rate => { name => 'network_rate', unit => '', round => 2 },

        read      => { name => 'read',      api  => 'gpfs_is_bytes_read',    unit => '', round => 2 },
        write     => { name => 'write',     api  => 'gpfs_is_bytes_written', unit => '', round => 2 },
        data_rate => { name => 'data_rate', unit => '',                    round => 2 },
        read_io   => { name => 'read_io',   api  => 'gpfs_is_read_calls',  unit  => '', round => 0 },
        write_io  => { name => 'write_io',  api  => 'gpfs_is_write_calls', unit  => '', round => 0 },
        io_rate   => { name => 'io_rate',   unit => '',                    round => 0 },

        nsd_read      => { name => 'nsd_read',      unit  => '', round => 2 },
        nsd_write     => { name => 'nsd_write',     unit  => '', round => 2 },
        nsd_data_rate => { name => 'nsd_data_rate', unit  => '', round => 2 },
        nsd_read_io   => { name => 'nsd_read_io',   round => 0 },
        nsd_write_io  => { name => 'nsd_write_io',  round => 0 },
        nsd_io_rate   => { name => 'nsd_io_rate',   unit  => '', round => 0 },
        nsd_resp_t_r  => { name => 'nsd_resp_t_r',  unit  => '', round => 2 },
        nsd_resp_t_w  => { name => 'nsd_resp_t_w',  unit  => '', round => 2 },

        fs_read      => { name => 'fs_read',      unit  => '', round => 0 },
        fs_write     => { name => 'fs_write',     unit  => '', round => 0 },
        fs_data_rate => { name => 'fs_data_rate', unit  => '', round => 0 },
        fs_read_io   => { name => 'fs_read_io',   round => 0 },
        fs_write_io  => { name => 'fs_write_io',  round => 0 },
        fs_io_rate   => { name => 'fs_io_rate',   unit  => '', round => 0 }
      }
    },
    node => {
      sensor  => [qw( Memory CPU Network Load GPFSNode GPFSNSDDisk GPFSWaiters GPFSFilesystemAPI GPFSRPCS GPFSNodeAPI GPFSFilesystem )],
      metrics => {
        mem_active     => { name => 'memory_active',       api  => 'mem_active',     unit  => 'kb', round => 2 },
        mem_buffers    => { name => 'memory_buffer',       api  => 'mem_buffers',    unit  => 'kb', round => 2 },
        mem_cached     => { name => 'memory_cached',       api  => 'mem_cached',     unit  => 'kb', round => 2 },
        mem_available  => { name => 'memory_available',    api  => 'mem_available',  unit  => 'kb', round => 2 },
        mem_free       => { name => 'memory_free',         api  => 'mem_memfree',    unit  => 'kb', round => 2 },
        mem_used       => { name => 'memory_used',         unit => 'kb',             round => 2 },
        mem_total      => { name => 'memory_total',        api  => 'mem_memtotal',   unit  => 'kb', round => 2 },
        mem            => { name => 'memory_used_percent', unit => '',               round => 2 },
        mem_swapfree   => { name => 'swap_free',           api  => 'mem_swapfree',   unit  => 'kb', round => 2 },
        mem_swapused   => { name => 'swap_used',           unit => 'GB',             round => 2 },
        mem_swaptotal  => { name => 'swap_total',          api  => 'mem_swaptotal',  unit  => 'kb',      round => 2 },
        cpu_contexts   => { name => 'cpu_contexts',        api  => 'cpu_contexts',   unit  => '',        round => 0 },
        cpu_interrupts => { name => 'cpu_interrupts',      api  => 'cpu_interrupts', unit  => '',        round => 0 },
        cpu_hiq        => { name => 'cpu_hiq',             api  => 'cpu_hiq',        unit  => ''       , round => 0 },
        cpu_idle       => { name => 'cpu_idle',            api  => 'cpu_idle',       unit  => ''       , round => 0 },
        cpu_iowait     => { name => 'cpu_iowait',          api  => 'cpu_iowait',     unit  => ''       , round => 0 },
        cpu_nice       => { name => 'cpu_nice',            api  => 'cpu_nice',       unit  => ''       , round => 0 },
        cpu_siq        => { name => 'cpu_siq',             api  => 'cpu_siq',        unit  => ''       , round => 0 },
        cpu_steal      => { name => 'cpu_steal',           api  => 'cpu_steal',      unit  => ''       , round => 0 },
        cpu_system     => { name => 'cpu_system',          api  => 'cpu_system',     unit  => ''       , round => 0 },
        cpu_user       => { name => 'cpu_user',            api  => 'cpu_user',       unit  => ''       , round => 0 },
        cpu_used       => { name => 'cpu_used',            unit => ''       ,        round => 0 },
        jobs           => { name => 'jobs',                api  => 'jobs',           unit  => '', round => 0 },
        load_1m        => { name => 'cpu_load_1m',         api  => 'load1',          unit  => '', round => 2 },
        load_5m        => { name => 'cpu_load_5m',         api  => 'load5',          unit  => '', round => 2 },

        ## netdev_bytes_r is what the node received, _s what it sent - tx must be the
        ## sent one. STOR2RRD called this pair port_write / port_read, the rename to
        ## tx / rx inverted the meaning; see migration GpfsNetworkDirection.
        network_tx   => { name => 'network_tx',   api  => 'netdev_bytes_s', unit => '', round => 2 },
        network_rx   => { name => 'network_rx',   api  => 'netdev_bytes_r', unit => '', round => 2 },
        network_rate => { name => 'network_rate', unit => 'kB',               round => 2 },
        write_drop   => { name => 'write_drop',   api  => 'netdev_drops_r',   unit  => '', round => 0 },
        read_drop    => { name => 'read_drop',    api  => 'netdev_drops_s',   unit  => '', round => 0 },
        write_error  => { name => 'write_error',  api  => 'netdev_errors_r',  unit  => '', round => 0 },
        read_error   => { name => 'read_error',   api  => 'netdev_errors_s',  unit  => '', round => 0 },
        write_packet => { name => 'write_packet', api  => 'netdev_packets_r', unit  => '', round => 0 },
        read_packet  => { name => 'read_packet',  api  => 'netdev_packets_s', unit  => '', round => 0 },
        packet_rate  => { name => 'packet_rate',  unit => '',                 round => 0 },

        disk_read      => { name => 'disk_read',      api  => 'gpfs_ns_bytes_read',    unit => '', round => 2 },
        disk_write     => { name => 'disk_write',     api  => 'gpfs_ns_bytes_written', unit => '', round => 2 },
        disk_data_rate => { name => 'disk_data_rate', unit => 'kB',                       round => 2 },
        disk_read_io   => { name => 'disk_read_io',   api  => 'gpfs_ns_read_ops',         unit  => '', round => 0 },
        disk_write_io  => { name => 'disk_write_io',  api  => 'gpfs_ns_write_ops',        unit  => '', round => 0 },
        disk_io_rate   => { name => 'disk_io_rate',   unit => '',                         round => 0 },
        wait_read      => { name => 'wait_read',      api  => 'gpfs_ns_tot_disk_wait_rd', unit  => '', round => 0 },
        wait_write     => { name => 'wait_write',     api  => 'gpfs_ns_tot_disk_wait_wr', unit  => '', round => 0 },
        resp_t_r       => { name => 'resp_t_r',       unit => '',                         round => 2 },
        resp_t_w       => { name => 'resp_t_w',       unit => '',                         round => 2 },
        resp_t         => { name => 'resp_t',         unit => '',                         round => 2 },

        waiter_all      => { name => 'waiter_all',      api => 'gpfs_wt_count_all',        unit => '', round => 0 },
        waiter_delay    => { name => 'waiter_delay',    api => 'gpfs_wt_count_delay',      unit => '', round => 0 },
        waiter_local_io => { name => 'waiter_local_io', api => 'gpfs_wt_count_local_io',   unit => '', round => 0 },
        waiter_net_io   => { name => 'waiter_net_io',   api => 'gpfs_wt_count_network_io', unit => '', round => 0 },
        waiter_syscall  => { name => 'waiter_syscall',  api => 'gpfs_wt_count_syscall',    unit => '', round => 0 },
        waiter_thcond   => { name => 'waiter_thcond',   api => 'gpfs_wt_count_thcond',     unit => '', round => 0 },
        waiter_thmutex  => { name => 'waiter_thmutex',  api => 'gpfs_wt_count_thmutex',    unit => '', round => 0 },

        fs_read      => { name => 'fs_read',      api  => 'gpfs_fis_bytes_read',    unit => '', round => 0 },
        fs_write     => { name => 'fs_write',     api  => 'gpfs_fis_bytes_written', unit => '', round => 0 },
        fs_data_rate => { name => 'fs_data_rate', unit => '',                     round => 0 },
        fs_read_io   => { name => 'fs_read_io',   api  => 'gpfs_fis_read_calls',  unit  => '', round => 0 },
        fs_write_io  => { name => 'fs_write_io',  api  => 'gpfs_fis_write_calls', unit  => '', round => 0 },
        fs_io_rate   => { name => 'fs_io_rate',   unit => '',                     round => 0 },

        rpc_wait_t     => { name => 'rpc_wait_t',     api => 'gpfs_rpcs_chn_av',     unit => '', round => 0 },
        rpc_resp_tcp   => { name => 'rpc_resp_tcp',   api => 'gpfs_rpcs_lat_tcp_av', unit => '', round => 0 },
        rpc_recive_tcp => { name => 'rpc_recive_tcp', api => 'gpfs_rpcs_rcv_tcp_av', unit => '', round => 0 },
        rpc_send_tcp   => { name => 'rpc_send_tcp',   api => 'gpfs_rpcs_snd_tcp_av', unit => '', round => 0 },

        read         => { name => 'read',         api  => 'gpfs_is_bytes_read',    unit => '', round => 2 },
        write        => { name => 'write',        api  => 'gpfs_is_bytes_written', unit => '', round => 2 },
        data_rate    => { name => 'data_rate',    unit => 'kB',                     round => 2 },
        inodes_write => { name => 'inodes_write', api  => 'gpfs_is_inodes_written', unit  => '', round => 0 },
        read_io      => { name => 'read_io',      api  => 'gpfs_is_read_calls',     unit  => '', round => 0 },
        write_io     => { name => 'write_io',     api  => 'gpfs_is_write_calls',    unit  => '', round => 0 },
        io_rate      => { name => 'io_rate',      unit => '',                       round => 0 },

        fs_disk_read       => { name => 'fs_disk_read',       api  => 'gpfs_fs_bytes_read',    unit => '', round => 2 },
        fs_disk_write      => { name => 'fs_disk_write',      api  => 'gpfs_fs_bytes_written', unit => '', round => 2 },
        fs_disk_data_rate  => { name => 'fs_disk_data_rate',  unit => 'kB',                       round => 2 },
        fs_disk_read_io    => { name => 'fs_disk_read_io',    api  => 'gpfs_fs_read_ops',         unit  => '', round => 0 },
        fs_disk_write_io   => { name => 'fs_disk_write_io',   api  => 'gpfs_fs_write_ops',        unit  => '', round => 0 },
        fs_disk_io_rate    => { name => 'fs_disk_io_rate',    unit => '',                         round => 0 },
        fs_disk_wait_read  => { name => 'fs_disk_wait_read',  api  => 'gpfs_fs_tot_disk_wait_rd', unit  => '', round => 0 },
        fs_disk_wait_write => { name => 'fs_disk_wait_write', api  => 'gpfs_fs_tot_disk_wait_wr', unit  => '', round => 0 },
        fs_disk_resp_t_r   => { name => 'fs_disk_resp_t_r',   unit => 'ms',                       round => 2 },
        fs_disk_resp_t_w   => { name => 'fs_disk_resp_t_w',   unit => 'ms',                       round => 2 },

        nsd_read       => { name => 'nsd_read',       api  => 'gpfs_nsdds_bytes_read',    unit => '', round => 2 },
        nsd_write      => { name => 'nsd_write',      api  => 'gpfs_nsdds_bytes_written', unit => '', round => 2 },
        nsd_data_rate  => { name => 'nsd_data_rate',  unit => '',                            round => 2 },
        nsd_read_io    => { name => 'nsd_read_io',    api  => 'gpfs_nsdds_read_ops',         unit  => '', round => 0 },
        nsd_write_io   => { name => 'nsd_write_io',   api  => 'gpfs_nsdds_write_ops',        unit  => '', round => 0 },
        nsd_io_rate    => { name => 'nsd_io_rate',    unit => '',                            round => 0 },
        nsd_wait_read  => { name => 'nsd_wait_read',  api  => 'gpfs_nsdds_tot_disk_wait_rd', unit  => '', round => 0 },
        nsd_wait_write => { name => 'nsd_wait_write', api  => 'gpfs_nsdds_tot_disk_wait_wr', unit  => '', round => 0 },
        nsd_resp_t_r   => { name => 'nsd_resp_t_r',   unit => '',                            round => 2 },
        nsd_resp_t_w   => { name => 'nsd_resp_t_w',   unit => '',                            round => 2 }
      }
    },
    port => {
      sensor  => [qw( Network )],
      metrics => {
        write        => { name => 'write',        api  => 'netdev_bytes_r', unit => '', round => 2 },
        read         => { name => 'read',         api  => 'netdev_bytes_s', unit => '', round => 2 },
        data_rate    => { name => 'data_rate',    unit => '',                 round => 2 },
        write_drop   => { name => 'write_drop',   api  => 'netdev_drops_r',   unit  => '', round => 0 },
        read_drop    => { name => 'read_drop',    api  => 'netdev_drops_s',   unit  => '', round => 0 },
        write_error  => { name => 'write_error',  api  => 'netdev_errors_r',  unit  => '', round => 0 },
        read_error   => { name => 'read_error',   api  => 'netdev_errors_s',  unit  => '', round => 0 },
        write_packet => { name => 'write_packet', api  => 'netdev_packets_r', unit  => '', round => 0 },
        read_packet  => { name => 'read_packet',  api  => 'netdev_packets_s', unit  => '', round => 0 },
        error_rate   => { name => 'error_rate',   unit => '',                 round => 2 },
        drop_rate    => { name => 'drop_rate',    unit => '',                 round => 0 },
        packet_rate  => { name => 'packet_rate',  unit => '',                 round => 0 }
      }
    },
    filesystem => {
      sensor  => [qw( GPFSFilesystemAPI GPFSFilesystem GPFSFileset GPFSPool )],
      metrics => {
        read                    => { name => 'read',                    api  => 'gpfs_fis_bytes_read',    unit => '', round => 2 },
        write                   => { name => 'write',                   api  => 'gpfs_fis_bytes_written', unit => '', round => 2 },
        data_rate               => { name => 'data_rate',               unit => '',                         round => 2 },
        read_io                 => { name => 'read_io',                 api  => 'gpfs_fis_read_calls',      unit  => '', round => 0 },
        write_io                => { name => 'write_io',                api  => 'gpfs_fis_write_calls',     unit  => '', round => 0 },
        io_rate                 => { name => 'io_rate',                 unit => '',                         round => 0 },
        disk_read               => { name => 'disk_read',               api  => 'gpfs_fs_bytes_read',       unit  => '', round => 2 },
        disk_write              => { name => 'disk_write',              api  => 'gpfs_fs_bytes_written',    unit  => '', round => 2 },
        disk_data_rate          => { name => 'disk_data_rate',          unit => '',                         round => 2 },
        disk_read_io            => { name => 'disk_read_io',            api  => 'gpfs_fs_read_ops',         unit  => '', round => 0 },
        disk_write_io           => { name => 'disk_write_io',           api  => 'gpfs_fs_write_ops',        unit  => '', round => 0 },
        disk_io_rate            => { name => 'disk_io_rate',            unit => '',                         round => 0 },
        wait_write              => { name => 'wait_write',              api  => 'gpfs_fs_tot_disk_wait_wr', unit  => '', round => 0 },
        wait_read               => { name => 'wait_read',               api  => 'gpfs_fs_tot_disk_wait_rd', unit  => '', round => 0 },
        disk_resp_t_r           => { name => 'disk_resp_t_r',           unit => 'ms',                       round => 2 },
        disk_resp_t_w           => { name => 'disk_resp_t_w',           unit => 'ms',                       round => 2 },
        inodes_allocated        => { name => 'inodes_allocated',        api  => 'gpfs_fset_allocInodes',    unit  => '',   round => 0 },
        inodes_free             => { name => 'inodes_free',             api  => 'gpfs_fset_freeInodes',     unit  => '',   round => 0 },
        inodes_max              => { name => 'inodes_max',              api  => 'gpfs_fset_maxInodes',      unit  => '',   round => 0 },
        capacity_free           => { name => 'capacity_free',           api  => 'gpfs_pool_free_dataKB',    unit  => 'kb', round => 3 },
        metadata_capacity_free  => { name => 'metadata_capacity_free',  api  => 'gpfs_pool_free_metaKB',    unit  => 'kb', round => 3 },
        capacity_total          => { name => 'capacity_total',          api  => 'gpfs_pool_total_dataKB',   unit  => 'kb', round => 3 },
        metadata_capacity_total => { name => 'metadata_capacity_total', api  => 'gpfs_pool_total_metaKB',   unit  => 'kb', round => 3 },
        capacity_used           => { name => 'capacity_used',           unit => 'kb',                       round => 3 },
        metadata_capacity_used  => { name => 'metadata_capacity_used',  unit => 'kb',                       round => 3 },
      }
    },
    filesystemset => {
      sensor  => [qw( GPFSFileset )],
      metrics => {
        inodes_allocated => { name => 'inodes_allocated', api => 'gpfs_fset_allocInodes', unit => '', round => 0 },
        inodes_free      => { name => 'inodes_free',      api => 'gpfs_fset_freeInodes',  unit => '', round => 0 },
        inodes_max       => { name => 'inodes_max',       api => 'gpfs_fset_maxInodes',   unit => '', round => 0 }
      }
    },
    pool => {
      sensor  => [qw( GPFSPool )],
      metrics => {
        free       => { name => 'capacity_free',           api  => 'gpfs_pool_free_dataKB',  unit  => 'kb', round => 3 },
        free_meta  => { name => 'metadata_capacity_free',  api  => 'gpfs_pool_free_metaKB',  unit  => 'kb', round => 3 },
        total      => { name => 'capacity_total',          api  => 'gpfs_pool_total_dataKB', unit  => 'kb', round => 3 },
        total_meta => { name => 'metadata_capacity_total', api  => 'gpfs_pool_total_metaKB', unit  => 'kb', round => 3 },
        used       => { name => 'capacity_used',           unit => 'kb',                     round => 3 },
        used_meta  => { name => 'metadata_capacity_used',  unit => 'kb',                     round => 3 },
        read       => { name => 'read',                    unit => '',                       round => 2 },
        write      => { name => 'write',                   unit => '',                       round => 2 },
        data_rate  => { name => 'data_rate',               unit => '',                       round => 2 },
        read_io    => { name => 'read_io',                 unit => '',                       round => 0 },
        write_io   => { name => 'write_io',                unit => '',                       round => 0 },
        io_rate    => { name => 'io_rate',                 unit => '',                       round => 0 },
        wait_read  => { name => 'wait_read',               unit => '',                       round => 0 },
        wait_write => { name => 'wait_write',              unit => '',                       round => 0 },
        resp_t_r   => { name => 'resp_t_r',                unit => '',                       round => 2 },
        resp_t_w   => { name => 'resp_t_w',                unit => '',                       round => 2 },
        resp_t     => { name => 'resp_t',                  unit => '',                       round => 2 }
      }
    },
    drive => {
      sensor  => [qw( GPFSNSDDisk GPFSDiskCap )],
      metrics => {
        capacity_free  => { name => 'capacity_free',  api  => 'gpfs_disk_free_fullkb', unit => 'kb', round => 3 },
        capacity_total => { name => 'capacity_total', api  => 'gpfs_disk_disksize',    unit => 'kb', round => 3 },
        capacity_used  => { name => 'capacity_used',  unit => 'kb',                          round => 3 },
        read           => { name => 'read',           api  => 'gpfs_nsdds_bytes_read',       unit  => '', round => 2 },
        write          => { name => 'write',          api  => 'gpfs_nsdds_bytes_written',    unit  => '', round => 2 },
        data_rate      => { name => 'data_rate',      unit => '',                            round => 2 },
        read_io        => { name => 'read_io',        api  => 'gpfs_nsdds_read_ops',         unit  => '', round => 0 },
        write_io       => { name => 'write_io',       api  => 'gpfs_nsdds_write_ops',        unit  => '', round => 0 },
        io_rate        => { name => 'io_rate',        unit => '',                            round => 0 },
        wait_read      => { name => 'wait_read',      api  => 'gpfs_nsdds_tot_disk_wait_rd', unit  => '', round => 0 },
        wait_write     => { name => 'wait_write',     api  => 'gpfs_nsdds_tot_disk_wait_wr', unit  => '', round => 0 },
        resp_t         => { name => 'resp_t',         unit => '',                            round => 2 },
        resp_t_r       => { name => 'resp_t_r',       unit => '',                            round => 2 },
        resp_t_w       => { name => 'resp_t_w',       unit => '',                            round => 2 }
      }
    },
    threshold => {
      sensor  => [qw( GPFSWaiters )],
      metrics => {
        waiter_all      => { name => 'waiter_all',      api => 'gpfs_wt_count_all ',        unit => '', round => 0 },
        waiter_delay    => { name => 'waiter_delay',    api => 'gpfs_wt_count_delay ',      unit => '', round => 0 },
        waiter_local_io => { name => 'waiter_local_io', api => 'gpfs_wt_count_local_io ',   unit => '', round => 0 },
        waiter_net_io   => { name => 'waiter_net_io',   api => 'gpfs_wt_count_network_io ', unit => '', round => 0 },
        waiter_syscall  => { name => 'waiter_syscall',  api => 'gpfs_wt_count_syscall ',    unit => '', round => 0 },
        waiter_thcond   => { name => 'waiter_thcond',   api => 'gpfs_wt_count_thcond ',     unit => '', round => 0 },
        waiter_thmutex  => { name => 'waiter_thmutex',  api => 'gpfs_wt_count_thmutex ',    unit => '', round => 0 }
      }
    }
  );
}

1;
