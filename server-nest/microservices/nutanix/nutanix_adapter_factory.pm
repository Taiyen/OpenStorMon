package nutanix_adapter_factory;

# Factory for creating API version-specific adapters

use strict;
use warnings;
use nutanix_v1_adapter;
use nutanix_v2_adapter;
use nutanix_v3_adapter;
use nutanix_v4_adapter;

# Singleton instances cache
my %adapter_cache = ();

# Create or return cached adapter for given API version
sub get_adapter {
    my ($class, $version) = @_;

    if (!defined $version) {
        die "API version is required";
    }

    # Return cached adapter if exists
    if (exists $adapter_cache{$version}) {
        return $adapter_cache{$version};
    }

    # Create new adapter based on version
    my $adapter;
    if ($version eq 'v1') {
        $adapter = nutanix_v1_adapter->new();
    }
    elsif ($version eq 'v2') {
        $adapter = nutanix_v2_adapter->new();
    }
    elsif ($version eq 'v3') {
        $adapter = nutanix_v3_adapter->new();
    }
    elsif ($version eq 'v4') {
        $adapter = nutanix_v4_adapter->new();
    }
    else {
        die "Unsupported API version: $version";
    }

    # Cache and return
    $adapter_cache{$version} = $adapter;
    return $adapter;
}

# Clear adapter cache (mainly for testing)
sub clear_cache {
    my ($class) = @_;
    %adapter_cache = ();
    return;
}

# Get list of supported API versions
sub get_supported_versions {
    my ($class) = @_;
    return ('v1', 'v2', 'v3', 'v4');
}

1;
