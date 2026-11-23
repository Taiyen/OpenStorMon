package nutanix_host;

# Host/Node entity processor for Nutanix Service

use strict;
use warnings;
use parent 'nutanix_entity_processor';
use POSIX qw(ceil);
use Xormon;

# One sample window of the legacy host stats, in the same unit as
# hypervisor_timespan_usecs. The reported byte value is the cumulative counter
# multiplied by however many windows the snapshot spans, so dividing by
# span / this recovers the plain counter.
use constant NETWORK_SAMPLE_WINDOW_USECS => 30 * 1000000;

# A stale saved counter would smear one huge delta over a long gap, so give up
# and re-baseline instead of publishing it.
use constant NETWORK_MAX_COUNTER_AGE => 3600;

# Get entity type
sub get_entity_type {
    my ($self) = @_;
    return 'host';
}

# Get subsystem name
sub get_subsystem {
    my ($self) = @_;
    return 'host';
}

# Process hosts
sub process {
    my ($self) = @_;

    my $ctx = $self->ctx;
    my $nutanix = $ctx->get_nutanix();
    my $api_version = $self->get_api_version();
    my $adapter = $self->get_adapter();
    my $page_max = $ctx->{page_max};

    my $actual_data_check = 0;

    # v4 uses pagination
    if ($api_version eq 'v4') {
        # One snapshot for the whole cluster, before the per-host loop reads it
        $self->collect_network_counters();

        my $page = 1;
        my $continue_loop = 1;

        while ($continue_loop) {
            my $nodes = $nutanix->getNodes($api_version, $self->page_size(), $page);
            Xormon::keepLastResponse($nodes, 'nutanix', $ctx->{hostcfg_id}, 'nodes_' . $page);

            if (!$self->should_continue_pagination($nodes, $page)) {
                $continue_loop = 0;
                last;
            }

            my ($count, $current_page, $total_pages) = $self->get_entity_count_for_log($nodes, $page);
            $self->log_info("fetching $count hosts [step $current_page / $total_pages]");

            my $entities = $adapter->get_entities($nodes);
            my $entity_count = scalar(@{$entities});

            for my $entity_index (0 .. $entity_count - 1) {
                my $host = $entities->[$entity_index];
                my $has_data = $self->process_host($host);

                if ($has_data) {
                    $actual_data_check = 1;
                }
            }

            $page = $page + 1;
        }
    }
    else {
        # Legacy APIs - no pagination
        my $nodes = $nutanix->getNodes($api_version);
        Xormon::keepLastResponse($nodes, 'nutanix', $ctx->{hostcfg_id}, 'nodes');

        my $entities = $adapter->get_entities($nodes);
        my $entity_count = scalar(@{$entities});

        $self->log_info("fetching $entity_count hosts");

        # v2 host entities already carry the stats block; v3 does not
        $self->collect_network_counters($api_version eq 'v2' ? $entities : undef);

        for my $entity_index (0 .. $entity_count - 1) {
            my $host = $entities->[$entity_index];
            my $has_data = $self->process_host($host);

            if ($has_data) {
                $actual_data_check = 1;
            }
        }
    }

    # Hand this run's counters to the next one so it can difference against them.
    # Baselines for hosts that reported nothing this run are carried forward, so
    # one missed snapshot does not also cost them the next interval; anything
    # past the re-baseline cutoff is dropped, which keeps decommissioned hosts
    # from accumulating in service_data forever.
    my $counters = $ctx->{host_net_counters_next};
    my $cutoff = time() - NETWORK_MAX_COUNTER_AGE;

    for my $uuid (keys %{$ctx->{host_net_counters}}) {
        next if exists $counters->{$uuid};

        my $previous = $ctx->{host_net_counters}{$uuid};
        next unless defined $previous && defined $previous->{ts} && $previous->{ts} >= $cutoff;

        $counters->{$uuid} = $previous;
    }

    if (scalar(keys %{$counters}) > 0) {
        $ctx->update_service_data('host_net_counters', $counters, 1);
    }

    # Return whether we got actual data
    return $actual_data_check;
}

# Process single host
sub process_host {
    my ($self, $host) = @_;

    my $ctx = $self->ctx;
    my $api_version = $self->get_api_version();
    my $adapter = $self->get_adapter();
    my $nutanix = $ctx->get_nutanix();

    # Get host identifiers
    my $host_uuid = $adapter->get_host_uuid($host);
    my $host_name = $adapter->get_host_name($host);
    my $raw_cluster_uuid = $adapter->get_host_cluster_uuid($host);

    # Skip if no cluster UUID
    if (!defined $raw_cluster_uuid) {
        return 0;
    }

    # Resolve UUIDs through resolver
    my $cluster_uuid = $ctx->resolve_uuid($raw_cluster_uuid);

    # Store host to cluster mapping
    $ctx->set_host_cluster($host_uuid, $cluster_uuid);

    # Set configuration
    $self->set_conf($host_uuid, 'name', $host_name);
    $self->set_conf($host_uuid, 'ip_address', $adapter->get_host_ip_address($host));
    $self->set_conf($host_uuid, 'memory', $adapter->get_host_memory_capacity($host));
    $self->set_conf($host_uuid, 'cpu_count', $adapter->get_host_cpu_cores($host));
    $self->set_conf($host_uuid, 'socket_count', $adapter->get_host_cpu_sockets($host));
    $self->set_conf($host_uuid, 'cpu_model', $adapter->get_host_cpu_model($host));
    $self->set_conf($host_uuid, 'version', $adapter->get_host_hypervisor_version($host));
    $self->set_conf($host_uuid, 'parent_cluster', $cluster_uuid);

    # V4-specific config fields
    if ($api_version eq 'v4') {
        $self->set_conf($host_uuid, 'boot_time', $adapter->get_host_boot_time($host));
        $self->set_conf($host_uuid, 'cpu_threads', $adapter->get_host_cpu_threads($host));
        $self->set_conf($host_uuid, 'gpu_count', $adapter->get_host_gpu_count($host));
        $self->set_conf($host_uuid, 'secure_boot', $adapter->get_host_secure_boot($host));
        $self->set_conf($host_uuid, 'hardware_virtualized', $adapter->get_host_hardware_virtualized($host));
        $self->set_conf($host_uuid, 'maintenance_state', $adapter->get_host_maintenance_state($host));
        $self->set_conf($host_uuid, 'node_status', $adapter->get_host_node_status($host));
        $self->set_conf($host_uuid, 'block_model', $adapter->get_host_block_model($host));
        $self->set_conf($host_uuid, 'node_serial', $adapter->get_host_node_serial($host));
        $self->set_conf($host_uuid, 'acropolis_state', $adapter->get_host_acropolis_state($host));
        $self->set_conf($host_uuid, 'hypervisor_vm_count', $adapter->get_host_hypervisor_vm_count($host));
    }

    # Process usage stats for v2/v1
    if ($api_version eq 'v2' || $api_version eq 'v1') {
        my $usage_stats = $adapter->get_host_usage_stats($host);
        $self->set_conf($host_uuid, 'capacity_used', $usage_stats->{'storage.usage_bytes'});
        $self->set_conf($host_uuid, 'capacity_free', $usage_stats->{'storage.free_bytes'});
        $self->set_conf($host_uuid, 'capacity_total', $usage_stats->{'storage.capacity_bytes'});
        $self->set_conf($host_uuid, 'capacity_used_logical', $usage_stats->{'storage.logical_usage_bytes'});
        $self->set_conf($host_uuid, 'ssd_capacity_used', $usage_stats->{'storage_tier.ssd.usage_bytes'});
        $self->set_conf($host_uuid, 'ssd_capacity_free', $usage_stats->{'storage_tier.ssd.free_bytes'});
        $self->set_conf($host_uuid, 'ssd_capacity_total', $usage_stats->{'storage_tier.ssd.capacity_bytes'});
    }

    # Build parents array
    my $parents = $ctx->build_parents($cluster_uuid);

    # Get label (with fallback for v3)
    my $label = $host_name;
    if (!defined $label && $api_version eq 'v3') {
        $label = $adapter->get_host_serial_number($host) // $host_uuid;
    }
    $label = $label // $host_uuid;

    # Add architecture entry
    $self->add_architecture($host_uuid, $label, $parents);

    # Fetch and process performance data
    my $has_actual_data = $self->fetch_host_perf($host, $host_uuid);

    # v3/v4 have no inline usage stats — populate capacity config from latest perf
    # so the capacity configuration tables are not empty.
    if ($api_version ne 'v1' && $api_version ne 'v2') {
        $self->set_conf_from_latest_perf($host_uuid, ['capacity_used', 'capacity_free', 'capacity_total']);
    }

    # Derive capacity_used_percent from the capacity time-series
    # (stored in the metrics_nutanix_host_1 overflow table)
    $self->compute_capacity_percent($host_uuid);

    # Network throughput, derived from the cluster-wide counter snapshot
    $self->store_host_network_rate($host_uuid);

    return $has_actual_data;
}

# Fetch host performance data
sub fetch_host_perf {
    my ($self, $host, $host_uuid) = @_;

    my $ctx = $self->ctx;
    my $nutanix = $ctx->get_nutanix();
    my $adapter = $self->get_adapter();
    my $api_version = $self->get_api_version();
    my $timestamp_start = $ctx->{timestamp_start_cluster_node};
    my $timestamp_end = $ctx->{timestamp_end};
    my $interval = $ctx->{interval};

    # Use same API version for stats (v4 stats endpoint exists)
    my $perf_api_version = ($api_version eq 'v1') ? 'v1' : ($api_version eq 'v4') ? 'v4' : 'v2';

    my $metrics = "hypervisor_cpu_usage_ppm,hypervisor_memory_usage_ppm,storage.usage_bytes,storage.free_bytes,storage.capacity_bytes";

    # v4 requires cluster_uuid for host stats - use v4 UUID for API call
    my $cluster_uuid;
    if ($perf_api_version eq 'v4') {
        my $raw_cluster_uuid = $adapter->get_host_cluster_uuid($host);
        $cluster_uuid = $ctx->get_uuid_resolver()->get_v4_uuid(
            $ctx->resolve_uuid($raw_cluster_uuid)
        );
    }

    my $node_perf = $nutanix->getNodePerf(
        $host_uuid,
        $metrics,
        $timestamp_start,
        $timestamp_end,
        $interval,
        $perf_api_version,
        $cluster_uuid
    );

    my $last_timestamp = $self->process_host_perf_data($host, $host_uuid, $node_perf, $perf_api_version);

    # Check if we got actual recent data
    my $has_actual_data = 0;
    if (defined $last_timestamp && (time() - $last_timestamp) < (20 * 60)) {
        $has_actual_data = 1;
    }

    return $has_actual_data;
}

# Take one cluster-wide snapshot of the host network counters.
#
# Called once per run rather than per host: the legacy host list carries a stats
# block for every host in a single request. On v2 that list is the very same
# request process() already made, so the caller passes those entities in instead
# of paying for it twice; v3/v4 host payloads have no network metrics and need
# the legacy call. v1 predates the v2 gateway and simply gets no network metrics.
sub collect_network_counters {
    my ($self, $entities) = @_;

    my $ctx = $self->ctx;

    return if $self->get_api_version() eq 'v1';

    if (!defined $entities) {
        my $response = $ctx->get_nutanix()->getHostsNetworkCounters();
        $entities = (defined $response && ref($response) eq 'HASH') ? $response->{entities} : undef;

        if (!defined $entities || ref($entities) ne 'ARRAY') {
            $self->log_info("no host network counters available");
            return;
        }
    }

    my $now = time();
    my $skipped = 0;

    for my $host (@{$entities}) {
        my $uuid = $host->{uuid};
        next unless defined $uuid;

        my $stats = $host->{stats};
        next unless defined $stats && ref($stats) eq 'HASH';

        # The byte values are the counter times the number of 30s windows the
        # snapshot spans; undo that so consecutive runs are comparable. A span
        # shorter than half a window rounds to zero and is as unusable as a
        # missing one, so both fail the same guard and are counted the same way
        my $span = $stats->{hypervisor_timespan_usecs};
        my $windows = defined $span && $span > 0
            ? sprintf('%.0f', $span / NETWORK_SAMPLE_WINDOW_USECS)
            : 0;
        if ($windows < 1) {
            $skipped = $skipped + 1;
            next;
        }

        my $tx = $stats->{hypervisor_num_transmitted_bytes};
        my $rx = $stats->{hypervisor_num_received_bytes};

        # -1 marks a window with no sample
        if (!defined $tx || !defined $rx || $tx < 0 || $rx < 0) {
            $skipped = $skipped + 1;
            next;
        }

        $ctx->{host_net_counters_next}{$uuid} = {
            ts => $now,
            tx => $tx / $windows,
            rx => $rx / $windows,
        };
    }

    if ($skipped > 0) {
        $self->log_info("$skipped host(s) reported no network counter this run");
    }

    return;
}

# Publish received/transmitted for one host by differencing this run's counter
# against the one saved by the previous run.
sub store_host_network_rate {
    my ($self, $host_uuid) = @_;

    my $ctx = $self->ctx;

    # The snapshot is keyed by the legacy host uuid. On every deployment type
    # seen so far that is the same string the adapter yields (the v4 extId
    # included), but fall back to the canonical form rather than silently
    # publishing nothing if some version ever disagrees.
    my $resolved = $ctx->resolve_uuid($host_uuid);

    my $current = $ctx->{host_net_counters_next}{$host_uuid}
        // $ctx->{host_net_counters_next}{$resolved};
    return unless defined $current;

    my $previous = $ctx->{host_net_counters}{$host_uuid}
        // $ctx->{host_net_counters}{$resolved};

    # First run for this host only establishes the baseline
    if (!defined $previous
        || !defined $previous->{ts}
        || !defined $previous->{tx}
        || !defined $previous->{rx})
    {
        $self->log_info("host $host_uuid: no previous network counter, baseline only");
        return;
    }

    my $elapsed = $current->{ts} - $previous->{ts};
    if ($elapsed <= 0 || $elapsed > NETWORK_MAX_COUNTER_AGE) {
        $self->log_info("host $host_uuid: previous network counter ${elapsed}s old, re-baselining");
        return;
    }

    my $tx_delta = $current->{tx} - $previous->{tx};
    my $rx_delta = $current->{rx} - $previous->{rx};

    # A negative delta means the counter restarted (host reboot) -- skip this
    # run and let the next one measure against the new baseline
    if ($tx_delta < 0 || $rx_delta < 0) {
        $self->log_info("host $host_uuid: network counter went backwards, re-baselining");
        return;
    }

    # The counters are only read once per run, so what we have is one average
    # over the whole gap between the two reads -- not a reading for one instant.
    # Attribute it to every sample this run already published for the host: a
    # single data point would leave the rest of the series NULL and the graph
    # full of holes, and minting timestamps of our own would emit rows carrying
    # nothing but these two overflow-table columns (which the metrics-server
    # still inserts into the primary table as all-NULL rows).
    my $entity_perf = $ctx->get_perf()->{'nutanix'}{$self->get_subsystem()}{$host_uuid};
    return unless defined $entity_perf;

    my $tx_rate = $tx_delta / $elapsed;
    my $rx_rate = $rx_delta / $elapsed;

    for my $timestamp (keys %{$entity_perf}) {
        $self->set_perf($host_uuid, $timestamp, 'transmitted', $tx_rate);
        $self->set_perf($host_uuid, $timestamp, 'received', $rx_rate);
    }

    return;
}

# Process host performance data
sub process_host_perf_data {
    my ($self, $host, $host_uuid, $perf_data, $api_version) = @_;

    # V4 uses different response format
    if ($api_version eq 'v4') {
        return $self->process_host_perf_data_v4($host, $host_uuid, $perf_data);
    }

    my $ctx = $self->ctx;
    my $interval = $ctx->{interval};
    my $adapter = $self->get_adapter();
    my $metrics_processor = $ctx->get_metrics_processor();
    my $perf_hash = $ctx->get_perf();

    my $responses_key;
    my $start_time_key;

    if ($api_version eq 'v1') {
        $responses_key = 'statsSpecificResponses';
        $start_time_key = 'startTimeInUsecs';
    }
    else {
        $responses_key = 'stats_specific_responses';
        $start_time_key = 'start_time_in_usecs';
    }

    my $responses = $perf_data->{$responses_key};
    if (!defined $responses || ref($responses) ne 'ARRAY') {
        return undef;
    }

    my $memory_capacity = $adapter->get_host_memory_capacity($host);
    my $cpu_cores = $adapter->get_host_cpu_cores($host);
    my $last_timestamp = undef;

    my $response_count = scalar(@{$responses});
    for my $response_index (0 .. $response_count - 1) {
        my $metrics_data = $responses->[$response_index];
        my $metric_name = $metrics_data->{metric};
        my $start_time = ceil($metrics_data->{$start_time_key} / 1000000);
        my $values = $metrics_data->{values};

        if (!defined $values || ref($values) ne 'ARRAY') {
            next;
        }

        my $current_time = $start_time;
        my $value_count = scalar(@{$values});

        for my $value_index (0 .. $value_count - 1) {
            my $raw_value = $values->[$value_index];

            # Ensure non-negative
            if ($raw_value < 0) {
                $raw_value = 0;
            }

            # Special handling for memory metrics
            if ($metric_name eq 'hypervisor_memory_usage_ppm' && defined $memory_capacity) {
                my $ppm_ratio = $raw_value / 1000000;
                $perf_hash->{'nutanix'}{'host'}{$host_uuid}{$current_time}{'memory_used'} = $memory_capacity * $ppm_ratio;
                $perf_hash->{'nutanix'}{'host'}{$host_uuid}{$current_time}{'memory_free'} = $memory_capacity * (1 - $ppm_ratio);
            }

            # Special handling for CPU metrics
            if ($metric_name eq 'hypervisor_cpu_usage_ppm' && defined $cpu_cores) {
                my $ppm_ratio = $raw_value / 1000000;
                $perf_hash->{'nutanix'}{'host'}{$host_uuid}{$current_time}{'cpu_utilization_cores'} = $cpu_cores * $ppm_ratio;
            }

            # Standard metric transformation
            my $result = $metrics_processor->transform_metric($metric_name, $raw_value);
            $perf_hash->{'nutanix'}{'host'}{$host_uuid}{$current_time}{$result->{label}} = $result->{value};

            # Update conf if not set
            if (!defined $ctx->get_conf($host_uuid, $result->{label})) {
                $self->set_conf($host_uuid, $result->{label}, $result->{value});
            }

            # Set additional static metrics
            if (defined $cpu_cores) {
                $perf_hash->{'nutanix'}{'host'}{$host_uuid}{$current_time}{'cpu_cores'} = $cpu_cores;
            }
            if (defined $memory_capacity) {
                $perf_hash->{'nutanix'}{'host'}{$host_uuid}{$current_time}{'memory_total'} = $memory_capacity;
            }

            $last_timestamp = $current_time;
            $current_time = $current_time + $interval;
        }
    }

    return $last_timestamp;
}

# Process host performance data for v4 API
sub process_host_perf_data_v4 {
    my ($self, $host, $host_uuid, $perf_data) = @_;

    my $ctx = $self->ctx;
    my $adapter = $self->get_adapter();
    my $perf_hash = $ctx->get_perf();

    my $data = $perf_data->{data};
    if (!defined $data) {
        return undef;
    }

    my $memory_capacity = $adapter->get_host_memory_capacity($host);
    my $cpu_cores = $adapter->get_host_cpu_cores($host);
    my $last_timestamp = undef;

    # V4 metric name to internal label mapping
    # Labels must match v1/v2 dictionary in nutanix_config.pm for historical consistency
    my %v4_metric_map = (
        'hypervisorCpuUsagePpm'           => 'cpu_utilization_percent',
        'aggregateHypervisorMemoryUsagePpm' => 'memory_usage',           # v1/v2: memory_usage
        'overallMemoryUsagePpm'           => 'memory_usage',             # v1/v2: memory_usage
        'storageUsageBytes'               => 'capacity_used',
        'freePhysicalStorageBytes'        => 'capacity_free',
        'storageCapacityBytes'            => 'capacity_total',
        'controllerNumIops'               => 'total_io',                 # v1/v2: controller_num_io -> total_io
        'controllerNumReadIops'           => 'read_io',                  # v1/v2: controller_num_read_io -> read_io
        'controllerNumWriteIops'          => 'write_io',                 # v1/v2: controller_num_write_io -> write_io
        'controllerReadIoBandwidthKbps'   => 'read_io_bandwidth',        # v1/v2: controller_read_io_bandwidth_kBps -> read_io_bandwidth
        'controllerWriteIoBandwidthKbps'  => 'write_io_bandwidth',       # v1/v2: controller_write_io_bandwidth_kBps -> write_io_bandwidth
        'controllerAvgIoLatencyUsecs'     => 'total_io_latency',         # v1/v2: controller_avg_io_latency_usecs -> total_io_latency
        'controllerAvgReadIoLatencyUsecs' => 'read_io_latency',          # v1/v2: controller_avg_read_io_latency_usecs -> read_io_latency
        'controllerAvgWriteIoLatencyUsecs' => 'write_io_latency',        # v1/v2: controller_avg_write_io_latency_usecs -> write_io_latency
        # NEW v4 metrics - Health
        'healthCheckScore'                => 'health_score',
        # NEW v4 metrics - Logical storage
        'logicalStorageUsageBytes'        => 'logical_storage_used',
        # NEW v4 metrics - Memory/CPU capacity (historical)
        'memoryCapacityBytes'             => 'memory_capacity',
        'cpuCapacityHz'                   => 'cpu_capacity_hz',
        # NEW v4 metrics - IO bandwidth total
        'ioBandwidthKbps'                 => 'total_io_bandwidth',
        # Anomaly detection buffer metrics (upper/lower bounds)
        'controllerAvgIoLatencyUsecsUpperBuf'       => 'total_io_latency_upper_buf',
        'controllerAvgIoLatencyUsecsLowerBuf'       => 'total_io_latency_lower_buf',
        'controllerAvgReadIoLatencyUsecsUpperBuf'   => 'read_io_latency_upper_buf',
        'controllerAvgReadIoLatencyUsecsLowerBuf'   => 'read_io_latency_lower_buf',
        'controllerAvgWriteIoLatencyUsecsUpperBuf'  => 'write_io_latency_upper_buf',
        'controllerAvgWriteIoLatencyUsecsLowerBuf'  => 'write_io_latency_lower_buf',
        'controllerNumIopsUpperBuf'                 => 'total_io_upper_buf',
        'controllerNumIopsLowerBuf'                 => 'total_io_lower_buf',
        'controllerNumReadIopsUpperBuf'             => 'read_io_upper_buf',
        'controllerNumReadIopsLowerBuf'             => 'read_io_lower_buf',
        'controllerNumWriteIopsUpperBuf'            => 'write_io_upper_buf',
        'controllerNumWriteIopsLowerBuf'            => 'write_io_lower_buf',
        'hypervisorCpuUsagePpmUpperBuf'             => 'cpu_utilization_percent_upper_buf',
        'hypervisorCpuUsagePpmLowerBuf'             => 'cpu_utilization_percent_lower_buf',
        'aggregateHypervisorMemoryUsagePpmUpperBuf' => 'memory_usage_upper_buf',
        'aggregateHypervisorMemoryUsagePpmLowerBuf' => 'memory_usage_lower_buf',
        'overallMemoryUsagePpmUpperBuf'             => 'memory_usage_upper_buf',
        'overallMemoryUsagePpmLowerBuf'             => 'memory_usage_lower_buf',
        'ioBandwidthKbpsUpperBuf'                   => 'total_io_bandwidth_upper_buf',
        'ioBandwidthKbpsLowerBuf'                   => 'total_io_bandwidth_lower_buf',
        'controllerReadIoBandwidthKbpsUpperBuf'     => 'read_io_bandwidth_upper_buf',
        'controllerReadIoBandwidthKbpsLowerBuf'     => 'read_io_bandwidth_lower_buf',
        'controllerWriteIoBandwidthKbpsUpperBuf'    => 'write_io_bandwidth_upper_buf',
        'controllerWriteIoBandwidthKbpsLowerBuf'    => 'write_io_bandwidth_lower_buf',
    );

    for my $v4_metric (keys %v4_metric_map) {
        my $time_values = $data->{$v4_metric};
        if (!defined $time_values || ref($time_values) ne 'ARRAY') {
            next;
        }

        my $label = $v4_metric_map{$v4_metric};

        for my $entry (@{$time_values}) {
            my $timestamp_str = $entry->{timestamp};
            my $value = $entry->{value} // 0;  # Treat null as 0

            if (!defined $timestamp_str) {
                next;
            }

            my $timestamp = $self->parse_iso_timestamp($timestamp_str);
            if (!defined $timestamp) {
                next;
            }

            # Strip anomaly buffer suffix for unit conversion matching
            my $metric_for_unit = $v4_metric;
            $metric_for_unit =~ s/(Upper|Lower)Buf$//;

            # Unit conversions to match v1/v2 dictionary
            if ($metric_for_unit =~ /Ppm$/) {
                # Convert ppm to percent (÷10000)
                $value = $value / 10000;
            }
            elsif ($metric_for_unit =~ /LatencyUsecs$/) {
                # Convert microseconds to milliseconds (÷1000)
                $value = $value / 1000;
            }
            elsif ($metric_for_unit =~ /BandwidthKbps$/) {
                # Convert kBps to bytes (*1024)
                $value = $value * 1024;
            }

            $perf_hash->{'nutanix'}{'host'}{$host_uuid}{$timestamp}{$label} = $value;

            # Special handling for CPU metrics
            if ($v4_metric eq 'hypervisorCpuUsagePpm' && defined $cpu_cores) {
                my $ppm_ratio = $entry->{value} / 1000000;
                $perf_hash->{'nutanix'}{'host'}{$host_uuid}{$timestamp}{'cpu_utilization_cores'} = $cpu_cores * $ppm_ratio;
            }

            # Special handling for memory metrics
            if (($v4_metric eq 'aggregateHypervisorMemoryUsagePpm' || $v4_metric eq 'overallMemoryUsagePpm') && defined $memory_capacity) {
                my $ppm_ratio = $entry->{value} / 1000000;
                $perf_hash->{'nutanix'}{'host'}{$host_uuid}{$timestamp}{'memory_used'} = $memory_capacity * $ppm_ratio;
                $perf_hash->{'nutanix'}{'host'}{$host_uuid}{$timestamp}{'memory_free'} = $memory_capacity * (1 - $ppm_ratio);
            }

            # Set static metrics
            if (defined $cpu_cores) {
                $perf_hash->{'nutanix'}{'host'}{$host_uuid}{$timestamp}{'cpu_cores'} = $cpu_cores;
            }
            if (defined $memory_capacity) {
                $perf_hash->{'nutanix'}{'host'}{$host_uuid}{$timestamp}{'memory_total'} = $memory_capacity;
            }

            if (!defined $last_timestamp || $timestamp > $last_timestamp) {
                $last_timestamp = $timestamp;
            }
        }
    }

    return $last_timestamp;
}
1;
