use LWP;
use JSON;
use strict;
use warnings;
use Data::Dumper;
use FindBin;
use lib "$FindBin::Bin/";    # use lib in this folder
use lib "../../../perl-modules";
use Xormon qw(VrDump);
use Test;

# for this microservice
use constant 'HW_TYPE' => "netbackup";
use Netbackup;

$SIG{'CHLD'} = 'IGNORE';

use IO::Socket qw(AF_INET AF_UNIX SOCK_STREAM SHUT_WR);

# microservice port
my $port = 3701;

my $server = IO::Socket->new(
  'Domain'    => AF_INET,
  'Type'      => SOCK_STREAM,
  'Proto'     => 'tcp',
  'LocalHost' => Xormon::getServiceHost(),
  'LocalPort' => $port,
  'ReusePort' => 1,
  'Listen'    => 5,
) || die "Can't open socket: $@";
Xormon::log("Service listening on port $port");

my $client;

# waiting for a new client connection
while ( $client = $server->accept() ) {

  my $pid;
  unless ( defined( $pid = fork() ) ) {
    Xormon::error("Wait for fork");
    sleep 5;
  }

  if ( $pid == 0 ) {

    # get information about a newly connected client
    my $client_address = $client->peerhost();
    my $client_port    = $client->peerport();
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
    $client->recv( $data, 2048 );

    my $decoded = decode_json($data);

    Xormon::log( "Received task: " . $decoded->{'task'} );
    my $response = '';
    my $cfg      = $decoded->{'data'};

    my $xormon = Xormon->new( "$client_address", $decoded->{jwt}, HW_TYPE, $cfg->{hostcfg_id}, $cfg->{hostalias} );

    if ( $decoded->{'task'} eq "fetch" ) {
      $xormon->setDestinations($decoded->{'destinations'}) if defined $decoded->{'destinations'};
      $client->send("Task successfuly started");
      $client->shutdown(SHUT_WR);

      $xormon->startJob( $decoded->{'task'}, $cfg->{'hostalias'}, $$ );

      ############################### AGENT SECTION ###############################
      my $status;
      my %service_data_in;
      my $service_data_in_ref = $xormon->getData();

      if ( ref($service_data_in_ref) eq 'HASH' ) {
        %service_data_in = %{$service_data_in_ref};
      }

      my $now = time();
      my $collect_week  = !$service_data_in{'last_week_collection'}
                          || ( $now - $service_data_in{'last_week_collection'} ) >= 86400;
      my $collect_month = !$service_data_in{'last_month_collection'}
                          || ( $now - $service_data_in{'last_month_collection'} ) >= 604800;

      Netbackup::init( $cfg, $service_data_in{'last_job_id'} );
      my %data = %{ Netbackup::collect($cfg) };    # includes collect_job_details('day')
      my $rc;

      my $no_data             = 0;
      my $last_perf_timestamp = time();
      if ( keys(%data) > 0 ) {
        Netbackup::collect_job_details('week')  if $collect_week;
        Netbackup::collect_job_details('month') if $collect_month;

        $rc = $xormon->isConnected(1);
        $rc = $xormon->saveArchitecture( $data{'architecture'} );
        if ( $rc != 201 ) {
          $no_data = 1;
        }

        my %performance;
        $performance{ HW_TYPE() } = $data{'PERF'};
        $rc = $xormon->saveJSON2( \%performance );
        if ( $rc eq "201" ) {
          $status  = "successful";
          $no_data = 0;
        }
        elsif ( $rc eq "401" ) {
          $status  = "unauthorized";
          $no_data = 1;
        }
        else {
          $status  = "error";
          $no_data = 1;
        }

        $rc = $xormon->saveConfJSON( $data{'configuration'} );
        if ( $rc != 201 ) {
          $no_data = 1;
        }
        $rc = $xormon->saveStatus( $data{'health_status'} );

        my $custom_tables = Netbackup::get_custom_tables();
        $xormon->saveCustomTable($custom_tables) if $custom_tables && !$no_data;
      }
      else {
        $xormon->isConnected( 0, "Connection failed!" );
        $xormon->hasData(-1);
        $no_data = 1;
      }
      if ( $no_data == 0 ) {
        my %service_data_out;
        $service_data_out{'last_perf_timestamp'}  = $last_perf_timestamp;
        $service_data_out{'last_job_id'}          = ( exists( $data{'last_job_id'} ) and $data{'last_job_id'} > 0 ) ? $data{'last_job_id'} : $service_data_in{'last_job_id'};
        $service_data_out{'last_week_collection'}  = $collect_week  ? $now : $service_data_in{'last_week_collection'};
        $service_data_out{'last_month_collection'} = $collect_month ? $now : $service_data_in{'last_month_collection'};
        my $save_data = $xormon->saveData( \%service_data_out );
        $xormon->hasData(1);
      }
      else {
        if ( !defined( $service_data_in{'last_perf_timestamp'} ) ) {
          $xormon->hasData( 0, "no available stats" );
        }
        elsif ( ( $last_perf_timestamp - $service_data_in{'last_perf_timestamp'} ) > 60 * 60 * 3 ) {
          $xormon->hasData(
            0,
            "last available stats are older than 3 hours: " . localtime($service_data_in{last_perf_timestamp})
          );
        }
      }
      ############################### END AGENT SECTION ###############################

      $xormon->endJob( $decoded->{'task'}, $cfg->{'hostalias'}, $status, $$ );

      Xormon::log( "Task [fetch] for " . $cfg->{'hostalias'} . " is done" );

    }
    elsif ( $decoded->{'task'} eq "test" ) {

      Netbackup::init($cfg);
      my $test = Test->new($client);
      my $rc;

      $rc = Netbackup::test_configuration( $test, $cfg );
      if ( $rc == 0 ) {
        $test->stop();
      }

      if ($rc) {
        $rc = Netbackup::test_ip_connection( $test, $cfg );
        if ( $rc == 0 ) {
          $test->stop();
        }
      }
      if ($rc) {
        $rc = Netbackup::test_connection( $test, $cfg );
        if ( $rc == 0 ) {
          $test->stop();
        }
      }

      $test->stop();

    }
    else {
      $response = "undefined task";
      $client->send($response);
      $client->shutdown(SHUT_WR);

    }

    exit();

  }
  else {
    $client->autoflush(1);
  }
}

$server->close();
1;
