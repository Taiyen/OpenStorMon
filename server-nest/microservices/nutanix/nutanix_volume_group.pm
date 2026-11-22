package nutanix_volume_group;

# Volume Group entity processor for Nutanix Service
# V4 API only - Volume Groups were not available in older APIs

use strict;
use warnings;
use parent 'nutanix_entity_processor';
use POSIX qw(ceil);
use Xormon;
use nutanix_adapter_factory;

# Get entity type
sub get_entity_type {
    my ($self) = @_;
    return 'volume_group';
}

# Get subsystem name
sub get_subsystem {
    my ($self) = @_;
    return 'volume_group';
}

# Process volume groups
sub process {
    my ($self) = @_;

    my $ctx = $self->ctx;
    my $api_version = $self->get_api_version();

    # Skip if volume_group API not configured or not v4
    if (!defined $api_version || $api_version ne 'v4') {
        return;
    }

    my $nutanix = $ctx->get_nutanix();
    my $adapter = nutanix_adapter_factory->get_adapter('v4');
    my $page_max = $ctx->{page_max};

    my $page = 1;
    my $continue_loop = 1;

    while ($continue_loop) {
        my $volume_groups = $nutanix->getVolumeGroups('v4', $self->page_size('v4'), $page);
        Xormon::keepLastResponse($volume_groups, 'nutanix', $ctx->{hostcfg_id}, 'volume_groups_' . $page);

        # Check if we should continue
        if (!$self->should_continue_pagination_vg($volume_groups, $page)) {
            $continue_loop = 0;
            last;
        }

        my ($count, $current_page, $total_pages) = $self->get_entity_count_for_log_vg($volume_groups, $page);
        $self->log_info("fetching $count volume groups [step $current_page / $total_pages]");

        my $entities = $adapter->get_entities($volume_groups);
        my $entity_count = scalar(@{$entities});

        for my $entity_index (0 .. $entity_count - 1) {
            my $vg = $entities->[$entity_index];
            $self->process_volume_group($vg);
        }

        $page = $page + 1;
    }

    return;
}

# Check pagination for volume groups
sub should_continue_pagination_vg {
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

# Get entity count for logging
sub get_entity_count_for_log_vg {
    my ($self, $response, $page) = @_;

    my $page_max = $self->page_size('v4');

    my $total = $response->{metadata}{totalAvailableResults};
    my $data = $response->{data};
    my $count = defined $data ? scalar(@{$data}) : 0;

    my $total_pages = defined $total ? ceil($total / $page_max) : 1;
    return ($count, $page, $total_pages);
}

# Process single volume group
sub process_volume_group {
    my ($self, $vg) = @_;

    my $ctx = $self->ctx;
    my $adapter = nutanix_adapter_factory->get_adapter('v4');
    my $nutanix = $ctx->get_nutanix();

    my $vg_uuid = $adapter->get_volume_group_uuid($vg);
    my $vg_name = $adapter->get_volume_group_name($vg);
    my $raw_cluster_uuid = $adapter->get_volume_group_cluster_uuid($vg);

    # Resolve cluster UUID through resolver
    my $cluster_uuid = defined $raw_cluster_uuid ? $ctx->resolve_uuid($raw_cluster_uuid) : $raw_cluster_uuid;

    # Skip hidden volume groups
    if ($adapter->get_volume_group_is_hidden($vg)) {
        return;
    }

    # Set configuration
    $self->set_conf($vg_uuid, 'label', $vg_name);
    $self->set_conf($vg_uuid, 'uuid', $vg_uuid);
    $self->set_conf($vg_uuid, 'name', $vg_name);
    $self->set_conf($vg_uuid, 'description', $adapter->get_volume_group_description($vg));
    $self->set_conf($vg_uuid, 'sharing_status', $adapter->get_volume_group_sharing_status($vg));
    $self->set_conf($vg_uuid, 'iscsi_target_name', $adapter->get_volume_group_iscsi_target_name($vg));
    $self->set_conf($vg_uuid, 'usage_type', $adapter->get_volume_group_usage_type($vg));
    $self->set_conf($vg_uuid, 'created_time', $adapter->get_volume_group_created_time($vg));

    # Build parents array (cluster + attached VMs)
    my @parent_uuids = ($cluster_uuid);
    my $attachments = $vg->{attachments} // [];
    for my $attachment (@{$attachments}) {
        my $att = $attachment->{attachment};
        next unless defined $att;
        my $obj_type = $att->{'$objectType'} // '';
        if ($obj_type =~ /VmAttachment/) {
            my $vm_uuid = $att->{extId};
            push(@parent_uuids, $vm_uuid) if defined $vm_uuid;
        }
    }
    my $parents = $ctx->build_parents(@parent_uuids);

    # Add architecture entry
    $self->add_architecture($vg_uuid, $vg_name, $parents);

    # Get total capacity from volume group disks
    my $capacity_total = $self->fetch_volume_group_capacity($vg_uuid);

    # Fetch and process performance data
    $self->fetch_volume_group_perf($vg_uuid, $capacity_total);

    return;
}

# Fetch volume group total capacity from disks config endpoint
sub fetch_volume_group_capacity {
    my ($self, $vg_uuid) = @_;

    my $nutanix = $self->ctx->get_nutanix();
    my $disks_response = $nutanix->getVolumeGroupDisks($vg_uuid);

    my $disks = $disks_response->{data};
    if (!defined $disks || ref($disks) ne 'ARRAY') {
        return 0;
    }

    my $total = 0;
    for my $disk (@{$disks}) {
        $total += $disk->{diskSizeBytes} // 0;
    }

    # Store as config property
    $self->set_conf($vg_uuid, 'capacity_total', $total);

    return $total;
}

# Fetch volume group performance data
sub fetch_volume_group_perf {
    my ($self, $vg_uuid, $capacity_total) = @_;

    my $ctx = $self->ctx;
    my $nutanix = $ctx->get_nutanix();
    my $timestamp_start = $ctx->{timestamp_start_disk_container_pool};
    my $timestamp_end = $ctx->{timestamp_end};
    my $interval = $ctx->{interval};
    my $perf_hash = $ctx->get_perf();

    my $vg_perf = $nutanix->getVolumeGroupPerf(
        $vg_uuid,
        $timestamp_start,
        $timestamp_end,
        $interval,
        'v4'
    );

    Xormon::keepLastResponse($vg_perf, 'nutanix', $ctx->{hostcfg_id}, 'volume_group_perf_' . $vg_uuid);

    my $data = $vg_perf->{data};
    if (!defined $data) {
        $self->log_info("volume group $vg_uuid: no perf data in response (keys: " . join(', ', keys %{$vg_perf // {}}) . ")");
        return;
    }

    # V4 metric name to internal label mapping
    # Volume group stats API uses different casing than other v4 endpoints (IO vs Io, KBps vs Kbps, IOPS vs Iops)
    my %v4_metric_map = (
        'controllerReadIOBandwidthKBps'     => 'read_io_bandwidth',
        'controllerWriteIOBandwidthKBps'    => 'write_io_bandwidth',
        'controllerIOBandwidthKBps'         => 'total_io_bandwidth',
        'controllerAvgIOLatencyUsecs'       => 'total_io_latency',
        'controllerAvgReadIOLatencyUsecs'   => 'read_io_latency',
        'controllerAvgWriteIOLatencyUsecs'  => 'write_io_latency',
        'controllerNumIOPS'                 => 'total_io',
        'controllerNumReadIOPS'             => 'read_io',
        'controllerNumWriteIOPS'            => 'write_io',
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

            # Unit conversions to match dictionary pattern
            if ($v4_metric =~ /LatencyUsecs$/i) {
                # Convert microseconds to milliseconds (÷1000)
                $value = $value / 1000;
            }
            elsif ($v4_metric =~ /BandwidthKBps$/i) {
                # Convert kBps to bytes (*1024)
                $value = $value * 1024;
            }

            $perf_hash->{'nutanix'}{'volume_group'}{$vg_uuid}{$timestamp}{$label} = $value;
        }
    }

    # Process capacity: controllerUserBytes = used, derive free from total
    my $user_bytes = $data->{controllerUserBytes};
    if (defined $user_bytes && ref($user_bytes) eq 'ARRAY') {
        for my $entry (@{$user_bytes}) {
            my $timestamp_str = $entry->{timestamp};
            my $value = $entry->{value} // 0;

            if (!defined $timestamp_str) {
                next;
            }

            my $timestamp = $self->parse_iso_timestamp($timestamp_str);
            if (!defined $timestamp) {
                next;
            }

            $perf_hash->{'nutanix'}{'volume_group'}{$vg_uuid}{$timestamp}{capacity_used} = $value;
            $perf_hash->{'nutanix'}{'volume_group'}{$vg_uuid}{$timestamp}{capacity_total} = $capacity_total;
            $perf_hash->{'nutanix'}{'volume_group'}{$vg_uuid}{$timestamp}{capacity_free} = $capacity_total - $value;
        }

        # Update conf with latest values
        my $latest = $user_bytes->[0]{value} // 0;
        $self->set_conf($vg_uuid, 'capacity_used', ceil($latest));
        $self->set_conf($vg_uuid, 'capacity_free', ceil($capacity_total - $latest));
    }

    # Derive capacity_used_percent from the capacity time-series
    $self->compute_capacity_percent($vg_uuid);

    return;
}
1;
