package nutanix_base_adapter;

# Base adapter interface for Nutanix API versions

use strict;
use warnings;

sub new {
    my ($class) = @_;
    my $self = {};
    bless $self, $class;
    return $self;
}

sub get_version { die "get_version must be implemented by subclass"; }
sub get_cluster_uuid { die "get_cluster_uuid must be implemented by subclass"; }
sub get_cluster_name { die "get_cluster_name must be implemented by subclass"; }
sub get_cluster_usage_stats { die "get_cluster_usage_stats must be implemented by subclass"; }
sub is_prism_central_cluster { return 0; }  # Default: not a PC cluster
sub get_host_uuid { die "get_host_uuid must be implemented by subclass"; }
sub get_host_name { die "get_host_name must be implemented by subclass"; }
sub get_host_cluster_uuid { die "get_host_cluster_uuid must be implemented by subclass"; }
sub get_host_ip_address { die "get_host_ip_address must be implemented by subclass"; }
sub get_host_memory_capacity { die "get_host_memory_capacity must be implemented by subclass"; }
sub get_host_cpu_cores { die "get_host_cpu_cores must be implemented by subclass"; }
sub get_host_cpu_sockets { die "get_host_cpu_sockets must be implemented by subclass"; }
sub get_host_cpu_model { die "get_host_cpu_model must be implemented by subclass"; }
sub get_host_hypervisor_version { die "get_host_hypervisor_version must be implemented by subclass"; }
sub get_host_usage_stats { die "get_host_usage_stats must be implemented by subclass"; }
sub get_vm_uuid { die "get_vm_uuid must be implemented by subclass"; }
sub get_vm_name { die "get_vm_name must be implemented by subclass"; }
sub get_vm_cluster_uuid { die "get_vm_cluster_uuid must be implemented by subclass"; }
sub get_vm_host_uuid { die "get_vm_host_uuid must be implemented by subclass"; }
sub get_vm_memory { die "get_vm_memory must be implemented by subclass"; }
sub get_vm_cpu_count { die "get_vm_cpu_count must be implemented by subclass"; }
sub get_vm_os { die "get_vm_os must be implemented by subclass"; }
sub get_vm_hypervisor { die "get_vm_hypervisor must be implemented by subclass"; }
sub get_vm_ip_addresses { die "get_vm_ip_addresses must be implemented by subclass"; }
sub get_vm_mac_addresses { die "get_vm_mac_addresses must be implemented by subclass"; }
sub get_vm_power_state { die "get_vm_power_state must be implemented by subclass"; }
sub get_disk_uuid { die "get_disk_uuid must be implemented by subclass"; }
sub get_disk_label { die "get_disk_label must be implemented by subclass"; }
sub get_disk_type { die "get_disk_type must be implemented by subclass"; }
sub get_disk_node_uuid { die "get_disk_node_uuid must be implemented by subclass"; }
sub get_disk_cluster_uuid { die "get_disk_cluster_uuid must be implemented by subclass"; }
sub get_disk_usage_stats { die "get_disk_usage_stats must be implemented by subclass"; }
sub get_container_uuid { die "get_container_uuid must be implemented by subclass"; }
sub get_container_name { die "get_container_name must be implemented by subclass"; }
sub get_container_cluster_uuid { die "get_container_cluster_uuid must be implemented by subclass"; }
sub get_container_pool_uuid { die "get_container_pool_uuid must be implemented by subclass"; }
sub get_container_compression_enabled { die "get_container_compression_enabled must be implemented by subclass"; }
sub get_container_is_nutanix_managed { die "get_container_is_nutanix_managed must be implemented by subclass"; }
sub get_container_usage_stats { die "get_container_usage_stats must be implemented by subclass"; }
sub get_vdisk_uuid { die "get_vdisk_uuid must be implemented by subclass"; }
sub get_vdisk_label { die "get_vdisk_label must be implemented by subclass"; }
sub get_vdisk_attached_vm_uuid { die "get_vdisk_attached_vm_uuid must be implemented by subclass"; }
sub get_vdisk_attached_vm_name { die "get_vdisk_attached_vm_name must be implemented by subclass"; }
sub get_vdisk_cluster_uuid { die "get_vdisk_cluster_uuid must be implemented by subclass"; }
sub get_vdisk_container_uuid { die "get_vdisk_container_uuid must be implemented by subclass"; }
sub get_vdisk_capacity { die "get_vdisk_capacity must be implemented by subclass"; }
sub get_pool_uuid { die "get_pool_uuid must be implemented by subclass"; }
sub get_pool_name { die "get_pool_name must be implemented by subclass"; }
sub get_pool_cluster_uuid { die "get_pool_cluster_uuid must be implemented by subclass"; }
sub get_pool_capacity { die "get_pool_capacity must be implemented by subclass"; }
sub get_pool_usage_stats { die "get_pool_usage_stats must be implemented by subclass"; }
sub get_total_entities { die "get_total_entities must be implemented by subclass"; }
sub get_start_index { die "get_start_index must be implemented by subclass"; }
sub get_end_index { die "get_end_index must be implemented by subclass"; }
sub get_perf_responses_key { die "get_perf_responses_key must be implemented by subclass"; }
sub get_perf_start_time_key { die "get_perf_start_time_key must be implemented by subclass"; }

sub get_entities {
    my ($self, $response) = @_;
    return [] if !defined $response || !exists $response->{entities};
    return $response->{entities};
}

1;
