use FindBin;
use lib "$FindBin::Bin/"; # use lib in this folder
use lib "../../../perl-modules";
use LWP;
use JSON;
use strict;
use warnings;
use Data::Dumper;
use Xormon;
use SanBrocadeRestApi;
use Cwd qw(cwd);
use Test;

$SIG{CHLD} = 'IGNORE';

use IO::Socket qw(AF_INET AF_UNIX SOCK_STREAM SHUT_WR);

my $DEFAULT_PORT = 3405;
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
    my $response = '';
    if ($decoded->{task} eq "fetch") {
      #
      # data collection
      #
      $client->send("Task $decoded->{task} successfuly started");
      $client->shutdown(SHUT_WR);

      my $xormon = Xormon->new("$client_address", $decoded->{jwt}, 'sanbrcdrestapi', $cfg->{hostcfg_id}, $cfg->{hostalias}, $cfg->{debug});

      # start task
      $xormon->startJob($decoded->{task}, $cfg->{hostalias}, $$);

      # target destinations check
      if (defined $decoded->{'destinations'}) {
        $xormon->setDestinations($decoded->{'destinations'});
      }

      my $data_collection_timeout = ( exists $cfg->{data_collection_timeout} && Xormon::isdigit($cfg->{data_collection_timeout}) ) ? $cfg->{data_collection_timeout} : 2400; # default 40 minutes

      eval {
        # Set alarm
        my $act_time = localtime();
        local $SIG{ALRM} = sub { die "$act_time: died in SIG ALRM"; };
        alarm($data_collection_timeout);

        #
        # collect and send to DB conf and perf data
        #
        my $response = SanBrocadeRestApi::collect($xormon,$cfg);

        # end task
        $xormon->endJob($decoded->{task}, $cfg->{hostalias}, $response, $$);
        Xormon::log("Task '$decoded->{task}' for ".$cfg->{hostalias}." is done. Status: $response");

        # end of alarm
        alarm(0);
      };
      if ($@) {
        if ( $@ =~ /died in SIG ALRM/ ) {
          Xormon::error( "Data collection via REST API timed out after $data_collection_timeout seconds : " . __FILE__ . ":" . __LINE__ );

          # end task
          $xormon->endJob($decoded->{task}, $cfg->{hostalias}, "error", $$);
          Xormon::log("Task '$decoded->{task}' for ".$cfg->{hostalias}." is done. Status: error");

          exit();
        }
      }
    }
    elsif ( $decoded->{task} eq "test" ) {
      my $connection_test_timeout = ( exists $cfg->{connection_test_timeout} && Xormon::isdigit($cfg->{connection_test_timeout}) ) ? $cfg->{connection_test_timeout} : 20; # default 20 seconds

      eval {
        # Set alarm
        my $act_time = localtime();
        local $SIG{ALRM} = sub { die "$act_time: died in SIG ALRM"; };
        alarm($connection_test_timeout);

        #
        # connection test
        #
        #my $response = SanBrocadeRestApi::connection_test($xormon,$cfg);
        my $response = SanBrocadeRestApi::connection_test($client,$cfg);

        $client->shutdown(SHUT_WR);
        Xormon::log("Task '$decoded->{task}' for ".$cfg->{hostalias}." is done.");

        # end of alarm
        alarm(0);
      };
      if ($@) {
        if ( $@ =~ /died in SIG ALRM/ ) {
          Xormon::error( "Connection test timed out after $connection_test_timeout seconds : " . __FILE__ . ":" . __LINE__ );

          # end task
          $client->shutdown(SHUT_WR);
          Xormon::log("Task '$decoded->{task}' for ".$cfg->{hostalias}." is done. Status: error");

          exit();
        }
      }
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
