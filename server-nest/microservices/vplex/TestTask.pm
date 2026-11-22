package TestTask;
use lib '.';                                         #Tasks
use strict;
use warnings;

use parent 'Task';

use Test;
use Data::Dumper;
use VPLEX;
# TestTask class to handle 'test' tasks
# This class extends the Task base class

# The execute method for the TestTask
# It handles the specific logic for testing connections
sub execute {
  my ($self) = @_;
  my $cfg = $self->{data}->{data};
  my $test = Test->new($self->{client});

  $self->log("Task '$self->{data}->{task}' for " . $self->{data}->{data}->{hostalias} . " successfuly started.");

  my @variables = ('hostcfg_id','hostalias','apiHost','sshHost','apiUsername','apiPassword','sshUsername','sshPort','apiPort','cluster');
  if (!$cfg->{'isKeyFile'}){
    push(@variables,"sshPassword");
  }
  else{
    if (defined $cfg->{'sshKeyFile'} && $cfg->{'sshKeyFile'} ne ""){
      push(@variables,"sshKeyFile");
    }
  }
  foreach my $variable (@variables){
    unless ( exists $cfg->{$variable} ){
      $test->addSection("Validation of variables", 0 , "Cannot continue, $variable is not configured!");
      return $self->stop_test($test);
    }
  }
  $test->addSection("Validation of variables", 1 , "");


  if (!$cfg->{'isKeyFile'}){
    ### Check module perl-IO-Tty
    my $module     = "IO::Tty";
    my $module_def = 1;
    eval "use $module; 1" or $module_def = 0;
    if (!$module_def ) {
      $test->addSection("Check module perl-IO-Tty", 0 , "ERROR: perl-IO-Tty is not installed, install it by: yum install perl-IO-Tty\nRead more here: http://www.xormon.com/IO-Tty.htm");
      return $self->stop_test($test);
    }
    $test->addSection("Check module perl-IO-Tty", 1 , "");
  }

  ### tcp test
  my ($code, $text) = Xormon::conntest_tcp($cfg->{'apiHost'},$cfg->{'apiPort'});
  $test->addSection("API host network connection", $code, $text);
  ($code, $text) = Xormon::conntest_tcp($cfg->{'sshHost'},$cfg->{'sshPort'});
  $test->addSection("SSH host network connection", $code, $text);

  my $logger = XormonLogger->new( 'vplex', $cfg->{hostcfg_id}, $cfg->{hostalias} );
  my $st_serial = $cfg->{hostcfg_id};
  my $storage_name = $cfg->{hostalias};
  $VPLEX::logger = $logger;
  $VPLEX::st_serial = $st_serial;
  $VPLEX::cfg = $cfg;
  $VPLEX::storage_name = $storage_name;
  $VPLEX::connection_test = 1;
  local $SIG{CHLD} = 'DEFAULT'; ### execute_in_shell: waitpid: No child processes
  VPLEX::data_structure();
  if (!VPLEX::setup_ssh_connection()){
    $test->addSection("SSH authorization", 0, \@VPLEX::rows_ssh_test);
    return $self->stop_test($test);
  }
  if (!VPLEX::check_ssh_user()){
    $test->addSection("SSH authorization", 0, \@VPLEX::rows_ssh_test);
    return $self->stop_test($test);
  }
  my $cmd = "LC_ALL=en_US LANG=en_US LC_NUMERIC=en_US date";
  my $output = VPLEX::cmd($cmd,60);
  if ($output =~ m/Error|command failed/ || $output eq "0"){
    $test->addSection(
      "SSH authorization",
      0,
      "Error SSH connection: $output\n" . join("\n", @VPLEX::rows_ssh_test)
    );
    VPLEX::disconnect();
    return $self->stop_test($test);
  }
  chop $output;
  $test->addSection("SSH authorization", 1, "Mgmt server time: $output, cmd: $cmd");

  my (undef, $tz_output) = VPLEX::check_ssh_connection();
  ($VPLEX::timezone, $VPLEX::tzoffset) = VPLEX::find_timezone($tz_output);
  #($VPLEX::timezone, $VPLEX::tzoffset) = ("UTC", "+0000"); # TEST: simulate wrong storage timezone
  ($VPLEX::timezone, $VPLEX::tzoffset) = VPLEX::verify_timezone($VPLEX::timezone, $VPLEX::tzoffset);
  my @tz_warnings = grep { /WARNING: Storage timezone/ } @VPLEX::rows_ssh_test;
  if (@tz_warnings) {
    $test->addSection("SSH timezone check", 0, join("\n", @tz_warnings), 1);
    @VPLEX::rows_ssh_test = grep { !/WARNING: Storage timezone/ } @VPLEX::rows_ssh_test;
  }

  my @date_parts = split( " ", $output );
  my ($mgmt_server_mon, $mgmt_server_day);
  for my $part (@date_parts[1..2]) {
    if ($part =~ /^\d+$/) { $mgmt_server_day = $part; }
    else                   { $mgmt_server_mon = $part; }
  }
  $cmd = "LC_ALL=en_US LANG=en_US LC_NUMERIC=en_US ls -l /var/log/VPlex/cli/director-*_PERPETUAL_vplex_sys_perf_mon.log /var/log/VPlex/cli/director-*_VIRTUAL_VOLUMES_PERPETUAL_MONITOR.log";
  my @monitors = VPLEX::cmd($cmd,60, "ARRAY");
  if (@VPLEX::rows_ssh_test){
    $test->addSection(
      "SSH data test",
      0,
      join("\n", @VPLEX::rows_ssh_test)
    );
    return $self->stop_test($test);
  }
  if (!grep { /_PERPETUAL_/ } @monitors) {
    $test->addSection("SSH data test",0,"perpetual monitors were not found");
    return $self->stop_test($test);
  }
  my $cmd_out = "";
  foreach my $line (@monitors) {
    chomp $line;
    if ( $line !~ m/_PERPETUAL_/ ) { next; }
    my $file = $line;
    $line =~ s/\s+/XORUX/g;
    my $mon_line_orig = $line;
    my $monitor_name  = $line;
    ( undef, undef, undef, undef, my $monitor_size, my $monitor_mon, my $monitor_day ) = split( "XORUX", $line );
    $mon_line_orig =~ s/XORUX/ /g;
    $monitor_name  =~ s/.*XORUX//g;
    if ( !Xormon::isdigit($monitor_size) || $monitor_size == 0 ) {
      $cmd_out = $cmd_out . "\n\nWARNING : Monitor (file $file) is empty! File size = $monitor_size\nWARNING : Problem description and fix: http://www.xormon.com/VPLEX-monitor-stopped.htm\n";
    }
    if ( $mgmt_server_mon ne $monitor_mon || $mgmt_server_day ne $monitor_day ) {
      $cmd_out = $cmd_out . "\n\nWARNING : Monitor is not updated!\nWARNING : $mon_line_orig\nWARNING : Problem description and fix: http://www.xormon.com/VPLEX-monitor-stopped.htm\n";
    }
  }
  if ( $cmd_out =~ m/WARNING :/) {
    $test->addSection("SSH data test",1,"$cmd_out\n");
  }
  $test->addSection("SSH data test",1,"Perfomance ok");
  VPLEX::disconnect();
  #### API TEST
  my ($ok, $output_api) = VPLEX::check_api_connection();
  if (!$ok || scalar @VPLEX::rows_api_test > 0){
    $test->addSection(
      "API authorization",
      0,
      join("\n", @VPLEX::rows_api_test) . $output_api
    );
    return $self->stop_test($test);
  }
  $test->addSection("API authorization", 1, "");

  #API TEST DATA
  my $json_b = "{\"args\":\"\"}";
  my $result = VPLEX::cmd_api( "report+capacity-clusters", "POST", "capacity-clusters",1,$json_b );
  if ( defined $result && $result ne "0" ) {
    if ( $result =~ m/Command execution taking longer than 60 seconds/ ) {
      $test->addSection("SSH data test",0, join ("\n", @VPLEX::rows_api_test) . "$result\n");
    }
  }
  if (scalar @VPLEX::rows_api_test > 0){
    $test->addSection("API data test",0, join ("\n", @VPLEX::rows_api_test));
  }
  $test->addSection("API data test",1,"Perfomance ok");
  ####




  #my $storage_name = $cfg->{hostalias};
  #my $st_serial = $cfg->{'hostcfg_id'};

  # STOP test
  $test->stop();

  # Unnecessary $test stop, do same
  $self->shutdown();

  # Log
  $self->log("Task '$self->{data}->{task}' for " . $self->{data}->{data}->{hostalias} . " is done.");


}

sub stop_test {
  my ($self, $test) = @_;
  my $result = $test->stop();
  $self->shutdown();
  $self->log("Task '$self->{data}->{task}' for " . $self->{data}->{data}->{hostalias} . " is done.");
  return $result;
}

1;
