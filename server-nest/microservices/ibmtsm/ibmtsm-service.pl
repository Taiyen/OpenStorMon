use strict;
use warnings;

use lib '../../../perl-modules/MicroServiceCore';    #Core
use lib '../../../perl-modules/';                    #Xormon
use lib '.';                                         #Tasks

use MicroService;
use ServiceFactory;
use Server;
use Client;
use IBMTSMClient;

use FetchTask;
use TestTask;
use ConfTask;

$SIG{CHLD} = 'IGNORE';

# Create the server UDP
my $service = ServiceFactory->create_microservice(
  port       => 3702,
  host       => Xormon::getServiceHost(),
  reuse_port => 1,
  listen     => $Xormon::LISTEN_BACKLOG
);

# Define the client handler factory
$service->{server}->{client_handler_factory} = sub {
  my ($client_socket) = @_;
  return IBMTSMClient->new(
    client => $client_socket,
    tasks  => {
      fetch    => 'FetchTask',
      conf     => 'ConfTask',
      test     => 'TestTask',
    }
  );
};
# Start the microservice
$service->start();

END {
  if ( $service && $service->{server} ) {
    $service->{server}->close();
  }
}
