package OldNutanixProcessor;

# Extraction of old monolithic api2json() logic from nutanix_old/nutanix-service.pl
# into a testable module that accepts MockXormon and MockNutanix.
#
# This module reproduces the EXACT behavior of the old code so that we can
# compare its outputs against the new modular implementation.

use strict;
use warnings;
use POSIX qw(ceil);
use JSON;
use Xormon qw(VrDump);

# API version per deployment type (copied verbatim from old code lines 37-77)
my %api = (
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
        "alerts"       => "v2"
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

# Metrics dictionary (copied verbatim from old code lines 79-179)
my %dictionary = (
    "hypervisor_cpu_usage_ppm" => { "label" => "cpu_utilization_percent", "division" => 10000 },
    "hypervisor_memory_usage_ppm" => { "label" => "memory_usage", "division" => 10000 },
    "controller_read_io_bandwidth_kBps" => { "label" => "read_io_bandwidth", "multiplication" => 1024 },
    "read_io_bandwidth_kBps" => { "label" => "read_io_bandwidth", "multiplication" => 1024 },
    "controller_write_io_bandwidth_kBps" => { "label" => "write_io_bandwidth", "multiplication" => 1024 },
    "write_io_bandwidth_kBps" => { "label" => "write_io_bandwidth", "multiplication" => 1024 },
    "controller_io_bandwidth_kBps" => { "label" => "total_io_bandwidth", "multiplication" => 1024 },
    "controller_avg_write_io_latency_usecs" => { "label" => "write_io_latency", "division" => 1000 },
    "controller_avg_read_io_latency_usecs" => { "label" => "read_io_latency", "division" => 1000 },
    "controller_avg_io_latency_usecs" => { "label" => "total_io_latency", "division" => 1000 },
    "avg_io_latency_usecs" => { "label" => "total_io_latency", "division" => 1000 },
    "memory_usage_ppm" => { "label" => "memory_usage", "division" => 10000 },
    "controller_num_read_io" => { "label" => "read_io" },
    "num_read_io" => { "label" => "read_io" },
    "controller_num_write_io" => { "label" => "write_io" },
    "num_write_io" => { "label" => "write_io" },
    "controller_num_io" => { "label" => "total_io" },
    "num_io" => { "label" => "total_io" },
    "hypervisor_num_transmitted_bytes" => { "label" => "transmitted" },
    "hypervisor_num_received_bytes" => { "label" => "received" },
    "memory_free_bytes" => { "label" => "memory_free" },
    "memory_usage_bytes" => { "label" => "memory_used" },
    "storage.usage_bytes" => { "label" => "capacity_used" },
    "storage.free_bytes" => { "label" => "capacity_free" },
    "storage.capacity_bytes" => { "label" => "capacity_total" },
    "storage.logical_usage_bytes" => { "label" => "capacity_used_logical" },
    "storage_tier.ssd.usage_bytes" => { "label" => "ssd_capacity_used" },
    "storage_tier.ssd.free_bytes" => { "label" => "ssd_capacity_free" },
    "storage_tier.ssd.capacity_bytes" => { "label" => "ssd_capacity_total" },
);

my $page_max = 200;

sub new {
    my ($class, $mock_xormon, $mock_nutanix, $data, $timestamps) = @_;

    die "OldNutanixProcessor: deployment type '$data->{type}' not supported by old code"
        unless exists $api{$data->{type}};

    my $self = {
        xormon     => $mock_xormon,
        nutanix    => $mock_nutanix,
        data       => $data,
        timestamps => $timestamps,
    };

    bless $self, $class;
    return $self;
}

# Reproduces genHostVmId from old code (line 2462-2467)
sub genHostVmId {
    my ($vmId, $hostId) = @_;
    return Xormon::create_hash_key_long("$hostId-$vmId");
}

# Reproduces updateServiceData from old code (line 2469-2478)
sub updateServiceData {
    my ($xormon, $key, $value, $force) = @_;
    $force //= 0;
    my $service_data = $xormon->getData();
    if (!defined $service_data->{$key} || $service_data->{$key} < $value || $force) {
        $service_data->{$key} = $value;
        $xormon->saveData($service_data);
    }
}

# Process v2 perf response format (stats_specific_responses)
sub _process_perf_v2 {
    my ($perf_data, $perf_hash, $subsystem, $uuid, $interval_val, $dictionary_ref, $rate_metrics, $extra_per_value_cb) = @_;

    for my $response (@{$perf_data->{"stats_specific_responses"} // []}) {
        my $metric = $response->{metric};
        my $tmpTime = ceil($response->{start_time_in_usecs} / 1000000);

        for my $value (@{$response->{values} // []}) {
            $value = 0 if $value < 0;

            if ($extra_per_value_cb) {
                $extra_per_value_cb->($metric, $value, $tmpTime, $uuid);
            }

            if (defined $dictionary_ref->{$metric}) {
                my $label = $dictionary_ref->{$metric}{label};
                if (defined $dictionary_ref->{$metric}{division}) {
                    $perf_hash->{'nutanix'}{$subsystem}{$uuid}{$tmpTime}{$label} = $value / $dictionary_ref->{$metric}{division};
                } elsif (defined $dictionary_ref->{$metric}{multiplication}) {
                    $perf_hash->{'nutanix'}{$subsystem}{$uuid}{$tmpTime}{$label} = $value * $dictionary_ref->{$metric}{multiplication};
                } else {
                    $perf_hash->{'nutanix'}{$subsystem}{$uuid}{$tmpTime}{$label} = $value;
                }

                # Apply rate division for specified metrics
                if ($rate_metrics && exists $rate_metrics->{$metric}) {
                    $perf_hash->{'nutanix'}{$subsystem}{$uuid}{$tmpTime}{$label} =
                        $perf_hash->{'nutanix'}{$subsystem}{$uuid}{$tmpTime}{$label} / $interval_val;
                }
            } else {
                if ($rate_metrics && exists $rate_metrics->{$metric}) {
                    $perf_hash->{'nutanix'}{$subsystem}{$uuid}{$tmpTime}{$metric} = $value / $interval_val;
                } else {
                    $perf_hash->{'nutanix'}{$subsystem}{$uuid}{$tmpTime}{$metric} = $value;
                }
            }

            $tmpTime += $interval_val;
        }
    }
}

# Process v1 perf response format (statsSpecificResponses)
sub _process_perf_v1 {
    my ($perf_data, $perf_hash, $subsystem, $uuid, $interval_val, $dictionary_ref, $rate_metrics, $extra_per_value_cb) = @_;

    for my $response (@{$perf_data->{"statsSpecificResponses"} // []}) {
        my $metric = $response->{metric};
        my $tmpTime = ceil($response->{startTimeInUsecs} / 1000000);

        for my $value (@{$response->{values} // []}) {
            $value = 0 if $value < 0;

            if ($extra_per_value_cb) {
                $extra_per_value_cb->($metric, $value, $tmpTime, $uuid);
            }

            if (defined $dictionary_ref->{$metric}) {
                my $label = $dictionary_ref->{$metric}{label};
                if (defined $dictionary_ref->{$metric}{division}) {
                    $perf_hash->{'nutanix'}{$subsystem}{$uuid}{$tmpTime}{$label} = $value / $dictionary_ref->{$metric}{division};
                } elsif (defined $dictionary_ref->{$metric}{multiplication}) {
                    $perf_hash->{'nutanix'}{$subsystem}{$uuid}{$tmpTime}{$label} = $value * $dictionary_ref->{$metric}{multiplication};
                } else {
                    $perf_hash->{'nutanix'}{$subsystem}{$uuid}{$tmpTime}{$label} = $value;
                }

                if ($rate_metrics && exists $rate_metrics->{$metric}) {
                    $perf_hash->{'nutanix'}{$subsystem}{$uuid}{$tmpTime}{$label} =
                        $perf_hash->{'nutanix'}{$subsystem}{$uuid}{$tmpTime}{$label} / $interval_val;
                }
            } else {
                if ($rate_metrics && exists $rate_metrics->{$metric}) {
                    $perf_hash->{'nutanix'}{$subsystem}{$uuid}{$tmpTime}{$metric} = $value / $interval_val;
                } else {
                    $perf_hash->{'nutanix'}{$subsystem}{$uuid}{$tmpTime}{$metric} = $value;
                }
            }

            $tmpTime += $interval_val;
        }
    }
}

# Main processing function — reproduces old api2json() logic
sub process {
    my ($self) = @_;

    my $xormon  = $self->{xormon};
    my $nutanix = $self->{nutanix};
    my $data    = $self->{data};
    my $ts      = $self->{timestamps};

    my $timestamp_start                 = $ts->{timestamp_start};
    my $timestamp_end                   = $ts->{timestamp_end};
    my $timestamp_start_cluster_node    = $ts->{timestamp_start_cluster_node} // $timestamp_start;
    my $timestamp_start_vm              = $ts->{timestamp_start_vm} // $timestamp_start;
    my $timestamp_start_disk_container_pool = $ts->{timestamp_start_disk_container_pool} // $timestamp_start;
    my $timestamp_start_vdisk           = $ts->{timestamp_start_vdisk} // $timestamp_start;

    my @architecture;
    my %conf;
    my %perf;
    my %tmp;
    my $firstClusterId;
    my @cluster_uuids;
    my %savedIds;
    my %vmHost;

    # ===== CLUSTERS =====
    my $clusters = $nutanix->getClusters($api{$data->{type}}{cluster});

    if ($api{$data->{type}}{cluster} eq "v3") {
        for (@{$clusters->{entities} // []}) {
            my $cluster = $_;
            $firstClusterId = $cluster->{metadata}{uuid};
            push(@cluster_uuids, $cluster->{metadata}{uuid});

            my %cluster_arch = (
                "item_id"    => $cluster->{metadata}{uuid},
                "label"      => $cluster->{status}{name},
                "hw_type"    => "nutanix",
                "subsystem"  => "cluster",
                "parents"    => [],
                "hostcfg_id" => $data->{hostcfg_id}
            );
            push(@architecture, \%cluster_arch);
            $savedIds{$cluster->{metadata}{uuid}} = 1;

            # Cluster perf - v3 uses v2 for stats
            for my $metrics_group (
                "storage.usage_bytes,storage.free_bytes,storage.capacity_bytes",
                "storage_tier.ssd.usage_bytes,storage_tier.ssd.free_bytes,storage_tier.ssd.capacity_bytes",
            ) {
                my $clusterPerf = $nutanix->getClusterPerf($cluster->{metadata}{uuid}, $metrics_group, $timestamp_start, $timestamp_end, $data->{interval}, "v2");

                for (@{$clusterPerf->{"stats_specific_responses"} // []}) {
                    my $clusterMetrics = $_;
                    my $tmpTime = ceil($clusterMetrics->{start_time_in_usecs} / 1000000);
                    for (@{$clusterMetrics->{values} // []}) {
                        my $value = $_;
                        $value = 0 if $value < 0;
                        if (defined $dictionary{$clusterMetrics->{metric}}) {
                            my $label = $dictionary{$clusterMetrics->{metric}}{label};
                            if (defined $dictionary{$clusterMetrics->{metric}}{division}) {
                                $perf{nutanix}{cluster}{$cluster->{metadata}{uuid}}{$tmpTime}{$label} = $value / $dictionary{$clusterMetrics->{metric}}{division};
                            } elsif (defined $dictionary{$clusterMetrics->{metric}}{multiplication}) {
                                $perf{nutanix}{cluster}{$cluster->{metadata}{uuid}}{$tmpTime}{$label} = $value * $dictionary{$clusterMetrics->{metric}}{multiplication};
                            } else {
                                $perf{nutanix}{cluster}{$cluster->{metadata}{uuid}}{$tmpTime}{$label} = $value;
                            }
                            if (!defined $conf{$cluster->{metadata}{uuid}}{$label}) {
                                $conf{$cluster->{metadata}{uuid}}{$label} = $perf{nutanix}{cluster}{$cluster->{metadata}{uuid}}{$tmpTime}{$label};
                            }
                        } else {
                            $perf{nutanix}{cluster}{$cluster->{metadata}{uuid}}{$tmpTime}{$clusterMetrics->{metric}} = $value;
                        }
                        $tmpTime += $data->{interval};
                    }
                }
            }
        }
    } elsif ($api{$data->{type}}{cluster} eq "v2") {
        for (@{$clusters->{entities} // []}) {
            my $cluster = $_;
            $firstClusterId = $cluster->{uuid};
            push(@cluster_uuids, $cluster->{uuid});

            my %cluster_arch = (
                "item_id"    => $cluster->{uuid},
                "label"      => $cluster->{name},
                "hw_type"    => "nutanix",
                "subsystem"  => "cluster",
                "parents"    => [],
                "hostcfg_id" => $data->{hostcfg_id}
            );
            push(@architecture, \%cluster_arch);
            $savedIds{$cluster->{uuid}} = 1;

            $conf{$cluster->{uuid}}{capacity_used}      = $cluster->{usage_stats}{"storage.usage_bytes"};
            $conf{$cluster->{uuid}}{capacity_free}       = $cluster->{usage_stats}{"storage.free_bytes"};
            $conf{$cluster->{uuid}}{capacity_total}      = $cluster->{usage_stats}{"storage.capacity_bytes"};
            $conf{$cluster->{uuid}}{ssd_capacity_used}   = $cluster->{usage_stats}{"storage_tier.ssd.usage_bytes"};
            $conf{$cluster->{uuid}}{ssd_capacity_free}   = $cluster->{usage_stats}{"storage_tier.ssd.free_bytes"};
            $conf{$cluster->{uuid}}{ssd_capacity_total}  = $cluster->{usage_stats}{"storage_tier.ssd.capacity_bytes"};

            for my $metrics_group (
                "storage.usage_bytes,storage.free_bytes,storage.capacity_bytes",
                "storage_tier.ssd.usage_bytes,storage_tier.ssd.free_bytes,storage_tier.ssd.capacity_bytes",
            ) {
                my $clusterPerf = $nutanix->getClusterPerf($cluster->{uuid}, $metrics_group, $timestamp_start, $timestamp_end, $data->{interval}, $api{$data->{type}}{cluster});

                for (@{$clusterPerf->{"stats_specific_responses"} // []}) {
                    my $clusterMetrics = $_;
                    my $tmpTime = ceil($clusterMetrics->{start_time_in_usecs} / 1000000);
                    for (@{$clusterMetrics->{values} // []}) {
                        my $value = $_;
                        $value = 0 if $value < 0;
                        if (defined $dictionary{$clusterMetrics->{metric}}) {
                            my $label = $dictionary{$clusterMetrics->{metric}}{label};
                            if (defined $dictionary{$clusterMetrics->{metric}}{division}) {
                                $perf{nutanix}{cluster}{$cluster->{uuid}}{$tmpTime}{$label} = $value / $dictionary{$clusterMetrics->{metric}}{division};
                            } elsif (defined $dictionary{$clusterMetrics->{metric}}{multiplication}) {
                                $perf{nutanix}{cluster}{$cluster->{uuid}}{$tmpTime}{$label} = $value * $dictionary{$clusterMetrics->{metric}}{multiplication};
                            } else {
                                $perf{nutanix}{cluster}{$cluster->{uuid}}{$tmpTime}{$label} = $value;
                            }
                        } else {
                            $perf{nutanix}{cluster}{$cluster->{uuid}}{$tmpTime}{$clusterMetrics->{metric}} = $value;
                        }
                        $tmpTime += $data->{interval};
                    }
                }
            }
        }
    } elsif ($api{$data->{type}}{cluster} eq "v1") {
        for (@{$clusters->{entities} // []}) {
            my $cluster = $_;
            $firstClusterId = $cluster->{uuid};
            push(@cluster_uuids, $cluster->{uuid});

            my %cluster_arch = (
                "item_id"    => $cluster->{uuid},
                "label"      => $cluster->{name},
                "hw_type"    => "nutanix",
                "subsystem"  => "cluster",
                "parents"    => [],
                "hostcfg_id" => $data->{hostcfg_id}
            );
            push(@architecture, \%cluster_arch);
            $savedIds{$cluster->{uuid}} = 1;

            $conf{$cluster->{uuid}}{capacity_used}      = $cluster->{usageStats}{"storage.usage_bytes"};
            $conf{$cluster->{uuid}}{capacity_free}       = $cluster->{usageStats}{"storage.free_bytes"};
            $conf{$cluster->{uuid}}{capacity_total}      = $cluster->{usageStats}{"storage.capacity_bytes"};
            $conf{$cluster->{uuid}}{ssd_capacity_used}   = $cluster->{usageStats}{"storage_tier.ssd.usage_bytes"};
            $conf{$cluster->{uuid}}{ssd_capacity_free}   = $cluster->{usageStats}{"storage_tier.ssd.free_bytes"};
            $conf{$cluster->{uuid}}{ssd_capacity_total}  = $cluster->{usageStats}{"storage_tier.ssd.capacity_bytes"};

            for my $metrics_group (
                "storage.usage_bytes,storage.free_bytes,storage.capacity_bytes",
                "storage_tier.ssd.usage_bytes,storage_tier.ssd.free_bytes,storage_tier.ssd.capacity_bytes",
            ) {
                my $clusterPerf = $nutanix->getClusterPerf($cluster->{uuid}, $metrics_group, $timestamp_start, $timestamp_end, $data->{interval}, $api{$data->{type}}{cluster});

                for (@{$clusterPerf->{"statsSpecificResponses"} // []}) {
                    my $clusterMetrics = $_;
                    my $tmpTime = ceil($clusterMetrics->{startTimeInUsecs} / 1000000);
                    for (@{$clusterMetrics->{values} // []}) {
                        my $value = $_;
                        $value = 0 if $value < 0;
                        if (defined $dictionary{$clusterMetrics->{metric}}) {
                            my $label = $dictionary{$clusterMetrics->{metric}}{label};
                            if (defined $dictionary{$clusterMetrics->{metric}}{division}) {
                                $perf{nutanix}{cluster}{$cluster->{uuid}}{$tmpTime}{$label} = $value / $dictionary{$clusterMetrics->{metric}}{division};
                            } elsif (defined $dictionary{$clusterMetrics->{metric}}{multiplication}) {
                                $perf{nutanix}{cluster}{$cluster->{uuid}}{$tmpTime}{$label} = $value * $dictionary{$clusterMetrics->{metric}}{multiplication};
                            } else {
                                $perf{nutanix}{cluster}{$cluster->{uuid}}{$tmpTime}{$label} = $value;
                            }
                        } else {
                            $perf{nutanix}{cluster}{$cluster->{uuid}}{$tmpTime}{$clusterMetrics->{metric}} = $value;
                        }
                        $tmpTime += $data->{interval};
                    }
                }
            }
        }
    }

    # ===== HOSTS =====
    my $actualDataCheck = 0;
    my $nodes = $nutanix->getNodes($api{$data->{type}}{host});

    if ($api{$data->{type}}{host} eq "v3") {
        for (@{$nodes->{entities} // []}) {
            my $host = $_;
            next unless defined $host->{status}{cluster_reference}{uuid};

            my $uuid = $host->{metadata}{uuid};
            $conf{$uuid}{name}           = $host->{spec}{name};
            $conf{$uuid}{ip_address}     = $host->{spec}{resources}{controller_vm}{ip};
            $conf{$uuid}{memory}         = $host->{status}{resources}{memory_capacity_mib} * (1024 * 1024);
            $conf{$uuid}{cpu_count}      = $host->{status}{resources}{num_cpu_cores};
            $conf{$uuid}{socket_count}   = $host->{status}{resources}{num_cpu_sockets};
            $conf{$uuid}{cpu_model}      = $host->{status}{resources}{cpu_model};
            $conf{$uuid}{version}        = $host->{status}{resources}{hypervisor}{hypervisor_full_name};
            $conf{$uuid}{parent_cluster} = $host->{status}{cluster_reference}{uuid};

            $tmp{host_cluster}{$uuid} = $host->{status}{cluster_reference}{uuid};

            my @parents;
            push(@parents, $host->{status}{cluster_reference}{uuid}) if defined $savedIds{$host->{status}{cluster_reference}{uuid}};

            my %host_arch = (
                "item_id"    => $uuid,
                "label"      => $host->{spec}{name} // $host->{spec}{status}{resources}{serial_number} // $uuid,
                "hw_type"    => "nutanix",
                "subsystem"  => "host",
                "parents"    => \@parents,
                "hostcfg_id" => $data->{hostcfg_id}
            );
            $savedIds{$uuid} = 1;
            push(@architecture, \%host_arch);

            my $memory_capacity = $host->{status}{resources}{memory_capacity_mib} * 1024 * 1024;
            my $num_cpu_cores   = $host->{status}{resources}{num_cpu_cores};
            my $metrics = "hypervisor_cpu_usage_ppm,hypervisor_memory_usage_ppm,storage.usage_bytes,storage.free_bytes,storage.capacity_bytes";
            my $nodePerf = $nutanix->getNodePerf($uuid, $metrics, $timestamp_start_cluster_node, $timestamp_end, $data->{interval}, $api{$data->{type}}{host});

            my $tmpTime;
            for (@{$nodePerf->{"stats_specific_responses"} // []}) {
                my $nodeMetrics = $_;
                $tmpTime = ceil($nodeMetrics->{start_time_in_usecs} / 1000000);
                for (@{$nodeMetrics->{values} // []}) {
                    my $value = $_;
                    $value = 0 if $value < 0;

                    if ($nodeMetrics->{metric} eq "hypervisor_memory_usage_ppm") {
                        $perf{nutanix}{host}{$uuid}{$tmpTime}{memory_used} = $memory_capacity * ($value / 1000000);
                        $perf{nutanix}{host}{$uuid}{$tmpTime}{memory_free} = $memory_capacity * (1 - ($value / 1000000));
                    }
                    if ($nodeMetrics->{metric} eq "hypervisor_cpu_usage_ppm") {
                        $perf{nutanix}{host}{$uuid}{$tmpTime}{cpu_utilization_cores} = $num_cpu_cores * ($value / 1000000);
                    }
                    if (defined $dictionary{$nodeMetrics->{metric}}) {
                        my $label = $dictionary{$nodeMetrics->{metric}}{label};
                        if (defined $dictionary{$nodeMetrics->{metric}}{division}) {
                            $perf{nutanix}{host}{$uuid}{$tmpTime}{$label} = $value / $dictionary{$nodeMetrics->{metric}}{division};
                        } elsif (defined $dictionary{$nodeMetrics->{metric}}{multiplication}) {
                            $perf{nutanix}{host}{$uuid}{$tmpTime}{$label} = $value * $dictionary{$nodeMetrics->{metric}}{multiplication};
                        } else {
                            $perf{nutanix}{host}{$uuid}{$tmpTime}{$label} = $value;
                        }
                        if (!defined $conf{$uuid}{$label}) {
                            $conf{$uuid}{$label} = $perf{nutanix}{host}{$uuid}{$tmpTime}{$label};
                        }
                    } else {
                        $perf{nutanix}{host}{$uuid}{$tmpTime}{$nodeMetrics->{metric}} = $value;
                    }
                    $perf{nutanix}{host}{$uuid}{$tmpTime}{cpu_cores}    = $num_cpu_cores;
                    $perf{nutanix}{host}{$uuid}{$tmpTime}{memory_total} = $memory_capacity;
                    $tmpTime += $data->{interval};
                }
                if ($actualDataCheck == 0 && defined $tmpTime && time() - $tmpTime < (20 * 60)) {
                    $actualDataCheck = 1;
                }
            }
        }
    } elsif ($api{$data->{type}}{host} eq "v2") {
        for (@{$nodes->{entities} // []}) {
            my $host = $_;
            next unless defined $host->{cluster_uuid};

            my $uuid = $host->{uuid};
            $conf{$uuid}{name}           = $host->{name};
            $conf{$uuid}{ip_address}     = $host->{hypervisor_address};
            $conf{$uuid}{memory}         = $host->{memory_capacity_in_bytes};
            $conf{$uuid}{cpu_count}      = $host->{num_cpu_cores};
            $conf{$uuid}{socket_count}   = $host->{num_cpu_sockets};
            $conf{$uuid}{cpu_model}      = $host->{cpu_model};
            $conf{$uuid}{version}        = $host->{hypervisor_full_name};
            $conf{$uuid}{parent_cluster} = $host->{cluster_uuid};

            $conf{$uuid}{capacity_used}         = $host->{usage_stats}{"storage.usage_bytes"};
            $conf{$uuid}{capacity_free}          = $host->{usage_stats}{"storage.free_bytes"};
            $conf{$uuid}{capacity_total}         = $host->{usage_stats}{"storage.capacity_bytes"};
            $conf{$uuid}{capacity_used_logical}  = $host->{usage_stats}{"storage.storage.logical_usage_bytes"};
            $conf{$uuid}{ssd_capacity_used}      = $host->{usage_stats}{"storage_tier.ssd.usage_bytes"};
            $conf{$uuid}{ssd_capacity_free}      = $host->{usage_stats}{"storage_tier.ssd.free_bytes"};
            $conf{$uuid}{ssd_capacity_total}     = $host->{usage_stats}{"storage_tier.ssd.capacity_bytes"};

            $tmp{host_cluster}{$uuid} = $host->{cluster_uuid};

            my @parents;
            push(@parents, $host->{cluster_uuid}) if defined $savedIds{$host->{cluster_uuid}};

            my %host_arch = (
                "item_id"    => $uuid,
                "label"      => $host->{name} // $uuid,
                "hw_type"    => "nutanix",
                "subsystem"  => "host",
                "parents"    => \@parents,
                "hostcfg_id" => $data->{hostcfg_id}
            );
            $savedIds{$uuid} = 1;
            push(@architecture, \%host_arch);

            my $memory_capacity = $host->{memory_capacity_in_bytes};
            my $num_cpu_cores   = $host->{num_cpu_cores};
            my $metrics = "hypervisor_cpu_usage_ppm,hypervisor_memory_usage_ppm,storage.usage_bytes,storage.free_bytes,storage.capacity_bytes";
            my $nodePerf = $nutanix->getNodePerf($uuid, $metrics, $timestamp_start_cluster_node, $timestamp_end, $data->{interval}, $api{$data->{type}}{host});

            my $tmpTime;
            for (@{$nodePerf->{"stats_specific_responses"} // []}) {
                my $nodeMetrics = $_;
                $tmpTime = ceil($nodeMetrics->{start_time_in_usecs} / 1000000);
                for (@{$nodeMetrics->{values} // []}) {
                    my $value = $_;
                    $value = 0 if $value < 0;

                    if ($nodeMetrics->{metric} eq "hypervisor_memory_usage_ppm") {
                        $perf{nutanix}{host}{$uuid}{$tmpTime}{memory_used} = $memory_capacity * ($value / 1000000);
                        $perf{nutanix}{host}{$uuid}{$tmpTime}{memory_free} = $memory_capacity * (1 - ($value / 1000000));
                    }
                    if ($nodeMetrics->{metric} eq "hypervisor_cpu_usage_ppm") {
                        $perf{nutanix}{host}{$uuid}{$tmpTime}{cpu_utilization_cores} = $num_cpu_cores * ($value / 1000000);
                    }
                    if (defined $dictionary{$nodeMetrics->{metric}}) {
                        my $label = $dictionary{$nodeMetrics->{metric}}{label};
                        if (defined $dictionary{$nodeMetrics->{metric}}{division}) {
                            $perf{nutanix}{host}{$uuid}{$tmpTime}{$label} = $value / $dictionary{$nodeMetrics->{metric}}{division};
                        } elsif (defined $dictionary{$nodeMetrics->{metric}}{multiplication}) {
                            $perf{nutanix}{host}{$uuid}{$tmpTime}{$label} = $value * $dictionary{$nodeMetrics->{metric}}{multiplication};
                        } else {
                            $perf{nutanix}{host}{$uuid}{$tmpTime}{$label} = $value;
                        }
                    } else {
                        $perf{nutanix}{host}{$uuid}{$tmpTime}{$nodeMetrics->{metric}} = $value;
                    }
                    $perf{nutanix}{host}{$uuid}{$tmpTime}{cpu_cores}    = $num_cpu_cores;
                    $perf{nutanix}{host}{$uuid}{$tmpTime}{memory_total} = $memory_capacity;
                    $tmpTime += $data->{interval};
                }
                if ($actualDataCheck == 0 && defined $tmpTime && time() - $tmpTime < (20 * 60)) {
                    $actualDataCheck = 1;
                }
            }
        }
    } elsif ($api{$data->{type}}{host} eq "v1") {
        for (@{$nodes->{entities} // []}) {
            my $host = $_;
            next unless defined $host->{clusterUuid};

            my $uuid = $host->{uuid};
            $conf{$uuid}{name}           = $host->{name};
            $conf{$uuid}{ip_address}     = $host->{hypervisorAddress};
            $conf{$uuid}{memory}         = $host->{memoryCapacityInBytes};
            $conf{$uuid}{cpu_count}      = $host->{numCpuCores};
            $conf{$uuid}{socket_count}   = $host->{numCpuSockets};
            $conf{$uuid}{cpu_model}      = $host->{cpuModel};
            $conf{$uuid}{version}        = $host->{hypervisorFullName};
            $conf{$uuid}{parent_cluster} = $host->{clusterUuid};

            $conf{$uuid}{capacity_used}         = $host->{usageStats}{"storage.usage_bytes"};
            $conf{$uuid}{capacity_free}          = $host->{usageStats}{"storage.free_bytes"};
            $conf{$uuid}{capacity_total}         = $host->{usageStats}{"storage.capacity_bytes"};
            $conf{$uuid}{capacity_used_logical}  = $host->{usageStats}{"storage.logical_usage_bytes"};
            $conf{$uuid}{ssd_capacity_used}      = $host->{usageStats}{"storage_tier.ssd.usage_bytes"};
            $conf{$uuid}{ssd_capacity_free}      = $host->{usageStats}{"storage_tier.ssd.free_bytes"};
            $conf{$uuid}{ssd_capacity_total}     = $host->{usageStats}{"storage_tier.ssd.capacity_bytes"};

            $tmp{host_cluster}{$uuid} = $host->{clusterUuid};

            my @parents;
            push(@parents, $host->{clusterUuid}) if defined $savedIds{$host->{clusterUuid}};

            my %host_arch = (
                "item_id"    => $uuid,
                "label"      => $host->{name} // $uuid,
                "hw_type"    => "nutanix",
                "subsystem"  => "host",
                "parents"    => \@parents,
                "hostcfg_id" => $data->{hostcfg_id}
            );
            $savedIds{$uuid} = 1;
            push(@architecture, \%host_arch);

            my $memory_capacity = $host->{memoryCapacityInBytes};
            my $num_cpu_cores   = $host->{numCpuCores};
            my $metrics = "hypervisor_cpu_usage_ppm,hypervisor_memory_usage_ppm,storage.usage_bytes,storage.free_bytes,storage.capacity_bytes";
            my $nodePerf = $nutanix->getNodePerf($uuid, $metrics, $timestamp_start_cluster_node, $timestamp_end, $data->{interval}, $api{$data->{type}}{host});

            my $tmpTime;
            for (@{$nodePerf->{"statsSpecificResponses"} // []}) {
                my $nodeMetrics = $_;
                $tmpTime = ceil($nodeMetrics->{startTimeInUsecs} / 1000000);
                for (@{$nodeMetrics->{values} // []}) {
                    my $value = $_;
                    $value = 0 if $value < 0;

                    if ($nodeMetrics->{metric} eq "hypervisor_memory_usage_ppm") {
                        $perf{nutanix}{host}{$uuid}{$tmpTime}{memory_used} = $memory_capacity * ($value / 1000000);
                        $perf{nutanix}{host}{$uuid}{$tmpTime}{memory_free} = $memory_capacity * (1 - ($value / 1000000));
                    }
                    if ($nodeMetrics->{metric} eq "hypervisor_cpu_usage_ppm") {
                        $perf{nutanix}{host}{$uuid}{$tmpTime}{cpu_utilization_cores} = $num_cpu_cores * ($value / 1000000);
                    }
                    if (defined $dictionary{$nodeMetrics->{metric}}) {
                        my $label = $dictionary{$nodeMetrics->{metric}}{label};
                        if (defined $dictionary{$nodeMetrics->{metric}}{division}) {
                            $perf{nutanix}{host}{$uuid}{$tmpTime}{$label} = $value / $dictionary{$nodeMetrics->{metric}}{division};
                        } elsif (defined $dictionary{$nodeMetrics->{metric}}{multiplication}) {
                            $perf{nutanix}{host}{$uuid}{$tmpTime}{$label} = $value * $dictionary{$nodeMetrics->{metric}}{multiplication};
                        } else {
                            $perf{nutanix}{host}{$uuid}{$tmpTime}{$label} = $value;
                        }
                    } else {
                        $perf{nutanix}{host}{$uuid}{$tmpTime}{$nodeMetrics->{metric}} = $value;
                    }
                    $perf{nutanix}{host}{$uuid}{$tmpTime}{cpu_cores}    = $num_cpu_cores;
                    $perf{nutanix}{host}{$uuid}{$tmpTime}{memory_total} = $memory_capacity;
                    $tmpTime += $data->{interval};
                }
                if ($actualDataCheck == 0 && defined $tmpTime && time() - $tmpTime < (20 * 60)) {
                    $actualDataCheck = 1;
                }
            }
        }
    }

    # Save cluster & host perf
    $xormon->saveJSON2(\%perf);
    %perf = ();
    updateServiceData($xormon, 'cluster_uuids', \@cluster_uuids, 1);
    updateServiceData($xormon, 'timestamp_cluster_node', $timestamp_end - 300);

    # ===== VMs =====
    # In old code, VM perf is async. For mock, we call getVMPerf synchronously instead.
    my $page = 1;
    my $loop = 1;

    while ($loop eq "1") {
        my $vms = $nutanix->getVMs($api{$data->{type}}{vm}, $page_max, $page);

        if ($api{$data->{type}}{vm} eq "v3") {
            last if (($vms->{metadata}{total_matches} // 0) < ($page - 1) * $page_max || ($vms->{metadata}{length} // 0) == 0);

            for (@{$vms->{entities} // []}) {
                my $vm = $_;
                next unless defined $vm->{spec}{cluster_reference}{uuid};
                next if defined $savedIds{$vm->{metadata}{uuid}};

                my $uuid = $vm->{metadata}{uuid};
                $conf{$uuid}{name}           = $vm->{status}{name};
                $conf{$uuid}{memory}         = $vm->{spec}{resources}{memory_size_mib} * (1024 * 1024);
                $conf{$uuid}{cpu_count}      = $vm->{spec}{resources}{num_vcpus_per_socket} * $vm->{spec}{resources}{num_sockets};
                my $os_version = $vm->{status}{resources}{guest_tools}{nutanix_guest_tools}{guest_os_version} // " ";
                my @os = split /:/, $os_version;
                $conf{$uuid}{os}             = $os[2] // " ";
                $conf{$uuid}{parent_host}    = $vm->{status}{resources}{host_reference}{uuid};
                $conf{$uuid}{parent_cluster} = $vm->{spec}{cluster_reference}{uuid};
                $conf{$uuid}{hypervisor}     = $vm->{status}{resources}{hypervisor_type};

                my @ip;
                my @mac_address;
                for my $nic (@{$vm->{status}{resources}{nic_list} // []}) {
                    push(@mac_address, $nic->{mac_address});
                    for my $endpoint (@{$nic->{ip_endpoint_list} // []}) {
                        push(@ip, $endpoint->{ip});
                    }
                }
                my @sorted_ip = sort @ip;
                $conf{$uuid}{ip_address} = join(",", @sorted_ip);
                if (@mac_address) {
                    my @sorted_mac = sort @mac_address;
                    $conf{$uuid}{mac_address} = join(",", @sorted_mac);
                }

                my @parents;
                my %vm_arch = (
                    "item_id"    => $uuid,
                    "label"      => $vm->{status}{name},
                    "hw_type"    => "nutanix",
                    "subsystem"  => "vm",
                    "parents"    => \@parents,
                    "hostcfg_id" => $data->{hostcfg_id}
                );
                $savedIds{$uuid} = 1;
                push(@architecture, \%vm_arch);

                if (defined $vm->{status}{resources}{host_reference}{uuid} && defined $savedIds{$vm->{status}{resources}{host_reference}{uuid}}) {
                    $vmHost{$uuid} = $vm->{status}{resources}{host_reference}{uuid};

                    my $host_vm_id = genHostVmId($vm->{status}{resources}{host_reference}{uuid}, $uuid);
                    my %host_vm_arch = (
                        "item_id"    => $host_vm_id,
                        "label"      => $vm->{status}{name},
                        "hw_type"    => "nutanix",
                        "subsystem"  => "host_vm",
                        "parents"    => [$vm->{status}{resources}{host_reference}{uuid}, $uuid],
                        "hostcfg_id" => $data->{hostcfg_id}
                    );
                    push(@architecture, \%host_vm_arch);
                    push(@parents, $vm->{status}{resources}{host_reference}{uuid});
                }
                if (defined $vm->{spec}{cluster_reference}{uuid} && defined $savedIds{$vm->{spec}{cluster_reference}{uuid}}) {
                    push(@parents, $vm->{spec}{cluster_reference}{uuid});
                }

                # Synchronous VM perf (replaces async)
                $self->_process_vm_perf_sync(\%perf, \%conf, \%vmHost, $uuid, $timestamp_start_vm, $timestamp_end, $data);
            }
        } elsif ($api{$data->{type}}{vm} eq "v2") {
            last if (($vms->{metadata}{total_entities} // 0) < ($page - 1) * $page_max || ($vms->{metadata}{start_index} // 0) == -1);

            for (@{$vms->{entities} // []}) {
                my $vm = $_;
                next unless defined $vm->{host_uuid};
                next if defined $savedIds{$vm->{uuid}};

                my $uuid = $vm->{uuid};
                $conf{$uuid}{name}           = $vm->{name};
                $conf{$uuid}{memory}         = $vm->{memory_mb} * (1024 * 1024);
                $conf{$uuid}{cpu_count}      = $vm->{num_vcpus};
                $conf{$uuid}{os}             = " ";
                $conf{$uuid}{parent_host}    = $vm->{host_uuid};
                $conf{$uuid}{parent_cluster} = $tmp{host_cluster}{$vm->{host_uuid}};
                $conf{$uuid}{hypervisor}     = " ";

                my @parents;
                if (defined $vm->{host_uuid} && defined $savedIds{$vm->{host_uuid}}) {
                    my %vm_arch = (
                        "item_id"    => $uuid,
                        "label"      => $vm->{name},
                        "hw_type"    => "nutanix",
                        "subsystem"  => "vm",
                        "parents"    => \@parents,
                        "hostcfg_id" => $data->{hostcfg_id}
                    );
                    $savedIds{$uuid} = 1;
                    push(@architecture, \%vm_arch);

                    $vmHost{$uuid} = $vm->{host_uuid};
                    my $host_vm_id = genHostVmId($vm->{host_uuid}, $uuid);
                    my %host_vm_arch = (
                        "item_id"    => $host_vm_id,
                        "label"      => $vm->{name},
                        "hw_type"    => "nutanix",
                        "subsystem"  => "host_vm",
                        "parents"    => [$vm->{host_uuid}, $uuid],
                        "hostcfg_id" => $data->{hostcfg_id}
                    );
                    push(@architecture, \%host_vm_arch);
                    push(@parents, $vm->{host_uuid});
                }
                if (defined $tmp{host_cluster}{$vm->{host_uuid}} && defined $savedIds{$tmp{host_cluster}{$vm->{host_uuid}}}) {
                    push(@parents, $tmp{host_cluster}{$vm->{host_uuid}});
                }

                $self->_process_vm_perf_sync(\%perf, \%conf, \%vmHost, $uuid, $timestamp_start_vm, $timestamp_end, $data);
            }
        } elsif ($api{$data->{type}}{vm} eq "v1") {
            last if (($vms->{metadata}{totalEntities} // 0) < ($page - 1) * $page_max || ($vms->{metadata}{startIndex} // 0) == -1);

            for (@{$vms->{entities} // []}) {
                my $vm = $_;
                next unless defined $vm->{clusterUuid};
                next if defined $savedIds{$vm->{uuid}};

                my $uuid = $vm->{uuid};
                $conf{$uuid}{name}           = $vm->{vmName};
                $conf{$uuid}{memory}         = $vm->{memoryCapacityInBytes};
                $conf{$uuid}{cpu_count}      = $vm->{numVCpus};
                my $os_version = $vm->{guestOperatingSystem} // " ";
                my @os = split /:/, $os_version;
                $conf{$uuid}{os}             = $os[2] // " ";
                $conf{$uuid}{parent_host}    = $vm->{hostUuid};
                $conf{$uuid}{parent_cluster} = $vm->{clusterUuid};
                $conf{$uuid}{hypervisor}     = $vm->{hypervisorType};

                if (defined $vm->{ipAddresses}) {
                    my @sorted_ip = sort @{$vm->{ipAddresses}};
                    $conf{$uuid}{ip_address} = join(',', @sorted_ip);
                } else {
                    $conf{$uuid}{ip_address} = '';
                }

                my @parents;
                if (defined $vm->{hostUuid} && defined $savedIds{$vm->{hostUuid}}) {
                    my %vm_arch = (
                        "item_id"    => $uuid,
                        "label"      => $vm->{vmName},
                        "hw_type"    => "nutanix",
                        "subsystem"  => "vm",
                        "parents"    => \@parents,
                        "hostcfg_id" => $data->{hostcfg_id}
                    );
                    $savedIds{$uuid} = 1;
                    push(@architecture, \%vm_arch);

                    $vmHost{$uuid} = $vm->{hostUuid};
                    my $host_vm_id = genHostVmId($vm->{hostUuid}, $uuid);
                    my %host_vm_arch = (
                        "item_id"    => $host_vm_id,
                        "label"      => $vm->{vmName},
                        "hw_type"    => "nutanix",
                        "subsystem"  => "host_vm",
                        "parents"    => [$vm->{hostUuid}, $uuid],
                        "hostcfg_id" => $data->{hostcfg_id}
                    );
                    push(@architecture, \%host_vm_arch);
                    push(@parents, $vm->{hostUuid});
                }
                if (defined $vm->{clusterUuid} && defined $savedIds{$vm->{clusterUuid}}) {
                    push(@parents, $vm->{clusterUuid});
                }

                $self->_process_vm_perf_sync(\%perf, \%conf, \%vmHost, $uuid, $timestamp_start_vm, $timestamp_end, $data);
            }
        }
        $page++;
    }

    # Save VM perf
    $xormon->saveJSON2(\%perf);
    %perf = ();
    updateServiceData($xormon, 'timestamp_vm', $timestamp_end - 300);

    # ===== DISKS =====
    $page = 1;
    $loop = 1;
    while ($loop eq "1") {
        last unless defined $api{$data->{type}}{disk};

        my $disks = $nutanix->getDisks($api{$data->{type}}{disk}, $page_max, $page);

        if ($api{$data->{type}}{disk} eq "v2" || $api{$data->{type}}{disk} eq "v3") {
            last if (($disks->{metadata}{total_entities} // 0) < ($page - 1) * $page_max || ($disks->{metadata}{start_index} // 0) == -1);

            for (@{$disks->{entities} // []}) {
                my $disk = $_;
                $conf{$disk->{disk_uuid}}{label}         = $disk->{node_name} . " - " . $disk->{location};
                $conf{$disk->{disk_uuid}}{type}          = $disk->{storage_tier_name};
                $conf{$disk->{disk_uuid}}{node_uuid}     = $disk->{node_uuid};
                $conf{$disk->{disk_uuid}}{physical_size}  = ceil($disk->{usage_stats}{'storage.capacity_bytes'});
                $conf{$disk->{disk_uuid}}{capacity_total} = $disk->{usage_stats}{'storage.capacity_bytes'};
                $conf{$disk->{disk_uuid}}{capacity_used}  = $disk->{usage_stats}{'storage.usage_bytes'};
                $conf{$disk->{disk_uuid}}{capacity_free}  = $disk->{usage_stats}{'storage.free_bytes'};
                $conf{$disk->{disk_uuid}}{capacity_used_logical} = $disk->{usage_stats}{'storage.logical_usage_bytes'};

                my @parents;
                push(@parents, $disk->{node_uuid}) if defined $savedIds{$disk->{node_uuid}};
                push(@parents, $disk->{cluster_uuid}) if defined $savedIds{$disk->{cluster_uuid}};

                my %disk_arch = (
                    "item_id"    => $disk->{disk_uuid},
                    "label"      => $disk->{node_name} . " - " . $disk->{location},
                    "hw_type"    => "nutanix",
                    "subsystem"  => "disk",
                    "parents"    => \@parents,
                    "hostcfg_id" => $data->{hostcfg_id}
                );
                $savedIds{$disk->{disk_uuid}} = 1;
                push(@architecture, \%disk_arch);

                my $metrics = "read_io_bandwidth_kBps,write_io_bandwidth_kBps,avg_io_latency_usecs,storage.capacity_bytes";
                my $diskPerf = $nutanix->getDiskPerf($disk->{disk_uuid}, $metrics, $timestamp_start_disk_container_pool, $timestamp_end, $data->{interval}, $api{$data->{type}}{disk});
                _process_perf_v2($diskPerf, \%perf, 'disk', $disk->{disk_uuid}, $data->{interval}, \%dictionary, undef);

                my %by_interval = ("num_io" => 1, "num_write_io" => 1, "num_read_io" => 1);
                $metrics = "num_io,num_write_io,num_read_io,storage.usage_bytes,storage.free_bytes";
                $diskPerf = $nutanix->getDiskPerf($disk->{disk_uuid}, $metrics, $timestamp_start_disk_container_pool, $timestamp_end, $data->{interval}, $api{$data->{type}}{disk});
                _process_perf_v2($diskPerf, \%perf, 'disk', $disk->{disk_uuid}, $data->{interval}, \%dictionary, \%by_interval);
            }
        } elsif ($api{$data->{type}}{disk} eq "v1") {
            last if (($disks->{metadata}{totalEntities} // 0) < ($page - 1) * $page_max || ($disks->{metadata}{startIndex} // 0) == -1);

            for (@{$disks->{entities} // []}) {
                my $disk = $_;
                $conf{$disk->{diskUuid}}{label}         = $disk->{nodeName} . " - " . $disk->{location};
                $conf{$disk->{diskUuid}}{type}          = $disk->{storageTierName};
                $conf{$disk->{diskUuid}}{node_uuid}     = $disk->{nodeUuid};
                $conf{$disk->{diskUuid}}{physical_size}  = ceil($disk->{usageStats}{'storage.capacity_bytes'});
                $conf{$disk->{diskUuid}}{capacity_total} = $disk->{usageStats}{'storage.capacity_bytes'};
                $conf{$disk->{diskUuid}}{capacity_used}  = $disk->{usageStats}{'storage.usage_bytes'};
                $conf{$disk->{diskUuid}}{capacity_free}  = $disk->{usageStats}{'storage.free_bytes'};
                $conf{$disk->{diskUuid}}{capacity_used_logical} = $disk->{usageStats}{'storage.logical_usage_bytes'};

                my @parents;
                push(@parents, $disk->{nodeUuid}) if defined $savedIds{$disk->{nodeUuid}};
                push(@parents, $disk->{clusterUuid}) if defined $savedIds{$disk->{clusterUuid}};

                my %disk_arch = (
                    "item_id"    => $disk->{diskUuid},
                    "label"      => $disk->{nodeName} . " - " . $disk->{location},
                    "hw_type"    => "nutanix",
                    "subsystem"  => "disk",
                    "parents"    => \@parents,
                    "hostcfg_id" => $data->{hostcfg_id}
                );
                $savedIds{$disk->{diskUuid}} = 1;
                push(@architecture, \%disk_arch);

                my $metrics = "read_io_bandwidth_kBps,write_io_bandwidth_kBps,avg_io_latency_usecs,storage.capacity_bytes";
                my $diskPerf = $nutanix->getDiskPerf($disk->{diskUuid}, $metrics, $timestamp_start_disk_container_pool, $timestamp_end, $data->{interval}, $api{$data->{type}}{disk});
                _process_perf_v1($diskPerf, \%perf, 'disk', $disk->{diskUuid}, $data->{interval}, \%dictionary, undef);

                my %by_interval = ("num_io" => 1, "num_write_io" => 1, "num_read_io" => 1);
                $metrics = "num_io,num_write_io,num_read_io,storage.usage_bytes,storage.free_bytes";
                $diskPerf = $nutanix->getDiskPerf($disk->{diskUuid}, $metrics, $timestamp_start_disk_container_pool, $timestamp_end, $data->{interval}, $api{$data->{type}}{disk});
                _process_perf_v1($diskPerf, \%perf, 'disk', $disk->{diskUuid}, $data->{interval}, \%dictionary, \%by_interval);
            }
        }
        $page++;
    }

    # ===== STORAGE POOLS =====
    my $pools = $nutanix->getStoragePools($api{$data->{type}}{pool});
    for (@{$pools->{entities} // []}) {
        my $pool = $_;
        $conf{$pool->{storagePoolUuid}}{label}         = $pool->{name};
        $conf{$pool->{storagePoolUuid}}{uuid}          = $pool->{storagePoolUuid};
        $conf{$pool->{storagePoolUuid}}{cluster}       = $pool->{clusterUuid};
        $conf{$pool->{storagePoolUuid}}{capacity_size}  = ceil($pool->{capacity});
        $conf{$pool->{storagePoolUuid}}{capacity_used}  = ceil($pool->{usageStats}{'storage.usage_bytes'});
        $conf{$pool->{storagePoolUuid}}{capacity_free}  = ceil($pool->{usageStats}{'storage.free_bytes'});

        my @parents;
        push(@parents, $pool->{clusterUuid}) if defined $savedIds{$pool->{clusterUuid}};

        my %sp_arch = (
            "item_id"    => $pool->{storagePoolUuid},
            "label"      => $pool->{name},
            "hw_type"    => "nutanix",
            "subsystem"  => "storage_pool",
            "parents"    => \@parents,
            "hostcfg_id" => $data->{hostcfg_id}
        );
        $savedIds{$pool->{storagePoolUuid}} = 1;
        push(@architecture, \%sp_arch);

        my $metrics = "read_io_bandwidth_kBps,write_io_bandwidth_kBps,avg_io_latency_usecs";
        my $poolPerf = $nutanix->getStoragePoolPerf($pool->{storagePoolUuid}, $metrics, $timestamp_start_disk_container_pool, $timestamp_end, $data->{interval}, $api{$data->{type}}{pool});
        _process_perf_v1($poolPerf, \%perf, 'storage_pool', $pool->{storagePoolUuid}, $data->{interval}, \%dictionary, undef);

        my %rate = ("num_io" => 1, "num_write_io" => 1, "num_read_io" => 1);
        $metrics = "num_io,num_write_io,num_read_io";
        $poolPerf = $nutanix->getStoragePoolPerf($pool->{storagePoolUuid}, $metrics, $timestamp_start_disk_container_pool, $timestamp_end, $data->{interval}, $api{$data->{type}}{pool});
        _process_perf_v1($poolPerf, \%perf, 'storage_pool', $pool->{storagePoolUuid}, $data->{interval}, \%dictionary, \%rate);
    }

    # ===== STORAGE CONTAINERS =====
    my $containers = $nutanix->getStorageContainers($api{$data->{type}}{container});

    if ($api{$data->{type}}{container} eq "v2" || $api{$data->{type}}{container} eq "v3") {
        for (@{$containers->{entities} // []}) {
            my $c = $_;
            my $cuuid = $c->{storage_container_uuid};
            $conf{$cuuid}{label}              = $c->{name};
            $conf{$cuuid}{uuid}               = $cuuid;
            $conf{$cuuid}{compression_enabled} = $c->{compression_enabled};
            $conf{$cuuid}{is_nutanix_managed}  = defined $c->{is_nutanix_managed} ? $c->{is_nutanix_managed} : 'false';
            $conf{$cuuid}{capacity_size}       = ceil($c->{usage_stats}{'storage.capacity_bytes'});
            $conf{$cuuid}{capacity_used}       = ceil($c->{usage_stats}{'storage.usage_bytes'});
            $conf{$cuuid}{capacity_free}       = ceil($c->{usage_stats}{'storage.capacity_bytes'} - $c->{usage_stats}{'storage.usage_bytes'});

            my @parents;
            push(@parents, $c->{cluster_uuid}) if defined $savedIds{$c->{cluster_uuid}};

            my %sc_arch = (
                "item_id"    => $cuuid,
                "label"      => $c->{name},
                "hw_type"    => "nutanix",
                "subsystem"  => "storage_container",
                "parents"    => \@parents,
                "hostcfg_id" => $data->{hostcfg_id}
            );
            $savedIds{$cuuid} = 1;
            push(@architecture, \%sc_arch);

            my $metrics = "controller_read_io_bandwidth_kBps,controller_write_io_bandwidth_kBps,controller_avg_io_latency_usecs";
            my $cPerf = $nutanix->getStorageContainerPerf($cuuid, $metrics, $timestamp_start_disk_container_pool, $timestamp_end, $data->{interval}, $api{$data->{type}}{container});
            _process_perf_v2($cPerf, \%perf, 'storage_container', $cuuid, $data->{interval}, \%dictionary, undef);

            my %rate = ("controller_num_io" => 1, "controller_num_write_io" => 1, "controller_num_read_io" => 1);
            $metrics = "controller_num_io,controller_num_write_io,controller_num_read_io";
            $cPerf = $nutanix->getStorageContainerPerf($cuuid, $metrics, $timestamp_start_disk_container_pool, $timestamp_end, $data->{interval}, $api{$data->{type}}{container});
            _process_perf_v2($cPerf, \%perf, 'storage_container', $cuuid, $data->{interval}, \%dictionary, \%rate);
        }
    } elsif ($api{$data->{type}}{container} eq "v1") {
        for (@{$containers->{entities} // []}) {
            my $c = $_;
            my $cuuid = $c->{containerUuid};
            $conf{$cuuid}{uuid}               = $cuuid;
            $conf{$cuuid}{compression_enabled} = $c->{compressionEnabled};
            $conf{$cuuid}{is_nutanix_managed}  = defined $c->{isNutanixManaged} ? $c->{isNutanixManaged} : 'false';
            $conf{$cuuid}{capacity_size}       = ceil($c->{usageStats}{'storage.capacity_bytes'});
            $conf{$cuuid}{capacity_used}       = ceil($c->{usageStats}{'storage.usage_bytes'});
            $conf{$cuuid}{capacity_free}       = ceil($c->{usageStats}{'storage.capacity_bytes'} - $c->{usageStats}{'storage.usage_bytes'});

            my @parents;
            push(@parents, $c->{clusterUuid}) if defined $savedIds{$c->{clusterUuid}};
            push(@parents, $c->{storagePoolUuid}) if defined $savedIds{$c->{storagePoolUuid}};

            my %sc_arch = (
                "item_id"    => $cuuid,
                "label"      => $c->{name},
                "hw_type"    => "nutanix",
                "subsystem"  => "storage_container",
                "parents"    => \@parents,
                "hostcfg_id" => $data->{hostcfg_id}
            );
            $savedIds{$cuuid} = 1;
            push(@architecture, \%sc_arch);

            my $metrics = "controller_read_io_bandwidth_kBps,controller_write_io_bandwidth_kBps,controller_avg_io_latency_usecs";
            my $cPerf = $nutanix->getStorageContainerPerf($cuuid, $metrics, $timestamp_start_disk_container_pool, $timestamp_end, $data->{interval}, $api{$data->{type}}{container});
            _process_perf_v1($cPerf, \%perf, 'storage_container', $cuuid, $data->{interval}, \%dictionary, undef);

            my %rate = ("controller_num_io" => 1, "controller_num_write_io" => 1, "controller_num_read_io" => 1);
            $metrics = "controller_num_io,controller_num_write_io,controller_num_read_io";
            $cPerf = $nutanix->getStorageContainerPerf($cuuid, $metrics, $timestamp_start_disk_container_pool, $timestamp_end, $data->{interval}, $api{$data->{type}}{container});
            _process_perf_v1($cPerf, \%perf, 'storage_container', $cuuid, $data->{interval}, \%dictionary, \%rate);
        }
    }

    # Save disk/pool/container perf
    $xormon->saveJSON2(\%perf);
    %perf = ();
    updateServiceData($xormon, 'timestamp_disk_container_pool', $timestamp_end - 300);

    # ===== VIRTUAL DISKS =====
    # Vdisk perf is async in old code — we do synchronous mock calls
    $page = 1;
    $loop = 1;
    while ($loop eq "1") {
        last unless defined $api{$data->{type}}{vdisk};
        my $vdisks = $nutanix->getVdisks($api{$data->{type}}{vdisk}, $page_max, $page);

        if ($api{$data->{type}}{vdisk} eq "v2" || $api{$data->{type}}{vdisk} eq "v3") {
            last if (($vdisks->{metadata}{total_entities} // 0) < ($page - 1) * $page_max || ($vdisks->{metadata}{start_index} // 0) == -1);

            for (@{$vdisks->{entities} // []}) {
                my $vdisk = $_;
                next if defined $savedIds{$vdisk->{uuid}} && $savedIds{$vdisk->{uuid}} == 1;
                next unless defined $vdisk->{attached_vm_uuid};

                $conf{$vdisk->{uuid}}{label}                   = $vdisk->{attached_vmname} . " - " . $vdisk->{disk_address};
                $conf{$vdisk->{uuid}}{uuid}                    = $vdisk->{uuid};
                $conf{$vdisk->{uuid}}{attached_vm_uuid}        = $vdisk->{attached_vm_uuid};
                $conf{$vdisk->{uuid}}{attached_vmname}         = $vdisk->{attached_vmname};
                $conf{$vdisk->{uuid}}{attached_volume_group_id} = $vdisk->{attached_volume_group_id};
                $conf{$vdisk->{uuid}}{capacity}                = ceil($vdisk->{disk_capacity_in_bytes});
                $conf{$vdisk->{uuid}}{cluster_uuid}            = $vdisk->{cluster_uuid};
                $conf{$vdisk->{uuid}}{storage_container_uuid}  = $vdisk->{storage_container_uuid};

                my @parents;
                push(@parents, $vdisk->{cluster_uuid}) if defined $savedIds{$vdisk->{cluster_uuid}};
                push(@parents, $vdisk->{storage_container_uuid}) if defined $savedIds{$vdisk->{storage_container_uuid}};
                push(@parents, $vdisk->{attached_vm_uuid}) if defined $savedIds{$vdisk->{attached_vm_uuid}};

                my %vdisk_arch = (
                    "item_id"    => $vdisk->{uuid},
                    "label"      => $vdisk->{attached_vmname} . " - " . $vdisk->{disk_address},
                    "hw_type"    => "nutanix",
                    "subsystem"  => "vdisk",
                    "parents"    => \@parents,
                    "hostcfg_id" => $data->{hostcfg_id}
                );
                $savedIds{$vdisk->{uuid}} = 1;
                push(@architecture, \%vdisk_arch);

                # Synchronous vdisk perf (replaces async)
                $self->_process_vdisk_perf_sync_v2(\%perf, $vdisk->{uuid}, $timestamp_start_vdisk, $timestamp_end, $data);
            }
        } elsif ($api{$data->{type}}{vdisk} eq "v1") {
            last if (($vdisks->{metadata}{totalEntities} // 0) < ($page - 1) * $page_max || ($vdisks->{metadata}{startIndex} // 0) == -1);

            for (@{$vdisks->{entities} // []}) {
                my $vdisk = $_;
                next unless defined $vdisk->{attachedVmUuid};

                $conf{$vdisk->{uuid}}{label}                   = $vdisk->{attachedVMName} . " - " . $vdisk->{diskAddress};
                $conf{$vdisk->{uuid}}{uuid}                    = $vdisk->{uuid};
                $conf{$vdisk->{uuid}}{attached_vm_uuid}        = $vdisk->{attachedVmUuid};
                $conf{$vdisk->{uuid}}{attached_vmname}         = $vdisk->{attachedVMName};
                $conf{$vdisk->{uuid}}{attached_volume_group_id} = $vdisk->{attachedVolumeGroupId};
                $conf{$vdisk->{uuid}}{capacity}                = ceil($vdisk->{diskCapacityInBytes});
                $conf{$vdisk->{uuid}}{cluster_uuid}            = $vdisk->{clusterUuid};
                $conf{$vdisk->{uuid}}{storage_container_uuid}  = $vdisk->{containerUuid};

                my @parents;
                push(@parents, $vdisk->{clusterUuid}) if defined $savedIds{$vdisk->{clusterUuid}};
                push(@parents, $vdisk->{containerUuid}) if defined $savedIds{$vdisk->{containerUuid}};
                push(@parents, $vdisk->{attachedVmUuid}) if defined $savedIds{$vdisk->{attachedVmUuid}};

                my %vdisk_arch = (
                    "item_id"    => $vdisk->{uuid},
                    "label"      => $vdisk->{attachedVMName} . " - " . $vdisk->{diskAddress},
                    "hw_type"    => "nutanix",
                    "subsystem"  => "vdisk",
                    "parents"    => \@parents,
                    "hostcfg_id" => $data->{hostcfg_id}
                );
                $savedIds{$vdisk->{uuid}} = 1;
                push(@architecture, \%vdisk_arch);

                $self->_process_vdisk_perf_sync_v1(\%perf, $vdisk->{uuid}, $timestamp_start_vdisk, $timestamp_end, $data);
            }
        }
        $page++;
    }

    # Save vdisk perf
    $xormon->saveJSON2(\%perf);
    %perf = ();
    updateServiceData($xormon, 'timestamp_vdisk', $timestamp_end - 300);

    # ===== HEALTH STATUS =====
    my @hs;
    my %hsDetail;
    my %clusterStatus;

    for my $cluster_uuid (@cluster_uuids) {
        $clusterStatus{$cluster_uuid} = { status => 'ok', data => '' };
    }

    my @health_set = (
        { item => "vms", uuid_text => "uuid" },
        { item => "hosts", uuid_text => "uuid" },
        { item => "clusters", uuid_text => "uuid" },
    );

    for my $health_item (@health_set) {
        my $healths = $nutanix->getItemHealth($health_item->{item}, $api{$data->{type}}{health});
        for (@{$healths->{entities} // []}) {
            my $health = $_;
            $hsDetail{$health_item->{item}}{$health->{$health_item->{uuid_text}}}{status} = $health->{healthSummary}{healthStatus};

            if ($health->{healthSummary}{healthStatus} ne "Good") {
                foreach my $key (keys %{$health->{healthSummary}{healthCheckSummaries} // {}}) {
                    if ($health->{healthSummary}{healthCheckSummaries}{$key}{healthStatus} ne "Good") {
                        $hsDetail{$health_item->{item}}{$health->{$health_item->{uuid_text}}}{errors}{$key}{id} = $key;
                        $hsDetail{$health_item->{item}}{$health->{$health_item->{uuid_text}}}{errors}{$key}{status} = $health->{healthSummary}{healthCheckSummaries}{$key}{healthStatus};
                        my $test_response = $nutanix->getHealthCheck($key, $api{$data->{type}}{health_check});
                        if (exists $test_response->{name}) {
                            $hsDetail{$health_item->{item}}{$health->{$health_item->{uuid_text}}}{errors}{$key}{name} = $test_response->{name};
                            $hsDetail{$health_item->{item}}{$health->{$health_item->{uuid_text}}}{errors}{$key}{description} = $test_response->{description};
                        }
                    }
                }
            }

            if ($health_item->{item} eq "clusters") {
                my $cluster_uuid = $health->{$health_item->{uuid_text}};
                if (defined $clusterStatus{$cluster_uuid}) {
                    my $healthStatus = $health->{healthSummary}{healthStatus};
                    if ($healthStatus ne "Good") {
                        my $status = 'warning';
                        if ($healthStatus eq "Critical" || $healthStatus eq "Error") {
                            $status = 'error';
                        }
                        $clusterStatus{$cluster_uuid}{status} = $status;
                        $clusterStatus{$cluster_uuid}{data} = $healthStatus;
                    }
                }
            }
        }
    }

    # Store HS detail config
    for my $cluster_uuid (@cluster_uuids) {
        $conf{$cluster_uuid}{hs} = encode_json(\%hsDetail);
    }

    # ===== ALERTS =====
    my $alerts_start = time() - 172800;
    my $alerts = $nutanix->getAlerts($alerts_start, $api{$data->{type}}{alerts});
    my %alert;
    for (@{$alerts->{entities} // []}) {
        my $al = $_;
        $alert{$al->{id}}{id} = { $al->{id} };
        $alert{$al->{id}}{created_time_stamp_in_usecs} = $al->{created_time_stamp_in_usecs};
        $alert{$al->{id}}{last_occurrence_time_stamp_in_usecs} = $al->{last_occurrence_time_stamp_in_usecs};
        $alert{$al->{id}}{severity} = $al->{severity};

        my $cc = 0;
        my $dict;
        for (@{$al->{context_types} // []}) {
            $dict->{$_} = $al->{context_values}[$cc];
            $cc++;
        }

        $alert{$al->{id}}{message} = $al->{message};
        for my $key (keys %{$dict // {}}) {
            $alert{$al->{id}}{message} =~ s/{$key}/$dict->{$key}/g;
        }

        $alert{$al->{id}}{cluster} = $al->{cluster_uuid};
        $alert{$al->{id}}{alert_title} = $al->{alert_title};
        for my $key (keys %{$dict // {}}) {
            $alert{$al->{id}}{alert_title} =~ s/{$key}/$dict->{$key}/g;
        }
        $alert{$al->{id}}{resolved_time_stamp_in_usecs} = $al->{resolved_time_stamp_in_usecs};
    }

    my @sorted_alerts = sort { $b->{created_time_stamp_in_usecs} <=> $a->{created_time_stamp_in_usecs} } values %alert;
    $conf{$firstClusterId}{alerts} = encode_json(\@sorted_alerts) if defined $firstClusterId;

    # ===== EVENTS =====
    my @events_data;
    my $events = $nutanix->getEvents($timestamp_start, $api{$data->{type}}{events});
    for (@{$events->{entities} // []}) {
        my $event = $_;
        next if $event->{severity} eq "kAudit" || $event->{severity} eq "kInfo";

        my $cc = 0;
        my $dict;
        for (@{$event->{context_types} // []}) {
            $dict->{$_} = $event->{context_values}[$cc];
            $cc++;
        }

        my $message = $event->{message};
        for my $key (keys %{$dict // {}}) {
            $message =~ s/{$key}/$dict->{$key}/g;
        }

        push @events_data, {
            item_id => $event->{cluster_uuid},
            type    => "nutanix_event",
            time    => ceil($event->{created_time_stamp_in_usecs} / 1000),
            data    => [$event->{severity}, $message],
        };
    }

    $xormon->saveEvents(\@events_data);
    updateServiceData($xormon, 'timestamp', $timestamp_end - 300);
    $xormon->saveArchitecture(\@architecture);
    $xormon->saveConfJSON(\%conf);
    $xormon->saveStatus(\@hs);

    return 1;
}

# Synchronous VM perf processing (replaces async pattern from old code)
# Mirrors the exact logic from the VM ASYNC section (lines 1420-1477)
sub _process_vm_perf_sync {
    my ($self, $perf, $conf, $vmHost, $uuid, $ts_start, $ts_end, $data) = @_;
    my $nutanix = $self->{nutanix};

    my @divisionMetrics = ('controller_num_read_io', 'controller_num_write_io', 'controller_num_io',
                           'hypervisor_num_transmitted_bytes', 'hypervisor_num_received_bytes');

    for my $metrics_group (
        "controller_read_io_bandwidth_kBps,hypervisor_cpu_usage_ppm,controller_write_io_bandwidth_kBps,controller_io_bandwidth_kBps",
        "controller_avg_write_io_latency_usecs,controller_avg_read_io_latency_usecs,controller_avg_io_latency_usecs,memory_usage_ppm,guest.memory_usage_bytes",
        "controller_num_read_io,controller_num_write_io,controller_num_io,hypervisor_num_transmitted_bytes,hypervisor_num_received_bytes",
    ) {
        my $vmPerf = $nutanix->getVMPerf($uuid, $metrics_group, $ts_start, $ts_end, $data->{interval});

        for (@{$vmPerf->{"statsSpecificResponses"} // []}) {
            my $vmMetrics = $_;
            my $tmpTime = ceil($vmMetrics->{startTimeInUsecs} / 1000000);
            for (@{$vmMetrics->{values} // []}) {
                my $value = $_;
                $value = 0 if $value < 0;

                if ($vmMetrics->{metric} eq "hypervisor_cpu_usage_ppm") {
                    $perf->{nutanix}{vm}{$uuid}{$tmpTime}{cpu_utilization_cores} = ($conf->{$uuid}{cpu_count}) * ($value / 1000000);
                } elsif ($vmMetrics->{metric} eq "memory_usage_ppm") {
                    $perf->{nutanix}{vm}{$uuid}{$tmpTime}{memory_used} = ($conf->{$uuid}{memory}) * ($value / 1000000);
                    $perf->{nutanix}{vm}{$uuid}{$tmpTime}{memory_free} = ($conf->{$uuid}{memory}) * (1 - ($value / 1000000));
                }

                if (defined $dictionary{$vmMetrics->{metric}}) {
                    my $label = $dictionary{$vmMetrics->{metric}}{label};
                    if (defined $dictionary{$vmMetrics->{metric}}{division}) {
                        $perf->{nutanix}{vm}{$uuid}{$tmpTime}{$label} = $value / $dictionary{$vmMetrics->{metric}}{division};
                    } elsif (defined $dictionary{$vmMetrics->{metric}}{multiplication}) {
                        $perf->{nutanix}{vm}{$uuid}{$tmpTime}{$label} = $value * $dictionary{$vmMetrics->{metric}}{multiplication};
                    } else {
                        $perf->{nutanix}{vm}{$uuid}{$tmpTime}{$label} = $value;
                    }
                } else {
                    $perf->{nutanix}{vm}{$uuid}{$tmpTime}{$vmMetrics->{metric}} = $value;
                }

                if (grep { /^$vmMetrics->{metric}$/ } @divisionMetrics) {
                    $perf->{nutanix}{vm}{$uuid}{$tmpTime}{$dictionary{$vmMetrics->{metric}}{label}} =
                        $perf->{nutanix}{vm}{$uuid}{$tmpTime}{$dictionary{$vmMetrics->{metric}}{label}} / $data->{interval};
                }

                if ($vmMetrics->{metric} eq "hypervisor_cpu_usage_ppm" && defined $vmHost->{$uuid}) {
                    my $hostVmId = genHostVmId($vmHost->{$uuid}, $uuid);
                    $perf->{nutanix}{host_vm}{$hostVmId}{$tmpTime}{cpu_utilization_cores} = ($conf->{$uuid}{cpu_count}) * ($value / 1000000);
                    $perf->{nutanix}{host_vm}{$hostVmId}{$tmpTime}{cpu_utilization_percent} = $value / 10000;
                }

                $perf->{nutanix}{vm}{$uuid}{$tmpTime}{cpu_cores} = $conf->{$uuid}{cpu_count};
                $perf->{nutanix}{vm}{$uuid}{$tmpTime}{memory_total} = $conf->{$uuid}{memory};
                $tmpTime += $data->{interval};
            }
        }
    }
}

# Synchronous vdisk perf for v2 API responses
sub _process_vdisk_perf_sync_v2 {
    my ($self, $perf, $uuid, $ts_start, $ts_end, $data) = @_;
    my $nutanix = $self->{nutanix};
    my @divisionMetrics = ('controller_num_io', 'controller_num_write_io', 'controller_num_read_io');

    for my $metrics_group (
        "controller_read_io_bandwidth_kBps,controller_write_io_bandwidth_kBps,controller_avg_io_latency_usecs",
        "controller_num_io,controller_num_write_io,controller_num_read_io",
    ) {
        my $vdiskPerf = $nutanix->getVdiskPerf($uuid, $metrics_group, $ts_start, $ts_end, $data->{interval}, $api{$data->{type}}{vdisk});

        for (@{$vdiskPerf->{"stats_specific_responses"} // []}) {
            my $vdiskMetrics = $_;
            my $tmpTime = ceil($vdiskMetrics->{start_time_in_usecs} / 1000000);
            for (@{$vdiskMetrics->{values} // []}) {
                my $value = $_;
                $value = 0 if $value < 0;

                if (defined $dictionary{$vdiskMetrics->{metric}}) {
                    my $label = $dictionary{$vdiskMetrics->{metric}}{label};
                    if (defined $dictionary{$vdiskMetrics->{metric}}{division}) {
                        $perf->{nutanix}{vdisk}{$uuid}{$tmpTime}{$label} = $value / $dictionary{$vdiskMetrics->{metric}}{division};
                    } elsif (defined $dictionary{$vdiskMetrics->{metric}}{multiplication}) {
                        $perf->{nutanix}{vdisk}{$uuid}{$tmpTime}{$label} = $value * $dictionary{$vdiskMetrics->{metric}}{multiplication};
                    } else {
                        $perf->{nutanix}{vdisk}{$uuid}{$tmpTime}{$label} = $value;
                    }
                } else {
                    $perf->{nutanix}{vdisk}{$uuid}{$tmpTime}{$vdiskMetrics->{metric}} = $value;
                }

                if (grep { /^$vdiskMetrics->{metric}$/ } @divisionMetrics) {
                    $perf->{nutanix}{vdisk}{$uuid}{$tmpTime}{$dictionary{$vdiskMetrics->{metric}}{label}} =
                        $perf->{nutanix}{vdisk}{$uuid}{$tmpTime}{$dictionary{$vdiskMetrics->{metric}}{label}} / $data->{interval};
                }

                $tmpTime += $data->{interval};
            }
        }
    }
}

# Synchronous vdisk perf for v1 API responses
sub _process_vdisk_perf_sync_v1 {
    my ($self, $perf, $uuid, $ts_start, $ts_end, $data) = @_;
    my $nutanix = $self->{nutanix};
    my @divisionMetrics = ('controller_num_io', 'controller_num_write_io', 'controller_num_read_io');

    for my $metrics_group (
        "controller_read_io_bandwidth_kBps,controller_write_io_bandwidth_kBps,controller_avg_io_latency_usecs",
        "controller_num_io,controller_num_write_io,controller_num_read_io",
    ) {
        my $vdiskPerf = $nutanix->getVdiskPerf($uuid, $metrics_group, $ts_start, $ts_end, $data->{interval}, $api{$data->{type}}{vdisk});

        for (@{$vdiskPerf->{"statsSpecificResponses"} // []}) {
            my $vdiskMetrics = $_;
            my $tmpTime = ceil($vdiskMetrics->{startTimeInUsecs} / 1000000);
            for (@{$vdiskMetrics->{values} // []}) {
                my $value = $_;
                $value = 0 if $value < 0;

                if (defined $dictionary{$vdiskMetrics->{metric}}) {
                    my $label = $dictionary{$vdiskMetrics->{metric}}{label};
                    if (defined $dictionary{$vdiskMetrics->{metric}}{division}) {
                        $perf->{nutanix}{vdisk}{$uuid}{$tmpTime}{$label} = $value / $dictionary{$vdiskMetrics->{metric}}{division};
                    } elsif (defined $dictionary{$vdiskMetrics->{metric}}{multiplication}) {
                        $perf->{nutanix}{vdisk}{$uuid}{$tmpTime}{$label} = $value * $dictionary{$vdiskMetrics->{metric}}{multiplication};
                    } else {
                        $perf->{nutanix}{vdisk}{$uuid}{$tmpTime}{$label} = $value;
                    }
                } else {
                    $perf->{nutanix}{vdisk}{$uuid}{$tmpTime}{$vdiskMetrics->{metric}} = $value;
                }

                if (grep { /^$vdiskMetrics->{metric}$/ } @divisionMetrics) {
                    $perf->{nutanix}{vdisk}{$uuid}{$tmpTime}{$dictionary{$vdiskMetrics->{metric}}{label}} =
                        $perf->{nutanix}{vdisk}{$uuid}{$tmpTime}{$dictionary{$vdiskMetrics->{metric}}{label}} / $data->{interval};
                }

                $tmpTime += $data->{interval};
            }
        }
    }
}

1;
