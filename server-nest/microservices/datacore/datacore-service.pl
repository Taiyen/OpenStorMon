use LWP;
use JSON;
use strict;
use warnings;
use Data::Dumper;
use FindBin;                
use lib "$FindBin::Bin/"; # use lib in this folder
use lib "../../../perl-modules";
use Cwd qw(cwd);
use XormonLogger;
use Xormon;
use DATACORE;

my $logger;
my $act_dir = cwd;

$SIG{CHLD} = 'IGNORE';

use IO::Socket qw(AF_INET AF_UNIX SOCK_STREAM SHUT_WR);

my $DEFAULT_PORT = 3231;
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

    # read up to 2048 characters from the connected client
    my $data = "";
    $client->recv($data, 2048);

    my $decoded = decode_json($data);
    my $cfg     = $decoded->{data};

    Xormon::log("Received task: $decoded->{task} for Device: $cfg->{hostalias}");
    unless ( initiate_device($cfg) ) { Xormon::log("Cannot create wrkdir for device $cfg->{hostalias}. Exiting... ") && exit 1; }
    my $response = '';
    if ($decoded->{task} eq "fetch") {
      #
      # data collection
      #
      $client->send("Task $decoded->{task} successfuly started");
      $client->shutdown(SHUT_WR);

      my $xormon = Xormon->new("$client_address", $decoded->{jwt}, 'datacore', $cfg->{hostcfg_id}, $cfg->{hostalias}, $cfg->{debug});

      # start task
      $xormon->startJob($decoded->{task}, $cfg->{hostalias}, $$);

      # target destinations check
      if (defined $decoded->{'destinations'}) {
        $xormon->setDestinations($decoded->{'destinations'});
      }

      my $status = DATACORE::collect($xormon,$cfg);

      # end task
      $xormon->endJob($decoded->{task}, $cfg->{hostalias}, $status, $$);
      Xormon::log("Task '$decoded->{task}' for ".$cfg->{hostalias}." is done. Status: $status");
    }
    elsif ( $decoded->{task} eq "test" ) {
      DATACORE::connection_test($client,$cfg);
      $client->shutdown(SHUT_WR);
      Xormon::log("Task '$decoded->{task}' for ".$cfg->{hostalias}." is done.");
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
}

$server->close();

exit();


sub initiate_device {
  my $cfg = shift;

  unless ( exists $cfg->{'hostcfg_id'}  && $cfg->{'hostcfg_id'} ne '' )  { Xormon::error("Cannot continue, 'hostcfg_id' is not configured!") && return 0; }

  #
  # create directories
  #
  my $wrkdir = "$act_dir/data/$cfg->{'hostcfg_id'}";

  unless ( -d "$act_dir/data" )   { mkdir( "$act_dir/data", 0755 )   || Xormon::error( "Cannot mkdir '$act_dir/data': $!" . __FILE__ . ":" . __LINE__ )   && return 0; }
  unless ( -d "$wrkdir" )         { mkdir( "$wrkdir", 0755 )         || Xormon::error( "Cannot mkdir '$wrkdir': $!" . __FILE__ . ":" . __LINE__ )         && return 0; }

  return 1;
}
