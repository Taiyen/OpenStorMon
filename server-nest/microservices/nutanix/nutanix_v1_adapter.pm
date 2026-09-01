package nutanix_v1_adapter;

# API v1 adapter for Nutanix Service
# Handles extraction of data from v1 API responses (camelCase naming)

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
    return "v1";
}

# === Cluster methods ===

sub get_cluster_uuid {
    my ($self, $cluster) = @_;
    return $cluster->{uuid};
}

sub get_cluster_name {
    my ($self, $cluster) = @_;
    return $cluster->{name};
}

sub get_cluster_usage_stats {
    my ($self, $cluster) = @_;
    return $cluster->{usageStats} // {};
}

# === Host methods ===

sub get_host_uuid {
    my ($self, $host) = @_;
    return $host->{uuid};
}

sub get_host_name {
    my ($self, $host) = @_;
    return $host->{name};
}

sub get_host_cluster_uuid {
    my ($self, $host) = @_;
    return $host->{clusterUuid};
}

sub get_host_ip_address {
    my ($self, $host) = @_;
    return $host->{hypervisorAddress};
}

sub get_host_memory_capacity {
    my ($self, $host) = @_;
    return $host->{memoryCapacityInBytes};
}

sub get_host_cpu_cores {
    my ($self, $host) = @_;
    return $host->{numCpuCores};
}

sub get_host_cpu_sockets {
    my ($self, $host) = @_;
    return $host->{numCpuSockets};
}

sub get_host_cpu_model {
    my ($self, $host) = @_;
    return $host->{cpuModel};
}

sub get_host_hypervisor_version {
    my ($self, $host) = @_;
    return $host->{hypervisorFullName};
}

sub get_host_usage_stats {
    my ($self, $host) = @_;
    return $host->{usageStats} // {};
}

# === VM methods ===

sub get_vm_uuid {
    my ($self, $vm) = @_;
    return $vm->{uuid};
}

sub get_vm_name {
    my ($self, $vm) = @_;
    return $vm->{vmName};
}

sub get_vm_cluster_uuid {
    my ($self, $vm) = @_;
    return $vm->{clusterUuid};
}

sub get_vm_host_uuid {
    my ($self, $vm) = @_;
    return $vm->{hostUuid};
}

sub get_vm_memory {
    my ($self, $vm) = @_;
    return $vm->{memoryCapacityInBytes};
}

sub get_vm_cpu_count {
    my ($self, $vm) = @_;
    return $vm->{numVCpus};
}

sub get_vm_os {
    my ($self, $vm) = @_;
    my $os_version = $vm->{guestOperatingSystem};
    if (defined $os_version) {
        my @os_parts = split(/:/, $os_version);
        my $os = $os_parts[2];
        return undef if !defined $os || $os =~ /^\s*$/;
        return $os;
    }
    return undef;
}

sub get_vm_hypervisor {
    my ($self, $vm) = @_;
    return $vm->{hypervisorType} // " ";
}

sub get_vm_ip_addresses {
    my ($self, $vm) = @_;
    my $ip_addresses = $vm->{ipAddresses};
    if (defined $ip_addresses && ref($ip_addresses) eq 'ARRAY') {
        my @sorted_ips = sort(@{$ip_addresses});
        return join(",", @sorted_ips);
    }
    return "";
}

sub get_vm_mac_addresses {
    my ($self, $vm) = @_;
    # MAC address is not available in API version 1
    return undef;
}

sub get_vm_power_state {
    my ($self, $vm) = @_;
    return $vm->{powerState};
}

# === Disk methods ===

sub get_disk_uuid {
    my ($self, $disk) = @_;
    return $disk->{diskUuid};
}

sub get_disk_label {
    my ($self, $disk) = @_;
    return $disk->{nodeName} . " - " . $disk->{location};
}

sub get_disk_type {
    my ($self, $disk) = @_;
    return $disk->{storageTierName};
}

sub get_disk_node_uuid {
    my ($self, $disk) = @_;
    return $disk->{nodeUuid};
}

sub get_disk_cluster_uuid {
    my ($self, $disk) = @_;
    return $disk->{clusterUuid};
}

sub get_disk_usage_stats {
    my ($self, $disk) = @_;
    return $disk->{usageStats} // {};
}

# === Storage Pool methods ===

sub get_pool_uuid {
    my ($self, $pool) = @_;
    return $pool->{storagePoolUuid};
}

sub get_pool_name {
    my ($self, $pool) = @_;
    return $pool->{name};
}

sub get_pool_cluster_uuid {
    my ($self, $pool) = @_;
    return $pool->{clusterUuid};
}

sub get_pool_capacity {
    my ($self, $pool) = @_;
    return $pool->{capacity};
}

sub get_pool_usage_stats {
    my ($self, $pool) = @_;
    return $pool->{usageStats} // {};
}

# === Container methods ===

sub get_container_uuid {
    my ($self, $container) = @_;
    return $container->{containerUuid};
}

sub get_container_name {
    my ($self, $container) = @_;
    return $container->{name};
}

sub get_container_cluster_uuid {
    my ($self, $container) = @_;
    return $container->{clusterUuid};
}

sub get_container_pool_uuid {
    my ($self, $container) = @_;
    return $container->{storagePoolUuid};
}

sub get_container_compression_enabled {
    my ($self, $container) = @_;
    return $container->{compressionEnabled};
}

sub get_container_is_nutanix_managed {
    my ($self, $container) = @_;
    return $container->{isNutanixManaged} // 'false';
}

sub get_container_usage_stats {
    my ($self, $container) = @_;
    return $container->{usageStats} // {};
}

# === VDisk methods ===

sub get_vdisk_uuid {
    my ($self, $vdisk) = @_;
    return $vdisk->{uuid};
}

sub get_vdisk_label {
    my ($self, $vdisk) = @_;
    return $vdisk->{attachedVMName} . " - " . $vdisk->{diskAddress};
}

sub get_vdisk_attached_vm_uuid {
    my ($self, $vdisk) = @_;
    return $vdisk->{attachedVmUuid};
}

sub get_vdisk_attached_vm_name {
    my ($self, $vdisk) = @_;
    return $vdisk->{attachedVMName};
}

sub get_vdisk_cluster_uuid {
    my ($self, $vdisk) = @_;
    return $vdisk->{clusterUuid};
}

sub get_vdisk_container_uuid {
    my ($self, $vdisk) = @_;
    return $vdisk->{containerUuid};
}

sub get_vdisk_capacity {
    my ($self, $vdisk) = @_;
    return $vdisk->{diskCapacityInBytes};
}

sub get_vdisk_volume_group_id {
    my ($self, $vdisk) = @_;
    return $vdisk->{attachedVolumeGroupId};
}

# === Metadata methods ===

sub get_total_entities {
    my ($self, $response) = @_;
    return $response->{metadata}{totalEntities};
}

sub get_start_index {
    my ($self, $response) = @_;
    return $response->{metadata}{startIndex};
}

sub get_end_index {
    my ($self, $response) = @_;
    return $response->{metadata}{endIndex};
}

# === Performance data methods ===

sub get_perf_responses_key {
    my ($self) = @_;
    return "statsSpecificResponses";
}

sub get_perf_start_time_key {
    my ($self) = @_;
    return "startTimeInUsecs";
}

1;
