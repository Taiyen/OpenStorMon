package SanBrocade;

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
my $snmp_request_sleep    = 1;   # use one second as a default sleep between each snmp request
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
#
# debug=link_fail
# show link_fail stats
#
# debug=sfp_metrics
# show sfp_power_in and sfp_power_out stats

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
  $logger      = XormonLogger->new( 'sanbrcd', $cfg->{hostcfg_id}, $cfg->{hostalias} );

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
  if ( defined $cfg->{'vfId'} && $cfg->{'vfId'} ne '' ) {
    $sess = SNMP_lib::new_session( { Context => "VF:$cfg->{'vfId'}" } );
  }
  else {
    $sess = SNMP_lib::new_session();
  }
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
  # collect perf and conf data (conf only once per hour)
  #
  collect_perf();
  if ( $cfg_time ) {
    collect_conf();
  }
  check_ports(); # after collect_conf, so duplicate ports are removed including their conf data

  #
  # send conf data before perf data
  #
  if ( $cfg_time ) {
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

  #
  # events
  #
  if ( $cfg_time ) {
    collect_events(); # collect events only once per hour
  }
  send_events(); # every MS run, because there is possibility to change presented severity

  if ( $debug eq "2" ) {
    $logger->info(Dumper \%data);
    $logger->info(Dumper $device_data);
  }

  #
  # save microservice data for this device
  #
  $xormon->saveData(\%{ $device_data });


  return $status;
}

sub check_ports {
  debug_print("1","check_ports: START");
  # snmp returned non-existent port...
  # it's necessary to test if there is some port with the same port ID

  # 1.3.6.1.4.1.1588.2.1.1.1.6.2.1.37
  # iso.3.6.1.4.1.1588.2.1.1.1.6.2.1.37.1 = STRING: "0"
  # ...
  # iso.3.6.1.4.1.1588.2.1.1.1.6.2.1.37.26 = STRING: "25"
  # ...
  # iso.3.6.1.4.1.1588.2.1.1.1.6.2.1.37.49 = STRING: "25"

  # 1.3.6.1.3.94.1.10.1.17
  # iso.3.6.1.3.94.1.10.1.17.16.0.196.245.124.121.73.5.0.0.0.0.0.0.0.0.1 = STRING: "port0"
  # ...
  # iso.3.6.1.3.94.1.10.1.17.16.0.196.245.124.121.73.5.0.0.0.0.0.0.0.0.26 = STRING: "Flex01-1"
  # ...
  # iso.3.6.1.3.94.1.10.1.17.16.0.196.245.124.121.73.5.0.0.0.0.0.0.0.0.49 = STRING: "port25"

  # 1.3.6.1.3.94.4.5.1.6
  # iso.3.6.1.3.94.4.5.1.6.16.0.196.245.124.121.73.5.0.0.0.0.0.0.0.0.1 = Hex-STRING: 00 00 CD 11 AF FC 3A 7C
  # ...
  # iso.3.6.1.3.94.4.5.1.6.16.0.196.245.124.121.73.5.0.0.0.0.0.0.0.0.26 = Hex-STRING: 00 12 64 B6 14 BA 8A 20
  # ...
  # iso.3.6.1.3.94.4.5.1.6.16.0.196.245.124.121.73.5.0.0.0.0.0.0.0.0.49 = Hex-STRING: 00 12 64 B6 12 AB 3A 9C

  my %discovered;
  if ( exists $data{ports} ) {
    foreach ( sort { $a <=> $b } keys( %{ $data{ports} } ) ) {
      my $var = $data{ports}{$_};

      if ( exists $var->{swFCPortSpecifier} ) {
        $var->{swFCPortSpecifier} =~ s/\//-/g;

        if ( exists $discovered{$var->{swFCPortSpecifier}} ) {
          $logger->error("Port id \"$var->{swFCPortSpecifier}\" (OID ID=$_) found twice! Port data will be removed.");
          $logger->error(Dumper $var);
          delete $data{ports}{$_};
        }
        else {
          $discovered{$var->{swFCPortSpecifier}} = $var->{swFCPortSpecifier};
        }
      }
    }
  }
  debug_print("1","check_ports: END");

  return 1;
}

sub send_events {
  debug_print("1","send_events: START");

  my $events_file = "$wrkdir/events.json";

  if ( -f $events_file ) {
    my %events = %{ Xormon::read_json($events_file) };

    # save events to DB
    my @eve_data = ();
    foreach my $event_id ( sort { $b <=> $a } keys( %events ) ) {
      my $var = $events{$event_id};
      if ( exists $var->{swEventLevel} && exists $var->{swEventDescr} && exists $var->{swEventTimeInfo} ) {
        # critical (1)
        # error (2)
        # warning (3)
        # informational (4)
        # debug (5)

        if ( exists $cfg->{events} ) {
          if ( $cfg->{events} eq "all" ) {
            push(@eve_data, { "id" => $event_id, "severity" => $var->{swEventLevel}, "time" => $var->{swEventTimeInfo} , "description" => $var->{swEventDescr} } );
          }
          else { # show defined, must be in this format events=critical,error,warning
            foreach my $def_severity ( split(/,/, $cfg->{events}) ) {
              $def_severity =~ s/^\s+|\s+$//g;

              if ( $def_severity eq $var->{swEventLevel} ) {
                push(@eve_data, { "id" => $event_id, "severity" => $var->{swEventLevel}, "time" => $var->{swEventTimeInfo} , "description" => $var->{swEventDescr} } );
                last;
              }
            }
          }
        }
        else { # default, show only critical and error events
          if ( $var->{swEventLevel} eq "critical" || $var->{swEventLevel} eq "error" ) {
            push(@eve_data, { "id" => $event_id, "severity" => $var->{swEventLevel}, "time" => $var->{swEventTimeInfo} , "description" => $var->{swEventDescr} } );
          }
        }
      }
    }
    my $rc_hs_events = $xormon->saveConfJSON( { $cfg->{'hostcfg_id'} => { "events" => encode_json(\@eve_data) } }, 1 );
    $logger->info("save health status events: $rc_hs_events");
  }

  debug_print("1","send_events: END");

  return 1;
}

sub collect_events {
  debug_print("1","collect_events: START");

  my $collect_events_full = 0;
  my $last_event_file     = "$wrkdir/last_event.json";
  my $events_file         = "$wrkdir/events.json";

  if ( -f "$last_event_file-tmp" && Xormon::file_time_diff("$last_event_file-tmp") < 3599 ) { return 1; }    # still in progress, collect events after 1 hour

  open( my $file, ">$last_event_file-tmp" ) || $logger->error( "Couldn't open file $last_event_file-tmp $!" . __FILE__ . ":" . __LINE__ ) && exit;
  close($file);

  SNMP_lib::collect_san( \%data, $sess, 'events', 'swEventTimeInfo', '', '', $debug, $logger );
  if ( $snmp_request_sleep ) { sleep($snmp_request_sleep); }

  #
  # test last event (do not collect events if there are no any new events)
  #
  my $last_event_id_act = "";
  foreach my $event_id ( sort { $b <=> $a } keys( %{ $data{events} } ) ) {
    $last_event_id_act = $event_id;
    last;
  }
  if ( -f $last_event_file ) {
    open( my $leve, "<$last_event_file" ) || $logger->error( "Couldn't open file $last_event_file $!" . __FILE__ . ":" . __LINE__ ) && exit;
    my ($last_event_id) = <$leve>;
    close($leve);

    if ( defined $last_event_id && defined $last_event_id_act && $last_event_id_act ne $last_event_id ) { $collect_events_full = 1; }
  }
  else {
    $collect_events_full = 1;
  }
  if ( !-f $events_file ) { $collect_events_full = 1; }

  #
  # collect rest of data for events
  #
  if ( $collect_events_full == 1 ) {

    # save last event id
    open( LEVE, ">$last_event_file" ) || error( "Couldn't open file $last_event_file $!" . __FILE__ . ":" . __LINE__ ) && next;
    print LEVE "$last_event_id_act";
    close(LEVE);

    SNMP_lib::collect_san( \%data, $sess, 'events', 'swEventLevel', '', '', $debug, $logger );
    SNMP_lib::collect_san( \%data, $sess, 'events', 'swEventDescr', '', '', $debug, $logger );

    # save all events to file
    eval { Xormon::save_as_json($events_file,\%{ $data{events} }); };
  }

  if ( -f "$last_event_file-tmp" ) { unlink("$last_event_file-tmp"); }

  #print "\$collect_events_full=$collect_events_full\n";
  #print Dumper %{ $data{events} };

  debug_print("1","collect_events: END");

  return 1;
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

  #
  # sanport statuses
  #
  if ( exists $data{ports} ) {
    foreach my $port_id ( sort { $a <=> $b } keys( %{ $data{ports} } ) ) {
      my $var = $data{ports}{$port_id};

      if ( exists $var->{swFCPortSpecifier} ) {
        # use logical ID (e.g. 0-23 instead of 1-24), this is not supported for switches in AG mode
        $var->{swFCPortSpecifier} =~ s/\//-/g;
        $port_id = $var->{swFCPortSpecifier};
      }

      my $id = lc( Xormon::create_hash_key($switch_uuid."sanport".$port_id) );

      my $oper_status = ( exists $var->{'swFCPortOpStatus'} ) ? $var->{'swFCPortOpStatus'} : "";
      my $phys_status = ( exists $var->{'swFCPortPhyState'} ) ? $var->{'swFCPortPhyState'} : "";

      # translate new states
      # validating (10) - The module is being validated.
      # invalidModule (11) - The module is invalid.
      # noSigDet (14) - No Signal is detected in the port.
      # unknown (255) - The module is unknown.
      if ( Xormon::isdigit($phys_status) ) {
        if ( $phys_status eq "10" )  { $phys_status = "validating"; }
        if ( $phys_status eq "11" )  { $phys_status = "invalidModule"; }
        if ( $phys_status eq "14" )  { $phys_status = "noSigDet"; }
        if ( $phys_status eq "255" ) { $phys_status = "unknown"; }
      }

      $conf{$id}{'operational_status'} = $oper_status;
      $conf{$id}{'physical_status'}    = $phys_status;

      # only ok or error
      if ( $oper_status eq "faulty" || $phys_status eq "laserFault" || $phys_status eq "portFault" || $phys_status eq "diagFault" ) {
        push(@hs, { "item_id" => $id, "status" => "error", "data" => "Port $port_id: The operational status is $oper_status and the physical status is $phys_status." });
        $status_summary = "error";
        push(@status_reason, "Port $port_id: The operational status is $oper_status and the physical status is $phys_status.")
      }
      else {
        push(@hs, { "item_id" => $id, "status" => "ok", "data" => "Port $port_id: The operational status is $oper_status and the physical status is $phys_status." });
      }
    }
  }

  #
  # add last events
  #
  if ( $status_summary eq "error" ) {
    # check if there is some related event if the status is NOK
    my @last_events = check_last_event();
    if ( scalar(@last_events) > 0 ) {
      push( @status_reason, "Last events:\n" );
      push( @status_reason, @last_events );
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

sub check_last_event {
  my $events_file = "$wrkdir/events.json";

  my @events_out = ();
  if ( -f $events_file ) {
    my %events = %{ Xormon::read_json($events_file) };

    foreach my $event_id ( sort { $b <=> $a } keys( %{ $events{events} } )  ) {
      my $var = $events{events}{$event_id};
      if ( exists $var->{swEventLevel} && exists $var->{swEventDescr} && exists $var->{swEventTimeInfo} && ( $var->{swEventLevel} eq "critical" || $var->{swEventLevel} eq "error" ) ) {

        unless ( $var->{swEventTimeInfo} =~ m/^[0-9][0-9][0-9][0-9]\/[0-9][0-9]\/[0-9][0-9]-[0-9][0-9]:[0-9][0-9]:[0-9][0-9]$/ ) { last; }

        my ( $date_only, undef ) = split( /-/, $var->{swEventTimeInfo} );
        my ( undef, $eve_month, $eve_day ) = split( /\//, $date_only );

        my ( undef, undef, undef, $day_act, $month_act, undef ) = localtime();

        $eve_month =~ s/^0//;
        $eve_day   =~ s/^0//;

        $month_act += 1;

        if ( $eve_month eq $month_act && $eve_day eq $day_act ) {
          push( @events_out, "event_id: $event_id, date/time: $var->{swEventTimeInfo}, severity: $var->{swEventLevel}, description: $var->{swEventDescr}\n" );
        }
        else {
          last;    # skip older events, we just need only today events
        }
      }
    }
  }

  return @events_out;
}

sub snmp_connection_test {
  $cfg = shift;

  #
  # initialize SNMP
  #
  SNMP_lib::initialize_snmp($cfg);
  SNMP_lib::initialize_mibs('san');
  #$sess = SNMP_lib::new_session( { 'Timeout' => 3000000 } ); # use 3 secs, default '1000000', micro-seconds before retry
  if ( defined $cfg->{'vfId'} && $cfg->{'vfId'} ne '' ) {
    $sess = SNMP_lib::new_session( { 'Timeout' => 1000000, Context => "VF:$cfg->{'vfId'}" } ); # use only 1 sec, don't know why, but it always takes 6 times longer, so timeout is 6 seconds in this case
  }
  else {
    $sess = SNMP_lib::new_session( { 'Timeout' => 1000000 } ); # use only 1 sec, don't know why, but it always takes 6 times longer, so timeout is 6 seconds in this case
  }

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

sub prepare_perf {
  debug_print("1","prepare_perf: START");
  my %stats_last;
  my %stats_now;
  my %stats_out;

  #
  # switch stats
  #
  if ( exists $data{'configuration'}{'swCpuUsage'} ) { $stats_out{sanbrcd}{device}{$switch_uuid}{$act_time}{cpu_system}          = Xormon::formatNumberByType("float4",$data{'configuration'}{'swCpuUsage'}); }
  if ( exists $data{'configuration'}{'swMemUsage'} ) { $stats_out{sanbrcd}{device}{$switch_uuid}{$act_time}{memory_used_percent} = Xormon::formatNumberByType("float4",$data{'configuration'}{'swMemUsage'}); }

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
    foreach my $port_id ( sort { $a <=> $b } keys( %{ $data{ports} } ) ) {
      my $var = $data{ports}{$port_id};

      if ( exists $var->{swFCPortSpecifier} ) {
        # use logical ID (e.g. 0-23 instead of 1-24), this is not supported for switches in AG mode
        $var->{swFCPortSpecifier} =~ s/\//-/g;
        $port_id = $var->{swFCPortSpecifier};
      }

      my $id = lc( Xormon::create_hash_key($switch_uuid."sanport".$port_id) );

      #
      # counters
      #
      # set current counters (convert some metrics from hex2dec)
      $stats_now{timestamp} = $act_time;
      if ( exists $var->{connUnitPortStatCountTxElements} )            { $stats_now{$id}{data_out}   = hex2dec($var->{connUnitPortStatCountTxElements}); }
      if ( exists $var->{connUnitPortStatCountRxElements} )            { $stats_now{$id}{data_in}    = hex2dec($var->{connUnitPortStatCountRxElements}); }
      if ( exists $var->{connUnitPortStatCountTxObjects} )             { $stats_now{$id}{frames_out} = hex2dec($var->{connUnitPortStatCountTxObjects}); }
      if ( exists $var->{connUnitPortStatCountRxObjects} )             { $stats_now{$id}{frames_in}  = hex2dec($var->{connUnitPortStatCountRxObjects}); }
      if ( exists $var->{connUnitPortStatCountBBCreditZero} )          { $stats_now{$id}{bb_credits} = hex2dec($var->{connUnitPortStatCountBBCreditZero}); }
      #if ( exists $var->{connUnitPortStatCountInvalidCRC} )            { $stats_now{$id}{crc_errors} = hex2dec($var->{connUnitPortStatCountInvalidCRC}); }
      if ( exists $var->{swConnUnitCRCWithBadEOF} )                    { $stats_now{$id}{crc_errors} = hex2dec($var->{swConnUnitCRCWithBadEOF}); }
      if ( exists $var->{connUnitPortStatCountLinkFailures} )          { $stats_now{$id}{link_fail}  = hex2dec($var->{connUnitPortStatCountLinkFailures}); }
      if ( exists $var->{connUnitPortStatCountLossofSynchronization} ) { $stats_now{$id}{loss_sync}  = hex2dec($var->{connUnitPortStatCountLossofSynchronization}); }
      if ( exists $var->{swConnUnitPCSErrorCounter} )                  { $stats_now{$id}{pcs_errors} = hex2dec($var->{swConnUnitPCSErrorCounter}); }
      if ( exists $var->{swFCPortRxEncOutFrs} )                        { $stats_now{$id}{enc_out}    = $var->{swFCPortRxEncOutFrs}; }
      if ( exists $var->{swFCPortC3Discards} )                         { $stats_now{$id}{disc_c3}    = $var->{swFCPortC3Discards}; }


      # if operational status is offline, then frames in/out must be NaN.
      if ( exists $var->{swFCPortOpStatus} && $var->{swFCPortOpStatus} eq "offline" ) {
        if ( exists $stats_now{$id}{frames_out} ) { $stats_now{$id}{frames_out} = ""; }
        if ( exists $stats_now{$id}{frames_in} )  { $stats_now{$id}{frames_in}  = ""; }

        # if port is disabled, then CRC errors must be NaN.
        if ( exists $var->{swFCPortPhyState} && $var->{swFCPortPhyState} eq "inSync" ) {
          if ( exists $stats_now{$id}{crc_errors} ) { $stats_now{$id}{crc_errors} = ""; }
        }
      }


      # prepare stats to DB (convert counters to gauge)
      if ( $convert_counters && exists $stats_last{$id} ) {
        if ( exists $stats_now{$id}{data_out}   && exists $stats_last{$id}{data_out} )   { $stats_out{sanbrcd}{sanport}{$id}{$act_time}{data_out}   = make_gauge($timediff,$stats_now{$id}{data_out},$stats_last{$id}{data_out}); }
        if ( exists $stats_now{$id}{data_in}    && exists $stats_last{$id}{data_in} )    { $stats_out{sanbrcd}{sanport}{$id}{$act_time}{data_in}    = make_gauge($timediff,$stats_now{$id}{data_in},$stats_last{$id}{data_in}); }
        if ( exists $stats_now{$id}{frames_out} && exists $stats_last{$id}{frames_out} ) { $stats_out{sanbrcd}{sanport}{$id}{$act_time}{frames_out} = make_gauge_int($timediff,$stats_now{$id}{frames_out},$stats_last{$id}{frames_out}); }
        if ( exists $stats_now{$id}{frames_in}  && exists $stats_last{$id}{frames_in} )  { $stats_out{sanbrcd}{sanport}{$id}{$act_time}{frames_in}  = make_gauge_int($timediff,$stats_now{$id}{frames_in},$stats_last{$id}{frames_in}); }
        if ( exists $stats_now{$id}{bb_credits} && exists $stats_last{$id}{bb_credits} ) { $stats_out{sanbrcd}{sanport}{$id}{$act_time}{bb_credits} = make_gauge($timediff,$stats_now{$id}{bb_credits},$stats_last{$id}{bb_credits}); }
        if ( exists $stats_now{$id}{link_fail}  && exists $stats_last{$id}{link_fail} )  { $stats_out{sanbrcd}{sanport}{$id}{$act_time}{link_fail}  = delta($timediff,$stats_now{$id}{link_fail},$stats_last{$id}{link_fail}); }
        if ( exists $stats_now{$id}{loss_sync}  && exists $stats_last{$id}{loss_sync} )  { $stats_out{sanbrcd}{sanport}{$id}{$act_time}{loss_sync}  = delta($timediff,$stats_now{$id}{loss_sync},$stats_last{$id}{loss_sync}); }
        if ( exists $stats_now{$id}{pcs_errors} && exists $stats_last{$id}{pcs_errors} ) { $stats_out{sanbrcd}{sanport}{$id}{$act_time}{pcs_errors} = delta($timediff,$stats_now{$id}{pcs_errors},$stats_last{$id}{pcs_errors}); }
        if ( exists $stats_now{$id}{enc_out}    && exists $stats_last{$id}{enc_out} )    { $stats_out{sanbrcd}{sanport}{$id}{$act_time}{enc_out}    = delta($timediff,$stats_now{$id}{enc_out},$stats_last{$id}{enc_out}); }
        if ( exists $stats_now{$id}{disc_c3}    && exists $stats_last{$id}{disc_c3} )    { $stats_out{sanbrcd}{sanport}{$id}{$act_time}{disc_c3}    = delta($timediff,$stats_now{$id}{disc_c3},$stats_last{$id}{disc_c3}); }
        if ( exists $stats_now{$id}{crc_errors} && exists $stats_last{$id}{crc_errors} ) {
          # counter was changed from connUnitPortStatCountInvalidCRC to swConnUnitCRCWithBadEOF (2026 Jan 21)
          # do not save this stat in the first run after the upgrade
          if ( exists $device_data->{metric_exchange_connUnitPortStatCountInvalidCRC_to_swConnUnitCRCWithBadEOF} ) {
            $stats_out{sanbrcd}{sanport}{$id}{$act_time}{crc_errors} = delta($timediff,$stats_now{$id}{crc_errors},$stats_last{$id}{crc_errors});
          }
          else {
            $device_data->{metric_exchange_connUnitPortStatCountInvalidCRC_to_swConnUnitCRCWithBadEOF} = time();
            $logger->info("First run after the upgrade: metric_exchange_connUnitPortStatCountInvalidCRC_to_swConnUnitCRCWithBadEOF : ".localtime($device_data->{metric_exchange_connUnitPortStatCountInvalidCRC_to_swConnUnitCRCWithBadEOF}));
          }
        }

        if ( $debug eq "link_fail" && exists $stats_out{sanbrcd}{sanport}{$id}{$act_time}{link_fail} ) {
          $logger->info("$id raw connUnitPortStatCountLinkFailures=$var->{connUnitPortStatCountLinkFailures}");
          $logger->info("$id counter prev link_fail=$stats_last{$id}{link_fail}");
          $logger->info("$id counter now  link_fail=$stats_now{$id}{link_fail}");
          $logger->info("$id gauge        link_fail=$stats_out{sanbrcd}{sanport}{$id}{$act_time}{link_fail}");
        }

        # port speed + utilization + check if max speed was ixceeded
        if ( exists $var->{connUnitPortSpeed} && Xormon::isdigit($var->{connUnitPortSpeed}) ) { # INTEGER: 500000 (The speed of the port, in kilobytes per second.)
          #my $port_speed = Xormon::returnBytes($var->{connUnitPortSpeed}, "KB"); # 1024
          my $port_speed = $var->{connUnitPortSpeed} * 1000; # from KB/s to B/s
          # must be *1000, ( 500 000 KB / ( 1000*1000 ) ) = 0.5 GB * 8 = 4 Gbps )

          if ( exists $stats_out{sanbrcd}{sanport}{$id}{$act_time}{data_in} && $stats_out{sanbrcd}{sanport}{$id}{$act_time}{data_in} ne '' ) {

            if ( $stats_out{sanbrcd}{sanport}{$id}{$act_time}{data_in} > $port_speed ) {
              $logger->error("The port $port_id:$id max speed has been exceeded! data_in max=$port_speed, current=$stats_out{sanbrcd}{sanport}{$id}{$act_time}{data_in}");
              delete($stats_out{sanbrcd}{sanport}{$id}{$act_time}{data_in});
            }
            elsif ( $port_speed > 0 ) {
              $stats_out{sanbrcd}{sanport}{$id}{$act_time}{utilization_in} = Xormon::formatNumberByType("float4", ( $stats_out{sanbrcd}{sanport}{$id}{$act_time}{data_in} / $port_speed ) * 100 );
            }

            # save data in bits
            if ( exists $stats_out{sanbrcd}{sanport}{$id}{$act_time}{data_in} ) {
              $stats_out{sanbrcd}{sanport}{$id}{$act_time}{bits_data_in} = $stats_out{sanbrcd}{sanport}{$id}{$act_time}{data_in} * 8;
            }
          }
          if ( exists $stats_out{sanbrcd}{sanport}{$id}{$act_time}{data_out} && $stats_out{sanbrcd}{sanport}{$id}{$act_time}{data_out} ne '' ) {

            if ( $stats_out{sanbrcd}{sanport}{$id}{$act_time}{data_out} > $port_speed ) {
              $logger->error("The port $port_id:$id max speed has been exceeded! data_out max=$port_speed, current=$stats_out{sanbrcd}{sanport}{$id}{$act_time}{data_out}");
              delete($stats_out{sanbrcd}{sanport}{$id}{$act_time}{data_out});
            }
            elsif ( $port_speed > 0 ) {
              $stats_out{sanbrcd}{sanport}{$id}{$act_time}{utilization_out} = Xormon::formatNumberByType("float4", ( $stats_out{sanbrcd}{sanport}{$id}{$act_time}{data_out} / $port_speed ) * 100 );
            }

            # save data in bits
            if ( exists $stats_out{sanbrcd}{sanport}{$id}{$act_time}{data_out} ) {
              $stats_out{sanbrcd}{sanport}{$id}{$act_time}{bits_data_out} = $stats_out{sanbrcd}{sanport}{$id}{$act_time}{data_out} * 8;
            }
          }
        }

        # missing credits in % of time
        if ( exists $stats_out{sanbrcd}{sanport}{$id}{$act_time}{bb_credits} && Xormon::isdigit($stats_out{sanbrcd}{sanport}{$id}{$act_time}{bb_credits}) ) {
          #  $val = 0.0000025;
          #  $cmd .= " DEF:value${i}=\\\"$rrd\\\":$item_rrd:AVERAGE";
          #  $cmd .= " CDEF:valmb1_${i}=value${i},$val,*";
          #  $cmd .= " CDEF:valmb2_${i}=valmb1_${i},60,/";
          #  $cmd .= " CDEF:valmb3_${i}=valmb2_${i},100,*";
          #  $cmd .= " CDEF:valmb${i}=valmb3_${i},1000,GT,UNKN,valmb3_${i},IF";
          #  $cmd .= " $gtype:valmb${i}$color[$col_indx]:\\\"$port_space\\\"";
          #my $value = ( $stats_out{sanbrcd}{sanport}{$id}{$act_time}{bb_credits} * 0.00025 ) / 300; # replace 60 by 300, bcs step is 5 minutes now instead of 1 minute in stor
          #my $value = ( $stats_out{sanbrcd}{sanport}{$id}{$act_time}{bb_credits} * 0.00025 ) / $timediff;
          my $value = ( $stats_out{sanbrcd}{sanport}{$id}{$act_time}{bb_credits} * 0.00025 ); # value is per second (it wass devided by timediff in make_gauge function)
          if ( $value > 1000 ) {
            $stats_out{sanbrcd}{sanport}{$id}{$act_time}{bb_credits} = "";
          }
          else {
            #$stats_out{sanbrcd}{sanport}{$id}{$act_time}{bb_credits} = $value;
            $stats_out{sanbrcd}{sanport}{$id}{$act_time}{bb_credits} = sprintf( '%.4f', $value );
          }
        }

        # aggregate stats
        if ( exists $stats_out{sanbrcd}{sanport}{$id}{$act_time}{data_out} && Xormon::isdigit($stats_out{sanbrcd}{sanport}{$id}{$act_time}{data_out}) ) {
          if ( exists $stats_out{sanbrcd}{device}{$switch_uuid}{$act_time}{data_out} ) {
            $stats_out{sanbrcd}{device}{$switch_uuid}{$act_time}{data_out} += $stats_out{sanbrcd}{sanport}{$id}{$act_time}{data_out};
          }
          else {
            $stats_out{sanbrcd}{device}{$switch_uuid}{$act_time}{data_out} = $stats_out{sanbrcd}{sanport}{$id}{$act_time}{data_out};
          }
        }
        if ( exists $stats_out{sanbrcd}{sanport}{$id}{$act_time}{data_in} && Xormon::isdigit($stats_out{sanbrcd}{sanport}{$id}{$act_time}{data_in}) ) {
          if ( exists $stats_out{sanbrcd}{device}{$switch_uuid}{$act_time}{data_in} ) {
            $stats_out{sanbrcd}{device}{$switch_uuid}{$act_time}{data_in} += $stats_out{sanbrcd}{sanport}{$id}{$act_time}{data_in};
          }
          else {
            $stats_out{sanbrcd}{device}{$switch_uuid}{$act_time}{data_in} = $stats_out{sanbrcd}{sanport}{$id}{$act_time}{data_in};
          }
        }
        if ( exists $stats_out{sanbrcd}{sanport}{$id}{$act_time}{bits_data_out} && Xormon::isdigit($stats_out{sanbrcd}{sanport}{$id}{$act_time}{bits_data_out}) ) {
          if ( exists $stats_out{sanbrcd}{device}{$switch_uuid}{$act_time}{bits_data_out} ) {
            $stats_out{sanbrcd}{device}{$switch_uuid}{$act_time}{bits_data_out} += $stats_out{sanbrcd}{sanport}{$id}{$act_time}{bits_data_out};
          }
          else {
            $stats_out{sanbrcd}{device}{$switch_uuid}{$act_time}{bits_data_out} = $stats_out{sanbrcd}{sanport}{$id}{$act_time}{bits_data_out};
          }
        }
        if ( exists $stats_out{sanbrcd}{sanport}{$id}{$act_time}{bits_data_in} && Xormon::isdigit($stats_out{sanbrcd}{sanport}{$id}{$act_time}{bits_data_in}) ) {
          if ( exists $stats_out{sanbrcd}{device}{$switch_uuid}{$act_time}{bits_data_in} ) {
            $stats_out{sanbrcd}{device}{$switch_uuid}{$act_time}{bits_data_in} += $stats_out{sanbrcd}{sanport}{$id}{$act_time}{bits_data_in};
          }
          else {
            $stats_out{sanbrcd}{device}{$switch_uuid}{$act_time}{bits_data_in} = $stats_out{sanbrcd}{sanport}{$id}{$act_time}{bits_data_in};
          }
        }
        if ( exists $stats_out{sanbrcd}{sanport}{$id}{$act_time}{frames_out} && Xormon::isdigit($stats_out{sanbrcd}{sanport}{$id}{$act_time}{frames_out}) ) {
          if ( exists $stats_out{sanbrcd}{device}{$switch_uuid}{$act_time}{frames_out} ) {
            $stats_out{sanbrcd}{device}{$switch_uuid}{$act_time}{frames_out} += $stats_out{sanbrcd}{sanport}{$id}{$act_time}{frames_out};
          }
          else {
            $stats_out{sanbrcd}{device}{$switch_uuid}{$act_time}{frames_out} = $stats_out{sanbrcd}{sanport}{$id}{$act_time}{frames_out};
          }
        }
        if ( exists $stats_out{sanbrcd}{sanport}{$id}{$act_time}{frames_in} && Xormon::isdigit($stats_out{sanbrcd}{sanport}{$id}{$act_time}{frames_in}) ) {
          if ( exists $stats_out{sanbrcd}{device}{$switch_uuid}{$act_time}{frames_in} ) {
            $stats_out{sanbrcd}{device}{$switch_uuid}{$act_time}{frames_in} += $stats_out{sanbrcd}{sanport}{$id}{$act_time}{frames_in};
          }
          else {
            $stats_out{sanbrcd}{device}{$switch_uuid}{$act_time}{frames_in} = $stats_out{sanbrcd}{sanport}{$id}{$act_time}{frames_in};
          }
        }
        if ( exists $stats_out{sanbrcd}{sanport}{$id}{$act_time}{bb_credits} && Xormon::isdigit($stats_out{sanbrcd}{sanport}{$id}{$act_time}{bb_credits}) ) {
          if ( exists $stats_out{sanbrcd}{device}{$switch_uuid}{$act_time}{bb_credits} ) {
            $stats_out{sanbrcd}{device}{$switch_uuid}{$act_time}{bb_credits} += $stats_out{sanbrcd}{sanport}{$id}{$act_time}{bb_credits};
          }
          else {
            $stats_out{sanbrcd}{device}{$switch_uuid}{$act_time}{bb_credits} = $stats_out{sanbrcd}{sanport}{$id}{$act_time}{bb_credits};
          }
        }
        if ( exists $stats_out{sanbrcd}{sanport}{$id}{$act_time}{crc_errors} && Xormon::isdigit($stats_out{sanbrcd}{sanport}{$id}{$act_time}{crc_errors}) ) {
          if ( exists $stats_out{sanbrcd}{device}{$switch_uuid}{$act_time}{crc_errors} ) {
            $stats_out{sanbrcd}{device}{$switch_uuid}{$act_time}{crc_errors} += $stats_out{sanbrcd}{sanport}{$id}{$act_time}{crc_errors};
          }
          else {
            $stats_out{sanbrcd}{device}{$switch_uuid}{$act_time}{crc_errors} = $stats_out{sanbrcd}{sanport}{$id}{$act_time}{crc_errors};
          }

          # calculate total_errors per whole switch
          if ( exists $stats_out{sanbrcd}{device}{$switch_uuid}{$act_time}{total_errors} ) {
            $stats_out{sanbrcd}{device}{$switch_uuid}{$act_time}{total_errors} += $stats_out{sanbrcd}{sanport}{$id}{$act_time}{crc_errors};
          }
          else {
            $stats_out{sanbrcd}{device}{$switch_uuid}{$act_time}{total_errors} = $stats_out{sanbrcd}{sanport}{$id}{$act_time}{crc_errors};
          }
        }
        if ( exists $stats_out{sanbrcd}{sanport}{$id}{$act_time}{link_fail} && Xormon::isdigit($stats_out{sanbrcd}{sanport}{$id}{$act_time}{link_fail}) ) {
          if ( exists $stats_out{sanbrcd}{device}{$switch_uuid}{$act_time}{link_fail} ) {
            $stats_out{sanbrcd}{device}{$switch_uuid}{$act_time}{link_fail} += $stats_out{sanbrcd}{sanport}{$id}{$act_time}{link_fail};
          }
          else {
            $stats_out{sanbrcd}{device}{$switch_uuid}{$act_time}{link_fail} = $stats_out{sanbrcd}{sanport}{$id}{$act_time}{link_fail};
          }

          # calculate total_errors per whole switch
          if ( exists $stats_out{sanbrcd}{device}{$switch_uuid}{$act_time}{total_errors} ) {
            $stats_out{sanbrcd}{device}{$switch_uuid}{$act_time}{total_errors} += $stats_out{sanbrcd}{sanport}{$id}{$act_time}{link_fail};
          }
          else {
            $stats_out{sanbrcd}{device}{$switch_uuid}{$act_time}{total_errors} = $stats_out{sanbrcd}{sanport}{$id}{$act_time}{link_fail};
          }
        }
        if ( exists $stats_out{sanbrcd}{sanport}{$id}{$act_time}{loss_sync} && Xormon::isdigit($stats_out{sanbrcd}{sanport}{$id}{$act_time}{loss_sync}) ) {
          if ( exists $stats_out{sanbrcd}{device}{$switch_uuid}{$act_time}{loss_sync} ) {
            $stats_out{sanbrcd}{device}{$switch_uuid}{$act_time}{loss_sync} += $stats_out{sanbrcd}{sanport}{$id}{$act_time}{loss_sync};
          }
          else {
            $stats_out{sanbrcd}{device}{$switch_uuid}{$act_time}{loss_sync} = $stats_out{sanbrcd}{sanport}{$id}{$act_time}{loss_sync};
          }

          # calculate total_errors per whole switch
          if ( exists $stats_out{sanbrcd}{device}{$switch_uuid}{$act_time}{total_errors} ) {
            $stats_out{sanbrcd}{device}{$switch_uuid}{$act_time}{total_errors} += $stats_out{sanbrcd}{sanport}{$id}{$act_time}{loss_sync};
          }
          else {
            $stats_out{sanbrcd}{device}{$switch_uuid}{$act_time}{total_errors} = $stats_out{sanbrcd}{sanport}{$id}{$act_time}{loss_sync};
          }
        }
        if ( exists $stats_out{sanbrcd}{sanport}{$id}{$act_time}{pcs_errors} && Xormon::isdigit($stats_out{sanbrcd}{sanport}{$id}{$act_time}{pcs_errors}) ) {
          if ( exists $stats_out{sanbrcd}{device}{$switch_uuid}{$act_time}{pcs_errors} ) {
            $stats_out{sanbrcd}{device}{$switch_uuid}{$act_time}{pcs_errors} += $stats_out{sanbrcd}{sanport}{$id}{$act_time}{pcs_errors};
          }
          else {
            $stats_out{sanbrcd}{device}{$switch_uuid}{$act_time}{pcs_errors} = $stats_out{sanbrcd}{sanport}{$id}{$act_time}{pcs_errors};
          }

          # calculate total_errors per whole switch
          if ( exists $stats_out{sanbrcd}{device}{$switch_uuid}{$act_time}{total_errors} ) {
            $stats_out{sanbrcd}{device}{$switch_uuid}{$act_time}{total_errors} += $stats_out{sanbrcd}{sanport}{$id}{$act_time}{pcs_errors};
          }
          else {
            $stats_out{sanbrcd}{device}{$switch_uuid}{$act_time}{total_errors} = $stats_out{sanbrcd}{sanport}{$id}{$act_time}{pcs_errors};
          }
        }
        if ( exists $stats_out{sanbrcd}{sanport}{$id}{$act_time}{enc_out} && Xormon::isdigit($stats_out{sanbrcd}{sanport}{$id}{$act_time}{enc_out}) ) {
          if ( exists $stats_out{sanbrcd}{device}{$switch_uuid}{$act_time}{enc_out} ) {
            $stats_out{sanbrcd}{device}{$switch_uuid}{$act_time}{enc_out} += $stats_out{sanbrcd}{sanport}{$id}{$act_time}{enc_out};
          }
          else {
            $stats_out{sanbrcd}{device}{$switch_uuid}{$act_time}{enc_out} = $stats_out{sanbrcd}{sanport}{$id}{$act_time}{enc_out};
          }

          # calculate total_errors per whole switch
          if ( exists $stats_out{sanbrcd}{device}{$switch_uuid}{$act_time}{total_errors} ) {
            $stats_out{sanbrcd}{device}{$switch_uuid}{$act_time}{total_errors} += $stats_out{sanbrcd}{sanport}{$id}{$act_time}{enc_out};
          }
          else {
            $stats_out{sanbrcd}{device}{$switch_uuid}{$act_time}{total_errors} = $stats_out{sanbrcd}{sanport}{$id}{$act_time}{enc_out};
          }
        }
        if ( exists $stats_out{sanbrcd}{sanport}{$id}{$act_time}{disc_c3} && Xormon::isdigit($stats_out{sanbrcd}{sanport}{$id}{$act_time}{disc_c3}) ) {
          if ( exists $stats_out{sanbrcd}{device}{$switch_uuid}{$act_time}{disc_c3} ) {
            $stats_out{sanbrcd}{device}{$switch_uuid}{$act_time}{disc_c3} += $stats_out{sanbrcd}{sanport}{$id}{$act_time}{disc_c3};
          }
          else {
            $stats_out{sanbrcd}{device}{$switch_uuid}{$act_time}{disc_c3} = $stats_out{sanbrcd}{sanport}{$id}{$act_time}{disc_c3};
          }

          # calculate total_errors per whole switch
          if ( exists $stats_out{sanbrcd}{device}{$switch_uuid}{$act_time}{total_errors} ) {
            $stats_out{sanbrcd}{device}{$switch_uuid}{$act_time}{total_errors} += $stats_out{sanbrcd}{sanport}{$id}{$act_time}{disc_c3};
          }
          else {
            $stats_out{sanbrcd}{device}{$switch_uuid}{$act_time}{total_errors} = $stats_out{sanbrcd}{sanport}{$id}{$act_time}{disc_c3};
          }
        }
      }


      #
      # gauge
      #
      if ( exists $var->{swSfpTxPower} ) {
        $var->{swSfpTxPower} =~ s/\s+dBm$//;
        if ( Xormon::isdigit($var->{swSfpTxPower}) ) {
          $stats_out{sanbrcd}{sanport}{$id}{$act_time}{sfp_power_out} = $var->{swSfpTxPower};
          $device_data->{last_sfp_stats}{timestamp}               = $act_time;
          $device_data->{last_sfp_stats}{$id}{sfp_power_out}      = $var->{swSfpTxPower};
          if ( $debug eq "sfp_metrics" ) { $logger->info("$id new sfp_power_out $device_data->{last_sfp_stats}{$id}{sfp_power_out}"); }
        }
      }
      if ( exists $var->{swSfpRxPower} ) {
        $var->{swSfpRxPower} =~ s/\s+dBm$//;
        if ( Xormon::isdigit($var->{swSfpRxPower}) ) {
          $stats_out{sanbrcd}{sanport}{$id}{$act_time}{sfp_power_in} = $var->{swSfpRxPower};
          $device_data->{last_sfp_stats}{timestamp}              = $act_time;
          $device_data->{last_sfp_stats}{$id}{sfp_power_in}      = $var->{swSfpRxPower};

          if ( $debug eq "sfp_metrics" ) {
            $logger->info("$id new sfp_power_in $device_data->{last_sfp_stats}{$id}{sfp_power_in}");
          }
        }
      }
      unless ( exists $stats_out{sanbrcd}{sanport}{$id}{$act_time}{sfp_power_out} && exists $stats_out{sanbrcd}{sanport}{$id}{$act_time}{sfp_power_in} ) {
        if ( exists $device_data->{last_sfp_stats} && exists $device_data->{last_sfp_stats}{timestamp} && ( $act_time - $device_data->{last_sfp_stats}{timestamp} ) < 7200 ) { # max 2 hours back
          if ( exists $device_data->{last_sfp_stats}{$id}{sfp_power_out} ) {
            $stats_out{sanbrcd}{sanport}{$id}{$act_time}{sfp_power_out} = $device_data->{last_sfp_stats}{$id}{sfp_power_out};

            if ( $debug eq "sfp_metrics" ) {
              $logger->info("$id old sfp_power_out $device_data->{last_sfp_stats}{$id}{sfp_power_out}");
            }
          }
          if ( exists $device_data->{last_sfp_stats}{$id}{sfp_power_in} ) {
            $stats_out{sanbrcd}{sanport}{$id}{$act_time}{sfp_power_in}  = $device_data->{last_sfp_stats}{$id}{sfp_power_in};

            if ( $debug eq "sfp_metrics" ) {
              $logger->info("$id old sfp_power_in $device_data->{last_sfp_stats}{$id}{sfp_power_in}");
            }
          }
        }
      }

      # if fetch task is longer than 2x300, then is necessary to save stats also for the previous 5 minutes samples
      if ( scalar(@add_timestamps) > 0 && exists $stats_out{sanbrcd}{sanport}{$id}{$act_time} ) {
        foreach my $new_timestamp (@add_timestamps) {
          $stats_out{sanbrcd}{sanport}{$id}{$new_timestamp} = $stats_out{sanbrcd}{sanport}{$id}{$act_time};
        }
      }

      $ports_count++;
    }
  }

  if ( $ports_count == 0 ) {
    $logger->error( "No port found" . __FILE__ . ":" . __LINE__ );
  }

  if ( scalar(@add_timestamps) > 0 && exists $stats_out{sanbrcd}{device}{$switch_uuid}{$act_time} ) {
    foreach my $new_timestamp (@add_timestamps) {
      $logger->info("prepare perf for additional timestamp: $new_timestamp ".localtime($new_timestamp));
      $stats_out{sanbrcd}{device}{$switch_uuid}{$new_timestamp} = $stats_out{sanbrcd}{device}{$switch_uuid}{$act_time};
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
    "hw_type"    => "sanbrcd",
    "subsystem"  => "device",
    "parents"    => []
  );
  if ( (defined $cfg->{fabric_id} && $cfg->{fabric_id} ne '') && defined $cfg->{fabric_label} && $cfg->{fabric_label} ne '') {
    my %fabric_arch = (
      "item_id"    => $cfg->{fabric_id},
      "label"      => $cfg->{fabric_label},
      "hw_type"    => "sanbrcd",
      "subsystem"  => "fabric",
      "parents"    => []
    );
    push(@architecture, \%fabric_arch);
  }
  if ( defined $cfg->{fabric_id}    && $cfg->{fabric_id}    ne '' ) { push(@{ $device_arch{parents} }, $cfg->{fabric_id}); } # Fabric ID for grouping purposes
  if ( defined $cfg->{fabric_label} && $cfg->{fabric_label} ne '' ) { $conf{$switch_uuid}{'fabric_name'} = $cfg->{fabric_label}; }
  push(@architecture, \%device_arch);
  # conf
  if ( exists $data{configuration}{connUnitDomainId} )     { $conf{$switch_uuid}{'domain_id'}  = hex2dec($data{configuration}{connUnitDomainId}); }
  if ( exists $data{configuration}{connUnitSn} )           { $conf{$switch_uuid}{'serial'}     = $data{configuration}{connUnitSn}; }
  if ( exists $data{configuration}{entPhysicalSerialNum} ) { $conf{$switch_uuid}{'serial'}     = $data{configuration}{entPhysicalSerialNum}; }
  if ( exists $data{'switch-type'}{2}{connUnitRevsRevId} ) { $conf{$switch_uuid}{'version'}    = $data{'switch-type'}{2}{connUnitRevsRevId}; }
  if ( exists $data{configuration}{fcFeElementName} )      { $conf{$switch_uuid}{'wwn'}        = Xormon::formatWWN($data{configuration}{fcFeElementName}); }
  if ( exists $data{configuration}{systemURL} ) {
    $conf{$switch_uuid}{'ip_address'} = $data{configuration}{systemURL};
    $conf{$switch_uuid}{'ip_address'} =~ s/http://;
    $conf{$switch_uuid}{'ip_address'} =~ s/\///g;
  }
  if ( exists $data{configuration}{chassisName} && $data{configuration}{chassisName} !~ m/^..\s..\s..\s..\s..\s..\s..\s..$/ ) {
    # m/^..\s..\s..\s..\s..\s..\s..\s..$/ --> chassis name is not available, but snmp returns some trash which looks like WWN of something
    $conf{$switch_uuid}{'chassis_name'} = $data{configuration}{chassisName};
  }
  if ( exists $data{'switch-type'}{1}{connUnitRevsRevId} ) {
    my $type_line = translate_brcd_type( $data{'switch-type'}{1}{connUnitRevsRevId} );
    if ( defined $type_line && $type_line ne '' ) {
      my ( undef, $speed, $model ) = split( ",", $type_line );
      $conf{$switch_uuid}{'model'} = $model;

      my ( $speed_num , undef ) = split(/\s+/, $speed);
      if ( defined $speed_num && Xormon::isdigit($speed_num) ) {
        $conf{$switch_uuid}{'speed'} = $speed_num * 1000 * 1000 * 1000;
      }
      # dont show "UN", let it be empty
      #else {
      #  $conf{$switch_uuid}{'speed'} = $speed;
      #}
    }
  }
  if ( exists $cfg->{fruSupplierSerialNum} && $cfg->{fruSupplierSerialNum} eq "1" && exists $data{configuration}{fruSupplierSerialNum} ) {
    $conf{$switch_uuid}{'serial'} = $data{configuration}{fruSupplierSerialNum};
  }
  if ( exists $data{configuration}{sysUpTime} ) {
    ( $conf{$switch_uuid}{'days_up'}, undef ) = split( ":", $data{configuration}{sysUpTime} );
  }
  my $total_ports  = 0;
  my $free_ports   = 0;
  my $avail_ports  = 0;
  my $unused_ports = 0;
  my $isl_ports    = "-"; #TODO

  #
  # sanport
  #
  if ( exists $data{ports} ) {
    foreach my $port_id ( sort { $a <=> $b } keys( %{ $data{ports} } ) ) {
      my $var = $data{ports}{$port_id};

      if ( exists $var->{swFCPortSpecifier} ) {
        # use logical ID (e.g. 0-23 instead of 1-24), this is not supported for switches in AG mode
        $var->{swFCPortSpecifier} =~ s/\//-/g;
        $port_id = $var->{swFCPortSpecifier};
      }

      my $id = lc( Xormon::create_hash_key($switch_uuid."sanport".$port_id) );

      # Architecture
      my %arch = (
        "item_id"    => $id,
        "label"      => $port_id,
        "hw_type"    => "sanbrcd",
        "subsystem"  => "sanport",
        "hostcfg_id" => $switch_uuid,
        "parents"    => [$switch_uuid]
      );
      if ( defined $cfg->{fabric_id}    && $cfg->{fabric_id}    ne '' ) { push(@{ $arch{parents} }, $cfg->{fabric_id}); } # Fabric ID for grouping purposes
      if ( defined $cfg->{fabric_label} && $cfg->{fabric_label} ne '' ) { $conf{$id}{'fabric_name'} = $cfg->{fabric_label}; }
      # add host WWN to architecture for SAN topology purposes
      my $host_wwns    = "";
      my $host_wwn_idx = 0;
      if ( exists $var->{connUnitPortWwn} ) {
        my $remote_wwn_count = 0;
        foreach my $id_line ( sort { $a <=> $b } keys( %{ $data{ISL} } ) ) {
          my $isl_var = $data{ISL}{$id_line};
          if ( exists $isl_var->{connUnitLinkPortWwnX} && $isl_var->{connUnitLinkPortWwnX} eq $var->{connUnitPortWwn} && exists $isl_var->{connUnitLinkPortWwnY} && $isl_var->{connUnitLinkPortWwnY} ne '' ) {
            $host_wwn_idx++;
            my $host_wwn_act = Xormon::formatWWN($isl_var->{connUnitLinkPortWwnY});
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
      # port WWN
      if ( exists $var->{'connUnitPortWwn'} ) {
        my $port_wwn = Xormon::formatWWN($var->{'connUnitPortWwn'});
        $conf{$id}{'wwn'} = $port_wwn;
        $arch{wwn}        = $port_wwn;


        ####################### fake for testing ISL
        ## Brocade01 port 8 <---> Brocade101 port 10
        #if ( $port_wwn eq "200800051E9049E7" ) {
        #  $arch{target_wwns}     = ["200A00051E802092"];
        #  $conf{$id}{'host_wwn'} = "200A00051E802092";
        #}
        #if ( $port_wwn eq "200A00051E802092" ) {
        #  $arch{target_wwns}     = ["200800051E9049E7"];
        #  $conf{$id}{'host_wwn'} = "200800051E9049E7";
        #}
        ####################### fake for testing ISL
      }
      # conf
      if ( exists $var->{'swPortCompression'} ) { $conf{$id}{'compression'}        = $var->{'swPortCompression'}; }
      if ( exists $var->{'swPortEncrypt'} )     { $conf{$id}{'encrypt'}            = $var->{'swPortEncrypt'}; }
      if ( exists $var->{'connUnitPortName'} )  {
        $conf{$id}{'alias'} = $var->{'connUnitPortName'};
        $conf{$id}{'alias'} =~ s/\\//g;
        $conf{$id}{'alias'} =~ s/\r//g;
        $conf{$id}{'alias'} =~ s/'//g;

        # add alias to the label
        $arch{label} = "$port_id [$conf{$id}{'alias'}]";
      }
      if ( exists $var->{'connUnitPortSpeed'} && Xormon::isdigit($var->{'connUnitPortSpeed'}) ) {
        #$conf{$id}{'speed'}    = ( $var->{'connUnitPortSpeed'} * 8 ) / 1000000 . " Gbps";
        $conf{$id}{'speed'}    = $var->{'connUnitPortSpeed'} * 8 * 1000;  # from KB/s b/s
        $conf{$id}{'speedBps'} = $var->{'connUnitPortSpeed'} * 1000;      # from KB/s to B/s
      }

      # save HS every run in health_status function
      my $operational_status = "";
      my $physical_status    = "";
      if ( exists $var->{'swFCPortOpStatus'} )  { $operational_status = $var->{'swFCPortOpStatus'}; }
      if ( exists $var->{'swFCPortPhyState'} )  {
        $physical_status = $var->{'swFCPortPhyState'};

        # translate new states
        # validating (10)    - The module is being validated.
        # invalidModule (11) - The module is invalid.
        # noSigDet (14)      - No Signal is detected in the port.
        # unknown (255)      - The module is unknown.
        if ( Xormon::isdigit($var->{'swFCPortPhyState'}) ) {
          if ( $var->{'swFCPortPhyState'} eq "10" )  { $physical_status = "validating"; }
          if ( $var->{'swFCPortPhyState'} eq "11" )  { $physical_status = "invalidModule"; }
          if ( $var->{'swFCPortPhyState'} eq "14" )  { $physical_status = "noSigDet"; }
          if ( $var->{'swFCPortPhyState'} eq "255" ) { $physical_status = "unknown"; }
        }
      }
      # switch ports summary
      $total_ports++;
      if ( $physical_status eq "noTransceiver" || $physical_status eq "noSigDet" ) {
        $unused_ports++;
        $conf{$id}{'working_state'} = "unused";
      }
      else {
        $conf{$id}{'working_state'} = "used";
      }
      if ( $physical_status eq "noLight" && $operational_status eq "offline" ) {
        $free_ports++;
        $avail_ports++;
      }
      if ( $physical_status eq "inSync" ) {
        $avail_ports++;
      }
      push(@architecture, \%arch);
    }
  }

  # switch ports summary
  $conf{$switch_uuid}{'total_ports'}     = $total_ports;
  $conf{$switch_uuid}{'free_ports'}      = $free_ports;
  $conf{$switch_uuid}{'available_ports'} = $avail_ports;
  $conf{$switch_uuid}{'unused_ports'}    = $unused_ports;
  $conf{$switch_uuid}{'isl_ports'}       = $isl_ports;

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

  # switch stats
  SNMP_lib::collect_san( \%data, $sess, 'configuration', 'swCpuUsage', '', '', $debug, $logger );
  if ( $snmp_request_sleep ) { sleep($snmp_request_sleep); }
  SNMP_lib::collect_san( \%data, $sess, 'configuration', 'swMemUsage', '', '', $debug, $logger );
  if ( $snmp_request_sleep ) { sleep($snmp_request_sleep); }
  SNMP_lib::collect_san( \%data, $sess, 'configuration', 'connUnitStatus', '', '', $debug, $logger ); # status of this switch
  if ( $snmp_request_sleep ) { sleep($snmp_request_sleep); }
  # ports stats
  SNMP_lib::collect_san( \%data, $sess, 'ports',         'swFCPortSpecifier', '', '', $debug, $logger ); # collect this data via standart method, it's necessary to have discovered all ports Indexes in the gettable method
  if ( $snmp_request_sleep ) { sleep($snmp_request_sleep); }
  SNMP_lib::collect_san( \%data, $sess, 'ports',         'swConnUnitPCSErrorCounter', '', '', $debug, $logger ); # pcs_error
  if ( $snmp_request_sleep ) { sleep($snmp_request_sleep); }
  SNMP_lib::collect_san( \%data, $sess, 'ports',         'swConnUnitCRCWithBadEOF', '', '', $debug, $logger ); # use crc_err from portErrShow cli command instead of crc_g_eof (connUnitPortStatCountInvalidCRC)
  if ( $snmp_request_sleep ) { sleep($snmp_request_sleep); }

  if ( $cfg_time == 1 ) {
    # perf stats which are collecten only once per hour
    SNMP_lib::collect_san( \%data, $sess, 'ports', 'swSfpRxPower', '', '', $debug, $logger ); # received optical power of the SFP
    if ( $snmp_request_sleep ) { sleep($snmp_request_sleep); }
    SNMP_lib::collect_san( \%data, $sess, 'ports', 'swSfpTxPower', '', '', $debug, $logger ); # transmitted optical power of the SFP
    if ( $snmp_request_sleep ) { sleep($snmp_request_sleep); }
  }

  # try to use snmptables
  my @gettable_list = (
    { "table" => "swFCPortTable",         "section" => "ports", "testIndex" => 1, "columns" => ["swFCPortRxEncOutFrs", "swFCPortC3Discards", "swFCPortPhyState", "swFCPortOpStatus"] },
    { "table" => "connUnitPortTable",     "section" => "ports", "testIndex" => 1, "columns" => ["connUnitPortName", "connUnitPortSpeed", "connUnitPortWwn"] },
    { "table" => "connUnitPortStatTable", "section" => "ports", "testIndex" => 1, "columns" => ["connUnitPortStatCountTxElements", "connUnitPortStatCountRxElements", "connUnitPortStatCountTxObjects", "connUnitPortStatCountRxObjects", "connUnitPortStatCountBBCreditZero", "connUnitPortStatCountInvalidCRC", "connUnitPortStatCountLinkFailures", "connUnitPortStatCountLossofSynchronization"] }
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
  #SNMP_lib::collect_san( \%data, $sess, 'configuration', '1.3.6.1.2.1.75.1.1.1',     'fcFeFabricName' );  #TODO
  SNMP_lib::collect_san( \%data, $sess, 'configuration', '1.3.6.1.2.1.75.1.1.2',     'fcFeElementName', '', $debug, $logger );
  if ( $snmp_request_sleep ) { sleep($snmp_request_sleep); }
  SNMP_lib::collect_san( \%data, $sess, 'configuration', '1.3.6.1.2.1.47.1.1.1.1.2', 'chassisName', '', $debug, $logger );
  if ( $snmp_request_sleep ) { sleep($snmp_request_sleep); }
  SNMP_lib::collect_san( \%data, $sess, 'configuration', 'sysUpTime' );
  if ( $snmp_request_sleep ) { sleep($snmp_request_sleep); }
  SNMP_lib::collect_san( \%data, $sess, 'configuration', 'connUnitSn', '', '', $debug, $logger );         # serial number
  if ( $snmp_request_sleep ) { sleep($snmp_request_sleep); }
  SNMP_lib::collect_san( \%data, $sess, 'configuration', 'systemURL', '', '', $debug, $logger );
  if ( $snmp_request_sleep ) { sleep($snmp_request_sleep); }
  SNMP_lib::collect_san( \%data, $sess, 'configuration', 'connUnitDomainId', '', '', $debug, $logger );
  if ( $snmp_request_sleep ) { sleep($snmp_request_sleep); }
  SNMP_lib::collect_san( \%data, $sess, 'switch-type',   'connUnitRevsRevId', '', '', $debug, $logger );
  if ( $snmp_request_sleep ) { sleep($snmp_request_sleep); }
  # ports cfg
  SNMP_lib::collect_san( \%data, $sess, 'ISL',   'connUnitLinkPortWwnX', '', '', $debug, $logger );
  if ( $snmp_request_sleep ) { sleep($snmp_request_sleep); }
  SNMP_lib::collect_san( \%data, $sess, 'ISL',   'connUnitLinkPortWwnY', '', '', $debug, $logger );
  if ( $snmp_request_sleep ) { sleep($snmp_request_sleep); }
  SNMP_lib::collect_san( \%data, $sess, 'ports', 'swPortEncrypt', '', '', $debug, $logger );
  if ( $snmp_request_sleep ) { sleep($snmp_request_sleep); }
  SNMP_lib::collect_san( \%data, $sess, 'ports', 'swPortCompression', '', '', $debug, $logger );
  if ( $snmp_request_sleep ) { sleep($snmp_request_sleep); }

  # if serial number is "none" or WWN, use Factory serial number
  if ( !exists $data{'configuration'}{'connUnitSn'} || $data{'configuration'}{'connUnitSn'} eq '' || $data{'configuration'}{'connUnitSn'} =~ m/none/ || $data{'configuration'}{'connUnitSn'} =~ m/:/ ) {
    SNMP_lib::collect_san( \%data, $sess, 'configuration', '1.3.6.1.2.1.47.1.1.1.1.11', 'entPhysicalSerialNum', '', $debug, $logger );
    if ( $snmp_request_sleep ) { sleep($snmp_request_sleep); }
  }

  if ( exists $cfg->{fruSupplierSerialNum} && $cfg->{fruSupplierSerialNum} eq "1" ) { # customer modification
    SNMP_lib::collect_san( \%data, $sess, 'configuration', 'fruSupplierSerialNum', '', '', $debug, $logger ); # serial number
  }

  debug_print("1","collect_conf: END");

  return 1;
}

sub translate_brcd_type {
  my $type = shift;

  my @all_types = (
    "2,1 Gbps,Brocade 2010",
    "3,1 Gbps,Brocade 2400",
    "6,1 Gbps,Brocade 2800",
    "9,2 Gbps,Brocade 3800",
    "10,2 Gbps,Brocade 12000",
    "12,2 Gbps,Brocade 3900",
    "16,2 Gbps,Brocade 3200",
    "21,2 Gbps,Brocade 24000",
    "22,2 Gbps,Brocade 3016",
    "26,2 Gbps,Brocade 3850",
    "27,2 Gbps,Brocade 3250",
    "29,2 Gbps,Brocade 4012",
    "32,4 Gbps,Brocade 4100",
    "34,2 Gbps,Brocade 200E",
    "37,2 Gbps,Brocade 4020",
    "38,2 Gbps,Brocade AP7420",
    "42,4 Gbps,Brocade 48000",
    "43,4 Gbps,Brocade 4024",
    "44,4 Gbps,Brocade 4900",
    "45,2 Gbps,Brocade 4016",
    "46,4 Gbps,Brocade 7500",
    "50,UN,Brocade CP8",
    "51,2 Gbps,Brocade 4018",
    "58,4 Gbps,Brocade 5000",
    "61,2 Gbps,Brocade 4424",
    "62,8 Gbps,Brocade DCX",
    "64,8 Gbps,Brocade 5300",
    "66,8 Gbps,Brocade 5100",
    "67,8 Gbps,Brocade Encryption Switch",
    "70,8 Gbps,Brocade 5410",
    "71,8 Gbps,Brocade 300",
    "72,8 Gbps,Brocade 5480",
    "73,8 Gbps,Brocade 5470",
    "75,8 Gbps,Brocade M5424",
    "76,UN,Brocade 8000",
    "77,8 Gbps,Brocade DCX-4S",
    "83,8 Gbps,Brocade 7800",
    "86,UN,Brocade 450",
    "87,UN,Brocade 460",
    "92,UN,Brocade A-40FC",
    "96,16 Gbps,Brocade FC16-48",
    "97,16 Gbps,Brocade FC16-32",
    "98,16 Gbps,Brocade CR16-8",
    "99,16 Gbps,Brocade CR16-4",
    "109,16 Gbps,Brocade 6510",
    "117,16 Gbps,Brocade 6547",
    "118,16 Gbps,Brocade 6505",
    "120,16 Gbps,Brocade DCX8510-8",
    "121,16 Gbps,Brocade DCX8510-4",
    "124,UN,Brocade 430",
    "125,8 Gbps,Brocade 5431",
    "129,16 Gbps,Brocade 6548",
    "130,16 Gbps,Brocade M6505",
    "133,16 Gbps,Brocade 6520",
    "134,8 Gbps,Brocade 5432",
    "148,16 Gbps,Brocade 7840",
    "149,16 Gbps,Brocade 6546",
    "150,16 Gbps,Brocade 6545",
    "152,16 Gbps,Brocade 6549",
    "153,16 Gbps,Brocade FC16-64",
    "156,16 Gbps,Brocade 6543",
    "157,16 Gbps,Brocade 6558",
    "158,16 Gbps,Brocade 6559",
    "162,32 Gbps,Brocade G620",
    "165,32 Gbps,Brocade X6-4",
    "166,32 Gbps,Brocade X6-8",
    "167,16 Gbps,Brocade 6542",
    "170,32 Gbps,Brocade G610",
    #"173,128 Gbps,Brocade G630",
    "173,32 Gbps,Brocade G630",
    "175,UN,Brocade CPX6",
    "176,32 Gbps,Brocade CR32-4",
    "177,32 Gbps,Brocade CR32-8",
    "178,32 Gbps,Brocade FC32-48",
    "179,64 Gbps,Brocade X7-4",
    "180,64 Gbps,Brocade X7-8",
    #"181,128 Gbps,Brocade G720",
    "181,64 Gbps,Brocade G720",
    #"183,128 Gbps,Brocade G620",
    "183,32 Gbps,Brocade G620",
    #"184,128 Gbps,Brocade G630",
    "184,32 Gbps,Brocade G630",
    "186,16 Gbps,Brocade SX6",
    "189,64 Gbps,Brocade G730", # new
  );

  # 178 has already been used
  # 178 Brocade 7810 Extension Switch Extension switch with configurable scaling of 12 ports and supports 32G, 16G, 8G, and 4G media types. It supports 1GbE and 10GbE Ethernet interfaces.

  # last update 20.11.2024
  # https://techdocs.broadcom.com/us/en/fibre-channel-networking/fabric-os/fabric-os-administration/9-1-x/Performing-Basic-Configuration-Tasks-Admin1/v26745911.html

  $type =~ s/\.[0-9]*$//;
  my $type_line = "";
  ($type_line) = grep {/^$type,/} @all_types;

  return ($type_line);
}

sub hex2dec {
  my $num = shift;

  $num =~ s/\s+//g;
  my $hex = "0x$num";
  my $dec = Math::BigInt->new($hex);
  my $int = "$dec"; # convert object to string (number)

  # example: convert object to string (number)
  #use Math::BigInt;
  #sub bigint { Math::BigInt->new(shift); }
  #$x = Math::BigInt->bstr("1234")       # string "1234"
  #$x = "$x";                            # same as bstr()

  return $int;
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

sub binary_to_hex_space {
  my $hex = unpack( "H*", shift );
  $hex =~ s/(..)(?=.)/$1 /g;
  return uc $hex;
}

# suppress unitialized warning from SNMP Perl module on Debian
# Use of uninitialized value $stopcond in quotemeta at /usr/lib/x86_64-linux-gnu/perl5/5.36/SNMP.pm line 884
$SIG{__WARN__} = sub {
  return if $_[0] =~ /stopcond in quotemeta/;
  print STDERR $_[0];
};


1;
