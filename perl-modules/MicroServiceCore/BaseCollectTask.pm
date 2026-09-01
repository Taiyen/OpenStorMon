package BaseCollectTask;

use strict;
use warnings;

use parent 'Task';
use Xormon;

# BaseCollectTask - shared template-method base class for Xormon-collect lifecycle tasks.
#
# Provides the full collect lifecycle so subclasses contain only the
# technology-specific bits.
#
# Subclasses MUST override:
#   hw_type()      -> string identifier (e.g. 'synology', 'ibmtsm')
#   collect_data() -> calls technology-specific collector and returns response code
#
# Lifecycle handled here:
#   - read peer address before send_response/shutdown closes the socket reference
#   - log "started" message and send response to the client
#   - shutdown the client connection
#   - build the Xormon object (positional args: address, jwt, hw_type, hostcfg_id, hostalias, debug)
#   - register destinations on additional XorMon servers when payload contains them
#   - startJob -> collect_data (in inner eval) -> endJob
#   - log "died" on collector failure, log "done" on success
#   - swallow outer eval errors and print to STDOUT (matches existing behaviour)

sub execute {
    my ($self) = @_;
    my $data = $self->{data};

    eval {
        # Capture peer address while the socket reference is still valid.
        my $client_address = $self->{client}->peerhost();
        my $task           = $data->{task};
        my $hostalias      = $data->{data}->{hostalias};

        my $text_log = "Task '$task' for $hostalias successfully started.";
        $self->log($text_log);

        $self->send_response($text_log);
        $self->shutdown();

        my $xormon = $self->_init_xormon($client_address);
        $xormon->startJob($task, $hostalias, $$);

        my $response = '500';
        eval { $response = $self->collect_data($xormon, $data->{data}); };
        $self->log("Task '$task' for $hostalias died.") if $@;

        $xormon->endJob($task, $hostalias, $response, $$);
        $self->log("Task '$task' for $hostalias is done.");
    };
    if ($@) {
        print "An error occurred in execute: $@\n";
    }
}

# Build Xormon object and auto-register destinations when present in payload.
sub _init_xormon {
    my ($self, $client_address) = @_;
    my $data = $self->{data};

    my $xormon = Xormon->new(
        $client_address,
        $data->{jwt},
        $self->hw_type,
        $data->{data}->{hostcfg_id},
        $data->{data}->{hostalias},
        $data->{data}->{debug},
    );

    # Optional cross-instance hostcfg registration.
    if (defined $data->{destinations}) {
        $xormon->setDestinations($data->{destinations});
    }

    return $xormon;
}

# Abstract methods - subclasses must override.
sub hw_type {
    my ($self) = @_;
    die ref($self) . " must implement hw_type()";
}

sub collect_data {
    my ($self) = @_;
    die ref($self) . " must implement collect_data()";
}

1;
