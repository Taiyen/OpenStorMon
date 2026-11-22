package nutanix_container;

# Storage Container entity processor for Nutanix Service

use strict;
use warnings;
use parent 'nutanix_entity_processor';
use POSIX qw(ceil);
use Xormon;
use nutanix_adapter_factory;

# Get entity type
sub get_entity_type {
    my ($self) = @_;
    return 'container';
}

# Get subsystem name
sub get_subsystem {
    my ($self) = @_;
    return 'storage_container';
}

# Process storage containers
sub process {
    my ($self) = @_;

    my $ctx = $self->ctx;
    my $api_version = $self->get_api_version();

    # Skip if container API not configured
    if (!defined $api_version) {
        return;
    }

    if ($api_version eq 'v4') {
        $self->process_v4();
        return;
    }

    $self->process_legacy($api_version);
    return;
}

# Process storage containers using v4 API
sub process_v4 {
    my ($self) = @_;

    my $ctx = $self->ctx;
    my $nutanix = $ctx->get_nutanix();
    my $adapter = nutanix_adapter_factory->get_adapter('v4');
    my $page_max = $ctx->{page_max};

    # Initialize cluster SSD aggregation
    my %cluster_ssd_usage = ();

    my $page = 1;
    my $continue_loop = 1;
    my $total_count = 0;

    while ($continue_loop) {
        my $containers = $nutanix->getStorageContainers('v4', $self->page_size('v4'), $page);
        Xormon::keepLastResponse($containers, 'nutanix', $ctx->{hostcfg_id}, 'containers_' . $page);

        # Check if we should continue
        if (!$self->should_continue_pagination_container($containers, $page)) {
            $continue_loop = 0;
            last;
        }

        my $entities = $adapter->get_entities($containers);
        my $entity_count = scalar(@{$entities});
        $total_count += $entity_count;

        my ($count, $current_page, $total_pages) = $self->get_entity_count_for_log_container($containers, $page);
        $self->log_info("fetching $count storage containers [step $current_page / $total_pages]");

        for my $entity_index (0 .. $entity_count - 1) {
            my $container = $entities->[$entity_index];
            $self->process_container_v4($container, \%cluster_ssd_usage);
        }

        $page = $page + 1;
    }

    # Save aggregated SSD metrics to cluster perf
    $self->save_cluster_ssd_metrics(\%cluster_ssd_usage);

    return;
}

# Check pagination for containers (v4)
sub should_continue_pagination_container {
    my ($self, $response, $page) = @_;

    my $page_max = $self->page_size('v4');

    my $total = $response->{metadata}{totalAvailableResults};
    my $data = $response->{data};
    my $length = defined $data ? scalar(@{$data}) : 0;

    if (!defined $total || $total < ($page - 1) * $page_max) {
        return 0;
    }
    if ($length == 0) {
        return 0;
    }
    return 1;
}

# Get entity count for logging (v4)
sub get_entity_count_for_log_container {
    my ($self, $response, $page) = @_;

    my $page_max = $self->page_size('v4');

    my $total = $response->{metadata}{totalAvailableResults};
    my $data = $response->{data};
    my $count = defined $data ? scalar(@{$data}) : 0;

    my $total_pages = defined $total ? ceil($total / $page_max) : 1;
    return ($count, $page, $total_pages);
}

# Process storage containers using legacy API (v1/v2/v3)
sub process_legacy {
    my ($self, $api_version) = @_;

    my $ctx = $self->ctx;
    my $nutanix = $ctx->get_nutanix();
    my $adapter = nutanix_adapter_factory->get_adapter($api_version);

    my $containers = $nutanix->getStorageContainers($api_version);
    Xormon::keepLastResponse($containers, 'nutanix', $ctx->{hostcfg_id}, 'containers');

    # Get total based on API version
    my $total;
    if ($api_version eq 'v1') {
        $total = $containers->{metadata}{totalEntities} // 0;
    }
    else {
        $total = $containers->{metadata}{total_entities} // 0;
    }

    $self->log_info("fetching $total storage containers");

    my $entities = $adapter->get_entities($containers);
    my $entity_count = scalar(@{$entities});

    for my $entity_index (0 .. $entity_count - 1) {
        my $container = $entities->[$entity_index];
        $self->process_container($container, $api_version);
    }

    return;
}

# Process single storage container (v4)
sub process_container_v4 {
    my ($self, $container, $cluster_ssd_usage) = @_;

    my $ctx = $self->ctx;
    my $adapter = nutanix_adapter_factory->get_adapter('v4');
    my $nutanix = $ctx->get_nutanix();

    my $container_uuid = $adapter->get_container_uuid($container);
    my $container_name = $adapter->get_container_name($container);
    my $raw_cluster_uuid = $adapter->get_container_cluster_uuid($container);

    # v4 pools are synthetic (derived from cluster UUID in pool processor);
    # resolve through ctx so the same UUID is used everywhere and so a pool
    # from an earlier collector version is reused when present.
    my $resolved_cluster = defined $raw_cluster_uuid ? $ctx->resolve_uuid($raw_cluster_uuid) : $raw_cluster_uuid;
    my $pool_uuid = defined $resolved_cluster ? $ctx->resolve_pool_uuid($resolved_cluster) : undef;

    # Skip containers without valid UUID
    if (!defined $container_uuid || $container_uuid eq '') {
        $self->log_info("skipping container without UUID: " . ($container_name // 'unknown'));
        return;
    }

    # Resolve cluster UUID through resolver
    my $cluster_uuid = defined $raw_cluster_uuid ? $ctx->resolve_uuid($raw_cluster_uuid) : $raw_cluster_uuid;

    # V4 config has maxCapacityBytes, need stats for actual usage
    my $max_capacity = $container->{maxCapacityBytes} // 0;

    # Set configuration (capacity from stats will be updated later)
    $self->set_conf($container_uuid, 'label', $container_name);
    $self->set_conf($container_uuid, 'uuid', $container_uuid);
    $self->set_conf($container_uuid, 'compression_enabled', $adapter->get_container_compression_enabled($container));
    $self->set_conf($container_uuid, 'is_nutanix_managed', $container->{isInternal} ? 'true' : 'false');
    $self->set_conf($container_uuid, 'capacity_size', ceil($max_capacity));

    # V4-specific config fields
    $self->set_conf($container_uuid, 'replication_factor', $adapter->get_container_replication_factor($container));
    $self->set_conf($container_uuid, 'erasure_code_enabled', $adapter->get_container_erasure_code_enabled($container));
    $self->set_conf($container_uuid, 'on_disk_dedup_enabled', $adapter->get_container_on_disk_dedup_enabled($container));
    $self->set_conf($container_uuid, 'cache_dedup_enabled', $adapter->get_container_cache_dedup_enabled($container));
    $self->set_conf($container_uuid, 'is_encrypted', $adapter->get_container_is_encrypted($container));
    $self->set_conf($container_uuid, 'max_capacity', $adapter->get_container_max_capacity($container));
    $self->set_conf($container_uuid, 'logical_reserved_capacity', $adapter->get_container_logical_explicit_reserved_capacity($container));
    $self->set_conf($container_uuid, 'logical_advertised_capacity', $adapter->get_container_logical_advertised_capacity($container));

    # Build parents array
    my @potential_parents = ($cluster_uuid);
    if (defined $pool_uuid) {
        push(@potential_parents, $pool_uuid);
    }
    my $parents = $ctx->build_parents(@potential_parents);

    # Add architecture entry
    $self->add_architecture($container_uuid, $container_name, $parents);

    # Fetch and process v4 performance data
    $self->fetch_container_perf_v4($container_uuid, $cluster_uuid, $cluster_ssd_usage);

    return;
}

# Process single storage container (legacy v1/v2/v3)
sub process_container {
    my ($self, $container, $api_version) = @_;

    my $ctx = $self->ctx;
    my $adapter = nutanix_adapter_factory->get_adapter($api_version);
    my $nutanix = $ctx->get_nutanix();

    my $container_uuid = $adapter->get_container_uuid($container);
    my $container_name = $adapter->get_container_name($container);
    my $raw_cluster_uuid = $adapter->get_container_cluster_uuid($container);
    my $pool_uuid = $adapter->get_container_pool_uuid($container);
    my $usage_stats = $adapter->get_container_usage_stats($container);

    # Resolve cluster UUID through resolver
    my $cluster_uuid = defined $raw_cluster_uuid ? $ctx->resolve_uuid($raw_cluster_uuid) : $raw_cluster_uuid;

    # Calculate capacity
    my $capacity_total = $usage_stats->{'storage.capacity_bytes'} // 0;
    my $capacity_used = $usage_stats->{'storage.usage_bytes'} // 0;
    my $capacity_free = $capacity_total - $capacity_used;

    # Set configuration
    $self->set_conf($container_uuid, 'label', $container_name);
    $self->set_conf($container_uuid, 'uuid', $container_uuid);
    $self->set_conf($container_uuid, 'compression_enabled', $adapter->get_container_compression_enabled($container));
    $self->set_conf($container_uuid, 'is_nutanix_managed', $adapter->get_container_is_nutanix_managed($container));
    $self->set_conf($container_uuid, 'capacity_size', ceil($capacity_total));
    $self->set_conf($container_uuid, 'capacity_used', ceil($capacity_used));
    $self->set_conf($container_uuid, 'capacity_free', ceil($capacity_free));

    # Build parents array
    my @potential_parents = ($cluster_uuid);
    if (defined $pool_uuid) {
        push(@potential_parents, $pool_uuid);
    }
    my $parents = $ctx->build_parents(@potential_parents);

    # Add architecture entry
    $self->add_architecture($container_uuid, $container_name, $parents);

    # Fetch performance data
    $self->fetch_container_perf($container_uuid, $api_version);

    return;
}

# Fetch storage container performance data (legacy v1/v2/v3)
sub fetch_container_perf {
    my ($self, $container_uuid, $api_version) = @_;

    my $ctx = $self->ctx;
    my $nutanix = $ctx->get_nutanix();
    my $timestamp_start = $ctx->{timestamp_start_disk_container_pool};
    my $timestamp_end = $ctx->{timestamp_end};
    my $interval = $ctx->{interval};

    my $perf_api_version = ($api_version eq 'v1') ? 'v1' : 'v2';

    # First metrics batch
    my $metrics = "controller_read_io_bandwidth_kBps,controller_write_io_bandwidth_kBps,controller_avg_io_latency_usecs";
    my $container_perf = $nutanix->getStorageContainerPerf(
        $container_uuid,
        $metrics,
        $timestamp_start,
        $timestamp_end,
        $interval,
        $perf_api_version
    );

    $self->process_container_perf_data($container_uuid, $container_perf, $perf_api_version, {});

    # Second metrics batch with rate metrics
    $metrics = "controller_num_io,controller_num_write_io,controller_num_read_io";
    $container_perf = $nutanix->getStorageContainerPerf(
        $container_uuid,
        $metrics,
        $timestamp_start,
        $timestamp_end,
        $interval,
        $perf_api_version
    );

    my %rate_metrics = (
        'controller_num_io'       => 1,
        'controller_num_write_io' => 1,
        'controller_num_read_io'  => 1,
    );

    $self->process_container_perf_data($container_uuid, $container_perf, $perf_api_version, \%rate_metrics);

    # Third metrics batch with capacity (transforms to capacity_used/free/total)
    $metrics = "storage.usage_bytes,storage.free_bytes,storage.capacity_bytes";
    $container_perf = $nutanix->getStorageContainerPerf(
        $container_uuid,
        $metrics,
        $timestamp_start,
        $timestamp_end,
        $interval,
        $perf_api_version
    );

    $self->process_container_perf_data($container_uuid, $container_perf, $perf_api_version, {});

    # Derive capacity_used_percent from the capacity time-series
    $self->compute_capacity_percent($container_uuid);

    return;
}

# Process storage container performance data
sub process_container_perf_data {
    my ($self, $container_uuid, $perf_data, $api_version, $rate_metrics) = @_;

    my $ctx = $self->ctx;
    my $interval = $ctx->{interval};
    my $metrics_processor = $ctx->get_metrics_processor();
    my $perf_hash = $ctx->get_perf();

    my $responses_key = ($api_version eq 'v1') ? 'statsSpecificResponses' : 'stats_specific_responses';
    my $start_time_key = ($api_version eq 'v1') ? 'startTimeInUsecs' : 'start_time_in_usecs';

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
        my $is_rate_metric = exists $rate_metrics->{$metric_name};

        for my $value_index (0 .. $value_count - 1) {
            my $raw_value = $values->[$value_index];

            if ($raw_value < 0) {
                $raw_value = 0;
            }

            my $result = $metrics_processor->transform_metric($metric_name, $raw_value);

            # Apply interval division for rate metrics
            if ($is_rate_metric) {
                $result->{value} = $result->{value} / $interval;
            }

            $perf_hash->{'nutanix'}{'storage_container'}{$container_uuid}{$current_time}{$result->{label}} = $result->{value};
            $current_time = $current_time + $interval;
        }
    }

    return;
}

# Fetch and process v4 storage container performance data
sub fetch_container_perf_v4 {
    my ($self, $container_uuid, $cluster_uuid, $cluster_ssd_usage) = @_;

    # Skip if no valid UUID
    if (!defined $container_uuid || $container_uuid eq '') {
        return;
    }

    my $ctx = $self->ctx;
    my $nutanix = $ctx->get_nutanix();
    my $timestamp_start = $ctx->{timestamp_start_disk_container_pool};
    my $timestamp_end = $ctx->{timestamp_end};
    my $interval = $ctx->{interval};
    my $perf_hash = $ctx->get_perf();

    my $container_perf = $nutanix->getStorageContainerPerf(
        $container_uuid,
        undef,  # v4 returns all metrics
        $timestamp_start,
        $timestamp_end,
        $interval,
        'v4'
    );

    my $data = $container_perf->{data};
    if (!defined $data) {
        return;
    }

    # V4 metric name to internal label mapping
    # Labels must match v1/v2 dictionary in nutanix_config.pm for historical consistency
    my %v4_metric_map = (
        'controllerReadIoBandwidthkBps'     => 'read_io_bandwidth',      # v1/v2: controller_read_io_bandwidth_kBps -> read_io_bandwidth
        'controllerWriteIoBandwidthkBps'    => 'write_io_bandwidth',     # v1/v2: controller_write_io_bandwidth_kBps -> write_io_bandwidth
        'controllerAvgIoLatencyuSecs'       => 'total_io_latency',       # v1/v2: controller_avg_io_latency_usecs -> total_io_latency
        'controllerNumIops'                 => 'total_io',               # consistent with other entities
        'controllerNumReadIops'             => 'read_io',
        'controllerNumWriteIops'            => 'write_io',
        'storageUsageBytes'                 => 'capacity_used',
        'storageFreeBytes'                  => 'capacity_free',
        'storageCapacityBytes'              => 'capacity_total',
        # NEW v4 metrics
        'storageReservedCapacityBytes'      => 'reserved_capacity',           # Reserved storage capacity
        'storageActualPhysicalUsageBytes'   => 'actual_physical_usage',       # Actual physical usage
        'controllerReadIoRatioPpm'          => 'read_io_ratio',               # Read IO ratio in ppm -> percent
        'controllerWriteIoRatioPpm'         => 'write_io_ratio',              # Write IO ratio in ppm -> percent
        'storageReplicationFactor'          => 'replication_factor',          # Replication factor (historical)
        'storageTierDasSataUsageBytes'      => 'das_sata_tier_usage',         # DAS SATA tier usage
        'storageTierSsdUsageBytes'          => 'ssd_tier_usage',              # SSD tier usage (also aggregated to cluster)
        'storageReservedUsageBytes'         => 'reserved_usage',              # Reserved storage usage
        'storageReservedFreeBytes'          => 'reserved_free',               # Reserved storage free
        'storageUnreservedUsageBytes'       => 'unreserved_usage',            # Unreserved storage usage
    );

    # Process standard metrics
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

            # Unit conversions to match v1/v2 dictionary
            if ($v4_metric =~ /LatencyuSecs$/) {
                # Convert microseconds to milliseconds (÷1000)
                $value = $value / 1000;
            }
            elsif ($v4_metric =~ /BandwidthkBps$/) {
                # Convert kBps to bytes (*1024)
                $value = $value * 1024;
            }
            elsif ($v4_metric =~ /Ppm$/) {
                # Convert ppm to percent (÷10000)
                $value = $value / 10000;
            }

            $perf_hash->{'nutanix'}{'storage_container'}{$container_uuid}{$timestamp}{$label} = $value;

            # Update conf for capacity metrics
            if ($label eq 'capacity_used' || $label eq 'capacity_free' || $label eq 'capacity_total') {
                $self->set_conf($container_uuid, $label, ceil($value));
                # Also update capacity_size with actual capacity from stats
                # (config maxCapacityBytes is the pool max, not effective capacity)
                if ($label eq 'capacity_total') {
                    $self->set_conf($container_uuid, 'capacity_size', ceil($value));
                }
            }
        }
    }

    # Derive capacity_used_percent from the capacity time-series
    $self->compute_capacity_percent($container_uuid);

    # Aggregate SSD metrics per cluster and timestamp
    my $ssd_usage = $data->{storageTierSsdUsageBytes};
    if (defined $ssd_usage && ref($ssd_usage) eq 'ARRAY') {
        for my $entry (@{$ssd_usage}) {
            my $timestamp_str = $entry->{timestamp};
            my $value = $entry->{value} // 0;

            if (!defined $timestamp_str) {
                next;
            }

            my $timestamp = $self->parse_iso_timestamp($timestamp_str);
            if (!defined $timestamp) {
                next;
            }

            # Aggregate SSD usage by cluster and timestamp
            $cluster_ssd_usage->{$cluster_uuid}{$timestamp}{ssd_capacity_used} //= 0;
            $cluster_ssd_usage->{$cluster_uuid}{$timestamp}{ssd_capacity_used} += $value;
        }
    }

    return;
}

# Save aggregated SSD metrics to cluster performance data
sub save_cluster_ssd_metrics {
    my ($self, $cluster_ssd_usage) = @_;

    my $ctx = $self->ctx;
    my $perf_hash = $ctx->get_perf();

    for my $cluster_uuid (keys %{$cluster_ssd_usage}) {
        # Get SSD capacity from context (set by disk processor)
        my $ssd_capacity_total = $ctx->get_cluster_ssd_capacity($cluster_uuid) // 0;

        for my $timestamp (keys %{$cluster_ssd_usage->{$cluster_uuid}}) {
            my $metrics = $cluster_ssd_usage->{$cluster_uuid}{$timestamp};
            my $ssd_used = $metrics->{ssd_capacity_used} // 0;

            # Calculate SSD free
            my $ssd_free = $ssd_capacity_total - $ssd_used;
            $ssd_free = 0 if $ssd_free < 0;

            # Save all SSD metrics
            $perf_hash->{'nutanix'}{'cluster'}{$cluster_uuid}{$timestamp}{ssd_capacity_used} = $ssd_used;
            $perf_hash->{'nutanix'}{'cluster'}{$cluster_uuid}{$timestamp}{ssd_capacity_total} = $ssd_capacity_total;
            $perf_hash->{'nutanix'}{'cluster'}{$cluster_uuid}{$timestamp}{ssd_capacity_free} = $ssd_free;
            if ($ssd_capacity_total > 0) {
                $perf_hash->{'nutanix'}{'cluster'}{$cluster_uuid}{$timestamp}{ssd_capacity_used_percent} = ($ssd_used / $ssd_capacity_total) * 100;
            }
        }

        # Update conf with latest values
        my @timestamps = sort { $b <=> $a } keys %{$cluster_ssd_usage->{$cluster_uuid}};
        if (@timestamps) {
            my $latest_timestamp = $timestamps[0];
            my $latest_used = $cluster_ssd_usage->{$cluster_uuid}{$latest_timestamp}{ssd_capacity_used} // 0;
            my $latest_free = $ssd_capacity_total - $latest_used;
            $latest_free = 0 if $latest_free < 0;

            $self->set_conf($cluster_uuid, 'ssd_capacity_used', $latest_used);
            $self->set_conf($cluster_uuid, 'ssd_capacity_total', $ssd_capacity_total);
            $self->set_conf($cluster_uuid, 'ssd_capacity_free', $latest_free);
        }
    }

    return;
}
1;
