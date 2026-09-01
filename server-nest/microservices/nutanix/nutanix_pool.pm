package nutanix_pool;

# Storage Pool entity processor for Nutanix Service

use strict;
use warnings;
use parent 'nutanix_entity_processor';
use POSIX qw(ceil);
use Xormon;

# Get entity type
sub get_entity_type {
    my ($self) = @_;
    return 'pool';
}

# Get subsystem name
sub get_subsystem {
    my ($self) = @_;
    return 'storage_pool';
}

# Process storage pools
sub process {
    my ($self) = @_;

    my $ctx = $self->ctx;
    my $api_version = $self->get_api_version();

    # Skip if pool API not configured
    if (!defined $api_version) {
        return;
    }

    if ($api_version eq 'v4') {
        return $self->process_v4();
    }

    return $self->process_legacy($api_version);
}

# Process storage pools from v1 API (legacy path)
sub process_legacy {
    my ($self, $api_version) = @_;

    my $ctx = $self->ctx;
    my $nutanix = $ctx->get_nutanix();

    my $pools = $nutanix->getStoragePools($api_version);
    Xormon::keepLastResponse($pools, 'nutanix', $ctx->{hostcfg_id}, 'pools');

    # Pools always use v1 style metadata (totalEntities)
    my $total = $pools->{metadata}{totalEntities} // 0;
    $self->log_info("fetching $total storage pools");

    my $entities = $pools->{entities};
    if (!defined $entities || ref($entities) ne 'ARRAY') {
        return;
    }

    my $entity_count = scalar(@{$entities});
    for my $entity_index (0 .. $entity_count - 1) {
        my $pool = $entities->[$entity_index];
        $self->process_pool($pool, $api_version);
    }

    return;
}

# Process storage pools derived from v4 cluster stats (no API calls)
sub process_v4 {
    my ($self) = @_;

    my $ctx = $self->ctx;
    my $perf_hash = $ctx->get_perf();
    my $cluster_uuids = $ctx->{cluster_uuids};
    my $pool_count = 0;

    for my $cluster_uuid (@{$cluster_uuids}) {
        # Reuse existing pool UUID (preserves PERF history from legacy collector),
        # fall back to deterministic synthetic UUID for fresh deployments.
        my $pool_uuid = $ctx->resolve_pool_uuid($cluster_uuid);

        # Get cluster name for pool label
        my $cluster_name = $ctx->get_conf($cluster_uuid, 'name') // 'Unknown';
        my $pool_name = "$cluster_name Default Pool";

        # Set configuration — use cluster capacity data
        $self->set_conf($pool_uuid, 'label', $pool_name);
        $self->set_conf($pool_uuid, 'uuid', $pool_uuid);
        $self->set_conf($pool_uuid, 'cluster', $cluster_uuid);
        $self->set_conf($pool_uuid, 'capacity_size', ceil($ctx->get_conf($cluster_uuid, 'capacity_total') // 0));
        $self->set_conf($pool_uuid, 'capacity_used', ceil($ctx->get_conf($cluster_uuid, 'capacity_used') // 0));
        $self->set_conf($pool_uuid, 'capacity_free', ceil($ctx->get_conf($cluster_uuid, 'capacity_free') // 0));

        # Build parents array — cluster is the parent
        my $parents = $ctx->build_parents($cluster_uuid);

        # Add architecture entry
        $self->add_architecture($pool_uuid, $pool_name, $parents);

        # Copy IO + capacity time-series from cluster context cache into perf hash
        my $io_timeseries = $ctx->{cluster_io_timeseries}{$cluster_uuid};
        if (defined $io_timeseries) {
            for my $ts (keys %{$io_timeseries}) {
                for my $label (keys %{$io_timeseries->{$ts}}) {
                    $perf_hash->{'nutanix'}{'storage_pool'}{$pool_uuid}{$ts}{$label} = $io_timeseries->{$ts}{$label};
                }
            }
        }

        # Derive capacity_used_percent from the inherited capacity time-series
        $self->compute_capacity_percent($pool_uuid);

        $pool_count++;
    }

    $self->log_info("derived $pool_count storage pools from cluster v4 stats (0 API calls)");

    return;
}

# Process single storage pool
sub process_pool {
    my ($self, $pool, $api_version) = @_;

    my $ctx = $self->ctx;
    my $nutanix = $ctx->get_nutanix();

    # Pool data always uses v1 style naming
    my $pool_uuid = $pool->{storagePoolUuid};
    my $pool_name = $pool->{name};
    my $raw_cluster_uuid = $pool->{clusterUuid};
    my $capacity = $pool->{capacity};
    my $usage_stats = $pool->{usageStats} // {};

    # Resolve v1-style cluster UUID through resolver (critical for central_v4 mixed-API)
    my $cluster_uuid = defined $raw_cluster_uuid ? $ctx->resolve_uuid($raw_cluster_uuid) : $raw_cluster_uuid;

    # Set configuration
    $self->set_conf($pool_uuid, 'label', $pool_name);
    $self->set_conf($pool_uuid, 'uuid', $pool_uuid);
    $self->set_conf($pool_uuid, 'cluster', $cluster_uuid);
    $self->set_conf($pool_uuid, 'capacity_size', ceil($capacity // 0));
    $self->set_conf($pool_uuid, 'capacity_used', ceil($usage_stats->{'storage.usage_bytes'} // 0));
    $self->set_conf($pool_uuid, 'capacity_free', ceil($usage_stats->{'storage.free_bytes'} // 0));

    # Build parents array
    my $parents = $ctx->build_parents($cluster_uuid);

    # Add architecture entry
    $self->add_architecture($pool_uuid, $pool_name, $parents);

    # Fetch performance data
    $self->fetch_pool_perf($pool_uuid, $api_version);

    return;
}

# Fetch storage pool performance data
sub fetch_pool_perf {
    my ($self, $pool_uuid, $api_version) = @_;

    my $ctx = $self->ctx;
    my $nutanix = $ctx->get_nutanix();
    my $timestamp_start = $ctx->{timestamp_start_disk_container_pool};
    my $timestamp_end = $ctx->{timestamp_end};
    my $interval = $ctx->{interval};

    # First metrics batch
    my $metrics = "read_io_bandwidth_kBps,write_io_bandwidth_kBps,avg_io_latency_usecs";
    my $pool_perf = $nutanix->getStoragePoolPerf(
        $pool_uuid,
        $metrics,
        $timestamp_start,
        $timestamp_end,
        $interval,
        $api_version
    );

    # Pool perf always uses v1 style (statsSpecificResponses, startTimeInUsecs)
    $self->process_pool_perf_data($pool_uuid, $pool_perf, {});

    # Second metrics batch with rate metrics
    $metrics = "num_io,num_write_io,num_read_io";
    $pool_perf = $nutanix->getStoragePoolPerf(
        $pool_uuid,
        $metrics,
        $timestamp_start,
        $timestamp_end,
        $interval,
        $api_version
    );

    my %rate_metrics = (
        'num_io'       => 1,
        'num_write_io' => 1,
        'num_read_io'  => 1,
    );

    $self->process_pool_perf_data($pool_uuid, $pool_perf, \%rate_metrics);

    # Third metrics batch with capacity (transforms to capacity_used/free/total)
    $metrics = "storage.usage_bytes,storage.free_bytes,storage.capacity_bytes";
    $pool_perf = $nutanix->getStoragePoolPerf(
        $pool_uuid,
        $metrics,
        $timestamp_start,
        $timestamp_end,
        $interval,
        $api_version
    );

    $self->process_pool_perf_data($pool_uuid, $pool_perf, {});

    # Derive capacity_used_percent from the capacity time-series
    $self->compute_capacity_percent($pool_uuid);

    return;
}

# Process storage pool performance data
sub process_pool_perf_data {
    my ($self, $pool_uuid, $perf_data, $rate_metrics) = @_;

    my $ctx = $self->ctx;
    my $interval = $ctx->{interval};
    my $metrics_processor = $ctx->get_metrics_processor();
    my $perf_hash = $ctx->get_perf();

    # Pool perf always uses v1 style
    my $responses = $perf_data->{statsSpecificResponses};
    if (!defined $responses || ref($responses) ne 'ARRAY') {
        return;
    }

    my $response_count = scalar(@{$responses});
    for my $response_index (0 .. $response_count - 1) {
        my $metrics_data = $responses->[$response_index];
        my $metric_name = $metrics_data->{metric};
        my $start_time = ceil($metrics_data->{startTimeInUsecs} / 1000000);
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

            $perf_hash->{'nutanix'}{'storage_pool'}{$pool_uuid}{$current_time}{$result->{label}} = $result->{value};
            $current_time = $current_time + $interval;
        }
    }

    return;
}

1;
