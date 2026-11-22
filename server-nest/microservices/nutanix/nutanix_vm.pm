package nutanix_vm;

# VM entity processor for Nutanix Service

use strict;
use warnings;
use parent 'nutanix_entity_processor';
use POSIX qw(ceil);
use Xormon;
use nutanix_async;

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

    # Collected rather than sent straight away: the stats calls are paced and
    # retried as one batch in process_async_responses.
    my @requests;

    while ($continue_loop) {
        my $vms = $nutanix->getVMs($api_version, $self->page_size(), $page);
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
            $self->process_vm($vm, \@requests);
        }

        $page = $page + 1;
    }

    # Process async responses
    $self->process_async_responses($async, \@requests);

    return;
}

# Process single VM
sub process_vm {
    my ($self, $vm, $requests) = @_;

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

    # Per-vNIC configuration (must come after the VM entry so the parent exists)
    $self->process_vm_nics($vm, $vm_uuid, $host_uuid, $cluster_uuid);

    # Queue async performance requests
    $self->queue_async_requests($vm_uuid, $requests);

    return;
}

# Emit one item per virtual NIC of a VM.
#
# V4 only: the NICs are already embedded in the VM payload, so this costs no
# extra API call. The v3 nic_list carries MAC and IPs too but no stable per-NIC
# id to key items on, and v1 exposes no NIC data at all.
#
# Configuration only -- Nutanix has no per-vNIC stats resource, and the legacy
# /vms/<id>/virtual_nics stats block reads -1 for every metric on AHV.
sub process_vm_nics {
    my ($self, $vm, $vm_uuid, $host_uuid, $cluster_uuid) = @_;

    my $ctx = $self->ctx;

    # vNICs ride along in the VM payload, so the only version that can be right
    # here is the one that picked the adapter -- and get_vm_nics exists on the v4
    # adapter alone. A separate vm_nic version could drift from it and die.
    return unless $self->get_api_version() eq 'v4';

    my $adapter = $self->get_adapter();
    my $nics = $adapter->get_vm_nics($vm);

    # Same for every NIC of this VM; host and cluster ride along so the
    # configuration table can fill their columns (see nutanix_host_nic.pm)
    my $parents = $ctx->build_parents($vm_uuid, $host_uuid, $cluster_uuid);

    # The v4 Nic object has no name, so the label is positional -- number it in a
    # stable order so a given NIC keeps its label even if the API reorders nics[]
    my @ordered = sort { ($a->{extId} // '') cmp ($b->{extId} // '') } @{$nics};

    my $index = 0;
    for my $nic (@ordered) {
        my $nic_uuid = $adapter->get_vm_nic_uuid($nic);

        # Without a stable id there is nothing to key the item on across runs
        next unless defined $nic_uuid;

        $index = $index + 1;
        my $label = 'nic' . $index;

        my $mac_address = $adapter->get_vm_nic_mac_address($nic);
        my $ip_addresses = $adapter->get_vm_nic_ip_addresses($nic);

        $ctx->set_conf($nic_uuid, 'name', $label);
        $ctx->set_conf($nic_uuid, 'mac_address', $mac_address);
        $ctx->set_conf($nic_uuid, 'ip_address', $ip_addresses);
        $ctx->set_conf($nic_uuid, 'connected', $adapter->get_vm_nic_is_connected($nic));
        $ctx->set_conf($nic_uuid, 'nic_type', $adapter->get_vm_nic_type($nic));
        $ctx->set_conf($nic_uuid, 'vlan_mode', $adapter->get_vm_nic_vlan_mode($nic));
        $ctx->set_conf($nic_uuid, 'parent_vm', $vm_uuid);

        $ctx->add_architecture($nic_uuid, $label, 'vm_nic', $parents);

        $ctx->add_item_interface($vm_uuid, {
            interface_name    => $label,
            interface_item_id => $nic_uuid,
            mac               => $mac_address,
            ips               => [ split(/,/, $ip_addresses // '') ],
        });
    }

    return;
}

# Queue async performance requests for VM
sub queue_async_requests {
    my ($self, $vm_uuid, $requests) = @_;

    my $ctx = $self->ctx;
    my $api_version = $self->get_api_version();
    my $nutanix = $ctx->get_nutanix();
    my $timestamp_start = $ctx->{timestamp_start_vm};
    my $timestamp_end = $ctx->{timestamp_end};
    my $interval = $ctx->{interval};

    # v4 API - single request returns all metrics
    if ($api_version eq 'v4') {
        push @{$requests},
            $nutanix->getVMPerfRequestV4($vm_uuid, $timestamp_start, $timestamp_end, $interval);
        return;
    }

    # v1 API - multiple batched requests
    # First metrics batch
    my $metrics = "controller_read_io_bandwidth_kBps,hypervisor_cpu_usage_ppm,controller_write_io_bandwidth_kBps,controller_io_bandwidth_kBps";
    push @{$requests},
        $nutanix->getVMPerfRequest($vm_uuid, $metrics, $timestamp_start, $timestamp_end, $interval);

    # Second metrics batch
    $metrics = "controller_avg_write_io_latency_usecs,controller_avg_read_io_latency_usecs,controller_avg_io_latency_usecs,memory_usage_ppm,guest.memory_usage_bytes";
    push @{$requests},
        $nutanix->getVMPerfRequest($vm_uuid, $metrics, $timestamp_start, $timestamp_end, $interval);

    # Third metrics batch
    $metrics = "controller_num_read_io,controller_num_write_io,controller_num_io,hypervisor_num_transmitted_bytes,hypervisor_num_received_bytes";
    push @{$requests},
        $nutanix->getVMPerfRequest($vm_uuid, $metrics, $timestamp_start, $timestamp_end, $interval);

    return;
}

# Send the queued stats requests and process what comes back
sub process_async_responses {
    my ($self, $async, $requests) = @_;

    my $ctx = $self->ctx;

    my $async_time = time();

    # Rate metrics that need division by interval
    #
    # Note the VM byte counters are per-interval deltas, unlike the host metrics
    # of the same name which are cumulative counters since boot (see
    # nutanix_host.pm) -- hence a plain division works here but not there.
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

    # VMs whose stats we could not get this cycle. They hold the collection
    # watermark back so the next cycle asks for the same window again instead
    # of skipping past it and leaving a permanent hole in the graph.
    my %failed;

    my $result = nutanix_async::send_paced({
        async     => $async,
        requests  => $requests,
        label     => '[VM]',
        # Only the v4 stats API has the token bucket worth pacing for. On v1
        # and v2 the burst goes out at full speed and nutanix_async switches to
        # pacing by itself if a device ever answers 429.
        paced      => ($self->get_api_version() eq 'v4' ? 1 : 0),
        # The cluster, host and host NIC calls run immediately before us and
        # leave the rate limit bucket empty, which is why the VM stats were the
        # ones losing the race.
        lead_pause => 2,
        log_info   => sub { $self->log_info($_[0]) },
        log_error  => sub { $self->log_error($_[0]) },
        on_response => sub {
            my ($response) = @_;
            return $self->handle_perf_response($response, \%failed, \%division_metrics, \%v4_metric_map);
        },
    });

    for my $request (@{ $result->{failed_requests} }) {
        my $uuid = $request->header('uuid');
        $failed{$uuid} = 1 if defined $uuid;
    }

    $self->note_watermark(\%failed);

    my $async_duration = time() - $async_time;
    $self->log_info("[VM] processed " . $result->{processed} . " / " . scalar(@{$requests})
        . " request(s), async duration: $async_duration secs");

    return;
}

# One stored timestamp covers every VM, so the next cycle may only resume where
# the least complete VM ends: a VM whose request failed pins it at the start of
# the window we just asked for. A VM that answered without samples (powered
# off, nothing to report) puts no constraint on it.
sub note_watermark {
    my ($self, $failed) = @_;

    my $ctx = $self->ctx;
    my $samples = $ctx->get_perf()->{'nutanix'}{'vm'} // {};

    $ctx->note_perf_watermark('vm', $ctx->{timestamp_start_vm}) if keys %{$failed};

    for my $uuid (keys %{$samples}) {
        next if $failed->{$uuid};

        my ($newest) = sort { $b <=> $a } keys %{ $samples->{$uuid} };
        $ctx->note_perf_watermark('vm', $newest);
    }

    return;
}

# Turn one stats response into perf data. Returns true when it stored samples.
sub handle_perf_response {
    my ($self, $response, $failed, $division_metrics, $v4_metric_map) = @_;

    my $ctx = $self->ctx;
    my $api_version = $self->get_api_version();
    my $interval = $ctx->{interval};
    my $metrics_processor = $ctx->get_metrics_processor();
    my $perf_hash = $ctx->get_perf();

    my $uuid = $response->request->header('uuid');

    if (($response->code // 0) != 200) {
        $self->log_error("[Error] [VM] Request: " . $response->request->uri . " Message: " . ($response->message // ''));
        $failed->{$uuid} = 1 if defined $uuid && nutanix_async::is_retriable($response);
        return 0;
    }

    my $vm_conf = $ctx->{conf}{$uuid};

    my $vm_perf = Nutanix::decode_json_eval($response->content, $ctx->{data}{hostalias} . ": [VM Perf]");

    # Handle v4 response format
    if ($api_version eq 'v4') {
        # An error body is a failed read even though the status said 200, so it
        # has to hold the watermark back. A merely empty one must not: that is
        # what a VM with nothing to report looks like, and pinning the
        # watermark on it would re-read the same window every cycle.
        my $data = $vm_perf->{data};
        if (ref($data) eq 'HASH' && exists $data->{error}) {
            $failed->{$uuid} = 1 if defined $uuid;
            return 0;
        }

        $self->process_vm_perf_v4($uuid, $vm_conf, $vm_perf, $perf_hash, $metrics_processor, $division_metrics, $v4_metric_map);
        return 1;
    }

    # Handle v1 response format
    my $responses = $vm_perf->{statsSpecificResponses};

    if (!defined $responses || ref($responses) ne 'ARRAY') {
        return 0;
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
            if (exists $division_metrics->{$metric_name}) {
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

    return 1;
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
