package OpsCenter;

use strict;
use warnings;

use Data::Dumper;
use JSON qw(encode_json decode_json);
use Date::Parse;
use FindBin;
use lib "$FindBin::Bin/"; # use lib in this folder
use lib "../../../perl-modules";
use Xormon;
use POSIX ":sys_wait_h";
use LWP::UserAgent;
use File::Copy;
use File::Basename;
use File::Temp qw(tempfile);
use Test;
use XormonLogger;
use VSPGCommon;
my $logger;
my $cfg;
my $xormon;
my $storage_name;
my $st_serial;
my $debug_data;
my $wrkdir;
my $performance_data_store;
my $active_minute;
my $data_directory = "$FindBin::Bin";
my $enviroment        = 1;
my $host_data_collection = 1;
my $connection_test   = 0;
my %connection_test_out = ();
my $service_data_in;
my $service_data_out;
my $bearer_token        = "";
my $cfgmgr_session_token = "";
my $cfgmgr_session_id    = "";
my $oc_device_id         = "";
my $serial_number        = "";
my @agents               = ();
my $st_type              = "vspg";
my %performance_data     = ();
my %configuration_data   = ();
my $oc_port_raid_agent    = 22016;
my $oc_port_portal      = 443;
my $oc_port_cfgmgr      = 23451;
my $oc_port_dv          = 8443;
my $ua = LWP::UserAgent->new(
  timeout  => 300,
  ssl_opts => { SSL_cipher_list => 'DEFAULT:!DH', verify_hostname => 0, SSL_verify_mode => 0 },
);
my $prefix_url   = "";
my $cfgmgr_host  = "";
my %volumes;
my %hg_name_by_id;
my %cache_mpu;    # cache_uid -> MPU name (e.g. "MPU-010")
my %cpu_mpu;      # cpu_uid   -> MPU name (e.g. "MPU-010")
my %cpu_label;    # cpu_uid   -> label (e.g. "MPU-010.MP010-00")
my $dev_timestamp = 0;
my @architecture       = ();
my @health_status      = ();
my @hs_global          = ();
my %snapshots          = ();
my %mirrors            = ();
my @local_mirrors      = ();
my @journals           = ();
my @quorum_disks       = ();
my @remote_path_group  = ();
my @global_hs_message = ();


sub collect {
  $xormon = shift;
  $cfg    = shift;
  my $mode = shift // "analyzer";  # "analyzer" or "detail_view"
  #print Dumper \$cfg;

  unless ( exists $cfg->{'hostcfg_id'} )    { Xormon::error("Cannot continue, 'hostcfg_id' is not configured!") && return "error"; }
  unless ( exists $cfg->{'hostalias'} )     { Xormon::error("Cannot continue, 'hostalias' is not configured!") && return "error"; }
  $logger = XormonLogger->new( 'vspg', $cfg->{hostcfg_id}, $cfg->{hostalias} );
  unless ( exists $cfg->{'opsCenterHost'} )          { $logger->error("Cannot continue, 'opsCenterHost' is not configured!") && return "error"; }
  unless ( exists $cfg->{'opsUsername'} )      { $logger->error("Cannot continue, 'opsUsername' is not configured!") && return "error"; }
  unless ( exists $cfg->{'opsPassword'} )      { $logger->error("Cannot continue, 'opsPassword' is not configured!") && return "error"; }
  unless ( exists $cfg->{'deviceID'} )      { $logger->error("Cannot continue, 'deviceID' is not configured!") && return "error"; }
  $prefix_url  = "v1/objects/storages/$cfg->{'deviceID'}";
  $cfgmgr_host = (defined $cfg->{cfgManagerHost} && $cfg->{cfgManagerHost} ne "") ? $cfg->{cfgManagerHost} : $cfg->{opsCenterHost};

  $storage_name = $cfg->{hostalias};
  $st_serial    = $cfg->{hostcfg_id};

  my $act_timestamp    = time();
  $dev_timestamp       = $act_timestamp - 300;
  $service_data_in     = $xormon->getData();
  if ( exists $service_data_in->{last_conf_timestamp} ) {
    $service_data_out->{last_conf_timestamp} = $service_data_in->{last_conf_timestamp};
  }
  if (defined $cfg->{VSPG_ENVIROMENT} && $cfg->{VSPG_ENVIROMENT} eq "development"){
    $enviroment = 0;
  }
  my $vspg_native_host_exclude_value = VSPGCommon::get_env_variable("vspg_native_hosts_excluded_list", $cfg);
  my $vspg_native_value              = VSPGCommon::get_env_variable("vspg_native_hosts", $cfg);
  if (defined $vspg_native_host_exclude_value && $vspg_native_host_exclude_value =~ m/^$storage_name,|,$storage_name,|,$storage_name$|^$storage_name$/) {
    $host_data_collection = 0;
  }
  if (!defined $vspg_native_host_exclude_value && defined $vspg_native_value && $vspg_native_value eq "0") {
    $host_data_collection = 0;
  }
  data_structure();
  `touch "$debug_data/$storage_name.alias"`; ### for mirroring

  ### device_id is exist
  if (!check_device_id()){
    $xormon->isConnected(0, "Connection failed!");
    $xormon->hasData(-1);
    $logger->error("Device_id $cfg->{'deviceID'} not found") && return "error";
  }
  ### login hcm api
  if (!login_cfgmgr() || !fetch_bearer_token()){
    $xormon->isConnected(0, "Connection failed!");
    $xormon->hasData(-1);
    $logger->info("Task for ".$cfg->{hostalias}." is done. Status: error");
    return "error";
  }
  $xormon->isConnected(1);
  if ($mode ne "detail_view" && !get_performance_statistics()){
    if (Xormon::isdigit($service_data_in->{last_perf_timestamp})){
      if ( ( time() -  $service_data_in->{last_perf_timestamp} ) > 10800 ) {
        $xormon->hasData(0, "last available stats are older than 3 hours: " . localtime($service_data_out->{last_perf_timestamp}));
      }
      else{
        $xormon->hasData(1);
      }
    }
    else{
      $xormon->hasData(0, "no available stats");
    }
    $logger->error("Data collection (performance) failed") && return "error";
  }
# if ($mode eq "detail_view") {  # Detail View disabled
#   set_data_port_dv();
#   set_data_volume_dv();
#   set_data_raid_group_dv();
#   set_data_pool_dv();
#   set_data_cpu_dv();
#   set_data_cache_dv();
#   set_data_device_dv();
# } else {
    set_data_port_analyzer();
    set_data_volume_analyzer();
    set_data_raid_group_analyzer();
    set_data_pool_analyzer();
    if ($host_data_collection) {
      set_data_host_analyzer();
    }
    set_data_host_group_analyzer();
    if (!%{$performance_data{$st_type}{host} // {}}) {
      set_data_host_by_volume();
    }
    set_data_cpu_analyzer();
    set_data_cache_analyzer();
    set_data_device_analyzer();
# }
  set_data_node();
  set_data_tier();
  aggregate_pool_from_volumes();
  aggregate_pool_io_rate_b_from_volumes();
  normalize_timestamps();
  delete_empty_metrics();
  calculate_missing_metrics();
  #print Dumper \$performance_data{$st_type}{"cpu"};
  #my %keep = map { $_ => 1 } qw(port pool volume node host host_group device cpu cache raid_group);
  #delete $performance_data{$st_type}{$_} for grep { !$keep{$_} } keys %{$performance_data{$st_type}};
  my $rc = $xormon->saveJSON2(\%performance_data);
  my $status = get_status($rc, "saveJSON2 (performance)");
  #my $status = "successful";

  ### host_cfg_data
  if (Xormon::isdigit($service_data_out->{last_perf_timestamp})){
    if ( ( time() -  $service_data_out->{last_perf_timestamp} ) > 10800 ) {
      $xormon->hasData(0, "last available stats are older than 3 hours: " . localtime($service_data_out->{last_perf_timestamp}));
    }
    else{
      $xormon->hasData(1);
    }
  }
  else{
    $xormon->hasData(0, "no available stats");
  }
  #return $status;
  #$logger->info("Task performance for ".$cfg->{hostalias}." is done. Status: $status");
  my $save_data = $xormon->saveData(\%{ $service_data_out });
  my $status_save_data = get_status($save_data, "SaveData");
  #### architecture

  #configuration
  if (-f "$debug_data/config-$st_serial.out"){ ### run config cmds per 1 hour (config cmds take several minutes....)
    my $mtime       = ( stat("$debug_data/config-$st_serial.out") )[9];
    if (time() - $mtime < 2400){
      my $save_data = $xormon->saveData(\%{ $service_data_out });
      my $status_save_data = get_status($save_data, "SaveData");
      $logger->info("Task for ".$cfg->{hostalias}." is done. Status: $status");
      return $status;
    }
  }
  if (( ! exists $service_data_in->{last_conf_timestamp} ) || ( ! Xormon::isdigit($service_data_in->{last_conf_timestamp}) ) || ( $act_timestamp - $service_data_in->{last_conf_timestamp} > 3600 ) || ( !-f "$debug_data/config-$st_serial.out" )){
    `touch "$debug_data/config-$st_serial.out"`;
    ### login hcm api
    if (!login_cfgmgr()){
      $xormon->isConnected(0, "Connection failed!");
      $xormon->hasData(-1);
      $logger->info("Task for ".$cfg->{hostalias}." is done. Status: error");
      return "error";
    }
    set_data_port_conf();
    build_hg_name_mapping();
    set_data_volume_conf();
    set_data_pool_conf();
    set_data_synthetic_pool_conf();
    set_data_node_conf();
    set_data_host_conf();
    set_data_host_group_conf();
    set_data_cpu_conf();
    set_data_cache_conf();
    set_data_cpu_type_conf();
    set_data_device_conf();
    set_data_raid_group_conf();
    set_data_tier_conf();
    set_data_snapshot();
    set_data_mirror();
    set_data_local_mirror();
    set_data_journal();
    set_data_quorum_disk();
    set_data_remote_path_group();
    ### health status
    set_data_health_status($cfg);
    ###
    my @types = ("pool", "volume", "port", "node", "host", "cpu", "cache", "cpu_type", "raid_group", "tier", "host_group", "device");
    foreach my $uid (keys %configuration_data){
      my $active = 0;
      foreach my $type (@types){
        if (defined $performance_data{$st_type}{$type}{$uid}){
          $active++;
          last;
        }
        if ($type eq "cpu_type" && defined $configuration_data{$uid}{TYPE} && $configuration_data{$uid}{TYPE} eq $type){
          $active++;
          last;
        }
      }
      if ($active == 0){
        delete $configuration_data{$uid};
      }
    }
    $service_data_out->{last_conf_timestamp} = $act_timestamp;
    my $arch = set_architecture();
    my $status = 1;
    foreach my $status (keys %{$arch}){
      if ($arch->{$status} ne "successful"){
        $status = 0;
        last;
      }
    }
    if ($status){
      $status = "successful";
      my $save_data = $xormon->saveData(\%{ $service_data_out });
      my $status_save_data = get_status($save_data, "saveData");
    }
    $logger->info("Task for ".$cfg->{hostalias}." is done. Status: $status");
    return $status;
  }


  ### logout hcm api
  logout_cfgmgr();
  $logger->info("Task for ".$cfg->{hostalias}." is done. Status: $status");
  return $status;
}


sub get_performance_statistics {
  @agents = get_agents();
  if (!@agents) {
    $logger->error("No agents found");
    return 0;
  }

  my $time_params = "";
  if ($enviroment && Xormon::isdigit($service_data_in->{last_perf_timestamp})) {
    my $act_ts   = time();
    my $last_ts  = $service_data_in->{last_perf_timestamp};
    my $age      = $act_ts - $last_ts;
    if ($age > 300) {
      my $end_ts   = $act_ts - ($act_ts % 300);
      my $start_ts = int((($age > 3600) ? ($act_ts - 3600) : $last_ts) / 300) * 300;
      $time_params = "&startTime=" . POSIX::strftime("%Y-%m-%dT%H:%MZ", gmtime($start_ts))
                   . "&endTime="   . POSIX::strftime("%Y-%m-%dT%H:%MZ", gmtime($end_ts));
      $logger->info("get_performance_statistics: time window $time_params");
    }
  }

  my @metrics = qw(
    RAID_PD RAID_PD_CLPC RAID_PD_ELC RAID_PD_LDC RAID_PD_LSEC RAID_PD_PDX
    RAID_PD_PEFF RAID_PD_PLC RAID_PD_PLF RAID_PD_PLR RAID_PD_PLTC RAID_PD_PLTR
    RAID_PD_PLTS RAID_PD_PTC RAID_PD_RGC RAID_PD_SEFF RAID_PD_UMS RAID_PD_VVC
    RAID_PD_VVF RAID_PD_VVTC RAID_PI RAID_PI_CCMS RAID_PI_CHAC RAID_PI_CHDR
    RAID_PI_CHS RAID_PI_CLMS RAID_PI_CLPS RAID_PI_DKAC RAID_PI_DKDR RAID_PI_ELDS
    RAID_PI_EVGS RAID_PI_HBAS RAID_PI_JNLS RAID_PI_JNLX RAID_PI_LDA RAID_PI_LDE
    RAID_PI_LDS RAID_PI_LDSX RAID_PI_LDTC RAID_PI_LDUR RAID_PI_MPCS RAID_PI_MPTS
    RAID_PI_PLS RAID_PI_PLTI RAID_PI_PRCS RAID_PI_PTS RAID_PI_PTSX RAID_PI_RGS
    RAID_PI_RGSX RAID_PI_SCPS RAID_PI_SCS RAID_PI_VSMS RAID_PI_VVTI
  );

  # These metrics are hourly snapshots — no time window params
  my %snap_metrics = map { $_ => 1 } qw(RAID_PI_LDSX RAID_PI_RGSX);

  my $collected = 0;
  foreach my $metric (@metrics) {
    foreach my $agent (@agents) {
      my $hostname = $agent->{hostName};
      my $instance = $agent->{instanceName};
      next if !defined $hostname || !defined $instance;
      my $file = "Analytics-RAIDAgent-v1-objects-$metric-hostname-$hostname-instance-$instance";
      my $tp   = $snap_metrics{$metric} ? "" : $time_params;
      my $data = cmd_analyzer("Analytics/RAIDAgent/v1/objects/$metric?hostName=$hostname&agentInstanceName=$instance$tp", "GET", $file, 1, "");
      $collected++ if $data ne "";
    }
  }
  if (!$collected) {
    $logger->error("No performance data collected for serial number $serial_number");
    return 0;
  }
  return 1;
}

sub data_structure {
  if (!-d "$data_directory/data"){
    mkdir "$data_directory/data" || $logger->error( "Cannot mkdir $data_directory/data: $!" . __FILE__ . ":" . __LINE__ ) && return 0;
  }
  if (!-d "$data_directory/data/$st_serial"){
    mkdir "$data_directory/data/$st_serial" || $logger->error( "Cannot mkdir $data_directory/data/$st_serial: $!" . __FILE__ . ":" . __LINE__ ) && return 0;
  }
  if (!-d "$data_directory/data/$st_serial/IOSTATS"){
    mkdir "$data_directory/data/$st_serial/IOSTATS" || $logger->error( "Cannot mkdir $data_directory/data/$st_serial/IOSTATS: $!" . __FILE__ . ":" . __LINE__ ) && return 0;
  }
  my $directory = "$data_directory/data/$st_serial/IOSTATS";
  if ( !-d "$directory/configuration" ) {
    mkdir "$directory/configuration" || $logger->error( "Cannot mkdir $directory/configuration: $!" . __FILE__ . ":" . __LINE__ ) && return 0;
  }
  for ( my $i = 0; $i < 60; $i = $i + 5 ) {
    my $min = sprintf("%02d", $i);
    if ( !-d "$directory/$min" ) {
      mkdir "$directory/$min" || $logger->error( "Cannot mkdir $directory/$min: $!" . __FILE__ . ":" . __LINE__ ) && return 0;
    }
  }
  my @entry_time = split( " ", localtime() );
  ( undef, $active_minute, undef ) = split( ":", $entry_time[3] );
  if ( !-d "$directory/$active_minute" ) {
    mkdir "$directory/$active_minute" || $logger->error( "Cannot mkdir $directory/$active_minute: $!" . __FILE__ . ":" . __LINE__ ) && return 0;
  }
  $debug_data          = "$directory/configuration";
  $wrkdir              = "$data_directory/data/$st_serial";
  $performance_data_store = "$directory/$active_minute";
  if (!$enviroment){
    $performance_data_store = "$directory/00";
  }
  #if ($enviroment){
  #  `rm -r $performance_data_store/* 2>/dev/null`;
  #}
}

sub ct_error {
  my ($section, $msg) = @_;
  if ($connection_test && defined $section && $section ne "") {
    push(@{$connection_test_out{$section}}, "$msg\n");
  } else {
    $logger->error($msg);
  }
}

# Fetches Bearer token from Ops Center Portal (port 443)
# Must be called once before cmd_analyzer and cmd_detail_view
sub fetch_bearer_token {
  my $section = shift // "";
  if (!$enviroment && -f "$performance_data_store/bearer_token.json") {
    my $data = eval { Xormon::read_json("$performance_data_store/bearer_token.json") };
    $bearer_token = $data->{access_token} // "";
    return $bearer_token ? 1 : 0;
  }

  my $url  = "https://$cfg->{opsCenterHost}:$oc_port_portal/portal/auth/v1/providers/builtin/token";
  my $body = encode_json({ username => $cfg->{opsUsername}, password => $cfg->{opsPassword} });
  my $req  = HTTP::Request->new(POST => $url);
  $req->header("Content-Type" => "application/json");
  $req->content($body);
  my $res = $ua->request($req);
  if ($res->is_success) {
    my $data = eval { decode_json($res->content) };
    $bearer_token = $data->{access_token} // "";
    if ($bearer_token) {
      eval { Xormon::save_as_json("$performance_data_store/bearer_token.json", $data); };
      if ($@) { $logger->error("Save data to file $performance_data_store/bearer_token.json failed"); }
      $logger->info("Bearer token obtained successfully");
      return 1;
    }
    ct_error($section, "Bearer token not found in response: " . $res->content);
    return 0;
  }
  ct_error($section, "Failed to obtain Bearer token: " . $res->status_line . " - " . $res->content);
  return 0;
}

sub save_csv {
  my ($path, $content) = @_;
  open(my $fh, '>', $path) or do { $logger->error("Save data to file $path failed"); return; };
  print $fh $content;
  close($fh);
}

# Hitachi Ops Center Analyzer / RAID Agent API (port 22016, Bearer token)
# Used for performance metrics collection
sub cmd_analyzer {
  my ($cmd, $type, $file, $execute, $json_body, $section) = @_;
  if (!defined $type    || $type eq "")    { $type    = "GET"; }
  if (!defined $execute || $execute eq "") { $execute = 1; }
  if (!$enviroment) { $execute = 0; }

  my $is_csv = ($cmd =~ /RAID_/) ? 1 : 0;
  $file =~ s/\//-/g;

  if (!$execute && defined $file && $file ne "") {
    my $cached = $is_csv ? "$performance_data_store/$file.csv" : "$performance_data_store/$file.json";
    if (-f $cached) {
      if ($is_csv) {
        open(my $fh, '<', $cached) or do { $logger->error("Read file $cached failed"); return ""; };
        my $content = do { local $/; <$fh> };
        close($fh);
        return $content;
      } else {
        my $data;
        eval { $data = Xormon::read_json("$performance_data_store/$file.json") };
        if ($@) {
          $logger->error("Read file json $performance_data_store/$file.json failed");
          return "";
        }
        return $data;
      }
    }
  }

  my $url = "https://$cfg->{opsCenterHost}:$oc_port_raid_agent/$cmd";
  my $req = HTTP::Request->new($type => $url);
  $req->header("Authorization" => "Bearer $bearer_token");
  $req->header("Content-Type"  => "application/json");
  if (!$is_csv) {
    $req->header("Accept" => "application/json");
  }
  if (defined $json_body && $json_body ne "") {
    my $body = encode_json($json_body);
    $req->content($body);
  }
  my $res = $ua->request($req);
  if ($res->is_success) {
    if ($is_csv) {
      save_csv("$performance_data_store/$file.csv", $res->content) if defined $file && $file ne "";
      return $res->content;
    } else {
      my $data = eval { decode_json($res->content) };
      if (defined $file && $file ne "") {
        eval { Xormon::save_as_json("$performance_data_store/$file.json", $data); };
        if ($@) { $logger->error("Save data to file $performance_data_store/$file.json failed"); }
      }
      return $data;
    }
  }
  ct_error($section, "cmd_analyzer $cmd failed: " . $res->status_line . " - " . $res->content);
  return "";
}

# Opens a session on Configuration Manager (port 23451, Basic auth)
# Returns token + sessionId used for subsequent cmd_cfgmgr calls
sub login_cfgmgr {
  my $section = shift // "";
  if (!$enviroment && -f "$debug_data/sessions.json") {
    my $data = eval { Xormon::read_json("$debug_data/sessions.json") };
    $cfgmgr_session_token = $data->{token}     // "";
    $cfgmgr_session_id    = $data->{sessionId} // "";
    $logger->info("Config Manager session loaded from cache (dev mode)");
    return $cfgmgr_session_token ? 1 : 0;
  }

  my $url = "https://$cfgmgr_host:$oc_port_cfgmgr/ConfigurationManager/v1/objects/storages/$cfg->{deviceID}/sessions";
  my $req = HTTP::Request->new(POST => $url);
  $req->authorization_basic($cfg->{opsUsername}, $cfg->{opsPassword});
  $req->header("Content-Type"   => "application/json");
  $req->header("Content-Length" => "0");
  my $res = $ua->request($req);
  if ($res->is_success) {
    my $data = eval { decode_json($res->content) };
    $cfgmgr_session_token = $data->{token}     // "";
    $cfgmgr_session_id    = $data->{sessionId} // "";
    if ($cfgmgr_session_token && $cfgmgr_session_id) {
      eval { Xormon::save_as_json("$debug_data/sessions.json", $data); };
      if ($@) { $logger->error("Save data to file $debug_data/sessions.json failed"); }
      $logger->info("Config Manager session token obtained for storage $oc_device_id");
      return 1;
    }
    ct_error($section, "Config Manager session token or sessionId not found in response: " . $res->content);
    return 0;
  }
  ct_error($section, "Config Manager login failed: " . $res->status_line . " - " . $res->content);
  return 0;
}

# Terminates the active Configuration Manager session
sub logout_cfgmgr {
  my $url = "https://$cfgmgr_host:$oc_port_cfgmgr/ConfigurationManager/v1/objects/storages/$cfg->{deviceID}/sessions/$cfgmgr_session_id";
  my $req = HTTP::Request->new(DELETE => $url);
  $req->header("Authorization" => "Session $cfgmgr_session_token");
  my $res = $ua->request($req);
  if (!$res->is_success) {
    $logger->error("Config Manager logout failed: " . $res->status_line . " - " . $res->content);
  }
  $cfgmgr_session_token = "";
  $cfgmgr_session_id    = "";
}

# Hitachi Configuration Manager API (port 23451, Session token)
# Used for storage configuration data (ports, ldevs, pools, host-groups...)
sub cmd_cfgmgr {
  my ($cmd, $type, $file, $execute, $json_body, $section) = @_;
  if (!defined $type    || $type eq "")    { $type    = "GET"; }
  if (!defined $execute || $execute eq "") { $execute = 1; }
  if (!$enviroment) { $execute = 0; }

  $file =~ s/\//-/g;
  if (!$execute && defined $file && $file ne "") {
    if (-f "$debug_data/$file.json") {
      my $data;
      eval { $data = Xormon::read_json("$debug_data/$file.json") };
      if ($@) {
        $logger->error("Read file json $debug_data/$file.json failed");
        return "";
      }
      return $data;
    }
    $logger->info("cmd_cfgmgr dev mode: file not found $debug_data/$file.json");
  }
  if ($cmd =~ m/ldev/ && !$enviroment){return "";}
  my $url = "https://$cfgmgr_host:$oc_port_cfgmgr/ConfigurationManager/$cmd";
  my $req = HTTP::Request->new($type => $url);
  if ($cfgmgr_session_token) {
    $req->header("Authorization" => "Session $cfgmgr_session_token");
  } else {
    $req->authorization_basic($cfg->{opsUsername}, $cfg->{opsPassword});
  }
  $req->header("Accept"         => "application/json");
  $req->header("Content-Type"   => "application/json");
  $req->header("Content-Length" => "0");
  if (defined $json_body && $json_body ne "") {
    my $body = encode_json($json_body);
    $req->content($body);
  }
  my $res = $ua->request($req);
  if ($res->is_success) {
    my $data = eval { decode_json($res->content) };
    if (defined $file && $file ne "") {
      eval { Xormon::save_as_json("$debug_data/$file.json", $data); };
      if ($@) { $logger->error("Save data to file $debug_data/$file.json failed"); }
    }
    return $data;
  }
  ct_error($section, "cmd_cfgmgr $cmd failed: " . $res->status_line . " - " . $res->content);
  return "";
}

# Hitachi Ops Center Analyzer Detail View API (port 8443, Bearer token)
# MQL query-based API with async polling (HTTP 206 + requestId)
#sub cmd_detail_view {
#  my ($query, $start_str, $end_str, $file, $execute) = @_;
#  if (!defined $execute || $execute eq "") { $execute = 1; }
#  if (!$enviroment) { $execute = 0; }
#
#  $file =~ s/\//-/g;
#  if (!$execute && defined $file && $file ne "" && -f "$debug_data/$file.json") {
#    my $data;
#    eval { $data = Xormon::read_json("$debug_data/$file.json") };
#    if ($@) {
#      $logger->error("Read file json $debug_data/$file.json failed");
#      return "";
#    }
#    return $data;
#  }
#
#  my $dv_base = "https://$cfg->{opsCenterHost}:$oc_port_dv";
#  my $url     = "$dv_base/dbapi.do?action=query&dataset=defaultDs";
#  my $tz_raw = POSIX::strftime("%z", localtime());
#  (my $utc_offset = $tz_raw) =~ s/^([+-])(\d{2})(\d{2})$/UTC$1$2:$3/;
#  my $body    = encode_json({ query => $query, startTime => $start_str, endTime => $end_str, useRealTime => \1, utcOffset => $utc_offset });
#
#  my $req = HTTP::Request->new(POST => $url);
#  $req->header("Authorization" => "Bearer $bearer_token");
#  $req->header("Content-Type"  => "application/json");
#  $req->header("Accept"        => "application/json");
#  $req->content($body);
#
#  my $res = $ua->request($req);
#
#  if ($res->code == 200) {
#    my $data = eval { decode_json($res->content) };
#    if (defined $file && $file ne "") {
#      eval { Xormon::save_as_json("$debug_data/$file.json", $data); };
#      if ($@) { $logger->error("Save data to file $debug_data/$file.json failed"); }
#    }
#    return $data;
#  }
#
#  if ($res->code == 206) {
#    my $request_id = $res->header("x-requestId") // "";
#    if (!$request_id) {
#      my $body_data = eval { decode_json($res->content) };
#      $request_id = $body_data->{requestId} // "";
#    }
#    if (!$request_id) {
#      $logger->error("cmd_detail_view: no requestId in 206 response for query: $query");
#      return "";
#    }
#
#    $logger->info("cmd_detail_view async requestId=$request_id, polling...");
#    my $poll_url = "$dv_base/dbapi.do?action=getStatus&dataset=defaultDs&requestId=$request_id";
#    for my $attempt (1..20) {
#      sleep(3);
#      my $poll_req = HTTP::Request->new(GET => $poll_url);
#      $poll_req->header("Authorization" => "Bearer $bearer_token");
#      $poll_req->header("Accept"        => "application/json");
#      my $poll_res = $ua->request($poll_req);
#      if ($poll_res->is_success) {
#        my $data = eval { decode_json($poll_res->content) };
#        if ($data && $data->{status} && $data->{status}{completed}) {
#          $logger->info("cmd_detail_view $query done after $attempt polls");
#          if (defined $file && $file ne "") {
#            eval { Xormon::save_as_json("$debug_data/$file.json", $data); };
#            if ($@) { $logger->error("Save data to file $debug_data/$file.json failed"); }
#          }
#          return $data;
#        }
#        $logger->info("cmd_detail_view attempt $attempt – processed=" .
#          ($data->{status}{processed} // "?") . "/" . ($data->{status}{total} // "?"));
#      } else {
#        $logger->error("cmd_detail_view poll failed: " . $poll_res->status_line);
#      }
#    }
#    $logger->error("cmd_detail_view timeout waiting for requestId=$request_id");
#    return "";
#  }
#
#  $logger->error("cmd_detail_view $query failed: " . $res->status_line . " - " . $res->content);
#  return "";
#}
#
## Returns the representative value from a Detail View timeseries metric entry.
## For 60s intervals: arithmetic mean of the last 5 values (~5 min window).
## For any other interval: the last single value.
sub dv_last_value {
  my $metric = shift;
  return undef if !defined $metric || ref($metric) ne "ARRAY" || !@$metric;
  my $ts = $metric->[0];
  return undef if !defined $ts->{data} || ref($ts->{data}) ne "ARRAY" || !@{$ts->{data}};
  my @data     = @{$ts->{data}};
  my $interval = $ts->{interval} // 0;
  if ($interval == 60) {
    my $n    = @data < 5 ? scalar @data : 5;
    my @last = @data[ -$n .. -1 ];
    my $sum  = 0;
    $sum += $_ for @last;
    return $sum / $n;
  }
  return $data[-1];
}

# Returns the Unix timestamp of the last data point in a DV timeseries metric entry.
sub dv_last_timestamp {
  my $metric = shift;
  return undef if !defined $metric || ref($metric) ne "ARRAY" || !@$metric;
  my $ts = $metric->[0];
  return undef if !defined $ts->{start} || !defined $ts->{interval} || !defined $ts->{data};
  my ($yr, $mo, $dy, $hr, $mn, $sc) = $ts->{start} =~ /^(\d{4})(\d{2})(\d{2})_(\d{2})(\d{2})(\d{2})$/;
  return undef if !defined $yr;
  my $base = POSIX::mktime($sc, $mn, $hr, $dy, $mo - 1, $yr - 1900);
  return $base + ($#{$ts->{data}}) * $ts->{interval};
}

sub check_device_id {
  my $data = cmd_cfgmgr("v1/objects/storages", "GET", "storages", 1, "");
  if ($data ne "" && defined $data->{data} && ref($data->{data}) eq "ARRAY") {
    foreach my $element (@{$data->{data}}) {
      my $device_id = $element->{storageDeviceId};
      if (defined $device_id && $device_id eq $cfg->{deviceID}) {
        $oc_device_id  = $device_id;
        $serial_number = $element->{serialNumber} // "";
        if (!$serial_number) {
          $logger->error("Serial number not found for device $oc_device_id");
          return 0;
        }
        return 1;
      }
    }
  }
  return 0;
}


sub get_agents {
  my $data = cmd_analyzer("Analytics/RAIDAgent/v1/objects/Agents?agentType=RAID", "GET", "agents_raid", 1, "");
  if ($data eq "" || !defined $data->{items} || ref($data->{items}) ne "ARRAY") {
    $logger->error("Failed to get agents or empty response");
    return ();
  }
  my @agents = grep { defined $_->{storageSerialNumber} && $_->{storageSerialNumber} eq $serial_number } @{$data->{items}};
  if (!@agents) {
    $logger->error("No agents found for serial number $serial_number");
    return ();
  }
  $logger->info("Found " . scalar(@agents) . " agent(s) for serial number $serial_number");
  return @agents;
}

sub parse_csv {
  my ($file) = @_;
  open(my $fh, '<', $file) or do {
    $logger->error("Cannot open $file: $!");
    return undef;
  };
  my $header_line = <$fh>;
  <$fh>;  # skip data types row
  chomp $header_line;
  $header_line =~ s/\r//g;
  my @headers = split(',', $header_line);

  my @rows;
  while (my $line = <$fh>) {
    chomp $line;
    $line =~ s/\r//g;
    my @vals = split(',', $line);
    my %row;
    for my $i (0..$#headers) {
      my $val = $vals[$i] // "";
      $val =~ s/^"(.*)"$/$1/;
      $row{$headers[$i]} = $val;
    }
    push @rows, \%row;
  }
  close($fh);
  return \@rows;
}

sub set_data_port_analyzer {
  my $metric = "RAID_PI_PTSX";
  my $section = "port";
  foreach my $agent (@agents) {
    my $hostname = $agent->{hostName};
    my $instance = $agent->{instanceName};
    next if !defined $hostname || !defined $instance;
    my $file = "$performance_data_store/Analytics-RAIDAgent-v1-objects-$metric-hostname-$hostname-instance-$instance.csv";
    next if !-f $file;
    my $rows = parse_csv($file);
    next if !defined $rows;
    $logger->info("set_data_port_analyzer: metric=$metric instance=$instance INTERVAL=" . (@$rows ? ($rows->[0]{INTERVAL} // "?") : "no_data") . "s");
    foreach my $row (@$rows) {
      my $header = $row->{PORT_NAME};
      next if !defined $header || $header !~ m/^CL[0-9A-Z]-[A-Z]/;
      next if !defined $row->{DATETIME};
      my $timestamp = str2time($row->{DATETIME}, "UTC");
      next if !Xormon::isdigit($timestamp);
      my $uid = Xormon::create_hash_key($st_serial . $section . $header);
      if (Xormon::isdigit($row->{AVG_IO_RATE})){
        $performance_data{$st_type}{$section}{$uid}{$timestamp}{io_rate} = sprintf("%.0f", $row->{AVG_IO_RATE});
      }
      if (Xormon::isdigit($row->{AVG_XFER_RATE})){
        $performance_data{$st_type}{$section}{$uid}{$timestamp}{data_rate} = sprintf("%.0f", $row->{AVG_XFER_RATE} * 1000);
      }
      if (Xormon::isdigit($row->{AVG_RESPONSE_RATE})){
        $performance_data{$st_type}{$section}{$uid}{$timestamp}{resp_t} = sprintf("%.3f", $row->{AVG_RESPONSE_RATE} / 1000);
      }
      if (Xormon::isdigit($row->{INITIATOR_AVG_IO_RATE})){
        $performance_data{$st_type}{$section}{$uid}{$timestamp}{initiator_io_rate} = sprintf("%.0f", $row->{INITIATOR_AVG_IO_RATE});
      }
      if (Xormon::isdigit($row->{INITIATOR_AVG_XFER_RATE})){
        $performance_data{$st_type}{$section}{$uid}{$timestamp}{initiator_data_rate} = sprintf("%.0f", $row->{INITIATOR_AVG_XFER_RATE} * 1000);
      }
      if (Xormon::isdigit($row->{INITIATOR_AVG_RESPONSE_RATE})){
        $performance_data{$st_type}{$section}{$uid}{$timestamp}{initiator_resp_t} = sprintf("%.3f", $row->{INITIATOR_AVG_RESPONSE_RATE} / 1000);
      }
    }
  }
  #print Dumper \%performance_data;
}

#sub set_data_port_dv {
#  my $section = "port";
#
#  my $now      = time();
#  my $end_ts   = $now - ($now % 300);
#  my $start_ts = $end_ts - 1800;
#  my $start_str = POSIX::strftime("%Y%m%d_%H%M%S", localtime($start_ts));
#  my $end_str   = POSIX::strftime("%Y%m%d_%H%M%S", localtime($end_ts));
#
#  my $sf    = $serial_number ? "*raidStorage[=name rx $serial_number]/" : "";
#  my $query = "${sf}raidPort[\@totalIOPS rx b .*][\@transferRate rx b .*][\@responseTime rx b .*]"
#            . "[\@initiatorTotalIOPS rx b .*][\@initiatorTransferRate rx b .*][\@initiatorResponseTime rx b .*]";
#
#  my $data = cmd_detail_view($query, $start_str, $end_str, "DV-raidPort-$serial_number", 1);
#  return if !defined $data || $data eq "" || ref($data->{result}) ne "ARRAY";
#
#  my %METRIC_MAP = (
#    totalIOPS             => { key => "io_rate",             conv => sub { sprintf("%.0f",  $_[0])        } },
#    transferRate          => { key => "data_rate",           conv => sub { sprintf("%.0f",  $_[0] * 1000) } },
#    responseTime          => { key => "resp_t",              conv => sub { sprintf("%.3f",  $_[0]) } },
#    initiatorTotalIOPS    => { key => "initiator_io_rate",   conv => sub { sprintf("%.0f",  $_[0])        } },
#    initiatorTransferRate => { key => "initiator_data_rate", conv => sub { sprintf("%.0f",  $_[0] * 1) } },
#    initiatorResponseTime => { key => "initiator_resp_t",    conv => sub { sprintf("%.3f",  $_[0]) } },
#  );
#
#  foreach my $entry (@{$data->{result}}) {
#    my $sig = $entry->{signature} // next;
#    # "raidPort#414716-CL4-A"
#    my (undef, $rest) = split('#', $sig, 2);
#    next if !defined $rest;
#    my (undef, $port_name) = split('-', $rest, 2);
#    next if !defined $port_name || $port_name !~ m/^CL[0-9A-Z]-[A-Z]/;
#
#    my $timestamp = dv_last_timestamp($entry->{totalIOPS});
#    next if !defined $timestamp;
#    if (!$enviroment) { $timestamp = $dev_timestamp; }
#    my $uid = Xormon::create_hash_key($st_serial . $section . $port_name);
#    foreach my $dv_key (keys %METRIC_MAP) {
#      my $val = dv_last_value($entry->{$dv_key});
#      next if !Xormon::isdigit($val);
#      my $m = $METRIC_MAP{$dv_key};
#      $performance_data{$st_type}{$section}{$uid}{$timestamp}{ $m->{key} } = $m->{conv}->($val);
#    }
#  }
#  $logger->info("set_data_port_dv: loaded " . scalar(@{$data->{result}}) . " port(s) from Detail View");
#}
#
#sub set_data_volume_dv {
#  my $section = "volume";
#
#  my $now      = time();
#  my $end_ts   = $now - ($now % 300);
#  my $start_ts = $end_ts - 1800;
#  my $start_str = POSIX::strftime("%Y%m%d_%H%M%S", localtime($start_ts));
#  my $end_str   = POSIX::strftime("%Y%m%d_%H%M%S", localtime($end_ts));
#
#  my $sf    = $serial_number ? "*raidStorage[=name rx $serial_number]/" : "";
#  my $query = "${sf}raidLdev[\@totalIOPS rx b .*][\@readIOPS rx b .*][\@writeIOPS rx b .*]"
#            . "[\@transferRate rx b .*][\@readTransRate rx b .*][\@writeTransRate rx b .*]"
#            . "[\@backTrans rx b .*][\@responseTime rx b .*][\@readResponseTime rx b .*]"
#            . "[\@writeResponseTime rx b .*][\@readHit rx b .*][\@utilization rx b .*]";
#
#  my $data = cmd_detail_view($query, $start_str, $end_str, "DV-raidLdev-$serial_number", 1);
#  return if !defined $data || $data eq "" || ref($data->{result}) ne "ARRAY";
#
#  my %METRIC_MAP = (
#    totalIOPS         => { key => "io_rate",     conv => sub { sprintf("%.0f",  $_[0])        } },
#    readIOPS          => { key => "read_io",     conv => sub { sprintf("%.0f",  $_[0])        } },
#    writeIOPS         => { key => "write_io",    conv => sub { sprintf("%.0f",  $_[0])        } },
#    transferRate      => { key => "data_rate",   conv => sub { sprintf("%.0f",  $_[0] * 1000) } },
#    readTransRate     => { key => "read",        conv => sub { sprintf("%.0f",  $_[0] * 1000) } },
#    writeTransRate    => { key => "write",       conv => sub { sprintf("%.0f",  $_[0] * 1000) } },
#    backTrans         => { key => "data_rate_b", conv => sub { sprintf("%.0f",  $_[0] * 1000) } },
#    responseTime      => { key => "resp_t",      conv => sub { sprintf("%.3f",  $_[0]) } },
#    readResponseTime  => { key => "resp_t_r",    conv => sub { sprintf("%.3f",  $_[0]) } },
#    writeResponseTime => { key => "resp_t_w",    conv => sub { sprintf("%.3f",  $_[0]) } },
#    readHit           => { key => "r_cache_hit", conv => sub { sprintf("%.2f",  $_[0])        } },
#    #utilization       => { key => "busy_rate",   conv => sub { sprintf("%.2f",  $_[0])        } },
#  );
#
#  foreach my $entry (@{$data->{result}}) {
#    my $sig = $entry->{signature} // next;
#    # "raidLdev#414716-00^03^05"
#    my (undef, $rest) = split('#', $sig, 2);
#    next if !defined $rest;
#    my (undef, $ldev_id) = split('-', $rest, 2);
#    next if !defined $ldev_id;
#    $ldev_id =~ s/\^/:/g;  # "00^03^05" → "00:03:05"
#
#    my $timestamp = dv_last_timestamp($entry->{totalIOPS});
#    next if !defined $timestamp;
#    if (!$enviroment) { $timestamp = $dev_timestamp; }
#    my $uid = Xormon::create_hash_key($st_serial . $section . $ldev_id);
#    $volumes{$uid}{ldev_id} //= $ldev_id;
#    foreach my $dv_key (keys %METRIC_MAP) {
#      my $val = dv_last_value($entry->{$dv_key});
#      next if !Xormon::isdigit($val);
#      my $m = $METRIC_MAP{$dv_key};
#      $performance_data{$st_type}{$section}{$uid}{$timestamp}{ $m->{key} } = $m->{conv}->($val);
#    }
#  }
#  $logger->info("set_data_volume_dv: loaded " . scalar(@{$data->{result}}) . " volume(s) from Detail View");
#  apply_volume_capacity($performance_data{$st_type}{$section});
#}
#
sub apply_volume_capacity {
  my $section_ref = shift;  # hashref keyed by uid (e.g. $performance_data{$st_type}{volume} or $performance_data{$st_type}{volume})
  my $section     = "volume";

  my $data = cmd_cfgmgr("$prefix_url/ldevs?count=16384&ldevOption=defined", "GET", "ldevs", 0, "");
  return if $data eq "" || !defined $data->{data} || ref($data->{data}) ne "ARRAY";

  foreach my $volume (@{$data->{data}}) {
    my $type = $volume->{emulationType};
    next if defined $type && $type eq "NOT DEFINED";
    my $id = $volume->{ldevId};
    next if !defined $id;

    my $hex = sprintf("%06X", $id);
    my @c   = split("", $hex);
    $id     = "$c[0]$c[1]:$c[2]$c[3]:$c[4]$c[5]";

    my $uid = Xormon::create_hash_key($st_serial . $section . $id);
    next if !defined $section_ref->{$uid};
    $volumes{$uid}{ldev_id} //= $id;

    my $pool_id = $volume->{poolId} // "-1";
    $pool_id = "-1" if $pool_id eq "";

    my $capacity = $volume->{blockCapacity};
    $capacity = Xormon::isdigit($capacity) ? $capacity * 512 : "";

    my $used_capacity = $volume->{numOfUsedBlock};
    $used_capacity = Xormon::isdigit($used_capacity) ? $used_capacity * 512 : "";

    my $ports = $volume->{ports};
    if (defined $ports && ref($ports) eq "ARRAY") {
      foreach my $hg (@$ports) {
        my $port_id = $hg->{portId};
        my $hg_num  = $hg->{hostGroupNumber};
        next unless defined $port_id && defined $hg_num;
        my $name = $hg_name_by_id{"$port_id,$hg_num"} // $hg->{hostGroupName};
        if (defined $name && $name ne ""){
          push(@{$volumes{$uid}{host_group}},$name);
        }
      }
    }
    $volumes{$uid}{pool} = $pool_id;

    foreach my $ts (keys %{$section_ref->{$uid}}) {
      $section_ref->{$uid}{$ts}{capacity_total} = $capacity;
      $section_ref->{$uid}{$ts}{capacity_used}  = $used_capacity;
      if (Xormon::isdigit($used_capacity) && Xormon::isdigit($capacity)) {
        my $free = $capacity - $used_capacity;
        if ($free < 0) { $free = 0; $section_ref->{$uid}{$ts}{capacity_used} = $capacity; }
        $section_ref->{$uid}{$ts}{capacity_free} = $free;
      }
    }
  }
  foreach my $uid (keys %$section_ref) {
    $volumes{$uid}{pool} //= -1;
  }
}

sub set_data_volume_analyzer {
  my $section      = "volume";
  my $metric_lds   = "RAID_PI_LDS";
  my $metric_ldsx  = "RAID_PI_LDSX";

  foreach my $agent (@agents) {
    my $hostname = $agent->{hostName};
    my $instance = $agent->{instanceName};
    next if !defined $hostname || !defined $instance;

    my $file_lds = "$performance_data_store/Analytics-RAIDAgent-v1-objects-$metric_lds-hostname-$hostname-instance-$instance.csv";
    if (-f $file_lds) {
      my $rows = parse_csv($file_lds);
      if (defined $rows) {
        $logger->info("set_data_volume_analyzer: metric=$metric_lds instance=$instance INTERVAL=" . (@$rows ? ($rows->[0]{INTERVAL} // "?") : "no_data") . "s");
        foreach my $row (@$rows) {
          my $header = $row->{LDEV_NUMBER};
          #print "$header\n";
          next if !defined $header || $header eq "";
          next if !defined $row->{DATETIME};
          my $timestamp = str2time($row->{DATETIME}, "UTC");
          next if !Xormon::isdigit($timestamp);
          my $uid = Xormon::create_hash_key($st_serial . $section . $header);
          $volumes{$uid}{ldev_id} //= $header;
          if (Xormon::isdigit($row->{READ_IO_RATE})) {
            $performance_data{$st_type}{$section}{$uid}{$timestamp}{read_io} = int($row->{READ_IO_RATE} + 0.5);
          }
          if (Xormon::isdigit($row->{WRITE_IO_RATE})) {
            $performance_data{$st_type}{$section}{$uid}{$timestamp}{write_io} = int($row->{WRITE_IO_RATE} + 0.5);
          }
          if (Xormon::isdigit($row->{READ_XFER_RATE})) {
            $performance_data{$st_type}{$section}{$uid}{$timestamp}{read} = int($row->{READ_XFER_RATE} * 1_000_000 + 0.5);
          }
          if (Xormon::isdigit($row->{WRITE_XFER_RATE})) {
            $performance_data{$st_type}{$section}{$uid}{$timestamp}{write} = int($row->{WRITE_XFER_RATE} * 1_000_000 + 0.5);
          }
          if (Xormon::isdigit($row->{READ_RESPONSE_RATE})) {
            $performance_data{$st_type}{$section}{$uid}{$timestamp}{resp_t_r} = sprintf("%.3f", $row->{READ_RESPONSE_RATE} / 1000);
          }
          if (Xormon::isdigit($row->{WRITE_RESPONSE_RATE})) {
            $performance_data{$st_type}{$section}{$uid}{$timestamp}{resp_t_w} = sprintf("%.3f", $row->{WRITE_RESPONSE_RATE} / 1000);
          }
          if (Xormon::isdigit($row->{TOTAL_RESPONSE_RATE})) {
            $performance_data{$st_type}{$section}{$uid}{$timestamp}{resp_t} = sprintf("%.3f", $row->{TOTAL_RESPONSE_RATE} / 1000);
          }
          if (Xormon::isdigit($row->{READ_HIT_RATE})) {
            $performance_data{$st_type}{$section}{$uid}{$timestamp}{r_cache_hit} = sprintf("%.2f", $row->{READ_HIT_RATE});
          }
          if (Xormon::isdigit($row->{WRITE_HIT_RATE})) {
            $performance_data{$st_type}{$section}{$uid}{$timestamp}{w_cache_hit} = sprintf("%.2f", $row->{WRITE_HIT_RATE});
          }
          my $read_io  = $performance_data{$st_type}{$section}{$uid}{$timestamp}{read_io}  // 0;
          my $write_io = $performance_data{$st_type}{$section}{$uid}{$timestamp}{write_io} // 0;
          if (Xormon::isdigit($read_io) || Xormon::isdigit($write_io)) {
            $performance_data{$st_type}{$section}{$uid}{$timestamp}{io_rate} = $read_io + $write_io;
          }
          my $read  = $performance_data{$st_type}{$section}{$uid}{$timestamp}{read}  // 0;
          my $write = $performance_data{$st_type}{$section}{$uid}{$timestamp}{write} // 0;
          if (Xormon::isdigit($read) || Xormon::isdigit($write)) {
            $performance_data{$st_type}{$section}{$uid}{$timestamp}{data_rate} = $read + $write;
          }
        }
      }
    }
    my $file_ldsx = "$performance_data_store/Analytics-RAIDAgent-v1-objects-$metric_ldsx-hostname-$hostname-instance-$instance.csv";
    if (-f $file_ldsx) {
      my $rows = parse_csv($file_ldsx);
      if (defined $rows) {
        $logger->info("set_data_volume_analyzer: metric=$metric_ldsx instance=$instance INTERVAL=" . (@$rows ? ($rows->[0]{INTERVAL} // "?") : "no_data") . "s");
        foreach my $row (@$rows) {
          my $header = $row->{LDEV_NUMBER};
          next if !defined $header || $header eq "";
          my $uid = Xormon::create_hash_key($st_serial . $section . $header);
          next if !exists $performance_data{$st_type}{$section}{$uid};
          next if !Xormon::isdigit($row->{BACK_IO_RATE});
          my $io_rate_b = int($row->{BACK_IO_RATE} + 0.5);
          # Apply hourly io_rate_b to all existing LDS timestamps for this volume
          foreach my $timestamp (keys %{$performance_data{$st_type}{$section}{$uid}}) {
            $performance_data{$st_type}{$section}{$uid}{$timestamp}{io_rate_b} = $io_rate_b;
          }
        }
      }
    }
  }
  apply_volume_capacity($performance_data{$st_type}{$section});
  #print Dumper \$performance_data{$st_type}{$section}{"b4ed3cdaba"};
}

sub apply_raid_group_capacity {
  my $section_ref = shift;  # hashref keyed by uid (e.g. $performance_data{$st_type}{raid_group} or $performance_data{$st_type}{raid_group})
  my $section     = "raid_group";

  my $data = cmd_cfgmgr("$prefix_url/parity-groups", "GET", "parity_groups", 0, "");
  return if $data eq "" || !defined $data->{data} || ref($data->{data}) ne "ARRAY";

  foreach my $rg (@{$data->{data}}) {
    my $id = $rg->{parityGroupId};
    next if !defined $id || $id eq "";
    my $uid = Xormon::create_hash_key($st_serial . $section . $id);
    next if !defined $section_ref->{$uid};

    my $capacity = $rg->{totalCapacity};
    $capacity = Xormon::isdigit($capacity) ? VSPGCommon::round($capacity * 1024 * 1024 * 1024) : "";

    my $free_capacity = $rg->{availableVolumeCapacity};
    my $used_capacity = "";
    if (Xormon::isdigit($free_capacity)) {
      $free_capacity = VSPGCommon::round($free_capacity * 1024 * 1024 * 1024);
      $used_capacity = VSPGCommon::round($capacity - $free_capacity) if Xormon::isdigit($capacity);
    } else {
      $free_capacity = "";
    }

    my $drive_type_name = $rg->{driveTypeName};
    my $raid_type       = $rg->{raidType};
    my $count_disk;
    if (defined $raid_type) {
      ($count_disk, undef) = split(m/\+/, $raid_type);
      $count_disk =~ s/D//g;
    }

    foreach my $ts (keys %{$section_ref->{$uid}}) {
      $section_ref->{$uid}{$ts}{capacity_total} = $capacity;
      $section_ref->{$uid}{$ts}{capacity_used}  = $used_capacity;
      $section_ref->{$uid}{$ts}{capacity_free}  = $free_capacity;
      $section_ref->{$uid}{$ts}{type}           = $drive_type_name if defined $drive_type_name;
      $section_ref->{$uid}{$ts}{count_disk}     = $count_disk if Xormon::isdigit($count_disk);
    }
  }
}

sub set_data_raid_group_analyzer {
  my $metric  = "RAID_PI_RGS";
  my $metricx = "RAID_PI_RGSX";
  my $section = "raid_group";
  foreach my $agent (@agents) {
    my $hostname = $agent->{hostName};
    my $instance = $agent->{instanceName};
    next if !defined $hostname || !defined $instance;

    my $file = "$performance_data_store/Analytics-RAIDAgent-v1-objects-$metric-hostname-$hostname-instance-$instance.csv";
    next if !-f $file;
    my $rows = parse_csv($file);
    next if !defined $rows || !@$rows;
    $logger->info("set_data_raid_group_analyzer: metric=$metric instance=$instance INTERVAL=" . (@$rows ? ($rows->[0]{INTERVAL} // "?") : "no_data") . "s");
    foreach my $row (@$rows) {
      my $header = $row->{RAID_GROUP_NUMBER};
      next if !defined $header || $header eq "";
      next if !defined $row->{DATETIME};
      my $timestamp = str2time($row->{DATETIME}, "UTC");
      next if !Xormon::isdigit($timestamp);
      my $uid = Xormon::create_hash_key($st_serial . $section . $header);
      if (Xormon::isdigit($row->{READ_IO_RATE})) {
        $performance_data{$st_type}{$section}{$uid}{$timestamp}{read_io} = sprintf("%.0f", $row->{READ_IO_RATE});
      }
      if (Xormon::isdigit($row->{WRITE_IO_RATE})) {
        $performance_data{$st_type}{$section}{$uid}{$timestamp}{write_io} = sprintf("%.0f", $row->{WRITE_IO_RATE});
      }
      if (Xormon::isdigit($row->{READ_XFER_RATE})) {
        $performance_data{$st_type}{$section}{$uid}{$timestamp}{read} = sprintf("%.0f", $row->{READ_XFER_RATE} * 1_000_000);
      }
      if (Xormon::isdigit($row->{WRITE_XFER_RATE})) {
        $performance_data{$st_type}{$section}{$uid}{$timestamp}{write} = sprintf("%.0f", $row->{WRITE_XFER_RATE} * 1_000_000);
      }
      if (Xormon::isdigit($row->{READ_AVG_RESPONSE})) {
        $performance_data{$st_type}{$section}{$uid}{$timestamp}{resp_t_r} = sprintf("%.3f", $row->{READ_AVG_RESPONSE} / 1000);
      }
      if (Xormon::isdigit($row->{WRITE_AVG_RESPONSE})) {
        $performance_data{$st_type}{$section}{$uid}{$timestamp}{resp_t_w} = sprintf("%.3f", $row->{WRITE_AVG_RESPONSE} / 1000);
      }
      if (Xormon::isdigit($row->{TOTAL_RESPONSE_RATE})) {
        $performance_data{$st_type}{$section}{$uid}{$timestamp}{resp_t} = sprintf("%.3f", $row->{TOTAL_RESPONSE_RATE} / 1000);
      }
      my $read_io  = $performance_data{$st_type}{$section}{$uid}{$timestamp}{read_io}  // 0;
      my $write_io = $performance_data{$st_type}{$section}{$uid}{$timestamp}{write_io} // 0;
      if (Xormon::isdigit($read_io) || Xormon::isdigit($write_io)) {
        $performance_data{$st_type}{$section}{$uid}{$timestamp}{io_rate} = $read_io + $write_io;
      }
      my $read  = $performance_data{$st_type}{$section}{$uid}{$timestamp}{read}  // 0;
      my $write = $performance_data{$st_type}{$section}{$uid}{$timestamp}{write} // 0;
      if (Xormon::isdigit($read) || Xormon::isdigit($write)) {
        $performance_data{$st_type}{$section}{$uid}{$timestamp}{data_rate} = $read + $write;
      }
    }

    my $filex = "$performance_data_store/Analytics-RAIDAgent-v1-objects-$metricx-hostname-$hostname-instance-$instance.csv";
    next if !-f $filex;
    my $rowsx = parse_csv($filex);
    next if !defined $rowsx;
    foreach my $row (@$rowsx) {
      my $header = $row->{RAID_GROUP_NUMBER};
      next if !defined $header || $header eq "";
      my $uid = Xormon::create_hash_key($st_serial . $section . $header);
      next if !exists $performance_data{$st_type}{$section}{$uid};
      next if !Xormon::isdigit($row->{BACK_IO_RATE});
      my $io_rate_b = int($row->{BACK_IO_RATE} + 0.5);
      foreach my $timestamp (keys %{$performance_data{$st_type}{$section}{$uid}}) {
        $performance_data{$st_type}{$section}{$uid}{$timestamp}{io_rate_b} = $io_rate_b;
      }
    }
  }
  apply_raid_group_capacity($performance_data{$st_type}{$section});
  #print Dumper \$performance_data{$st_type}{$section};
}

#sub set_data_raid_group_dv {
#  my $section = "raid_group";
#
#  my $now       = time();
#  my $end_ts    = $now - ($now % 300);
#  my $start_ts  = $end_ts - 1800;
#  my $start_str = POSIX::strftime("%Y%m%d_%H%M%S", localtime($start_ts));
#  my $end_str   = POSIX::strftime("%Y%m%d_%H%M%S", localtime($end_ts));
#
#  my $sf    = $serial_number ? "*raidStorage[=name rx $serial_number]/" : "";
#  my $query = "${sf}raidPG[\@totalIOPS rx b .*][\@readIOPS rx b .*][\@writeIOPS rx b .*]"
#            . "[\@transferRate rx b .*][\@readTransRate rx b .*][\@writeTransRate rx b .*]"
#            . "[\@utilization rx b .*]"
#            . "[\@readResponseTime rx b .*][\@writeResponseTime rx b .*]"
#            . "[\@readHit rx b .*]";
#
#  my $data = cmd_detail_view($query, $start_str, $end_str, "DV-raidPG-$serial_number", 1);
#  return if !defined $data || $data eq "" || ref($data->{result}) ne "ARRAY";
#
#  my %METRIC_MAP = (
#    totalIOPS         => { key => "io_rate",          conv => sub { sprintf("%.0f", $_[0])        } },
#    readIOPS          => { key => "read_io",           conv => sub { sprintf("%.0f", $_[0])        } },
#    writeIOPS         => { key => "write_io",          conv => sub { sprintf("%.0f", $_[0])        } },
#    transferRate      => { key => "data_rate",         conv => sub { sprintf("%.0f", $_[0] * 1000) } },
#    readTransRate     => { key => "read",              conv => sub { sprintf("%.0f", $_[0] * 1000) } },
#    writeTransRate    => { key => "write",             conv => sub { sprintf("%.0f", $_[0] * 1000) } },
#    readResponseTime  => { key => "resp_t_r",          conv => sub { sprintf("%.3f", $_[0]) } },
#    writeResponseTime => { key => "resp_t_w",          conv => sub { sprintf("%.3f", $_[0]) } },
#    readHit           => { key => "r_cache_hit",       conv => sub { sprintf("%.2f", $_[0])        } },
#    #utilization       => { key => "busy_rate",         conv => sub { sprintf("%.2f", $_[0])        } },
#  );
#
#  foreach my $entry (@{$data->{result}}) {
#    my $sig = $entry->{signature} // next;
#    # "raidPG#414716-01-03"
#    my (undef, $rest) = split('#', $sig, 2);
#    next if !defined $rest;
#    my (undef, $pg_id) = split('-', $rest, 2);
#    next if !defined $pg_id;
#
#    my $timestamp = dv_last_timestamp($entry->{totalIOPS});
#    next if !defined $timestamp;
#    if (!$enviroment) { $timestamp = $dev_timestamp; }
#    my $uid = Xormon::create_hash_key($st_serial . $section . $pg_id);
#    foreach my $dv_key (keys %METRIC_MAP) {
#      my $val = dv_last_value($entry->{$dv_key});
#      next if !Xormon::isdigit($val);
#      my $m = $METRIC_MAP{$dv_key};
#      $performance_data{$st_type}{$section}{$uid}{$timestamp}{ $m->{key} } = $m->{conv}->($val);
#    }
#    my $r = $performance_data{$st_type}{$section}{$uid}{$timestamp};
#    if (   Xormon::isdigit($r->{resp_t_r}) && Xormon::isdigit($r->{resp_t_w})
#        && Xormon::isdigit($r->{read_io})  && Xormon::isdigit($r->{write_io})
#        && Xormon::isdigit($r->{io_rate})  && $r->{io_rate} > 0 ) {
#      $r->{resp_t} = sprintf("%.3f",
#        ($r->{resp_t_r} * $r->{read_io} + $r->{resp_t_w} * $r->{write_io}) / $r->{io_rate}
#      );
#    }
#  }
#  $logger->info("set_data_raid_group_dv: loaded " . scalar(@{$data->{result}}) . " parity group(s) from Detail View");
#  apply_raid_group_capacity($performance_data{$st_type}{$section});
#}
#
#
sub set_data_pool_analyzer {
  my $metric  = "RAID_PI_PLS";
  my $section = "pool";
  foreach my $agent (@agents) {
    my $hostname = $agent->{hostName};
    my $instance = $agent->{instanceName};
    next if !defined $hostname || !defined $instance;
    my $file = "$performance_data_store/Analytics-RAIDAgent-v1-objects-$metric-hostname-$hostname-instance-$instance.csv";
    next if !-f $file;
    my $rows = parse_csv($file);
    next if !defined $rows;
    $logger->info("set_data_pool_analyzer: metric=$metric instance=$instance INTERVAL=" . (@$rows ? ($rows->[0]{INTERVAL} // "?") : "no_data") . "s");
    foreach my $row (@$rows) {
      my $header = $row->{POOL_ID};
      next if !defined $header || $header eq "";
      next if !defined $row->{DATETIME};
      my $timestamp = str2time($row->{DATETIME}, "UTC");
      next if !Xormon::isdigit($timestamp);
      my $uid = Xormon::create_hash_key($st_serial . $section . $header);
      if (Xormon::isdigit($row->{READ_IO_RATE})) {
        $performance_data{$st_type}{$section}{$uid}{$timestamp}{read_io} = sprintf("%.0f", $row->{READ_IO_RATE});
      }
      if (Xormon::isdigit($row->{WRITE_IO_RATE})) {
        $performance_data{$st_type}{$section}{$uid}{$timestamp}{write_io} = sprintf("%.0f", $row->{WRITE_IO_RATE});
      }
      if (Xormon::isdigit($row->{READ_XFER_RATE})) {
        $performance_data{$st_type}{$section}{$uid}{$timestamp}{read} = sprintf("%.0f", $row->{READ_XFER_RATE} * 1_000_000);
      }
      if (Xormon::isdigit($row->{WRITE_XFER_RATE})) {
        $performance_data{$st_type}{$section}{$uid}{$timestamp}{write} = sprintf("%.0f", $row->{WRITE_XFER_RATE} * 1_000_000);
      }
      if (Xormon::isdigit($row->{READ_RESPONSE_RATE})) {
        $performance_data{$st_type}{$section}{$uid}{$timestamp}{resp_t_r} = sprintf("%.3f", $row->{READ_RESPONSE_RATE} / 1000);
      }
      if (Xormon::isdigit($row->{WRITE_RESPONSE_RATE})) {
        $performance_data{$st_type}{$section}{$uid}{$timestamp}{resp_t_w} = sprintf("%.3f", $row->{WRITE_RESPONSE_RATE} / 1000);
      }
      my $r_io = $row->{READ_IO_RATE}  // 0;
      my $w_io = $row->{WRITE_IO_RATE} // 0;
      my $total_io = $r_io + $w_io;
      if (Xormon::isdigit($r_io) && Xormon::isdigit($w_io) && $total_io > 0) {
        my $resp_r = $row->{READ_RESPONSE_RATE}  // 0;
        my $resp_w = $row->{WRITE_RESPONSE_RATE} // 0;
        $performance_data{$st_type}{$section}{$uid}{$timestamp}{resp_t} = sprintf("%.3f", ($resp_r * $r_io + $resp_w * $w_io) / $total_io / 1000);
      }
      my $read_io  = $performance_data{$st_type}{$section}{$uid}{$timestamp}{read_io}  // 0;
      my $write_io = $performance_data{$st_type}{$section}{$uid}{$timestamp}{write_io} // 0;
      if (Xormon::isdigit($read_io) || Xormon::isdigit($write_io)) {
        $performance_data{$st_type}{$section}{$uid}{$timestamp}{io_rate} = $read_io + $write_io;
      }
      my $read  = $performance_data{$st_type}{$section}{$uid}{$timestamp}{read}  // 0;
      my $write = $performance_data{$st_type}{$section}{$uid}{$timestamp}{write} // 0;
      if (Xormon::isdigit($read) || Xormon::isdigit($write)) {
        $performance_data{$st_type}{$section}{$uid}{$timestamp}{data_rate} = $read + $write;
      }
    }
  }
  my %data = get_data_pool_capacity(0);
  #print Dumper \%data;
  foreach my $pool_uid (keys %data){
    foreach my $item (keys %{$data{$pool_uid}}){
      foreach my $timestamp (keys %{$performance_data{$st_type}{$section}{$pool_uid}}){
        $performance_data{$st_type}{$section}{$pool_uid}{$timestamp}{$item} = $data{$pool_uid}{$item};
      }
    }
  }
  ###

  ### delete pools if no load
  my @items = ("capacity_total", "capacity_free", "capacity_used", "io_rate", "data_rate");
  my %pools;
  foreach my $pool_uid (keys %{$performance_data{$st_type}{$section}}){
    foreach my $timestamp (keys %{$performance_data{$st_type}{$section}{$pool_uid}}){
      foreach my $item (@items){
        if (Xormon::isdigit($performance_data{$st_type}{$section}{$pool_uid}{$timestamp}{$item}) && $performance_data{$st_type}{$section}{$pool_uid}{$timestamp}{$item} > 0){
          $pools{$pool_uid}{$timestamp}{$item} = 1;
          last;
        }
      }
    }
    if (!defined $pools{$pool_uid}){
      delete $performance_data{$st_type}{$section}{$pool_uid};
    }
  }
  #print Dumper \$performance_data{$st_type}{$section};
}

#sub set_data_pool_dv {
#  my $section = "pool";
#
#  my $now       = time();
#  my $end_ts    = $now - ($now % 300);
#  my $start_ts  = $end_ts - 1800;
#  my $start_str = POSIX::strftime("%Y%m%d_%H%M%S", localtime($start_ts));
#  my $end_str   = POSIX::strftime("%Y%m%d_%H%M%S", localtime($end_ts));
#
#  my $sf    = $serial_number ? "*raidStorage[=name rx $serial_number]/" : "";
#  my $query = "${sf}raidPool[\@totalIOPS rx b .*][\@readIOPS rx b .*][\@writeIOPS rx b .*]"
#            . "[\@transferRate rx b .*][\@readTransRate rx b .*][\@writeTransRate rx b .*]"
#            . "[\@responseTime rx b .*][\@readResponseTime rx b .*][\@writeResponseTime rx b .*]"
#            . "[\@totalResponseTimeWtAvg rx b .*][\@readKBPIO rx b .*][\@writeKBPIO rx b .*]";
#
#  my $data = cmd_detail_view($query, $start_str, $end_str, "DV-raidPool-$serial_number", 1);
#  return if !defined $data || $data eq "" || ref($data->{result}) ne "ARRAY";
#
#  my %METRIC_MAP = (
#    totalIOPS         => { key => "io_rate",   conv => sub { sprintf("%.0f", $_[0])        } },
#    readIOPS          => { key => "read_io",   conv => sub { sprintf("%.0f", $_[0])        } },
#    writeIOPS         => { key => "write_io",  conv => sub { sprintf("%.0f", $_[0])        } },
#    transferRate      => { key => "data_rate", conv => sub { sprintf("%.0f", $_[0] * 1000) } },
#    readTransRate     => { key => "read",      conv => sub { sprintf("%.0f", $_[0] * 1000) } },
#    writeTransRate    => { key => "write",     conv => sub { sprintf("%.0f", $_[0] * 1000) } },
#    responseTime      => { key => "resp_t",    conv => sub { sprintf("%.3f", $_[0]) } },
#    readResponseTime  => { key => "resp_t_r",  conv => sub { sprintf("%.3f", $_[0]) } },
#    writeResponseTime => { key => "resp_t_w",  conv => sub { sprintf("%.3f", $_[0]) } },
#  );
#
#  foreach my $entry (@{$data->{result}}) {
#    my $sig = $entry->{signature} // next;
#    # "raidPool#414716-0"
#    my (undef, $rest) = split('#', $sig, 2);
#    next if !defined $rest;
#    my (undef, $pool_id) = split('-', $rest, 2);
#    next if !defined $pool_id;
#
#    my $timestamp = dv_last_timestamp($entry->{totalIOPS});
#    next if !defined $timestamp;
#    if (!$enviroment) { $timestamp = $dev_timestamp; }
#    my $uid = Xormon::create_hash_key($st_serial . $section . $pool_id);
#    foreach my $dv_key (keys %METRIC_MAP) {
#      my $val = dv_last_value($entry->{$dv_key});
#      next if !Xormon::isdigit($val);
#      my $m = $METRIC_MAP{$dv_key};
#      $performance_data{$st_type}{$section}{$uid}{$timestamp}{ $m->{key} } = $m->{conv}->($val);
#    }
#  }
#  $logger->info("set_data_pool_dv: loaded " . scalar(@{$data->{result}}) . " pool(s) from Detail View");
#  my %cap = get_data_pool_capacity(0);
#  foreach my $pool_uid (keys %cap) {
#    foreach my $item (keys %{$cap{$pool_uid}}) {
#      foreach my $ts (keys %{$performance_data{$st_type}{$section}{$pool_uid}}) {
#        $performance_data{$st_type}{$section}{$pool_uid}{$ts}{$item} = $cap{$pool_uid}{$item};
#      }
#    }
#  }
#}
#
sub get_data_pool_capacity{
  my $run = shift;
  my $section = "pool";
  my $cmd = "$prefix_url/pools";
  my $data = cmd_cfgmgr($cmd,"GET","pools",$run, "");
  #print Dumper \$data;
  my %convert_metrics;
  my %data;
  $convert_metrics{totalPoolCapacity} = "capacity_total";
  $convert_metrics{availableVolumeCapacity} = "capacity_free";
  $convert_metrics{totalLocatedCapacity} = "virtual_capacity_total";
  $convert_metrics{totalPhysicalCapacity} = "physical_capacity_total";
  $convert_metrics{availablePhysicalVolumeCapacity} = "physical_capacity_free";
  $convert_metrics{dataReductionAccelerateCompRate} = "fmc_compression_saving_ratio";
  $convert_metrics{snapshotUsedCapacity} = "format_snapshot_capacity_used";
  $convert_metrics{totalReservedCapacity} = "format_reserved_capacity_used";
  $convert_metrics{capacitiesExcludingSystemData}{compressedCapacity} = "dkc_compression_saving";
  $convert_metrics{capacitiesExcludingSystemData}{dedupedCapacity} = "dkc_dedupe_saving";
  $convert_metrics{capacitiesExcludingSystemData}{reclaimedCapacity} = "dkc_zpr_saving";
  $convert_metrics{dataReductionAccelerateCompIncludingSystemData}{reductionRate} = "data_reduction_percent";


  if ($run == 1){
    $convert_metrics{poolId} = "id";
    $convert_metrics{poolName} = "label";
  }
  if ($data eq "" || ref($data->{data}) ne "ARRAY"){return %data;}
  foreach my $pool (@{$data->{data}}){
    my $pool_id = $pool->{poolId};
    if (!defined $pool_id || $pool_id eq ""){next;}
    my $pool_uid = Xormon::create_hash_key($st_serial.$section.$pool_id);
    if (!defined $performance_data{$st_type}{$section}{$pool_uid}){next;}
    foreach my $item (keys %convert_metrics){
      if (defined $pool->{$item} && ref($pool->{$item}) ne "HASH" && $item =~ m/poolId|poolName/){
        $data{$pool_uid}{$convert_metrics{$item}} = $pool->{$item};
        next;
      }
      if (defined $pool->{$item} && ref($pool->{$item}) ne "HASH" && Xormon::isdigit($pool->{$item})){
        my $multiplier = 1048576;
        if ($convert_metrics{$item} =~ m/ratio/){
          $multiplier = 1;
        }
        if ($convert_metrics{$item} =~ m/saving/){
          $multiplier = 512;
        }
        $data{$pool_uid}{$convert_metrics{$item}} = $pool->{$item} * 1048576;
        next;
      }
      if (ref($pool->{$item}) eq "HASH"){
        foreach my $item2 (keys %{$convert_metrics{$item}}){
          if (Xormon::isdigit($pool->{$item}->{$item2})){
            my $multiplier = 512;
            if ($convert_metrics{$item}{$item2} =~ m/percent/){
              $multiplier = 1;
            }
            $data{$pool_uid}{$convert_metrics{$item}{$item2}} = $pool->{$item}->{$item2} * $multiplier;
          }
        }
      }
    }
  }
  undef %convert_metrics;
  $convert_metrics{fmcPoolVolumesCapacitySaving} = "fmc_compression_saving";

  $cmd = "$prefix_url/pools?detailInfoType=FMC";
  $data = cmd_cfgmgr($cmd,"GET","pools-fmc",$run, "");
  if ($data eq ""){
    $data = undef;
    $data->{data} = ();
  }
  foreach my $pool (@{$data->{data}}){
    my $pool_id = $pool->{poolId};
    if (!defined $pool_id || $pool_id eq ""){next;}
    my $pool_uid = Xormon::create_hash_key($st_serial.$section.$pool_id);
    if (!defined $performance_data{$st_type}{$section}{$pool_uid}){next;}
    foreach my $item (keys %convert_metrics){
      if (defined $pool->{$item} && ref($pool->{$item}) ne "HASH" && Xormon::isdigit($pool->{$item})){
        $data{$pool_uid}{$convert_metrics{$item}} = $pool->{$item} * 512;
        next;
      }
    }
  }

  undef %convert_metrics;
  $convert_metrics{efficiency}{dedupeAndCompression}{compressionRatio} = "dkc_compression_saving_ratio";
  $convert_metrics{efficiency}{dedupeAndCompression}{dedupeRatio} = "dkc_dedupe_saving_ratio";
  $convert_metrics{efficiency}{dedupeAndCompression}{reclaimRatio} = "dkc_zpr_saving_ratio";


  if ($run){
    $convert_metrics{efficiency}{dedupeAndCompression}{totalRatio} = "dkc_total_ratio";
    $convert_metrics{efficiency}{totalRatio} = "total_ratio";
    $convert_metrics{efficiency}{snapshotRatio} = "snapshot_ratio";
    $convert_metrics{efficiency}{compressionRatio} = "compression_ratio";
    $convert_metrics{efficiency}{acceleratedCompression}{totalRatio} = "accelerated_compression_total_ratio";
    $convert_metrics{efficiency}{acceleratedCompression}{reclaimRatio} = "accelerated_compression_reclaim_ratio";
    $convert_metrics{efficiency}{acceleratedCompression}{compressionRatio} = "accelerated_compression_ratio";
  }


  $cmd = "$prefix_url/pools?detailInfoType=efficiency";
  $data = cmd_cfgmgr($cmd,"GET","pools-efficiency",$run, "");
  if ($data eq ""){
    $data = undef;
    $data->{data} = ();
  }
  foreach my $pool (@{$data->{data}}){
    my $pool_id = $pool->{poolId};
    if (!defined $pool_id || $pool_id eq ""){next;}
    my $pool_uid = Xormon::create_hash_key($st_serial.$section.$pool_id);
    if (!defined $performance_data{$st_type}{$section}{$pool_uid}){next;}
    foreach my $item (keys %convert_metrics){
      if (defined $pool->{$item} && ref($pool->{$item}) ne "HASH" && Xormon::isdigit($pool->{$item})){
        $data{$pool_uid}{$convert_metrics{$item}} = $pool->{$item};
        next;
      }
      if (ref($pool->{$item}) eq "HASH"){
        foreach my $item2 (keys %{$convert_metrics{$item}}){
          if (ref($pool->{$item}->{$item2}) eq "HASH"){
            foreach my $item3 (keys %{$convert_metrics{$item}{$item2}}){
              if (Xormon::isdigit($pool->{$item}->{$item2}->{$item3})){
                $data{$pool_uid}{$convert_metrics{$item}{$item2}{$item3}} = $pool->{$item}->{$item2}->{$item3};
              }
            }
          }
          else{
            if (Xormon::isdigit($pool->{$item}->{$item2})){
              $data{$pool_uid}{$convert_metrics{$item}{$item2}} = $pool->{$item}->{$item2};
              next;
            }
          }
        }
      }
    }
  }

  foreach my $id (keys %data){
    $data{$id}{"capacity_used"} = VSPGCommon::get_difference_of_values("capacity_total", "capacity_free", $data{$id});
    $data{$id}{"physical_capacity_used"} = VSPGCommon::get_difference_of_values("physical_capacity_total", "physical_capacity_free", $data{$id});
    $data{$id}{"format_data_capacity_used"} = VSPGCommon::get_difference_of_values("capacity_used", "format_snapshot_capacity_used", $data{$id});
    $data{$id}{"format_data_capacity_used"} = VSPGCommon::get_difference_of_values("format_data_capacity_used", "format_reserved_capacity_used", $data{$id});
    $data{$id}{"capacity_used_percent"} = VSPGCommon::get_percent_used($data{$id},"capacity_total", "capacity_used");
    $data{$id}{"physical_capacity_used_percent"} = VSPGCommon::get_percent_used($data{$id},"physical_capacity_total", "physical_capacity_used");
    if ($run){
      $data{$id}{TYPE} = $section;
    }
    foreach my $item (keys %{$data{$id}}){
      if ($item =~ m/_ratio$/ && $item =~ m/_saving_ratio/){
        my $new_item = $item;
        $new_item =~ s/_saving_ratio/_percent/g;
        $data{$id}{$new_item} = VSPGCommon::get_percent_from_ratio($item,$data{$id});
        if (!$run){
          delete $data{$id}{$item};
        }
      }
    }
  }
  foreach my $id (keys %data){
    if ( Xormon::isdigit($data{$id}{capacity_total}) && Xormon::isdigit($data{$id}{virtual_capacity_total})){
      $data{$id}{"capacity_oversubscr"} = $data{$id}{"virtual_capacity_total"} - $data{$id}{"capacity_total"};
      if ($data{$id}{"capacity_oversubscr"} < 0){$data{$id}{"capacity_oversubscr"} = 0; $data{$id}{"capacity_oversubscr_percent"} = 0;}
      elsif ($data{$id}{"capacity_total"} != 0){
        $data{$id}{"capacity_oversubscr_percent"} = VSPGCommon::round(($data{$id}{"virtual_capacity_total"} / $data{$id}{"capacity_total"}) * 100,0);
      }
    }
  }
  ##print Dumper \%data;
  return %data;
}

sub set_data_host_analyzer {
  my $metric  = "RAID_PI_HBAS";
  my $section = "host";
  foreach my $agent (@agents) {
    my $hostname = $agent->{hostName};
    my $instance = $agent->{instanceName};
    next if !defined $hostname || !defined $instance;
    my $file = "$performance_data_store/Analytics-RAIDAgent-v1-objects-$metric-hostname-$hostname-instance-$instance.csv";
    next if !-f $file;
    my $rows = parse_csv($file);
    next if !defined $rows;
    $logger->info("set_data_host: metric=$metric instance=$instance INTERVAL=" . (@$rows ? ($rows->[0]{INTERVAL} // "?") : "no_data") . "s");
    foreach my $row (@$rows) {
      my $header = $row->{HBA_WWN};
      next if !defined $header || $header eq "";
      $header = uc($header);
      next if !defined $row->{DATETIME};
      my $timestamp = str2time($row->{DATETIME}, "UTC");
      next if !Xormon::isdigit($timestamp);
      my $uid = Xormon::create_hash_key($st_serial . $section . $header);
      if (Xormon::isdigit($row->{TOTAL_IO_RATE})) {
        $performance_data{$st_type}{$section}{$uid}{$timestamp}{io_rate} = sprintf("%.0f", $row->{TOTAL_IO_RATE});
      }
      if (Xormon::isdigit($row->{TOTAL_XFER_RATE})) {
        $performance_data{$st_type}{$section}{$uid}{$timestamp}{data_rate} = sprintf("%.0f", $row->{TOTAL_XFER_RATE} * 1000);
      }
      if (Xormon::isdigit($row->{TOTAL_RESPONSE_RATE})) {
        $performance_data{$st_type}{$section}{$uid}{$timestamp}{resp_t} = sprintf("%.3f", $row->{TOTAL_RESPONSE_RATE} / 1000);
      }
    }
  }
  #print Dumper \$performance_data{$st_type}{$section};
}

sub set_data_host_group_analyzer {
  my $section = "host_group";

  # Build WWN -> host_group uid mapping from host_groups.json + host-wwns files
  my %wwn_to_uid;
  my $hg_data = cmd_cfgmgr("$prefix_url/host-groups", "GET", "host_groups", 0, "");
  if ($hg_data ne "" && defined $hg_data->{data} && ref($hg_data->{data}) eq "ARRAY") {
    foreach my $hg (@{$hg_data->{data}}) {
      my $hg_id   = $hg->{hostGroupId};
      my $hg_name = $hg->{hostGroupName};
      next if !defined $hg_id || !defined $hg_name || $hg_name eq "";
      my ($port, $hg_num) = split(',', $hg_id);
      next if !defined $port || !defined $hg_num;
      my $hosts = cmd_cfgmgr("$prefix_url/host-wwns?portId=$port&hostGroupNumber=$hg_num", "GET", "host-wwns-$port-$hg_num", 1, "");
      next if $hosts eq "" || !defined $hosts->{data} || ref($hosts->{data}) ne "ARRAY";
      my $uid = Xormon::create_hash_key($st_serial . $section . $hg_name);
      foreach my $host (@{$hosts->{data}}) {
        my $wwn = $host->{hostWwn};
        next if !defined $wwn || $wwn eq "";
        $wwn_to_uid{uc($wwn)} = $uid;
      }
    }
  }

  # Aggregate HBAS metrics per host group
  my %agg;  # uid -> timestamp -> {io, xfer, resp_sum, resp_io_sum}
  foreach my $agent (@agents) {
    my $hostname = $agent->{hostName};
    my $instance = $agent->{instanceName};
    next if !defined $hostname || !defined $instance;
    my $file = "$performance_data_store/Analytics-RAIDAgent-v1-objects-RAID_PI_HBAS-hostname-$hostname-instance-$instance.csv";
    next if !-f $file;
    my $rows = parse_csv($file);
    next if !defined $rows;
    $logger->info("set_data_host_group: metric=RAID_PI_HBAS instance=$instance INTERVAL=" . (@$rows ? ($rows->[0]{INTERVAL} // "?") : "no_data") . "s");
    foreach my $row (@$rows) {
      my $wwn = $row->{HBA_WWN};
      next if !defined $wwn || $wwn eq "";
      $wwn = uc($wwn);
      next if !exists $wwn_to_uid{$wwn};
      my $uid = $wwn_to_uid{$wwn};
      next if !defined $row->{DATETIME};
      my $timestamp = str2time($row->{DATETIME}, "UTC");
      next if !Xormon::isdigit($timestamp);
      if (Xormon::isdigit($row->{TOTAL_IO_RATE})) {
        $agg{$uid}{$timestamp}{io} += $row->{TOTAL_IO_RATE};
      }
      if (Xormon::isdigit($row->{TOTAL_XFER_RATE})) {
        $agg{$uid}{$timestamp}{xfer} += $row->{TOTAL_XFER_RATE};
      }
      if (Xormon::isdigit($row->{TOTAL_RESPONSE_RATE}) && Xormon::isdigit($row->{TOTAL_IO_RATE}) && $row->{TOTAL_IO_RATE} > 0) {
        $agg{$uid}{$timestamp}{resp_sum}    += $row->{TOTAL_RESPONSE_RATE} * $row->{TOTAL_IO_RATE};
        $agg{$uid}{$timestamp}{resp_io_sum} += $row->{TOTAL_IO_RATE};
      }
    }
  }

  # Store aggregated results
  foreach my $uid (keys %agg) {
    foreach my $timestamp (keys %{$agg{$uid}}) {
      my $a = $agg{$uid}{$timestamp};
      if (Xormon::isdigit($a->{io})) {
        $performance_data{$st_type}{$section}{$uid}{$timestamp}{io_rate} = sprintf("%.0f", $a->{io});
      }
      if (Xormon::isdigit($a->{xfer})) {
        $performance_data{$st_type}{$section}{$uid}{$timestamp}{data_rate} = sprintf("%.0f", $a->{xfer} * 1000);
      }
      if (Xormon::isdigit($a->{resp_io_sum}) && $a->{resp_io_sum} > 0) {
        $performance_data{$st_type}{$section}{$uid}{$timestamp}{resp_t} = sprintf("%.3f", $a->{resp_sum} / $a->{resp_io_sum} / 1000);
      }
    }
  }
  #print Dumper \$performance_data{$st_type}{$section};
}

# Fallback: compute host performance by aggregating volume metrics.
# Called only when RAID_PI_HBAS yielded no host data.
# Reuses host-groups and host-wwns files cached by set_data_host_group_analyzer.
sub set_data_host_by_volume {
  my $section = "host";
  my %host_groups;  # host_group_name -> [wwns]

  my $hg_data = cmd_cfgmgr("$prefix_url/host-groups", "GET", "host_groups", 0, "");
  return if $hg_data eq "" || ref($hg_data->{data}) ne "ARRAY";

  foreach my $hg (@{$hg_data->{data}}) {
    my $hg_id   = $hg->{hostGroupId};
    my $hg_name = $hg->{hostGroupName};
    next if !defined $hg_id || !defined $hg_name || $hg_name eq "";
    my ($port, $hg_num) = split(',', $hg_id);
    next if !defined $port || !defined $hg_num;
    my $hosts = cmd_cfgmgr("$prefix_url/host-wwns?portId=$port&hostGroupNumber=$hg_num", "GET", "host-wwns-$port-$hg_num", 0, "");
    next if $hosts eq "" || ref($hosts->{data}) ne "ARRAY";
    foreach my $host (@{$hosts->{data}}) {
      my $wwn = $host->{hostWwn};
      next if !defined $wwn || $wwn eq "";
      $wwn = uc($wwn);
      push(@{$host_groups{$hg_name}}, $wwn) unless grep { $_ eq $wwn } @{$host_groups{$hg_name} // []};
    }
  }

  foreach my $vol_uid (keys %volumes) {
    my %seen_wwn;
    foreach my $hg_name (@{$volumes{$vol_uid}{host_group} // []}) {
      next unless defined $host_groups{$hg_name};
      foreach my $wwn (@{$host_groups{$hg_name}}) {
        push(@{$volumes{$vol_uid}{hosts}}, $wwn) unless $seen_wwn{$wwn}++;
      }
    }
  }

  my $section_volume = "volume";
  foreach my $uid (keys %{$performance_data{$st_type}{$section_volume}}) {
    next if !defined $volumes{$uid} || !defined $volumes{$uid}{hosts};
    foreach my $timestamp (keys %{$performance_data{$st_type}{$section_volume}{$uid}}) {
      my $io_rate  = $performance_data{$st_type}{$section_volume}{$uid}{$timestamp}{io_rate};
      my $data_rate = $performance_data{$st_type}{$section_volume}{$uid}{$timestamp}{data_rate};
      my $resp_t   = $performance_data{$st_type}{$section_volume}{$uid}{$timestamp}{resp_t};
      foreach my $wwn (@{$volumes{$uid}{hosts}}) {
        my $host_uid = Xormon::create_hash_key($st_serial . $section . $wwn);
        if (Xormon::isdigit($io_rate)) {
          $performance_data{$st_type}{$section}{$host_uid}{$timestamp}{io_rate} += $io_rate;
        }
        if (Xormon::isdigit($data_rate)) {
          $performance_data{$st_type}{$section}{$host_uid}{$timestamp}{data_rate} += $data_rate;
        }
        if (Xormon::isdigit($resp_t) && Xormon::isdigit($io_rate) && $io_rate > 0) {
          $performance_data{$st_type}{$section}{$host_uid}{$timestamp}{numerator}   += $resp_t * $io_rate;
          $performance_data{$st_type}{$section}{$host_uid}{$timestamp}{denominator} += $io_rate;
        }
      }
    }
  }

  foreach my $uid (keys %{$performance_data{$st_type}{$section}}) {
    foreach my $timestamp (keys %{$performance_data{$st_type}{$section}{$uid}}) {
      my $num = $performance_data{$st_type}{$section}{$uid}{$timestamp}{numerator};
      my $den = $performance_data{$st_type}{$section}{$uid}{$timestamp}{denominator};
      if (Xormon::isdigit($num) && Xormon::isdigit($den) && $den > 0) {
        $performance_data{$st_type}{$section}{$uid}{$timestamp}{resp_t} = sprintf("%.3f", $num / $den);
      }
      delete $performance_data{$st_type}{$section}{$uid}{$timestamp}{numerator};
      delete $performance_data{$st_type}{$section}{$uid}{$timestamp}{denominator};
    }
  }
  $logger->info("set_data_host_by_volume: computed host data from volumes for " . scalar(keys %{$performance_data{$st_type}{$section}}) . " host(s)");
}

sub set_data_cache_analyzer {
  my $section      = "cache";
  my $metric_clms  = "RAID_PI_CLMS";

  # CLMS: per MPU (aggregate across CLPRs)
  my %clms_acc;  # mpu_uid -> timestamp -> {usage_sum, pending_sum, count}
  foreach my $agent (@agents) {
    my $hostname = $agent->{hostName};
    my $instance = $agent->{instanceName};
    next if !defined $hostname || !defined $instance;
    my $file = "$performance_data_store/Analytics-RAIDAgent-v1-objects-$metric_clms-hostname-$hostname-instance-$instance.csv";
    next if !-f $file;
    my $rows = parse_csv($file);
    next if !defined $rows;
    $logger->info("set_data_cache_analyzer: metric=$metric_clms instance=$instance INTERVAL=" . (@$rows ? ($rows->[0]{INTERVAL} // "?") : "no_data") . "s");
    foreach my $row (@$rows) {
      my $mpu = $row->{MP_BLADE_ID};
      next if !defined $mpu || $mpu eq "";
      next if !defined $row->{DATETIME};
      my $timestamp = str2time($row->{DATETIME}, "UTC");
      next if !Xormon::isdigit($timestamp);
      my $uid = Xormon::create_hash_key($st_serial . $section . $mpu);
      $cache_mpu{$uid} = $mpu;
      if (Xormon::isdigit($row->{CACHE_MEMORY_USAGE_RATE})) {
        $clms_acc{$uid}{$timestamp}{usage_sum}  += $row->{CACHE_MEMORY_USAGE_RATE};
        $clms_acc{$uid}{$timestamp}{count}++;
      }
      if (Xormon::isdigit($row->{CACHE_WRITE_PENDING_RATE})) {
        $clms_acc{$uid}{$timestamp}{pending_sum} += $row->{CACHE_WRITE_PENDING_RATE};
      }
      $clms_acc{$uid}{$timestamp}{label} //= $mpu;
    }
  }
  foreach my $uid (keys %clms_acc) {
    foreach my $timestamp (keys %{$clms_acc{$uid}}) {
      my $a = $clms_acc{$uid}{$timestamp};
      my $count = $a->{count} || 1;
      if (Xormon::isdigit($a->{usage_sum})) {
        $performance_data{$st_type}{$section}{$uid}{$timestamp}{cache_usage_percent} = sprintf("%.2f", $a->{usage_sum} / $count);
      }
      if (Xormon::isdigit($a->{pending_sum})) {
        $performance_data{$st_type}{$section}{$uid}{$timestamp}{write_pending_percent} = sprintf("%.2f", $a->{pending_sum} / $count);
      }
    }
  }
  # cpu_system per cache item = average of matching cpu processors (same MPU), per timestamp
  my $section_cpu = "cpu";
  # Build: $cpu_by_mpu{$mpu}{$ts} = { sum => N, count => N }
  my %cpu_by_mpu;
  foreach my $cpu_uid (keys %{$performance_data{$st_type}{$section_cpu}}) {
    my $mpu = $cpu_mpu{$cpu_uid} // next;
    foreach my $ts (keys %{$performance_data{$st_type}{$section_cpu}{$cpu_uid}}) {
      my $val = $performance_data{$st_type}{$section_cpu}{$cpu_uid}{$ts}{cpu_system};
      next if !Xormon::isdigit($val);
      $cpu_by_mpu{$mpu}{$ts}{sum}   += $val;
      $cpu_by_mpu{$mpu}{$ts}{count} += 1;
    }
  }
  foreach my $cache_uid (keys %{$performance_data{$st_type}{$section}}) {
    my $mpu = $cache_mpu{$cache_uid} // next;
    next if !exists $cpu_by_mpu{$mpu};
    foreach my $cache_ts (keys %{$performance_data{$st_type}{$section}{$cache_uid}}) {
      my $cpu_ts = $cache_ts;
      if (!exists $cpu_by_mpu{$mpu}{$cpu_ts}) {
        ($cpu_ts) = sort { abs($a - $cache_ts) <=> abs($b - $cache_ts) } keys %{$cpu_by_mpu{$mpu}};
      }
      next if !defined $cpu_ts;
      my $sum   = $cpu_by_mpu{$mpu}{$cpu_ts}{sum};
      my $count = $cpu_by_mpu{$mpu}{$cpu_ts}{count} || 1;
      next if !Xormon::isdigit($sum);
      $performance_data{$st_type}{$section}{$cache_uid}{$cache_ts}{cpu_system} = sprintf("%.1f", $sum / $count);
    }
  }
  #print Dumper \$performance_data{$st_type}{$section};
}

sub set_data_cpu_analyzer {
  my $metric  = "RAID_PI_PRCS";
  my $section = "cpu";
  foreach my $agent (@agents) {
    my $hostname = $agent->{hostName};
    my $instance = $agent->{instanceName};
    next if !defined $hostname || !defined $instance;
    my $file = "$performance_data_store/Analytics-RAIDAgent-v1-objects-$metric-hostname-$hostname-instance-$instance.csv";
    next if !-f $file;
    my $rows = parse_csv($file);
    next if !defined $rows;
    $logger->info("set_data_cpu_analyzer: metric=$metric instance=$instance INTERVAL=" . (@$rows ? ($rows->[0]{INTERVAL} // "?") : "no_data") . "s");
    foreach my $row (@$rows) {
      my $adaptor_id = $row->{ADAPTOR_ID};
      my $proc_id    = $row->{PROCESSOR_ID};
      my $proc_type  = $row->{PROCESSOR_TYPE};
      next if !defined $adaptor_id || $adaptor_id eq "";
      next if !defined $proc_type  || $proc_type ne "MP";
      next if !defined $proc_id    || $proc_id eq "_Total";
      my ($mpu_num) = $adaptor_id =~ /MPU-(\w+)/;
      next if !defined $mpu_num;
      next if !defined $row->{DATETIME};
      my $timestamp = str2time($row->{DATETIME}, "UTC");
      next if !Xormon::isdigit($timestamp);
      my $header = "$adaptor_id.$proc_type$mpu_num-$proc_id";
      my $uid = Xormon::create_hash_key($st_serial . $section . $header);
      $cpu_mpu{$uid}   = $adaptor_id;
      $cpu_label{$uid} = $header;
      if (Xormon::isdigit($row->{PROCESSOR_BUSY_RATE})) {
        $performance_data{$st_type}{$section}{$uid}{$timestamp}{cpu_system} = sprintf("%.1f", $row->{PROCESSOR_BUSY_RATE});
      }
    }
  }
  #print Dumper \$performance_data{$st_type}{$section};
}

#sub set_data_cpu_dv {
#  my $section = "cpu";
#
#  my $now       = time();
#  my $end_ts    = $now - ($now % 300);
#  my $start_ts  = $end_ts - 1800;
#  my $start_str = POSIX::strftime("%Y%m%d_%H%M%S", localtime($start_ts));
#  my $end_str   = POSIX::strftime("%Y%m%d_%H%M%S", localtime($end_ts));
#
#  my $sf    = $serial_number ? "*raidStorage[=name rx $serial_number]/" : "";
#  my $query = "${sf}raidMP[\@utilization rx b .*]";
#
#  my $data = cmd_detail_view($query, $start_str, $end_str, "DV-raidMP-$serial_number", 1);
#  return if !defined $data || $data eq "" || ref($data->{result}) ne "ARRAY";
#
#  foreach my $entry (@{$data->{result}}) {
#    my $sig = $entry->{signature} // next;
#    # "raidMP#414716-MP21-05"
#    my (undef, $rest) = split('#', $sig, 2);
#    next if !defined $rest;
#    my (undef, $mp_id) = split('-', $rest, 2);
#    next if !defined $mp_id;
#    my ($mpu_num, $proc_id) = $mp_id =~ /^MP(\d+)-(\d+)$/;
#    next if !defined $mpu_num;
#
#    my $adaptor_id = "MPU-$mpu_num";
#    my $header     = "$adaptor_id.MP$mpu_num-$proc_id";
#
#    my $timestamp = dv_last_timestamp($entry->{utilization});
#    next if !defined $timestamp;
#    if (!$enviroment) { $timestamp = $dev_timestamp; }
#    my $uid = Xormon::create_hash_key($st_serial . $section . $header);
#    $cpu_mpu{$uid}   = $adaptor_id;
#    $cpu_label{$uid} = $header;
#    my $val = dv_last_value($entry->{utilization});
#    next if !Xormon::isdigit($val);
#    $performance_data{$st_type}{$section}{$uid}{$timestamp}{cpu_system} = sprintf("%.1f", $val);
#  }
#  $logger->info("set_data_cpu_dv: loaded " . scalar(@{$data->{result}}) . " MP processor(s) from Detail View");
#}
#
#sub set_data_cache_dv {
#  my $section = "cache";
#  my %acc;  # uid -> timestamp -> {usage_sum, pending_sum, count}
#
#  my $now       = time();
#  my $end_ts    = $now - ($now % 300);
#  my $start_ts  = $end_ts - 1800;
#  my $start_str = POSIX::strftime("%Y%m%d_%H%M%S", localtime($start_ts));
#  my $end_str   = POSIX::strftime("%Y%m%d_%H%M%S", localtime($end_ts));
#
#  my $sf    = $serial_number ? "*raidStorage[=name rx $serial_number]/" : "";
#  my $query = "${sf}raidMpbClpr[\@utilization rx b .*][\@writePendingRate rx b .*]";
#
#  my $data = cmd_detail_view($query, $start_str, $end_str, "DV-raidMpbClpr-$serial_number", 1);
#  return if !defined $data || $data eq "" || ref($data->{result}) ne "ARRAY";
#
#  foreach my $entry (@{$data->{result}}) {
#    my $sig = $entry->{signature} // next;
#    # "raidMpbClpr#414716-MPU-10-00"
#    my (undef, $rest) = split('#', $sig, 2);
#    next if !defined $rest;
#    my (undef, $mpb_clpr) = split('-', $rest, 2);
#    next if !defined $mpb_clpr;
#    my ($mpu) = $mpb_clpr =~ /^(MPU-\d+)-\d+$/;
#    next if !defined $mpu;
#
#    my $timestamp = dv_last_timestamp($entry->{utilization});
#    next if !defined $timestamp;
#    if (!$enviroment) { $timestamp = $dev_timestamp; }
#    my $uid = Xormon::create_hash_key($st_serial . $section . $mpu);
#    $cache_mpu{$uid} = $mpu;
#
#    my $usage = dv_last_value($entry->{utilization});
#    if (Xormon::isdigit($usage)) {
#      $acc{$uid}{$timestamp}{usage_sum} += $usage;
#      $acc{$uid}{$timestamp}{count}++;
#    }
#    my $pending = dv_last_value($entry->{writePendingRate});
#    if (Xormon::isdigit($pending)) {
#      $acc{$uid}{$timestamp}{pending_sum} += $pending;
#    }
#  }
#
#  foreach my $uid (keys %acc) {
#    foreach my $timestamp (keys %{$acc{$uid}}) {
#      my $a     = $acc{$uid}{$timestamp};
#      my $count = $a->{count} || 1;
#      if (Xormon::isdigit($a->{usage_sum})) {
#        $performance_data{$st_type}{$section}{$uid}{$timestamp}{cache_usage_percent} = sprintf("%.2f", $a->{usage_sum} / $count);
#      }
#      if (Xormon::isdigit($a->{pending_sum})) {
#        $performance_data{$st_type}{$section}{$uid}{$timestamp}{write_pending_percent} = sprintf("%.2f", $a->{pending_sum} / $count);
#      }
#    }
#  }
#
#  # cpu_system per cache uid = average of matching cpu processors (same MPU)
#  my $section_cpu = "cpu";
#  foreach my $cache_uid (keys %{$performance_data{$st_type}{$section}}) {
#    my $mpu = $cache_mpu{$cache_uid} // next;
#    my ($cache_ts) = keys %{$performance_data{$st_type}{$section}{$cache_uid}};
#    next if !defined $cache_ts;
#    foreach my $cpu_uid (keys %{$performance_data{$st_type}{$section_cpu}}) {
#      next if ($cpu_mpu{$cpu_uid} // "") ne $mpu;
#      my ($cpu_ts) = keys %{$performance_data{$st_type}{$section_cpu}{$cpu_uid}};
#      next if !defined $cpu_ts;
#      my $val = $performance_data{$st_type}{$section_cpu}{$cpu_uid}{$cpu_ts}{cpu_system};
#      next if !Xormon::isdigit($val);
#      if (Xormon::isdigit($performance_data{$st_type}{$section}{$cache_uid}{$cache_ts}{cpu_system})) {
#        $performance_data{$st_type}{$section}{$cache_uid}{$cache_ts}{cpu_system} += $val;
#        $performance_data{$st_type}{$section}{$cache_uid}{$cache_ts}{_cpu_count}++;
#      } else {
#        $performance_data{$st_type}{$section}{$cache_uid}{$cache_ts}{cpu_system} = $val;
#        $performance_data{$st_type}{$section}{$cache_uid}{$cache_ts}{_cpu_count} = 1;
#      }
#    }
#  }
#  foreach my $cache_uid (keys %{$performance_data{$st_type}{$section}}) {
#    foreach my $timestamp (keys %{$performance_data{$st_type}{$section}{$cache_uid}}) {
#      my $sys   = $performance_data{$st_type}{$section}{$cache_uid}{$timestamp}{cpu_system};
#      my $count = $performance_data{$st_type}{$section}{$cache_uid}{$timestamp}{_cpu_count};
#      if (Xormon::isdigit($sys) && Xormon::isdigit($count) && $count > 0) {
#        $performance_data{$st_type}{$section}{$cache_uid}{$timestamp}{cpu_system} = sprintf("%.1f", $sys / $count);
#        delete $performance_data{$st_type}{$section}{$cache_uid}{$timestamp}{_cpu_count};
#      }
#    }
#  }
#
#  $logger->info("set_data_cache_dv: loaded " . scalar(@{$data->{result}}) . " MPU/CLPR(s) from Detail View");
#}
#
sub set_data_device_analyzer {
  my $section    = "device";
  my $metric_lda = "RAID_PI_LDA";
  my $metric_lds = "RAID_PI_LDS";

  # Accumulators for response time weighted average across all volumes per timestamp
  my %resp_acc;

  foreach my $agent (@agents) {
    my $hostname = $agent->{hostName};
    my $instance = $agent->{instanceName};
    next if !defined $hostname || !defined $instance;

    # LDA: device-level io/data metrics
    my $file_lda = "$performance_data_store/Analytics-RAIDAgent-v1-objects-$metric_lda-hostname-$hostname-instance-$instance.csv";
    if (-f $file_lda) {
      my $rows = parse_csv($file_lda);
      if (defined $rows) {
        $logger->info("set_data_device_analyzer: metric=$metric_lda instance=$instance INTERVAL=" . (@$rows ? ($rows->[0]{INTERVAL} // "?") : "no_data") . "s");
        foreach my $row (@$rows) {
          next if !defined $row->{DATETIME};
          my $timestamp = str2time($row->{DATETIME}, "UTC");
          next if !Xormon::isdigit($timestamp);

          if (Xormon::isdigit($row->{READ_IO_RATE})) {
            $performance_data{$st_type}{$section}{$st_serial}{$timestamp}{read_io} = sprintf("%.0f", $row->{READ_IO_RATE});
          }
          if (Xormon::isdigit($row->{WRITE_IO_RATE})) {
            $performance_data{$st_type}{$section}{$st_serial}{$timestamp}{write_io} = sprintf("%.0f", $row->{WRITE_IO_RATE});
          }
          if (Xormon::isdigit($row->{READ_XFER_RATE})) {
            $performance_data{$st_type}{$section}{$st_serial}{$timestamp}{read} = sprintf("%.0f", $row->{READ_XFER_RATE} * 1_000_000);
          }
          if (Xormon::isdigit($row->{WRITE_XFER_RATE})) {
            $performance_data{$st_type}{$section}{$st_serial}{$timestamp}{write} = sprintf("%.0f", $row->{WRITE_XFER_RATE} * 1_000_000);
          }

          my $read_io  = $performance_data{$st_type}{$section}{$st_serial}{$timestamp}{read_io}  // 0;
          my $write_io = $performance_data{$st_type}{$section}{$st_serial}{$timestamp}{write_io} // 0;
          if (Xormon::isdigit($read_io) || Xormon::isdigit($write_io)) {
            $performance_data{$st_type}{$section}{$st_serial}{$timestamp}{io_rate} = $read_io + $write_io;
          }
          my $read  = $performance_data{$st_type}{$section}{$st_serial}{$timestamp}{read}  // 0;
          my $write = $performance_data{$st_type}{$section}{$st_serial}{$timestamp}{write} // 0;
          if (Xormon::isdigit($read) || Xormon::isdigit($write)) {
            $performance_data{$st_type}{$section}{$st_serial}{$timestamp}{data_rate} = $read + $write;
          }
        }
      }
    }

    # LDS: per-volume totals - accumulate for device-level weighted average resp_t
    my $file_lds = "$performance_data_store/Analytics-RAIDAgent-v1-objects-$metric_lds-hostname-$hostname-instance-$instance.csv";
    if (-f $file_lds) {
      my $rows = parse_csv($file_lds);
      if (defined $rows) {
        $logger->info("set_data_device_analyzer: metric=$metric_lds instance=$instance INTERVAL=" . (@$rows ? ($rows->[0]{INTERVAL} // "?") : "no_data") . "s");
        foreach my $row (@$rows) {
          next if !defined $row->{DATETIME};
          my $timestamp = str2time($row->{DATETIME}, "UTC");
          next if !Xormon::isdigit($timestamp);
          if (Xormon::isdigit($row->{READ_TOTAL_RESPONSE})) {
            $resp_acc{$timestamp}{read_total} += $row->{READ_TOTAL_RESPONSE};
          }
          if (Xormon::isdigit($row->{READ_IO_COUNT})) {
            $resp_acc{$timestamp}{read_io} += $row->{READ_IO_COUNT};
          }
          if (Xormon::isdigit($row->{WRITE_TOTAL_RESPONSE})) {
            $resp_acc{$timestamp}{write_total} += $row->{WRITE_TOTAL_RESPONSE};
          }
          if (Xormon::isdigit($row->{WRITE_IO_COUNT})) {
            $resp_acc{$timestamp}{write_io} += $row->{WRITE_IO_COUNT};
          }
        }
      }
    }
  }

  # Apply weighted average response times to device entry
  foreach my $timestamp (keys %resp_acc) {
    next if !exists $performance_data{$st_type}{$section}{$st_serial}{$timestamp};
    my $r = $resp_acc{$timestamp};
    if (($r->{read_io} // 0) > 0) {
      $performance_data{$st_type}{$section}{$st_serial}{$timestamp}{resp_t_r} = sprintf("%.3f", $r->{read_total} / $r->{read_io} / 1000);
    }
    if (($r->{write_io} // 0) > 0) {
      $performance_data{$st_type}{$section}{$st_serial}{$timestamp}{resp_t_w} = sprintf("%.3f", $r->{write_total} / $r->{write_io} / 1000);
    }
    my $total_io   = ($r->{read_io}    // 0) + ($r->{write_io}    // 0);
    my $total_resp = ($r->{read_total} // 0) + ($r->{write_total} // 0);
    if ($total_io > 0) {
      $performance_data{$st_type}{$section}{$st_serial}{$timestamp}{resp_t} = sprintf("%.3f", $total_resp / $total_io / 1000);
    }
  }
  my ($dev_cap_total, $dev_cap_free, $dev_cap_used) = (0, 0, 0);
  my %cap_pools = get_data_pool_capacity(0);
  foreach my $pool_uid (keys %cap_pools) {
    $dev_cap_total += $cap_pools{$pool_uid}{capacity_total} if Xormon::isdigit($cap_pools{$pool_uid}{capacity_total});
    $dev_cap_free  += $cap_pools{$pool_uid}{capacity_free}  if Xormon::isdigit($cap_pools{$pool_uid}{capacity_free});
    $dev_cap_used  += $cap_pools{$pool_uid}{capacity_used}  if Xormon::isdigit($cap_pools{$pool_uid}{capacity_used});
  }
  if ($dev_cap_total > 0) {
    foreach my $ts (keys %{$performance_data{$st_type}{$section}{$st_serial}}) {
      $performance_data{$st_type}{$section}{$st_serial}{$ts}{capacity_total} = $dev_cap_total;
      $performance_data{$st_type}{$section}{$st_serial}{$ts}{capacity_free}  = $dev_cap_free;
      $performance_data{$st_type}{$section}{$st_serial}{$ts}{capacity_used}  = $dev_cap_used;
    }
  }
  #print Dumper \$performance_data{$st_type}{$section};
}

#sub set_data_device_dv {
#  my $section = "device";
#
#  my $now       = time();
#  my $end_ts    = $now - ($now % 300);
#  my $start_ts  = $end_ts - 1800;
#  my $start_str = POSIX::strftime("%Y%m%d_%H%M%S", localtime($start_ts));
#  my $end_str   = POSIX::strftime("%Y%m%d_%H%M%S", localtime($end_ts));
#
#  my $sf    = $serial_number ? "*raidStorage[=name rx $serial_number]/" : "";
#  my $query = "${sf}raidStorage[\@totalIOPS rx b .*][\@readIOPS rx b .*][\@writeIOPS rx b .*]"
#            . "[\@transferRate rx b .*][\@readTransRate rx b .*][\@writeTransRate rx b .*]"
#            . "[\@readHit rx b .*]";
#
#  my $data = cmd_detail_view($query, $start_str, $end_str, "DV-raidStorage-$serial_number", 1);
#  return if !defined $data || $data eq "" || ref($data->{result}) ne "ARRAY";
#
#  my %METRIC_MAP = (
#    totalIOPS      => { key => "io_rate",     conv => sub { sprintf("%.0f", $_[0])        } },
#    readIOPS       => { key => "read_io",     conv => sub { sprintf("%.0f", $_[0])        } },
#    writeIOPS      => { key => "write_io",    conv => sub { sprintf("%.0f", $_[0])        } },
#    transferRate   => { key => "data_rate",   conv => sub { sprintf("%.0f", $_[0] * 1000) } },
#    readTransRate  => { key => "read",        conv => sub { sprintf("%.0f", $_[0] * 1000) } },
#    writeTransRate => { key => "write",       conv => sub { sprintf("%.0f", $_[0] * 1000) } },
#    readHit        => { key => "r_cache_hit", conv => sub { sprintf("%.2f", $_[0])        } },
#  );
#
#  foreach my $entry (@{$data->{result}}) {
#    my $sig = $entry->{signature} // next;
#    # "raidStorage#414716"
#    next if $sig !~ /^raidStorage#/;
#
#    my $timestamp = dv_last_timestamp($entry->{totalIOPS});
#    next if !defined $timestamp;
#    if (!$enviroment) { $timestamp = $dev_timestamp; }
#
#    foreach my $dv_key (keys %METRIC_MAP) {
#      my $val = dv_last_value($entry->{$dv_key});
#      next if !Xormon::isdigit($val);
#      my $m = $METRIC_MAP{$dv_key};
#      $performance_data{$st_type}{$section}{$st_serial}{$timestamp}{ $m->{key} } = $m->{conv}->($val);
#    }
#  }
#  my ($dev_cap_total, $dev_cap_free, $dev_cap_used) = (0, 0, 0);
#  my %cap_pools = get_data_pool_capacity(0);
#  foreach my $pool_uid (keys %cap_pools) {
#    $dev_cap_total += $cap_pools{$pool_uid}{capacity_total} if Xormon::isdigit($cap_pools{$pool_uid}{capacity_total});
#    $dev_cap_free  += $cap_pools{$pool_uid}{capacity_free}  if Xormon::isdigit($cap_pools{$pool_uid}{capacity_free});
#    $dev_cap_used  += $cap_pools{$pool_uid}{capacity_used}  if Xormon::isdigit($cap_pools{$pool_uid}{capacity_used});
#  }
#  if ($dev_cap_total > 0) {
#    foreach my $ts (keys %{$performance_data{$st_type}{$section}{$st_serial}}) {
#      $performance_data{$st_type}{$section}{$st_serial}{$ts}{capacity_total} = $dev_cap_total;
#      $performance_data{$st_type}{$section}{$st_serial}{$ts}{capacity_free}  = $dev_cap_free;
#      $performance_data{$st_type}{$section}{$st_serial}{$ts}{capacity_used}  = $dev_cap_used;
#    }
#  }
#  $logger->info("set_data_device_dv: loaded device data from Detail View");
#  #print Dumper \%out;
#}
#
sub set_data_port_conf {
  my $data = cmd_cfgmgr("$prefix_url/ports","GET","ports",1,"");
  my %result = VSPGCommon::set_data_port_conf($data, $st_serial);
  @configuration_data{keys %result} = values %result;
}

sub get_status {
  my $rc = shift;
  my $task = shift;
  if ($rc eq "201" || $rc eq "200") {
    $logger->info("Task for $task ".$cfg->{hostalias}." is done. Status: successful ($rc)");
    return "successful";
  } elsif ($rc eq "401") {
    $logger->error("Task for $task ".$cfg->{hostalias}." is done. Status: unauthorized ($rc)");
    return "unauthorized";
  } else {
    $logger->error("Task for $task ".$cfg->{hostalias}." is done. Status: error ($rc)");
    return "error";
  }
}

sub build_hg_name_mapping {
  my $data = cmd_cfgmgr("$prefix_url/host-groups","GET","host_groups",1,"");
  return if $data eq "" || ref($data->{data}) ne "ARRAY";
  foreach my $hg ( @{ $data->{data} } ) {
    if ( defined $hg->{hostGroupId} && defined $hg->{hostGroupName} ) {
      $hg_name_by_id{$hg->{hostGroupId}} = $hg->{hostGroupName};
    }
  }
}

sub set_data_volume_conf {
  my $data = cmd_cfgmgr("$prefix_url/ldevs?count=16384&ldevOption=defined", "GET", "ldevs", 1, "");
  my ($conf_ref, undef) = VSPGCommon::set_data_volume_conf($data, $st_serial, $performance_data{$st_type}{pool}, \&get_volume_uuid);
  @configuration_data{keys %{$conf_ref}} = values %{$conf_ref};
  return if $data eq "" || ref($data->{data}) ne "ARRAY";
  foreach my $volume ( @{ $data->{data} } ) {
    my $id  = $volume->{ldevId} // next;
    my $uid = Xormon::create_hash_key($st_serial . "volume" . VSPGCommon::get_hexa_volume($id));
    my $ports = $volume->{ports};
    next unless defined $ports && ref($ports) eq "ARRAY";
    foreach my $hg (@$ports) {
      my $port_id = $hg->{portId};
      my $hg_num  = $hg->{hostGroupNumber};
      next unless defined $port_id && defined $hg_num;
      my $name = $hg_name_by_id{"$port_id,$hg_num"};
      if (defined $name && $name ne "") {
        push(@{$volumes{$uid}{host_group}}, $name);
      }
    }
  }
}

sub get_volume_uuid{
  my $volume_id = shift;
  my $file = "$debug_data/ldev-$volume_id.json";
  my $run = 1;
  if (-f $file ){
    my $mtime     = ( stat($file) )[9];
    if (time() - $mtime > 604800){
      unlink($file);
    }
    else{$run = 0;}
  }
  my $data = cmd_cfgmgr("$prefix_url/ldevs/$volume_id","GET","ldev-$volume_id",$run,"");
  if ($data eq ""){
    return "";
  }
  if (defined $data->{naaId}){
    return uc($data->{naaId});
  }
  elsif($run == 0){
    my $data = cmd_cfgmgr("$prefix_url/ldevs/$volume_id","GET","ldev-$volume_id",1,"");
    if (defined $data->{naaId}){
      return uc($data->{naaId});
    }
  }
  return "";
}

sub set_data_pool_conf {
  my %data     = get_data_pool_capacity(1);
  my $conf_ref = VSPGCommon::set_data_pool_conf(\%data, $st_serial, $performance_data{$st_type}{pool});
  foreach my $pool ( keys %{$conf_ref} ) {
    @{$configuration_data{$pool}}{keys %{$conf_ref->{$pool}}} = values %{$conf_ref->{$pool}};
  }
}

sub aggregate_pool_from_volumes {
  my $section     = "pool";
  my $vol_section = "volume";

  return unless defined $performance_data{$st_type}{$vol_section};

  my @neg1_vols = grep { ($volumes{$_}{pool} // -1) == -1 }
                  keys %{$performance_data{$st_type}{$vol_section}};
  return unless @neg1_vols;

  my $pool_uid = Xormon::create_hash_key($st_serial . $section . "-1");

  my (%rt_sum, %rt_cnt, %rt_r_sum, %rt_r_cnt, %rt_w_sum, %rt_w_cnt);

  foreach my $vol_uid (@neg1_vols) {
    foreach my $ts (keys %{$performance_data{$st_type}{$vol_section}{$vol_uid}}) {
      my $vd = $performance_data{$st_type}{$vol_section}{$vol_uid}{$ts};

      for my $m (qw(io_rate read_io write_io read write data_rate io_rate_b)) {
        if (Xormon::isdigit($vd->{$m})) {
          $performance_data{$st_type}{$section}{$pool_uid}{$ts}{$m} += $vd->{$m};
        }
      }

      if (Xormon::isdigit($vd->{resp_t}) && Xormon::isdigit($vd->{io_rate}) && $vd->{io_rate} > 0) {
        $rt_sum{$ts} += $vd->{resp_t} * $vd->{io_rate};
        $rt_cnt{$ts} += $vd->{io_rate};
      }
      if (Xormon::isdigit($vd->{resp_t_r}) && Xormon::isdigit($vd->{read_io}) && $vd->{read_io} > 0) {
        $rt_r_sum{$ts} += $vd->{resp_t_r} * $vd->{read_io};
        $rt_r_cnt{$ts} += $vd->{read_io};
      }
      if (Xormon::isdigit($vd->{resp_t_w}) && Xormon::isdigit($vd->{write_io}) && $vd->{write_io} > 0) {
        $rt_w_sum{$ts} += $vd->{resp_t_w} * $vd->{write_io};
        $rt_w_cnt{$ts} += $vd->{write_io};
      }
    }
  }

  return unless defined $performance_data{$st_type}{$section}{$pool_uid};

  foreach my $ts (keys %{$performance_data{$st_type}{$section}{$pool_uid}}) {
    $performance_data{$st_type}{$section}{$pool_uid}{$ts}{resp_t}   = sprintf("%.3f", $rt_sum{$ts}   / $rt_cnt{$ts})   if $rt_cnt{$ts};
    $performance_data{$st_type}{$section}{$pool_uid}{$ts}{resp_t_r} = sprintf("%.3f", $rt_r_sum{$ts} / $rt_r_cnt{$ts}) if $rt_r_cnt{$ts};
    $performance_data{$st_type}{$section}{$pool_uid}{$ts}{resp_t_w} = sprintf("%.3f", $rt_w_sum{$ts} / $rt_w_cnt{$ts}) if $rt_w_cnt{$ts};
  }

  # Drop synthetic pool if no IO across all timestamps
  my $has_io = 0;
  foreach my $ts (keys %{$performance_data{$st_type}{$section}{$pool_uid}}) {
    for my $m (qw(io_rate read_io write_io)) {
      if (Xormon::isdigit($performance_data{$st_type}{$section}{$pool_uid}{$ts}{$m}) &&
          $performance_data{$st_type}{$section}{$pool_uid}{$ts}{$m} > 0) {
        $has_io = 1; last;
      }
    }
    last if $has_io;
  }
  if (!$has_io) {
    delete $performance_data{$st_type}{$section}{$pool_uid};
    return;
  }

  $logger->info("aggregate_pool_from_volumes: synthetic pool uid=$pool_uid created from " . scalar(@neg1_vols) . " volume(s)");
}

sub aggregate_pool_io_rate_b_from_volumes {
  my $section     = "pool";
  my $vol_section = "volume";

  return unless defined $performance_data{$st_type}{$vol_section};
  return unless defined $performance_data{$st_type}{$section};

  foreach my $vol_uid (keys %{$performance_data{$st_type}{$vol_section}}) {
    my $pool_id = $volumes{$vol_uid}{pool} // -1;
    next if $pool_id == -1;
    my $pool_uid = Xormon::create_hash_key($st_serial . $section . $pool_id);
    next unless defined $performance_data{$st_type}{$section}{$pool_uid};
    # io_rate_b is constant per volume (hourly LDSX value, same across all LDS timestamps)
    my $io_rate_b;
    for my $ts (keys %{$performance_data{$st_type}{$vol_section}{$vol_uid}}) {
      my $v = $performance_data{$st_type}{$vol_section}{$vol_uid}{$ts}{io_rate_b};
      if (Xormon::isdigit($v)) { $io_rate_b = $v; last; }
    }
    next unless defined $io_rate_b;
    foreach my $ts (keys %{$performance_data{$st_type}{$section}{$pool_uid}}) {
      $performance_data{$st_type}{$section}{$pool_uid}{$ts}{io_rate_b} += $io_rate_b;
    }
  }
}

sub set_data_synthetic_pool_conf {
  my $section  = "pool";
  my $pool_uid = Xormon::create_hash_key($st_serial . $section . "-1");

  return unless defined $performance_data{$st_type}{$section}{$pool_uid};

  $configuration_data{$pool_uid}{label} = "GAD_unknown";
  $configuration_data{$pool_uid}{TYPE}  = $section;
  $configuration_data{$pool_uid}{id}    = "-1";

  # Create minimal conf entries for pool=-1 volumes not found in ldevs.json
  my $vol_section = "volume";
  foreach my $vol_uid (keys %{$performance_data{$st_type}{$vol_section} // {}}) {
    next if ($volumes{$vol_uid}{pool} // -1) != -1;
    next if defined $configuration_data{$vol_uid};
    my $ldev_id = $volumes{$vol_uid}{ldev_id} // $vol_uid;
    $configuration_data{$vol_uid}{label} = $ldev_id;
    $configuration_data{$vol_uid}{TYPE}  = $vol_section;
    push @{$configuration_data{$vol_uid}{parents}}, $pool_uid;
  }
}

sub print_subsystem{
  my $section = shift;
  my @keys = grep { ($configuration_data{$_}{TYPE} // "") eq $section } keys %configuration_data;
  my %subset;
  @subset{@keys} = @configuration_data{@keys};
  print Dumper \%subset;
}

sub set_architecture{

  my %device_arch = (
    "item_id" => $cfg->{'hostcfg_id'},
    "label" => $cfg->{'hostalias'},
    "hw_type" => $st_type,
    "subsystem" => "device",
    "parents" => [],
    "hostcfg_id" => $cfg->{'hostcfg_id'}
  );
  push(@architecture, \%device_arch);
  foreach my $uid (keys %configuration_data){
    my $name = $configuration_data{$uid}{label};
    my $type = $configuration_data{$uid}{TYPE};
    if (!defined $name || !defined $type){
      if ($uid eq $st_serial){next;}
      delete $configuration_data{$uid};
      $logger->error("Element $uid has not label or type!");
      next;
    }
    my @children = ();
    my @parents = ();
    if (defined $configuration_data{$uid}{children}){
      @children = @{$configuration_data{$uid}{children}};
      my @child = ();
      foreach my $child (@children){
        if (defined $configuration_data{$child}){
	        push(@child,$child);
	      }
      }
      ## delete children and parent from item_properties
      @children = @child;
      delete $configuration_data{$uid}{children};
    }
    if (defined $configuration_data{$uid}{parents}){
      @parents = @{$configuration_data{$uid}{parents}};
      my @par = ();
      foreach my $parent (@parents){
        if (defined $configuration_data{$parent}){
          push(@par,$parent);
        }
      }
      @parents = @par;
      delete $configuration_data{$uid}{parents};
    }
    #print Dumper \@children;
    #print Dumper \@parents;
    my %arch = (
      "item_id" => $uid,
      "label" => $name,
      "hw_type" => $st_type,
      "subsystem" => $type,
      "hostcfg_id" => $cfg->{'hostcfg_id'},
      "parents" => [$cfg->{'hostcfg_id'}]
      );
    if (@parents){
      push(@{$arch{parents}},@parents);
    }
    if (@children){
      push(@{$arch{children}},@children);
    }
    if (($type eq "port" || $type eq "volume") && defined $configuration_data{$uid}{wwn}){
      # WWN for mapping
      $arch{wwn} = Xormon::formatWWN($configuration_data{$uid}{wwn});
      $configuration_data{$uid}{wwn} = Xormon::formatWWN($configuration_data{$uid}{wwn});
    }
    push(@architecture, \%arch);

  }
  #save configuration
  my @keys = ("serial", "version", "model", "ctla", "machine_name", "ctlb", "ip_address");
  foreach my $key (@keys){
    if (defined $cfg->{$key}){
      if ($key eq "machine_name"){
        $configuration_data{$cfg->{'hostcfg_id'}}{"node_name"} = $cfg->{$key};
      }
      else{
        $configuration_data{$cfg->{'hostcfg_id'}}{$key} = $cfg->{$key};
      }
    }
  }

  #event log
  if (@health_status){
    $configuration_data{$cfg->{'hostcfg_id'}}{alerts} = encode_json(\@health_status);
  }
  VSPGCommon::delete_unnecessary_items(\%configuration_data, $cfg->{'hostcfg_id'});
  my $rc = $xormon->saveArchitecture(\@architecture);
  my $status_architecture = get_status($rc, "saveArchitecture");

  $rc = $xormon->saveConfJSON(\%configuration_data);
  my $status_configuration = get_status($rc, "saveConfJSON (configuration)");

  $rc = $xormon->saveStatus(\@hs_global);
  my $status_health = get_status($rc, "health status");

  ## Save snapshots
  my $status_snapshot = "successful";
  if (keys %snapshots){
    $rc = $xormon->saveSnapshots(\%snapshots);
    $status_snapshot = get_status($rc,"snapshoting");
  }

  ## Save mirrors
  my $status_mirror = "successful";
  if (keys %mirrors){
    $rc = $xormon->saveMirrors(\%mirrors);
    $status_mirror = get_status($rc,"mirroring");
  }

  my $status_local_mirror_configuration = "successful";
  if (@local_mirrors){
    my %new;
    $new{$cfg->{'hostcfg_id'}}{'localmirror'} = encode_json(\@local_mirrors);
    $rc = $xormon->saveCustomTable( \%new );
    $status_local_mirror_configuration = get_status($rc,"local mirror configuration");
  }
  my $status_journal = "successful";
  if (@journals){
    my %new;
    $new{$cfg->{'hostcfg_id'}}{'journal'} = encode_json(\@journals);
    $rc = $xormon->saveCustomTable( \%new );
    $status_journal = get_status($rc,"journal configuration");
  }
  my $status_quorum_disk = "successful";
  if (@quorum_disks){
    my %new;
    $new{$cfg->{'hostcfg_id'}}{'quorum_disk'} = encode_json(\@quorum_disks);
    $rc = $xormon->saveCustomTable( \%new );
    $status_quorum_disk = get_status($rc,"quorum disks configuration");
  }
  my $status_remote_path_group = "successful";
  if (@remote_path_group){
    my %new;
    $new{$cfg->{'hostcfg_id'}}{'remote_path_group'} = encode_json(\@remote_path_group);
    $rc = $xormon->saveCustomTable( \%new );
    $status_remote_path_group = get_status($rc,"remote path group configuration");
  }
  return {
    architecture               => $status_architecture,
    configuration              => $status_configuration,
    health                     => $status_health,
    snapshot                   => $status_snapshot,
    mirror                     => $status_mirror,
    local_mirror               => $status_local_mirror_configuration,
    journal                    => $status_journal,
    quorum                     => $status_quorum_disk,
    remote_path_group          => $status_remote_path_group
  };
}

sub normalize_timestamps {
  if (!$enviroment) {
    # Collect all unique sorted timestamps across all data
    my %all_ts;
    foreach my $type (keys %performance_data) {
      foreach my $section (keys %{$performance_data{$type}}) {
        foreach my $uid (keys %{$performance_data{$type}{$section}}) {
          $all_ts{$_} = 1 for grep { Xormon::isdigit($_) } keys %{$performance_data{$type}{$section}{$uid}};
        }
      }
    }
    my @sorted_ts = sort { $a <=> $b } keys %all_ts;

    # Determine window size from sample interval (e.g. 60s -> 5 samples, 300s -> 1)
    my $interval    = (@sorted_ts >= 2) ? ($sorted_ts[1] - $sorted_ts[0]) : 300;
    my $window_size = ($interval > 0 && $interval < 300) ? int(300 / $interval) : 1;

    # Split into windows of $window_size consecutive timestamps
    my @windows;
    for (my $i = 0; $i < @sorted_ts; $i += $window_size) {
      my $end = $i + $window_size - 1;
      $end = $#sorted_ts if $end > $#sorted_ts;
      push @windows, [@sorted_ts[$i..$end]];
    }

    # Read current window index from index.txt
    my $index_file = "$performance_data_store/index.txt";
    my $idx = 0;
    if (-f $index_file) {
      open(my $fh, '<', $index_file);
      chomp(my $line = <$fh> // "0");
      close $fh;
      $idx = ($line =~ /^\d+$/) ? $line + 0 : 0;
    }
    $idx = 0 if !@windows || $idx >= @windows;

    my @sel_ts  = @{$windows[$idx]};
    my %sel_set = map { $_ => 1 } @sel_ts;
    my $new_idx = ($idx + 1 >= @windows) ? 0 : $idx + 1;
    {
      open(my $fh, '>', $index_file) or $logger->error("Cannot write $index_file: $!");
      print $fh $new_idx;
      close $fh;
    }
    $logger->info("Dev window: idx=$idx/" . scalar(@windows) . " sel=[$sel_ts[0]..$sel_ts[-1]] next_idx=$new_idx");

    # Average the selected 5 samples per entity into $dev_timestamp
    my %new_perf;
    my %cnt_perf;
    my %fmt_perf;
    foreach my $type (keys %performance_data) {
      foreach my $section (keys %{$performance_data{$type}}) {
        foreach my $uid (keys %{$performance_data{$type}{$section}}) {
          foreach my $ts (keys %{$performance_data{$type}{$section}{$uid}}) {
            next if !$sel_set{$ts};
            foreach my $metric (keys %{$performance_data{$type}{$section}{$uid}{$ts}}) {
              my $val = $performance_data{$type}{$section}{$uid}{$ts}{$metric};
              if (defined $val && $val =~ /^-?[\d.]+$/) {
                $new_perf{$type}{$section}{$uid}{$dev_timestamp}{$metric} //= 0;
                $new_perf{$type}{$section}{$uid}{$dev_timestamp}{$metric} += $val;
                $cnt_perf{$type}{$section}{$uid}{$metric}++;
                $fmt_perf{$type}{$section}{$uid}{$metric} //= ($val =~ /\.(\d+)$/) ? length($1) : 0;
              } else {
                $new_perf{$type}{$section}{$uid}{$dev_timestamp}{$metric} //= $val;
              }
            }
          }
        }
      }
    }
    # Divide sums by count to get averages, preserve original decimal precision
    foreach my $type (keys %new_perf) {
      foreach my $section (keys %{$new_perf{$type}}) {
        foreach my $uid (keys %{$new_perf{$type}{$section}}) {
          foreach my $ts (keys %{$new_perf{$type}{$section}{$uid}}) {
            foreach my $metric (keys %{$new_perf{$type}{$section}{$uid}{$ts}}) {
              my $cnt = $cnt_perf{$type}{$section}{$uid}{$metric} // 0;
              next if $cnt == 0;
              my $avg = $new_perf{$type}{$section}{$uid}{$ts}{$metric} / $cnt;
              my $dp  = $fmt_perf{$type}{$section}{$uid}{$metric} // 0;
              $new_perf{$type}{$section}{$uid}{$ts}{$metric} = sprintf("%.*f", $dp, $avg);
            }
          }
        }
      }
    }
    %performance_data = %new_perf;
    return;
  }

  # Production: collect all timestamps, group into 300s windows, average each window
  my %all_ts;
  foreach my $type (keys %performance_data) {
    foreach my $section (keys %{$performance_data{$type}}) {
      foreach my $uid (keys %{$performance_data{$type}{$section}}) {
        $all_ts{$_} = 1 for grep { Xormon::isdigit($_) } keys %{$performance_data{$type}{$section}{$uid}};
      }
    }
  }
  my @sorted_ts   = sort { $a <=> $b } keys %all_ts;
  my $interval    = (@sorted_ts >= 2) ? ($sorted_ts[1] - $sorted_ts[0]) : 300;
  my $window_size = ($interval > 0 && $interval < 300) ? int(300 / $interval) : 1;

  # Build map: original ts -> output ts (last ts of its window, rounded to 300s)
  my %ts_to_bucket;
  for (my $i = 0; $i < @sorted_ts; $i++) {
    my $bucket_ts = $sorted_ts[int($i / $window_size) * $window_size + $window_size - 1] // $sorted_ts[-1];
    $ts_to_bucket{$sorted_ts[$i]} = int($bucket_ts / 300) * 300;
  }

  my %new_perf;
  my %cnt_perf;
  my %fmt_perf;
  foreach my $type (keys %performance_data) {
    foreach my $section (keys %{$performance_data{$type}}) {
      foreach my $uid (keys %{$performance_data{$type}{$section}}) {
        foreach my $ts (keys %{$performance_data{$type}{$section}{$uid}}) {
          my $new_ts = $ts_to_bucket{$ts} // int($ts / 300) * 300;
          foreach my $metric (keys %{$performance_data{$type}{$section}{$uid}{$ts}}) {
            my $val = $performance_data{$type}{$section}{$uid}{$ts}{$metric};
            if (Xormon::isdigit($val)) {
              $new_perf{$type}{$section}{$uid}{$new_ts}{$metric} //= 0;
              $new_perf{$type}{$section}{$uid}{$new_ts}{$metric} += $val;
              $cnt_perf{$type}{$section}{$uid}{$new_ts}{$metric}++;
              $fmt_perf{$type}{$section}{$uid}{$metric} //= ($val =~ /\.(\d+)$/) ? length($1) : 0;
            } else {
              $new_perf{$type}{$section}{$uid}{$new_ts}{$metric} //= $val;
            }
          }
        }
      }
    }
  }
  foreach my $type (keys %new_perf) {
    foreach my $section (keys %{$new_perf{$type}}) {
      foreach my $uid (keys %{$new_perf{$type}{$section}}) {
        foreach my $ts (keys %{$new_perf{$type}{$section}{$uid}}) {
          foreach my $metric (keys %{$new_perf{$type}{$section}{$uid}{$ts}}) {
            my $cnt = $cnt_perf{$type}{$section}{$uid}{$ts}{$metric} // 0;
            next if $cnt <= 1;
            my $avg = $new_perf{$type}{$section}{$uid}{$ts}{$metric} / $cnt;
            my $dp  = $fmt_perf{$type}{$section}{$uid}{$metric} // 0;
            $new_perf{$type}{$section}{$uid}{$ts}{$metric} = sprintf("%.*f", $dp, $avg);
          }
        }
      }
    }
  }
  %performance_data = %new_perf;
}

sub delete_empty_metrics {
  my $first_time = "";
  foreach my $type (keys %{$performance_data{$st_type}}) {
    foreach my $uid (keys %{$performance_data{$st_type}{$type}}) {
      foreach my $time (keys %{$performance_data{$st_type}{$type}{$uid}}) {
        foreach my $item (keys %{$performance_data{$st_type}{$type}{$uid}{$time}}) {
          if (!Xormon::isdigit($performance_data{$st_type}{$type}{$uid}{$time}{$item}) || $performance_data{$st_type}{$type}{$uid}{$time}{$item} < 0) {
            delete $performance_data{$st_type}{$type}{$uid}{$time}{$item};
          }
          if ($item =~ m/numerator|denominator/ || (($item eq "type" || $item eq "count") && $type eq "raid_group")) {
            delete $performance_data{$st_type}{$type}{$uid}{$time}{$item};
          }
        }
      }
      my $time = ((sort keys %{$performance_data{$st_type}{$type}{$uid}})[-1]);
      if ($first_time eq "" && Xormon::isdigit($time)) {
        $first_time = $time;
      }
      if (Xormon::isdigit($first_time) && Xormon::isdigit($time) && $time < $first_time) {
        $first_time = $time;
      }
    }
  }
  if (Xormon::isdigit($first_time)) {
    $service_data_out->{last_perf_timestamp} = $first_time;
  } else {
    if (Xormon::isdigit($service_data_in->{last_perf_timestamp})) {
      $service_data_out->{last_perf_timestamp} = $service_data_in->{last_perf_timestamp};
    }
  }
  my $section = "raid_group";
  if (defined $performance_data{$st_type}{$section}) {
    foreach my $uid (keys %{$performance_data{$st_type}{$section}}) {
      foreach my $timestamp (keys %{$performance_data{$st_type}{$section}{$uid}}) {
        if (!defined $performance_data{$st_type}{$section}{$uid}{$timestamp}{"io_rate"} || (Xormon::isdigit($performance_data{$st_type}{$section}{$uid}{$timestamp}{"io_rate"}) && $performance_data{$st_type}{$section}{$uid}{$timestamp}{"io_rate"} == 0)) {
          delete $performance_data{$st_type}{$section}{$uid}{$timestamp};
          next;
        }
      }
      if (keys %{$performance_data{$st_type}{$section}{$uid}} == 0) {
        delete $performance_data{$st_type}{$section}{$uid};
      }
    }
  }
  # Delete volume UIDs with pool=-1 (pool backing volumes) that have no IO load
  my $vol_section = "volume";
  if (defined $performance_data{$st_type}{$vol_section}) {
    foreach my $uid (keys %{$performance_data{$st_type}{$vol_section}}) {
      next if ($volumes{$uid}{pool} // -1) != -1;
      my $has_load = 0;
      foreach my $ts (keys %{$performance_data{$st_type}{$vol_section}{$uid}}) {
        foreach my $metric (qw(io_rate read_io write_io read write)) {
          my $v = $performance_data{$st_type}{$vol_section}{$uid}{$ts}{$metric};
          if (Xormon::isdigit($v) && $v > 0) { $has_load = 1; last; }
        }
        last if $has_load;
      }
      delete $performance_data{$st_type}{$vol_section}{$uid} if !$has_load;
    }
  }

  if (keys %{$performance_data{$st_type}{$section}} == 0) {
    delete $performance_data{$st_type}{$section};
    return;
  }
}

sub calculate_missing_metrics {
  my $item_total        = "capacity_total";
  my $item_used         = "capacity_used";
  my $item_used_percent = "capacity_used_percent";

  foreach my $type (keys %{$performance_data{$st_type}}) {
    foreach my $uid (keys %{$performance_data{$st_type}{$type}}) {
      foreach my $time (keys %{$performance_data{$st_type}{$type}{$uid}}) {
        if (Xormon::isdigit($performance_data{$st_type}{$type}{$uid}{$time}{$item_total}) && Xormon::isdigit($performance_data{$st_type}{$type}{$uid}{$time}{$item_used})) {
          if ($performance_data{$st_type}{$type}{$uid}{$time}{$item_total} == 0) {
            $performance_data{$st_type}{$type}{$uid}{$time}{$item_used_percent} = 0;
          } else {
            my $pom = ($performance_data{$st_type}{$type}{$uid}{$time}{$item_used} / $performance_data{$st_type}{$type}{$uid}{$time}{$item_total}) * 100;
            $performance_data{$st_type}{$type}{$uid}{$time}{$item_used_percent} = VSPGCommon::round($pom, 2);
          }
        }
        if (Xormon::isdigit($performance_data{$st_type}{$type}{$uid}{$time}{data_rate}) && Xormon::isdigit($performance_data{$st_type}{$type}{$uid}{$time}{io_rate}) && $performance_data{$st_type}{$type}{$uid}{$time}{io_rate} > 0) {
          $performance_data{$st_type}{$type}{$uid}{$time}{block_size} = VSPGCommon::round($performance_data{$st_type}{$type}{$uid}{$time}{data_rate} / $performance_data{$st_type}{$type}{$uid}{$time}{io_rate});
        }
        if (Xormon::isdigit($performance_data{$st_type}{$type}{$uid}{$time}{io_rate}) && $performance_data{$st_type}{$type}{$uid}{$time}{io_rate} == 0) {
          $performance_data{$st_type}{$type}{$uid}{$time}{block_size} = 0;
        }
        if (Xormon::isdigit($performance_data{$st_type}{$type}{$uid}{$time}{read}) && Xormon::isdigit($performance_data{$st_type}{$type}{$uid}{$time}{read_io}) && $performance_data{$st_type}{$type}{$uid}{$time}{read_io} > 0) {
          $performance_data{$st_type}{$type}{$uid}{$time}{block_size_r} = VSPGCommon::round($performance_data{$st_type}{$type}{$uid}{$time}{read} / $performance_data{$st_type}{$type}{$uid}{$time}{read_io});
        }
        if (Xormon::isdigit($performance_data{$st_type}{$type}{$uid}{$time}{read_io}) && $performance_data{$st_type}{$type}{$uid}{$time}{read_io} == 0) {
          $performance_data{$st_type}{$type}{$uid}{$time}{block_size_r} = 0;
        }
        if (Xormon::isdigit($performance_data{$st_type}{$type}{$uid}{$time}{write}) && Xormon::isdigit($performance_data{$st_type}{$type}{$uid}{$time}{write_io}) && $performance_data{$st_type}{$type}{$uid}{$time}{write_io} > 0) {
          $performance_data{$st_type}{$type}{$uid}{$time}{block_size_w} = VSPGCommon::round($performance_data{$st_type}{$type}{$uid}{$time}{write} / $performance_data{$st_type}{$type}{$uid}{$time}{write_io});
        }
        if (Xormon::isdigit($performance_data{$st_type}{$type}{$uid}{$time}{write_io}) && $performance_data{$st_type}{$type}{$uid}{$time}{write_io} == 0) {
          $performance_data{$st_type}{$type}{$uid}{$time}{block_size_w} = 0;
        }
      }
    }
  }
}


sub set_data_node_conf {
  my $data     = cmd_cfgmgr("$prefix_url/components/instance","GET","nodes",1,"");
  my $conf_ref = VSPGCommon::set_data_node_conf($data, $st_serial);
  @configuration_data{keys %{$conf_ref}} = values %{$conf_ref};
}

sub set_data_node{
  my $section = "node";
  my $section_port = "port";
  my $cmd = "$prefix_url/components/instance";
  my $data = cmd_cfgmgr($cmd,"GET","nodes",0,"");
  if ($data eq "" || ref($data->{ctls}) ne "ARRAY"){return;}
  foreach my $node (@{$data->{ctls}}){
    my $local       = $node->{location};
    my $temperature = $node->{temperature};
    if (!defined $local || $local eq "" || !Xormon::isdigit($temperature)){next;}
    my $uid = Xormon::create_hash_key($st_serial.$section.$local);
    foreach my $port_id (keys %{$performance_data{$st_type}{$section_port}}){
      foreach my $timestamp (keys %{$performance_data{$st_type}{$section_port}{$port_id}}){
        $performance_data{$st_type}{$section}{$uid}{$timestamp}{"temperature"} = $temperature;
      }
      last;
    }
  }
  #print Dumper \$performance_data{$st_type}{$section};
}

sub set_data_host_conf{
  my $section = "host";
  my %host_groups;
  my $cmd        = "$prefix_url/host-groups";
  my $data       = cmd_cfgmgr($cmd,"GET","host_groups",1,"");
  my $count_query = 0;
  if ( $data eq "" || ref( $data->{data} ) ne "ARRAY" ) {return;}
  foreach my $hg ( @{ $data->{data} } ) {
    if ( defined $hg->{hostGroupId} && defined $hg->{hostGroupName} ) {
      $hg_name_by_id{$hg->{hostGroupId}} = $hg->{hostGroupName};
    }
  }
  foreach my $host_group ( @{ $data->{data} } ) {
    if ( defined $host_group->{hostGroupId} ) {
      my ( $port, $id ) = split( ",", $host_group->{hostGroupId} );
      if ( defined $port && defined $id ) {
        my $hosts = cmd_cfgmgr("$prefix_url/host-wwns?portId=$port&hostGroupNumber=$id", "GET", "host-wwns-$port-$id", 1, "" );
        $count_query++;
        if ($count_query == 60){
          logout_cfgmgr();

          if (!login_cfgmgr()){
            last;
          }
          $count_query = 0;
          ## logout and login
        }
        if ($hosts eq "" || ref( $hosts->{data} ) ne "ARRAY"){next;}
        my $host_group_alias = 0;
        foreach my $host (@{$hosts->{data}}){
          my $host_group_name = $host->{hostGroupName};
          my $host_wwn = $host->{hostWwn};
          my $host_name = $host->{wwnNickname};
          if (!defined $host_group_name || $host_group_name eq "" || !defined $host_wwn || $host_wwn eq ""){next;}

          $host_wwn = uc($host_wwn);
          if (!defined $host_name || $host_name eq "" || $host_name eq "-"){
            $host_name = $host_group_name;
            $host_group_alias = 1;
          }

          my $uid = Xormon::create_hash_key($st_serial.$section.$host_wwn);
          if (defined $configuration_data{$uid} && $configuration_data{$uid}{host_group_alias} == 0 && $host_group_alias == 1){
            $host_name = $configuration_data{$uid}{label}; # fix a bug (host group name must not overwrite host name)
            $host_group_alias = 0;
          }
          $configuration_data{$uid}{wwn} = $host_wwn;
          $configuration_data{$uid}{label} = $host_name;
          $configuration_data{$uid}{host_group_name} = $host_group_name;
          $configuration_data{$uid}{TYPE} = $section;
          $configuration_data{$uid}{host_group_alias} = $host_group_alias;
          my $host_group_uid = Xormon::create_hash_key($st_serial."host_group".$host_group_name);
          if (!defined $configuration_data{$uid}{parents} || !grep { $_ eq $host_group_uid } @{$configuration_data{$uid}{parents}}) {
            push(@{$configuration_data{$uid}{parents}},$host_group_uid);
          }
        }
        #print Dumper \$hosts;
      }
    }
  }
  #print Dumper \%volumes;
  foreach my $volume (keys %volumes){
    if (!defined $configuration_data{$volume} || !defined $performance_data{$st_type}{volume}{$volume}){
      next;
    }
    foreach my $hs_group (@{$volumes{$volume}{"host_group"}}){
      foreach my $uid (keys %configuration_data){
        if (!defined $configuration_data{$uid}{host_group_name}){next;}
        if ($hs_group eq $configuration_data{$uid}{host_group_name} && !grep( /^$volume$/, @{$configuration_data{$uid}{children}})){
          push(@{$configuration_data{$uid}{children}},$volume);
        }
      }
    }
  }
  #print Dumper \%configuration_data;
}

sub set_data_host_group_conf {
  my $data     = cmd_cfgmgr("$prefix_url/host-groups","GET","host_groups",0,"");
  my $conf_ref = VSPGCommon::set_data_host_group_conf($data, $st_serial);
  @configuration_data{keys %{$conf_ref}} = values %{$conf_ref};
}

sub set_data_device_conf{
  my $cmd          = "$prefix_url/storages";
  my $data         = cmd_cfgmgr($cmd, "GET", "storages", 1, "");
  if ( $data ne "" && defined $data->{data} && ref( $data->{data} ) eq "ARRAY" ) {
    foreach my $element ( @{ $data->{data} } ) {
      my $model     = $element->{model};
      my $ipa       = $element->{ctl1Ip};
      my $ipb       = $element->{ctl2Ip};
      my $serial    = $element->{serialNumber};
      my $device_id = $element->{storageDeviceId};
      if ( $cfg->{'exportRadio'} eq "manager" && $device_id ne $cfg->{'deviceID'}) { next; }
      if ( !defined $model )     { $model     = ""; }
      if ( !defined $ipa )       { $ipa       = ""; }
      if ( !defined $ipb )       { $ipb       = ""; }
      if ( !defined $serial )    { $serial    = ""; }
      if ( !defined $device_id ) { $device_id = ""; }
      $cfg->{serial} = $serial;
      if ($ipa eq ""){
        $ipa = $cfg->{node1Host};
      }
      if ($ipb eq "" && defined $cfg->{node2Host}){
        $ipb = $cfg->{node2Host};
      }

      $cfg->{"ctla"} = $ipa;
      $cfg->{"ctlb"} = $ipb;
      $cfg->{"device_id"} = $device_id;
      $cfg->{"machine_name"} = $storage_name;
      $cfg->{"model"} = $model;
      my $cmd                 = "v1/objects/storages/$device_id";
      my $export_tool_version = cmd_cfgmgr($cmd, "GET", "storages-$device_id", 1,"");

      if ( $export_tool_version ne "" && defined $export_tool_version->{dkcMicroVersion} ) {
        $cfg->{"version"} = $export_tool_version->{dkcMicroVersion};
      }
      my $export_tool_version_detail = cmd_cfgmgr("$prefix_url/storages/$device_id?detailInfoType=version", "GET", "version-detail",1,"");
      if ( $export_tool_version_detail ne "" && defined $export_tool_version_detail->{detailDkcMicroVersion} ) {
        $cfg->{"version"} = $export_tool_version_detail->{detailDkcMicroVersion};
      }
    }
  }
  $cmd  = "$prefix_url/snmp-settings/instance";
  $data = cmd_cfgmgr($cmd, "GET", "instance", 1, "");
  if ( $data ne "" && defined $data->{systemGroupInformation} && ref( $data->{systemGroupInformation} ) eq "HASH" ) {
    my $storage_name = $data->{systemGroupInformation}->{storageSystemName};
    if (defined $storage_name){
      $cfg->{"machine_name"} = $storage_name;

    }
  }
  $cfg->{'ip_address'} = join(',', grep { defined $_ && $_ ne "" } ($cfg->{"ctla"}, $cfg->{"ctlb"}));
}

sub set_data_cpu_conf {
  my $section = "cpu";
  foreach my $uid (keys %{$performance_data{$st_type}{$section}}) {
    my $mpu = $cpu_mpu{$uid}   // next;
    my $label = $cpu_label{$uid} // $uid;
    $configuration_data{$uid}{id}    = $label;
    $configuration_data{$uid}{label} = $label;
    $configuration_data{$uid}{TYPE}  = $section;
    my $cache_uid = Xormon::create_hash_key($st_serial . "cache" . $mpu);
    push(@{$configuration_data{$uid}{parents}}, $cache_uid);
  }
}

sub set_data_cache_conf {
  my $section = "cache";
  foreach my $uid (keys %{$performance_data{$st_type}{$section}}) {
    my $mpu = $cache_mpu{$uid} // next;
    $configuration_data{$uid}{id}    = $mpu;
    $configuration_data{$uid}{label} = $mpu;
    $configuration_data{$uid}{TYPE}  = $section;
  }
}

sub set_data_cpu_type_conf {
  my $section      = "cpu_type";
  my $section_cache = "cache";
  foreach my $cache_uid (keys %{$performance_data{$st_type}{$section_cache}}) {
    my $mpu = $cache_mpu{$cache_uid} // next;
    next if !defined $configuration_data{$cache_uid}{label};
    my ($label) = split('-', $mpu);  # "MPU-010" -> "MPU", "BRM-000" -> "BRM"
    next if !defined $label || $label eq "";
    my $uid = Xormon::create_hash_key($st_serial . $section . $label);
    $configuration_data{$uid}{id}    = $label;
    $configuration_data{$uid}{label} = $label;
    $configuration_data{$uid}{TYPE}  = $section;
    push(@{$configuration_data{$uid}{children}}, $cache_uid);
  }
}

sub set_data_raid_group_conf {
  my $data = cmd_cfgmgr("$prefix_url/parity-groups", "GET", "parity_groups", 1, "");
  my ($conf_ref, $rg_table_ref) = VSPGCommon::set_data_raid_group_conf($data, $st_serial);
  @configuration_data{keys %{$conf_ref}} = values %{$conf_ref};
  $configuration_data{$st_serial}{raid_group} = encode_json($rg_table_ref);
}


sub get_all_system_name {
  my %data_out;
  my @files = <$data_directory/data/*/IOSTATS/configuration/storages.json>;
  foreach my $file (@files) {
    my $serial_number = "";
    my $base = basename($file);
    my $dir  = $file;
    $dir =~ s/\Q$base\E$//;
    my @alias = <$dir/*.alias>;
    next if !@alias;
    my ($latest) = sort { (stat($b))[9] <=> (stat($a))[9] } @alias;
    my $storage_name = basename($latest);
    $storage_name =~ s/.alias$//g;
    my $data;
    eval { $data = Xormon::read_json($file); };
    if ($@) { $logger->error("Read file json $file is failed"); next; }
    if ($data ne "" && defined $data->{data} && ref($data->{data}) eq "ARRAY") {
      foreach my $element (@{$data->{data}}) {
        next if !defined $element->{serialNumber};
        $serial_number = $element->{serialNumber};
        $data_out{$element->{serialNumber}} = $storage_name;
      }
    }
    if (-f "$dir/instance.json") {
      my $idata;
      eval { $idata = Xormon::read_json("$dir/instance.json"); };
      next if $@;
      if ($idata ne "" && defined $idata->{systemGroupInformation}{storageSystemName}) {
        $data_out{$serial_number} = $idata->{systemGroupInformation}{storageSystemName};
      }
    }
  }
  return %data_out;
}

sub get_pool_volume {
  my $section = "volume";
  my %data;
  my $ldevs = cmd_cfgmgr("$prefix_url/ldevs?count=16384&ldevOption=defined", "GET", "ldevs", 0, "");
  return %data if $ldevs eq "" || ref($ldevs->{data}) ne "ARRAY";
  foreach my $volume (@{$ldevs->{data}}) {
    my $type = $volume->{emulationType};
    next if defined $type && $type eq "NOT DEFINED";
    my $id = $volume->{ldevId};
    next if !defined $id;
    my $attributes   = $volume->{attributes};
    my $pool_volume_active = 0;
    if (defined $attributes && ref($attributes) eq "ARRAY") {
      $pool_volume_active = 1 if grep { $_ eq "POOL" } @{$attributes};
    }
    next if !$pool_volume_active;
    my $hex = sprintf("0x%X", $id);
    $hex =~ s/x//;
    $hex = ("0" x (6 - length($hex))) . $hex if length($hex) < 6;
    my @chars = split("", $hex);
    my $vol_id = "$chars[0]$chars[1]:$chars[2]$chars[3]:$chars[4]$chars[5]";
    my $uid = Xormon::create_hash_key($st_serial . $section . $vol_id);
    my $capacity = $volume->{blockCapacity};
    next if !Xormon::isdigit($capacity);
    $data{$uid}{capacity_total} = $capacity * 512;
    $data{$uid}{id} = $vol_id;
    my $raid_groups = $volume->{parityGroupIds};
    if (defined $raid_groups && ref($raid_groups) eq "ARRAY") {
      foreach my $rg (@{$raid_groups}) {
        my $rg_uid = Xormon::create_hash_key($st_serial . "raid_group" . $rg);
        push(@{$data{$uid}{raid_group}}, $rg_uid);
      }
    }
  }
  return %data;
}

sub get_tier_format_capacity {
  my $data_tmp     = shift;
  my %data         = %{$data_tmp};
  my $section      = "raid_group";
  my $section_tier = "tier";
  my %data_out;
  my %pool_volume  = get_pool_volume();
  foreach my $uid (keys %{$performance_data{$st_type}{$section}}) {
    foreach my $timestamp (keys %{$performance_data{$st_type}{$section}{$uid}}) {
      my $capacity_total = $performance_data{$st_type}{$section}{$uid}{$timestamp}{capacity_total};
      my $type           = $performance_data{$st_type}{$section}{$uid}{$timestamp}{type};
      next if !defined $type || !Xormon::isdigit($capacity_total);
      if (!defined $type || $type eq "SAS") {
        foreach my $tier (keys %data) {
          if (defined $data{$tier}{GROUPS} && grep(/^$uid$/, @{$data{$tier}{GROUPS}})) {
            $type = $tier; last;
          }
        }
      }
      next if !defined $data{$type};
      if (Xormon::isdigit($data_out{$st_type}{$section_tier}{$type}{$timestamp}{capacity_total})) {
        $data_out{$st_type}{$section_tier}{$type}{$timestamp}{capacity_total} += $capacity_total;
      } else {
        $data_out{$st_type}{$section_tier}{$type}{$timestamp}{capacity_total} = $capacity_total;
      }
      foreach my $pv_uid (keys %pool_volume) {
        next if !defined $pool_volume{$pv_uid}{raid_group};
        next if !Xormon::isdigit($pool_volume{$pv_uid}{capacity_total});
        next if !grep(/^$uid$/, @{$pool_volume{$pv_uid}{raid_group}});
        if (Xormon::isdigit($data_out{$st_type}{$section_tier}{$type}{$timestamp}{capacity_used})) {
          $data_out{$st_type}{$section_tier}{$type}{$timestamp}{capacity_used} += $pool_volume{$pv_uid}{capacity_total};
        } else {
          $data_out{$st_type}{$section_tier}{$type}{$timestamp}{capacity_used} = $pool_volume{$pv_uid}{capacity_total};
        }
      }
      if (Xormon::isdigit($data_out{$st_type}{$section_tier}{$type}{$timestamp}{capacity_total}) &&
          Xormon::isdigit($data_out{$st_type}{$section_tier}{$type}{$timestamp}{capacity_used})) {
        my $free = $data_out{$st_type}{$section_tier}{$type}{$timestamp}{capacity_total}
                 - $data_out{$st_type}{$section_tier}{$type}{$timestamp}{capacity_used};
        if ($free < 0) {
          $data_out{$st_type}{$section_tier}{$type}{$timestamp}{capacity_used}  = $data_out{$st_type}{$section_tier}{$type}{$timestamp}{capacity_total};
          $data_out{$st_type}{$section_tier}{$type}{$timestamp}{capacity_free} = 0;
        } else {
          $data_out{$st_type}{$section_tier}{$type}{$timestamp}{capacity_free} = $free;
        }
      }
    }
  }
  return %data_out;
}

sub set_data_tier {
  my $section = "tier";
  my $data = cmd_cfgmgr("$prefix_url/drives", "GET", "drives", 0, "");
  if ($data eq "" || !defined $data->{data} || ref($data->{data}) ne "ARRAY") { return; }
  my %data_raw    = VSPGCommon::get_data_tier_raw_capacity($data, $st_serial, $performance_data{$st_type}{"raid_group"});
  my %data_format = get_tier_format_capacity(\%data_raw);
  foreach my $tier (keys %{$data_format{$st_type}{$section}}) {
    my $uid = Xormon::create_hash_key($st_serial . $section . $tier);
    foreach my $timestamp (keys %{$data_format{$st_type}{$section}{$tier}}) {
      foreach my $item (keys %{$data_format{$st_type}{$section}{$tier}{$timestamp}}) {
        next if $item eq "GROUPS";
        $performance_data{$st_type}{$section}{$uid}{$timestamp}{$item} = $data_format{$st_type}{$section}{$tier}{$timestamp}{$item};
      }
    }
  }
  foreach my $tier (keys %data_raw) {
    my $uid = Xormon::create_hash_key($st_serial . $section . $tier);
    next if !defined $performance_data{$st_type}{$section}{$uid};
    foreach my $timestamp (keys %{$performance_data{$st_type}{$section}{$uid}}) {
      foreach my $item (keys %{$data_raw{$tier}}) {
        next if $item eq "GROUPS";
        $performance_data{$st_type}{$section}{$uid}{$timestamp}{$item} = $data_raw{$tier}{$item};
      }
    }
  }
}

sub set_data_tier_conf {
  my $section = "tier";
  my $data = cmd_cfgmgr("$prefix_url/drives", "GET", "drives", 1, "");
  if ($data eq "" || !defined $data->{data} || ref($data->{data}) ne "ARRAY") { return; }
  my %data_raw    = VSPGCommon::get_data_tier_raw_capacity($data, $st_serial, $performance_data{$st_type}{"raid_group"});
  my %data_format = get_tier_format_capacity(\%data_raw);
  foreach my $tier (keys %data_raw) {
    my $uid = Xormon::create_hash_key($st_serial . $section . $tier);
    foreach my $item (keys %{$data_raw{$tier}}) {
      next if $item eq "GROUPS";
      $configuration_data{$uid}{$item} = $data_raw{$tier}{$item};
    }
    $configuration_data{$uid}{id}    = $tier;
    $configuration_data{$uid}{label} = $tier;
    $configuration_data{$uid}{TYPE}  = $section;
  }
  foreach my $tier (keys %{$data_format{$st_type}{$section}}) {
    my $uid = Xormon::create_hash_key($st_serial . $section . $tier);
    next if !defined $configuration_data{$uid};
    foreach my $timestamp (keys %{$data_format{$st_type}{$section}{$tier}}) {
      foreach my $item (keys %{$data_format{$st_type}{$section}{$tier}{$timestamp}}) {
        $configuration_data{$uid}{$item} = $data_format{$st_type}{$section}{$tier}{$timestamp}{$item};
      }
      last;
    }
  }
  my ($disks, $drive_types) = VSPGCommon::get_data_disks($data);
  $configuration_data{$st_serial}{disks}      = encode_json($disks);
  $configuration_data{$st_serial}{drive_type} = encode_json($drive_types);
}

sub set_data_snapshot {
  my $cmd  = "$prefix_url/snapshot-groups";
  my $data = cmd_cfgmgr($cmd, "GET", "snapshot-groups", 1, "");
  if ($data ne "" && ref($data->{data}) eq "ARRAY") {
    foreach my $snapshot_group (@{$data->{data}}) {
      my $id = $snapshot_group->{snapshotGroupId};
      next if !defined $id;
      my $snapshot = cmd_cfgmgr("$prefix_url/snapshot-groups/$id", "GET", "snapshot-groups-$id", 1, "");
      next if $snapshot eq "" || ref($snapshot->{snapshots}) ne "ARRAY";
      foreach my $snap (@{$snapshot->{snapshots}}) {
        my $group = $snap->{snapshotGroupName};
        next if !defined $group;
        my $vol_source = $snap->{pvolLdevId};
        next if !defined $vol_source || $vol_source eq "" || !Xormon::isdigit($vol_source);
        $vol_source =VSPGCommon::get_hexa_volume($vol_source);
        my $vol_source_uid = Xormon::create_hash_key($st_serial . "volume" . $vol_source);
        next if !defined $configuration_data{$vol_source_uid} || !defined $performance_data{$st_type}{'volume'}{$vol_source_uid};
        my $target_volume = $snap->{svolLdevId};
        next if !defined $target_volume || $target_volume eq "" || !Xormon::isdigit($target_volume);
        $target_volume =VSPGCommon::get_hexa_volume($target_volume);
        my $vol_target_uid = Xormon::create_hash_key($st_serial . "volume" . $target_volume);
        next if !defined $configuration_data{$vol_target_uid} || !defined $performance_data{$st_type}{'volume'}{$vol_target_uid};
        my $progres = $snap->{concordanceRate} // "";
        my $time    = $snap->{splitTime}       // "";
        if ($time ne "") {
          my $time_act = str2time($time);
          $time = $time_act if Xormon::isdigit($time_act);
        }
        my $status = $snap->{status};
        next if !defined $status;
        if    ($status =~ m/^PSUE$/)                       { $status = "error";   }
        elsif ($status =~ m/^PFUS$|^PFUL$|^PSUP$|^SMPP$/) { $status = "warning"; }
        else                                                { $status = "ok";      }
        my %snapshot_hash;
        $snapshot_hash{group}             = $group;
        $snapshot_hash{name}              = $group;
        $snapshot_hash{source_vol_id}     = $configuration_data{$vol_source_uid}{id};
        $snapshot_hash{source_item_id}    = $vol_source_uid;
        $snapshot_hash{target_item_id}    = $vol_target_uid;
        $snapshot_hash{target_vol_id}     = $configuration_data{$vol_target_uid}{id};
        $snapshot_hash{severity}          = $status;
        $snapshot_hash{source_hostcfg_id} = $st_serial;
        $snapshot_hash{start_time}        = $time * 1000 if Xormon::isdigit($time);
        $snapshot_hash{progress}          = $progres      if Xormon::isdigit($progres);
        push(@{$snapshots{'snapshots'}}, \%snapshot_hash);
      }
    }
  }
}

sub set_data_quorum_disk {
  my $data = cmd_cfgmgr("$prefix_url/quorum-disks", "GET", "quorum_disks", 1, "");
  my %rsn  = get_all_system_name();
  my ($out_ref, $hs_ref) = VSPGCommon::set_data_quorum_disk($data, \%rsn);
  push(@quorum_disks,      @{$out_ref});
  push(@global_hs_message, @{$hs_ref});
}

sub set_data_remote_path_group {
  my $data = cmd_cfgmgr("$prefix_url/remotepath-groups", "GET", "remote_storage_connectivity", 1, "");
  my %rsn  = get_all_system_name();
  my ($out_ref, $hs_ref) = VSPGCommon::set_data_remote_path_group($data, \%rsn);
  push(@remote_path_group, @{$out_ref});
  push(@global_hs_message, @{$hs_ref});
}

sub set_data_journal {
  my $data = cmd_cfgmgr("$prefix_url/journals?journalInfo=basic", "GET", "journals", 1, "");
  my ($out_ref, $hs_ref) = VSPGCommon::set_data_journal($data);
  push(@journals,          @{$out_ref});
  push(@global_hs_message, @{$hs_ref});
}

sub set_data_local_mirror {
  my $data = cmd_cfgmgr("$prefix_url/local-replications", "GET", "local-mirroring", 1, "");
  my ($out_ref, $hs_ref) = VSPGCommon::set_data_local_mirror($data, $st_serial, \%configuration_data);
  push(@local_mirrors,     @{$out_ref});
  push(@global_hs_message, @{$hs_ref});
}

sub set_data_mirror {
  my %TYPE = (GAD => 'Global-Active Device', UR => 'Universal Replicator', TC => 'TrueCopy', SI => 'ShadowImage');
  my %STATE = (PAIR => 'Pair', COPY => 'Copying', SPLIT => 'Split', SUSPENDED => 'Suspended', SSUS => 'Secondary Suspend');
  my $data = cmd_cfgmgr("$prefix_url/remote-replications", "GET", "remote-mirroring", 1, "");
  if ($data ne "" && ref($data->{data}) eq "ARRAY") {
    my %remote_system_name = get_all_system_name();
    my %group_hash_check;
    foreach my $item (@{$data->{data}}) {
      my $group_id         = $item->{consistencyGroupId} // "";
      my $source_volume_id = defined $item->{pvolLdevId} ?VSPGCommon::get_hexa_volume($item->{pvolLdevId}) : "";
      my $target_volume_id = defined $item->{svolLdevId} ?VSPGCommon::get_hexa_volume($item->{svolLdevId}) : "";
      my $source_volume_uid   = Xormon::create_hash_key($st_serial . "volume" . $source_volume_id);
      my $target_volume_uid   = Xormon::create_hash_key($st_serial . "volume" . $target_volume_id);
      my $source_volume_label = $configuration_data{$source_volume_uid}{label} // "";
      my $target_volume_label = $configuration_data{$target_volume_uid}{label} // $target_volume_id;
      my $system_name         = $cfg->{"machine_name"} // "";
      my $target_storage_serial = $item->{svolStorageSerial} // "";
      my $target_storage_name   = $remote_system_name{$target_storage_serial} // $target_storage_serial;
      my $status = $item->{"pvolStatus"} // $item->{"svolStatus"} // "";
      my $severity = "unknown";
      if    ($status eq "PAIR")                          { $severity = "ok";      }
      elsif ($status =~ m/COPY|SPLIT/)                   { $severity = "warning"; }
      elsif ($status eq "SUSPENDED" || $status eq "SSUS"){ $severity = "error";   }
      my $type = $TYPE{$item->{"replicationType"} // ""} // ($item->{"replicationType"} // "");
      $status  = $STATE{$status} // $status;
      my %mirror_hash = (
        source_hostcfg_id  => $st_serial,
        target_vol_id      => $target_volume_id,
        source_vol_id      => $source_volume_id,
        source_vol_name    => $source_volume_label,
        target_vol_name    => $target_volume_label,
        system_name        => $system_name,
        remote_system_name => $target_storage_name,
        type_state         => "$type / $status",
        severity           => $severity,
        item_id            => $source_volume_uid,
        role               => "primary",
      );
      if ($group_id ne "") {
        $mirror_hash{consistency_group_id}    = $group_id;
        $mirror_hash{consistency_group_label} = $group_id;
      }
      if ($group_id ne "" && !defined $group_hash_check{$group_id}) {
        my %group_hash = (
          consistency_group_id => $group_id,
          label                => $group_id,
        );
        push(@{$mirrors{'consistencyGroups'}}, \%group_hash);
        $group_hash_check{$group_id} = 1;
      }
      push(@{$mirrors{'mirrors'}}, \%mirror_hash);
    }
  }
}

sub set_data_health_status{
  my $cfg = shift;
  my ($hs_items, $vm_status) = VSPGCommon::set_data_health_status($cfg, \&cmd_cfgmgr, $st_serial, $debug_data, \@global_hs_message);
  push @health_status, @$hs_items;
  push @hs_global, $vm_status;
}

sub connection_test {
  my $client = shift;
  $cfg    = shift;
  my $mode = shift // "raid_agent";
  $connection_test = 1;

  my $test = Test->new($client);
  if (defined $cfg->{VSPG_ENVIROMENT} && $cfg->{VSPG_ENVIROMENT} eq "development"){
    $enviroment = 0;
  }

  ### 1. Validation of variables
  my @variables = ("hostcfg_id", "hostalias", "opsCenterHost", "opsUsername", "opsPassword", "deviceID");
  foreach my $variable (@variables) {
    unless (exists $cfg->{$variable} && defined $cfg->{$variable} && $cfg->{$variable} ne "") {
      $test->addSection("Validation of variables", 0, "Cannot continue, '$variable' is not configured!");
      return $test->stop();
    }
  }
  $test->addSection("Validation of variables", 1, "");

  $logger       = XormonLogger->new('vspg', $cfg->{hostcfg_id}, $cfg->{hostalias});
  $storage_name = $cfg->{hostalias};
  $st_serial    = $cfg->{hostcfg_id};
  $prefix_url  = "v1/objects/storages/$cfg->{'deviceID'}";
  $cfgmgr_host = (defined $cfg->{cfgManagerHost} && $cfg->{cfgManagerHost} ne "") ? $cfg->{cfgManagerHost} : $cfg->{opsCenterHost};
  data_structure();

  ### 2. TCP test
  my %tcp_ports = (
    $cfg->{opsCenterHost} => [$oc_port_portal, $oc_port_raid_agent],
  );
  if ($cfgmgr_host eq $cfg->{opsCenterHost}) {
    push @{$tcp_ports{$cfg->{opsCenterHost}}}, $oc_port_cfgmgr;
  } else {
    $tcp_ports{$cfgmgr_host} = [$oc_port_cfgmgr];
  }
  my $tcp_text = "";
  my $tcp_ok   = 1;
  foreach my $ip (keys %tcp_ports) {
    foreach my $port (@{$tcp_ports{$ip}}) {
      my ($code, $text) = Xormon::conntest_tcp($ip, $port);
      $tcp_text .= "$text\n";
      $tcp_ok = 0 if $code == 0;
    }
  }
  if (!$enviroment){$tcp_ok = 1;}
  $test->addSection("Network connection (TCP)", $tcp_ok, $tcp_text);
  return $test->stop() if $tcp_ok == 0;

  ### 3. Common Services (Bearer token)
  my $curl_bearer = "curl -k -X POST -H 'Content-Type: application/json' \"https://$cfg->{opsCenterHost}:$oc_port_portal/portal/auth/v1/providers/builtin/token\" -d '{\"username\":\"&lt;username&gt;\",\"password\":\"&lt;password&gt;\"}'";
  if (!fetch_bearer_token("Common Services (Bearer token)")) {
    push(@{$connection_test_out{"Common Services (Bearer token)"}}, "Failed to obtain Bearer token from Common Services (port $oc_port_portal)!\n\n");
    push(@{$connection_test_out{"Common Services (Bearer token)"}}, "<b>Try this curl command</b>:\n<pre>su -l xormon\n$curl_bearer</pre>");
    $test->addSection("Common Services (Bearer token)", 0, $connection_test_out{"Common Services (Bearer token)"});
    return $test->stop();
  }
  push(@{$connection_test_out{"Common Services (Bearer token)"}}, "Bearer token obtained successfully from Common Services (port $oc_port_portal).\n");
  $test->addSection("Common Services (Bearer token)", 1, $connection_test_out{"Common Services (Bearer token)"});

  ### 4. RAID Agent - Version
  my $version_data = cmd_analyzer("Analytics/RAIDAgent/v1/configuration/Version", "GET", "version", 1, "", "RAID Agent - Version");
  if ($version_data eq "" || !defined $version_data->{productVersion}) {
    my $curl_ver = "curl -k -X GET -H 'Authorization: Bearer $bearer_token' \"https://$cfg->{opsCenterHost}:$oc_port_raid_agent/Analytics/RAIDAgent/v1/configuration/Version\"";
    push(@{$connection_test_out{"RAID Agent - Version"}}, "Failed to get RAID Agent version (port $oc_port_raid_agent)!\n\n");
    push(@{$connection_test_out{"RAID Agent - Version"}}, "<b>Try this curl command</b>:\n<pre>su -l xormon\n$curl_ver</pre>");
    $test->addSection("RAID Agent - Version", 0, $connection_test_out{"RAID Agent - Version"});
    return $test->stop();
  }
  push(@{$connection_test_out{"RAID Agent - Version"}}, "Product Version: $version_data->{productVersion}\n");
  my ($ver_major, $ver_minor) = split(/\./, $version_data->{productVersion});
  if ($ver_major > 10 || ($ver_major == 10 && $ver_minor >= 8)) {
    $test->addSection("RAID Agent - Version", 1, $connection_test_out{"RAID Agent - Version"});
  } else {
    push(@{$connection_test_out{"RAID Agent - Version"}}, "Warning: Ops Center version $version_data->{productVersion} is below 10.8 - data collection may not work correctly.\n");
    $test->addSection("RAID Agent - Version", 0, $connection_test_out{"RAID Agent - Version"}, 1);
  }

  ### 5. HCM - Configuration Manager
  if (!login_cfgmgr("HCM - Configuration Manager")) {
    my $curl = "curl -k -X POST -u \"&lt;username&gt;:&lt;password&gt;\" \"https://$cfgmgr_host:$oc_port_cfgmgr/ConfigurationManager/v1/objects/storages/$cfg->{deviceID}/sessions\"";
    push(@{$connection_test_out{"HCM - Configuration Manager"}}, "Login to Configuration Manager failed!\n\n");
    push(@{$connection_test_out{"HCM - Configuration Manager"}}, "<b>Try this curl command</b>:\n<pre>su -l xormon\n$curl</pre>");
    $test->addSection("HCM - Configuration Manager", 0, $connection_test_out{"HCM - Configuration Manager"});
    return $test->stop();
  }

  my $storages = cmd_cfgmgr("v1/objects/storages", "GET", "storages", 1, "", "HCM - Configuration Manager");
  if ($storages ne "" && defined $storages->{data} && ref($storages->{data}) eq "ARRAY") {
    foreach my $element (@{$storages->{data}}) {
      next if !defined $element->{storageDeviceId} || $element->{storageDeviceId} ne $cfg->{deviceID};
      push(@{$connection_test_out{"HCM - Configuration Manager"}}, "Device ID: $element->{storageDeviceId}\n")  if defined $element->{storageDeviceId};
      push(@{$connection_test_out{"HCM - Configuration Manager"}}, "Model: $element->{model}\n")                if defined $element->{model};
      push(@{$connection_test_out{"HCM - Configuration Manager"}}, "Serial Number: $element->{serialNumber}\n") if defined $element->{serialNumber};
      $oc_device_id  = $element->{storageDeviceId};
      $serial_number = $element->{serialNumber} // "";
      last;
    }
    if (!$oc_device_id) {
      my $curl = "curl -k -X GET -H 'Accept: application/json' \"https://$cfgmgr_host:$oc_port_cfgmgr/ConfigurationManager/v1/objects/storages\"";
      push(@{$connection_test_out{"HCM - Configuration Manager"}}, "Device ID $cfg->{deviceID} not found in Configuration Manager!\n\n");
      push(@{$connection_test_out{"HCM - Configuration Manager"}}, "<b>Try this curl command</b>:\n<pre>su -l xormon\n$curl</pre>");
      $test->addSection("HCM - Configuration Manager", 0, $connection_test_out{"HCM - Configuration Manager"});
      logout_cfgmgr();
      return $test->stop();
    }

    my $detail = cmd_cfgmgr("v1/objects/storages/$cfg->{deviceID}", "GET", "storages-$cfg->{deviceID}", 1, "", "HCM - Configuration Manager");
    if ($detail ne "") {
      push(@{$connection_test_out{"HCM - Configuration Manager"}}, "Firmware Version: $detail->{dkcMicroVersion}\n") if defined $detail->{dkcMicroVersion} && $detail->{dkcMicroVersion} ne "";
      push(@{$connection_test_out{"HCM - Configuration Manager"}}, "Controller A IP: $detail->{ctl1Ip}\n")           if defined $detail->{ctl1Ip}          && $detail->{ctl1Ip} ne "";
      push(@{$connection_test_out{"HCM - Configuration Manager"}}, "Controller B IP: $detail->{ctl2Ip}\n")           if defined $detail->{ctl2Ip}          && $detail->{ctl2Ip} ne "";
      push(@{$connection_test_out{"HCM - Configuration Manager"}}, "SVP IP: $detail->{svpIp}\n")                     if defined $detail->{svpIp}           && $detail->{svpIp} ne "";
    }
    else {
      my $curl = "curl -k -X GET -H 'Authorization: Session $cfgmgr_session_token' -H 'Accept: application/json' \"https://$cfgmgr_host:$oc_port_cfgmgr/ConfigurationManager/v1/objects/storages/$cfg->{deviceID}\"";
      push(@{$connection_test_out{"HCM - Configuration Manager"}}, "Failed to get storage detail for device $cfg->{deviceID}!\n\n");
      push(@{$connection_test_out{"HCM - Configuration Manager"}}, "<b>Try this curl command</b>:\n<pre>su -l xormon\n$curl</pre>");
      $test->addSection("HCM - Configuration Manager", 0, $connection_test_out{"HCM - Configuration Manager"});
      logout_cfgmgr();
      return $test->stop();
    }
  }
  else {
    my $curl = "curl -k -X GET -H 'Accept: application/json' \"https://$cfgmgr_host:$oc_port_cfgmgr/ConfigurationManager/v1/objects/storages\"";
    push(@{$connection_test_out{"HCM - Configuration Manager"}}, "Failed to get storages from Configuration Manager (port $oc_port_cfgmgr)!\n\n");
    push(@{$connection_test_out{"HCM - Configuration Manager"}}, "<b>Try this curl command</b>:\n<pre>su -l xormon\n$curl</pre>");
    $test->addSection("HCM - Configuration Manager", 0, $connection_test_out{"HCM - Configuration Manager"});
    logout_cfgmgr();
    return $test->stop();
  }
  $test->addSection("HCM - Configuration Manager", 1, $connection_test_out{"HCM - Configuration Manager"});
  logout_cfgmgr();

  ### 6. Ops Center Analyzer (RAID Agent) (performance data)
  my $agents_data = cmd_analyzer("Analytics/RAIDAgent/v1/objects/Agents?agentType=RAID", "GET", "agents_raid", 1, "", "Ops Center Analyzer (RAID Agent)");
  if ($agents_data eq "" || !defined $agents_data->{items} || ref($agents_data->{items}) ne "ARRAY") {
    my $curl = "curl -k -X GET -H 'Authorization: Bearer $bearer_token' \"https://$cfg->{opsCenterHost}:$oc_port_raid_agent/Analytics/RAIDAgent/v1/objects/Agents?agentType=RAID\"";
    push(@{$connection_test_out{"Ops Center Analyzer (RAID Agent)"}}, "Failed to get RAID agents from Ops Center RAID Agent (port $oc_port_raid_agent)!\n\n");
    push(@{$connection_test_out{"Ops Center Analyzer (RAID Agent)"}}, "<b>Try this curl command</b>:\n<pre>su -l xormon\n$curl</pre>");
    $test->addSection("Ops Center Analyzer (RAID Agent)", 0, $connection_test_out{"Ops Center Analyzer (RAID Agent)"});
    return $test->stop();
  }

  my @matched = grep { defined $_->{storageSerialNumber} && $_->{storageSerialNumber} eq $serial_number } @{$agents_data->{items}};
  if (!@matched) {
    push(@{$connection_test_out{"Ops Center Analyzer (RAID Agent)"}}, "No RAID agents found for serial number '$serial_number'!\n");
    push(@{$connection_test_out{"Ops Center Analyzer (RAID Agent)"}}, "Available serial numbers: " . join(", ", map { $_->{storageSerialNumber} // "?" } @{$agents_data->{items}}) . "\n");
    $test->addSection("Ops Center Analyzer (RAID Agent)", 0, $connection_test_out{"Ops Center Analyzer (RAID Agent)"});
    return $test->stop();
  }

  push(@{$connection_test_out{"Ops Center Analyzer (RAID Agent)"}}, "Found " . scalar(@matched) . " agent(s) for serial $serial_number:\n");
  foreach my $agent (@matched) {
    push(@{$connection_test_out{"Ops Center Analyzer (RAID Agent)"}}, "  Host: $agent->{hostName}  Instance: $agent->{instanceName}\n");
  }

  my $first     = $matched[0];
  my $file_test = "Analytics-RAIDAgent-v1-objects-RAID_PI_LDA-hostname-$first->{hostName}-instance-$first->{instanceName}";
  my $perf = cmd_analyzer("Analytics/RAIDAgent/v1/objects/RAID_PI_LDA?hostName=$first->{hostName}&agentInstanceName=$first->{instanceName}", "GET", $file_test, 1, "", "Ops Center Analyzer (RAID Agent)");
  if ($perf eq "") {
    my $curl = "curl -k -X GET -H 'Authorization: Bearer $bearer_token' \"https://$cfg->{opsCenterHost}:$oc_port_raid_agent/Analytics/RAIDAgent/v1/objects/RAID_PI_LDA?hostName=$first->{hostName}&agentInstanceName=$first->{instanceName}\"";
    push(@{$connection_test_out{"Ops Center Analyzer (RAID Agent)"}}, "\nCould not fetch performance data (RAID_PI_LDA) from agent.\n\n");
    push(@{$connection_test_out{"Ops Center Analyzer (RAID Agent)"}}, "<b>Try this curl command</b>:\n<pre>su -l xormon\n$curl</pre>");
    $test->addSection("Ops Center Analyzer (RAID Agent)", 0, $connection_test_out{"Ops Center Analyzer (RAID Agent)"});
  } else {
    push(@{$connection_test_out{"Ops Center Analyzer (RAID Agent)"}}, "\nPerformance data (RAID_PI_LDA) successfully fetched.\n");
    $test->addSection("Ops Center Analyzer (RAID Agent)", 1, $connection_test_out{"Ops Center Analyzer (RAID Agent)"});
  }

  return $test->stop();
}

1;
