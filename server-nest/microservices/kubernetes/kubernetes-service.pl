use LWP;
use JSON;
use strict;
use warnings;
use Data::Dumper;
use FindBin;
use lib "$FindBin::Bin/"; # use lib in this folder
use lib "../../../perl-modules";
use Test;
use Kubernetes;
use KubernetesWorker;
use Xormon;

$SIG{CHLD} = 'IGNORE';

use IO::Socket qw(AF_INET AF_UNIX SOCK_STREAM SHUT_WR);

my $DEFAULT_PORT = 3601;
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

# waiting for a new client connection
my $client;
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
        #   "task" : "<taskName>",
        #   "data" : {
        #     <configuration_from_hostcfg>
        #   }
        # }

        # read up to 65536 characters from the connected client
        my $data = "";
        $client->recv($data, 65536);

        my $decoded = decode_json($data);
        my $cfg = $decoded->{data};

        Xormon::log("Received task: ".$decoded->{task});
        my $xormon = Xormon->new("$client_address", $decoded->{jwt}, 'kubernetes', $cfg->{hostcfg_id}, $cfg->{hostalias}, $cfg->{debug});
        my $response = '';
        if ($decoded->{task} eq "fetch") {

            $client->send("Task successfuly started");
            $client->shutdown(SHUT_WR);

            # target destinations check
            if (defined $decoded->{'destinations'}) {
                $xormon->setDestinations($decoded->{'destinations'});
            }

            if (ref($decoded->{data}) eq 'ARRAY') {
                for (@{$decoded->{data}}) {
                    my $cfg = $_;
                    process($xormon, $cfg);
                }
            } else {
                process($xormon, $cfg);
            }
        } elsif ($decoded->{task} eq "test") {

            KubernetesWorker::apitest($client, $decoded->{data});

         } elsif ($decoded->{task} eq "namespaces") {

            $response = KubernetesWorker::namespaces($decoded->{data});
            
            $client->send($response);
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

sub process {
    my $xormon = shift;
    my $cfg = shift;

    $xormon->startJob('fetch', $cfg->{hostalias}, $$);

    my $connected = Test::connTest($cfg->{host}, $cfg->{port});
    if ($connected == 1) {
        $xormon->isConnected(1);
    } else {
        $xormon->isConnected(0, "TCP connection to " . $cfg->{host} . ":" . $cfg->{port} . " has failed!");
        $xormon->hasData(-1);
        $xormon->endJob('fetch', $cfg->{hostalias}, "error", $$);
        return ();
    }

    # conf data
    my $rc = KubernetesWorker::configuration('kubernetes', $xormon, $cfg);
    
    # status code
    my $status;
    if ($rc eq "201") {
        $status = "successful";
    } elsif ($rc eq "401") {
        $status = "unauthorized";
    } else {
        $status = "error";
    }

    $xormon->endJob('fetch', $cfg->{hostalias}, $status, $$);

    Xormon::log("Task [fetch] for ".$cfg->{hostalias}." is done");

    # perf data background task
    KubernetesWorker::background('kubernetes', $xormon, $cfg, $$);
}

$server->close();
