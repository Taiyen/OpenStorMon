package ExaGrid;

use strict;
use warnings;

use LWP::UserAgent;
use HTTP::Request;
use Data::Dumper;
use FindBin;
use lib "$FindBin::Bin/";    # use lib in this folder
use lib "$FindBin::Bin/../../../perl-modules";
use Xormon;
use JSON qw(encode_json decode_json);
use List::Util qw( sum );
sub avg { sum(@_) / @_ }
use SNMP;
use SNMP_lib;
use Math::BigInt;
use MIME::Base64;
use Storable;

my $xormon;
my $cfg;
my $wrkdir;
my $logger;

my %data;
my $sess;

my $cfg_time    = 1;
my $act_time    = "";
my $sample_rate = 300;

my $device_name;
my $device_uuid;
my $lastCounters = {};
my $collectOnly  = 1;    # just fetch statistics, don't send them (to keep one minute stats)
my $debug = 0;

sub collect {
  $xormon   = shift;
  $cfg      = shift;
  $wrkdir   = shift;
  $act_time = time();

  #
  # test main variables
  #
  $device_uuid = ( exists $cfg->{'hostcfg_id'} ) ? $cfg->{'hostcfg_id'} : Xormon::error("Cannot continue, 'hostcfg_id' is not configured!") && return "error";
  $device_name = ( exists $cfg->{'hostalias'} )  ? $cfg->{'hostalias'}  : Xormon::error("Cannot continue, 'hostalias' is not configured!")  && return "error";
  $logger      = XormonLogger->new( 'exagrid', $cfg->{hostcfg_id}, $cfg->{hostalias} );

  #
  # get microservice data for this device
  #
  my $device_data_in  = $xormon->getData();
  my $device_data_out = {};

  #
  # check if it is time to collect configuration (only once per hour)
  #
  if ( exists $device_data_in->{last_conf_timestamp} && $act_time - $device_data_in->{last_conf_timestamp} < 600 ) {    # set to 3600
    $cfg_time = 0;
    $device_data_out->{last_conf_timestamp} = $device_data_in->{last_conf_timestamp};
  }
  #
  # check if it is time to send perf data (once per 5 minutes)
  #
  if ( !exists $device_data_in->{last_perf_timestamp} ) {
    $device_data_out->{last_perf_timestamp} = $act_time;
  }
  if ( exists $device_data_in->{last_perf_timestamp} && $act_time - $device_data_in->{last_perf_timestamp} < 300 ) {
    $device_data_out->{last_perf_timestamp} = $device_data_in->{last_perf_timestamp};
  }
  else {
    $device_data_out->{last_perf_timestamp} = $act_time;
    $collectOnly = 0;
  }

  my $device_conn = 1;
  my $device_reason;
  my $status = 0;
  foreach my $srvcfg ( @{ $cfg->{server} } ) {

    # SNMP connection test
    ( $status, my $reason, undef ) = snmp_connection_test($srvcfg);
    if ($status) {    # ok=1
      server_collect($srvcfg);
    }
    else {            # nok=0
      $device_conn = 0;
      if ( defined $reason ) {
        $device_reason = $reason;
      }
    }
  }
  if ($device_conn) {
    $xormon->isConnected(1);
  }
  else {
    $xormon->isConnected( 0, $device_reason );
    $xormon->hasData(-1);
  }
  if ( !$collectOnly ) {
    my $perf_out = prepare_perf();
    my $rc       = $xormon->saveJSON2($perf_out);
    $device_data_out->{last_perf_timestamp} = $act_time;
    my $status = "error";
    if ( defined $rc ) {
      $logger->info("save perf: $rc");

      if ( $rc eq "201" ) {
        $status = "successful";
      }
      elsif ( $rc eq "401" ) {
        $status = "unauthorized";
        last;
      }
      else {
        $status = "error";
      }
    }
    else {
      $logger->info("save perf: UN");
    }

    #
    # perf data status
    #
    if ( $status eq "successful" ) {
      $xormon->hasData(1);
    }
    else {
      $xormon->hasData( 0, "no available stats: $status" );
    }

    #
    # health status
    #
    health_status();

    #
    # conf data
    #
    if ($cfg_time) {    # only once per hour
                        # collect_conf();
      send_conf();

      $device_data_out->{last_conf_timestamp} = time();
    }

  }
  #
  # save microservice data for this device
  #
  $xormon->saveData( \%{$device_data_out} );
  if ( $status eq 1 ) {
    $status = "successful";
  }
  return $status;
}

sub server_collect {
  my $srvcfg    = shift;
  my $alias     = $srvcfg->{alias};
  my $server_id = $srvcfg->{serverId} ? $srvcfg->{serverId} : Xormon::create_hash_key( $device_uuid . "server" . $alias );

  # initialize SNMP
  #
  SNMP_lib::initialize_snmp($srvcfg);
  SNMP_lib::initialize_mibs('EXAGRID');
  $sess = SNMP_lib::new_session( { 'UseSprintValue' => 0 } );

  my @sysTable = $sess->getbulk( 0, 6, 'system' );

  $data{servers}{$server_id}{configuration}{sysDescr}    = $sysTable[0];
  $data{servers}{$server_id}{configuration}{sysObjectID} = SNMP::translateObj( $sysTable[1] );
  $data{servers}{$server_id}{configuration}{sysUpTime}   = $sysTable[2];
  $data{servers}{$server_id}{configuration}{sysContact}  = $sysTable[3];
  $data{servers}{$server_id}{configuration}{sysName}     = $sysTable[4];
  $data{servers}{$server_id}{configuration}{ip_address}  = $srvcfg->{snmpHost};
  $data{servers}{$server_id}{health}                     = $sess->get('exagridServerStatus.0');

  #
  # perf data
  #
  collect_perf($srvcfg);
}

sub snmp_connection_test {
  my $srvcfg = shift;

  # warn Dumper $srvcfg;
  #
  # initialize SNMP
  #
  SNMP_lib::initialize_snmp($srvcfg);
  SNMP_lib::initialize_mibs('EXAGRID');
  $sess = SNMP_lib::new_session( { 'Timeout' => 1000000, 'UseSprintValue' => 0 } );    # use only 1 sec, don't know why, but it always takes 6 times longer, so timeout is 6 seconds in this case

  my ( $status, $reason ) = SNMP_lib::collect_san( \%data, $sess, 'configuration', 'sysName', '', 1 );    # 1 -> conn test

  if ($status) {
    return 1, $data{configuration}{sysName}, SNMP_lib::build_snmpwalk_cmd($sess);
  }
  else {
    return 0, $reason, SNMP_lib::build_snmpwalk_cmd($sess);
  }
}

sub collect_perf {
  my $srvcfg    = shift;
  my $alias     = $srvcfg->{alias};
  my $server_id = $srvcfg->{serverId} ? $srvcfg->{serverId} : Xormon::create_hash_key( $device_uuid . "server" . $alias );
  my ( $lastCounters, $currentCounters, $minuteData );

  # Load old minute data from file if exists
  my $minuteDataFile = "$wrkdir/minuteData-$server_id.file";
  if ( -r $minuteDataFile && -s $minuteDataFile ) {
    $minuteData = retrieve($minuteDataFile);
  }

  $data{servers}{$server_id}{label} = $alias;
  $data{servers}{$server_id}{host} = $srvcfg->{snmpHost};

  my $uptime = int( $data{servers}{$server_id}{configuration}{sysUpTime} / 100 );

  #warn $uptime;
  #my ($days, $hours, $mins, $secs) = split ":", $uptime;
  # $currentCounters->{uptime} = $days * 86400 + $hours * 3600 + $mins * 60 + int $secs;
  $currentCounters->{uptime} = $uptime;
  $data{servers}{$server_id}{uptime} = $uptime;

  # my $data{servers}{$server_id}{cpus}       = $sess->gettable('hrProcessorTable');
  my $cpuTable = $sess->gettable('hrProcessorTable');

  my $cpuLoadSum = 0;
  foreach my $cpuKey ( keys %{$cpuTable} ) {
    $cpuLoadSum += $cpuTable->{$cpuKey}{hrProcessorLoad};
  }
  $minuteData->{$uptime}{cpuload} = $cpuLoadSum / ( keys %{$cpuTable} );

  my @egServerdata = $sess->getbulk( 0, 32, 'exagridServerData' );
  if (@egServerdata) {
    # file_write("egServerData-$server_id-" . time . ".dump", Dumper \@egServerdata) if $debug;
    my $exagridData;
    $exagridData->{egLandingSpaceConfigured}                  = $egServerdata[0] * 10**9 + $egServerdata[1];
    $exagridData->{egLandingSpaceAvailable}                   = $egServerdata[2] * 10**9 + $egServerdata[3];
    $exagridData->{egRetentionSpaceConfigured}                = $egServerdata[4] * 10**9 + $egServerdata[5];
    $exagridData->{egRetentionSpaceAvailable}                 = $egServerdata[6] * 10**9 + $egServerdata[7];
    $exagridData->{egRetentionSpacePrimaryShares}             = $egServerdata[8] * 10**9 + $egServerdata[9];
    $exagridData->{egRetentionSpaceReplicas}                  = $egServerdata[10] * 10**9 + $egServerdata[11];
    $exagridData->{egRetentionSpacePrimarySharesPendingPurge} = $egServerdata[12] * 10**9 + $egServerdata[13];
    $exagridData->{egRetentionSpaceReplicasPendingPurge}      = $egServerdata[14] * 10**9 + $egServerdata[15];
    $exagridData->{egRetentionSpaceAllPendingPurgeBytes}      = $egServerdata[16] * 10**9 + $egServerdata[17];
    $exagridData->{egBackupDataAvailable}                     = $egServerdata[18] * 10**9 + $egServerdata[19];
    $exagridData->{egBackupDataSpaceConsumed}                 = $egServerdata[20] * 10**9 + $egServerdata[21];
    $exagridData->{egPendingDeduplication}                    = $egServerdata[22] * 10**9 + $egServerdata[23];
    $exagridData->{egPendingDeduplicationAge}                 = $egServerdata[24];
    $exagridData->{egPendingReplication}                      = $egServerdata[25] * 10**9 + $egServerdata[26];
    $exagridData->{egPendingReplicationAge}                   = $egServerdata[27];
    $exagridData->{egServerReadRate}                          = $egServerdata[29];
    $exagridData->{egServerWriteRate}                         = $egServerdata[30];
    $exagridData->{egServerDedupRate}                         = $egServerdata[31];

    $minuteData->{$uptime}{exagridData} = $exagridData;
  }
  store( $minuteData, $minuteDataFile );
  file_write("$wrkdir/minuteData-$server_id.dump", Dumper $minuteData) if $debug;

  $sess->gettable( 'ifXTable', noindexes => 1 ) if $debug;  #  read every minute to fix gaps in SNMP simulator

  if ( !$collectOnly ) {    # add memory info, interface counters
    my $ifTable = $sess->gettable( 'ifXTable', noindexes => 1 );
    file_write("$wrkdir/ifCounters-$server_id.dump", Dumper $ifTable->{'8'}) if $debug;
    foreach my $key ( keys %$ifTable ) {
      if ( $ifTable->{$key}{ifHighSpeed} gt '0' && $ifTable->{$key}{ifName} ne "lo" ) {
        $ifTable->{ $ifTable->{$key}{ifName} } = $ifTable->{$key};
        delete $ifTable->{$key};
      }
      else {
        delete $ifTable->{$key};
      }

      # $table->{
    }
    $currentCounters->{interfaces} = $ifTable;

    $data{servers}{$server_id}{storages} = $sess->gettable( 'hrStorageTable', noindexes => 1 );
    $currentCounters->{storages} = $data{servers}{$server_id}{storages};

    # Load old counters from file if exists
    my $lastCountersFile = "$wrkdir/lastCounters-$server_id.file";
    if ( -r $lastCountersFile && -s $lastCountersFile ) {
      $lastCounters = retrieve($lastCountersFile);
    }

    if ( defined $lastCounters->{uptime} && $lastCounters->{uptime} < $currentCounters->{uptime} ) {

      my $calculated;
      my $delta = $currentCounters->{uptime} - $lastCounters->{uptime};

      my $category = "interfaces";
      foreach my $iface ( keys %{ $currentCounters->{$category} } ) {
        foreach my $metric (qw/ifHCInOctets ifHCOutOctets ifHCInMulticastPkts ifHCOutMulticastPkts ifHCInBroadcastPkts ifHCOutBroadcastPkts ifHCInUcastPkts ifHCOutUcastPkts/) {
          if ( !( ( defined $currentCounters->{$category}{$iface}{$metric} && $currentCounters->{$category}{$iface}{$metric} >= 0 ) && ( defined $lastCounters->{$category}{$iface}{$metric} && $lastCounters->{$category}{$iface}{$metric} >= 0 ) ) ) {
            next;
          }
          if ( $currentCounters->{$category}{$iface}{$metric} == $lastCounters->{$category}{$iface}{$metric} ) {

            # $data{$category};
            $data{servers}{$server_id}{$category}{$iface}{$metric} = 0;
          }
          elsif ( $currentCounters->{$category}{$iface}{$metric} > $lastCounters->{$category}{$iface}{$metric} ) {
            $data{servers}{$server_id}{$category}{$iface}{$metric} = sprintf( "%.4g", ( $currentCounters->{$category}{$iface}{$metric} - $lastCounters->{$category}{$iface}{$metric} ) / $delta );
          }

          # $line .= ";$calculated->{$category}{$metric}";
        }
      }
    }
    store( $currentCounters, $lastCountersFile );
    file_write("$wrkdir/lastCounters-$server_id.dump", Dumper $currentCounters) if $debug;
  }

  return 1;
}

sub prepare_perf {
  my ( %statsOut, %deviceStats );

  foreach my $server_id ( keys %{ $data{servers} } ) {

    # Load old minute data from file if exists
    my $minuteDataFile = "$wrkdir/minuteData-$server_id.file";
    my $minuteData;
    if ( -r $minuteDataFile && -s $minuteDataFile ) {
      $minuteData = retrieve($minuteDataFile);
    }

    my $uptime = $data{servers}{$server_id}{uptime};

    # ethernet interfaces
    foreach my $iface ( keys %{ $data{servers}{$server_id}{interfaces} } ) {
      my $stats = $data{servers}{$server_id}{interfaces}{$iface};
      my %sout;
      my $id = lc( Xormon::create_hash_key( $server_id . "ethport" . $iface ) );
      $sout{read}                                 = $stats->{ifHCInOctets};
      $sout{write}                                = $stats->{ifHCOutOctets};
      $sout{data_rate}                            = $stats->{ifHCInOctets} + $stats->{ifHCOutOctets};
      $sout{read_packet}                          = $stats->{ifHCInMulticastPkts} + $stats->{ifHCInBroadcastPkts} + $stats->{ifHCInUcastPkts};
      $sout{write_packet}                         = $stats->{ifHCOutMulticastPkts} + $stats->{ifHCOutBroadcastPkts} + $stats->{ifHCOutUcastPkts};
      $sout{packet_rate}                          = $sout{read_packet} + $sout{write_packet};
      $statsOut{exagrid}{ethport}{$id}{$act_time} = \%sout;
    }

    my %subdevStats;

    my $storageStats = $data{servers}{$server_id}{storages};
    if ( $storageStats->{1} ) {
      $subdevStats{memory_total}  = $storageStats->{1}{hrStorageSize} * 1024;
      $subdevStats{memory_buffer} = $storageStats->{6}{hrStorageUsed} * 1024;
      $subdevStats{memory_cached} = $storageStats->{7}{hrStorageUsed} * 1024;
      $subdevStats{memory_used}   = $storageStats->{1}{hrStorageUsed} * 1024 - $subdevStats{memory_buffer} - $subdevStats{memory_cached};
      $subdevStats{memory_free}   = $subdevStats{memory_total} - $subdevStats{memory_used};

    }
    my ( @cpuHistory, @readHistory, @writeHistory, @dedupHistory );
    foreach my $ts ( sort keys %{$minuteData} ) {
      #warn "sys: $uptime minute: $ts";
      if ( $ts > $uptime || $ts < ( $uptime - 270 ) ) {
        delete $minuteData->{$ts};
        #warn "deleted";
      }
      else {
        push @cpuHistory,   $minuteData->{$ts}{cpuload};
        push @readHistory,  $minuteData->{$ts}{exagridData}{egServerReadRate};
        push @writeHistory, $minuteData->{$ts}{exagridData}{egServerWriteRate};
        push @dedupHistory, $minuteData->{$ts}{exagridData}{egServerDedupRate};
      }
    }
    $subdevStats{cpu_busy}                = sprintf( "%.4g", avg(@cpuHistory) );
    $subdevStats{read}                    = sprintf( "%.4g", 10**6 * avg(@readHistory) );
    $subdevStats{write}                   = sprintf( "%.4g", 10**6 * avg(@writeHistory) );
    $subdevStats{data_rate}               = sprintf( "%.4g", $subdevStats{read} + $subdevStats{write} );
    $subdevStats{deduplication_data_rate} = sprintf( "%.4g", 10**6 * avg(@dedupHistory) );
    store( $minuteData, $minuteDataFile );

    if ( defined $minuteData->{$uptime}{exagridData} ) {
      my $lastExagridData = $minuteData->{$uptime}{exagridData};

      $subdevStats{landing_capacity_total}                  = $lastExagridData->{egLandingSpaceConfigured};
      $subdevStats{landing_capacity_free}                   = $lastExagridData->{egLandingSpaceAvailable};
      $subdevStats{retention_capacity_total}                = $lastExagridData->{egRetentionSpaceConfigured};
      $subdevStats{retention_capacity_free}                 = $lastExagridData->{egRetentionSpaceAvailable};
      $subdevStats{prim_shares_retention_capacity_used}     = $lastExagridData->{egRetentionSpacePrimaryShares};
      $subdevStats{replicas_retention_capacity_used}        = $lastExagridData->{egRetentionSpaceReplicas};
      $subdevStats{prim_shares_retention_capacity_pending}  = $lastExagridData->{egRetentionSpacePrimarySharesPendingPurge};
      $subdevStats{replicas_retention_capacity_pending}     = $lastExagridData->{egRetentionSpaceReplicasPendingPurge};
      $subdevStats{all_retention_capacity_pending}          = $lastExagridData->{egRetentionSpaceAllPendingPurgeBytes};
      $subdevStats{backup_capacity_free}                    = $lastExagridData->{egBackupDataAvailable};
      $subdevStats{backup_capacity_used}                    = $lastExagridData->{egBackupDataSpaceConsumed};
      $subdevStats{deduplication_capacity_pending}          = $lastExagridData->{egPendingDeduplication};
      $subdevStats{pending_deduplication_time}              = $lastExagridData->{egPendingDeduplicationAge};
      $subdevStats{replication_capacity_pending}            = $lastExagridData->{egPendingReplication};
      $subdevStats{pending_replication_time}                = $lastExagridData->{egPendingReplicationAge};
      $subdevStats{capacity_total}                          = $subdevStats{landing_capacity_total} + $subdevStats{retention_capacity_total};
      $subdevStats{capacity_free}                           = $subdevStats{landing_capacity_free};
      $subdevStats{capacity_used}                           = $subdevStats{capacity_total} - $subdevStats{capacity_free};

      $data{servers}{$server_id}{capacity_total} = $subdevStats{capacity_total};
      $data{servers}{$server_id}{capacity_used}  = $subdevStats{capacity_used};
      $data{servers}{$server_id}{capacity_free}  = $subdevStats{capacity_free};

      if ( $subdevStats{capacity_total} > 0 ) {
        $subdevStats{capacity_used_percent}                 = sprintf( "%.4g", ( $subdevStats{capacity_used} / $subdevStats{capacity_total} ) * 100 );
      }

      $statsOut{exagrid}{server}{$server_id}{$act_time} = \%subdevStats;

      # sum device perf stats
      $deviceStats{read}                    += $subdevStats{read};
      $deviceStats{write}                   += $subdevStats{write};
      $deviceStats{data_rate}               += $subdevStats{read} + $deviceStats{write};
      $deviceStats{deduplication_data_rate} += $subdevStats{deduplication_data_rate};

      # sum device capacities
      $deviceStats{landing_capacity_total}                  += $lastExagridData->{egLandingSpaceConfigured};
      $deviceStats{landing_capacity_free}                   += $lastExagridData->{egLandingSpaceAvailable};
      $deviceStats{retention_capacity_total}                += $lastExagridData->{egRetentionSpaceConfigured};
      $deviceStats{retention_capacity_free}                 += $lastExagridData->{egRetentionSpaceAvailable};
      $deviceStats{prim_shares_retention_capacity_used}     += $lastExagridData->{egRetentionSpacePrimaryShares};
      $deviceStats{replicas_retention_capacity_used}        += $lastExagridData->{egRetentionSpaceReplicas};
      $deviceStats{prim_shares_retention_capacity_pending}  += $lastExagridData->{egRetentionSpacePrimarySharesPendingPurge};
      $deviceStats{replicas_retention_capacity_pending}     += $lastExagridData->{egRetentionSpaceReplicasPendingPurge};
      $deviceStats{all_retention_capacity_pending}          += $lastExagridData->{egRetentionSpaceAllPendingPurgeBytes};
      $deviceStats{backup_capacity_free}                    += $lastExagridData->{egBackupDataAvailable};
      $deviceStats{backup_capacity_used}                    += $lastExagridData->{egBackupDataSpaceConsumed};
      $deviceStats{deduplication_capacity_pending}          += $lastExagridData->{egPendingDeduplication};
      $deviceStats{pending_deduplication_time}              += $lastExagridData->{egPendingDeduplicationAge};
      $deviceStats{replication_capacity_pending}            += $lastExagridData->{egPendingReplication};
      $deviceStats{pending_replication_time}                += $lastExagridData->{egPendingReplicationAge};

    }
  }
  $deviceStats{capacity_total}                          = $deviceStats{landing_capacity_total} + $deviceStats{retention_capacity_total};
  $deviceStats{capacity_free}                           = $deviceStats{landing_capacity_free};
  $deviceStats{capacity_used}                           = $deviceStats{capacity_total} - $deviceStats{capacity_free};
  if ( $deviceStats{capacity_total} > 0 ) {
    $deviceStats{capacity_used_percent}                 = sprintf( "%.4g", ( $deviceStats{capacity_used} / $deviceStats{capacity_total} ) * 100 );
  }


  $statsOut{exagrid}{device}{$device_uuid}{$act_time} = \%deviceStats;
  return \%statsOut;
}

sub health_status {
  my @hs             = ();
  my @status_reason  = ();
  my $status_summary = "unknown";

  # 1 Server has no alarms
  # 2 Server is in a Warning Alarm State
  # 3 Server is in an Error Alarm State"

  SNMP_lib::collect_san( \%data, $sess, 'configuration', 'exagridServerStatus' );

  if ( $data{'configuration'}{'exagridServerStatus'} ) {
    my $device_status = $data{'configuration'}{'exagridServerStatus'};

    if ( $device_status eq "1" ) {
      $status_summary = "ok";
      # push( @status_reason, "Server $device_name status is OK." );
    }
    elsif ( $device_status eq "2" ) {
      $status_summary = "warning";
      push( @status_reason, "Server $device_name status is Warning." );
    }
    elsif ( $device_status eq "3" ) {
      $status_summary = "error";
      push( @status_reason, "Server $device_name status is Error." );
    }
  }
  #
  # add status summary
  #
  push( @hs, { "item_id" => $device_uuid, "status" => $status_summary, "data" => join( "\n", @status_reason ) } );

  # send statuses
  my $rc = $xormon->saveStatus( \@hs );
  $logger->info("save health status: $rc");

  #print Dumper @hs;
  #print "HS : send statuses : $rc\n";

  return 1;
}

sub send_conf {
  my @architecture;
  my %conf;

  #
  # device (storage)
  #
  push(
    @architecture,
    { "item_id"    => $device_uuid,
      "hostcfg_id" => $device_uuid,
      "label"      => $device_name,
      "hw_type"    => "exagrid",
      "subsystem"  => "device",
      "parents"    => []
    }
  );
  my $device_conf;
  foreach my $server_id ( keys %{ $data{servers} } ) {
    push(
      @architecture,
      { "item_id"    => $server_id,
        "label"      => $data{servers}{$server_id}{label},
        "hw_type"    => "exagrid",
        "subsystem"  => "server",
        "hostcfg_id" => $device_uuid,
        "parents"    => [$device_uuid],
      }
    );
    foreach my $iface ( keys %{ $data{servers}{$server_id}{interfaces} } ) {
      my $id = lc( Xormon::create_hash_key( $server_id . "ethport" . $iface ) );
      push(
        @architecture,
        { "item_id"    => $id,
          "label"      => $iface,
          "hw_type"    => "exagrid",
          "subsystem"  => "ethport",
          "hostcfg_id" => $device_uuid,
          "parents"    => [ $device_uuid, $server_id ],
        }
      );
    }

    # conf
    if ( exists $data{servers}{$server_id}{configuration}{sysDescr} ) {
      my ( $model, $os_version ) = split( ", ", $data{servers}{$server_id}{configuration}{sysDescr} );
      $conf{$server_id}{model}   = $model;
      $device_conf->{models}{$model} = 1;
      $conf{$server_id}{version} = $os_version;
      $conf{$server_id}{uptime}  = uptime_to_dhms( $data{servers}{$server_id}{configuration}{sysUpTime} / 100 );
      $conf{$server_id}{hostname}   = $data{servers}{$server_id}{host};
      $conf{$server_id}{ip_address} = $data{servers}{$server_id}{configuration}{ip_address};
      $device_conf->{ip_addresses}{ $conf{$server_id}{ip_address} } = 1;

      #$conf{$server_id}{capacity_total} = sprintf( "%.3g", $data{servers}{$server_id}{capacity_total} / 1024 ** 4 );
      #$conf{$server_id}{capacity_used}  = sprintf( "%.3g", $data{servers}{$server_id}{capacity_used}  / 1024 ** 4 );
      #$conf{$server_id}{capacity_free}  = sprintf( "%.3g", $data{servers}{$server_id}{capacity_free}  / 1024 ** 4 );
      $conf{$server_id}{capacity_total} = $data{servers}{$server_id}{capacity_total};
      $conf{$server_id}{capacity_used}  = $data{servers}{$server_id}{capacity_used};
      $conf{$server_id}{capacity_free}  = $data{servers}{$server_id}{capacity_free};

    }
    $device_conf->{servers}{ $data{servers}{$server_id}{label} } = 1;
  }
  $conf{$device_uuid}{model}      = join(",", sort keys %{ $device_conf->{models} } );
  $conf{$device_uuid}{node_name}  = join(",", sort keys %{ $device_conf->{servers} } );
  $conf{$device_uuid}{ip_address} = join(",", sort keys %{ $device_conf->{ip_addresses} } );

  #if ( exists $data{configuration}{sysUpTime} ) {
  #  ( $conf{$switch_uuid}{'days_up'}, undef ) = split( ":", $data{configuration}{sysUpTime} );
  #}

  #print "#################### Architecture\n";
  #print Dumper @architecture;
  #print "#################### CONF\n";
  #print Dumper \%conf;

  #save architecture
  my $rc_arch = $xormon->saveArchitecture( \@architecture );
  $logger->info("save architecture: $rc_arch");

  #save configuration
  my $rc_conf = $xormon->saveConfJSON( \%conf );
  $logger->info("save conf: $rc_conf");

  return 1;
}

sub file_write {
  my $file = shift;
  open my $IO, ">", $file or die "Cannot open $file for output: $!\n";
  print $IO @_;
  close $IO;
}

sub uptime_to_dhms {
    my $total_seconds = shift;

    my $days = int($total_seconds / 86400);
    $total_seconds -= $days * 86400;

    my $hours = int($total_seconds / 3600);
    $total_seconds -= $hours * 3600;

    my $minutes = int($total_seconds / 60);
    $total_seconds -= $minutes * 60;

    my $seconds = int $total_seconds;

    # Return formatted string
    if ($days) {
      return sprintf("%d days, %2d:%02d:%02d", $days, $hours, $minutes, $seconds);
    }
    else {
      return sprintf("%2d:%02d:%02d", $hours, $minutes, $seconds);
    }
}

=pod
index of exagridServerData with description
0 egLandingSpaceConfiguredWholeGigabytes, "The amount of configured landing space scaled to GigaBytes (10^9) bytes"
1 egLandingSpaceConfiguredFractionalGigabytes, "The amount of configured landing space below 1 Gigabyte in bytes"
2 egLandingSpaceAvailableWholeGigabytes, "The amount of available landing space scaled to GigaBytes (10^9) bytes"
3 egLandingSpaceAvailableFractionalGigabytes, "The amount of available landing space below 1 Gigabyte in bytes"
4 egRetentionSpaceConfiguredWholeGigabytes, "The amount of configured retention space scaled to GigaBytes (10^9) bytes"
5 egRetentionSpaceConfiguredFractionalGigabytes, "The amount of configured retention space below 1 Gigabyte in bytes"
6 egRetentionSpaceAvailableWholeGigabytes, "The amount of available retention space scaled to GigaBytes (10^9) bytes"
7 egRetentionSpaceAvailableFractionalGigabytes, "The amount of available retention space below 1 Gigabyte in bytes"
8 egRetentionSpacePrimarySharesWholeGigabytes, "The amount of retention space consumed by primary shares located anywhere in the Site scaled to GigaBytes (10^9) bytes"
9 egRetentionSpacePrimarySharesFractionalGigabytes, "The amount of retention space consumed by primary shares located anywhere in the Site below 1 Gigabyte in bytes"
10 egRetentionSpaceReplicasWholeGigabytes, "The amount of retention space consumed by incoming replication from other Sites scaled to GigaBytes (10^9) bytes"
11 egRetentionSpaceReplicasFractionalGigabytes, "The amount of retention space consumed by incoming replication from other Sites below 1 Gigabyte in bytes"
12 egRetentionSpacePrimarySharesPendingPurgeWholeGigabytes, "The amount of retention space consumed by retention time locked primary shares located anywhere in the Site scaled to GigaBytes (10^9) bytes"
13 egRetentionSpacePrimarySharesPendingPurgeFractionalGigabytes, "The amount of retention space consumed by retention time locked primary shares located anywhere in the Site below 1 Gigabyte in bytes"
14 egRetentionSpaceReplicasPendingPurgeWholeGigabytes, "The amount of retention space consumed by retention time locked incoming replication from other Sites scaled to GigaBytes (10^9) bytes"
15 egRetentionSpaceReplicasPendingPurgeFractionalGigabytes, "The amount of retention space consumed by retention time locked incoming replication from other Sites below 1 Gigabyte in bytes"
16 egRetentionSpaceAllPendingPurgeBytesWholeGigabytes, "The amount of retention space consumed by all retention time locked data for shares in the Site and incoming replication from other Sites scaled to GigaBytes (10^9) bytes"
17 egRetentionSpaceAllPendingPurgeBytesFractionalGigabytes, "The amount of retention space consumed by all retention time locked data for shares in the Site and incoming replication from other Sites below 1 Gigabyte in bytes"
18 egBackupDataAvailableWholeGigabytes, "The amount of data available for restore by a backup application scaled to GigaBytes (10^9) bytes"
19 egBackupDataAvailableFractionalGigabytes, "The amount of data available for restore by a backup application below 1 Gigabyte in bytes"
20 egBackupDataSpaceConsumedWholeGigabytes, "The amount of consumed retention space scaled to GigaBytes (10^9) bytes"
21egBackupDataSpaceConsumedFractionalGigabytes, "The amount of consumed retention space below 1 Gigabyte in bytes"
22 egPendingDeduplicationWholeGigabytes, "The amount of data not yet deduplicated scaled to GigaBytes (10^9) bytes"
23 egPendingDeduplicationFractionalGigabytes, "The amount of data not yet deduplicated below 1 Gigabyte in bytes"
24 egPendingDeduplicationAge, "The amount of time that data has been available for deduplication, but has not yet been deduplicated"
25 egPendingReplicationWholeGigabytes, "The amount of data that has not yet completed replication scaled to GigaBytes (10^9) bytes"
26 egPendingReplicationFractionalGigabytes, "The amount of data that has not yet completed replication below 1 Gigabyte in bytes"
27 egPendingReplicationAge, "The amount of time that data has been available for replication, but has not yet been replicated"
28 egServerAlarmState, "Current alarm state of the server. 3 Server is in an Error Alarm State"
29 egServerReadRateMegabytesSec, "Rate at which data is being read from the ExaGrid server, in megabytes per second"
30 egServerWriteRateMegabytesSec, "Rate at which data is being written to the ExaGrid server, in megabytes per second"
31 egServerDedupRateMegabytesSec, "Rate at which data previously landed is being deduplicated on this ExaGrid server, in megabytes per second"
=cut

# suppress unitialized warning from SNMP Perl module on Debian
# Use of uninitialized value $stopcond in quotemeta at /usr/lib/x86_64-linux-gnu/perl5/5.36/SNMP.pm line 884
$SIG{__WARN__} = sub {
  return if $_[0] =~ /stopcond in quotemeta/;
  print STDERR $_[0];
};

1;
