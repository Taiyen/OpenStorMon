#use LWP;
use JSON;
use strict;
use warnings;
use Data::Dumper;
use FindBin;
use lib "$FindBin::Bin/"; # use lib in this folder
use lib "../../../perl-modules";
use Xormon;
use DS8K;
use XormonLogger;
use Cwd qw(cwd);
use File::Copy;
use POSIX ":sys_wait_h";


my $logger;

# microservice's directory
my $act_dir = cwd;
my $wrkdir  = "";
#$SIG{CHLD} = 'IGNORE';
# cannot be used in this MS, bcs it produces warning "Can't ignore signal CHLD, forcing to default."

use IO::Socket qw(AF_INET AF_UNIX SOCK_STREAM SHUT_WR);

my $DEFAULT_PORT = 3237;
my $port = Xormon::checkPrefixPort($DEFAULT_PORT);

my $server = IO::Socket->new(
  Domain => AF_INET,
  Type => SOCK_STREAM,
  Proto => 'tcp',
  LocalHost => Xormon::getServiceHost(),
  LocalPort => $port,
  ReusePort => 1,
  Listen => 5,
) || die "Can't open socket: $@";
Xormon::log("Service listening on port $port");

my $client;

# waiting for a new client connection
while ($client = $server->accept()) {

  my $pid;
  unless ( defined( $pid = fork() ) ) {
    Xormon::error("Wait for fork");
    sleep 5;
  }

  if ($pid == 0) {

    # get information about a newly connected client
    my $client_address = $client->peerhost();
    my $client_port = $client->peerport();
    Xormon::log("Connection from $client_address:$client_port");

    # received data template
    #
    # {
    #   "jwt"  : "<backendToken>",
    #   "task" : "<taskName>"
    #   "data" : {
    #     <configuration_from_hostcfg>
    #   }
    # }

    # read up to 2048 characters from the connected client
    my $data = "";
    $client->recv($data, 2048);

    my $decoded = decode_json($data);
    my $cfg = $decoded->{data};

    #
    # Device configuration
    #
    my $export_device_ret = export_device_cfg($cfg);

    Xormon::log("Received task: ".$decoded->{task});
    my $response = '';
    if ($decoded->{task} eq "fetch") {

      $client->send("Task successfuly started");
      $client->shutdown(SHUT_WR);
      my $xormon = Xormon->new("$client_address", $decoded->{jwt}, 'ds8k', $cfg->{hostcfg_id}, $cfg->{hostalias}, $cfg->{debug});
      $xormon->startJob($decoded->{task}, $cfg->{hostalias}, $$);


      # vygenerovani tokenu
      #
      # curl -X 'POST'   'http://localhost:3000/api/token/v1/generate'   -H 'accept: application/json'   -H 'Content-Type: application/json'   -d '{"username": "xormon", "password": "xormon"}'
      #
      #   {"statusCode":200,"message":"successfully logged in","data":{"state":"success","token":"eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJ1c2VybmFtZSI6Inhvcm1vbiIsImVtYWlsIjoiYWRtaW5AeG9ybW9uLmNvbSIsImxvY2FsZSI6ImVuLVVTIiwiY29uZmlndXJhdGlvbiI6e30sImlhdCI6MTYyMTg0OTU2Nn0.SuRBdPKau_kE1u-lob0iYIssLbRHpoIobuoyu6U8ChA"}}

      # rucni spusteni microservice
      #

      # target destinations check
      if (defined $decoded->{'destinations'}) {
        $xormon->setDestinations($decoded->{'destinations'});
      }
      if (!$export_device_ret){
        $xormon->endJob($decoded->{task}, $cfg->{hostalias}, "error", $$);
      }
      else{
        collect_data($cfg);
        my $status = DS8K::process_collected_data($xormon,$cfg,$wrkdir,$logger);
        #my $status = DS8K::collect($xormon,$cfg);
        #my $status = "error";
        $xormon->endJob($decoded->{task}, $cfg->{hostalias}, $status, $$);
      }
    }
    elsif ( $decoded->{task} eq "test" ) {
      my $cfg      = $decoded->{data};
      DS8K::connection_test($client, $cfg);

      $client->shutdown(SHUT_WR);
    }
    else {
      $response = "undefined task";

      $client->send($response);
      $client->shutdown(SHUT_WR);

    }

    exit();

  } else {
    $client->autoflush(1);
  }
waitpid( -1, WNOHANG );

}

$server->close();


sub collect_data {
  my $cfg = shift;
  # system()    you want to execute a command and don't want to capture its output
  # exec        you don't want to return to the calling perl script
  # backticks   you want to capture the output of the command
  # open        you want to pipe the command (as input or output) to your script

  #
  # create perf and conf
  $logger->info( "starting: $act_dir/ds8perf.pl $ENV{'STORAGE_NAME'} XormonNG" );
  my $start = time();
  system("perl", "-w", "$act_dir/ds8perf.pl", "$ENV{'STORAGE_NAME'}", "XormonNG");
  my $step = time() - $start;
  $logger->info( "ending: $act_dir/ds8perf.pl $ENV{'STORAGE_NAME'} XormonNG" );
  $logger->info( "script took $step seconds");
  if (defined $cfg->{DS8K_ENVIROMENT} && $cfg->{DS8K_ENVIROMENT} eq "development"){
    create_fake_file($cfg);
  }
  return 1;
}

sub create_fake_file{
  my $cfg = shift;
  my $file = "$act_dir/data/$cfg->{hostcfg_id}/tmp/files.txt";
  my $index_data_file = "$act_dir/data/$cfg->{hostcfg_id}/tmp/index_data.txt";
  my $index_data = 0;
  if (!-f $file){
    $logger->error("create fake file is not created $file");
    return 0;
  }
  if (-f $index_data_file){
    open( IN, "<$index_data_file" ) || $logger->error( "Couldn't open file $index_data_file $!" . __FILE__ . ":" . __LINE__ ) && return 0;
    my @lines = <IN>;
    close(IN);
    if (defined $lines[0] && Xormon::isdigit($lines[0])){
      $index_data = $lines[0];
    }
  }
  open( IN, "<$file" ) || $logger->error( "Couldn't open file $file $!" . __FILE__ . ":" . __LINE__ ) && return 0;
  my @lines = <IN>;
  close(IN);
  my $size = scalar @lines;
  if ($size < $index_data || !defined $lines[$index_data]){
    $index_data = 0;
  }
  #$index_data = 4;
  chop $lines[$index_data];
  my $perf_file = "$act_dir/data/$cfg->{hostcfg_id}/tmp/$lines[$index_data]";
  $index_data++;
  open( DATA, ">$index_data_file" ) or $logger->error("Cannot open file: $index_data_file : $!") && return;
  print DATA $index_data;
  close DATA;
  copy( $perf_file, "$act_dir/data/$cfg->{hostcfg_id}/" );
}

sub export_device_cfg {
  my $cfg = shift;
  #
  # mandatory cfg
  #
  unless ( exists $cfg->{'hostcfg_id'}      && $cfg->{'hostcfg_id'} ne '' )      { Xormon::error("Cannot continue, 'hostcfg_id' is not configured!")       && return 0; }
  unless ( exists $cfg->{'hostalias'}       && $cfg->{'hostalias'} ne '' )       { Xormon::error("Cannot continue, 'hostalias' is not configured!")        && return 0; }
  $logger = XormonLogger->new( 'ds8k', $cfg->{hostcfg_id}, $cfg->{hostalias} );
  unless ( exists $cfg->{'hmc1'}            && $cfg->{'hmc1'} ne '' )            { $logger->error("Cannot continue, 'hmc1' is not configured!")             && return 0; }
  unless ( exists $cfg->{'apiUsername'} && $cfg->{'apiUsername'} ne '' ) { $logger->error("Cannot continue, 'apiUsername' is not configured!")  && return 0; }
  unless ( exists $cfg->{'devid'} && $cfg->{'devid'} ne '' ) { $logger->error("Cannot continue, 'devid' is not configured!")  && return 0; }
  unless ( exists $cfg->{'fetch'} && $cfg->{'fetch'} ne '' && $cfg->{'fetch'} ne '0') { $logger->error("Cannot continue, 'fetch' is not configured!")  && return 0; }


  $ENV{'XormonNG'}     = 1;
  $ENV{'STORAGE_NAME'} = $cfg->{'hostalias'};
  $ENV{'STORAGE_NAME'} =~ s/ /_/g;
  $ENV{'DS8_HOSTCFG_ID'} = $cfg->{'hostcfg_id'};
  $ENV{'DS8_HMC1'}       = $cfg->{'hmc1'};
  $ENV{'STORAGE_USER'}     = $cfg->{'apiUsername'};
  $ENV{'DS8_CLIDIR'} = "/opt/ibm/dscli";
  $ENV{'DS8_DEVID'} = $cfg->{'devid'};
  $ENV{'SAMPLE_RATE'} = $cfg->{fetch} * 60;
  if ( exists $cfg->{ds8k_debug} && Xormon::isdigit($cfg->{ds8k_debug}) ) { $ENV{'DS8K_DEBUG'} = $cfg->{ds8k_debug}; }
  #$ENV{'DEBUG'}        = 1;
  #$ENV{'DEBUG_FULL'}   = 1;
  #$ENV{'DEBUG_SCRIPT'} = 1;
  if (defined $cfg->{hmc2}){
    $ENV{'DS8_HMC2'} = $cfg->{hmc2};
  }
  if (defined $cfg->{dscliPath} && $cfg->{dscliPath} ne ""){
    $ENV{'DS8_CLIDIR'} = $cfg->{dscliPath};
  }
  if ( exists $cfg->{ds8k_ckd_skip}       && Xormon::isdigit($cfg->{ds8k_ckd_skip}) )       { $ENV{'DS8K_CKD_SKIP'}       = $cfg->{ds8k_ckd_skip}; }
  if ( exists $cfg->{ds8k_copyserv_skip}  && Xormon::isdigit($cfg->{ds8k_copyserv_skip}) )  { $ENV{'DS8K_COPYSERV_SKIP'}  = $cfg->{ds8k_copyserv_skip}; }
  if ( exists $cfg->{ds8k_debug_cliout} )                                                    { $ENV{'DS8K_DEBUG_CLIOUT'}   = $cfg->{ds8k_debug_cliout}; }
  if ( exists $cfg->{ds8k_volume_exclude} )                                                  { $ENV{'DS8K_VOLUME_EXCLUDE'} = $cfg->{ds8k_volume_exclude}; }
  if ( exists $cfg->{ds8_clitimeout}      && Xormon::isdigit($cfg->{ds8_clitimeout}) )      { $ENV{'DS8_CLITIMEOUT'}      = $cfg->{ds8_clitimeout}; }
  if ( exists $cfg->{ds8_mproc_max}       && Xormon::isdigit($cfg->{ds8_mproc_max}) )       { $ENV{'DS8_MPROC_MAX'}       = $cfg->{ds8_mproc_max}; }
  if ( exists $cfg->{ds8_mproc_sequent}   && $cfg->{ds8_mproc_sequent} =~ /^[01]$/ )        { $ENV{'DS8_MPROC_SEQUENT'}   = $cfg->{ds8_mproc_sequent}; }
  if ( exists $cfg->{ds8k_timeout}        && Xormon::isdigit($cfg->{ds8k_timeout}) )        { $ENV{'DS8K_TIMEOUT'}        = $cfg->{ds8k_timeout}; }
  unless ( -d "$act_dir/data" )   { mkdir( "$act_dir/data", 0755 )   || $logger->error( "Cannot mkdir '$act_dir/data': $!" . __FILE__ . ":" . __LINE__ )   && return 0; }
  unless ( -d "$act_dir/data/$cfg->{'hostcfg_id'}" )   { mkdir( "$act_dir/data/$cfg->{'hostcfg_id'}", 0755 )   || $logger->error( "Cannot mkdir '$act_dir/data/$cfg->{'hostcfg_id'}': $!" . __FILE__ . ":" . __LINE__ )   && return 0; }
  unless ( -d "$act_dir/data/tmp" )   { mkdir( "$act_dir/data/tmp", 0755 )   || $logger->error( "Cannot mkdir '$act_dir/data/tmp': $!" . __FILE__ . ":" . __LINE__ )   && return 0; }
  $ENV{'INPUTDIR'} = "$act_dir/data";
  my $DATETIMEEXT=`date "+%Y%m%d-%H%M"`;
  chop $DATETIMEEXT;
  $ENV{'DS8_OUTFILE'}="$act_dir/data/$cfg->{'hostcfg_id'}/$cfg->{'hostalias'}.perf.$DATETIMEEXT";
  $wrkdir = "$act_dir/data/$cfg->{'hostcfg_id'}";
  my $debug_dir = "$act_dir/data/$cfg->{'hostcfg_id'}/data";


   #
  # test agent scripts
  #
  unless ( -f "$act_dir/ds8perf.pl" )     { $logger->error( "Script '$act_dir/ds8perf.pl doesn't exist!': $!" . __FILE__ . ":" . __LINE__ )     && return 0; }
  unless ( -f "$act_dir/DS8K.pm" )         { $logger->error( "Module '$act_dir/DS8K.pm doesn't exist!': $!" . __FILE__ . ":" . __LINE__ )         && return 0; }


  #remove old files
  #
  #find $act_dir/data -name '*ds8k*out' -mtime +1 -exec rm {} \;
  opendir( my $dir, "$wrkdir" ) || $logger->error( "Cannot open directory '$wrkdir' " . __FILE__ . ":" . __LINE__ ) && return 0;
  my @files = grep !/^\.\.?$/, readdir($dir);
  closedir($dir);
  chomp @files;
  foreach my $filename (@files) {
    my $filepath = "$wrkdir/$filename";
    if ( -f $filepath ) {
      if ( $filename =~ m/\.perf\./  && Xormon::file_time_diff($filepath) > 86400 )  { unlink($filepath); } #  1 day
    }
  }

  if (!-d $debug_dir){
    return 1;
  }
  opendir( my $dir2, "$debug_dir" ) || $logger->error( "Cannot open directory '$debug_dir' " . __FILE__ . ":" . __LINE__ ) && return 0;
  @files = grep !/^\.\.?$/, readdir($dir2);
  closedir($dir2);
  chomp @files;
  foreach my $filename (@files) {
    my $filepath = "$debug_dir/$filename";
    if ( -f $filepath ) {
      if ( $filename =~ m/\.perf\./  && Xormon::file_time_diff($filepath) > 8000 )  { unlink($filepath); }
    }
  }

  my $home        = $ENV{HOME} // (getpwuid($<))[7];
  my $cli_log_dir = "$home/dscli/log";
  if ( -d $cli_log_dir ) {
    opendir( my $dir3, $cli_log_dir ) || $logger->error( "Cannot open directory '$cli_log_dir' " . __FILE__ . ":" . __LINE__ ) && return 0;
    @files = grep !/^\.\.?$/, readdir($dir3);
    closedir($dir3);
    my $cli_log_max_age = ( exists $cfg->{ds8_cli_log_max_age} && Xormon::isdigit($cfg->{ds8_cli_log_max_age}) ) ? $cfg->{ds8_cli_log_max_age} : 86400;
    chomp @files;
    foreach my $filename (@files) {
      my $filepath = "$cli_log_dir/$filename";
      if ( -f $filepath && $filename =~ m/\.log$/ ) {
        unlink($filepath) if Xormon::file_time_diff($filepath) > $cli_log_max_age;
      }
    }
  }

  return 1;
}
