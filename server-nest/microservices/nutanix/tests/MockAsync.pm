package MockAsync;

# Mock HTTP::Async for testing
# Accepts mock request hashrefs from MockNutanix and returns mock HTTP responses
# with the correct fixture data loaded from disk.

use strict;
use warnings;
use JSON;

sub new {
    my ($class, $mock_nutanix) = @_;
    return bless {
        queue    => [],
        nutanix  => $mock_nutanix,
        total    => 0,
    }, $class;
}

sub add {
    my ($self, $request) = @_;
    push @{$self->{queue}}, $request;
    $self->{total}++;
    return;
}

sub info {
    my ($self) = @_;
    return "MockAsync: " . scalar(@{$self->{queue}}) . " pending, " . $self->{total} . " total";
}

sub wait_for_next_response {
    my ($self) = @_;

    my $request = shift @{$self->{queue}};
    return undef unless defined $request;

    my $mock_type = $request->{_mock_type};
    my $uuid      = $request->{_uuid};
    my $data;

    if ($mock_type eq 'vm_perf') {
        $data = $self->{nutanix}->getVMPerf(
            $uuid,
            $request->{_metrics},
            $request->{_start},
            $request->{_end},
            $request->{_interval},
        );
    } elsif ($mock_type eq 'vm_perf_v4') {
        $data = $self->{nutanix}->getVMPerfV4(
            $uuid,
            $request->{_start},
            $request->{_end},
            $request->{_interval},
        );
    } elsif ($mock_type eq 'vdisk_perf') {
        $data = $self->{nutanix}->getVdiskPerf(
            $uuid,
            $request->{_metrics},
            $request->{_start},
            $request->{_end},
            $request->{_interval},
            $request->{_api},
        );
    } else {
        warn "MockAsync: unknown mock type: $mock_type\n";
        return undef;
    }

    # Create a mock HTTP::Response-like object
    my $content = defined $data ? encode_json($data) : '{}';

    return MockAsyncResponse->new(
        200,
        $content,
        $uuid,
        "mock://$mock_type/$uuid",
    );
}

package MockAsyncResponse;

sub new {
    my ($class, $rc, $content, $uuid, $uri) = @_;
    return bless {
        _rc      => $rc,
        _msg     => 'OK',
        _content => $content,
        _request => {
            _uri     => $uri,
            _headers => { uuid => $uuid },
        },
    }, $class;
}

sub content {
    my ($self) = @_;
    return $self->{_content};
}

1;
