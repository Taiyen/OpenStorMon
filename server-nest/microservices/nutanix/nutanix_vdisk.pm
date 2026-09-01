package nutanix_vdisk;

# Virtual Disk entity processor for Nutanix Service

use strict;
use warnings;
use parent 'nutanix_entity_processor';
use POSIX qw(ceil);
use Xormon;
use nutanix_adapter_factory;

# Get entity type
sub get_entity_type {
    my ($self) = @_;
    return 'vdisk';
}

# Get subsystem name
sub get_subsystem {
    my ($self) = @_;
    return 'vdisk';
}

# Process virtual disks with pagination
sub process {
    my ($self) = @_;

    my $ctx = $self->ctx;
    my $api_version = $self->get_api_version();

    # Skip if vdisk API not configured
    if (!defined $api_version) {
        return;
    }

    # v4 uses VM-based approach (vdisks as sub-resource of VMs)
    if ($api_version eq 'v4') {
        $self->process_v4();
    }
    else {
        # v1/v2/v3 use standalone vdisks endpoint
        $self->process_legacy($api_version);
    }

    # Aggregate vdisk capacity per (storage_container, vm) into the
    # storage_container_vm composite subsystem (mirrors vmware datastore_vm)
    $self->emit_container_vm_capacity();

    return;
}

# Process virtual disks using v4 VM-based approach
sub process_v4 {
    my ($self) = @_;

    my $ctx = $self->ctx;
    my $nutanix = $ctx->get_nutanix();
    my $adapter = nutanix_adapter_factory->get_adapter('v4');

    # Get list of VMs from context (already fetched by VM processor)
    my $vm_uuids = $ctx->get_vm_uuids() // [];
    my $vm_count = scalar(@{$vm_uuids});

    $self->log_info("fetching virtual disks from $vm_count VMs via v4 API");

    my $total_vdisks = 0;

    for my $vm_uuid (@{$vm_uuids}) {
        my $vm_disks = $nutanix->getVMDisks($vm_uuid);

        if (defined $vm_disks && defined $vm_disks->{data}) {
            for my $disk (@{$vm_disks->{data}}) {
                $self->process_vdisk_v4($disk, $vm_uuid);
                $total_vdisks++;
            }
        }

        # CD-ROMs (getVMCdRoms) are intentionally not fetched: a mounted ISO is
        # not provisioned storage and its IO/latency perf is meaningless, so
        # collecting it only added one disks-enumeration + one stats request per
        # VM with no value. Skipping saves a large number of requests at scale.
    }

    $self->log_info("processed $total_vdisks virtual disks from VMs");

    # Process v4 stats synchronously (no async for v4 VM disk stats)
    $self->process_vdisk_stats_v4();

    return;
}

# Process legacy vdisks (v1/v2/v3)
sub process_legacy {
    my ($self, $api_version) = @_;

    my $ctx = $self->ctx;
    my $nutanix = $ctx->get_nutanix();
    my $page_max = $ctx->{page_max};
    my $async = $ctx->get_async();

    my $adapter = nutanix_adapter_factory->get_adapter($api_version);

    my $page = 1;
    my $continue_loop = 1;

    while ($continue_loop) {
        my $vdisks = $nutanix->getVdisks($api_version, $page_max, $page);
        Xormon::keepLastResponse($vdisks, 'nutanix', $ctx->{hostcfg_id}, 'vdisks_' . $page);

        # Check if we should continue
        if (!$self->should_continue_pagination_vdisk($vdisks, $page, $api_version)) {
            $continue_loop = 0;
            last;
        }

        my ($count, $current_page, $total_pages) = $self->get_entity_count_for_log_vdisk($vdisks, $page, $api_version);
        $self->log_info("fetching $count virtual disks [step $current_page / $total_pages]");

        my $entities = $adapter->get_entities($vdisks);
        my $entity_count = scalar(@{$entities});

        for my $entity_index (0 .. $entity_count - 1) {
            my $vdisk = $entities->[$entity_index];
            $self->process_vdisk($vdisk, $async, $api_version);
        }

        $page = $page + 1;
    }

    # Process async responses
    $self->process_async_responses($async, $api_version);

    return;
}

# Check pagination for vdisks
sub should_continue_pagination_vdisk {
    my ($self, $response, $page, $api_version) = @_;

    my $page_max = $self->ctx->{page_max};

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

# Get entity count for logging
sub get_entity_count_for_log_vdisk {
    my ($self, $response, $page, $api_version) = @_;

    my $page_max = $self->ctx->{page_max};

    if ($api_version eq 'v4') {
        my $total = $response->{metadata}{totalAvailableResults};
        my $data = $response->{data};
        my $count = defined $data ? scalar(@{$data}) : 0;

        my $total_pages = defined $total ? ceil($total / $page_max) : 1;
        return ($count, $page, $total_pages);
    }
    elsif ($api_version eq 'v3' || $api_version eq 'v2') {
        my $total = $response->{metadata}{total_entities};
        my $start_index = $response->{metadata}{start_index};
        my $end_index = $response->{metadata}{end_index};

        my $count = 0;
        if (defined $start_index && defined $end_index) {
            $count = ($end_index + 1) - $start_index;
        }

        my $total_pages = defined $total ? ceil($total / $page_max) : 1;
        return ($count, $page, $total_pages);
    }
    elsif ($api_version eq 'v1') {
        my $total = $response->{metadata}{totalEntities};
        my $start_index = $response->{metadata}{startIndex};
        my $end_index = $response->{metadata}{endIndex};

        my $count = 0;
        if (defined $start_index && defined $end_index) {
            $count = ($end_index + 1) - $start_index;
        }

        my $total_pages = defined $total ? ceil($total / $page_max) : 1;
        return ($count, $page, $total_pages);
    }

    return (0, $page, 1);
}

# Process single virtual disk
sub process_vdisk {
    my ($self, $vdisk, $async, $api_version) = @_;

    my $ctx = $self->ctx;
    # Use adapter matching actual data format
    my $adapter = nutanix_adapter_factory->get_adapter($api_version);
    my $nutanix = $ctx->get_nutanix();

    my $vdisk_uuid = $adapter->get_vdisk_uuid($vdisk);
    my $attached_vm_uuid = $adapter->get_vdisk_attached_vm_uuid($vdisk);

    # Skip if already saved
    if ($ctx->is_saved($vdisk_uuid)) {
        return;
    }

    # Skip if not attached to a VM
    if (!defined $attached_vm_uuid) {
        return;
    }

    my $capacity = $adapter->get_vdisk_capacity($vdisk) // 0;
    if ($capacity == 0) {
        return;
    }

    my $vdisk_label = $adapter->get_vdisk_label($vdisk);
    my $raw_cluster_uuid = $adapter->get_vdisk_cluster_uuid($vdisk);
    my $container_uuid = $adapter->get_vdisk_container_uuid($vdisk);

    # Resolve cluster UUID through resolver
    my $cluster_uuid = defined $raw_cluster_uuid ? $ctx->resolve_uuid($raw_cluster_uuid) : $raw_cluster_uuid;

    # Set configuration
    $self->set_conf($vdisk_uuid, 'label', $vdisk_label);
    $self->set_conf($vdisk_uuid, 'uuid', $vdisk_uuid);
    $self->set_conf($vdisk_uuid, 'attached_vm_uuid', $attached_vm_uuid);
    $self->set_conf($vdisk_uuid, 'attached_vmname', $adapter->get_vdisk_attached_vm_name($vdisk));
    $self->set_conf($vdisk_uuid, 'attached_volume_group_id', $adapter->get_vdisk_volume_group_id($vdisk));
    $self->set_conf($vdisk_uuid, 'capacity', ceil($capacity));
    $self->set_conf($vdisk_uuid, 'cluster_uuid', $cluster_uuid);
    $self->set_conf($vdisk_uuid, 'storage_container_uuid', $container_uuid);

    # Build parents array
    my $parents = $ctx->build_parents($cluster_uuid, $container_uuid, $attached_vm_uuid);

    # Add architecture entry
    $self->add_architecture($vdisk_uuid, $vdisk_label, $parents);

    # Accumulate provisioned capacity per (storage_container, vm)
    $self->accumulate_container_vm(
        $container_uuid,
        $attached_vm_uuid,
        $adapter->get_vdisk_attached_vm_name($vdisk),
        $capacity,
    );

    # Queue async performance requests
    $self->queue_async_requests($vdisk_uuid, $async, $api_version);

    return;
}

# Process single virtual disk from v4 VM disks endpoint
sub process_vdisk_v4 {
    my ($self, $disk, $vm_uuid) = @_;

    my $ctx = $self->ctx;
    my $adapter = nutanix_adapter_factory->get_adapter('v4');

    my $vdisk_uuid = $adapter->get_vm_disk_uuid($disk);

    # Skip if no UUID or already saved
    if (!defined $vdisk_uuid || $ctx->is_saved($vdisk_uuid)) {
        return;
    }

    # Get VM info from context
    my $vm_info = $ctx->get_vm_info($vm_uuid) // {};
    my $vm_name = $vm_info->{name} // '';
    my $raw_cluster_uuid = $vm_info->{cluster_uuid};

    # Resolve cluster UUID through resolver
    my $cluster_uuid = defined $raw_cluster_uuid ? $ctx->resolve_uuid($raw_cluster_uuid) : $raw_cluster_uuid;

    my $disk_address = $adapter->get_vm_disk_address($disk);
    my $vdisk_label = "$vm_name - $disk_address";
    my $container_uuid = $adapter->get_vm_disk_container_uuid($disk);
    my $capacity = $adapter->get_vm_disk_capacity($disk) // 0;
    if ($capacity == 0) {
        return;
    }

    # Set configuration
    $self->set_conf($vdisk_uuid, 'label', $vdisk_label);
    $self->set_conf($vdisk_uuid, 'uuid', $vdisk_uuid);
    $self->set_conf($vdisk_uuid, 'attached_vm_uuid', $vm_uuid);
    $self->set_conf($vdisk_uuid, 'attached_vmname', $vm_name);
    $self->set_conf($vdisk_uuid, 'attached_volume_group_id', $adapter->get_vm_disk_volume_group_id($disk));
    $self->set_conf($vdisk_uuid, 'capacity', ceil($capacity // 0));
    $self->set_conf($vdisk_uuid, 'cluster_uuid', $cluster_uuid);
    $self->set_conf($vdisk_uuid, 'storage_container_uuid', $container_uuid);

    # Build parents array
    my $parents = $ctx->build_parents($cluster_uuid, $container_uuid, $vm_uuid);

    # Add architecture entry
    $self->add_architecture($vdisk_uuid, $vdisk_label, $parents);

    # Accumulate provisioned capacity per (storage_container, vm)
    $self->accumulate_container_vm(
        $container_uuid,
        $vm_uuid,
        $vm_name,
        $capacity,
    );

    # Store vdisk info for stats processing. Carry the resolved (container, vm)
    # so the stats pass can fold used bytes straight into the container_vm slot
    # without a separate per-vdisk lookup map.
    $ctx->add_vdisk_v4_info($vdisk_uuid, {
        vm_uuid   => $vm_uuid,
        disk_uuid => $vdisk_uuid,
        container => defined $container_uuid ? $ctx->resolve_uuid($container_uuid) : undef,
        vm        => $ctx->resolve_uuid($vm_uuid),
    });

    return;
}

# Process v4 vdisk stats
sub process_vdisk_stats_v4 {
    my ($self) = @_;

    my $ctx = $self->ctx;
    my $nutanix = $ctx->get_nutanix();
    my $timestamp_start = $ctx->{timestamp_start_vdisk};
    my $timestamp_end = $ctx->{timestamp_end};
    my $interval = $ctx->{interval};
    my $metrics_processor = $ctx->get_metrics_processor();
    my $perf_hash = $ctx->get_perf();

    my $vdisk_infos = $ctx->get_vdisk_v4_infos() // {};
    my $vdisk_count = scalar(keys %{$vdisk_infos});

    if ($vdisk_count == 0) {
        return;
    }

    $self->log_info("fetching stats for $vdisk_count virtual disks via v4 API (async)");

    my $async = $ctx->get_async();

    my %division_metrics = (
        'controller_num_io'       => 1,
        'controller_num_write_io' => 1,
        'controller_num_read_io'  => 1,
    );

    # v4 metric name mapping (camelCase to snake_case)
    my %v4_metric_map = (
        # IO bandwidth metrics
        'controllerReadIoBandwidthKbps'     => 'controller_read_io_bandwidth_kBps',
        'controllerWriteIoBandwidthKbps'    => 'controller_write_io_bandwidth_kBps',
        'controllerIoBandwidthKbps'         => 'controller_io_bandwidth_kBps',
        # IO latency metrics (VMM API uses Micros, not Usecs)
        'controllerAvgIoLatencyMicros'      => 'controller_avg_io_latency_usecs',
        'controllerAvgReadIoLatencyMicros'  => 'controller_avg_read_io_latency_usecs',
        'controllerAvgWriteIoLatencyMicros' => 'controller_avg_write_io_latency_usecs',
        # IO count metrics
        'controllerNumIo'                   => 'controller_num_io',
        'controllerNumReadIo'               => 'controller_num_read_io',
        'controllerNumWriteIo'              => 'controller_num_write_io',
        # Storage metrics
        'controllerUserBytes'               => 'controller_user_bytes',
        'controllerStorageTierSsdUsageBytes' => 'ssd_usage_bytes',
    );

    # Build one stats request per vdisk and run them through HTTP::Async (up to
    # async_slots concurrently) instead of serial blocking calls. Rate-limited
    # responses (HTTP 429 / Nutanix PLAT-10003) are re-queued and retried with
    # exponential backoff so the concurrency speed-up does not silently drop
    # stats on rate-limited clusters.
    my @pending = map {
        $nutanix->getVMDiskPerfRequest($vdisk_infos->{$_}{vm_uuid}, $_, $timestamp_start, $timestamp_end, $interval)
    } keys %{$vdisk_infos};

    my $async_time = time();
    my $processed = 0;
    my $max_rounds = 4;

    for (my $round = 1; @pending && $round <= $max_rounds; $round++) {
        if ($round > 1) {
            my $backoff = 2 ** ($round - 1);  # 2, 4, 8 seconds
            $self->log_info("[VDISK v4 stats] retrying " . scalar(@pending) . " rate-limited request(s) in ${backoff}s (round $round/$max_rounds)");
            sleep($backoff);
        }

        $async->add($_) for @pending;
        @pending = ();

        while (my $response = $async->wait_for_next_response) {
            my $vdisk_uuid = $response->{_request}{_headers}{uuid};
            my $rc = $response->{_rc} // 0;
            my $content = $response->content // '';

            # Retry on rate limit (HTTP 429 or Nutanix PLAT-10003 / RATE_LIMIT)
            if ($rc == 429 || $content =~ /RATE_LIMIT|PLAT-10003|TOO MANY REQUESTS/i) {
                push @pending, $response->{_request};
                next;
            }

            if ($rc != 200) {
                $self->log_error($ctx->{data}{hostalias} . ": [Error] [VDISK v4 stats] Request: " . $response->{_request}{_uri} . " Message: " . ($response->{_msg} // ''));
                next;
            }

            $processed++;

            my $vdisk_perf = Nutanix::decode_json_eval($content);

            # v4 vdisk stats format: { data: { stats: [{ timestamp, metric1, metric2, ... }, ...] } }
            my $data = $vdisk_perf->{data};
            if (!defined $data || ref($data) ne 'HASH' || exists $data->{error}) {
                next;
            }

            my $stats = $data->{stats};
            if (!defined $stats || ref($stats) ne 'ARRAY') {
                next;
            }

            # Resolve this vdisk's (container, vm) slot once so used bytes can be
            # folded straight in (P4: no intermediate per-vdisk maps).
            my $info = $vdisk_infos->{$vdisk_uuid} // {};
            my $slot;
            if (defined $info->{container} && defined $info->{vm}) {
                $slot = $self->{container_vm}{$info->{container}}{$info->{vm}};
            }
            my $latest_used;

            for my $entry (@{$stats}) {
                my $timestamp_str = $entry->{timestamp};
                if (!defined $timestamp_str) {
                    next;
                }

                my $epoch_time = $self->parse_iso_timestamp($timestamp_str);
                if (!defined $epoch_time) {
                    next;
                }

                # Process each metric in this timestamp entry
                for my $v4_metric_name (keys %{$entry}) {
                    # Skip non-metric fields
                    next if $v4_metric_name =~ /^\$|^timestamp$|^extId$|^vmExtId$/;

                    my $raw_value = $entry->{$v4_metric_name} // 0;  # Treat null as 0

                    # Map v4 metric name to v1 equivalent
                    my $metric_name = $v4_metric_map{$v4_metric_name} // $v4_metric_name;

                    if ($raw_value < 0) {
                        $raw_value = 0;
                    }

                    my $result = $metrics_processor->transform_metric($metric_name, $raw_value);

                    # Apply interval division for rate metrics
                    if (exists $division_metrics{$metric_name}) {
                        $result->{value} = $result->{value} / $interval;
                    }

                    $perf_hash->{'nutanix'}{'vdisk'}{$vdisk_uuid}{$epoch_time}{$result->{label}} = $result->{value};

                    # Latest used bytes for this vdisk (entries are time-ascending)
                    if ($metric_name eq 'controller_user_bytes') {
                        $latest_used = $raw_value;
                    }
                }
            }

            # Sum this vdisk's latest used bytes into its VM's storage-container slot
            if (defined $slot && defined $latest_used) {
                $slot->{used} = ($slot->{used} // 0) + $latest_used;
            }
        }
    }

    if (@pending) {
        $self->log_error("[VDISK v4 stats] " . scalar(@pending) . " request(s) still rate-limited after $max_rounds rounds; their stats are skipped this cycle");
    }

    my $async_duration = time() - $async_time;
    $self->log_info("[VDISK v4 stats] processed $processed / $vdisk_count, async duration: $async_duration secs");

    return;
}
# Queue async performance requests for vdisk
sub queue_async_requests {
    my ($self, $vdisk_uuid, $async, $api_version) = @_;

    my $ctx = $self->ctx;
    my $nutanix = $ctx->get_nutanix();
    my $timestamp_start = $ctx->{timestamp_start_vdisk};
    my $timestamp_end = $ctx->{timestamp_end};
    my $interval = $ctx->{interval};

    # v4 stats API is not supported on Prism Central, use v2 for performance data
    my $perf_api_version = ($api_version eq 'v1') ? 'v1' : 'v2';

    # First metrics batch
    my $metrics = "controller_read_io_bandwidth_kBps,controller_write_io_bandwidth_kBps,controller_avg_io_latency_usecs";
    $async->add(
        $nutanix->getVdiskPerfRequest($vdisk_uuid, $metrics, $timestamp_start, $timestamp_end, $interval, $perf_api_version)
    );

    # Second metrics batch
    $metrics = "controller_num_io,controller_num_write_io,controller_num_read_io";
    $async->add(
        $nutanix->getVdiskPerfRequest($vdisk_uuid, $metrics, $timestamp_start, $timestamp_end, $interval, $perf_api_version)
    );

    return;
}

# Process async responses
sub process_async_responses {
    my ($self, $async, $api_version) = @_;

    my $ctx = $self->ctx;
    my $interval = $ctx->{interval};
    my $metrics_processor = $ctx->get_metrics_processor();
    my $perf_hash = $ctx->get_perf();

    my $async_time = time();
    $self->log_info($async->info);

    # Rate metrics that need division by interval
    my %division_metrics = (
        'controller_num_io'       => 1,
        'controller_num_write_io' => 1,
        'controller_num_read_io'  => 1,
    );

    my $responses_key = ($api_version eq 'v1') ? 'statsSpecificResponses' : 'stats_specific_responses';
    my $start_time_key = ($api_version eq 'v1') ? 'startTimeInUsecs' : 'start_time_in_usecs';

    while (my $response = $async->wait_for_next_response) {
        if ($response->{_rc} != 200) {
            $self->log_error($ctx->{data}{hostalias} . ": [Error] [VDISK] Request: " . $response->{_request}{_uri} . " Message: " . $response->{_msg});
            next;
        }

        my $uuid = $response->{_request}{_headers}{uuid};

        my $vdisk_perf = Nutanix::decode_json_eval($response->content);
        my $responses = $vdisk_perf->{$responses_key};

        if (!defined $responses || ref($responses) ne 'ARRAY') {
            next;
        }

        my $response_count = scalar(@{$responses});
        for my $response_index (0 .. $response_count - 1) {
            my $vdisk_metrics = $responses->[$response_index];
            my $metric_name = $vdisk_metrics->{metric};
            my $start_time = ceil($vdisk_metrics->{$start_time_key} / 1000000);
            my $values = $vdisk_metrics->{values};

            if (!defined $values || ref($values) ne 'ARRAY') {
                next;
            }

            my $current_time = $start_time;
            my $value_count = scalar(@{$values});

            for my $value_index (0 .. $value_count - 1) {
                my $raw_value = $values->[$value_index];

                if ($raw_value < 0) {
                    $raw_value = 0;
                }

                my $result = $metrics_processor->transform_metric($metric_name, $raw_value);
                $perf_hash->{'nutanix'}{'vdisk'}{$uuid}{$current_time}{$result->{label}} = $result->{value};

                # Apply interval division for rate metrics
                if (exists $division_metrics{$metric_name}) {
                    $perf_hash->{'nutanix'}{'vdisk'}{$uuid}{$current_time}{$result->{label}} = $result->{value} / $interval;
                }

                $current_time = $current_time + $interval;
            }
        }
    }

    my $async_duration = time() - $async_time;
    $self->log_info("[VDISK] Async duration: $async_duration secs");

    return;
}

# Accumulate a vdisk's provisioned capacity into its (storage_container, vm) slot.
# Provisioned space per VM on a container is the sum of its vdisk capacities.
sub accumulate_container_vm {
    my ($self, $container_uuid, $vm_uuid, $vm_name, $capacity) = @_;

    return unless defined $container_uuid && $container_uuid ne '';
    return unless defined $vm_uuid && $vm_uuid ne '';

    my $ctx = $self->ctx;
    my $container = $ctx->resolve_uuid($container_uuid);
    my $vm = $ctx->resolve_uuid($vm_uuid);

    my $slot = $self->{container_vm}{$container}{$vm} //= { provisioned => 0 };
    $slot->{provisioned} += ($capacity // 0);
    $slot->{vm_name} = $vm_name if defined $vm_name && $vm_name ne '';

    return;
}

# Emit storage_container_vm composite architecture + perf.
# Mirrors the vmware datastore_vm pattern: one composite item per (container, vm)
# carrying provisioned_space (all API versions) and used_space (v4 only).
sub emit_container_vm_capacity {
    my ($self) = @_;

    my $ctx = $self->ctx;
    my $perf_hash = $ctx->get_perf();

    # Capacity is a step-constant snapshot (provisioned from vdisk config, used
    # from the latest vdisk stat). Writing it at a single timestamp per cycle
    # leaves the aggregates with empty buckets between cycles, so the graph shows
    # one point every ~cycle instead of a line. Emit it at every collector
    # interval across the collection window (the same density as the other
    # per-interval metrics) so the buckets are contiguous and the graph is
    # continuous. Overlapping windows across cycles just rewrite the same
    # timestamps with the same value (idempotent).
    my $interval = $ctx->{interval} || 60;
    my $ts_end   = $ctx->{timestamp_end};
    my $ts_start = $ctx->{timestamp_start_vdisk} // $ts_end;
    $ts_start = $ts_end if !defined $ts_start || $ts_start > $ts_end;

    # Guard against an unexpectedly wide window (e.g. after downtime)
    my $max_points = 120;
    if (($ts_end - $ts_start) / $interval > $max_points) {
        $ts_start = $ts_end - $max_points * $interval;
    }

    # used bytes (v4 only) were already folded into each slot during the stats
    # pass (process_vdisk_stats_v4); here we just emit what was collected.
    my $containers = $self->{container_vm} // {};
    for my $container_uuid (keys %{$containers}) {
        # Only emit for containers that were actually collected this run
        next unless $ctx->is_saved($container_uuid);

        for my $vm_uuid (keys %{$containers->{$container_uuid}}) {
            my $slot = $containers->{$container_uuid}{$vm_uuid};
            my $composite_id = $ctx->generate_container_vm_id($container_uuid, $vm_uuid);

            $ctx->add_architecture(
                $composite_id,
                $slot->{vm_name} // $vm_uuid,
                'storage_container_vm',
                [$container_uuid, $vm_uuid],
            );

            my $provisioned = ceil($slot->{provisioned} // 0);
            # used_space is only available from v4 vdisk stats; leave unset otherwise
            my $used = defined $slot->{used} ? ceil($slot->{used}) : undef;

            for (my $t = $ts_start; $t <= $ts_end; $t += $interval) {
                $perf_hash->{'nutanix'}{'storage_container_vm'}{$composite_id}{$t}{'provisioned_space'} = $provisioned;
                if (defined $used) {
                    $perf_hash->{'nutanix'}{'storage_container_vm'}{$composite_id}{$t}{'used_space'} = $used;
                }
            }
        }
    }

    return;
}

1;
