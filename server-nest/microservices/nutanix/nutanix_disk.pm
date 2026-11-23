package nutanix_disk;

# Disk entity processor for Nutanix Service

use strict;
use warnings;
use parent 'nutanix_entity_processor';
use POSIX qw(ceil);
use Xormon;

# Get entity type
sub get_entity_type {
    my ($self) = @_;
    return 'disk';
}

# Get subsystem name
sub get_subsystem {
    my ($self) = @_;
    return 'disk';
}

# Process disks with pagination
sub process {
    my ($self) = @_;

    my $ctx = $self->ctx;
    my $api_version = $self->get_api_version();

    # Skip if disk API not configured
    if (!defined $api_version) {
        return;
    }

    my $nutanix = $ctx->get_nutanix();
    my $adapter = $self->get_adapter();
    my $page_max = $ctx->{page_max};

    # For v4, aggregate SSD capacity by cluster
    my %cluster_ssd_capacity = ();

    my $page = 1;
    my $continue_loop = 1;

    while ($continue_loop) {
        my $disks = $nutanix->getDisks($api_version, $self->page_size(), $page);
        Xormon::keepLastResponse($disks, 'nutanix', $ctx->{hostcfg_id}, 'disks_' . $page);

        # Check if we should continue
        if (!$self->should_continue_pagination_disk($disks, $page, $api_version)) {
            $continue_loop = 0;
            last;
        }

        my ($count, $current_page, $total_pages) = $self->get_entity_count_for_log($disks, $page);
        $self->log_info("fetching $count disks [step $current_page / $total_pages]");

        my $entities = $adapter->get_entities($disks);
        my $entity_count = scalar(@{$entities});

        for my $entity_index (0 .. $entity_count - 1) {
            my $disk = $entities->[$entity_index];
            $self->process_disk($disk, $api_version, \%cluster_ssd_capacity);
        }

        $page = $page + 1;
    }

    # For v4, save aggregated SSD capacity to context
    if ($api_version eq 'v4') {
        $self->save_cluster_ssd_capacity(\%cluster_ssd_capacity);
    }

    return;
}

# Check pagination for disks
sub should_continue_pagination_disk {
    my ($self, $response, $page, $api_version) = @_;

    my $page_max = $self->page_size();

    if ($api_version eq 'v4') {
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
    elsif ($api_version eq 'v3' || $api_version eq 'v2') {
        my $total = $response->{metadata}{total_entities};
        my $start_index = $response->{metadata}{start_index};

        if (!defined $total || $total < ($page - 1) * $page_max) {
            return 0;
        }
        if (!defined $start_index || $start_index eq "-1") {
            return 0;
        }
        return 1;
    }
    elsif ($api_version eq 'v1') {
        my $total = $response->{metadata}{totalEntities};
        my $start_index = $response->{metadata}{startIndex};

        if (!defined $total || $total < ($page - 1) * $page_max) {
            return 0;
        }
        if (!defined $start_index || $start_index eq "-1") {
            return 0;
        }
        return 1;
    }

    return 0;
}

# Process single disk
sub process_disk {
    my ($self, $disk, $api_version, $cluster_ssd_capacity) = @_;

    my $ctx = $self->ctx;
    my $adapter = $self->get_adapter();
    my $nutanix = $ctx->get_nutanix();

    my $disk_uuid = $adapter->get_disk_uuid($disk);
    my $disk_label = $adapter->get_disk_label($disk);
    my $disk_type = $adapter->get_disk_type($disk);
    # Normalize v4 tier values (SSD_SATA, SSD_PCIE, DAS_SATA, ...) to legacy SSD/HDD
    if (defined $disk_type) {
        if    ($disk_type =~ /^SSD/)     { $disk_type = 'SSD'; }
        elsif ($disk_type =~ /^(HDD|DAS)/) { $disk_type = 'HDD'; }
    }
    my $node_uuid = $adapter->get_disk_node_uuid($disk);
    my $raw_cluster_uuid = $adapter->get_disk_cluster_uuid($disk);

    # Resolve cluster UUID through resolver
    my $cluster_uuid = defined $raw_cluster_uuid ? $ctx->resolve_uuid($raw_cluster_uuid) : $raw_cluster_uuid;

    # V4 uses different structure - capacity from config, not usage_stats
    my $capacity_total;
    my $capacity_used;
    my $capacity_free;

    if ($api_version eq 'v4') {
        # V4: capacity from disk config fields
        $capacity_total = $disk->{diskSizeBytes} // $disk->{physicalCapacityBytes} // 0;
        # V4 doesn't have inline usage stats, set to 0 (will be updated from perf)
        $capacity_used = 0;
        $capacity_free = $capacity_total;

        # Aggregate SSD capacity by cluster
        # v4 returns tier as "SSD_SATA", "SSD_PCIE" etc., v1/v2 returns "SSD"
        if (defined $cluster_uuid && defined $disk_type && $disk_type =~ /^SSD/) {
            $cluster_ssd_capacity->{$cluster_uuid} //= 0;
            $cluster_ssd_capacity->{$cluster_uuid} += $capacity_total;
        }
    }
    else {
        # V1/V2/V3: capacity from usage_stats
        my $usage_stats = $adapter->get_disk_usage_stats($disk);
        $capacity_total = $usage_stats->{'storage.capacity_bytes'} // 0;
        $capacity_used = $usage_stats->{'storage.usage_bytes'} // 0;
        $capacity_free = $usage_stats->{'storage.free_bytes'} // 0;
    }

    # Set configuration
    $self->set_conf($disk_uuid, 'label', $disk_label);
    $self->set_conf($disk_uuid, 'type', $disk_type);
    $self->set_conf($disk_uuid, 'node_uuid', $node_uuid);
    $self->set_conf($disk_uuid, 'physical_size', ceil($capacity_total));
    $self->set_conf($disk_uuid, 'capacity_total', $capacity_total);
    $self->set_conf($disk_uuid, 'capacity_used', $capacity_used);
    $self->set_conf($disk_uuid, 'capacity_free', $capacity_free);

    # V4-specific config fields
    if ($api_version eq 'v4') {
        $self->set_conf($disk_uuid, 'serial_number', $adapter->get_disk_serial_number($disk));
        $self->set_conf($disk_uuid, 'model', $adapter->get_disk_model($disk));
        $self->set_conf($disk_uuid, 'vendor', $adapter->get_disk_vendor($disk));
        $self->set_conf($disk_uuid, 'firmware_version', $adapter->get_disk_firmware_version($disk));
        $self->set_conf($disk_uuid, 'status', $adapter->get_disk_status($disk));
        $self->set_conf($disk_uuid, 'online', $adapter->get_disk_online($disk));
        $self->set_conf($disk_uuid, 'self_encrypting', $adapter->get_disk_self_encrypting($disk));
        $self->set_conf($disk_uuid, 'self_managed_nvme', $adapter->get_disk_self_managed_nvme($disk));
    }

    # Build parents array
    my $parents = $ctx->build_parents($node_uuid, $cluster_uuid);

    # Add architecture entry
    $self->add_architecture($disk_uuid, $disk_label, $parents);

    # Fetch performance data
    $self->fetch_disk_perf($disk_uuid, $api_version);

    # v4 only has disk size in config (used=0 placeholder) — overwrite capacity
    # config from the latest perf sample so the capacity tables show real usage.
    if ($api_version eq 'v4') {
        $self->set_conf_from_latest_perf($disk_uuid, ['capacity_used', 'capacity_free', 'capacity_total']);
    }

    # Derive capacity_used_percent from the capacity time-series
    $self->compute_capacity_percent($disk_uuid);

    return;
}

# Fetch disk performance data
sub fetch_disk_perf {
    my ($self, $disk_uuid, $api_version) = @_;

    my $ctx = $self->ctx;
    my $nutanix = $ctx->get_nutanix();
    my $timestamp_start = $ctx->{timestamp_start_disk_container_pool};
    my $timestamp_end = $ctx->{timestamp_end};
    my $interval = $ctx->{interval};

    # Use same API version for stats (v4 stats endpoint exists)
    my $perf_api_version = ($api_version eq 'v1') ? 'v1' : ($api_version eq 'v4') ? 'v4' : 'v2';

    if ($perf_api_version eq 'v4') {
        # V4 returns all metrics in one call
        my $disk_perf = $nutanix->getDiskPerf(
            $disk_uuid,
            undef,
            $timestamp_start,
            $timestamp_end,
            $interval,
            $perf_api_version
        );
        $self->process_disk_perf_data_v4($disk_uuid, $disk_perf);
        return;
    }

    # Rate metrics that need division by interval
    my %rate_metrics = (
        'num_io'       => 1,
        'num_write_io' => 1,
        'num_read_io'  => 1,
    );

    # First metrics batch
    my $metrics = "read_io_bandwidth_kBps,write_io_bandwidth_kBps,avg_io_latency_usecs,storage.capacity_bytes";
    my $disk_perf = $nutanix->getDiskPerf(
        $disk_uuid,
        $metrics,
        $timestamp_start,
        $timestamp_end,
        $interval,
        $perf_api_version
    );

    $self->process_disk_perf_data($disk_uuid, $disk_perf, $perf_api_version, {});

    # Second metrics batch with rate metrics
    $metrics = "num_io,num_write_io,num_read_io,storage.usage_bytes,storage.free_bytes";
    $disk_perf = $nutanix->getDiskPerf(
        $disk_uuid,
        $metrics,
        $timestamp_start,
        $timestamp_end,
        $interval,
        $perf_api_version
    );

    $self->process_disk_perf_data($disk_uuid, $disk_perf, $perf_api_version, \%rate_metrics);

    return;
}

# Process disk performance data (legacy v1/v2/v3)
sub process_disk_perf_data {
    my ($self, $disk_uuid, $perf_data, $api_version, $rate_metrics) = @_;

    my $ctx = $self->ctx;
    my $interval = $ctx->{interval};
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

            $perf_hash->{'nutanix'}{'disk'}{$disk_uuid}{$current_time}{$result->{label}} = $result->{value};
            $current_time = $current_time + $interval;
        }
    }

    return;
}

# Process disk performance data for v4 API
sub process_disk_perf_data_v4 {
    my ($self, $disk_uuid, $perf_data) = @_;

    my $ctx = $self->ctx;
    my $perf_hash = $ctx->get_perf();

    my $data = $perf_data->{data};
    if (!defined $data) {
        return;
    }

    # V4 metric name to internal label mapping
    # Labels must match v1/v2 dictionary in nutanix_config.pm for historical consistency
    my %v4_metric_map = (
        'diskReadIoBandwidthkbps'   => 'read_io_bandwidth',      # v1/v2: read_io_bandwidth_kBps -> read_io_bandwidth
        'diskWriteIoBandwidthkbps'  => 'write_io_bandwidth',     # v1/v2: write_io_bandwidth_kBps -> write_io_bandwidth
        'diskAvgIoLatencyMicrosec'  => 'total_io_latency',       # v1/v2: avg_io_latency_usecs -> total_io_latency
        'diskNumIops'               => 'total_io',               # consistent with other entities
        'diskReadIops'              => 'read_io',
        'diskWriteIops'             => 'write_io',
        'diskCapacityBytes'         => 'capacity_total',
        'diskUsageBytes'            => 'capacity_used',
        'diskFreeBytes'             => 'capacity_free',
        # NEW v4 metrics
        'diskUsagePpm'              => 'disk_usage_percent',     # Disk usage in ppm -> percent
        'diskReadIoPpm'             => 'read_io_ratio',          # Read IO ratio in ppm -> percent
        'diskWriteIoPpm'            => 'write_io_ratio',         # Write IO ratio in ppm -> percent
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

            # Unit conversions to match v1/v2 dictionary
            if ($v4_metric =~ /LatencyMicrosec$/) {
                # Convert microseconds to milliseconds (÷1000)
                $value = $value / 1000;
            }
            elsif ($v4_metric =~ /Bandwidthkbps$/) {
                # Convert kBps to bytes (*1024)
                $value = $value * 1024;
            }
            elsif ($v4_metric =~ /Ppm$/) {
                # Convert ppm to percent (÷10000)
                $value = $value / 10000;
            }

            $perf_hash->{'nutanix'}{'disk'}{$disk_uuid}{$timestamp}{$label} = $value;

            # Update conf for capacity metrics
            if ($label eq 'capacity_total' || $label eq 'capacity_used' || $label eq 'capacity_free') {
                $self->set_conf($disk_uuid, $label, $value);
            }
        }
    }

    return;
}
# Save aggregated SSD capacity to context for later use by container processor
sub save_cluster_ssd_capacity {
    my ($self, $cluster_ssd_capacity) = @_;

    my $ctx = $self->ctx;

    for my $cluster_uuid (keys %{$cluster_ssd_capacity}) {
        my $capacity = $cluster_ssd_capacity->{$cluster_uuid};
        $ctx->set_cluster_ssd_capacity($cluster_uuid, $capacity);

        # Also set in cluster conf
        $self->set_conf($cluster_uuid, 'ssd_capacity_total', $capacity);
    }

    return;
}

1;
