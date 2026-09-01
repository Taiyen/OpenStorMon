package METRONODE;
use strict;
use warnings;
use Xormon;
use POSIX ":sys_wait_h";
use LWP::UserAgent;
use File::Copy;
use File::Temp qw(tempfile);
use Test;
use XormonLogger;
use Data::Dumper;
use FindBin;
use Time::Local;
use HTTP::Date;
use JSON qw(encode_json decode_json);


#BEGIN {
#  eval { require Xormon };
#  if ($@) {
#    warn "Xormon is not available, skipped\n";
#  }
#  eval{require XormonLogger};
#  if ($@) {
#    warn "XormonLogger is not available, skipped\n";
#  }
#}

our $data_directory = "$FindBin::Bin";
our $logger;
our $cfg;
our $storage_name = "";
our $debug_data = "";
our $debug_data_performance = "";
our $st_serial;
our $connection_test = 0;
our $timeout_config = 60;
our $key_file;
our $ssh;
our $scp;
our @rows_ssh_test = ();
our @rows_api_test = ();
our %data;
our $debug = 0;
our $cli_dir = "cli";

my $xormon;
my $enviroment = 1;
my $service_data_in;
my $service_data_out;
my $st_type = "metronode";
my $timezone;
my $tzoffset;
my $sample_rate = 300;
my @architecture = ();
my @health_status_global = ();
my %performance_data;
my %configuration_data;
my %health_status;
my %monitors;
my %ports;
my %all_items; ### if configuration commands fail
my %volumes;
my %cluster_capacity;
my $hs_error = "ok";
my $hs_description = "";

# MicroService class to manage the server and client connections

# Constructor to initialize a Microservice object
# Parameters:
#   server - An instance of the Server class


sub collect_data{
  $xormon = shift;
  $cfg    = shift;
  unless ( exists $cfg->{'hostcfg_id'} )    { Xormon::error("Cannot continue, 'hostcfg_id' is not configured!") && return "error"; }
  unless ( exists $cfg->{'hostalias'} )     { Xormon::error("Cannot continue, 'hostalias' is not configured!") && return "error"; }
  $logger = XormonLogger->new( 'metronode', $cfg->{hostcfg_id}, $cfg->{hostalias} );
  $debug = 1 if defined $cfg->{debug} && $cfg->{debug} == 1;
  unless ( exists $cfg->{'apiHost'} )          { $logger->error("Cannot continue, 'apiHost' is not configured!") && return "error"; }
  unless ( exists $cfg->{'sshHost'} )          { $logger->error("Cannot continue, 'sshHost' is not configured!") && return "error"; }
  unless ( exists $cfg->{'apiUsername'} )      { $logger->error("Cannot continue, 'apiUsername' is not configured!") && return "error"; }
  unless ( exists $cfg->{'apiPassword'} )      { $logger->error("Cannot continue, 'apiPassword' is not configured!") && return "error"; }
  unless ( exists $cfg->{'sshUsername'} )      { $logger->error("Cannot continue, 'sshUsername' is not configured!") && return "error"; }
  #unless ( exists $cfg->{'sshPassword'} )      { $logger->error("Cannot continue, 'sshPassword' is not configured!") && return "error"; }
  unless ( exists $cfg->{'sshPort'} )          { $logger->error("Cannot continue, 'sshPort' is not configured!") && return "error"; }
  unless ( exists $cfg->{'apiPort'} )          { $logger->error("Cannot continue, 'apiPort' is not configured!") && return "error"; }
  unless ( exists $cfg->{'cluster'} )          { $logger->error("Cannot continue, 'cluster' is not configured!") && return "error"; }


  if (defined $cfg->{METRONODE_ENVIROMENT} && $cfg->{METRONODE_ENVIROMENT} eq "development"){
    $enviroment = 0;
  }
  if (!$enviroment){
    $cli_dir = "cli2";
  }
  if (!defined $cfg->{sampleRate}){
    $cfg->{sampleRate} = 5;
  }
  my $act_timestamp     = time();
  $service_data_in = $xormon->getData();
  if ( exists $service_data_in->{last_conf_timestamp} ) {
    $service_data_out->{last_conf_timestamp} = $service_data_in->{last_conf_timestamp};
  }
  $storage_name = $cfg->{hostalias};
  $cfg->{'uuid'} = $cfg->{'hostcfg_id'};
  $st_serial = $cfg->{'uuid'};
  data_structure();
  if (!setup_ssh_connection()){
    $xormon->isConnected(0, "Connection failed!");
    $xormon->hasData(-1, "Connection failed!");
    return "error";
  }
  debug_print("SCP: $scp");
  debug_print("USER=" . `whoami`);
  debug_print("HOME=$ENV{HOME}");
  debug_print("CMD=$ssh");
  debug_print("ENV: HOME=$ENV{HOME} USER=$ENV{USER} SSH_AUTH_SOCK=" . ($ENV{SSH_AUTH_SOCK} // 'unset') . " PATH=$ENV{PATH}");
  if ($debug) {
    (my $ssh_vvv = $ssh) =~ s/ -q / -vvv /;
    debug_print("SSH_VVV_CMD: $ssh_vvv id");
    my $sshdbg = `$ssh_vvv id 2>&1`;
    debug_print("SSH_TEST: $sshdbg");
    $ssh =~ s/ -q / /;
    $scp =~ s/ -q / /;
  }
  if (!check_ssh_user()){
    if ($ssh =~ / -q /) {
      (my $ssh_nq = $ssh) =~ s/ -q / /;
      debug_print("SSH_NQ_CMD: $ssh_nq id");
      my $test_out = `$ssh_nq id 2>&1`;
      debug_print("SSH_NQ: $test_out");
    }
    $logger->error("Error SSH connection");
    $xormon->isConnected(0, "Connection failed!");
    $xormon->hasData(-1, "Connection failed!");
    disconnect();
    return "error";
  }
  my ($ok, $output) = check_ssh_connection();
  if (!$ok){
    $logger->error("Error SSH connection: $output");
    $xormon->isConnected(0, "Connection failed!");
    $xormon->hasData(-1, "Connection failed!");
    disconnect();
    return "error";
  }
  ($ok, $output) = check_api_connection();
  if (!$ok){
    $logger->error("Error API connection: $output");
    $xormon->isConnected(0, "Connection failed!");
    $xormon->hasData(-1, "Connection failed!");
    disconnect();
    return "error";
  }
  $xormon->isConnected(1);
  ($timezone, $tzoffset) = find_timezone($output);
  get_hosts();
  get_volumes_conf();
  download_monitors();
  parse_monitors();
  build_perf_data();
  parse_capacity_files();
  set_data_pool();
  set_data_volume_conf(); ### for volume capacity
  set_data_host();
  set_data_device();
  delete_empty_metrics();
  calculate_missing_metrics();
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
  my $save_data = $xormon->saveData(\%{ $service_data_out });
  my $status_save_data = get_status($save_data, "SaveData");
  ### conf
  if (( ! exists $service_data_in->{last_conf_timestamp} ) || ( ! Xormon::isdigit($service_data_in->{last_conf_timestamp}) ) || ( $act_timestamp - $service_data_in->{last_conf_timestamp} > 3600 ) || ( !-f "$debug_data/config-$st_serial.out" )){
    `touch "$debug_data/config-$st_serial.out"`;
    %configuration_data = (); ### delete configuration_data
    get_versions();
    get_system_config();
    download_capacity();
    set_data_volume_conf();
    get_hosts();
    set_data_host_conf();
    set_subsystems_from_perf();
    set_data_pool_conf();
    set_data_device_conf();
    my @types = ("pool", "volume", "host", "director", "beport", "feport");
    foreach my $uid (keys %configuration_data){
      my $active = 0;
      foreach my $type (@types){
        if (defined $performance_data{$st_type}{$type}{$uid}){
          $active++;
          last;
        }
      }
      if ($active == 0){
        #print Dumper \$configuration_data{$uid};
        delete $configuration_data{$uid};
      }
      if (defined $configuration_data{$uid}{status}){
        my %hs;
        $hs{item_id} = $uid;
        if (defined $configuration_data{$uid}{description}){
          $hs{data} = $configuration_data{$uid}{description};
          $hs_description = $hs{data};
        }
        else{
          $hs{data} = "";
        }
        if ( $configuration_data{$uid}{status} =~ m/ok/i){
          $hs{status} = "ok";
        }
        elsif( $configuration_data{$uid}{status} =~ m/^(degraded)$/){
          $hs{status} = "warning";
          $hs_error = "warning";
        }
        elsif( $configuration_data{$uid}{status} =~ m/unknown/i || $configuration_data{$uid}{status} eq "N/A"){
          $hs{status} = "unknown";
        }
        else{
          $hs{status} = "error";
          $hs_error = "error";
        }
        #print Dumper \%hs;
        push(@health_status_global,\%hs);
      }
    }
    set_data_health_status();
    $service_data_out->{last_conf_timestamp} = $act_timestamp;
    #print Dumper \%configuration_data;
    ($status, my $status_configuration, my $status_health) = set_architecture();
    if ($status eq "successful" && $status_configuration eq "successful" && $status_health eq "successful"){
      my $save_data = $xormon->saveData(\%{ $service_data_out });
      my $status_save_data = get_status($save_data, "saveData");
    }
    disconnect();
    $logger->info("Task for ".$cfg->{hostalias}." is done. Status: $status");
    return $status;
  }
  $logger->info("Task for ".$cfg->{hostalias}." is done. Status: $status");
  disconnect();
  return $status;
  #print Dumper \%data;
}

sub set_data_health_status{
  my $message = "";
  my $main_state = "unknown";
  # Type : enum (unknown, ok, degraded, minor-failure, major-failure, critical_failure, nonrecoverable-error, isolated)
  if ( exists $data{conf}{cluster}{health_state} && exists $data{conf}{cluster}{operational_status}){
    my $health_st = $data{conf}{cluster}{health_state};
    my $oper_st = $data{conf}{cluster}{operational_status};

    if ( $oper_st eq 'ok' && $health_st eq 'ok' ) {
      $main_state = "ok";
      $message    = "OK";
    }
    elsif ( $oper_st =~ m/^(degraded|suspended|isolated)$/ || $health_st =~ m/^(degraded)$/ ) {
      $main_state = "warning";
      $message    = "operational-status: $oper_st; health-state: $health_st";
    }
    elsif ( $health_st =~ m/unknown/i ){
      $main_state = "unknown";
    }
    else {
      $main_state = "error";
      $message    = "operational-status: $oper_st; health-state: $health_st";
    }

    $health_status{"operational_status"} = $oper_st;
    $health_status{"health_status"} = $health_st;
    $health_status{"cluster_name"} = $cfg->{cluster};
  }
  if (($main_state eq "ok" && $hs_error ne "ok") || ($main_state eq "warning" && $hs_error eq "error") ){
    $main_state = $hs_error;
    $message = $hs_description;
  }
  my %vm_status = (
    "item_id" => $st_serial,
    "status" => $main_state,
    "data" => $message
  );
  push(@health_status_global, \%vm_status);

}

sub build_perf_data {

    process_virtual_volumes();
    process_directors();
    process_parse_ports();
    process_be_ports();
    process_fe_ports();
    return 1;
}

sub process_parse_ports{
  my $perf = $data{'perf'};

  foreach my $dir (sort keys %$perf) {

    my $times = $perf->{$dir}{director} or next;

    foreach my $time_r (sort keys %$times) {

      my $rec = $times->{$time_r};
      $ports{director}{$dir}{timestamp} = $rec->{LAST_TIMESTAMP} if Xormon::isdigit($rec->{LAST_TIMESTAMP});
      $ports{director}{$dir}{date} = $rec->{LAST_TIME} if $rec->{LAST_TIME};

      foreach my $metric (keys %$rec) {

        my $v = $rec->{$metric};
        next unless Xormon::isdigit($v);
        if ($metric =~ /^be-prt\.read\s+(\S+)/) {
          my $port = $1;
          $ports{director}{$dir}{BEport}{$port}{read} += $v;
          $ports{director}{$dir}{BEport}{$port}{read_cnt}++;
        }
        elsif ($metric =~ /^be-prt\.write\s+(\S+)/) {
          my $port = $1;
          $ports{director}{$dir}{BEport}{$port}{write} += $v;
          $ports{director}{$dir}{BEport}{$port}{write_cnt}++;

        }
        elsif ($metric =~ /^fe-prt\.read\s+(\S+)/) {
          my $port = $1;
          $ports{director}{$dir}{FEport}{$port}{read} += $v;
          $ports{director}{$dir}{FEport}{$port}{read_cnt}++;
        }
        elsif ($metric =~ /^fe-prt\.write\s+(\S+)/) {
          my $port = $1;
          $ports{director}{$dir}{FEport}{$port}{write} += $v;
          $ports{director}{$dir}{FEport}{$port}{write_cnt}++;
        }
        elsif ($metric =~ /^fe-prt\.ops\s+(\S+)/) {
          my $port = $1;
          $ports{director}{$dir}{FEport}{$port}{io_rate} += $v;
          $ports{director}{$dir}{FEport}{$port}{io_rate_cnt}++;
        }
        elsif ($metric =~ /^fe-prt\.read-avg-lat\s+(\S+)/) {
          my $port = $1;
          my $r = $rec->{"fe-prt.read $port (KB/s)"};
          if (Xormon::isdigit($r)) {
            $ports{director}{$dir}{FEport}{$port}{resp_t_r} += $v * $r;
          }
        }
        elsif ($metric =~ /^fe-prt\.write-avg-lat\s+(\S+)/) {
          my $port = $1;
          my $w = $rec->{"fe-prt.write $port (KB/s)"};
          if (Xormon::isdigit($w)) {
              $ports{director}{$dir}{FEport}{$port}{resp_t_w} += $v * $w;
          }
        }
      }
    }
  }
  return %ports;
}

sub process_fe_ports{
  my $section = "feport";

  foreach my $dir (sort keys %{ $ports{director} }) {
    my $dir_rec = $ports{director}{$dir};
    next unless Xormon::isdigit($dir_rec->{timestamp});
    my $timestamp = $dir_rec->{timestamp};
    my $date      = $dir_rec->{date} // "";
    my $fe = $dir_rec->{FEport} or next;
    foreach my $port (sort keys %$fe) {

      my $p = $fe->{$port};
      my $data_rate = "";
      my $read = "";
      my $write = "";
      my $io_rate = "";
      my $resp_t_r = "";
      my $resp_t_w = "";
      my $resp_t = "";
      if (Xormon::isdigit($p->{read_cnt}) && Xormon::isdigit($p->{read}) && $p->{read_cnt} > 0){
        $read = sprintf('%.0f',$p->{read}/$p->{read_cnt}) * 1000;
      }
      if (Xormon::isdigit($p->{write_cnt}) && Xormon::isdigit($p->{write}) && $p->{write_cnt} > 0){
        $write = sprintf('%.0f',$p->{write}/$p->{write_cnt}) * 1000;
      }
      if (Xormon::isdigit($p->{io_rate}) && Xormon::isdigit($p->{io_rate_cnt}) && $p->{io_rate_cnt} > 0){
        $io_rate = sprintf('%.0f',$p->{io_rate}/$p->{io_rate_cnt});
      }
      if (Xormon::isdigit($read)){
        $data_rate = $read;
      }
      if (Xormon::isdigit($write)){
        if (Xormon::isdigit($data_rate)){
          $data_rate += $write;
        }
        else{
          $data_rate = $write;
        }
      }
      if (Xormon::isdigit($p->{resp_t_r}) && Xormon::isdigit($p->{read}) && $p->{read} > 0) {
        $resp_t_r = sprintf('%.2f', ($p->{resp_t_r} / $p->{read}) / 1000);
      }
      if (Xormon::isdigit($p->{resp_t_w}) && Xormon::isdigit($p->{write}) && $p->{write} > 0) {
        $resp_t_w = sprintf('%.2f', ($p->{resp_t_w} / $p->{write}) / 1000);
      }
      my $resp_denominator = "";
      if (Xormon::isdigit($resp_t_r)){
        $resp_t = $resp_t_r * $p->{read};
        $resp_denominator = $p->{read};
      }
      if (Xormon::isdigit($resp_t_w)){
        if (Xormon::isdigit($resp_t)){
          $resp_t += $resp_t_w * $p->{write};
          $resp_denominator += $p->{write};
        }
        else{
          $resp_t = $resp_t_w * $p->{write};
          $resp_denominator = $p->{write};
        }
      }
      if (Xormon::isdigit($resp_t) && Xormon::isdigit($resp_denominator) && $resp_denominator > 0){
        $resp_t = sprintf('%.2f', ($resp_t / $resp_denominator) );
      }
      my $uid = Xormon::create_hash_key($st_serial.$section."$dir-$port");
      $all_items{$section}{$uid} = "$dir-$port";
      my $rec = $performance_data{$st_type}{$section}{$uid}{$timestamp} //= {};

      $rec->{read}      = $read;
      $rec->{write}     = $write;
      $rec->{data_rate} = $data_rate;
      $rec->{io_rate}   = $io_rate;
      $rec->{resp_t_r}  = $resp_t_r;
      $rec->{resp_t_w}  = $resp_t_w;
      $rec->{resp_t} = $resp_t;
    }
  }
}

sub process_be_ports{
  my $section = "beport";
  my $perf = $data{'perf'};

  foreach my $dir (keys %{ $ports{director} }) {
    foreach my $port (keys %{ $ports{director}{$dir}{BEport} }) {
      next unless Xormon::isdigit($ports{director}{$dir}{timestamp});
      my $p = $ports{director}{$dir}{BEport}{$port};
      my $data_rate = "";
      my $read = "";
      my $write = "";
      if (Xormon::isdigit($p->{read_cnt}) && Xormon::isdigit($p->{read}) && $p->{read_cnt} > 0){
        $read = sprintf('%.0f',$p->{read}/$p->{read_cnt}) * 1000;
      }
      if (Xormon::isdigit($p->{write_cnt}) && Xormon::isdigit($p->{write}) && $p->{write_cnt} > 0){
        $write = sprintf('%.0f',$p->{write}/$p->{write_cnt}) * 1000;
      }
      if (Xormon::isdigit($read)){
        $data_rate = $read;
      }
      if (Xormon::isdigit($write)){
        if (Xormon::isdigit($data_rate)){
          $data_rate += $write;
        }
        else{
          $data_rate = $write;
        }
      }
      my $timestamp = $ports{director}{$dir}{timestamp};
      my $uid = Xormon::create_hash_key($st_serial.$section."$dir-$port");
      my $rec = $performance_data{$st_type}{$section}{$uid}{$timestamp} //= {};
      $all_items{$section}{$uid} = "$dir-$port";
      $rec->{label} = "$dir-$port";
      $rec->{read}      = $read;
      $rec->{write}     = $write;
      $rec->{data_rate} = $data_rate;
    }
  }
}

sub process_directors{
  my $section = "director";
  my $perf = $data{'perf'};

  foreach my $dir (sort keys %$perf) {
    next if $dir eq "virtual volumes";

    my $dirs = $perf->{$dir}{'director'} or next;

    my ($busy_prct,$io_rate_b,$read_io_b,$write_io_b,$read_b,$write_b);
    my ($io_rate,$read_io,$write_io,$read,$write, $data_rate, $data_rate_b);
    my ($resp_t_r,$resp_t_w);
    my ($busy_prct_idx,$io_rate_b_idx,$read_io_b_idx,$write_io_b_idx);
    my ($read_b_idx,$write_b_idx,$io_rate_idx,$read_io_idx,$write_io_idx,$read_idx,$write_idx) = (0) x 11;
    my ($timestamp,$date);
    my @weighted_avg_items = ();

    if ( defined $data{'perf'}{$dir}{'director'} && $data{'perf'}{$dir}{'director'} ne '' ) {
      foreach my $time_r (sort keys %$dirs) {
        my $rec = $dirs->{$time_r};
        my $v;
        next unless Xormon::isdigit($rec->{'LAST_TIMESTAMP'});
        $timestamp = $rec->{'LAST_TIMESTAMP'};

        # busy
        $v = $rec->{'director.busy (%)'};
        if (Xormon::isdigit($v)) {
          if (Xormon::isdigit($busy_prct)){ $busy_prct += $v }
          else{ $busy_prct = $v }
          $busy_prct_idx++;
        }

        # be ops
        $v = $rec->{'director.be-ops (counts/s)'};
        if (Xormon::isdigit($v)) {
          if (Xormon::isdigit($io_rate_b)){ $io_rate_b += $v }
          else{ $io_rate_b = $v }
          $io_rate_b_idx++;
        }

        # be read ops
        $v = $rec->{'director.be-ops-read (counts/s)'};
        if (Xormon::isdigit($v)) {
          if (Xormon::isdigit($read_io_b)){ $read_io_b += $v }
          else{ $read_io_b = $v }
          $read_io_b_idx++;
        }

        # be write ops
        $v = $rec->{'director.be-ops-write (counts/s)'};
        if (Xormon::isdigit($v)) {
          if (Xormon::isdigit($write_io_b)){ $write_io_b += $v }
          else{ $write_io_b = $v }
          $write_io_b_idx++;
        }
        # be read
        $v = $rec->{'director.be-read (KB/s)'};
        if (Xormon::isdigit($v)) {
          if (Xormon::isdigit($read_b)){ $read_b += $v }
          else{ $read_b = $v }
          $read_b_idx++;
        }
        # be write
        $v = $rec->{'director.be-write (KB/s)'};
        if (Xormon::isdigit($v)) {
          if (Xormon::isdigit($write_b)){ $write_b += $v }
          else{ $write_b = $v }
          $write_b_idx++;
        }

        # fe ops
        $v = $rec->{'director.fe-ops (counts/s)'};
        if (Xormon::isdigit($v)) {
          if (Xormon::isdigit($io_rate)){ $io_rate += $v }
          else{ $io_rate = $v }
          $io_rate_idx++;
        }

        # fe read ops
        $v = $rec->{'director.fe-ops-read (counts/s)'};
        if (Xormon::isdigit($v)) {
          if (Xormon::isdigit($read_io)){ $read_io += $v }
          else{ $read_io = $v }
          $read_io_idx++;
        }
        # fe write ops
        $v = $rec->{'director.fe-ops-write (counts/s)'};
        if (Xormon::isdigit($v)) {
          if (Xormon::isdigit($write_io)){ $write_io += $v }
          else{ $write_io = $v }
          $write_io_idx++;
        }
        # fe read
        $v = $rec->{'director.fe-read (KB/s)'};
        if (Xormon::isdigit($v)) {
          if (Xormon::isdigit($read)){ $read += $v }
          else{ $read = $v }
          $read_idx++;
        }
        # fe write
        $v = $rec->{'director.fe-write (KB/s)'};
        if (Xormon::isdigit($v)) {
          if (Xormon::isdigit($write)){ $write += $v }
          else{ $write = $v }
          $write_idx++;
        }
        # read latency
        my $lat = $rec->{'fe-director.read-lat recent-average (us)'};
        if (Xormon::isdigit($lat)) {
          my $ops = $rec->{'director.fe-ops-read (counts/s)'};
          if (Xormon::isdigit($ops)) {
            if (Xormon::isdigit($resp_t_r)){ $resp_t_r += $lat * $ops }
            else{ $resp_t_r = $lat * $ops }
          }
        }
        # write latency
        $lat = $rec->{'fe-director.write-lat recent-average (us)'};
        if (Xormon::isdigit($lat)) {
          my $ops = $rec->{'director.fe-ops-write (counts/s)'};
          if (Xormon::isdigit($ops)) {
            if (Xormon::isdigit($resp_t_w)){ $resp_t_w += $lat * $ops }
            else{ $resp_t_w = $lat * $ops }
          }
        }
        $date      = $rec->{'LAST_TIME'} if defined $rec->{'LAST_TIME'};
      }
    }
    if ( Xormon::isdigit($busy_prct) && Xormon::isdigit($busy_prct_idx) && $busy_prct_idx > 0 ) {
      $busy_prct = $busy_prct / $busy_prct_idx;
      $busy_prct = sprintf( '%.0f', $busy_prct );
    }
    if (Xormon::isdigit($io_rate_b) && Xormon::isdigit($io_rate_b_idx) && $io_rate_b_idx > 0 ) {
      $io_rate_b = $io_rate_b / $io_rate_b_idx;
      $io_rate_b = sprintf( '%.0f', $io_rate_b );
    }
    if (Xormon::isdigit($read_io_b) && Xormon::isdigit($read_io_b_idx) && $read_io_b_idx > 0 ) {
      $read_io_b = $read_io_b / $read_io_b_idx;
      $read_io_b = sprintf( '%.0f', $read_io_b );
    }
    if (Xormon::isdigit($write_io_b) && Xormon::isdigit($write_io_b_idx) && $write_io_b_idx > 0 ) {
      $write_io_b = $write_io_b / $write_io_b_idx;
      $write_io_b = sprintf( '%.0f', $write_io_b );
    }
    if ( Xormon::isdigit($read_b) && Xormon::isdigit($read_b_idx) && $read_b_idx > 0 ) {
      $read_b = $read_b / $read_b_idx;
      $read_b = sprintf( '%.0f', $read_b * 1000 );
    }
    if ( Xormon::isdigit($write_b) && Xormon::isdigit($write_b_idx) && $write_b_idx > 0 ) {
      $write_b = $write_b / $write_b_idx;
      $write_b = sprintf( '%.0f', $write_b * 1000);
    }
    if ( Xormon::isdigit($io_rate) && Xormon::isdigit($io_rate_idx) && $io_rate_idx > 0 ) {
      $io_rate = $io_rate / $io_rate_idx;
      $io_rate = sprintf( '%.0f', $io_rate );
    }
    if ( Xormon::isdigit($resp_t_r) && Xormon::isdigit($read_io) && $read_io > 0 ) {
      $resp_t_r = $resp_t_r / $read_io;                  # weighted avg, read_io is total now, after then will be arithmetic avg
      $resp_t_r = sprintf( '%.2f', $resp_t_r / 1000 );
      push (@weighted_avg_items, { value => $resp_t_r, count => $read_io});
    }
    else {
      #print "$dir \$resp_t_r : \$read_io=$read_io : \$resp_t_r=$resp_t_r\n";
      $resp_t_r = "";
    }
    if (Xormon::isdigit($resp_t_w) && Xormon::isdigit($write_io) && $write_io > 0 ) {
      $resp_t_w = $resp_t_w / $write_io;                 # weighted avg, write_io is total now, after then will be arithmetic avg
      $resp_t_w = sprintf( '%.2f', $resp_t_w / 1000 );
      push (@weighted_avg_items, { value => $resp_t_w, count => $write_io});

    }
    else {
      #print "$dir \$resp_t_w : \$write_io=$write_io : \$resp_t_w=$resp_t_w\n";
      $resp_t_w = "";
    }
    if (Xormon::isdigit($read_io) && Xormon::isdigit($read_io_idx) && $read_io_idx > 0 ) {
      $read_io = $read_io / $read_io_idx;
      $read_io = sprintf( '%.0f', $read_io );
    }
    if ( Xormon::isdigit($write_io) && Xormon::isdigit($write_io_idx) && $write_io_idx > 0 ) {
      $write_io = $write_io / $write_io_idx;
      $write_io = sprintf( '%.0f', $write_io );
    }
    if ( Xormon::isdigit($read) && Xormon::isdigit($read_idx) && $read_idx > 0 ) {
      $read = $read / $read_idx;
      $read = sprintf( '%.0f', $read * 1000 );
    }
    if ( Xormon::isdigit($write) && Xormon::isdigit($write_idx) && $write_idx > 0 ) {
      $write = $write / $write_idx;
      $write = sprintf( '%.0f', $write * 1000 );
    }

    if ( Xormon::isdigit($read_b)) {
      $data_rate_b = $read_b;
    }
    if (Xormon::isdigit($write_b)){
      if (Xormon::isdigit($data_rate_b)){
        $data_rate_b += $write_b;
      }
      else{
        $data_rate_b = $write_b;
      }
    }
    if ( Xormon::isdigit($read)) {
      $data_rate = $read;
    }
    if (Xormon::isdigit($write)){
      if (Xormon::isdigit($data_rate)){
        $data_rate += $write;
      }
      else{
        $data_rate = $write;
      }
    }
    my $uid = Xormon::create_hash_key($st_serial.$section.$dir);
    $all_items{$section}{$uid} = $dir;
		my $rec = $performance_data{$st_type}{$section}{$uid}{$timestamp} //= {};
    $rec->{cpu_busy}  = $busy_prct;
    $rec->{io_rate_b}  = $io_rate_b;
    $rec->{read_io_b}  = $read_io_b;
    $rec->{write_io_b} = $write_io_b;
    $rec->{read_b}     = $read_b;
    $rec->{write_b}    = $write_b;
    $rec->{io_rate}    = $io_rate;
    $rec->{read_io}    = $read_io;
    $rec->{write_io}   = $write_io;
    $rec->{read}       = $read;
    $rec->{write}      = $write;
    $rec->{data_rate_b} = $data_rate_b;
    $rec->{data_rate}   = $data_rate;
    $rec->{resp_t_r}   = $resp_t_r;
    $rec->{resp_t_w}   = $resp_t_w;
    $rec->{resp_t} = Xormon::calculate_weighted_avg(\@weighted_avg_items);
  }
}

sub process_virtual_volumes {
	my $section = "volume";
  #print Dumper \%data;
  my $vvols = $data{'perf'}{'virtual volumes'} or return;
  foreach my $vvol (sort keys %$vvols) {

    my $dirs = $vvols->{$vvol} or next;
    my ($io_rate,$read,$write,$resp_t_r,$resp_t_w,$resp_t) = (0,0,0,0,0);
    my ($timestamp,$date);
    my @directors;
    my $uid = "";
    my $label = "";

    foreach my $dir (sort keys %$dirs) {
      push @directors,$dir;
      my $times = $dirs->{$dir};

      my ($io_rate_act,$read_act,$write_act);
      my ($resp_t_r_act,$resp_t_w_act);
      my ($io_rate_idx,$read_idx,$write_idx) = (0,0,0);

      foreach my $time_r (sort keys %$times) {
        my $rec = $times->{$time_r};
        next unless Xormon::isdigit($rec->{'LAST_TIMESTAMP'});
        next unless $rec->{'VPD Id'};
        $uid = "";
        $label = "";
        if (defined $rec->{'VPD Id'} && $rec->{'VPD Id'} =~ /:/) {
          $uid = lc((split /:/, $rec->{'VPD Id'})[1]);
        }
        if (defined $rec->{'Virtual Volume'}){$label = $rec->{'Virtual Volume'};}
        if ($uid eq "" || $label eq ""){next;}
        $timestamp = $rec->{'LAST_TIMESTAMP'};
        my $v;

        # io_rate
        $v = $rec->{'fe-lu ops (counts/s)'};
        if (defined $v && Xormon::isdigit($v)) {
          if (Xormon::isdigit($io_rate_act)){
            $io_rate_act += $v;
          }
          else{
            $io_rate_act = $v;
          }
          $io_rate_idx++;
        }

        # read
        $v = $rec->{'fe-lu read (KB/s)'};
        if (Xormon::isdigit($v)) {
          if (Xormon::isdigit($read_act)){
            $read_act += $v;
          }
          else{
            $read_act = $v;
          }
          $read_idx++;

          $logger->info(localtime($time_r)." : $dir : $vvol : read=$v")
            if $cfg->{'metronode_volume_debug'} && $cfg->{'metronode_volume_debug'} eq $vvol;
        }

        # write
        $v = $rec->{'fe-lu write (KB/s)'};
        if (Xormon::isdigit($v)) {
          if (Xormon::isdigit($write_act)){
            $write_act += $v;
          }
          else{
            $write_act = $v;
          }
          $write_idx++;

          $logger->info(localtime($time_r)." : $dir : $vvol : write=$v")
            if $cfg->{'metronode_volume_debug'} && $cfg->{'metronode_volume_debug'} eq $vvol;
        }

        # read latency (2 možné názvy metriky)
        my $lat = $rec->{'fe-lu read-lat recent-average (us)'} // $rec->{'fe-lu read-avglat (us)'};
        if (Xormon::isdigit($lat)) {
          my $r = $rec->{'fe-lu read (KB/s)'};
          if (Xormon::isdigit($resp_t_r_act)){
            $resp_t_r_act += $lat * $r if Xormon::isdigit($r);
          }
          else{
            $resp_t_r_act = $lat * $r if Xormon::isdigit($r);
          }
        }
        # write latency
        $lat = $rec->{'fe-lu write-lat recent-average (us)'} // $rec->{'fe-lu write-avglat (us)'};
        if (Xormon::isdigit($lat)) {
          my $w = $rec->{'fe-lu write (KB/s)'};
          if (Xormon::isdigit($resp_t_w_act)){
            $resp_t_w_act += $lat * $w if Xormon::isdigit($w);
          }
          else{
            $resp_t_w_act = $lat * $w if Xormon::isdigit($w);
          }
        }
        $date      = $rec->{'LAST_TIME'}      if defined $rec->{'LAST_TIME'};
      }
      # director averages
			if (Xormon::isdigit($io_rate_act) && $io_rate_idx > 0) {
        if (Xormon::isdigit($io_rate)){
    		  $io_rate += $io_rate_act / $io_rate_idx;
        }
        else{
          $io_rate = $io_rate_act / $io_rate_idx;
        }
			}
			if (Xormon::isdigit($read_act) && $read_idx > 0) {
        if (Xormon::isdigit($read)){
    		  $read += $read_act / $read_idx;
        }
        else{
          $read = $read_act / $read_idx;
        }
			}
			if (Xormon::isdigit($write_act) && $write_idx > 0) {
        if (Xormon::isdigit($write)){
    		  $write += $write_act / $write_idx;
        }
        else{
          $write = $write_act / $write_idx;
        }

			}
      if (Xormon::isdigit($resp_t_r_act) && Xormon::isdigit($read_act) && $read_idx > 0 && $read_act > 0) {
        if (Xormon::isdigit($resp_t_r)){
          $resp_t_r += ($resp_t_r_act / $read_act) * ($read_act / $read_idx);
        }
        else{
          $resp_t_r = ($resp_t_r_act / $read_act) * ($read_act / $read_idx);
        }
      }

      if (Xormon::isdigit($resp_t_w_act) && Xormon::isdigit($write_act) && $write_idx > 0 && $write_act > 0) {
        if (Xormon::isdigit($resp_t_w)){
          $resp_t_w += ($resp_t_w_act / $write_act) * ($write_act / $write_idx);
        }
        else{
          $resp_t_w = ($resp_t_w_act / $write_act) * ($write_act / $write_idx);
        }
      }
    }

    # final weighted averages
    if (Xormon::isdigit($resp_t_r) && Xormon::isdigit($read) && $read > 0) {
      $resp_t_r = sprintf('%.2f', ($resp_t_r / $read) / 1000);
    } else {
      $resp_t_r = "";
    }

    if (Xormon::isdigit($resp_t_w) && Xormon::isdigit($write) && $write > 0) {
      $resp_t_w = sprintf('%.2f', ($resp_t_w / $write) / 1000);
    } else {
      $resp_t_w = "";
    }
    $io_rate = sprintf('%.0f',$io_rate)        if Xormon::isdigit($io_rate);
    $read    = sprintf('%.0f',$read * 1000)    if Xormon::isdigit($read);
    $write   = sprintf('%.0f',$write * 1000)   if Xormon::isdigit($write);
    my $resp_denominator = "";
    if (Xormon::isdigit($resp_t_r)){
      $resp_t += $resp_t_r * $read;
      $resp_denominator = $read;
    }
    if (Xormon::isdigit($resp_t_w)){
      if (Xormon::isdigit($resp_t)){
        $resp_t += $resp_t_w * $write;
        $resp_denominator += $write;
      }
      else{
       $resp_t = $resp_t_w * $write;
       $resp_denominator = $write;
      }
    }
    if (Xormon::isdigit($resp_t) && Xormon::isdigit($resp_denominator) && $resp_denominator > 0){
      $resp_t = sprintf('%.2f', ($resp_t / $resp_denominator) );
    }

    my $data_rate = "";
    if (Xormon::isdigit($read)){
      $data_rate = $read;
    }
    if (Xormon::isdigit($write)){
      if (Xormon::isdigit($data_rate)){
        $data_rate += $write;
      }
      else{
        $data_rate = $write;
      }
    }
    my $directors = join " ", @directors;
		my $rec = $performance_data{$st_type}{$section}{$uid}{$timestamp} //= {};

		$rec->{io_rate}   = $io_rate;
		$rec->{read}      = $read;
		$rec->{write}     = $write;
		$rec->{resp_t_r}  = $resp_t_r;
		$rec->{resp_t_w}  = $resp_t_w;
		$rec->{data_rate} = $data_rate;
    $rec->{resp_t}    = $resp_t;

    $all_items{$section}{$uid} = $label;


    if ($cfg->{'metronode_volume_debug'} && $cfg->{'metronode_volume_debug'} eq $vvol) {
      $logger->info("$vvol,$uid,$timestamp,$date,$directors,$io_rate,$read,$write,$resp_t_r,$resp_t_w,$data_rate");
    }

  }
  #print Dumper \$performance_data{$st_type}{$section};
}

sub find_timezone {
  if ( exists $data{conf}{cluster}{system_time} ) {
    # Thu Aug 03 14:32:29 UTC 2023
    my ( undef, undef, undef, undef, $tz, undef ) = split(/\s+/, $data{conf}{cluster}{system_time});
    if ( defined $tz && $tz ne '' ) {
      $logger->info("find_timezone: $data{conf}{cluster}{system_time} --> $tz") if $debug;

      my $tz_offset = Xormon::get_tz_offset($tz);
      if ( defined $tz_offset ) {
        # looks like existing TZ offset
        $logger->info("find_timezone: $data{conf}{cluster}{system_time} --> $tz : $tz_offset") if $debug;
        return ($tz, $tz_offset);
      }
    }
  }

  return (undef, undef);
}

sub disconnect{
  if (!$cfg->{'isKeyFile'}){
    if (Xormon::openssh_disconnect( $ssh, 60) == 0){
      if ($connection_test == 0){
        $logger->error("Unable to disconnect from remote machine");
        $logger->error("$ssh");
      }
      else{
        push(@rows_ssh_test,"Unable to disconnect from remote machine\n");
        push(@rows_ssh_test,"$ssh\n");
      }
    }
  }
}

sub check_ssh_connection{
  my $cmd = "LC_ALL=en_US LANG=en_US LC_NUMERIC=en_US date +%Z";
  my @output = cmd($cmd,60,"ARRAY");
  if ($output[0] eq "0"){
    return (0, $output[0]);
  }
	my $scal   = join("", @output);
  return (1, $scal);
}

sub check_api_connection{
  my $result = cmd_api("clusters", "GET", "clusters",1, "");
  if ( $result eq "" ) { return (0, "Clusters is not found"); }
  my $cluster_found      = 0;
  my @available_clusters = ();
  if ( defined $result && ref($result) eq "ARRAY" ) {
    foreach my $var ( @{$result} ) {
      if ( exists $var->{name} && exists $var->{cluster_id} ) {
        if ( $var->{name} eq $cfg->{'cluster'} ) {
          $data{conf}{cluster} = $var;
          $cluster_found       = 1;
          last;
        }
        push( @available_clusters, $var->{name} );
      }
    }
  }
  else {
    $logger->error(Dumper($result));
    return(0,"Cannot find available clusters!");
  }
  if ($cluster_found) {
    return (1,"");
  }
  else{
    return (0,"Cannot find configured cluster \"$cfg->{'cluster'}\"! Available clusters=" . join( ", ", @available_clusters ));
  }
  return (1,"");
}

sub cmd_api{
  my $cmd = shift;
  my $type = shift;
  my $debug_file = shift;
  my $execute = shift;
  my $json = shift;
  if (!defined $type || $type eq ""){$type = "GET";}
  if (!defined $execute || $execute eq ""){
    $execute = 1;
  }
  if (!$execute && defined $debug_file && $debug_file ne "" && -f "$debug_data/$debug_file.json"){
    my $data;
    my $file = "$debug_data/$debug_file.json";
    eval { $data = Xormon::read_json($file); };
    if ($@){
      $logger->error("Read file json $file is failed");
      return 0;
    }
    else{
      return $data;

    }
  }
  my $url = "https://$cfg->{'apiHost'}:$cfg->{'apiPort'}/vplex/v2/$cmd";
  if ($cmd =~ m/\/vplex/ && $cmd =~ m/http/){
    $url = $cmd;
  }
  my $ua = LWP::UserAgent->new(ssl_opts => { SSL_cipher_list => 'DEFAULT:!DH', verify_hostname => 0, SSL_verify_mode => 0 } );
  my $req = HTTP::Request->new( $type => $url );
  $req->header( 'Content-Type'   => 'application/json' );
  $req->header( 'Accept'         => 'application/json' );
  $req->header( 'Connection'     => 'keep-alive' );
  $req->header( 'username' => $cfg->{'apiUsername'} );
  $req->header( 'password' => $cfg->{'apiPassword'});
  if (defined $json && $json ne ""){
    $req->content($json);
  }
  my $res = $ua->request($req);
  if ( ! $res->is_success ) {
    my $st_line = $res->status_line;
    if (!$connection_test){
      $logger->error("API command $url failed");
      $logger->error("Request error $st_line");
      if (defined $json && $json ne ""){
        $logger->error("json body: $json");
      }
    }
    else{
      push(@rows_api_test,"API command $url failed\n");
      push(@rows_api_test,$res->content);
      push(@rows_api_test,"Request error $st_line\n");
      if (defined $json && $json ne ""){
        push(@rows_api_test,"json body : $json\n");
      }

    }
    my $out = $res->content;
    $logger->error($out);
    return 0;
  }
  my $data;
  eval {$data = decode_json( $res->content );};
  if ($@){
    if (!$connection_test){
      $logger->error("Decode json ($url) failed");
      my $out = $res->content;
      $logger->error($out);
    }
    else{
      push(@rows_api_test,"Decode json ($url) failed\n");
      push(@rows_api_test,$res->content);
    }
    return 0;
  }
  if (defined $debug_file && $debug_file ne ""){
    eval {Xormon::save_as_json("$debug_data/$debug_file.json",$data);};
    if ($@){
      $logger->error("Save data to file $debug_data/$debug_file.json failed");
    }
  }
  return $data;
}

sub setup_ssh_connection{
  $scp = "scp -q -o ConnectTimeout=80 -o StrictHostKeyChecking=no -o PreferredAuthentications=publickey -o SendEnv=no -P $cfg->{'sshPort'} $cfg->{'sshUsername'}\@$cfg->{'sshHost'}";
  if (defined $ENV{SSH}){
    $ssh = $ENV{SSH};
  }
  else{
    $ssh = "ssh -q -o ConnectTimeout=80 -o StrictHostKeyChecking=no -o PreferredAuthentications=publickey -o SendEnv=no ";
  }
  if ($cfg->{'isKeyFile'}){
    if (defined $cfg->{"sshKeyFile"}){
      $key_file = $cfg->{"sshKeyFile"};
      if (-f "$key_file"){
        $ssh = $ssh . "-i $key_file -p $cfg->{'sshPort'} $cfg->{'sshUsername'}" . "@" . $cfg->{'sshHost'};
        $scp = "scp -q -i $key_file -o ConnectTimeout=80 -o StrictHostKeyChecking=no -o PreferredAuthentications=publickey -o SendEnv=no -P $cfg->{'sshPort'} $cfg->{'sshUsername'}\@$cfg->{'sshHost'}";
      }
      else{
        $ssh = $ssh . "-p $cfg->{'sshPort'} $cfg->{'sshUsername'}" . "@" . $cfg->{'sshHost'};
      }
    }
    else{
      $ssh = $ssh . "-p $cfg->{'sshPort'} $cfg->{'sshUsername'}" . "@" . $cfg->{'sshHost'};
    }
  }
  else{
    unless ( exists $cfg->{'sshPassword'} )      { $logger->error("Cannot continue, 'sshPassword' is not configured!") && return "error"; }
    $ssh = Xormon::openssh_new(  $cfg->{'sshHost'},  $cfg->{'sshPort'},  $cfg->{'sshUsername'}, $timeout_config, $cfg->{'sshPassword'} );
    if ( !defined $ssh || $ssh eq "" || $ssh =~ m/^Error|^ERROR/ ) {
      if ($connection_test){
        push(@rows_ssh_test,"Error: Unable to connect to remote machine ($storage_name)\n");
      }
      $logger->error("Error: Unable to connect to remote machine ($storage_name)");
      return 0;
    }
  }
  return 1;
}

sub cmd{
  my $cmd = shift;
  my $timeout = shift;
  my $type_data = shift;
  my $out = 0;

  if (!$cfg->{'isKeyFile'}){
		my @out;
		if (defined $type_data && $type_data eq "ARRAY"){
			@out = Xormon::openssh_runcmd( $ssh, $cmd, $timeout, $type_data);
      debug_print("cmd=$cmd ; timeout=$timeout ; type_data=$type_data");
      debug_print(\@out);
			if (@out){$out = $out[0];}
		}
		else{
    	$out = Xormon::openssh_runcmd( $ssh, $cmd, $timeout, $type_data);
      debug_print("cmd=$cmd ; timeout=$timeout ; type_data=" . ($type_data // 'undef'));
      debug_print(\$out);
		}
    $out = "" unless defined $out;
    if ( $out eq "" || $out =~ m/^Error|^ERROR/ ) {
      if ($connection_test){
        push(@rows_ssh_test,"$out\n");
      }
      else{
        $logger->error($out);
      }
      return 0;
    }
		if (defined $type_data && $type_data eq "ARRAY"){return @out;}
    return $out;
  }
  else{
     eval {
    # Set alarm
      debug_print("cmd=$cmd ; timeout=$timeout ; type_data=" . ($type_data // 'undef'));
      my $act_time = localtime();
      local $SIG{ALRM} = sub { die "$act_time: died in SIG ALRM"; };
      alarm($timeout);
      if ($cmd =~ m/^scp/){
        $out = `$cmd 2>&1;echo \$? 2>&1`;
      }
      else{
        $out = `$ssh $cmd 2>&1;echo \$? 2>&1`;
      }
      debug_print(\$out);
      my @parse_output = split("\n",$out);
      my $last = pop(@parse_output);
      if ( $last ne "0" ) {
        $out =~ s/$last/Code: $last/g;
        if ($connection_test){
          push(@rows_ssh_test, "command failed: $cmd (code: $last) " . __FILE__ . ":" . __LINE__ . "\n");
          push(@rows_ssh_test, "$out\n");
        }
        else{
          $logger->error("command failed: $cmd (code: $last) " . __FILE__ . ":" . __LINE__ . "\n");
          $logger->error("$out\n");
        }
        $out = 0;
      }
      else{
        chop $out;
        chop $out;
      }
      alarm(0);
    };
    if ($@) {
      if ( $@ =~ /died in SIG ALRM/ ) {
        my $act_time = localtime();
        if ($connection_test){
          push(@rows_ssh_test,"command timed out in eval after : $timeout seconds\n");
          push(@rows_ssh_test,"ssh command failed: \"$cmd\"\n");
        }
        else{
          $logger->error( "command timed out in eval after : $timeout seconds : " . __FILE__ . ":" . __LINE__ );
          $logger->error( "ssh command failed: \"$cmd\"" );
        }
        return 0;
      }
    }
		if (defined $type_data && $type_data eq "ARRAY"){
			my @data = split("\n",$out);
			return @data;
		}
    return $out;
  }
}
sub download_monitors {
  $logger->info("download_monitors") if $debug;
  my $cmd = "LC_ALL=en_US LANG=en_US LC_NUMERIC=en_US ls -l /var/log/VPlex/$cli_dir/director-*_PERPETUAL_vplex_sys_perf_mon.log /var/log/VPlex/$cli_dir/director-*_VIRTUAL_VOLUMES_PERPETUAL_MONITOR.log";
  my @monitors = cmd($cmd,60, "ARRAY");
  foreach my $line (@monitors) {
    chomp $line;
    #-rw-r--r-- 1 service users 7125568 Jul 12 08:03 /var/log/VPlex/cli/director-1-1-A_PERPETUAL_vplex_sys_perf_mon.log
    #my ( undef, undef, undef, undef, $size, undef, undef, undef, $file ) = split( /\s+/, $line );
		my (undef,undef,undef,undef,$size,undef,undef,undef,$file) = split(/\s+/, $line);
    unless ( defined $size && defined $file ) { $logger->error( "Undefined size and file, skip this monitor line \"$line\" $!" . __FILE__ . ":" . __LINE__ ) && next; }


    my $filename = $file;
    $filename =~ s/^\/var\/log\/VPlex\/$cli_dir\///;

    my $scp_cmd = "scp,$file,$debug_data_performance";
    if ($cfg->{'isKeyFile'}){
      $scp_cmd = "$scp:$file $debug_data_performance";
    }
    my $scp_out = cmd($scp_cmd,120,"");
    if ( -f "$debug_data_performance/$filename" ) {
      my $director = $filename;
      $director =~ s/_VIRTUAL_VOLUMES_PERPETUAL_MONITOR\.log//;
      $director =~ s/_PERPETUAL_vplex_sys_perf_mon\.log//;

      my $file_size = ( stat("$debug_data_performance/$filename") )[9];
      if ( Xormon::isdigit($file_size) && $file_size == 0 ) {
        $logger->error("WARNING : This performance data source is empty! \"$filename\"");
        $logger->error("WARNING : Problem description and fix: http://www.xormon.com/VPLEX-monitor-stopped.htm");
        next;
      }
      my $file_last_stats_time = "";
      if ( $filename =~ m/_VIRTUAL_VOLUMES_PERPETUAL_MONITOR.log$/ ) {
        $file_last_stats_time = "";
        $file_last_stats_time = `grep '^2[0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9] [0-9][0-9]:[0-9][0-9]:[0-9][0-9]\$' "$debug_data_performance/$filename" | tail -1`;
        chomp $file_last_stats_time;
      }
      if ( $filename =~ m/_PERPETUAL_vplex_sys_perf_mon.log$/ ) {
        my $file_last_line = `tail -1 "$debug_data_performance/$filename"`;
        chomp $file_last_line;
        $file_last_stats_time = "";
        ( $file_last_stats_time, undef ) = split( ",", $file_last_line );
      }

      if ( defined $file_last_stats_time && $file_last_stats_time ne '' ) {
        my ( $stat_date, $stat_time ) = split( /\s+/, $file_last_stats_time );
        my ( $year, $mon, $mday )     = split( /-/, $stat_date );
        my ( $hour, $min, $sec )      = split( /:/, $stat_time );
        #my $stat_timestamp = timelocal( $sec, $min, $hour, $mday, $mon - 1, $year );

        my $stat_timestamp;
        if ( defined $tzoffset && $tzoffset ne '' ) {
          $file_last_stats_time .= " $tzoffset";
          $stat_timestamp        = str2time($file_last_stats_time);
          unless ( defined $stat_timestamp ) {
            $stat_timestamp = timelocal( $sec, $min, $hour, $mday, $mon - 1, $year );
          }
        }
        else {
          $stat_timestamp = timelocal( $sec, $min, $hour, $mday, $mon - 1, $year );
        }
        if ( time() - $stat_timestamp > 86400 ) {
          $logger->error("WARNING : Monitor is not updated longer than one day!");
          $logger->error("WARNING : $line");
          $logger->error("WARNING : Problem description and fix: http://www.xormon.com/VPLEX-monitor-stopped.htm");
          next;
        }

        # start time to collect data
        my $start_timestamp = $stat_timestamp - $sample_rate;
        my $start_time      = localtime($start_timestamp);
        $monitors{'DIRECTOR'}{$director}{$filename}{'FILE'}            = "$debug_data_performance/$filename";
        $monitors{'DIRECTOR'}{$director}{$filename}{'START_TIMESTAMP'} = "$start_timestamp";
        $monitors{'DIRECTOR'}{$director}{$filename}{'START_TIME'}      = "$start_time";
        $monitors{'DIRECTOR'}{$director}{$filename}{'LAST_TIMESTAMP'}  = "$stat_timestamp";
        $monitors{'DIRECTOR'}{$director}{$filename}{'LAST_TIME'}       = "$file_last_stats_time";
      }
    }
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
  ( undef, my $active_minute, undef ) = split( ":", $entry_time[3] );
  if ( !-d "$directory/$active_minute" ) {
    mkdir "$directory/$active_minute" || $logger->error( "Cannot mkdir $directory/$active_minute: $!" . __FILE__ . ":" . __LINE__ ) && return 0;
  }
  $debug_data = "$directory/configuration";
  $debug_data_performance = "$directory/$active_minute";

}

sub parse_monitors {
  if ( defined $monitors{DIRECTOR} && $monitors{DIRECTOR} ne '' ) {
    foreach my $director ( sort keys( %{ $monitors{DIRECTOR} } ) ) {
      foreach my $monitor ( sort keys( %{ $monitors{DIRECTOR}{$director} } ) ) {
        my $file            = "";
        my $start_timestamp = "";
        my $last_timestamp  = "";
        my $last_time       = "";

        if ( defined $monitors{'DIRECTOR'}{$director}{$monitor}{'FILE'} && $monitors{'DIRECTOR'}{$director}{$monitor}{'FILE'} ne '' ) {
          $file = $monitors{'DIRECTOR'}{$director}{$monitor}{'FILE'};
        }
        if ( defined $monitors{'DIRECTOR'}{$director}{$monitor}{'START_TIMESTAMP'} && Xormon::isdigit( $monitors{'DIRECTOR'}{$director}{$monitor}{'START_TIMESTAMP'} ) ) {
          $start_timestamp = $monitors{'DIRECTOR'}{$director}{$monitor}{'START_TIMESTAMP'};
        }
        if ( defined $monitors{'DIRECTOR'}{$director}{$monitor}{'LAST_TIMESTAMP'} && Xormon::isdigit( $monitors{'DIRECTOR'}{$director}{$monitor}{'LAST_TIMESTAMP'} ) ) {
          $last_timestamp = $monitors{'DIRECTOR'}{$director}{$monitor}{'LAST_TIMESTAMP'};
        }
        if ( defined $monitors{'DIRECTOR'}{$director}{$monitor}{'LAST_TIME'} && $monitors{'DIRECTOR'}{$director}{$monitor}{'LAST_TIME'} ne '' ) {
          $last_time = $monitors{'DIRECTOR'}{$director}{$monitor}{'LAST_TIME'};
        }

        if ( defined $file && defined $start_timestamp && defined $last_timestamp && defined $last_time ) {
          if ( $monitor =~ m/VIRTUAL_VOLUMES_PERPETUAL_MONITOR\.log$/ ) {
            parse_vvol_monitor( "$director", "$file", "$start_timestamp", "$last_timestamp", "$last_time" );
          }
          if ( $monitor =~ m/PERPETUAL_vplex_sys_perf_mon\.log$/ ) {
            parse_sys_perf_monitor( "$director", "$file", "$start_timestamp", "$last_timestamp", "$last_time" );
          }
        }
      }
    }
  }
  return 1;
}

sub parse_vvol_monitor {
  my $director        = shift;
  my $file            = shift;
  my $start_timestamp = shift;
  my $last_timestamp  = shift;
  my $last_time       = shift;

  if ( -f "$file" ) {
    open( MON, "< $file" ) || $logger->error( "Couldn't open file $file $!" . __FILE__ . ":" . __LINE__ ) && exit;

    my $idx = 0;
    my @header;
    my $perf_timestamp = "";
    my $perf_date      = "";
    my $perf_time      = "";

    while ( my $line = <MON> ) {
      chomp $line;
      $idx++;

      if ( !Xormon::isAscii($line) ) { $logger->error( "Non-ASCII character found in file \"$file\"! Line skipped... " . __FILE__ . ":" . __LINE__ ) && next; }

      # header
      if ( $idx == 1 ) {
        @header = split( ",", $line );
        next;
      }
      # stat time
      if ( $line =~ m/^2[0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9] [0-9][0-9]:[0-9][0-9]:[0-9][0-9]$/ ) {    # statistic time (e.g. 2017-07-12 00:09:08)
        ( $perf_date, $perf_time ) = split( /\s+/, $line );
        my ( $year, $mon, $mday ) = split( /-/, $perf_date );
        my ( $hour, $min, $sec )  = split( /:/, $perf_time );

        $perf_timestamp = timelocal( $sec, $min, $hour, $mday, $mon - 1, $year );
        if ( defined $tzoffset && $tzoffset ne '' ) {
          my $date        = $line . " $tzoffset";
          $perf_timestamp = str2time($date);

          if ( ! defined $perf_timestamp || $perf_timestamp eq '' ) {
            $perf_timestamp = timelocal( $sec, $min, $hour, $mday, $mon - 1, $year );
          }
        }
        else {
          $perf_timestamp = timelocal( $sec, $min, $hour, $mday, $mon - 1, $year );
        }
        next;
      }

      if ( defined $perf_timestamp && Xormon::isdigit($perf_timestamp) && $perf_timestamp > $start_timestamp ) {
        my $value_idx = 0;
        my @values    = split( ",", $line );
        my $vvol_name = "";
        foreach my $value (@values) {
          chomp $value;

          if ( $value_idx == 0 ) {
            $vvol_name = $value;
          }
          $data{'perf'}{'virtual volumes'}{$vvol_name}{$director}{$perf_timestamp}{ $header[$value_idx] } = $value;
          $value_idx++;
        }
        $data{'perf'}{'virtual volumes'}{$vvol_name}{$director}{$perf_timestamp}{'STAT_TIME'}      = "$perf_timestamp : $perf_date $perf_time";
        $data{'perf'}{'virtual volumes'}{$vvol_name}{$director}{$perf_timestamp}{'LAST_TIME'}      = $last_time;
        $data{'perf'}{'virtual volumes'}{$vvol_name}{$director}{$perf_timestamp}{'LAST_TIMESTAMP'} = $last_timestamp;
      }
    }
    close(MON);
  }

  return 1;
}

sub parse_sys_perf_monitor {
  my $director        = shift;
  my $file            = shift;
  my $start_timestamp = shift;
  my $last_timestamp  = shift;
  my $last_time       = shift;

  if ( -f "$file" ) {
    open( MON, "< $file" ) || $logger->error( "Couldn't open file $file $!" . __FILE__ . ":" . __LINE__ ) && exit;

    my $idx = 0;
    my @header;
    my $perf_timestamp = "";
    my $perf_date      = "";
    my $perf_time      = "";

    while ( my $line = <MON> ) {
      chomp $line;
      $idx++;

      if ( !Xormon::isAscii($line) ) { $logger->error( "Non-ASCII character found in file \"$file\"! Line skipped... " . __FILE__ . ":" . __LINE__ ) && next; }

      # header
      if ( $idx == 1 ) {
        @header = split( ",", $line );
        next;
      }
      # stat time
      #my ( $stat_time, undef ) = split( ",", $line );    # 2017-07-14 06:12:43,1500012763372,0,0,39525,42924,...
      my ( $stat_time, $perf_timestamp ) = split( ",", $line );    # 2017-07-14 06:12:43,1500012763372,0,0,39525,42924,...

      ( $perf_date, $perf_time ) = split( /\s+/, $stat_time );
      my ( $year, $mon, $mday ) = split( /-/, $perf_date );
      my ( $hour, $min, $sec )  = split( /:/, $perf_time );

      #$perf_timestamp = timelocal( $sec, $min, $hour, $mday, $mon - 1, $year );
      $perf_timestamp = int($perf_timestamp/1000); # from ms to sec

      if ( defined $perf_timestamp && Xormon::isdigit($perf_timestamp) && $perf_timestamp > $start_timestamp ) {

        #print "$file : $perf_date : $perf_time\n";

        my $value_idx = 0;
        my @values    = split( ",", $line );
        my $vvol_name = "";
        foreach my $value (@values) {
          chomp $value;

          if ( $value_idx == 0 ) {
            $vvol_name = $value;
          }
          $data{'perf'}{$director}{'director'}{$perf_timestamp}{ $header[$value_idx] } = $value;
          $value_idx++;
        }
        $data{'perf'}{$director}{'director'}{$perf_timestamp}{'STAT_TIME'}      = "$perf_timestamp : $perf_date $perf_time";
        $data{'perf'}{$director}{'director'}{$perf_timestamp}{'LAST_TIME'}      = $last_time;
        $data{'perf'}{$director}{'director'}{$perf_timestamp}{'LAST_TIMESTAMP'} = $last_timestamp;
      }
    }

    close(MON);
  }

  return 1;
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
      $arch{wwn} = Xormon::formatWWN($configuration_data{$uid}{'lun_id'});
    }
    if ($type eq "feport" && defined $configuration_data{$uid}{wwn}){
      # WWN for mapping
      $arch{wwn} = Xormon::formatWWN($configuration_data{$uid}{wwn});
    }
    #push(@{$arch{parents}},$cfg->{'uuid'});
    push(@architecture, \%arch);

  }

  #save configuration
  my @keys = ("serial", "version", "node_name", "apiVersion", "id", "ip_address", "model", "cluster_name" );
  foreach my $key (@keys){
    if (defined $cfg->{$key}){
      $configuration_data{$cfg->{'uuid'}}{$key} = $cfg->{$key};
    }
  }
  $configuration_data{$cfg->{'uuid'}}{health_status} = encode_json(\%health_status);
  # ip_address
  if (!defined $configuration_data{$cfg->{'uuid'}}{'ip_address'}){
    my %uniq;
    @uniq{ ($cfg->{'apiHost'}, $cfg->{'sshHost'}) } = ();
    $configuration_data{$cfg->{'uuid'}}{'ip_address'} = join(",", keys %uniq);
  }
  delete_unnecessary_items();
  my $rc = $xormon->saveArchitecture(\@architecture);
  my $status_architecture = get_status($rc, "saveArchitecture");
  #$logger->info("Task for saveArchitecture ".$cfg->{hostalias}." is done. Status: $status");

  $rc = $xormon->saveConfJSON(\%configuration_data);
  my $status_configuration = get_status($rc, "saveConfJSON (configuration)");

  $rc = $xormon->saveStatus(\@health_status_global);
  my $status_health = get_status($rc, "health status");

  return ($status_architecture, $status_configuration, $status_health);
}

sub delete_unnecessary_items{
  foreach my $uid (keys %configuration_data){
    if ($uid eq $cfg->{'uuid'} ){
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

sub delete_empty_metrics{
  my $first_time = "";
  foreach my $type (keys %{$performance_data{$st_type}}){
    foreach my $uid (keys %{$performance_data{$st_type}{$type}}){
      foreach my $time (keys %{$performance_data{$st_type}{$type}{$uid}}){
        #if ($type eq "pool" || $type eq "volume"){
        #  my $count = scalar keys %{ $performance_data{$st_type}{$type}{$uid}{$time} };
        #  if ($count < 8){delete $performance_data{$st_type}{$type}{$uid}{$time};next;}
        #}
        if ($first_time eq "" && Xormon::isdigit($time)){
          $first_time = $time;
        }
        if (Xormon::isdigit($first_time) && Xormon::isdigit($time) && $time < $first_time){
          $first_time = $time;
        }
        foreach my $item (keys %{$performance_data{$st_type}{$type}{$uid}{$time}}){
          if (!Xormon::isdigit($performance_data{$st_type}{$type}{$uid}{$time}{$item}) || $performance_data{$st_type}{$type}{$uid}{$time}{$item} < 0){
            if ($type eq "host"){next;} ### added hosts without performance data
            delete $performance_data{$st_type}{$type}{$uid}{$time}{$item};
          }
          if ($item =~ m/numerator|denominator/){
            delete $performance_data{$st_type}{$type}{$uid}{$time}{$item};
          }
        }

      }
      if (!keys %{$performance_data{$st_type}{$type}{$uid}}){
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

sub set_data_pool{
  my $section     = "pool";
  my $pool_id = "array_total";
  my $pool_uid = Xormon::create_hash_key($st_serial.$section.$pool_id);
  my @sections = ("director", "volume");
  foreach my $section_volume (@sections){
    my @items = ("read","write","data_rate");
    if ($section_volume eq "director"){
      @items = ("io_rate", "read_io", "write_io", "resp_t_r", "resp_t_w", "resp_t");
    }
    foreach my $uid (keys %{$performance_data{$st_type}{$section_volume}}){
      foreach my $timestamp (keys %{$performance_data{$st_type}{$section_volume}{$uid}}){
        foreach my $item (@items){
          my $value = $performance_data{$st_type}{$section_volume}{$uid}{$timestamp}{$item};
          my $io_rate = $performance_data{$st_type}{$section_volume}{$uid}{$timestamp}{io_rate};
          if ($item eq "resp_t_r"){
            if (Xormon::isdigit($performance_data{$st_type}{$section_volume}{$uid}{$timestamp}{read_io})){
              $io_rate = $performance_data{$st_type}{$section_volume}{$uid}{$timestamp}{read_io};
            }
            else{
              undef $io_rate;
            }
          }
          if ($item eq "resp_t_w"){
            if (Xormon::isdigit($performance_data{$st_type}{$section_volume}{$uid}{$timestamp}{write_io})){
              $io_rate = $performance_data{$st_type}{$section_volume}{$uid}{$timestamp}{write_io};
            }
            else{
              undef $io_rate;
            }
          }
          if (Xormon::isdigit($value)){
            if ($item =~ m/resp/){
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
  my @items = ("resp_t_r", "resp_t_w", "resp_t");
  foreach my $id (keys %{$performance_data{$st_type}{$section}}){
    foreach my $timestamp (keys %{$performance_data{$st_type}{$section}{$id}}){
      foreach my $item (@items){
        my $numerator = $performance_data{$st_type}{$section}{$id}{$timestamp}{"numerator_$item"};
        my $denominator = $performance_data{$st_type}{$section}{$id}{$timestamp}{"denominator_$item"};
        if (Xormon::isdigit($numerator) && Xormon::isdigit($denominator)){
          if ($denominator == 0){
            $performance_data{$st_type}{$section}{$id}{$timestamp}{$item} = 0;
          }
          else{
            $performance_data{$st_type}{$section}{$id}{$timestamp}{$item} = round($numerator / $denominator,3);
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
  foreach my $id (keys %{$performance_data{$st_type}{$section}}){
    foreach my $timestamp (keys %{$performance_data{$st_type}{$section}{$id}}){
      my $count = scalar keys %{ $performance_data{$st_type}{$section}{$id}{$timestamp} };
      if ($count < 8){
        delete $performance_data{$st_type}{$section}{$id}{$timestamp};
        last;
      }
    }
  }
  ### add capacity
  my ($capacity_total, $capacity_used, $capacity_free) = get_capacity();
  if (!defined $performance_data{$st_type}{$section}{$pool_uid}){return;}
  foreach my $timestamp (keys %{$performance_data{$st_type}{$section}{$pool_uid}}){
    $performance_data{$st_type}{$section}{$pool_uid}{$timestamp}{"capacity_total"} = $capacity_total;
    $performance_data{$st_type}{$section}{$pool_uid}{$timestamp}{"capacity_used"} = $capacity_used;
    $performance_data{$st_type}{$section}{$pool_uid}{$timestamp}{"capacity_free"} = $capacity_free;
  }
  #print Dumper \$performance_data{$st_type}{$section};
}

sub set_data_pool_conf{

  my $section = "pool";
  my $uid = Xormon::create_hash_key($st_serial.$section."array_total");
  $configuration_data{$uid}{TYPE} = $section;
  $configuration_data{$uid}{label} = "array_total";
  my ($capacity_total, $capacity_used, $capacity_free) = get_capacity();
  $configuration_data{$uid}{'capacity_total'} = $capacity_total;
  $configuration_data{$uid}{'capacity_used'} = $capacity_used;
  $configuration_data{$uid}{'capacity_free'} = $capacity_free;
}

sub set_data_host_conf{
  my $section = "host";
  foreach my $uid ( grep { ($configuration_data{$_}{TYPE} // '') eq $section } keys %configuration_data) {
    #print Dumper \$configuration_data{$uid};
    if (!defined $configuration_data{$uid}{volumes} || ref($configuration_data{$uid}{volumes}) ne "ARRAY"){next;}
    foreach my $volume (@{$configuration_data{$uid}{volumes}}){
      if (defined $performance_data{$st_type}{'volume'}{$volume}){
        push(@{$configuration_data{$uid}{children}},$volume);
      }
    }
    delete $configuration_data{$uid}{volumes};
  }
}

sub set_data_host{
  my $section = "host";
  my %volumes;
  foreach my $uid ( grep { ($configuration_data{$_}{TYPE} // '') eq $section } keys %configuration_data) {
    if (!defined $configuration_data{$uid}{volumes} || ref($configuration_data{$uid}{volumes}) ne "ARRAY"){
      next;
    }
    foreach my $volume (@{$configuration_data{$uid}{volumes}}){
      push(@{$volumes{$volume}{hosts}},$uid);
    }
  }
  my $section_volume = "volume";
  my @items = ("io_rate", "data_rate", "read", "write", "resp_t_r", "resp_t_w", "resp_t");
  foreach my $uid (keys %{$performance_data{$st_type}{$section_volume}}){
    foreach my $timestamp (keys %{$performance_data{$st_type}{$section_volume}{$uid}}){
      foreach my $item (@items){
        my $value = $performance_data{$st_type}{$section_volume}{$uid}{$timestamp}{$item};
        my $io_rate = $performance_data{$st_type}{$section_volume}{$uid}{$timestamp}{io_rate};
        if (Xormon::isdigit($value)){
          if (defined $volumes{$uid} && defined $volumes{$uid}{hosts}){
            foreach my $uid_host (@{$volumes{$uid}{hosts}}){
              if ($item =~ m/resp_t/){
                if (defined $performance_data{$st_type}{$section} && defined $performance_data{$st_type}{$section}{$uid_host} && defined $performance_data{$st_type}{$section}{$uid_host}{$timestamp} && defined $performance_data{$st_type}{$section}{$uid_host}{$timestamp}{"numerator_$item"}){
                  if (Xormon::isdigit($io_rate)){
                    $performance_data{$st_type}{$section}{$uid_host}{$timestamp}{"numerator_$item"} = $performance_data{$st_type}{$section}{$uid_host}{$timestamp}{"numerator_$item"} + ($value * $io_rate);
                    $performance_data{$st_type}{$section}{$uid_host}{$timestamp}{"denominator_$item"} = $performance_data{$st_type}{$section}{$uid_host}{$timestamp}{"denominator_$item"} + $io_rate;
                  }
                }
                else{
                  if (Xormon::isdigit($io_rate)){
                    $performance_data{$st_type}{$section}{$uid_host}{$timestamp}{"numerator_$item"} = $value * $io_rate;
                    $performance_data{$st_type}{$section}{$uid_host}{$timestamp}{"denominator_$item"} = $io_rate;
                  }
                }
                next;
              }
              if (defined $performance_data{$st_type}{$section} && defined $performance_data{$st_type}{$section}{$uid_host} && defined $performance_data{$st_type}{$section}{$uid_host}{$timestamp} && defined $performance_data{$st_type}{$section}{$uid_host}{$timestamp}{$item}){
                $performance_data{$st_type}{$section}{$uid_host}{$timestamp}{$item} = $performance_data{$st_type}{$section}{$uid_host}{$timestamp}{$item} + $value;
              }
              else{
                $performance_data{$st_type}{$section}{$uid_host}{$timestamp}{$item} = $value;
              }
            }
          }
        }
      }
    }
  }
  @items = ("resp_t_r", "resp_t_w", "resp_t");
  foreach my $id (keys %{$performance_data{$st_type}{$section}}){
    foreach my $timestamp (keys %{$performance_data{$st_type}{$section}{$id}}){
      foreach my $item (@items){
        my $numerator = $performance_data{$st_type}{$section}{$id}{$timestamp}{"numerator_$item"};
        my $denominator = $performance_data{$st_type}{$section}{$id}{$timestamp}{"denominator_$item"};
        if (Xormon::isdigit($numerator) && Xormon::isdigit($denominator)){
          if ($denominator == 0){
            $performance_data{$st_type}{$section}{$id}{$timestamp}{$item} = 0;
          }
          else{
            $performance_data{$st_type}{$section}{$id}{$timestamp}{$item} = round($numerator / $denominator,3);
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
  ### Added hosts without perf data
  foreach my $uid ( grep { ($configuration_data{$_}{TYPE} // '') eq $section } keys %configuration_data) {
    if (!defined $performance_data{$st_type}{$section}{$uid} || !keys %{ $performance_data{$st_type}{$section}{$uid}}){
      foreach my $item (@items){
        $performance_data{$st_type}{$section}{$uid}{time()}{$item} = "";
      }
    }
  }
}


sub get_capacity{

  my $unclaim_disk = "";
  my $claim_disk   = "";
  my $used_st_vol  = "";
  foreach my $cap_timestamp ( sort { $b <=> $a } keys %cluster_capacity ) {
    if ( ( time() - $cap_timestamp ) > 10800 ) { # max 3 hour old info
      $logger->error("Capacity stats for cluster are older than 3 hours. Follow this docu to fix it: https://xormon.com/EMC-MetroNode-Capacity.php") && last;
    }

    if ( exists $cluster_capacity{$cap_timestamp}{'Unclaimed disk capacity (GiB)'} ) {
      if ( Xormon::isdigit($cluster_capacity{$cap_timestamp}{'Unclaimed disk capacity (GiB)'}) ) {
        $unclaim_disk = $cluster_capacity{$cap_timestamp}{'Unclaimed disk capacity (GiB)'};
      }
      elsif ( $cluster_capacity{$cap_timestamp}{'Unclaimed disk capacity (GiB)'} eq "nan" ) {
        $unclaim_disk = 0;
      }
    }
    if ( exists $cluster_capacity{$cap_timestamp}{'Claimed disk capacity(GiB)'} ) {
      if ( Xormon::isdigit($cluster_capacity{$cap_timestamp}{'Claimed disk capacity(GiB)'}) ) {
        $claim_disk = $cluster_capacity{$cap_timestamp}{'Claimed disk capacity(GiB)'};
      }
      elsif ( $cluster_capacity{$cap_timestamp}{'Claimed disk capacity(GiB)'} eq "nan" ) {
        $claim_disk = 0;
      }
    }
    if ( exists $cluster_capacity{$cap_timestamp}{'Used storage-volume capacity (GiB)'} ) {
      if ( Xormon::isdigit($cluster_capacity{$cap_timestamp}{'Used storage-volume capacity (GiB)'}) ) {
        $used_st_vol = $cluster_capacity{$cap_timestamp}{'Used storage-volume capacity (GiB)'};
      }
      elsif ( $cluster_capacity{$cap_timestamp}{'Used storage-volume capacity (GiB)'} eq "nan" ) {
        $used_st_vol = 0;
      }
    }
    last; # get only last values
  }
  # Total = Unclaimed disk c. + Claimed disk c. + Used storage-volume c
  # Used  = Used storage-volume capacity (GiB)
  # Free  = Capacity (total) - Used

  my $cap_tot  = "";
  my $cap_used = "";
  my $cap_free = "";
  if ( Xormon::isdigit($unclaim_disk) && Xormon::isdigit($claim_disk) && Xormon::isdigit($used_st_vol) ) {
    $cap_tot  = Xormon::returnBytes($unclaim_disk + $claim_disk + $used_st_vol, "GiB");
    $cap_used = Xormon::returnBytes($used_st_vol, "GiB");
    $cap_free = $cap_tot - $cap_used;
  }
  return ($cap_tot, $cap_used, $cap_free);
}


sub set_data_device{
  my $section = "pool";
  my $section_ref = $performance_data{$st_type}{$section};
  foreach my $uid (keys %$section_ref) {
    my $uid_ref = $section_ref->{$uid};
    foreach my $time (keys %$uid_ref) {
      my $time_ref = $uid_ref->{$time};
      foreach my $metric (keys %$time_ref){
        $performance_data{$st_type}{"device"}{$st_serial}{$time}{$metric} = $time_ref->{$metric};
      }
    }
  }
}

sub set_subsystems_from_perf{
  foreach my $section (keys %all_items){
    foreach my $uid (keys %{$all_items{$section}}){
      if (!defined $configuration_data{$uid}){
        $configuration_data{$uid}{label} = $all_items{$section}{$uid};
        $configuration_data{$uid}{'TYPE'} = $section;
        if ($section eq "volume"){
          $configuration_data{$uid}{'lun_id'} = $uid;
        }
      }
    }
  }
}

sub check_ssh_user{
  my $cmd = "LC_ALL=en_US LANG=en_US LC_NUMERIC=en_US id";
  my $output = cmd($cmd,60,"");
  if ($output =~ m/Error/ || $output eq "0" || $output !~ m/$cfg->{sshUsername}/){
    if ($output !~ m/$cfg->{sshUsername}/){
      if ($connection_test){
        push(@rows_ssh_test,"Username from cmd: $cmd output : $output is not same as username in form username=$cfg->{'sshUsername'}\n");
      }
      else{
        $logger->error("Username from cmd: $cmd output : $output is not same as username in form username=$cfg->{'sshUsername'}");
      }
    }
    return 0;
  }
	return 1;
}

sub get_hosts {
  $logger->info("get_hosts") if $debug;
  my $section = "host";
  my $out = cmd_api("clusters/$cfg->{'cluster'}/exports/storage_views", "GET", "storage_views", 1);
  if ( defined $out && $out ne 0 ) {
    #$data{conf}{hosts} = $out;
    # hosts mapping
    if ( ref($out) eq "ARRAY" ) {
      foreach my $var ( @{$out} ) {
        if ( exists $var->{name} && $var->{virtual_volumes} && ref( $var->{virtual_volumes} ) eq "ARRAY" ) {
          my $uid = Xormon::create_hash_key($st_serial.$section.$var->{name});
          $configuration_data{$uid}{label} = $var->{name};
          $configuration_data{$uid}{TYPE} = $section;
          foreach my $vol_var ( @{ $var->{virtual_volumes} } ) {
            if ( exists $vol_var->{vpd_id}) {
              my $uid_vol = (split /:/, $vol_var->{'vpd_id'})[1];
              if (!defined $uid_vol || $uid_vol eq ""){next;}
              $uid = lc($uid);
              push(@{$configuration_data{$uid}{volumes}},$uid_vol);
            }
          }
        }
      }
    }
  }
  return 1;
}

sub get_volumes_conf {
  $logger->info("get_volumes_conf") if $debug;

  # virtual_volumes
  my $out = cmd_api("clusters/$cfg->{'cluster'}/virtual_volumes", "GET", "virtual_volumes", 1);
  if ( defined $out && $out ne "0" ) {
    $data{conf}{virtual_volumes} = $out;
  }
  undef $out;

  # distributed_virtual_volumes
  $out = cmd_api("distributed_storage/distributed_virtual_volumes", "GET", "distributed_virtual_volumes", 1);
  if ( defined $out && $out ne "0") {
    $data{conf}{distributed_virtual_volumes} = $out;
  }
  return 1;
}

sub get_versions {
  $logger->info("get_versions") if $debug;
  my $out = cmd_api("versions", "GET", "versions", 1);
  if ( defined $out && $out ne "0") {
    $data{conf}{versions} = $out;
  }

  return 1;
}

sub get_system_config {
  $logger->info("get_system_config") if $debug;
  my $out = cmd_api("system_config", "GET", "system_config", 1);
  if ( defined $out && $out ne "0") {
    $data{conf}{system_config} = $out;
  }

  return 1;
}

sub download_capacity{
  $logger->info("download_capacity") if $debug;

  my $ssh_cmd = "LC_ALL=en_US LANG=en_US LC_NUMERIC=en_US ls -l /var/log/VPlex/$cli_dir/reports/Capacity*csv";
  my @files = cmd($ssh_cmd,600,"ARRAY");
  if ( $debug ) {
    $logger->info("SSH cmd: $ssh_cmd");
    $logger->info(Dumper(\@files));
  }
  my $cap_cluster_found = 0;

  foreach my $line (@files) {
    chomp $line;

    #-rw-r--r-- 1 service users 7125568 Jul 12 08:03 /var/log/VPlex/cli/reports/CapacityClusters.csv

    my ( undef, undef, undef, undef, $size, undef, undef, undef, $file ) = split( /\s+/, $line );

    unless ( defined $size && defined $file ) { $logger->error( "Undefined size and file, skip this CSV file line \"$line\" $!" . __FILE__ . ":" . __LINE__ ) && next; }
    unless ( $file =~ m/Capacity.*\.csv$/ )   { $logger->error( "An unsupported file has been found, skip this CSV file line \"$line\" $!" . __FILE__ . ":" . __LINE__ ) && next; }

    my $filename = $file;
    $filename =~ s/^\/var\/log\/VPlex\/$cli_dir\/reports\///;

    #if ( $filename eq "CapacityClusters.csv" )        { $cap_cluster_found++; }
    #if ( $filename eq "CapacityClustersVolumes.csv" ) { $cap_volumes_found++; }

    if ( $filename eq "CapacityClusters.csv" ) { # download only this file
      $cap_cluster_found++;
      #print "$file\n";
      my $scp_cmd = "scp,$file,$debug_data";
      if ($cfg->{'isKeyFile'}){
        $scp_cmd = "$scp:$file $debug_data";
      }
      my $scp_out = cmd($scp_cmd,120,"");
      if ( $debug ) {
        $logger->info($scp_cmd);
        $logger->info($scp_out);
      }
      unless ( -f "$debug_data/$filename" ) {
        $logger->error( "Something wrong with SCP! File \"$debug_data/$filename\" does not exists... $!" . __FILE__ . ":" . __LINE__ );
      }
    }
  }

  if ( $cap_cluster_found == 0 ) { $logger->error( "CapacityClusters.csv has not been found! Follow this docu: https://xormon.com/EMC-MetroNode-Capacity.php" . __FILE__ . ":" . __LINE__ ); }
  return 1;

}

sub set_data_volume_conf{
  my $section = "volume";
  my $parent_pool = Xormon::create_hash_key($st_serial."pool"."array_total");
  if ( exists $data{conf}{virtual_volumes} && ref( $data{conf}{virtual_volumes} ) eq "ARRAY" ) {
    foreach my $var ( @{ $data{conf}{virtual_volumes} } ) {
      if ( exists $var->{name} ) {
        # test if there are stats for this volume, if not then skip this volume
        unless ( exists $data{'perf'}{'virtual volumes'}{ $var->{name} } ) {
          if ($debug) {
            $logger->error( "Couldn't find stats for this volume \"$var->{name}\"! Volume excluded from conf file..." . __FILE__ . ":" . __LINE__ ) && next;
          }
          else {
            next;
          }
        }
        if (!defined $var->{vpd_id} || $var->{vpd_id} eq ""){next;} ### volume uid
        my $uid = (split /:/, $var->{'vpd_id'})[1];
        if (!defined $uid || $uid eq ""){next;}
        $uid = lc($uid);
        $configuration_data{$uid}{TYPE} = $section;
        $configuration_data{$uid}{label} = $var->{name};
        $configuration_data{$uid}{'lun_id'} = $uid;
        push(@{$configuration_data{$uid}{parents}}, $parent_pool);
        if (Xormon::isdigit($var->{capacity})) {
          $configuration_data{$uid}{"capacity_total"} = $var->{capacity};
        }
        if (defined $var->{'health_state'}){
          $configuration_data{$uid}{status} = $var->{'health_state'};
        }
        if (defined $var->{'health_indications'} && ref($var->{'health_indications'}) eq "ARRAY"){
          $configuration_data{$uid}{description} = join(", ", @{$var->{'health_indications'}});
        }
      }
    }
  }
  # distributed_virtual_volumes
  if ( exists $data{conf}{distributed_virtual_volumes} && ref( $data{conf}{distributed_virtual_volumes} ) eq "ARRAY" ) {
    foreach my $var ( @{ $data{conf}{distributed_virtual_volumes} } ) {
      #print Dumper \$var;
      if ( exists $var->{name} ) {
        # test if there are stats for this volume, if not then skip this volume
        # volume without stats can be exported only on the second cluster, that's why such volume must be skipped here
        unless ( exists $data{'perf'}{'virtual volumes'}{ $var->{name} } ) {
          if ($debug) {
            $logger->error( "Couldn't find stats for this volume \"$var->{name}\"! Volume excluded from conf file..." . __FILE__ . ":" . __LINE__ ) && next;
          }
          else {
            next;
          }
        }
        if (!defined $var->{vpd_id} || $var->{vpd_id} eq ""){next;} ### volume uid
        my $uid = (split /:/, $var->{'vpd_id'})[1];
        if (!defined $uid || $uid eq ""){next;}
        $uid = lc($uid);
        $configuration_data{$uid}{TYPE} = $section;
        $configuration_data{$uid}{label} = $var->{name};
        $configuration_data{$uid}{'lun_id'} = $uid;
        push(@{$configuration_data{$uid}{parents}}, $parent_pool);
        if (Xormon::isdigit($var->{capacity})) {
          $configuration_data{$uid}{"capacity_total"} = $var->{capacity};
        }
        if (defined $var->{'health_state'}){
          $configuration_data{$uid}{status} = $var->{'health_state'};
        }
        if (defined $var->{'health_indications'} && ref($var->{'health_indications'}) eq "ARRAY"){
          $configuration_data{$uid}{description} = join(", ", @{$var->{'health_indications'}});
        }
        #my $capacity             = ( exists $var->{capacity} )             ? sprintf( '%.4f', $var->{capacity} / 1024 / 1024 / 1024 ) : "";    # GB
        #my $health_state         = ( exists $var->{health_state} )         ? $var->{health_state}                                     : "";
        #my $operational_status   = ( exists $var->{operational_status} )   ? $var->{operational_status}                               : "";
      }
    }
  }
  ### add capacity to perf data
  foreach my $uid (keys %{$performance_data{$st_type}{$section}}){
    my $perf = $performance_data{$st_type}{$section}{$uid};
    foreach my $timestamp (keys %{$perf}){
      my $row = $perf->{$timestamp};
      if (defined $configuration_data{$uid} && Xormon::isdigit($configuration_data{$uid}{'capacity_total'})){
        $row->{'capacity_total'} = $configuration_data{$uid}{'capacity_total'};
      }
    }
  }
}

sub parse_capacity_files {
  $logger->info("parse_capacity_files") if $debug;

  my $cap_cluster_file = "$debug_data/CapacityClusters.csv";
  #my $cap_volumes_file = "$monitors_dir/CapacityClustersVolumes.csv";

  if ( -f $cap_cluster_file ) {
    open( my $file, "<$cap_cluster_file" ) || $logger->error( "Couldn't open file $cap_cluster_file $!" . __FILE__ . ":" . __LINE__ ) && return;
    my @lines = <$file>;
    close($file);
    my @header = ();
    my $idx    = 0;

    #print "$cap_cluster_file:\n" if $debug;
    foreach (@lines) {
      chomp $_;
      $idx++;

      if ( $idx == 1 ) {
        @header = split( /,\s*/, $_ );
        next;
      }
      #print "$_\n" if $debug;
      my @values    = split( /,\s*/, $_ );
      my $value_idx = 0;
      my $date      = "";
      my $timestamp = "";

      foreach my $value (@values) {
        if ( defined $header[$value_idx] && $header[$value_idx] ne '' ) {
          if ( $header[$value_idx] eq "Time" && $value ne '' ) {
            $date = $value;

            #2023-12-22 15:05:00
            my ( $act_date, $act_time ) = split( /\s+/, $_ );
            my ( $year, $mon, $mday ) = split( /-/, $act_date );
            my ( $hour, $min, $sec )  = split( /:/, $act_time );

            #$timestamp = timelocal( $sec, $min, $hour, $mday, $mon - 1, $year );
            if ( defined $tzoffset && $tzoffset ne '' ) {
              $date      .= " $tzoffset";
              $timestamp = str2time($date);

              if ( ! defined $timestamp || $timestamp eq '' ) {
                #print "1. timelocal( $sec, $min, $hour, $mday, $mon - 1, $year )\n" if $debug;
                $timestamp = timelocal( $sec, $min, $hour, $mday, $mon - 1, $year );
              }
            }
            else {
              #print "2. timelocal( $sec, $min, $hour, $mday, $mon - 1, $year )\n" if $debug;
              $timestamp = timelocal( $sec, $min, $hour, $mday, $mon - 1, $year );
            }
          }
          if ( $header[$value_idx] eq "Cluster" ) {
            if ( $value ne $cfg->{'cluster'} ) {
              $date      = "";
              $timestamp = "";
              last;
            }
          }
          if ( defined $timestamp && $timestamp ne '' ) {
            $cluster_capacity{$timestamp}{ $header[$value_idx] } = $value;
            $cluster_capacity{$timestamp}{date}                  = $date;

          }
        }
        $value_idx++;
      }
    }
  }
  return 1;
}

sub set_data_device_conf{

  ### version
  if ( exists $data{conf}{versions} && ref( $data{conf}{versions} ) eq "ARRAY" ) {
    foreach my $var ( @{ $data{conf}{versions} } ) {
      if ( exists $var->{name} && $var->{name} eq "Product Version" && exists $var->{version} ) {
        $cfg->{version} = $var->{version};
        last;
      }
    }
  }

  ### model
  if ( exists $data{conf}{system_config}{hardware_type} && $data{conf}{system_config}{hardware_type} ne '' ) { $cfg->{model} = $data{conf}{system_config}{hardware_type}; }

  if ( exists $data{conf}{cluster} ) {
    my $var = $data{conf}{cluster};
    foreach my $key ( "name", "cluster_id", "system_time", "top_level_assembly", "ip_address","operational_status" ) {
      if ( exists $var->{$key} ) {
        if ($key eq "top_level_assembly"){
          $cfg->{serial} = $var->{$key};
          next;
        }
        if ($key eq "name"){
          $cfg->{"cluster_name"} = $var->{$key};
          my $names = get_director_names();
          if ($names ne ""){
            $cfg->{"node_name"} = $names;
          }
          else{
            $cfg->{"node_name"} = $var->{$key};
          }
          next;
        }
        $cfg->{$key} = $var->{$key};
      }
    }
  }
}

sub get_director_names{
  my $section = "director";
  my $labels = "";
  foreach my $uid ( grep { ($configuration_data{$_}{TYPE} // '') eq $section } keys %configuration_data) {
    if (defined $configuration_data{$uid}{label}){
      $labels .= $configuration_data{$uid}{label} . ", ";
    }
  }
  if ($labels ne ""){$labels = substr($labels, 0, -2);}
  return $labels;
}

sub debug_print{
  my $output = shift;
  if ($debug){
    my $text = ref($output) eq 'ARRAY' ? join("\n", @$output) : ref($output) ? Dumper($output) : $output;
    $logger->info("Debug: $text");
    print "Debug: $text\n";
    if ($output =~ "Starting script"){
      $logger->info("Debug: " . Dumper($cfg));
      print Dumper $cfg;
    }
  }
}

1;