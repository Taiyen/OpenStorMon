package FirewallCisco;

use strict;
use warnings;

use FindBin;
use lib "$FindBin::Bin/"; # use lib in this folder
use lib "../../../perl-modules";
use Data::Dumper;
use Xormon;
use JSON qw(encode_json decode_json);
use SNMP_lib;
use Math::BigInt;
use XormonLogger;

my $xormon;
my $cfg;
my $wrkdir;
my $logger;

my %data;
my %conf;
my $sess;

my $cfg_time              = 1;
my $act_time              = "";
my $sample_rate           = 300;
my $debug                 = "";
my $snmp_request_sleep    = 1;
my $snmp_gettable_timeout = 120;
my $device_data           = {};

my $fw_uuid;
my $fw_name;

my $mib_compatibility;
my $conf_interval = 1 * 60 * 60; # default 1 hours

my %debug_t;

# debug modes
#
# debug=1
# show how long takes data collection and processing
#
# debug=data
# show all collected data (%data dump)
#
# debug=3
# debug=1 + debug=data + extra OID exploration (use at customer site to discover available metrics)

# CISCO-FIREWALL-MIB cfwConnectionStatValue
# indexed as cfwHWType.cfwConnectionStatType
use constant CFW_HW_TYPE_FIREWALL => 40; # firewall engine
use constant CFW_CONN_ACTIVE      => 5;  # current active connections
use constant CFW_CONN_RATE_1MIN   => 6;  # connections/sec last minute
use constant CFW_CONN_MAX         => 7;  # max connections ever
use constant CFW_CONN_HALF_OPEN   => 8;  # half-open connections
use constant CFW_DROP_RATE_1MIN   => 14; # drop rate
use constant CFW_FW_DROP          => 16; # firewall policy drops

# HOST-RESOURCES-MIB hrStorageType OID suffix for physical RAM
use constant HR_STORAGE_RAM_OID   => '1.3.6.1.2.1.25.2.1.2';

sub collect {
  $xormon   = shift;
  $cfg      = shift;
  $wrkdir   = shift;
  $act_time = time();

  #
  # test main variables
  #
  $fw_uuid = ( exists $cfg->{'hostcfg_id'} ) ? $cfg->{'hostcfg_id'} : Xormon::error("Cannot continue, 'hostcfg_id' is not configured!") && return "error";
  $fw_name = ( exists $cfg->{'hostalias'} )  ? $cfg->{'hostalias'}  : Xormon::error("Cannot continue, 'hostalias' is not configured!")  && return "error";
  $logger  = XormonLogger->new( 'firewallcisco', $cfg->{hostcfg_id}, $cfg->{hostalias} );

  #
  # additional variables
  #
  if ( exists $cfg->{'snmp_request_sleep'} && Xormon::isdigit($cfg->{'snmp_request_sleep'}) ) {
    $snmp_request_sleep = $cfg->{'snmp_request_sleep'};
    $logger->info("snmp_request_sleep=$snmp_request_sleep");
  }
  if ( exists $cfg->{'snmp_gettable_timeout'} && Xormon::isdigit($cfg->{'snmp_gettable_timeout'}) ) {
    $snmp_gettable_timeout = $cfg->{'snmp_gettable_timeout'};
    $logger->info("snmp_gettable_timeout=$snmp_gettable_timeout");
  }
  if ( exists $cfg->{'conf_interval'} && Xormon::isdigit($cfg->{'conf_interval'}) && $cfg->{'conf_interval'} < 25 ) {
    $logger->info("conf_interval=$cfg->{'conf_interval'}");
    $conf_interval = $cfg->{'conf_interval'} * 60 * 60;
  }
  if ( exists $cfg->{'debug'} && $cfg->{'debug'} ne '' ) {
    $debug = $cfg->{'debug'};
    $logger->info("DEBUG MODE: debug=$debug");
  }
  else {
    $debug = "";
  }

  #
  # get microservice data for this device
  #
  $device_data = $xormon->getData();
  debug_time_start("total");

  #
  # check if it is time to collect configuration
  #
  if ( exists $device_data->{last_conf_timestamp} && time() - $device_data->{last_conf_timestamp} < $conf_interval ) {
    $cfg_time = 0;
  }
  if ( exists $device_data->{mib_compatibility} ) {
    $mib_compatibility = $device_data->{mib_compatibility};
  }

  #
  # initialize SNMP
  #
  debug_time_start("initialize SNMP");
  SNMP_lib::initialize_snmp($cfg);
  SNMP_lib::initialize_mibs('firewallcisco');
  $sess = SNMP_lib::new_session();

  unless ( defined $sess ) {
    $xormon->isConnected(0, "Unable to set session! Most probably firewall issue.");
    $xormon->hasData(-1);
    $logger->error("Unable to set session! Exiting...") && return "error";
  }
  debug_time_end("initialize SNMP");

  #
  # check MIB compatibility (only once per conf_interval)
  #
  if ( $cfg_time ) {
    debug_time_start("check mib compatibility");
    $logger->info("check_mib_compatibility: START");
    $mib_compatibility = SNMP_lib::check_mib_compatibility("firewallcisco");
    $logger->info("check_mib_compatibility: END");
    $device_data->{mib_compatibility} = $mib_compatibility;
    debug_time_end("check mib compatibility");
  }

  #
  # connection test
  #
  debug_time_start("connection test");
  my ( $conn_status, $reason ) = SNMP_lib::collect_lan( \%data, $sess, 'configuration', 'sysName', '', 1 );
  if ( $conn_status ) {
    $xormon->isConnected(1);
  }
  else {
    $xormon->isConnected(0, $reason);
    $xormon->hasData(-1);
    $logger->error($reason);
    $logger->error("Connection to the firewall doesn't work! Exiting...") && return "error";
  }
  debug_time_end("connection test");

  #
  # performance data
  #
  collect_perf();
  collect_debug3() if $debug eq "3";

  my $perf_out = prepare_perf();

  debug_time_start("save perf");
  my $rc     = $xormon->saveJSON2($perf_out);
  my $status = "error";
  if ( defined $rc ) {
    $logger->info("save perf: $rc");
    if ( $rc eq "201" ) {
      $status = "successful";
    }
    elsif ( $rc eq "401" ) {
      $status = "unauthorized";
    }
    else {
      $status = "error";
    }
  }
  else {
    $logger->info("save perf: UN");
  }

  if ( $status eq "successful" ) { $xormon->hasData(1); }
  else                           { $xormon->hasData(0, "no available stats: $status"); }
  debug_time_end("save perf");

  #
  # health status
  #
  health_status();

  #
  # configuration data (once per conf_interval)
  #
  if ( $cfg_time ) {
    collect_conf();
    send_conf();
    $device_data->{last_conf_timestamp} = time();
  }

  #
  # save microservice state for this device
  #
  $xormon->saveData(\%{ $device_data });

  if ( $debug eq "data" || $debug eq "3" ) {
    $logger->info(Dumper \%data);
  }

  debug_time_end("total");

  return $status;
}

sub collect_perf {
  debug_time_start("collect_perf");

  # interfaces via IF-MIB
  debug_time_start("collect_perf interfaces");
  SNMP_lib::collect_lan( \%data, $sess, 'ports', 'ifName' );
  if ( $snmp_request_sleep ) { sleep($snmp_request_sleep); }

  my @if_columns = ( 'ifType', 'ifOperStatus', 'ifAdminStatus', 'ifHighSpeed', 'ifAlias',
                     'ifOutUcastPkts', 'ifInUcastPkts', 'ifOutErrors', 'ifInErrors',
                     'ifOutDiscards', 'ifInDiscards', 'ifHCOutOctets', 'ifHCInOctets' );
  foreach my $col ( @if_columns ) {
    SNMP_lib::collect_lan( \%data, $sess, 'ports', $col );
    if ( $snmp_request_sleep ) { sleep($snmp_request_sleep); }
  }
  debug_time_end("collect_perf interfaces");

  # CPU — prefer CISCO-PROCESS-MIB, fallback to HOST-RESOURCES-MIB (FTD)
  debug_time_start("collect_perf CPU");
  if ( $mib_compatibility->{'CISCO-PROCESS-MIB'} ) {
    SNMP_lib::collect_lan( \%data, $sess, 'cpu', 'cpmCPUTotal5minRev' );
    if ( $snmp_request_sleep ) { sleep($snmp_request_sleep); }

    my @cpu_indexes = values %{ SNMP_lib::collect_lan( \%data, $sess, 'cpu', 'cpmCPUTotalPhysicalIndex' ) };
    if ( $snmp_request_sleep ) { sleep($snmp_request_sleep); }

    SNMP_lib::collect_selected( \%data, $sess, \@cpu_indexes, 'physical_entries', 'entPhysicalName' );
    if ( $snmp_request_sleep ) { sleep($snmp_request_sleep); }
  }
  elsif ( $mib_compatibility->{'HOST-RESOURCES-MIB'} ) {
    SNMP_lib::collect_lan( \%data, $sess, 'hr_processor', 'hrProcessorLoad' );
    if ( $snmp_request_sleep ) { sleep($snmp_request_sleep); }
  }
  debug_time_end("collect_perf CPU");

  # Memory — CISCO-ENHANCED-MEMPOOL-MIB (FTD/FPR), CISCO-MEMORY-POOL-MIB (ASA), fallback HOST-RESOURCES-MIB
  debug_time_start("collect_perf memory");
  if ( $mib_compatibility->{'CISCO-ENHANCED-MEMPOOL-MIB'} ) {
    SNMP_lib::collect_lan( \%data, $sess, 'cemp_memory', 'cempMemPoolName' );
    if ( $snmp_request_sleep ) { sleep($snmp_request_sleep); }
    SNMP_lib::collect_lan( \%data, $sess, 'cemp_memory', 'cempMemPoolUsed' );
    if ( $snmp_request_sleep ) { sleep($snmp_request_sleep); }
    SNMP_lib::collect_lan( \%data, $sess, 'cemp_memory', 'cempMemPoolFree' );
    if ( $snmp_request_sleep ) { sleep($snmp_request_sleep); }
  }
  elsif ( $mib_compatibility->{'CISCO-MEMORY-POOL-MIB'} ) {
    SNMP_lib::collect_lan( \%data, $sess, 'memory', 'ciscoMemoryPoolName' );
    if ( $snmp_request_sleep ) { sleep($snmp_request_sleep); }
    SNMP_lib::collect_lan( \%data, $sess, 'memory', 'ciscoMemoryPoolUsed' );
    if ( $snmp_request_sleep ) { sleep($snmp_request_sleep); }
    SNMP_lib::collect_lan( \%data, $sess, 'memory', 'ciscoMemoryPoolFree' );
    if ( $snmp_request_sleep ) { sleep($snmp_request_sleep); }
  }
  elsif ( $mib_compatibility->{'HOST-RESOURCES-MIB'} ) {
    SNMP_lib::collect_lan( \%data, $sess, 'hr_storage', 'hrStorageDescr' );
    if ( $snmp_request_sleep ) { sleep($snmp_request_sleep); }
    SNMP_lib::collect_lan( \%data, $sess, 'hr_storage', 'hrStorageType' );
    if ( $snmp_request_sleep ) { sleep($snmp_request_sleep); }
    SNMP_lib::collect_lan( \%data, $sess, 'hr_storage', 'hrStorageSize' );
    if ( $snmp_request_sleep ) { sleep($snmp_request_sleep); }
    SNMP_lib::collect_lan( \%data, $sess, 'hr_storage', 'hrStorageUsed' );
    if ( $snmp_request_sleep ) { sleep($snmp_request_sleep); }
    SNMP_lib::collect_lan( \%data, $sess, 'hr_storage', 'hrStorageAllocationUnits' );
    if ( $snmp_request_sleep ) { sleep($snmp_request_sleep); }
  }
  debug_time_end("collect_perf memory");

  # Firewall engine metrics (CISCO-FIREWALL-MIB — classic ASA)
  debug_time_start("collect_perf firewall engine");
  if ( $mib_compatibility->{'CISCO-FIREWALL-MIB'} ) {
    SNMP_lib::collect_lan( \%data, $sess, 'fw_stats',  'cfwConnectionStatValue' );
    if ( $snmp_request_sleep ) { sleep($snmp_request_sleep); }
    SNMP_lib::collect_lan( \%data, $sess, 'ha_status', 'cfwHardwareStatusValue' );
    if ( $snmp_request_sleep ) { sleep($snmp_request_sleep); }
  }

  # Firewall engine metrics — CISCO-UNIFIED-FIREWALL-MIB scalars (FTD/FPR, numeric OIDs)
  {
    my %cufw_oids = (
      active_connections => '1.3.6.1.4.1.9.9.491.1.1.1.6',
      connection_rate    => '1.3.6.1.4.1.9.9.491.1.1.1.10',
      max_connections    => '1.3.6.1.4.1.9.9.491.1.1.1.11',
      conn_drops         => '1.3.6.1.4.1.9.9.491.1.5.3.1.2',
    );
    foreach my $key ( sort keys %cufw_oids ) {
      my $vb  = new SNMP::Varbind([$cufw_oids{$key}]);
      my $val = $sess->getnext($vb);
      $data{cufw_global}{$key} = $val if defined $val && Xormon::isdigit($val);
      if ( $snmp_request_sleep ) { sleep($snmp_request_sleep); }
    }
  }
  debug_time_end("collect_perf firewall engine");

  # VPN - IPsec tunnels
  debug_time_start("collect_perf VPN");
  if ( $mib_compatibility->{'CISCO-IPSEC-FLOW-MONITOR-MIB'} ) {
    my $vb  = new SNMP::Varbind(['cipSecGlobalActiveTunnels']);
    my $val = $sess->getnext($vb);
    if ( defined $val && Xormon::isdigit($val) ) {
      $data{vpn_ipsec_global_count} = $val;
    }
    if ( $snmp_request_sleep ) { sleep($snmp_request_sleep); }

    SNMP_lib::collect_lan( \%data, $sess, 'vpn_tunnels', 'cipSecTunStatus' );
    if ( $snmp_request_sleep ) { sleep($snmp_request_sleep); }
    SNMP_lib::collect_lan( \%data, $sess, 'vpn_tunnels', 'cipSecTunInOctets' );
    if ( $snmp_request_sleep ) { sleep($snmp_request_sleep); }
    SNMP_lib::collect_lan( \%data, $sess, 'vpn_tunnels', 'cipSecTunOutOctets' );
    if ( $snmp_request_sleep ) { sleep($snmp_request_sleep); }
  }

  # VPN - IKE phase-1 tunnels (CISCO-IPSEC-FLOW-MONITOR-MIB)
  if ( $mib_compatibility->{'CISCO-IPSEC-FLOW-MONITOR-MIB'} ) {
    my $vb  = new SNMP::Varbind(['cikeGlobalActiveTunnels']);
    my $val = $sess->getnext($vb);
    if ( defined $val && Xormon::isdigit($val) ) {
      $data{vpn_ike_global_count} = $val;
    }
    if ( $snmp_request_sleep ) { sleep($snmp_request_sleep); }

    SNMP_lib::collect_lan( \%data, $sess, 'ike_tunnels', 'cikeTunInOctets' );
    if ( $snmp_request_sleep ) { sleep($snmp_request_sleep); }
    SNMP_lib::collect_lan( \%data, $sess, 'ike_tunnels', 'cikeTunOutOctets' );
    if ( $snmp_request_sleep ) { sleep($snmp_request_sleep); }
  }

  # VPN - Remote Access sessions
  if ( $mib_compatibility->{'CISCO-REMOTE-ACCESS-MONITOR-MIB'} ) {
    my $vb  = new SNMP::Varbind(['crasNumSessions']);
    my $val = $sess->getnext($vb);
    if ( defined $val && Xormon::isdigit($val) ) {
      $data{vpn_ra_sessions} = $val;
    }
    if ( $snmp_request_sleep ) { sleep($snmp_request_sleep); }

    # SSL VPN sessions (AnyConnect) — same counter, exposed at device level
    $data{ssl_vpn_sessions} = $data{vpn_ra_sessions} if defined $data{vpn_ra_sessions};
  }
  debug_time_end("collect_perf VPN");

  # NAT — CISCO-IP-NAT-MIB (numeric OIDs: cipNatTranslationTotal, cipNatNoTranslation)
  debug_time_start("collect_perf NAT");
  {
    # cipNatTranslationTotal: 1.3.6.1.4.1.9.9.86.1.1.2.0
    # cipNatNoTranslation:    1.3.6.1.4.1.9.9.86.1.1.4.0
    my %nat_oids = (
      nat_translations_total => '1.3.6.1.4.1.9.9.86.1.1.2',
      nat_no_translation     => '1.3.6.1.4.1.9.9.86.1.1.4',
    );
    foreach my $key ( sort keys %nat_oids ) {
      my $vb  = new SNMP::Varbind([$nat_oids{$key}]);
      my $val = $sess->getnext($vb);
      $data{nat_global}{$key} = $val if defined $val && Xormon::isdigit($val);
      if ( $snmp_request_sleep ) { sleep($snmp_request_sleep); }
    }
  }
  debug_time_end("collect_perf NAT");

  # BGP4-MIB — peer state and update counters
  debug_time_start("collect_perf BGP");
  if ( $mib_compatibility->{'BGP4-MIB'} ) {
    SNMP_lib::collect_lan( \%data, $sess, 'bgp_peers', 'bgpPeerState' );
    if ( $snmp_request_sleep ) { sleep($snmp_request_sleep); }
    SNMP_lib::collect_lan( \%data, $sess, 'bgp_peers', 'bgpPeerFsmEstablishedTime' );
    if ( $snmp_request_sleep ) { sleep($snmp_request_sleep); }
    SNMP_lib::collect_lan( \%data, $sess, 'bgp_peers', 'bgpPeerInUpdates' );
    if ( $snmp_request_sleep ) { sleep($snmp_request_sleep); }
    SNMP_lib::collect_lan( \%data, $sess, 'bgp_peers', 'bgpPeerOutUpdates' );
    if ( $snmp_request_sleep ) { sleep($snmp_request_sleep); }
    SNMP_lib::collect_lan( \%data, $sess, 'bgp_peers', 'bgpPeerRemoteAddr' );
    if ( $snmp_request_sleep ) { sleep($snmp_request_sleep); }
  }
  debug_time_end("collect_perf BGP");

  # QoS — CISCO-CBP-QOS-MIB (numeric OIDs — MIB not in local dir)
  debug_time_start("collect_perf QoS");
  # cbpQosCMPrePolicyByte64:  1.3.6.1.4.1.9.9.166.1.15.1.1.3
  # cbpQosCMPostPolicyByte64: 1.3.6.1.4.1.9.9.166.1.15.1.1.4
  # cbpQosCMDropByte64:       1.3.6.1.4.1.9.9.166.1.15.1.1.5
  # cbpQosObjectName:         1.3.6.1.4.1.9.9.166.1.5.1.1.3
  # cbpQosCFPObjectsType:     1.3.6.1.4.1.9.9.166.1.5.1.1.1
  {
    my %qos_stat_oids = (
      pre_bytes  => '1.3.6.1.4.1.9.9.166.1.15.1.1.3',
      post_bytes => '1.3.6.1.4.1.9.9.166.1.15.1.1.4',
      drop_bytes => '1.3.6.1.4.1.9.9.166.1.15.1.1.5',
    );
    my %qos_obj_oids = (
      obj_type => '1.3.6.1.4.1.9.9.166.1.5.1.1.1',
      obj_name => '1.3.6.1.4.1.9.9.166.1.5.1.1.3',
    );
    # test if QoS is available before walking
    my $test_vb  = new SNMP::Varbind(['1.3.6.1.4.1.9.9.166.1.5.1.1.1']);
    my $test_val = $sess->getnext($test_vb);
    if ( defined $test_val && !$sess->{ErrorNum} ) {
      foreach my $key ( sort keys %qos_obj_oids ) {
        SNMP_lib::collect_lan( \%data, $sess, 'qos_objects', $qos_obj_oids{$key}, $key );
        if ( $snmp_request_sleep ) { sleep($snmp_request_sleep); }
      }
      foreach my $key ( sort keys %qos_stat_oids ) {
        SNMP_lib::collect_lan( \%data, $sess, 'qos_stats', $qos_stat_oids{$key}, $key );
        if ( $snmp_request_sleep ) { sleep($snmp_request_sleep); }
      }
    }
  }
  debug_time_end("collect_perf QoS");

  # HW sensors — CISCO-ENTITY-SENSOR-MIB and CISCO-ENTITY-FRU-CONTROL-MIB (FTD/FPR)
  debug_time_start("collect_perf HW sensors");
  if ( $mib_compatibility->{'CISCO-ENTITY-SENSOR-MIB'} ) {
    SNMP_lib::collect_lan( \%data, $sess, 'entity_sensors', 'entSensorValue' );
    if ( $snmp_request_sleep ) { sleep($snmp_request_sleep); }
    SNMP_lib::collect_lan( \%data, $sess, 'entity_sensors', 'entSensorType' );
    if ( $snmp_request_sleep ) { sleep($snmp_request_sleep); }
    SNMP_lib::collect_lan( \%data, $sess, 'entity_sensors', 'entSensorStatus' );
    if ( $snmp_request_sleep ) { sleep($snmp_request_sleep); }
  }
  if ( $mib_compatibility->{'CISCO-ENTITY-FRU-CONTROL-MIB'} ) {
    SNMP_lib::collect_lan( \%data, $sess, 'fru_power',  'cefcFRUPowerOperStatus' );
    if ( $snmp_request_sleep ) { sleep($snmp_request_sleep); }
    SNMP_lib::collect_lan( \%data, $sess, 'fru_module', 'cefcModuleOperStatus' );
    if ( $snmp_request_sleep ) { sleep($snmp_request_sleep); }
  }
  # HW sensors — CISCO-ENVMON-MIB (classic ASA)
  if ( $mib_compatibility->{'CISCO-ENVMON-MIB'} ) {
    SNMP_lib::collect_lan( \%data, $sess, 'envmon_fans',   'ciscoEnvMonFanState' );
    if ( $snmp_request_sleep ) { sleep($snmp_request_sleep); }
    SNMP_lib::collect_lan( \%data, $sess, 'envmon_supply', 'ciscoEnvMonSupplyState' );
    if ( $snmp_request_sleep ) { sleep($snmp_request_sleep); }
    SNMP_lib::collect_lan( \%data, $sess, 'envmon_temp',   'ciscoEnvMonTemperatureState' );
    if ( $snmp_request_sleep ) { sleep($snmp_request_sleep); }
  }
  debug_time_end("collect_perf HW sensors");
  debug_time_end("collect_perf");

  return 1;
}

sub prepare_perf {
  debug_time_start("prepare_perf");
  my %stats_last;
  my %stats_now;
  my %stats_out;

  #
  # CPU
  #
  foreach my $index ( sort { $a <=> $b } keys( %{ $data{cpu} } ) ) {
    my %cpu         = %{ $data{cpu}{$index} };
    my $cpu_name    = "CPU-$index";
    my $utilization = '';
    my $id          = "";
    my $phys_index  = $cpu{cpmCPUTotalPhysicalIndex};

    if ( defined $phys_index && $phys_index > 0 && defined $data{physical_entries}{$phys_index}{entPhysicalName} ) {
      my $phys_name = $data{physical_entries}{$phys_index}{entPhysicalName};
      $phys_name =~ s/\s+/_/g;
      $phys_name =~ s/\W//g;
      $cpu_name = $phys_name if $phys_name ne '';
    }

    $id = lc( Xormon::create_hash_key($fw_uuid."cpu".$cpu_name) );

    if ( defined $cpu{cpmCPUTotal5minRev} && $cpu{cpmCPUTotal5minRev} =~ /\d{1,3} percent/ ) {
      $utilization = $cpu{cpmCPUTotal5minRev};
      $utilization =~ s/ percent//;
    }
    elsif ( defined $cpu{cpmCPUTotal5minRev} && Xormon::isdigit($cpu{cpmCPUTotal5minRev}) ) {
      $utilization = $cpu{cpmCPUTotal5minRev};
    }

    if ( defined $id && $id ne '' && defined $utilization && $utilization ne '' ) {
      $stats_out{firewallcisco}{cpu}{$id}{$act_time}{cpu_usage} = Xormon::formatNumberByType("float4",$utilization);
      $conf{cpu}{$id} = $cpu_name;
    }
  }

  #
  # CPU fallback — HOST-RESOURCES-MIB (FTD devices without CISCO-PROCESS-MIB)
  #
  if ( !$mib_compatibility->{'CISCO-PROCESS-MIB'} && exists $data{hr_processor} ) {
    my @loads;
    foreach my $idx ( keys %{ $data{hr_processor} } ) {
      my $load = $data{hr_processor}{$idx}{hrProcessorLoad};
      push @loads, $load if defined $load && Xormon::isdigit($load);
    }
    if ( @loads ) {
      my $avg = 0;
      $avg += $_ for @loads;
      $avg /= scalar @loads;
      my $id = lc( Xormon::create_hash_key($fw_uuid . "cpu" . "SystemCPU") );
      $stats_out{firewallcisco}{cpu}{$id}{$act_time}{cpu_usage} = Xormon::formatNumberByType("float4", $avg);
      $conf{cpu}{$id} = 'SystemCPU';
    }
  }

  #
  # Memory
  #
  if ( exists $data{cemp_memory} ) {
    # CISCO-ENHANCED-MEMPOOL-MIB (FTD/FPR)
    foreach my $index ( sort keys %{ $data{cemp_memory} } ) {
      my %mem       = %{ $data{cemp_memory}{$index} };
      my $label     = $mem{cempMemPoolName} // '';
      next unless $label ne '';

      my $pool_name = $label;
      $pool_name =~ s/\s+/_/g;
      $pool_name =~ s/\W//g;
      next if $pool_name eq '';

      my $cemp_used = $mem{cempMemPoolUsed} // '';  $cemp_used =~ s/\s+bytes$//;
      my $cemp_free = $mem{cempMemPoolFree} // '';  $cemp_free =~ s/\s+bytes$//;
      next unless Xormon::isdigit($cemp_used) && Xormon::isdigit($cemp_free);
      my $total = $cemp_used + $cemp_free;
      next unless $total > 0;

      my $id          = lc( Xormon::create_hash_key($fw_uuid . "memory" . $pool_name) );
      my $utilization = 100 * $cemp_used / $total;
      $stats_out{firewallcisco}{memory}{$id}{$act_time}{memory_used_percent} = Xormon::formatNumberByType("float4", $utilization);
      $conf{memory}{$id} = $label;
    }
  }
  elsif ( exists $data{memory} ) {
    # CISCO-MEMORY-POOL-MIB (classic ASA)
    foreach my $index ( sort { $a <=> $b } keys( %{ $data{memory} } ) ) {
      my %mem         = %{ $data{memory}{$index} };
      my $pool_name   = '';
      my $utilization = '';
      my $id          = '';

      if ( defined $mem{ciscoMemoryPoolName} ) {
        $pool_name = $mem{ciscoMemoryPoolName};
        $pool_name =~ s/\s+/_/g;
        $pool_name =~ s/\W//g;
        $id = lc( Xormon::create_hash_key($fw_uuid."memory".$pool_name) );

        my $cisco_used = $mem{ciscoMemoryPoolUsed} // '';  $cisco_used =~ s/\s+bytes$//;
        my $cisco_free = $mem{ciscoMemoryPoolFree} // '';  $cisco_free =~ s/\s+bytes$//;
        if ( Xormon::isdigit($cisco_used) && Xormon::isdigit($cisco_free) )
        {
          my $total = $cisco_used + $cisco_free;
          $utilization = $total > 0 ? 100 * $cisco_used / $total : 0;
        }
        else { next; }
      }
      else { next; }

      if ( defined $id && $id ne '' && defined $utilization && $utilization ne '' ) {
        $stats_out{firewallcisco}{memory}{$id}{$act_time}{memory_used_percent} = Xormon::formatNumberByType("float4",$utilization);
        $conf{memory}{$id} = $pool_name;
      }
    }
  }
  elsif ( exists $data{hr_storage} ) {
    # HOST-RESOURCES-MIB fallback
    foreach my $idx ( sort { $a <=> $b } keys %{ $data{hr_storage} } ) {
      my $type = $data{hr_storage}{$idx}{hrStorageType} // '';
      # hrStorageRam OID = 1.3.6.1.2.1.25.2.1.2
      next unless $type =~ /25\.2\.1\.2$/ || $type =~ /hrStorageRam/;

      my $size  = $data{hr_storage}{$idx}{hrStorageSize};
      my $used  = $data{hr_storage}{$idx}{hrStorageUsed};
      next unless Xormon::isdigit($size) && Xormon::isdigit($used) && $size > 0;

      my $pool_name = $data{hr_storage}{$idx}{hrStorageDescr} // 'RAM';
      $pool_name =~ s/\s+/_/g;
      $pool_name =~ s/\W//g;
      my $id = lc( Xormon::create_hash_key($fw_uuid . "memory" . $pool_name) );

      my $utilization = 100 * $used / $size;
      $stats_out{firewallcisco}{memory}{$id}{$act_time}{memory_used_percent} = Xormon::formatNumberByType("float4", $utilization);
      $conf{memory}{$id} = $pool_name;
    }
  }

  #
  # load last stats (needed for converting counters to gauge)
  #
  my $last_stats_file  = "$wrkdir/last_stats.json";
  my $convert_counters = 0;
  my $timediff         = "";
  if ( -f $last_stats_file ) {
    eval { %stats_last = %{ Xormon::read_json($last_stats_file) }; };
    if ( exists $stats_last{timestamp} ) {
      $timediff = $act_time - $stats_last{timestamp};
      if ( $timediff < ( 12 * $sample_rate ) && $timediff >= ( $sample_rate - 60 ) ) {
        $convert_counters = 1;
      }
      else {
        $logger->error("Cannot convert counters to gauge. timediff=$timediff " . __FILE__ . ":" . __LINE__);
      }
    }
    else {
      $logger->error("stats_last{timestamp} doesn't exist!" . __FILE__ . ":" . __LINE__);
    }
  }

  #
  # Interfaces - collect current counters and optionally convert to rates
  #
  foreach my $index ( sort { $a <=> $b } keys( %{ $data{ports} } ) ) {
    my $var       = $data{ports}{$index};
    my $port_id   = "";
    my $port_type = "";

    next unless defined $var->{ifName};
    $port_id = port_name_format($var->{ifName});
    $conf{ports}{$index}{port_name} = $var->{ifName};

    next unless defined $var->{ifType};
    $port_type = firewall_port_type($var->{ifName}, $var->{ifType});
    next unless $port_type;

    my $id = lc( Xormon::create_hash_key($fw_uuid.$port_type.$port_id) );
    $conf{ports}{$index}{port_id}   = $port_id;
    $conf{ports}{$index}{port_type} = $port_type;

    # save current counters for next run (same structure as lancisco)
    $stats_now{timestamp} = $act_time;
    if ( exists $var->{ifHCOutOctets}  && Xormon::isdigit($var->{ifHCOutOctets}) )  { $stats_now{$id}{data_out}         = $var->{ifHCOutOctets}; }
    if ( exists $var->{ifHCInOctets}   && Xormon::isdigit($var->{ifHCInOctets}) )   { $stats_now{$id}{data_in}          = $var->{ifHCInOctets}; }
    if ( exists $var->{ifOutUcastPkts} && Xormon::isdigit($var->{ifOutUcastPkts}) ) { $stats_now{$id}{unicast_pkts_out} = $var->{ifOutUcastPkts}; }
    if ( exists $var->{ifInUcastPkts}  && Xormon::isdigit($var->{ifInUcastPkts}) )  { $stats_now{$id}{unicast_pkts_in}  = $var->{ifInUcastPkts}; }
    if ( exists $var->{ifOutErrors}    && Xormon::isdigit($var->{ifOutErrors}) )    { $stats_now{$id}{error_out}        = $var->{ifOutErrors}; }
    if ( exists $var->{ifInErrors}     && Xormon::isdigit($var->{ifInErrors}) )     { $stats_now{$id}{error_in}         = $var->{ifInErrors}; }
    if ( exists $var->{ifOutDiscards}  && Xormon::isdigit($var->{ifOutDiscards}) )  { $stats_now{$id}{discards_out}     = $var->{ifOutDiscards}; }
    if ( exists $var->{ifInDiscards}   && Xormon::isdigit($var->{ifInDiscards}) )   { $stats_now{$id}{discards_in}      = $var->{ifInDiscards}; }

    # convert counters to rates
    if ( $convert_counters && exists $stats_last{$id} ) {
      my $speed = ( defined $var->{ifHighSpeed} && Xormon::isdigit($var->{ifHighSpeed}) ) ? $var->{ifHighSpeed} * 1000000 : 0;

      if ( exists $stats_now{$id}{data_out} && exists $stats_last{$id}{data_out} ) {
        my $rate = make_gauge($timediff,$stats_now{$id}{data_out},$stats_last{$id}{data_out});
        if ( $rate ne '' ) {
          $stats_out{firewallcisco}{$port_type}{$id}{$act_time}{data_out}      = $rate;
          $stats_out{firewallcisco}{$port_type}{$id}{$act_time}{bits_data_out} = $rate * 8;
          if ( $speed > 0 ) { $stats_out{firewallcisco}{$port_type}{$id}{$act_time}{utilization_out} = ($rate * 8 / $speed) * 100; }
        }
      }
      if ( exists $stats_now{$id}{data_in} && exists $stats_last{$id}{data_in} ) {
        my $rate = make_gauge($timediff,$stats_now{$id}{data_in},$stats_last{$id}{data_in});
        if ( $rate ne '' ) {
          $stats_out{firewallcisco}{$port_type}{$id}{$act_time}{data_in}       = $rate;
          $stats_out{firewallcisco}{$port_type}{$id}{$act_time}{bits_data_in}  = $rate * 8;
          if ( $speed > 0 ) { $stats_out{firewallcisco}{$port_type}{$id}{$act_time}{utilization_in} = ($rate * 8 / $speed) * 100; }
        }
      }
      if ( exists $stats_now{$id}{unicast_pkts_out} && exists $stats_last{$id}{unicast_pkts_out} ) { my $r = make_gauge($timediff,$stats_now{$id}{unicast_pkts_out},$stats_last{$id}{unicast_pkts_out}); $stats_out{firewallcisco}{$port_type}{$id}{$act_time}{unicast_pkts_out} = $r if $r ne ''; }
      if ( exists $stats_now{$id}{unicast_pkts_in}  && exists $stats_last{$id}{unicast_pkts_in} )  { my $r = make_gauge($timediff,$stats_now{$id}{unicast_pkts_in}, $stats_last{$id}{unicast_pkts_in});  $stats_out{firewallcisco}{$port_type}{$id}{$act_time}{unicast_pkts_in}  = $r if $r ne ''; }
      if ( exists $stats_now{$id}{error_out}        && exists $stats_last{$id}{error_out} )        { my $r = make_gauge($timediff,$stats_now{$id}{error_out},       $stats_last{$id}{error_out});        $stats_out{firewallcisco}{$port_type}{$id}{$act_time}{error_out}        = $r if $r ne ''; }
      if ( exists $stats_now{$id}{error_in}         && exists $stats_last{$id}{error_in} )         { my $r = make_gauge($timediff,$stats_now{$id}{error_in},        $stats_last{$id}{error_in});         $stats_out{firewallcisco}{$port_type}{$id}{$act_time}{error_in}         = $r if $r ne ''; }
      if ( exists $stats_now{$id}{discards_out}     && exists $stats_last{$id}{discards_out} )     { my $r = make_gauge($timediff,$stats_now{$id}{discards_out},    $stats_last{$id}{discards_out});     $stats_out{firewallcisco}{$port_type}{$id}{$act_time}{discards_out}     = $r if $r ne ''; }
      if ( exists $stats_now{$id}{discards_in}      && exists $stats_last{$id}{discards_in} )      { my $r = make_gauge($timediff,$stats_now{$id}{discards_in},     $stats_last{$id}{discards_in});      $stats_out{firewallcisco}{$port_type}{$id}{$act_time}{discards_in}      = $r if $r ne ''; }
    }
  }

  # aggregate device-level interface stats from physical ports
  if ( $convert_counters ) {
    foreach my $index ( keys( %{ $data{ports} } ) ) {
      next unless ( exists $conf{ports}{$index}{port_type} && $conf{ports}{$index}{port_type} eq 'physical' );
      my $id = lc( Xormon::create_hash_key($fw_uuid.'physical'.$conf{ports}{$index}{port_id}) );

      foreach my $metric ( 'data_out', 'data_in', 'bits_data_out', 'bits_data_in', 'unicast_pkts_out', 'unicast_pkts_in', 'error_out', 'error_in', 'discards_out', 'discards_in' ) {
        if ( exists $stats_out{firewallcisco}{physical}{$id}{$act_time}{$metric} && Xormon::isdigit($stats_out{firewallcisco}{physical}{$id}{$act_time}{$metric}) ) {
          if ( exists $stats_out{firewallcisco}{device}{$fw_uuid}{$act_time}{$metric} ) {
            $stats_out{firewallcisco}{device}{$fw_uuid}{$act_time}{$metric} += $stats_out{firewallcisco}{physical}{$id}{$act_time}{$metric};
          }
          else {
            $stats_out{firewallcisco}{device}{$fw_uuid}{$act_time}{$metric} = $stats_out{firewallcisco}{physical}{$id}{$act_time}{$metric};
          }
        }
      }
    }
  }

  #
  # Firewall engine metrics (CISCO-FIREWALL-MIB)
  # cfwConnectionStatValue indexed as: cfwHWType.cfwConnectionStatType
  #
  if ( exists $data{fw_stats} ) {
    my $fw_id = lc( Xormon::create_hash_key($fw_uuid."firewall") );

    my $active_conn = fw_stat_value(CFW_HW_TYPE_FIREWALL, CFW_CONN_ACTIVE);
    my $conn_rate   = fw_stat_value(CFW_HW_TYPE_FIREWALL, CFW_CONN_RATE_1MIN);
    my $max_conn    = fw_stat_value(CFW_HW_TYPE_FIREWALL, CFW_CONN_MAX);
    my $half_open   = fw_stat_value(CFW_HW_TYPE_FIREWALL, CFW_CONN_HALF_OPEN);
    my $drop_rate   = fw_stat_value(CFW_HW_TYPE_FIREWALL, CFW_DROP_RATE_1MIN);
    my $fw_drops    = fw_stat_value(CFW_HW_TYPE_FIREWALL, CFW_FW_DROP);

    if ( defined $active_conn ) { $stats_out{firewallcisco}{firewall}{$fw_id}{$act_time}{active_connections} = Xormon::formatNumberByType("float4",$active_conn); }
    if ( defined $conn_rate )   { $stats_out{firewallcisco}{firewall}{$fw_id}{$act_time}{connection_rate}    = Xormon::formatNumberByType("float4",$conn_rate); }
    if ( defined $max_conn )    { $stats_out{firewallcisco}{firewall}{$fw_id}{$act_time}{max_connections}    = Xormon::formatNumberByType("float4",$max_conn); }
    if ( defined $drop_rate )   { $stats_out{firewallcisco}{firewall}{$fw_id}{$act_time}{packets_dropped}    = Xormon::formatNumberByType("float4",$drop_rate); }
    if ( defined $half_open )   { $stats_out{firewallcisco}{firewall}{$fw_id}{$act_time}{nat_translations}   = Xormon::formatNumberByType("float4",$half_open); }
    if ( defined $fw_drops ) {
      $stats_now{fw_drops} = $fw_drops;
      if ( $convert_counters && exists $stats_last{fw_drops} ) {
        my $r = make_gauge($timediff, $stats_now{fw_drops}, $stats_last{fw_drops});
        $stats_out{firewallcisco}{firewall}{$fw_id}{$act_time}{firewall_drops} = Xormon::formatNumberByType("float4", $r) if $r ne '';
      }
    }
    #if ( defined $half_open )   { $stats_out{firewallcisco}{firewall}{$fw_id}{$act_time}{half_open_connections} = Xormon::formatNumberByType("float4",$half_open); }
  }

  #
  # Firewall engine metrics — CISCO-UNIFIED-FIREWALL-MIB (FTD/FPR)
  #
  if ( exists $data{cufw_global} ) {
    my $fw_id = lc( Xormon::create_hash_key($fw_uuid."firewall") );
    my $g     = $data{cufw_global};

    if ( defined $g->{active_connections} ) { $stats_out{firewallcisco}{firewall}{$fw_id}{$act_time}{active_connections} = Xormon::formatNumberByType("float4", $g->{active_connections}); }
    if ( defined $g->{connection_rate} )    { $stats_out{firewallcisco}{firewall}{$fw_id}{$act_time}{connection_rate}    = Xormon::formatNumberByType("float4", $g->{connection_rate}); }
    # cufwConnGlobalConnSetupRateMax (OID .11) is max setup rate/min, not peak concurrent connections
    # — do not write max_connections here; CFW_CONN_MAX from fw_stats block above is the correct source

    $stats_now{cufw_drops} = $g->{conn_drops} if defined $g->{conn_drops};
    if ( $convert_counters && defined $stats_now{cufw_drops} && exists $stats_last{cufw_drops} ) {
      my $r = make_gauge($timediff, $stats_now{cufw_drops}, $stats_last{cufw_drops});
      $stats_out{firewallcisco}{firewall}{$fw_id}{$act_time}{packets_dropped} = Xormon::formatNumberByType("float4", $r) if $r ne '';
    }
  }

  #
  # VPN metrics
  #
  my $vpn_id = lc( Xormon::create_hash_key($fw_uuid."vpn") );

  # IPsec tunnel count (prefer global scalar, fall back to per-tunnel count)
  my $ipsec_count = 0;
  if ( defined $data{vpn_ipsec_global_count} ) {
    $ipsec_count = $data{vpn_ipsec_global_count};
  }
  else {
    foreach my $idx ( keys %{ $data{vpn_tunnels} } ) {
      if ( defined $data{vpn_tunnels}{$idx}{cipSecTunStatus} && $data{vpn_tunnels}{$idx}{cipSecTunStatus} eq '1' ) {
        $ipsec_count++;
      }
    }
  }
  if ( $ipsec_count > 0 ) {
    $stats_out{firewallcisco}{vpn}{$vpn_id}{$act_time}{ipsec_tunnels} = Xormon::formatNumberByType("float4",$ipsec_count);
  }

  # Remote access VPN sessions
  if ( defined $data{vpn_ra_sessions} ) {
    $stats_out{firewallcisco}{vpn}{$vpn_id}{$act_time}{vpn_sessions} = Xormon::formatNumberByType("float4",$data{vpn_ra_sessions});
  }

  # VPN traffic (sum of per-tunnel octets converted to rate)
  if ( $convert_counters ) {
    my $vpn_out_total = 0;
    my $vpn_in_total  = 0;

    foreach my $idx ( keys %{ $data{vpn_tunnels} } ) {
      my $key_out = "vpntunnel_${idx}_out";
      my $key_in  = "vpntunnel_${idx}_in";

      $stats_now{$key_out} = $data{vpn_tunnels}{$idx}{cipSecTunOutOctets} if defined $data{vpn_tunnels}{$idx}{cipSecTunOutOctets};
      $stats_now{$key_in}  = $data{vpn_tunnels}{$idx}{cipSecTunInOctets}  if defined $data{vpn_tunnels}{$idx}{cipSecTunInOctets};

      if ( exists $stats_now{$key_out} && exists $stats_last{$key_out} ) {
        my $r = make_gauge($timediff,$stats_now{$key_out},$stats_last{$key_out});
        $vpn_out_total += $r if $r ne '';
      }
      if ( exists $stats_now{$key_in} && exists $stats_last{$key_in} ) {
        my $r = make_gauge($timediff,$stats_now{$key_in},$stats_last{$key_in});
        $vpn_in_total += $r if $r ne '';
      }
    }

    if ( $vpn_out_total > 0 ) { $stats_out{firewallcisco}{vpn}{$vpn_id}{$act_time}{ipsec_tx_bits} = Xormon::formatNumberByType("float4",$vpn_out_total * 8); }
    if ( $vpn_in_total  > 0 ) { $stats_out{firewallcisco}{vpn}{$vpn_id}{$act_time}{ipsec_rx_bits} = Xormon::formatNumberByType("float4",$vpn_in_total  * 8); }
  }
  else {
    # first run - just save VPN counters for next iteration
    foreach my $idx ( keys %{ $data{vpn_tunnels} } ) {
      $stats_now{"vpntunnel_${idx}_out"} = $data{vpn_tunnels}{$idx}{cipSecTunOutOctets} if defined $data{vpn_tunnels}{$idx}{cipSecTunOutOctets};
      $stats_now{"vpntunnel_${idx}_in"}  = $data{vpn_tunnels}{$idx}{cipSecTunInOctets}  if defined $data{vpn_tunnels}{$idx}{cipSecTunInOctets};
    }
  }

  #
  # HA — expose active role as a numeric metric (1=active, 0=standby/other)
  #
  {
    my $ha_role  = detect_ha_role();
    my $ha_id    = lc( Xormon::create_hash_key($fw_uuid."ha") );
    my $is_active = ( $ha_role eq 'active' ) ? 1 : ( $ha_role ne '' ? 0 : undef );
    if ( defined $is_active ) {
      $stats_out{firewallcisco}{ha}{$ha_id}{$act_time}{ha_role_active} = $is_active;
    }
  }

  #
  # SSL VPN — device-level counters
  #
  if ( defined $data{ssl_vpn_sessions} ) {
    $stats_out{firewallcisco}{device}{$fw_uuid}{$act_time}{ssl_users}   = Xormon::formatNumberByType("float4", $data{ssl_vpn_sessions});
    $stats_out{firewallcisco}{device}{$fw_uuid}{$act_time}{ssl_tunnels} = Xormon::formatNumberByType("float4", $data{ssl_vpn_sessions});
  }

  #
  # IKE phase-1 tunnel metrics
  #
  $vpn_id = lc( Xormon::create_hash_key($fw_uuid."vpn") );

  if ( defined $data{vpn_ike_global_count} ) {
    $stats_out{firewallcisco}{vpn}{$vpn_id}{$act_time}{ike_active_tunnels} = Xormon::formatNumberByType("float4", $data{vpn_ike_global_count});
  }

  if ( $convert_counters ) {
    my $ike_out_total = 0;
    my $ike_in_total  = 0;

    foreach my $idx ( keys %{ $data{ike_tunnels} } ) {
      my $key_out = "iketunnel_${idx}_out";
      my $key_in  = "iketunnel_${idx}_in";

      $stats_now{$key_out} = $data{ike_tunnels}{$idx}{cikeTunOutOctets} if defined $data{ike_tunnels}{$idx}{cikeTunOutOctets};
      $stats_now{$key_in}  = $data{ike_tunnels}{$idx}{cikeTunInOctets}  if defined $data{ike_tunnels}{$idx}{cikeTunInOctets};

      if ( exists $stats_now{$key_out} && exists $stats_last{$key_out} ) {
        my $r = make_gauge($timediff, $stats_now{$key_out}, $stats_last{$key_out});
        $ike_out_total += $r if $r ne '';
      }
      if ( exists $stats_now{$key_in} && exists $stats_last{$key_in} ) {
        my $r = make_gauge($timediff, $stats_now{$key_in}, $stats_last{$key_in});
        $ike_in_total += $r if $r ne '';
      }
    }

    if ( $ike_out_total > 0 ) { $stats_out{firewallcisco}{vpn}{$vpn_id}{$act_time}{ike_tx_bits} = Xormon::formatNumberByType("float4", $ike_out_total * 8); }
    if ( $ike_in_total  > 0 ) { $stats_out{firewallcisco}{vpn}{$vpn_id}{$act_time}{ike_rx_bits} = Xormon::formatNumberByType("float4", $ike_in_total  * 8); }
  }
  else {
    foreach my $idx ( keys %{ $data{ike_tunnels} } ) {
      $stats_now{"iketunnel_${idx}_out"} = $data{ike_tunnels}{$idx}{cikeTunOutOctets} if defined $data{ike_tunnels}{$idx}{cikeTunOutOctets};
      $stats_now{"iketunnel_${idx}_in"}  = $data{ike_tunnels}{$idx}{cikeTunInOctets}  if defined $data{ike_tunnels}{$idx}{cikeTunInOctets};
    }
  }

  #
  # NAT translation counters
  #
  if ( exists $data{nat_global} ) {
    my $nat_id = lc( Xormon::create_hash_key($fw_uuid."nat") );
    my $g      = $data{nat_global};

    if ( defined $g->{nat_translations_total} ) {
      $stats_out{firewallcisco}{nat}{$nat_id}{$act_time}{nat_translations} = Xormon::formatNumberByType("float4", $g->{nat_translations_total});
    }

    if ( $convert_counters && defined $g->{nat_no_translation} ) {
      $stats_now{nat_no_translation} = $g->{nat_no_translation};
      if ( exists $stats_last{nat_no_translation} ) {
        my $r = make_gauge($timediff, $stats_now{nat_no_translation}, $stats_last{nat_no_translation});
        $stats_out{firewallcisco}{nat}{$nat_id}{$act_time}{nat_translation_misses} = Xormon::formatNumberByType("float4", $r) if $r ne '';
      }
    }
    elsif ( defined $g->{nat_no_translation} ) {
      $stats_now{nat_no_translation} = $g->{nat_no_translation};
    }
  }

  #
  # BGP peer metrics
  #
  if ( exists $data{bgp_peers} ) {
    foreach my $peer_ip ( sort keys %{ $data{bgp_peers} } ) {
      my %peer   = %{ $data{bgp_peers}{$peer_ip} };
      my $bgp_id = lc( Xormon::create_hash_key($fw_uuid."bgp".$peer_ip) );

      # bgpPeerState: 1=idle 2=connect 3=active 4=opensent 5=openconfirm 6=established
      my $state = $peer{bgpPeerState} // '';
      my $is_up = ( $state eq '6' || $state eq 'established' ) ? 1 : 0;
      $stats_out{firewallcisco}{bgp}{$bgp_id}{$act_time}{bgp_peer_up} = $is_up;

      if ( defined $peer{bgpPeerFsmEstablishedTime} && Xormon::isdigit($peer{bgpPeerFsmEstablishedTime}) ) {
        $stats_out{firewallcisco}{bgp}{$bgp_id}{$act_time}{bgp_established_time} = Xormon::formatNumberByType("float4", $peer{bgpPeerFsmEstablishedTime});
      }

      if ( $convert_counters ) {
        my $key_in  = "bgp_${peer_ip}_in";
        my $key_out = "bgp_${peer_ip}_out";

        $stats_now{$key_in}  = $peer{bgpPeerInUpdates}  if defined $peer{bgpPeerInUpdates};
        $stats_now{$key_out} = $peer{bgpPeerOutUpdates} if defined $peer{bgpPeerOutUpdates};

        if ( exists $stats_now{$key_in} && exists $stats_last{$key_in} ) {
          my $r = make_gauge($timediff, $stats_now{$key_in}, $stats_last{$key_in});
          $stats_out{firewallcisco}{bgp}{$bgp_id}{$act_time}{bgp_updates_in} = Xormon::formatNumberByType("float4", $r) if $r ne '';
        }
        if ( exists $stats_now{$key_out} && exists $stats_last{$key_out} ) {
          my $r = make_gauge($timediff, $stats_now{$key_out}, $stats_last{$key_out});
          $stats_out{firewallcisco}{bgp}{$bgp_id}{$act_time}{bgp_updates_out} = Xormon::formatNumberByType("float4", $r) if $r ne '';
        }
      }
      else {
        $stats_now{"bgp_${peer_ip}_in"}  = $peer{bgpPeerInUpdates}  if defined $peer{bgpPeerInUpdates};
        $stats_now{"bgp_${peer_ip}_out"} = $peer{bgpPeerOutUpdates} if defined $peer{bgpPeerOutUpdates};
      }

      $conf{bgp_peers}{$bgp_id} = $peer{bgpPeerRemoteAddr} // $peer_ip;
    }
  }

  #
  # QoS class metrics
  #
  if ( exists $data{qos_objects} && exists $data{qos_stats} ) {
    foreach my $idx ( keys %{ $data{qos_stats} } ) {
      # only class-map objects (type=1)
      my $obj_type = $data{qos_objects}{$idx}{obj_type} // '';
      next unless $obj_type eq '1' || $obj_type eq 'trafficClass';

      my $class_name = $data{qos_objects}{$idx}{obj_name} // "class-$idx";
      $class_name =~ s/\s+/_/g;
      $class_name =~ s/\W//g;

      my $qos_id = lc( Xormon::create_hash_key($fw_uuid."qos".$class_name.$idx) );

      if ( $convert_counters ) {
        my $key_in   = "qos_${idx}_in";
        my $key_out  = "qos_${idx}_out";
        my $key_drop = "qos_${idx}_drop";

        $stats_now{$key_in}   = $data{qos_stats}{$idx}{pre_bytes}  if defined $data{qos_stats}{$idx}{pre_bytes};
        $stats_now{$key_out}  = $data{qos_stats}{$idx}{post_bytes} if defined $data{qos_stats}{$idx}{post_bytes};
        $stats_now{$key_drop} = $data{qos_stats}{$idx}{drop_bytes} if defined $data{qos_stats}{$idx}{drop_bytes};

        if ( exists $stats_now{$key_in} && exists $stats_last{$key_in} ) {
          my $r = make_gauge($timediff, $stats_now{$key_in}, $stats_last{$key_in});
          $stats_out{firewallcisco}{qos}{$qos_id}{$act_time}{qos_class_in_bytes} = Xormon::formatNumberByType("float4", $r) if $r ne '';
        }
        if ( exists $stats_now{$key_out} && exists $stats_last{$key_out} ) {
          my $r = make_gauge($timediff, $stats_now{$key_out}, $stats_last{$key_out});
          $stats_out{firewallcisco}{qos}{$qos_id}{$act_time}{qos_class_out_bytes} = Xormon::formatNumberByType("float4", $r) if $r ne '';
        }
        if ( exists $stats_now{$key_drop} && exists $stats_last{$key_drop} ) {
          my $r = make_gauge($timediff, $stats_now{$key_drop}, $stats_last{$key_drop});
          $stats_out{firewallcisco}{qos}{$qos_id}{$act_time}{qos_class_drops} = Xormon::formatNumberByType("float4", $r) if $r ne '';
        }
      }
      else {
        $stats_now{"qos_${idx}_in"}   = $data{qos_stats}{$idx}{pre_bytes}  if defined $data{qos_stats}{$idx}{pre_bytes};
        $stats_now{"qos_${idx}_out"}  = $data{qos_stats}{$idx}{post_bytes} if defined $data{qos_stats}{$idx}{post_bytes};
        $stats_now{"qos_${idx}_drop"} = $data{qos_stats}{$idx}{drop_bytes} if defined $data{qos_stats}{$idx}{drop_bytes};
      }

      $conf{qos_classes}{$qos_id} = $class_name;
    }
  }

  # save current counters for the further usage
  eval { Xormon::save_as_json($last_stats_file,\%stats_now); };

  debug_time_end("prepare_perf");

  return \%stats_out;
}

sub health_status {
  debug_time_start("health_status");
  my @hs             = ();
  my @status_reason  = ();
  my $status_summary = "ok";

  #
  # Interface health status
  #
  foreach my $index ( sort { $a <=> $b } keys( %{ $data{ports} } ) ) {
    my $port_id   = $conf{ports}{$index}{port_id};
    my $port_type = $conf{ports}{$index}{port_type};

    next unless ( defined $port_id && defined $port_type && $port_type =~ /^(physical|portchannel|ha_port)$/ );

    my $id           = lc( Xormon::create_hash_key($fw_uuid.$port_type.$port_id) );
    my $admin_status = $data{ports}{$index}{ifAdminStatus} // '';
    my $oper_status  = $data{ports}{$index}{ifOperStatus}  // '';

    if ( $oper_status eq 'lowerLayerDown' ) {
      push(@hs, { "item_id" => $id, "status" => "error", "data" => "Interface $port_id: oper=$oper_status admin=$admin_status" });
      push(@status_reason, "Interface $port_id: $oper_status");
      $status_summary = "error";
    }
    else {
      push(@hs, { "item_id" => $id, "status" => "ok", "data" => "Interface $port_id: oper=$oper_status admin=$admin_status" });
    }
  }

  #
  # HW sensor health (CISCO-ENVMON-MIB)
  #
  my @failed_env = ( 'warning', 'critical', 'shutdown', 'notPresent', 'notFunctioning' );

  foreach my $index ( keys %{ $data{envmon_fans} } ) {
    my $state = $data{envmon_fans}{$index}{ciscoEnvMonFanState};
    if ( defined $state && grep { $_ eq $state } @failed_env ) {
      push(@status_reason, "Fan $index: $state");
      $status_summary = "error";
    }
  }

  foreach my $index ( keys %{ $data{envmon_supply} } ) {
    my $state = $data{envmon_supply}{$index}{ciscoEnvMonSupplyState};
    if ( defined $state && grep { $_ eq $state } @failed_env ) {
      push(@status_reason, "PSU $index: $state");
      $status_summary = "error";
    }
  }

  foreach my $index ( keys %{ $data{envmon_temp} } ) {
    my $state = $data{envmon_temp}{$index}{ciscoEnvMonTemperatureState};
    if ( defined $state && grep { $_ eq $state } @failed_env ) {
      push(@status_reason, "Temperature sensor $index: $state");
      $status_summary = "error";
    }
  }

  # CISCO-ENTITY-SENSOR-MIB (FTD/FPR) — entSensorStatus: 1=ok, 2=unavailable, 3=nonoperational
  foreach my $index ( keys %{ $data{entity_sensors} } ) {
    my $sensor_status = $data{entity_sensors}{$index}{entSensorStatus} // '';
    next if $sensor_status eq '' || $sensor_status eq '1' || $sensor_status eq 'ok';
    push(@status_reason, "Sensor $index: $sensor_status");
    $status_summary = "error";
  }

  # CISCO-ENTITY-FRU-CONTROL-MIB (FTD/FPR)
  # cefcFRUPowerOperStatus: 1=on, 2=failed, 3=adminOff (ok to be adminOff)
  foreach my $index ( keys %{ $data{fru_power} } ) {
    my $state = $data{fru_power}{$index}{cefcFRUPowerOperStatus} // '';
    next if $state eq '' || $state eq '1' || $state eq 'on' || $state eq '3' || $state eq 'adminOff';
    push(@status_reason, "PSU $index power: $state");
    $status_summary = "error";
  }
  # cefcModuleOperStatus: 2=ok, 1=unknown (non-critical)
  foreach my $index ( keys %{ $data{fru_module} } ) {
    my $state = $data{fru_module}{$index}{cefcModuleOperStatus} // '';
    next if $state eq '' || $state eq '2' || $state eq 'ok' || $state eq '1' || $state eq 'unknown';
    push(@status_reason, "Module $index: $state");
    $status_summary = "error";
  }

  # device summary status
  push(@hs, { "item_id" => $fw_uuid, "status" => $status_summary, "data" => join("\n", @status_reason) });

  my $rc = $xormon->saveStatus(\@hs);
  $logger->info("save health status: $rc");
  debug_time_end("health_status");

  return 1;
}

sub collect_conf {
  debug_time_start("collect_conf");
  SNMP_lib::collect_lan( \%data, $sess, 'configuration', 'sysDescr' );
  if ( $snmp_request_sleep ) { sleep($snmp_request_sleep); }
  SNMP_lib::collect_lan( \%data, $sess, 'configuration', 'sysObjectID' );
  if ( $snmp_request_sleep ) { sleep($snmp_request_sleep); }
  SNMP_lib::collect_lan( \%data, $sess, 'configuration', 'sysLocation' );
  if ( $snmp_request_sleep ) { sleep($snmp_request_sleep); }
  SNMP_lib::collect_lan( \%data, $sess, 'configuration', 'sysUpTime' );
  if ( $snmp_request_sleep ) { sleep($snmp_request_sleep); }
  SNMP_lib::collect_lan( \%data, $sess, 'physical_entries', 'entPhysicalClass' );
  if ( $snmp_request_sleep ) { sleep($snmp_request_sleep); }
  SNMP_lib::collect_lan( \%data, $sess, 'physical_entries', 'entPhysicalName' );
  if ( $snmp_request_sleep ) { sleep($snmp_request_sleep); }
  SNMP_lib::collect_lan( \%data, $sess, 'physical_entries', 'entPhysicalSerialNum' );
  if ( $snmp_request_sleep ) { sleep($snmp_request_sleep); }
  SNMP_lib::collect_lan( \%data, $sess, 'physical_entries', 'entPhysicalModelName' );
  if ( $snmp_request_sleep ) { sleep($snmp_request_sleep); }
  SNMP_lib::collect_lan( \%data, $sess, 'physical_entries', 'entPhysicalSoftwareRev' );
  if ( $snmp_request_sleep ) { sleep($snmp_request_sleep); }
  SNMP_lib::collect_lan( \%data, $sess, 'ports', 'ifLastChange' );
  if ( $snmp_request_sleep ) { sleep($snmp_request_sleep); }

  debug_time_end("collect_conf");

  return 1;
}

sub send_conf {
  debug_time_start("send_conf");
  my @architecture;
  my %conf_act;

  #
  # device
  #
  my %device_arch = (
    "item_id"    => $fw_uuid,
    "hostcfg_id" => $fw_uuid,
    "label"      => $fw_name,
    "hw_type"    => "firewallcisco",
    "subsystem"  => "device",
    "parents"    => []
  );
  push(@architecture, \%device_arch);

  $conf_act{$fw_uuid}{'ip_address'}  = $cfg->{'snmpHost'};
  $conf_act{$fw_uuid}{'sysLocation'} = $data{configuration}{sysLocation} // '';
  $conf_act{$fw_uuid}{'up_time'}     = ( split ':', ($data{configuration}{sysUpTime} // ':') )[0];

  # detect model, version, serial from physical entries
  my ( $fw_model, $fw_version, $fw_serial ) = firewall_physical_info();
  $conf_act{$fw_uuid}{'model'}   = $fw_model;
  $conf_act{$fw_uuid}{'version'} = $fw_version;
  $conf_act{$fw_uuid}{'serial'}  = $fw_serial;

  # detect hardware/software platform
  my ( $hw_platform, $sw_platform ) = detect_device_type();
  $conf_act{$fw_uuid}{'hw_platform'} = $hw_platform;
  $conf_act{$fw_uuid}{'sw_platform'} = $sw_platform;
  $logger->info("device type: hw_platform=$hw_platform sw_platform=$sw_platform");

  # detect HA role
  my $ha_role = detect_ha_role();
  if ( $ha_role ne '' ) {
    $conf_act{$fw_uuid}{'ha_role'} = $ha_role;
    $logger->info("ha_role=$ha_role");
  }

  #
  # firewall engine subsystem
  #
  my $fw_id = lc( Xormon::create_hash_key($fw_uuid."firewall") );
  push(@architecture, {
    "item_id"    => $fw_id,
    "label"      => "Firewall Engine",
    "hw_type"    => "firewallcisco",
    "subsystem"  => "firewall",
    "hostcfg_id" => $fw_uuid,
    "parents"    => [$fw_uuid]
  });

  #
  # vpn subsystem
  #
  my $vpn_id = lc( Xormon::create_hash_key($fw_uuid."vpn") );
  push(@architecture, {
    "item_id"    => $vpn_id,
    "label"      => "VPN",
    "hw_type"    => "firewallcisco",
    "subsystem"  => "vpn",
    "hostcfg_id" => $fw_uuid,
    "parents"    => [$fw_uuid]
  });

  #
  # ha subsystem (only if HA is active)
  #
  {
    my $ha_role = detect_ha_role();
    if ( $ha_role ne '' ) {
      my $ha_id = lc( Xormon::create_hash_key($fw_uuid."ha") );
      push(@architecture, {
        "item_id"    => $ha_id,
        "label"      => "HA",
        "hw_type"    => "firewallcisco",
        "subsystem"  => "ha",
        "hostcfg_id" => $fw_uuid,
        "parents"    => [$fw_uuid]
      });
    }
  }

  #
  # nat subsystem (only if NAT data was collected)
  #
  if ( exists $data{nat_global} && defined $data{nat_global}{nat_translations_total} ) {
    my $nat_id = lc( Xormon::create_hash_key($fw_uuid."nat") );
    push(@architecture, {
      "item_id"    => $nat_id,
      "label"      => "NAT",
      "hw_type"    => "firewallcisco",
      "subsystem"  => "nat",
      "hostcfg_id" => $fw_uuid,
      "parents"    => [$fw_uuid]
    });
  }

  #
  # inspection subsystem (always present — zero-fill if no data)
  #
  {
    my $insp_id = lc( Xormon::create_hash_key($fw_uuid."inspection") );
    push(@architecture, {
      "item_id"    => $insp_id,
      "label"      => "Security Inspection",
      "hw_type"    => "firewallcisco",
      "subsystem"  => "inspection",
      "hostcfg_id" => $fw_uuid,
      "parents"    => [$fw_uuid]
    });
  }

  #
  # cpu subsystems
  #
  foreach my $id ( sort keys %{ $conf{cpu} } ) {
    push(@architecture, {
      "item_id"    => $id,
      "label"      => $conf{cpu}{$id},
      "hw_type"    => "firewallcisco",
      "subsystem"  => "cpu",
      "hostcfg_id" => $fw_uuid,
      "parents"    => [$fw_uuid]
    });
  }

  #
  # memory subsystems
  #
  foreach my $id ( sort keys %{ $conf{memory} } ) {
    push(@architecture, {
      "item_id"    => $id,
      "label"      => $conf{memory}{$id},
      "hw_type"    => "firewallcisco",
      "subsystem"  => "memory",
      "hostcfg_id" => $fw_uuid,
      "parents"    => [$fw_uuid]
    });
  }

  #
  # interface (physical) subsystems
  #
  foreach my $index ( sort { $a <=> $b } keys( %{ $conf{ports} } ) ) {
    my $port_id   = $conf{ports}{$index}{port_id};
    my $port_type = $conf{ports}{$index}{port_type};
    next unless ( defined $port_id && defined $port_type );

    my $id    = lc( Xormon::create_hash_key($fw_uuid.$port_type.$port_id) );
    my $alias = $data{ports}{$index}{ifAlias} // '';
    my $speed = $data{ports}{$index}{ifHighSpeed} // 0;
    my $oper  = $data{ports}{$index}{ifOperStatus} // '';
    my $admin = $data{ports}{$index}{ifAdminStatus} // '';

    push(@architecture, {
      "item_id"    => $id,
      "label"      => $port_id,
      "hw_type"    => "firewallcisco",
      "subsystem"  => $port_type,
      "hostcfg_id" => $fw_uuid,
      "parents"    => [$fw_uuid]
    });

    $conf_act{$id}{'alias'}              = $alias;
    $conf_act{$id}{'speed'}              = $speed;
    $conf_act{$id}{'operational_status'} = $oper;
    $conf_act{$id}{'admin_status'}       = $admin;
    $conf_act{$id}{'working_state'}      = ( $oper eq 'up' ? 'active' : ( $admin eq 'down' ? 'unused' : 'inactive' ) );
    $conf_act{$id}{'description'}        = $alias;
  }

  #
  # bgp peer subsystems
  #
  foreach my $id ( sort keys %{ $conf{bgp_peers} } ) {
    my $peer_label = $conf{bgp_peers}{$id};
    push(@architecture, {
      "item_id"    => $id,
      "label"      => $peer_label,
      "hw_type"    => "firewallcisco",
      "subsystem"  => "bgp",
      "hostcfg_id" => $fw_uuid,
      "parents"    => [$fw_uuid]
    });
    $conf_act{$id}{'alias'} = $peer_label;
  }

  #
  # qos class subsystems
  #
  foreach my $id ( sort keys %{ $conf{qos_classes} } ) {
    my $class_label = $conf{qos_classes}{$id};
    push(@architecture, {
      "item_id"    => $id,
      "label"      => $class_label,
      "hw_type"    => "firewallcisco",
      "subsystem"  => "qos",
      "hostcfg_id" => $fw_uuid,
      "parents"    => [$fw_uuid]
    });
    $conf_act{$id}{'alias'} = $class_label;
  }

  # save architecture and configuration
  my $rc_arch = $xormon->saveArchitecture(\@architecture);
  $logger->info("save architecture: $rc_arch");

  my $rc_conf = $xormon->saveConfJSON(\%conf_act);
  $logger->info("save conf: $rc_conf");
  debug_time_end("send_conf");

  return 1;
}

sub snmp_connection_test {
  $cfg = shift;

  SNMP_lib::initialize_snmp($cfg);
  SNMP_lib::initialize_mibs('firewallcisco');
  $sess = SNMP_lib::new_session( { 'Timeout' => 1000000 } );

  unless ( defined $sess ) {
    return 0, "Unable to set session! Most probably firewall issue.";
  }

  my $status = 0;
  my $reason = "";

  eval {
    local $SIG{ALRM} = sub { die "ALRM"; };
    alarm(30);
    ( $status, $reason ) = SNMP_lib::collect_lan( \%data, $sess, 'configuration', 'sysName', '', 1 );
    alarm(0);
  };
  if ($@) {
    return 0, "Timeout for data collection has expired!", SNMP_lib::build_snmpwalk_cmd($sess);
  }

  if ( $status ) {
    return 1, $data{configuration}{sysName}, SNMP_lib::build_snmpwalk_cmd($sess);
  }
  else {
    return 0, $reason, SNMP_lib::build_snmpwalk_cmd($sess);
  }
}

# --- helpers ---

sub fw_stat_value {
  my ($hw_type, $stat_type) = @_;
  my $key = "${hw_type}.${stat_type}";
  if ( exists $data{fw_stats}{$key}{cfwConnectionStatValue} ) {
    my $val = $data{fw_stats}{$key}{cfwConnectionStatValue};
    return $val if Xormon::isdigit($val);
  }
  return undef;
}

sub detect_ha_role {
  foreach my $idx ( keys %{ $data{ha_status} } ) {
    my $val = $data{ha_status}{$idx}{cfwHardwareStatusValue} // '';
    return 'active'    if $val =~ /Active unit/i;
    return 'standby'   if $val =~ /Standby unit/i;
    return 'primary'   if $val =~ /Primary unit/i;
    return 'secondary' if $val =~ /Secondary unit/i;
  }
  return '';
}

sub firewall_physical_info {
  my $model   = '';
  my $version = '';
  my $serial  = '';

  foreach my $idx ( sort keys %{ $data{physical_entries} } ) {
    my $class = $data{physical_entries}{$idx}{entPhysicalClass};
    next unless defined $class && ( $class eq 'chassis' || $class eq '3' );

    if ( defined $data{physical_entries}{$idx}{entPhysicalModelName}   && $model   eq '' ) { $model   = $data{physical_entries}{$idx}{entPhysicalModelName}; }
    if ( defined $data{physical_entries}{$idx}{entPhysicalSoftwareRev} && $version eq '' ) { $version = $data{physical_entries}{$idx}{entPhysicalSoftwareRev}; }
    if ( defined $data{physical_entries}{$idx}{entPhysicalSerialNum}   && $serial  eq '' ) { $serial  = $data{physical_entries}{$idx}{entPhysicalSerialNum}; }
  }

  # fallback: parse sysDescr for ASA-style output
  if ( $model eq '' && defined $data{configuration}{sysDescr} ) {
    my $descr = $data{configuration}{sysDescr};
    if ( $descr =~ /Hardware:\s+(\S+)/ )                           { $model   = $1; }
    if ( $descr =~ /Version\s+([\d.()A-Za-z]+)/                 ) { $version = $1; }
    if ( $descr =~ /Serial Number:\s+(\S+)/                      ) { $serial  = $1; }
  }

  return ($model, $version, $serial);
}

sub detect_device_type {
  my $hw_platform = 'unknown';
  my $sw_platform = 'unknown';

  my $descr = $data{configuration}{sysDescr} // '';

  #
  # Detect software platform from sysDescr
  #
  if    ( $descr =~ /Firepower Threat Defense|Cisco FTD/i )                  { $sw_platform = 'ftd';  }
  elsif ( $descr =~ /Firepower eXtensible Operating System|FXOS/i )          { $sw_platform = 'fxos'; }
  elsif ( $descr =~ /Adaptive Security Appliance/i )                          { $sw_platform = 'asa';  }
  elsif ( $descr =~ /PIX Security Appliance/i )                               { $sw_platform = 'pix';  }

  #
  # Detect hardware platform — ENTITY-MIB chassis model name (most reliable)
  #
  foreach my $idx ( sort keys %{ $data{physical_entries} } ) {
    my $class = $data{physical_entries}{$idx}{entPhysicalClass} // '';
    next unless $class eq 'chassis' || $class eq '3';

    my $model = $data{physical_entries}{$idx}{entPhysicalModelName} // '';
    if    ( $model =~ /^FPR|Firepower/i ) { $hw_platform = 'fpr'; last; }
    elsif ( $model =~ /^ASA/i )           { $hw_platform = 'asa'; last; }
  }

  #
  # Fallback: parse sysDescr Hardware field
  #   ASA:      "Hardware:   ASA5525, 8192 MB RAM..."
  #   FPR+ASA:  "Hardware:   FPR-1010, 2048 MB RAM..."
  #   FPR+FTD:  "...for the Cisco FPR1010"
  #
  if ( $hw_platform eq 'unknown' ) {
    if    ( $descr =~ /Hardware:\s+(FPR[-\d]+)/i  ) { $hw_platform = 'fpr'; }
    elsif ( $descr =~ /Hardware:\s+(ASA\d+)/i     ) { $hw_platform = 'asa'; }
    elsif ( $descr =~ /(?:for the |on )Cisco (FPR\d+)/i ) { $hw_platform = 'fpr'; }
  }

  return ($hw_platform, $sw_platform);
}

sub port_name_format {
  my $name = shift;
  $name =~ s/\//-/g;
  $name =~ s/\./-/g;
  $name =~ s/\s+/_/g;
  return $name;
}

sub firewall_port_type {
  my ($port_name, $port_type) = @_;

  # FTD internal tap interfaces — skip before type check
  return '' if $port_name =~ /nlp_int_tap/i;

  # physical Ethernet ports
  return 'physical' if $port_type =~ /^(ethernetCsmacd|fastEther|fastEtherFX|gigabitEthernet|ethernet-csmacd)$/;

  # management interfaces - treat as physical
  return 'physical' if $port_name =~ /^(Management|Mgmt)/i;

  # sub-interfaces / VLAN tagged sub-interfaces (e.g. GigabitEthernet0-0-100)
  if ( $port_name =~ /-\d+$/ && $port_type =~ /^(propVirtual|53|135)$/ ) {
    return 'vlan';
  }

  # Port-channel / LAG interfaces
  return 'portchannel' if $port_name =~ /^Port-channel/i
                       && $port_type =~ /^(propVirtual|ieee8023adLag|53|161)$/;

  # HA failover interface
  return 'ha_port' if $port_name =~ /^HA$/i;

  # skip loopback, internal virtual, null interfaces
  return '' if $port_type eq 'softwareLoopback';
  return '' if $port_name =~ /^(NVI|Internal-Data|cplane_|Redundant|Null)/i;

  return '';
}

sub make_gauge {
  my $timediff     = shift;
  my $counter_now  = shift;
  my $counter_last = shift;

  if ( Xormon::isdigit($timediff) && Xormon::isdigit($counter_now) && Xormon::isdigit($counter_last) && $timediff > 0 ) {
    if ( $counter_now > $counter_last ) {
      return int( ( $counter_now - $counter_last ) / $timediff );
    }
    elsif ( $counter_now < $counter_last ) {
      return "";  # counter overflow
    }
    else {
      return 0;
    }
  }

  return "";
}

sub collect_debug3 {
  my %d;  # only truly new OIDs — already-collected data is taken from %data directly

  my $d3get = sub {
    my ($label, $oid) = @_;
    my $vb  = new SNMP::Varbind([$oid]);
    my $val = $sess->getnext($vb);
    return if $sess->{ErrorNum};
    return unless defined $val && $val ne '' && $val ne 'NOSUCHOBJECT' && $val ne 'NOSUCHINSTANCE' && $val ne 'ENDOFMIBVIEW';
    $d{scalars}{$label} = $val;
  };

  # System — SNMPv2-MIB (always available)
  $d3get->('sysContact', 'sysContact');

  # CISCO-PROCESS-MIB — 5sec/1min averages + process table
  if ( $mib_compatibility->{'CISCO-PROCESS-MIB'} ) {
    SNMP_lib::collect_lan(\%d, $sess, 'cpu',       'cpmCPUTotal5secRev');
    SNMP_lib::collect_lan(\%d, $sess, 'cpu',       'cpmCPUTotal1minRev');
    SNMP_lib::collect_lan(\%d, $sess, 'processes', 'cpmProcessName');
    SNMP_lib::collect_lan(\%d, $sess, 'processes', 'cpmProcExtUtil5Min');
  }

  # CISCO-ENHANCED-MEMPOOL-MIB — largest free block
  if ( $mib_compatibility->{'CISCO-ENHANCED-MEMPOOL-MIB'} ) {
    SNMP_lib::collect_lan(\%d, $sess, 'cemp_memory', 'cempMemPoolLargestFree');
  }

  # CISCO-MEMORY-POOL-MIB — largest free block
  if ( $mib_compatibility->{'CISCO-MEMORY-POOL-MIB'} ) {
    SNMP_lib::collect_lan(\%d, $sess, 'memory', 'ciscoMemoryPoolLargestFree');
  }

  # IF-MIB — additional interface details (always available)
  SNMP_lib::collect_lan(\%d, $sess, 'ports', 'ifDescr');
  SNMP_lib::collect_lan(\%d, $sess, 'ports', 'ifMtu');
  SNMP_lib::collect_lan(\%d, $sess, 'ports', 'ifPhysAddress');
  SNMP_lib::collect_lan(\%d, $sess, 'ports', 'ifInNUcastPkts');
  SNMP_lib::collect_lan(\%d, $sess, 'ports', 'ifOutNUcastPkts');

  # CISCO-FIREWALL-MIB — licensed connection limits
  if ( $mib_compatibility->{'CISCO-FIREWALL-MIB'} ) {
    SNMP_lib::collect_lan(\%d, $sess, 'fw_licensed', 'cfwHardwareLicensed');
  }

  # CISCO-IPSEC-FLOW-MONITOR-MIB — IPsec + IKE global counters beyond what normal flow collects
  if ( $mib_compatibility->{'CISCO-IPSEC-FLOW-MONITOR-MIB'} ) {
    for my $oid (qw(
      cipSecGlobalPreviousTunnels
      cipSecGlobalHcInOctets cipSecGlobalHcOutOctets
      cipSecGlobalInPkts     cipSecGlobalOutPkts
      cipSecGlobalInDrops    cipSecGlobalOutDrops
      cipSecGlobalInAuths    cipSecGlobalOutAuths
      cikeGlobalPreviousTunnels
      cikeGlobalInPkts  cikeGlobalOutPkts
      cikeGlobalInDrops cikeGlobalOutDrops
    )) { $d3get->($oid, $oid); }
  }

  # CISCO-REMOTE-ACCESS-MONITOR-MIB — RA VPN capacity and throughput
  if ( $mib_compatibility->{'CISCO-REMOTE-ACCESS-MONITOR-MIB'} ) {
    for my $oid (qw(
      crasMaxSessionsSupportable crasNumUsers crasThroughput
    )) { $d3get->($oid, $oid); }
  }

  # CISCO-IP-NAT-MIB — extra NAT counters; numeric OIDs (MIB file not publicly available)
  if ( $mib_compatibility->{'CISCO-IP-NAT-MIB'} ) {
    my %nat_extra = (
      cipNatTranslationMisses  => '1.3.6.1.4.1.9.9.86.1.1.3',
      cipNatTranslationCreated => '1.3.6.1.4.1.9.9.86.1.1.5',
      cipNatTranslationExpired => '1.3.6.1.4.1.9.9.86.1.1.6',
    );
    for my $label ( sort keys %nat_extra ) { $d3get->($label, $nat_extra{$label}); }
  }

  # CISCO-IETF-NAT-MIB — active bindings counts (addr-only + NAPT)
  if ( $mib_compatibility->{'CISCO-IETF-NAT-MIB'} ) {
    for my $oid (qw( cnatAddrBindNumberOfEntries cnatAddrPortBindNumberOfEntries )) {
      $d3get->($oid, $oid);
    }
    SNMP_lib::collect_lan(\%d, $sess, 'cnat_proto_stats', 'cnatProtocolStatsInTranslate');
    SNMP_lib::collect_lan(\%d, $sess, 'cnat_proto_stats', 'cnatProtocolStatsOutTranslate');
    SNMP_lib::collect_lan(\%d, $sess, 'cnat_proto_stats', 'cnatProtocolStatsRejectCount');
  }

  # CISCO-NAT-EXT-MIB — active translations + peak + rates per module
  if ( $mib_compatibility->{'CISCO-NAT-EXT-MIB'} ) {
    SNMP_lib::collect_lan(\%d, $sess, 'nat_ext', 'cneAddrTranslationNumActive');
    SNMP_lib::collect_lan(\%d, $sess, 'nat_ext', 'cneAddrTranslationNumPeak');
    SNMP_lib::collect_lan(\%d, $sess, 'nat_ext', 'cneAddrTranslation1min');
    SNMP_lib::collect_lan(\%d, $sess, 'nat_ext', 'cneAddrTranslation5min');
  }

  # IP-MIB / RFC1213 — IP/TCP/UDP stats (standard MIBs, always available)
  for my $oid (qw(
    ipForwarding  ipForwDatagrams ipInReceives  ipInDelivers
    ipOutRequests ipOutDiscards   ipFragOKs     ipFragFails
  )) { $d3get->($oid, $oid); }
  for my $oid (qw(
    tcpActiveOpens  tcpPassiveOpens tcpAttemptFails tcpEstabResets
    tcpCurrEstab    tcpInErrs       tcpOutRsts
  )) { $d3get->($oid, $oid); }
  for my $oid (qw(
    udpInDatagrams udpOutDatagrams udpInErrors udpNoPorts
  )) { $d3get->($oid, $oid); }

  # OSPF-MIB — general scalars (RFC 4750)
  if ( $mib_compatibility->{'OSPF-MIB'} ) {
    for my $oid (qw( ospfRouterId ospfAdminStat ospfAreaBdrRtrStatus ospfExternLsaCount )) {
      $d3get->($oid, $oid);
    }
  }

  # ENTITY-MIB — HW details not in collect_perf
  SNMP_lib::collect_lan(\%d, $sess, 'physical_entries', 'entPhysicalHardwareRev');
  SNMP_lib::collect_lan(\%d, $sess, 'physical_entries', 'entPhysicalFirmwareRev');
  SNMP_lib::collect_lan(\%d, $sess, 'physical_entries', 'entPhysicalMfgName');
  SNMP_lib::collect_lan(\%d, $sess, 'physical_entries', 'entPhysicalIsFRU');

  # CISCO-ENTITY-SENSOR-MIB — units and precision beyond value/type/status
  if ( $mib_compatibility->{'CISCO-ENTITY-SENSOR-MIB'} ) {
    SNMP_lib::collect_lan(\%d, $sess, 'entity_sensors', 'entSensorUnitsDisplay');
    SNMP_lib::collect_lan(\%d, $sess, 'entity_sensors', 'entSensorPrecision');
  }

  # dump: new OIDs + existing %data for full picture
  $logger->info("[debug=3] extra data: " . Dumper \%d);
  $logger->info("[debug=3] full collected data: " . Dumper \%data);

  return 1;
}

sub debug_print {
  my $debug_print_level = shift;
  my $text              = shift;

  if ( $debug_print_level eq $debug ) {
    $logger->info($text);
  }

  return 1;
}

sub debug_time_start {
  my $label = shift;
  return 1 unless $debug eq "1" || $debug eq "3";
  $debug_t{$label} = time();
  $logger->info("$label: START");
  return 1;
}

sub debug_time_end {
  my $label   = shift;
  return 1 unless $debug eq "1" || $debug eq "3";
  my $elapsed = defined $debug_t{$label} ? ( time() - $debug_t{$label} ) : '?';
  $logger->info("$label: END (${elapsed}s)");
  delete $debug_t{$label};
  return 1;
}

1;
