package nutanix_v3_adapter;

# API v3 adapter for Nutanix Service
# Handles extraction of data from v3 API responses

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
    return "v3";
}

# === Cluster methods ===

sub get_cluster_uuid {
    my ($self, $cluster) = @_;
    return $cluster->{metadata}{uuid};
}

sub get_cluster_name {
    my ($self, $cluster) = @_;
    return $cluster->{status}{name};
}

sub get_cluster_usage_stats {
    my ($self, $cluster) = @_;
    # V3 clusters don't have inline usage stats, they need separate API call
    return {};
}

# v3 names the cluster role in service_list, the way v4 names it in clusterFunction:
# a Prism Element answers ['AOS'], a Prism Central ['PRISM_CENTRAL'].
sub is_prism_central_cluster {
    my ($self, $cluster) = @_;
    my $services = $cluster->{status}{resources}{config}{service_list} // [];
    for my $service (@{$services}) {
        if ($service eq 'PRISM_CENTRAL') {
            return 1;
        }
    }
    return 0;
}

# === Host methods ===

sub get_host_uuid {
    my ($self, $host) = @_;
    return $host->{metadata}{uuid};
}

sub get_host_name {
    my ($self, $host) = @_;
    return $host->{spec}{name};
}

sub get_host_cluster_uuid {
    my ($self, $host) = @_;
    return $host->{status}{cluster_reference}{uuid};
}

sub get_host_ip_address {
    my ($self, $host) = @_;
    return $host->{status}{resources}{hypervisor}{ip};
}

sub get_host_memory_capacity {
    my ($self, $host) = @_;
    # V3 returns memory in MiB, convert to bytes
    my $memory_mib = $host->{status}{resources}{memory_capacity_mib};
    if (defined $memory_mib) {
        return $memory_mib * 1024 * 1024;
    }
    return undef;
}

sub get_host_cpu_cores {
    my ($self, $host) = @_;
    return $host->{status}{resources}{num_cpu_cores};
}

sub get_host_cpu_sockets {
    my ($self, $host) = @_;
    return $host->{status}{resources}{num_cpu_sockets};
}

sub get_host_cpu_model {
    my ($self, $host) = @_;
    return $host->{status}{resources}{cpu_model};
}

sub get_host_hypervisor_version {
    my ($self, $host) = @_;
    return $host->{status}{resources}{hypervisor}{hypervisor_full_name};
}

sub get_host_usage_stats {
    my ($self, $host) = @_;
    # V3 hosts don't have inline usage stats
    return {};
}

sub get_host_serial_number {
    my ($self, $host) = @_;
    return $host->{spec}{status}{resources}{serial_number};
}

# === VM methods ===

sub get_vm_uuid {
    my ($self, $vm) = @_;
    return $vm->{metadata}{uuid};
}

sub get_vm_name {
    my ($self, $vm) = @_;
    return $vm->{status}{name};
}

sub get_vm_cluster_uuid {
    my ($self, $vm) = @_;
    return $vm->{spec}{cluster_reference}{uuid};
}

sub get_vm_host_uuid {
    my ($self, $vm) = @_;
    return $vm->{status}{resources}{host_reference}{uuid};
}

sub get_vm_memory {
    my ($self, $vm) = @_;
    # V3 returns memory in MiB, convert to bytes
    my $memory_mib = $vm->{spec}{resources}{memory_size_mib};
    if (defined $memory_mib) {
        return $memory_mib * 1024 * 1024;
    }
    return undef;
}

sub get_vm_cpu_count {
    my ($self, $vm) = @_;
    my $vcpus_per_socket = $vm->{spec}{resources}{num_vcpus_per_socket} // 1;
    my $sockets = $vm->{spec}{resources}{num_sockets} // 1;
    return $vcpus_per_socket * $sockets;
}

sub get_vm_os {
    my ($self, $vm) = @_;
    my $os_version = $vm->{status}{resources}{guest_tools}{nutanix_guest_tools}{guest_os_version};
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
    return $vm->{status}{resources}{hypervisor_type} // " ";
}

sub get_vm_ip_addresses {
    my ($self, $vm) = @_;
    my @ip_addresses = ();
    my $nic_list = $vm->{status}{resources}{nic_list};

    if (defined $nic_list && ref($nic_list) eq 'ARRAY') {
        my $nic_count = scalar(@{$nic_list});
        for my $nic_index (0 .. $nic_count - 1) {
            my $nic = $nic_list->[$nic_index];
            my $endpoint_list = $nic->{ip_endpoint_list};

            if (defined $endpoint_list && ref($endpoint_list) eq 'ARRAY') {
                my $endpoint_count = scalar(@{$endpoint_list});
                for my $endpoint_index (0 .. $endpoint_count - 1) {
                    my $endpoint = $endpoint_list->[$endpoint_index];
                    if (defined $endpoint->{ip}) {
                        push(@ip_addresses, $endpoint->{ip});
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
    my $nic_list = $vm->{status}{resources}{nic_list};

    if (defined $nic_list && ref($nic_list) eq 'ARRAY') {
        my $nic_count = scalar(@{$nic_list});
        for my $nic_index (0 .. $nic_count - 1) {
            my $nic = $nic_list->[$nic_index];
            if (defined $nic->{mac_address}) {
                push(@mac_addresses, $nic->{mac_address});
            }
        }
    }

    if (scalar(@mac_addresses) > 0) {
        my @sorted_macs = sort(@mac_addresses);
        return join(",", @sorted_macs);
    }

    return undef;
}

sub get_vm_power_state {
    my ($self, $vm) = @_;
    return $vm->{status}{resources}{power_state};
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
    return undef; # V3 doesn't expose storage pool UUID directly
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
    return $response->{metadata}{total_matches};
}

sub get_start_index {
    my ($self, $response) = @_;
    return $response->{metadata}{offset} // 0;
}

sub get_end_index {
    my ($self, $response) = @_;
    my $offset = $response->{metadata}{offset} // 0;
    my $length = $response->{metadata}{length} // 0;
    return $offset + $length - 1;
}

sub get_length {
    my ($self, $response) = @_;
    return $response->{metadata}{length} // 0;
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
