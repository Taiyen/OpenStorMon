package SanCisco;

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
my $sess;

my $cfg_time              = 1;
my $act_time              = "";
my $sample_rate           = 300;
my $debug                 = "";
my $snmp_request_sleep    = 1; # use one second as a default sleep between each snmp request
my $snmp_gettable_timeout = 120;
my $device_data           = {};

my $switch_name;
my $switch_uuid;

# debug modes
#
# debug=1
# show how long takes data collection
#
# debug=2
# show all collected data and device data
#
# debug=snmp_gettable
# show collected data via snmp_gettable

sub collect {
  $xormon   = shift;
  $cfg      = shift;
  $wrkdir   = shift;
  $act_time = time();

  #
  # test main variables
  #
  $switch_uuid = ( exists $cfg->{'hostcfg_id'} )  ? $cfg->{'hostcfg_id'}  : Xormon::error("Cannot continue, 'hostcfg_id' is not configured!")  && return "error";
  $switch_name = ( exists $cfg->{'hostalias'} )   ? $cfg->{'hostalias'}   : Xormon::error("Cannot continue, 'hostalias' is not configured!")   && return "error";
  $logger = XormonLogger->new( 'sancisco', $cfg->{hostcfg_id}, $cfg->{hostalias} );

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
  if ( exists $cfg->{"disable_snmp_gettable"} && $cfg->{"disable_snmp_gettable"} eq "1" ) {
    $logger->info("disable_snmp_gettable=$cfg->{disable_snmp_gettable}");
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

  #
  # check if it is time to collect configuration (only once per hour)
  #
  if ( exists $device_data->{last_conf_timestamp} && time() - $device_data->{last_conf_timestamp} < 3600 ) {
    $cfg_time = 0;
  }

  #
  # initialize SNMP
  #
  debug_print("1","initialize SNMP: START");
  SNMP_lib::initialize_snmp($cfg);
  SNMP_lib::initialize_mibs('san');
  $sess = SNMP_lib::new_session();
  unless ( defined $sess ) {
    $xormon->isConnected(0, "Unable to set session! Most probably firewall issue.");
    $xormon->hasData(-1);
    $logger->error("Unable to set session! Most probably firewall issue. Exiting...") && return "error";
  }
  debug_print("1","initialize SNMP: END");

  #
  # connection status
  #
  debug_print("1","connection status: START");
  my ( $conn_status, $reason ) = SNMP_lib::collect_san( \%data, $sess, 'configuration', 'sysName', '', 1, $debug, $logger ); # 1 -> conn test
  if ( $conn_status ) {
    $xormon->isConnected(1);
  }
  else {
    $xormon->isConnected(0, $reason);
    $xormon->hasData(-1);
    $logger->error($reason);
    $logger->error("Connection to the switch doesn't work! Exiting...") && return "error";
  }
  debug_print("1","connection status: END");

  #
  # collect perf data
  #
  collect_perf();

  #
  # conf data (only once per hour), send it before perf data
  #
  if ( $cfg_time ) {
    collect_conf();
    send_conf();

    $device_data->{last_conf_timestamp} = time();
  }

  #
  # send perf data
  #
  my $perf_out = prepare_perf();
  my $rc       = $xormon->saveJSON2($perf_out);
  my $status   = "error";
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
    $xormon->hasData(0, "no available stats: $status");
  }

  #
  # health status
  #
  health_status();

  if ( $debug eq "2" ) {
    $logger->info(Dumper \%data);
    $logger->info(Dumper $device_data);
  }

  #
  # save microservice data for this device
  #
  $xormon->saveData(\%{ $device_data });

  debug_print(2, Dumper \%data);

  return $status;
}

sub health_status {
  debug_print("1","health_status: START");

  my @hs             = ();
  my @status_reason  = ();
  my $status_summary = "unknown";
  my %conf;

  #
  # switch status
  #
  if ( exists $data{'configuration'}{'connUnitStatus'} && $data{'configuration'}{'connUnitStatus'} ne '' ) {
    my $switch_status = $data{'configuration'}{'connUnitStatus'};

    if ( $switch_status eq "ok" ) {
      #push(@hs, { "item_id" => $switch_uuid, "status" => "ok", "data" => "The operational status of the switch $switch_name is Healthy/ok." });
      $status_summary = "ok";
      push(@status_reason, "The operational status of the switch $switch_name is Healthy/ok.")
    }
    elsif ( $switch_status eq "unused" ) {
      #push(@hs, { "item_id" => $switch_uuid, "status" => "ok", "data" => "The operational status of the switch $switch_name is Unmonitored." });
      $status_summary = "ok";
      push(@status_reason, "The operational status of the switch $switch_name is Unmonitored.")
    }
    elsif ( $switch_status eq "unknown" ) {
      #push(@hs, { "item_id" => $switch_uuid, "status" => "unknown", "data" => "The operational status of the switch $switch_name is Unknown." });
      $status_summary = "unknown";
      push(@status_reason, "The operational status of the switch $switch_name is Unknown.")
    }
    elsif ( $switch_status eq "warning" ) {
      #push(@hs, { "item_id" => $switch_uuid, "status" => "warning", "data" => "The operational status of the switch $switch_name is Marginal/Warning." });
      $status_summary = "warning";
      push(@status_reason, "The operational status of the switch $switch_name is Marginal/Warning.")
    }
    elsif ( $switch_status eq "failed" ) {
      #push(@hs, { "item_id" => $switch_uuid, "status" => "error", "data" => "The operational status of the switch $switch_name is Down/Failed." });
      $status_summary = "error";
      push(@status_reason, "The operational status of the switch $switch_name is Down/Failed.")
    }
  }
  #else {
  #  push(@hs, { "item_id" => $switch_uuid, "status" => "unknown" });
  #}

  # load operational status reason file
  my $reason_list;
  my $reason_file = "$wrkdir/../../operational_status_reason.json";
  #if ( -f "$wrkdir/../../custom-operational_status_reason.json" ) {
  #  # possibility how to use custom statuses
  #  $reason_file = "$wrkdir/../../custom-operational_status_reason.json";
  #}
  if ( -f $reason_file ) {
    $reason_list = Xormon::read_json($reason_file);
  }
  else {
    $logger->error("$reason_file doesn't exist!" . __FILE__ . ":" . __LINE__ ) && return 0;
  }

  #
  # sanport statuses
  #
  if ( exists $data{ports} ) {
    foreach ( sort { $a <=> $b } keys( %{ $data{ports} } ) ) {
      my $var = $data{ports}{$_};

      if ( exists $var->{ifName} && $var->{ifName} ne '' ) {
        unless ( supported_port($var->{ifName}) ) { next; } # skip unsupported ports
        my $label = set_port_name($var->{ifName});

        if ( exists $var->{'ifAlias'} )  {
          my $alias = $var->{'ifAlias'};
          $alias    =~ s/\\//g;
          $alias    =~ s/\r//g;
          $alias    =~ s/'//g;

          # add alias to the label
          $label .= " [$alias]";
        }

        my $id = lc( Xormon::create_hash_key($switch_uuid."sanport".$var->{ifName}) );

        my $phys_status        = ( exists $var->{'ifAdminStatus'} )       ? $var->{'ifAdminStatus'}       : "";
        my $oper_status        = ( exists $var->{'ifOperStatus'} )        ? $var->{'ifOperStatus'}        : "";
        my $oper_status_reason = ( exists $var->{'fcIfOperStatusCause'} ) ? $var->{'fcIfOperStatusCause'} : "";

        $conf{$id}{'physical_status'}           = $phys_status;
        $conf{$id}{'operational_status'}        = $oper_status;
        $conf{$id}{'operational_status_reason'} = $oper_status_reason;

        # only ok or error
        #
        if ( $phys_status eq "down" ) {
          # Administratively down port (ifAdminStatus = down, i.e. "shutdown" on the switch) is never an error.
          # The port is disabled on purpose (or never enabled), so it must not put the whole switch into error.
          # It is checked first, so it wins over the dormant/lowerLayerDown check, the OSR_* overrides
          # from the ms advanced cfg and the red reasons in operational_status_reason.json.
          # Usually such a port reports reason "adminDown" (yellow anyway), but a port with a HW fault keeps
          # reporting e.g. "hwFailure" (red) even after shutdown / out-of-service.
          # The port keeps its status message (reason is still visible in Health Status), only the status is ok.
          # The switch itself does not report the port as error (it is not added to @status_reason).
          push(@hs, { "item_id" => $id, "status" => "ok", "data" => "Port $label: The operational status is $oper_status, the physical status is $phys_status and operational status reason is $oper_status_reason." });
        }
        elsif ( $oper_status eq "dormant" || $oper_status eq "lowerLayerDown" ) {
          push(@hs, { "item_id" => $id, "status" => "error", "data" => "Port $label: The operational status is $oper_status, the physical status is $phys_status and operational status reason is $oper_status_reason." });
          $status_summary = "error";
          push(@status_reason, "Port $label: The operational status is $oper_status, the physical status is $phys_status and operational status reason is $oper_status_reason.")
        }
        elsif ( $oper_status_reason ne '' && exists $cfg->{"OSR_$oper_status_reason"} ) {
          if ( $cfg->{"OSR_$oper_status_reason"} eq "red" ) {
            # at first check if there is a red color for this status in the ms advance cfg
            push(@hs, { "item_id" => $id, "status" => "error", "data" => "Port $label: The operational status is $oper_status, the physical status is $phys_status and operational status reason is $oper_status_reason." });
            $status_summary = "error";
            push(@status_reason, "Port $label: The operational status is $oper_status, the physical status is $phys_status and operational status reason is $oper_status_reason.")
          }
          else {
            push(@hs, { "item_id" => $id, "status" => "ok", "data" => "Port $label: The operational status is $oper_status, the physical status is $phys_status and operational status reason is $oper_status_reason." });
          }
        }
        elsif ( $oper_status_reason ne '' && exists $reason_list->{$oper_status_reason} && $reason_list->{$oper_status_reason} eq "red" ) {
          push(@hs, { "item_id" => $id, "status" => "error", "data" => "Port $label: The operational status is $oper_status, the physical status is $phys_status and operational status reason is $oper_status_reason." });
          $status_summary = "error";
          push(@status_reason, "Port $label: The operational status is $oper_status, the physical status is $phys_status and operational status reason is $oper_status_reason.")
        }
        else {
          push(@hs, { "item_id" => $id, "status" => "ok", "data" => "Port $label: The operational status is $oper_status, the physical status is $phys_status and operational status reason is $oper_status_reason." });
        }
      }
    }
  }

  #
  # add switch status summary (including red states of the ports)
  #
  push(@hs, { "item_id" => $switch_uuid, "status" => $status_summary, "data" => join("\n", @status_reason) });

  # send statuses
  my $rc = $xormon->saveStatus(\@hs);
  $logger->info("save health status: $rc");
  #print Dumper @hs;
  #print "HS : send statuses : $rc\n";

  #
  # port statuses (save it here, every MS run)
  #
  my $rc_conf = $xormon->saveConfJSON(\%conf);
  $logger->info("save port HS: $rc_conf");

  debug_print("1","health_status: END");

  return 1;
}

sub prepare_perf {
  debug_print("1","prepare_perf: START");

  my %stats_last;
  my %stats_now;
  my %stats_out;

  #
  # switch stats
  #
  if ( exists $data{'configuration'}{'cseSysCPUUtilization'} ) {
    $data{'configuration'}{'cseSysCPUUtilization'} =~ s/\s+%//;
    $stats_out{sancisco}{device}{$switch_uuid}{$act_time}{cpu_system} = Xormon::formatNumberByType("float4",$data{'configuration'}{'cseSysCPUUtilization'});
  }
  if ( exists $data{'configuration'}{'cseSysMemoryUtilization'} ) {
    $data{'configuration'}{'cseSysMemoryUtilization'} =~ s/\s+%//;
    $stats_out{sancisco}{device}{$switch_uuid}{$act_time}{memory_used_percent} = Xormon::formatNumberByType("float4",$data{'configuration'}{'cseSysMemoryUtilization'});
  }

  #
  # load last stats (it's necessary for converting counters to gauge)
  #
  my $last_stats_file  = "$wrkdir/last_stats.json";
  my $convert_counters = 0;
  my $timediff         = "";
  my @add_timestamps   = ();
  if ( -f $last_stats_file ) {
    eval { %stats_last = %{ Xormon::read_json($last_stats_file) }; };
    if ( exists $stats_last{timestamp} ) {
      $timediff = $act_time - $stats_last{timestamp};
      #if ( $timediff < ( 2 * $sample_rate ) && $timediff >= ( $sample_rate - 60 ) ) { # convert counter only when timediff is between 4 and 10 minutes
      if ( $timediff < ( 12 * $sample_rate ) && $timediff >= ( $sample_rate - 60 ) ) { # convert counter only when timediff is between 4 and 10 minutes
        $convert_counters = 1;

        # if fetch task is longer than 2x300, then is necessary to save stats also for the previous 5 minutes samples
        #if ( $timediff > ( 2 * $sample_rate ) ) {
        if ( $timediff > ( $sample_rate + 60 ) ) {
          #my $max = int( $timediff / $sample_rate );
          my $max = int( $timediff / $sample_rate ) + 1;
          for ( my $i = 1; $i < $max; $i++ ) {
            my $prev_timestamp = $act_time - ( $i * $sample_rate);

            #if ( $prev_timestamp > $stats_last{timestamp} && ( $prev_timestamp - $stats_last{timestamp}) > ( $sample_rate - 60 ) ) {
            if ( $prev_timestamp > $stats_last{timestamp} ) {
              push(@add_timestamps, $prev_timestamp);
            }
          }
          @add_timestamps = sort @add_timestamps;
        }
      }
      else {
        $logger->error( "Cannot convert counters to gauge. \$act_time=$act_time (".localtime($act_time)."), \$stats_last{timestamp}=$stats_last{timestamp} (".localtime($stats_last{timestamp})."), \$timediff=$timediff " . __FILE__ . ":" . __LINE__ );
      }
    }
    else {
      $logger->error( "Something wrong \$stats_last{timestamp} doesn't exist!" . __FILE__ . ":" . __LINE__ );
    }
  }

  #
  # ports stats
  #
  my $ports_count = 0;
  if ( exists $data{ports} ) {
    foreach ( sort { $a <=> $b } keys( %{ $data{ports} } ) ) {
      my $var = $data{ports}{$_};

      if ( exists $var->{ifName} && $var->{ifName} ne '' ) {
        unless ( supported_port($var->{ifName}) ) { next; } # skip unsupported ports
        $var->{ifName} = set_port_name($var->{ifName});

        my $id = lc( Xormon::create_hash_key($switch_uuid."sanport".$var->{ifName}) );

        #
        # counters
        #
        # set current counters
        $stats_now{timestamp} = $act_time;

        if ( exists $var->{ifHCOutOctets}    && Xormon::isdigit($var->{ifHCOutOctets}) )    { $stats_now{$id}{data_out}   = $var->{ifHCOutOctets}; }
        if ( exists $var->{ifHCInOctets}     && Xormon::isdigit($var->{ifHCInOctets}) )     { $stats_now{$id}{data_in}    = $var->{ifHCInOctets}; }
        if ( exists $var->{fcIfC3OutFrames}  && Xormon::isdigit($var->{fcIfC3OutFrames}) )  { $stats_now{$id}{frames_out} = $var->{fcIfC3OutFrames}; }
        if ( exists $var->{fcIfC3InFrames}   && Xormon::isdigit($var->{fcIfC3InFrames}) )   { $stats_now{$id}{frames_in}  = $var->{fcIfC3InFrames}; }
        if ( exists $var->{fcIfInvalidCrcs}  && Xormon::isdigit($var->{fcIfInvalidCrcs}) )  { $stats_now{$id}{crc_errors} = $var->{fcIfInvalidCrcs}; }
        if ( exists $var->{fcIfLinkFailures} && Xormon::isdigit($var->{fcIfLinkFailures}) ) { $stats_now{$id}{link_fail}  = $var->{fcIfLinkFailures}; }
        if ( exists $var->{fcIfSyncLosses}   && Xormon::isdigit($var->{fcIfSyncLosses}) )   { $stats_now{$id}{loss_sync}  = $var->{fcIfSyncLosses}; }
        if ( $var->{ifName} =~ m/^fc/ || $var->{ifName} =~ m/^portChannel/ ) { # only for these ports
          if ( exists $var->{fcIfBBCreditTransistionFromZero} && Xormon::isdigit($var->{fcIfBBCreditTransistionFromZero}) ) { $stats_now{$id}{bb_credits} = $var->{fcIfBBCreditTransistionFromZero}; }
        }

        # prepare stats to DB (convert counters to gauge)
        if ( $convert_counters && exists $stats_last{$id} ) {
          if ( exists $stats_now{$id}{data_out}   && exists $stats_last{$id}{data_out} )   { $stats_out{sancisco}{sanport}{$id}{$act_time}{data_out}   = make_gauge($timediff,$stats_now{$id}{data_out},$stats_last{$id}{data_out}); }
          if ( exists $stats_now{$id}{data_in}    && exists $stats_last{$id}{data_in} )    { $stats_out{sancisco}{sanport}{$id}{$act_time}{data_in}    = make_gauge($timediff,$stats_now{$id}{data_in},$stats_last{$id}{data_in}); }
          if ( exists $stats_now{$id}{frames_out} && exists $stats_last{$id}{frames_out} ) { $stats_out{sancisco}{sanport}{$id}{$act_time}{frames_out} = make_gauge_int($timediff,$stats_now{$id}{frames_out},$stats_last{$id}{frames_out}); }
          if ( exists $stats_now{$id}{frames_in}  && exists $stats_last{$id}{frames_in} )  { $stats_out{sancisco}{sanport}{$id}{$act_time}{frames_in}  = make_gauge_int($timediff,$stats_now{$id}{frames_in},$stats_last{$id}{frames_in}); }
          if ( exists $stats_now{$id}{bb_credits} && exists $stats_last{$id}{bb_credits} ) { $stats_out{sancisco}{sanport}{$id}{$act_time}{bb_credits} = make_gauge($timediff,$stats_now{$id}{bb_credits},$stats_last{$id}{bb_credits}); }
          if ( exists $stats_now{$id}{crc_errors} && exists $stats_last{$id}{crc_errors} ) { $stats_out{sancisco}{sanport}{$id}{$act_time}{crc_errors} = delta($timediff,$stats_now{$id}{crc_errors},$stats_last{$id}{crc_errors}); }
          if ( exists $stats_now{$id}{link_fail}  && exists $stats_last{$id}{link_fail} )  { $stats_out{sancisco}{sanport}{$id}{$act_time}{link_fail}  = delta($timediff,$stats_now{$id}{link_fail},$stats_last{$id}{link_fail}); }
          if ( exists $stats_now{$id}{loss_sync}  && exists $stats_last{$id}{loss_sync} )  { $stats_out{sancisco}{sanport}{$id}{$act_time}{loss_sync}  = delta($timediff,$stats_now{$id}{loss_sync},$stats_last{$id}{loss_sync}); }

          # port speed + utilization + check if max speed was ixceeded
          if ( exists $var->{ifHighSpeed} && Xormon::isdigit($var->{ifHighSpeed}) ) { # IF-MIB::ifHighSpeed.16777216 = Gauge32: 4000 (Mb / 1000 = 4 Gbps)
            #my $port_speed = Xormon::returnBytes($var->{ifHighSpeed}, "KB"); # 1024
            my $port_speed = ( $var->{ifHighSpeed} * 1000 * 1000 ) / 8; # from Mb/s to B/s
                                                                        # must be (*1000*1000)/8, ( 4000 Mb / 1000 ) = 4 Gbps )

            if ( exists $stats_out{sancisco}{sanport}{$id}{$act_time}{data_in} && $stats_out{sancisco}{sanport}{$id}{$act_time}{data_in} ne '' ) {

              if ( $stats_out{sancisco}{sanport}{$id}{$act_time}{data_in} > $port_speed ) {
                $logger->error("The port $var->{ifName}:$id max speed has been exceeded! data_in max=$port_speed, current=$stats_out{sancisco}{sanport}{$id}{$act_time}{data_in}");
                delete($stats_out{sancisco}{sanport}{$id}{$act_time}{data_in});
              }
              elsif ( $port_speed > 0 ) {
                $stats_out{sancisco}{sanport}{$id}{$act_time}{utilization_in} = Xormon::formatNumberByType("float4", ( $stats_out{sancisco}{sanport}{$id}{$act_time}{data_in} / $port_speed ) * 100 );
              }

              # save data in bits
              if ( exists $stats_out{sancisco}{sanport}{$id}{$act_time}{data_in} ) {
                $stats_out{sancisco}{sanport}{$id}{$act_time}{bits_data_in} = $stats_out{sancisco}{sanport}{$id}{$act_time}{data_in} * 8;
              }
            }
            if ( exists $stats_out{sancisco}{sanport}{$id}{$act_time}{data_out} && $stats_out{sancisco}{sanport}{$id}{$act_time}{data_out} ne '' ) {

              if ( $stats_out{sancisco}{sanport}{$id}{$act_time}{data_out} > $port_speed ) {
                $logger->error("The port $var->{ifName}:$id max speed has been exceeded! data_out max=$port_speed, current=$stats_out{sancisco}{sanport}{$id}{$act_time}{data_out}");
                delete($stats_out{sancisco}{sanport}{$id}{$act_time}{data_out});
              }
              elsif ( $port_speed > 0 ) {
                $stats_out{sancisco}{sanport}{$id}{$act_time}{utilization_out} = Xormon::formatNumberByType("float4", ( $stats_out{sancisco}{sanport}{$id}{$act_time}{data_out} / $port_speed ) * 100 );
              }

              # save data in bits
              if ( exists $stats_out{sancisco}{sanport}{$id}{$act_time}{data_out} ) {
                $stats_out{sancisco}{sanport}{$id}{$act_time}{bits_data_out} = $stats_out{sancisco}{sanport}{$id}{$act_time}{data_out} * 8;
              }
            }
          }

          # missing credits in % of time
          if ( exists $stats_out{sancisco}{sanport}{$id}{$act_time}{bb_credits} && Xormon::isdigit($stats_out{sancisco}{sanport}{$id}{$act_time}{bb_credits}) ) {
            #  $val = 0.0000025;
            #  $cmd .= " DEF:value${i}=\\\"$rrd\\\":$item_rrd:AVERAGE";
            #  $cmd .= " CDEF:valmb1_${i}=value${i},$val,*";
            #  $cmd .= " CDEF:valmb2_${i}=valmb1_${i},60,/";
            #  $cmd .= " CDEF:valmb3_${i}=valmb2_${i},100,*";
            #  $cmd .= " CDEF:valmb${i}=valmb3_${i},1000,GT,UNKN,valmb3_${i},IF";
            #  $cmd .= " $gtype:valmb${i}$color[$col_indx]:\\\"$port_space\\\"";
            #my $value = ( $stats_out{sancisco}{sanport}{$id}{$act_time}{bb_credits} * 0.00025 ) / 300; # replace 60 by 300, bcs step is 5 minutes now instead of 1 minute in stor
            #my $value = ( $stats_out{sancisco}{sanport}{$id}{$act_time}{bb_credits} * 0.00025 ) / $timediff;
            my $value = ( $stats_out{sancisco}{sanport}{$id}{$act_time}{bb_credits} * 0.00025 ); # value is per second (it was devided by timediff in make_gauge function)
            if ( $value > 1000 ) {
              $stats_out{sancisco}{sanport}{$id}{$act_time}{bb_credits} = "";
            }
            else {
              $stats_out{sancisco}{sanport}{$id}{$act_time}{bb_credits} = sprintf( '%.4f', $value );
            }
          }

          # aggregate stats
          if ( exists $stats_out{sancisco}{sanport}{$id}{$act_time}{data_out} && Xormon::isdigit($stats_out{sancisco}{sanport}{$id}{$act_time}{data_out}) ) {
            if ( exists $stats_out{sancisco}{device}{$switch_uuid}{$act_time}{data_out} ) {
              $stats_out{sancisco}{device}{$switch_uuid}{$act_time}{data_out} += $stats_out{sancisco}{sanport}{$id}{$act_time}{data_out};
            }
            else {
              $stats_out{sancisco}{device}{$switch_uuid}{$act_time}{data_out} = $stats_out{sancisco}{sanport}{$id}{$act_time}{data_out};
            }
          }
          if ( exists $stats_out{sancisco}{sanport}{$id}{$act_time}{data_in} && Xormon::isdigit($stats_out{sancisco}{sanport}{$id}{$act_time}{data_in}) ) {
            if ( exists $stats_out{sancisco}{device}{$switch_uuid}{$act_time}{data_in} ) {
              $stats_out{sancisco}{device}{$switch_uuid}{$act_time}{data_in} += $stats_out{sancisco}{sanport}{$id}{$act_time}{data_in};
            }
            else {
              $stats_out{sancisco}{device}{$switch_uuid}{$act_time}{data_in} = $stats_out{sancisco}{sanport}{$id}{$act_time}{data_in};
            }
          }
          if ( exists $stats_out{sancisco}{sanport}{$id}{$act_time}{bits_data_out} && Xormon::isdigit($stats_out{sancisco}{sanport}{$id}{$act_time}{bits_data_out}) ) {
            if ( exists $stats_out{sancisco}{device}{$switch_uuid}{$act_time}{bits_data_out} ) {
              $stats_out{sancisco}{device}{$switch_uuid}{$act_time}{bits_data_out} += $stats_out{sancisco}{sanport}{$id}{$act_time}{bits_data_out};
            }
            else {
              $stats_out{sancisco}{device}{$switch_uuid}{$act_time}{bits_data_out} = $stats_out{sancisco}{sanport}{$id}{$act_time}{bits_data_out};
            }
          }
          if ( exists $stats_out{sancisco}{sanport}{$id}{$act_time}{bits_data_in} && Xormon::isdigit($stats_out{sancisco}{sanport}{$id}{$act_time}{bits_data_in}) ) {
            if ( exists $stats_out{sancisco}{device}{$switch_uuid}{$act_time}{bits_data_in} ) {
              $stats_out{sancisco}{device}{$switch_uuid}{$act_time}{bits_data_in} += $stats_out{sancisco}{sanport}{$id}{$act_time}{bits_data_in};
            }
            else {
              $stats_out{sancisco}{device}{$switch_uuid}{$act_time}{bits_data_in} = $stats_out{sancisco}{sanport}{$id}{$act_time}{bits_data_in};
            }
          }
          if ( exists $stats_out{sancisco}{sanport}{$id}{$act_time}{frames_out} && Xormon::isdigit($stats_out{sancisco}{sanport}{$id}{$act_time}{frames_out}) ) {
            if ( exists $stats_out{sancisco}{device}{$switch_uuid}{$act_time}{frames_out} ) {
              $stats_out{sancisco}{device}{$switch_uuid}{$act_time}{frames_out} += $stats_out{sancisco}{sanport}{$id}{$act_time}{frames_out};
            }
            else {
              $stats_out{sancisco}{device}{$switch_uuid}{$act_time}{frames_out} = $stats_out{sancisco}{sanport}{$id}{$act_time}{frames_out};
            }
          }
          if ( exists $stats_out{sancisco}{sanport}{$id}{$act_time}{frames_in} && Xormon::isdigit($stats_out{sancisco}{sanport}{$id}{$act_time}{frames_in}) ) {
            if ( exists $stats_out{sancisco}{device}{$switch_uuid}{$act_time}{frames_in} ) {
              $stats_out{sancisco}{device}{$switch_uuid}{$act_time}{frames_in} += $stats_out{sancisco}{sanport}{$id}{$act_time}{frames_in};
            }
            else {
              $stats_out{sancisco}{device}{$switch_uuid}{$act_time}{frames_in} = $stats_out{sancisco}{sanport}{$id}{$act_time}{frames_in};
            }
          }
          if ( exists $stats_out{sancisco}{sanport}{$id}{$act_time}{bb_credits} && Xormon::isdigit($stats_out{sancisco}{sanport}{$id}{$act_time}{bb_credits}) ) {
            if ( exists $stats_out{sancisco}{device}{$switch_uuid}{$act_time}{bb_credits} ) {
              $stats_out{sancisco}{device}{$switch_uuid}{$act_time}{bb_credits} += $stats_out{sancisco}{sanport}{$id}{$act_time}{bb_credits};
            }
            else {
              $stats_out{sancisco}{device}{$switch_uuid}{$act_time}{bb_credits} = $stats_out{sancisco}{sanport}{$id}{$act_time}{bb_credits};
            }
          }
          if ( exists $stats_out{sancisco}{sanport}{$id}{$act_time}{crc_errors} && Xormon::isdigit($stats_out{sancisco}{sanport}{$id}{$act_time}{crc_errors}) ) {
            if ( exists $stats_out{sancisco}{device}{$switch_uuid}{$act_time}{crc_errors} ) {
              $stats_out{sancisco}{device}{$switch_uuid}{$act_time}{crc_errors} += $stats_out{sancisco}{sanport}{$id}{$act_time}{crc_errors};
            }
            else {
              $stats_out{sancisco}{device}{$switch_uuid}{$act_time}{crc_errors} = $stats_out{sancisco}{sanport}{$id}{$act_time}{crc_errors};
            }

            # calculate total_errors per whole switch
            if ( exists $stats_out{sancisco}{device}{$switch_uuid}{$act_time}{total_errors} ) {
              $stats_out{sancisco}{device}{$switch_uuid}{$act_time}{total_errors} += $stats_out{sancisco}{sanport}{$id}{$act_time}{crc_errors};
            }
            else {
              $stats_out{sancisco}{device}{$switch_uuid}{$act_time}{total_errors} = $stats_out{sancisco}{sanport}{$id}{$act_time}{crc_errors};
            }
          }
          if ( exists $stats_out{sancisco}{sanport}{$id}{$act_time}{link_fail} && Xormon::isdigit($stats_out{sancisco}{sanport}{$id}{$act_time}{link_fail}) ) {
            if ( exists $stats_out{sancisco}{device}{$switch_uuid}{$act_time}{link_fail} ) {
              $stats_out{sancisco}{device}{$switch_uuid}{$act_time}{link_fail} += $stats_out{sancisco}{sanport}{$id}{$act_time}{link_fail};
            }
            else {
              $stats_out{sancisco}{device}{$switch_uuid}{$act_time}{link_fail} = $stats_out{sancisco}{sanport}{$id}{$act_time}{link_fail};
            }

            # calculate total_errors per whole switch
            if ( exists $stats_out{sancisco}{device}{$switch_uuid}{$act_time}{total_errors} ) {
              $stats_out{sancisco}{device}{$switch_uuid}{$act_time}{total_errors} += $stats_out{sancisco}{sanport}{$id}{$act_time}{link_fail};
            }
            else {
              $stats_out{sancisco}{device}{$switch_uuid}{$act_time}{total_errors} = $stats_out{sancisco}{sanport}{$id}{$act_time}{link_fail};
            }
          }
          if ( exists $stats_out{sancisco}{sanport}{$id}{$act_time}{loss_sync} && Xormon::isdigit($stats_out{sancisco}{sanport}{$id}{$act_time}{loss_sync}) ) {
            if ( exists $stats_out{sancisco}{device}{$switch_uuid}{$act_time}{loss_sync} ) {
              $stats_out{sancisco}{device}{$switch_uuid}{$act_time}{loss_sync} += $stats_out{sancisco}{sanport}{$id}{$act_time}{loss_sync};
            }
            else {
              $stats_out{sancisco}{device}{$switch_uuid}{$act_time}{loss_sync} = $stats_out{sancisco}{sanport}{$id}{$act_time}{loss_sync};
            }

            # calculate total_errors per whole switch
            if ( exists $stats_out{sancisco}{device}{$switch_uuid}{$act_time}{total_errors} ) {
              $stats_out{sancisco}{device}{$switch_uuid}{$act_time}{total_errors} += $stats_out{sancisco}{sanport}{$id}{$act_time}{loss_sync};
            }
            else {
              $stats_out{sancisco}{device}{$switch_uuid}{$act_time}{total_errors} = $stats_out{sancisco}{sanport}{$id}{$act_time}{loss_sync};
            }
          }

          # if fetch task is longer than 2x300, then is necessary to save stats also for the previous 5 minutes samples
          if ( scalar(@add_timestamps) > 0 && exists $stats_out{sancisco}{sanport}{$id}{$act_time} ) {
            foreach my $new_timestamp (@add_timestamps) {
              $stats_out{sancisco}{sanport}{$id}{$new_timestamp} = $stats_out{sancisco}{sanport}{$id}{$act_time};
            }
          }
        }

      }
      $ports_count++;
    }
  }

  if ( $ports_count == 0 ) {
    $logger->error( "No port found" . __FILE__ . ":" . __LINE__ );
  }

  if ( scalar(@add_timestamps) > 0 && exists $stats_out{sancisco}{device}{$switch_uuid}{$act_time} ) {
    foreach my $new_timestamp (@add_timestamps) {
      $logger->info("prepare perf for additional timestamp: $new_timestamp ".localtime($new_timestamp));
      $stats_out{sancisco}{device}{$switch_uuid}{$new_timestamp} = $stats_out{sancisco}{device}{$switch_uuid}{$act_time};
    }
    $logger->info("prepare perf for current timestamp: $act_time ".localtime($act_time));
  }

  # save current counters for the further usage
  eval { Xormon::save_as_json($last_stats_file,\%stats_now); };

  debug_print("1","prepare_perf: END");

  return \%stats_out;
}

sub send_conf {
  debug_print("1","send_conf: START");

  my @architecture;
  my %conf;

  #
  # device (switch)
  #
  my %device_arch = (
    "item_id"    => $switch_uuid,
    "hostcfg_id" => $switch_uuid,
    "label"      => $switch_name,
    "hw_type"    => "sancisco",
    "subsystem"  => "device",
    "parents"    => []
  );
  push(@architecture, \%device_arch);
  # conf
  if ( exists $data{configuration}{connUnitSn} )      { $conf{$switch_uuid}{'serial'} = $data{configuration}{connUnitSn}; }
  if ( exists $data{configuration}{fcFeElementName} ) { $conf{$switch_uuid}{'wwn'}    = Xormon::formatWWN($data{configuration}{fcFeElementName}); }
  if ( exists $data{configuration}{connUnitUrl} ) {
    $conf{$switch_uuid}{'ip_address'} = $data{configuration}{connUnitUrl};
    $conf{$switch_uuid}{'ip_address'} =~ s/http://;
    $conf{$switch_uuid}{'ip_address'} =~ s/\///g;
  }
  if ( exists $data{configuration}{sysDescr} ) {
    my ( $switchType, $sysDescr, $os_version, undef ) = split( ", ", $data{configuration}{sysDescr} );
    $conf{$switch_uuid}{'model'}      = "$switchType";
    $conf{$switch_uuid}{'version'} = "$sysDescr $os_version";
  }
  if ( exists $data{configuration}{sysUpTime} ) {
    ( $conf{$switch_uuid}{'days_up'}, undef ) = split( ":", $data{configuration}{sysUpTime} );
  }
  my $total_ports  = 0;
  my $free_ports   = 0;
  my $avail_ports  = 0;
  my $unused_ports = 0;
  my $isl_ports    = "-"; #TODO

  # ports cfg
  #SNMP_lib::collect_san( \%data, $sess, 'ISL',        'connUnitLinkPortWwnY' );
  #SNMP_lib::collect_san( \%data, $sess, 'ports_host', 'fcIfNxPortName' );
  # vsan
  #SNMP_lib::collect_san( \%data, $sess, 'ports_vsan', 'vsanIfVsan' );
  #SNMP_lib::collect_san( \%data, $sess, 'vsan',       'vsanName' );
  #SNMP_lib::collect_san( \%data, $sess, 'vsan',       'dmDomainId' );
  #SNMP_lib::collect_san( \%data, $sess, 'vsan',       'dmPrincipalSwitchWwn' );
  #SNMP_lib::collect_san( \%data, $sess, 'vsan',       'dmLocalSwitchWwn' );

  # find host WWNs
  if ( exists $data{'ports_host'} ) {
    foreach ( keys %{ $data{'ports_host'} } ) {
      if ( exists $data{'ports_host'}{$_}{fcIfNxPortName} ) {
        my ( $port_id, $vsan_id, $val_id ) = split( /\./, $_ );
        if ( exists $data{'ports'}{$port_id} ) {
          $data{'ports'}{$port_id}{fcIfNxPortName}{$val_id}{'host_wwn'} = $data{'ports_host'}{$_}{fcIfNxPortName};
          $data{'ports'}{$port_id}{fcIfNxPortName}{$val_id}{'vsan_id'}  = $vsan_id;
        }
      }
    }
  }

  #
  # sanport
  #
  my %vsan;
  if ( exists $data{ports} ) {
    foreach ( sort { $a <=> $b } keys( %{ $data{ports} } ) ) {
      my $var = { %{ $data{ports}{$_} } }; # copy, ifName is renamed in prepare_perf too and set_port_name is not idempotent

      if ( exists $var->{ifName} && $var->{ifName} ne '' ) {
        unless ( supported_port($var->{ifName}) ) { next; } # skip unsupported ports
        $var->{ifName} = set_port_name($var->{ifName});

        my $id = lc( Xormon::create_hash_key($switch_uuid."sanport".$var->{ifName}) );

        # Architecture
        my %arch = (
          "item_id"    => $id,
          "label"      => $var->{ifName},
          "hw_type"    => "sancisco",
          "subsystem"  => "sanport",
          "hostcfg_id" => $switch_uuid,
          "parents"    => [$switch_uuid]
        );
        # port WWN
        if ( exists $var->{'connUnitPortWwn'} ) {
          my $port_wwn = Xormon::formatWWN($var->{'connUnitPortWwn'});
          $conf{$id}{'wwn'} = $port_wwn;
          $arch{wwn}        = $port_wwn;
        }
        # conf
        if ( exists $var->{'ifAlias'} )  {
          $conf{$id}{'alias'} = $var->{'ifAlias'};
          $conf{$id}{'alias'} =~ s/\\//g;
          $conf{$id}{'alias'} =~ s/\r//g;
          $conf{$id}{'alias'} =~ s/'//g;

          # add alias to the label
          $arch{label} = "$var->{ifName} [$conf{$id}{'alias'}]";
        }
        my $host_wwns    = "";
        my $host_wwn_idx = 0;
        if ( exists $data{ISL}{$_}{connUnitLinkPortWwnY} ) {
          $data{ISL}{$_}{connUnitLinkPortWwnY} =~ s/\s//g;
          $data{ISL}{$_}{connUnitLinkPortWwnY} =~ s/0000000000000000$//;
          $data{ISL}{$_}{connUnitLinkPortWwnY} = Xormon::formatWWN($data{ISL}{$_}{connUnitLinkPortWwnY});
          $conf{$id}{isl} = $data{ISL}{$_}{connUnitLinkPortWwnY};
          push(@{ $arch{target_wwns} }, $data{ISL}{$_}{connUnitLinkPortWwnY});
          $host_wwns = $data{ISL}{$_}{connUnitLinkPortWwnY};
          $host_wwn_idx++;
        }
        # add host WWN to architecture for SAN topology purposes
        if ( exists $var->{'fcIfNxPortName'} && $var->{'fcIfNxPortName'} ne '' ) {
          foreach my $val_id ( sort { $a <=> $b } keys( %{ $var->{'fcIfNxPortName'} } ) ) {
            if ( exists $var->{'fcIfNxPortName'}{$val_id}{'host_wwn'} && $var->{'fcIfNxPortName'}{$val_id}{'host_wwn'} ne '' ) {
              my $host_wwn_act = Xormon::formatWWN($var->{'fcIfNxPortName'}{$val_id}{'host_wwn'});
              if ( exists $conf{$id}{isl} && $conf{$id}{isl} eq $host_wwn_act ) { next; } # already discovered WWN
              $host_wwn_idx++;
              push(@{ $arch{target_wwns} }, $host_wwn_act);
              if ( $host_wwn_idx == 1 ) {
                $host_wwns = $host_wwn_act;
              }
              else {
                $host_wwns .= ", $host_wwn_act";
              }
            }
          }
        }
        if ( $host_wwn_idx > 0 ) { $conf{$id}{'host_wwn'} = $host_wwns; }
        if ( exists $var->{ifHighSpeed} && $var->{ifHighSpeed} ne '' && Xormon::isdigit( $var->{ifHighSpeed} ) && $var->{ifHighSpeed} ne '0' ) {
          #$conf{$id}{'speed'}    = $var->{ifHighSpeed} / 1000 . " Gbps";     # from Mbits to Gbits
          $conf{$id}{'speed'}    = $var->{ifHighSpeed} * 1000 * 1000;         # from Mbits to bits
          $conf{$id}{'speedBps'} = ( $var->{ifHighSpeed} * 1000 * 1000 ) / 8; # from Mbits to Bytes per second (Bps or B/s)
        }
        else {
          $conf{$id}{'speed'} = "";
        }
        # switch ports summary
        #if ( $var->{ifName} =~ m/^portChannel/ || $var->{ifName} =~ m/^fcip/ ) { next; } # exclude these ports from the following stats
        # KZ: cannot be used like above, port was missing in arch... use different way below

        # save HS every run in health_status function
        #if ( exists $var->{'ifAdminStatus'} )       { $conf{$id}{'physical_status'}           = $var->{'ifAdminStatus'}; }
        #if ( exists $var->{'ifOperStatus'} )        { $conf{$id}{'operational_status'}        = $var->{'ifOperStatus'}; }
        #if ( exists $var->{'fcIfOperStatusCause'} ) { $conf{$id}{'operational_status_reason'} = $var->{'fcIfOperStatusCause'}; }
        my $physical_status           = "";
        my $operational_status        = "";
        my $operational_status_reason = "";

        if ( exists $var->{'ifAdminStatus'} )       { $physical_status           = $var->{'ifAdminStatus'}; }
        if ( exists $var->{'ifOperStatus'} )        { $operational_status        = $var->{'ifOperStatus'}; }
        if ( exists $var->{'fcIfOperStatusCause'} ) { $operational_status_reason = $var->{'fcIfOperStatusCause'}; }

        if ( $var->{ifName} !~ m/^portChannel/ && $var->{ifName} !~ m/^fcip/ ) { # exclude these ports from the following stats
          $total_ports++;
          if ( $operational_status_reason =~ m/fcotNotPresent/ ) {
            $unused_ports++;
            $conf{$id}{'working_state'} = "unused";
          }
          else {
            $conf{$id}{'working_state'} = "used";
          }
          if ( $operational_status eq "up" && $physical_status eq "up" && $operational_status_reason eq "none" ) {
            $avail_ports++;
          }
          if ( $operational_status eq "down" && $operational_status_reason =~ m/^none$|^offline$|^adminDown$/ ) {
            $avail_ports++;
            $free_ports++;
          }
        }
        # vsan
        if ( exists $data{ports_vsan}{$_} ) {
          if ( exists $data{ports_vsan}{$_}{vsanIfVsan} && $data{ports_vsan}{$_}{vsanIfVsan} ne '' ) {
            #8|sancisco  |           '1' => {
            #8|sancisco  |                    'dmLocalSwitchWwn' => '20 01 00 0D EC 4C 8E 41',
            #8|sancisco  |                    'vsanName' => 'fabric-blue',
            #8|sancisco  |                    'dmPrincipalSwitchWwn' => '20 01 00 0D EC 4C 8E 41',
            #8|sancisco  |                    'dmDomainId' => '51'
            #8|sancisco  |                  }
            my $vsan_id = $data{ports_vsan}{$_}{vsanIfVsan};
            if ( exists $data{vsan}{$vsan_id}{vsanName} && $data{vsan}{$vsan_id}{vsanName} ne '' ) {
              $vsan{$vsan_id}{label}  = $data{vsan}{$vsan_id}{vsanName};
              $vsan{$vsan_id}{id}     = lc( Xormon::create_hash_key("sanciscofabric".$data{vsan}{$vsan_id}{vsanName}.$vsan_id) );
              $conf{$id}{'vsan_name'} = $data{vsan}{$vsan_id}{vsanName};
              $conf{$id}{'vsan_id'}   = $vsan_id;
            }
            push(@{ $arch{parents} }, $vsan{$vsan_id}{id});
          }
        }
        push(@architecture, \%arch);
      }
    }
  }
  # licensed ports
  if ( exists $conf{$switch_uuid}{'model'} ) {
    $conf{$switch_uuid}{'licensed_ports'} = find_licensed_ports($total_ports,$conf{$switch_uuid}{'model'});
  }

  # switch ports summary
  $conf{$switch_uuid}{'total_ports'}     = $total_ports;
  $conf{$switch_uuid}{'free_ports'}      = $free_ports;
  $conf{$switch_uuid}{'available_ports'} = $avail_ports;
  $conf{$switch_uuid}{'unused_ports'}    = $unused_ports;
  $conf{$switch_uuid}{'isl_ports'}       = $isl_ports;

  # add vsans to architecture
  foreach (keys %vsan) {
    if ( exists $vsan{$_}{label} && exists $vsan{$_}{id} ) {
      # Architecture
      my %arch = (
        "item_id"   => $vsan{$_}{id},
        "label"     => $vsan{$_}{label},
        "hw_type"   => "sancisco",
        "subsystem" => "fabric",
        "parents"   => [],
      );
      push(@architecture, \%arch);
    }
  }

  #print "#################### Architecture\n";
  #print Dumper @architecture;
  #print "#################### CONF\n";
  #print Dumper \%conf;

  #save architecture
  my $rc_arch = $xormon->saveArchitecture(\@architecture);
  $logger->info("save architecture: $rc_arch");

  #save configuration
  my $rc_conf = $xormon->saveConfJSON(\%conf);
  $logger->info("save conf: $rc_conf");

  debug_print("1","send_conf: END");

  return 1;
}

sub collect_perf {
  debug_print("1","collect_perf: START");

  # switch
  SNMP_lib::collect_san( \%data, $sess, 'configuration', 'connUnitStatus', '', '', $debug, $logger );           # status of this switch
  if ( $snmp_request_sleep ) { sleep($snmp_request_sleep); }
  SNMP_lib::collect_san( \%data, $sess, 'configuration', 'cseSysCPUUtilization', '', '', $debug, $logger );     # CPU
  if ( $snmp_request_sleep ) { sleep($snmp_request_sleep); }
  SNMP_lib::collect_san( \%data, $sess, 'configuration', 'cseSysMemoryUtilization', '', '', $debug, $logger );  # Memory
  if ( $snmp_request_sleep ) { sleep($snmp_request_sleep); }
  # ports conf
  SNMP_lib::collect_san( \%data, $sess, 'ports', 'ifName', '', '', $debug, $logger ); # collect this data via standart method, it's necessary to have discovered all ports Indexes in the gettable method
  if ( $snmp_request_sleep ) { sleep($snmp_request_sleep); }
  SNMP_lib::collect_san( \%data, $sess, 'ports', 'connUnitPortWwn', '', '', $debug, $logger );
  if ( $snmp_request_sleep ) { sleep($snmp_request_sleep); }
  SNMP_lib::collect_san( \%data, $sess, 'ports', 'fcIfOperStatusCause', '', '', $debug, $logger );
  if ( $snmp_request_sleep ) { sleep($snmp_request_sleep); }

  # try to use snmptables first
  my @gettable_list = (
    { "table" => "ifXTable",              "section" => "ports", "testIndex" => 1, "columns" => ["ifAlias", "ifHCInOctets", "ifHCOutOctets", "ifHighSpeed"] },
    { "table" => "fcIfErrorTable",        "section" => "ports", "testIndex" => 1, "columns" => ["fcIfBBCreditTransistionFromZero", "fcIfInvalidCrcs", "fcIfLinkFailures", "fcIfSyncLosses"] },
    { "table" => "fcIfC3AccountingTable", "section" => "ports", "testIndex" => 1, "columns" => ["fcIfC3InFrames", "fcIfC3OutFrames"] },
    { "table" => "ifTable",               "section" => "ports", "testIndex" => 1, "columns" => ["ifAdminStatus", "ifOperStatus"] }
  );

  foreach my $var ( @gettable_list ) {
    my $res = 0;

    unless ( exists $cfg->{"disable_snmp_gettable"} && $cfg->{"disable_snmp_gettable"} eq "1" ) {
      $res = snmp_gettable($var->{table}, $var->{"section"}, $var->{"columns"}, $var->{"testIndex"});
    }

    unless ($res) {
      $logger->info("gettable $var->{table} failed! Collect data one by one. ".join(", ", @{ $var->{"columns"} }));

      foreach ( @{ $var->{"columns"} } ) {
        SNMP_lib::collect_san( \%data, $sess, $var->{"section"}, $_, '', '', $debug, $logger );
        if ( $snmp_request_sleep ) { sleep($snmp_request_sleep); }
      }
    }
  }

  # Check whether all data has been collected using gettable. If not, try to collect the missing data one by one.
  foreach my $var ( @gettable_list ) {
    unless ( exists $var->{section} ) { next; } # try it only for specified sections

    foreach my $mib_alias ( @{ $var->{"columns"} } ) {
      if ( exists $data{ $var->{section} } ) {

        # check if this mib_alias has been collected
        my $mib_alias_found = 0;
        foreach ( sort keys %{ $data{ $var->{section} } } ) {
          if ( exists $data{ $var->{section} }{$_}{$mib_alias} ) {
            $mib_alias_found++;
            last;
          }
        }

        # collect data for this mib_alias again if data has not been collected via gettable
        unless ( $mib_alias_found ) {
          $logger->info("$mib_alias is missing in $var->{section} data! Try to collect it again.");
          SNMP_lib::collect_san( \%data, $sess, $var->{"section"}, $mib_alias, '', '', $debug, $logger );
          if ( $snmp_request_sleep ) { sleep($snmp_request_sleep); }
        }
      }
    }
  }

  debug_print("1","collect_perf: END");

  return 1;
}

sub snmp_gettable {
  my $table_name = shift;
  my $section    = shift;
  my $columns    = shift;
  my $testIndex  = shift; # save data only for already discovered Indexes

  if ( exists $device_data->{disabled_snmp_gettables}{$table_name} && ( time() - $device_data->{disabled_snmp_gettables}{$table_name} ) < 86400 ) {
    # do not collect this table if it failed before
    # try it again after a day
    $logger->info("snmp_gettable disabled for $table_name! previous attempt: ".localtime($device_data->{disabled_snmp_gettables}{$table_name}));
    return 0;
  }

  debug_print("1","snmp_gettable: $table_name START");
  debug_print("1","columns: ".join(", ", @$columns));

  my %snmp_table;

  eval {
    # Set alarm
    my $act_time = localtime();
    local $SIG{ALRM} = sub { die "$act_time: died in SIG ALRM"; };
    alarm($snmp_gettable_timeout);

    %snmp_table = %{ $sess->gettable($table_name, columns => \@$columns, noindexes => 1 ) };

    # end of alarm
    alarm(0);
  };
  if ($@) {
    if ( $@ =~ /died in SIG ALRM/ ) {
      $logger->error("gettable $table_name timeouted after $snmp_gettable_timeout! ".join(", ", @$columns));
    }
    $logger->error("gettable $table_name failed! Collect data one by one. ".join(", ", @$columns));

    # save current timestamp if gettable failed
    $device_data->{disabled_snmp_gettables}{$table_name} = time();

    return 0;
  }

  if ( $debug eq "snmp_gettable" ) {
    debug_print($debug,"snmp_gettable: $table_name : columns: ".join(", ", @$columns));
    $logger->info(Dumper \%snmp_table);
  }

  foreach my $index_orig ( keys %snmp_table ) {
    my $index = $index_orig;
    $index =~ s/^.+\.//;

    # skip ballast
    unless ( Xormon::isdigit($index) ) {
      if ( $debug eq "snmp_gettable" ) {
        debug_print($debug,"snmp_gettable: $table_name : skip unsupported index=\"$index\"");
      }
      next;
    }

    # skip undiscovered indexes
    if ( defined $testIndex && $testIndex eq "1" && defined $section && $section ne '' ) {
      unless ( exists $data{$section}{$index} ) {
        if ( $debug eq "snmp_gettable" ) {
          debug_print($debug,"snmp_gettable: $table_name : skip undiscovered index=\"$index\"");
        }
        next;
      }
    }

    foreach my $mib_alias ( keys %{ $snmp_table{$index_orig} } ) {
      # save only specified items, skip ballast
      unless ( grep { $_ eq $mib_alias } @$columns ) {
        if ( $debug eq "snmp_gettable" ) {
          debug_print($debug,"snmp_gettable: $table_name : skip unwanted item=\"$mib_alias\"");
        }
        next;
      }

      my $value = $snmp_table{$index_orig}{$mib_alias};
      $value =~ s/"//g;
      $value =~ s/^\s+//;
      $value =~ s/\s+$//;

      unless ( $value eq '' ) {
        if ( defined $section && $section ne '' ) {
          $data{$section}{$index}{$mib_alias} = $value;
        }
        else {
          $data{$mib_alias}{$index} = $value;
        }
      }
    }
  }

  debug_print("1","snmp_gettable: $table_name END");

  return 1;
}

sub collect_conf {
  debug_print("1","collect_conf: START");

  # switch cfg
  SNMP_lib::collect_san( \%data, $sess, 'configuration', 'sysDescr', '', '', $debug, $logger );
  if ( $snmp_request_sleep ) { sleep($snmp_request_sleep); }
  SNMP_lib::collect_san( \%data, $sess, 'configuration', 'sysUpTime' );
  if ( $snmp_request_sleep ) { sleep($snmp_request_sleep); }
  SNMP_lib::collect_san( \%data, $sess, 'configuration', 'connUnitSn', '', '', $debug, $logger );
  if ( $snmp_request_sleep ) { sleep($snmp_request_sleep); }
  SNMP_lib::collect_san( \%data, $sess, 'configuration', 'connUnitUrl', '', '', $debug, $logger );
  if ( $snmp_request_sleep ) { sleep($snmp_request_sleep); }
  SNMP_lib::collect_san( \%data, $sess, 'configuration', '1.3.6.1.2.1.75.1.1.2', 'fcFeElementName', '', $debug, $logger );
  if ( $snmp_request_sleep ) { sleep($snmp_request_sleep); }
  # ports cfg
  SNMP_lib::collect_san( \%data, $sess, 'ISL',        'connUnitLinkPortWwnY', '', '', $debug, $logger );
  if ( $snmp_request_sleep ) { sleep($snmp_request_sleep); }
  SNMP_lib::collect_san( \%data, $sess, 'ports_host', 'fcIfNxPortName', '', '', $debug, $logger );
  if ( $snmp_request_sleep ) { sleep($snmp_request_sleep); }
  # vsan
  SNMP_lib::collect_san( \%data, $sess, 'ports_vsan', 'vsanIfVsan', '', '', $debug, $logger );
  if ( $snmp_request_sleep ) { sleep($snmp_request_sleep); }
  SNMP_lib::collect_san( \%data, $sess, 'vsan',       'vsanName', '', '', $debug, $logger );
  if ( $snmp_request_sleep ) { sleep($snmp_request_sleep); }
  SNMP_lib::collect_san( \%data, $sess, 'vsan',       'dmDomainId', '', '', $debug, $logger );
  if ( $snmp_request_sleep ) { sleep($snmp_request_sleep); }
  SNMP_lib::collect_san( \%data, $sess, 'vsan',       'dmPrincipalSwitchWwn', '', '', $debug, $logger );
  if ( $snmp_request_sleep ) { sleep($snmp_request_sleep); }
  SNMP_lib::collect_san( \%data, $sess, 'vsan',       'dmLocalSwitchWwn', '', '', $debug, $logger );
  if ( $snmp_request_sleep ) { sleep($snmp_request_sleep); }
  # cisco count of the licensed ports
  SNMP_lib::collect_san( \%data, $sess, 'license', 'clmNoOfLicenseCurrentUsages', '', '', $debug, $logger );
  if ( $snmp_request_sleep ) { sleep($snmp_request_sleep); }

  #print Dumper \%{ $data{vsan} };
  #print Dumper \%{ $data{ports_vsan} };

  debug_print("1","collect_conf: END");

  return 1;
}

sub snmp_connection_test {
  $cfg = shift;

  #
  # initialize SNMP
  #
  SNMP_lib::initialize_snmp($cfg);
  SNMP_lib::initialize_mibs('san');
  #$sess = SNMP_lib::new_session( { 'Timeout' => 3000000 } ); # use 3 secs, default '1000000', micro-seconds before retry
  $sess = SNMP_lib::new_session( { 'Timeout' => 1000000 } ); # use only 1 sec, don't know why, but it always takes 6 times longer, so timeout is 6 seconds in this case

  unless ( defined $sess ) {
    return 0, "Unable to set session! Most probably firewall issue.";
  }

  my $status = 0;
  my $reason = "";

  eval {
    # Set alarm
    my $act_time = localtime();
    local $SIG{ALRM} = sub { die "$act_time: died in SIG ALRM"; };
    alarm(30);

    ( $status, $reason ) = SNMP_lib::collect_san( \%data, $sess, 'configuration', 'sysName', '', 1 ); # 1 -> conn test

    # end of alarm
    alarm(0);
  };
  if ($@) {
    if ( $@ =~ /died in SIG ALRM/ ) {
      return 0, "Timeout for data collection has expired!", SNMP_lib::build_snmpwalk_cmd($sess);
    }
  }

  if ( $status ) {
    return 1, $data{configuration}{sysName}, SNMP_lib::build_snmpwalk_cmd($sess);
  }
  else {
    return 0, $reason, SNMP_lib::build_snmpwalk_cmd($sess);
  }
}

sub set_port_name {
  my $name = shift;

  $name =~ s/\//-/g;
  $name =~ s/^port-channel/portChannel/;
  $name =~ s/\s+/_/;

  return $name;
}

sub supported_port {
  my $name = shift;
  my $supp = 0;

  # exclude unsupported ports
  if ( $name =~ m/^fc|^port-channel|^portChannel|^Ten|^Ethernet|^GigabitEthernet|^Vlan|^bay|^ext/ ) { $supp = 1; }

  # exclude lan ports for Cisco Nexus switches, let there only fibre channel ports
  if ( defined $ENV{'EXCLUDE_LAN_FROM_CISCO_SAN_SWITCHES'} && Xormon::isdigit( $ENV{'EXCLUDE_LAN_FROM_CISCO_SAN_SWITCHES'} ) && $ENV{'EXCLUDE_LAN_FROM_CISCO_SAN_SWITCHES'} == 1 ) {
    if ( $name !~ m/^fc/ ) { $supp = 0; }
  }

  return $supp;
}

sub find_licensed_ports {
  my $switch_ports = shift;
  my $switch_model = shift;

  if ( is_director($switch_model) ) {
    return $switch_ports; # Director switch has all ports licensed
  }

  my @supported_ids = ("20.80.79.82.84.95.65.67.84.73.86.95.57.49.52.56.83.95.80.75.71",
                       "20.80.79.82.84.95.65.67.84.73.86.95.57.49.52.56.84.95.80.75.71",
                       "14.80.79.82.84.95.65.67.84.73.86.95.50.48.80",
                       "19.80.79.82.84.95.65.67.84.73.86.65.84.73.79.78.95.80.75.71");

  if ( exists $data{license} ) {
    foreach my $lic_id ( keys( %{ $data{license} } ) ) {
      if ( ( grep {/^$lic_id$/} @supported_ids ) > 0 ) {
        if ( exists $data{license}{$lic_id}{clmNoOfLicenseCurrentUsages} && Xormon::isdigit($data{license}{$lic_id}{clmNoOfLicenseCurrentUsages}) && $data{license}{$lic_id}{clmNoOfLicenseCurrentUsages} != 0 ) {
          #print localtime()." : clmNoOfLicenseCurrentUsages : $lic_id : $data{license}{$lic_id}{clmNoOfLicenseCurrentUsages}\n";

          return $data{license}{$lic_id}{clmNoOfLicenseCurrentUsages};
        }
      }
    }
  }

  return "";
}

sub is_director {
  my $switch_model = shift;

  # Directors: Cisco MDS 9506, 9509, 9513, 9706, 9710 and 9718

  #Cisco NX-OS(tm) m9500
  #Cisco NX-OS(tm) m9700

  if ( ( grep {/m95[0-9][0-9]/} $switch_model) > 0 ) { return 1; }
  if ( ( grep {/m97[0-9][0-9]/} $switch_model) > 0 ) { return 1; }

  return 0;
}

sub make_gauge_int {
  my $timediff     = shift;
  my $counter_now  = shift;
  my $counter_last = shift;

  if ( Xormon::isdigit($timediff) && Xormon::isdigit($counter_now) && Xormon::isdigit($counter_last) && $timediff > 0 ) {
    if ( $counter_now > $counter_last ) {
      return int( ( $counter_now - $counter_last ) / $timediff );
    }
    elsif ( $counter_now < $counter_last ) {
      # probably counter overflow
      return "";
    }
    else {
      return 0;
    }
  }

  return "";
}

sub make_gauge {
  my $timediff     = shift;
  my $counter_now  = shift;
  my $counter_last = shift;

  if ( Xormon::isdigit($timediff) && Xormon::isdigit($counter_now) && Xormon::isdigit($counter_last) && $timediff > 0 ) {
    if ( $counter_now > $counter_last ) {
      #return Xormon::formatNumberByType("float4", ( $counter_now - $counter_last ) / $timediff );
      return ( $counter_now - $counter_last ) / $timediff;
    }
    elsif ( $counter_now < $counter_last ) {
      # probably counter overflow
      return "";
    }
    else {
      return 0;
    }
  }

  return "";
}

sub delta {
  my $timediff     = shift;
  my $counter_now  = shift;
  my $counter_last = shift;

  if ( Xormon::isdigit($timediff) && Xormon::isdigit($counter_now) && Xormon::isdigit($counter_last) && $timediff > 0 ) {
    if ( $counter_now > $counter_last ) {
      #return Xormon::formatNumberByType("float4", ( $counter_now - $counter_last ) / $timediff );
      return ( $counter_now - $counter_last );
    }
    elsif ( $counter_now < $counter_last ) {
      # probably counter overflow
      return "";
    }
    else {
      return 0;
    }
  }

  return "";
}

sub debug_print {
  my $debug_print_level = shift;
  my $text              = shift;

  if ( $debug_print_level eq $debug ) {
    $logger->info("$text");
  }

  return 1;
}

# suppress unitialized warning from SNMP Perl module on Debian
# Use of uninitialized value $stopcond in quotemeta at /usr/lib/x86_64-linux-gnu/perl5/5.36/SNMP.pm line 884
$SIG{__WARN__} = sub {
  return if $_[0] =~ /stopcond in quotemeta/;
  print STDERR $_[0];
};

1;
