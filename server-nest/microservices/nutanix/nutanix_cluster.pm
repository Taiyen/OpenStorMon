package nutanix_cluster;

# Cluster entity processor for Nutanix Service

use strict;
use warnings;
use parent 'nutanix_entity_processor';
use POSIX qw(ceil);
use Xormon;

# Get entity type
sub get_entity_type {
    my ($self) = @_;
    return 'cluster';
}

# Get subsystem name
sub get_subsystem {
    my ($self) = @_;
    return 'cluster';
}

# Process clusters
sub process {
    my ($self) = @_;

    my $ctx = $self->ctx;
    my $nutanix = $ctx->get_nutanix();
    my $api_version = $self->get_api_version();
    my $adapter = $self->get_adapter();
    my $page_max = $ctx->{page_max};

    # v4 uses pagination
    if ($api_version eq 'v4') {
        # Build UUID mapping between v4 and v3, and collect v4 clusters in one pass
        my $cached_v4_clusters = $self->build_uuid_mapping();

        # Process cached v4 clusters (already fetched during mapping build)
        if (defined $cached_v4_clusters && scalar(@{$cached_v4_clusters}) > 0) {
            my $entity_count = scalar(@{$cached_v4_clusters});
            $self->log_info("fetching $entity_count clusters");

            for my $entity_index (0 .. $entity_count - 1) {
                my $cluster = $cached_v4_clusters->[$entity_index];
                $self->process_cluster($cluster);
            }
        }
    }
    else {
        # Legacy APIs - no pagination
        my $clusters = $nutanix->getClusters($api_version);
        Xormon::keepLastResponse($clusters, 'nutanix', $ctx->{hostcfg_id}, 'clusters');

        my $entities = $adapter->get_entities($clusters);
        my $entity_count = scalar(@{$entities});

        $self->log_info("fetching $entity_count clusters");

        for my $entity_index (0 .. $entity_count - 1) {
            my $cluster = $entities->[$entity_index];
            $self->process_cluster($cluster);
        }
    }

    return;
}

# Process single cluster
sub process_cluster {
    my ($self, $cluster) = @_;

    my $ctx = $self->ctx;
    my $api_version = $self->get_api_version();
    my $adapter = $self->get_adapter();
    my $nutanix = $ctx->get_nutanix();

    my $raw_cluster_uuid = $adapter->get_cluster_uuid($cluster);
    my $cluster_name = $adapter->get_cluster_name($cluster);

    # Skip Prism Central cluster in v4 (stats not supported for PC)
    if ($api_version eq 'v4' && $adapter->is_prism_central_cluster($cluster)) {
        $self->log_info("skipping Prism Central cluster: $cluster_name ($raw_cluster_uuid)");
        return;
    }

    # Resolve UUID through resolver (v4→v3 mapping) then through cluster name map
    # (backward compatibility: existing clusters keep their stored IDs)
    my $resolved_uuid = $ctx->resolve_uuid($raw_cluster_uuid);
    my $cluster_uuid = $ctx->resolve_cluster_id($resolved_uuid, $cluster_name);

    # Add to cluster UUIDs list
    $ctx->add_cluster_uuid($cluster_uuid);

    # Set cluster name in configuration
    $self->set_conf($cluster_uuid, 'name', $cluster_name);

    # V4-specific config fields
    if ($api_version eq 'v4') {
        $self->set_conf($cluster_uuid, 'vm_count', $adapter->get_cluster_vm_count($cluster));
        $self->set_conf($cluster_uuid, 'backup_score', $adapter->get_cluster_backup_score($cluster));
        $self->set_conf($cluster_uuid, 'upgrade_status', $adapter->get_cluster_upgrade_status($cluster));
        $self->set_conf($cluster_uuid, 'fault_tolerance_level', $adapter->get_cluster_fault_tolerance_level($cluster));
        $self->set_conf($cluster_uuid, 'pulse_enabled', $adapter->get_cluster_pulse_enabled($cluster));
        $self->set_conf($cluster_uuid, 'build_version', $adapter->get_cluster_build_version($cluster));
    }

    # Add architecture entry
    $self->add_architecture($cluster_uuid, $cluster_name, []);

    # Process configuration for v2/v1 (v3 and v4 don't have inline usage stats)
    if ($api_version eq 'v2' || $api_version eq 'v1') {
        my $usage_stats = $adapter->get_cluster_usage_stats($cluster);
        $self->set_conf($cluster_uuid, 'capacity_used', $usage_stats->{'storage.usage_bytes'});
        $self->set_conf($cluster_uuid, 'capacity_free', $usage_stats->{'storage.free_bytes'});
        $self->set_conf($cluster_uuid, 'capacity_total', $usage_stats->{'storage.capacity_bytes'});
        $self->set_conf($cluster_uuid, 'ssd_capacity_used', $usage_stats->{'storage_tier.ssd.usage_bytes'});
        $self->set_conf($cluster_uuid, 'ssd_capacity_free', $usage_stats->{'storage_tier.ssd.free_bytes'});
        $self->set_conf($cluster_uuid, 'ssd_capacity_total', $usage_stats->{'storage_tier.ssd.capacity_bytes'});
    }

    # Fetch and process performance data
    # Use v4 UUID for API calls, canonical UUID for storage
    my $api_uuid = $ctx->get_uuid_resolver()->get_v4_uuid($cluster_uuid);
    $self->fetch_cluster_perf($cluster_uuid, $api_version, $api_uuid);

    # v3/v4 have no inline usage stats — populate capacity config from latest perf
    # so the capacity configuration tables are not empty. (SSD capacity config is
    # set by the container processor when SSD usage is aggregated.)
    if ($api_version ne 'v1' && $api_version ne 'v2') {
        $self->set_conf_from_latest_perf($cluster_uuid, ['capacity_used', 'capacity_free', 'capacity_total']);
    }

    # Derive capacity_used_percent from the capacity time-series
    # (ssd_capacity_used_percent is derived later, when SSD usage is aggregated)
    $self->compute_capacity_percent($cluster_uuid);

    return;
}

# Fetch cluster performance data
# $cluster_uuid - canonical UUID for storage
# $api_version  - API version
# $api_uuid     - UUID for API calls (v4 extId), defaults to cluster_uuid
sub fetch_cluster_perf {
    my ($self, $cluster_uuid, $api_version, $api_uuid) = @_;
    $api_uuid //= $cluster_uuid;

    my $ctx = $self->ctx;
    my $nutanix = $ctx->get_nutanix();
    my $timestamp_start = $ctx->{timestamp_start};
    my $timestamp_end = $ctx->{timestamp_end};
    my $interval = $ctx->{interval};

    # Use same API version for stats - v4 uses extId which must match config
    my $perf_api_version = $api_version;

    if ($perf_api_version eq 'v4') {
        # V4 returns all metrics in one call - use api_uuid for the API call
        my $cluster_perf = $nutanix->getClusterPerf(
            $api_uuid,
            undef,  # no metrics param for v4
            $timestamp_start,
            $timestamp_end,
            $interval,
            $perf_api_version
        );
        # Store with canonical UUID
        $self->process_cluster_perf_data_v4($cluster_uuid, $cluster_perf);
        return;
    }

    # V1/V2/V3: Storage metrics
    my $metrics = "storage.usage_bytes,storage.free_bytes,storage.capacity_bytes";
    my $cluster_perf = $nutanix->getClusterPerf(
        $cluster_uuid,
        $metrics,
        $timestamp_start,
        $timestamp_end,
        $interval,
        $perf_api_version
    );

    $self->process_cluster_perf_data($cluster_uuid, $cluster_perf, $perf_api_version);

    # SSD storage metrics
    $metrics = "storage_tier.ssd.usage_bytes,storage_tier.ssd.free_bytes,storage_tier.ssd.capacity_bytes";
    $cluster_perf = $nutanix->getClusterPerf(
        $cluster_uuid,
        $metrics,
        $timestamp_start,
        $timestamp_end,
        $interval,
        $perf_api_version
    );

    $self->process_cluster_perf_data($cluster_uuid, $cluster_perf, $perf_api_version);

    return;
}

# Process cluster performance data
sub process_cluster_perf_data {
    my ($self, $cluster_uuid, $perf_data, $api_version) = @_;

    my $ctx = $self->ctx;
    my $interval = $ctx->{interval};
    my $metrics_processor = $ctx->get_metrics_processor();
    my $perf_hash = $ctx->get_perf();

    my $responses_key;
    my $start_time_key;

    if ($api_version eq 'v4') {
        $responses_key = 'statsResponses';
        $start_time_key = 'startTimeUsecs';
    }
    elsif ($api_version eq 'v1') {
        $responses_key = 'statsSpecificResponses';
        $start_time_key = 'startTimeInUsecs';
    }
    else {
        $responses_key = 'stats_specific_responses';
        $start_time_key = 'start_time_in_usecs';
    }

    my $responses = $perf_data->{$responses_key};
    if (!defined $responses || ref($responses) ne 'ARRAY') {
        return;
    }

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
            my $result = $metrics_processor->transform_metric($metric_name, $raw_value);

            $perf_hash->{'nutanix'}{'cluster'}{$cluster_uuid}{$current_time}{$result->{label}} = $result->{value};

            # Also set conf if not set
            if (!defined $ctx->get_conf($cluster_uuid, $result->{label})) {
                $self->set_conf($cluster_uuid, $result->{label}, $result->{value});
            }

            $current_time = $current_time + $interval;
        }
    }

    return;
}

# Process cluster performance data for v4 API
sub process_cluster_perf_data_v4 {
    my ($self, $cluster_uuid, $perf_data) = @_;

    my $ctx = $self->ctx;
    my $perf_hash = $ctx->get_perf();

    my $data = $perf_data->{data};
    if (!defined $data) {
        return;
    }

    # V4 metric name to internal label mapping
    # Labels must match v1/v2 dictionary in nutanix_config.pm for historical consistency
    my %v4_metric_map = (
        # Storage metrics
        'storageUsageBytes'                 => 'capacity_used',
        'freePhysicalStorageBytes'          => 'capacity_free',
        'storageCapacityBytes'              => 'capacity_total',
        'logicalStorageUsageBytes'          => 'logical_storage_used',
        # CPU and Memory metrics
        'hypervisorCpuUsagePpm'             => 'cpu_utilization_percent',    # v1/v2: cpu_utilization_percent
        'aggregateHypervisorMemoryUsagePpm' => 'memory_usage',               # v1/v2: memory_usage
        'overallMemoryUsageBytes'           => 'memory_used',                # v1/v2: memory_used
        # IOPS metrics
        'controllerNumIops'                 => 'total_io',                   # v1/v2: controller_num_io -> total_io
        'controllerNumReadIops'             => 'read_io',                    # v1/v2: controller_num_read_io -> read_io
        'controllerNumWriteIops'            => 'write_io',                   # v1/v2: controller_num_write_io -> write_io
        # Bandwidth metrics
        'ioBandwidthKbps'                   => 'total_io_bandwidth',         # v1/v2: controller_io_bandwidth_kBps -> total_io_bandwidth
        'controllerReadIoBandwidthKbps'     => 'read_io_bandwidth',          # v1/v2: controller_read_io_bandwidth_kBps -> read_io_bandwidth
        'controllerWriteIoBandwidthKbps'    => 'write_io_bandwidth',         # v1/v2: controller_write_io_bandwidth_kBps -> write_io_bandwidth
        # Latency metrics
        'controllerAvgIoLatencyUsecs'       => 'total_io_latency',           # v1/v2: controller_avg_io_latency_usecs -> total_io_latency
        'controllerAvgReadIoLatencyUsecs'   => 'read_io_latency',            # v1/v2: controller_avg_read_io_latency_usecs -> read_io_latency
        'controllerAvgWriteIoLatencyUsecs'  => 'write_io_latency',           # v1/v2: controller_avg_write_io_latency_usecs -> write_io_latency
        # Health
        'healthCheckScore'                  => 'health_score',
        # NEW v4 metrics - SSD tier
        'storageTierSsdUsageBytes'          => 'ssd_tier_usage',
        'storageTierHddUsageBytes'          => 'hdd_tier_usage',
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

            # Parse ISO timestamp to epoch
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

            $perf_hash->{'nutanix'}{'cluster'}{$cluster_uuid}{$timestamp}{$label} = $value;

            # Also set conf if not set
            if (!defined $ctx->get_conf($cluster_uuid, $label)) {
                $self->set_conf($cluster_uuid, $label, $value);
            }
        }
    }

    # Cache IO time-series in context for pool v4 derivation
    my %io_labels = (
        'read_io_bandwidth'            => 1, 'read_io_bandwidth_upper_buf'  => 1, 'read_io_bandwidth_lower_buf'  => 1,
        'write_io_bandwidth'           => 1, 'write_io_bandwidth_upper_buf' => 1, 'write_io_bandwidth_lower_buf' => 1,
        'total_io_latency'             => 1, 'total_io_latency_upper_buf'   => 1, 'total_io_latency_lower_buf'   => 1,
        'read_io'                      => 1, 'read_io_upper_buf'            => 1, 'read_io_lower_buf'            => 1,
        'write_io'                     => 1, 'write_io_upper_buf'           => 1, 'write_io_lower_buf'           => 1,
        'total_io'                     => 1, 'total_io_upper_buf'           => 1, 'total_io_lower_buf'           => 1,
        # Capacity is carried too, so the v4-derived storage pool inherits the cluster capacity time-series
        'capacity_used'                => 1, 'capacity_free'                => 1, 'capacity_total'               => 1,
    );

    my $cluster_perf_data = $perf_hash->{'nutanix'}{'cluster'}{$cluster_uuid};
    if (defined $cluster_perf_data) {
        my %io_cache = ();
        for my $ts (keys %{$cluster_perf_data}) {
            for my $label (keys %{$cluster_perf_data->{$ts}}) {
                if (exists $io_labels{$label}) {
                    $io_cache{$ts}{$label} = $cluster_perf_data->{$ts}{$label};
                }
            }
        }
        $ctx->{cluster_io_timeseries}{$cluster_uuid} = \%io_cache;
    }

    return;
}

# Build UUID mapping between v4 and v3 APIs
# Fetches clusters via v3 API, matches by name, and registers mappings in the resolver.
# Also fetches and caches all v4 cluster entities to avoid a redundant API call.
# Returns arrayref of all v4 cluster entities for processing.
sub build_uuid_mapping {
    my ($self) = @_;

    my $ctx = $self->ctx;
    my $nutanix = $ctx->get_nutanix();
    my $resolver = $ctx->get_uuid_resolver();
    my $adapter_v4 = $self->get_adapter();

    # Collect v4 clusters (name -> extId mapping) and cache all entities
    my %v4_name_to_uuid = ();
    my @all_v4_entities = ();
    my $page_max = $ctx->{page_max};
    my $page = 1;
    my $continue_loop = 1;

    while ($continue_loop) {
        my $clusters = $nutanix->getClusters('v4', $page_max, $page);
        Xormon::keepLastResponse($clusters, 'nutanix', $ctx->{hostcfg_id}, 'clusters_' . $page);

        if (!$self->should_continue_pagination($clusters, $page)) {
            $continue_loop = 0;
            last;
        }

        my $entities = $adapter_v4->get_entities($clusters);
        for my $cluster (@{$entities}) {
            my $name = $adapter_v4->get_cluster_name($cluster);
            my $uuid = $adapter_v4->get_cluster_uuid($cluster);
            if (defined $name && defined $uuid) {
                $v4_name_to_uuid{$name} = $uuid;
            }
            push(@all_v4_entities, $cluster);
        }
        $page++;
    }

    # Fetch v3 clusters for comparison
    my $v3_clusters;
    eval {
        $v3_clusters = $nutanix->getClusters('v3');
    };
    if ($@ || !defined $v3_clusters) {
        $self->log_info("UUID mapping: v3 API unavailable, skipping mapping (v4 UUIDs will be used as canonical)");
        $resolver->enable();
        # Register v4 clusters without legacy mapping
        for my $name (keys %v4_name_to_uuid) {
            $resolver->register($v4_name_to_uuid{$name}, undef, $name);
        }
        $self->log_info($resolver->get_summary());
        return \@all_v4_entities;
    }

    # Build v3 name -> uuid mapping
    my %v3_name_to_uuid = ();
    my $v3_entities = $v3_clusters->{entities} // [];
    for my $cluster (@{$v3_entities}) {
        my $name = $cluster->{status}{name} // $cluster->{spec}{name};
        my $uuid = $cluster->{metadata}{uuid};
        if (defined $name && defined $uuid) {
            $v3_name_to_uuid{$name} = $uuid;
        }
    }

    # Match and register mappings
    my $match_count = 0;
    my $mismatch_count = 0;

    for my $name (keys %v4_name_to_uuid) {
        my $v4_uuid = $v4_name_to_uuid{$name};
        my $v3_uuid = $v3_name_to_uuid{$name};

        if (defined $v3_uuid) {
            my $match = ($v4_uuid eq $v3_uuid) ? 'YES' : 'NO';
            $self->log_info("UUID comparison: cluster '$name' v3=$v3_uuid v4=$v4_uuid match=$match");

            $resolver->register($v4_uuid, $v3_uuid, $name);

            if ($v4_uuid eq $v3_uuid) {
                $match_count++;
            }
            else {
                $mismatch_count++;
            }
        }
        else {
            $self->log_info("UUID comparison: cluster '$name' v3=N/A v4=$v4_uuid (no v3 match)");
            $resolver->register($v4_uuid, undef, $name);
        }
    }

    $resolver->enable();
    $self->log_info("UUID mapping complete: $match_count matches, $mismatch_count mismatches");
    $self->log_info($resolver->get_summary());

    return \@all_v4_entities;
}
1;
