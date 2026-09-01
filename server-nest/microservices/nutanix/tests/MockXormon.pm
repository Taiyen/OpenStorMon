package MockXormon;

# Mock Xormon object for integration testing
# Captures all save* calls into memory for later comparison
# instead of making real HTTP calls to the metrics server

use strict;
use warnings;
use JSON;

sub new {
    my ($class, $initial_service_data) = @_;

    my $self = {
        # Captured data
        perf_calls       => [],
        architecture     => undef,
        conf             => undef,
        status_calls     => [],
        events           => undef,
        service_data     => $initial_service_data // {},

        # Connection state
        connected        => undef,
        has_data         => undef,

        # Job tracking
        jobs             => [],
        destinations     => undef,
    };

    bless $self, $class;
    return $self;
}

# --- Captured methods (mirror Xormon.pm interface) ---

sub saveJSON2 {
    my ($self, $data) = @_;
    # Deep-copy to avoid aliasing issues when perf hash is cleared
    my $copy = decode_json(encode_json($data));
    push @{$self->{perf_calls}}, $copy;
    return;
}

sub saveArchitecture {
    my ($self, $data) = @_;
    $self->{architecture} = decode_json(encode_json($data));
    return;
}

sub saveConfJSON {
    my ($self, $data) = @_;
    $self->{conf} = decode_json(encode_json($data));
    return;
}

sub saveStatus {
    my ($self, $data) = @_;
    my $copy = decode_json(encode_json($data));
    push @{$self->{status_calls}}, $copy;
    return;
}

sub saveEvents {
    my ($self, $data) = @_;
    $self->{events} = decode_json(encode_json($data));
    return;
}

sub saveData {
    my ($self, $data) = @_;
    $self->{service_data} = decode_json(encode_json($data));
    return;
}

sub getData {
    my ($self) = @_;
    # Return a deep copy so callers can modify without affecting stored state
    return decode_json(encode_json($self->{service_data}));
}

sub isConnected {
    my ($self, $status, $message) = @_;
    $self->{connected} = [$status, $message // ''];
    return;
}

sub hasData {
    my ($self, $status, $message) = @_;
    $self->{has_data} = [$status, $message // ''];
    return;
}

sub startJob {
    my ($self, $job, $identification, $pid) = @_;
    push @{$self->{jobs}}, { action => 'start', job => $job, id => $identification };
    return;
}

sub endJob {
    my ($self, $job, $identification, $status, $pid) = @_;
    push @{$self->{jobs}}, { action => 'end', job => $job, id => $identification, status => $status };
    return;
}

sub setDestinations {
    my ($self, $destinations) = @_;
    $self->{destinations} = $destinations;
    return;
}

# --- Methods for test comparison ---

# Merge all perf_calls into a single hash: {hw_type}{subsystem}{uuid}{timestamp}{metric} = value
sub get_merged_perf {
    my ($self) = @_;
    my %merged;

    for my $perf_hash (@{$self->{perf_calls}}) {
        for my $hw_type (keys %{$perf_hash}) {
            for my $subsystem (keys %{$perf_hash->{$hw_type}}) {
                for my $uuid (keys %{$perf_hash->{$hw_type}{$subsystem}}) {
                    for my $ts (keys %{$perf_hash->{$hw_type}{$subsystem}{$uuid}}) {
                        for my $metric (keys %{$perf_hash->{$hw_type}{$subsystem}{$uuid}{$ts}}) {
                            $merged{$hw_type}{$subsystem}{$uuid}{$ts}{$metric} =
                                $perf_hash->{$hw_type}{$subsystem}{$uuid}{$ts}{$metric};
                        }
                    }
                }
            }
        }
    }

    return \%merged;
}

# Get captured architecture array
sub get_architecture {
    my ($self) = @_;
    return $self->{architecture} // [];
}

# Get captured conf hash
sub get_conf {
    my ($self) = @_;
    return $self->{conf} // {};
}

# Merge all status calls into a single array
sub get_all_status {
    my ($self) = @_;
    my @all;
    for my $status_arr (@{$self->{status_calls}}) {
        push @all, @{$status_arr};
    }
    return \@all;
}

# Get captured events
sub get_events {
    my ($self) = @_;
    return $self->{events} // [];
}

# Get final service data state
sub get_service_data {
    my ($self) = @_;
    return $self->{service_data};
}

# Get connection state
sub get_connected {
    my ($self) = @_;
    return $self->{connected};
}

# Get has_data state
sub get_has_data {
    my ($self) = @_;
    return $self->{has_data};
}

1;
