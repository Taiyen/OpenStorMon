use strict;
use warnings;

use LWP;
use JSON;
use Data::Dumper;

use FindBin;
use lib "$FindBin::Bin/"; # use lib in this folder
use lib "../../../perl-modules";
use Test;

use Xormon;
use Mainframe;

$SIG{CHLD} = 'IGNORE';

use IO::Socket qw(AF_INET AF_UNIX SOCK_STREAM SHUT_WR);

my $DEFAULT_PORT = 3109;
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

my $hw_type = 'mainframe';

while ($client = $server->accept()) {

    my $pid;
    unless (defined( $pid = fork() ) ) {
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
        my $cfg = $decoded->{'data'};

        my $xormon = Xormon->new("$client_address", $decoded->{'jwt'}, $hw_type, $cfg->{'hostcfg_id'}, $cfg->{'hostalias'});
        $xormon->startJob($decoded->{'task'}, $cfg->{'hostalias'}, $$);

        # replication / proxy agent
        if (defined $decoded->{'destinations'}) {
            $xormon->setDestinations($decoded->{'destinations'});
        }

        my $status = "successful";
        my $rc;

        if ( $decoded->{'task'} eq 'fetch' ) {
            Xormon::log("Fetch Mainframe");
            $rc = Mainframe::collect_configuration(
                'xormon' => $xormon,
                'cfg'    => $cfg
            );
        }
        elsif ( $decoded->{'task'} eq 'perf' ) {
            Xormon::log("Fetch Mainframe Performance");

            $rc = Mainframe::performance_cycle(
              'xormon' => $xormon,
              'cfg'    => $cfg
            );
        }
        elsif ( $decoded->{'task'} eq 'test' ) {
            Xormon::log("Fetch Mainframe Performance");
            my $test = Test->new($client);

            my $host        = $cfg->{'host'};
            my $protocol    = $cfg->{'protocol'};
            my $port        = $cfg->{'port'};

            my $hmc_url = "${protocol}://$host:$port";

            my $connected = Test::connTest($host, $port);
            if ( $connected == 1 ) {
                $test->addSection("TCP Connection - $host:$port", 1);
            }
            else {
                my $message = "TCP connection to $host:$port has failed! Open it on the firewall.";
                $test->addSection("TCP Connection", 0, $message);
                $test->stop();
            }

            # Version: basic access to HMC
            my %resp_version = Mainframe::general_hash_request(
                "method" => "GET",
                "url" => "$hmc_url/api/version"
            );

            if ( defined $resp_version{'hmc-version'} && $resp_version{'hmc-version'} ) {
                my $hmc_name = $resp_version{'hmc-name'};
                my $hmc_version = $resp_version{'hmc-version'};
                my $api_version = $resp_version{'api-major-version'} .".". $resp_version{'api-minor-version'};
                $test->addSection("HMC Availability - $hmc_name $hmc_version (${api_version})", 1, "");
            }
            else {
                $test->addSection("HMC Availability", 0, "Not available.");
                $test->stop();
            }

            my $username    = $cfg->{'username'};
            my $password    = $cfg->{'password'};

            my $session = Mainframe::generate_session($protocol, $host, $port, $username, $password);

            if ( $session ) {
                $test->addSection("Authorization test", 1, "");
            }
            else {
                $test->addSection("Authorization test", 0, "Login was not successful. Wrong username ($username) or password.");
                $test->stop();
            }

            my %cpcs = Mainframe::general_hash_request(
                "method"    => "GET",
                "url"       => "$hmc_url/api/cpcs",
                "session"   => $session,
            );

            if ( defined $cpcs{'cpcs'} && scalar @{$cpcs{'cpcs'}} ) {
                my $data_message = "";
                for my $cpc_object (@{$cpcs{'cpcs'}}) {
                    #print Dumper $cpc_object;
                    $data_message .= "  $cpc_object->{name} <br>";
                }
                $test->addSection("Managed CPCs Data", 1, $data_message);
            }
            else {
                $test->addSection("Data", 0, "No CPC available.");
                $test->stop();
            }

            $test->stop();

            Mainframe::logout_session($hmc_url, $session);

            $rc = 201;
        }
        else {
            Xormon::log("Unknown task.");
            $rc = 0;
        }

        if ($rc eq "201") {
            $status = "successful";
        }
        elsif ($rc eq "401") {
            $status = "unauthorized";
        }
        else {
            $status = "error";
        }

        Xormon::log("Ending Job: task=$decoded->{'task'} hostalias=$cfg->{'hostalias'} status=$status \n");
        $xormon->endJob($decoded->{'task'}, $cfg->{'hostalias'}, $status, $$);

        exit();
    }
    else {
        $client->autoflush(1);
    }
}


$server->close();
