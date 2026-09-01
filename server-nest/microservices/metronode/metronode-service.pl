use strict;
use warnings;
use FindBin;                
use lib "$FindBin::Bin/";    # use lib in this folder
use lib '../../../perl-modules/MicroServiceCore';    #Core
use lib '../../../perl-modules/';                    #Xormon
use lib '.';                                         #Tasks

use MicroService;
use ServiceFactory;
use Server;
use Client;

use FetchTask;
use TestTask;
# use ConfDayTask;
# use ConfWeekTask;

$SIG{CHLD} = 'IGNORE';

# Create the server UDP
my $service = ServiceFactory->create_microservice(
    port       => 3248,
    host       => Xormon::getServiceHost(),
    reuse_port => 1,
    listen     => 5
);

# Define the client handler factory
$service->{server}->{client_handler_factory} = sub {
    my ($client_socket) = @_;
    return Client->new(
        client => $client_socket,
        tasks  => {
            fetch    => 'FetchTask',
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
