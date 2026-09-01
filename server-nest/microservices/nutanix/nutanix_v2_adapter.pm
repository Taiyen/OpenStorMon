package nutanix_v2_adapter;

# API v2 adapter for Nutanix Service
# Handles extraction of data from v2 API responses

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
    return "v2";
}

# === Cluster methods ===

sub get_cluster_uuid {
    my ($self, $cluster) = @_;
    # V2 API uses cluster_uuid for clusters
    return $cluster->{cluster_uuid} // $cluster->{uuid};
}

sub get_cluster_name {
    my ($self, $cluster) = @_;
    return $cluster->{name};
}

sub get_cluster_usage_stats {
    my ($self, $cluster) = @_;
    return $cluster->{usage_stats} // {};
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
    return $host->{cluster_uuid};
}

sub get_host_ip_address {
    my ($self, $host) = @_;
    return $host->{hypervisor_address};
}

sub get_host_memory_capacity {
    my ($self, $host) = @_;
    return $host->{memory_capacity_in_bytes};
}

sub get_host_cpu_cores {
    my ($self, $host) = @_;
    return $host->{num_cpu_cores};
}

sub get_host_cpu_sockets {
    my ($self, $host) = @_;
    return $host->{num_cpu_sockets};
}

sub get_host_cpu_model {
    my ($self, $host) = @_;
    return $host->{cpu_model};
}

sub get_host_hypervisor_version {
    my ($self, $host) = @_;
    return $host->{hypervisor_full_name};
}

sub get_host_usage_stats {
    my ($self, $host) = @_;
    return $host->{usage_stats} // {};
}

# === VM methods ===

sub get_vm_uuid {
    my ($self, $vm) = @_;
    return $vm->{uuid};
}

sub get_vm_name {
    my ($self, $vm) = @_;
    return $vm->{name};
}

sub get_vm_cluster_uuid {
    my ($self, $vm) = @_;
    # V2 VMs don't have direct cluster reference, need to get from host
    return undef;
}

sub get_vm_host_uuid {
    my ($self, $vm) = @_;
    return $vm->{host_uuid};
}

sub get_vm_memory {
    my ($self, $vm) = @_;
    # V2 returns memory in MB, convert to bytes
    my $memory_mb = $vm->{memory_mb};
    if (defined $memory_mb) {
        return $memory_mb * 1024 * 1024;
    }
    return undef;
}

sub get_vm_cpu_count {
    my ($self, $vm) = @_;
    return $vm->{num_vcpus};
}

sub get_vm_os {
    my ($self, $vm) = @_;
    return undef;
}

sub get_vm_hypervisor {
    my ($self, $vm) = @_;
    return " ";
}

sub get_vm_ip_addresses {
    my ($self, $vm) = @_;
    return "";
}

sub get_vm_mac_addresses {
    my ($self, $vm) = @_;
    return undef;
}

sub get_vm_power_state {
    my ($self, $vm) = @_;
    return $vm->{power_state};
}

# === Disk methods ===

sub get_disk_uuid {
    my ($self, $disk) = @_;
    return $disk->{disk_uuid};
}

sub get_disk_label {
    my ($self, $disk) = @_;
    return $disk->{node_name} . " - " . $disk->{location};
}

sub get_disk_type {
    my ($self, $disk) = @_;
    return $disk->{storage_tier_name};
}

sub get_disk_node_uuid {
    my ($self, $disk) = @_;
    return $disk->{node_uuid};
}

sub get_disk_cluster_uuid {
    my ($self, $disk) = @_;
    return $disk->{cluster_uuid};
}

sub get_disk_usage_stats {
    my ($self, $disk) = @_;
    return $disk->{usage_stats} // {};
}

# === Container methods ===

sub get_container_uuid {
    my ($self, $container) = @_;
    return $container->{storage_container_uuid};
}

sub get_container_name {
    my ($self, $container) = @_;
    return $container->{name};
}

sub get_container_cluster_uuid {
    my ($self, $container) = @_;
    return $container->{cluster_uuid};
}

sub get_container_pool_uuid {
    my ($self, $container) = @_;
    return undef;
}

sub get_container_compression_enabled {
    my ($self, $container) = @_;
    return $container->{compression_enabled};
}

sub get_container_is_nutanix_managed {
    my ($self, $container) = @_;
    return $container->{is_nutanix_managed} // 'false';
}

sub get_container_usage_stats {
    my ($self, $container) = @_;
    return $container->{usage_stats} // {};
}

# === VDisk methods ===

sub get_vdisk_uuid {
    my ($self, $vdisk) = @_;
    return $vdisk->{uuid};
}

sub get_vdisk_label {
    my ($self, $vdisk) = @_;
    return $vdisk->{attached_vmname} . " - " . $vdisk->{disk_address};
}

sub get_vdisk_attached_vm_uuid {
    my ($self, $vdisk) = @_;
    return $vdisk->{attached_vm_uuid};
}

sub get_vdisk_attached_vm_name {
    my ($self, $vdisk) = @_;
    return $vdisk->{attached_vmname};
}

sub get_vdisk_cluster_uuid {
    my ($self, $vdisk) = @_;
    return $vdisk->{cluster_uuid};
}

sub get_vdisk_container_uuid {
    my ($self, $vdisk) = @_;
    return $vdisk->{storage_container_uuid};
}

sub get_vdisk_capacity {
    my ($self, $vdisk) = @_;
    return $vdisk->{disk_capacity_in_bytes};
}

sub get_vdisk_volume_group_id {
    my ($self, $vdisk) = @_;
    return $vdisk->{attached_volume_group_id};
}

# === Metadata methods ===

sub get_total_entities {
    my ($self, $response) = @_;
    return $response->{metadata}{total_entities};
}

sub get_start_index {
    my ($self, $response) = @_;
    return $response->{metadata}{start_index};
}

sub get_end_index {
    my ($self, $response) = @_;
    return $response->{metadata}{end_index};
}

# === Performance data methods ===

sub get_perf_responses_key {
    my ($self) = @_;
    return "stats_specific_responses";
}

sub get_perf_start_time_key {
    my ($self) = @_;
    return "start_time_in_usecs";
}

1;
