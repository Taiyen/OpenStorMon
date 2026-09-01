package HNAS;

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
use XormonLogger;
use Xormon;
no warnings 'utf8';
my $logger;

my %data;
my $xormon;
my $cfg;
my $stats_found = 0;
my $data_directory = "$FindBin::Bin";
my $debug = 0;

my $storage_name = "";
my $active_minute = "";
my $debug_data = "";
my $debug_data_configuration = "";
my %performance_data;
my %configuration_data;
my $st_serial;
my @architecture = ();
my $service_data_out;
my $st_type = "hnas";
my $api_test_error;
my $service_data_in;
my $connection_test = 0;
my @health_status = ();
my @health_status_global = ();
my $api_host = "";
my $port = 8444;
my %performance_statistics;
my $enviroment = 1;
my $api_version = "";
my @nodes = ();
my %timestamps;
my @filesystems = ();
my $api_key = "";





sub collect {
  $xormon = shift;
  $cfg    = shift;

  #print Dumper \$cfg;

  #return "successful";


  unless ( exists $cfg->{'hostcfg_id'} )        { Xormon::error("Cannot continue, 'hostcfg_id' is not configured!") && return "error"; }
  $logger = XormonLogger->new( 'hnas', $cfg->{hostcfg_id}, $cfg->{hostalias} );
  unless ( exists $cfg->{'node1Host'} )         { $logger->error("Cannot continue, 'node1Host' is not configured!") && return "error"; }
  unless ( exists $cfg->{'isToken'} )         { $logger->error("Cannot continue, 'isToken' is not configured!") && return "error"; }
  if ($cfg->{"isToken"}){
    unless ( exists $cfg->{'apiToken'} )      { $logger->error("Cannot continue, 'apiToken' is not configured!") && return "error"; }
    $api_key = $cfg->{'apiToken'};
  }
  else{
    unless ( exists $cfg->{'apiUsername'}){$logger->error("Cannot continue, 'apiUsername' is not configured!") && return "error"; }
    unless ( exists $cfg->{'apiPassword'}){$logger->error("Cannot continue, apiPassword is not configured!") && return "error";}
  }
  if (!defined $cfg->{sampleRate}){
    $cfg->{sampleRate} = 5;
  }
  debug_print("starting script... " . localtime());
  my $act_timestamp     = time();
  $service_data_in = $xormon->getData();
  if ( exists $service_data_in->{last_conf_timestamp} ) {
    $service_data_out->{last_conf_timestamp} = $service_data_in->{last_conf_timestamp};
  }

  $storage_name = $cfg->{hostalias};
  $cfg->{'uuid'} = $cfg->{'hostcfg_id'};
  $st_serial = $cfg->{'uuid'};
  $api_host = $cfg->{'node1Host'};
  if (defined $service_data_in->{"api_host"} && (($service_data_in->{"api_host"} eq $cfg->{'node1Host'}) || (defined $cfg->{'node2Host'} && $cfg->{'node2Host'} eq $service_data_in->{"api_host"})) ){
    $api_host = $service_data_in->{"api_host"};
  }
  ##if (defined $service_data_in->{"api_version"} && $service_data_in->{"api_version"} ne ""){
  ##  $api_version = $service_data_in->{"api_version"};
  ##}
  if (defined $cfg->{HNAS_ENVIROMENT} && $cfg->{HNAS_ENVIROMENT} eq "development"){
    $enviroment = 0;
  }
  if (defined $cfg->{debug}){
    $debug = $cfg->{debug};
  }
  data_structure();
  #return "successful";
  ###
  ### check connection
  if (!check_connection()){
    $xormon->isConnected(0, "Connection failed!");
    $xormon->hasData(-1);
    $logger->info("Task for ".$cfg->{hostalias}." is done. Status: error");
    return "error";
  }
  $service_data_out->{"api_host"} = $api_host;
  debug_print("api version is $api_version");
  $xormon->isConnected(1);
  for (my $index=1;$index < 6;$index++){
    debug_print("set_data_node start " . localtime());
    set_data_node($index);
    debug_print("set_data_port_fc start " . localtime());
    set_data_port_fc($index);
    debug_print("set_data_port_eth start " . localtime());
    set_data_port_eth($index);
    debug_print("set_data_filesystem start " . localtime());
    set_data_filesystem($index);
    sleep 60;
  }
  debug_print("set_data_pool start " . localtime());
  set_data_pool();
  debug_print("set_data_virtual_server start " . localtime());
  set_data_virtual_server();
  debug_print("set_data_volume start " . localtime());
  set_data_volume();
  debug_print("set_data_drive start " . localtime());
  set_data_drive();
  debug_print("set_data_device start " . localtime());
  set_data_device();
  delete_empty_metrics();
  calculate_missing_metrics();
  #print Dumper \%performance_data;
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
  if (( ! exists $service_data_in->{last_conf_timestamp} ) || ( ! Xormon::isdigit($service_data_in->{last_conf_timestamp}) ) || ( $act_timestamp - $service_data_in->{last_conf_timestamp} > 3600 ) || ( !-f "$debug_data_configuration/config-$st_serial.out" )){
    `touch "$debug_data_configuration/config-$st_serial.out"`;
    debug_print("set_data_pool_conf start " . localtime());
    set_data_pool_conf();
    debug_print("set_data_drive_conf start " . localtime());
    set_data_drive_conf();
    debug_print("set_data_node_conf start " . localtime());
    set_data_node_conf();
    debug_print("set_data_filesystem_conf start " . localtime());
    set_data_filesystem_conf();
    debug_print("set_data_volume_conf start " . localtime());
    set_data_volume_conf();
    debug_print("set_data_virtual_server_conf start " . localtime());
    set_data_virtual_server_conf();
    debug_print("set_data_device_conf start " . localtime());
    set_data_device_conf();
    debug_print("set_data_health start " . localtime());
    set_data_health_status();
    my @types = ("pool", "volume", "node", "fcport", "drive", "fs", "ethport", "virtual_server","device");
    foreach my $uid (keys %configuration_data){
      my $active = 0;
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
    if ($status eq "successful" && $status_configuration eq "successful" && $status_health eq "successful"){
      my $save_data = $xormon->saveData(\%{ $service_data_out });
      my $status_save_data = get_status($save_data, "saveData");
    }
    debug_print("ending script.... " . localtime());
    $logger->info("Task for ".$cfg->{hostalias}." is done. Status: $status");
    return $status;
  }
  debug_print("ending script... " . localtime());
  $service_data_out->{"api_version"} = ""; ### one hour reset api_version
  my $save_data = $xormon->saveData(\%{ $service_data_out });
  my $status_save_data = get_status($save_data, "SaveData");
  $logger->info("Task for ".$cfg->{hostalias}." is done. Status: $status");
  return $status;
}



sub set_data_health_status{

  my $message_global = "";
  my $status_global = "ok";
  my %items;
  $items{eventId} = "event";
  $items{severity} = "severity";
  $items{text} = "description";
  $items{clusterNodeId} = "NodeId";
  $items{timeStamp} = "time";
  $items{category} = "category";

  foreach my $node (@nodes){
    my $data = cmd("storage/nodes/$node/events","GET",1,"events-$node");
    if ($data eq "" || !defined $data->{events} || ref($data->{events}) ne "ARRAY"){next;}
    foreach my $element (@{$data->{events}}){
      if (defined $element->{severity} && $element->{severity} eq "INFO"){next;}
      if (defined $element->{severity} && $element->{severity} eq "SEVERE"){
        $status_global = "error";
        if (defined $element->{text}){
          $message_global = $element->{text};
        }
      }
      if (defined $element->{severity} && $element->{severity} eq "WARNING" && $status_global ne "error"){
        $status_global = "warning";
        if (defined $element->{text}){
          $message_global = $element->{text};
        }
      }
      my %data_events;
      foreach my $item (keys %{$element}){
        if (defined $items{$item}){
          $data_events{$items{$item}} = $element->{$item};
        }
      }
      push(@health_status,\%data_events);
    }
  }
  my %severity_order = (
    'SEVERE'  => 1,
    'WARNING' => 2,
  );
  my @sorted = sort { $severity_order{ $a->{severity} } <=> $severity_order{ $b->{severity} } } @health_status;
  @health_status = @sorted;
  #print Dumper \@health_status;
  my %vm_status = (
    "item_id" => $st_serial,
    "status" => $status_global,
    "data" => $message_global
  );
  #print "$st_serial | $status_global | $message_global\n";
  push(@health_status_global, \%vm_status);
  return;


}

sub set_data_device_conf{
  my $api_test = shift;
  my $ip_address = "";
  my $data = cmd("storage/file-devices","GET",1,"cluster","",$api_test);
  if ($data eq ""){return;}
  $configuration_data{$st_serial}{model} = defined $data->{model} ? $data->{model} : "";
  $configuration_data{$st_serial}{node_name} = defined $data->{name} ? $data->{name} : "";
  $configuration_data{$st_serial}{version} = defined $data->{firmwareVersion} ? $data->{firmwareVersion} : "";
  $configuration_data{$st_serial}{serial} = defined $data->{clusterUUID} ? $data->{clusterUUID} : "";

  foreach my $uid (keys %configuration_data){
    if (defined $configuration_data{$uid}{ip_address}){
      if ($ip_address eq ""){
        $ip_address = $configuration_data{$uid}{ip_address};
      }
      else{
        if ($configuration_data{$uid}{ip_address} !~ m/$ip_address/){
          $ip_address .= "," . $configuration_data{$uid}{ip_address};
        }
      }
    }
  }
  $configuration_data{$st_serial}{ip_address} = $ip_address;
}


sub set_data_device{
  my $type = "node";
  my $section = "device";
  my @items = ("io_rate", "data_rate", "read_io", "write_io", "read", "write");
  foreach my $uid (keys %{$performance_data{$st_type}{$type}}){
    foreach my $timestamp (keys %{$performance_data{$st_type}{$type}{$uid}}){
      foreach my $item (@items){
        my $value = $performance_data{$st_type}{$type}{$uid}{$timestamp}{$item};
        if (Xormon::isdigit($value)){
          if (defined $performance_data{$st_type}{$section} && defined $performance_data{$st_type}{$section}{$st_serial} && defined $performance_data{$st_type}{$section}{$st_serial}{$timestamp} && defined $performance_data{$st_type}{$section}{$st_serial}{$timestamp}{$item}){
            $performance_data{$st_type}{$section}{$st_serial}{$timestamp}{$item} = $performance_data{$st_type}{$section}{$st_serial}{$timestamp}{$item} + $value;
          }
          else{
            $performance_data{$st_type}{$section}{$st_serial}{$timestamp}{$item} = $value;
          }
        }
      }
    }
  }
  $type = "pool";
  @items = ("capacity_total","capacity_used","capacity_free");
  foreach my $uid (keys %{$performance_data{$st_type}{$type}}){
    foreach my $timestamp (keys %{$performance_data{$st_type}{$type}{$uid}}){
      foreach my $item (@items){
        my $value = $performance_data{$st_type}{$type}{$uid}{$timestamp}{$item};
        if (Xormon::isdigit($value)){
          if (defined $performance_data{$st_type}{$section} && defined $performance_data{$st_type}{$section}{$st_serial} && defined $performance_data{$st_type}{$section}{$st_serial}{$timestamp} && defined $performance_data{$st_type}{$section}{$st_serial}{$timestamp}{$item}){
            $performance_data{$st_type}{$section}{$st_serial}{$timestamp}{$item} = $performance_data{$st_type}{$section}{$st_serial}{$timestamp}{$item} + $value;
          }
          else{
            $performance_data{$st_type}{$section}{$st_serial}{$timestamp}{$item} = $value;
          }
        }
      }
    }
  }
  #print Dumper \$performance_data{$st_type}{$section};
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

sub set_data_drive{
  my $section     = "drive";
  my $timestamp = time();
  my %convert_data;
  $convert_data{capacity} = "capacity_total";
  my $data = cmd("storage/system-drives","GET",1,"drives");
  if ($data eq "" || !defined $data->{systemDrives} || ref($data->{systemDrives}) ne "ARRAY"){return;}
  foreach my $drive (@{$data->{systemDrives}}){
    if (!defined $drive->{systemDriveId}){next;}
    my $uid = Xormon::create_hash_key($st_serial.$section.$drive->{systemDriveId});
    foreach my $metric (keys %convert_data){
      if (Xormon::isdigit($drive->{$metric})){
        $performance_data{$st_type}{$section}{$uid}{$timestamp}{$convert_data{$metric}} = $drive->{$metric};
      }
    }
  }
  #print Dumper \$performance_data{$st_type}{$section};
}

sub set_data_drive_conf{
  my $section     = "drive";
  my $data = cmd("storage/system-drives","GET",1,"drives");
  if ($data eq "" || !defined $data->{systemDrives} || ref($data->{systemDrives}) ne "ARRAY"){return;}
  #print Dumper \$data;
  foreach my $drive (@{$data->{systemDrives}}){
    my $id = defined $drive->{systemDriveId} ? $drive->{systemDriveId} : "";
    my $name = defined $drive->{label} ? $drive->{label} : "";
    if ($name eq "" || $id eq ""){next;}
    my $uid = Xormon::create_hash_key($st_serial.$section.$id);
    $configuration_data{$uid}{label} = $name;
    $configuration_data{$uid}{TYPE} = $section;
  }
  #print Dumper \$performance_data{$st_type}{$section};
}


sub set_data_filesystem_conf{
  my $section = "fs";
  my $data = cmd("storage/filesystems","GET",1,"filesystems");
  if ($data eq "" || !defined $data->{filesystems} || ref($data->{filesystems}) ne "ARRAY"){return;}
  foreach my $fs (@{$data->{filesystems}}){
    my $id = defined $fs->{filesystemId} ? $fs->{filesystemId} : "";
    my $name = defined $fs->{label} ? $fs->{label} : "";
    if ($name eq "" || $id eq ""){next;}
    my $pool_id = defined $fs->{storagePoolId} ? $fs->{storagePoolId} : "";
    my $uid = Xormon::create_hash_key($st_serial.$section.$id);
    $configuration_data{$uid}{label} = $name;
    $configuration_data{$uid}{TYPE} = $section;
    if ($pool_id ne ""){
      $configuration_data{$uid}{pool_id} = $pool_id;
    }
  }
  #print Dumper \%configuration_data;
}

sub set_data_node_conf{
  my $section = "node";
  my $data = cmd("storage/nodes","GET",1,"nodes");
  if (!defined $data || $data eq "" || !defined $data->{nodes} || ref($data->{nodes}) ne "ARRAY"){return;}
  foreach my $node (@{$data->{nodes}}){
    my $uid = defined $node->{UUID} ? $node->{UUID} : "";
    my $name = defined $node->{name} ? $node->{name} : "";
    if ($name eq "" || $uid eq ""){next;}
    $configuration_data{$uid}{label} = $name;
    $configuration_data{$uid}{TYPE} = $section;
    $configuration_data{$uid}{version} = defined $node->{firmwareVersion} ? $node->{firmwareVersion} : "";
    $configuration_data{$uid}{serial} = defined $node->{serial} ? $node->{serial} : "";
    $configuration_data{$uid}{node_name} = $name;
    if (defined $node->{ipAddresses} && ref $node->{ipAddresses} eq 'ARRAY') {
       $configuration_data{$uid}{ip_address} = join(',', @{ $node->{ipAddresses} });
    }
    elsif(defined $node->{ipAddresses} && ref($node->{ipAddresses} ne 'ARRAY')){
      $configuration_data{$uid}{ip_address} = $node->{ipAddresses};
    }
    else{
      $configuration_data{$uid}{ip_address} = $api_host;
    }
  }
  #print Dumper \%configuration_data;
}

sub set_data_virtual_server{
  my $section = "virtual_server";
  my $section_fs = "fs";
  my %servers;
  my $data = cmd("storage/virtual-servers","GET",1,"virtual_servers");
  if ($data eq "" || !defined $data->{virtualServers} || ref($data->{virtualServers}) ne "ARRAY"){return;}
  foreach my $server (@{$data->{virtualServers}}){
    my $uid = defined $server->{UUID} ? $server->{UUID} : "";
    my $id = defined $server->{virtualServerId} ? $server->{virtualServerId} : "";
    if ($uid eq "" || $id eq ""){next;}
    $servers{$id} = $uid;
  }
  my @metrics = ("read","write","data_rate","ops_rate");
  foreach my $uid (keys %{$performance_data{$st_type}{$section_fs}}){
    foreach my $timestamp (keys %{$performance_data{$st_type}{$section_fs}{$uid}}){
      foreach my $met (@metrics){
        if (Xormon::isdigit($performance_data{$st_type}{$section_fs}{$uid}{$timestamp}{$met}) && defined $performance_data{$st_type}{$section_fs}{$uid}{$timestamp}{"virtual_server_id"} && defined $servers{$performance_data{$st_type}{$section_fs}{$uid}{$timestamp}{"virtual_server_id"}}){
          my $virtual_server_uid = $servers{$performance_data{$st_type}{$section_fs}{$uid}{$timestamp}{"virtual_server_id"}};
          if (Xormon::isdigit($performance_data{$st_type}{$section}{$virtual_server_uid}{$timestamp}{$met})){
            $performance_data{$st_type}{$section}{$virtual_server_uid}{$timestamp}{$met} += $performance_data{$st_type}{$section_fs}{$uid}{$timestamp}{$met};
          }
          else{
            $performance_data{$st_type}{$section}{$virtual_server_uid}{$timestamp}{$met} = $performance_data{$st_type}{$section_fs}{$uid}{$timestamp}{$met};
          }
        }
      }
      delete $performance_data{$st_type}{$section_fs}{$uid}{$timestamp}{"virtual_server_id"};
    }
  }
  #print Dumper \$performance_data{$st_type}{$section};
}

sub set_data_virtual_server_conf{
  my $section = "virtual_server";
  my $data = cmd("storage/virtual-servers","GET",1,"virtual_servers");
  if ($data eq "" || !defined $data->{virtualServers} || ref($data->{virtualServers}) ne "ARRAY"){return;}
  foreach my $server (@{$data->{virtualServers}}){
    my $uid = defined $server->{UUID} ? $server->{UUID} : "";
    my $label = defined $server->{name} ? $server->{name} : "";
    if ($uid eq "" || $label eq ""){next;}
    $configuration_data{$uid}{label} = $label;
    $configuration_data{$uid}{TYPE} = $section;
  }
}



sub set_data_volume{
  my $section  = "volume";
  my $timestamp = time();
  my %convert_data;
  $convert_data{totalVolumeCapacity} = "capacity_total";
  $convert_data{usageVolumeCapacity} = "capacity_used";
  foreach my $fs (@filesystems){
    my $data = cmd("storage/filesystems/$fs/virtual-volumes","GET",1,"$fs-volumes");
    if ($data eq "" || !defined $data->{virtualVolumes} || ref($data->{virtualVolumes}) ne "ARRAY"){next;}
    foreach my $volume (@{$data->{virtualVolumes}}){
      if (!defined $volume->{virtualVolumeId}){next;}
      my $uid = Xormon::create_hash_key($st_serial.$section.$fs.$volume->{virtualVolumeId});
      foreach my $metric (keys %convert_data){
        if (Xormon::isdigit($volume->{$metric})){
          $performance_data{$st_type}{$section}{$uid}{$timestamp}{$convert_data{$metric}} = $volume->{$metric};
        }
      }
      if (Xormon::isdigit($performance_data{$st_type}{$section}{$uid}{$timestamp}{"capacity_total"}) && Xormon::isdigit($performance_data{$st_type}{$section}{$uid}{$timestamp}{"capacity_used"})){
        $performance_data{$st_type}{$section}{$uid}{$timestamp}{"capacity_free"} = $performance_data{$st_type}{$section}{$uid}{$timestamp}{"capacity_total"} - $performance_data{$st_type}{$section}{$uid}{$timestamp}{"capacity_used"};
      }
    }
  }
  #print Dumper \$performance_data{$st_type}{$section};
}

sub set_data_volume_conf{
  my $section  = "volume";
  foreach my $fs (@filesystems){
    my $data = cmd("storage/filesystems/$fs/virtual-volumes","GET",1,"$fs-volumes");
    #print Dumper \$data;
    my $uid_fs = Xormon::create_hash_key($st_serial."fs".$fs);
    if ($data eq "" || !defined $data->{virtualVolumes} || ref($data->{virtualVolumes}) ne "ARRAY"){next;}
    foreach my $volume (@{$data->{virtualVolumes}}){
      my $id = defined $volume->{virtualVolumeId} ? $volume->{virtualVolumeId} : "";
      my $name = defined $volume->{name} ? $volume->{name} : "";
      if ($id eq "" || $name eq ""){next;}
      my $uid = Xormon::create_hash_key($st_serial.$section.$fs.$id);
      $configuration_data{$uid}{label} = $name;
      $configuration_data{$uid}{TYPE} = $section;
      if (defined $configuration_data{$uid_fs} && defined $configuration_data{$uid_fs}{pool_id}){
        my $pool_uid = Xormon::create_hash_key($st_serial."pool".$configuration_data{$uid_fs}{pool_id});
        if (defined $configuration_data{$pool_uid}){
          push(@{$configuration_data{$uid}{parents}},$pool_uid);
        }
      }
    }
  }
  #print Dumper \$performance_data{$st_type}{$section};
}

sub set_data_node{
  my $index = shift;
  my $test_type = shift;
  if (!defined $test_type){$test_type = "";}
  my $section = "node";
  my %nodes_uid;
  my $timestamp = time();
  if ($index == 1 && !$enviroment){
    $timestamp = time() - 300;
  }
  if ($index == 1){
    $timestamps{$section} = $timestamp;
  }
  my %element_data;
  if ($index == 1 || $index == 5){
    if ($index == 5){
      $element_data{"NVRAM size"} = "nvram_memory_total";
      $element_data{"Currently in use"} = "nvram_memory_used";
    }
    $element_data{"Total Operations"} = "io_rate_$index";
    $element_data{"Total Operations Received"} = "write_io_$index"; ### nejsem si jist ze je to write
    $element_data{"Total Operations Forwarded"} = "forward_io_rate_$index";
    $element_data{"Protocol : NFS Operations"} = "nfs_ops_rate_$index";
    $element_data{"Protocol : NFS2 Operations"} = "nfs2_ops_rate_$index";
    $element_data{"Protocol : NFS3 Operations"} = "nfs3_ops_rate_$index";
    $element_data{"Protocol : NFS4 Operations"} = "nfs4_ops_rate_$index";
    $element_data{"Protocol : NFS4_0 Operations"} = "nfs40_ops_rate_$index";
    $element_data{"Protocol : NFS4_1 Operations"} = "nfs41_ops_rate_$index";
    $element_data{"Protocol : SMB Operations"} = "smb_ops_rate_$index";
    $element_data{"Protocol : SMB2 Operations"} = "smb2_ops_rate_$index";
    $element_data{"Protocol : SMB2_0 Operations"} = "smb20_ops_rate_$index";
    $element_data{"Protocol : SMB2_1 Operations"} = "smb21_ops_rate_$index";
    $element_data{"Protocol : SMB3_0 Operations"} = "smb30_ops_rate_$index";

  }
  $element_data{"Storage Throughput RX (Mbps)"} = "write_$index";
  $element_data{"Storage Throughput TX (Mbps)"} = "read_$index";
  $element_data{"Disk Read Latency (ms)"} = "disk_resp_t_r_$index";
  $element_data{"Disk Write Latency (ms)"} = "disk_resp_t_w_$index";
  $element_data{"Disk Stripe Write Latency (ms)"} = "disk_stripe_resp_t_w_$index";
  $element_data{"MFB Load (%)"} = "cpu_mfb_load_$index";
  $element_data{"MMB Load (%)"} = "cpu_mmb_load_$index";
  if ($index == 5 || $index == 1){
    my $cmd_run = 1;
    my $data = cmd("storage/nodes","GET",$cmd_run,"nodes","",$test_type);
    if ($data eq "" || !defined $data->{nodes} || ref($data->{nodes}) ne "ARRAY"){return;}
    foreach my $node (@{$data->{nodes}}){
      if (defined $node->{nodeId}){
        if ($index == 1){
          push(@nodes,$node->{nodeId});
        }
        if (defined $node->{UUID}){
          $nodes_uid{$node->{nodeId}} = $node->{UUID};
        }
      }
    }
  }
  my $data = cmd("storage/statistics/CONTEXT_NODE","GET",1,"node_perf$index", "", $test_type);
  if ($data eq "" || ref($data->{storageStatistics}) ne "ARRAY"){return;}
  foreach my $element (@{$data->{storageStatistics}}){
    my $name = $element->{name};
    my $node = $element->{nodeUUID};
    my $value = $element->{value};
    if (defined $name && defined $element_data{$name}){
      if (defined $node && Xormon::isdigit($value)){
        my $metric = $element_data{$name};
        $performance_data{$st_type}{$section}{$node}{$timestamp}{$metric} = $value;
      }
    }
  }
  if ($index == 5){ ### for nvram
    foreach my $node (@nodes){
      my $data = cmd("storage/statistics/$node/NVRAM","GET",1,"NVRAM-$node", "", $test_type);
      if (defined $data->{genericStatistics} && defined $data->{genericStatistics}{statistics} && ref($data->{genericStatistics}{statistics}) eq "ARRAY"){
        foreach my $element (@{$data->{genericStatistics}{statistics}}){
          if (defined $element->{elements} && ref($element->{elements}) eq "ARRAY"){
            foreach my $metric (@{$element->{elements}}){
              if (defined $metric->{text} && defined $element_data{$metric->{text}} && defined $metric->{value} && defined $nodes_uid{$node}){
                if ($metric->{value} =~ m/B/){
                  my ($value, $unit) = $metric->{value} =~ /([\d\.]+)\s*(B|KB|MB|GB|TB)/i;
                  $unit = uc($unit);
                  $unit =~ s/B$/iB/ if $unit ne 'B';
                  $performance_data{$st_type}{$section}{$nodes_uid{$node}}{$timestamp}{$element_data{$metric->{text}}} = round(Xormon::returnBytes($value,$unit),0);
                }
              }
            }
          }
        }
      }
      if (Xormon::isdigit($performance_data{$st_type}{$section}{$nodes_uid{$node}}{$timestamp}{"nvram_memory_total"}) && Xormon::isdigit($performance_data{$st_type}{$section}{$nodes_uid{$node}}{$timestamp}{"nvram_memory_used"})){
        $performance_data{$st_type}{$section}{$nodes_uid{$node}}{$timestamp}{"nvram_memory_free"} = $performance_data{$st_type}{$section}{$nodes_uid{$node}}{$timestamp}{"nvram_memory_total"} - $performance_data{$st_type}{$section}{$nodes_uid{$node}}{$timestamp}{"nvram_memory_used"};
      }
    }
  }
  if ($index == 5){
    my @metrics = ("read","write", "disk_resp_t_r","disk_resp_t_w","disk_stripe_resp_t_w","cpu_mfb_load","cpu_mmb_load");
    calculate_avg($section,\@metrics);
    @metrics = ("forward_io_rate","write_io","io_rate","nfs_ops_rate","smb_ops_rate", "nfs_ops_rate", "nfs2_ops_rate","nfs3_ops_rate","nfs4_ops_rate","nfs40_ops_rate","nfs41_ops_rate","smb2_ops_rate","smb20_ops_rate","smb21_ops_rate","smb30_ops_rate");
    calculate_data_from_counters($section, \@metrics,$timestamps{$section},$timestamp);
    foreach my $uid (keys %{$performance_data{$st_type}{$section}}){
      foreach my $timestamp (keys %{$performance_data{$st_type}{$section}{$uid}}){
        if (Xormon::isdigit($performance_data{$st_type}{$section}{$uid}{$timestamp}{"io_rate"}) && Xormon::isdigit($performance_data{$st_type}{$section}{$uid}{$timestamp}{"write_io"})){
          $performance_data{$st_type}{$section}{$uid}{$timestamp}{"read_io"} = $performance_data{$st_type}{$section}{$uid}{$timestamp}{"io_rate"} - $performance_data{$st_type}{$section}{$uid}{$timestamp}{"write_io"};
        }
        my $data_rate = get_metrics_sum("read","write",$performance_data{$st_type}{$section}{$uid}{$timestamp});
        if (Xormon::isdigit($data_rate)){
          $performance_data{$st_type}{$section}{$uid}{$timestamp}{"data_rate"} = $data_rate;
        }
        ### total disk resp t
        my $data;
        if (Xormon::isdigit($performance_data{$st_type}{$section}{$uid}{$timestamp}{"read_io"}) && Xormon::isdigit($performance_data{$st_type}{$section}{$uid}{$timestamp}{"disk_resp_t_r"})){
          my %hash;
          $hash{value} = $performance_data{$st_type}{$section}{$uid}{$timestamp}{"disk_resp_t_r"};
          $hash{count} = $performance_data{$st_type}{$section}{$uid}{$timestamp}{"read_io"};
          push(@{$data},\%hash);
        }
        if (Xormon::isdigit($performance_data{$st_type}{$section}{$uid}{$timestamp}{"write_io"}) && Xormon::isdigit($performance_data{$st_type}{$section}{$uid}{$timestamp}{"disk_resp_t_w"})){
          my %hash;
          $hash{value} = $performance_data{$st_type}{$section}{$uid}{$timestamp}{"disk_resp_t_w"};
          $hash{count} = $performance_data{$st_type}{$section}{$uid}{$timestamp}{"write_io"};
          push(@{$data},\%hash);
        }
        if (defined $data && @{$data}){
          $performance_data{$st_type}{$section}{$uid}{$timestamp}{"disk_resp_t"} = Xormon::calculate_weighted_avg($data);
          if (!defined $performance_data{$st_type}{$section}{$uid}{$timestamp}{"disk_resp_t"}){
            if (Xormon::isdigit($performance_data{$st_type}{$section}{$uid}{$timestamp}{"disk_resp_t_r"}) && Xormon::isdigit($performance_data{$st_type}{$section}{$uid}{$timestamp}{"disk_resp_t_w"})){
              $performance_data{$st_type}{$section}{$uid}{$timestamp}{"disk_resp_t"} = 0;
            }
          }
        }
        ### fix smb ops = smb1 +  smb2 ... smb
        my $smb_ops_total = "";
        my $smb_ops = $performance_data{$st_type}{$section}{$uid}{$timestamp}{"smb_ops_rate"};
        my $smb2_ops_rate = $performance_data{$st_type}{$section}{$uid}{$timestamp}{"smb2_ops_rate"};
        my $smb3_ops_rate = $performance_data{$st_type}{$section}{$uid}{$timestamp}{"smb30_ops_rate"};
        if (Xormon::isdigit($smb2_ops_rate)){
          $smb_ops_total = $smb2_ops_rate;
        }
        if (Xormon::isdigit($smb3_ops_rate)){
          if (Xormon::isdigit($smb_ops_total)){
            $smb_ops_total += $smb3_ops_rate;
          }
          else{
            $smb_ops_total = $smb3_ops_rate;
          }
        }
        #foreach my $metric (keys %{$performance_data{$st_type}{$section}{$uid}{$timestamp}}){
        #  if (Xormon::isdigit($performance_data{$st_type}{$section}{$uid}{$timestamp}{$metric}) && $metric =~ m/(smb\d+.*_ops_rate)/){
        #    print $metric . " " . $performance_data{$st_type}{$section}{$uid}{$timestamp}{$metric} . "\n";
        #    $smb_ops_total += $performance_data{$st_type}{$section}{$uid}{$timestamp}{$metric};
        #  }
        #}
        if (Xormon::isdigit($smb_ops) && Xormon::isdigit($smb_ops_total)){
          if (abs($smb_ops - $smb_ops_total) > 1){
            $performance_data{$st_type}{$section}{$uid}{$timestamp}{"smb_ops_rate"} = $smb_ops_total;
          }
        }
        if (!Xormon::isdigit($smb2_ops_rate) && !Xormon::isdigit($smb3_ops_rate) && (!Xormon::isdigit($smb_ops) || $smb_ops == 0)){
          delete $performance_data{$st_type}{$section}{$uid}{$timestamp}{"smb_ops_rate"};
        }
      }
    }
    #print Dumper \$performance_data{$st_type}{$section};


  }
  #print Dumper \$performance_data{$st_type}{$section};
}

sub calculate_avg{
  my $section = shift;
  my $metrics_tmp = shift;
  my @metrics = @{$metrics_tmp};
  foreach my $metric (@metrics){
    foreach my $uid (keys %{$performance_data{$st_type}{$section}}){
      my $values = ();
      my $timestamp_save = "";
      foreach my $timestamp (keys %{$performance_data{$st_type}{$section}{$uid}}){
        foreach my $metric_act (keys %{$performance_data{$st_type}{$section}{$uid}{$timestamp}}){
          if ($metric_act =~ m/^$metric\_\d/){
            if ($metric_act =~ m/_5$/){
              $timestamp_save = $timestamp;
            }
            push(@{$values},$performance_data{$st_type}{$section}{$uid}{$timestamp}{$metric_act});
            delete $performance_data{$st_type}{$section}{$uid}{$timestamp}{$metric_act};
          }
        }
      }
      if (Xormon::isdigit($timestamp_save)){
        my $numerator = 1;
        if ($section eq "node" && $metric =~ m/^read$|^write$/){
          $numerator = 1000000;
        }
        $performance_data{$st_type}{$section}{$uid}{$timestamp_save}{$metric} = round(Xormon::calculate_avg($values) * $numerator,0);
      }
    }
  }
}

sub set_data_port_fc{
  my $index  = shift;
  my $section     = "fcport";
  if ($index == 2 || $index == 3 || $index == 4){
    return;
  }
  my $timestamp = time();
  if ($index == 1 && !$enviroment){
    $timestamp = time() - 300;
  }
  if ($index == 1){
    $timestamps{$section} = $timestamp;
  }
  my %element_data;
  $element_data{"Receive Throughput Rate (bytes/second)"} = "write_$index";
  $element_data{"Transmit Throughput Rate (bytes/second)"} = "read_$index";
  foreach my $node (@nodes){
    my $data = cmd("storage/statistics/$node/FibreChannelPerPort","GET",1,"fcport_$node" ."_perf$index");
    if ($data eq "" || !defined $data->{genericStatistics}){next;}
    if (defined $data->{genericStatistics}{errorMessage} && $data->{genericStatistics}{errorMessage} ne ""){
      $logger->error("API cmd storage/statistics/$node/FibreChannelPerPort errorMessage $data->{genericStatistics}{errorMessage}");
      next;
    }
    if (!defined $data->{genericStatistics}{statistics} || ref($data->{genericStatistics}{statistics}) ne "ARRAY"){next;}
    my $id = "";
    foreach my $port (@{$data->{genericStatistics}{statistics}}){
      my $label = $port->{label};
      if (!defined $label){next;}
      if ($label =~ m/^FC/){
        $id = $label;
        next;
      }
      if ($id ne ""){
        my $uid = Xormon::create_hash_key($st_serial.$section."$node" . "$id");
        $configuration_data{$uid}{label} = $node . ":" . "$id"; ### not configuration API query
        $configuration_data{$uid}{TYPE} = $section;
        #print "$uid and $index\n";
        if (defined $element_data{$label} && defined $port->{elements}){
          foreach my $element (@{$port->{elements}}){
            if (defined $element->{value}){
              $element->{value} =~ s/,//g;
            }
            if (defined $element->{text} && $element->{text} eq "Total" && Xormon::isdigit($element->{value})){
              $performance_data{$st_type}{$section}{$uid}{$timestamp}{$element_data{$label}} = $element->{value};
            }
          }
        }
        else{
        }
      }
    }
  }
  #print Dumper \$performance_data{$st_type}{$section};
  if ($index == 5){
    #print Dumper \$performance_data{$st_type}{$section};
    my @metrics = ("read","write");
    calculate_data_from_counters($section, \@metrics,$timestamps{$section},$timestamp);
    foreach my $uid (keys %{$performance_data{$st_type}{$section}}){
      foreach my $timestamp (keys %{$performance_data{$st_type}{$section}{$uid}}){
        $performance_data{$st_type}{$section}{$uid}{$timestamp}{"data_rate"} = get_metrics_sum("read","write",$performance_data{$st_type}{$section}{$uid}{$timestamp});
      }
    }
  }
}

sub get_metrics_sum{
  my $item1 = shift;
  my $item2 = shift;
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

sub calculate_data_from_counters{
  my $section = shift;
  my $metrics_tmp = shift;
  my $t1 = shift;
  my $t2 = shift;
  my @metrics = @{$metrics_tmp};
  my $step = $t2 - $t1;
  if ($step == 0){return;}

  foreach my $uid (keys %{$performance_data{$st_type}{$section}}){
    foreach my $metric (@metrics){
      my $val1 = $performance_data{$st_type}{$section}{$uid}{$t1}{"$metric"."_1"};
      my $val2 = $performance_data{$st_type}{$section}{$uid}{$t2}{"$metric"."_5"};
      if (Xormon::isdigit($val1) && Xormon::isdigit($val2) ){
        my $number = round(($val2 - $val1) / $step,0 );
        if ($number =~ m/^-/){
          if (defined $performance_data{$st_type}{$section}{$uid}{$t2}{"$metric"."_5"}){
            delete $performance_data{$st_type}{$section}{$uid}{$t2}{"$metric"."_5"};
          }
          next;
        }
        if ($section eq "fs" && $metric =~ m/^read$|^write$/){
          $number = $number * 1024 * 1024;
        }
        $performance_data{$st_type}{$section}{$uid}{$t2}{$metric} = $number;
        delete $performance_data{$st_type}{$section}{$uid}{$t2}{"$metric"."_5"};
      }
      if (defined $performance_data{$st_type}{$section}{$uid}{$t2}{"$metric"."_5"}){
        delete $performance_data{$st_type}{$section}{$uid}{$t2}{"$metric"."_5"};
      }
    }
    delete $performance_data{$st_type}{$section}{$uid}{$t1};
  }
}

sub set_data_port_eth{
  my $index  = shift;
  my $section     = "ethport";
  if ($index == 2 || $index == 3 || $index == 4){
    return;
  }
  my $timestamp = time();
  my @ports = ();
  if ($index == 1 && !$enviroment){
    $timestamp = time() - 300;
  }
  if ($index == 1){
    $timestamps{$section} = $timestamp;
  }
  my $data = cmd("storage/file-devices/ethernet-interfaces","GET",1,"ethports");
  if ($data eq "" || !defined $data->{ethernetInterfaces} || ref($data->{ethernetInterfaces}) ne "ARRAY"){return;}
  foreach my $port (@{$data->{ethernetInterfaces}}){
    if (defined $port->{name}){
      push(@ports,$port->{name});
    }
  }
  my %element_data;
  $element_data{"Bytes"}{"Transmitted OK"} = "read_$index";
  $element_data{"Bytes"}{"Received OK"} = "write_$index";
  foreach my $node (@nodes){
    my $data = cmd("storage/statistics/$node/EtherNetPerPort","GET",1,"ethport_$node" ."_perf$index");
    if ($data eq "" || !defined $data->{genericStatistics}){next;}
    if (defined $data->{genericStatistics}{errorMessage} && $data->{genericStatistics}{errorMessage} ne ""){
      $logger->error("API cmd storage/statistics/$node/EtherNetPerPort errorMessage $data->{genericStatistics}{errorMessage}");
      next;
    }
    if (!defined $data->{genericStatistics}{statistics} || ref($data->{genericStatistics}{statistics}) ne "ARRAY"){next;}
    my $id = "";
    foreach my $port (@{$data->{genericStatistics}{statistics}}){
      my $label = $port->{label};
      if (!defined $label){next;}
      if (grep { $_ eq $label } @ports){
        $id = $label;
        next;
      }
      if ($id ne ""){
        my $uid = Xormon::create_hash_key($st_serial.$section."$node" . "$id");
        $configuration_data{$uid}{TYPE} = $section;
        $configuration_data{$uid}{label} = "$node:$id";
        if (defined $element_data{$label} && defined $port->{elements}){
          foreach my $element (@{$port->{elements}}){
            if (defined $element->{value}){
              $element->{value} =~ s/,//g;
            }
            if (defined $element->{text} && defined $element_data{$label}{$element->{text}} && Xormon::isdigit($element->{value})){
              $performance_data{$st_type}{$section}{$uid}{$timestamp}{$element_data{$label}{$element->{text}}} = $element->{value};
            }
          }
        }
      }
    }
  }
  if ($index == 5){
    my @metrics = ("read","write");
    calculate_data_from_counters($section, \@metrics,$timestamps{$section},$timestamp);
    foreach my $uid (keys %{$performance_data{$st_type}{$section}}){
      foreach my $timestamp (keys %{$performance_data{$st_type}{$section}{$uid}}){
        $performance_data{$st_type}{$section}{$uid}{$timestamp}{"data_rate"} = get_metrics_sum("read","write",$performance_data{$st_type}{$section}{$uid}{$timestamp});
      }
    }
    #print Dumper \$performance_data{$st_type}{$section};
  }

}



sub set_data_pool {
  my $section     = "pool";
  my %convert_data;
  $convert_data{totalCapacity} = "capacity_total";
  $convert_data{freeCapacity} = "capacity_free";
  $convert_data{usedCapacity} = "capacity_used";
  my $data = cmd("storage/storage-pools","GET",1,"pools");
  #print Dumper \$data;
  if ($data eq "" || !defined $data->{storagePools} || ref($data->{storagePools}) ne "ARRAY"){return;}
  foreach my $pool (@{$data->{storagePools}}){
    my $pool_id = defined $pool->{storagePoolId} ? $pool->{storagePoolId} : "";
    if ($pool_id eq ""){next;}
    my $uid = Xormon::create_hash_key($st_serial.$section.$pool->{storagePoolId});
    foreach my $metric (keys %convert_data){
      if (Xormon::isdigit($pool->{$metric}) && defined $performance_data{$st_type}{$section}{$uid}){
        foreach my $timestamp (keys %{$performance_data{$st_type}{$section}{$uid}}){
          $performance_data{$st_type}{$section}{$uid}{$timestamp}{$convert_data{$metric}} = $pool->{$metric};
        }
      }
      if (Xormon::isdigit($pool->{$metric}) && !defined $performance_data{$st_type}{$section}{$uid}){ ### pool only capacity data
        my $timestamp = time();
        $performance_data{$st_type}{$section}{$uid}{$timestamp}{$convert_data{$metric}} = $pool->{$metric};
      }
    }
  }
}

sub set_data_pool_conf {
  my $section     = "pool";
  my %convert_data;
  my $data = cmd("storage/storage-pools","GET",1,"pools");
  if ($data eq "" || !defined $data->{storagePools} || ref($data->{storagePools}) ne "ARRAY"){return;}
  foreach my $pool (@{$data->{storagePools}}){
    my $id = defined $pool->{storagePoolId} ? $pool->{storagePoolId} : "";
    my $name = defined $pool->{label} ? $pool->{label} : "";
    if ($name eq "" || $id eq ""){next;}
    my $uid = Xormon::create_hash_key($st_serial.$section.$id);
    $configuration_data{$uid}{label} = $name;
    $configuration_data{$uid}{TYPE} = $section;
  }
  #print Dumper \$performance_data{$st_type}{$section};
}


sub set_data_filesystem {
  my $index = shift;
  if (!($index == 1 || $index == 5)){return;}
  my $section     = "fs";
  my $timestamp = time();
  my %fs_uid;
  if ($index == 1 && !$enviroment){
    $timestamp = time() - 300;
  }
  if ($index == 1){
    $timestamps{$section} = $timestamp;
  }
  my %convert_data;
  $convert_data{capacity} = "capacity_total";
  $convert_data{freeCapacity} = "capacity_free";
  $convert_data{usedCapacity} = "capacity_used";
  #$convert_data{logicalCapacity} = "logical_capacity_total";
  #$convert_data{logicalFreeCapacity} = "logical_capacity_free";
  #$convert_data{logicalUsedCapacity} = "logical_capacity_used";
  $convert_data{"file system data read (MiB)"} = "read_$index";
  $convert_data{"file system data written (MiB)"} = "write_$index";
  $convert_data{"file system operations value (#)"} = "ops_rate_$index";
  my $data = cmd("storage/filesystems","GET",1,"filesystems");
  #print Dumper \$data;
  if ($data eq "" || !defined $data->{filesystems} || ref($data->{filesystems}) ne "ARRAY"){return;}
  foreach my $fs (@{$data->{filesystems}}){
    if (!defined $fs->{filesystemId}){next;}
    my $uid = Xormon::create_hash_key($st_serial.$section.$fs->{filesystemId});
    my $fs_id = $fs->{filesystemId};
    my $virtual_server_id = $fs->{virtualServerId} ? $fs->{virtualServerId} : "";
    my $pool_id = defined $fs->{storagePoolId} ? $fs->{storagePoolId} : "";
    my $pool_uid = "";
    if ($pool_id ne ""){
      $pool_uid = Xormon::create_hash_key($st_serial."pool".$pool_id);
    }
    if ($index == 1){
      push(@filesystems,$fs_id);
    }
    $fs_id =~ s/0+$//;
    $fs_uid{$fs_id} = $uid;
    foreach my $metric (keys %convert_data){
      if (Xormon::isdigit($fs->{$metric})){
        $performance_data{$st_type}{$section}{$uid}{$timestamp}{$convert_data{$metric}} = $fs->{$metric};
        if ($pool_uid ne ""){
          $performance_data{$st_type}{$section}{$uid}{$timestamp}{"pool"} = $pool_uid;
        }
        if ($virtual_server_id ne ""){
          $performance_data{$st_type}{$section}{$uid}{$timestamp}{"virtual_server_id"} = $virtual_server_id;
        }
      }
    }
  }
  foreach my $fs (keys %{$performance_data{$st_type}{$section}}){
    foreach my $timestamp (keys %{$performance_data{$st_type}{$section}{$fs}}){
      if (Xormon::isdigit($performance_data{$st_type}{$section}{$fs}{$timestamp}{"logical_capacity_total"}) && Xormon::isdigit($performance_data{$st_type}{$section}{$fs}{$timestamp}{"logical_capacity_free"})){
        $performance_data{$st_type}{$section}{$fs}{$timestamp}{"logical_capacity_used"} = $performance_data{$st_type}{$section}{$fs}{$timestamp}{"logical_capacity_total"} - $performance_data{$st_type}{$section}{$fs}{$timestamp}{"logical_capacity_free"};
      }
    }
  }
  $data = cmd("storage/statistics/CONTEXT_FILESYSTEMS","GET",1,"fs_perf$index");
  if ($data eq "" || ref($data->{storageStatistics}) ne "ARRAY"){return;}
  foreach my $element (@{$data->{storageStatistics}}){
    my $name = $element->{name};
    my $value = $element->{value};
    my $id = "";
    my $metric = "";
    if (!defined $name || !defined $value){next;}
    if ($name =~ /\(0x([0-9a-fA-F]+)\):\s*(.+)/) {
      $id = $1;
      $metric = $2;
    }
    if ($id eq "" || $metric eq ""){next;}
    if (defined $fs_uid{uc($id)} && defined $convert_data{$metric} && Xormon::isdigit($value)){
      my $met = $convert_data{$metric};
      $performance_data{$st_type}{$section}{$fs_uid{uc($id)}}{$timestamp}{$met} = $value;
    }
  }
  if ($index == 5){
    my @metrics = ("read","write","ops_rate");
    calculate_data_from_counters($section, \@metrics,$timestamps{$section},$timestamp);
    foreach my $uid (keys %{$performance_data{$st_type}{$section}}){
      foreach my $timestamp (keys %{$performance_data{$st_type}{$section}{$uid}}){
        $performance_data{$st_type}{$section}{$uid}{$timestamp}{"data_rate"} = get_metrics_sum("read","write",$performance_data{$st_type}{$section}{$uid}{$timestamp});
      }
    }
    ### pool data
    push(@metrics,"data_rate");
    foreach my $uid (keys %{$performance_data{$st_type}{$section}}){
      foreach my $timestamp (keys %{$performance_data{$st_type}{$section}{$uid}}){
        foreach my $met (@metrics){
          if (Xormon::isdigit($performance_data{$st_type}{$section}{$uid}{$timestamp}{$met}) && defined $performance_data{$st_type}{$section}{$uid}{$timestamp}{"pool"}){
            my $pool = $performance_data{$st_type}{$section}{$uid}{$timestamp}{"pool"};
            if (Xormon::isdigit($performance_data{$st_type}{"pool"}{$pool}{$timestamp}{$met})){
              $performance_data{$st_type}{"pool"}{$pool}{$timestamp}{$met} += $performance_data{$st_type}{$section}{$uid}{$timestamp}{$met};
            }
            else{
              $performance_data{$st_type}{"pool"}{$pool}{$timestamp}{$met} = $performance_data{$st_type}{$section}{$uid}{$timestamp}{$met};
            }
          }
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
        if (scalar keys %{$performance_data{$st_type}{$type}{$uid}{$time}} == 0) {
          delete $performance_data{$st_type}{$type}{$uid}{$time};
          next;
        }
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


sub cmd{
  my $cmd = shift;
  my $type = shift;
  my $execute = shift;
  my $debug_file = shift;
  my $json_body = shift;
  my $test_type = shift;
  if (!defined $type || $type eq ""){$type = "GET";}
  if (!defined $execute || $execute eq ""){
    $execute = 1;
  }
  ### debug
  if (!$enviroment){
    $execute = 0;
  }

  #$execute = 1;
  if (!defined $debug_file){$debug_file = "";}
  if ($execute == 0 && -f "$debug_data_configuration/$debug_file.json"){
    return Xormon::read_json("$debug_data_configuration/$debug_file.json");
  }
  elsif(-f "$debug_data/$debug_file.json" && $execute == 0){
    return Xormon::read_json("$debug_data/$debug_file.json");
  }
  elsif ($execute == 0){
    if ($cmd !~ m/virtual-volumes/){
      print "file $debug_data/$debug_file.json or $debug_data_configuration/$debug_file.json is not exist\n";
    }
    return "";
  }
  my $url = "https://$api_host:$port/$api_version/$cmd";
  if ($api_version eq ""){
    $url = "https://$api_host:$port/$cmd/";
  }
  my $ua  = LWP::UserAgent->new( ssl_opts => { SSL_cipher_list => 'DEFAULT:!DH', verify_hostname => 0, SSL_verify_mode => 0 } );
  my $req = HTTP::Request->new( $type => $url );
  $req->header( 'Content-Type' => 'application/json' );
  $req->header( 'Accept'       => 'application/json' );
  $req->header( 'Connection'   => 'keep-alive' );
  if ($api_key ne ""){
    $req->header( 'X-Api-Key' => $api_key );
  }
  else{
    $req->header( 'X-Subsystem-User' => $cfg->{'apiUsername'} );
    $req->header( 'X-Subsystem-Password' => $cfg->{'apiPassword'} );
  }
  if (defined $json_body && $json_body ne ""){
    $req->content($json_body);
  }
  my $res = $ua->request($req);
  if ( ! $res->is_success ) {
    if (!$connection_test){
      $logger->error("API command $cmd failed");
    }
    elsif(defined $test_type){
      if ($debug_file eq "api_version" && defined $api_test_error->{$test_type} && scalar @{$api_test_error->{$test_type}} > 4){
        return "";
      }
      push(@{$api_test_error->{$test_type}},"API command $cmd (url $url) failed\n");
      push(@{$api_test_error->{$test_type}},$res->content . "\n");
    }

    my $out = $res->content;
    $logger->error($out);
    return "";
  }
  my $data;
  eval{
    $data = decode_json( $res->content );
  };
  if ($@) {
    if ($api_version ne ""){
      $logger->error("Decode json file $debug_data/$debug_file.json failed");
      return "";
    }
    else{
      $data = undef;
      my $json_string = "{\"api_version\": \"$cmd\"}";
      $data = decode_json($json_string);
    }
  }
  if (defined $debug_file && $debug_file ne ""){
    eval {Xormon::save_as_json("$debug_data/$debug_file.json",$data);};
    if ($@){
      $logger->error("Save data to file $debug_data/$debug_file.json failed");
    }
  }
  if (defined $data->{errorCode} && $data->{errorCode} ne "0" ){
    my $error_description = $data->{errorMsg};
    my $error_code        = $data->{errorCode};
    if (!$connection_test){
      $logger->error("No data found for cmd $cmd  description : $error_description error_code : $error_code");
    }
    else{
      if (defined $test_type){
        push(@{$api_test_error->{$test_type}},"No data found for cmd $cmd  description : $error_description error_code : $error_code\n");
      }
    }
    return "";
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
  push(@architecture, \%device_arch);
  #print Dumper \$configuration_data{$st_serial};
  #return;

  foreach my $uid (keys %configuration_data){
    my $name = $configuration_data{$uid}{label};
    my $type = $configuration_data{$uid}{TYPE};
    if (!defined $name || !defined $type){next;}
    my @children = ();
    my @parents = ();
    if (defined $configuration_data{$uid}{children}){
      @children = @{$configuration_data{$uid}{children}};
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
      "hostcfg_id" => $cfg->{'uuid'},
      "parents" => [$cfg->{'uuid'}]
      );
    if (@parents){
      push(@{$arch{parents}},@parents);
    }
    if (@children){
      push(@{$arch{children}},@children);
    }
    push(@architecture, \%arch);

  }
  #event log
  $configuration_data{$cfg->{'uuid'}}{events} = encode_json(\@health_status);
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
  #my $status_health = "successful";


  return ($status_architecture, $status_configuration, $status_health);
}


sub connection_test {
  my $client = shift;
  $cfg = shift;
  $connection_test = 1;

  my $test = Test->new($client);
  my @variables = ("hostcfg_id", "hostalias", "node1Host", "isToken");
  foreach my $variable (@variables){
    unless ( exists $cfg->{$variable} ){
      $test->addSection("Validation of variables", 0 , "Cannot continue, $variable is not configured!");
      return $test->stop();
    }
  }
  if ($cfg->{"isToken"}){
    unless ( exists $cfg->{'apiToken'} ){ $test->addSection("Validation of variables", 0 , "Cannot continue, apiToken is not configured!"); return $test->stop(); }
    $api_key = $cfg->{'apiToken'};
  }
  else{
    unless ( exists $cfg->{'apiUsername'}){
      $test->addSection("Validation of variables", 0 , "Cannot continue, apiUsername is not configured!");
      return $test->stop();
    }
    unless ( exists $cfg->{'apiPassword'}){
      $test->addSection("Validation of variables", 0 , "Cannot continue, apiPassword is not configured!");
      return $test->stop();
    }
  }
  $test->addSection("Validation of variables", 1 , "");

  $logger = XormonLogger->new( 'hnas', $cfg->{hostcfg_id}, $cfg->{hostalias} );
  $storage_name = $cfg->{hostalias};
  $st_serial = $cfg->{hostcfg_id};
  if (defined $cfg->{HNAS_ENVIROMENT} && $cfg->{HNAS_ENVIROMENT} eq "development"){
    $enviroment = 0;
  }
  $api_host = $cfg->{'node1Host'};
  data_structure();
  #### connection network test ####
  my $tcp_text = "";
  my ($code1, $text) = Xormon::conntest_tcp($cfg->{node1Host},$port);
  $tcp_text = $tcp_text . "$text\n";
  if (defined $cfg->{node2Host}){
    my ($code2, $text) = Xormon::conntest_tcp($cfg->{node2Host},$port);
    $tcp_text = $tcp_text . "$text\n";
    if ($code1 == 0 && $code2 == 0){
      $test->addSection("API host network connection", 0, $tcp_text);
      return $test->stop();
    }
    $test->addSection("API host network connection", 1, $tcp_text);
  }
  else{
    $test->addSection("API host network connection", $code1, $tcp_text);
    if ($code1 == 0){
      return $test->stop();
    }
  }
  if (!check_connection("API version")){
    $test->addSection("API version", 0, \@{$api_test_error->{"API version"}});
    return $test->stop();
  }
  else{
    $test->addSection("API version", 1, "API version is $api_version");
  }
  set_data_device_conf("API authorization");
  if (%configuration_data){
    my %items;
    $items{version} = "Version";
    $items{model} = "Model";
    $items{node_name} = "Name";
    foreach my $item (sort keys %items){
      my $line;
      if (defined $configuration_data{$st_serial}{$item}){
        $line = $items{$item} . " : ". $configuration_data{$st_serial}{$item};
      }
      else{
        $line = $items{$item} . " : ";
      }
      push(@{$api_test_error->{"API authorization"}},"$line\n");
    }
    $test->addSection("API authorization", 1, \@{$api_test_error->{"API authorization"}});
  }
  else{
    $test->addSection("API authorization", 0, \@{$api_test_error->{"API authorization"}});
    return $test->stop();
  }
  ###
  ### API test data
  my $section = "API test data";
  for (my $index = 1; $index < 6;$index++){
    set_data_node($index,$section);
    sleep 1;
  }
  if (defined $performance_data{$st_type}{"node"} && !defined $api_test_error->{$section}){
    $test->addSection("API test data", 1, "Performance data ok");
  }
  else{
    $test->addSection("API test data", 0, \@{$api_test_error->{$section}});
  }
  ###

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
  #$debug_data_performance = "$directory/$active_minute";
  #$debug_data = "$directory/configuration";
  $debug_data = "$directory/$active_minute";
  $debug_data_configuration = "$directory/configuration";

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


sub check_connection{
  my $test_type = shift;
  my $data;
  my $api_version_new = "";
  for (my $i = 7; $i < 15; $i++){
    my $data = cmd("v$i","GET",1,"api_version","",$test_type);
    if ($data ne "" && defined $data->{api_version}){
      $api_version_new = $data->{api_version};
    }
  }
  if ( $api_version_new eq "" ) {
    ############# node2Host
    if (defined $cfg->{'node2Host'} && $cfg->{'node2Host'}){
      if ($cfg->{'node2Host'} ne $api_host){
        $api_host = $cfg->{'node2Host'};
      }
      else{
        $api_host = $cfg->{'node1Host'};
      }
      $api_version_new = "";
      for (my $i = 7; $i < 15; $i++){
        my $data = cmd("v$i","GET",1,"api_version","",$test_type);
        if ($data ne "" && defined $data->{api_version}){
          $api_version_new = $data->{api_version};
        }
      }
    }
    if ( $api_version_new eq "" ) {
      if ($connection_test){
        push(@{$api_test_error->{$test_type}},"connection to $api_host on port $port has failed!\n");
      }
      else{
        $logger->error("connection to $api_host on port $port has failed!");
      }
      return 0;
    }
    else{
      $api_version = $api_version_new;
    }
  }
  else{
    $api_version = $api_version_new;
  }
  return 1;
}


sub delete_unnecessary_items{
  foreach my $uid (keys %configuration_data){
    if ($uid eq $cfg->{'uuid'} || $configuration_data{$uid}{TYPE} =~ m/^node$/){next;}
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
sub debug_print{
  my $output = shift;
  #if ($output =~ m/show/ && $output !~ m/enclosure-status/){return;}
  if ($debug){
    $logger->info("Debug: $output");
    print "Debug: $output";
  }
}



1;
