package ETERNUS;

use strict;
use warnings;
use lib "../../../perl-modules";
require Xormon;
use Data::Dumper;
use JSON qw(encode_json decode_json);
use Date::Parse;
use FindBin;
use Date::Parse;
use POSIX ":sys_wait_h";
use File::Copy;
use File::Temp qw/tempdir tempfile/;

use Test;
use XormonLogger;

my $logger;


my $xormon;
my $cfg;
my $data_directory = "$FindBin::Bin";

my @health_status_global = ();
my @health_status = ();
my $enviroment = 1;

my $storage_name = "";
my $active_minute = "";
my $debug_data = "";
my $debug_data_performance = "";
my %performance_data;
my %configuration_data;
my $st_serial;
my @architecture = ();
my $service_data_out;
my $st_type = "eternus";
my @rows_api_test = ();
my @rows_api_test_data = ();
my $service_data_in;
my $connection_test = 0;
my $username = "";
my $password = "";
my $ssh = "";
my $interval       = 300;     ## time collecting statistics
my $timeout_config = 120;
my $timeout_perf   = 180;
my $timeout_perf2  = 600;
my $connection = "";
my %pool_volume_map;
my %nodes;
my $ip_active = "";
my $debug = 0;
my $ctl_dir = tempdir('CLEANUP' => 1);



sub collect {
  $xormon = shift;
  $cfg    = shift;
  unless ( exists $cfg->{'hostcfg_id'} )    { Xormon::error("Cannot continue, 'hostcfg_id' is not configured!") && return "error"; }
  unless ( exists $cfg->{'hostalias'} )     { Xormon::error("Cannot continue, 'hostalias' is not configured!") && return "error"; }
  $logger = XormonLogger->new( 'eternus', $cfg->{hostcfg_id}, $cfg->{hostalias} );
  unless ( exists $cfg->{'node1Host'} )      { $logger->error("Cannot continue, 'node1Host' is not configured!") && return "error"; }
  unless ( exists $cfg->{'sshPort'} )      { $logger->error("Cannot continue, 'sshPort' is not configured!") && return "error"; }
  unless ( exists $cfg->{'sshUsername'} )      { $logger->error("Cannot continue, 'sshUsername' is not configured!") && return "error"; }
  if ((defined $cfg->{"isKeyFile"} && !$cfg->{"isKeyFile"}) || !defined $cfg->{"isKeyFile"}){
    unless ( exists $cfg->{'sshPassword'} )      { $logger->error("Cannot continue, 'sshPassword' is not configured!") && return "error"; }
    $password = $cfg->{'sshPassword'};
  }
  if (!defined $cfg->{sampleRate}){
    $cfg->{sampleRate} = 5;
  }
  if (defined $cfg->{debug}){
    $debug = $cfg->{debug};
  }
  my $act_timestamp     = time();
  #$xormon->startJob('fetch', $cfg->{hostalias});
  $service_data_in = $xormon->getData();
  if ( exists $service_data_in->{last_conf_timestamp} ) {
    $service_data_out->{last_conf_timestamp} = $service_data_in->{last_conf_timestamp};
  }
  if (defined $cfg->{ETERNUS_ENVIROMENT} && $cfg->{ETERNUS_ENVIROMENT} eq "development"){
    $enviroment = 0;
  }

  $storage_name = $cfg->{hostalias};
  $cfg->{'uuid'} = $cfg->{'hostcfg_id'};
  $username = $cfg->{'sshUsername'};
  $st_serial = $cfg->{'uuid'};
  data_structure();
  if ($password eq ""){
    if (defined $ENV{SSH}){
      $ssh = $ENV{SSH};
    }
    else{
      $ssh = "ssh -o ConnectTimeout=80 -o StrictHostKeyChecking=no -o PreferredAuthentications=publickey -o SendEnv=no -q ";
    }
    if ($enviroment){
      $ssh = $ssh . "-tt ";
    }
    else{
      $ssh = $ssh . "-t ";
    }
    if (defined $cfg->{"sshKeyFile"} && $cfg->{"sshKeyFile"} ne ""){
      my $key_file = $cfg->{"sshKeyFile"};
      $ssh = $ssh . "-i " . Xormon::shell_quote($key_file) . " ";
    }
    $ssh = $ssh . "-o HostKeyAlgorithms=+ssh-rsa -o PubkeyAcceptedKeyTypes=+ssh-rsa -o Ciphers=+aes128-cbc ";
    $connection = "$ssh -- " . Xormon::shell_quote("$username\@$cfg->{'node1Host'}");
  }
  else{
    $ssh = Xormon::openssh_new(  $cfg->{'node1Host'},  $cfg->{'sshPort'},  $cfg->{'sshUsername'}, $timeout_config, $password, "", "ETERNUS" );
    if ( !defined $ssh || $ssh eq "" || $ssh =~ m/^Error|^ERROR/ ) {
      if (defined $cfg->{node2Host}){
        $ssh = Xormon::openssh_new(  $cfg->{'node2Host'},  $cfg->{'sshPort'},  $cfg->{'sshUsername'}, $timeout_config, $password, "", "ETERNUS");
        if (!defined $ssh || $ssh eq "" || $ssh =~ m/^Error|^ERROR/ ) {
          $logger->error("Error: Unable to connect to remote machine ($storage_name)");
          $logger->error("$ssh");
          $xormon->isConnected(0, "Connection failed!");
          $xormon->hasData(-1);
          return "error";
        }
        else{
          $ip_active = $cfg->{'node2Host'};
        }
      }
      else{
        $logger->error("Error: Unable to connect to remote machine ($storage_name)");
        $logger->error("$ssh");
        $xormon->isConnected(0, "Connection failed!");
        $xormon->hasData(-1);
        return "error";
      }
    }
    else{
      $ip_active = $cfg->{'node1Host'};
    }
  }
  if (!check_connection()){
    $logger->error("Connection not working");
    disconnect($ssh);
    return "error";
  }
  my $version = get_version();
  debug_print("version is $version");
  ### hostcfg_status
  $xormon->isConnected(1);
  debug_print("get_performance_data start " . localtime());
  get_performance_data($version);
  debug_print("get_performance_data end " . localtime());
  my $timestamp = get_timestamp();
  if ($timestamp eq "" || !Xormon::isdigit($timestamp)){
    $logger->error("Cannot get time from storage. Local time used.");
    $timestamp = time();
  }
  if (!$enviroment){
    $timestamp = time();
  }
  debug_print("set_data_volume start " . localtime());
  set_data_volume($timestamp);
  debug_print("set_data_pool start " . localtime());
  set_data_pool($timestamp);
  debug_print("set_data_rg start " . localtime());
  set_data_rg($timestamp);
  debug_print("set_data_drive start " . localtime());
  set_data_drive($timestamp);
  debug_print("set_data_node start " . localtime());
  set_data_node($timestamp);
  debug_print("set_data_port start " . localtime());
  set_data_port($timestamp);
  debug_print("set_data_host start " . localtime());
  set_data_host($timestamp);
  debug_print("set_data_device start " . localtime());
  set_data_device($timestamp);
  delete_empty_metrics();
  calculate_missing_metrics();
  debug_print("saveJSON2 " . localtime());
  my $rc = $xormon->saveJSON2(\%performance_data);
  my $status = get_status($rc, "saveJSON2 (performance)");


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
  ###

  #### architecture

  #configuration
  if (( ! exists $service_data_in->{last_conf_timestamp} ) || ( ! Xormon::isdigit($service_data_in->{last_conf_timestamp}) ) || ( $act_timestamp - $service_data_in->{last_conf_timestamp} > 3600 ) || ( !-f "$debug_data/config-$st_serial.out" )){
    debug_print("get_configuration_data start " . localtime());
    get_configurace_data($version);
    debug_print("set_data_volume_conf start " . localtime());
    set_data_volume_conf();
    debug_print("set_data_pool_conf start " . localtime());
    set_data_pool_conf();
    debug_print("set_data_rg_conf start " . localtime());
    set_data_rg_conf();
    debug_print("set_data_port_conf start " . localtime());
    set_data_port_conf();
    debug_print("set_data_drive_conf start " . localtime());
    set_data_drive_conf();
    debug_print("set_data_host_conf start " . localtime());
    set_data_host_conf();
    debug_print("set_data_device_conf start " . localtime());
    set_data_device_conf();
    debug_print("set_data_hs_start start " . localtime());
    set_data_health_status();
    disconnect($ssh);

    `touch "$debug_data/config-$st_serial.out"`;
    my @types = ("node", "volume","pool", "raid_group", "fcport", "iscsiport", "fcoeport", "sasport", "drive", "host", "device");
    foreach my $uid (keys %configuration_data){
      my $active = 0;
      my $type = $configuration_data{$uid}{TYPE};
      foreach my $type (@types){
        if (defined $performance_data{$st_type}{$type}{$uid}){
          $active++;
          last;
        }
      }
      if ($active == 0){
        delete $configuration_data{$uid};
      }
    }
    $service_data_out->{last_conf_timestamp} = $act_timestamp;
    ($status, my $status_configuration, my $status_health) = set_architecture();
    if ($status eq "successful" && $status_configuration eq "successful" && $status_health eq "successful" ){
      my $save_data = $xormon->saveData(\%{ $service_data_out });
      my $status_save_data = get_status($save_data, "saveData");
    }
    $logger->info("Task for ".$cfg->{hostalias}." is done. Status: $status");
    return $status;

  }
  disconnect($ssh);
  my $save_data = $xormon->saveData(\%{ $service_data_out });
  my $status_save_data = get_status($save_data, "SaveData");
  $logger->info("Task for ".$cfg->{hostalias}." is done. Status: $status");
  return $status;
}

sub get_year {
  my $time       = time();
  my $time_human = localtime($time);
  my ( undef, undef, undef, undef, $year ) = split( " ", $time_human );
  chomp $year;
  return $year;

}

sub get_timestamp{
  my @data = get_array_data("$debug_data_performance/date.txt");
  foreach my $line (@data) {
    chomp $line;

    #$line = remove_whitespace($line);
    if ( $line eq "" || $line =~ m/^CLI>/ ) { next; }
    my $year = get_year();
    if ( !defined $year || $year eq "" ) {
      next;
    }
    if ( $line =~ m/^$year/ ) {
      my ( $date, $time, $tz ) = split( " ", $line );
      if ( defined $date && $date ne "" && defined $time && $time ne "" ) {
        $date =~ s/-/:/g;
        my $time_end  = "$date" . "T" . "$time";
        if (defined $tz){
          $tz =~ s/GMT//;
          if (defined $tz && $tz =~ m/^\+|^-/){
            $time_end  = "$date" . "T" . "$time$tz";
          }
        }
        return str2time($time_end);
      }
    }
  }
  return "";
}

sub remove_whitespace {
  my $value = shift;
  if ( !defined $value || $value eq "" ) {
    return "";
  }
  $value =~ s/^\s+|\s+$//g;
  return $value;

}


sub calculate_missing_metrics{
  my $item_total = "capacity_total";
  my $item_used = "capacity_used";
  my $item_used_percent = "capacity_used_percent";
  my $item_virtual = "virtual_capacity_total";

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
          my $block_size = round($performance_data{$st_type}{$type}{$uid}{$time}{data_rate} / $performance_data{$st_type}{$type}{$uid}{$time}{io_rate});
          $performance_data{$st_type}{$type}{$uid}{$time}{block_size} = $block_size;
        }
        if (Xormon::isdigit($performance_data{$st_type}{$type}{$uid}{$time}{data_rate}) && Xormon::isdigit($performance_data{$st_type}{$type}{$uid}{$time}{io_rate}) && $performance_data{$st_type}{$type}{$uid}{$time}{io_rate} == 0){
          $performance_data{$st_type}{$type}{$uid}{$time}{block_size} = 0;
        }
        if (Xormon::isdigit($performance_data{$st_type}{$type}{$uid}{$time}{read}) && Xormon::isdigit($performance_data{$st_type}{$type}{$uid}{$time}{read_io}) && $performance_data{$st_type}{$type}{$uid}{$time}{read_io} > 0){
          my $block_size = round($performance_data{$st_type}{$type}{$uid}{$time}{read} / $performance_data{$st_type}{$type}{$uid}{$time}{read_io});
          $performance_data{$st_type}{$type}{$uid}{$time}{block_size_r} = $block_size;
        }
        if (Xormon::isdigit($performance_data{$st_type}{$type}{$uid}{$time}{read}) && Xormon::isdigit($performance_data{$st_type}{$type}{$uid}{$time}{read_io}) && $performance_data{$st_type}{$type}{$uid}{$time}{read_io} == 0){
          $performance_data{$st_type}{$type}{$uid}{$time}{block_size_r} = 0
        }
        if (Xormon::isdigit($performance_data{$st_type}{$type}{$uid}{$time}{write}) && Xormon::isdigit($performance_data{$st_type}{$type}{$uid}{$time}{write_io}) && $performance_data{$st_type}{$type}{$uid}{$time}{write_io} > 0){
          my $block_size = round($performance_data{$st_type}{$type}{$uid}{$time}{write} / $performance_data{$st_type}{$type}{$uid}{$time}{write_io});
          $performance_data{$st_type}{$type}{$uid}{$time}{block_size_w} = $block_size;
        }
        if (Xormon::isdigit($performance_data{$st_type}{$type}{$uid}{$time}{write}) && Xormon::isdigit($performance_data{$st_type}{$type}{$uid}{$time}{write_io}) && $performance_data{$st_type}{$type}{$uid}{$time}{write_io} == 0){
          $performance_data{$st_type}{$type}{$uid}{$time}{block_size_w} = 0;
        }

        if (Xormon::isdigit($performance_data{$st_type}{$type}{$uid}{$time}{$item_total}) && Xormon::isdigit($performance_data{$st_type}{$type}{$uid}{$time}{$item_virtual})){
          $performance_data{$st_type}{$type}{$uid}{$time}{"capacity_oversubscr"} = $performance_data{$st_type}{$type}{$uid}{$time}{$item_virtual} - $performance_data{$st_type}{$type}{$uid}{$time}{$item_total};
          if ($performance_data{$st_type}{$type}{$uid}{$time}{"capacity_oversubscr"} < 0){
            $performance_data{$st_type}{$type}{$uid}{$time}{"capacity_oversubscr"} = 0;
            $performance_data{$st_type}{$type}{$uid}{$time}{"capacity_oversubscr_percent"} = 0;
          }
          elsif ($performance_data{$st_type}{$type}{$uid}{$time}{"capacity_total"} != 0){
            $performance_data{$st_type}{$type}{$uid}{$time}{"capacity_oversubscr_percent"} = round(($performance_data{$st_type}{$type}{$uid}{$time}{$item_virtual} / $performance_data{$st_type}{$type}{$uid}{$time}{$item_total}) * 100,0);
          }
        }
      }
    }
  }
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
  push(@architecture, \%device_arch);
  #print Dumper \%configuration_data;
  #return;
  #print Dumper \$configuration_data{"53c8952a19"};
  foreach my $uid (keys %configuration_data){
    my $name = $configuration_data{$uid}{label};
    my $type = $configuration_data{$uid}{TYPE};
    if (!defined $name || !defined $type){next;}
    if ($uid eq $st_serial){next;}
    my @children = ();
    my @parents = ();
    if (defined $configuration_data{$uid}{children}){
      @children = @{$configuration_data{$uid}{children}};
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
      "hostcfg_id" => $cfg->{'uuid'},
      "parents" => [$cfg->{'uuid'}]
      );
    if (@parents){
      push(@{$arch{parents}},@parents);
    }
    if (@children){
      push(@{$arch{children}},@children);
    }
    if ($type eq "volume"){
      $arch{wwn} = Xormon::formatWWN($uid);
    }
    if ($type eq "fcport" && defined $configuration_data{$uid}{wwn}){
      $arch{wwn} = Xormon::formatWWN($configuration_data{$uid}{wwn});
    }
    #push(@{$arch{parents}},$cfg->{'uuid'});
    push(@architecture, \%arch);
  }

  #save configuration
  #print Dumper \@architecture;
  if (@health_status){
    $configuration_data{$cfg->{'hostcfg_id'}}{components} = encode_json(\@health_status);
  }
  #print Dumper \%configuration_data;
  #print Dumper \$file@architecture;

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

  return ($status_architecture, $status_configuration, $status_health);
}

sub disconnect{
  my $ssh = shift;
  if ($password ne ""){
    if (Xormon::openssh_disconnect( $ssh, $timeout_config ) == 0){
      if ($connection_test == 0){
        $logger->error("Unable to disconnect from remote machine");
        $logger->error("$ssh");
      }
      else{
        push(@rows_api_test,"Unable to disconnect from remote machine\n");
        push(@rows_api_test_data,"Unable to disconnect from remote machine\n");
        push(@rows_api_test,"$ssh");
        push(@rows_api_test_data,"$ssh");
      }
    }
  }
}

sub connection_test {
  my $client = shift;
  $cfg = shift;
  $connection_test = 1;
  my $port = 22;

  my $test = Test->new($client);
  #print Dumper \$cfg;
  ### Validation of variables

  my @variables = ("hostcfg_id", "hostalias", "node1Host", "sshUsername");
  if ((defined $cfg->{"isKeyFile"} && !$cfg->{"isKeyFile"}) || !defined $cfg->{"isKeyFile"}){
    push(@variables,"sshPassword");
  }
  foreach my $variable (@variables){
    unless ( exists $cfg->{$variable} ){
      $test->addSection("Validation of variables", 0 , "Cannot continue, $variable is not configured!");
      return $test->stop();
    }
    if ($variable eq "sshPassword"){
      $password = $cfg->{"sshPassword"};
    }
  }
  if (defined $cfg->{ETERNUS_ENVIROMENT} && $cfg->{ETERNUS_ENVIROMENT} eq "development"){
    $enviroment = 0;
  }

  $test->addSection("Validation of variables", 1 , "");
  $logger = XormonLogger->new( 'eternus', $cfg->{hostcfg_id}, $cfg->{hostalias} );

  if (!defined $cfg->{sampleRate}){
    $cfg->{sampleRate} = 5;
  }

  $storage_name = $cfg->{hostalias};
  $cfg->{'uuid'} = $cfg->{'hostcfg_id'};
  $username = $cfg->{'sshUsername'};
  $st_serial = $cfg->{'uuid'};
  my $node_actual = $cfg->{node1Host};

  #### connection network test ####
  my $tcp_text = "";
  my ($code1, $text) = Xormon::conntest_tcp($cfg->{node1Host},$port);
  $tcp_text = $tcp_text . "$text\n";
  if (defined $cfg->{node2Host}){
    my ($code2, $text) = Xormon::conntest_tcp($cfg->{node2Host},$port);
    $tcp_text = $tcp_text . "$text\n";
    if ($code1 == 0 && $code2 == 0){
      $test->addSection("SSH host network connection", 0, $tcp_text);
      return $test->stop();
    }
    $test->addSection("SSH host network connection", 1, $tcp_text);
    if ($code1 == 0 && $code2 == 1){
      $connection = "$ssh -- " . Xormon::shell_quote("$username\@$cfg->{'node2Host'}");
      $node_actual = $cfg->{node2Host};
    }
  }
  else{
    $test->addSection("SSH host network connection", $code1, $tcp_text);
    if ($code1 == 0){
      return $test->stop();
    }
  }
  data_structure();
  if ($password eq ""){
    if (defined $ENV{SSH}){
      $ssh = $ENV{SSH};
    }
    else{
      $ssh = "ssh -o ConnectTimeout=80 -o StrictHostKeyChecking=no -o PreferredAuthentications=publickey -o SendEnv=no -q ";
    }
    if ($enviroment){
      $ssh = $ssh . "-tt ";
    }
    else{
      $ssh = $ssh . "-t ";
    }
    if (defined $cfg->{"sshKeyFile"} && $cfg->{"sshKeyFile"} ne ""){
      my $key_file = $cfg->{"sshKeyFile"};
      $ssh = $ssh . "-i " . Xormon::shell_quote($key_file) . " ";
    }
    $ssh = $ssh . "-o HostKeyAlgorithms=+ssh-rsa -o PubkeyAcceptedKeyTypes=+ssh-rsa -o Ciphers=+aes128-cbc ";
    if ($connection eq ""){
      $connection = "$ssh -- " . Xormon::shell_quote("$username\@$cfg->{'node1Host'}");
    }
  }
  else{
    $ssh = Xormon::openssh_new(  $node_actual,  $cfg->{'sshPort'},  $cfg->{'sshUsername'}, $timeout_config, $password, "", "ETERNUS" );
    if ( !defined $ssh || $ssh eq "" || $ssh =~ m/^Error|^ERROR/ ){
      if (defined $cfg->{'node2Host'} && $cfg->{'node2Host'} ne $node_actual) {
        $ssh = Xormon::openssh_new(  $cfg->{'node2Host'},  $cfg->{'sshPort'},  $cfg->{'sshUsername'}, $timeout_config, $password, "", "ETERNUS");
        if (!defined $ssh || $ssh eq "" || $ssh =~ m/^Error|^ERROR/ ) {
          push(@rows_api_test,"Error: Unable to connect to remote machine ($storage_name)");
          push(@rows_api_test,"$ssh");
          $test->addSection("SSH authorization", 0, \@rows_api_test);
          return $test->stop();
        }
        else{
          $node_actual = $cfg->{'node2Host'};
        }
      }
      else{
        push(@rows_api_test,"Error: Unable to connect to remote machine ($storage_name)");
        push(@rows_api_test,"$ssh");
        $test->addSection("SSH authorization", 0, \@rows_api_test);
        return $test->stop();
      }
    }
  }
  $ip_active = $node_actual;
  if (!check_connection("configuration")){
    $test->addSection("SSH authorization", 0, \@rows_api_test);
    disconnect($ssh);
    return $test->stop();
  }
  #my $cmd  = "show enclosure-status1";
  #my $file = "$debug_data_performance/configuration.txt";
  #cmd_to_file( $cmd, $file, $timeout_perf );
  #if (@rows_api_test){
  #  $test->addSection("SSH authorization", 0, \@rows_api_test);
  #  return 0;
  #}
  my $section = "device";
  my %data_conf = get_data_config($section);
  my $cmd  = "show performance";
  my $file = "$debug_data_performance/performance.txt";
  cmd_to_file( $cmd, $file, $timeout_perf );
  my %data_performance = get_data_config("performance",$file);
  if (!keys %data_conf || @rows_api_test || !keys %data_performance){
    $test->addSection("SSH authorization", 0, \@rows_api_test);
    disconnect($ssh);
    return $test->stop();
  }
  foreach my $key (keys %data_conf){
    push(@rows_api_test,"$key: $data_conf{$key}\n");
  }
  $test->addSection("SSH authorization", 1, \@rows_api_test);

  ### check performance enable and set sample rate 300
  my @data_performance_out = ();
  foreach my $key (keys %data_performance){
    push(@data_performance_out,"$key: $data_performance{$key}\n");
  }
  if ((defined $data_performance{Status} && $data_performance{Status} ne "ON") || (defined $data_performance{Interval} && $data_performance{Interval} eq "0")){
    push(@data_performance_out,"Performance monitoring is disabled!\n");
    push(@data_performance_out,"You can find the right settings in the documentation: http://www.stor2rrd.com/ETERNUS-sample_rate.htm\n");
    $test->addSection("SSH performance check", 0, \@data_performance_out);
    disconnect($ssh);
    return $test->stop();
  }
  elsif (defined $data_performance{Interval} && $data_performance{Interval} ne "300sec"){
    $data_performance{Interval} =~ s/sec//g;
    push(@data_performance_out,"Warning: Sample rate is " . $data_performance{Interval} . " seconds instead of 300 seconds\n");
    $test->addSection("SSH performance check", 0, \@data_performance_out,1);
  }
  else{
    $test->addSection("SSH performance check", 1, \@data_performance_out);
  }
  ###

  ### performance data
  $section = "node";
  $cmd  = "show performance -type cm";
  $file = "$debug_data_performance/node_stat.txt";
  cmd_to_file( $cmd, $file, $timeout_perf );
  my %metrics;
  $metrics{1} = "id";
  $metrics{2} = "cpu_busy";
  my @data_perf = get_data_perf(\%metrics,$file,$section);
  if (!@data_perf || @rows_api_test_data){
    $test->addSection("SSH data test", 0, \@rows_api_test_data);
    disconnect($ssh);
    return $test->stop();
  }
  $test->addSection("SSH data test", 1, "");
  ###
  disconnect($ssh);
  return $test->stop();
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
  if ( !-d "$directory/$active_minute" ) {
    mkdir "$directory/$active_minute" || $logger->error( "Cannot mkdir $directory/$active_minute: $!" . __FILE__ . ":" . __LINE__ ) && return 0;
  }
  $debug_data = "$directory/configuration";
  $debug_data_performance = "$directory/$active_minute";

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

sub debug_print{
  my $output = shift;
  #if ($output =~ m/show/ && $output !~ m/enclosure-status/){return;}
  if ($debug){
    $logger->info("Debug: $output");
    print "Debug: $output";
  }
}


sub cmd_to_file{
  my $cmd      = shift;
  my $file     = shift;
  my $timeout  = shift;
  if (!$enviroment){
    return;
  }
  if ( -f "$file") {
    unlink("$file");
  }
  debug_print("file $file and timeout is $timeout");
  my $file_tmp = "$file-tmp";
  my ( $fh, $filename ) = tempfile( UNLINK => 1 );
  if (!$enviroment){
    $cmd =~ s/ /-/g;
  }
  else{
    sleep 2;
  }
  debug_print($cmd);
  if ($password eq ""){

    my $pid = fork();
    if ( !defined $pid){
      $logger->error( "no fork $!" . __FILE__ . ":" . __LINE__ );
      write_data_from_cmd( "no fork $!" . __FILE__ . ":" . __LINE__,$filename);
      return;
    }
    elsif ( $pid == 0 ) {
      setpgrp( 0, 0 );
      if ($enviroment){
        `echo '$cmd' | $connection > "$file_tmp";echo \$? > "$filename"`; ### correct command
      }
      else{
        `$connection /bin/bash -ic '$cmd' > "$file_tmp";echo \$? > "$filename"`;
      }
      #print "$connection /bin/bash -ic $cmd > \"$file_tmp\";echo \$? > \"$filename\"";
      #`$connection $cmd > "$file_tmp";echo \$? > "$filename"`;
      if (test_file_exist($filename)){
        my $code = `cat $filename`;
        chomp $code;
        if ($code ne "0"){
          $logger->error("command failed $cmd | $connection (error code: $code) " . __FILE__ . ":" . __LINE__);
          my $output = `cat $file_tmp`;
          $logger->error($output);
          write_data_from_cmd("command failed $cmd | $connection (error code: $code) " . __FILE__ . ":" . __LINE__ . "\n$output\n",$filename);
        }
        else {
          if ( test_file_exist($file_tmp)) {
            rename( "$file_tmp", "$file" );
          }
        }
      }
      else {
        if ( test_file_exist($file_tmp)) {
          rename( "$file_tmp", "$file" );
        }
      }
      exit(0);
    }
    eval {
      local $SIG{ALRM} = sub { die "die in SIGALRM"; };
      alarm($timeout);
      waitpid( $pid, 0 );
      alarm(0);
    };
    if ( $@ =~ /die in SIGALRM/ ) {
      my $act_time = localtime();
      $logger->error( "$act_time command: echo '$cmd' | $connection timed out after: $timeout seconds " . __FILE__ . ":" . __LINE__ );
      write_data_from_cmd("$act_time command: echo '$cmd' | $connection timed out after: $timeout seconds " . __FILE__ . ":" . __LINE__);
      kill -15, $pid;
      waitpid( $pid, 0 );
    }
    my @data = get_array_data($filename);
    chop $data[0];
    if ($connection_test && $data[0] ne "0"){
      push(@rows_api_test,@data);
      push(@rows_api_test_data,@data);
    }
  }
  else{
    my $pid = fork();
    my $out = "";
    if ( !defined $pid){
      $logger->error( "no fork $!" . __FILE__ . ":" . __LINE__ );
      write_data_from_cmd( "no fork $!" . __FILE__ . ":" . __LINE__,$filename);
      return;
    }
    elsif ( $pid == 0 ) {
      setpgrp( 0, 0 );
      ### new connection and disconnect
      my $ssh_local = Xormon::openssh_new(  $ip_active,  $cfg->{'sshPort'},  $cfg->{'sshUsername'}, $timeout_config, $password, "", "ETERNUS" );
      debug_print("openssh_new $ssh_local");
      debug_print("openssh_runcmd1 $ssh_local $cmd $timeout " . uc($st_type));
      if (!$enviroment){
        $cmd = "/bin/bash -ic '$cmd'";
        $out = Xormon::openssh_runcmd( $ssh_local, $cmd, $timeout);
      }
      else{
        debug_print("openssh_runcmd2 $ssh_local $cmd $timeout " . uc($st_type));
        $out = Xormon::openssh_runcmd( $ssh_local, $cmd, $timeout,"",uc($st_type));
      }
      debug_print("Output from cmd $cmd |$out|");
      if ( $out ne "" && $out !~ m/^Error|^ERROR/ ) {
        write_data_from_cmd($out,$file);
        #`echo "$out" > "$file"`;
      }
      if ( $out =~ m/^Error|^ERROR|Error: Invalid parameter/ ) {
        $logger->error( "command failed: $cmd " . __FILE__ . ":" . __LINE__ );
        $logger->error($out);
        write_data_from_cmd("command failed: $cmd " . __FILE__ . ":" . __LINE__  . $out . "\n\n",$filename);
      }
      disconnect($ssh_local);
      exit(0);
    }
    eval {
      local $SIG{ALRM} = sub { die "die in SIGALRM"; };
      alarm($timeout);
      waitpid( $pid, 0 );
      alarm(0);
    };
    if ( $@ =~ /die in SIGALRM/ ) {
      my $act_time = localtime();
      $logger->error( "$act_time command: '$cmd' timed out after: $timeout seconds " . __FILE__ . ":" . __LINE__ );
      write_data_from_cmd("$act_time command: $cmd timed out after: $timeout seconds " . __FILE__ . ":" . __LINE__,$filename);
      kill -15, $pid;
      waitpid( $pid, 0 );
    }
    if ($password ne "" && !test_file_exist($file)){
      disconnect($ssh);
      $ssh = Xormon::openssh_new(  $ip_active,  $cfg->{'sshPort'},  $cfg->{'sshUsername'}, $timeout_config, $password, $ctl_dir);
      if ( !defined $ssh || $ssh eq "" || $ssh =~ m/^Error|^ERROR/ ) {
        debug_print("SSH connection failed $ssh");
      }
      else{
        debug_print("SSH connection ok $ssh");
        $out = Xormon::openssh_runcmd( $ssh, $cmd, $timeout,"",uc($st_type));
        debug_print("Output from cmd $cmd |$out|");
        if ( $out ne "" && $out !~ m/^Error|^ERROR|Error: Invalid parameter/ ) {
          write_data_from_cmd($out,$file);
          #`echo "$out" > "$file"`;
        }
      }
    }
    if (test_file_exist($filename) && !test_file_exist($file)){
      debug_print("file exists $filename");
      my @data = get_array_data($filename);
      chop $data[0];
      if ($connection_test && $data[0] ne "0"){
        push(@rows_api_test,@data);
        push(@rows_api_test_data,@data);
      }
    }
  }
  return;
}

sub test_file_exist {
  my $file = shift;
  if ( !-e $file || -z $file ) {
    return 0;
  }
  else {
    return 1;
  }
}

sub get_array_data {
  my $file = shift;
  my $test = test_file_exist($file);
  if ($test) {
    open( FH, "< $file" ) || $logger->error( "Cannot read $file: $!" . __FILE__ . ":" . __LINE__ ) && return ();
    my @file_all = <FH>;
    close(FH);
    return @file_all;
  }
  else {
    $logger->error( "File not exist $file: $!" . __FILE__ . ":" . __LINE__ );
    return ();
  }
}


sub write_data_from_cmd {
  my $out      = shift;
  my $file_tmp = shift;
  if ( $out ne "0" ) {
    open( DATA, ">$file_tmp" ) or $logger->error("Cannot open file: $file_tmp : $!") && return 0;
    print DATA $out;
    close(DATA);
  }
}


sub delete_unnecessary_items{
  foreach my $uid (keys %configuration_data){
    if ($uid eq $cfg->{'uuid'}){next;}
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


sub get_version{

  my $cmd = "show volumes -csv -detail";
  my $file = "$debug_data_performance/version.txt";
  if ( -f "$file") {
    unlink("$file");
  }
  cmd_to_file( $cmd, $file, $timeout_config);
  if (-f $file){
    return 1;
  }
  return 0;

}

sub check_connection {
  my $filename = shift;
  if (!$enviroment){
    return 1;
  }
  my $cmd = "show enclosure-status";
  if (!defined $filename){
    $filename = "configuration";
  }
  my $file = "$debug_data_performance/$filename.txt";
  if ( -f "$file") {
    unlink("$file");
  }
  cmd_to_file( $cmd, $file, $timeout_config);
  if (-f $file){
    return 1;
  }
  else{
    if (defined $cfg->{'node2Host'} && $password eq ""){
      $connection = "$ssh -- " . Xormon::shell_quote("$username\@$cfg->{'node2Host'}");
      cmd_to_file( $cmd, $file, $timeout_config);
      if (-f $file){
        return 1;
      }
    }
  }
  return 0;
}


sub set_data_rg_conf{
  my $section = "raid_group";
  my %data_conf = get_data_config($section);
  foreach my $id (keys %data_conf){
    my $uid = Xormon::create_hash_key($st_serial.$section.$id);
    $configuration_data{$uid} = $data_conf{$id};
    $configuration_data{$uid}{TYPE} = $section;
  }
}

sub set_data_rg{
  my $timestamp = shift;
  my $section = "raid_group";
  my $section_volume = "volume";
  my %data_conf = get_data_config($section);
  foreach my $ids (keys %data_conf){
    my $id = $data_conf{$ids}{id};
    my $label = $data_conf{$ids}{label};
    if (!defined $id || !defined $label){next;}
    my $uid = Xormon::create_hash_key($st_serial.$section.$id);
    delete $data_conf{$ids}{id};
    delete $data_conf{$ids}{label};
    $performance_data{$st_type}{$section}{$uid}{$timestamp} = $data_conf{$ids};
    if (!Xormon::isdigit($performance_data{$st_type}{$section}{$uid}{$timestamp}{capacity_used})){
      my $total = $performance_data{$st_type}{$section}{$uid}{$timestamp}{capacity_total};
      my $free = $performance_data{$st_type}{$section}{$uid}{$timestamp}{capacity_free};
      if (Xormon::isdigit($total) && Xormon::isdigit($free)){
        $performance_data{$st_type}{$section}{$uid}{$timestamp}{capacity_used} = $total - $free;
      }
    }
    set_data_pool_rg($section,$uid,$label,$timestamp);
  }
  #print Dumper \$performance_data{$st_type}{$section};
}

sub set_data_pool_rg{
  my $section = shift;
  my $uid = shift;
  my $label = shift;
  my $timestamp = shift;
  my $section_volume = "volume";
  my @items = ("io_rate","read_io","write_io","read","write","data_rate","resp_t_r","resp_t_w","resp_t", "r_cache_hit", "w_cache_hit");
  #print Dumper \%pool_volume_map;
  #print "$uid\n";

  if (defined $pool_volume_map{$uid}{$label}){
    my $pool_uid = $uid;
    foreach my $uid (@{$pool_volume_map{$uid}{$label}}){
      if (!defined $performance_data{$st_type}{$section_volume}{$uid}){next;}
      foreach my $timestamp (keys %{$performance_data{$st_type}{$section_volume}{$uid}}){
        foreach my $item (@items){
          my $value = $performance_data{$st_type}{$section_volume}{$uid}{$timestamp}{$item};
          my $io_rate = $performance_data{$st_type}{$section_volume}{$uid}{$timestamp}{io_rate};
          if ($item eq "resp_t_r" || $item eq "r_cache_hit"){
            if (Xormon::isdigit($performance_data{$st_type}{$section_volume}{$uid}{$timestamp}{read_io})){
              $io_rate = $performance_data{$st_type}{$section_volume}{$uid}{$timestamp}{read_io};
            }
            else{
              undef $io_rate;
            }
          }
          if ($item eq "resp_t_w" || $item eq "w_cache_hit"){
            if (Xormon::isdigit($performance_data{$st_type}{$section_volume}{$uid}{$timestamp}{write_io})){
              $io_rate = $performance_data{$st_type}{$section_volume}{$uid}{$timestamp}{write_io};
            }
            else{
              undef $io_rate;
            }
          }
          if (Xormon::isdigit($value)){
            if ($item =~ m/resp|cache_hit/){
              if (defined $performance_data{$st_type}{$section} && defined $performance_data{$st_type}{$section}{$pool_uid} && defined $performance_data{$st_type}{$section}{$pool_uid}{$timestamp} && defined $performance_data{$st_type}{$section}{$pool_uid}{$timestamp}{"numerator_$item"}){
                if (Xormon::isdigit($io_rate)){
                  $performance_data{$st_type}{$section}{$pool_uid}{$timestamp}{"numerator_$item"} = $performance_data{$st_type}{$section}{$pool_uid}{$timestamp}{"numerator_$item"} + ($value * $io_rate);
                  $performance_data{$st_type}{$section}{$pool_uid}{$timestamp}{"denominator_$item"} = $performance_data{$st_type}{$section}{$pool_uid}{$timestamp}{"denominator_$item"} + $io_rate;
                }
              }
              else{
                if (Xormon::isdigit($io_rate)){
                  $performance_data{$st_type}{$section}{$pool_uid}{$timestamp}{"numerator_$item"} = $value * $io_rate;
                  $performance_data{$st_type}{$section}{$pool_uid}{$timestamp}{"denominator_$item"} = $io_rate;
                }
              }
              next;
            }
            if (defined $performance_data{$st_type}{$section} && defined $performance_data{$st_type}{$section}{$pool_uid} && defined $performance_data{$st_type}{$section}{$pool_uid}{$timestamp} && defined $performance_data{$st_type}{$section}{$pool_uid}{$timestamp}{$item}){
              $performance_data{$st_type}{$section}{$pool_uid}{$timestamp}{$item} = $performance_data{$st_type}{$section}{$pool_uid}{$timestamp}{$item} + $value;
            }
            else{
              $performance_data{$st_type}{$section}{$pool_uid}{$timestamp}{$item} = $value;
            }
          }
        }
      }
    }
  }
  @items = ("resp_t_r", "resp_t_w", "resp_t", "r_cache_hit", "w_cache_hit");
  foreach my $id (keys %{$performance_data{$st_type}{$section}}){
    foreach my $timestamp (keys %{$performance_data{$st_type}{$section}{$id}}){
      foreach my $item (@items){
        my $rounded = 3;
        if ($item =~ m/cache_hit/){
          $rounded = 1;
        }
        my $numerator = $performance_data{$st_type}{$section}{$id}{$timestamp}{"numerator_$item"};
        my $denominator = $performance_data{$st_type}{$section}{$id}{$timestamp}{"denominator_$item"};
        if (Xormon::isdigit($numerator) && Xormon::isdigit($denominator)){
          if ($denominator == 0){
            $performance_data{$st_type}{$section}{$id}{$timestamp}{$item} = 0;
          }
          else{
            $performance_data{$st_type}{$section}{$id}{$timestamp}{$item} = round($numerator / $denominator,$rounded);
          }
        }
        if (defined $performance_data{$st_type}{$section}{$id}{$timestamp}{"numerator_$item"}){
          delete $performance_data{$st_type}{$section}{$id}{$timestamp}{"numerator_$item"};
        }
        if (defined $performance_data{$st_type}{$section}{$id}{$timestamp}{"denominator_$item"}){
          delete $performance_data{$st_type}{$section}{$id}{$timestamp}{"denominator_$item"};
        }
      }
    }
  }
}

sub set_data_pool_conf{
  my $section = "pool";
  my %data_conf = get_data_config($section);
  foreach my $id (keys %data_conf){
    my $uid = Xormon::create_hash_key($st_serial.$section.$id);
    $configuration_data{$uid} = $data_conf{$id};
    $configuration_data{$uid}{TYPE} = $section;
  }
  #print Dumper \%configuration_data;
}

sub set_data_pool{
  my $timestamp = shift;
  my $section = "pool";
  my $section_volume = "volume";
  my %data_conf = get_data_config($section);
  #print Dumper \%data_conf;
  foreach my $ids (keys %data_conf){
    my $id = $data_conf{$ids}{id};
    if (!Xormon::isdigit($id)){next;}
    my $label = $data_conf{$ids}{label};
    if (!defined $id || !defined $label){next;}
    my $uid = Xormon::create_hash_key($st_serial.$section.$id);
    delete $data_conf{$ids}{id};
    delete $data_conf{$ids}{label};
    $performance_data{$st_type}{$section}{$uid}{$timestamp} = $data_conf{$ids};
    if (!Xormon::isdigit($performance_data{$st_type}{$section}{$uid}{$timestamp}{capacity_free})){
      my $total = $performance_data{$st_type}{$section}{$uid}{$timestamp}{capacity_total};
      my $used = $performance_data{$st_type}{$section}{$uid}{$timestamp}{capacity_used};
      if (Xormon::isdigit($total) && Xormon::isdigit($used)){
        $performance_data{$st_type}{$section}{$uid}{$timestamp}{capacity_free} = $total - $used;
      }
    }
    set_data_pool_rg($section,$uid,$label,$timestamp);
    #print Dumper \$performance_data{$st_type}{$section};
  }
}

sub get_data_config{
  my $section = shift;
  my $file = shift;
  my %metrics_conf;
  my %data_conf;


  if ($section eq "performance"){
    my $file_act = "$debug_data/performance.txt";
    if (defined $file && -f $file){
      $file_act = $file;
    }
    %data_conf = get_data_conf("$file_act","BASIC",\%metrics_conf,"ddd",$section);
  }
  if ($section eq "summary_status"){
    %data_conf = get_data_conf("$debug_data/summary_status.txt","BASIC",\%metrics_conf,"ddd",$section);
  }
  if ($section eq "alert"){
    %data_conf = get_data_conf("$debug_data/enclosure_status.txt","BASIC",\%metrics_conf,"Controller Enclosure",$section);
  }
  if ($section eq "device"){
    %data_conf = get_data_conf("$debug_data/configuration.txt","BASIC",\%metrics_conf,"Enclosure View",$section);
  }
  if ($section eq "fcport"){
    %data_conf = get_data_conf("$debug_data/fc_port.txt","BASIC",\%metrics_conf,"Host",$section);
  }
  if ($section eq "iscsiport"){
    %data_conf = get_data_conf("$debug_data/iscsi_port.txt","BASIC",\%metrics_conf,"Host",$section);
  }
  if ($section eq "fcoeport"){
    %data_conf = get_data_conf("$debug_data/fcoe_port.txt","BASIC",\%metrics_conf,"Host",$section);
  }
  if ($section eq "sasport"){
    %data_conf = get_data_conf("$debug_data/sas_port.txt","BASIC",\%metrics_conf,"Host",$section);
  }
  if ($section eq "drive"){
    $metrics_conf{"[Location]"} = "id";
    $metrics_conf{"[Size]"} = "capacity_total";
    %data_conf = get_data_conf("$debug_data/disk.csv","CSV",\%metrics_conf, "[Location]",$section);
    if (!keys %data_conf){
      undef %metrics_conf;
      $metrics_conf{"Location"} = "id";
      $metrics_conf{"Size"} = "capacity_total";
      %data_conf = get_data_conf("$debug_data/disk.txt","TXT",\%metrics_conf,"Location",$section);
    }
  }
  if ($section eq "volume"){
    $metrics_conf{"[UID]"} = "uid";
    $metrics_conf{"[Size(MB)]"} = "capacity_total";
    $metrics_conf{"[RG or TPP or FTRP Name]"} = "parent_name";
    $metrics_conf{"[RG or TPP or FTRP No.]"} = "parent_id";
    $metrics_conf{"[Used Capacity(MB)]"} = "capacity_used";
    $metrics_conf{"[Volume Name]"} = "label";
    %data_conf = get_data_conf("$debug_data/volume.csv","CSV",\%metrics_conf, "[Volume No.]",$section);
    if (!keys %data_conf){
      undef %metrics_conf;
      $metrics_conf{ID} = "uid";
      $metrics_conf{"Size(MB)"} = "capacity_total";
      $metrics_conf{"No."} = "id";
      $metrics_conf{"parent_id"} = "parent_id";
      $metrics_conf{"parent_name"} = "parent_name";
      $metrics_conf{"Name"} = "label";
      %data_conf = get_data_conf("$debug_data/volume.txt","TXT",\%metrics_conf,"Volume",$section);
      ### add uid from mapping & capacity
    }
    if (!keys %data_conf){
      undef %metrics_conf;
      $metrics_conf{"No."} = "id";
      $metrics_conf{"Size(MB)"} = "capacity_total";
      $metrics_conf{"parent_id"} = "parent_id";
      $metrics_conf{"parent_name"} = "parent_name";
      $metrics_conf{"Name"} = "label";
      %data_conf = get_data_conf("$debug_data/volume_basic.txt","BASIC",\%metrics_conf,"Volume",$section);
      %data_conf = get_uid_volume("$debug_data/volume_mapping.txt",\%data_conf);
    }
  }
  if ($section eq "pool"){
    $metrics_conf{"Total"} = "capacity_total";
    $metrics_conf{"Used"} = "capacity_used";
    $metrics_conf{"No."} = "id";
    $metrics_conf{"Name"} = "label";
    $metrics_conf{"Provisioned Rate(%)"} = "virtual_capacity_total%";
    $metrics_conf{"Provisioned"} = "virtual_capacity_total";
    $metrics_conf{"Provisioned Capacity"} = "virtual_capacity_total";
    $metrics_conf{"Total Capacity"} = "capacity_total";
    $metrics_conf{"Used Capacity"} = "capacity_used";
    $metrics_conf{"Dedup Rate(%)"} = "dedupe_saving_percent";
    %data_conf = get_data_conf("$debug_data/pool.txt","TXT",\%metrics_conf,"No",$section);
    if (!keys %data_conf){
      delete $metrics_conf{"Total"};
      delete $metrics_conf{"Used"};
      %data_conf = get_data_conf("$debug_data/tier_pool.txt","TXT",\%metrics_conf,"No",$section);
    }
  }
  if ($section eq "raid_group"){
    $metrics_conf{"[RAID Group No.]"} = "id";
    $metrics_conf{"[Total Capacity(MB)]"} = "capacity_total";
    $metrics_conf{"[Free Capacity(MB)]"} = "capacity_free";
    $metrics_conf{"[RAID Group Name]"} = "label";
    %data_conf = get_data_conf("$debug_data/rg.csv","CSV",\%metrics_conf,"[RAID Group No.]",$section);
    if (!keys %data_conf){
      delete $metrics_conf{"Total"};
      delete $metrics_conf{"Used"};
      $metrics_conf{"Total Capacity"} = "capacity_total";
      $metrics_conf{"Used Capacity"} = "capacity_used";
      %data_conf = get_data_conf("$debug_data/rg.txt","BASIC",\%metrics_conf,"RAID Group",$section);
    }
  }
  return %data_conf;
}

sub set_data_volume_conf{
  my $section = "volume";
  my %data_conf = get_data_config($section);
  #print Dumper \%data_conf;
  my @metrics = ("label", "capacity_total", "capacity_used", "parent_id", "parent_name");
  foreach my $id (keys %data_conf){
    my $uid = $data_conf{$id}{uid};
    if (!defined $uid || $uid eq ""){next;}
    foreach my $metric (@metrics){
      if (defined $data_conf{$id}{$metric}){
        $configuration_data{$uid}{$metric} = $data_conf{$id}{$metric};
      }
    }
    #$configuration_data{$uid}{TYPE} = $section;
    $configuration_data{$uid}{lun_id} = $uid;
    $configuration_data{$uid}{TYPE} = $section;
    #parent
    if (defined $configuration_data{$uid}{parent_id}){

      my $pool_uid = Xormon::create_hash_key($st_serial."pool".$configuration_data{$uid}{parent_id});
      my $rg_uid =   Xormon::create_hash_key($st_serial."raid_group".$configuration_data{$uid}{parent_id});
      if (defined $performance_data{$st_type}{pool}{$pool_uid}){
        push(@{$configuration_data{$uid}{parents}},$pool_uid);
      }
      elsif(defined $performance_data{$st_type}{"raid_group"}{$rg_uid}){
        push(@{$configuration_data{$uid}{parents}},$rg_uid);
      }
    }
    #
  }
  #print Dumper \%pool_volume_map;
  #print Dumper \%configuration_data;
}

sub set_data_volume{
  my $timestamp = shift;
  my $section = "volume";
  my $file = "$debug_data_performance/volume_stat.txt";
  my %metrics;
  $metrics{1} = "id";
  #$metrics{2} = "name";
  $metrics{3} = "read_io";
  $metrics{4} = "write_io";
  $metrics{5} = "read";
  $metrics{6} = "write";
  $metrics{7} = "resp_t_r";
  $metrics{8} = "resp_t_w";
  $metrics{11} = "r_cache_hit";
  $metrics{12} = "w_cache_hit";
  my @data_perf = get_data_perf(\%metrics,$file,$section);
  my %data_conf = get_data_config($section);

  #print Dumper \%data_conf;
  foreach my $element (@data_perf){
    my $id = $element->{id};
    if (!Xormon::isdigit($id)){next;}
    if (defined $data_conf{$id} && defined $data_conf{$id}{uid}){
      my $uid = $data_conf{$id}{uid};
      delete $element->{id};
      $performance_data{$st_type}{$section}{$uid}{$timestamp} = $element;
      $performance_data{$st_type}{$section}{$uid}{$timestamp}{"resp_t"} = calculate_weighted_average($performance_data{$st_type}{$section}{$uid}{$timestamp},"resp_t_r","read_io","resp_t_w","write_io");
      $performance_data{$st_type}{$section}{$uid}{$timestamp}{"io_rate"} = get_metrics_sum("read_io","write_io","io_rate",$performance_data{$st_type}{$section}{$uid}{$timestamp});
      $performance_data{$st_type}{$section}{$uid}{$timestamp}{"data_rate"} = get_metrics_sum("read","write","data_rate",$performance_data{$st_type}{$section}{$uid}{$timestamp});
      if (Xormon::isdigit($data_conf{$id}{capacity_total})){
        $performance_data{$st_type}{$section}{$uid}{$timestamp}{"capacity_total"} = $data_conf{$id}{capacity_total};
      }
      if (Xormon::isdigit($data_conf{$id}{capacity_used})){
        $performance_data{$st_type}{$section}{$uid}{$timestamp}{"capacity_used"} = $data_conf{$id}{capacity_used};
      }
      my $total = $performance_data{$st_type}{$section}{$uid}{$timestamp}{capacity_total};
      my $used = $performance_data{$st_type}{$section}{$uid}{$timestamp}{capacity_used};
      if (Xormon::isdigit($total) && Xormon::isdigit($used)){
        $performance_data{$st_type}{$section}{$uid}{$timestamp}{capacity_free} = $total - $used;
      }
      if (defined $data_conf{$id}{parent_id} && defined $data_conf{$id}{parent_name}){
        my $uid_pool = Xormon::create_hash_key($st_serial."pool".$data_conf{$id}{parent_id});
        my $uid_rg =   Xormon::create_hash_key($st_serial."raid_group".$data_conf{$id}{parent_id});
        push(@{$pool_volume_map{$uid_pool}{$data_conf{$id}{parent_name}}},$uid);
        push(@{$pool_volume_map{$uid_rg}{$data_conf{$id}{parent_name}}},$uid);

      }
    }

  }
  #print Dumper \%data_conf;
  #print Dumper \%performance_data;
  #print Dumper \%pool_volume_map;
  #print Dumper \%performance_data;
  #print Dumper \%data_conf;


}

sub set_data_drive_conf{
  my $section = "drive";
  my %data_conf = get_data_config($section);
  foreach my $id (keys %data_conf){
    my $uid = Xormon::create_hash_key($st_serial.$section.$id);
    $configuration_data{$uid} = $data_conf{$id};
    $configuration_data{$uid}{TYPE} = $section;
  }
}

sub set_data_drive{
  my $timestamp = shift;
  my $section = "drive";
  my $file = "$debug_data_performance/disk_stat.txt";
  my %metrics;
  $metrics{1} = "id";
  $metrics{2} = "cpu_busy";
  my @data_perf = get_data_perf(\%metrics,$file,$section);
  my %data_conf = get_data_config($section);
  foreach my $element (@data_perf){
    my $id = $element->{id};
    if (!defined $id){next;}
    my $uid = Xormon::create_hash_key($st_serial.$section.$id);
    delete $element->{id};
    $performance_data{$st_type}{$section}{$uid}{$timestamp} = $element;
    if (Xormon::isdigit($data_conf{$id}{capacity_total})){
      $performance_data{$st_type}{$section}{$uid}{$timestamp}{"capacity_total"} = $data_conf{$id}{capacity_total};
    }
  }
  #print Dumper \%performance_data;
  #print Dumper \%data_conf;

}


sub set_data_node{
  my $timestamp = shift;
  my $section = "node";
  my $file = "$debug_data_performance/node_stat.txt";
  my %metrics;
  $metrics{1} = "id";
  $metrics{2} = "cpu_busy";
  my @data_perf = get_data_perf(\%metrics,$file,$section);
  my $cpu_core = 0;
  foreach my $element (@data_perf){
    if (defined $element->{id} && $element->{id} =~ m/ CPU /){
      $cpu_core = 1;
      last;
    }
  }
  foreach my $element (@data_perf){
    my $id = $element->{id};
    if ($cpu_core && $id !~ m/ CPU /){next;}
    if (!defined $id){next;}
    my $uid = Xormon::create_hash_key($st_serial.$section.$id);
    delete $element->{id};
    $performance_data{$st_type}{$section}{$uid}{$timestamp} = $element;

    ### configuration
    $configuration_data{$uid}{label} = $element->{label};
    $configuration_data{$uid}{TYPE} = $section;
  }
  #print Dumper \%performance_data;

}

sub set_data_port_conf{
  my @sections = ("fcport","iscsiport", "fcoeport", "sasport");
  foreach my $section (@sections){
    my %data_conf = get_data_config($section);
    #print Dumper \%data_conf;
    foreach my $id (keys %data_conf){
      my $uid = Xormon::create_hash_key($st_serial.$section.$id);
      $configuration_data{$uid} = $data_conf{$id};
      $configuration_data{$uid}{TYPE} = $section;
      if ($data_conf{$id}{wwn}){
        $configuration_data{$uid}{wwn} = $data_conf{$id}{wwn};
      }
    }
  }
}

sub set_data_port{
  my $timestamp = shift;
  my @sections = ("fcport", "iscsiport", "fcoeport", "sasport");
  my %metrics;
  $metrics{1} = "id";
  my $file = "$debug_data_performance/port_stat.txt";
  my @data_perf = get_data_perf(\%metrics,$file,"port");
  foreach my $section (@sections){
    my %conf_data = get_data_config($section);
    foreach my $element (@data_perf){
      my $id = $element->{id};
      if (!defined $id){next;}
      my $uid = Xormon::create_hash_key($st_serial.$section.$id);
      if (defined $conf_data{$id}){
        delete $element->{id};
        $performance_data{$st_type}{$section}{$uid}{$timestamp} = $element;
        $performance_data{$st_type}{$section}{$uid}{$timestamp}{"io_rate"} = get_metrics_sum("read_io","write_io","io_rate",$performance_data{$st_type}{$section}{$uid}{$timestamp});
        $performance_data{$st_type}{$section}{$uid}{$timestamp}{"data_rate"} = get_metrics_sum("read","write","data_rate",$performance_data{$st_type}{$section}{$uid}{$timestamp});
      }
    }
    #print Dumper \$performance_data{$st_type}{$section};
  }
}

sub set_data_host{
  my $timestamp = shift;
  my $section = "host";
  my @metrics_sum = ("io_rate", "read_io", "write_io", "data_rate", "read", "write", "resp_t", "resp_t_r", "resp_t_w", "r_cache_hit", "w_cache_hit");
  my %host_data = get_data_host_mapping();
  my %volume_data = get_data_config("volume");
  foreach my $host (keys %host_data){
    my @uids_sum = ();
    if (!defined $host_data{$host}{volumes}){next;}
    my $uid = Xormon::create_hash_key($st_serial.$section.$host);
    foreach my $volume (@{$host_data{$host}{volumes}}){
      if (defined $volume_data{$volume}{uid}){
        my $uid_volume = $volume_data{$volume}{uid};
        if (defined $performance_data{$st_type}{"volume"}{$uid_volume}){
          push(@uids_sum,$uid_volume);
        }
        sum_metrics(\@uids_sum,\@metrics_sum,$uid,"volume",$section);
      }
    }
  }
  #print Dumper \$performance_data{$st_type}{$section};
}

sub set_data_host_conf{
  my $section = "host";
  my %host_data = get_data_host_mapping();
  my %volume_data = get_data_config("volume");
  foreach my $host (keys %host_data){
    my $uid = Xormon::create_hash_key($st_serial.$section.$host);
    $configuration_data{$uid}{TYPE} = $section;
    if (defined $host_data{$host}{label}){
      $configuration_data{$uid}{label} = $host_data{$host}{label};
    }
    if (!defined $host_data{$host}{volumes}){next;}
    foreach my $volume (@{$host_data{$host}{volumes}}){
      if (defined $volume_data{$volume}{uid}){
        my $uid_volume = $volume_data{$volume}{uid};
        if (defined $performance_data{$st_type}{"volume"}{$uid_volume}){
          push(@{$configuration_data{$uid}{children}},$uid_volume);
        }
      }
    }
  }
  #print Dumper \%configuration_data;
}

sub get_data_host_mapping{
  my $section = "host";
  my %metrics_conf;
  my %data;
  $metrics_conf{name} = "label";
  #my %hs_group = get_data_conf("$debug_data_performance/host.txt","BASIC",\%metrics_conf,"hosts",$section);
  #print Dumper \%hs_group;
  my %volumes = get_data_conf("$debug_data/volume_mapping.txt","BASIC",\%metrics_conf,"luns",$section);
  my %hosts = get_data_conf("$debug_data/host_affinity.txt","TXT",\%metrics_conf,"LUN Group",$section);
  #print Dumper \%volumes;
  my %hosts_luns;
  my %luns_volumes;
  foreach my $host (keys %hosts){
    if (defined $hosts{$host}{label}){
      $data{$host}{label} = $hosts{$host}{label};
    }
    #print Dumper \$hosts{$host};
    if (!defined $hosts{$host}{luns}){next;}
    foreach my $lun (@{$hosts{$host}{luns}}){
      $hosts_luns{$host}{$lun->{id}} = 1;
    }
  }
  foreach my $volume (keys %volumes){
    if (!defined $volumes{$volume}{luns}){next;}
    foreach my $lun (@{$volumes{$volume}{luns}}){
      $luns_volumes{$lun->{id}}{$volume} = 1;
    }
  }
  foreach my $host (keys %hosts_luns){
    foreach my $lun (keys %{$hosts_luns{$host}}){
      if (defined $luns_volumes{$lun}){
        foreach my $volume (keys %{$luns_volumes{$lun}}){
          if (!defined $data{$host}{volumes}){
            push(@{$data{$host}{volumes}},$volume);
            next;
          }
          if (!grep { $_ eq $volume } @{$data{$host}{volumes}}) {
            push(@{$data{$host}{volumes}},$volume);
          }
        }
      }
    }
  }

  return %data;
}

sub get_uid_volume{
  my $file = shift;
  my $data_input_tmp = shift;
  my %data_input = %{$data_input_tmp};
  my @data = get_array_data($file);
  my $active = 0;
  foreach my $line (@data) {
    chomp $line;
    $line = remove_whitespace($line);
    if ( $line eq "" || $line =~ m/^CLI>/ ) { next; }
    if ( $line =~ m/\<Mapping/ ) {
      $active = 0;
      next;
    }
    if ( $line =~ m/Volume/ && $line =~ m/UID/ ) {
      $active++;
      next;
    }
    if ( $active == 1 && $line =~ m/No\./ && $line =~ m/Name/ ) {
      $active++;
      next;
    }
    if ( $active == 2 ) {
      my ( $no, $name, undef, $uid ) = split( " ", $line );
      if ( defined $no && $no ne "" && defined $uid && $uid ne "" ) {
        $no  = remove_whitespace($no);
        $uid = remove_whitespace($uid);
        if ( defined $data_input{$no} ) {
          $data_input{$no}{uid} = $uid;
        }
      }
    }
  }
  return %data_input;
}

sub basename {
  my $full = shift;
  my $out  = "";

  # basename without direct function
  my @base = split( /\//, $full );
  foreach my $m (@base) {
    $out = $m;
  }

  return $out;
}

sub get_data_conf{
  my $file = shift;
  my $type = shift;
  my $metrics_tmp = shift;
  my $key_word = shift;
  my $section = shift;
  my %metrics = %{$metrics_tmp};
  my %data_out;
  my @data = ();
  if (-f $file){
    @data = get_array_data($file);
  }
  else{
    my $filename = basename($file);
    @data = get_array_data("$debug_data_performance/$filename");
  }
  if (!@data){return %data_out;}
  if ($type eq "CSV"){
    my $header_line = "";
    foreach my $line (@data){
      chomp $line;
      $line = remove_whitespace($line);
      if ( $line eq "" || $line =~ m/^CLI>/ || $line =~ m/^---/) { next; }
      if ($line =~ m/^\[Volume No|^\[Location/ || ($section eq "raid_group" && $line =~ m/^\[RAID Group/)){
        $header_line = $line;
        next;
      }
      if ($header_line ne ""){
        my $data = Xormon::parse_CSV_line_by_header(",",$header_line,$line);
        if (defined $data->{$key_word}){
          foreach my $metric (keys %metrics){
            if (defined $data->{$metric} && $data->{$metric} ne ""){
              if ($section eq "drive" ){
                my $key = $data->{$key_word};
                if ($metrics{$metric} eq "capacity_total" && $data->{$metric} =~ /^(\d+(?:\.\d+)?)([A-Za-z]+)$/) {
                  $data->{$metric} = convert_capacity( $2, "B", $1 );
                }
                $data_out{$key}{$metrics{$metric}} = $data->{$metric};
                if (!defined $data_out{$key}{label}){
                  $data_out{$key}{label} = $key;
                }
                next;
              }
              if (($section eq "volume" || $section eq "raid_group") && $metrics{$metric} =~ m/^capacity/ && Xormon::isdigit($data->{$metric})){
                $data->{$metric} *= (1024 * 1024);
              }
              $data_out{$data->{$key_word}}{$metrics{$metric}} = $data->{$metric};
            }
          }
        }
      }
    }
  }
  if ($type eq "TXT"){
    my $name_property = "";
    my $name_property2 = "";
    my $active = 0;
    my %hash_position;
    my %data_in;
    foreach my $line (@data){
      chomp $line;
      #$line = remove_whitespace($line);
      if ( $line eq "" || $line =~ m/^CLI>/ ) { next; }
      if ($section eq "host"){
        if ($line =~ m/---|Host Affinity|LUN Overlap|Group No./){next;}
        my ($host_id, $host_name, $lun_id, $lun_name) = split(" ",$line);
        if (defined $host_id && defined $host_name && defined $lun_id && defined $lun_name){
          $data_out{$host_id}{id} = $host_id;
          $data_out{$host_id}{label} = $host_name;
          my %lun;
          $lun{id} = $lun_id;
          $lun{label} = $lun_name;
          push(@{$data_out{$host_id}{luns}},\%lun);
        }
      }
      if ( ($section eq "volume" && $line =~ m/No\./ && $line =~ m/Name/) || ($section eq "pool" && $line =~ m/^No./) ) {
        $name_property = $line;
        $active++;
        next;
      }
      if ($section eq "drive" && $line =~ m/^$key_word/){
        $name_property = $line;
        $active++;
        next;
      }
      if ( ($line =~ m/Status/ && $line =~ m/Volume/) || ($section eq "pool" && $line =~ m/Flexible Tier Pool|^Thin Pro/) ) {
        $name_property2 = $line;
      }
      if ( $line =~ m/^---/ && $active == 1 ) {
        %hash_position = get_hash_position($line,$name_property);
        $active++;
      }
      if ($section eq "drive" && $active == 1 ){
        %hash_position = get_hash_position2($name_property);
        $active++;
        #print Dumper \%hash_position;
      }
      if (keys %hash_position && $active == 2){
        %data_in = get_data_by_position(\%hash_position,$name_property,$section,$name_property2,$line,\%metrics);
        if (!defined $data_in{id}){next;}
        foreach my $key (keys %data_in){
          $data_out{$data_in{id}}{$key} = $data_in{$key};
          if ($key =~ m/capacity/ && $data_in{$key} =~ /^(\d+(?:\.\d+)?)(\s?[A-Za-z]+)$/){
            my $number = $1;
            my $unit = $2;
            $unit =~ s/\s//g;
            $data_out{$data_in{id}}{$key} = convert_capacity( $unit, "B", $number );
          }
        }
      }
    }
  }
  if ($type eq "BASIC"){
    my $active = 0;
    my $host_group_id = ""; ## as volume
    my $alert_section = "";
    my $port_index = -1;
    my $port_wwn_index = -1;
    my %port_wwn_map;
    foreach my $line (@data){
      chomp $line;
      $line = remove_whitespace($line);
      #if ($section eq "host" && $line =~ m/$key_word/){
      #  $active = 0;
      #}
      if ($line eq ""){
        $host_group_id = "";
        $active = 0;
      }
      if ( $line eq "" || $line =~ m/^CLI>|^$key_word/ ) { next; }
      if ( ($line =~ m/No\./ && $line =~ m/Name/ ) || ($section eq "alert" && $line =~ m/Controller Module Status|Power Supply Unit Status|Disk Status|Location/)) {
        $alert_section = $line;
        $active++;
        next;
      }
      if ($section eq "summary_status" && $line =~ m/Summary Status/){
        $active++;
      }
      if ($section eq "performance" && $line =~ m/^Status/){
        $active++;
      }
      if (($section =~ /fcport|fcoeport|sasport/ && $line =~ m/^Port |^WWPN/ && $line !~ m/^Port Mode/) || $section eq "device"){
        $line =~ s/ {2,}/  /g;
        $active++;
      }
      if ($section eq "iscsiport" && $line =~ m/^(CM#\d+\s+CA#\d+\s+Port#\d+)/){
        $active++;
      }
      if ($active){
        my @data = split(" ",$line);
        if ($section eq "performance"){
          $line =~ s/[\[\]]//g;
          my ($key, $value) = split (" ",$line);
          $key = remove_whitespace($key);
          $value = remove_whitespace($value);
          $data_out{$key} = $value;
        }
        if ($section eq "summary_status"){
          $line =~ s/Summary Status//g;
          $line = remove_whitespace($line);
          $line =~ s/[\[\]]//g;
          $data_out{status} = $line;
        }
        if ($section eq "alert" && $alert_section ne ""){
          $alert_section =~ s/Status.*//g;
          $alert_section = remove_whitespace($alert_section);
          if ($alert_section eq "Location"){
            $alert_section = "Controller Enclosure";
          }
          my @data_line = split("  ",$line);
          my $name       = "";
          my $status     = "";
          my $error_code = "";
          foreach my $element (@data_line) {
            $element = remove_whitespace($element);
            if ( !defined $element || $element eq "" ) { next; }
            if ( $element eq "]" ) {
              if ( defined $name && $name ne "" && defined $status && $status ne "" ) {
                $status =~ s/\[//g;
                $status =~ s/\]//g;
                $status =~ s/\///g;
                $status = remove_whitespace($status);
                $error_code =~ s/\[//g;
                $error_code =~ s/\]//g;
                $error_code =~ s/\///g;
                $error_code = remove_whitespace($error_code);
                if ( defined $status && $status ne "" ) {
                  $data_out{$name}{status} = $status;
                  $data_out{$name}{component} = $alert_section;
                  if ( defined $error_code && $error_code ne "" ) {
                    $data_out{$name}{error_code} = $error_code;
                  }
                }
              }
              $name       = "";
              $status     = "";
              $error_code = "";
              next;
            }
            if ( $name eq "" ) {
              $name = $element;
              next;
            }
            if ( $status eq "" ) {
              $status = $element;
              next;
            }
            if ( $error_code eq "" && $alert_section !~ m/Disk/ ) {
              $error_code = $element;
              next;
            }
          }
          if ( defined $name && $name ne "" && defined $status && $status ne "" ) {
            $status =~ s/\[//g;
            $status =~ s/\]//g;
            $status =~ s/\///g;
            $status = remove_whitespace($status);
            $error_code =~ s/\[//g;
            $error_code =~ s/\]//g;
            $error_code =~ s/\///g;
            $error_code = remove_whitespace($error_code);

            if ( defined $status && $status ne "" ) {
              $data_out{$name}{component} = $alert_section;
              $data_out{$name}{status} = $status;
              if ( defined $error_code && $error_code ne "" ) {
                $data_out{$name}{error_code} = $error_code;
              }
            }
          }
        }
        if ($section eq "volume"){
          if (Xormon::isdigit($data[0])){
            $data_out{$data[0]}{id} = $data[0];
            if (Xormon::isdigit($data[8])){
              $data_out{$data[0]}{capacity_total} = $data[8] * 1024 * 1024;
            }
            if (Xormon::isdigit($data[6]) && defined $data[7]){
              $data_out{$data[0]}{parent_id} = $data[6];
              $data_out{$data[0]}{parent_name} = $data[7];
            }
          }
        }
        if ($section eq "raid_group"){
          if (Xormon::isdigit($data[0])){
            $data_out{$data[0]}{id} = $data[0];
            if (Xormon::isdigit($data[5])){
              $data_out{$data[0]}{capacity_total} = $data[5] * 1024 * 1024;
            }
            if (Xormon::isdigit($data[6])){
              $data_out{$data[0]}{capacity_free} = $data[6] * 1024 * 1024;
            }
            if (defined $data[1] && $data[1] ne ""){
              $data_out{$data[0]}{label} = $data[1];
            }
          }
        }
        if ($section eq "host"){
          if (Xormon::isdigit($data[0])){
            if ($host_group_id eq ""){
              $host_group_id = $data[0];
              $data_out{$data[0]}{id} = $data[0];
              if (defined $data[1] && $data[1] ne ""){
                $data_out{$data[0]}{label} = $data[1];
              }
            }
            else{
              if (defined $data_out{$host_group_id} && Xormon::isdigit($data[1])){
                my %host;
                $host{id} = $data[1];
                if (defined $data[2] && $data[2] ne ""){
                  $host{label} = $data[2];
                }
                push(@{$data_out{$host_group_id}{$key_word}},\%host);
              }
            }
          }
        }
        if ($section =~ m/device/){
          my ($key, $value) = split("  ",$line);
          if (defined $key && defined $value){
            $data_out{$key} = $value;
          }
        }
        if ($section =~ /fcport|fcoeport|sasport/){
          @data = split("  ",$line);
          #print Dumper \@data;
          foreach my $port (@data){
            if ($port =~ m/(CM#\d+\s+CA#\d+\s+Port#\d+)/){
              my $id = $port;
              $data_out{$id}{label} = $port;
              $data_out{$id}{id} = $id;
              $port_index++;
              $data_out{$id}{"index"} = $port_index;
              $port_wwn_map{$port_index} = $id;
            }
            if ($port =~ m/^500/){
              $port_wwn_index++;
              if (defined $port_wwn_map{$port_wwn_index} && defined $data_out{$port_wwn_map{$port_wwn_index}}){
                $data_out{$port_wwn_map{$port_wwn_index}}{wwn} = $port;
              }
            }
          }
          $active = 0;
        }
        if ($section eq "iscsiport"){
          my $id = $line;
          $data_out{$id}{label} = $line;
          $data_out{$id}{id} = $id;
          $active = 0;
        }
      }
    }
  }
  if ($section eq "pool"){
    foreach my $pool (keys %data_out){
      my $virtual = $data_out{$pool}{"virtual_capacity_total%"};
      my $total = $data_out{$pool}{capacity_total};
      if (Xormon::isdigit($virtual) && Xormon::isdigit($total) && !Xormon::isdigit($data_out{$pool}{"virtual_capacity_total"})){
        $data_out{$pool}{"virtual_capacity_total"} = round(( $virtual / 100 ) * $total,0);
        delete $data_out{$pool}{"virtual_capacity_total%"};
      }
    }
  }
  return %data_out;
}

sub get_data_by_position{
  my $data_tmp = shift;
  my $name_property = shift;
  my $section = shift;
  my $name_property2 = shift;
  my $line = shift;
  my $metrics_tmp = shift;
  my %hash_position = %{$data_tmp};
  my %metrics = %{$metrics_tmp};
  my %data_out;
  #print Dumper \%hash_position;

  foreach my $index ( sort { $a <=> $b } keys %hash_position ) {
    my $start = $hash_position{$index}{START};
    my $end   = $hash_position{$index}{END};
    if ( !Xormon::isdigit($start) || !Xormon::isdigit($end) ) { next; }
    my $length = ( $end - $start );
    $length++;
    my $name = substr( $name_property, $start, $length );
    $name = remove_whitespace($name);
    if ( (!defined $name || $name eq "") && $section ne "volume" ) {
      next;
    }
    if ($section eq "pool" && $name_property2 ne "" && ($name eq "Capacity" || $name eq "Provisioned" || $name eq "Rate(%)")){
      my $name2 = substr( $name_property2, $start, $length );
      $name2 = remove_whitespace($name2);
      if (defined $name2 && $name2 ne ""){
        $name = "$name2 $name";
      }
    }
    if ($section eq "volume" && $name_property2 ne ""){
      if (defined $name && $name =~ m/No.|Name/){
        my $name2 = substr( $name_property2, $start, $length );
        $name2 = remove_whitespace($name2);
        if (defined $name2 && $name2 ne ""){
          if ($name2 =~ m/^RG /){
            $name = "parent_id";
          }
          if ($name2 =~ m/^TPP or FTRP/){
            $name = "parent_name";
          }
        }
      }
      if ( $name_property2 ne "" && $index == 12 ) {
        my $name2 = substr( $name_property2, $start, $length );
        $name2 = remove_whitespace($name2);
        if ( defined $name2 && $name2 eq "Size(MB)" && !Xormon::isdigit($data_out{capacity_total}) ) {
          $data_out{capacity_total} = remove_whitespace(substr( $line, $start, $length )) * (1024 * 1024);
        }
      }
      if ( $name_property2 ne "" && $index == 11 ) {
        my $name2 = substr( $name_property2, $start, $length );
        $name2 = remove_whitespace($name2);
        if ( defined $name2 && $name2 eq "Size(MB)" && !Xormon::isdigit($data_out{capacity_total}) && Xormon::isdigit(remove_whitespace(substr( $line, $start, $length )))) {
          $data_out{capacity_total} = remove_whitespace(substr( $line, $start, $length )) * (1024 * 1024);
        }
      }
      if ( $name_property2 ne "" && $index == 10 ) {
        my $name2 = substr( $name_property2, $start, $length );
        $name2 = remove_whitespace($name2);
        if ( defined $name2 && $name2 eq "Size(MB)" && !Xormon::isdigit($data_out{capacity_total}) && Xormon::isdigit(remove_whitespace(substr( $line, $start, $length ) ) )) {
          $data_out{capacity_total} = remove_whitespace(substr( $line, $start, $length )) * (1024 * 1024);
        }
      }
    }
    if ($section eq "drive"){
      if (defined $metrics{$name} && $metrics{$name} eq "capacity_total" && remove_whitespace(substr( $line, $start, $length )) =~ /^(\d+(?:\.\d+)?)([A-Za-z]+)$/) {
        $data_out{$metrics{$name}} = convert_capacity( $2, "B", $1 );
      }
    }
    if ( defined $name && defined $metrics{$name} ) {
      my $value = remove_whitespace(substr( $line, $start, $length ));
      if ($section eq "drive"){
        if ($metrics{$name} eq "id"){
          $data_out{label} = $value;
        }
      }
      if ($value !~ m/^-/ && !defined $data_out{$metrics{$name}}){
        $data_out{$metrics{$name}} = $value;
      }
    }
  }
  return %data_out;
}

sub get_hash_position{
  my $line = shift;
  my $name_property = shift;
  my @chars        = split( "", $line );
  my $index        = -1;
  my $num_property = 1;
  my %hash_position;
  foreach my $char (@chars) {
    $index++;
    if ( $char eq " " && defined $hash_position{$num_property}{START} ) {
      $hash_position{$num_property}{END} = $index - 1;
      $num_property++;
      next;
    }
    if ( $char eq "-" && !defined $hash_position{$num_property}{START} ) {
      $hash_position{$num_property}{START} = $index;
    }
  }
  return %hash_position;
}

sub get_hash_position2{
  my $property = shift;
  my @data_line     = split( "",  $property );
  my @data_property = split( " ", $property );
  my $index         = -1;
  my $num_property  = 0;
  my %hash_position;
  foreach my $char (@data_line) {
    $index++;
    if ( $char eq " " && defined $hash_position{$num_property}{START} ) {
      $hash_position{$num_property}{END} = $index - 1;
      $num_property++;
      next;
    }
    if ( $char ne " " && !defined $hash_position{$num_property}{START} && $index != 0 && defined $hash_position{ $num_property - 1 }{END} ) {
      $hash_position{ $num_property - 1 }{END} = $index - 1;
    }
    if ( $char ne " " && !defined $hash_position{$num_property}{START} ) {
      $hash_position{$num_property}{START} = $index;
      if ( defined $data_property[$num_property] ) {
        $hash_position{$num_property}{NAME} = $data_property[$num_property];
      }
    }
  }
  return %hash_position;
}

sub get_data_perf{
  my $metrics_tmp = shift;
  my $file = shift;
  my $section = shift;
  my %metrics = %{$metrics_tmp};
  my @data = get_array_data($file);
  my $active = 0;
  my @data_out;
  foreach my $line (@data){
    chomp $line;
    $line = remove_whitespace($line);
    if ( $line eq "" || $line =~ m/^CLI>/ || $line =~ m/^---/) { next; }
    if ( $line =~ m/No\.|Location/) {
      $active++;
      next;
    }
    if ($active == 1 && $section eq "node" && $line =~ m/(CM#\d+(?: CPU Core\d+)?)\s+(\d+)\s*.*$/){
      my %data;
      my $id = $1;
      my $value = $2;
      $data{label} = $id;
      $data{id} = $id;
      $data{cpu_busy} = $value;
      push(@data_out,\%data);
      next;
    }
    if ($section =~ m/port$/ && $line =~ /(CM#\d+\s+CA#\d+\s+Port#\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+)/){
      my %data;
      my $id = $1;
      my $read_io = $2;
      my $write_io = $3;
      my $read = $4;
      my $write = $5;
      $data{id} = $id;
      $data{read_io} = $read_io;
      $data{write_io} = $write_io;
      $data{read} = $read * 1000000;
      $data{write} = $write * 1000000;
      push(@data_out,\%data);
      next;
    }
    if ( $active == 1 && $section =~ m/volume|drive/) {
      my @datas = split (" ",$line);
      my $index = 0;
      my %data;
      foreach my $element (@datas){
        $index++;
        $element = remove_whitespace($element);
        if (defined $metrics{$index}){
          $data{$metrics{$index}} = $element;
          if (Xormon::isdigit($element)){
            if ($metrics{$index} =~ m/^read$|^write$/){
              $data{$metrics{$index}} = $element * 1000 * 1000;
            }
          }
        }
      }
      push(@data_out,\%data);
    }
  }
  return @data_out;
}

sub get_configurace_data{
  my $version = shift;
  my $cmd = "";
  my $file = "";
  #if ($version == 1){
    $cmd  = "show volumes -csv -detail";
    $file = "$debug_data/volume.csv";
    cmd_to_file( $cmd, $file, $timeout_config );

    $cmd  = "show volumes -mode detail";
    $file = "$debug_data/volume.txt";
    cmd_to_file( $cmd, $file, $timeout_config );

    $cmd  = "show disks -csv";
    $file = "$debug_data/disk.csv";
    cmd_to_file( $cmd, $file, $timeout_config );

    $cmd  = "show raid-groups -csv";
    $file = "$debug_data/rg.csv";
    cmd_to_file( $cmd, $file, $timeout_config );
  #}
  #else{
    $cmd  = "show volumes";
    $file = "$debug_data/volume_basic.txt";
    cmd_to_file( $cmd, $file, $timeout_config );

    $cmd  = "show volume-mapping";
    $file = "$debug_data/volume_mapping.txt";
    cmd_to_file( $cmd, $file, $timeout_config );

    $cmd  = "show disks";
    $file = "$debug_data/disk.txt";
    cmd_to_file( $cmd, $file, $timeout_config );

    $cmd  = "show raid-groups";
    $file = "$debug_data/rg.txt";
    cmd_to_file( $cmd, $file, $timeout_config );
  #}

  $cmd  = "show thin-pro-pools";
  $file = "$debug_data/pool.txt";
  cmd_to_file( $cmd, $file, $timeout_config );

  $cmd = "show flexible-tier-pools";
  $file = "$debug_data/tier_pool.txt";
  cmd_to_file( $cmd, $file, $timeout_config );

  $cmd  = "show host-groups -all";
  $file = "$debug_data/host.txt";
  cmd_to_file( $cmd, $file, $timeout_config );

  $cmd  = "show host-affinity";
  $file = "$debug_data/host_affinity.txt";
  cmd_to_file( $cmd, $file, $timeout_config );

  $cmd  = "show fc-parameters";
  $file = "$debug_data/fc_port.txt";
  cmd_to_file( $cmd, $file, $timeout_config );

  $cmd  = "show iscsi-parameters";
  $file = "$debug_data/iscsi_port.txt";
  cmd_to_file( $cmd, $file, $timeout_config );

  $cmd  = "show fcoe-parameters";
  $file = "$debug_data/fcoe_port.txt";
  cmd_to_file( $cmd, $file, $timeout_config );

  $cmd  = "show sas-parameters";
  $file = "$debug_data/sas_port.txt";
  cmd_to_file( $cmd, $file, $timeout_config );

  $cmd = "show enclosure-status";
  $file = "$debug_data/configuration.txt";
  cmd_to_file( $cmd, $file, $timeout_config );

  $cmd = "show enclosure-status -type all";
  $file = "$debug_data/enclosure_status.txt";
  cmd_to_file( $cmd, $file, $timeout_config );

  $cmd = "show status";
  $file = "$debug_data/summary_status.txt";
  cmd_to_file( $cmd, $file, $timeout_config );

}

sub get_performance_data{
  my $version = shift;

  my $cmd  = "show date";
  my $file = "$debug_data_performance/date.txt";
  cmd_to_file( $cmd, $file, $timeout_config );

  $cmd  = "show performance -type host-io";
  $file = "$debug_data_performance/volume_stat.txt";
  cmd_to_file( $cmd, $file, $timeout_perf );

  $cmd  = "show performance -type disks";
  $file = "$debug_data_performance/disk_stat.txt";
  cmd_to_file( $cmd, $file, $timeout_perf );

  $cmd = "show performance -type cm";
  $file = "$debug_data_performance/node_stat.txt";
  cmd_to_file( $cmd, $file, $timeout_perf );

  $cmd = "show performance -type port";
  $file = "$debug_data_performance/port_stat.txt";
  cmd_to_file( $cmd, $file, $timeout_perf );

  #if ($version == 1){
    if (!-f "$debug_data/volume.csv"){
      $cmd  = "show volumes -csv -detail";
      $file = "$debug_data_performance/volume.csv";
      cmd_to_file( $cmd, $file, $timeout_config );
    }
    if (!-f "$debug_data/volume.txt"){
      $cmd  = "show volumes -mode detail";
      $file = "$debug_data_performance/volume.txt";
      cmd_to_file( $cmd, $file, $timeout_config );
    }
    if (!-f "$debug_data/disk.csv"){
      $cmd  = "show disks -csv";
      $file = "$debug_data_performance/disk.csv";
      cmd_to_file( $cmd, $file, $timeout_config );
    }

    if (!-f "$debug_data/rg.csv"){
      $cmd  = "show raid-groups -csv";
      $file = "$debug_data_performance/rg.csv";
      cmd_to_file( $cmd, $file, $timeout_config );
    }
  #}
  #else{
    if (!-f "$debug_data/volume_basic.txt"){
      $cmd  = "show volumes";
      $file = "$debug_data_performance/volume_basic.txt";
      cmd_to_file( $cmd, $file, $timeout_config );
    }
    if (!-f "$debug_data/volume_mapping.txt"){
      $cmd  = "show volume-mapping";
      $file = "$debug_data_performance/volume_mapping.txt";
      cmd_to_file( $cmd, $file, $timeout_config );
    }

    if (!-f "$debug_data/disk.txt"){
      $cmd  = "show disks";
      $file = "$debug_data_performance/disk.txt";
      cmd_to_file( $cmd, $file, $timeout_config );
    }

    if (!-f "$debug_data/rg.txt"){
      $cmd  = "show raid-groups";
      $file = "$debug_data_performance/rg.txt";
      cmd_to_file( $cmd, $file, $timeout_config );
    }

  #}

  if (!-f "$debug_data/pool.txt"){
    $cmd  = "show thin-pro-pools";
    $file = "$debug_data_performance/pool.txt";
    cmd_to_file( $cmd, $file, $timeout_config );
  }

  if (!-f "$debug_data/tier_pool.txt"){
    $cmd = "show flexible-tier-pools";
    $file = "$debug_data_performance/tier_pool.txt";
    cmd_to_file( $cmd, $file, $timeout_config );
  }

  if (!-f "$debug_data/host.txt"){
    $cmd  = "show host-groups -all";
    $file = "$debug_data_performance/host.txt";
    cmd_to_file( $cmd, $file, $timeout_config );
  }

  if (!-f "$debug_data/host_affinity"){
    $cmd  = "show host-affinity";
    $file = "$debug_data_performance/host_affinity.txt";
    cmd_to_file( $cmd, $file, $timeout_config );
  }
  if (!-f "$debug_data/fc_port.txt"){
    $cmd  = "show fc-parameters";
    $file = "$debug_data_performance/fc_port.txt";
    cmd_to_file( $cmd, $file, $timeout_config );
  }

  if (!-f "$debug_data/iscsi_port.txt"){
    $cmd  = "show iscsi-parameters";
    $file = "$debug_data_performance/iscsi_port.txt";
    cmd_to_file( $cmd, $file, $timeout_config );
  }

  if (!-f "$debug_data/fcoe_port.txt"){
    $cmd  = "show fcoe-parameters";
    $file = "$debug_data_performance/fcoe_port.txt";
    cmd_to_file( $cmd, $file, $timeout_config );
  }

  if (!-f "$debug_data/sas_port.txt"){
    $cmd  = "show sas-parameters";
    $file = "$debug_data_performance/sas_port.txt";
    cmd_to_file( $cmd, $file, $timeout_config );
  }

  if (!-f "$debug_data/configuration.txt"){
    $cmd = "show enclosure-status";
    $file = "$debug_data_performance/configuration.txt";
    cmd_to_file( $cmd, $file, $timeout_config );
  }

  if (!-f "$debug_data/enclosure_status.txt"){
    $cmd = "show enclosure-status -type all";
    $file = "$debug_data_performance/enclosure_status.txt";
    cmd_to_file( $cmd, $file, $timeout_config );
  }

  if (!-f "$debug_data/summary_status.txt"){
    $cmd = "show status";
    $file = "$debug_data_performance/summary_status.txt";
    cmd_to_file( $cmd, $file, $timeout_config );
  }

}

sub calculate_weighted_average{
  my $data_tmp = shift;
  my $numerator_metric1 = shift;
  my $denominator_metric1 = shift;
  my $numerator_metric2 = shift;
  my $denominator_metric2 = shift;

  if (!defined $data_tmp){
    return "";
  }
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

sub get_metrics_sum{
  my $item1 = shift;
  my $item2 = shift;
  my $item3 = shift;
  my $data_tmp = shift;
  my %data = %{$data_tmp};
  my $value1 = $data{$item1};
  my $value2 = $data{$item2};

  if (Xormon::isdigit($value2)){
    if (Xormon::isdigit($value1)){
      return ($value2 + $value1);
    }
    else{
      return $value2;
    }
  }
  elsif(Xormon::isdigit($value1)){
    return $value1;
  }
  return "";

}

sub convert_capacity {
  my $unit_input  = shift;
  my $unit_output = shift;
  my $value       = shift;
  $unit_input = uc($unit_input);

  if ( $unit_input eq $unit_output ) {
    return $value;
  }
  if ( $unit_input eq "MB" && $unit_output eq "B" ) {
    return round( $value * ( 1024 * 1024 ),0 );
  }
  if ( $unit_input eq "GB" && $unit_output eq "B" ) {
    return round( $value * ( 1024 * 1024 * 1024 ),0 );
  }
  if ( $unit_input eq "TB" && $unit_output eq "B" ) {
    return round( $value * (1024 * 1024 * 1024 * 1024),0 );
  }
  return "";
}

sub set_data_device_conf{
  my $section = "device";
  my %data_conf = get_data_config($section);
  my %metrics;
  $metrics{"Model Name"} = "model";
  $metrics{"Device Identification Number"} = "id";
  $metrics{"Storage System Name"} = "node_name";
  $metrics{"Serial Number"} = "serial";
  $metrics{"Firmware Version"} = "version";
  $metrics{"Controller Enclosure"} = "health_status";

  foreach my $key (keys %data_conf){
    if (defined $metrics{$key} ){
      $data_conf{$key} =~ s/[\[\]]//g;
      $configuration_data{$st_serial}{$metrics{$key}} = $data_conf{$key};
    }
  }
  $configuration_data{$st_serial}{ip_address} = $cfg->{'node1Host'};
  if (defined $cfg->{'node2Host'}){
    $configuration_data{$st_serial}{ip_address} .= "," . $cfg->{'node2Host'};
  }

}

sub set_data_device{
  my $timestamp = shift;
  my $section = "device";
  my $type = "volume";
  my @uids = ();
  my @metrics_sum = ("io_rate", "read_io", "write_io", "data_rate", "read", "write", "resp_t", "resp_t_r", "resp_t_w");

  foreach my $volume_uid (keys %{$performance_data{$st_type}{$type}}){
    push(@uids,$volume_uid);
  }
  sum_metrics(\@uids,\@metrics_sum,$st_serial,$type,$section);
  @uids = (); # for capacity
  $type = "pool";
  @metrics_sum = ("capacity_total", "capacity_used", "capacity_free", "virtual_capacity_total");
  if (keys %{$performance_data{$st_type}{$type}} > 0){
    foreach my $element (keys %{$performance_data{$st_type}{$type}}){
      push(@uids,$element);
    }
  }
  else{
    $type = "raid_group";
    if (keys %{$performance_data{$st_type}{$type}} > 0){
      foreach my $element (keys %{$performance_data{$st_type}{$type}}){
        push(@uids,$element);
      }
    }
  }
  sum_metrics(\@uids,\@metrics_sum,$st_serial,$type,$section);
  #print Dumper \$performance_data{$st_type}{$section};

}

sub sum_metrics{
  my $uids_tmp = shift;
  my $metrics_tmp = shift;
  my $uid_out = shift;
  my $type = shift;
  my $section = shift;
  my @items = @{$metrics_tmp};
  my @uids_sum = @{$uids_tmp};
  foreach my $uid (@uids_sum){
    foreach my $timestamp (keys %{$performance_data{$st_type}{$type}{$uid}}){
      foreach my $item (@items){
        my $value = $performance_data{$st_type}{$type}{$uid}{$timestamp}{$item};
        my $io_rate = $performance_data{$st_type}{$type}{$uid}{$timestamp}{io_rate};
        if ($item eq "resp_t_r" || $item eq "r_cache_hit"){
          if (Xormon::isdigit($performance_data{$st_type}{$type}{$uid}{$timestamp}{read_io})){
            $io_rate = $performance_data{$st_type}{$type}{$uid}{$timestamp}{read_io};
          }
          else{
            undef $io_rate;
          }
        }
        if ($item eq "resp_t_w" || $item eq "w_cache_hit"){
          if (Xormon::isdigit($performance_data{$st_type}{$type}{$uid}{$timestamp}{write_io})){
            $io_rate = $performance_data{$st_type}{$type}{$uid}{$timestamp}{write_io};
          }
          else{
            undef $io_rate;
          }
        }
        if (Xormon::isdigit($value)){
          if ($item =~ m/resp|cache_hit/){
            #print "$item $value $io_rate\n";
            if (defined $performance_data{$st_type}{$section} && defined $performance_data{$st_type}{$section}{$uid_out} && defined $performance_data{$st_type}{$section}{$uid_out}{$timestamp} && defined $performance_data{$st_type}{$section}{$uid_out}{$timestamp}{"numerator_$item"}){
              if (Xormon::isdigit($io_rate)){
                $performance_data{$st_type}{$section}{$uid_out}{$timestamp}{"numerator_$item"} = $performance_data{$st_type}{$section}{$uid_out}{$timestamp}{"numerator_$item"} + ($value * $io_rate);
                $performance_data{$st_type}{$section}{$uid_out}{$timestamp}{"denominator_$item"} = $performance_data{$st_type}{$section}{$uid_out}{$timestamp}{"denominator_$item"} + $io_rate;
              }
            }
            else{
              if (Xormon::isdigit($io_rate)){
                $performance_data{$st_type}{$section}{$uid_out}{$timestamp}{"numerator_$item"} = $value * $io_rate;
                $performance_data{$st_type}{$section}{$uid_out}{$timestamp}{"denominator_$item"} = $io_rate;
              }
            }
            next;
          }
          if (defined $performance_data{$st_type}{$section} && defined $performance_data{$st_type}{$section}{$uid_out} && defined $performance_data{$st_type}{$section}{$uid_out}{$timestamp} && defined $performance_data{$st_type}{$section}{$uid_out}{$timestamp}{$item}){
            $performance_data{$st_type}{$section}{$uid_out}{$timestamp}{$item} = $performance_data{$st_type}{$section}{$uid_out}{$timestamp}{$item} + $value;
          }
          else{
            $performance_data{$st_type}{$section}{$uid_out}{$timestamp}{$item} = $value;
          }
        }
      }
    }
  }
  @items = ("resp_t_r", "resp_t_w", "resp_t", "r_cache_hit", "w_cache_hit");
  foreach my $id (keys %{$performance_data{$st_type}{$section}}){
    foreach my $timestamp (keys %{$performance_data{$st_type}{$section}{$id}}){
      foreach my $item (@items){
        my $rounded = 3;
        if ($item =~ m/cache_hit/){
          $rounded = 1;
        }
        my $numerator = $performance_data{$st_type}{$section}{$id}{$timestamp}{"numerator_$item"};
        my $denominator = $performance_data{$st_type}{$section}{$id}{$timestamp}{"denominator_$item"};
        if (Xormon::isdigit($numerator) && Xormon::isdigit($denominator)){
          if ($denominator == 0){
            $performance_data{$st_type}{$section}{$id}{$timestamp}{$item} = 0;
          }
          else{
            $performance_data{$st_type}{$section}{$id}{$timestamp}{$item} = round($numerator / $denominator,$rounded);
          }
        }
        if (defined $performance_data{$st_type}{$section}{$id}{$timestamp}{"numerator_$item"}){
          delete $performance_data{$st_type}{$section}{$id}{$timestamp}{"numerator_$item"};
        }
        if (defined $performance_data{$st_type}{$section}{$id}{$timestamp}{"denominator_$item"}){
          delete $performance_data{$st_type}{$section}{$id}{$timestamp}{"denominator_$item"};
        }
      }
    }
  }
}

sub delete_empty_metrics{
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
      if (!keys %{$performance_data{$st_type}{$type}{$uid}}){
        delete $performance_data{$st_type}{$type}{$uid};
        ### poznamka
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

sub set_data_health_status{
  my $section = "alert";
  my $message_global = "";
  my $status_global = "ok";
  my %data_conf = get_data_config($section);
  my @metrics = ("status", "component", "error_code");
  foreach my $id (keys %data_conf){
    $data_conf{$id}{id} = $id;
    foreach my $metric (@metrics){
      if (!defined $data_conf{$id}{$metric}){$data_conf{$id}{$metric} = "";}
    }
    if ($data_conf{$id}{status} =~ m/Error/){
      $status_global = "error";
      $message_global = $data_conf{$id}{"error_code"};
    }
    #push(@health_status,$data_conf{$id});
  }
  my @sorted_keys = sort { $data_conf{$a}{component} cmp $data_conf{$b}{component} } keys %data_conf;
  foreach my $key (@sorted_keys){
    push(@health_status,$data_conf{$key});
  }
  %data_conf = get_data_config("summary_status");
  if (defined $data_conf{status} && $data_conf{status} =~ m/Error/){
    $message_global = "error";
    $status_global = "error";
  }

  my %vm_status = (
    "item_id" => $st_serial,
    "status" => $status_global,
    "data" => $message_global
  );
  #print "$st_serial | $status_global | $message_global\n";
  push(@health_status_global, \%vm_status);

}


1;
