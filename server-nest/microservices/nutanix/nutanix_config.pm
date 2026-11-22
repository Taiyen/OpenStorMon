package nutanix_config;

# Configuration module for Nutanix Service
# Contains API version mappings and metrics dictionary

use strict;
use warnings;
use Exporter qw(import);

our @EXPORT_OK = qw(
    get_api_versions
    get_metrics_dictionary
    get_page_max
    get_entity_api_version
);

# API version configuration per deployment type
my %API_VERSIONS = (
    "central_v4" => {
        "cluster"      => "v4",
        "host"         => "v4",
        "host_nic"     => "v4",    # clustermgmt/v4.0/config/host-nics (no legacy equivalent)
        "vm"           => "v4",
        "disk"         => "v4",
        "container"    => "v4",
        "pool"         => "v4",    # derived from v4 cluster stats (no dedicated v4 pool endpoint)
        "vdisk"        => "v4",
        "volume_group" => "v4",
        "health"       => "v4",    # derived from v4 context data (hosts, clusters, alerts)
        "health_check" => "v4",    # alerts replace NCC health checks
        "events"       => "v4",    # monitoring/v4.0/serviceability/events
        "alerts"       => "v4",    # monitoring/v4.0/serviceability/alerts
        "snapshot"     => "v4"
    },
    "element_v4" => undef,         # alias for central_v4 (v4 API is identical on PE and PC)
    "central" => {
        "cluster"      => "v3",
        "host"         => "v3",
        "vm"           => "v3",
        "disk"         => "v2",
        "container"    => "v1",
        "pool"         => "v1",
        "vdisk"        => "v2",
        "health"       => "v1",
        "health_check" => "v2",
        "events"       => "v2",
        "alerts"       => "v2",
        "snapshot"     => "v3"
    },
    "element" => {
        "cluster"      => "v2",
        "host"         => "v2",
        "vm"           => "v1",
        "disk"         => "v2",
        "container"    => "v1",
        "pool"         => "v1",
        "vdisk"        => "v2",
        "health"       => "v1",
        "health_check" => "v2",
        "events"       => "v2",
        "alerts"       => "v2"
        # snapshot not available on PE without v3 API
    },
    "element_old" => {
        "cluster"      => "v1",
        "host"         => "v1",
        "vm"           => "v1",
        "disk"         => "v1",
        "container"    => "v1",
        "pool"         => "v1",
        "vdisk"        => "v1",
        "health"       => "v1",
        "health_check" => "v1",
        "events"       => "v1",
        "alerts"       => "v1"
    }
);

# Metrics transformation dictionary
my %METRICS_DICTIONARY = (
    "hypervisor_cpu_usage_ppm" => {
        "label"    => "cpu_utilization_percent",
        "division" => 10000
    },
    "hypervisor_memory_usage_ppm" => {
        "label"    => "memory_usage",
        "division" => 10000
    },
    "controller_read_io_bandwidth_kBps" => {
        "label"          => "read_io_bandwidth",
        "multiplication" => 1024
    },
    "read_io_bandwidth_kBps" => {
        "label"          => "read_io_bandwidth",
        "multiplication" => 1024
    },
    "controller_write_io_bandwidth_kBps" => {
        "label"          => "write_io_bandwidth",
        "multiplication" => 1024
    },
    "write_io_bandwidth_kBps" => {
        "label"          => "write_io_bandwidth",
        "multiplication" => 1024
    },
    "controller_io_bandwidth_kBps" => {
        "label"          => "total_io_bandwidth",
        "multiplication" => 1024
    },
    "controller_avg_write_io_latency_usecs" => {
        "label"    => "write_io_latency",
        "division" => 1000
    },
    "controller_avg_read_io_latency_usecs" => {
        "label"    => "read_io_latency",
        "division" => 1000
    },
    "controller_avg_io_latency_usecs" => {
        "label"    => "total_io_latency",
        "division" => 1000
    },
    "avg_io_latency_usecs" => {
        "label"    => "total_io_latency",
        "division" => 1000
    },
    "memory_usage_ppm" => {
        "label"    => "memory_usage_percent",
        "division" => 10000
    },
    "controller_num_read_io" => {
        "label" => "read_io"
    },
    "num_read_io" => {
        "label" => "read_io"
    },
    "controller_num_write_io" => {
        "label" => "write_io"
    },
    "num_write_io" => {
        "label" => "write_io"
    },
    "controller_num_io" => {
        "label" => "total_io"
    },
    "num_io" => {
        "label" => "total_io"
    },
    "hypervisor_num_transmitted_bytes" => {
        "label" => "transmitted"
    },
    "hypervisor_num_received_bytes" => {
        "label" => "received"
    },
    "memory_free_bytes" => {
        "label" => "memory_free"
    },
    "memory_usage_bytes" => {
        "label" => "memory_used"
    },
    "storage.usage_bytes" => {
        "label" => "capacity_used"
    },
    "storage.free_bytes" => {
        "label" => "capacity_free"
    },
    "storage.capacity_bytes" => {
        "label" => "capacity_total"
    },
    "storage.logical_usage_bytes" => {
        "label" => "capacity_used_logical"
    },
    "storage_tier.ssd.usage_bytes" => {
        "label" => "ssd_capacity_used"
    },
    "storage_tier.ssd.free_bytes" => {
        "label" => "ssd_capacity_free"
    },
    "storage_tier.ssd.capacity_bytes" => {
        "label" => "ssd_capacity_total"
    }
);

my $PAGE_MAX = 200;

sub get_api_versions {
    my ($type) = @_;
    return undef if !defined $type;

    # element_v4 is alias for central_v4 (v4 API is identical on PE and PC)
    $type = 'central_v4' if $type eq 'element_v4';

    return undef if !exists $API_VERSIONS{$type};
    my %versions = %{$API_VERSIONS{$type}};
    return \%versions;
}

sub get_metrics_dictionary {
    return \%METRICS_DICTIONARY;
}

sub get_page_max {
    return $PAGE_MAX;
}

sub get_entity_api_version {
    my ($deployment_type, $entity_type) = @_;
    return undef if !defined $deployment_type || !defined $entity_type;

    # element_v4 is alias for central_v4 (v4 API is identical on PE and PC)
    $deployment_type = 'central_v4' if $deployment_type eq 'element_v4';

    return undef if !exists $API_VERSIONS{$deployment_type};
    return undef if !exists $API_VERSIONS{$deployment_type}{$entity_type};
    return $API_VERSIONS{$deployment_type}{$entity_type};
}

1;
