package nutanix_v4_adapter;

# API v4 adapter for Nutanix Service
# Handles extraction of data from v4 API responses
# Designed for Prism Central with modern API structure

use strict;
use warnings;
use parent 'nutanix_base_adapter';

# Constructor
sub new {
    my ($class) = @_;

    my $self = $class->SUPER::new();
    return $self;
}

# Get API version identifier
sub get_version {
    my ($self) = @_;
    return "v4";
}

# === Cluster methods ===

sub get_cluster_uuid {
    my ($self, $cluster) = @_;
    return $cluster->{extId};
}

sub get_cluster_name {
    my ($self, $cluster) = @_;
    return $cluster->{name};
}

sub get_cluster_usage_stats {
    my ($self, $cluster) = @_;
    # V4 clusters don't have inline usage stats, they need separate API call
    return {};
}

sub is_prism_central_cluster {
    my ($self, $cluster) = @_;
    my $functions = $cluster->{config}{clusterFunction} // [];
    for my $func (@{$functions}) {
        if ($func eq 'PRISM_CENTRAL') {
            return 1;
        }
    }
    return 0;
}

# === Cluster v4-specific config methods ===

sub get_cluster_vm_count {
    my ($self, $cluster) = @_;
    return $cluster->{vmCount};
}

sub get_cluster_backup_score {
    my ($self, $cluster) = @_;
    return $cluster->{backupEligibilityScore};
}

sub get_cluster_upgrade_status {
    my ($self, $cluster) = @_;
    return $cluster->{upgradeStatus};
}

sub get_cluster_fault_tolerance_level {
    my ($self, $cluster) = @_;
    return $cluster->{config}{faultToleranceState}{currentClusterFaultTolerance};
}

sub get_cluster_pulse_enabled {
    my ($self, $cluster) = @_;
    return $cluster->{config}{pulseStatus}{isEnabled};
}

sub get_cluster_build_version {
    my ($self, $cluster) = @_;
    return $cluster->{config}{buildInfo}{fullVersion};
}

# === Host methods ===

sub get_host_uuid {
    my ($self, $host) = @_;
    return $host->{extId};
}

sub get_host_name {
    my ($self, $host) = @_;
    return $host->{hostName};
}

sub get_host_cluster_uuid {
    my ($self, $host) = @_;
    # V4 ClusterMgmt API returns cluster.uuid (not extId) in host response.
    # Prefer extId for consistency with get_cluster_uuid().
    return $host->{cluster}{extId} // $host->{cluster}{uuid};
}

sub get_host_ip_address {
    my ($self, $host) = @_;
    return $host->{hypervisor}{externalAddress}{ipv4}{value};
}

sub get_host_memory_capacity {
    my ($self, $host) = @_;
    # V4 returns memory in bytes
    return $host->{memorySizeBytes};
}

sub get_host_cpu_cores {
    my ($self, $host) = @_;
    return $host->{numberOfCpuCores};
}

sub get_host_cpu_sockets {
    my ($self, $host) = @_;
    return $host->{numberOfCpuSockets};
}

sub get_host_cpu_model {
    my ($self, $host) = @_;
    return $host->{cpuModel};
}

sub get_host_hypervisor_version {
    my ($self, $host) = @_;
    return $host->{hypervisor}{fullName};
}

sub get_host_usage_stats {
    my ($self, $host) = @_;
    # V4 hosts don't have inline usage stats
    return {};
}

sub get_host_serial_number {
    my ($self, $host) = @_;
    return $host->{blockSerial};
}

# === Host v4-specific config methods ===

sub get_host_boot_time {
    my ($self, $host) = @_;
    return $host->{bootTimeUsecs};
}

sub get_host_cpu_threads {
    my ($self, $host) = @_;
    return $host->{numberOfCpuThreads};
}

sub get_host_gpu_count {
    my ($self, $host) = @_;
    my $gpu_list = $host->{gpuList};
    if (defined $gpu_list && ref($gpu_list) eq 'ARRAY') {
        # Filter out empty strings
        my @valid_gpus = grep { defined $_ && $_ ne '' } @{$gpu_list};
        return scalar(@valid_gpus);
    }
    return 0;
}

sub get_host_secure_boot {
    my ($self, $host) = @_;
    return $host->{isSecureBooted} // 0;
}

sub get_host_hardware_virtualized {
    my ($self, $host) = @_;
    return $host->{isHardwareVirtualized} // 0;
}

sub get_host_maintenance_state {
    my ($self, $host) = @_;
    return $host->{maintenanceState};
}

sub get_host_node_status {
    my ($self, $host) = @_;
    return $host->{nodeStatus};
}

sub get_host_block_model {
    my ($self, $host) = @_;
    return $host->{blockModel};
}

sub get_host_node_serial {
    my ($self, $host) = @_;
    return $host->{nodeSerial};
}

sub get_host_acropolis_state {
    my ($self, $host) = @_;
    return $host->{hypervisor}{acropolisConnectionState};
}

sub get_host_hypervisor_vm_count {
    my ($self, $host) = @_;
    return $host->{hypervisor}{numberOfVms};
}

# === VM methods ===

sub get_vm_uuid {
    my ($self, $vm) = @_;
    return $vm->{extId};
}

sub get_vm_name {
    my ($self, $vm) = @_;
    return $vm->{name};
}

sub get_vm_cluster_uuid {
    my ($self, $vm) = @_;
    return $vm->{cluster}{extId};
}

sub get_vm_host_uuid {
    my ($self, $vm) = @_;
    return $vm->{host}{extId};
}

sub get_vm_memory {
    my ($self, $vm) = @_;
    # V4 returns memory in bytes
    return $vm->{memorySizeBytes};
}

sub get_vm_cpu_count {
    my ($self, $vm) = @_;
    my $cores_per_socket = $vm->{numCoresPerSocket} // 1;
    my $sockets = $vm->{numSockets} // 1;
    my $threads_per_core = $vm->{numThreadsPerCore} // 1;
    return $cores_per_socket * $sockets * $threads_per_core;
}

sub get_vm_os {
    my ($self, $vm) = @_;
    my $guest_tools = $vm->{guestTools};
    if (defined $guest_tools && defined $guest_tools->{guestOsVersion}) {
        my $os = $guest_tools->{guestOsVersion};
        return undef if $os =~ /^\s*$/;
        return $os;
    }
    return undef;
}

sub get_vm_hypervisor {
    my ($self, $vm) = @_;
    # v4 config endpoint doesn't return hypervisorType (it's in stats only)
    # The endpoint path is /ahv/ so hypervisor is always AHV
    return $vm->{hypervisorType} // "AHV";
}

sub get_vm_ip_addresses {
    my ($self, $vm) = @_;
    my @ip_addresses = ();
    my $nics = $vm->{nics};

    if (defined $nics && ref($nics) eq 'ARRAY') {
        for my $nic (@{$nics}) {
            # V4 VMM API: nics[].networkInfo.ipv4Info.learnedIpAddresses[].value
            my $learned_ips = $nic->{networkInfo}{ipv4Info}{learnedIpAddresses};
            if (defined $learned_ips && ref($learned_ips) eq 'ARRAY') {
                for my $ip_obj (@{$learned_ips}) {
                    if (defined $ip_obj->{value}) {
                        push(@ip_addresses, $ip_obj->{value});
                    }
                }
            }
        }
    }

    my @sorted_ips = sort(@ip_addresses);
    return join(",", @sorted_ips);
}

sub get_vm_mac_addresses {
    my ($self, $vm) = @_;
    my @mac_addresses = ();
    my $nics = $vm->{nics};

    if (defined $nics && ref($nics) eq 'ARRAY') {
        for my $nic (@{$nics}) {
            # V4 VMM API: nics[].backingInfo.macAddress
            my $mac = $nic->{backingInfo}{macAddress};
            if (defined $mac) {
                push(@mac_addresses, $mac);
            }
        }
    }

    if (scalar(@mac_addresses) > 0) {
        my @sorted_macs = sort(@mac_addresses);
        return join(",", @sorted_macs);
    }

    return undef;
}

# === VM v4-specific config methods ===

sub get_vm_create_time {
    my ($self, $vm) = @_;
    return $vm->{createTime};
}

sub get_vm_update_time {
    my ($self, $vm) = @_;
    return $vm->{updateTime};
}

sub get_vm_is_protected {
    my ($self, $vm) = @_;
    my $prot_type = $vm->{protectionType};
    return (defined $prot_type && $prot_type ne 'UNPROTECTED') ? 1 : 0;
}

sub get_vm_protection_type {
    my ($self, $vm) = @_;
    return $vm->{protectionType};
}

sub get_vm_power_state {
    my ($self, $vm) = @_;
    return $vm->{powerState};
}

sub get_vm_is_agent_vm {
    my ($self, $vm) = @_;
    return $vm->{isAgentVm} // 0;
}

sub get_vm_machine_type {
    my ($self, $vm) = @_;
    return $vm->{machineType};
}

sub get_vm_is_live_migrate_capable {
    my ($self, $vm) = @_;
    return $vm->{isLiveMigrateCapable} // 0;
}

sub get_vm_is_vtpm_enabled {
    my ($self, $vm) = @_;
    return $vm->{vtpmConfig}{isVtpmEnabled} // 0;
}

sub get_vm_is_cpu_hotplug_enabled {
    my ($self, $vm) = @_;
    return $vm->{isCpuHotplugEnabled} // 0;
}

sub get_vm_num_threads_per_core {
    my ($self, $vm) = @_;
    return $vm->{numThreadsPerCore} // 1;
}

sub get_vm_num_numa_nodes {
    my ($self, $vm) = @_;
    return $vm->{numNumaNodes} // 0;
}

sub get_vm_project_id {
    my ($self, $vm) = @_;
    return $vm->{project}{extId};
}

sub get_vm_owner_id {
    my ($self, $vm) = @_;
    return $vm->{ownershipInfo}{owner}{extId};
}

# === Disk methods ===

sub get_disk_uuid {
    my ($self, $disk) = @_;
    return $disk->{extId};
}

sub get_disk_label {
    my ($self, $disk) = @_;
    my $node_name = $disk->{hostName} // '';
    my $location = $disk->{mountPath} // $disk->{location} // '';
    return "$node_name - $location";
}

sub get_disk_type {
    my ($self, $disk) = @_;
    return $disk->{storageTier};
}

sub get_disk_node_uuid {
    my ($self, $disk) = @_;
    return $disk->{nodeExtId};
}

sub get_disk_cluster_uuid {
    my ($self, $disk) = @_;
    return $disk->{clusterExtId};
}

sub get_disk_usage_stats {
    my ($self, $disk) = @_;
    return $disk->{usageStats} // {};
}

# === Disk v4-specific config methods ===

sub get_disk_serial_number {
    my ($self, $disk) = @_;
    return $disk->{serialNumber};
}

sub get_disk_model {
    my ($self, $disk) = @_;
    return $disk->{model};
}

sub get_disk_vendor {
    my ($self, $disk) = @_;
    return $disk->{vendor};
}

sub get_disk_firmware_version {
    my ($self, $disk) = @_;
    return $disk->{firmwareVersion};
}

sub get_disk_status {
    my ($self, $disk) = @_;
    return $disk->{status};
}

sub get_disk_online {
    my ($self, $disk) = @_;
    return $disk->{diskAdvanceConfig}{isOnline} // 0;
}

sub get_disk_self_encrypting {
    my ($self, $disk) = @_;
    return $disk->{diskAdvanceConfig}{isSelfEncryptingDrive} // 0;
}

sub get_disk_self_managed_nvme {
    my ($self, $disk) = @_;
    return $disk->{diskAdvanceConfig}{isSelfManagedNvme} // 0;
}

# === Container methods ===

sub get_container_uuid {
    my ($self, $container) = @_;
    # v4 storage containers use containerExtId, not extId
    return $container->{containerExtId} // $container->{extId};
}

sub get_container_name {
    my ($self, $container) = @_;
    return $container->{name};
}

sub get_container_cluster_uuid {
    my ($self, $container) = @_;
    return $container->{clusterExtId};
}

sub get_container_pool_uuid {
    my ($self, $container) = @_;
    return $container->{storagePoolExtId};
}

sub get_container_compression_enabled {
    my ($self, $container) = @_;
    return $container->{isCompressionEnabled};
}

sub get_container_is_nutanix_managed {
    my ($self, $container) = @_;
    return $container->{isInternal} // 0;
}

sub get_container_usage_stats {
    my ($self, $container) = @_;
    return $container->{usageStats} // {};
}

# === Container v4-specific config methods ===

sub get_container_replication_factor {
    my ($self, $container) = @_;
    return $container->{replicationFactor};
}

sub get_container_erasure_code_enabled {
    my ($self, $container) = @_;
    return $container->{erasureCode} // 'OFF';
}

sub get_container_on_disk_dedup_enabled {
    my ($self, $container) = @_;
    return $container->{onDiskDedup} // 'OFF';
}

sub get_container_cache_dedup_enabled {
    my ($self, $container) = @_;
    return $container->{cacheDeduplication} // 'OFF';
}

sub get_container_is_encrypted {
    my ($self, $container) = @_;
    return $container->{isSoftwareEncryptionEnabled} // 0;
}

sub get_container_max_capacity {
    my ($self, $container) = @_;
    return $container->{maxCapacityBytes};
}

sub get_container_logical_explicit_reserved_capacity {
    my ($self, $container) = @_;
    return $container->{logicalExplicitReservedCapacityBytes};
}

sub get_container_logical_advertised_capacity {
    my ($self, $container) = @_;
    return $container->{logicalImplicitReservedCapacityBytes};
}

# === Pool methods ===

sub get_pool_uuid {
    my ($self, $pool) = @_;
    return $pool->{extId};
}

sub get_pool_name {
    my ($self, $pool) = @_;
    return $pool->{name};
}

sub get_pool_cluster_uuid {
    my ($self, $pool) = @_;
    return $pool->{clusterExtId};
}

sub get_pool_capacity {
    my ($self, $pool) = @_;
    return $pool->{capacityBytes};
}

sub get_pool_usage_stats {
    my ($self, $pool) = @_;
    return $pool->{usageStats} // {};
}

# === VDisk methods ===

sub get_vdisk_uuid {
    my ($self, $vdisk) = @_;
    return $vdisk->{extId};
}

sub get_vdisk_label {
    my ($self, $vdisk) = @_;
    my $vm_name = $vdisk->{vmName} // '';
    my $disk_address = $vdisk->{diskAddress} // '';
    return "$vm_name - $disk_address";
}

sub get_vdisk_attached_vm_uuid {
    my ($self, $vdisk) = @_;
    return $vdisk->{vmExtId};
}

sub get_vdisk_attached_vm_name {
    my ($self, $vdisk) = @_;
    return $vdisk->{vmName};
}

sub get_vdisk_cluster_uuid {
    my ($self, $vdisk) = @_;
    return $vdisk->{clusterExtId};
}

sub get_vdisk_container_uuid {
    my ($self, $vdisk) = @_;
    return $vdisk->{storageContainerExtId};
}

sub get_vdisk_capacity {
    my ($self, $vdisk) = @_;
    return $vdisk->{diskSizeBytes};
}

sub get_vdisk_volume_group_id {
    my ($self, $vdisk) = @_;
    return $vdisk->{volumeGroupExtId};
}

# === VM Disk methods (for v4 vdisks via VM endpoint) ===

sub get_vm_disk_uuid {
    my ($self, $disk) = @_;
    return $disk->{extId};
}

sub get_vm_disk_address {
    my ($self, $disk) = @_;
    my $bus_type = lc($disk->{diskAddress}{busType} // '');
    my $index = $disk->{diskAddress}{index} // '';
    return "$bus_type.$index";
}

sub get_vm_disk_container_uuid {
    my ($self, $disk) = @_;
    my $backing_info = $disk->{backingInfo};
    if (defined $backing_info && defined $backing_info->{storageContainer}{extId}) {
        return $backing_info->{storageContainer}{extId};
    }
    return undef;
}

sub get_vm_disk_capacity {
    my ($self, $disk) = @_;
    my $backing_info = $disk->{backingInfo};
    if (defined $backing_info && defined $backing_info->{diskSizeBytes}) {
        return $backing_info->{diskSizeBytes};
    }
    return 0;
}

sub get_vm_disk_volume_group_id {
    my ($self, $disk) = @_;
    my $backing_info = $disk->{backingInfo};
    if (defined $backing_info && defined $backing_info->{volumeGroupExtId}) {
        return $backing_info->{volumeGroupExtId};
    }
    return undef;
}

# === Volume Group methods (v4 only) ===

sub get_volume_group_uuid {
    my ($self, $vg) = @_;
    return $vg->{extId};
}

sub get_volume_group_name {
    my ($self, $vg) = @_;
    return $vg->{name};
}

sub get_volume_group_cluster_uuid {
    my ($self, $vg) = @_;
    return $vg->{clusterReference};
}

sub get_volume_group_description {
    my ($self, $vg) = @_;
    return $vg->{description};
}

sub get_volume_group_sharing_status {
    my ($self, $vg) = @_;
    return $vg->{sharingStatus};
}

sub get_volume_group_iscsi_target_name {
    my ($self, $vg) = @_;
    return $vg->{targetName};
}

sub get_volume_group_enabled_authentications {
    my ($self, $vg) = @_;
    return $vg->{enabledAuthentications};
}

sub get_volume_group_storage_features {
    my ($self, $vg) = @_;
    return $vg->{storageFeatures};
}

sub get_volume_group_usage_type {
    my ($self, $vg) = @_;
    return $vg->{usageType};
}

sub get_volume_group_is_hidden {
    my ($self, $vg) = @_;
    return $vg->{isHidden} // 0;
}

sub get_volume_group_created_time {
    my ($self, $vg) = @_;
    # v4 API does not return createdTime for volume groups
    return undef;
}

# Sorted, comma-joined {value} list out of an IPAddress array; undef when empty.
sub _join_address_values {
    my ($self, $list) = @_;

    my @values = ();
    for my $entry (@{$list // []}) {
        push(@values, $entry->{value}) if defined $entry->{value};
    }

    return undef unless scalar(@values) > 0;

    return join(',', sort(@values));
}

# === VM NIC methods (vmm.v4.ahv.config.Nic) ===
#
# Already embedded in the VM payload, so these need no extra API call.

sub get_vm_nics {
    my ($self, $vm) = @_;
    return $vm->{nics} // [];
}

sub get_vm_nic_uuid {
    my ($self, $nic) = @_;
    return $nic->{extId};
}

sub get_vm_nic_mac_address {
    my ($self, $nic) = @_;
    return $nic->{backingInfo}{macAddress};
}

sub get_vm_nic_is_connected {
    my ($self, $nic) = @_;

    my $connected = $nic->{backingInfo}{isConnected};
    return undef unless defined $connected;

    return $connected ? 'Yes' : 'No';
}

# Guest addresses as learned by AHV (IPAM/ARP), not statically configured ones
sub get_vm_nic_ip_addresses {
    my ($self, $nic) = @_;
    return $self->_join_address_values($nic->{networkInfo}{ipv4Info}{learnedIpAddresses});
}

sub get_vm_nic_type {
    my ($self, $nic) = @_;
    return $nic->{networkInfo}{nicType};
}

sub get_vm_nic_vlan_mode {
    my ($self, $nic) = @_;
    return $nic->{networkInfo}{vlanMode};
}

# === Host NIC methods (clustermgmt.v4.config.HostNic) ===

sub get_host_nic_uuid {
    my ($self, $nic) = @_;
    return $nic->{extId};
}

sub get_host_nic_name {
    my ($self, $nic) = @_;
    return $nic->{name};
}

# Owning host — HostNic carries the host UUID, so the flat cluster-wide list
# can be grouped back onto hosts without a per-host API call.
sub get_host_nic_node_uuid {
    my ($self, $nic) = @_;
    return $nic->{nodeUuid};
}

sub get_host_nic_mac_address {
    my ($self, $nic) = @_;
    return $nic->{macAddress};
}

# Operational link state. Observed as "1" (up) / "0" (down) on AOS 7.0; anything
# else is passed through unchanged rather than guessed at.
sub get_host_nic_interface_status {
    my ($self, $nic) = @_;

    my $status = $nic->{interfaceStatus};
    return undef unless defined $status;

    return 'Up'   if $status eq '1';
    return 'Down' if $status eq '0';
    return $status;
}

# Negotiated link speed. Reported in Kbps, stored in bits/s (base units).
sub get_host_nic_link_speed {
    my ($self, $nic) = @_;

    my $kbps = $nic->{linkSpeedInKbps};
    return undef unless defined $kbps;

    return $kbps * 1000;
}

# Maximum speed the port supports. Reported in Mbps, stored in bits/s.
sub get_host_nic_link_capacity {
    my ($self, $nic) = @_;

    my $mbps = $nic->{linkCapacityInMbps};
    return undef unless defined $mbps;

    return $mbps * 1000 * 1000;
}

sub get_host_nic_mtu {
    my ($self, $nic) = @_;
    return $nic->{mtuInBytes};
}

sub get_host_nic_ip_addresses {
    my ($self, $nic) = @_;
    return $self->_join_address_values($nic->{ipv4Addresses});
}

# === Metadata methods ===

sub get_total_entities {
    my ($self, $response) = @_;
    return $response->{metadata}{totalAvailableResults};
}

sub get_start_index {
    my ($self, $response) = @_;
    my $page = $response->{metadata}{currentPage} // 0;
    my $limit = $response->{metadata}{limit} // 0;
    return $page * $limit;
}

sub get_end_index {
    my ($self, $response) = @_;
    my $page = $response->{metadata}{currentPage} // 0;
    my $limit = $response->{metadata}{limit} // 0;
    my $count = scalar(@{$response->{data} // []});
    return ($page * $limit) + $count - 1;
}

sub get_length {
    my ($self, $response) = @_;
    return scalar(@{$response->{data} // []});
}

# === Data extraction methods ===

sub get_entities {
    my ($self, $response) = @_;
    return $response->{data} // [];
}

# === Performance data methods ===

sub get_perf_responses_key {
    my ($self) = @_;
    return "statsResponses";
}

sub get_perf_start_time_key {
    my ($self) = @_;
    return "startTimeUsecs";
}

1;
