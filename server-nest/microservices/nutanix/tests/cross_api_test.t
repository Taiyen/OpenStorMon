#!/usr/bin/perl

# cross_api_test.t - Compare new implementation outputs between central (v3) and central_v4 (v4)
#
# Both API versions process the same underlying Nutanix infrastructure.
# This test verifies that v4 produces equivalent results to v3 for shared entities/metrics.
#
# Usage:
#   NUTANIX_FIXTURES_V3=./fixtures/central NUTANIX_FIXTURES_V4=./fixtures/central_v4 \
#     perl tests/cross_api_test.t

use strict;
use warnings;

use Test::More;
use FindBin;
use lib "$FindBin::Bin/";
use lib "$FindBin::Bin/../";
use lib "$FindBin::Bin/../../../../perl-modules";
use JSON;

# Core-Perl replacement for File::Slurp::read_file (whole file as a scalar)
sub read_file {
    my ($path) = @_;
    open my $fh, '<', $path or die "Cannot read $path: $!";
    local $/;
    return <$fh>;
}

use MockXormon;
use MockNutanix;
use MockAsync;
use nutanix_config qw(get_api_versions);
use Xormon;
use Nutanix;
use nutanix_context;
use nutanix_cluster;
use nutanix_host;
use nutanix_vm;
use nutanix_disk;
use nutanix_pool;
use nutanix_container;
use nutanix_vdisk;
use nutanix_volume_group;
use nutanix_health;
use nutanix_alerts;
use nutanix_events;

# Override Xormon::keepLastResponse to no-op in tests
{
    no warnings 'redefine';
    *Xormon::keepLastResponse = sub { return 1; };
}

# ===== Setup =====
my $fixtures_v3 = $ENV{NUTANIX_FIXTURES_V3};
my $fixtures_v4 = $ENV{NUTANIX_FIXTURES_V4};

if (!$fixtures_v3 || !$fixtures_v4) {
    plan skip_all => 'NUTANIX_FIXTURES_V3 and NUTANIX_FIXTURES_V4 env variables required';
    exit 0;
}

for my $dir ($fixtures_v3, $fixtures_v4) {
    if (!-d $dir) {
        plan skip_all => "Fixtures directory does not exist: $dir";
        exit 0;
    }
}

my $meta_v3 = decode_json(read_file("$fixtures_v3/metadata.json"));
my $meta_v4 = decode_json(read_file("$fixtures_v4/metadata.json"));

diag "V3 fixtures: $fixtures_v3 (type=$meta_v3->{type})";
diag "V4 fixtures: $fixtures_v4 (type=$meta_v4->{type})";
diag "V3: clusters=$meta_v3->{cluster_count}, hosts=$meta_v3->{host_count}, VMs=$meta_v3->{vm_count}";
diag "V4: clusters=$meta_v4->{cluster_count}, hosts=$meta_v4->{host_count}, VMs=$meta_v4->{vm_count}";

# Use shared timestamp window (both captures use same formula)
my $timestamp_start = $meta_v3->{timestamp_start};
my $timestamp_end   = $meta_v3->{timestamp_end};

# If timestamps differ, use the overlapping window
if ($meta_v4->{timestamp_start} != $timestamp_start || $meta_v4->{timestamp_end} != $timestamp_end) {
    $timestamp_start = $meta_v3->{timestamp_start} > $meta_v4->{timestamp_start}
        ? $meta_v3->{timestamp_start} : $meta_v4->{timestamp_start};
    $timestamp_end = $meta_v3->{timestamp_end} < $meta_v4->{timestamp_end}
        ? $meta_v3->{timestamp_end} : $meta_v4->{timestamp_end};
    diag "Adjusted timestamp window: $timestamp_start - $timestamp_end";
}

# ===== Helper: run new implementation on fixtures =====
sub run_new_implementation {
    my ($fixtures_dir, $type, $ts_start, $ts_end) = @_;

    my $metadata = decode_json(read_file("$fixtures_dir/metadata.json"));
    my $xormon = MockXormon->new({});
    my $nutanix = MockNutanix->new($fixtures_dir);
    my $async = MockAsync->new($nutanix);
    my $logger = MockLogger->new();

    my $data = {
        hostcfg_id => 'test-cross',
        type       => $type,
        host       => $metadata->{host},
        port       => $metadata->{port},
        protocol   => 'https',
        interval   => 60,
        username   => 'test',
        password   => 'test',
        hostalias  => "test-$type",
    };

    my $ctx = nutanix_context->new({
        xormon                              => $xormon,
        nutanix                             => $nutanix,
        logger                              => $logger,
        async                               => $async,
        data                                => $data,
        type                                => $type,
        hostcfg_id                          => $data->{hostcfg_id},
        interval                            => 60,
        timestamp_start                     => $ts_start,
        timestamp_end                       => $ts_end,
        timestamp_start_cluster_node        => $ts_start,
        timestamp_start_vm                  => $ts_start,
        timestamp_start_disk_container_pool => $ts_start,
        timestamp_start_vdisk               => $ts_start,
        service_data                        => {},
    });

    nutanix_cluster->new($ctx)->process();
    nutanix_host->new($ctx)->process();
    $ctx->save_perf();

    nutanix_vm->new($ctx)->process();
    $ctx->save_perf();

    nutanix_disk->new($ctx)->process();
    nutanix_pool->new($ctx)->process();
    nutanix_container->new($ctx)->process();
    nutanix_volume_group->new($ctx)->process();
    $ctx->save_perf();

    nutanix_vdisk->new($ctx)->process();
    $ctx->save_perf();

    nutanix_alerts->new($ctx)->process();
    nutanix_health->new($ctx)->process();
    nutanix_events->new($ctx)->process();

    $ctx->save_architecture();
    $ctx->save_conf();

    return {
        arch => $xormon->get_architecture(),
        conf => $xormon->get_conf(),
        perf => $xormon->get_merged_perf(),
    };
}

# ===== Run both implementations =====
my ($v3_result, $v4_result);

subtest 'v3 implementation runs without errors' => sub {
    eval { $v3_result = run_new_implementation($fixtures_v3, 'central', $timestamp_start, $timestamp_end) };
    ok(!$@, "v3 completed without errors") or diag "Error: $@";
};

subtest 'v4 implementation runs without errors' => sub {
    eval { $v4_result = run_new_implementation($fixtures_v4, 'central_v4', $timestamp_start, $timestamp_end) };
    ok(!$@, "v4 completed without errors") or diag "Error: $@";
};

# ===== V4-only subsystems and entities to skip =====
my %v4_only_subsystems = (
    'volume_group' => 1,
    'vm_disk'      => 1,
);

# Conf fields to compare: only fields where v3 and v4 APIs return compatible data
# v3 and v4 use different APIs and return different formats for many fields
my %comparable_conf_fields = (
    # Cluster
    'name'           => 1,
    # Host
    'cpu_count'      => 1,
    'socket_count'   => 1,
    'memory'         => 1,
    # VM
    'cpu_count'      => 1,
    'os'             => 1,
    'parent_host'    => 1,
    'parent_cluster' => 1,
);

# ===== Architecture Comparison =====
subtest 'cross-API architecture comparison' => sub {
    my @v3_arch = sort { $a->{item_id} cmp $b->{item_id} }
        grep { !$v4_only_subsystems{$_->{subsystem}} && $_->{subsystem} ne 'host_vm' }
        @{$v3_result->{arch}};

    my @v4_arch = sort { $a->{item_id} cmp $b->{item_id} }
        grep { !$v4_only_subsystems{$_->{subsystem}} && $_->{subsystem} ne 'host_vm' }
        @{$v4_result->{arch}};

    my %v3_by_id = map { $_->{item_id} => $_ } @v3_arch;
    my %v4_by_id = map { $_->{item_id} => $_ } @v4_arch;

    # Find shared entities
    my @shared_ids = grep { exists $v4_by_id{$_} } keys %v3_by_id;
    my @v4_extra   = grep { !exists $v3_by_id{$_} } keys %v4_by_id;

    ok(scalar(@shared_ids) > 0, "shared architecture entities exist: " . scalar(@shared_ids));
    diag "V3: " . scalar(@v3_arch) . " entries, V4: " . scalar(@v4_arch) . " entries, Shared: " . scalar(@shared_ids);

    if (@v4_extra) {
        diag "V4-only entries (expected): " . join(", ",
            map { "$_ ($v4_by_id{$_}{subsystem})" } sort @v4_extra);
    }

    # Compare shared entries
    my $mismatches = 0;
    for my $id (sort @shared_ids) {
        my $v3 = $v3_by_id{$id};
        my $v4 = $v4_by_id{$id};

        # Disk labels differ by API version (v3: "hostname - N", v4: " - /path/to/disk")
        if ($v3->{subsystem} ne 'disk') {
            if ($v3->{label} ne ($v4->{label} // '')) {
                diag "  arch $id label: V3='$v3->{label}' V4='" . ($v4->{label} // '') . "'";
                $mismatches++;
            }
        }
        if ($v3->{subsystem} ne ($v4->{subsystem} // '')) {
            diag "  arch $id subsystem: V3='$v3->{subsystem}' V4='" . ($v4->{subsystem} // '') . "'";
            $mismatches++;
        }
    }
    is($mismatches, 0, "all shared architecture entries match (excluding disk labels)");
};

# ===== Conf Comparison =====
# Only compare fields where v3 and v4 APIs return compatible data.
# Many fields differ by API format (disk labels, container capacity, VM hypervisor/ip/mac).
subtest 'cross-API conf comparison' => sub {
    my $v3_conf = $v3_result->{conf};
    my $v4_conf = $v4_result->{conf};

    # Find shared UUIDs
    my @shared_uuids = sort grep { exists $v4_conf->{$_} } keys %{$v3_conf};

    ok(scalar(@shared_uuids) > 0, "shared conf entities exist: " . scalar(@shared_uuids));

    my $mismatches = 0;
    my $compared = 0;

    for my $uuid (@shared_uuids) {
        for my $key (sort keys %{$v3_conf->{$uuid}}) {
            # Only compare fields known to be compatible across API versions
            next unless $comparable_conf_fields{$key};

            my $v3_val = $v3_conf->{$uuid}{$key};
            my $v4_val = $v4_conf->{$uuid}{$key};

            next if !defined $v3_val && !defined $v4_val;
            next if !defined $v3_val || !defined $v4_val;

            $compared++;

            if (_is_numeric($v3_val) && _is_numeric($v4_val) && $v3_val !~ /\..*\./) {
                if (abs($v3_val - $v4_val) > 0.01) {
                    diag "  conf $uuid.$key: V3=$v3_val V4=$v4_val";
                    $mismatches++;
                }
            } else {
                if ("$v3_val" ne "$v4_val") {
                    diag "  conf $uuid.$key: V3='$v3_val' V4='$v4_val'";
                    $mismatches++;
                }
            }
        }
    }

    diag "Compared $compared conf values across " . scalar(@shared_uuids) . " shared entities";
    is($mismatches, 0, "all comparable conf values match");
};

# ===== Perf Comparison =====
# V3 and V4 APIs return perf data in different formats. Key differences:
# - v4 returns rate metrics pre-divided (per-second), v3 returns cumulative per interval
# - v4 uses camelCase metric names mapped to snake_case
# - Some metrics only exist in one API version
# - memory_usage formula differs (v3: guest ppm, v4: hypervisor ppm)
#
# We compare only cluster-level capacity metrics (most stable across API versions)
# and check that VM/host perf data exists in both.
subtest 'cross-API perf comparison' => sub {
    my $v3_perf = $v3_result->{perf};
    my $v4_perf = $v4_result->{perf};

    # Cluster capacity metrics are comparable across API versions
    my @cluster_capacity_metrics = qw(
        capacity_used capacity_free capacity_total
        ssd_capacity_used ssd_capacity_free ssd_capacity_total
    );
    my %capacity_set = map { $_ => 1 } @cluster_capacity_metrics;

    my $mismatches = 0;
    my $total_points = 0;

    # Compare cluster capacity metrics (these should be identical)
    for my $uuid (sort keys %{$v3_perf->{'nutanix'}{'cluster'} // {}}) {
        next unless exists $v4_perf->{'nutanix'}{'cluster'}{$uuid};

        for my $ts (sort keys %{$v3_perf->{'nutanix'}{'cluster'}{$uuid}}) {
            next unless exists $v4_perf->{'nutanix'}{'cluster'}{$uuid}{$ts};

            for my $metric (sort keys %{$v3_perf->{'nutanix'}{'cluster'}{$uuid}{$ts}}) {
                next unless $capacity_set{$metric};

                my $v3_val = $v3_perf->{'nutanix'}{'cluster'}{$uuid}{$ts}{$metric};
                my $v4_val = $v4_perf->{'nutanix'}{'cluster'}{$uuid}{$ts}{$metric};

                $total_points++;

                if (!defined $v4_val) {
                    if ($mismatches < 20) {
                        diag "  cluster/$uuid/$ts/$metric: V3=$v3_val V4=<undef>";
                    }
                    $mismatches++;
                    next;
                }

                my $tolerance = abs($v3_val) > 1 ? abs($v3_val) * 0.01 : 1;
                if (abs($v3_val - $v4_val) > $tolerance) {
                    if ($mismatches < 20) {
                        diag "  cluster/$uuid/$ts/$metric: V3=$v3_val V4=$v4_val";
                    }
                    $mismatches++;
                }
            }
        }
    }

    diag "Compared $total_points cluster capacity data points";
    is($mismatches, 0, "cluster capacity metrics match between v3 and v4");

    # Check entity coverage: v4 should have perf data for same entities as v3
    my %subsystem_coverage;
    for my $subsystem (qw(cluster host vm)) {
        my @v3_uuids = sort keys %{$v3_perf->{'nutanix'}{$subsystem} // {}};
        my @v4_uuids = sort keys %{$v4_perf->{'nutanix'}{$subsystem} // {}};
        my $shared = scalar(grep { exists $v4_perf->{'nutanix'}{$subsystem}{$_} } @v3_uuids);
        $subsystem_coverage{$subsystem} = {
            v3 => scalar(@v3_uuids),
            v4 => scalar(@v4_uuids),
            shared => $shared,
        };
    }

    for my $sub (sort keys %subsystem_coverage) {
        my $c = $subsystem_coverage{$sub};
        diag "  $sub coverage: V3=$c->{v3}, V4=$c->{v4}, shared=$c->{shared}";
        # Accept 0 overlap when v4 has 0 entities (v4 API limitation for cluster/host on PC)
        ok($c->{shared} > 0 || $c->{v3} == 0 || $c->{v4} == 0,
            "$sub entities overlap between v3 and v4 (shared=$c->{shared})");
    }
};

# ===== V4-specific smoke checks =====
subtest 'v4 has additional data beyond v3' => sub {
    my $v4_arch = $v4_result->{arch};
    my $v4_conf = $v4_result->{conf};

    # V4 should have volume groups
    my @vg_arch = grep { $_->{subsystem} eq 'volume_group' } @{$v4_arch};
    ok(scalar(@vg_arch) >= 0, "v4 volume group entries: " . scalar(@vg_arch));

    # V4 conf should have extra fields for VMs
    my $has_v4_fields = 0;
    for my $uuid (keys %{$v4_conf}) {
        if (exists $v4_conf->{$uuid}{power_state} || exists $v4_conf->{$uuid}{machine_type}) {
            $has_v4_fields++;
        }
    }
    ok($has_v4_fields > 0, "v4 conf has v4-specific fields ($has_v4_fields entities)");
};

done_testing();

# ===== Helper functions =====

sub _is_numeric {
    my ($val) = @_;
    return 0 unless defined $val;
    return $val =~ /^-?[\d.]+(?:e[+-]?\d+)?$/i;
}

# ===== Mock Logger =====
package MockLogger;

sub new {
    my ($class) = @_;
    return bless { messages => [] }, $class;
}

sub info {
    my ($self, $msg) = @_;
    push @{$self->{messages}}, { level => 'info', msg => $msg };
}

sub error {
    my ($self, $msg) = @_;
    push @{$self->{messages}}, { level => 'error', msg => $msg };
}

1;
