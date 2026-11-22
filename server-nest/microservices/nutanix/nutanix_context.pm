package nutanix_context;

# Context module for Nutanix Service
# Holds shared state and provides utilities for entity processors

use strict;
use warnings;
use POSIX qw(ceil);
use Scalar::Util;
use nutanix_config qw(get_api_versions get_page_max);
use nutanix_metrics_processor;
use nutanix_adapter_factory;
use nutanix_uuid_resolver;
use Xormon;

# Constructor
sub new {
    my ($class, $options) = @_;

    my $api_versions = get_api_versions($options->{type});
    if (!defined $api_versions) {
        die "Invalid deployment type: " . ($options->{type} // 'undefined');
    }

    # Detect migration: if service_data has cluster_uuids but uuid_format is not v4,
    # we are migrating from an older API version and should preserve legacy UUIDs
    my $service_data = $options->{service_data} // {};
    my $use_legacy_canonical = 0;
    if (defined $service_data->{cluster_uuids}
        && ref($service_data->{cluster_uuids}) eq 'ARRAY'
        && scalar(@{$service_data->{cluster_uuids}}) > 0
        && (!defined $service_data->{uuid_format} || $service_data->{uuid_format} ne 'v4'))
    {
        $use_legacy_canonical = 1;
    }

    # Load cluster_name_map from service_data (maps cluster name -> stored item_id)
    # This preserves backward-compatible cluster IDs across runs
    my $cluster_name_map = {};
    if (defined $service_data->{cluster_name_map}
        && ref($service_data->{cluster_name_map}) eq 'HASH')
    {
        $cluster_name_map = { %{$service_data->{cluster_name_map}} };
    }

    # Load host network counters from the previous run (host_uuid -> {ts,tx,rx}).
    # The counters are cumulative, so a rate can only be derived by differencing
    # against the previous collection.
    my $host_net_counters = {};
    if (defined $service_data->{host_net_counters}
        && ref($service_data->{host_net_counters}) eq 'HASH')
    {
        $host_net_counters = { %{$service_data->{host_net_counters}} };
    }

    # Load pool_uuid_map from service_data (maps cluster_uuid -> resolved pool item_id)
    # Confirmed pools are persisted here so we don't query the backend every run
    my $pool_uuid_map = {};
    if (defined $service_data->{pool_uuid_map}
        && ref($service_data->{pool_uuid_map}) eq 'HASH')
    {
        $pool_uuid_map = { %{$service_data->{pool_uuid_map}} };
    }

    my $self = {
        # External dependencies
        xormon        => $options->{xormon},
        nutanix       => $options->{nutanix},
        logger        => $options->{logger},
        async         => $options->{async},

        # Configuration
        data          => $options->{data},
        type          => $options->{type},
        hostcfg_id    => $options->{hostcfg_id},
        interval      => $options->{interval} // 60,
        page_max      => get_page_max(),
        api_versions  => $api_versions,

        # Timestamps
        timestamp_start               => $options->{timestamp_start},
        timestamp_end                 => $options->{timestamp_end},
        timestamp_start_cluster_node  => $options->{timestamp_start_cluster_node},
        timestamp_start_vm            => $options->{timestamp_start_vm},
        timestamp_start_disk_container_pool => $options->{timestamp_start_disk_container_pool},
        timestamp_start_vdisk         => $options->{timestamp_start_vdisk},

        # Shared state
        architecture  => [],
        arch_by_id    => {},
        conf          => {},
        perf          => {},
        saved_ids     => {},
        cluster_uuids => [],
        first_cluster_id => undef,
        host_cluster_map => {},
        vm_host_map   => {},
        vm_uuids      => [],
        vm_info       => {},
        vdisk_v4_info => {},
        perf_watermark => {},
        cluster_ssd_capacity => {},
        cluster_io_timeseries => {},    # IO time-series cache for pool v4 derivation

        # Cluster name -> stored ID mapping for backward compatibility
        cluster_name_map => $cluster_name_map,

        # Cluster UUID -> resolved storage pool UUID (persisted across runs)
        pool_uuid_map => $pool_uuid_map,

        # Previous run's host network counters, and the snapshot to persist
        host_net_counters      => $host_net_counters,
        host_net_counters_next => {},

        # Working copy of service_data; mutated in memory and written once at
        # the end of the run by flush_service_data
        service_data       => { %{$service_data} },
        service_data_dirty => 0,
        pool_uuid_map_dirty => 0,

        # UUID resolver for cross-version UUID normalization
        uuid_resolver => nutanix_uuid_resolver->new({
            use_legacy_canonical => $use_legacy_canonical,
            logger               => $options->{logger},
        }),

        # Metrics processor
        metrics_processor => nutanix_metrics_processor->new({
            interval => $options->{interval} // 60,
        }),

        # Adapter cache
        adapter_cache => {},
    };

    bless $self, $class;
    return $self;
}

# Get API adapter for entity type
sub get_adapter {
    my ($self, $entity_type) = @_;

    my $version = $self->{api_versions}{$entity_type};
    if (!defined $version) {
        die "No API version configured for entity type: $entity_type";
    }

    # Check cache first
    if (exists $self->{adapter_cache}{$version}) {
        return $self->{adapter_cache}{$version};
    }

    my $adapter = nutanix_adapter_factory->get_adapter($version);
    $self->{adapter_cache}{$version} = $adapter;
    return $adapter;
}

# Get API version for entity type
sub get_api_version {
    my ($self, $entity_type) = @_;
    return $self->{api_versions}{$entity_type};
}

# Add architecture entry
sub add_architecture {
    my ($self, $item_id, $label, $subsystem, $parents) = @_;

    $item_id = $self->resolve_uuid($item_id);
    my @resolved_parents = map { $self->resolve_uuid($_) } @{$parents // []};

    my $arch_entry = {
        "item_id"    => $item_id,
        "label"      => $label,
        "hw_type"    => "nutanix",
        "subsystem"  => $subsystem,
        "parents"    => \@resolved_parents,
        "hostcfg_id" => $self->{hostcfg_id},
    };

    push(@{$self->{architecture}}, $arch_entry);
    $self->{arch_by_id}{$item_id} = $arch_entry;
    $self->{saved_ids}{$item_id} = 1;

    return;
}

# Attach a network interface to an item's architecture entry.
#
# This is the structured home for MAC/IP: the metrics-server turns it into
# item_interfaces (with the interface name and the id of the interface's own
# item) plus item_ips and the item_interface_ips pairing -- none of which a
# comma-joined mac_address property can express. Same shape the linux and
# kubernetes collectors emit.
#
# Callable after the item was added, so a processor that discovers the NICs
# later (host NICs are a separate v4 endpoint) can still fill them in.
sub add_item_interface {
    my ($self, $item_id, $interface) = @_;

    $item_id = $self->resolve_uuid($item_id);

    my $entry = $self->{arch_by_id}{$item_id};
    return unless defined $entry;

    # mac is the conflict key on the backend side, so an interface without one
    # cannot be stored
    return unless defined $interface->{mac};

    $interface->{item_id} = $item_id;
    $interface->{ips} = $interface->{ips} // [];

    push(@{$entry->{interfaces}}, $interface);

    return;
}

# Check if ID was already saved
sub is_saved {
    my ($self, $id) = @_;
    $id = $self->resolve_uuid($id);
    return exists $self->{saved_ids}{$id};
}

# Mark ID as saved
sub mark_saved {
    my ($self, $id) = @_;
    $id = $self->resolve_uuid($id);
    $self->{saved_ids}{$id} = 1;
    return;
}

# Set configuration value (skips undefined values)
sub set_conf {
    my ($self, $uuid, $key, $value) = @_;
    return unless defined $value;
    $self->{conf}{$uuid}{$key} = $value;
    return;
}

# Get configuration value
sub get_conf {
    my ($self, $uuid, $key) = @_;
    return $self->{conf}{$uuid}{$key};
}

# Set performance value
sub set_perf {
    my ($self, $subsystem, $uuid, $timestamp, $metric, $value) = @_;
    $self->{perf}{'nutanix'}{$subsystem}{$uuid}{$timestamp}{$metric} = $value;
    return;
}

# Get performance hash reference
sub get_perf {
    my ($self) = @_;
    return $self->{perf};
}

# Clear performance hash
sub clear_perf {
    my ($self) = @_;
    $self->{perf} = {};
    return;
}

# Add cluster UUID
sub add_cluster_uuid {
    my ($self, $uuid) = @_;
    $uuid = $self->resolve_uuid($uuid);
    push(@{$self->{cluster_uuids}}, $uuid);

    if (!defined $self->{first_cluster_id}) {
        $self->{first_cluster_id} = $uuid;
    }

    return;
}

# Set host to cluster mapping
sub set_host_cluster {
    my ($self, $host_uuid, $cluster_uuid) = @_;
    $host_uuid = $self->resolve_uuid($host_uuid);
    $cluster_uuid = $self->resolve_uuid($cluster_uuid);
    $self->{host_cluster_map}{$host_uuid} = $cluster_uuid;
    return;
}

# Get cluster UUID for host
sub get_host_cluster {
    my ($self, $host_uuid) = @_;
    $host_uuid = $self->resolve_uuid($host_uuid);
    return $self->{host_cluster_map}{$host_uuid};
}

# Set VM to host mapping
sub set_vm_host {
    my ($self, $vm_uuid, $host_uuid) = @_;
    $vm_uuid = $self->resolve_uuid($vm_uuid);
    $host_uuid = $self->resolve_uuid($host_uuid);
    $self->{vm_host_map}{$vm_uuid} = $host_uuid;
    return;
}

# Get host UUID for VM
sub get_vm_host {
    my ($self, $vm_uuid) = @_;
    $vm_uuid = $self->resolve_uuid($vm_uuid);
    return $self->{vm_host_map}{$vm_uuid};
}

# Add VM UUID to list (for v4 vdisk processing)
sub add_vm_uuid {
    my ($self, $vm_uuid) = @_;
    push(@{$self->{vm_uuids}}, $vm_uuid);
    return;
}

# Get list of VM UUIDs
sub get_vm_uuids {
    my ($self) = @_;
    return $self->{vm_uuids};
}

# Add VM info (for v4 vdisk processing)
sub add_vm_info {
    my ($self, $vm_uuid, $info) = @_;
    $self->{vm_info}{$vm_uuid} = $info;
    return;
}

# Get VM info
sub get_vm_info {
    my ($self, $vm_uuid) = @_;
    return $self->{vm_info}{$vm_uuid};
}

# Add vdisk v4 info (for stats processing)
sub add_vdisk_v4_info {
    my ($self, $vdisk_uuid, $info) = @_;
    $self->{vdisk_v4_info}{$vdisk_uuid} = $info;
    return;
}

# Get all vdisk v4 infos
sub get_vdisk_v4_infos {
    my ($self) = @_;
    return $self->{vdisk_v4_info};
}

# Set cluster SSD capacity (aggregated from disks)
sub set_cluster_ssd_capacity {
    my ($self, $cluster_uuid, $capacity) = @_;
    $cluster_uuid = $self->resolve_uuid($cluster_uuid);
    $self->{cluster_ssd_capacity}{$cluster_uuid} = $capacity;
    return;
}

# Get cluster SSD capacity
sub get_cluster_ssd_capacity {
    my ($self, $cluster_uuid) = @_;
    $cluster_uuid = $self->resolve_uuid($cluster_uuid);
    return $self->{cluster_ssd_capacity}{$cluster_uuid};
}

# Generate host_vm composite ID
# Production order: "$vm_uuid-$host_uuid" to match legacy genHostVmId behavior
sub generate_host_vm_id {
    my ($self, $host_uuid, $vm_uuid) = @_;
    my $combined = "$vm_uuid-$host_uuid";
    return Xormon::create_hash_key_long($combined);
}

# Generate storage_container_vm composite ID
# Order "$vm_uuid-$container_uuid" mirrors generate_host_vm_id convention
sub generate_container_vm_id {
    my ($self, $container_uuid, $vm_uuid) = @_;
    my $combined = "$vm_uuid-$container_uuid";
    return Xormon::create_hash_key_long($combined);
}

# Resolve a stable storage_pool UUID for a given cluster.
# Returns the UUID of an existing pool entity (preserving PERF history from a
# previous collector version) if one is found under this cluster; otherwise
# returns the deterministic hash UUID used by the v4 synthetic pool.
sub resolve_pool_uuid {
    my ($self, $cluster_uuid) = @_;
    return undef if !defined $cluster_uuid || $cluster_uuid eq '';

    # Reuse the UUID remembered from a previous run (persisted in service_data)
    # so the pool keeps the same item_id and its PERF history across runs.
    if (exists $self->{pool_uuid_map}{$cluster_uuid}) {
        return $self->{pool_uuid_map}{$cluster_uuid};
    }

    # First time we see this cluster: derive the deterministic synthetic UUID
    # and remember it so it stays stable from now on.
    my $resolved = Xormon::create_hash_key_long("storage_pool_$cluster_uuid");
    $self->{pool_uuid_map}{$cluster_uuid} = $resolved;
    $self->{pool_uuid_map_dirty} = 1;
    return $resolved;
}

# Save performance data via xormon
sub save_perf {
    my ($self) = @_;

    if (!defined $self->{xormon}) {
        return;
    }

    $self->{xormon}->saveJSON2($self->{perf});
    $self->clear_perf();

    return;
}

# Save architecture via xormon
sub save_architecture {
    my ($self) = @_;

    if (!defined $self->{xormon}) {
        return;
    }

    $self->{xormon}->saveArchitecture($self->{architecture});

    return;
}

# Save configuration via xormon
sub save_conf {
    my ($self) = @_;

    if (!defined $self->{xormon}) {
        return;
    }

    $self->{xormon}->saveConfJSON($self->{conf});

    return;
}

# Stage a service_data key. Kept in memory so the run performs one write at the
# end (flush_service_data) rather than a full GET + PUT of the whole blob per
# key -- which also means a failed read can no longer wipe the keys it did not
# happen to be carrying.
sub update_service_data {
    my ($self, $key, $value, $force) = @_;

    $force = $force // 0;
    my $service_data = $self->{service_data};

    my $should_update = $force
        || !defined $service_data->{$key}
        || (Scalar::Util::looks_like_number($service_data->{$key})
            && Scalar::Util::looks_like_number($value)
            && $service_data->{$key} < $value);

    return unless $should_update;

    $service_data->{$key} = $value;
    $self->{service_data_dirty} = 1;

    return;
}

# Record how far the performance data of one entity type is really complete.
#
# The collector used to advance its stored timestamp to the end of the window
# whatever happened, so a request lost to a 429 left a permanent hole: the next
# cycle started after the data it had just missed. The watermark is the oldest
# point we can prove we have data up to -- for each entity either the newest
# sample we stored, or, when its request failed, the start of the window we
# asked for. The smallest of those wins, because one stored timestamp covers
# every entity of the type. Entities that answered without samples (powered
# off, nothing to report) put no constraint on it.
sub note_perf_watermark {
    my ($self, $entity, $timestamp) = @_;

    return if !defined $timestamp;

    my $current = $self->{perf_watermark}{$entity};
    if (!defined $current || $timestamp < $current) {
        $self->{perf_watermark}{$entity} = $timestamp;
    }

    return;
}

# Watermark of an entity type, or undef when nothing reported one.
sub get_perf_watermark {
    my ($self, $entity) = @_;
    return $self->{perf_watermark}{$entity};
}

# Persist everything staged this run, once.
sub flush_service_data {
    my ($self) = @_;

    return unless $self->{service_data_dirty};
    return unless defined $self->{xormon};

    $self->{xormon}->saveData($self->{service_data});
    $self->{service_data_dirty} = 0;

    return;
}

# Save health status via xormon
sub save_status {
    my ($self, $status_array) = @_;

    if (!defined $self->{xormon}) {
        return;
    }

    $self->{xormon}->saveStatus($status_array);

    return;
}

# Get logger
sub get_logger {
    my ($self) = @_;
    return $self->{logger};
}

# Log info message
sub log_info {
    my ($self, $message) = @_;
    if (defined $self->{logger}) {
        $self->{logger}->info($message);
    }
    return;
}

# Log error message
sub log_error {
    my ($self, $message) = @_;
    if (defined $self->{logger}) {
        $self->{logger}->error($message);
    }
    return;
}

# Get Nutanix API client
sub get_nutanix {
    my ($self) = @_;
    return $self->{nutanix};
}

# Get async HTTP client
sub get_async {
    my ($self) = @_;
    return $self->{async};
}

# Get metrics processor
sub get_metrics_processor {
    my ($self) = @_;
    return $self->{metrics_processor};
}

# Get UUID resolver
sub get_uuid_resolver {
    my ($self) = @_;
    return $self->{uuid_resolver};
}

# Resolve UUID through the resolver (convenience method)
sub resolve_uuid {
    my ($self, $uuid) = @_;
    return $self->{uuid_resolver}->resolve($uuid);
}

# Resolve cluster ID: uses cluster_name_map for backward compatibility.
# If the cluster name already has a stored ID, returns that ID.
# Otherwise, uses the API UUID and registers the new mapping.
# Also registers the mapping in the UUID resolver so sub-entities
# referencing this cluster by its API UUID get resolved correctly.
sub resolve_cluster_id {
    my ($self, $api_uuid, $cluster_name) = @_;

    return $api_uuid if !defined $api_uuid;
    return $api_uuid if !defined $cluster_name;

    my $name_map = $self->{cluster_name_map};
    my $resolver = $self->{uuid_resolver};

    if (exists $name_map->{$cluster_name}) {
        my $stored_id = $name_map->{$cluster_name};

        if ($stored_id ne $api_uuid) {
            # Force mapping: sub-entities referencing api_uuid get resolved to stored_id
            $resolver->register_canonical($api_uuid, $stored_id);
            $resolver->enable();
        }

        return $stored_id;
    }

    # New cluster: use API UUID, save to map
    $name_map->{$cluster_name} = $api_uuid;
    return $api_uuid;
}

# Get cluster name map (for saving to service_data)
sub get_cluster_name_map {
    my ($self) = @_;
    return $self->{cluster_name_map};
}

# Build parents array from UUIDs, filtering to only saved IDs
sub build_parents {
    my ($self, @potential_parents) = @_;

    my @parents = ();
    for my $parent_index (0 .. $#potential_parents) {
        my $parent_uuid = $potential_parents[$parent_index];
        if (defined $parent_uuid) {
            $parent_uuid = $self->resolve_uuid($parent_uuid);
            if ($self->is_saved($parent_uuid)) {
                push(@parents, $parent_uuid);
            }
        }
    }

    return \@parents;
}

# Get all data needed for saving
sub get_all_data {
    my ($self) = @_;

    return {
        architecture  => $self->{architecture},
        conf          => $self->{conf},
        perf          => $self->{perf},
        cluster_uuids => $self->{cluster_uuids},
    };
}

1;
