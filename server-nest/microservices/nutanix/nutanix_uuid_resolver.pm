package nutanix_uuid_resolver;

# UUID Resolver module for Nutanix Service
# Maps and normalizes UUIDs between API versions (v3 legacy vs v4 extId).
#
# When migrating from central (v3) to central_v4, cluster UUIDs may differ
# between v3 metadata.uuid and v4 extId. This module provides a canonical
# UUID for storage, ensuring DB continuity.
#
# Additionally, pool (v1) returns clusterUuid in v1 style which may differ
# from v4 extId for the same cluster.

use strict;
use warnings;

# Constructor
# Options:
#   use_legacy_canonical => 0|1  (1 = legacy/v3 UUID is canonical, 0 = v4 UUID is canonical)
#   logger               => logger object (optional)
sub new {
    my ($class, $options) = @_;
    $options //= {};

    my $self = {
        enabled              => 0,
        use_legacy_canonical => $options->{use_legacy_canonical} // 0,
        logger               => $options->{logger},

        # v4_uuid -> legacy_uuid mapping
        v4_to_legacy => {},
        # legacy_uuid -> v4_uuid mapping
        legacy_to_v4 => {},
        # canonical_uuid -> v4_uuid (for API calls)
        canonical_to_v4 => {},
        # any_uuid -> canonical_uuid (for resolve)
        any_to_canonical => {},
        # name -> { v4 => uuid, legacy => uuid } (for debugging)
        name_map => {},
    };

    bless $self, $class;
    return $self;
}

# Register a UUID mapping between v4 and legacy (v3/v1) UUID
# $v4_uuid    - UUID from v4 API (extId)
# $legacy_uuid - UUID from v3/v1 API
# $name       - entity name (for logging/debugging)
sub register {
    my ($self, $v4_uuid, $legacy_uuid, $name) = @_;

    return if !defined $v4_uuid;

    # Store bidirectional mapping
    if (defined $legacy_uuid && $legacy_uuid ne $v4_uuid) {
        $self->{v4_to_legacy}{$v4_uuid} = $legacy_uuid;
        $self->{legacy_to_v4}{$legacy_uuid} = $v4_uuid;
    }

    # Determine canonical UUID
    my $canonical;
    if ($self->{use_legacy_canonical} && defined $legacy_uuid) {
        $canonical = $legacy_uuid;
    }
    else {
        $canonical = $v4_uuid;
    }

    # Map both UUIDs to canonical
    $self->{any_to_canonical}{$v4_uuid} = $canonical;
    if (defined $legacy_uuid) {
        $self->{any_to_canonical}{$legacy_uuid} = $canonical;
    }

    # Map canonical to v4 (for API calls)
    $self->{canonical_to_v4}{$canonical} = $v4_uuid;

    # Store name mapping for debugging
    if (defined $name) {
        $self->{name_map}{$name} = {
            v4     => $v4_uuid,
            legacy => $legacy_uuid,
            canonical => $canonical,
        };
    }

    return;
}

# Register a forced canonical mapping (ignores use_legacy_canonical mode).
# Used by cluster_name_map to ensure stored IDs are always used as canonical.
# $uuid      - the UUID to remap (e.g., API UUID)
# $canonical - the forced canonical UUID (e.g., stored cluster ID)
sub register_canonical {
    my ($self, $uuid, $canonical) = @_;

    return if !defined $uuid || !defined $canonical;

    $self->{any_to_canonical}{$uuid} = $canonical;
    $self->{any_to_canonical}{$canonical} = $canonical;
    $self->{canonical_to_v4}{$canonical} = $uuid;

    return;
}

# Resolve any UUID to canonical UUID
# Returns the input UUID unchanged if not registered or resolver is disabled
sub resolve {
    my ($self, $uuid) = @_;

    return $uuid if !defined $uuid;
    return $uuid if !$self->{enabled};

    return $self->{any_to_canonical}{$uuid} // $uuid;
}

# Get v4 UUID for API calls from a canonical UUID
# Returns the input UUID unchanged if not registered or resolver is disabled
sub get_v4_uuid {
    my ($self, $canonical_uuid) = @_;

    return $canonical_uuid if !defined $canonical_uuid;
    return $canonical_uuid if !$self->{enabled};

    return $self->{canonical_to_v4}{$canonical_uuid} // $canonical_uuid;
}

# Enable the resolver (should only be enabled for central_v4)
sub enable {
    my ($self) = @_;
    $self->{enabled} = 1;
    return;
}

# Check if resolver is enabled
sub is_enabled {
    my ($self) = @_;
    return $self->{enabled};
}

# Get summary for logging
sub get_summary {
    my ($self) = @_;

    my $total_mappings = scalar(keys %{$self->{v4_to_legacy}});
    my $total_registered = scalar(keys %{$self->{any_to_canonical}});
    my $mode = $self->{use_legacy_canonical} ? 'legacy_canonical' : 'v4_canonical';

    return "UUID resolver: enabled=$self->{enabled} mode=$mode mappings=$total_mappings registered=$total_registered";
}

1;
