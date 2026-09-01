package nutanix_vm;

# VM entity processor for Nutanix Service

use strict;
use warnings;
use parent 'nutanix_entity_processor';
use POSIX qw(ceil);
use Xormon;

# Get entity type
sub get_entity_type {
    my ($self) = @_;
    return 'vm';
}

# Get subsystem name
sub get_subsystem {
    my ($self) = @_;
    return 'vm';
}

# Process VMs with pagination
sub process {
    my ($self) = @_;

    my $ctx = $self->ctx;
    my $nutanix = $ctx->get_nutanix();
    my $api_version = $self->get_api_version();
    my $adapter = $self->get_adapter();
    my $page_max = $ctx->{page_max};
    my $async = $ctx->get_async();

    my $page = 1;
    my $continue_loop = 1;

    while ($continue_loop) {
        my $vms = $nutanix->getVMs($api_version, $page_max, $page);
        Xormon::keepLastResponse($vms, 'nutanix', $ctx->{hostcfg_id}, 'vms_' . $page);

        # Check if we should continue
        if (!$self->should_continue_pagination($vms, $page)) {
            $continue_loop = 0;
            last;
        }

        my ($count, $current_page, $total_pages) = $self->get_entity_count_for_log($vms, $page);
        $self->log_info("fetching $count vms [step $current_page / $total_pages]");

        my $entities = $adapter->get_entities($vms);
        my $entity_count = scalar(@{$entities});

        for my $entity_index (0 .. $entity_count - 1) {
            my $vm = $entities->[$entity_index];
            $self->process_vm($vm, $async);
        }

        $page = $page + 1;
    }

    # Process async responses
    $self->process_async_responses($async);

    return;
}

# Process single VM
sub process_vm {
    my ($self, $vm, $async) = @_;

    my $ctx = $self->ctx;
    my $api_version = $self->get_api_version();
    my $adapter = $self->get_adapter();
    my $nutanix = $ctx->get_nutanix();

    my $vm_uuid = $adapter->get_vm_uuid($vm);
    my $vm_name = $adapter->get_vm_name($vm);
    my $raw_cluster_uuid = $adapter->get_vm_cluster_uuid($vm);
    my $host_uuid = $adapter->get_vm_host_uuid($vm);

    # Resolve UUIDs through resolver
    my $cluster_uuid = defined $raw_cluster_uuid ? $ctx->resolve_uuid($raw_cluster_uuid) : undef;

    # Get cluster from host mapping if not available directly
    if (!defined $cluster_uuid && defined $host_uuid) {
        $cluster_uuid = $ctx->get_host_cluster($host_uuid);
    }

    # Skip if no valid cluster reference
    if ($api_version eq 'v3' && !defined $cluster_uuid) {
        return;
    }
    if ($api_version eq 'v2' && !defined $host_uuid) {
        return;
    }
    if ($api_version eq 'v1' && !defined $cluster_uuid) {
        return;
    }

    # Skip if already saved
    if ($ctx->is_saved($vm_uuid)) {
        return;
    }

    # Set configuration
    $self->set_conf($vm_uuid, 'name', $vm_name);
    $self->set_conf($vm_uuid, 'memory', $adapter->get_vm_memory($vm));
    $self->set_conf($vm_uuid, 'cpu_count', $adapter->get_vm_cpu_count($vm));
    $self->set_conf($vm_uuid, 'os', $adapter->get_vm_os($vm));
    $self->set_conf($vm_uuid, 'parent_host', $host_uuid);
    $self->set_conf($vm_uuid, 'parent_cluster', $cluster_uuid);
    $self->set_conf($vm_uuid, 'hypervisor', $adapter->get_vm_hypervisor($vm));
    $self->set_conf($vm_uuid, 'ip_address', $adapter->get_vm_ip_addresses($vm));

    my $mac_addresses = $adapter->get_vm_mac_addresses($vm);
    if (defined $mac_addresses) {
        $self->set_conf($vm_uuid, 'mac_address', $mac_addresses);
    }

    # Normalize to lowercase ("on"/"off") — v3/v4 return uppercase, v1/v2 lowercase
    my $power_state = $adapter->get_vm_power_state($vm);
    $power_state = lc($power_state) if defined $power_state;
    $self->set_conf($vm_uuid, 'power_state', $power_state);

    # V4-specific config fields
    if ($api_version eq 'v4') {
        $self->set_conf($vm_uuid, 'create_time', $adapter->get_vm_create_time($vm));
        $self->set_conf($vm_uuid, 'update_time', $adapter->get_vm_update_time($vm));
        $self->set_conf($vm_uuid, 'is_protected', $adapter->get_vm_is_protected($vm));
        $self->set_conf($vm_uuid, 'protection_type', $adapter->get_vm_protection_type($vm));
        $self->set_conf($vm_uuid, 'is_agent_vm', $adapter->get_vm_is_agent_vm($vm));
        $self->set_conf($vm_uuid, 'machine_type', $adapter->get_vm_machine_type($vm));
        $self->set_conf($vm_uuid, 'is_live_migrate_capable', $adapter->get_vm_is_live_migrate_capable($vm));
        $self->set_conf($vm_uuid, 'is_vtpm_enabled', $adapter->get_vm_is_vtpm_enabled($vm));
        $self->set_conf($vm_uuid, 'is_cpu_hotplug_enabled', $adapter->get_vm_is_cpu_hotplug_enabled($vm));
        $self->set_conf($vm_uuid, 'num_threads_per_core', $adapter->get_vm_num_threads_per_core($vm));
        $self->set_conf($vm_uuid, 'num_numa_nodes', $adapter->get_vm_num_numa_nodes($vm));
        $self->set_conf($vm_uuid, 'project_id', $adapter->get_vm_project_id($vm));
        $self->set_conf($vm_uuid, 'owner_id', $adapter->get_vm_owner_id($vm));
    }

    # Store VM info for v4 vdisk processing
    $ctx->add_vm_uuid($vm_uuid);
    $ctx->add_vm_info($vm_uuid, {
        name => $vm_name,
        cluster_uuid => $cluster_uuid,
        host_uuid => $host_uuid,
    });

    # Build parents array for architecture
    my @parents = ();

    # Add host_vm relationship if host is valid
    if (defined $host_uuid && $ctx->is_saved($host_uuid)) {
        $ctx->set_vm_host($vm_uuid, $host_uuid);

        my $host_vm_id = $ctx->generate_host_vm_id($host_uuid, $vm_uuid);
        $ctx->add_architecture(
            $host_vm_id,
            $vm_name,
            'host_vm',
            [$host_uuid, $vm_uuid]
        );

        push(@parents, $host_uuid);
    }

    # Add cluster parent if valid
    if (defined $cluster_uuid && $ctx->is_saved($cluster_uuid)) {
        push(@parents, $cluster_uuid);
    }

    # Add VM architecture entry (after parents are built)
    $self->add_architecture($vm_uuid, $vm_name, \@parents);

    # Queue async performance requests
    $self->queue_async_requests($vm_uuid, $async);

    return;
}

# Queue async performance requests for VM
sub queue_async_requests {
    my ($self, $vm_uuid, $async) = @_;

    my $ctx = $self->ctx;
    my $api_version = $self->get_api_version();
    my $nutanix = $ctx->get_nutanix();
    my $timestamp_start = $ctx->{timestamp_start_vm};
    my $timestamp_end = $ctx->{timestamp_end};
    my $interval = $ctx->{interval};

    # v4 API - single request returns all metrics
    if ($api_version eq 'v4') {
        $async->add(
            $nutanix->getVMPerfRequestV4($vm_uuid, $timestamp_start, $timestamp_end, $interval)
        );
        return;
    }

    # v1 API - multiple batched requests
    # First metrics batch
    my $metrics = "controller_read_io_bandwidth_kBps,hypervisor_cpu_usage_ppm,controller_write_io_bandwidth_kBps,controller_io_bandwidth_kBps";
    $async->add(
        $nutanix->getVMPerfRequest($vm_uuid, $metrics, $timestamp_start, $timestamp_end, $interval)
    );

    # Second metrics batch
    $metrics = "controller_avg_write_io_latency_usecs,controller_avg_read_io_latency_usecs,controller_avg_io_latency_usecs,memory_usage_ppm,guest.memory_usage_bytes";
    $async->add(
        $nutanix->getVMPerfRequest($vm_uuid, $metrics, $timestamp_start, $timestamp_end, $interval)
    );

    # Third metrics batch
    $metrics = "controller_num_read_io,controller_num_write_io,controller_num_io,hypervisor_num_transmitted_bytes,hypervisor_num_received_bytes";
    $async->add(
        $nutanix->getVMPerfRequest($vm_uuid, $metrics, $timestamp_start, $timestamp_end, $interval)
    );

    return;
}

# Process async responses
sub process_async_responses {
    my ($self, $async) = @_;

    my $ctx = $self->ctx;
    my $api_version = $self->get_api_version();
    my $interval = $ctx->{interval};
    my $metrics_processor = $ctx->get_metrics_processor();
    my $perf_hash = $ctx->get_perf();

    my $async_time = time();
    $self->log_info($async->info);

    # Rate metrics that need division by interval
    my %division_metrics = (
        'controller_num_read_io'          => 1,
        'controller_num_write_io'         => 1,
        'controller_num_io'               => 1,
        'hypervisor_num_transmitted_bytes' => 1,
        'hypervisor_num_received_bytes'   => 1,
    );

    # v4 metric name mapping (camelCase to snake_case)
    my %v4_metric_map = (
        # CPU metrics
        'hypervisorCpuUsagePpm'                 => 'hypervisor_cpu_usage_ppm',
        'numVcpusUsedPpm'                       => 'vcpu_usage_ppm',
        'hypervisorCpuReadyTimePpm'             => 'cpu_ready_time_ppm',
        # Memory metrics
        'memoryUsagePpm'                        => 'memory_usage_ppm',
        'hypervisorMemoryUsagePpm'              => 'hypervisor_memory_usage_ppm',
        'guestMemoryUsagePpm'                   => 'guest_memory_usage_ppm',
        'memoryReservedBytes'                   => 'memory_reserved_bytes',
        # IO bandwidth metrics
        'controllerReadIoBandwidthKbps'         => 'controller_read_io_bandwidth_kBps',
        'controllerWriteIoBandwidthKbps'        => 'controller_write_io_bandwidth_kBps',
        'controllerIoBandwidthKbps'             => 'controller_io_bandwidth_kBps',
        # IO latency metrics
        'controllerAvgReadIoLatencyUsecs'       => 'controller_avg_read_io_latency_usecs',
        'controllerAvgWriteIoLatencyUsecs'      => 'controller_avg_write_io_latency_usecs',
        'controllerAvgIoLatencyUsecs'           => 'controller_avg_io_latency_usecs',
        'controllerAvgReadIoLatencyMicros'      => 'controller_avg_read_io_latency_usecs',
        'controllerAvgWriteIoLatencyMicros'     => 'controller_avg_write_io_latency_usecs',
        'controllerAvgIoLatencyMicros'          => 'controller_avg_io_latency_usecs',
        # IO count metrics
        'controllerNumReadIo'                   => 'controller_num_read_io',
        'controllerNumWriteIo'                  => 'controller_num_write_io',
        'controllerNumIo'                       => 'controller_num_io',
        'controllerNumIops'                     => 'controller_num_iops',
        'controllerNumReadIops'                 => 'controller_num_read_iops',
        'controllerNumWriteIops'                => 'controller_num_write_iops',
        # Network metrics
        'hypervisorNumTransmittedBytes'         => 'hypervisor_num_transmitted_bytes',
        'hypervisorNumReceivedBytes'            => 'hypervisor_num_received_bytes',
        'hypervisorNumTransmitPacketsDropped'   => 'network_transmit_dropped',
        'hypervisorNumReceivePacketsDropped'    => 'network_receive_dropped',
        # Storage metrics
        'diskUsagePpm'                          => 'disk_usage_ppm',
        'diskCapacityBytes'                     => 'disk_capacity_bytes',
        'controllerStorageTierSsdUsageBytes'    => 'ssd_tier_usage',
        'controllerUserBytes'                   => 'controller_user_bytes',
        'controllerTotalTransformedUsageBytes'  => 'controller_transformed_bytes',
        # NEW v4 metrics - Working Set Size (WSS)
        'controllerWss120SecondUnionMb'         => 'wss_2min_total',
        'controllerWss120SecondReadMb'          => 'wss_2min_read',
        'controllerWss120SecondWriteMb'         => 'wss_2min_write',
        'controllerWss3600SecondUnionMb'        => 'wss_1h_total',
        'controllerWss3600SecondReadMb'         => 'wss_1h_read',
        'controllerWss3600SecondWriteMb'        => 'wss_1h_write',
        # NEW v4 metrics - Oplog/Estore
        'controllerOplogDrainDestSsdBytes'      => 'oplog_drain_ssd',
        'controllerOplogDrainDestHddBytes'      => 'oplog_drain_hdd',
        'controllerReadSourceOplogBytes'        => 'read_source_oplog',
        'controllerReadSourceEstoreSsdLocalBytes'  => 'read_source_local_ssd',
        'controllerReadSourceEstoreHddLocalBytes'  => 'read_source_local_hdd',
        'controllerReadSourceEstoreSsdRemoteBytes' => 'read_source_remote_ssd',
        'controllerReadSourceEstoreHddRemoteBytes' => 'read_source_remote_hdd',
        # NEW v4 metrics - Write destinations
        'controllerWriteDestEstoreSsdBytes'     => 'write_dest_ssd',
        'controllerWriteDestEstoreHddBytes'     => 'write_dest_hdd',
        # NEW v4 metrics - IO size
        'controllerAvgReadIoSizeKb'             => 'avg_read_io_size_kb',
        'controllerAvgWriteIoSizeKb'            => 'avg_write_io_size_kb',
        'controllerTotalIoSizeKb'               => 'total_io_size_kb',
        'controllerTotalReadIoSizeKb'           => 'total_read_io_size_kb',
        # NEW v4 metrics - IO time
        'controllerTotalIoTimeMicros'           => 'total_io_time_usecs',
        'controllerTotalReadIoTimeMicros'       => 'total_read_io_time_usecs',
        'controllerTimespanMicros'              => 'controller_timespan_usecs',
        'hypervisorTimespanMicros'              => 'hypervisor_timespan_usecs',
        # NEW v4 metrics - IO ratios
        'controllerReadIoPpm'                   => 'read_io_ratio_ppm',
        'controllerWriteIoPpm'                  => 'write_io_ratio_ppm',
    );

    while (my $response = $async->wait_for_next_response) {
        if ($response->{_rc} != 200) {
            $self->log_error("[Error] [VM] Request: " . $response->{_request}{_uri} . " Message: " . $response->{_msg});
            next;
        }

        my $uuid = $response->{_request}{_headers}{uuid};
        my $vm_conf = $ctx->{conf}{$uuid};

        my $vm_perf = Nutanix::decode_json_eval($response->content, $ctx->{data}{hostalias} . ": [VM Perf]");

        # Handle v4 response format
        if ($api_version eq 'v4') {
            $self->process_vm_perf_v4($uuid, $vm_conf, $vm_perf, $perf_hash, $metrics_processor, \%division_metrics, \%v4_metric_map);
            next;
        }

        # Handle v1 response format
        my $responses = $vm_perf->{statsSpecificResponses};

        if (!defined $responses || ref($responses) ne 'ARRAY') {
            next;
        }

        my $response_count = scalar(@{$responses});
        for my $response_index (0 .. $response_count - 1) {
            my $vm_metrics = $responses->[$response_index];
            my $metric_name = $vm_metrics->{metric};
            my $start_time = ceil($vm_metrics->{startTimeInUsecs} / 1000000);
            my $values = $vm_metrics->{values};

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

                my $cpu_count = $vm_conf->{cpu_count};
                my $memory = $vm_conf->{memory};

                # Special handling for CPU metrics
                if ($metric_name eq 'hypervisor_cpu_usage_ppm' && defined $cpu_count) {
                    my $ppm_ratio = $raw_value / 1000000;
                    $perf_hash->{'nutanix'}{'vm'}{$uuid}{$current_time}{'cpu_utilization_cores'} = $cpu_count * $ppm_ratio;

                    # Also update host_vm if mapped
                    my $host_uuid = $ctx->get_vm_host($uuid);
                    if (defined $host_uuid) {
                        my $host_vm_id = $ctx->generate_host_vm_id($host_uuid, $uuid);
                        $perf_hash->{'nutanix'}{'host_vm'}{$host_vm_id}{$current_time}{'cpu_utilization_cores'} = $cpu_count * $ppm_ratio;
                        $perf_hash->{'nutanix'}{'host_vm'}{$host_vm_id}{$current_time}{'cpu_utilization_percent'} = $raw_value / 10000;
                    }
                }

                # Special handling for memory metrics
                if ($metric_name eq 'memory_usage_ppm' && defined $memory) {
                    my $ppm_ratio = $raw_value / 1000000;
                    $perf_hash->{'nutanix'}{'vm'}{$uuid}{$current_time}{'memory_used'} = $memory * $ppm_ratio;
                    $perf_hash->{'nutanix'}{'vm'}{$uuid}{$current_time}{'memory_free'} = $memory * (1 - $ppm_ratio);
                }

                # Standard metric transformation
                my $result = $metrics_processor->transform_metric($metric_name, $raw_value);
                $perf_hash->{'nutanix'}{'vm'}{$uuid}{$current_time}{$result->{label}} = $result->{value};

                # Apply interval division for rate metrics
                if (exists $division_metrics{$metric_name}) {
                    $perf_hash->{'nutanix'}{'vm'}{$uuid}{$current_time}{$result->{label}} = $result->{value} / $interval;
                }

                # Set static metrics
                if (defined $cpu_count) {
                    $perf_hash->{'nutanix'}{'vm'}{$uuid}{$current_time}{'cpu_cores'} = $cpu_count;
                }
                if (defined $memory) {
                    $perf_hash->{'nutanix'}{'vm'}{$uuid}{$current_time}{'memory_total'} = $memory;
                }

                $current_time = $current_time + $interval;
            }
        }
    }

    my $async_duration = time() - $async_time;
    $self->log_info("[VM] Async duration: $async_duration secs");

    return;
}

# Process v4 VM performance data
sub process_vm_perf_v4 {
    my ($self, $uuid, $vm_conf, $vm_perf, $perf_hash, $metrics_processor, $division_metrics, $v4_metric_map) = @_;

    my $ctx = $self->ctx;
    my $interval = $ctx->{interval};

    my $data = $vm_perf->{data};
    if (!defined $data) {
        return;
    }

    # v4 VM stats format: { data: { stats: [{ timestamp, metric1, metric2, ... }, ...] } }
    my $stats = $data->{stats};
    if (!defined $stats || ref($stats) ne 'ARRAY') {
        return;
    }

    my $cpu_count = $vm_conf->{cpu_count};
    my $memory = $vm_conf->{memory};

    for my $entry (@{$stats}) {
        my $timestamp_str = $entry->{timestamp};
        if (!defined $timestamp_str) {
            next;
        }

        my $current_time = $self->parse_iso_timestamp($timestamp_str);
        if (!defined $current_time) {
            next;
        }

        # Process each metric in this timestamp entry
        for my $v4_metric_name (keys %{$entry}) {
            # Skip non-metric fields
            next if $v4_metric_name =~ /^\$|^timestamp$|^cluster$|^hypervisorType$|^extId$/;

            my $raw_value = $entry->{$v4_metric_name} // 0;  # Treat null as 0

            # Map v4 metric name to v1 equivalent
            my $metric_name = $v4_metric_map->{$v4_metric_name} // $v4_metric_name;

            if ($raw_value < 0) {
                $raw_value = 0;
            }

            # Special handling for CPU metrics
            if ($metric_name eq 'hypervisor_cpu_usage_ppm' && defined $cpu_count) {
                my $ppm_ratio = $raw_value / 1000000;
                $perf_hash->{'nutanix'}{'vm'}{$uuid}{$current_time}{'cpu_utilization_cores'} = $cpu_count * $ppm_ratio;

                # Also update host_vm if mapped
                my $host_uuid = $ctx->get_vm_host($uuid);
                if (defined $host_uuid) {
                    my $host_vm_id = $ctx->generate_host_vm_id($host_uuid, $uuid);
                    $perf_hash->{'nutanix'}{'host_vm'}{$host_vm_id}{$current_time}{'cpu_utilization_cores'} = $cpu_count * $ppm_ratio;
                    $perf_hash->{'nutanix'}{'host_vm'}{$host_vm_id}{$current_time}{'cpu_utilization_percent'} = $raw_value / 10000;
                }
            }

            # Special handling for memory metrics
            if ($metric_name eq 'memory_usage_ppm' && defined $memory) {
                my $ppm_ratio = $raw_value / 1000000;
                $perf_hash->{'nutanix'}{'vm'}{$uuid}{$current_time}{'memory_used'} = $memory * $ppm_ratio;
                $perf_hash->{'nutanix'}{'vm'}{$uuid}{$current_time}{'memory_free'} = $memory * (1 - $ppm_ratio);
            }

            # Standard metric transformation
            my $result = $metrics_processor->transform_metric($metric_name, $raw_value);
            $perf_hash->{'nutanix'}{'vm'}{$uuid}{$current_time}{$result->{label}} = $result->{value};

            # Apply interval division for rate metrics
            if (exists $division_metrics->{$metric_name}) {
                $perf_hash->{'nutanix'}{'vm'}{$uuid}{$current_time}{$result->{label}} = $result->{value} / $interval;
            }
        }

        # Set static metrics for this timestamp
        if (defined $cpu_count) {
            $perf_hash->{'nutanix'}{'vm'}{$uuid}{$current_time}{'cpu_cores'} = $cpu_count;
        }
        if (defined $memory) {
            $perf_hash->{'nutanix'}{'vm'}{$uuid}{$current_time}{'memory_total'} = $memory;
        }
    }

    return;
}
1;
