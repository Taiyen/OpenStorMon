use LWP;
use JSON;
use strict;
use warnings;
use Data::Dumper;
use FindBin;                
use lib "$FindBin::Bin/"; # use lib in this folder
use lib "../../../perl-modules";
use Xormon;
use QNAP;

$SIG{CHLD} = 'IGNORE';

use IO::Socket qw(AF_INET AF_UNIX SOCK_STREAM SHUT_WR);

my $DEFAULT_PORT = 3205;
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
        # Xormon::log("2\n");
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
        
        Xormon::log("Received task: ".$decoded->{task});
        my $response = '';
        if ($decoded->{task} eq "fetch") {
          
          $client->send("Task successfuly started");
          $client->shutdown(SHUT_WR);

          my $xormon = Xormon->new("$client_address", $decoded->{jwt}, 'qnap', $cfg->{hostcfg_id}, $cfg->{hostalias}, $cfg->{debug});

          $xormon->startJob($decoded->{task}, $cfg->{hostalias}, $$);
        
          # target destinations check
          if (defined $decoded->{'destinations'}) {
            $xormon->setDestinations($decoded->{'destinations'});
          }

          my $rc = QNAP::collect_data($xormon,$cfg);

          $xormon->endJob($decoded->{task}, $cfg->{hostalias}, $rc, $$);
          Xormon::log("Task for ".$cfg->{hostalias}." is done. Status: $rc");

        } elsif ($decoded->{task} eq "test") {
            QNAP::connection_test($client, $cfg);
            $client->shutdown(SHUT_WR);
        } else {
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
