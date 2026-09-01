package Netbackup;

use strict;
use warnings;

use FindBin;
use lib "$FindBin::Bin/";    # use lib in this folder
use lib "../../../perl-modules";

use Data::Dumper;
use File::Basename qw(dirname);
use Xormon qw(VrDump);
use XormonLogger;            # for this microservice
use Api;

use Test;
use JSON::PP qw(encode_json);
use Time::Piece;
use POSIX qw(strftime);
use Socket;

# use constant 'DEBUG_CMD' => 0; # use constant 'DEBUG' => 1; # use constant 'DEBUG_SAVE_JSON_DATA' => 0; # use constant 'PERF_COUNT' => 1; # use constant 'PERF_timeout' => 300; #  use constant 'PERF_SAMPLE_RATE' => 300; # use constant 'DATA_LOADING_CONFIGURATION_FILENAME' => './data_loading_configuration.json'; # use constant 'ONLY_CONFIGURED_METRICS' => 0;
use Time::Local;
use Time::Zone;
use POSIX qw(tzset);
use Date::Parse;

# LTO load/unload-cycle budget per the LTO5–LTO9 specification. Used as a
# fallback when NetBackup doesn't have an operator-set max-mounts limit on
# a tape (maxMounts = 0 in /storage/tape-media).
use constant LTO_LIFETIME_MOUNTS => 20000;

$ENV{'TZ'} = 'Europe/Prague';
tzset();
my $tzoffset = ( tz_local_offset() / 60 / 60 );    # offset is in seconds. convert to hours

BEGIN { our $start_time = time(); }

my $xormon;
my $cfg;
my $last_job_id;
my $service_name;
my $logger;
my $cfg_time = 1;
my %data;
my %uuid_cache;
# barcode → mediaId map; lets job_complete resolve "000530L5" (barcode) in
# fragment mediaDesc back to "000530" (mediaId, our CONF key)
my %tape_barcode_to_id;
my @architecture;
my $api_client;
my $act_time;
my $DEBUG;
my $nbu_version;
my %job_file;
my $tmp_counter = 0;
my %slp_set;

# constructor, initializes the loggeer and the $cmd basic settings
sub init {
  $cfg         = shift;
  $last_job_id = shift;
  if ( !defined($last_job_id) ) {
    $last_job_id = 0;
  }
  $DEBUG  = defined( $cfg->{'debug'} ) ? $cfg->{'debug'} : 0;
  $logger = XormonLogger->new( 'netbackup', $cfg->{'hostcfg_id'}, $cfg->{'hostalias'}, 0, $DEBUG );

  # basic settings of the client cli application
  $api_client = Api->new($DEBUG);
  $api_client->set_logger($logger);
  $api_client->set_servername( $cfg->{'apiHost'} );
  $api_client->set_proto( $cfg->{'proto'} );
  $api_client->set_port( defined( $cfg->{'apiPort'} ) ? $cfg->{'apiPort'} : 1556 );
  if ( $cfg->{'isKey'} ) { $api_client->set_apikey( $cfg->{'apiKey'} ); }
  else {
    $api_client->set_domain_type( $cfg->{'domainType'} );
    $api_client->set_domain_name( $cfg->{'domainName'} );
    $api_client->set_username( $cfg->{'apiUsername'} );
    $api_client->set_password( $cfg->{'apiPassword'} );
  }

  # Always keep the last raw response of every API endpoint on disk so we
  # can ship a real customer dump back without configuration changes. One
  # file per endpoint is overwritten each cron tick (no log rotation needed).
  my $base    = dirname( $ENV{'pm_err_log_path'} ) // '.';
  my $dumpdir = "$base/netbackup/$cfg->{'hostcfg_id'}/api";
  $api_client->set_api_dump_dir($dumpdir);

  $api_client->login();
  return 1;
}

# basic function to collect data from unity storage # performs basic setup and collection of all data # @Param #   @var $xormon XORMON - xormon service #   @var $cfg hash - microservice configuration data #   @var $service_name - string -micro service name #
sub collect {

  # $xormon = shift; # $service_name = shift;
  $act_time = time();

  $logger->info("Starting collect conf information") if ( $DEBUG >= 1 );
  collect_conf_master();
  collect_conf_host_node();
  collect_conf_pools();
  collect_conf_stu();
  collect_conf_policies();
  collect_conf_media_server() if $nbu_version && $nbu_version >= 9;
  collect_conf_tape_pools();
  collect_conf_tape_media();
  collect_conf_tape_drives();
  collect_conf_tape_libraries();
  collect_conf_jobs();
  collect_perf_jobs();
  collect_job_details('day');
  add_capacity_to_perf();
  aggregate_host_pool_from_volume();
  collect_alert();
  agregate_device();
  gen_architecture();
  gen_health_status();
  clean_conf();
  return \%data;
}

sub collect_conf_master {
  my %api_data = %{ $api_client->run("/config/hosts") };
  if ( ref( \%api_data ) eq 'HASH' ) {
    for my $item ( @{ $api_data{'hosts'} } ) {
      my %out;
      $nbu_version = $item->{'nbuVersion'} // '';
      $nbu_version =~ s/^\w+_//g;
      my ( $m_v, $s_v ) = split( /\./, $nbu_version // '' );
      $m_v //= 0;
      $s_v //= 0;
      $nbu_version = "$m_v\.$s_v";
      my $uuid = $item->{'uuid'};
      $out{'id'}                  = $item->{'hostName'};
      $out{'hostname'}             = $item->{'hostName'};
      $out{'master_server'}        = $item->{'masterServer'};
      $out{'servers'}              = $item->{'servers'};
      # NetBackup primary server attributes
      $out{'nbu_version'}          = $item->{'nbuVersion'};
      $out{'nbu_release_version'}  = $item->{'nbuReleaseVersion'};
      $out{'nbu_host_type'}        = $item->{'nbuHostType'};
      $out{'uuid'}                 = $item->{'uuid'};
      $out{'machine_type'}         = $item->{'machineType'};
      $out{'hypervisor_type'}      = $item->{'hypervisorType'};
      $out{'os_type'}              = $item->{'osType'};
      $out{'os_version'}           = $item->{'osVersion'};
      $out{'os_release'}           = $item->{'osReleaseVersion'};
      $out{'cpu_architecture'}     = $item->{'cpuArchitecture'};
      $out{'hw_description'}       = $item->{'hwDescription'};
      $out{'dte_client_mode'}      = $item->{'dteClientMode'};
      $out{'service_user'}         = $item->{'serviceUser'};
      $out{'created_time'}         = $item->{'createdTimeUTC'};
      $out{'last_update_time'}     = $item->{'lastUpdateTimeUTC'};
      $data{"CONF"}{"master"}{$uuid} = \%out;
    }
  }
}

sub collect_conf_jobs {
  my %out;
  my $uuid = get_UUID( 'job', $cfg->{'hostcfg_id'} );
  $out{'id'}                  = 'jobs';
  $out{'name'}                = 'jobs';
  $data{"CONF"}{"job"}{$uuid} = \%out;
}

sub collect_conf_host_node {
  my %api_data = %{ $api_client->run("/storage/storage-servers") };
  if ( ref( \%api_data ) eq 'HASH' ) {
    for my $host ( @{ $api_data{'data'} } ) {
      my %out;
      my %attributes = %{ $host->{'attributes'} };

      $out{'id'}      = get_name_from_path( $host->{'id'} );
      $out{'status'}  = normalize_health_status( $attributes{'storageServerState'} );
      $out{'name'}    = $attributes{'name'};
      $out{'version'} = $attributes{'additionalMediaServersDetails'}[0]{'netbackupVersion'};

      # Extra storage server attributes — features/capabilities, useful in the
      # Configuration tab to answer "does this host support encryption/WORM/AIR?".
      $out{'storage_category'}   = $attributes{'storageCategory'};
      $out{'s_type'}             = $attributes{'sType'};
      $out{'nbu_host_version'}   = $attributes{'nbuHostVersion'};
      $out{'encryption_enabled'} = $attributes{'encryptionEnabled'};
      $out{'kms_enabled'}        = $attributes{'kmsEnabled'};
      $out{'kms_key_group'}      = $attributes{'kmsKeyGroupName'};
      $out{'mvg_enabled'}        = $attributes{'mvgenabled'};
      $out{'is_accelerator'}     = $attributes{'isAcceleratorSupported'};
      $out{'is_air_supported'}   = $attributes{'isAIRSupported'};
      $out{'is_worm_supported'}  = $attributes{'isWormSupported'};
      $out{'is_ushare_supported'} = $attributes{'isUshareSupported'};
      $out{'is_snapshot_supported'} = $attributes{'isSnapshotSupported'};
      $out{'is_kerberos_supported'} = $attributes{'isKerberosSupported'};
      $out{'storage_units'}      = ref( $attributes{'storageUnits'} ) eq 'ARRAY'
                                 ? join( ', ', @{ $attributes{'storageUnits'} } ) : undef;
      $out{'capabilities_count'} = ref( $attributes{'storageServerCapabilities'} ) eq 'ARRAY'
                                 ? scalar @{ $attributes{'storageServerCapabilities'} } : undef;
      $out{'extended_capabilities_count'} = ref( $attributes{'extendedCapabilities'} ) eq 'ARRAY'
                                          ? scalar @{ $attributes{'extendedCapabilities'} } : undef;

      # MSDP storage servers expose deduplication and capacity stats —
      # surface them so admins can monitor dedup ratio and pool fill.
      if ( ref( $attributes{'msdpAttributes'} ) eq 'HASH' ) {
        my $msdp = $attributes{'msdpAttributes'};
        $out{'msdp_storage_path'}     = $msdp->{'storagePath'};
        $out{'msdp_dedup_db_path'}    = $msdp->{'deduplicationDBPath'};
        $out{'msdp_log_path'}         = $msdp->{'spaLogPath'};
        $out{'msdp_log_retention'}    = $msdp->{'spaLogRetention'};
        $out{'msdp_network_iface'}    = $msdp->{'specificNetworkInterface'};
        $out{'msdp_fips_enabled'}     = $msdp->{'fipsEnabled'};
        $out{'msdp_verbose_level'}    = $msdp->{'verboseLevel'};
        $out{'msdp_dedup_ratio'}      = $msdp->{'deduplicationRatioPercentage'};
        $out{'msdp_catalog_size'}     = $msdp->{'catalogLogicalSizeBytes'};
        $out{'msdp_catalog_files'}    = $msdp->{'catalogFilesCount'};
        $out{'msdp_avail_disk'}       = $msdp->{'availDiskspace'};
        $out{'msdp_cloud_cache_total'} = $msdp->{'totalLsuCloudCacheCapacity'};
        $out{'msdp_cloud_cache_max'}  = $msdp->{'maxRequestCloudCacheCapacity'};
        $out{'msdp_replication_target'} = ref( $msdp->{'replicationTarget'} ) eq 'ARRAY'
                                        ? join( ', ', @{ $msdp->{'replicationTarget'} } ) : undef;
        if ( ref( $msdp->{'storagePoolDetails'} ) eq 'HASH' ) {
          my $pd = $msdp->{'storagePoolDetails'};
          $out{'capacity_total'}     = $pd->{'rawSizeBytes'};
          $out{'capacity_used'}      = $pd->{'usedSpaceBytes'};
          $out{'capacity_free'}      = $pd->{'availableSpaceBytes'};
          $out{'capacity_reserved'}  = $pd->{'reservedSpaceBytes'};
        }
      }

      for my $node ( @{ $attributes{'additionalMediaServersDetails'} } ) {
        my %out_node = ();
        my $ip_bin   = gethostbyname( $cfg->{'apiHost'} );
        my $ip       = inet_ntoa($ip_bin);

        %out_node = ( id => $node->{name}, name => $node->{name}, ip_address => $ip, version => $node->{netbackupVersion} );
        my $uuid_node = get_UUID( 'node', $out_node{'id'} );
        $data{"CONF"}{"node"}{$uuid_node} = \%out_node;
      }

      my %volumes = %{ $api_client->run( "/storage/storage-servers/" . $host->{'id'} . "/disk-volumes" ) };
      for my $volume ( @{ $volumes{'data'} } ) {
        my %out_volume = ();
        my %vol_attr   = %{ $volume->{'attributes'} };
        $out_volume{'id'}   = $volume->{'id'};
        $out_volume{'name'} = $vol_attr{'diskVolumeName'};
        $out_volume{'name'} =~ s/\\+$//;

        $out_volume{'capacity_total'} = $vol_attr{rawSizeBytes};
        $out_volume{'capacity_free'}  = $vol_attr{freeSizeBytes};
        $out_volume{'capacity_used'}  = $vol_attr{rawSizeBytes} - $vol_attr{freeSizeBytes};
        $out_volume{'host'}           = $out{'id'};
        $out_volume{'status'}         = $out{'status'};
        my $uuid_volume = get_UUID( 'volume', $out_volume{'name'} );
        $data{"CONF"}{"volume"}{$uuid_volume} = \%out_volume;
      }
      my $uuid = get_UUID( 'host', $out{'id'} );
      $data{"CONF"}{"host"}{$uuid} = \%out;
    }
  }
  else {
    $logger->info("No server was found");
  }
}

sub collect_conf_pools {
  my %api_data = %{ $api_client->run("/storage/disk-pools") };
  if ( ref( \%api_data ) eq 'HASH' ) {
    for my $pool ( @{ $api_data{'data'} } ) {
      my %out;
      my %attributes = %{ $pool->{'attributes'} };
      $out{'id'}             = get_name_from_path( $attributes{'name'} );
      $out{'status'}         = normalize_health_status( $attributes{'diskPoolState'} );
      $out{'id'}             = $attributes{'name'};
      $out{'name'}           = $attributes{'name'};
      $out{'capacity_used'}  = $attributes{'usedCapacityBytes'} // 0;
      $out{'capacity_total'} = $attributes{'rawSizeBytes'}      // 0;
      $out{'capacity_free'}  = ( $out{'capacity_total'} - $out{'capacity_used'} );

      # Pool capabilities & operational thresholds
      $out{'s_type'}              = $attributes{'sType'};
      $out{'storage_category'}    = $attributes{'storageCategory'};
      $out{'high_water_mark'}     = $attributes{'highWaterMark'};
      $out{'low_water_mark'}      = $attributes{'lowWaterMark'};
      $out{'worm_capable'}        = $attributes{'wormCapable'};
      $out{'read_only'}           = $attributes{'readOnly'};
      $out{'media_servers_count'} = $attributes{'mediaServersCount'};
      $out{'volume_name'}         = $attributes{'diskVolumeName'};
      # API field is `maximumIoStreams` (note: "maximum", not "max").
      if ( ref( $attributes{'maximumIoStreams'} ) eq 'HASH' ) {
        $out{'max_io_streams'} = $attributes{'maximumIoStreams'}{'limitIoStreams'}
          ? ( $attributes{'maximumIoStreams'}{'streamsPerVolume'} // 'limited' )
          : 'unlimited';
      }

      my $uuid = get_UUID( 'pool', $out{'id'} );
      $data{"CONF"}{"pool"}{$uuid} = \%out;

      for my $volume ( @{ $attributes{'diskVolumes'} } ) {
        my %out_volume;
        $volume->{'name'} =~ s/\\+$//;
        my $uuid_volume = get_UUID( 'volume', $volume->{'name'} );
        $data{"CONF"}{"volume"}{$uuid_volume}{'pool_name'}      = $out{'name'};
        $data{"CONF"}{"volume"}{$uuid_volume}{'pool_id'}        = $out{'id'};
        $data{"CONF"}{"volume"}{$uuid_volume}{'id'}             = $volume->{'id'};
        $data{"CONF"}{"volume"}{$uuid_volume}{'name'}           = $volume->{'name'};
        $data{"CONF"}{"volume"}{$uuid_volume}{'status'}         = normalize_health_status( $volume->{'state'} );
        $data{"CONF"}{"volume"}{$uuid_volume}{'capacity_total'} = $volume->{rawSizeBytes}  // 0;
        $data{"CONF"}{"volume"}{$uuid_volume}{'capacity_free'}  = $volume->{freeSizeBytes} // 0;
        $data{"CONF"}{"volume"}{$uuid_volume}{'capacity_used'}  = ( $volume->{rawSizeBytes} // 0 ) - ( $volume->{freeSizeBytes} // 0 );
      }
    }
  }
  else { $logger->info("No pool was found"); }
}

sub collect_conf_stu {
  my %api_data = %{ $api_client->run("/storage/storage-units") };
  if ( ref( \%api_data ) eq 'HASH' ) {
    for my $stu ( @{ $api_data{'data'} } ) {
      my %out;
      my %attributes = %{ $stu->{'attributes'} };
      my $mapp;
      my $type;
      my $hs_status;

      # STU hs
      if ( $attributes{storageType} ne "Tape" ) {
        ## TAPE dont have status
        if ( $attributes{storageSubType} eq "Basic" ) {
          $mapp = $attributes{absolutePath};
          $type = "volume";
          my $volume_ref = get_item_ref( "conf", "volume", $mapp );
          $hs_status = $volume_ref->{'status'};

        }
        elsif ( $attributes{storageSubType} eq "DiskPool" ) {
          $mapp = ( split /:/, $stu->{relationships}{diskPool}{data}{id} )[1];
          $type = "pool";
          my $pool_ref = get_item_ref( "CONF", "pool", $mapp );
          $hs_status = $pool_ref->{'status'};

        }
        $hs_status = normalize_health_status($hs_status);
      }

      $out{'id'}             = $stu->{id};
      $out{'name'}           = $stu->{id};
      $out{'capacity_total'} = $attributes{totalCapacityBytes};
      $out{'capacity_used'}  = $attributes{usedCapacityBytes};
      $out{'capacity_free'}  = $attributes{freeCapacityBytes};
      $out{'status'}         = $hs_status;
      $out{'mapp'}           = $mapp;
      $out{'type'}           = $type;

      # STU capabilities & operational settings — useful for the Config tab.
      $out{'storage_type'}            = $attributes{'storageType'};         # Tape / Disk
      $out{'storage_sub_type'}        = $attributes{'storageSubType'};      # Tape / Basic / DiskPool
      $out{'storage_category'}        = $attributes{'storageCategory'};     # TAPE / MSDP / ...
      $out{'use_any_media_server'}    = $attributes{'useAnyAvailableMediaServer'};
      $out{'accelerator'}             = $attributes{'accelerator'};
      $out{'replication_capable'}     = $attributes{'replicationCapable'};
      $out{'replication_source'}      = $attributes{'replicationSourceCapable'};
      $out{'replication_target'}      = $attributes{'replicationTargetCapable'};
      $out{'snapshot'}                = $attributes{'snapshot'};
      $out{'mirror'}                  = $attributes{'mirror'};
      $out{'instant_access'}          = $attributes{'instantAccessEnabled'};
      $out{'is_cloud'}                = $attributes{'isCloudSTU'};
      $out{'worm_capable'}            = $attributes{'wormCapable'};
      $out{'use_worm'}                = $attributes{'useWorm'};
      $out{'on_demand_only'}          = $attributes{'onDemandOnly'};
      $out{'max_fragment_size_mb'}    = $attributes{'maxFragmentSizeMegabytes'};
      $out{'max_concurrent_drives'}   = $attributes{'maxConcurrentDrives'};
      $out{'high_water_mark'}         = $attributes{'highWaterMark'};
      $out{'low_water_mark'}          = $attributes{'lowWaterMark'};
      $out{'multiplexing'}            = $attributes{'multiplexing'};
      $out{'transfer_throttle'}       = $attributes{'transferThrottle'};
      $out{'enable_block_sharing'}    = $attributes{'enableBlockSharing'};
      $out{'file_system_export'}      = $attributes{'fileSystemExport'};
      # Tape-specific
      $out{'robot_type'}              = $attributes{'robotType'};
      $out{'robot_number'}            = $attributes{'robotNumber'};
      $out{'density'}                 = $attributes{'density'};

      for my $server_ref ( @{ $attributes{'mediaServerDetails'} } ) {
        my $ms_name = $server_ref->{'name'};
        next if !defined($ms_name);
        push( @{ $out{'server'} }, $ms_name );

        # Seed a minimal mediaserver entry so STU children in gen_architecture
        # always reference an existing CONF node. Idempotent — UUID is a
        # deterministic hash of the name; collect_conf_media_server() can
        # later overwrite this entry with full data when API returns it.
        my $ms_ref = get_item_ref( 'CONF', 'mediaserver', $ms_name );
        $ms_ref->{'id'}      //= $ms_name;
        $ms_ref->{'name'}    //= $ms_name;
        $ms_ref->{'version'} //= $server_ref->{'netbackupVersion'} if defined $server_ref->{'netbackupVersion'};
        $ms_ref->{'os'}      //= $server_ref->{'operatingSystem'}  if defined $server_ref->{'operatingSystem'};
      }

      my $uuid_stu = get_UUID( 'stu', $out{'id'} );
      $data{"CONF"}{"stu"}{$uuid_stu} = \%out;
    }
  }
  else { $logger->info("No STU was found"); }
}

sub collect_conf_policies {
  my %api_data = %{ $api_client->run("/config/policies") };
  if ( ref( \%api_data ) eq 'HASH' ) {
    for my $policy ( @{ $api_data{'data'} } ) {
      my %out;
      my $pol = ref( $policy->{'attributes'}{'policy'} ) eq 'HASH'
        ? $policy->{'attributes'}{'policy'} : {};
      my $pa  = ref( $pol->{'policyAttributes'} ) eq 'HASH'
        ? $pol->{'policyAttributes'} : {};

      # Prefer real policyName over the wrapper id — on some installs the id
      # is a synthetic identifier and only policyName is human-readable. This
      # is the root cause of "some policy names are displayed correctly,
      # others are not" — the API id is not always the display name.
      $out{'id'}                  = $policy->{'id'};
      $out{'name'}                = $pol->{'policyName'} // $pa->{'policyName'} // $policy->{'id'};
      $out{'policy_type'}         = $pol->{'policyType'} // $pa->{'policyType'};
      $out{'data_classification'} = $pol->{'dataClassification'} // $pa->{'dataClassification'};
      $out{'volume_pool'}         = $pa->{'volumePool'};
      $out{'media_owner'}         = $pa->{'mediaOwner'};
      $out{'priority'}            = $pa->{'priority'};
      $out{'active'}              = $pa->{'active'};
      $out{'job_limit'}           = $pa->{'jobLimit'};
      $out{'compression'}         = $pa->{'clientCompress'};
      $out{'encryption'}          = $pa->{'clientEncrypt'};
      $out{'accelerator'}         = $pa->{'useAccelerator'};
      $out{'snapshot'}            = $pa->{'snapshotBackup'};
      $out{'block_incremental'}   = $pa->{'blockIncremental'};
      $out{'granular_recovery'}   = $pa->{'granularRecovery'};
      $out{'effective_date'}      = $pa->{'effectiveDateUTC'};
      $out{'keyword'}             = $pa->{'keyword'};
      $out{'kind'}                = 'policy';

      # Storage may be a single string or absent.
      $out{'storage'} = [];
      push( @{ $out{'storage'} }, $pa->{'storage'} ) if defined $pa->{'storage'};

      # Sizes of related collections — full lists would inflate the dump.
      $out{'clients_count'}   = ref( $pol->{'clients'} )   eq 'ARRAY' ? scalar @{ $pol->{'clients'} }   : 0;
      $out{'schedules_count'} = ref( $pol->{'schedules'} ) eq 'ARRAY' ? scalar @{ $pol->{'schedules'} } : 0;
      $out{'includes_count'}  = ref( $pol->{'includes'} )  eq 'ARRAY' ? scalar @{ $pol->{'includes'} }  : 0;
      $out{'excludes_count'}  = ref( $pol->{'excludes'} )  eq 'ARRAY' ? scalar @{ $pol->{'excludes'} }  : 0;

      $out{'number_of_servers'} = 1;

      my $uuid = get_UUID( 'policy', $out{'id'} );
      $data{"CONF"}{"policy"}{$uuid} = \%out;
    }
  }
  else { $logger->info("No POLICY was found"); }

  # SLPs share the "policy" subsystem with plain Policies. The UUID seed
  # stays bare (no prefix) by default so installations upgrading from an
  # earlier release keep their historical SLP PERF data — the new layout
  # only kicks in when a name actually collides with a Policy in the same
  # cycle. In that case the SLP uses an "slp:" id-seed prefix so it no
  # longer overwrites the Policy in CONF. Net effect:
  #   - no collision (common case): SLP keeps the legacy UUID, history flows
  #   - name collision: SLP gets a distinct UUID and shows up as its own row
  %slp_set = ();
  %api_data = %{ $api_client->run("/config/slps") };
  if ( ref( \%api_data ) eq 'HASH' ) {
    for my $slps ( @{ $api_data{'data'} } ) {
      my %out;
      my $attrs = ref( $slps->{'attributes'} ) eq 'HASH' ? $slps->{'attributes'} : {};
      $out{'id'}                  = $slps->{'id'};
      $out{'name'}                = $attrs->{'name'} // $slps->{'id'};
      $out{'kind'}                = 'slp';
      $out{'slp_type'}            = $attrs->{'slpType'};
      $out{'data_classification'} = $attrs->{'dataClassification'};
      $out{'state'}               = $attrs->{'state'};
      $out{'version'}             = $attrs->{'version'};
      $slp_set{ $out{'name'} }    = 1;

      my $ops = ref( $attrs->{'operationList'} ) eq 'ARRAY' ? $attrs->{'operationList'} : [];
      $out{'storage'} = [];
      for my $op ( @{$ops} ) {
        my $st = $op->{'storage'};
        push( @{ $out{'storage'} }, $st->{'name'} ) if ref($st) eq 'HASH' && defined $st->{'name'};
      }
      $out{'operations_count'}  = scalar @{$ops};
      $out{'number_of_servers'} = $out{'operations_count'};

      # Bare UUID first; switch to the prefixed variant only if a Policy
      # with the same id was already collected in this cycle.
      my $bare_uuid = get_UUID( 'policy', $out{'id'} );
      my $uuid      = exists $data{"CONF"}{"policy"}{$bare_uuid}
                    ? get_UUID( 'policy', 'slp:' . $out{'id'} )
                    : $bare_uuid;
      $data{"CONF"}{"policy"}{$uuid} = \%out;
    }
  }
  else { $logger->info("No SLPS was found"); }
}

sub collect_conf_media_server {
  if ( $nbu_version && $nbu_version >= 9 ) {
    $api_client->set_version("5.0");
    my %api_data = %{ $api_client->run("/config/media-servers") };
    $api_client->set_version(undef);
    if ( ref( \%api_data ) eq 'HASH' ) {
      for my $server ( @{ $api_data{'data'} } ) {
        my %out;
        my $attr = ref( $server->{'attributes'} ) eq 'HASH' ? $server->{'attributes'} : {};
        my $status = $attr->{'isMachineUp'} ? 'UP' : 'DOWN';
        $out{'id'}            = $server->{'id'};
        $out{'name'}          = $attr->{'hostName'} // $server->{'id'};
        $out{'status'}        = normalize_health_status($status);
        $out{'status_raw'}    = ref( $attr->{'status'} ) eq 'HASH'
                              ? $attr->{'status'}{'name'} : $attr->{'status'};
        $out{'version'}       = $attr->{'nbuVersion'};
        $out{'os'}            = $attr->{'osType'};
        $out{'os_version'}    = $attr->{'osVersion'};
        $out{'os_release'}    = $attr->{'osReleaseVersion'};
        $out{'machine_type'}  = $attr->{'machineType'};
        $out{'emm_server'}    = $attr->{'emmServerName'};
        $out{'dte_mode'}      = $attr->{'dteMode'};
        $out{'uuid'}          = $attr->{'uuid'};

        # supportedStoragesInfo can have ~150 entries (cloud providers + types).
        # Compress to counts per storage category so the configuration tab
        # stays readable.
        if ( ref( $attr->{'supportedStoragesInfo'} ) eq 'ARRAY' ) {
          my %cats;
          for my $s ( @{ $attr->{'supportedStoragesInfo'} } ) {
            next if !ref($s) eq 'HASH' || !defined $s->{'storageCategory'};
            $cats{ $s->{'storageCategory'} }++;
          }
          $out{'storage_categories'} = join( ', ',
            map { "$_($cats{$_})" } sort keys %cats );
        }

        my $uuid = get_UUID( 'mediaserver', $out{'id'} );
        # Merge with seeded entry instead of overwriting, so STU-derived data
        # (e.g. version from mediaServerDetails) is preserved as fallback.
        my $existing = $data{"CONF"}{"mediaserver"}{$uuid} // {};
        for my $k ( keys %out ) {
          $existing->{$k} = $out{$k} if defined $out{$k};
        }
        $data{"CONF"}{"mediaserver"}{$uuid} = $existing;
      }
    }
    else {
      $logger->info("No MEDIA SERVERS was found");
    }
  }
}

# Tape volume pools
# /storage/tape-volume-pools — available since NBU 8.x
sub collect_conf_tape_pools {
  my %api_data = %{ $api_client->run("/storage/tape-volume-pools") };
  return if !%api_data;
  return if ref( $api_data{'data'} ) ne 'ARRAY';

  for my $pool ( @{ $api_data{'data'} } ) {
    my %out;
    my %attr = ref( $pool->{'attributes'} ) eq 'HASH' ? %{ $pool->{'attributes'} } : ();
    # Key by volumePoolName (the human-readable name) so that tape→tapepool
    # parent linkage in gen_architecture resolves — tape entries carry the
    # pool name in `pool_name`, not the numeric API id.
    my $pool_name = $attr{'volumePoolName'} // $pool->{'id'};
    $out{'id'}          = $pool_name;
    $out{'name'}        = $pool_name;
    $out{'pool_id'}     = $pool->{'id'};
    $out{'description'} = $attr{'description'};
    $out{'pool_type'}   = $attr{'poolType'};
    $out{'status'}      = normalize_health_status('UP');
    next if !defined $out{'id'};
    my $uuid = get_UUID( 'tapepool', $out{'id'} );
    $data{"CONF"}{"tapepool"}{$uuid} = \%out;
  }
}

# Tape media (cartridges)
# /storage/tape-media — available since NBU 8.x; iterate paginated response.
sub collect_conf_tape_media {
  my $offset = 0;
  # NBU REST rejects page[limit] >= 100 on this endpoint
  # (errorCode 8961: "Page limit must be less than 100.")
  my $limit = 99;
  my $more  = 1;
  while ($more) {
    my $path = "/storage/tape-media?page%5Blimit%5D=$limit&page%5Boffset%5D=$offset";
    my %api_data = %{ $api_client->run($path) };
    last if !%api_data;
    last if ref( $api_data{'data'} ) ne 'ARRAY';
    my @rows = @{ $api_data{'data'} };
    last if !@rows;

    for my $tape (@rows) {
      my %out;
      my %attr = ref( $tape->{'attributes'} ) eq 'HASH' ? %{ $tape->{'attributes'} } : ();
      my $tape_id = $tape->{'id'} // $attr{'mediaId'};
      next if !defined $tape_id;

      # NBU 10.5/11.0: robot is a nested object on each media item.
      my $robot = ref( $attr{'robot'} ) eq 'HASH' ? $attr{'robot'} : {};
      my $robot_host = $robot->{'robotHost'};
      my $robot_num  = $robot->{'robotNumber'};
      my $robot_type = $robot->{'robotType'};
      my $library_key = ( defined $robot_host && defined $robot_num )
        ? "$robot_host:$robot_num" : undef;

      my $mounts     = $attr{'mounts'};
      my $max_mounts = $attr{'maxMounts'};
      my $kb_used    = $attr{'kiloBytes'};
      my $restores   = $attr{'numberOfRestores'};

      $out{'id'}             = $tape_id;
      $out{'name'}           = $tape_id;
      $out{'barcode'}        = $attr{'barcode'};
      $out{'pool_name'}      = $attr{'volumePool'};
      $out{'volume_group'}   = $attr{'volumeGroup'};
      $out{'media_type'}     = $attr{'mediaType'};
      $out{'status'}         = normalize_health_status( $attr{'mediaStatus'} );
      $out{'media_status'}   = $attr{'mediaStatus'};
      $out{'robot_id'}       = $library_key;
      $out{'robot_num'}      = $robot_num;
      $out{'robot_type'}     = $robot_type;
      $out{'robot_host'}     = $robot_host;
      $out{'slot'}           = $attr{'slot'};
      $out{'mounts'}         = $mounts;
      $out{'max_mounts'}     = $max_mounts;
      $out{'images'}         = $attr{'images'};
      $out{'valid_images'}   = $attr{'validImages'};
      $out{'restores'}       = $restores;
      # Convert KB → bytes so the metric reports as a regular capacity value
      # (UI auto-prefixes to MB/GB/TB based on magnitude).
      $out{'used'}           = defined $kb_used ? $kb_used * 1024 : undef;
      $out{'expiration'}     = $attr{'dateExpiration'};
      $out{'last_write'}     = $attr{'lastWritten'};
      $out{'first_mount'}    = $attr{'firstMount'};
      $out{'last_mount'}     = $attr{'lastMount'};
      $out{'owner'}          = $attr{'mediaOwner'};
      $out{'application'}    = $attr{'application'};

      # Computed properties (no extra API calls).
      # utilization: tape wear, mounts vs the operator-set ceiling. Value
      # is a 0-100 percentage. When maxMounts is 0 NBU treats it as "no
      # operator-set limit"; fall back to LTO_LIFETIME_MOUNTS so we still
      # produce a meaningful number on tapes admins haven't constrained.
      if ( defined($mounts) ) {
        my $effective_max = ( defined($max_mounts) && $max_mounts > 0 )
          ? $max_mounts
          : LTO_LIFETIME_MOUNTS;
        $out{'utilization'} = sprintf( '%.1f', $mounts / $effective_max * 100 );
      }
      # avg_bytes_per_mount: average payload per load — wear-vs-use proxy.
      # Multiply *before* int() so small per-mount payloads (<1 KB/mount)
      # don't round down to zero.
      if ( defined($mounts) && $mounts > 0 && defined($kb_used) ) {
        $out{'avg_bytes_per_mount'} = int( $kb_used * 1024 / $mounts );
      }
      # days_to_expire: signed days from now until dateExpiration.
      if ( defined $attr{'dateExpiration'} ) {
        my $exp_ts = str2time( $attr{'dateExpiration'} );
        if ( defined $exp_ts ) {
          $out{'days_to_expire'} = int( ( $exp_ts - $act_time ) / 86400 );
        }
      }

      my $uuid = get_UUID( 'tape', $tape_id );
      $data{"CONF"}{"tape"}{$uuid} = \%out;

      # Index barcode → mediaId so job_complete can resolve fragment.mediaDesc
      # which carries the barcode (e.g. "000530L5"), not the mediaId.
      if ( defined $out{'barcode'} && $out{'barcode'} ne '' ) {
        $tape_barcode_to_id{ $out{'barcode'} } = $tape_id;
      }
    }

    # Stop if we got fewer rows than the page size — last page reached.
    $more = ( scalar(@rows) >= $limit ) ? 1 : 0;
    $offset += $limit;
    # Safety cap to avoid runaway loop on misbehaving APIs.
    last if $offset > 1_000_000;
  }
}

# Tape libraries (robots) — virtually aggregated from tape-media and drives.
# NetBackup REST API (verified against 10.5 and 11.0) does not expose a
# dedicated robots/libraries endpoint, but every tape-media entry and every
# drive carries robot affiliation (host + number + type). We aggregate those
# into virtual library objects, keyed by "<robotHost>:<robotNumber>".
# Why: see customer dump 2026-05-11 — /devices/robots, /admin/devices/robots,
# /storage/robots all returned HTTP 404/501 on NBU 10.5 and 11.0.
# Call this AFTER collect_conf_tape_media and collect_conf_tape_drives.
sub collect_conf_tape_libraries {
  my %lib;    # library_key => aggregated fields

  # Seed from tapes — they always carry robot info if the tape is in a robot.
  for my $tape_ref ( values %{ $data{'CONF'}{'tape'} // {} } ) {
    my $key = $tape_ref->{'robot_id'};
    next if !defined $key;
    $lib{$key} //= {
      id          => $key,
      robot_host  => $tape_ref->{'robot_host'},
      robot_num   => $tape_ref->{'robot_num'},
      robot_type  => $tape_ref->{'robot_type'},
      tape_count  => 0,
      drive_count => 0,
    };
    $lib{$key}{'tape_count'}++;
  }

  # Augment from drives — drives may be in a library even if no tape is loaded.
  for my $drv_ref ( values %{ $data{'CONF'}{'tapedrive'} // {} } ) {
    my $key = $drv_ref->{'library_id'};
    next if !defined $key;
    $lib{$key} //= {
      id          => $key,
      robot_host  => $drv_ref->{'host'},
      robot_num   => $drv_ref->{'robot_num'},
      robot_type  => $drv_ref->{'robot_type'},
      tape_count  => 0,
      drive_count => 0,
    };
    $lib{$key}{'drive_count'}++;
    # Fill in fields missing from tape side.
    $lib{$key}{'robot_host'} //= $drv_ref->{'host'};
    $lib{$key}{'robot_num'}  //= $drv_ref->{'robot_num'};
    $lib{$key}{'robot_type'} //= $drv_ref->{'robot_type'};
  }

  for my $key ( keys %lib ) {
    my $ref = $lib{$key};
    $ref->{'name'}        = defined( $ref->{'robot_type'} ) && defined( $ref->{'robot_num'} )
                          ? "$ref->{'robot_type'}-$ref->{'robot_num'} ($ref->{'robot_host'})"
                          : $key;
    $ref->{'device_host'} = $ref->{'robot_host'};
    $ref->{'status'}      = normalize_health_status('UP');

    my $uuid = get_UUID( 'tapelibrary', $key );
    $data{"CONF"}{"tapelibrary"}{$uuid} = $ref;
  }
}

# Tape drives — /storage/drives (LTO/tape drives with robot affiliation).
# Verified against NBU 10.4 (simulator), 10.5, 11.0. The exact minimum
# version where this endpoint exists is unknown; we rely on the defensive
# 404 path in Api.pm — an empty hash is returned and we silently skip.
sub collect_conf_tape_drives {
  my %api_data = %{ $api_client->run("/storage/drives") };
  return if !%api_data;
  return if ref( $api_data{'data'} ) ne 'ARRAY';

  for my $drive ( @{ $api_data{'data'} } ) {
    my %out;
    my %attr = ref( $drive->{'attributes'} ) eq 'HASH' ? %{ $drive->{'attributes'} } : ();
    my $drive_id = $drive->{'id'};
    next if !defined $drive_id;

    # Prefer scanHost, fall back to vmHost. NBU 11.0 may send scanHost as
    # an empty string when control is on the vm host.
    my $robot_host = ( defined $attr{'scanHost'} && $attr{'scanHost'} ne '' )
                     ? $attr{'scanHost'}
                     : $attr{'vmHost'};
    my $robot_num  = $attr{'robotNumber'};
    my $library_key = ( defined $robot_host && $robot_host ne '' && defined $robot_num )
      ? "$robot_host:$robot_num" : undef;

    # driveStatus is e.g. "DRIVE_STATUS_UP" — strip prefix for normalization.
    my $raw_status = $attr{'driveStatus'} // 'UP';
    $raw_status =~ s/^DRIVE_STATUS_//;

    $out{'id'}               = $drive_id;
    $out{'name'}             = $drive_id;
    $out{'drive_type'}       = $attr{'driveType'};
    $out{'serial'}            = $attr{'serialNumber'};
    $out{'inquiry'}          = $attr{'inquiryString'};
    $out{'library_id'}       = $library_key;
    $out{'robot_num'}        = $robot_num;
    $out{'robot_type'}       = $attr{'robotType'};
    $out{'robot_drive_num'}  = $attr{'robotDriveNumber'};
    $out{'host'}             = $robot_host;
    $out{'mounted_media'}    = $attr{'recordedMediaId'} // $attr{'externalMediaId'};
    $out{'mount_time'}       = $attr{'mountTime'};
    # Parse ISO 8601 duration "PT250H21M9S" → total seconds; the value is
    # surfaced as PERF metric `mounts` (lifetime tape-mounted time, base
    # unit). The raw ISO string stays in CONF as `mount_time` for audit.
    if ( defined $attr{'mountTime'} && $attr{'mountTime'} =~ /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?$/ ) {
      $out{'mount_seconds'} = ( ( $1 // 0 ) * 3600 + ( $2 // 0 ) * 60 + ( $3 // 0 ) );
    }
    $out{'shared'}           = $attr{'sharedDrive'};
    $out{'enabled'}          = $attr{'enabled'};
    $out{'tape_alert1'}      = $attr{'tapeAlert1'};
    $out{'tape_alert2'}      = $attr{'tapeAlert2'};
    $out{'status'}           = normalize_health_status($raw_status);

    my $uuid = get_UUID( 'tapedrive', $drive_id );
    $data{"CONF"}{"tapedrive"}{$uuid} = \%out;
  }
}

sub collect_perf_jobs {
  my %api_data = %{ $api_client->run( '/admin/jobs?page%5Blimit%5D=1000&sort=jobId&filter=jobId gt ' . $last_job_id ) };
  $logger->info("last_job_id: " . $last_job_id);
  $logger->info("Number of jobs to process: " . scalar keys %api_data);

  if ( ref( \%api_data ) eq 'HASH' ) {
    my %out;
    $out{'jobs_success'} = 0;
    $out{'jobs_active'}  = 0;
    $out{'jobs_partial'} = 0;
    $out{'jobs_fail'}    = 0;
    for my $job ( @{ $api_data{'data'} } ) {
      my %attributes = %{ $job->{'attributes'} };    # $out{'count'}{$attributes{'jobType'}}++;

      my $active = 0;
      if ( $attributes{'state'} eq 'ACTIVE' ) {
        $out{'jobs_active'}++;                       # $out{'active_detail'}{$attributes{'jobType'}}++;
        $active++;
      }
      elsif ( $attributes{'state'} eq "DONE" ) {
        if ( $attributes{'status'} == 0 ) {
          $out{'jobs_success'}++;                    # $out{'success_detail'}{$attributes{'jobType'}}++;
        }
        elsif ( $attributes{'status'} == 1 ) {       # $out{'partial_detail'}{$attributes{'jobType'}}++;
          $out{'jobs_partial'}++;
        }
        else {
          $out{'jobs_fail'}++;                       # $out{'fail_detail'}{$attributes{'jobType'}}++;
          job_error( $attributes{policyName} );
          next;
        }
      }

      ## jobs with no useable performanc
      my @next_types = ( 'IMAGEDELETE', 'DBBACKUP' );
      next if grep( /^$attributes{jobType}$/, @next_types ) > 0;

      # var job_t_write = w => write job, $job_t_write = r => read job, rw => both jobs
      my $rw_type     = "r";
      my @write_types = ("BACKUP");      ## jobs types which are write
      $rw_type = "w" if grep( /^$attributes{jobType}$/, @write_types ) > 0;
      my @both_types = ("DUPLICATE");    ## jobs types which are both
      $rw_type = "rw" if grep( /^$attributes{jobType}$/, @both_types ) > 0;
      if ( !$active ) {

        if ( $rw_type eq 'r' || $rw_type eq 'rw' ) { job_complete( \%attributes, 'r', $job->{id}, 0 ); }
        if ( $rw_type eq 'w' || $rw_type eq 'rw' ) {
          if ( $rw_type eq 'w' ) {
            job_complete(
              \%attributes,
              'w',
              $job->{id},
              0
            ) if $rw_type eq 'w';
          }
          else {
            my $policy_uuid = get_UUID( "policy", $attributes{policyName} );
            if ( ref( $data{'CONF'}{'policy'}{$policy_uuid}{'storage'} ) eq 'ARRAY' ) {
              for ( my $i = 0; $i < @{ $data{'CONF'}{'policy'}{$policy_uuid}{'storage'} }; $i++ ) {
                next if $attributes{destinationStorageUnitName} ne $data{'CONF'}{'policy'}{$policy_uuid}{'storage'}[$i];
                $i++;                                                                     ### we need id of fragment +1, becouse index 0 is BACKUP always
                job_complete( \%attributes, 'w', $job->{id}, $i ) if $rw_type eq 'rw';    ### duplication job
                last;
              }
            }
          }
        }
      }
      else {
        if ( $rw_type eq 'r' || $rw_type eq 'rw' ) { job_active( \%attributes, 'r', $job->{id} ); }
        if ( $rw_type eq 'w' || $rw_type eq 'rw' ) { job_active( \%attributes, 'w', $job->{id} ); }
      }
      $data{'last_job_id'} = $job->{'id'};
    }
    my $job_uuid = get_UUID( 'job', $cfg->{'hostcfg_id'} );
    $data{'PERF'}{'job'}{$job_uuid}{$act_time} = \%out;
  }
  else { $logger->info("No JOBS was found"); }
}

sub job_active {
  my ( $attributes_ref, $rw_type, $job_id ) = @_;
  my %attributes  = %{$attributes_ref};
  my $type        = $attributes{'jobType'};
  my $policy_name = $attributes{policyName};

  my $transfer;
  if ( $type !~ m/DUPLICATE/ ) {
    $transfer = $attributes{'kilobytesTransferred'};
  }
  else {
    my $policy_ref       = get_item_ref( 'CONF', 'policy', $policy_name );
    my $transfered_bytes = $attributes{'kilobytesTransferred'} * 1024;
    if ( defined( $policy_ref->{'number_of_servers'} ) and $policy_ref->{'number_of_servers'} > 0 ) {
      $transfer = $transfered_bytes / $policy_ref->{'number_of_servers'};
    }
    else {
      $transfer = $transfered_bytes;
    }
  }
  my $data_ac = active_job_data( $job_id, $rw_type, 1, $transfer );

  my $transfer_rate;
  if ( !$data_ac ) {
    $transfer_rate = $transfer / 300;
  }
  else {
    $transfer_rate = ( $transfer - $data_ac ) / 300;
  }

  my %whose_data;
  $whose_data{'policy'} = $policy_name;
  if ( $rw_type eq "w" ) {
    $whose_data{'node'}        = $attributes{'destinationMediaServerName'};
    $whose_data{'mediaserver'} = $attributes{'destinationMediaServerName'};
    $whose_data{'stu'}         = $attributes{'destinationStorageUnitName'};
  }
  elsif ( $rw_type eq "r" ) {
    $whose_data{'node'}        = $attributes{'sourceMediaServerName'};
    $whose_data{'mediaserver'} = $attributes{'sourceMediaServerName'};
    if ( $type !~ m/DUPLICATE/ ) {
      $whose_data{stu} = $attributes{'sourceStorageUnitName'};
    }
    else {
      $whose_data{'stu'} = get_UUID( 'stu', $attributes{'destinationStorageUnitName'} );
    }
  }
  add_perf_data( $transfer_rate, $rw_type, \%whose_data, 1, \%attributes );
}

sub job_error {
  my $policy_id  = shift;
  my $policy_ref = get_item_ref( 'CONF', 'policy', $policy_id );
  if ( ref( $policy_ref->{'storage'} ) eq 'ARRAY' ) {
    foreach my $fail_stu ( @{ $policy_ref->{storage} } ) {
      my $stu_conf_ref = get_item_ref( 'CONF', 'stu', $fail_stu );
      my $stu_perf_ref = get_item_ref( 'PERF', 'stu', $fail_stu );
      $stu_perf_ref->{$act_time}{'jobs_fail'}++;
      if ( defined( $stu_conf_ref->{'type'} ) and defined( $stu_conf_ref->{'mapp'} ) ) {
        if ( $stu_conf_ref->{'type'} ne 'volume' ) {
          my $type_perf_ref = get_item_ref( 'PERF', $stu_conf_ref->{'type'}, $stu_conf_ref->{'mapp'} );
          $type_perf_ref->{$act_time}{'jobs_fail'}++;
        }
      }
      if ( ref( $stu_conf_ref->{'server'} ) eq 'ARRAY' ) {
        foreach my $host_id ( @{ $stu_conf_ref->{'server'} } ) {
          my $host_perf_ref = get_item_ref( 'PERF', 'host', $host_id );
          $host_perf_ref->{$act_time}{'jobs_fail'}++;
        }
      }
      if ( ref( $stu_conf_ref->{'server'} ) eq 'ARRAY' ) {
        foreach my $ms_name ( @{ $stu_conf_ref->{'server'} } ) {
          my $ms_perf_ref = get_item_ref( 'PERF', 'mediaserver', $ms_name );
          $ms_perf_ref->{$act_time}{'jobs_fail'}++;
        }
      }
    }
  }
}

sub job_complete {
  my ( $attributes_ref, $rw_type, $job_id, $which_frag ) = @_;
  my %attributes = %{$attributes_ref};
  my $type       = $attributes{'jobType'};
  my %image;
  my $backupId;    #
  if ( $type !~ m/DUPLICATE/ && $attributes{backupId} ) {
    $backupId = $attributes{'backupId'};
  }
  elsif ( $type =~ m/DUPLICATE/ ) {
    ### get backupid for duplicate job from job file list
    my %job_file_list = %{ $api_client->run( '/admin/jobs/' . $job_id . '/file-lists' ) };
    $backupId = $job_file_list{'data'}{'attributes'}{'fileList'}[0];
  }
  # Fallback: some NBU versions / the dev simulator omit backupId from the
  # /admin/jobs list but still expose catalog images under the "job_<jobId>"
  # convention. Try that before giving up.
  $backupId //= "job_$job_id" if $type !~ m/DUPLICATE/;

  # A missing catalog image (expired/recycled, or the job_<id> fallback not
  # being a real image id) is an expected outcome — fetch it quietly so the
  # error log isn't flooded with 404s every cycle.
  %image = %{ $api_client->run( '/catalog/images/' . $backupId, 1 ) } if $backupId;

  if ( %image && !exists $image{'error'} && !exists $image{'errorCode'} ) {
    my $data_ac = active_job_data( $job_id, $rw_type, 0 );
    return if !exists $image{'data'}{'attributes'}{'fragments'}[$which_frag] || !%{ $image{'data'}{'attributes'}{'fragments'}[$which_frag] };

    my $fragment = \%{ $image{data}{attributes}{fragments}[$which_frag] };

    my $transfer_rate;
    my $transfered_bytes = $fragment->{kbytes64} * 1024;
    if ( !$data_ac ) {
      $transfer_rate = $transfered_bytes / 300;
    }
    else {
      $transfer_rate = ( $transfered_bytes - $data_ac ) / 300;
    }

    my %whose_data;
    my $policy_name = $attributes{policyName};
    $whose_data{'policy'} = get_UUID( 'policy', $policy_name );
    if ( $rw_type eq "w" ) {
      $whose_data{'node'}        = get_UUID( 'node',        $attributes{'destinationMediaServerName'} );
      $whose_data{'mediaserver'} = get_UUID( 'mediaserver', $attributes{'destinationMediaServerName'} );
      $whose_data{'stu'}         = get_UUID( 'stu',         $attributes{'destinationStorageUnitName'} );
    }
    elsif ( $rw_type eq "r" ) {
      $whose_data{'node'}        = get_UUID( 'node',        $attributes{'sourceMediaServerName'} );
      $whose_data{'mediaserver'} = get_UUID( 'mediaserver', $attributes{'sourceMediaServerName'} );
      if ( $type !~ m/DUPLICATE/ ) {
        $whose_data{'stu'} = get_UUID( 'stu', $attributes{'sourceStorageUnitName'} );
      }
    }
    else {
      $whose_data{'stu'} = get_UUID( 'stu', $attributes{'destinationStorageUnitName'} );
    }

    if ( $fragment->{'mediaDesc'} ) {
      my $media = ( split /;/, $fragment->{'mediaDesc'} )[-2];
      $media =~ s/\\+$//;
      # mediaDesc carries either a disk volume name or a tape barcode (e.g.
      # "000530L5"). Tape CONF is keyed by mediaId ("000530"), so we translate
      # via the barcode index built during collect_conf_tape_media; raw value
      # is the fallback for installs where mediaDesc happens to carry mediaId.
      my $tape_media_id = $tape_barcode_to_id{$media} // $media;
      my $vol_uuid  = get_UUID( 'volume', $media );
      my $tape_uuid = get_UUID( 'tape',   $tape_media_id );
      if ( exists $data{'CONF'}{'volume'}{$vol_uuid} ) {
        $whose_data{'volume'} = $vol_uuid;
      }
      if ( exists $data{'CONF'}{'tape'}{$tape_uuid} ) {
        $whose_data{'tape'} = $tape_uuid;

        # Library-level aggregate: full job throughput attributed to the
        # library that owns this tape.
        my $tape_ref = $data{'CONF'}{'tape'}{$tape_uuid};
        if ( defined $tape_ref->{'robot_id'} ) {
          my $lib_uuid = get_UUID( 'tapelibrary', $tape_ref->{'robot_id'} );
          if ( exists $data{'CONF'}{'tapelibrary'}{$lib_uuid} ) {
            $whose_data{'tapelibrary'} = $lib_uuid;
          }
        }
      }
    }

    add_perf_data( $transfer_rate, $rw_type, \%whose_data, 0, $attributes_ref );

    # Tape drive fan-out: NetBackup REST API does not expose which drive
    # served a given job, so we distribute the throughput evenly across all
    # enabled drives of the library the tape belongs to. This is an
    # approximation; library-level aggregate (above) is exact.
    if ( $transfer_rate && defined $whose_data{'tapelibrary'} ) {
      my $tape_ref = $data{'CONF'}{'tape'}{ $whose_data{'tape'} };
      my $lib_key  = $tape_ref->{'robot_id'};
      my @enabled_drives;
      for my $drv_uuid ( keys %{ $data{'CONF'}{'tapedrive'} // {} } ) {
        my $d = $data{'CONF'}{'tapedrive'}{$drv_uuid};
        if ( ( $d->{'library_id'} // '' ) eq $lib_key && $d->{'enabled'} ) {
          push @enabled_drives, $drv_uuid;
        }
      }
      if ( @enabled_drives > 0 ) {
        my $per_drive = $transfer_rate / scalar(@enabled_drives);
        for my $drv (@enabled_drives) {
          my $p = ( $data{'PERF'}{'tapedrive'}{$drv}{$act_time} //= {} );
          if ( $rw_type eq 'w' ) {
            $p->{'write'} += $per_drive;
          }
          elsif ( !$rw_type || $rw_type eq 'r' ) {
            $p->{'read'} += $per_drive;
          }
          $p->{'data_rate'} += $per_drive;
        }
      }
    }
  }
  else {
    active_job_data( $job_id, "r", 0 );
  }
}

sub active_job_data {
  my ( $job_id, $rw_type, $active, $transferred ) = ( shift, shift, shift, shift );
  my $result = 0;

  if ( exists $job_file{'active'}{$job_id}{$rw_type} ) {
    $result = $job_file{active}{$job_id}{$rw_type};
  }

  if ($active) {
    $job_file{active}{$job_id}{$rw_type} = $transferred;
  }
  else {
    delete $job_file{active}{$job_id};
  }
  return $result;
}

sub get_name_from_path {
  my $value = shift;
  if ( defined($value) ) {
    $value = ( split( /:/, $value ) )[1];
  }
  return $value;
}

# standardizes health_status: OK -> ok, Warning -> warning, everything else to error
sub normalize_health_status {
  my $value = shift;
  my $state;
  if ( defined($value) ) {
    if ( $value =~ /^OK/i or $value =~ /^UP/i or $value =~ /^ACTIVE/i or $value =~ /^AVAILABLE/i ) {
      $state = "ok";
    }
    elsif ( $value =~ /warning/i
         or $value =~ /^FROZEN/i
         or $value =~ /^SUSPENDED/i
         or $value =~ /^FULL/i
         or $value =~ /^IMPORTED/i ) {
      $state = "warning";
    }
    else {
      $state = "error";
    }
  }
  return $state;
}

# encrypts the unique call to Xormon::create_hash_key and returns the unique uuid
sub get_UUID {
  my $subsystem = shift;
  my $id        = shift;
  my $uuid;
  if ( defined($subsystem) and defined($id) ) {
    if ( !defined( $uuid_cache{$subsystem}{$id} ) ) {
      $uuid = lc( Xormon::create_hash_key( $cfg->{'hostcfg_id'} . $subsystem . $id ) );
      $uuid_cache{$subsystem}{$id} = $uuid;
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

sub get_item_ref {
  my $root      = shift;
  my $subsystem = shift;
  my $id        = shift;
  my $ref       = undef;
  my $uuid      = get_UUID( $subsystem, $id );
  if ( defined($uuid) ) {
    $ref = $data{$root}{$subsystem}{$uuid};
  }
  if ( !defined($ref) and defined($subsystem) and defined($uuid) ) {
    $data{$root}{$subsystem}{$uuid} = {};
    $ref = $data{$root}{$subsystem}{$uuid};
  }
  return $ref;
}

sub add_perf_data {
  my ( $transfer_rate, $rw_type, $whose_data_ref, $active, $job_attributes_ref ) = @_;
  foreach my $subsystem_name ( keys %{$whose_data_ref} ) {
    my $item_uuid = $whose_data_ref->{$subsystem_name};
    next if !$item_uuid;
    if ( !$active ) {

      # job status
      if ( $job_attributes_ref->{'status'} == 0 ) {
        $data{'PERF'}{$subsystem_name}{$item_uuid}{$act_time}{'jobs_success'}++;
      }
      elsif ( $job_attributes_ref->{'status'} > 1 ) {
        $data{'PERF'}{$subsystem_name}{$item_uuid}{$act_time}{'jobs_fail'}++;
      }
    }

    if ($transfer_rate) {
      ## write
      if ( $rw_type eq 'w' ) {
        $data{'PERF'}{$subsystem_name}{$item_uuid}{$act_time}{'write'} += $transfer_rate;
      }

      ## read
      if ( !$rw_type || $rw_type eq 'r' ) {
        $data{'PERF'}{$subsystem_name}{$item_uuid}{$act_time}{'read'} += $transfer_rate;
      }

      # data rate
      $data{'PERF'}{$subsystem_name}{$item_uuid}{$act_time}{'data_rate'} += $transfer_rate;
    }
  }
}

sub gen_health_status {
  for my $subsystem_name ( keys( %{ $data{'CONF'} } ) ) {
    for my $uuid ( keys( %{ $data{'CONF'}{$subsystem_name} } ) ) {
      if ( exists( $data{'CONF'}{$subsystem_name}{$uuid}{'status'} ) ) {
        my %out;
        $out{'item_id'} = $uuid;
        $out{'status'}  = $data{'CONF'}{$subsystem_name}{$uuid}{'status'} if defined( $data{'CONF'}{$subsystem_name}{$uuid}{'status'} );
        push( @{ $data{"health_status"} }, \%out );
      }
    }
  }
}

sub gen_architecture {
  my %arch = (
    "hw_type"    => 'netbackup',
    "subsystem"  => "device",
    "hostcfg_id" => $cfg->{'hostcfg_id'},
    "item_id"    => $cfg->{'hostcfg_id'},
    "label"      => $cfg->{'hostalias'},
    "parents"    => [],
  );
  push( @{ $data{'architecture'} }, \%arch );

  # Every edge is expressed exclusively via the child's `parents` array, never
  # via a parent's `children` array. The backend builds one item_relation row
  # per (parent, child); emitting the same edge from both ends (children[] on
  # the parent AND parents[] on the child) produces two rows with the same
  # conflict target and makes the architecture upsert fail with
  # "ON CONFLICT DO UPDATE command cannot affect row a second time".
  # For relationships discovered while iterating the PARENT (e.g. an STU that
  # references its media servers / pool), record the link here and fold it
  # into the child's parents[] in a post-pass below.
  my %extra_parents;    # child_uuid => [ parent_uuid, ... ]

  for my $subsystem_name ( keys( %{ $data{'CONF'} } ) ) {
    if ( $subsystem_name ne 'device' ) {
      for my $uuid ( keys( %{ $data{'CONF'}{$subsystem_name} } ) ) {
        my $item_ref  = $data{'CONF'}{$subsystem_name}{$uuid};
        my %arch_item = (
          "hw_type"    => 'netbackup',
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
          $arch_item{'label'} = $uuid;
        }
        if ( $subsystem_name eq 'stu' ) {
          # STU is the parent of its media servers and pool. Record the links
          # as the child's extra parent (the STU's uuid) rather than the STU's
          # children, so every edge is one-directional (parents only).
          if ( ref( $item_ref->{'server'} ) eq 'ARRAY' ) {
            for my $media_server ( @{ $item_ref->{'server'} } ) {
              my $media_server_uuid = get_UUID( "mediaserver", $media_server );
              if ( exists $data{'CONF'}{'mediaserver'}{$media_server_uuid} ) {
                push( @{ $extra_parents{$media_server_uuid} }, $uuid );
              }
            }
          }
          if ( defined( $item_ref->{'mapp'} ) and defined( $item_ref->{'type'} ) ) {
            if ( $item_ref->{'type'} eq 'pool' ) {
              my $pool_uuid = get_UUID( "pool", $item_ref->{'mapp'} );
              push( @{ $extra_parents{$pool_uuid} }, $uuid );
            }
          }
        }
        if ( $subsystem_name eq 'volume' ) {
          my $item_uuid;
          if ( defined( $item_ref->{'pool_name'} ) ) {
            $item_uuid = get_UUID( "pool", $item_ref->{'pool_name'} );
            push( @{ $arch_item{'parents'} }, $item_uuid );
          }
          if ( defined( $item_ref->{'host'} ) ) {
            $item_uuid = get_UUID( "host", $item_ref->{'host'} );
            push( @{ $arch_item{'parents'} }, $item_uuid );
          }
        }
        if ( $subsystem_name eq 'tape' ) {
          # tape parents: device + tape pool + tape library (if known)
          if ( defined( $item_ref->{'pool_name'} ) ) {
            my $pool_uuid = get_UUID( "tapepool", $item_ref->{'pool_name'} );
            if ( exists $data{'CONF'}{'tapepool'}{$pool_uuid} ) {
              push( @{ $arch_item{'parents'} }, $pool_uuid );
            }
          }
          if ( defined( $item_ref->{'robot_id'} ) ) {
            my $lib_uuid = get_UUID( "tapelibrary", $item_ref->{'robot_id'} );
            if ( exists $data{'CONF'}{'tapelibrary'}{$lib_uuid} ) {
              push( @{ $arch_item{'parents'} }, $lib_uuid );
            }
          }
        }
        if ( $subsystem_name eq 'tapedrive' ) {
          # tape drive parent: device + library it belongs to
          if ( defined( $item_ref->{'library_id'} ) ) {
            my $lib_uuid = get_UUID( "tapelibrary", $item_ref->{'library_id'} );
            if ( exists $data{'CONF'}{'tapelibrary'}{$lib_uuid} ) {
              push( @{ $arch_item{'parents'} }, $lib_uuid );
            }
          }
        }
        push( @{ $data{'architecture'} }, \%arch_item );
      }
    }
  }

  # Fold parent-discovered links (e.g. STU -> media server / pool) into the
  # child's parents[] array, deduplicating so the same edge is never listed
  # twice. No `children` arrays are produced anywhere, so the backend emits
  # exactly one item_relation per edge.
  my %arch_by_id = map { $_->{'item_id'} => $_ } @{ $data{'architecture'} };
  for my $child_uuid ( keys %extra_parents ) {
    my $child = $arch_by_id{$child_uuid} or next;
    $child->{'parents'} //= [];
    for my $parent_uuid ( @{ $extra_parents{$child_uuid} } ) {
      next if grep { $_ eq $parent_uuid } @{ $child->{'parents'} };
      push @{ $child->{'parents'} }, $parent_uuid;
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

sub add_capacity_to_perf {
  for my $subsystem_name ( 'stu', 'pool', 'volume' ) {
    for my $uuid ( keys( %{ $data{'CONF'}{$subsystem_name} } ) ) {
      $data{'PERF'}{$subsystem_name}{$uuid}{$act_time}{'capacity_total'} = $data{'CONF'}{$subsystem_name}{$uuid}{'capacity_total'};
      $data{'PERF'}{$subsystem_name}{$uuid}{$act_time}{'capacity_used'}  = $data{'CONF'}{$subsystem_name}{$uuid}{'capacity_used'};
      $data{'PERF'}{$subsystem_name}{$uuid}{$act_time}{'capacity_free'}  = $data{'CONF'}{$subsystem_name}{$uuid}{'capacity_free'};
      $data{'PERF'}{$subsystem_name}{$uuid}{$act_time}{'jobs_fail'}    += 0;
      $data{'PERF'}{$subsystem_name}{$uuid}{$act_time}{'jobs_success'} += 0;
      $data{'PERF'}{$subsystem_name}{$uuid}{$act_time}{'data_rate'}    += 0;
      $data{'PERF'}{$subsystem_name}{$uuid}{$act_time}{'read'}         += 0;
      $data{'PERF'}{$subsystem_name}{$uuid}{$act_time}{'write'}        += 0;
    }
  }

  # host (storage server): MSDP capacity + dedup ratio go to PERF so we can
  # trend pool fill and dedup efficiency over time.
  for my $uuid ( keys %{ $data{'CONF'}{'host'} } ) {
    my $c = $data{'CONF'}{'host'}{$uuid};
    my $p = ( $data{'PERF'}{'host'}{$uuid}{$act_time} //= {} );
    $p->{'capacity_total'}  = $c->{'capacity_total'}  // 0;
    $p->{'capacity_used'}   = $c->{'capacity_used'}   // 0;
    $p->{'capacity_free'}   = $c->{'capacity_free'}   // 0;
    $p->{'dedup_ratio'}     = $c->{'msdp_dedup_ratio'} if defined $c->{'msdp_dedup_ratio'};
    $p->{'catalog_size'}    = $c->{'msdp_catalog_size'} if defined $c->{'msdp_catalog_size'};
    $p->{'catalog_files'}   = $c->{'msdp_catalog_files'} if defined $c->{'msdp_catalog_files'};
  }

  # tape: snapshot lifetime counters (Xormon UI can compute deltas if needed)
  for my $uuid ( keys( %{ $data{'CONF'}{'tape'} } ) ) {
    my $c = $data{'CONF'}{'tape'}{$uuid};
    my $p = ( $data{'PERF'}{'tape'}{$uuid}{$act_time} //= {} );
    $p->{'mounts'}      = $c->{'mounts'}      // 0;
    $p->{'used'}        = $c->{'used'}        // 0;
    $p->{'images'}      = $c->{'images'}      // 0;
    $p->{'restores'}    = $c->{'restores'}    // 0;
    $p->{'utilization'} = $c->{'utilization'} // 0;
  }

  # tapepool: count tapes per pool (and how many are healthy/active)
  my %pool_count;
  my %pool_active;
  for my $tape_ref ( values %{ $data{'CONF'}{'tape'} // {} } ) {
    my $pool = $tape_ref->{'pool_name'};
    next if !defined $pool;
    $pool_count{$pool}++;
    $pool_active{$pool}++ if ( ( $tape_ref->{'status'} // '' ) eq 'ok' );
  }
  for my $pool_uuid ( keys %{ $data{'CONF'}{'tapepool'} } ) {
    my $pool_ref = $data{'CONF'}{'tapepool'}{$pool_uuid};
    my $name = $pool_ref->{'name'};
    $data{'PERF'}{'tapepool'}{$pool_uuid}{$act_time}{'tape_count'}  = $pool_count{$name}  // 0;
    $data{'PERF'}{'tapepool'}{$pool_uuid}{$act_time}{'tape_active'} = $pool_active{$name} // 0;
  }

  # tapelibrary: drive_count + tape_count are already on CONF — copy to PERF.
  for my $uuid ( keys %{ $data{'CONF'}{'tapelibrary'} } ) {
    $data{'PERF'}{'tapelibrary'}{$uuid}{$act_time}{'drive_count'} = $data{'CONF'}{'tapelibrary'}{$uuid}{'drive_count'} // 0;
    $data{'PERF'}{'tapelibrary'}{$uuid}{$act_time}{'tape_count'}  = $data{'CONF'}{'tapelibrary'}{$uuid}{'tape_count'}  // 0;
  }

  # tapedrive: ensure a PERF row exists every cycle even when no job touches
  # the drive — otherwise the item never appears in time-series queries.
  # read/write/data_rate are populated from job_complete fan-out; mounts is
  # the lifetime tape-mounted time in seconds parsed from mountTime.
  for my $uuid ( keys %{ $data{'CONF'}{'tapedrive'} } ) {
    my $c = $data{'CONF'}{'tapedrive'}{$uuid};
    my $p = ( $data{'PERF'}{'tapedrive'}{$uuid}{$act_time} //= {} );
    $p->{'read'}      //= 0;
    $p->{'write'}     //= 0;
    $p->{'data_rate'} //= 0;
    $p->{'mounts'}      = $c->{'mount_seconds'} // 0;
  }
}

sub collect_alert() {
  my %api_data = %{ $api_client->run('/eventlog/notifications') };
  if ( ref( \%api_data ) eq 'HASH' ) {
    for my $alert ( @{ $api_data{'data'} } ) {
      my %out;
      $out{'id'}      = $alert->{'id'};
      $out{'time'}    = str2time( $alert->{'attributes'}{'createdDateTime'} );
      $out{'level'}   = $alert->{'attributes'}{'severity'};
      $out{'message'} = $alert->{'attributes'}{'displayString'};
      push( @{ $data{'alert'} }, \%out );
    }
  }
}

sub agregate_device {
  my %out;
  for my $pool_id ( keys %{ $data{'PERF'}{'pool'} } ) {
    for my $time ( keys %{ $data{'PERF'}{'pool'}{$pool_id} } ) {
      my $pool_ref = $data{'PERF'}{'pool'}{$pool_id}{$time};
      $out{'capacity_total'} += $pool_ref->{'capacity_total'};
      $out{'capacity_used'}  += $pool_ref->{'capacity_used'};
      $out{'capacity_free'}  += $pool_ref->{'capacity_free'};
      $out{'jobs_success'}   += $pool_ref->{'jobs_success'};
      $out{'jobs_fail'}      += $pool_ref->{'jobs_fail'};
      $out{'data_rate'}      += $pool_ref->{'data_rate'};
      $out{'read'}           += $pool_ref->{'read'};
      $out{'write'}          += $pool_ref->{'write'};
    }
  }

  $data{'PERF'}{'device'}{ $cfg->{'hostcfg_id'} }{$act_time} = \%out;
  $data{'CONF'}{'device'}{ $cfg->{'hostcfg_id'} }{'id'}      = $cfg->{'hostalias'};
  $data{'CONF'}{'device'}{ $cfg->{'hostcfg_id'} }{'name'}    = $cfg->{'hostalias'};
  $data{'CONF'}{'device'}{ $cfg->{'hostcfg_id'} }{'capacity_total'} += $out{'capacity_total'} // 0;
  $data{'CONF'}{'device'}{ $cfg->{'hostcfg_id'} }{'capacity_used'}  += $out{'capacity_used'}  // 0;
  $data{'CONF'}{'device'}{ $cfg->{'hostcfg_id'} }{'capacity_free'}  += $out{'capacity_free'}  // 0;
  $data{'CONF'}{'device'}{ $cfg->{'hostcfg_id'} }{'events'} = JSON::to_json( $data{'alert'} );

  # Aggregate health status from child subsystems (highest severity wins)
  my %score = ( 'error' => 3, 'warning' => 2, 'ok' => 1 );
  my $device_status;
  my $device_score = 0;
  for my $subsystem_name ( 'host', 'pool', 'volume', 'stu', 'mediaserver' ) {
    for my $uuid ( keys %{ $data{'CONF'}{$subsystem_name} } ) {
      my $child_status = $data{'CONF'}{$subsystem_name}{$uuid}{'status'};
      if ( defined($child_status) && defined( $score{$child_status} ) ) {
        if ( $score{$child_status} > $device_score ) {
          $device_score  = $score{$child_status};
          $device_status = $child_status;
        }
      }
    }
  }
  $data{'CONF'}{'device'}{ $cfg->{'hostcfg_id'} }{'status'} = $device_status if defined($device_status);
}

sub aggregate_host_pool_from_volume {
  for my $volume_uuid ( keys %{ $data{'CONF'}{'volume'} } ) {
    my $volume_ref = $data{'CONF'}{'volume'}{$volume_uuid};

    # Process subsystems (host and pool)
    my @subsystems;
    if ( defined( $volume_ref->{'host'} ) ) {
      push @subsystems, { subsystem => 'host', name => $volume_ref->{'host'} };
    }
    if ( defined( $volume_ref->{'pool_name'} ) ) {
      push @subsystems, { subsystem => 'pool', name => $volume_ref->{'pool_name'} };
    }

    # If subsystems are not defined, continue to the next
    unless (@subsystems) {
      next;
    }

    # Iteration through all subsystems
    foreach my $subsystem_data (@subsystems) {
      my $subsystem = $subsystem_data->{'subsystem'};
      my $name      = $subsystem_data->{'name'};

      my $target_uuid = get_UUID( $subsystem, $name );

      if ( !defined( $data{'PERF'}{$subsystem}{$target_uuid}{$act_time} ) ) {
        $data{'PERF'}{$subsystem}{$target_uuid}{$act_time} = {};
      }

      my $target_ref      = $data{'PERF'}{$subsystem}{$target_uuid}{$act_time};
      my $volume_perf_ref = $data{'PERF'}{'volume'}{$volume_uuid}{$act_time};

      $target_ref->{'data_rate'}    += $volume_perf_ref->{'data_rate'};
      $target_ref->{'read'}         += $volume_perf_ref->{'read'};
      $target_ref->{'write'}        += $volume_perf_ref->{'write'};
      $target_ref->{'jobs_success'} += $volume_perf_ref->{'jobs_success'};
      $target_ref->{'jobs_fail'}    += $volume_perf_ref->{'jobs_fail'};
    }
  }
}

# the connection test performs a basic query using uemcli to determine if there is a functional connection to the device
sub test_connection {
  my $test     = shift;
  my %api_data = %{ $api_client->run('/config/hosts') };
  $logger->info( "TEST: status: " . $api_client->get_status_line() );

  # Check for authentication errors
  if ( $api_client->is_auth_error() ) {
    my $error = $api_client->get_error_message() . "\n";
    $error .= "Please verify username and password in the configuration.";
    $test->addSection( "Connection test", 0, $error );
    $logger->error("TEST: Connection test ERROR: $error");
    return 0;
  }

  if ( %api_data and defined( $api_data{'hosts'}[0] ) ) {
    my $first_host = $api_data{'hosts'}[0];
    my $message    = "hostname: " . $first_host->{'hostName'} . "\n version: " . $first_host->{'nbuVersion'};
    $test->addSection( "Connection test", 1, $message );
    $logger->info("TEST: Connection test OK: $message");
    return 1;
  }
  elsif ( defined( $api_data{'errorCode'} ) ) {
    my $errorcode    = $api_data{'errorCode'}    // '';
    my $errormessage = $api_data{'errorMessage'} // '';
    my $errordetails = ref $api_data{'errorDetails'} eq 'ARRAY' ? join( "\n", @{ $api_data{'errorDetails'} } ) : '';
    my $error        = "error: " . $errorcode . " - " . $errormessage . "\n" . $errordetails;
    $test->addSection( "Connection test", 0, $error );
    $logger->error("TEST: Connection test ERROR: $error");
    return 0;
  }
  else {
    my $error = "Error: Not an expected Netbackup API response";
    if ( $api_client->get_status_code() == 500 ) {
      my $proto = $api_client->get_proto();
      my $new_proto;
      if ( $proto eq 'http' ) {
        $new_proto = 'https';
      }
      else {
        $new_proto = 'http';
      }
      $api_client->set_proto($new_proto);
      $api_client->login();
      %api_data = %{ $api_client->run('/config/hosts') };
      if ( %api_data and defined( $api_data{'hosts'}[0] ) ) {
        $error .= "\nThe server did not respond over " . uc($proto) . ", but " . uc($new_proto) . " works. Please adjust the protocol in the configuration.";
      }
      $api_client->set_proto($proto);
      $api_client->login();
    }
    $test->addSection( "Connection test", 0, $error );
    $logger->error("TEST: Connection test ERROR: $error");
    return 0;
  }
}

# the connection test performs a basic query using uemcli to determine if there is a functional connection to the device
sub test_ip_connection {
  my $test   = shift;
  my $config = shift;

  my ( $code, $text ) = Xormon::conntest_tcp(
    $config->{'apiHost'},
    defined( $cfg->{'apiPort'} ) ? $cfg->{'apiPort'} : 1556
  );
  $test->addSection( "Device network connection", $code, $text );
  if ( $code != 0 ) {
    $logger->info("TEST: Device network connection OK, $code, $text");
    return 1;
  }
  else {
    $logger->error("TEST: Device network connection ERROR, $code, $text");
    return 0;
  }
}

# test whether unity is configured
sub test_configuration {
  my $test      = shift;
  my $config    = shift;                                        # test configuration values
  my @variables = ( "apiHost", "proto", "isKey" );
  if ( $config->{'isKey'} ) {
    push( @variables, "apiKey" );
  }
  else {
    push( @variables, "apiUsername", "apiPassword", 'domainType', 'domainName' );
  }
  foreach my $variable (@variables) {
    unless ( defined $config->{$variable} && $config->{$variable} ne '' ) {
      $test->addSection( "Configuration check", 0, "Cannot continue, $variable is not configured!" );
      $logger->error("TEST: Configuration check ERROR - Cannot continue, $variable is not configured! ");
      return 0;
    }
  }
  $test->addSection( "Configuration check", 1, "" );
  $logger->info('TEST: Configuration check OK');
  return 1;
}

sub parse_elapsed_time {
  my $elapsed = shift;
  return 0 unless defined $elapsed;
  if ( $elapsed =~ /^P/ ) {
    my $total = 0;
    $total += $1 * 3600 if $elapsed =~ /T.*?(\d+)H/;
    $total += $1 * 60   if $elapsed =~ /T.*?(\d+)M/;
    $total += $1        if $elapsed =~ /T.*?(\d+)S/;
    return $total;
  }
  return int($elapsed);
}

sub get_custom_tables {
  return $data{'custom_tables'};
}

sub collect_job_details {
  my $window = shift;
  my %window_hours = ( day => 24, week => 168, month => 720 );
  my $hours = $window_hours{$window} // 24;

  my $start_unix    = time() - $hours * 3600;
  my $start_iso     = strftime( '%Y-%m-%dT%H:%M:%SZ', gmtime($start_unix) );
  ( my $start_iso_enc = $start_iso ) =~ s/:/\%3A/g;

  my @jobs;
  my $offset    = 0;
  my $limit     = 1000;
  my $max_pages = 100;
  my $page      = 0;

  while ( $page < $max_pages ) {
    $page++;
    my $url = sprintf(
      '/admin/jobs?page%%5Blimit%%5D=%d&page%%5Boffset%%5D=%d&filter=startTime+gt+%s',
      $limit, $offset, $start_iso_enc
    );
    my %api_data = %{ $api_client->run($url) };
    last unless ref( $api_data{'data'} ) eq 'ARRAY';
    my @batch = @{ $api_data{'data'} };
    last unless @batch;

    for my $job (@batch) {
      next unless ref( $job->{'attributes'} ) eq 'HASH';
      my %attr = %{ $job->{'attributes'} };
      next unless ( $attr{'state'} // '' ) eq 'DONE';

      my $policy_uuid    = get_UUID( 'policy', $attr{'policyName'} // '' );
      my $raw_storage    = $data{'CONF'}{'policy'}{$policy_uuid}{'storage'} // '';
      my $policy_storage = ref($raw_storage) eq 'ARRAY'
        ? ( $raw_storage->[0] // '' )
        : ( split( /,\s*/, $raw_storage ) )[0] // '';
      my $lifecycle      = ( $policy_storage && exists $slp_set{$policy_storage} ) ? $policy_storage : '';

      push @jobs, {
        client_name      => $attr{'clientName'}  // '',
        job_type         => $attr{'jobType'}      // '',
        policy_name      => $attr{'policyName'}   // '',
        lifecycle_policy => $lifecycle,
        schedule_type    => $attr{'scheduleType'} // '',
        schedule_name    => $attr{'scheduleName'} // '',
        start_time       => $attr{'startTime'} ? ( str2time( $attr{'startTime'} ) // 0 ) : 0,
        end_time         => $attr{'endTime'}   ? ( str2time( $attr{'endTime'} )   // 0 ) : 0,
        duration         => parse_elapsed_time( $attr{'elapsedTime'} ),
      };
    }

    last if scalar(@batch) < $limit;
    $offset += $limit;
  }

  $data{'custom_tables'}{ $cfg->{'hostcfg_id'} }{ 'jobtable_' . $window } = encode_json( \@jobs );
  $logger->info( "collect_job_details($window): " . scalar(@jobs) . " jobs" );
}

1;
