package SanBrocadeRestApi;

use strict;
use warnings;

use FindBin;
use lib "$FindBin::Bin/"; # use lib in this folder
use lib "../../../perl-modules";
use Data::Dumper;
use Xormon;
use JSON qw(encode_json decode_json);
use XormonLogger;

my $xormon;
my $cfg;
my $logger;

my %data;
my $sessionId;
my $device_data      = {};
my $cfg_time         = 1;
my $sample_rate      = 300;
my $connection_test  = 0;
my $vf_id            = "";
my $debug            = 0;
my $rest_api_timeout = 300;
my $apiPort          = "";
my @rows;
my %hba_cfg;

# TODO
# find switch serial
# events
# ISL ports

sub collect {
  $xormon    = shift;
  $cfg       = shift;

  #
  # test main variables
  #
  unless ( test_main_variables() ) { Xormon::error("Cannot continue, some of the main variables are missing!") && return "error"; }

  #
  # logger + debug
  #
  $logger = XormonLogger->new( 'sanbrcdrestapi', $cfg->{hostcfg_id}, $cfg->{hostalias} );
  $logger->info("collect : START") if $debug;
  if ( exists $cfg->{debug} && Xormon::isdigit($cfg->{debug}) ) {
    $debug = $cfg->{debug};
    $logger->info("debug mode: $debug");
  }
  if ( exists $cfg->{rest_api_timeout} ) {
    $rest_api_timeout = $cfg->{rest_api_timeout};
    $logger->info("rest_api_timeout: $rest_api_timeout");
  }

  #
  # set VF:ID and apiPort
  #
  if ( exists $cfg->{vfId} && Xormon::isdigit($cfg->{vfId}) ) {
    $logger->info("VF mode: VF:$cfg->{vfId}");
    $vf_id = "?vf-id=$cfg->{vfId}";
  }
  if ( exists $cfg->{apiPort} && defined $cfg->{apiPort} && Xormon::isdigit($cfg->{apiPort}) ) {
    # set it here, for support of previous versions
    $apiPort = ":$cfg->{apiPort}";
  }

  #
  # login, connection status
  #
  my $login = new_post_request("rest/login",{});
  if ( defined $login ) {
    $xormon->isConnected(1);
  }
  else {
    $xormon->isConnected(0, "Cannot login to Rest API!");
    $xormon->hasData(-1);
    $logger->error("Cannot login to Rest API! Exiting...") && return "error";
  }

  #if ( $debug eq "1" ) { show_sessions(); } # it works, only for admin user

  #
  # get microservice data for this device
  #
  $logger->info("get microservice data") if $debug;
  $device_data = $xormon->getData();

  #
  # check if it is time to collect configuration (only once per hour)
  #
  if ( exists $device_data->{last_conf_timestamp} && time() - $device_data->{last_conf_timestamp} < 3600 ) {
    $cfg_time = 0;
  }
  if ( $debug ) { $cfg_time = 1; }
  $logger->info("cfg_time : $cfg_time") if $debug;

  #
  # collect perf data
  #
  get_perf_data(); # contain also ports cfg

  #
  # collect and save conf data
  #
  if ( $cfg_time ) {
    get_conf_data();
    send_conf();
    $device_data->{last_conf_timestamp} = time();

    zones();
    hba();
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
  # logout
  #
  new_post_request("rest/logout",{});

  #
  # save microservice data for this device
  #
  $logger->info("save microservice data") if $debug;
  $xormon->saveData(\%{ $device_data });

  $logger->info("collect : END") if $debug;

  #print Dumper \%data;
  return $status;
}

sub show_sessions {
  my $result = new_get_request("rest/running/brocade-logging/management-session-login-information");
  if ( defined $result ) {
    $logger->info(Dumper $result);

    #if ( exists $result->{'Response'}->{'management-session-login-information'} && ref($result->{'Response'}->{'management-session-login-information'}) eq "ARRAY" ) {
    #  foreach my $var ( @{ $result->{'Response'}->{'management-session-login-information'} } ) {
    #  }
    #}

  }
  #print Dumper $sess;
  #<Response>
  #<management-session-login-information>
  #<timestamp>2021-11-05T14:24:58-06:00</timestamp>
  #<host>10.10.10.24</host>
  #<user-name>admin</user-name>
  #<application-name>python-requests/2.23.0</application-name>
  #<session-id>0a673e86dc08c73bbe2efeda0b1244713927f77383f47bb35f9b426ab04728db</session-id>
  #<auth-token-present>false</auth-token-present>
  #<protocol>https</protocol>
  #<active>false</active>
  #</management-session-login-information>
  #...
  #<management-session-login-information>
  #<timestamp>2021-11-08T12:46:03-07:00</timestamp>
  #<host>10.10.10.94</host>
  #<user-name>admin</user-name>
  #<application-name><api_platform>Runtime/<api_version></application-name>
  #<session-id>69b6accfa60c33e9ee832c68dc1351e25bcc21906b126f9a3b4d7a6a08df8722</session-id>
  #<auth-token-present>false</auth-token-present>
  #<protocol>https</protocol>
  #<active>true</active>
  #</management-session-login-information>
  #</Response>

  return 1;
}

sub connection_test {
  my $client = shift;
  $cfg       = shift;

  $connection_test = 1;
  my $test         = Test->new($client);

  #
  # test main variables
  #
  my @variables = ("hostcfg_id", "hostalias", "apiHost", "apiUsername", "apiPassword", "proto");
  foreach my $variable (@variables){
    unless ( exists $cfg->{$variable} ){
      $test->addSection("Device cfg", 0 , "Cannot continue, $variable is not configured!");
      return $test->stop();
    }
  }
  $test->addSection("Device cfg", 1 , "");

  $logger = XormonLogger->new( 'sanbrcdrestapi', $cfg->{hostcfg_id}, $cfg->{hostalias} );

  #
  # set VF:ID and apiPort
  #
  if ( exists $cfg->{vfId} && Xormon::isdigit($cfg->{vfId}) ) {
    $vf_id = "?vf-id=$cfg->{vfId}";
  }
  if ( exists $cfg->{apiPort} && defined $cfg->{apiPort} && Xormon::isdigit($cfg->{apiPort}) ) {
    # set it here, for support of previous versions
    $apiPort = ":$cfg->{apiPort}";
  }

  #
  # set rest_api_timeout
  #
  if ( exists $cfg->{rest_api_timeout} ) { $rest_api_timeout = $cfg->{rest_api_timeout}; }

  #
  # test IP and port
  #
  if ( defined $apiPort && $apiPort ne '' ) {
    my ( $code, $text ) = Xormon::conntest_tcp($cfg->{'apiHost'},$cfg->{apiPort});
    $test->addSection("REST API: host network connection", $code, $text);
    if ( $code == 0 ) { return $test->stop(); }
  }
  elsif ( $cfg->{proto} eq "http" ) {
    my ( $code, $text ) = Xormon::conntest_tcp($cfg->{'apiHost'},80);
    $test->addSection("REST API: host network connection", $code, $text);
    if ( $code == 0 ) { return $test->stop(); }
  }
  elsif( $cfg->{proto} eq "https" ) {
    my ( $code, $text ) = Xormon::conntest_tcp($cfg->{'apiHost'},443);
    $test->addSection("REST API: host network connection", $code, $text);
    if ( $code == 0 ) { return $test->stop(); }
  }
  else {
    $logger->error("Cannot test REST API host network connection! unknown proto=$cfg->{proto}");
  }

  #
  # login
  #
  my $login = new_post_request("rest/login",{});
  if ( defined $login ) {
    push(@rows, "Login to REST API ok\n");
    $test->addSection("REST API: login", 1 , \@rows);
  }
  else {
    push(@rows, "Cannot login to REST API!\n");
    $test->addSection("REST API: login", 0 , \@rows);
    return $test->stop();
  }

  #
  # collect basic conf data
  #
  @rows = ();
  my $switch_ip      = ( exists $cfg->{switchIP} && $cfg->{switchIP} ne '' ) ? $cfg->{switchIP} : $cfg->{'apiHost'};
  my $switch_found   = 0;
  my @avail_switches = ();
  my $result = new_get_request("rest/running/brocade-fabric/fabric-switch/$vf_id");
  push(@rows, "$cfg->{'proto'}://$cfg->{'apiHost'}$apiPort/rest/running/brocade-fabric/fabric-switch/$vf_id\n\n");
  if ( defined $result && exists $result->{'Response'}->{'fabric-switch'} && ref($result->{'Response'}->{'fabric-switch'}) eq "ARRAY" ) {
    foreach my $var ( @{ $result->{'Response'}->{'fabric-switch'} } ) {
      if ( exists $var->{'ip-address'} && $var->{'ip-address'} eq $switch_ip ) {
        push(@rows, "<pre>");
        if ( exists $var->{'chassis-user-friendly-name'} ) { push(@rows, "chassis-user-friendly-name: $var->{'chassis-user-friendly-name'}\n"); }
        if ( exists $var->{'switch-user-friendly-name'} )  { push(@rows, "switch-user-friendly-name:  $var->{'switch-user-friendly-name'}\n"); }
        if ( exists $var->{'firmware-version'} )           { push(@rows, "firmware-version:           $var->{'firmware-version'}\n"); }
        if ( exists $var->{'ip-address'} )                 { push(@rows, "ip-address:                 $var->{'ip-address'}\n"); }
        push(@rows, "</pre>");

        $switch_found++;
        push(@rows, "Collect configuration ok\n");
        $test->addSection("REST API: collect configuration", 1 , \@rows);
        last;
      }

      push(@avail_switches, "<pre>");
      if ( exists $var->{'switch-user-friendly-name'} )  { push(@avail_switches, "switch-user-friendly-name:  $var->{'switch-user-friendly-name'}\n"); }
      if ( exists $var->{'ip-address'} )                 { push(@avail_switches, "ip-address:                 $var->{'ip-address'}\n"); }
      push(@avail_switches, "</pre>");
      push(@avail_switches, "\n");
    }
  }
  else {
    push(@rows, "Cannot collect configuration!\n");
    $test->addSection("REST API: collect configuration", 0 , \@rows);
    #return $test->stop(); do not stop conn test, try logout
  }
  if ( $switch_found == 0 ) {
    push(@rows, "The list of available switches:\n\n");
    push(@rows, @avail_switches);
    push(@rows, "Switch not found! $switch_ip\n");
    $test->addSection("REST API: collect configuration", 0 , \@rows);
  }

  #
  # collect switch stats
  #
  @rows = ();
  $result = new_get_request("rest/running/brocade-maps/system-resources$vf_id");
  push(@rows, "$cfg->{'proto'}://$cfg->{'apiHost'}$apiPort/rest/running/brocade-maps/system-resources$vf_id\n\n");
  if ( defined $result && exists $result->{'Response'}->{'system-resources'} ) {
    my @stats_keys  = ('memory-usage', 'cpu-usage', 'flash-usage', 'total-memory');
    my $var         = $result->{'Response'}->{'system-resources'};
    my $stats_found = 0;

    foreach my $stat_key (@stats_keys) {
      if ( exists $var->{$stat_key} ) {
        $stats_found++;
        #push(@rows, "$stat_key: $var->{$stat_key}\n");
      }
    }

    if ( $stats_found > 0 ) {
      push(@rows, "Switch statistics found: $stats_found\n\n");
      push(@rows, "Collect statistics for switch ok\n");
      $test->addSection("REST API: collect statistics for switch", 1 , \@rows);
    }
    else {
      push(@rows, "Switch statistics found: $stats_found\n\n");
      push(@rows, "Statistics for switch not found!\n");
      $test->addSection("REST API: collect statistics for switch", 0 , \@rows);
      #return $test->stop(); do not stop conn test, try logout
    }
  }
  else {
    push(@rows, "Statistics for switch not found!\n");
    $test->addSection("REST API: collect statistics for switch", 0 , \@rows);
    #return $test->stop(); do not stop conn test, try logout
  }

  #
  # collect ports stats
  #
  @rows = ();
  $result = new_get_request("rest/running/brocade-interface/fibrechannel-statistics$vf_id");
  push(@rows, "$cfg->{'proto'}://$cfg->{'apiHost'}$apiPort/rest/running/brocade-interface/fibrechannel-statistics$vf_id\n\n");
  if ( defined $result && exists $result->{'Response'}->{'fibrechannel-statistics'} && ref($result->{'Response'}->{'fibrechannel-statistics'}) eq "ARRAY" ) {
    my $ports_stats_count = scalar( @{ $result->{'Response'}->{'fibrechannel-statistics'} } );

    if ( $ports_stats_count > 0 ) {
      push(@rows, "Ports found: $ports_stats_count\n\n");
      push(@rows, "Collect statistics for ports ok\n");
      $test->addSection("REST API: collect statistics for ports", 1 , \@rows);
    }
    else {
      push(@rows, "Ports found: $ports_stats_count\n\n");
      push(@rows, "Statistics for ports not found!\n");
      $test->addSection("REST API: collect statistics for ports", 0 , \@rows);
      #return $test->stop(); do not stop conn test, try logout
    }
  }
  else {
    push(@rows, "Statistics for ports not found!\n");
    $test->addSection("REST API: collect statistics for ports", 0 , \@rows);
    #return $test->stop(); do not stop conn test, try logout
  }

  #
  # login
  #
  @rows = ();
  my $logout = new_post_request("rest/logout",{});
  if ( defined $logout ) {
    push(@rows, "Logout from REST API ok\n");
    $test->addSection("REST API: logout", 1 , \@rows);
  }
  else {
    push(@rows, "Cannot logout from REST API!\n");
    $test->addSection("REST API: logout", 0 , \@rows);
    return $test->stop();
  }

  return $test->stop();
}

sub health_status {
  $logger->info("health_status : START") if $debug;

  my @hs             = ();
  my @status_reason  = ();
  my $status_summary = "unknown";
  my %conf;

  my $result = new_get_request("rest/running/brocade-maps/switch-status-policy-report$vf_id");

  #
  # switch main state
  #
  if ( defined $result && exists $result->{'Response'}->{'switch-status-policy-report'} ) {
    my $var = $result->{'Response'}->{'switch-status-policy-report'};

    if ( exists $var->{'switch-health'} ) {
      if ( $var->{'switch-health'} eq "healthy" ) {
        $status_summary = "ok";
        push(@status_reason, "The switch is within normal operating conditions.")
      }
      elsif ( $var->{'switch-health'} eq "unknown" ) {
        $status_summary = "unknown";
        push(@status_reason, "The switch is in an unknown state.")
      }
      elsif ( $var->{'switch-health'} eq "marginal" ) {
        $status_summary = "warning";
        push(@status_reason, "The switch is in a marginal state. You must take action immediately or service may be impacted. For example, if a FRU is marginal, fix or replace it with a new FRU. Review the health of the switch components to determine the cause of the marginal state.")
      }
      elsif ( $var->{'switch-health'} eq "down" ) {
        $status_summary = "error";
        push(@status_reason, "The switch is in a down state and service is impacted. Review the health of the switch components to determine the cause of the down state. If a FRU is down, fix or replace it with a new FRU.")
      }

    }
  }

  #
  # sanport
  #
  if ( exists $data{conf}{'ports'} ) {
    foreach my $port_name ( sort keys %{ $data{conf}{'ports'} } ) {
      my $port_conf = $data{conf}{'ports'}{$port_name};
      my $port_id   = $port_name; $port_id      =~ s/\//-/g;
      my $item_id   = lc( Xormon::create_hash_key($cfg->{'hostcfg_id'}."sanport".$port_id) );

      my $operational_status = ( exists $port_conf->{'operational-status'} ) ? $port_conf->{'operational-status'} : "";
      my $physical_status    = ( exists $port_conf->{'physical-state'} )     ? $port_conf->{'physical-state'}     : "";

      # operational-status
      #   Description: The current operational status of the specified port.
      #   0 = Undefined
      #   2 = Online
      #   3 = Offline
      #   5 = Faulty
      #   6 = Testing
      $operational_status = translate_port_operational_status($operational_status);

      $conf{$item_id}{'physical_status'}    = $physical_status;
      $conf{$item_id}{'operational_status'} = $operational_status;

      # physical-state
      # The physical state of a port.
      #   online    : Port is up and running.
      #   offline   : Connection not established (only for virtual ports).
      #   testing   : Running Diagnostics.
      #   faulty    : Port is marked faulty.
      #   e_port    : Port is an E_Port.
      #   f_port    : port is an F_Port.
      #   segmented : Port has segmented.
      #   unknown   : No interface card present.
      #   no_port   : state unknown.
      #   no_module : No module (GBIC or other) present.
      #   laser_flt : Module is signaling a laser fault.
      #   no_light  : The module is not receiving light.
      #   no_sync   : Module is receiving light but out of sync.
      #   in_sync   : Module is receiving light and is in sync.
      #   port_flt  : Defective GBIC, SFP, cable or device.
      #   hard_flt  : Hard fault.
      #   diag_flt  : Defective G-port, FL port card or motherboard.
      #   lock_ref  : The port is locking to the reference signal.
      #   mod_inv   : Invalid module.
      #   mod_val   : Module validation in process.
      #   no_sigdet : No HSS Signal.
      #   mod_flt   : Module is Faulted.
      #   mod_uns   : Module is not supported or 2nd channel of dual-ported SFP-DD with single-ported SFP+ inserted.

      # operational
      #   Online     -> green
      #   Undefined  -> gray
      #   Offline    -> yellow
      #   Testing    -> yellow
      #   Faulty     -> red

      # physical
      #   online     -> green
      #   e_port     -> green
      #   f_port     -> green
      #   in_sync    -> green
      #   mod_val    -> green
      #   unknown    -> gray
      #   no_port    -> gray
      #   no_module  -> gray
      #   no_sigdet  -> gray
      #   offline    -> yellow
      #   testing    -> yellow
      #   segmented  -> yellow
      #   no_light   -> yellow
      #   no_sync    -> yellow
      #   lock_ref   -> yellow
      #   faulty     -> red
      #   laser_flt  -> red
      #   port_flt   -> red
      #   hard_flt   -> red
      #   diag_flt   -> red
      #   mod_inv    -> red
      #   mod_flt    -> red
      #   mod_uns    -> red

      if ( $operational_status =~ m/Faulty/i || $physical_status =~ m/faulty/i || $physical_status =~ m/laser_flt/i || $physical_status =~ m/port_flt/i || $physical_status =~ m/hard_flt/i || $physical_status =~ m/diag_flt/i || $physical_status =~ m/mod_inv/i || $physical_status =~ m/mod_flt/i || $physical_status =~ m/mod_uns/i ) {
        push(@hs, { "item_id" => $item_id, "status" => "error", "data" => "Port $port_id: The operational status is $operational_status and the physical status is $physical_status." });
        $status_summary = "error";
        push(@status_reason, "Port $port_id: The operational status is $operational_status and the physical status is $physical_status.")
      }
      else {
        push(@hs, { "item_id" => $item_id, "status" => "ok", "data" => "Port $port_id: The operational status is $operational_status and the physical status is $physical_status." });
      }
    }
  }

  #
  # add switch status summary (including red states of the ports)
  #
  push(@hs, { "item_id" => $cfg->{'hostcfg_id'}, "status" => $status_summary, "data" => join("\n", @status_reason) });

  # send statuses
  my $rc = $xormon->saveStatus(\@hs);
  $logger->info("save health status: $rc");

  #
  # switch detail
  #
  if ( defined $result && exists $result->{'Response'}->{'switch-status-policy-report'} ) {
    my @switch_detail = prepare_switch_hs_detail($result->{'Response'}->{'switch-status-policy-report'});
    my $rc_hs_detail  = $xormon->saveConfJSON( { $cfg->{'hostcfg_id'} => { "hs_detail" => encode_json(\@switch_detail) } }, 1 );
    $logger->info("save switch HS detail: $rc_hs_detail");
  }

  #
  # port statuses (save it here, every MS run)
  #
  my $rc_conf = $xormon->saveConfJSON(\%conf);
  $logger->info("save port HS: $rc_conf");

  $logger->info("health_status : END") if $debug;

  return 1;
}

sub prepare_switch_hs_detail {
  my $var = shift;

  my @data_out;

  if ( exists $var->{'switch-health'} ) {
    if    ( $var->{'switch-health'} eq "healthy" )  { push(@data_out, { "name" => "switch-health", "status" => $var->{'switch-health'}, "description" => "The switch is within normal operating conditions." } ); }
    elsif ( $var->{'switch-health'} eq "unknown" )  { push(@data_out, { "name" => "switch-health", "status" => $var->{'switch-health'}, "description" => "The switch is in an unknown state." } ); }
    elsif ( $var->{'switch-health'} eq "marginal" ) { push(@data_out, { "name" => "switch-health", "status" => $var->{'switch-health'}, "description" => "The switch is in a marginal state. You must take action immediately or service may be impacted. For example, if a FRU is marginal, fix or replace it with a new FRU. Review the health of the switch components to determine the cause of the marginal state." } ); }
    elsif ( $var->{'switch-health'} eq "down" )     { push(@data_out, { "name" => "switch-health", "status" => $var->{'switch-health'}, "description" => "The switch is in a down state and service is impacted. Review the health of the switch components to determine the cause of the down state. If a FRU is down, fix or replace it with a new FRU." } ); }
  }
  if ( exists $var->{'power-supply-health'} ) {
    if    ( $var->{'power-supply-health'} eq "healthy" )  { push(@data_out, { "name" => "power-supply-health", "status" => $var->{'power-supply-health'}, "description" => "The FRU is within normal operating conditions." } ); }
    elsif ( $var->{'power-supply-health'} eq "unknown" )  { push(@data_out, { "name" => "power-supply-health", "status" => $var->{'power-supply-health'}, "description" => "The FRU is in an unknown state." } ); }
    elsif ( $var->{'power-supply-health'} eq "marginal" ) { push(@data_out, { "name" => "power-supply-health", "status" => $var->{'power-supply-health'}, "description" => "The FRU is in a marginal state. You must take action immediately or service may be impacted. If a FRU is marginal, fix or replace it with a new FRU." } ); }
    elsif ( $var->{'power-supply-health'} eq "down" )     { push(@data_out, { "name" => "power-supply-health", "status" => $var->{'power-supply-health'}, "description" => "The FRU is in a down state and service is impacted. If a FRU is down, fix or replace it with a new FRU." } ); }
  }
  if ( exists $var->{'fan-health'} ) {
    if    ( $var->{'fan-health'} eq "healthy" )  { push(@data_out, { "name" => "fan-health", "status" => $var->{'fan-health'}, "description" => "The FRU is within normal operating conditions." } ); }
    elsif ( $var->{'fan-health'} eq "unknown" )  { push(@data_out, { "name" => "fan-health", "status" => $var->{'fan-health'}, "description" => "The FRU is in an unknown state." } ); }
    elsif ( $var->{'fan-health'} eq "marginal" ) { push(@data_out, { "name" => "fan-health", "status" => $var->{'fan-health'}, "description" => "The FRU is in a marginal state. You must take action immediately or service may be impacted. If a FRU is marginal, fix or replace it with a new FRU." } ); }
    elsif ( $var->{'fan-health'} eq "down" )     { push(@data_out, { "name" => "fan-health", "status" => $var->{'fan-health'}, "description" => "The FRU is in a down state and service is impacted. If a FRU is down, fix or replace it with a new FRU." } ); }
  }
  if ( exists $var->{'wwn-health'} ) {
    if    ( $var->{'wwn-health'} eq "healthy" )  { push(@data_out, { "name" => "wwn-health", "status" => $var->{'wwn-health'}, "description" => "The FRU is within normal operating conditions." } ); }
    elsif ( $var->{'wwn-health'} eq "unknown" )  { push(@data_out, { "name" => "wwn-health", "status" => $var->{'wwn-health'}, "description" => "The FRU is in an unknown state." } ); }
    elsif ( $var->{'wwn-health'} eq "marginal" ) { push(@data_out, { "name" => "wwn-health", "status" => $var->{'wwn-health'}, "description" => "The FRU is in a marginal state. You must take action immediately or service may be impacted. If a FRU is marginal, fix or replace it with a new FRU." } ); }
    elsif ( $var->{'wwn-health'} eq "down" )     { push(@data_out, { "name" => "wwn-health", "status" => $var->{'wwn-health'}, "description" => "The FRU is in a down state and service is impacted. If a FRU is down, fix or replace it with a new FRU." } ); }
  }
  if ( exists $var->{'temperature-sensor-health'} ) {
    if    ( $var->{'temperature-sensor-health'} eq "healthy" )  { push(@data_out, { "name" => "temperature-sensor-health", "status" => $var->{'temperature-sensor-health'}, "description" => "The temperature sensor is within normal operating conditions." } ); }
    elsif ( $var->{'temperature-sensor-health'} eq "unknown" )  { push(@data_out, { "name" => "temperature-sensor-health", "status" => $var->{'temperature-sensor-health'}, "description" => "The temperature sensor is in an unknown state." } ); }
    elsif ( $var->{'temperature-sensor-health'} eq "marginal" ) { push(@data_out, { "name" => "temperature-sensor-health", "status" => $var->{'temperature-sensor-health'}, "description" => "The temperature sensor is in a marginal state. You must take action immediately or service may be impacted." } ); }
    elsif ( $var->{'temperature-sensor-health'} eq "down" )     { push(@data_out, { "name" => "temperature-sensor-health", "status" => $var->{'temperature-sensor-health'}, "description" => "The temperature sensor is in a down state and service is impacted." } ); }
  }
  if ( exists $var->{'ha-health'} ) {
    if    ( $var->{'ha-health'} eq "healthy" )  { push(@data_out, { "name" => "ha-health", "status" => $var->{'ha-health'}, "description" => "The HA is within normal operating conditions." } ); }
    elsif ( $var->{'ha-health'} eq "unknown" )  { push(@data_out, { "name" => "ha-health", "status" => $var->{'ha-health'}, "description" => "The HA is in an unknown state." } ); }
    elsif ( $var->{'ha-health'} eq "marginal" ) { push(@data_out, { "name" => "ha-health", "status" => $var->{'ha-health'}, "description" => "The HA is in a marginal state. You must take action immediately or service may be impacted." } ); }
    elsif ( $var->{'ha-health'} eq "down" )     { push(@data_out, { "name" => "ha-health", "status" => $var->{'ha-health'}, "description" => "The HA is in a down state and service is impacted." } ); }
  }
  if ( exists $var->{'control-processor-health'} ) {
    if    ( $var->{'control-processor-health'} eq "healthy" )  { push(@data_out, { "name" => "control-processor-health", "status" => $var->{'control-processor-health'}, "description" => "The FRU is within normal operating conditions." } ); }
    elsif ( $var->{'control-processor-health'} eq "unknown" )  { push(@data_out, { "name" => "control-processor-health", "status" => $var->{'control-processor-health'}, "description" => "The FRU is in an unknown state." } ); }
    elsif ( $var->{'control-processor-health'} eq "marginal" ) { push(@data_out, { "name" => "control-processor-health", "status" => $var->{'control-processor-health'}, "description" => "The FRU is in a marginal state. You must take action immediately or service may be impacted. If a FRU is marginal, fix or replace it with a new FRU." } ); }
    elsif ( $var->{'control-processor-health'} eq "down" )     { push(@data_out, { "name" => "control-processor-health", "status" => $var->{'control-processor-health'}, "description" => "The FRU is in a down state and service is impacted. If a FRU is down, fix or replace it with a new FRU." } ); }
  }
  if ( exists $var->{'core-blade-health'} ) {
    if    ( $var->{'core-blade-health'} eq "healthy" )  { push(@data_out, { "name" => "core-blade-health", "status" => $var->{'core-blade-health'}, "description" => "The blade is within normal operating conditions." } ); }
    elsif ( $var->{'core-blade-health'} eq "unknown" )  { push(@data_out, { "name" => "core-blade-health", "status" => $var->{'core-blade-health'}, "description" => "The blade is in an unknown state." } ); }
    elsif ( $var->{'core-blade-health'} eq "marginal" ) { push(@data_out, { "name" => "core-blade-health", "status" => $var->{'core-blade-health'}, "description" => "The blade is in a marginal state. You must take action immediately or service may be impacted. If a blade is marginal, fix or replace it with a new blade." } ); }
    elsif ( $var->{'core-blade-health'} eq "down" )     { push(@data_out, { "name" => "core-blade-health", "status" => $var->{'core-blade-health'}, "description" => "The blade is in a down state and service is impacted. If a blade is down, fix or replace it with a new blade." } ); }
  }
  if ( exists $var->{'blade-health'} ) {
    if    ( $var->{'blade-health'} eq "healthy" )  { push(@data_out, { "name" => "blade-health", "status" => $var->{'blade-health'}, "description" => "The blade is within normal operating conditions." } ); }
    elsif ( $var->{'blade-health'} eq "unknown" )  { push(@data_out, { "name" => "blade-health", "status" => $var->{'blade-health'}, "description" => "The blade is in an unknown state." } ); }
    elsif ( $var->{'blade-health'} eq "marginal" ) { push(@data_out, { "name" => "blade-health", "status" => $var->{'blade-health'}, "description" => "The blade is in a marginal state. You must take action immediately or service may be impacted. If a blade is marginal, fix or replace it with a new blade." } ); }
    elsif ( $var->{'blade-health'} eq "down" )     { push(@data_out, { "name" => "blade-health", "status" => $var->{'blade-health'}, "description" => "The blade is in a down state and service is impacted. If a blade is down, fix or replace it with a new blade." } ); }
  }
  if ( exists $var->{'flash-health'} ) {
    if    ( $var->{'flash-health'} eq "healthy" )  { push(@data_out, { "name" => "flash-health", "status" => $var->{'flash-health'}, "description" => "The flash usage is within normal operating conditions." } ); }
    elsif ( $var->{'flash-health'} eq "unknown" )  { push(@data_out, { "name" => "flash-health", "status" => $var->{'flash-health'}, "description" => "The flash usage is in an unknown state." } ); }
    elsif ( $var->{'flash-health'} eq "marginal" ) { push(@data_out, { "name" => "flash-health", "status" => $var->{'flash-health'}, "description" => "The flash usage is in a marginal state. You must take action immediately or service may be impacted." } ); }
    elsif ( $var->{'flash-health'} eq "down" )     { push(@data_out, { "name" => "flash-health", "status" => $var->{'flash-health'}, "description" => "The flash usage is in a down state and service is impacted." } ); }
  }
  if ( exists $var->{'marginal-port-health'} ) {
    if    ( $var->{'marginal-port-health'} eq "healthy" )  { push(@data_out, { "name" => "marginal-port-health", "status" => $var->{'marginal-port-health'}, "description" => "The port is within normal operating conditions." } ); }
    elsif ( $var->{'marginal-port-health'} eq "unknown" )  { push(@data_out, { "name" => "marginal-port-health", "status" => $var->{'marginal-port-health'}, "description" => "The port is in an unknown state." } ); }
    elsif ( $var->{'marginal-port-health'} eq "marginal" ) { push(@data_out, { "name" => "marginal-port-health", "status" => $var->{'marginal-port-health'}, "description" => "The port is in a marginal state. You must take action immediately or service may be impacted." } ); }
    elsif ( $var->{'marginal-port-health'} eq "down" )     { push(@data_out, { "name" => "marginal-port-health", "status" => $var->{'marginal-port-health'}, "description" => "The port is in a down state and service is impacted." } ); }
  }
  if ( exists $var->{'faulty-port-health'} ) {
    if    ( $var->{'faulty-port-health'} eq "healthy" )  { push(@data_out, { "name" => "faulty-port-health", "status" => $var->{'faulty-port-health'}, "description" => "The port is within normal operating conditions." } ); }
    elsif ( $var->{'faulty-port-health'} eq "unknown" )  { push(@data_out, { "name" => "faulty-port-health", "status" => $var->{'faulty-port-health'}, "description" => "The port is in an unknown state." } ); }
    elsif ( $var->{'faulty-port-health'} eq "marginal" ) { push(@data_out, { "name" => "faulty-port-health", "status" => $var->{'faulty-port-health'}, "description" => "The port is in a marginal state. You must take action immediately or service may be impacted." } ); }
    elsif ( $var->{'faulty-port-health'} eq "down" )     { push(@data_out, { "name" => "faulty-port-health", "status" => $var->{'faulty-port-health'}, "description" => "The port is in a down state and service is impacted." } ); }
  }
  if ( exists $var->{'missing-sfp-health'} ) {
    if    ( $var->{'missing-sfp-health'} eq "healthy" )  { push(@data_out, { "name" => "missing-sfp-health", "status" => $var->{'missing-sfp-health'}, "description" => "The SFP is within normal operating conditions." } ); }
    elsif ( $var->{'missing-sfp-health'} eq "unknown" )  { push(@data_out, { "name" => "missing-sfp-health", "status" => $var->{'missing-sfp-health'}, "description" => "The SFP is in an unknown state." } ); }
    elsif ( $var->{'missing-sfp-health'} eq "marginal" ) { push(@data_out, { "name" => "missing-sfp-health", "status" => $var->{'missing-sfp-health'}, "description" => "The SFP is in a marginal state. You must take action immediately or service may be impacted. If a SFP is marginal, fix or replace it with a new SFP." } ); }
    elsif ( $var->{'missing-sfp-health'} eq "down" )     { push(@data_out, { "name" => "missing-sfp-health", "status" => $var->{'missing-sfp-health'}, "description" => "The SFP is in a down state and service is impacted. If a SFP is down, fix or replace it with a new SFP." } ); }
  }
  if ( exists $var->{'error-port-health'} ) {
    if    ( $var->{'error-port-health'} eq "healthy" )  { push(@data_out, { "name" => "error-port-health", "status" => $var->{'error-port-health'}, "description" => "The port is within normal operating conditions." } ); }
    elsif ( $var->{'error-port-health'} eq "unknown" )  { push(@data_out, { "name" => "error-port-health", "status" => $var->{'error-port-health'}, "description" => "The port is in an unknown state." } ); }
    elsif ( $var->{'error-port-health'} eq "marginal" ) { push(@data_out, { "name" => "error-port-health", "status" => $var->{'error-port-health'}, "description" => "The port is in a marginal state. You must take action immediately or service may be impacted." } ); }
    elsif ( $var->{'error-port-health'} eq "down" )     { push(@data_out, { "name" => "error-port-health", "status" => $var->{'error-port-health'}, "description" => "The port is in a down state and service is impacted." } ); }
  }
  if ( exists $var->{'expired-certificate-health'} ) {
    if    ( $var->{'expired-certificate-health'} eq "healthy" )  { push(@data_out, { "name" => "expired-certificate-health", "status" => $var->{'expired-certificate-health'}, "description" => "The certificate is within normal operating conditions." } ); }
    elsif ( $var->{'expired-certificate-health'} eq "unknown" )  { push(@data_out, { "name" => "expired-certificate-health", "status" => $var->{'expired-certificate-health'}, "description" => "The certificate is in an unknown state." } ); }
    elsif ( $var->{'expired-certificate-health'} eq "marginal" ) { push(@data_out, { "name" => "expired-certificate-health", "status" => $var->{'expired-certificate-health'}, "description" => "The certificate is in a marginal state. You must take action immediately or service may be impacted." } ); }
    elsif ( $var->{'expired-certificate-health'} eq "down" )     { push(@data_out, { "name" => "expired-certificate-health", "status" => $var->{'expired-certificate-health'}, "description" => "The certificate is in a down state and service is impacted." } ); }
  }
  if ( exists $var->{'airflow-mismatch-health'} ) {
    if    ( $var->{'airflow-mismatch-health'} eq "healthy" )  { push(@data_out, { "name" => "airflow-mismatch-health", "status" => $var->{'airflow-mismatch-health'}, "description" => "The airflow is within normal operating conditions." } ); }
    elsif ( $var->{'airflow-mismatch-health'} eq "unknown" )  { push(@data_out, { "name" => "airflow-mismatch-health", "status" => $var->{'airflow-mismatch-health'}, "description" => "The airflow is in an unknown state." } ); }
    elsif ( $var->{'airflow-mismatch-health'} eq "marginal" ) { push(@data_out, { "name" => "airflow-mismatch-health", "status" => $var->{'airflow-mismatch-health'}, "description" => "The airflow is in a marginal state. You must take action immediately or service may be impacted." } ); }
    elsif ( $var->{'airflow-mismatch-health'} eq "down" )     { push(@data_out, { "name" => "airflow-mismatch-health", "status" => $var->{'airflow-mismatch-health'}, "description" => "The airflow is in a down state and service is impacted." } ); }
  }

  return @data_out;
}

sub translate_port_operational_status {
  my $operational_status = shift;

  # operational-status
  #   Description: The current operational status of the specified port.
  #   0 = Undefined
  #   2 = Online
  #   3 = Offline
  #   5 = Faulty
  #   6 = Testing

  if ( $operational_status eq "0" )    { return "Undefined"; }
  elsif ( $operational_status eq "2" ) { return "Online"; }
  elsif ( $operational_status eq "3" ) { return "Offline"; }
  elsif ( $operational_status eq "5" ) { return "Faulty"; }
  elsif ( $operational_status eq "6" ) { return "Testing"; }
  else { return ""; }
}

sub prepare_perf {
  $logger->info("prepare_perf : START") if $debug;

  my %stats_last;
  my %stats_now;
  my %stats_out;

  my $convert_counters = 0;
  my $timediff         = "";
  my @add_timestamps   = ();
  my $ports_count      = 0;
  my $stats_timestamp  = "";

  if ( exists $data{perf}{'ports'} ) {
    foreach my $port_name ( sort keys %{ $data{perf}{'ports'} } ) {
      my $port_perf = $data{perf}{'ports'}{$port_name};
      my $port_conf = ( exists $data{conf}{'ports'}{$port_name} ) ? $data{conf}{'ports'}{$port_name} : {};
      my $port_id   = $port_name; $port_id =~ s/\//-/g;
      my $item_id   = lc( Xormon::create_hash_key($cfg->{'hostcfg_id'}."sanport".$port_id) );

      #'bad-eofs-received' => 0,
      #'out-peak-rate' => 0,
      #'in-max-frame-rate' => 0,
      #'address-errors' => 0,
      #'p-rjt-frames' => 0,
      #'class-2-frames' => 0,
      #'too-many-rdys' => 0,
      #'in-frame-rate' => 0,
      #'encoding-errors-outside-frame' => 0,
      #'in-lcs' => 0,
      #'name' => '0/0',
      #'in-rate' => 0,
      #'in-offline-sequences' => 0,
      #'class-1-frames' => 0,
      #'out-max-frame-rate' => 0,
      #'out-frame-rate' => 0,
      #'out-link-resets' => 0,
      #'out-offline-sequences' => 0,
      #'reset-statistics' => 0,
      #'invalid-transmission-words' => 0,
      #'f-busy-frames' => 0,
      #'out-multicast-pkts' => 0,
      #'invalid-ordered-sets' => 0,
      #'multicast-timeouts' => 0,
      #'f-rjt-frames' => 0,
      #'input-buffer-full' => 0,
      #'delimiter-errors' => 0,
      #'in-peak-rate' => 0,
      #'in-multicast-pkts' => 0,
      #'truncated-frames' => 0,
      #'primitive-sequence-protocol-error' => 0,
      #'in-link-resets' => 0,
      #'out-rate' => 0,
      #'frames-too-long' => 0,
      #'p-busy-frames' => 0

      #'class-3-frames' => 0,
      #'class3-in-discards' => 0,
      #'class-3-discards' => 0,
      #'loss-of-signal' => 0,
      #'class3-out-discards' => 0,
      #'in-crc-errors' => 0,
      #if ( exists $port_perf->{'sampling-interval'} ) {
      #  if ( $port_perf->{'sampling-interval'} != 5 ) {
      #    $logger->error("$port_id: sampling-interval=$port_perf->{'sampling-interval'} Must be 5, stats skipped...") && next;
      #  }
      #}
      #else {
      #  $logger->error("$port_id: sampling-interval not found, stats skipped...") && next;
      #}

      if ( exists $port_perf->{'time-generated'} ) {
        $stats_now{timestamp} = $port_perf->{'time-generated'};
        $stats_timestamp      = $port_perf->{'time-generated'};
      }
      else {
        $logger->error("$port_id: time-generated not found, stats skipped...") && next;
      }

      if ( exists $port_perf->{'in-octets'} )                     { $stats_now{$item_id}{'data_in'}    = $port_perf->{'in-octets'}; }
      if ( exists $port_perf->{'out-octets'} )                    { $stats_now{$item_id}{'data_out'}   = $port_perf->{'out-octets'}; }
      if ( exists $port_perf->{'in-frames'} )                     { $stats_now{$item_id}{'frames_in'}  = $port_perf->{'in-frames'}; }
      if ( exists $port_perf->{'out-frames'} )                    { $stats_now{$item_id}{'frames_out'} = $port_perf->{'out-frames'}; }
      if ( exists $port_perf->{'bb-credit-zero'} )                { $stats_now{$item_id}{'bb_credits'} = $port_perf->{'bb-credit-zero'}; }
      if ( exists $port_perf->{'crc-errors'} )                    { $stats_now{$item_id}{'crc_errors'} = $port_perf->{'crc-errors'}; }
      if ( exists $port_perf->{'link-failures'} )                 { $stats_now{$item_id}{'link_fail'}  = $port_perf->{'link-failures'}; }
      if ( exists $port_perf->{'loss-of-sync'} )                  { $stats_now{$item_id}{'loss_sync'}  = $port_perf->{'loss-of-sync'}; }
      if ( exists $port_perf->{'pcs-block-errors'} )              { $stats_now{$item_id}{'pcs_errors'} = $port_perf->{'pcs-block-errors'}; }
      #if ( exists $port_perf->{'encoding-disparity-errors'} )   { $stats_now{$item_id}{'enc_out'}    = $port_perf->{'encoding-disparity-errors'}; }
      if ( exists $port_perf->{'encoding-errors-outside-frame'} ) { $stats_now{$item_id}{'enc_out'}    = $port_perf->{'encoding-errors-outside-frame'}; }
      if ( exists $port_perf->{'class-3-discards'} )              { $stats_now{$item_id}{'disc_c3'}    = $port_perf->{'class-3-discards'}; }
      #if ( exists $port_perf->{''} ) { $stats_now{$item_id}{''} = $port_perf->{''}; }
      #print Dumper $port_perf;

      ## if operational status is offline, then frames in/out must be NaN.
      #if ( exists $var->{swFCPortOpStatus} && $var->{swFCPortOpStatus} eq "offline" ) {
      #  if ( exists $stats_now{$id}{frames_out} ) { $stats_now{$id}{frames_out} = ""; }
      #  if ( exists $stats_now{$id}{frames_in} )  { $stats_now{$id}{frames_in}  = ""; }

      #  # if port is disabled, then CRC errors must be NaN.
      #  if ( exists $var->{swFCPortPhyState} && $var->{swFCPortPhyState} eq "inSync" ) {
      #    if ( exists $stats_now{$id}{crc_errors} ) { $stats_now{$id}{crc_errors} = ""; }
      #  }
      #}

      if ( exists $device_data->{last_stats} ) {
        %stats_last = %{ $device_data->{last_stats} };

        if ( exists $stats_last{timestamp} ) {
          $timediff = $stats_now{timestamp} - $stats_last{timestamp};

          if ( $timediff < ( 12 * $sample_rate ) && $timediff >= ( $sample_rate - 60 ) ) {
            $convert_counters = 1;

            # if fetch task is longer than 2x300, then is necessary to save stats also for the previous 5 minutes samples
            #if ( $timediff > ( 2 * $sample_rate ) ) {
            if ( $timediff > ( $sample_rate + 60 ) ) {
              #my $max = int( $timediff / $sample_rate );
              my $max = int( $timediff / $sample_rate ) + 1;
              for ( my $i = 1; $i < $max; $i++ ) {
                my $prev_timestamp = $stats_now{timestamp} - ( $i * $sample_rate);

                #if ( $prev_timestamp > $stats_last{timestamp} && ( $prev_timestamp - $stats_last{timestamp}) > ( $sample_rate - 60 ) ) {
                if ( $prev_timestamp > $stats_last{timestamp} ) {
                  push(@add_timestamps, $prev_timestamp);
                }
              }
              @add_timestamps = sort @add_timestamps;
            }
          }
          else {
            $logger->error( "Cannot convert counters to gauge. \$stats_now{timestamp}=$stats_now{timestamp} (".localtime($stats_now{timestamp})."), \$stats_last{timestamp}=$stats_last{timestamp} (".localtime($stats_last{timestamp})."), \$timediff=$timediff " . __FILE__ . ":" . __LINE__ );
          }
        }

        #
        # prepare stats to DB (convert counters to gauge)
        #
        if ( $convert_counters && exists $stats_last{$item_id} ) {
          if ( exists $stats_now{$item_id}{data_out}   && exists $stats_last{$item_id}{data_out} )   { $stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{data_out}   = make_gauge($timediff,$stats_now{$item_id}{data_out},$stats_last{$item_id}{data_out}); }
          if ( exists $stats_now{$item_id}{data_in}    && exists $stats_last{$item_id}{data_in} )    { $stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{data_in}    = make_gauge($timediff,$stats_now{$item_id}{data_in},$stats_last{$item_id}{data_in}); }
          if ( exists $stats_now{$item_id}{frames_out} && exists $stats_last{$item_id}{frames_out} ) { $stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{frames_out} = make_gauge_int($timediff,$stats_now{$item_id}{frames_out},$stats_last{$item_id}{frames_out}); }
          if ( exists $stats_now{$item_id}{frames_in}  && exists $stats_last{$item_id}{frames_in} )  { $stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{frames_in}  = make_gauge_int($timediff,$stats_now{$item_id}{frames_in},$stats_last{$item_id}{frames_in}); }
          if ( exists $stats_now{$item_id}{bb_credits} && exists $stats_last{$item_id}{bb_credits} ) { $stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{bb_credits} = make_gauge($timediff,$stats_now{$item_id}{bb_credits},$stats_last{$item_id}{bb_credits}); }
          if ( exists $stats_now{$item_id}{crc_errors} && exists $stats_last{$item_id}{crc_errors} ) { $stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{crc_errors} = delta($timediff,$stats_now{$item_id}{crc_errors},$stats_last{$item_id}{crc_errors}); }
          if ( exists $stats_now{$item_id}{link_fail}  && exists $stats_last{$item_id}{link_fail} )  { $stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{link_fail}  = delta($timediff,$stats_now{$item_id}{link_fail},$stats_last{$item_id}{link_fail}); }
          if ( exists $stats_now{$item_id}{loss_sync}  && exists $stats_last{$item_id}{loss_sync} )  { $stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{loss_sync}  = delta($timediff,$stats_now{$item_id}{loss_sync},$stats_last{$item_id}{loss_sync}); }
          if ( exists $stats_now{$item_id}{pcs_errors} && exists $stats_last{$item_id}{pcs_errors} ) { $stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{pcs_errors} = delta($timediff,$stats_now{$item_id}{pcs_errors},$stats_last{$item_id}{pcs_errors}); }
          if ( exists $stats_now{$item_id}{disc_c3}    && exists $stats_last{$item_id}{disc_c3} )    { $stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{disc_c3}    = delta($timediff,$stats_now{$item_id}{disc_c3},$stats_last{$item_id}{disc_c3}); }
          if ( exists $stats_now{$item_id}{enc_out} && exists $stats_last{$item_id}{enc_out} ) {
            # counter was changed from 'encoding-disparity-errors' to 'encoding-errors-outside-frame' (2026 March 5)
            # do not save this stat in the first run after the upgrade
            if ( exists $device_data->{'metric_exchange_encoding-disparity-errors_to_encoding-errors-outside-frame'} ) {
              $stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{enc_out} = delta($timediff,$stats_now{$item_id}{enc_out},$stats_last{$item_id}{enc_out});
            }
            else {
              $device_data->{'metric_exchange_encoding-disparity-errors_to_encoding-errors-outside-frame'} = time();
              $logger->info("First run after the upgrade: metric_exchange_encoding-disparity-errors_to_encoding-errors-outside-frame : ".localtime($device_data->{'metric_exchange_encoding-disparity-errors_to_encoding-errors-outside-frame'}));
            }
          }

          #
          # port speed + utilization + check if max speed was ixceeded
          #
          if ( exists $port_conf->{speed} && Xormon::isdigit($port_conf->{speed}) ) {
            # 8000000000 --> 8 Gb/s
            my $port_speed = $port_conf->{speed} / 8; # from b/s to B/s

            if ( exists $stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{data_in} && $stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{data_in} ne '' ) {

              if ( $stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{data_in} > $port_speed ) {
                $logger->error("The port $port_id:$item_id max speed has been exceeded! data_in max=$port_speed, current=$stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{data_in}");
                delete($stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{data_in});
              }
              elsif ( $port_speed > 0 ) {
                $stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{utilization_in} = Xormon::formatNumberByType("float4", ( $stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{data_in} / $port_speed ) * 100 );
              }

              # save data in bits
              if ( exists $stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{data_in} ) {
                $stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{bits_data_in} = $stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{data_in} * 8;
              }
            }
            if ( exists $stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{data_out} && $stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{data_out} ne '' ) {

              if ( $stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{data_out} > $port_speed ) {
                $logger->error("The port $port_id:$item_id max speed has been exceeded! data_out max=$port_speed, current=$stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{data_out}");
                delete($stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{data_out});
              }
              elsif ( $port_speed > 0 ) {
                $stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{utilization_out} = Xormon::formatNumberByType("float4", ( $stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{data_out} / $port_speed ) * 100 );
              }

              # save data in bits
              if ( exists $stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{data_out} ) {
                $stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{bits_data_out} = $stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{data_out} * 8;
              }
            }
          }

          #
          # SFP
          #
          if ( exists $port_conf->{SFP} ) {
            if ( exists $port_conf->{SFP}{'tx-power'} && Xormon::isdigit($port_conf->{SFP}{'tx-power'}) ) {
              $stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{sfp_power_out} = Xormon::formatNumberByType("float4", uW_to_dBm($port_conf->{SFP}{'tx-power'}));
            }
            if ( exists $port_conf->{SFP}{'rx-power'} && Xormon::isdigit($port_conf->{SFP}{'rx-power'}) ) {
              $stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{sfp_power_in} = Xormon::formatNumberByType("float4", uW_to_dBm($port_conf->{SFP}{'rx-power'}));
            }
            if ( exists $port_conf->{SFP}{'remote-media-tx-power'} && Xormon::isdigit($port_conf->{SFP}{'remote-media-tx-power'}) ) {
              $stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{remote_sfp_power_out} = Xormon::formatNumberByType("float4", uW_to_dBm($port_conf->{SFP}{'remote-media-tx-power'}));
            }
            if ( exists $port_conf->{SFP}{'remote-media-rx-power'} && Xormon::isdigit($port_conf->{SFP}{'remote-media-rx-power'}) ) {
              $stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{remote_sfp_power_in} = Xormon::formatNumberByType("float4", uW_to_dBm($port_conf->{SFP}{'remote-media-rx-power'}));
            }
            if ( exists $port_conf->{SFP}{'temperature'} && Xormon::isdigit($port_conf->{SFP}{'temperature'}) ) {
              $stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{sfp_temperature} = $port_conf->{SFP}{'temperature'};
            }
            if ( exists $port_conf->{SFP}{'remote-media-temperature'} && Xormon::isdigit($port_conf->{SFP}{'remote-media-temperature'}) ) {
              $stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{remote_sfp_temperature} = $port_conf->{SFP}{'remote-media-temperature'};
            }
            if ( exists $port_conf->{SFP}{'voltage'} && Xormon::isdigit($port_conf->{SFP}{'voltage'}) ) {
              $stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{sfp_voltage} = $port_conf->{SFP}{'voltage'} / 1000; # from mV to V
            }
            if ( exists $port_conf->{SFP}{'remote-media-voltage'} && Xormon::isdigit($port_conf->{SFP}{'remote-media-voltage'}) ) {
              $stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{remote_sfp_voltage} = $port_conf->{SFP}{'remote-media-voltage'} / 1000; # from mV to V
            }
          }

          #
          # missing credits in % of time
          #
          if ( exists $stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{bb_credits} && Xormon::isdigit($stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{bb_credits}) ) {
            my $value = ( $stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{bb_credits} * 0.00025 ); # value is per second (it wass devitem_ided by timediff in make_gauge function)
            if ( $value > 1000 ) {
              $stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{bb_credits} = "";
            }
            else {
              $stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{bb_credits} = sprintf( '%.4f', $value );
            }
          }

          #
          # aggregate stats
          #
          if ( exists $stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{data_out} && Xormon::isdigit($stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{data_out}) ) {
            if ( exists $stats_out{sanbrcdrestapi}{device}{$cfg->{hostcfg_id}}{$stats_now{timestamp}}{data_out} ) {
              $stats_out{sanbrcdrestapi}{device}{$cfg->{hostcfg_id}}{$stats_now{timestamp}}{data_out} += $stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{data_out};
            }
            else {
              $stats_out{sanbrcdrestapi}{device}{$cfg->{hostcfg_id}}{$stats_now{timestamp}}{data_out} = $stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{data_out};
            }
          }
          if ( exists $stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{data_in} && Xormon::isdigit($stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{data_in}) ) {
            if ( exists $stats_out{sanbrcdrestapi}{device}{$cfg->{hostcfg_id}}{$stats_now{timestamp}}{data_in} ) {
              $stats_out{sanbrcdrestapi}{device}{$cfg->{hostcfg_id}}{$stats_now{timestamp}}{data_in} += $stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{data_in};
            }
            else {
              $stats_out{sanbrcdrestapi}{device}{$cfg->{hostcfg_id}}{$stats_now{timestamp}}{data_in} = $stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{data_in};
            }
          }
          if ( exists $stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{bits_data_out} && Xormon::isdigit($stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{bits_data_out}) ) {
            if ( exists $stats_out{sanbrcdrestapi}{device}{$cfg->{hostcfg_id}}{$stats_now{timestamp}}{bits_data_out} ) {
              $stats_out{sanbrcdrestapi}{device}{$cfg->{hostcfg_id}}{$stats_now{timestamp}}{bits_data_out} += $stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{bits_data_out};
            }
            else {
              $stats_out{sanbrcdrestapi}{device}{$cfg->{hostcfg_id}}{$stats_now{timestamp}}{bits_data_out} = $stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{bits_data_out};
            }
          }
          if ( exists $stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{bits_data_in} && Xormon::isdigit($stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{bits_data_in}) ) {
            if ( exists $stats_out{sanbrcdrestapi}{device}{$cfg->{hostcfg_id}}{$stats_now{timestamp}}{bits_data_in} ) {
              $stats_out{sanbrcdrestapi}{device}{$cfg->{hostcfg_id}}{$stats_now{timestamp}}{bits_data_in} += $stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{bits_data_in};
            }
            else {
              $stats_out{sanbrcdrestapi}{device}{$cfg->{hostcfg_id}}{$stats_now{timestamp}}{bits_data_in} = $stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{bits_data_in};
            }
          }
          if ( exists $stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{frames_out} && Xormon::isdigit($stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{frames_out}) ) {
            if ( exists $stats_out{sanbrcdrestapi}{device}{$cfg->{hostcfg_id}}{$stats_now{timestamp}}{frames_out} ) {
              $stats_out{sanbrcdrestapi}{device}{$cfg->{hostcfg_id}}{$stats_now{timestamp}}{frames_out} += $stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{frames_out};
            }
            else {
              $stats_out{sanbrcdrestapi}{device}{$cfg->{hostcfg_id}}{$stats_now{timestamp}}{frames_out} = $stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{frames_out};
            }
          }
          if ( exists $stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{frames_in} && Xormon::isdigit($stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{frames_in}) ) {
            if ( exists $stats_out{sanbrcdrestapi}{device}{$cfg->{hostcfg_id}}{$stats_now{timestamp}}{frames_in} ) {
              $stats_out{sanbrcdrestapi}{device}{$cfg->{hostcfg_id}}{$stats_now{timestamp}}{frames_in} += $stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{frames_in};
            }
            else {
              $stats_out{sanbrcdrestapi}{device}{$cfg->{hostcfg_id}}{$stats_now{timestamp}}{frames_in} = $stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{frames_in};
            }
          }
          if ( exists $stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{bb_credits} && Xormon::isdigit($stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{bb_credits}) ) {
            if ( exists $stats_out{sanbrcdrestapi}{device}{$cfg->{hostcfg_id}}{$stats_now{timestamp}}{bb_credits} ) {
              $stats_out{sanbrcdrestapi}{device}{$cfg->{hostcfg_id}}{$stats_now{timestamp}}{bb_credits} += $stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{bb_credits};
            }
            else {
              $stats_out{sanbrcdrestapi}{device}{$cfg->{hostcfg_id}}{$stats_now{timestamp}}{bb_credits} = $stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{bb_credits};
            }
          }
          if ( exists $stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{crc_errors} && Xormon::isdigit($stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{crc_errors}) ) {
            if ( exists $stats_out{sanbrcdrestapi}{device}{$cfg->{hostcfg_id}}{$stats_now{timestamp}}{crc_errors} ) {
              $stats_out{sanbrcdrestapi}{device}{$cfg->{hostcfg_id}}{$stats_now{timestamp}}{crc_errors} += $stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{crc_errors};
            }
            else {
              $stats_out{sanbrcdrestapi}{device}{$cfg->{hostcfg_id}}{$stats_now{timestamp}}{crc_errors} = $stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{crc_errors};
            }

            # calculate total_errors per whole switch
            if ( exists $stats_out{sanbrcdrestapi}{device}{$cfg->{hostcfg_id}}{$stats_now{timestamp}}{total_errors} ) {
              $stats_out{sanbrcdrestapi}{device}{$cfg->{hostcfg_id}}{$stats_now{timestamp}}{total_errors} += $stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{crc_errors};
            }
            else {
              $stats_out{sanbrcdrestapi}{device}{$cfg->{hostcfg_id}}{$stats_now{timestamp}}{total_errors} = $stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{crc_errors};
            }
          }
          if ( exists $stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{link_fail} && Xormon::isdigit($stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{link_fail}) ) {
            if ( exists $stats_out{sanbrcdrestapi}{device}{$cfg->{hostcfg_id}}{$stats_now{timestamp}}{link_fail} ) {
              $stats_out{sanbrcdrestapi}{device}{$cfg->{hostcfg_id}}{$stats_now{timestamp}}{link_fail} += $stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{link_fail};
            }
            else {
              $stats_out{sanbrcdrestapi}{device}{$cfg->{hostcfg_id}}{$stats_now{timestamp}}{link_fail} = $stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{link_fail};
            }

            # calculate total_errors per whole switch
            if ( exists $stats_out{sanbrcdrestapi}{device}{$cfg->{hostcfg_id}}{$stats_now{timestamp}}{total_errors} ) {
              $stats_out{sanbrcdrestapi}{device}{$cfg->{hostcfg_id}}{$stats_now{timestamp}}{total_errors} += $stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{link_fail};
            }
            else {
              $stats_out{sanbrcdrestapi}{device}{$cfg->{hostcfg_id}}{$stats_now{timestamp}}{total_errors} = $stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{link_fail};
            }
          }
          if ( exists $stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{loss_sync} && Xormon::isdigit($stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{loss_sync}) ) {
            if ( exists $stats_out{sanbrcdrestapi}{device}{$cfg->{hostcfg_id}}{$stats_now{timestamp}}{loss_sync} ) {
              $stats_out{sanbrcdrestapi}{device}{$cfg->{hostcfg_id}}{$stats_now{timestamp}}{loss_sync} += $stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{loss_sync};
            }
            else {
              $stats_out{sanbrcdrestapi}{device}{$cfg->{hostcfg_id}}{$stats_now{timestamp}}{loss_sync} = $stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{loss_sync};
            }

            # calculate total_errors per whole switch
            if ( exists $stats_out{sanbrcdrestapi}{device}{$cfg->{hostcfg_id}}{$stats_now{timestamp}}{total_errors} ) {
              $stats_out{sanbrcdrestapi}{device}{$cfg->{hostcfg_id}}{$stats_now{timestamp}}{total_errors} += $stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{loss_sync};
            }
            else {
              $stats_out{sanbrcdrestapi}{device}{$cfg->{hostcfg_id}}{$stats_now{timestamp}}{total_errors} = $stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{loss_sync};
            }
          }
          if ( exists $stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{pcs_errors} && Xormon::isdigit($stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{pcs_errors}) ) {
            if ( exists $stats_out{sanbrcdrestapi}{device}{$cfg->{hostcfg_id}}{$stats_now{timestamp}}{pcs_errors} ) {
              $stats_out{sanbrcdrestapi}{device}{$cfg->{hostcfg_id}}{$stats_now{timestamp}}{pcs_errors} += $stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{pcs_errors};
            }
            else {
              $stats_out{sanbrcdrestapi}{device}{$cfg->{hostcfg_id}}{$stats_now{timestamp}}{pcs_errors} = $stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{pcs_errors};
            }

            # calculate total_errors per whole switch
            if ( exists $stats_out{sanbrcdrestapi}{device}{$cfg->{hostcfg_id}}{$stats_now{timestamp}}{total_errors} ) {
              $stats_out{sanbrcdrestapi}{device}{$cfg->{hostcfg_id}}{$stats_now{timestamp}}{total_errors} += $stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{pcs_errors};
            }
            else {
              $stats_out{sanbrcdrestapi}{device}{$cfg->{hostcfg_id}}{$stats_now{timestamp}}{total_errors} = $stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{pcs_errors};
            }
          }
          if ( exists $stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{enc_out} && Xormon::isdigit($stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{enc_out}) ) {
            if ( exists $stats_out{sanbrcdrestapi}{device}{$cfg->{hostcfg_id}}{$stats_now{timestamp}}{enc_out} ) {
              $stats_out{sanbrcdrestapi}{device}{$cfg->{hostcfg_id}}{$stats_now{timestamp}}{enc_out} += $stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{enc_out};
            }
            else {
              $stats_out{sanbrcdrestapi}{device}{$cfg->{hostcfg_id}}{$stats_now{timestamp}}{enc_out} = $stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{enc_out};
            }

            # calculate total_errors per whole switch
            if ( exists $stats_out{sanbrcdrestapi}{device}{$cfg->{hostcfg_id}}{$stats_now{timestamp}}{total_errors} ) {
              $stats_out{sanbrcdrestapi}{device}{$cfg->{hostcfg_id}}{$stats_now{timestamp}}{total_errors} += $stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{enc_out};
            }
            else {
              $stats_out{sanbrcdrestapi}{device}{$cfg->{hostcfg_id}}{$stats_now{timestamp}}{total_errors} = $stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{enc_out};
            }
          }
          if ( exists $stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{disc_c3} && Xormon::isdigit($stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{disc_c3}) ) {
            if ( exists $stats_out{sanbrcdrestapi}{device}{$cfg->{hostcfg_id}}{$stats_now{timestamp}}{disc_c3} ) {
              $stats_out{sanbrcdrestapi}{device}{$cfg->{hostcfg_id}}{$stats_now{timestamp}}{disc_c3} += $stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{disc_c3};
            }
            else {
              $stats_out{sanbrcdrestapi}{device}{$cfg->{hostcfg_id}}{$stats_now{timestamp}}{disc_c3} = $stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{disc_c3};
            }

            # calculate total_errors per whole switch
            if ( exists $stats_out{sanbrcdrestapi}{device}{$cfg->{hostcfg_id}}{$stats_now{timestamp}}{total_errors} ) {
              $stats_out{sanbrcdrestapi}{device}{$cfg->{hostcfg_id}}{$stats_now{timestamp}}{total_errors} += $stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{disc_c3};
            }
            else {
              $stats_out{sanbrcdrestapi}{device}{$cfg->{hostcfg_id}}{$stats_now{timestamp}}{total_errors} = $stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}}{disc_c3};
            }
          }

        }
      }

      #
      # if fetch task is longer than 2x300, then is necessary to save stats also for the previous 5 minutes samples
      #
      if ( scalar(@add_timestamps) > 0 && exists $stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}} ) {
        foreach my $new_timestamp (@add_timestamps) {
          $stats_out{sanbrcdrestapi}{sanport}{$item_id}{$new_timestamp} = $stats_out{sanbrcdrestapi}{sanport}{$item_id}{$stats_now{timestamp}};
        }
      }

      $ports_count++;
    }
  }

  if ( $ports_count == 0 ) {
    $logger->error( "No port found" . __FILE__ . ":" . __LINE__ );
  }

  #
  # save additional timestamps if the timediff between current a last stats timestam is longer that 10 minutes
  #
  if ( scalar(@add_timestamps) > 0 && exists $stats_out{sanbrcdrestapi}{device}{$cfg->{hostcfg_id}}{$stats_timestamp} ) {
    foreach my $new_timestamp (@add_timestamps) {
      $logger->info("prepare perf for additional timestamp: $new_timestamp ".localtime($new_timestamp));
      $stats_out{sanbrcdrestapi}{device}{$cfg->{hostcfg_id}}{$new_timestamp} = $stats_out{sanbrcdrestapi}{device}{$cfg->{hostcfg_id}}{$stats_timestamp};
    }
  }
  if ( defined $stats_timestamp && $stats_timestamp ne '' ) {
    $logger->info("prepare perf for current stats timestamp: $stats_timestamp ".localtime($stats_timestamp));
  }

  #
  # switch CPU and memory
  #
  if ( exists $data{perf}{'switch'} && exists $data{perf}{'switch'}{'timestamp'} ) {
    my $switch_timestamp = $data{perf}{'switch'}{'timestamp'};

    if ( exists $data{perf}{'switch'}{'cpu-usage'} && Xormon::isdigit($data{perf}{'switch'}{'cpu-usage'}) ) {
      $stats_out{sanbrcdrestapi}{device}{$cfg->{hostcfg_id}}{$switch_timestamp}{cpu_system} = $data{perf}{'switch'}{'cpu-usage'};
    }
    if ( exists $data{perf}{'switch'}{'memory-usage'} && Xormon::isdigit($data{perf}{'switch'}{'memory-usage'}) ) {
      $stats_out{sanbrcdrestapi}{device}{$cfg->{hostcfg_id}}{$switch_timestamp}{memory_used_percent} = $data{perf}{'switch'}{'memory-usage'};
    }
    if ( exists $data{perf}{'switch'}{'total-memory'} && Xormon::isdigit($data{perf}{'switch'}{'total-memory'}) ) {
      $stats_out{sanbrcdrestapi}{device}{$cfg->{hostcfg_id}}{$switch_timestamp}{memory_used} = Xormon::returnBytes($data{perf}{'switch'}{'total-memory'},"KB");
    }
    if ( exists $data{perf}{'switch'}{'flash-usage'} && Xormon::isdigit($data{perf}{'switch'}{'flash-usage'}) ) {
      $stats_out{sanbrcdrestapi}{device}{$cfg->{hostcfg_id}}{$switch_timestamp}{flash_memory_used_percent} = $data{perf}{'switch'}{'flash-usage'};
    }
  }

  #
  # save current stats for further counter calculation
  #
  $device_data->{last_stats} = \%stats_now;

  $logger->info("prepare_perf : END") if $debug;

  return \%stats_out;
}

sub get_perf_data {
  $logger->info("get_perf_data : START") if $debug;

  # ports stats
  my $result = new_get_request("rest/running/brocade-interface/fibrechannel-statistics$vf_id");
  #print Dumper $result;
  if ( defined $result && exists $result->{'Response'}->{'fibrechannel-statistics'} && ref($result->{'Response'}->{'fibrechannel-statistics'}) eq "ARRAY" ) {
    foreach my $var ( @{ $result->{'Response'}->{'fibrechannel-statistics'} } ) {
      if ( exists $var->{'name'} ) {
        $data{perf}{'ports'}{$var->{'name'}} = $var;
      }
    }
  }

  # ports cfg
  $result = new_get_request("rest/running/brocade-interface/fibrechannel$vf_id");
  if ( defined $result && exists $result->{'Response'}->{'fibrechannel'} && ref($result->{'Response'}->{'fibrechannel'}) eq "ARRAY" ) {
    foreach my $var ( @{ $result->{'Response'}->{'fibrechannel'} } ) {
      if ( exists $var->{'name'} ) {
        $data{conf}{'ports'}{$var->{'name'}} = $var;
      }
    }
  }

  # switch stats
  $result = new_get_request("rest/running/brocade-maps/system-resources$vf_id");
  if ( defined $result && exists $result->{'Response'}->{'system-resources'} ) {
    $data{perf}{'switch'}            = $result->{'Response'}->{'system-resources'};
    $data{perf}{'switch'}{timestamp} = time(); # save there current time, bcs these are real-time stats
  }

  # SFP stats
  $result = new_get_request("rest/running/brocade-media/media-rdp$vf_id");
  if ( defined $result && exists $result->{'Response'}->{'media-rdp'} && ref($result->{'Response'}->{'media-rdp'}) eq "ARRAY" ) {
    foreach my $var ( @{ $result->{'Response'}->{'media-rdp'} } ) {
      if ( exists $var->{'name'} && exists $var->{'identifier'} && $var->{'identifier'} eq "SFP" ) {
        my $name = $var->{'name'};
        $name    =~ s/^fc\///;

        if ( exists $data{conf}{'ports'}{$name} ) {
          $data{conf}{'ports'}{$name}{SFP} = $var;
        }
      }
    }
  }

  $logger->info("get_perf_data : END") if $debug;

  return 1;
}

sub send_conf {
  $logger->info("send_conf : START") if $debug;

  my @architecture;
  my %conf;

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

  #
  # device (switch)
  #
  my %device_arch = (
    "item_id"    => $cfg->{'hostcfg_id'},
    "hostcfg_id" => $cfg->{'hostcfg_id'},
    "label"      => $cfg->{'hostalias'},
    "hw_type"    => "sanbrcdrestapi",
    "subsystem"  => "device",
    "parents"    => []
  );
  if ( defined $cfg->{fabric_id}    && $cfg->{fabric_id}    ne '' ) { push(@{ $device_arch{parents} }, $cfg->{fabric_id}); } # Fabric ID for grouping purposes
  if ( defined $cfg->{fabric_label} && $cfg->{fabric_label} ne '' ) { $conf{$cfg->{'hostcfg_id'}}{'fabric_name'} = $cfg->{fabric_label}; }

  push(@architecture, \%device_arch);
  # conf
  if ( exists $data{conf}{'switch'} ) {
    my $switch_conf = $data{conf}{'switch'};
    if ( exists $switch_conf->{'firmware-version'} )           { $conf{$cfg->{'hostcfg_id'}}{'version'}      = $switch_conf->{'firmware-version'}; }
    if ( exists $switch_conf->{'domain-id'} )                  { $conf{$cfg->{'hostcfg_id'}}{'domain_id'}    = $switch_conf->{'domain-id'}; }
    if ( exists $switch_conf->{'ip-address'} )                 { $conf{$cfg->{'hostcfg_id'}}{'ip_address'}   = $switch_conf->{'ip-address'}; }
    if ( exists $switch_conf->{'name'} )                       { $conf{$cfg->{'hostcfg_id'}}{'wwn'}          = Xormon::formatWWN($switch_conf->{'name'}); }
    if ( exists $switch_conf->{'switch-user-friendly-name'} )  { $conf{$cfg->{'hostcfg_id'}}{'name'}         = $switch_conf->{'switch-user-friendly-name'}; }
    if ( exists $switch_conf->{'chassis-user-friendly-name'} ) { $conf{$cfg->{'hostcfg_id'}}{'chassis_name'} = $switch_conf->{'chassis-user-friendly-name'}; }
    if ( exists $switch_conf->{'fibrechannel-switch'} ) {
      if ( exists $switch_conf->{'fibrechannel-switch'}{'model'} ) {
        my $type_line = translate_brcd_type( $switch_conf->{'fibrechannel-switch'}{'model'} );

        if ( defined $type_line && $type_line ne '' ) {
          my ( undef, $speed, $model ) = split( ",", $type_line );
          $conf{$cfg->{'hostcfg_id'}}{'model'} = $model;

          my ( $speed_num , undef ) = split(/\s+/, $speed);
          if ( defined $speed_num && Xormon::isdigit($speed_num) ) {
            $conf{$cfg->{'hostcfg_id'}}{'speed'} = $speed_num * 1000 * 1000 * 1000;
          }
        }
      }
      if ( exists $switch_conf->{'fibrechannel-switch'}{'vf-id'} && $switch_conf->{'fibrechannel-switch'}{'vf-id'} ne '-1' ) {
        $conf{$cfg->{'hostcfg_id'}}{'vf-id'} = $switch_conf->{'fibrechannel-switch'}{'vf-id'};
      }
      if ( exists $switch_conf->{'fibrechannel-switch'}{'up-time'} && Xormon::isdigit($switch_conf->{'fibrechannel-switch'}{'up-time'}) && $switch_conf->{'fibrechannel-switch'}{'up-time'} > 0 ) {
        $conf{$cfg->{'hostcfg_id'}}{'up_time'} = $switch_conf->{'fibrechannel-switch'}{'up-time'};
        $conf{$cfg->{'hostcfg_id'}}{'days_up'} = int( (($switch_conf->{'fibrechannel-switch'}{'up-time'} / 60) / 60) / 24); # from seconds to days
      }
    }
    if ( exists $switch_conf->{'chassis'}{'vendor-serial-number'} && $switch_conf->{'chassis'}{'vendor-serial-number'} ne '' ) {
      $conf{$cfg->{'hostcfg_id'}}{'serial'} = $switch_conf->{'chassis'}{'vendor-serial-number'};
    }
    elsif ( exists $switch_conf->{'chassis'}{'serial-number'} && $switch_conf->{'chassis'}{'serial-number'} ne '' ) {
      $conf{$cfg->{'hostcfg_id'}}{'serial'} = $switch_conf->{'chassis'}{'serial-number'};
    }
  }

  my $total_ports    = 0;
  my $free_ports     = 0;
  my $avail_ports    = 0;
  my $unused_ports   = 0;
  my $licensed_ports = 0;
  my $isl_ports      = "-"; #TODO

  #
  # sanport
  #
  if ( exists $data{conf}{'ports'} ) {
    foreach my $port_name ( sort keys %{ $data{conf}{'ports'} } ) {
      my $port_conf = $data{conf}{'ports'}{$port_name};
      my $port_id   = $port_name; $port_id      =~ s/\//-/g;
      my $item_id   = lc( Xormon::create_hash_key($cfg->{'hostcfg_id'}."sanport".$port_id) );
      #print Dumper $port_conf;
      #'non-dfe-enabled' => 0,
      #'target-driven-zoning-enable' => 0,
      #'operational-status' => 3,
      #'sim-port-enabled' => 0,
      #'credit-recovery-active' => 0,
      #'fec-enabled' => 1,
      #'e-port-credit' => 0,
      #'mirror-port-enabled' => 0,
      #'via-tts-fec-enabled' => 0,
      #'npiv-flogi-logout-enabled' => 0,
      #'enabled-state' => 2,
      #'trunk-port-enabled' => 1,
      #'d-port-enable' => 0,
      #'speed' => 8000000000,
      #'rscn-suppression-enabled' => 0,
      #'fcid' => 65536,
      #'auto-negotiate' => 1,
      #'g-port-locked' => 0,
      #'ex-port-enabled' => 0,
      #'qos-enabled' => 1,
      #'wwn' => '20:00:c4:f5:7c:da:a9:40',
      #'e-port-disable' => 0,
      #'pod-license-status' => bless( do{\(my $o = 1)}, 'JSON::PP::Boolean' ),
      #'neighbor' => {},
      #'user-friendly-name' => 'port0',
      #'encryption-active' => 0,
      #'credit-recovery-enabled' => 1,
      #'vc-link-init' => 0,
      #'persistent-disable' => 0,
      #'default-index' => 0,
      #'los-tov-mode-enabled' => 0,
      #'f-port-buffers' => 0,
      #'isl-ready-mode-enabled' => 0,
      #'physical-state' => 'no_light',
      #'port-autodisable-enabled' => 0,
      #'npiv-pp-limit' => 126,
      #'csctl-mode-enabled' => 0,
      #'npiv-enabled' => 1,
      #'is-enabled-state' => $VAR1->{'pod-license-status'},
      #'fec-active' => 0,
      #'rate-limit-enabled' => 0,
      #'port-type' => 11,
      #'long-distance' => 0,
      #'name' => '0/0',
      #'fault-delay-enabled' => 0,
      #'max-speed' => '16000000000',
      #'fcid-hex' => '0x010000'


      # Architecture
      my %arch = (
        "item_id"    => $item_id,
        "label"      => $port_id,
        "hw_type"    => "sanbrcdrestapi",
        "subsystem"  => "sanport",
        "hostcfg_id" => $cfg->{'hostcfg_id'},
        "parents"    => [$cfg->{'hostcfg_id'}]
      );
      if ( defined $cfg->{fabric_id}    && $cfg->{fabric_id}    ne '' ) { push(@{ $arch{parents} }, $cfg->{fabric_id}); } # Fabric ID for grouping purposes
      if ( defined $cfg->{fabric_label} && $cfg->{fabric_label} ne '' ) { $conf{$item_id}{'fabric_name'} = $cfg->{fabric_label}; }
      # conf
      if ( exists $port_conf->{'wwn'} ) {
        my $port_wwn           = Xormon::formatWWN($port_conf->{'wwn'});
        $conf{$item_id}{'wwn'} = $port_wwn;
        $arch{wwn}             = $port_wwn;
      }
      if ( exists $port_conf->{'user-friendly-name'} ) {
        $conf{$item_id}{'alias'} = $port_conf->{'user-friendly-name'};
        $arch{label}             = "$port_id [$port_conf->{'user-friendly-name'}]";
      }
      # target_wwns host_wwn target_wwn
      if ( exists $port_conf->{'neighbor'} && exists $port_conf->{'neighbor'}{'wwn'} && ref($port_conf->{'neighbor'}{'wwn'}) eq "ARRAY" ) {
        my $idx       = 0;
        my $host_wwns = "";
        foreach ( @{ $port_conf->{'neighbor'}{'wwn'} } ) {
          $idx++;
          my $target_wwn = Xormon::formatWWN($_);
          push(@{ $arch{target_wwns} }, $target_wwn);

          if ( $idx == 1 ) {
            $host_wwns = $target_wwn;
          }
          else {
            $host_wwns .= ", $target_wwn";
          }

          # save data to further usage for hba cfg
          push(@{ $hba_cfg{host_wwns}{$target_wwn} }, { 'item_id' => $item_id, 'port_label' => $arch{label} } );
        }
        if ( $idx > 0 ) { $conf{$item_id}{'host_wwn'} = $host_wwns; }
      }

      push(@architecture, \%arch);

      # compression
      #'compression-active' => 0,
      #'compression-configured' => 0,
      if ( exists $port_conf->{'compression-active'} ) {
        if ( $port_conf->{'compression-active'} eq "1" ) {
          $conf{$item_id}{'compression'} = "enabled";
        }
        else {
          $conf{$item_id}{'compression'} = "disabled";
        }
      }
      # encrypt
      #'encryption-active' => 0,
      if ( exists $port_conf->{'encryption-active'} ) {
        if ( $port_conf->{'encryption-active'} eq "1" ) {
          $conf{$item_id}{'encrypt'} = "enabled";
        }
        else {
          $conf{$item_id}{'encrypt'} = "disabled";
        }
      }
      # license
      if ( exists $port_conf->{'pod-license-status'} ) {
        if ( $port_conf->{'pod-license-status'} eq "1" || $port_conf->{'pod-license-status'} eq "true" ) {
          $conf{$item_id}{'license'} = "yes";
          $licensed_ports++;
        }
        else {
          $conf{$item_id}{'license'} = "no";
        }
      }
      if ( $debug ) {
        if ( exists $port_conf->{'pod-license-status'} ) { $logger->info("$item_id : $port_name : pod-license-status=$port_conf->{'pod-license-status'}"); }
        if ( exists $port_conf->{'pod-license-state'} )  { $logger->info("$item_id : $port_name : pod-license-state=$port_conf->{'pod-license-state'}"); }
      }

      if ( exists $port_conf->{'physical-state'} && exists $port_conf->{'operational-status'} ) {
        #$conf{$item_id}{'physical_status'} = $port_conf->{'physical-state'}; #save statuses every run in health_status sub
        #$conf{$item_id}{'operational_status'} = translate_port_operational_status($port_conf->{'operational-status'}); #save statuses every run in health_status sub

        my $operational_status = translate_port_operational_status($port_conf->{'operational-status'});

        if ( $port_conf->{'physical-state'} eq "no_sigdet" || $port_conf->{'physical-state'} eq "no_module" ) {
          $conf{$item_id}{'working_state'} = "unused";
          $unused_ports++;
        }
        else {
          $conf{$item_id}{'working_state'} = "used";
        }

        if ( $port_conf->{'physical-state'} eq "no_light" && $operational_status eq "Offline" ) {
          $free_ports++;
          $avail_ports++;
        }
        elsif ( $port_conf->{'physical-state'} eq "in_sync" ) {
          $avail_ports++;
        }
        elsif ( $port_conf->{'physical-state'} eq "online" && $operational_status eq "Online" ) {
          $avail_ports++;
        }

      }
      # speed speedBps
      if ( exists $port_conf->{'speed'} && Xormon::isdigit($port_conf->{'speed'}) ) {
        $conf{$item_id}{'speed'}    = $port_conf->{'speed'};     # b/sec
        $conf{$item_id}{'speedBps'} = $port_conf->{'speed'} / 8; # B/sec
      }
      if ( exists $port_conf->{'SFP'}{'serial-number'} ) {
        $conf{$item_id}{'sfp_serial'} = $port_conf->{'SFP'}{'serial-number'};
      }
      # zone_alias
      # target_port
      $total_ports++;
    }
  }

  # switch ports summary
  $conf{$cfg->{'hostcfg_id'}}{'total_ports'}     = $total_ports;
  $conf{$cfg->{'hostcfg_id'}}{'free_ports'}      = $free_ports;
  $conf{$cfg->{'hostcfg_id'}}{'available_ports'} = $avail_ports;
  $conf{$cfg->{'hostcfg_id'}}{'unused_ports'}    = $unused_ports;
  $conf{$cfg->{'hostcfg_id'}}{'licensed_ports'}  = $licensed_ports;
  #$conf{$cfg->{'hostcfg_id'}}{'isl_ports'}       = $isl_ports;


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

  $logger->info("send_conf : END") if $debug;

  return 1;
}

sub zones {
  $logger->info("zones : START") if $debug;

  my %zones;
  my @zones_cfg_data = ();

  my $fabric_name = ( exists $cfg->{fabric_label} && $cfg->{fabric_label} ne '' ) ? $cfg->{fabric_label} : "";

  my $result = new_get_request("rest/running/brocade-zone/defined-configuration$vf_id");
  #print Dumper $result;
  if ( defined $result && exists $result->{'Response'}->{'defined-configuration'} ) {
    my $var = $result->{'Response'}->{'defined-configuration'};

    if ( exists $var->{'alias'} && ref($var->{'alias'}) eq "ARRAY" ) {
      foreach my $zone ( @{ $var->{'alias'} } ) {
        if ( exists $zone->{'alias-name'} && exists $zone->{'member-entry'}{'alias-entry-name'} && ref($zone->{'member-entry'}{'alias-entry-name'}) eq "ARRAY" ) {
          foreach my $wwn ( @{ $zone->{'member-entry'}{'alias-entry-name'} } ) {
            # Build WWN -> alias lookup table from defined configuration.
            # This is later used to enrich effective zone members with alias names.
            $zones{zone}{$wwn} = $zone->{'alias-name'};
          }
        }
      }
    }
  }
  #print Dumper \%zones;

  $result = new_get_request("rest/running/brocade-zone/effective-configuration$vf_id");
  #print Dumper $result;
  if ( defined $result && exists $result->{'Response'}->{'effective-configuration'} ) {
    my $var = $result->{'Response'}->{'effective-configuration'};

    if ( exists $var->{'cfg-name'} && exists $var->{'enabled-zone'} && ref($var->{'enabled-zone'}) eq "ARRAY" ) {
      foreach my $zone ( @{ $var->{'enabled-zone'} } ) {

        # Skip invalid zone records without a name or member-entry block.
        next if !exists $zone->{'zone-name'};
        next if !exists $zone->{'member-entry'};

        # Determine zone type.
        # Peer zones contain 'principal-entry-name', while standard zones do not.
        # This detection is simple and reliable across Brocade REST API variants.
        my $zone_type = exists $zone->{'member-entry'}{'principal-entry-name'} ? "peer" : "standard";

        # Process regular zone members:
        # - standard zone  => member_role = "member"
        # - peer zone      => member_role = "peer"
        if ( exists $zone->{'member-entry'}{'entry-name'} && ref($zone->{'member-entry'}{'entry-name'}) eq "ARRAY" ) {
          foreach my $wwn ( @{ $zone->{'member-entry'}{'entry-name'} } ) {
            my $alias = ( exists $zones{zone}{$wwn} ) ? $zones{zone}{$wwn} : "";

            push(
              @zones_cfg_data,
              {
                "fabric_name"  => $fabric_name,
                "zoneset_name" => $var->{'cfg-name'},
                "zone_name"    => $zone->{'zone-name'},
                "aliasname"    => $alias,
                "wwn"          => Xormon::formatWWN($wwn),
                "zone_type"    => $zone_type,
                "member_role"  => ( $zone_type eq "peer" ? "peer" : "member" ),
              }
            );

            # save data to further usage for hba cfg
            #my $wwn2hba = Xormon::formatWWN($wwn);
            #$hba_cfg{hba}{zones}{$wwn2hba}{fabric_name}  = $fabric_name;
            #$hba_cfg{hba}{zones}{$wwn2hba}{zoneset_name} = $var->{'cfg-name'};
            #$hba_cfg{hba}{zones}{$wwn2hba}{aliasname}    = $alias;
            #$hba_cfg{hba}{zones}{$wwn2hba}{zones}{$zone->{'zone-name'}} = $zone->{'zone-name'};
          }
        }

        # Process peer zone principals.
        # The original code ignored these members, which caused incomplete data
        # for peer zoning because principal members are typically storage ports.
        if ( exists $zone->{'member-entry'}{'principal-entry-name'} && ref($zone->{'member-entry'}{'principal-entry-name'}) eq "ARRAY" ) {
          foreach my $wwn ( @{ $zone->{'member-entry'}{'principal-entry-name'} } ) {
            my $alias = ( exists $zones{zone}{$wwn} ) ? $zones{zone}{$wwn} : "";

            push(
              @zones_cfg_data,
              {
                "fabric_name"  => $fabric_name,
                "zoneset_name" => $var->{'cfg-name'},
                "zone_name"    => $zone->{'zone-name'},
                "aliasname"    => $alias,
                "wwn"          => Xormon::formatWWN($wwn),
                "zone_type"    => "peer",
                "member_role"  => "principal",
              }
            );
          }
        }
      }
    }
  }

  #
  # send data
  #
  my $rc = $xormon->saveConfJSON( { $cfg->{hostcfg_id} => { "zones" => encode_json(\@zones_cfg_data) } }, 1 );
  $logger->info("save zones: $rc");

  $logger->info("zones : END") if $debug;

  return 1;
}

sub hba {
  $logger->info("HBA : START") if $debug;

  my @hba_out = ();

  my $fabric_name = ( exists $cfg->{fabric_label} && $cfg->{fabric_label} ne '' ) ? $cfg->{fabric_label} : "";

  my $result = new_get_request("rest/running/brocade-fdmi/hba$vf_id");
  if ( defined $result && exists $result->{'Response'}->{'hba'} && ref($result->{'Response'}->{'hba'}) eq "ARRAY" ) {
    foreach my $var ( @{ $result->{'Response'}->{'hba'} } ) {
      if ( exists $var->{'hba-id'} ) {
        $hba_cfg{hba}{$var->{'hba-id'} } = $var;
      }
    }
  }

  $result = new_get_request("rest/running/brocade-fdmi/port$vf_id");
  if ( defined $result && exists $result->{'Response'}->{'port'} && ref($result->{'Response'}->{'port'}) eq "ARRAY" ) {
    foreach my $var ( @{ $result->{'Response'}->{'port'} } ) {
      if ( exists $var->{'hba-id'} && exists $var->{'port-id'} ) {
        $hba_cfg{hba}{$var->{'hba-id'} }{ports}{ $var->{'port-id'} } = $var;
      }
    }
  }

  if ( exists $hba_cfg{hba} ) {
    foreach my $hba_id ( sort keys %{ $hba_cfg{hba} } ) {
      my $var = $hba_cfg{hba}{$hba_id};
      #print Dumper $hba_cfg{hba}{$hba_id}

      my $area = "";
      my $port = "";

      #my $domain_id      = ( exists $var->{'domain-id'} )           ? $var->{'domain-id'}           : "";
      my $desc           = ( exists $var->{'model-description'} )   ? $var->{'model-description'}   : "";
      my $model          = ( exists $var->{'model'} )               ? $var->{'model'}               : "";
      my $fw_version     = ( exists $var->{'firmware-version'} )    ? $var->{'firmware-version'}    : "";
      my $driver_version = ( exists $var->{'driver-version'} )      ? $var->{'driver-version'}      : "";
      my $os_version     = ( exists $var->{'os-name-and-version'} ) ? $var->{'os-name-and-version'} : "";

      my $hash_out;
      #$hash_out->{domain_id}      = $domain_id;
      $hash_out->{description}    = $desc;
      $hash_out->{model}          = $model;
      $hash_out->{fw_version}     = $fw_version;
      $hash_out->{driver_version} = $driver_version;
      $hash_out->{os_version}     = $os_version;
      $hash_out->{fabric_name}    = $fabric_name;

      my $san_port_idx = 0;
      if ( exists $var->{ports} ) {
        foreach my $port_id ( sort keys %{ $var->{ports} } ) {
          my $port_var = $var->{ports}{$port_id};

          my $port_speed  = ( exists $port_var->{'current-port-speed'} ) ? $port_var->{'current-port-speed'} : "";
          my $host_name   = ( exists $port_var->{'host-name'} )          ? $port_var->{'host-name'}          : "";
          my $device_name = ( exists $port_var->{'os-device-name'} )     ? $port_var->{'os-device-name'}     : "";
          #$hash_out->{host_port_id}    = $port_id;
          $hash_out->{host_port_speed} = $port_speed;
          $hash_out->{host_name}       = $host_name;
          $hash_out->{device_name}     = $device_name;

          if ( exists $port_var->{'port-name'} && $port_var->{'port-name'} ne '' ) {
            my $target_wwn = Xormon::formatWWN($port_var->{'port-name'});
            $hash_out->{wwn} = $target_wwn;

            if ( exists $hba_cfg{host_wwns}{$target_wwn} ) {
              foreach my $san_port_var ( @{ $hba_cfg{host_wwns}{$target_wwn} } ) {
                $san_port_idx++;

                $hash_out->{san_port_item_id} = $san_port_var->{item_id};
                $hash_out->{san_port_label}   = $san_port_var->{port_label};
                push(@hba_out, $hash_out);
              }
            }
          }

        }
      }

      if ( $san_port_idx == 0 ) {
        # save HBA cfg without ports...
        $hash_out->{san_port_item_id} = "";
        $hash_out->{san_port_label}   = "";
        push(@hba_out, $hash_out);
      }
    }

  }

  #
  # send data
  #
  my $rc = $xormon->saveConfJSON( { $cfg->{hostcfg_id} => { "hba_cfg" => encode_json(\@hba_out) } }, 1 );
  $logger->info("save HBA: $rc");

  $logger->info("HBA : END") if $debug;

  return 1;
}

sub get_conf_data {
  $logger->info("get_conf_data : START") if $debug;

  my $result = new_get_request("rest/running/brocade-fabric/fabric-switch/$vf_id");
  #print Dumper $result;
  if ( defined $result && exists $result->{'Response'}->{'fabric-switch'} && ref($result->{'Response'}->{'fabric-switch'}) eq "ARRAY" ) {
    my $switch_ip = ( exists $cfg->{switchIP} && $cfg->{switchIP} ne '' ) ? $cfg->{switchIP} : $cfg->{'apiHost'};
    foreach my $var ( @{ $result->{'Response'}->{'fabric-switch'} } ) {
      if ( exists $var->{'ip-address'} && $var->{'ip-address'} eq $switch_ip ) {
        $data{conf}{'switch'} = $var;
        last;
      }
    }
  }

  $result = new_get_request("rest/running/brocade-fibrechannel-switch/fibrechannel-switch/$vf_id");
  #print Dumper $result;
  if ( defined $result && exists $result->{'Response'}->{'fibrechannel-switch'} && ref($result->{'Response'}->{'fibrechannel-switch'}) eq "ARRAY" ) {
    foreach my $var ( @{ $result->{'Response'}->{'fibrechannel-switch'} } ) {
      $data{conf}{'switch'}{'fibrechannel-switch'} = $var;
    }
  }

  $result = new_get_request("rest/running/brocade-chassis/chassis");
  if ( defined $result && exists $result->{'Response'}->{'chassis'} ) {
    $data{conf}{'switch'}{'chassis'} = $result->{'Response'}->{'chassis'};
  }

  $logger->info("get_conf_data : END") if $debug;

  return 1;
}

sub test_main_variables {
  unless ( exists $cfg->{'hostcfg_id'} )  { Xormon::error("Cannot continue, 'hostcfg_id' is not configured!")  && return 0; }
  unless ( exists $cfg->{'hostalias'} )   { Xormon::error("Cannot continue, 'hostalias' is not configured!")   && return 0; }
  unless ( exists $cfg->{'apiHost'} )     { Xormon::error("Cannot continue, 'apiHost' is not configured!")     && return 0; }
  #unless ( exists $cfg->{'apiPort'} )     { $logger->error("Cannot continue, 'apiPort' is not configured!")    && return 0; }
  unless ( exists $cfg->{'apiUsername'} ) { Xormon::error("Cannot continue, 'apiUsername' is not configured!") && return 0; }
  unless ( exists $cfg->{'apiPassword'} ) { Xormon::error("Cannot continue, 'apiPassword' is not configured!") && return 0; }
  unless ( exists $cfg->{'proto'} )       { Xormon::error("Cannot continue, 'proto' is not configured!")       && return 0; }

  return 1;
}

sub new_get_request {
  my $namespace = shift;

  my $url     = "$cfg->{'proto'}://$cfg->{'apiHost'}$apiPort/$namespace";
  my $agent   = LWP::UserAgent->new( timeout  => $rest_api_timeout, ssl_opts => { SSL_cipher_list => 'DEFAULT:!DH', verify_hostname => 0, SSL_verify_mode => 0 } );
  my $request = HTTP::Request->new( GET => $url );

  if ( defined $sessionId && $sessionId ne '' ) {
    $request->header( 'Accept' => 'application/yang-data+json', 'Authorization' => $sessionId );
  }
  else {
    $request->header( 'Accept' => 'application/yang-data+json' );
    $request->authorization_basic( $cfg->{'apiUsername'}, $cfg->{'apiPassword'} );
  }

  if ( $debug ) {
    $logger->info("new_get_request: $url : START");
  }

  my $result;

  eval {
    # Set alarm
    my $act_time = localtime();
    local $SIG{ALRM} = sub { die "$act_time: died in SIG ALRM"; };
    alarm($rest_api_timeout);

    $result = $agent->request($request);

    # end of alarm
    alarm(0);
  };
  if ($@) {
    if ( $@ =~ /died in SIG ALRM/ ) {
      $logger->error( "REST API request: $url timed out after $rest_api_timeout seconds : " . __FILE__ . ":" . __LINE__ );

      if ( $connection_test ) {
        push(@rows, "POST url     : $url\n");
        push(@rows, "Request error: $url timed out after $rest_api_timeout seconds\n");
      }

      return undef;
    }
  }

  if ( !$result->is_success ) {
    my $st_line = $result->status_line;
    my $res_con = $result->content;
    $logger->error("GET url      : $url");
    $logger->error("Request error: $st_line");
    $logger->error("Request error: $res_con");

    if ( $connection_test ) {
      push(@rows, "POST url     : $url\n");
      push(@rows, "Request error: $st_line\n");
      push(@rows, "Request error: $res_con\n");
    }

    return undef;
  }

  if ( $debug ) {
    $logger->info("new_get_request: $url : END");
  }

  if ( defined $result ) {
    eval { $result = decode_json( $result->content ); };
    #print Dumper $result;

    return $result;
  }

  return undef;
}

sub new_post_request {
  my $namespace = shift;
  my $body      = shift;

  my $url     = "$cfg->{'proto'}://$cfg->{'apiHost'}$apiPort/$namespace";
  my $agent   = LWP::UserAgent->new( timeout  => $rest_api_timeout, ssl_opts => { SSL_cipher_list => 'DEFAULT:!DH', verify_hostname => 0, SSL_verify_mode => 0 } );
  my $request = HTTP::Request->new( POST => $url );

  if ( defined $sessionId && $sessionId ne '' ) {
    $request->header( 'Accept' => 'application/yang-data+json', 'Authorization' => $sessionId );
  }
  else {
    $request->header( 'Accept' => 'application/yang-data+json' );
    $request->authorization_basic( $cfg->{'apiUsername'}, $cfg->{'apiPassword'} );
  }

  if ( defined $body && $body ne '' ) {
    $request->content( encode_json($body) );
  }

  if ( $debug ) {
    $logger->info("new_post_request: $url : START");
  }

  my $result;

  eval {
    # Set alarm
    my $act_time = localtime();
    local $SIG{ALRM} = sub { die "$act_time: died in SIG ALRM"; };
    alarm($rest_api_timeout);

    $result = $agent->request($request);

    # end of alarm
    alarm(0);
  };
  if ($@) {
    if ( $@ =~ /died in SIG ALRM/ ) {
      $logger->error( "REST API request: $url timed out after $rest_api_timeout seconds : " . __FILE__ . ":" . __LINE__ );

      if ( $connection_test ) {
        push(@rows, "POST url     : $url\n");
        push(@rows, "Request error: $url timed out after $rest_api_timeout seconds\n");
      }

      return undef;
    }
  }

  if ( !$result->is_success ) {
    my $st_line = $result->status_line;
    my $res_con = $result->content;
    $logger->error("POST url     : $url");
    $logger->error("Request error: $st_line");
    $logger->error("Request error: $res_con");
    if ( defined $body ) {
      $logger->error("JSON body    : ".encode_json($body));
    }

    if ( $connection_test ) {
      push(@rows, "POST url     : $url\n");
      push(@rows, "Request error: $st_line\n");
      push(@rows, "Request error: $res_con\n");
      if ( defined $body ) {
        push(@rows, "JSON body    : ".encode_json($body)."\n");
      }
    }

    return undef;
  }

  if ( $debug ) {
    $logger->info("new_post_request: $url : END");
  }

  if ( defined $result ) {
    if ( exists $result->headers->{'authorization'} ) {
      $sessionId = $result->headers->{'authorization'};

      if ( $debug ) {
        $logger->info("Authorization key: $sessionId");
      }
    }

    eval { $result = decode_json( $result->content ); };
    #print Dumper $result;

    return $result;
  }

  return undef;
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

# convert µW to dBm
sub uW_to_dBm {
  my $uW = shift;

  if ( Xormon::isdigit($uW) && $uW > 0 ) {
    return 10 * log($uW / 1000) / log(10);  # log base 10
  }
  else {
    return undef;
  }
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

1;
