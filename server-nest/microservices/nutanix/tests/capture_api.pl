#!/usr/bin/perl

# capture_api.pl - Capture Nutanix API responses to JSON fixtures
#
# Usage:
#   perl capture_api.pl \
#     --host 10.0.0.1 --port 9440 \
#     --user admin --pass secret \
#     --type central \
#     --output ./fixtures/central_test1/
#
# Captures all API responses needed for comparison tests into JSON files.

use strict;
use warnings;

use FindBin;
use lib "$FindBin::Bin/../";
use lib "$FindBin::Bin/../../../../perl-modules";

use Nutanix;
use JSON;
use Getopt::Long;
use File::Path qw(make_path);
use POSIX qw(ceil);
use Time::Piece;
use Data::Dumper;

# Load config module for API versions
use nutanix_config qw(get_api_versions get_page_max);

my ($host, $port, $user, $pass, $type, $output, $protocol);
$port = 9440;
$protocol = 'https';

GetOptions(
    'host=s'     => \$host,
    'port=i'     => \$port,
    'user=s'     => \$user,
    'pass=s'     => \$pass,
    'type=s'     => \$type,
    'output=s'   => \$output,
    'protocol=s' => \$protocol,
) or die "Usage: $0 --host HOST --port PORT --user USER --pass PASS --type TYPE --output DIR\n";

die "Missing required parameter --host\n" unless $host;
die "Missing required parameter --user\n" unless $user;
die "Missing required parameter --pass\n" unless $pass;
die "Missing required parameter --type\n" unless $type;
die "Missing required parameter --output\n" unless $output;

my $api_versions = get_api_versions($type);
die "Invalid deployment type: $type\n" unless $api_versions;

# Create output directory
make_path($output) unless -d $output;

my $page_max = get_page_max();

# Calculate timestamps (same logic as nutanix-service.pl)
my $timestamp_end = time() - 180;
my $timestamp_start = $timestamp_end - 1200;  # 20 minutes of data

$timestamp_start = $timestamp_start - ($timestamp_start % 60) - 180;
$timestamp_end = $timestamp_end - ($timestamp_end % 60);

if ($timestamp_end - $timestamp_start > 3600) {
    $timestamp_start = $timestamp_end - 3600;
}

my $interval = 60;

print "=== Nutanix API Capture ===\n";
print "Host: $host:$port\n";
print "Type: $type\n";
print "Output: $output\n";
print "Timestamp range: $timestamp_start - $timestamp_end\n";
print "\n";

my $nutanix = Nutanix->new($protocol, $host, $port, $user, $pass);

# Verify connectivity
my $auth_ok = $nutanix->authTest($api_versions->{cluster});
die "Auth test failed! Check credentials.\n" unless $auth_ok;
print "Auth test: OK\n\n";

my $total_files = 0;

sub save_json {
    my ($filename, $data) = @_;
    my $path = "$output/$filename";
    open(my $fh, '>', $path) or die "Cannot write $path: $!\n";
    print $fh encode_json($data // {});
    close($fh);
    $total_files++;
    print "  Saved: $filename\n";
}

sub sanitize_metrics {
    my ($metrics) = @_;
    my $key = $metrics;
    $key =~ s/[.,]/_/g;
    $key = substr($key, 0, 60);
    return $key;
}

# ===== CLUSTERS =====
print "Capturing clusters...\n";
my $cluster_api = $api_versions->{cluster};
my $clusters = $nutanix->getClusters($cluster_api);
save_json("clusters_${cluster_api}_page1.json", $clusters);

# Extract cluster UUIDs for perf capture
my @cluster_uuids;
my @cluster_entities;
if ($cluster_api eq 'v4') {
    @cluster_entities = @{$clusters->{data} // []};
    @cluster_uuids = map { $_->{extId} } @cluster_entities;
} elsif ($cluster_api eq 'v3') {
    @cluster_entities = @{$clusters->{entities} // []};
    @cluster_uuids = map { $_->{metadata}{uuid} } @cluster_entities;
} elsif ($cluster_api eq 'v2') {
    @cluster_entities = @{$clusters->{entities} // []};
    @cluster_uuids = map { $_->{uuid} } @cluster_entities;
} elsif ($cluster_api eq 'v1') {
    @cluster_entities = @{$clusters->{entities} // []};
    @cluster_uuids = map { $_->{uuid} } @cluster_entities;
}

print "  Found " . scalar(@cluster_uuids) . " clusters\n";

# Cluster perf
for my $uuid (@cluster_uuids) {
    # For v3: perf uses v2 API
    my $perf_api = ($cluster_api eq 'v3') ? 'v2' : $cluster_api;

    if ($perf_api eq 'v4') {
        my $perf = $nutanix->getClusterPerf($uuid, '', $timestamp_start, $timestamp_end, $interval, 'v4');
        my $mk = sanitize_metrics('v4_all');
        save_json("cluster_perf_${uuid}_${mk}.json", $perf);
    } else {
        for my $metrics_group (
            "storage.usage_bytes,storage.free_bytes,storage.capacity_bytes",
            "storage_tier.ssd.usage_bytes,storage_tier.ssd.free_bytes,storage_tier.ssd.capacity_bytes",
        ) {
            my $perf = $nutanix->getClusterPerf($uuid, $metrics_group, $timestamp_start, $timestamp_end, $interval, $perf_api);
            my $mk = sanitize_metrics($metrics_group);
            save_json("cluster_perf_${uuid}_${mk}.json", $perf);
        }
    }
}

# ===== HOSTS =====
print "\nCapturing hosts...\n";
my $host_api = $api_versions->{host};
my $page = 1;
my @host_uuids;
my @host_entities_all;

while (1) {
    my $nodes = $nutanix->getNodes($host_api, $page_max, $page);
    save_json("nodes_${host_api}_page${page}.json", $nodes);

    my @entities;
    if ($host_api eq 'v4') {
        @entities = @{$nodes->{data} // []};
    } else {
        @entities = @{$nodes->{entities} // []};
    }

    push @host_entities_all, @entities;
    last if scalar(@entities) == 0;

    # Extract UUIDs
    for my $h (@entities) {
        if ($host_api eq 'v4') {
            push @host_uuids, $h->{extId} if defined $h->{extId};
        } elsif ($host_api eq 'v3') {
            push @host_uuids, $h->{metadata}{uuid} if defined $h->{metadata}{uuid};
        } else {
            push @host_uuids, $h->{uuid} if defined $h->{uuid};
        }
    }

    # Pagination check
    if ($host_api eq 'v4') {
        last if scalar(@entities) < 100;
    } elsif ($host_api eq 'v3') {
        last if ($nodes->{metadata}{total_matches} // 0) <= $page * $page_max;
    } elsif ($host_api eq 'v2') {
        last if ($nodes->{metadata}{total_entities} // 0) <= $page * $page_max;
    } else {
        last if ($nodes->{metadata}{totalEntities} // 0) <= $page * $page_max;
    }
    $page++;
}

print "  Found " . scalar(@host_uuids) . " hosts\n";

# Host perf
for my $uuid (@host_uuids) {
    if ($host_api eq 'v4') {
        # Need cluster_uuid for v4 node perf - find it from entity data
        my ($h_entity) = grep { ($_->{extId} // '') eq $uuid } @host_entities_all;
        my $cluster_uuid = $h_entity->{cluster}{extId} // '';
        my $perf = $nutanix->getNodePerf($uuid, '', $timestamp_start, $timestamp_end, $interval, 'v4', $cluster_uuid);
        my $mk = sanitize_metrics('v4_all');
        save_json("node_perf_${uuid}_${mk}.json", $perf);
    } else {
        my $metrics = "hypervisor_cpu_usage_ppm,hypervisor_memory_usage_ppm,storage.usage_bytes,storage.free_bytes,storage.capacity_bytes";
        my $perf = $nutanix->getNodePerf($uuid, $metrics, $timestamp_start, $timestamp_end, $interval, $host_api);
        my $mk = sanitize_metrics($metrics);
        save_json("node_perf_${uuid}_${mk}.json", $perf);
    }
}

# ===== VMs =====
print "\nCapturing VMs...\n";
my $vm_api = $api_versions->{vm};
$page = 1;
my @vm_uuids;
my @vm_entities_all;

while (1) {
    my $vms = $nutanix->getVMs($vm_api, $page_max, $page);
    save_json("vms_${vm_api}_page${page}.json", $vms);

    my @entities;
    if ($vm_api eq 'v4') {
        @entities = @{$vms->{data} // []};
    } else {
        @entities = @{$vms->{entities} // []};
    }

    push @vm_entities_all, @entities;
    last if scalar(@entities) == 0;

    for my $vm (@entities) {
        if ($vm_api eq 'v4') {
            push @vm_uuids, $vm->{extId} if defined $vm->{extId};
        } elsif ($vm_api eq 'v3') {
            push @vm_uuids, $vm->{metadata}{uuid} if defined $vm->{metadata}{uuid};
        } else {
            push @vm_uuids, $vm->{uuid} if defined $vm->{uuid};
        }
    }

    # Pagination check
    if ($vm_api eq 'v4') {
        last if scalar(@entities) < 100;
    } elsif ($vm_api eq 'v3') {
        last if ($vms->{metadata}{total_matches} // 0) < $page * $page_max;
        last if ($vms->{metadata}{length} // 0) == 0;
    } elsif ($vm_api eq 'v2') {
        last if ($vms->{metadata}{total_entities} // 0) < $page * $page_max;
        last if ($vms->{metadata}{start_index} // 0) == -1;
    } else {
        last if ($vms->{metadata}{totalEntities} // 0) < $page * $page_max;
        last if ($vms->{metadata}{startIndex} // 0) == -1;
    }
    $page++;
}

print "  Found " . scalar(@vm_uuids) . " VMs\n";

# VM perf - capture all 3 metrics batches per VM
for my $uuid (@vm_uuids) {
    if ($vm_api eq 'v4') {
        my $perf = $nutanix->getVMPerf($uuid, '', $timestamp_start, $timestamp_end, $interval, 'v4');
        my $mk = sanitize_metrics('v4_all');
        save_json("vm_perf_${uuid}_${mk}.json", $perf);
    } else {
        for my $metrics_group (
            "controller_read_io_bandwidth_kBps,hypervisor_cpu_usage_ppm,controller_write_io_bandwidth_kBps,controller_io_bandwidth_kBps",
            "controller_avg_write_io_latency_usecs,controller_avg_read_io_latency_usecs,controller_avg_io_latency_usecs,memory_usage_ppm,guest.memory_usage_bytes",
            "controller_num_read_io,controller_num_write_io,controller_num_io,hypervisor_num_transmitted_bytes,hypervisor_num_received_bytes",
        ) {
            my $perf = $nutanix->getVMPerf($uuid, $metrics_group, $timestamp_start, $timestamp_end, $interval);
            my $mk = sanitize_metrics($metrics_group);
            save_json("vm_perf_${uuid}_${mk}.json", $perf);
        }
    }
}

# VM disks (v4 only)
if ($vm_api eq 'v4') {
    print "\nCapturing VM disks (v4)...\n";
    for my $uuid (@vm_uuids) {
        my $vm_disks = $nutanix->getVMDisks($uuid);
        save_json("vm_disks_${uuid}.json", $vm_disks);

        my @disk_entities = @{$vm_disks->{data} // []};
        for my $disk (@disk_entities) {
            my $disk_uuid = $disk->{extId};
            next unless defined $disk_uuid;
            my $disk_perf = $nutanix->getVMDiskPerf($uuid, $disk_uuid, $timestamp_start, $timestamp_end, $interval);
            save_json("vm_disk_perf_${uuid}_${disk_uuid}.json", $disk_perf);
        }
    }
}

# ===== DISKS =====
print "\nCapturing disks...\n";
my $disk_api = $api_versions->{disk};
$page = 1;
my @disk_uuids;

while (1) {
    my $disks = $nutanix->getDisks($disk_api, $page_max, $page);
    save_json("disks_${disk_api}_page${page}.json", $disks);

    my @entities;
    if ($disk_api eq 'v4') {
        @entities = @{$disks->{data} // []};
    } else {
        @entities = @{$disks->{entities} // []};
    }

    last if scalar(@entities) == 0;

    for my $d (@entities) {
        if ($disk_api eq 'v4') {
            push @disk_uuids, $d->{extId} if defined $d->{extId};
        } elsif ($disk_api eq 'v2' || $disk_api eq 'v3') {
            push @disk_uuids, $d->{disk_uuid} if defined $d->{disk_uuid};
        } else {
            push @disk_uuids, $d->{diskUuid} if defined $d->{diskUuid};
        }
    }

    if ($disk_api eq 'v4') {
        last if scalar(@entities) < 100;
    } elsif ($disk_api eq 'v2' || $disk_api eq 'v3') {
        last if ($disks->{metadata}{total_entities} // 0) <= $page * $page_max;
        last if ($disks->{metadata}{start_index} // 0) == -1;
    } else {
        last if ($disks->{metadata}{totalEntities} // 0) <= $page * $page_max;
        last if ($disks->{metadata}{startIndex} // 0) == -1;
    }
    $page++;
}

print "  Found " . scalar(@disk_uuids) . " disks\n";

# Disk perf
for my $uuid (@disk_uuids) {
    if ($disk_api eq 'v4') {
        my $perf = $nutanix->getDiskPerf($uuid, '', $timestamp_start, $timestamp_end, $interval, 'v4');
        my $mk = sanitize_metrics('v4_all');
        save_json("disk_perf_${uuid}_${mk}.json", $perf);
    } else {
        for my $metrics_group (
            "read_io_bandwidth_kBps,write_io_bandwidth_kBps,avg_io_latency_usecs,storage.capacity_bytes",
            "num_io,num_write_io,num_read_io,storage.usage_bytes,storage.free_bytes",
        ) {
            my $perf = $nutanix->getDiskPerf($uuid, $metrics_group, $timestamp_start, $timestamp_end, $interval, $disk_api);
            my $mk = sanitize_metrics($metrics_group);
            save_json("disk_perf_${uuid}_${mk}.json", $perf);
        }
    }
}

# ===== STORAGE CONTAINERS =====
print "\nCapturing storage containers...\n";
my $container_api = $api_versions->{container};
my $containers = $nutanix->getStorageContainers($container_api);
save_json("containers_${container_api}_page1.json", $containers);

my @container_uuids;
if ($container_api eq 'v4') {
    @container_uuids = map { $_->{extId} } @{$containers->{data} // []};
} elsif ($container_api eq 'v2' || $container_api eq 'v3') {
    @container_uuids = map { $_->{storage_container_uuid} } @{$containers->{entities} // []};
} else {
    @container_uuids = map { $_->{containerUuid} } @{$containers->{entities} // []};
}

print "  Found " . scalar(@container_uuids) . " containers\n";

# Container perf
for my $uuid (@container_uuids) {
    if ($container_api eq 'v4') {
        my $perf = $nutanix->getStorageContainerPerf($uuid, '', $timestamp_start, $timestamp_end, $interval, 'v4');
        my $mk = sanitize_metrics('v4_all');
        save_json("container_perf_${uuid}_${mk}.json", $perf);
    } else {
        for my $metrics_group (
            "controller_read_io_bandwidth_kBps,controller_write_io_bandwidth_kBps,controller_avg_io_latency_usecs",
            "controller_num_io,controller_num_write_io,controller_num_read_io",
        ) {
            my $perf_api = ($container_api eq 'v1') ? 'v1' : $container_api;
            my $perf = $nutanix->getStorageContainerPerf($uuid, $metrics_group, $timestamp_start, $timestamp_end, $interval, $perf_api);
            my $mk = sanitize_metrics($metrics_group);
            save_json("container_perf_${uuid}_${mk}.json", $perf);
        }
    }
}

# ===== STORAGE POOLS =====
print "\nCapturing storage pools...\n";
my $pools = $nutanix->getStoragePools($api_versions->{pool});
save_json("pools_v1.json", $pools);

my @pool_uuids = map { $_->{storagePoolUuid} } @{$pools->{entities} // []};
print "  Found " . scalar(@pool_uuids) . " pools\n";

for my $uuid (@pool_uuids) {
    for my $metrics_group (
        "read_io_bandwidth_kBps,write_io_bandwidth_kBps,avg_io_latency_usecs",
        "num_io,num_write_io,num_read_io",
    ) {
        my $perf = $nutanix->getStoragePoolPerf($uuid, $metrics_group, $timestamp_start, $timestamp_end, $interval, 'v1');
        my $mk = sanitize_metrics($metrics_group);
        save_json("pool_perf_${uuid}_${mk}.json", $perf);
    }
}

# ===== VOLUME GROUPS (v4 only) =====
if ($api_versions->{volume_group} && $api_versions->{volume_group} eq 'v4') {
    print "\nCapturing volume groups (v4)...\n";
    my $vg = $nutanix->getVolumeGroups('v4', 100, 1);
    save_json("volume_groups_v4_page1.json", $vg);

    my @vg_uuids = map { $_->{extId} } @{$vg->{data} // []};
    print "  Found " . scalar(@vg_uuids) . " volume groups\n";

    for my $uuid (@vg_uuids) {
        my $perf = $nutanix->getVolumeGroupPerf($uuid, $timestamp_start, $timestamp_end, $interval, 'v4');
        save_json("volume_group_perf_${uuid}.json", $perf);
    }
}

# ===== VIRTUAL DISKS =====
print "\nCapturing virtual disks...\n";
my $vdisk_api = $api_versions->{vdisk};
# Vdisks always use v2 (or v1), even when configured as v4
my $vdisk_actual_api = ($vdisk_api eq 'v4' || $vdisk_api eq 'v3') ? 'v2' : $vdisk_api;
$page = 1;
my @vdisk_uuids;

while (1) {
    my $vdisks = $nutanix->getVdisks($vdisk_api, $page_max, $page);
    save_json("vdisks_${vdisk_actual_api}_page${page}.json", $vdisks);

    my @entities = @{$vdisks->{entities} // []};
    last if scalar(@entities) == 0;

    for my $vd (@entities) {
        push @vdisk_uuids, $vd->{uuid} if defined $vd->{uuid};
    }

    if ($vdisk_actual_api eq 'v2') {
        last if ($vdisks->{metadata}{total_entities} // 0) <= $page * $page_max;
        last if ($vdisks->{metadata}{start_index} // 0) == -1;
    } else {
        last if ($vdisks->{metadata}{totalEntities} // 0) <= $page * $page_max;
        last if ($vdisks->{metadata}{startIndex} // 0) == -1;
    }
    $page++;
}

print "  Found " . scalar(@vdisk_uuids) . " virtual disks\n";

# Vdisk perf
for my $uuid (@vdisk_uuids) {
    for my $metrics_group (
        "controller_read_io_bandwidth_kBps,controller_write_io_bandwidth_kBps,controller_avg_io_latency_usecs",
        "controller_num_io,controller_num_write_io,controller_num_read_io",
    ) {
        my $perf = $nutanix->getVdiskPerf($uuid, $metrics_group, $timestamp_start, $timestamp_end, $interval, $vdisk_api);
        my $mk = sanitize_metrics($metrics_group);
        save_json("vdisk_perf_${uuid}_${mk}.json", $perf);
    }
}

# ===== HEALTH =====
print "\nCapturing health data...\n";
my $health_summary = $nutanix->getHealthSummary();
save_json("health_summary.json", $health_summary);

for my $item (qw(vms hosts clusters)) {
    my $health = $nutanix->getItemHealth($item);
    save_json("health_${item}.json", $health);
}

# Health checks (fetch individual check details for non-Good items)
my $health_check_all = $nutanix->getHealthCheck('');
save_json("health_check_.json", $health_check_all);

# ===== EVENTS & ALERTS =====
print "\nCapturing events and alerts...\n";

# For central_v4, capture both v4 and v2 responses
if ($api_versions->{events} eq 'v4') {
    # Capture v4 events directly (bypass fallback)
    my $events_v4 = eval {
        my $start_iso = gmtime($timestamp_start)->datetime . 'Z';
        my $raw = $nutanix->restCallv4("prism/v4.0.a2/config/events?\$startTime=$start_iso&\$limit=100&\$page=0");
        $raw ? JSON::decode_json($raw) : {};
    };
    $events_v4 = {} if $@;
    save_json("events_v4.json", $events_v4);
    print "  Events v4: " . (exists $events_v4->{data} ? scalar(@{$events_v4->{data}}) . " items" : "no data key (endpoint may not exist)") . "\n";
}

# Always capture v2 events (for fallback/comparison)
my $events_v2 = Nutanix::decode_json_eval($nutanix->restCallv2("events/?start_time_in_usecs=" . $timestamp_start . "000000", " ", "GET"));
save_json("events.json", ref($events_v2) ? $events_v2 : {});

if ($api_versions->{alerts} eq 'v4') {
    # Capture v4 alerts directly (bypass fallback)
    my $alerts_start = time() - 172800;
    my $alerts_v4 = eval {
        my $start_iso = gmtime($alerts_start)->datetime . 'Z';
        my $raw = $nutanix->restCallv4("prism/v4.0.a2/config/alerts?\$startTime=$start_iso&\$limit=100&\$page=0");
        $raw ? JSON::decode_json($raw) : {};
    };
    $alerts_v4 = {} if $@;
    save_json("alerts_v4.json", $alerts_v4);
    print "  Alerts v4: " . (exists $alerts_v4->{data} ? scalar(@{$alerts_v4->{data}}) . " items" : "no data key (endpoint may not exist)") . "\n";
}

# Always capture v2 alerts (for fallback/comparison)
my $alerts_start = time() - 172800;  # last 2 days
my $alerts_v2 = Nutanix::decode_json_eval($nutanix->restCallv2("alerts/?start_time_in_usecs=" . $alerts_start . "000000", " ", "GET"));
save_json("alerts.json", ref($alerts_v2) ? $alerts_v2 : {});

# ===== METADATA =====
print "\nSaving metadata...\n";
my $metadata = {
    host             => $host,
    port             => $port,
    type             => $type,
    protocol         => $protocol,
    timestamp_start  => $timestamp_start,
    timestamp_end    => $timestamp_end,
    interval         => $interval,
    capture_time     => time(),
    capture_date     => scalar(localtime()),
    api_versions     => $api_versions,
    cluster_count    => scalar(@cluster_uuids),
    host_count       => scalar(@host_uuids),
    vm_count         => scalar(@vm_uuids),
    disk_count       => scalar(@disk_uuids),
    container_count  => scalar(@container_uuids),
    pool_count       => scalar(@pool_uuids),
    vdisk_count      => scalar(@vdisk_uuids),
};
save_json("metadata.json", $metadata);

print "\n=== Capture complete ===\n";
print "Total files: $total_files\n";
print "Output directory: $output\n";
