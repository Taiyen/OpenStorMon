package PURE;

use strict;
use warnings;

use Data::Dumper;
use JSON qw(encode_json decode_json);
use Date::Parse;
use FindBin;
use lib "$FindBin::Bin/"; # use lib in this folder
use lib "../../../perl-modules";
use POSIX ":sys_wait_h";
use LWP::UserAgent;
use File::Copy;
use File::Temp qw(tempfile);
use Test;
use Xormon;
use XormonLogger;
use POSIX qw( strftime );
#BEGIN {
  #eval { require Xormon };
  #if ($@) {
  #  warn "Xormon is not available, skipped\n";
  #}
  #eval{require XormonLogger};
  #if ($@) {
  #  warn "XormonLogger is not available, skipped\n";
  #}
#}


my $logger;

my %data;
my $xormon;
my $cfg;
my $stats_found = 0;
my $api_version = "";
my $urls;
my $data_directory = "$FindBin::Bin";
my $debug = 0;

my $storage_name = "";
my $active_minute = "";
my $local_array_id = "";
my $debug_data = "";
my %performance_data;
my %configuration_data;
my $st_serial;
my @architecture = ();
my $service_data_out;
my $st_type = "pure";
my @rows_api_test = ();
my @rows_api_test_data = ();
my $protocol = "";
my $wrkdir = "";
my $service_data_in;
my $connection_test = 0;
my $cookie = "";
my @health_status = ();
my %hosts;
my @hardware = ();
my $replication_capacity_used = "";
my @health_status_global = ();
my $enviroment = 1;
my $debug_data_configuration = "";
my $api_version2 = "";
my $api_token = "";
my $api_token2 = "";
my $enable_v1 = 0;
my $x_api_token = "";
my $api_version_v1 = "";
my %snapshots;
my %mirrors;
my $isApiToken = 0;

sub collect_data_by_version{
  my $type = shift; # perf / conf
  my $version = shift; # 1 | 2
  my $sleep = 30;
  if (!$enviroment){
    $sleep = 3;
  }
  #print "$storage_name $type $version\n";

  if ($type eq "perf" && $version =~ m/^1/){
    for (my $i = 1; $i < 11; $i++){
      set_data_host($i);
      set_data_host_group($i);
      sleep $sleep;
    }
    set_data_volume();
    set_data_pool();
    set_data_pod();
    set_data_device();
  }
  if ($type eq "conf" && $version =~ m/^1/){
    set_data_pool_conf();
    set_data_volume_conf();
    set_data_host_conf();
    set_data_host_group_conf();
    set_data_pod_conf();
    set_data_health_status();
  }
  if ($type eq "perf" && $version =~ m/^2/){
    fetch_local_array_id();
    set_data_host_group2();
    set_data_host2();
    set_data_volume2();
    set_data_pool2();
    set_data_pod2();
    set_data_port_fc();
    set_data_port_eth();
    set_data_protection_group();
    set_data_volume_group();
    set_data_device();
  }
  if ($type eq "conf" && $version =~ m/^2/){
    set_data_pool2_conf();
    set_data_volume2_conf();
    set_data_host2_conf();
    set_data_host_group2_conf();
    set_data_pod2_conf();
    set_data_port_fc_conf();
    set_data_port_eth_conf();
    set_data_protection_group_conf();
    set_data_volume_group_conf();
    if ($cfg->{show_snapshot_table}) {
      set_data_snapshot();
    }
    set_data_mirror();
    set_data_health_status2();
  }
}


sub collect {
  $xormon = shift;
  $cfg    = shift;

 #print Dumper \$cfg;
  #return "successful";

  #$VAR1 = \{
  #9|pure  |             'updated' => undef,
  #9|pure  |             'apiHost' => '10.5.5.1',
  #9|pure  |             'created' => '1683031339796',
  #9|pure  |             'device' => 'PURE_STORAGE__FLASH_ARRAY',
  #9|pure  |             'hostalias' => 'pure011',
  #9|pure  |             'hostcfg_id' => 'b95ab658-e459-4510-a5ab-dfb1a3493ad5',
  #9|pure  |             'apiUsername' => 'stor2rrd'
  #9|pure  |           };
  unless ( exists $cfg->{'hostcfg_id'} )        { Xormon::error("Cannot continue, 'hostcfg_id' is not configured!") && return "error"; }
  unless ( exists $cfg->{'hostalias'} )         { Xormon::error("Cannot continue, 'hostalias' is not configured!") && return "error"; }
  $logger = XormonLogger->new( 'pure', $cfg->{hostcfg_id}, $cfg->{hostalias});
  unless ( exists $cfg->{'apiHost'} )          { $logger->error("Cannot continue, 'apiHost' is not configured!") && return "error"; }
  if ($cfg->{'isToken'}){
    unless ( exists $cfg->{'apiToken'} )      { $logger->error("Cannot continue, 'apiToken' is not configured!") && return "error"; }
    $isApiToken = 1;
  }
  else{
    unless ( exists $cfg->{'apiUsername'} )      { $logger->error("Cannot continue, 'apiUsername' is not configured!") && return "error"; }
    unless ( exists $cfg->{'apiPassword'} )      { $logger->error("Cannot continue, 'apiPassword' is not configured!") && return "error"; }
  }
  if (!defined $cfg->{sampleRate}){
    $cfg->{sampleRate} = 5;
  }
  my $act_timestamp     = time();
  $service_data_in = $xormon->getData();
  if ( exists $service_data_in->{last_conf_timestamp} ) {
    $service_data_out->{last_conf_timestamp} = $service_data_in->{last_conf_timestamp};
  }
  if (defined $cfg->{PURE_ENVIROMENT} && $cfg->{PURE_ENVIROMENT} eq "development"){
    $enviroment = 0;
  }


  $storage_name = $cfg->{hostalias};
  $cfg->{'uuid'} = $cfg->{'hostcfg_id'};
  $st_serial = $cfg->{'uuid'};
  if (defined $cfg->{pure_rest_api1_device} && ($cfg->{pure_rest_api1_device} =~ m/^$storage_name,|,$storage_name,|,$storage_name$/ )){
    $enable_v1 = 1;
  }
  data_structure();
  $api_version = get_version_api();
  if ($api_version eq "" ){
    $xormon->isConnected(0, "Connection failed!");
    $xormon->hasData(-1);
    $logger->error("REST API version is not defined") && return "error";
  }
  if ($enable_v1){
    ($cookie, undef) = get_cookie();
  }
  else{
    $x_api_token = get_token_v2();
    if ($x_api_token eq ""){
      $logger->error("X-API-TOKEN is not defined! Switch to rest api v1");
      ($cookie, undef) = get_cookie();
    }
  }
  if ($cookie eq "" && $x_api_token eq ""){
    $xormon->isConnected(0, "Connection failed!");
    $xormon->hasData(-1);
    $logger->error("Cookie or x-api-token is not defined") && return "error";
  }
  $xormon->isConnected(1);
  collect_data_by_version("perf",$api_version);
  #print Dumper \%hosts;
  delete_empty_metrics();
  calculate_missing_metrics();
  #print Dumper \%performance_data;
  my $rc = $xormon->saveJSON2(\%performance_data);
  #print Dumper \%performance_data;
  my $status = get_status($rc, "saveJSON2 (performance)");
  logout();

  ### host_cfg_data
  if (Xormon::isdigit($service_data_out->{last_perf_timestamp})){
    if ( ( time() -  $service_data_out->{last_perf_timestamp} ) > 10800 ) {
      $xormon->hasData(0, "last available stats are older than 3 hours: " . $service_data_out->{last_perf_timestamp});
    }
    else{
      $xormon->hasData(1);
    }
  }
  else{
    $xormon->hasData(0, "no available stats");
  }

  my $save_data = $xormon->saveData(\%{ $service_data_out });
  my $status_save_data = get_status($save_data, "SaveData");
  #print Dumper \%performance_data;
  if (( ! exists $service_data_in->{last_conf_timestamp} ) || ( ! Xormon::isdigit($service_data_in->{last_conf_timestamp}) ) || ( $act_timestamp - $service_data_in->{last_conf_timestamp} > 3600 ) || ( !-f "$debug_data_configuration/config-$st_serial.out" )){
    `touch "$debug_data_configuration/config-$st_serial.out"`;
    $debug_data = "$data_directory/data/$st_serial/IOSTATS";
    $api_version = get_version_api();
    if ($api_version eq "" ){
      $logger->error("REST API version is not defined") && return "error";
    }
    if ($enable_v1){
      ($cookie, undef) = get_cookie();
    }
    else{
      $x_api_token = get_token_v2();
      if ($x_api_token eq ""){
        $logger->error("X-API-TOKEN is not defined switch to rest api v1");
        ($cookie, undef) = get_cookie();
      }
    }
    if ($cookie eq "" && $x_api_token eq ""){
      $logger->error("Cookie or x-api-token is not defined") && return "error";
    }
    collect_data_by_version("conf",$api_version);
    logout();
    my @types = ("pool", "volume", "host", "host_group", "pod", "fcport", "ethport", "protection_group", "volume_group");
    foreach my $uid (keys %configuration_data){
      my $active = 0;
      foreach my $type (@types){
        if (defined $performance_data{$st_type}{$type}{$uid}){
          $active++;
          last;
        }
      }
      if ($active == 0){
        if (defined $configuration_data{$uid} && defined $configuration_data{$uid}{"TYPE"} && $configuration_data{$uid}{"TYPE"} eq "snapshot"){
          next;
        }
        #print Dumper \$configuration_data{$uid};
        delete $configuration_data{$uid};
      }
    }
    $service_data_out->{last_conf_timestamp} = $act_timestamp;
    #print Dumper \%configuration_data;
    ($status, my $status_configuration, my $status_health, my $status_mirror) = set_architecture();
    if ($status eq "successful" && $status_configuration eq "successful" && $status_health eq "successful" && $status_mirror eq "successful"){
      my $save_data = $xormon->saveData(\%{ $service_data_out });
      my $status_save_data = get_status($save_data, "saveData");
    }
    $logger->info("Task for ".$cfg->{hostalias}." is done. Status: $status");
    return $status;
    #print Dumper \%configuration_data;
  }
  $logger->info("Task for ".$cfg->{hostalias}." is done. Status: $status");
  return $status;
}

sub get_token_v2{
  if (!$enviroment){
    $api_version_v1 = $api_version;
    $api_version = $api_version2;
    return "158a-acewc-aewckddd";
  }
  ($cookie, $api_token) = get_cookie();
  if ($api_token ne ""){
    my $login = cmd("$api_version2/login", "POST", 1, "login_v2","","header");
    if ($login ne "" && $login->headers){
      $api_version_v1 = $api_version;
      $api_version = $api_version2;
      return $login->headers->{"x-auth-token"};
    }
    else{
      logout();
    }
  }
  return "";
}

sub get_cookie{
  if (!$enviroment){
    return ("123456", "token123");
  }
  my %hash_filter;
  if (!$isApiToken){
    $hash_filter{"username"} = $cfg->{'apiUsername'};
    $hash_filter{"password"} = $cfg->{'apiPassword'};
  }
  my $json_body = encode_json( \%hash_filter );
  my $data = cmd("$api_version/auth/apitoken", "POST", 1, "apitoken", $json_body);
  if ($data ne "" && defined $data->{api_token}){
    my %body;
    $body{"api_token"} = $data->{api_token};
    my $json_body = encode_json( \%body );
    my $cookie_data = cmd("$api_version/auth/session", "POST", 1, "cookie_data", $json_body, "header");
    return ($cookie_data->headers->{"set-cookie"}, $data->{api_token});

  }
  return ("","");
}

sub get_version_api{
  my $data = cmd("api_version", "GET", 1, "api_version");
  if ($data eq "" || !defined $data->{version}){
    return "";
  }
  my $api_version = $data->{version};
  if ( ref($api_version) eq "ARRAY" ) {
    my $version = pop @{$api_version};
    if ( defined $version && $version =~ m/^2/ ) {
      $api_version2 = $version;
      my $count = scalar @{$api_version};
      for ( my $i = 0; $i < $count; $i++ ) {
        my $last_one = pop @{$api_version};
        if ( defined $last_one && $last_one =~ m/^1/ ) {
          return $last_one;
        }
      }
      return $version;
    }
    return $version;
  }
  return $api_version;
}

sub set_data_health_status2{
  my $data = cmd("$api_version/alerts", "GET", 1, "alerts2");
  #if ( !defined $data || $data eq "" || ref($data) ne "ARRAY" ) {
  #  $data = ();
  #}
  $data = {} unless defined($data) && ref($data) eq 'HASH';
  $data->{items} = [] unless defined($data->{items}) && ref($data->{items}) eq 'ARRAY';
  my $message_global = "";
  my $status_global = "ok";
  my %convert_metric = get_metrics("hs","");
  foreach my $element ( @{$data->{items}} ) {
    if ( !defined $element->{id} || !defined $element->{severity} ) { next; }
    if (defined $element->{flagged} && $element->{flagged} eq "false"){next;}
    if (defined $element->{severity} && $element->{severity} eq "info"){next;}
    if (defined $element->{state} && $element->{state} ne "open"){next;}
    my %data;
    foreach my $metric (keys %convert_metric){
      if (defined $element->{$metric}){
        $data{$convert_metric{$metric}} = $element->{$metric};
      }
      else{
        $data{$convert_metric{$metric}} = "";
      }
    }
    if ( $data{severity} =~ m/critical/i ) {
      $status_global = "error";
      $message_global = $data{details};
    }
    if ( $data{severity} =~ m/warning/i && $status_global ne "error"){
      $status_global = "warning";
      $message_global = $data{details};
    }
    if (Xormon::isdigit($data{created})){
      $data{created} = $data{created} / 1000;
    }
    push(@health_status,\%data);
  }
  ## hardware
  $data = cmd("$api_version/hardware", "GET", 1, "hardware2");
  $data = {} unless defined($data) && ref($data) eq 'HASH';
  $data->{items} = [] unless defined($data->{items}) && ref($data->{items}) eq 'ARRAY';
  #print Dumper \$data;
  %convert_metric = get_metrics("hardware","");
  foreach my $element ( @{$data->{items}} ) {
    if ( !defined $element->{name} ) { next; }
    my %data;
    foreach my $metric (keys %convert_metric){
      if (defined $element->{$metric}){
        $data{$convert_metric{$metric}} = $element->{$metric};
      }
      else{
        $data{$convert_metric{$metric}} = "";
      }
    }
    if ( $data{status} !~ m/ok/i && $data{status} !~ m/warn/i && $data{status} !~ m/not_installed/i && $status_global ne "error") {
      $status_global = "error";
      $message_global = $data{details};
    }
    if ($data{status} =~ m/warn/ && $data{status_global} eq "ok"){
      $status_global = "warning";
      $message_global = $data{details};
    }
    push(@hardware,\%data);
  }
  my %vm_status = (
    "item_id" => $st_serial,
    "status" => $status_global,
    "data" => $message_global
  );
  push(@health_status_global, \%vm_status);
  return;
}

sub set_data_health_status{
  my $data = cmd("$api_version/message?open=true", "GET", 1, "alerts");
  cmd("$api_version/message?flagged=true", "GET", 1, "alerts_flagged");
  #my $data2 = cmd("$api_version/message?open=true", "GET", 1, "alerts2");
  #print Dumper \$data2;

  if ( !defined $data || $data eq "" || ref($data) ne "ARRAY" ) {
    $data = ();
  }

  #my @hs = ();
  my $message_global = "";
  my $status_global = "ok";

  foreach my $element ( @{$data} ) {
    if ( !defined $element->{id} || !defined $element->{current_severity} ) { next; }
    my $id             = $element->{id};
    my $severity       = $element->{current_severity};
    my $created        = $element->{opened};
    my $code           = $element->{code};
    my $component_type = $element->{component_type};
    my $component_name = $element->{component_name};
    my $event          = $element->{event};
    my $detail         = $element->{details};

    if ( !defined $created ) {
      $created = "";
    }
    else{
      $created = str2time($created);
    }
    if ( !defined $code ) {
      $code = "";
    }
    if ( !defined $component_type ) {
      $component_type = "";
    }
    if ( !defined $component_name ) {
      $component_name = "";
    }
    if ( !defined $event ) {
      $event = "";
    }
    if ( !defined $detail ) {
      $detail = "";
    }
    my $summary = "($component_type:$component_name): $event";
    if ( $severity =~ m/critical/i ) {
      $status_global = "error";
      $message_global = $detail;
      if ($message_global eq ""){
        $message_global = $event;
      }
    }
    if ( $severity =~ m/warning/i && $status_global ne "error"){
      $status_global = "warning";
      $message_global = $detail;
      if ($message_global eq ""){
        $message_global = $event;
      }
    }
    my %data;
    $data{severity} = $severity;
    $data{created} = $created;
    $data{code} = $code;
    $data{summary} = $summary;
    $data{issue} = $event;
    $data{details} = $detail;
    $data{id} = $id;
    push(@health_status,\%data);
  }

  ## hardware
  $data = cmd("$api_version/hardware", "GET", 1, "hardware");
  if ( !defined $data || $data eq "" || ref($data) ne "ARRAY" ) {
    $data = ();
  }
  foreach my $element ( @{$data} ) {
    if ( !defined $element->{name} ) { next; }
    my $name        = $element->{name};
    my $details     = $element->{"details"};
    my $identify    = $element->{"identify"};
    my $slot        = $element->{"slot"};
    my $speed       = $element->{"speed"};
    my $status      = $element->{"status"};
    my $temperature = $element->{"temperature"};
    my $voltage     = $element->{"voltage"};
    if ( !defined $details )     { $details     = ""; }
    if ( !defined $identify )    { $identify    = ""; }
    if ( !defined $slot )        { $slot        = ""; }
    if ( !defined $speed )       { $speed       = ""; }
    if ( !defined $status )      { $status      = ""; }
    if ( !defined $temperature ) { $temperature = ""; }
    if ( !defined $voltage )     { $voltage     = ""; }
    if ( $status !~ m/ok/i && $status !~ m/warn/i && $status !~ m/not_installed/i && $status_global ne "error") {
      $status_global = "error";
      $message_global = $details;
    }
    if ($status =~ m/warn/ && $status_global eq "ok"){
      $status_global = "warning";
      $message_global = $details;
    }
    my %data;
    $data{name} = $name;
    $data{status} = $status;
    $data{identify} = $identify;
    $data{details} = $details;
    $data{slot} = $slot;
    $data{speed} = $speed;
    $data{temperature} = $temperature;
    $data{voltage} = $voltage;
    push(@hardware,\%data);
  }

  my %vm_status = (
    "item_id" => $st_serial,
    "status" => $status_global,
    "data" => $message_global
  );
  #print "$st_serial | $status_global | $message_global\n";
  push(@health_status_global, \%vm_status);
  #my $rc = $xormon->saveStatus(\@hs);
  #my $status = get_status($rc, "health status");
  #$logger->info("Task healh status ".$cfg->{hostalias}." is done. Status: $status");
  return;
}

sub get_utc_time{
  my $d = shift;
  my ($date, $time) = split ("T",$d);
  if (defined $date && defined $time){
    my @t = ();
    $date =~ s/-/\//g;
    $t[0] = $date;
    $t[1] = $time;
    my ($t, $timezone) = split(/\+/,$time);
    if (defined $t){
      $t[1] = $t;
    }
    if (!defined $timezone || $timezone eq ""){
      (undef, $timezone) = split(/-/,$time);
      if (defined $timezone && $timezone ne ""){
        $timezone = "-$timezone";
      }
    }
    else{
      $timezone = "+$timezone";
    }
    if (defined $timezone && $timezone ne ""){
      $t[2] = $timezone;
    }
    #print Dumper \@t;
    return str2time( join( " ", @t ) );
  }
  return $d;
}

sub set_data_device{
  my $type = "pool";
  my @metrics = ("read_io","write_io","read","write", "resp_t_r" ,"resp_t_w","io_rate", "data_rate", "resp_t","capacity_total", "capacity_used", "capacity_free", "shared_space_capacity_used", "volumes_capacity_used", "system_capacity_used", "virtual_capacity_total", "snapshot_capacity_used", "replication_capacity_used", "local_io_write", "local_write", "local_resp_t_w", "mirrored_io_write", "mirrored_write", "mirrored_resp_t_w" );
  my %data;
  my $time = "";
  foreach my $uid (keys %{$performance_data{$st_type}{$type}}){
    $time = (keys %{$performance_data{$st_type}{$type}{$uid}})[0];
    foreach my $metric (@metrics){
      if (Xormon::isdigit($performance_data{$st_type}{$type}{$uid}{$time}{$metric})){
        if (Xormon::isdigit($data{$metric})){
          $data{$metric} = $data{$metric} + $performance_data{$st_type}{$type}{$uid}{$time}{$metric};
        }
        else{
          $data{$metric} = $performance_data{$st_type}{$type}{$uid}{$time}{$metric};
        }
      }
    }
  }
  foreach my $metric (keys %data){
    $performance_data{$st_type}{device}{$st_serial}{$time}{$metric} = $data{$metric};
  }
  return;
  #$performance_data{$st_type}{device}{$st_serial}{$time} = \%data;
  #print Dumper \$performance_data{$st_type}{device};
  #print Dumper \%data;
}

sub get_status {
  my $rc = shift;
  my $task = shift;
  if ($rc eq "201" || $rc eq "200") {
    $logger->info("Task for $task ".$cfg->{hostalias}." is done. Status: successful");
    return "successful";
  } elsif ($rc eq "401") {
    $logger->error("Task for $task ".$cfg->{hostalias}." is done. Status: unauthorized");
    return "unauthorized";
  } else {
    $logger->error("Task for $task ".$cfg->{hostalias}." is done. Status: error");
    return "error";
  }
}

sub set_metrics{
  my $type = shift; ## conf / perf
  my $section = shift;
  my $data = shift;
  my $key = shift;
  my $data_out_tmp = shift;
  my $mirror = shift;
  my %data_out = %{$data_out_tmp};
  my %convert_metric = get_metrics($type,$section);
  foreach my $item (@{$data->{items}}){
    my $id;
    if (defined $mirror && ($mirror eq "pod_lag" || $mirror eq "pod_replication")){
      $id = defined $item->{"local_pod"}{$key} ? $item->{"local_pod"}{$key} : "";
    }
    else{
      $id = defined $item->{$key} ? $item->{$key} : "";
    }
    my $t = "";
    if ($type eq "perf"){
      $t = defined $item->{time} ? $item->{time} : "";
    }
    if ($key eq "" || ($t eq "" && $type eq "perf")){next;}
    my $uid = Xormon::create_hash_key($st_serial.$section.$id);

    if ($section eq "volume"){
      $uid = Xormon::create_hash_key_long($st_serial.$section.$id);  ### for migration

    }
    #if ($section eq "volume"){
    #  $uid = $id;
    #}
    ### perf also timestamp
    if ($type eq "perf"){
      if (!$enviroment){
        $t = time() * 1000;
      }
      $t = $t / 1000;
      foreach my $metric (keys %convert_metric){
        my $rounded = 0;
        my $multiplier = 1;
        if ($convert_metric{$metric} =~ m/resp/){
          $multiplier = 0.001;
          $rounded = 3;
        }
        if ($section eq "fcport" || $section eq "ethport"){
          my $modified_section = $section;
          $modified_section =~ s/port$//;
          if (Xormon::isdigit($item->{$modified_section}{$metric})){
            $data_out{$st_type}{$section}{$uid}{$t}{$convert_metric{$metric}} = $item->{$modified_section}{$metric};
          }
          next;
        }
        if (Xormon::isdigit($item->{$metric})){
          if ($section eq "protection_group"){ ## data sample for 30 seconds I do not why...
            my %hash;
            $hash{$convert_metric{$metric}} = round($item->{$metric} * $multiplier,$rounded);
            push(@{$data_out{$st_type}{$section}{$uid}{$t}{$convert_metric{$metric}}},\%hash);
          }
          else{
            $data_out{$st_type}{$section}{$uid}{$t}{$convert_metric{$metric}} = round($item->{$metric} * $multiplier,$rounded) ;
          }
        }
        if (defined $mirror && $mirror eq "pod_lag"){
          $multiplier = 1;
          $rounded = 3;
          my ($t) = keys %{ $data_out{$st_type}{$section}{$uid} };
          if (Xormon::isdigit($t) && defined $item->{$metric} && Xormon::isdigit($item->{$metric}{"avg"})){
            $data_out{$st_type}{$section}{$uid}{$t}{$convert_metric{$metric}} = round($item->{$metric}{"avg"} * $multiplier,$rounded) ;
          }
        }
      }
    }
    if ($type eq "conf"){
      if ($section =~ m/port/){
        my $modified_section = $section;
        $modified_section =~ s/port$//;
        if (!defined $item->{interface_type} || $item->{interface_type} ne $modified_section){next;}
        if (defined $item->{$modified_section} && defined $item->{$modified_section}{wwn}){
          $data_out{$uid}{wwn} = $item->{$modified_section}{wwn};
        }
      }
      foreach my $metric (keys %convert_metric){
        if (Xormon::isdigit($item->{space}{$metric}) && $section !~ m/port/){
          $data_out{$uid}{$convert_metric{$metric}} = $item->{space}{$metric};
        }
        if ($section eq "pool" && Xormon::isdigit($item->{$metric})){ ### capacity total is not in space hash
          $data_out{$uid}{$convert_metric{$metric}} = $item->{$metric};
        }
        if ($section eq "host" && $convert_metric{$metric} eq "host_group" && defined $item->{$metric}{name}){
          $data_out{$uid}{$convert_metric{$metric}} = $item->{$metric}{name};
          push(@{$data_out{$uid}{"parents"}},Xormon::create_hash_key($st_serial."host_group".$item->{$metric}{name}));
        }

        if ($convert_metric{$metric} =~ m/^label$|^lun_id$|^id$|^serial|^version/ && defined $item->{$metric}){
          $data_out{$uid}{$convert_metric{$metric}} = $item->{$metric};
          if ($convert_metric{$metric} eq "lun_id"){
            $data_out{$uid}{$convert_metric{$metric}} = Xormon::formatWWN("624a9370".$item->{$metric});
          }
          if (!defined $data_out{$uid}{TYPE}){
            $data_out{$uid}{TYPE} = $section;
          }
        }

      }
      my $cap_total = $data_out{$uid}{"capacity_total"};
      my $cap_used = $data_out{$uid}{"capacity_used"};
      my $virtual_capacity_percent = $data_out{$uid}{"virtual_capacity_percent"};
      if (Xormon::isdigit($cap_total) && Xormon::isdigit($cap_used)){
        $data_out{$uid}{"capacity_free"} = $cap_total - $cap_used;
      }
      if (Xormon::isdigit($cap_total) && Xormon::isdigit($virtual_capacity_percent)){
        $data_out{$uid}{"virtual_capacity_total"} = round($virtual_capacity_percent * $cap_total,0);
        delete $data_out{$uid}{"virtual_capacity_percent"};
      }

    }
  }
  if ($type eq "perf"){
    foreach my $element (keys %{$data_out{$st_type}{$section}}){

      foreach my $t (keys %{$data_out{$st_type}{$section}{$element}}){
        if ($section =~ m/fcport|ethport/){
          $data_out{$st_type}{$section}{$element}{$t}{data_rate} =  sum_metrics($data_out{$st_type}{$section}{$element}{$t},"write", "read");
          next;
        }
        if ($section eq "protection_group"){
          my $dr = $data_out{$st_type}{$section}{$element}{$t}{data_rate};
          if (defined $dr && ref($dr) eq "ARRAY"){
            my ($data_rate) = sum_metric("data_rate", $dr);
            delete $data_out{$st_type}{$section}{$element}{$t}{data_rate};
            if (Xormon::isdigit($data_rate)){
              $data_out{$st_type}{$section}{$element}{$t}{data_rate} = $data_rate;
            }
          }
          next;
        }
        $data_out{$st_type}{$section}{$element}{$t}{write_io} = sum_metrics($data_out{$st_type}{$section}{$element}{$t},"local_write_io", "mirrored_write_io");
        $data_out{$st_type}{$section}{$element}{$t}{io_rate} =  sum_metrics($data_out{$st_type}{$section}{$element}{$t},"write_io", "read_io");
        $data_out{$st_type}{$section}{$element}{$t}{write} = sum_metrics($data_out{$st_type}{$section}{$element}{$t},"local_write", "mirrored_write");
        $data_out{$st_type}{$section}{$element}{$t}{data_rate} =  sum_metrics($data_out{$st_type}{$section}{$element}{$t},"write", "read");
        $data_out{$st_type}{$section}{$element}{$t}{resp_t_w} = calculate_weighted_average($data_out{$st_type}{$section}{$element}{$t}, "local_resp_t_w", "local_write_io","mirrored_resp_t_w", "mirrored_write_io");
        $data_out{$st_type}{$section}{$element}{$t}{resp_t} = calculate_weighted_average($data_out{$st_type}{$section}{$element}{$t}, "resp_t_r", "read_io","resp_t_w", "write_io");
        if ($section eq "volume"){
          $data_out{$st_type}{$section}{$element}{$t}{san_resp_t_w} = calculate_weighted_average($data_out{$st_type}{$section}{$element}{$t}, "san_local_resp_t_w", "local_write_io","san_mirrored_resp_t_w", "mirrored_write_io");
          $data_out{$st_type}{$section}{$element}{$t}{service_resp_t_w} = calculate_weighted_average($data_out{$st_type}{$section}{$element}{$t}, "service_local_resp_t_w", "local_write_io","service_mirrored_resp_t_w", "mirrored_write_io");
          $data_out{$st_type}{$section}{$element}{$t}{queue_resp_t_w} = calculate_weighted_average($data_out{$st_type}{$section}{$element}{$t}, "queue_local_resp_t_w", "local_write_io","queue_mirrored_resp_t_w", "mirrored_write_io");
        }
        if ($section eq "pod"){
          $data_out{$st_type}{$section}{$element}{$t}{replication_total} = sum_metrics($data_out{$st_type}{$section}{$element}{$t},"replication_out", "replication_in");
        }
      }
    }
  }
  if ($type eq "conf" && $section eq "pool"){
    foreach my $id (keys %data_out){
      if (Xormon::isdigit($data_out{$id}{capacity_total})){
        $data_out{$id}{"capacity_oversubscr"} = $data_out{$id}{"virtual_capacity_total"} - $data_out{$id}{"capacity_total"};
        if ($data_out{$id}{"capacity_oversubscr"} < 0){$data_out{$id}{"capacity_oversubscr"} = 0; $data_out{$id}{"capacity_oversubscr_percent"} = 0;}
        elsif ($data_out{$id}{"capacity_total"} != 0){
          $data_out{$id}{"capacity_oversubscr_percent"} = round(($data_out{$id}{"virtual_capacity_total"} / $data_out{$id}{"capacity_total"}) * 100,0);
        }
      }
    }
  }
  return %data_out;
}

sub set_data_pool2_conf{
  my $section = "pool";
  my $data = cmd("$api_version/arrays", "GET", 1, "pools");
  if ($data eq "" || !defined $data->{items} || ref($data->{items}) ne "ARRAY"){return;}
  %configuration_data = set_metrics("conf",$section,$data,"id",\%configuration_data);
  foreach my $uid (keys %configuration_data){
    foreach my $metric (keys %{$configuration_data{$uid}}){
      if ($metric =~ m/version|serial/){
        $cfg->{$metric} = $configuration_data{$uid}{$metric};
      }
    }
    $cfg->{name} = $configuration_data{$uid}{label};
  }
  $cfg->{apiVersion} = $api_version;
  $data = cmd("$api_version/controllers", "GET", 1, "controllers");
  if ($data eq "" || !defined $data->{items} || ref($data->{items}) ne "ARRAY"){$data = {};$data->{items} = [];}
  if ( ref($data->{items}) eq "ARRAY" ) {
    foreach my $element ( @{$data->{items}} ) {
      if ( defined $element->{"model"} ) {
        $cfg->{"model"} = $element->{"model"};
      }
    }
  }
  else {
    if ( defined $data->{model} ) {
      $cfg->{"model"} = $data->{model};
    }
  }
  $data = cmd("$api_version/hardware", "GET", 1, "hardware2");
  if ($data eq "" || !defined $data->{items} || ref($data->{items}) ne "ARRAY"){return;}
  foreach my $item (@{$data->{items}}){
    if (defined $item->{name} && $item->{name} eq "CH0" && defined $item->{serial}){
      if (defined $cfg->{"serial"}){
        $cfg->{"id"} = $cfg->{"serial"};
      }
      $cfg->{"serial"} = $item->{serial};
      last;
    }
  }
  return;
}

sub set_data_host_group2_conf{
  my $section = "host_group";
  my $data = cmd("$api_version/host-groups", "GET", 1, "host-groups");
  if ($data eq "" || !defined $data->{items} || ref($data->{items}) ne "ARRAY"){return;}
  %configuration_data = set_metrics("conf",$section,$data,"name",\%configuration_data);
  return;

}


sub set_data_pool_conf{

  my $section     = "pool";
  my $data_config = cmd("$api_version/array", "GET", 1, $section);
  my $data_capacity = cmd("$api_version/array?space=true", "GET", 1, "pool_capacity");
  my $data_ctls = cmd("$api_version/array?controllers=true", "GET", 1, "controllers");
  my $data_performance = cmd("$api_version/array?action=monitor&historical=1h", "GET", 1, "array_historical");
  #print Dumper \$data_capacity;
  #return;
  #my $data_performance = cmd("$api_version/volume?action=monitor&names=rco-vg01/vol01&historical=1h", "GET", 1);
  my %test;
  if (!defined $data_config || $data_config eq "" || !defined $data_config->{id} || !defined $data_config->{array_name}){return;}
  my $id = $data_config->{id};
  my $name = $data_config->{array_name};

  $cfg->{name} = $name;
  $cfg->{serial} = $id;
  $cfg->{apiVersion} = $api_version;
  if (defined $data_config->{version}){
    $cfg->{purity_version} = $data_config->{version};
    $cfg->{version} = $data_config->{version};
  }

  $test{$id}{id} = $id;
  $test{$id}{name} = $name;
  if ($data_capacity ne "" && ref($data_capacity) eq "HASH"){
    my %capacity = %{$data_capacity};
    $data_capacity = undef;
    push(@{$data_capacity},\%capacity);
  }
  if ($data_capacity ne "" && ref($data_capacity) eq "ARRAY"){
    foreach my $element (@{$data_capacity}){
      if (!defined $element->{hostname} || $element->{hostname} ne $name){next;}
      if (defined $test{$id} && Xormon::isdigit($element->{total})){
        $test{$id}{capacity_used} = $element->{total};
      }
      if (defined $test{$id} && Xormon::isdigit($element->{capacity})){
        $test{$id}{capacity_total} = $element->{capacity};
      }
      if (defined $test{$id} && Xormon::isdigit($element->{system})){
        $test{$id}{system_capacity_used} = $element->{system};
      }
      if (defined $test{$id} && Xormon::isdigit($element->{shared_space})){
        $test{$id}{shared_space_capacity_used} = $element->{shared_space};
      }
      if (defined $test{$id} && Xormon::isdigit($element->{volumes})){
        $test{$id}{volumes_capacity_used} = $element->{volumes};
      }
      #if (defined $test{$id} && Xormon::isdigit($element->{data_reduction})){
      #  $test{$id}{data_reduction_ratio} = $element->{data_reduction};
      #}
      #if (defined $test{$id} && Xormon::isdigit($element->{total_reduction})){
      #  $test{$id}{total_reduction} = $element->{total_reduction};
      #}
      if (defined $test{$id} && Xormon::isdigit($element->{provisioned})){
        $test{$id}{virtual_capacity_total} = $element->{provisioned};
      }
      if (defined $test{$id} && Xormon::isdigit($element->{"snapshots"})){
        $test{$id}{snapshot_capacity_used} = $element->{"snapshots"};
      }
    }
  }
  if (Xormon::isdigit($test{$id}{capacity_total}) && Xormon::isdigit($test{$id}{capacity_used})){
    $test{$id}{capacity_free} = $test{$id}{capacity_total} - $test{$id}{capacity_used};
  }
  if (Xormon::isdigit($replication_capacity_used)){
    $test{$id}{replication_capacity_used} = $replication_capacity_used;
  }
  #print Dumper \%test;
  convert_data($section,\%test, "conf");
  #print Dumper \%performance_data;
  if ( $data_ctls eq "" ) { return; }
  if ( ref($data_ctls) eq "ARRAY" ) {
    foreach my $element ( @{$data_ctls} ) {
      if ( defined $element->{"model"} ) {
        $cfg->{model} = $element->{"model"};
      }
    }
  }
  else {
    if ( defined $data_ctls->{model} ) {
      $cfg->{model} = $data_ctls->{model};
    }
  }
  #print Dumper \$configuration_data{f83117b1f3};
  #print Dumper \$cfg;
}

sub set_data_host2_conf{
  my $section = "host";
  my $data = cmd("$api_version/hosts", "GET", 1, "hosts");
  if ($data eq "" || !defined $data->{items} || ref($data->{items}) ne "ARRAY"){return;}
  my %config_data;
  my %vol_label_to_uid;
  %config_data = set_metrics("conf",$section,$data,"name",\%config_data);
  #### mapping host-> volumes I do not find in rest api 2.x (use rest api 1.x)
  foreach my $uid (keys %config_data){
    my $label = defined $config_data{$uid}{label} ? $config_data{$uid}{label} : "";
    if ($label eq ""){next;}
    my $data = cmd("$api_version_v1/host/" . $label . "/volume", "GET", 1, $label . "-volumes");
    if ($data eq "" || ref($data) ne "ARRAY"){next;}
    ### test for mapping host->volume v2
    #my $mapping = cmd("$api_version/hosts/" . $label . "/volumes", "GET", 1, $label . "-host-volumes"); cmd does not work
    #$mapping = cmd("$api_version/host/" . $label . "/volume", "GET", 1, $label . "-host-volume"); cmd does not work
    foreach my $element (@{$data}){
      my $vol_name = defined $element->{vol} ? $element->{vol} : "";
      if ($vol_name eq ""){next;}
      if (defined $vol_label_to_uid{$vol_name}){
        push(@{$config_data{$uid}{children}},$vol_label_to_uid{$vol_name});
        next;
      }
      foreach my $vol_uid (keys %configuration_data){
        my $label = defined $configuration_data{$vol_uid}{label} ? $configuration_data{$vol_uid}{label} : "";
        my $type = defined $configuration_data{$vol_uid}{TYPE} ? $configuration_data{$vol_uid}{TYPE} : "";
        if ($type ne "volume"){next;}
        if ($vol_name ne $label){next;}
        if (defined $performance_data{$st_type}{"volume"}{$vol_uid} && defined $configuration_data{$vol_uid}){
          push(@{$config_data{$uid}{children}},$vol_uid);
        }
        $vol_label_to_uid{$vol_name} = $vol_uid;
      }
    }
  }
  foreach my $uid (keys %config_data){
    $configuration_data{$uid} = $config_data{$uid};
  }

  ### test command for mapping host -> volume
  #$data = cmd("$api_version/hosts/volumes", "GET", 1, "host-mapping1"); cmd does not work
  #$data = cmd("$api_version/volumes/hosts", "GET", 1, "host-mapping2"); cmd does not work


  return;
}


sub set_data_host_conf{
  my $section = "host";
  my $data_config = cmd("$api_version/host", "GET", 1, $section);
  my $data_capacity = cmd("$api_version/host?space=true", "GET", 1, "host_capacity");
  #print Dumper \$data_config;
  my %test;
  if ($data_config eq ""){return;}
  foreach my $element (@{$data_config}){
    if (!defined $element->{name} || $element->{name} eq ""){next;}
    $test{$element->{name}}{id} = $element->{name};
    my $wwn = $element->{wwn};
    if (defined $wwn && @{$wwn}){
      $wwn = join( " ", @{$wwn} );
      $test{$element->{name}}{wwn} = $wwn;
    }
    my $iqn = $element->{iqn};
    if (defined $iqn && @{$iqn}){
      $iqn = join( " ", @{$iqn} );
      $test{$element->{name}}{iqn} = $iqn;
    }
    my $hgroup    = $element->{"hgroup"};
    if (defined $hgroup && $hgroup ne ""){
      my $uid = Xormon::create_hash_key($st_serial."host_group".$hgroup);
      if (defined $performance_data{$st_type}{"host_group"}{$uid}){
        push(@{$test{$element->{name}}{parents}},$uid);
        $test{$element->{name}}{host_group} = $hgroup;
      }
    }
    ### mapping host volumes
    my $data = cmd("$api_version/host/" . $element->{name} . "/volume", "GET", 1, $element->{name} . "-volumes");
    foreach my $volume (@{$data}){
      my $vol = $volume->{vol};
      foreach my $instance (keys %configuration_data){
        if (defined $configuration_data{$instance}{label} && defined $configuration_data{$instance}{pool_id} && $vol eq $configuration_data{$instance}{label}){
          push(@{$test{$element->{name}}{children}}, $instance);
          last;
        }
      }
    }
    #print Dumper \$data;
  }
  if ($data_capacity ne ""){
    foreach my $element (@{$data_capacity}){
      if ( !defined $element->{name} || $element->{name} eq "" ){next;}
      if (defined $test{$element->{name}} && Xormon::isdigit($element->{size})){
        $test{$element->{name}}{capacity_total} = $element->{size};
      }
      if (defined $test{$element->{name}} && Xormon::isdigit($element->{total})){
        $test{$element->{name}}{capacity_used} = $element->{total};
        if (Xormon::isdigit($test{$element->{name}}{capacity_total})){
          $test{$element->{name}}{capacity_free} = $test{$element->{name}}{capacity_total} - $test{$element->{name}}{capacity_used};
        }
      }
    }
  }
  #print Dumper \%test;
  convert_data($section,\%test, "conf");
  #print Dumper \$configuration_data{"41d2110b0b"};
}

sub set_data_volume2_conf{
  my $section = "volume";
  my $data = cmd("$api_version/volumes", "GET", 1, "volumes");
  if ($data eq "" || !defined $data->{items} || ref($data->{items}) ne "ARRAY"){return;}
  my $pool_uid = "";
  foreach my $uid (keys %configuration_data){
    if (defined $configuration_data{$uid}{TYPE} && $configuration_data{$uid}{TYPE} eq "pool"){
      $pool_uid = $uid;
      last;
    }
  }
  %configuration_data = set_metrics("conf",$section,$data,"serial",\%configuration_data);
  #print Dumper \%configuration_data;
  if ($pool_uid eq ""){return;}
  foreach my $uid (keys %configuration_data){
    if (defined $configuration_data{$uid}{TYPE} && $configuration_data{$uid}{TYPE} eq "volume"){
      push(@{$configuration_data{$uid}{parents}},$pool_uid);
    }
  }
}


sub set_data_volume_conf{
  my $section = "volume";
  my %test;
  my $data_config = cmd("$api_version/volume", "GET", 1, $section);
  my $data_capacity = cmd("$api_version/volume?space=true", "GET", 1, "volume_capacity");
  if ($data_config eq ""){return;}
  foreach my $element (@{$data_config}){
    if (!defined $element->{serial} || $element->{serial} eq "" || !defined $element->{name} || $element->{name} eq ""){next;}
    $test{$element->{name}}{id} = $element->{serial};
    $test{$element->{name}}{"lun_id"} = Xormon::formatWWN("624a9370".$element->{serial}); # KZ: Pure storage identifier (OUI): 624a9370
    if (Xormon::isdigit($element->{size})){
      $test{$element->{name}}{capacity_total} = $element->{size};
    }
  }
  if ($data_capacity ne ""){
    foreach my $element (@{$data_capacity}){
      if ( !defined $element->{name} || $element->{name} eq "" ){next;}
      if (defined $test{$element->{name}} && Xormon::isdigit($element->{total})){
        $test{$element->{name}}{capacity_used} = $element->{total};
        if (Xormon::isdigit($test{$element->{name}}{capacity_total})){
          $test{$element->{name}}{capacity_free} = $test{$element->{name}}{capacity_total} - $test{$element->{name}}{capacity_used};
        }
      }
      if (Xormon::isdigit($element->{system})){
        $test{$element->{name}}{system_capacity_used} = $element->{system};
      }
      if (Xormon::isdigit($element->{shared_space})){
        $test{$element->{name}}{shared_space_capacity_used} = $element->{shared_space};
      }
      if (Xormon::isdigit($element->{volumes})){
        $test{$element->{name}}{volumes_capacity_used} = $element->{volumes};
      }
      #if (Xormon::isdigit($element->{data_reduction})){
      #  $test{$element->{name}}{data_reduction_ratio} = $element->{data_reduction};
      #}
      #if (Xormon::isdigit($element->{total_reduction})){
      #  $test{$element->{name}}{total_reduction} = $element->{total_reduction};
      #}
      if (Xormon::isdigit($element->{thin_provisioning}) && Xormon::isdigit($test{$element->{name}}{capacity_total})){
        $test{$element->{name}}{virtual_capacity_total} = $element->{thin_provisioning} * $test{$element->{name}}{capacity_total};
        my $logical_capacity_used = $test{$element->{name}}{capacity_total} * (1 - $element->{thin_provisioning});
        $test{$element->{name}}{logical_capacity_used} = $logical_capacity_used;
      }
      if (Xormon::isdigit($element->{data_reduction})){
        $test{$element->{name}}{data_reduction_ratio} = $element->{data_reduction};
      }
      if (Xormon::isdigit($element->{"snapshots"})){
        $test{$element->{name}}{snapshot_capacity_used} = $element->{"snapshots"};
      }
    }
  }
  #print Dumper \%test;
  foreach my $uid (keys %configuration_data){
    foreach my $volume (keys %test){
      push(@{$test{$volume}{parents}}, $uid);
      $test{$volume}{pool_name} = $configuration_data{$uid}{name};
      $test{$volume}{pool_id} = $uid;
    }
  }
  convert_data($section,\%test,"conf");
  #print Dumper \%configuration_data;
}


sub sum_metric{
  my $metric = shift;
  my $data_tmp = shift;
  my @data = @{$data_tmp};
  my $response_metric = shift;
  my $numerator = shift;
  my $sum = "";
  my $numerator_sum = "";
  my $index = 0;
  foreach my $element (@data){
    if (Xormon::isdigit($element->{$metric})){
      #if ($element->{$metric} == 0){
      #  $element->{$metric} = int(rand(300));
      #}
      if (Xormon::isdigit($sum)){
        $sum = $sum + $element->{$metric};
        $index++;
      }
      else{
        $sum = $element->{$metric};
        $index++;
      }
      if (defined $response_metric && Xormon::isdigit($element->{$response_metric})){
        #if ($element->{$response_metric} == 0){
        #  my $x = 1000 + int(rand(3000 - 1000));
        #  $element->{$response_metric} = $x;
        #}
        if (Xormon::isdigit($numerator_sum)){
          $numerator_sum = $numerator_sum + ($element->{$response_metric} * $element->{$metric});
        }
        else{
          $numerator_sum = $element->{$response_metric} * $element->{$metric};
        }
      }
    }
  }
  if ($index == 0){return ("","","");}
  return ($sum / $index, $numerator_sum, $sum);
}

sub sum_metrics{
  my $data_tmp = shift;
  my $metric1 = shift;
  my $metric2 = shift;
  my %data = %{$data_tmp};
  my $sum = "";
  if (Xormon::isdigit($data{$metric1})){
    $sum = $data{$metric1};
  }
  if (Xormon::isdigit($data{$metric2})){
    if (Xormon::isdigit($sum)){
      $sum = $sum + $data{$metric2};
    }
    else{
      $sum = $data{$metric2};
    }
  }
  return $sum;
}

sub calculate_weighted_average{
  my $data_tmp = shift;
  my $numerator_metric1 = shift;
  my $denominator_metric1 = shift;
  my $numerator_metric2 = shift;
  my $denominator_metric2 = shift;


  my %data = %{$data_tmp};

  my $sum = "";
  my $denominator = "";
  if (Xormon::isdigit($data{$denominator_metric1}) && Xormon::isdigit($data{$numerator_metric1})){
    $sum = $data{$denominator_metric1} * $data{$numerator_metric1};
    $denominator = $data{$denominator_metric1};
  }
  if (Xormon::isdigit($data{$denominator_metric2}) && Xormon::isdigit($data{$numerator_metric2})){
    if (Xormon::isdigit($sum)){
      $sum = $sum + ($data{$denominator_metric2} * $data{$numerator_metric2});
      $denominator = $denominator + $data{$denominator_metric2};
    }
    else{
      $sum = $data{$denominator_metric2} * $data{$numerator_metric2};
      $denominator = $data{$denominator_metric2};
    }
  }
  if (Xormon::isdigit($sum) && Xormon::isdigit($denominator)){
    if ($denominator == 0){
      return 0;
    }
    return round($sum / $denominator,3);
  }
  return "";
}

sub set_data_host {
  my $i = shift;
  my $section     = "host";
  #my $data_capacity = "";
  my $data_performance = cmd("$api_version/host?action=monitor", "GET", 1, "host_performance$i");
  if (ref($data_performance) eq "ARRAY"){
    foreach my $element (@{$data_performance}){
      if (!defined $element->{name}){next;}
      push(@{$hosts{$element->{name}}{performance}},$element);
    }
  }
  undef $data_performance;
  $data_performance = cmd("$api_version/host?action=monitor&mirrored=true", "GET", 1, "host_performance_mirror$i");
  if (ref($data_performance) eq "ARRAY"){
    foreach my $element (@{$data_performance}){
      if (!defined $element->{name}){next;}
      push(@{$hosts{$element->{name}}{performance2}},$element);
    }
  }
  #print Dumper \%hosts;
  if ($i < 10){return;}

  my $data_config = cmd("$api_version/host", "GET", 0, $section);

  #print Dumper \$data_config;
  my $data_capacity = cmd("$api_version/host?space=true", "GET", 0, "host_capacity");
  #my $data_performance = cmd("$api_version/volume?action=monitor&names=rco-vg01/vol01&historical=1h", "GET", 1);
  my %test;
  if ($data_config eq ""){return;}
  foreach my $element (@{$data_config}){
    if (!defined $element->{name} || $element->{name} eq ""){next;}
    $test{$element->{name}}{id} = $element->{name};
    #if (Xormon::isdigit($element->{size})){
    #  $test{$element->{name}}{capacity_total} = $element->{size};
    #}
    #my $data_performance = cmd("$api_version/host?action=monitor&names=" . $element->{name} . "", "GET", 1);
    #my $data_performance = cmd("$api_version/host?action=monitor&historical=1h", "GET", 1);
    #print Dumper \$data_performance;
    if (!defined $hosts{$element->{name}}{performance}){next;}
    my $data_performance = $hosts{$element->{name}}{performance};
    if (ref($data_performance) eq "ARRAY"){
      $test{$element->{name}}{performance} = $data_performance;
      $test{$element->{name}}{time} = $test{$element->{name}}{performance}[-1]{time};
      #for (my $i = 1; $i < 13;$i++){
      #  push(@{$test{$element->{name}}{performance}}, pop(@{$data_performance}));
      #  if ($i == 1){
      #    $test{$element->{name}}{time} = $test{$element->{name}}{performance}[0]{time};
      #  }
      #}
    }
    if (ref($test{$element->{name}}{performance}) eq "ARRAY"){
      my ($read_io, $numerator_read, $denominator) = sum_metric("reads_per_sec", $test{$element->{name}}{performance}, "usec_per_read_op");
      $test{$element->{name}}{read_io} = $read_io;
      if (Xormon::isdigit($numerator_read) && Xormon::isdigit($read_io)){
        if ($read_io == 0){
          $test{$element->{name}}{resp_t_r} = 0;
        }
        else{
          $test{$element->{name}}{resp_t_r} = $numerator_read / ($denominator * 1000);
        }
      }
      my ($write_io, $numerator_write, $denominator2) = sum_metric("writes_per_sec", $test{$element->{name}}{performance}, "usec_per_write_op");
      $test{$element->{name}}{local_write_io} = $write_io;
      if (Xormon::isdigit($numerator_write) && Xormon::isdigit($write_io)){
        if ($write_io == 0){
          $test{$element->{name}}{local_resp_t_w} = 0;
        }
        else{
          $test{$element->{name}}{local_resp_t_w} = $numerator_write / ($denominator2 * 1000);
        }
      }
      ($test{$element->{name}}{read}, undef) = sum_metric("output_per_sec",$test{$element->{name}}{performance});
      ($test{$element->{name}}{local_write}, undef) = sum_metric("input_per_sec",$test{$element->{name}}{performance});
      delete $test{$element->{name}}{performance};
      #$test{$element->{name}}{io_rate} = sum_metrics($test{$element->{name}},"read_io", "write_io");
      #$test{$element->{name}}{data_rate} = sum_metrics($test{$element->{name}},"read", "write");
      #$test{$element->{name}}{data_rate} = sum_metrics($test{$element->{name}},"read", "write");
    }

    $data_performance = undef;
    #if (Xormon::isdigit($test{$element->{name}}{write_io}) && $test{$element->{name}}{write_io} == 0 && Xormon::isdigit($test{$element->{name}}{write}) && $test{$element->{name}}{write} == 0 && Xormon::isdigit($test{$element->{name}}{resp_t_w}) && $test{$element->{name}}{resp_t_w} == 0){
      #$data_performance = cmd("$api_version/volume?action=monitor&names=" . $element->{name} . "&historical=1h&mirrored=true", "GET", 1);
    $data_performance = $hosts{$element->{name}}{performance2};
    #}
    if (ref($data_performance) eq "ARRAY"){
      #for (my $i = 1; $i < 13;$i++){
      #  push(@{$test{$element->{name}}{performance2}}, pop(@{$data_performance}));
      #}
      $test{$element->{name}}{performance2} = $data_performance;
    }
    if (ref($test{$element->{name}}{performance2}) eq "ARRAY"){
      my ($write_io, $numerator_write, $denominator) = sum_metric("mirrored_writes_per_sec", $test{$element->{name}}{performance2}, "usec_per_mirrored_write_op");
      $test{$element->{name}}{mirrored_write_io} = $write_io;
      if (Xormon::isdigit($numerator_write) && Xormon::isdigit($write_io)){
        if ($write_io == 0){
          $test{$element->{name}}{mirrored_resp_t_w} = 0;
        }
        else{
          $test{$element->{name}}{mirrored_resp_t_w} = $numerator_write / ($denominator * 1000);
        }
      }
      ($test{$element->{name}}{mirrored_write}, undef) = sum_metric("mirrored_input_per_sec",$test{$element->{name}}{performance2});
      delete $test{$element->{name}}{performance2};
    }
    #$test{$element->{name}}{resp_t} = calculate_weighted_average($test{$element->{name}}, "resp_t_r", "read_io","resp_t_w", "write_io");
  }
  if ($data_capacity ne ""){
    foreach my $element (@{$data_capacity}){
      if ( !defined $element->{name} || $element->{name} eq "" ){next;}
      if (defined $test{$element->{name}} && Xormon::isdigit($element->{size})){
        $test{$element->{name}}{capacity_total} = $element->{size};
      }
      if (defined $test{$element->{name}} && Xormon::isdigit($element->{total})){
        $test{$element->{name}}{capacity_used} = $element->{total};
        if (Xormon::isdigit($test{$element->{name}}{capacity_total})){
          $test{$element->{name}}{capacity_free} = $test{$element->{name}}{capacity_total} - $test{$element->{name}}{capacity_used};
        }
      }
    }
  }
  foreach my $element (keys %test){
    $test{$element}{write_io} = sum_metrics($test{$element},"local_write_io", "mirrored_write_io");
    $test{$element}{io_rate} =  sum_metrics($test{$element},"write_io", "read_io");
    $test{$element}{write} = sum_metrics($test{$element},"local_write", "mirrored_write");
    $test{$element}{data_rate} =  sum_metrics($test{$element},"write", "read");
    $test{$element}{resp_t_w} = calculate_weighted_average($test{$element}, "local_resp_t_w", "local_write_io","mirrored_resp_t_w", "mirrored_write_io");
    $test{$element}{resp_t} = calculate_weighted_average($test{$element}, "resp_t_r", "read_io","resp_t_w", "write_io");
  }
  convert_data($section,\%test, "perf");
}

sub get_metrics{
  my $type = shift;
  my $section = shift;
  my %convert_metric;
  if ($type eq "conntest1"){
    $convert_metric{id} = "Serial";
    $convert_metric{array_name} = "Name";
    $convert_metric{version} = "Version";
    if ($api_version =~ m/^2/){
      delete $convert_metric{array_name};
      $convert_metric{name} = "Name";
    }
  }
  if ($type eq "hs"){
    $convert_metric{created} = "created";
    $convert_metric{id} = "id"; ### maybe name (in version 1)
    $convert_metric{code} = "code";
    $convert_metric{summary} = "summary";
    $convert_metric{description} = "details";
    $convert_metric{severity} = "severity";
    $convert_metric{issue} = "issue";
  }
  if ($type eq "hardware"){
    $convert_metric{name} = "name";
    $convert_metric{status} = "status";
    $convert_metric{identify} = "identify";
    $convert_metric{details} = "details";
    $convert_metric{slot} = "slot";
    $convert_metric{speed} = "speed";
    $convert_metric{temperature} = "temperature";
    $convert_metric{voltage} = "voltage";
  }
  if ($type eq "perf"){
    if ($section eq "fcport" || $section eq "ethport"){
      $convert_metric{received_bytes_per_sec} = "write";
      $convert_metric{total_errors_per_sec} = "error_rate";
      $convert_metric{transmitted_bytes_per_sec} = "read";
    }elsif ($section eq "protection_group"){
      $convert_metric{bytes_per_sec} = "data_rate";
    }
    else{
      $convert_metric{reads_per_sec} = "read_io";
      $convert_metric{write_bytes_per_sec} = "local_write";
      $convert_metric{read_bytes_per_sec} = "read";
      $convert_metric{usec_per_read_op} = "resp_t_r";
      $convert_metric{usec_per_write_op} = "local_resp_t_w";
      $convert_metric{mirrored_writes_per_sec} = "mirrored_write_io";
      $convert_metric{writes_per_sec} = "local_write_io";
      $convert_metric{mirrored_write_bytes_per_sec} = "mirrored_write";
      $convert_metric{usec_per_mirrored_write_op} = "mirrored_resp_t_w";
      if ($section eq "volume"){
        $convert_metric{san_usec_per_read_op} = "san_resp_t_r";
        $convert_metric{san_usec_per_write_op} = "san_local_resp_t_w";
        $convert_metric{san_usec_per_mirrored_write_op} = "san_mirrored_resp_t_w";
        $convert_metric{service_usec_per_read_op} = "service_resp_t_r";
        $convert_metric{service_usec_per_write_op} = "service_local_resp_t_w";
        $convert_metric{service_usec_per_mirrored_write_op} = "service_mirrored_resp_t_w";
        $convert_metric{queue_usec_per_read_op} = "queue_resp_t_r";
        $convert_metric{queue_usec_per_write_op} = "queue_local_resp_t_w";
        $convert_metric{queue_usec_per_mirrored_write_op} = "queue_mirrored_resp_t_w";
      }
      if ($section eq "pod"){
        $convert_metric{"lag"} = "replication_lag";
        $convert_metric{"bytes_per_sec_to_remote"} = "replication_out";
        $convert_metric{"bytes_per_sec_from_remote"} = "replication_in";

      }
    }
  }
  if ($type eq "conf"){
    $convert_metric{total_used} = "capacity_used";
    $convert_metric{total_physical} = "capacity_total"; ### now only for pods (Is it ok?)
    $convert_metric{name} = "label";
    if ($section eq "pool" || $section eq "pod"){
      $convert_metric{shared} = "shared_space_capacity_used";
      $convert_metric{unique} = "volumes_capacity_used";
      $convert_metric{system} = "system_capacity_used";
      $convert_metric{total_provisioned} = "virtual_capacity_total";
      $convert_metric{snapshots} = "snapshot_capacity_used";
      $convert_metric{replication} = "replication_capacity_used";
      $convert_metric{data_reduction} = "data_reduction_ratio";
      $convert_metric{total_reduction} = "total_reduction_ratio";
      $convert_metric{virtual} = "logical_capacity_used";
      if ($section eq "pool"){
        delete $convert_metric{total_physical};
        $convert_metric{capacity} = "capacity_total";
        $convert_metric{id} = "serial";
        $convert_metric{version} = "version";
      }
    }
    if ($section eq "volume"){
      delete $convert_metric{total_physical};
      $convert_metric{shared} = "shared_space_capacity_used";
      $convert_metric{unique} = "volumes_capacity_used";
      $convert_metric{system} = "system_capacity_used";
      $convert_metric{serial} = "lun_id";
      $convert_metric{snapshots} = "snapshot_capacity_used";
      $convert_metric{total_provisioned} = "capacity_total";
      #$convert_metric{virtual} = "virtual_capacity_total";
      $convert_metric{thin_provisioning} = "virtual_capacity_percent";
      $convert_metric{id} = "id";
      $convert_metric{data_reduction} = "data_reduction_ratio";
      $convert_metric{virtual} = "logical_capacity_used";
    }
    if ($section eq "host"){
      $convert_metric{host_group} = "host_group";
      delete $convert_metric{total_physical};
      $convert_metric{total_provisioned} = "capacity_total";
    }
    if ($section eq "volume_group"){
      $convert_metric{data_reduction} = "data_reduction_ratio";
      $convert_metric{virtual} = "logical_capacity_used";
      delete $convert_metric{total_physical};
      $convert_metric{total_provisioned} = "capacity_total";
      #$convert_metric{thin_provisioning} = "virtual_capacity_percent";

    }
    if ($section eq "host_group"){
      delete $convert_metric{total_physical};
      $convert_metric{total_provisioned} = "capacity_total";
    }
  }
  return %convert_metric;
}

sub set_data_host2{
  my $section = "host";
  my $data = cmd("$api_version/hosts/performance?resolution=300000","GET",1,"hosts-performance");
  if ($data eq "" || !defined $data->{items} || ref($data->{items}) ne "ARRAY"){return;}
  %performance_data = set_metrics("perf",$section,$data,"name",\%performance_data);
  if ($local_array_id ne ""){
    my $data_ba = cmd_retry("$api_version/hosts/performance/by-array?resolution=300000","GET",1,"hosts-performance-by-array");
    if ($data_ba ne "" && defined $data_ba->{items} && ref($data_ba->{items}) eq "ARRAY"){
      overwrite_read_metrics($section, $data_ba, "name");
    }
  }
  $data = cmd("$api_version/hosts", "GET", 0, "hosts");
  if ($data eq "" || !defined $data->{items} || ref($data->{items}) ne "ARRAY"){return;}
  my %config_data;
  %config_data = set_metrics("conf",$section,$data,"name",\%config_data);
  set_capacity($section,\%config_data);
}

sub set_data_pool2{
  my $section = "pool";
  my %config_data;
  my $data = cmd("$api_version/arrays/performance?resolution=300000","GET",1,"pools-performance");
  if ($data eq "" || !defined $data->{items} || ref($data->{items}) ne "ARRAY"){return;}
  %performance_data = set_metrics("perf",$section,$data,"id",\%performance_data);
  $data = cmd("$api_version/arrays", "GET", 0, "pools");
  if ($data eq "" || !defined $data->{items} || ref($data->{items}) ne "ARRAY"){return;}
  %config_data = set_metrics("conf",$section,$data,"id",\%config_data);
  set_capacity($section,\%config_data);

}

sub set_capacity{
  my $section = shift;
  my $data_tmp = shift;
  my %data = %{$data_tmp};
  foreach my $uid (keys %{$performance_data{$st_type}{$section}}){
    if (defined $data{$uid}){
      foreach my $t (keys %{$performance_data{$st_type}{$section}{$uid}}){
        foreach my $item (keys %{$data{$uid}}){
          if ($item =~ m/TYPE|label|lun_id|^id$|^parents$|^version|^serial/){next;}
          $performance_data{$st_type}{$section}{$uid}{$t}{$item} = $data{$uid}{$item};
        }
      }
    }
  }
}

sub overwrite_read_metrics{
  my $section = shift;
  my $data    = shift;
  my $key     = shift;
  my %read_keys = (
    reads_per_sec      => { out => "read_io",  mult => 1,     rounded => 0 },
    read_bytes_per_sec => { out => "read",      mult => 1,     rounded => 0 },
    usec_per_read_op   => { out => "resp_t_r",  mult => 0.001, rounded => 3 },
  );
  foreach my $item (@{$data->{items}}){
    next unless defined $item->{array} && defined $item->{array}{id};
    next unless $item->{array}{id} eq $local_array_id;
    my $id = defined $item->{$key} ? $item->{$key} : "";
    next if $id eq "";
    my $uid = Xormon::create_hash_key($st_serial.$section.$id);
    my $t = defined $item->{time} ? $item->{time} : "";
    next if $t eq "";
    if (!$enviroment){ $t = time() * 1000; }
    $t = $t / 1000;
    foreach my $api_key (keys %read_keys){
      if (Xormon::isdigit($item->{$api_key})){
        $performance_data{$st_type}{$section}{$uid}{$t}{ $read_keys{$api_key}{out} } = round($item->{$api_key} * $read_keys{$api_key}{mult}, $read_keys{$api_key}{rounded});
      }
    }
    my $entry = $performance_data{$st_type}{$section}{$uid}{$t};
    next unless defined $entry;
    $entry->{io_rate}   = sum_metrics($entry, "write_io",  "read_io");
    $entry->{data_rate} = sum_metrics($entry, "write",     "read");
    $entry->{resp_t}    = calculate_weighted_average($entry, "resp_t_r", "read_io", "resp_t_w", "write_io");
  }
}

sub set_data_pod2{
  my $section = "pod";

  my %config_data;
  my $data_config_raw = cmd("$api_version/pods", "GET", 0, "pods");
  if ($data_config_raw eq "" || !defined $data_config_raw->{items} || ref($data_config_raw->{items}) ne "ARRAY"){return;}
  my $count = scalar @{ $data_config_raw->{items} };
  my $data;
  if ($count > 1000){
    my @ids = map { $_->{id} } @{ $data_config_raw->{items} };
    my @all_results = ();
    my $batch_size = 100;
    for (my $i = 0; $i < @ids; $i += $batch_size) {
      my $end = $i + $batch_size - 1;
      $end = $#ids if $end > $#ids;
      my @batch = @ids[$i .. $end];
      my $batch_num = int($i / $batch_size) + 1;
      my $ids_string = join(",", @batch);
      my $data_perf = cmd("$api_version/pods/performance?resolution=300000&ids=$ids_string","GET",1,"pods-performance_$batch_num");
      if ($data_perf ne "" && defined $data_perf->{items} && ref($data_perf->{items}) eq "ARRAY"){
        push(@all_results, @{ $data_perf->{items} });
      }
    }
    $data = { items => \@all_results };
  }
  else{
    $data = cmd("$api_version/pods/performance?resolution=300000","GET",1,"pods-performance");
  }
  ### generated from the name field because the id was not available at that time.
  #For consistency, the same approach is used in v2, even though the id field is now present.
  if ($data eq "" || !defined $data->{items} || ref($data->{items}) ne "ARRAY"){return;}
  %performance_data = set_metrics("perf",$section,$data,"name",\%performance_data);
  %config_data = set_metrics("conf",$section,$data_config_raw,"name",\%config_data);
  set_capacity($section,\%config_data);

  if ($local_array_id ne ""){
    my @ba_items;
    if ($count > 1000){
      my @ids = map { $_->{id} } @{ $data_config_raw->{items} };
      my $batch_size = 100;
      for (my $i = 0; $i < @ids; $i += $batch_size){
        my $end = $i + $batch_size - 1;
        $end = $#ids if $end > $#ids;
        my $ids_string = join(",", @ids[$i .. $end]);
        my $batch_num = int($i / $batch_size) + 1;
        my $data_perf = cmd_retry("$api_version/pods/performance/by-array?resolution=300000&ids=$ids_string","GET",1,"pods-performance-by-array_$batch_num");
        if ($data_perf ne "" && defined $data_perf->{items} && ref($data_perf->{items}) eq "ARRAY"){
          push(@ba_items, @{ $data_perf->{items} });
        }
      }
    }
    else{
      my $data_ba = cmd_retry("$api_version/pods/performance/by-array?resolution=300000","GET",1,"pods-performance-by-array");
      if ($data_ba ne "" && defined $data_ba->{items} && ref($data_ba->{items}) eq "ARRAY"){
        @ba_items = @{ $data_ba->{items} };
      }
    }
    if (@ba_items){
      overwrite_read_metrics($section, {items => \@ba_items}, "name");
    }
  }

  ### add lag metric ###
  $data = cmd("$api_version/pod-replica-links/lag?resolution=300000","GET",1,"pods-performance-lag");
  if ($data ne "" && defined $data->{items} && ref($data->{items}) eq "ARRAY"){
    %performance_data = set_metrics("perf",$section,$data,"name",\%performance_data,"pod_lag");
  }

  ### add replication metrics inbound outbound
  $data = cmd("$api_version/pod-replica-links/performance/replication?resolution=300000","GET",1,"performance-pods-replication");
  if ($data ne "" && defined $data->{items} && ref($data->{items}) eq "ARRAY"){
    %performance_data = set_metrics("perf",$section,$data,"name",\%performance_data,"pod_replication");
  }
  ###
  #print Dumper \$performance_data{$st_type}{$section};
  ###
}

sub set_data_volume2{
  my $section = "volume";
  my %config_data;
  my $data_config_raw = cmd("$api_version/volumes", "GET", 0, "volumes");
  if ($data_config_raw eq "" || !defined $data_config_raw->{items} || ref($data_config_raw->{items}) ne "ARRAY"){return;}
  my $count = scalar @{ $data_config_raw->{items} };
  my $data;
  if ($count > 1000){
    my @ids = map { $_->{id} } @{ $data_config_raw->{items} };
    my @all_results = ();
    my $batch_size = 100;
    for (my $i = 0; $i < @ids; $i += $batch_size) {
      my $end = $i + $batch_size - 1;
      $end = $#ids if $end > $#ids;
      my @batch = @ids[$i .. $end];
      my $batch_num = int($i / $batch_size) + 1;
      my $ids_string = join(",", @batch);
      my $data_perf = cmd("$api_version/volumes/performance?resolution=300000&ids=$ids_string","GET",1,"volumes-performance_$batch_num");
      if ($data_perf ne "" && defined $data_perf->{items} && ref($data_perf->{items}) eq "ARRAY"){
        push(@all_results, @{ $data_perf->{items} });
      }
    }
    $data = { items => \@all_results };
  }
  else{
    $data = cmd("$api_version/volumes/performance?resolution=300000","GET",1,"volumes-performance");
  }
  if ($data eq "" || !defined $data->{items} || ref($data->{items}) ne "ARRAY"){return;}
  my %perf_data;
  %perf_data = set_metrics("perf",$section,$data,"id",\%perf_data);

  %config_data = set_metrics("conf",$section,$data_config_raw,"serial",\%config_data);
  my %id_to_real_uid;
  foreach my $uid (keys %config_data){
    if (!defined $config_data{$uid}{id}){next;}
    my $fake_uid = Xormon::create_hash_key_long($st_serial.$section.$config_data{$uid}{id}); ### for migration
    if (defined $perf_data{$st_type}{$section}{$fake_uid}){
      $performance_data{$st_type}{$section}{$uid} = $perf_data{$st_type}{$section}{$fake_uid};
    }
    $id_to_real_uid{ $config_data{$uid}{id} } = $uid;
  }
  if ($local_array_id ne ""){
    my @ba_items;
    if ($count > 1000){
      my @ids = map { $_->{id} } @{ $data_config_raw->{items} };
      my $batch_size = 100;
      for (my $i = 0; $i < @ids; $i += $batch_size){
        my $end = $i + $batch_size - 1;
        $end = $#ids if $end > $#ids;
        my $ids_string = join(",", @ids[$i .. $end]);
        my $batch_num = int($i / $batch_size) + 1;
        my $data_perf = cmd_retry("$api_version/volumes/performance/by-array?resolution=300000&ids=$ids_string","GET",1,"volumes-performance-by-array_$batch_num");
        if ($data_perf ne "" && defined $data_perf->{items} && ref($data_perf->{items}) eq "ARRAY"){
          push(@ba_items, @{ $data_perf->{items} });
        }
      }
    }
    else{
      my $data_ba = cmd_retry("$api_version/volumes/performance/by-array?resolution=300000","GET",1,"volumes-performance-by-array");
      if ($data_ba ne "" && defined $data_ba->{items} && ref($data_ba->{items}) eq "ARRAY"){
        @ba_items = @{ $data_ba->{items} };
      }
    }
    if (@ba_items){
      my %read_keys = (
        reads_per_sec      => { out => "read_io",  mult => 1,     rounded => 0 },
        read_bytes_per_sec => { out => "read",      mult => 1,     rounded => 0 },
        usec_per_read_op   => { out => "resp_t_r",  mult => 0.001, rounded => 3 },
      );
      foreach my $item (@ba_items){
        next unless defined $item->{array} && defined $item->{array}{id};
        next unless $item->{array}{id} eq $local_array_id;
        my $id = defined $item->{id} ? $item->{id} : "";
        next if $id eq "";
        my $uid = $id_to_real_uid{$id};
        next unless defined $uid;
        my $t = defined $item->{time} ? $item->{time} : "";
        next if $t eq "";
        if (!$enviroment){ $t = time() * 1000; }
        $t = $t / 1000;
        foreach my $api_key (keys %read_keys){
          if (Xormon::isdigit($item->{$api_key})){
            $performance_data{$st_type}{$section}{$uid}{$t}{ $read_keys{$api_key}{out} } = round($item->{$api_key} * $read_keys{$api_key}{mult}, $read_keys{$api_key}{rounded});
          }
        }
        my $entry = $performance_data{$st_type}{$section}{$uid}{$t};
        next unless defined $entry;
        $entry->{io_rate}   = sum_metrics($entry, "write_io",  "read_io");
        $entry->{data_rate} = sum_metrics($entry, "write",     "read");
        $entry->{resp_t}    = calculate_weighted_average($entry, "resp_t_r", "read_io", "resp_t_w", "write_io");
      }
    }
  }
  set_capacity($section,\%config_data);

  #print Dumper \$performance_data{$st_type}{$section};
}

sub set_data_host_group2{
  my $section = "host_group";
  my $data = cmd("$api_version/host-groups/performance?resolution=300000","GET",1,"host-groups-performance");
  if ($data eq "" || !defined $data->{items} || ref($data->{items}) ne "ARRAY"){return;}
  %performance_data = set_metrics("perf",$section,$data,"name",\%performance_data);
  if ($local_array_id ne ""){
    my $data_ba = cmd_retry("$api_version/host-groups/performance/by-array?resolution=300000","GET",1,"host-groups-performance-by-array");
    if ($data_ba ne "" && defined $data_ba->{items} && ref($data_ba->{items}) eq "ARRAY"){
      overwrite_read_metrics($section, $data_ba, "name");
    }
  }
  $data = cmd("$api_version/host-groups", "GET", 0, "host-groups");
  if ($data eq "" || !defined $data->{items} || ref($data->{items}) ne "ARRAY"){return;}
  my %config_data;
  %config_data = set_metrics("conf",$section,$data,"name",\%config_data);
  set_capacity($section,\%config_data);
}

sub set_data_host_group {
  my $i = shift;
  my $section     = "host_group";
  #my $data_capacity = "";
  my $data_performance = cmd("$api_version/hgroup?action=monitor", "GET", 1, "hgroup_performance$i");
  if (ref($data_performance) eq "ARRAY"){
    foreach my $element (@{$data_performance}){
      if (!defined $element->{name}){next;}
      push(@{$hosts{$element->{name}}{performance}},$element);
    }
  }
  undef $data_performance;
  $data_performance = cmd("$api_version/hgroup?action=monitor&mirrored=true", "GET", 1, "hgroup_performance_mirror$i");
  if (ref($data_performance) eq "ARRAY"){
    foreach my $element (@{$data_performance}){
      if (!defined $element->{name}){next;}
      push(@{$hosts{$element->{name}}{performance2}},$element);
    }
  }
  #print Dumper \%hosts;
  if ($i < 10){return;}

  my $data_config = cmd("$api_version/hgroup", "GET", 0, $section);

  #print Dumper \$data_config;
  my $data_capacity = cmd("$api_version/hgroup?space=true", "GET", 0, "host_group_capacity");
  #my $data_performance = cmd("$api_version/volume?action=monitor&names=rco-vg01/vol01&historical=1h", "GET", 1);
  my %test;
  if ($data_config eq ""){return;}
  foreach my $element (@{$data_config}){
    if (!defined $element->{name} || $element->{name} eq ""){next;}
    $test{$element->{name}}{id} = $element->{name};
    #if (Xormon::isdigit($element->{size})){
    #  $test{$element->{name}}{capacity_total} = $element->{size};
    #}
    #my $data_performance = cmd("$api_version/host?action=monitor&names=" . $element->{name} . "", "GET", 1);
    #my $data_performance = cmd("$api_version/host?action=monitor&historical=1h", "GET", 1);
    #print Dumper \$data_performance;
    if (!defined $hosts{$element->{name}}{performance}){next;}
    my $data_performance = $hosts{$element->{name}}{performance};
    if (ref($data_performance) eq "ARRAY"){
      $test{$element->{name}}{performance} = $data_performance;
      $test{$element->{name}}{time} = $test{$element->{name}}{performance}[-1]{time};
      #for (my $i = 1; $i < 13;$i++){
      #  push(@{$test{$element->{name}}{performance}}, pop(@{$data_performance}));
      #  if ($i == 1){
      #    $test{$element->{name}}{time} = $test{$element->{name}}{performance}[0]{time};
      #  }
      #}
    }
    if (ref($test{$element->{name}}{performance}) eq "ARRAY"){
      my ($read_io, $numerator_read, $denominator) = sum_metric("reads_per_sec", $test{$element->{name}}{performance}, "usec_per_read_op");
      $test{$element->{name}}{read_io} = $read_io;
      if (Xormon::isdigit($numerator_read) && Xormon::isdigit($read_io)){
        if ($read_io == 0){
          $test{$element->{name}}{resp_t_r} = 0;
        }
        else{
          $test{$element->{name}}{resp_t_r} = $numerator_read / ($denominator * 1000);
        }
      }
      my ($write_io, $numerator_write, $denominator2) = sum_metric("writes_per_sec", $test{$element->{name}}{performance}, "usec_per_write_op");
      $test{$element->{name}}{local_write_io} = $write_io;
      if (Xormon::isdigit($numerator_write) && Xormon::isdigit($write_io)){
        if ($write_io == 0){
          $test{$element->{name}}{local_resp_t_w} = 0;
        }
        else{
          $test{$element->{name}}{local_resp_t_w} = $numerator_write / ($denominator2 * 1000);
        }
      }
      ($test{$element->{name}}{read}, undef) = sum_metric("output_per_sec",$test{$element->{name}}{performance});
      ($test{$element->{name}}{local_write}, undef) = sum_metric("input_per_sec",$test{$element->{name}}{performance});
      delete $test{$element->{name}}{performance};
      #$test{$element->{name}}{io_rate} = sum_metrics($test{$element->{name}},"read_io", "write_io");
      #$test{$element->{name}}{data_rate} = sum_metrics($test{$element->{name}},"read", "write");
      #$test{$element->{name}}{data_rate} = sum_metrics($test{$element->{name}},"read", "write");
    }

    $data_performance = undef;
    #if (Xormon::isdigit($test{$element->{name}}{write_io}) && $test{$element->{name}}{write_io} == 0 && Xormon::isdigit($test{$element->{name}}{write}) && $test{$element->{name}}{write} == 0 && Xormon::isdigit($test{$element->{name}}{resp_t_w}) && $test{$element->{name}}{resp_t_w} == 0){
      #$data_performance = cmd("$api_version/volume?action=monitor&names=" . $element->{name} . "&historical=1h&mirrored=true", "GET", 1);
    $data_performance = $hosts{$element->{name}}{performance2};

    #}
    if (ref($data_performance) eq "ARRAY"){
      #for (my $i = 1; $i < 13;$i++){
      #  push(@{$test{$element->{name}}{performance2}}, pop(@{$data_performance}));
      #}
      $test{$element->{name}}{performance2} = $data_performance;
    }
    if (ref($test{$element->{name}}{performance2}) eq "ARRAY"){
      my ($write_io, $numerator_write, $denominator) = sum_metric("mirrored_writes_per_sec", $test{$element->{name}}{performance2}, "usec_per_mirrored_write_op");
      $test{$element->{name}}{mirrored_write_io} = $write_io;
      if (Xormon::isdigit($numerator_write) && Xormon::isdigit($write_io)){
        if ($write_io == 0){
          $test{$element->{name}}{mirrored_resp_t_w} = 0;
        }
        else{
          $test{$element->{name}}{mirrored_resp_t_w} = $numerator_write / ($denominator * 1000);
        }
      }
      ($test{$element->{name}}{mirrored_write}, undef) = sum_metric("mirrored_input_per_sec",$test{$element->{name}}{performance2});
      delete $test{$element->{name}}{performance2};
    }
    #$test{$element->{name}}{resp_t} = calculate_weighted_average($test{$element->{name}}, "resp_t_r", "read_io","resp_t_w", "write_io");
  }
  if ($data_capacity ne ""){
    foreach my $element (@{$data_capacity}){
      if ( !defined $element->{name} || $element->{name} eq "" ){next;}
      if (defined $test{$element->{name}} && Xormon::isdigit($element->{size})){
        $test{$element->{name}}{capacity_total} = $element->{size};
      }
      if (defined $test{$element->{name}} && Xormon::isdigit($element->{total})){
        $test{$element->{name}}{capacity_used} = $element->{total};
        if (Xormon::isdigit($test{$element->{name}}{capacity_total})){
          $test{$element->{name}}{capacity_free} = $test{$element->{name}}{capacity_total} - $test{$element->{name}}{capacity_used};
        }
      }
    }
  }
  foreach my $element (keys %test){
    $test{$element}{write_io} = sum_metrics($test{$element},"local_write_io", "mirrored_write_io");
    $test{$element}{io_rate} =  sum_metrics($test{$element},"write_io", "read_io");
    $test{$element}{write} = sum_metrics($test{$element},"local_write", "mirrored_write");
    $test{$element}{data_rate} =  sum_metrics($test{$element},"write", "read");
    $test{$element}{resp_t_w} = calculate_weighted_average($test{$element}, "local_resp_t_w", "local_write_io","mirrored_resp_t_w", "mirrored_write_io");
    $test{$element}{resp_t} = calculate_weighted_average($test{$element}, "resp_t_r", "read_io","resp_t_w", "write_io");
  }
  convert_data($section,\%test, "perf");
}

sub set_data_host_group_conf {
  my $section     = "host_group";
  #my $data_capacity = "";
  my $data_config = cmd("$api_version/hgroup", "GET", 1, $section);
  #print Dumper \$data_config;
  my $data_capacity = cmd("$api_version/hgroup?space=true", "GET", 1, "host_group_capacity");
  my %test;
  if ($data_config eq ""){return;}
  foreach my $element (@{$data_config}){
    if (!defined $element->{name} || $element->{name} eq ""){next;}
    $test{$element->{name}}{id} = $element->{name};
    my $hosts = $element->{hosts};
    foreach my $host (@{$hosts}){
      #my $uid = Xormon::create_hash_key($st_serial."host".$host);
      #push(@{$test{$element->{name}}{children}},$uid); host-group -> host mapping in set_data_host_conf
      if (defined $test{$element->{name}}{hosts}){
        $test{$element->{name}}{hosts} = $test{$element->{name}}{hosts} . " " . $host;
      }
      else{
        $test{$element->{name}}{hosts} = $host;
      }
    }
  }
  if ($data_capacity ne ""){
    foreach my $element (@{$data_capacity}){
      if ( !defined $element->{name} || $element->{name} eq "" ){next;}
      if (defined $test{$element->{name}} && Xormon::isdigit($element->{size})){
        $test{$element->{name}}{capacity_total} = $element->{size};
      }
      if (defined $test{$element->{name}} && Xormon::isdigit($element->{total})){
        $test{$element->{name}}{capacity_used} = $element->{total};
        if (Xormon::isdigit($test{$element->{name}}{capacity_total})){
          $test{$element->{name}}{capacity_free} = $test{$element->{name}}{capacity_total} - $test{$element->{name}}{capacity_used};
        }
      }
    }
  }
  convert_data($section,\%test, "conf");
}

sub set_data_volume {
  my $section     = "volume";
  my $data_config = cmd("$api_version/volume", "GET", 0, $section);
  my $data_capacity = cmd("$api_version/volume?space=true", "GET", 0, "volume_capacity");
  #print Dumper \$data_config;
  #print Dumper $data_capacity;
  #my $data_performance = cmd("$api_version/volume?action=monitor&names=rco-vg01/vol01&historical=1h", "GET", 1);
  my %test;
  if ($data_config eq ""){return;}
  foreach my $element (@{$data_config}){
    if (!defined $element->{serial} || $element->{serial} eq "" || !defined $element->{name} || $element->{name} eq ""){next;}
    $test{$element->{name}}{id} = $element->{serial};
    if (Xormon::isdigit($element->{size})){
      $test{$element->{name}}{capacity_total} = $element->{size};
    }
    my $data_performance = cmd("$api_version/volume?action=monitor&names=" . $element->{name} . "&historical=1h", "GET", 1, $element->{name});
    #print Dumper \$data_performance;
    if (ref($data_performance) eq "ARRAY"){
      for (my $i = 1; $i < 11;$i++){
        push(@{$test{$element->{name}}{performance}}, pop(@{$data_performance}));
        if ($i == 1){
          $test{$element->{name}}{time} = $test{$element->{name}}{performance}[0]{time};
        }
      }
    }
    if (ref($test{$element->{name}}{performance}) eq "ARRAY"){
      my ($read_io, $numerator_read, $denominator) = sum_metric("reads_per_sec", $test{$element->{name}}{performance}, "usec_per_read_op");
      $test{$element->{name}}{read_io} = $read_io;
      if (Xormon::isdigit($numerator_read) && Xormon::isdigit($read_io)){
        if ($read_io == 0){
          $test{$element->{name}}{resp_t_r} = 0;
        }
        else{
          $test{$element->{name}}{resp_t_r} = $numerator_read / ($denominator * 1000);
        }
      }
      my ($write_io, $numerator_write, $denominator2) = sum_metric("writes_per_sec", $test{$element->{name}}{performance}, "usec_per_write_op");
      $test{$element->{name}}{local_write_io} = $write_io;
      if (Xormon::isdigit($numerator_write) && Xormon::isdigit($write_io)){
        if ($write_io == 0){
          $test{$element->{name}}{local_resp_t_w} = 0;
        }
        else{
          $test{$element->{name}}{local_resp_t_w} = $numerator_write / ($denominator2 * 1000);
        }
      }
      ($test{$element->{name}}{read}, undef) = sum_metric("output_per_sec",$test{$element->{name}}{performance});
      ($test{$element->{name}}{local_write}, undef) = sum_metric("input_per_sec",$test{$element->{name}}{performance});
      delete $test{$element->{name}}{performance};
      #$test{$element->{name}}{io_rate} = sum_metrics($test{$element->{name}},"read_io", "write_io");
      #$test{$element->{name}}{data_rate} = sum_metrics($test{$element->{name}},"read", "write");
      #$test{$element->{name}}{data_rate} = sum_metrics($test{$element->{name}},"read", "write");
    }

    $data_performance = undef;
    #if (Xormon::isdigit($test{$element->{name}}{write_io}) && $test{$element->{name}}{write_io} == 0 && Xormon::isdigit($test{$element->{name}}{write}) && $test{$element->{name}}{write} == 0 && Xormon::isdigit($test{$element->{name}}{resp_t_w}) && $test{$element->{name}}{resp_t_w} == 0){
    my $mirror_file = $element->{name} . "_mirror";
    $data_performance = cmd("$api_version/volume?action=monitor&names=" . $element->{name} . "&historical=1h&mirrored=true", "GET", 1, $mirror_file);
    #}
    if (ref($data_performance) eq "ARRAY"){
      for (my $i = 1; $i < 11;$i++){
        push(@{$test{$element->{name}}{performance2}}, pop(@{$data_performance}));
      }
    }
    if (ref($test{$element->{name}}{performance2}) eq "ARRAY"){
      my ($write_io, $numerator_write, $denominator) = sum_metric("mirrored_writes_per_sec", $test{$element->{name}}{performance2}, "usec_per_mirrored_write_op");
      $test{$element->{name}}{mirrored_write_io} = $write_io;
      if (Xormon::isdigit($numerator_write) && Xormon::isdigit($write_io)){
        if ($write_io == 0){
          $test{$element->{name}}{mirrored_resp_t_w} = 0;
        }
        else{
          $test{$element->{name}}{mirrored_resp_t_w} = $numerator_write / ($denominator * 1000);
        }
      }
      ($test{$element->{name}}{mirrored_write}, undef) = sum_metric("mirrored_input_per_sec",$test{$element->{name}}{performance2});
      delete $test{$element->{name}}{performance2};
    }
    #$test{$element->{name}}{resp_t} = calculate_weighted_average($test{$element->{name}}, "resp_t_r", "read_io","resp_t_w", "write_io");
  }
  if ($data_capacity ne ""){
    foreach my $element (@{$data_capacity}){
      if ( !defined $element->{name} || $element->{name} eq "" ){next;}
      if (defined $test{$element->{name}} && Xormon::isdigit($element->{total})){
        $test{$element->{name}}{capacity_used} = $element->{total};
        if (Xormon::isdigit($test{$element->{name}}{capacity_total})){
          $test{$element->{name}}{capacity_free} = $test{$element->{name}}{capacity_total} - $test{$element->{name}}{capacity_used};
        }
      }
      if (Xormon::isdigit($element->{system})){
        $test{$element->{name}}{system_capacity_used} = $element->{system};
      }
      if (Xormon::isdigit($element->{shared_space})){
        $test{$element->{name}}{shared_space_capacity_used} = $element->{shared_space};
      }
      if (Xormon::isdigit($element->{volumes})){
        $test{$element->{name}}{volumes_capacity_used} = $element->{volumes};
      }
      #if (Xormon::isdigit($element->{data_reduction})){
      #  $test{$element->{name}}{data_reduction_ratio} = $element->{data_reduction};
      #}
      #if (Xormon::isdigit($element->{total_reduction})){
      #  $test{$element->{name}}{total_reduction} = $element->{total_reduction};
      #}
      if (Xormon::isdigit($element->{thin_provisioning}) && Xormon::isdigit($test{$element->{name}}{capacity_total})){
        $test{$element->{name}}{virtual_capacity_total} = $element->{thin_provisioning} * $test{$element->{name}}{capacity_total};
        my $logical_capacity_used = $test{$element->{name}}{capacity_total} * (1 - $element->{thin_provisioning});
        $test{$element->{name}}{logical_capacity_used} = $logical_capacity_used;
      }
      if (Xormon::isdigit($element->{data_reduction})){
        $test{$element->{name}}{data_reduction_ratio} = $element->{data_reduction};
      }
      if (Xormon::isdigit($element->{"snapshots"})){
        $test{$element->{name}}{snapshot_capacity_used} = $element->{"snapshots"};
      }
    }
  }
  foreach my $element (keys %test){
    $test{$element}{write_io} = sum_metrics($test{$element},"local_write_io", "mirrored_write_io");
    $test{$element}{io_rate} =  sum_metrics($test{$element},"write_io", "read_io");
    $test{$element}{write} = sum_metrics($test{$element},"local_write", "mirrored_write");
    $test{$element}{data_rate} =  sum_metrics($test{$element},"write", "read");
    $test{$element}{resp_t_w} = calculate_weighted_average($test{$element}, "local_resp_t_w", "local_write_io","mirrored_resp_t_w", "mirrored_write_io");
    $test{$element}{resp_t} = calculate_weighted_average($test{$element}, "resp_t_r", "read_io","resp_t_w", "write_io");
  }
  #print Dumper \%test;
  convert_data($section,\%test, "perf");
}
sub set_data_pod {
  my $section     = "pod";
  my $data_config = cmd("$api_version/pod", "GET", 0, $section);
  my $data_capacity = cmd("$api_version/pod?space=true", "GET", 0, "pod_capacity");
  #my $data_performance = cmd("$api_version/volume?action=monitor&names=rco-vg01/vol01&historical=1h", "GET", 1);
  my %test;
  if ($data_config eq ""){return;}
  #print Dumper \$data_config;
  #print Dumper \$data_capacity;
  #return;
  foreach my $element (@{$data_config}){
    if (!defined $element->{name} || $element->{name} eq ""){next;}
    $test{$element->{name}}{id} = $element->{name};
    my $data_performance = cmd("$api_version/pod?action=monitor&names=" . $element->{name} . "&historical=1h", "GET", 1, $element->{name});
    #print Dumper \$data_performance;
    #return;
    if (ref($data_performance) eq "ARRAY"){
      for (my $i = 1; $i < 11;$i++){
        push(@{$test{$element->{name}}{performance}}, pop(@{$data_performance}));
        if ($i == 1){
          $test{$element->{name}}{time} = $test{$element->{name}}{performance}[0]{time};
        }
      }
    }
    if (ref($test{$element->{name}}{performance}) eq "ARRAY"){
      my ($read_io, $numerator_read, $denominator) = sum_metric("reads_per_sec", $test{$element->{name}}{performance}, "usec_per_read_op");
      $test{$element->{name}}{read_io} = $read_io;
      if (Xormon::isdigit($numerator_read) && Xormon::isdigit($read_io)){
        if ($read_io == 0){
          $test{$element->{name}}{resp_t_r} = 0;
        }
        else{
          $test{$element->{name}}{resp_t_r} = $numerator_read / ($denominator * 1000);
        }
      }
      my ($write_io, $numerator_write, $denominator2) = sum_metric("writes_per_sec", $test{$element->{name}}{performance}, "usec_per_write_op");
      $test{$element->{name}}{local_write_io} = $write_io;
      if (Xormon::isdigit($numerator_write) && Xormon::isdigit($write_io)){
        if ($write_io == 0){
          $test{$element->{name}}{local_resp_t_w} = 0;
        }
        else{
          $test{$element->{name}}{local_resp_t_w} = $numerator_write / ($denominator2 * 1000);
        }
      }
      ($test{$element->{name}}{read}, undef) = sum_metric("output_per_sec",$test{$element->{name}}{performance});
      ($test{$element->{name}}{local_write}, undef) = sum_metric("input_per_sec",$test{$element->{name}}{performance});
      delete $test{$element->{name}}{performance};
      #$test{$element->{name}}{io_rate} = sum_metrics($test{$element->{name}},"read_io", "write_io");
      #$test{$element->{name}}{data_rate} = sum_metrics($test{$element->{name}},"read", "write");
      #$test{$element->{name}}{data_rate} = sum_metrics($test{$element->{name}},"read", "write");
    }

    $data_performance = undef;
    #if (Xormon::isdigit($test{$element->{name}}{write_io}) && $test{$element->{name}}{write_io} == 0 && Xormon::isdigit($test{$element->{name}}{write}) && $test{$element->{name}}{write} == 0 && Xormon::isdigit($test{$element->{name}}{resp_t_w}) && $test{$element->{name}}{resp_t_w} == 0){
    my $mirror_file = $element->{name} . "_mirror";
    $data_performance = cmd("$api_version/pod?action=monitor&names=" . $element->{name} . "&historical=1h&mirrored=true", "GET", 1, $element->{name});
    #}
    if (ref($data_performance) eq "ARRAY"){
      for (my $i = 1; $i < 11;$i++){
        push(@{$test{$element->{name}}{performance2}}, pop(@{$data_performance}));
      }
    }
    if (ref($test{$element->{name}}{performance2}) eq "ARRAY"){
      my ($write_io, $numerator_write, $denominator) = sum_metric("mirrored_writes_per_sec", $test{$element->{name}}{performance2}, "usec_per_mirrored_write_op");
      $test{$element->{name}}{mirrored_write_io} = $write_io;
      if (Xormon::isdigit($numerator_write) && Xormon::isdigit($write_io)){
        if ($write_io == 0){
          $test{$element->{name}}{mirrored_resp_t_w} = 0;
        }
        else{
          $test{$element->{name}}{mirrored_resp_t_w} = $numerator_write / ($denominator * 1000);
        }
      }
      ($test{$element->{name}}{mirrored_write}, undef) = sum_metric("mirrored_input_per_sec",$test{$element->{name}}{performance2});
      delete $test{$element->{name}}{performance2};
    }
    #$test{$element->{name}}{resp_t} = calculate_weighted_average($test{$element->{name}}, "resp_t_r", "read_io","resp_t_w", "write_io");
  }
  if ($data_capacity ne ""){
    foreach my $element (@{$data_capacity}){
      if ( !defined $element->{name} || $element->{name} eq "" ){next;}
      if (defined $test{$element->{name}} && Xormon::isdigit($element->{size})){
        $test{$element->{name}}{capacity_total} = $element->{size};
      }
      if (defined $test{$element->{name}} && Xormon::isdigit($element->{total})){
        $test{$element->{name}}{capacity_used} = $element->{total};
        if (Xormon::isdigit($test{$element->{name}}{capacity_total})){
          $test{$element->{name}}{capacity_free} = $test{$element->{name}}{capacity_total} - $test{$element->{name}}{capacity_used};
        }
      }
      if (Xormon::isdigit($element->{replication})){
        $test{$element->{name}}{replication_capacity_used} = $element->{replication};
        if (Xormon::isdigit($replication_capacity_used)){
          $replication_capacity_used = $replication_capacity_used + $element->{replication};
        }
        else{
          $replication_capacity_used = $element->{replication};
        }
      }
      if (Xormon::isdigit($element->{shared})){
        $test{$element->{name}}{shared_space_capacity_used} = $element->{shared};
      }
      if (Xormon::isdigit($element->{volumes})){
        $test{$element->{name}}{volumes_capacity_used} = $element->{volumes};
      }
      #if (Xormon::isdigit($element->{data_reduction})){
      #  $test{$element->{name}}{data_reduction_ratio} = $element->{data_reduction};
      #}
      #if (Xormon::isdigit($element->{total_reduction})){
      #  $test{$element->{name}}{total_reduction} = $element->{total_reduction};
      #}
      if (Xormon::isdigit($element->{thin_provisioning}) && Xormon::isdigit($test{$element->{name}}{capacity_total})){
        $test{$element->{name}}{virtual_capacity_total} = $element->{thin_provisioning} * $test{$element->{name}}{capacity_total};
        my $logical_capacity_used = $test{$element->{name}}{capacity_total} * (1 - $element->{thin_provisioning});
        $test{$element->{name}}{logical_capacity_used} = $logical_capacity_used;
      }
      if (Xormon::isdigit($element->{data_reduction})){
        $test{$element->{name}}{data_reduction_ratio} = $element->{data_reduction};
      }
      if (Xormon::isdigit($element->{"snapshots"})){
        $test{$element->{name}}{snapshot_capacity_used} = $element->{"snapshots"};
      }
    }
  }
  foreach my $element (keys %test){
    $test{$element}{write_io} = sum_metrics($test{$element},"local_write_io", "mirrored_write_io");
    $test{$element}{io_rate} =  sum_metrics($test{$element},"write_io", "read_io");
    $test{$element}{write} = sum_metrics($test{$element},"local_write", "mirrored_write");
    $test{$element}{data_rate} =  sum_metrics($test{$element},"write", "read");
    $test{$element}{resp_t_w} = calculate_weighted_average($test{$element}, "local_resp_t_w", "local_write_io","mirrored_resp_t_w", "mirrored_write_io");
    $test{$element}{resp_t} = calculate_weighted_average($test{$element}, "resp_t_r", "read_io","resp_t_w", "write_io");
  }
  #print Dumper \%test;
  convert_data($section,\%test, "perf");
}

sub set_data_pod2_conf{
  my $section = "pod";
  my $data = cmd("$api_version/pods", "GET", 1, "pods");
  if ($data eq "" || !defined $data->{items} || ref($data->{items}) ne "ARRAY"){return;}
  %configuration_data = set_metrics("conf",$section,$data,"name",\%configuration_data);

}

sub set_data_pod_conf {
  $replication_capacity_used = "";
  my %test;
  my $section     = "pod";
  my $data_config = cmd("$api_version/pod", "GET", 1, $section);
  my $data_capacity = cmd("$api_version/pod?space=true", "GET", 1, "pod_capacity");
  if ($data_config eq ""){return;}
  #print Dumper \$data_config;
  #print Dumper \$data_capacity;
  #return;
  foreach my $element (@{$data_config}){
    if (!defined $element->{name} || $element->{name} eq ""){next;}
    $test{$element->{name}}{id} = $element->{name};
    $test{$element->{name}}{label} = $element->{name};

  }
  if ($data_capacity ne ""){
    foreach my $element (@{$data_capacity}){
      if ( !defined $element->{name} || $element->{name} eq "" ){next;}
      if (defined $test{$element->{name}} && Xormon::isdigit($element->{size})){
        $test{$element->{name}}{capacity_total} = $element->{size};
      }
      if (defined $test{$element->{name}} && Xormon::isdigit($element->{total})){
        $test{$element->{name}}{capacity_used} = $element->{total};
        if (Xormon::isdigit($test{$element->{name}}{capacity_total})){
          $test{$element->{name}}{capacity_free} = $test{$element->{name}}{capacity_total} - $test{$element->{name}}{capacity_used};
        }
      }
      if (Xormon::isdigit($element->{replication})){
        $test{$element->{name}}{replication_capacity_used} = $element->{replication};
        if (Xormon::isdigit($replication_capacity_used)){
          $replication_capacity_used = $replication_capacity_used + $element->{replication};
        }
        else{
          $replication_capacity_used = $element->{replication};
        }
      }
      if (Xormon::isdigit($element->{shared})){
        $test{$element->{name}}{shared_space_capacity_used} = $element->{shared};
      }
      if (Xormon::isdigit($element->{volumes})){
        $test{$element->{name}}{volumes_capacity_used} = $element->{volumes};
      }
      #if (Xormon::isdigit($element->{data_reduction})){
      #  $test{$element->{name}}{data_reduction_ratio} = $element->{data_reduction};
      #}
      #if (Xormon::isdigit($element->{total_reduction})){
      #  $test{$element->{name}}{total_reduction} = $element->{total_reduction};
      #}
      if (Xormon::isdigit($element->{thin_provisioning}) && Xormon::isdigit($test{$element->{name}}{capacity_total})){
        $test{$element->{name}}{virtual_capacity_total} = $element->{thin_provisioning} * $test{$element->{name}}{capacity_total};
        my $logical_capacity_used = $test{$element->{name}}{capacity_total} * (1 - $element->{thin_provisioning});
        $test{$element->{name}}{logical_capacity_used} = $logical_capacity_used;
      }
      if (Xormon::isdigit($element->{data_reduction})){
        $test{$element->{name}}{data_reduction_ratio} = $element->{data_reduction};
      }
      if (Xormon::isdigit($element->{"snapshots"})){
        $test{$element->{name}}{snapshot_capacity_used} = $element->{"snapshots"};
      }
    }
  }
  #print Dumper \%test;
  convert_data($section,\%test, "conf");
}

sub set_data_pool {
  my $section     = "pool";
  my $data_config = cmd("$api_version/array", "GET", 0, $section);
  my $data_capacity = cmd("$api_version/array?space=true", "GET", 0, "pool_capacity");
  my $data_performance = cmd("$api_version/array?action=monitor&historical=1h", "GET", 1, "performance_array");
  #print Dumper \$data_capacity;
  #return;
  #my $data_performance = cmd("$api_version/volume?action=monitor&names=rco-vg01/vol01&historical=1h", "GET", 1);
  my %test;
  if (!defined $data_config || $data_config eq "" || !defined $data_config->{id} || !defined $data_config->{array_name}){return;}
  my $id = $data_config->{id};
  my $name = $data_config->{array_name};

  $test{$id}{id} = $id;
  $test{$id}{name} = $name;
  if (ref($data_performance) eq "ARRAY"){
    for (my $i = 1; $i < 11;$i++){
      push(@{$test{$id}{performance}}, pop(@{$data_performance}));
      if ($i == 1){
        $test{$id}{time} = $test{$id}{performance}[0]{time};
      }
    }
  }
  if (ref($test{$id}{performance}) eq "ARRAY"){
    my ($read_io, $numerator_read, $denominator) = sum_metric("reads_per_sec", $test{$id}{performance}, "usec_per_read_op");
    $test{$id}{read_io} = $read_io;
    if (Xormon::isdigit($numerator_read) && Xormon::isdigit($read_io)){
      if ($read_io == 0){
        $test{$id}{resp_t_r} = 0;
      }
      else{
        $test{$id}{resp_t_r} = $numerator_read / ($denominator * 1000);
      }
    }
    my ($write_io, $numerator_write, $denominator2) = sum_metric("writes_per_sec", $test{$id}{performance}, "usec_per_write_op");
    $test{$id}{local_write_io} = $write_io;
    if (Xormon::isdigit($numerator_write) && Xormon::isdigit($write_io)){
      if ($write_io == 0){
        $test{$id}{local_resp_t_w} = 0;
      }
      else{
        $test{$id}{local_resp_t_w} = $numerator_write / ($denominator2 * 1000);
      }
    }
    ($test{$id}{read}, undef) = sum_metric("output_per_sec",$test{$id}{performance});
    ($test{$id}{local_write}, undef) = sum_metric("input_per_sec",$test{$id}{performance});
    delete $test{$id}{performance};
    #$test{$id}{io_rate} = sum_metrics($test{$id},"read_io", "write_io");
    #$test{$id}{data_rate} = sum_metrics($test{$id},"read", "write");
    #$test{$id}{data_rate} = sum_metrics($test{$id},"read", "write");
  }
  $data_performance = undef;
  #if (Xormon::isdigit($test{$id}{write_io}) && $test{$id}{write_io} == 0 && Xormon::isdigit($test{$id}{write}) && $test{$id}{write} == 0 && Xormon::isdigit($test{$id}{resp_t_w}) && $test{$id}{resp_t_w} == 0){
    $data_performance = cmd("$api_version/array?action=monitor&historical=1h&mirrored=true", "GET", 1, "array_performance_mirror");
  #}
  if (ref($data_performance) eq "ARRAY"){
    for (my $i = 1; $i < 11;$i++){
      push(@{$test{$id}{performance2}}, pop(@{$data_performance}));
    }
  }
  if (ref($test{$id}{performance2}) eq "ARRAY"){
    my ($write_io, $numerator_write, $denominator) = sum_metric("mirrored_writes_per_sec", $test{$id}{performance2}, "usec_per_mirrored_write_op");
    $test{$id}{mirrored_write_io} = $write_io;
    if (Xormon::isdigit($numerator_write) && Xormon::isdigit($write_io)){
      if ($write_io == 0){
        $test{$id}{mirrored_resp_t_w} = 0;
      }
      else{
        $test{$id}{mirrored_resp_t_w} = $numerator_write / ($denominator * 1000);
      }
    }
    ($test{$id}{mirrored_write}, undef) = sum_metric("mirrored_input_per_sec",$test{$id}{performance2});
    delete $test{$id}{performance2};
  }
  #$test{$id}{resp_t} = calculate_weighted_average($test{$id}, "resp_t_r", "read_io","resp_t_w", "write_io");
  #print Dumper \$data_capacity;
  if ($data_capacity ne "" && ref($data_capacity) eq "HASH"){
    my %capacity = %{$data_capacity};
    $data_capacity = undef;
    push(@{$data_capacity},\%capacity);
  }
  if ($data_capacity ne "" && ref($data_capacity) eq "ARRAY"){
    foreach my $element (@{$data_capacity}){
      if (!defined $element->{hostname} || $element->{hostname} ne $name){next;}
      if (defined $test{$id} && Xormon::isdigit($element->{total})){
        $test{$id}{capacity_used} = $element->{total};
      }
      if (defined $test{$id} && Xormon::isdigit($element->{capacity})){
        $test{$id}{capacity_total} = $element->{capacity};
      }
      if (defined $test{$id} && Xormon::isdigit($element->{system})){
        $test{$id}{system_capacity_used} = $element->{system};
      }
      if (defined $test{$id} && Xormon::isdigit($element->{shared_space})){
        $test{$id}{shared_space_capacity_used} = $element->{shared_space};
      }
      if (defined $test{$id} && Xormon::isdigit($element->{volumes})){
        $test{$id}{volumes_capacity_used} = $element->{volumes};
      }
      #if (defined $test{$id} && Xormon::isdigit($element->{data_reduction})){
      #  $test{$id}{data_reduction_ratio} = $element->{data_reduction};
      #}
      #if (defined $test{$id} && Xormon::isdigit($element->{total_reduction})){
      #  $test{$id}{total_reduction} = $element->{total_reduction};
      #}
      if (defined $test{$id} && Xormon::isdigit($element->{provisioned})){
        $test{$id}{virtual_capacity_total} = $element->{provisioned};
        if (Xormon::isdigit($test{$id}{capacity_total})){
          $test{$id}{"capacity_oversubscr"} = $test{$id}{"virtual_capacity_total"} - $test{$id}{"capacity_total"};
          my $logical_capacity_used = $element->{provisioned} * (1 - $element->{thin_provisioning});
          if (Xormon::isdigit($logical_capacity_used)){
            $test{$id}{logical_capacity_used} = $logical_capacity_used;
          }
          if ($test{$id}{"capacity_oversubscr"} < 0){$test{$id}{"capacity_oversubscr"} = 0; $test{$id}{"capacity_oversubscr_percent"} = 0;}
          elsif ($test{$id}{"capacity_total"} != 0){
            $test{$id}{"capacity_oversubscr_percent"} = round(($test{$id}{"virtual_capacity_total"} / $test{$id}{"capacity_total"}) * 100,0);
          }
        }
      }
      if (Xormon::isdigit($element->{data_reduction})){
        $test{$id}{data_reduction_ratio} = $element->{data_reduction};
      }
      if (defined $test{$id} && Xormon::isdigit($element->{"snapshots"})){
        $test{$id}{snapshot_capacity_used} = $element->{"snapshots"};
      }
      if (defined $test{$id} && Xormon::isdigit($replication_capacity_used)){
        $test{$id}{replication_capacity_used} = $replication_capacity_used;
      }
    }
  }
  if (Xormon::isdigit($test{$id}{capacity_total}) && Xormon::isdigit($test{$id}{capacity_used})){
    $test{$id}{capacity_free} = $test{$id}{capacity_total} - $test{$id}{capacity_used};
  }
  foreach my $element (keys %test){
    $test{$element}{write_io} = sum_metrics($test{$element},"local_write_io", "mirrored_write_io");
    $test{$element}{io_rate} =  sum_metrics($test{$element},"write_io", "read_io");
    $test{$element}{write} = sum_metrics($test{$element},"local_write", "mirrored_write");
    $test{$element}{data_rate} =  sum_metrics($test{$element},"write", "read");
    $test{$element}{resp_t_w} = calculate_weighted_average($test{$element}, "local_resp_t_w", "local_write_io","mirrored_resp_t_w", "mirrored_write_io");
    $test{$element}{resp_t} = calculate_weighted_average($test{$element}, "resp_t_r", "read_io","resp_t_w", "write_io");
  }
  ##print Dumper \%test;
  convert_data($section,\%test, "perf");
}

sub convert_data{
  #$performance_data{$st_type}{$section}{$uid}{$time}{capacity_used} = $capacity_used;
  my $section = shift;
  my $data_tmp = shift;
  my $type = shift;
  my %data = %{$data_tmp};
  foreach my $name (keys %data){
    if (!defined $data{$name}{id} || $data{$name}{id} eq "" || ($type eq "perf" && (!defined $data{$name}{time} || $data{$name}{time} eq "" ))){next;}
    my $uid = $data{$name}{id};
    my $time = "";
    if ($section eq "host" || $section eq "host_group" || $section eq "pool" || $section eq "pod" || $section eq "volume"){
      $uid = Xormon::create_hash_key($st_serial.$section.$uid);
    }
    #if ($section eq "volume" && $storage_name eq "MRMPURELAB01-v1" && !$enviroment){
    #  $uid = Xormon::create_hash_key($st_serial.$section.$uid);
    #}
    #if ($section eq "pool"){
    #  if (!defined $data{$name}{name} || $data{$name}{name} eq ""){next;}
      #print "$uid " . Xormon::create_hash_key($st_serial.$section.$uid) . "\n";
    #  $uid = Xormon::create_hash_key($st_serial.$section.$uid);
      #print "$uid\n";

    #}
    if ($type eq "perf"){
      $time = str2time($data{$name}{time});
      if (!$enviroment){
        $time = time();
      }
    }
    foreach my $metric (keys %{$data{$name}}){
      my $rounded = 0;
      if ($metric =~ m/id|time|name/ && $type eq "perf"){next;}
      if ($metric =~ m/resp/){
        $rounded = 3;
      }
      if ($metric =~ m/reduction/){
        $rounded = 1;
      }
      if ($type eq "conf"){
        if (!defined $configuration_data{$uid}{label}){
          $configuration_data{$uid}{label} = $name;
        }
        if ($section eq "pool" && defined $data{$name}{name}){
          $configuration_data{$uid}{label} = $data{$name}{name};
        }
        if (Xormon::isdigit($data{$name}{$metric})){
          $configuration_data{$uid}{$metric} = round($data{$name}{$metric},$rounded);
        }
        else{
          $configuration_data{$uid}{$metric} = $data{$name}{$metric};
        }
        $configuration_data{$uid}{TYPE} = $section;
      }
      else{
        if (!Xormon::isdigit($data{$name}{$metric})){next;}
        $performance_data{$st_type}{$section}{$uid}{$time}{$metric} = round($data{$name}{$metric},$rounded);
      }
    }
  }
}

sub round_timestamp {
  my ($timestamp) = @_;
  (my $sec,my $min,my $hour,my $mday,my $mon, my $year,my $wday,my $yday,my $isdst) = localtime($timestamp);
  if ($sec < 10 && $sec != 0){
    return $timestamp - $sec;
  }
  if ($sec > 40){
    return $timestamp + (60 - $sec);
  }
  return $timestamp;
}

sub delete_empty_metrics{
  ######### rounded timestamp for not gaps
  foreach my $type (keys %{$performance_data{$st_type}}){
    foreach my $uid (keys %{$performance_data{$st_type}{$type}}){
      foreach my $time (keys %{$performance_data{$st_type}{$type}{$uid}}){
        if (Xormon::isdigit($time)){
          my $new_timestamp = round_timestamp($time);
          if ($new_timestamp != $time){
            $performance_data{$st_type}{$type}{$uid}{$new_timestamp} = $performance_data{$st_type}{$type}{$uid}{$time};
            delete $performance_data{$st_type}{$type}{$uid}{$time};
          }
        }
      }
    }
  }
  #########

  my $first_time = "";
  foreach my $type (keys %{$performance_data{$st_type}}){
    foreach my $uid (keys %{$performance_data{$st_type}{$type}}){
      foreach my $time (keys %{$performance_data{$st_type}{$type}{$uid}}){
        if ($first_time eq "" && Xormon::isdigit($time)){
          $first_time = $time;
        }
        if (Xormon::isdigit($first_time) && Xormon::isdigit($time) && $time < $first_time){
          $first_time = $time;
        }
        foreach my $item (keys %{$performance_data{$st_type}{$type}{$uid}{$time}}){
          if (!Xormon::isdigit($performance_data{$st_type}{$type}{$uid}{$time}{$item}) || $performance_data{$st_type}{$type}{$uid}{$time}{$item} < 0){
            delete $performance_data{$st_type}{$type}{$uid}{$time}{$item};
          }
          if ($item =~ m/numerator|denominator/){
            delete $performance_data{$st_type}{$type}{$uid}{$time}{$item};
          }
        }
      }
    }
  }
  if (Xormon::isdigit($first_time)){
    $service_data_out->{last_perf_timestamp} = $first_time;
  }
  else{
    if (Xormon::isdigit($service_data_in->{last_perf_timestamp})){
      $service_data_out->{last_perf_timestamp} = $service_data_in->{last_perf_timestamp};
    }
  }
}

sub calculate_missing_metrics{

  my $item_total = "capacity_total";
  my $item_used = "capacity_used";
  my $item_used_percent = "capacity_used_percent";

  foreach my $type (keys %{$performance_data{$st_type}}){
    foreach my $uid (keys %{$performance_data{$st_type}{$type}}){
      foreach my $time (keys %{$performance_data{$st_type}{$type}{$uid}}){
        #capacity_used_percent
        if (Xormon::isdigit($performance_data{$st_type}{$type}{$uid}{$time}{$item_total}) && Xormon::isdigit($performance_data{$st_type}{$type}{$uid}{$time}{$item_used})){
          if ($performance_data{$st_type}{$type}{$uid}{$time}{$item_total} == 0){
            $performance_data{$st_type}{$type}{$uid}{$time}{$item_used_percent} = 0;
          }
          else{
            my $pom = ($performance_data{$st_type}{$type}{$uid}{$time}{$item_used} / $performance_data{$st_type}{$type}{$uid}{$time}{$item_total}) * 100;
            $performance_data{$st_type}{$type}{$uid}{$time}{$item_used_percent} = round($pom,2);
          }
        }
        if (Xormon::isdigit($performance_data{$st_type}{$type}{$uid}{$time}{data_rate}) && Xormon::isdigit($performance_data{$st_type}{$type}{$uid}{$time}{io_rate}) && $performance_data{$st_type}{$type}{$uid}{$time}{io_rate} > 0){
          my $block_size = round($performance_data{$st_type}{$type}{$uid}{$time}{data_rate} / $performance_data{$st_type}{$type}{$uid}{$time}{io_rate},0);
          $performance_data{$st_type}{$type}{$uid}{$time}{block_size} = $block_size;
        }
        if (Xormon::isdigit($performance_data{$st_type}{$type}{$uid}{$time}{io_rate}) && Xormon::isdigit($performance_data{$st_type}{$type}{$uid}{$time}{io_rate}) == 0){
          $performance_data{$st_type}{$type}{$uid}{$time}{block_size} = 0;
        }
        if (Xormon::isdigit($performance_data{$st_type}{$type}{$uid}{$time}{read}) && Xormon::isdigit($performance_data{$st_type}{$type}{$uid}{$time}{read_io}) && $performance_data{$st_type}{$type}{$uid}{$time}{read_io} > 0){
          my $block_size = round($performance_data{$st_type}{$type}{$uid}{$time}{read} / $performance_data{$st_type}{$type}{$uid}{$time}{read_io},0);
          $performance_data{$st_type}{$type}{$uid}{$time}{block_size_r} = $block_size;
        }
        if (Xormon::isdigit($performance_data{$st_type}{$type}{$uid}{$time}{read_io}) && Xormon::isdigit($performance_data{$st_type}{$type}{$uid}{$time}{read_io}) == 0){
          $performance_data{$st_type}{$type}{$uid}{$time}{block_size_r} = 0;
        }
        if (Xormon::isdigit($performance_data{$st_type}{$type}{$uid}{$time}{write}) && Xormon::isdigit($performance_data{$st_type}{$type}{$uid}{$time}{write_io}) && $performance_data{$st_type}{$type}{$uid}{$time}{write_io} > 0){
          my $block_size = round($performance_data{$st_type}{$type}{$uid}{$time}{write} / $performance_data{$st_type}{$type}{$uid}{$time}{write_io},0);
          $performance_data{$st_type}{$type}{$uid}{$time}{block_size_w} = $block_size;
        }
        if (Xormon::isdigit($performance_data{$st_type}{$type}{$uid}{$time}{write_io}) && Xormon::isdigit($performance_data{$st_type}{$type}{$uid}{$time}{write_io}) == 0){
          $performance_data{$st_type}{$type}{$uid}{$time}{block_size_w} = 0;
        }
      }
    }
  }
}

sub logout{
  if (!$enviroment){return;}
  my $cmd = "$api_version_v1/auth/session";
  if ($api_version_v1 eq ""){
    $cmd = "$api_version/auth/session";
  }
  if ($api_version =~ m/^2/){
    cmd("$api_version/logout","POST",1);
  }
  cmd($cmd,"DELETE",1);
}

# API port from the hostcfg, 443 when unset.
sub api_port{
  return $cfg->{'apiPort'} || 443;
}

sub cmd_retry{
  my $result = cmd(@_);
  if ($result eq ""){
    sleep(1);
    $result = cmd(@_);
  }
  return $result;
}

sub cmd{
  my $cmd = shift;
  my $type = shift;
  my $execute = shift;
  my $debug_file = shift;
  my $json_body = shift;
  my $header = shift;
  my $api_version = 1;

  if ($isApiToken && $cmd =~ m/auth\/apitoken/){
    return { api_token => $cfg->{apiToken} };
  }

  if ($cmd =~ m/^2/){
    $api_version = 2;
  }
  if (!defined $type || $type eq ""){$type = "GET";}
  if (!defined $execute || $execute eq ""){
    $execute = 1;
  }
  if (!defined $debug_file){$debug_file = "";}
  if (!$enviroment){
    $debug_file =~ s/\///g;
    $execute = 0;
  }
  ### config file must be configuration
  my $file = "$debug_data/$debug_file.json";
  if ($cmd !~ /action|performance|lag\?resolution=300000/){
    $file = "$debug_data_configuration/$debug_file.json";
  }
  if ($execute == 0 && -f $file){
    my $data;
    eval {$data = Xormon::read_json($file);};
    if ($@){
      $logger->error("Read json data failed");
      unlink($file);
    }
    else{
      if (defined $data && ref($data) eq "HASH" && !keys %{$data} ){
        unlink($file); ### read jso data failed {}
      }
      else{
        return $data;
      }
    }
  }
  my $url = "https://$cfg->{'apiHost'}:" . api_port() . "/api/$cmd";
  my $ua  = LWP::UserAgent->new( ssl_opts => { SSL_cipher_list => 'DEFAULT:!DH', verify_hostname => 0, SSL_verify_mode => 0 } );
  my $req = HTTP::Request->new( $type => $url );
  $req->header( 'Content-Type' => 'application/json' );
  $req->header( 'Accept'       => 'application/json' );
  $req->header( 'Connection'   => 'keep-alive' );
  if (defined $json_body && $json_body ne ""){
    $req->content($json_body);
  }
  if (defined $cookie && $cookie ne "" && $api_version == 1){
    $req->header( 'cookie' => $cookie );
  }
  if ($api_version == 2 && $type eq "POST" && $cmd =~ m/login$/){
    $req->header( 'api-token'   => $api_token );
  }
  if ($api_version == 2 && $x_api_token ne ""){
    $req->header( 'x-auth-token' => $x_api_token );
  }
  my $res = $ua->request($req);
  if ($api_version == 2 && $type eq "POST"){
    if (!$enviroment){
      $res->code(200);
      $res->content("[{\"$cmd\":\"test\"}]");
    }
  }
  #print $res->content;
  if ( ! $res->is_success ) {
    if (!$connection_test){
      if ($cmd =~ m/mirror/ ){return "";}
      $logger->error("API command $cmd failed");
    }
    else{
      push(@rows_api_test,"API command $cmd failed\n");
      push(@rows_api_test,$res->content . "\n");
      push(@rows_api_test_data,"API command $cmd failed\n");
      push(@rows_api_test_data,$res->content . "\n");
    }
    my $out = $res->content;
    $logger->error($out);
    return "";
  }
  if (defined $header && $header ne ""){
    if (!$enviroment && $api_version == 2){
      $res->headers->{"x-auth-token"} = "xtoken1589-wekcxqwe-78963";
    }
    return $res;
  }
  if ($api_version == 2 && $type eq "POST" && $cmd =~ m/logout$/){
    return "";
  }
  my $data;
  eval { $data = decode_json( $res->content ); };
  if ($@) {
    $logger->error("Decode json failed. API cmd is $cmd");
    $logger->error($res->content);
    return "";
  }
  if (defined $debug_file && $debug_file ne ""){
    $debug_file =~ s/\///g;
    my $file = "$debug_data/$debug_file.json";
    if ($cmd !~ /action|performance/){
      $file = "$debug_data_configuration/$debug_file.json";
    }
    eval {Xormon::save_as_json($file,$data);};
    if ($@){
      $logger->error("Save data to file $file failed");
    }
  }
  return $data;
}

sub set_architecture{

  my %device_arch = (
    "item_id" => $cfg->{'uuid'},
    "label" => $cfg->{'hostalias'},
    "hw_type" => $st_type,
    "subsystem" => "device",
    "parents" => [],
    "hostcfg_id" => $cfg->{'uuid'}
  );
  #if (defined $cfg->{serial_number}){
  #  $device_arch{serial_number} = $cfg->{serial_number};
  #}
  #if (defined $cfg->{version}){
  #  $device_arch{version} = $cfg->{version};
  #}
  #if (defined $cfg->{model}){
  #  $device_arch{model} = $cfg->{model};
  #}
  push(@architecture, \%device_arch);
  #print Dumper \%configuration_data;
  #return;

  foreach my $uid (keys %configuration_data){
    my $name = $configuration_data{$uid}{label};
    my $type = $configuration_data{$uid}{TYPE};
    if (!defined $name || !defined $type){next;}
    my @children = ();
    my @parents = ();
    if (defined $configuration_data{$uid}{children}){
      foreach my $child (@{$configuration_data{$uid}{children}}){
        if (defined $configuration_data{$child}){
          push(@children,$child);
        }
      }
      #@children = @{$configuration_data{$uid}{children}};

      ## delete children and parent from item_properties
      delete $configuration_data{$uid}{children};

    }
    if (defined $configuration_data{$uid}{parents}){
      @parents = @{$configuration_data{$uid}{parents}};
      delete $configuration_data{$uid}{parents};

    }
    #print Dumper \@children;
    #print Dumper \@parents;
    my %arch = (
      "item_id" => $uid,
      "label" => $name,
      "hw_type" => $st_type,
      "subsystem" => $type,
      "parents" => [$cfg->{'uuid'}],
      "hostcfg_id" => $cfg->{'uuid'}
      );
    if (@parents){
      push(@{$arch{parents}},@parents);
    }
    if (@children){
      push(@{$arch{children}},@children);
    }
    if ($type eq "volume"){
      # WWN for mapping
      $arch{wwn} = $configuration_data{$uid}{'lun_id'};
    }
    if ($type eq "fcport" && defined $configuration_data{$uid}{wwn}){
      # WWN for mapping
      $arch{wwn} = Xormon::formatWWN($configuration_data{$uid}{wwn});
    }
    #push(@{$arch{parents}},$cfg->{'uuid'});
    push(@architecture, \%arch);

  }
  #print Dumper \@architecture;
  #foreach my $item (keys %{$data{conf}{device}}){
  #  $configuration_data{$st_serial}{$item} = $data{conf}{device}{$item};
  #}
  #print Dumper \$configuration_data{device}{$st_serial};

  #save configuration
  #print Dumper \$cfg;
  my @keys = ("serial", "version", "model", "name", "apiVersion", "id" );
  foreach my $key (@keys){
    if (defined $cfg->{$key}){
      if ($key eq "name"){
        $configuration_data{$cfg->{'uuid'}}{"node_name"} = $cfg->{$key};
      }
      else{
        $configuration_data{$cfg->{'uuid'}}{$key} = $cfg->{$key};
      }
    }
  }
  #print Dumper \$configuration_data{$cfg->{'uuid'}};
  #$configuration_data{$cfg->{'uuid'}}{"label"} = $cfg->{'hostalias'};
  #event log
  $configuration_data{$cfg->{'uuid'}}{alerts} = encode_json(\@health_status);
  $configuration_data{$cfg->{'uuid'}}{hardware} = encode_json(\@hardware);
  # ip_address
  $configuration_data{$cfg->{'uuid'}}{'ip_address'} = $cfg->{'apiHost'};
  #print Dumper \$configuration_data{$cfg->{'uuid'}}{alerts};
  #print Dumper \@architecture;
  #print Dumper \%configuration_data;
  ### device information save

  ### delete unnecessary items
  delete_unnecessary_items();
  #my $rc = $xormon->saveConfJSON(\%configuration_data);
  #my $status_configuration = get_status($rc, "saveConfJSON (configuration)");
  #$logger->info("Task for configuration ".$cfg->{hostalias}." is done. Status: $status");

  #save architecture
  #print Dumper \@architecture;

  my $rc = $xormon->saveArchitecture(\@architecture);
  my $status_architecture = get_status($rc, "saveArchitecture");
  #$logger->info("Task for saveArchitecture ".$cfg->{hostalias}." is done. Status: $status");

  $rc = $xormon->saveConfJSON(\%configuration_data);
  my $status_configuration = get_status($rc, "saveConfJSON (configuration)");

  $rc = $xormon->saveStatus(\@health_status_global);
  my $status_health = get_status($rc, "health status");

  ## Save snapshots
  #my $status_snapshot = "successful";
  #if (keys %snapshots){
  #  $rc = $xormon->saveSnapshots(\%snapshots);
  #  $status_snapshot = get_status($rc,"snapshoting");
  #}

  ## Save mirrors
  my $status_mirror = "successful";
  if (keys %mirrors){
    $rc = $xormon->saveMirrors(\%mirrors);
    $status_mirror = get_status($rc,"mirroring");
  }

  return ($status_architecture, $status_configuration, $status_health, $status_mirror);
}


sub get_data_to_connection_test{
  my $type = shift; # conf or perf
  my %data_out;
  if ($type eq "conf"){
    if ($api_version =~ m/^1/){
      my $data = cmd("$api_version/array", "GET", 1, "pool");
      if ($data eq "" || !defined $data->{id} || !defined $data->{array_name}){
        return (0,\%data_out);
      }
      my %metrics = get_metrics("conntest1");
      foreach my $metric (keys %metrics){
        if (defined $data->{$metric}){
          $data_out{$metrics{$metric}} = $data->{$metric};
        }
        else{
          $data_out{$metrics{$metric}} = "";
        }
      }
      $data = cmd("$api_version/array?controllers=true", "GET", 1, "controllers");
      if ($data eq ""){return (0,\%data_out);}
      if ( ref($data) eq "ARRAY" ) {
        foreach my $element ( @{$data} ) {
          if ( defined $element->{"model"} ) {
            $data_out{"Model"} = $element->{"model"};
          }
        }
      }
      else {
        if ( defined $data->{model} ) {
          $data_out{"Model"} = $data->{model};
        }
      }
    }
    if ($api_version =~ m/^2/){
      my $data = cmd("$api_version/arrays", "GET", 1, "pools");
      if ($data eq "" || !defined $data->{items} || ref($data->{items}) ne "ARRAY"){
        return (0,\%data_out);
      }
      my %metrics = get_metrics("conntest1");
      foreach my $item (@{$data->{items}}){
        foreach my $metric (keys %metrics){
          if (defined $item->{$metric}){
            $data_out{$metrics{$metric}} = $item->{$metric};
          }
          else{
            $data_out{$metrics{$metric}} = "";
          }
        }
      }
      $data = cmd("$api_version/controllers", "GET", 1, "controllers");
      if ($data eq "" || !defined $data->{items} || ref($data->{items}) ne "ARRAY"){return (0,\%data_out);}
      if ( ref($data->{items}) eq "ARRAY" ) {
        foreach my $element ( @{$data->{items}} ) {
          if ( defined $element->{"model"} ) {
            $data_out{"Model"} = $element->{"model"};
          }
        }
      }
      else {
        if ( defined $data->{model} ) {
          $data_out{"Model"} = $data->{model};
        }
      }
      $data = cmd("$api_version/hardware", "GET", 1, "hardware2");
      if ($data eq "" || !defined $data->{items} || ref($data->{items}) ne "ARRAY"){return (0,\%data_out);}
      foreach my $item (@{$data->{items}}){
        if (defined $item->{name} && $item->{name} eq "CH0" && defined $item->{serial}){
          if (defined $data_out{"Serial"}){
            $data_out{"Id"} = $data_out{"Serial"};
          }
          $data_out{"Serial"} = $item->{serial};
          last;
        }
      }
    }
  }
  if ($type eq "perf"){
    if ($api_version =~ m/^1|^2/){
      my $cmd = "array?action=monitor&historical=1h";
      my $file = "performance_array";
      if ($api_version =~ m/^2/){
        $cmd = "arrays/performance?resolution=300000";
        $file = "pools-performance";
      }
      my $data = cmd("$api_version/$cmd", "GET", 1, $file);
      if ($data eq ""){return (0,\%data_out);}
      else{
        $data_out{$type} = "Performance ok";
      }
    }
  }
  return (1,\%data_out);
}


sub connection_test {
  my $client = shift;
  $cfg = shift;
  $connection_test = 1;


  #print Dumper \$cfg;
  #print "aa\n";
  # test main variables
  my $test = Test->new($client);
  my @variables = ("hostcfg_id", "hostalias", "apiHost", "apiUsername", "apiPassword");
  if ($cfg->{'isToken'}){
    @variables = ("hostcfg_id", "hostalias", "apiHost", "apiToken");
    $isApiToken = 1;
  }
  foreach my $variable (@variables){
    unless ( exists $cfg->{$variable} ){
      $test->addSection("Validation of variables", 0 , "Cannot continue, $variable is not configured!");
      return $test->stop();
    }
  }
  $test->addSection("Validation of variables", 1 , "");
  if (defined $cfg->{PURE_ENVIROMENT} && $cfg->{PURE_ENVIROMENT} eq "development"){
    $enviroment = 0;
  }

  if (!defined $cfg->{sampleRate}){
    $cfg->{sampleRate} = 5;
  }
  $logger = XormonLogger->new( 'pure', $cfg->{hostcfg_id}, $cfg->{hostalias} );
  $storage_name = $cfg->{hostalias};
  $st_serial = $cfg->{hostcfg_id};
  if (defined $cfg->{pure_rest_api1_device} && ($cfg->{pure_rest_api1_device} =~ m/^$storage_name,|,$storage_name,|,$storage_name$/ )){
    $enable_v1 = 1;
  }
  data_structure(1);

  #### connection network test ####
  my ($code, $text) = Xormon::conntest_tcp($cfg->{'apiHost'},api_port());
  #$text = "TCP connection is OK";
  $test->addSection("API host network connection", $code, $text);
  if ($code == 0){
    return $test->stop();
  }
  $api_version = get_version_api();
  if ($api_version eq "" ){
    push(@rows_api_test,"REST API version is not defined\n");
    $test->addSection("API authorization", 0,\@rows_api_test);
    return $test->stop();
  }
  if ($enable_v1){
    ($cookie, undef) = get_cookie();
  }
  else{
    $x_api_token = get_token_v2();
    if ($x_api_token eq ""){
      $logger->error("X-API-TOKEN is not defined! Switch to rest api v1");
      push(@rows_api_test,"X-API-TOKEN is not defined! Switch to rest api v1\n\n");
      ($cookie, undef) = get_cookie();
    }
  }
  if ($cookie eq "" && $x_api_token eq ""){
    push(@rows_api_test,"Cookie or x-api-token is not defined\n");
    $test->addSection("API authorization", 0,\@rows_api_test);
    return $test->stop();
  }
  my ($ret, $data) = get_data_to_connection_test("conf");
  if ($ret == 0 || !%{$data}){
    logout();
    $test->addSection("API authorization", 0, \@rows_api_test);
    return $test->stop();
  }
  my $model = "";
  push(@rows_api_test,"Name : " . $data->{'Name'}. "\n");
  push(@rows_api_test,"ID : " . $data->{'Id'} . "\n");
  push(@rows_api_test,"Model : " . $data->{'Model'} . "\n");
  push(@rows_api_test,"Version : " . $data->{'Version'} . "\n");
  push(@rows_api_test,"API version : " . $api_version . "\n");
  push(@rows_api_test,"Serial : " . $data->{'Serial'} . "\n");
  $test->addSection("API authorization", 1, \@rows_api_test);

  ($ret,$data) = get_data_to_connection_test("perf");
  if ($ret == 0 || !%{$data}){
    logout();
    push(@rows_api_test_data, "ERROR: Array performance failed\n");
    $test->addSection("API data test", 0, \@rows_api_test_data);
    return $test->stop();
  }
  logout();
  $test->addSection("API data test",1, \@rows_api_test_data);
  return $test->stop();
  #return Xormon::conn_test($connection_test, \@rows_api_test);
}

sub data_structure {
  my $test = shift;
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
  if ( !-d $directory ) {
    mkdir $directory || $logger->error( "Cannot mkdir $directory: $!" . __FILE__ . ":" . __LINE__ ) && return 0;
  }
  if ( !-d "$directory/configuration" ) {
    mkdir "$directory/configuration" || $logger->error( "Cannot mkdir $directory/configuration: $!" . __FILE__ . ":" . __LINE__ ) && return 0;
  }

  for ( my $i = 0; $i < 60; $i = $i + 5 ) {
    if ( $i < 10 ) {
      if ( !-d "$directory/0$i" ) {
        mkdir "$directory/0$i" || $logger->error( "Cannot mkdir $directory/0$i: $!" . __FILE__ . ":" . __LINE__ ) && return 0;
      }
    }
    else {
      if ( !-d "$directory/$i" ) {
        mkdir "$directory/$i" || $logger->error( "Cannot mkdir $directory/$i: $!" . __FILE__ . ":" . __LINE__ ) && return 0;
      }
    }
  } ## end for ( my $i = 0; $i < 60...)
  my @entry_time = split( " ", localtime() );
  ( undef, $active_minute, undef ) = split( ":", $entry_time[3] );
  if (defined $test ){$active_minute = "00";}
  #$active_minute = "00";
  if ( !-d "$directory/$active_minute" ) {
    mkdir "$directory/$active_minute" || $logger->error( "Cannot mkdir $directory/$active_minute: $!" . __FILE__ . ":" . __LINE__ ) && return 0;
  }
  #$debug_data_performance = "$directory/$active_minute";
  $debug_data_configuration = "$directory/configuration";
  $debug_data = "$directory/$active_minute";
  $wrkdir = "$data_directory/data/$st_serial";

} ## end sub data_structure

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
  } ## end if ( $number =~ /\./ )
  else {
    return $num;
  }
} ## end sub round

sub delete_unnecessary_items{
  foreach my $uid (keys %configuration_data){
    if ($uid eq $cfg->{'uuid'} || $configuration_data{$uid}{TYPE} =~ m/^snapshot$/){
      delete $configuration_data{$uid}{"TYPE"};
      delete $configuration_data{$uid}{"label"};
      next;
    }
    my $type = $configuration_data{$uid}{TYPE};
    if ($type !~ m/^volume$|^pool$|port$/){
      delete $configuration_data{$uid};
      next;
    }
    foreach my $metric (keys %{$configuration_data{$uid}}){
      if ($metric !~ m/^wwn$|^capacity|lun_id/){
        delete $configuration_data{$uid}{$metric};
      }
      if (!keys %{$configuration_data{$uid}}){
        delete $configuration_data{$uid};
      }
    }
  }
}


#### supported REST API 2.X
sub collect2{
  if (!defined $cfg->{test_rest_api_v2} || $cfg->{test_rest_api_v2} ne "1"){
    $logger->info("test_rest_api_v2 is not defined or variable is not set 1");
    return;
  }
  if ($api_version2 eq ""){
    $logger->info("api version v2 is not found");
    return;
  }
  $logger->info("rest api version is $api_version2 api_token is $api_token");
  #cmd("$api_version/auth/session", "POST", 1, "cookie_data", $json_body, "header");
  my $data = cmd("$api_version2/login", "POST", 1, "login_v2","","header",2);
  if ($data ne "" && $data->headers){
    $api_token2 = $data->headers->{"x-auth-token"};
  }
  else{
    $logger->info("x-auth-token not found");
    return;
  }
  $logger->info("x-auth-token is $api_token2");
  my @cmds = ("volumes", "volumes/space", "volumes/performance?resolution=300000", "volumes/performance/by-array?resolution=300000", "arrays", "arrays/space", "arrays/performance?resolution=300000", "arrays/performance?resolution=300000&protocol=all&protocol_group=all", "hosts", "hosts/space", "hosts/performance?resolution=300000", "hosts/performance/by-array?resolution=300000", "host-groups", "host-groups/performance?resolution=300000", "host-groups/performance/by-array?resolution=300000", "host-groups/space", "hosts/host-groups", "volume-groups", "volume-groups/performance?resolution=300000", "volume-groups/space", "pods", "pods/performance?resolution=300000", "pods/performance/by-array?resolution=300000", "pods/space", "pods/performance/replication?resolution=300000", "ports", "ports/initiators", "alerts", "file-systems", "directories", "directories/performance?resolution=300000", "directories/performance?resolution=300000&protocol=all&protocol_group=all", "alerts/events", "controllers", "directories/space", "drives", "hardware", "hosts/protection-groups", "network-interfaces", "network-interfaces/performance?resolution=300000", "protection-groups", "protection-groups/host-groups", "protection-groups/performance/replication?resolution=300000","protection-groups/performance/replication/by-array?resolution=300000","protection-groups/space","protection-groups/targets","protection-groups/volumes","protection-group-snapshots","remote-pods","remote-protection-groups","remote-protection-group-snapshots","remote-volume-snapshots","software","software-bundle","volumes/volume-groups","volume-groups","volume-groups/performance?resolution=300000","volume-groups/space","volume-groups/volumes","volume-snapshots","volume-snapshots/tags","pod-replica-links","arrays/performance?resolution=300000&protocol=all","arrays/performance?resolution=300000&protocol=nfs","arrays/performance?resolution=300000&protocol=smb","arrays/performance?resolution=300000&protocol_group=all","arrays/performance?resolution=300000&protocol_group=block","arrays/performance?resolution=300000&protocol_group=file","arrays/performance?resolution=300000&protocol=all&protocol_group=block","arrays/performance?resolution=300000&protocol=nfs&protocol_group=file","arrays/performance?resolution=300000&protocol=smb&protocol_group=file","arrays/performance?resolution=300000&protocol=nfs&protocol_group=block","arrays/performance?resolution=300000&protocol=smb&protocol_group=block");
  foreach my $cmd (@cmds){
    $logger->info("cmd api $cmd is running " . localtime());
    my $cmd_save = $cmd;
    $cmd_save =~ s/\?|&|\/|=/-/g;
    my $data = cmd("$api_version2/$cmd","GET",1,"$cmd_save" . "_$api_version2","","",2);
  }
  ### logout
  cmd("$api_version2/logout","POST",1,"logout_$api_version2","","",2);
  ###
  ####

}

####

sub set_data_port_fc{
  my $section = "fcport";
  my $data = cmd("$api_version/network-interfaces/performance?resolution=300000","GET",1,"ports-performance");
  if ($data eq "" || !defined $data->{items} || ref($data->{items}) ne "ARRAY"){return;}
  %performance_data = set_metrics("perf",$section,$data,"name",\%performance_data);
}

sub set_data_port_fc_conf{
  my $section = "fcport";
  my $data = cmd("$api_version/network-interfaces", "GET", 1, "ports");
  if ($data eq "" || !defined $data->{items} || ref($data->{items}) ne "ARRAY"){return;}
  %configuration_data = set_metrics("conf",$section,$data,"name",\%configuration_data);
  #print Dumper \%configuration_data;
}

sub set_data_port_eth{
  my $section = "ethport";
  my $data = cmd("$api_version/network-interfaces/performance?resolution=300000","GET",1,"ports-performance");
  if ($data eq "" || !defined $data->{items} || ref($data->{items}) ne "ARRAY"){return;}
  %performance_data = set_metrics("perf",$section,$data,"name",\%performance_data);
}

sub set_data_port_eth_conf{
  my $section = "ethport";
  my $data = cmd("$api_version/network-interfaces", "GET", 0, "ports");
  if ($data eq "" || !defined $data->{items} || ref($data->{items}) ne "ARRAY"){return;}
  %configuration_data = set_metrics("conf",$section,$data,"name",\%configuration_data);
}

sub set_data_protection_group{
  my $section = "protection_group";
  my $data = cmd("$api_version/protection-groups/performance/replication/by-array?resolution=300000","GET",1,"protection-groups-performance");
  if ($data eq "" || !defined $data->{items} || ref($data->{items}) ne "ARRAY"){return;}
  my %data;
  %performance_data = set_metrics("perf",$section,$data,"id",\%performance_data);
}
sub set_data_protection_group_conf{
  my $section = "protection_group";
  my $data = cmd("$api_version/protection-groups", "GET", 1, "protection-groups");
  if ($data eq "" || !defined $data->{items} || ref($data->{items}) ne "ARRAY"){return;}
  %configuration_data = set_metrics("conf",$section,$data,"id",\%configuration_data);
}

sub set_data_volume_group{
  my $section = "volume_group";
  my $data = cmd("$api_version/volume-groups/performance?resolution=300000","GET",1,"volume-groups-performance");
  if ($data eq "" || !defined $data->{items} || ref($data->{items}) ne "ARRAY"){return;}
  %performance_data = set_metrics("perf",$section,$data,"id",\%performance_data);
  $data = cmd("$api_version/volume-groups", "GET", 0, "volume-groups");
  if ($data eq "" || !defined $data->{items} || ref($data->{items}) ne "ARRAY"){return;}
  my %config_data;
  %config_data = set_metrics("conf",$section,$data,"id",\%config_data);
  set_capacity($section,\%config_data);
}
sub set_data_volume_group_conf{
  my $section = "volume_group";
  my $data = cmd("$api_version/volume-groups", "GET", 1, "volume-groups");
  if ($data eq "" || !defined $data->{items} || ref($data->{items}) ne "ARRAY"){return;}
  %configuration_data = set_metrics("conf",$section,$data,"id",\%configuration_data);
}

sub fetch_local_array_id{
  my $data = cmd("$api_version/arrays", "GET", 1, "pools");
  if ($data eq "" || !defined $data->{items} || ref($data->{items}) ne "ARRAY" || !@{$data->{items}}){return;}
  if (defined $data->{items}[0]{id}){
    $local_array_id = $data->{items}[0]{id};
  }
  elsif (defined $data->{items}[0]{context} && defined $data->{items}[0]{context}{id}){
    $local_array_id = $data->{items}[0]{context}{id};
  }
}

sub set_data_snapshot{
  my $data = cmd("$api_version/volume-snapshots", "GET", 1, "snapshots");
  if ($data eq "" || !defined $data->{items} || ref($data->{items}) ne "ARRAY"){return;}
  foreach my $element ( @{ $data->{items} } ) {
    my %snapshot_hash;
    my $source_vol_name = $element->{"source"}{"name"};
    my $id = $element->{"id"};
    my $name = $element->{"name"};
    if (!defined $source_vol_name || $source_vol_name eq "" || !defined $id || $id eq "" || !defined $name || $name eq ""){next;}
    my $uid = Xormon::create_hash_key($st_serial."snapshot".$id);
    ##$configuration_data{$uid}{"id"} = $id;
    $configuration_data{$uid}{"source_volume"} = $source_vol_name;
    $configuration_data{$uid}{"TYPE"} = "snapshot";
    $configuration_data{$uid}{"label"} = $name;
    $configuration_data{$uid}{"name"} = $name;
    if (Xormon::isdigit($element->{'created'})){
      $configuration_data{$uid}{"start_time"} = strftime('%d.%m.%Y %H:%M:%S', localtime($element->{'created'} / 1000));
    }
    if (exists $element->{'space'}){
      $configuration_data{$uid}{'logical_capacity_total'} = Xormon::isdigit($element->{'space'}{'total_provisioned'}) ? $element->{'space'}{'total_provisioned'} : '';
      $configuration_data{$uid}{'physical_capacity_used'} = Xormon::isdigit($element->{'space'}{'total_used'}) ? $element->{'space'}{'total_used'} : '';
    }
    #$snapshot_hash{'start_time'}          = $element->{'created'} if Xormon::isdigit($element->{'created'});
    #$snapshot_hash{'severity'} = 'ok';### we do not know severity....
    #$snapshot_hash{'source_item_id'}    = $source_item_id;
    #$snapshot_hash{'target_item_id'}    = $target_item_id;
    #$snapshot_hash{'name'}              = $element->{'name'}         if exists $element->{'name'};
    #$snapshot_hash{'group'}             = $element->{'snapCgName'}   if exists $element->{'snapCgName'};
    #$snapshot_hash{'source_vol_id'}     = $source_vol_id;
    #$snapshot_hash{'target_vol_id'}     = $target_vol_id;
    #$snapshot_hash{'source_hostcfg_id'} = $cfg->{'hostcfg_id'};
    #push(@{$snapshots{'snapshots'}},\%snapshot_hash);
  }
}

sub set_data_mirror{
  my $cmd = "";
  my $data = cmd("$api_version/pod-replica-links", "GET", 1, "pod-replica-links");
  if ($data eq "" || !defined $data->{items} || ref($data->{items}) ne "ARRAY"){return;}
  foreach my $item (@{$data->{items}}){
    my $source_volume_id = defined $item->{local_pod}{id} ? $item->{local_pod}{id} : "";
    my $target_volume_id = defined $item->{remote_pod}{id} ? $item->{remote_pod}{id} : "";
    my $source_volume_label = defined $item->{local_pod}{name} ? $item->{local_pod}{name} : "";
    my $source_volume_uid = Xormon::create_hash_key($st_serial."pod".$source_volume_label);
    if (!defined $performance_data{$st_type}{"pod"}{$source_volume_uid}){next;}
    my $target_volume_label = defined $item->{remote_pod}{name} ? $item->{remote_pod}{name} : "";
    my $system_name = defined $cfg->{"name"} ? $cfg->{"name"} : "";
    my $target_storage_name = "";
    if (ref $item->{remotes} eq 'ARRAY' && @{$item->{remotes}}) {
      $target_storage_name = $item->{remotes}[0]{name} if exists $item->{remotes}[0]{name};
    }
    my $status = defined $item->{"status"} ? $item->{"status"} : "";
    my $severity = "unknown";
    if ($item->{paused}) {
      $severity = 'warning';
    }
    elsif ($status eq 'replicating') {
      $severity = 'ok';
    }
    elsif ($status eq 'stopped') {
      $severity = 'error';
    }
    my $role = $item->{direction} eq 'outbound' ? 'primary' : 'secondary';
    my %mirror_hash = (
      source_hostcfg_id       => $st_serial,
      target_vol_id           => $target_volume_id,
      source_vol_id           => $source_volume_id,
      source_vol_name         => $source_volume_label,
      target_vol_name         => $target_volume_label,
      system_name             => $system_name,
      remote_system_name      => $target_storage_name,
      type_state              => "Replication / $status",
      severity                => $severity,
      item_id                 => $source_volume_uid,
      role                    => $role
    );
    push(@{$mirrors{'mirrors'}},\%mirror_hash);
  }
  #print Dumper \%mirrors;

}





1;
