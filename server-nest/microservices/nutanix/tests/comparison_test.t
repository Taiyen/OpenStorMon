#!/usr/bin/perl

# comparison_test.t - Compare old vs new Nutanix implementation outputs
#
# Usage:
#   NUTANIX_FIXTURES=./fixtures/central_test1 prove -v tests/comparison_test.t
#
# Requires captured API fixtures from capture_api.pl

use strict;
use warnings;

use Test::More;
use FindBin;
use lib "$FindBin::Bin/";
use lib "$FindBin::Bin/../";
use lib "$FindBin::Bin/../../../../perl-modules";
use JSON;
use POSIX qw(ceil);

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
use OldNutanixProcessor;
use nutanix_config qw(get_api_versions);
use Xormon;
use Nutanix;
use nutanix_context;

# Override Xormon::keepLastResponse to no-op in tests (it writes debug files to disk)
{
    no warnings 'redefine';
    *Xormon::keepLastResponse = sub { return 1; };
}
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

# ===== Setup =====
my $fixtures_dir = $ENV{NUTANIX_FIXTURES};
if (!$fixtures_dir) {
    plan skip_all => 'NUTANIX_FIXTURES env variable not set';
    exit 0;
}

if (!-d $fixtures_dir) {
    plan skip_all => "Fixtures directory does not exist: $fixtures_dir";
    exit 0;
}

my $metadata_file = "$fixtures_dir/metadata.json";
if (!-f $metadata_file) {
    plan skip_all => "metadata.json not found in $fixtures_dir";
    exit 0;
}

my $metadata = decode_json(read_file($metadata_file));
my $type = $metadata->{type};

diag "Fixtures: $fixtures_dir";
diag "Type: $type";
diag "Clusters: $metadata->{cluster_count}, Hosts: $metadata->{host_count}, VMs: $metadata->{vm_count}";

# Check if this is a type supported by old code
my $is_v4_only = ($type eq 'central_v4');
if ($is_v4_only) {
    diag "central_v4 type: running smoke test only (no old code comparison)";
}

# Common parameters
my $data = {
    hostcfg_id => 'test-001',
    type       => $type,
    host       => $metadata->{host},
    port       => $metadata->{port},
    protocol   => $metadata->{protocol} // 'https',
    interval   => $metadata->{interval} // 60,
    username   => 'test',
    password   => 'test',
    hostalias  => 'test-nutanix',
};

my $timestamps = {
    timestamp_start                     => $metadata->{timestamp_start},
    timestamp_end                       => $metadata->{timestamp_end},
    timestamp_start_cluster_node        => $metadata->{timestamp_start},
    timestamp_start_vm                  => $metadata->{timestamp_start},
    timestamp_start_disk_container_pool => $metadata->{timestamp_start},
    timestamp_start_vdisk               => $metadata->{timestamp_start},
};

# ===== Run OLD implementation =====
my ($old_perf, $old_arch, $old_conf, $old_events);

if (!$is_v4_only) {
    subtest 'old implementation runs without errors' => sub {
        my $old_xormon = MockXormon->new({});
        my $old_nutanix = MockNutanix->new($fixtures_dir);

        my $old_processor = OldNutanixProcessor->new($old_xormon, $old_nutanix, $data, $timestamps);

        eval { $old_processor->process() };
        ok(!$@, "old processor completed without errors") or diag "Error: $@";

        $old_perf   = $old_xormon->get_merged_perf();
        $old_arch   = $old_xormon->get_architecture();
        $old_conf   = $old_xormon->get_conf();
        $old_events = $old_xormon->get_events();
    };
}

# ===== Run NEW implementation =====
my ($new_perf, $new_arch, $new_conf, $new_events);

subtest 'new implementation runs without errors' => sub {
    my $new_xormon = MockXormon->new({});
    my $mock_nutanix = MockNutanix->new($fixtures_dir);

    # Create a mock logger that does nothing
    my $logger = MockLogger->new();

    # Create MockAsync for VM/vdisk async perf processing
    my $mock_async = MockAsync->new($mock_nutanix);

    # Create context
    my $ctx = nutanix_context->new({
        xormon                              => $new_xormon,
        nutanix                             => $mock_nutanix,
        logger                              => $logger,
        async                               => $mock_async,
        data                                => $data,
        type                                => $type,
        hostcfg_id                          => $data->{hostcfg_id},
        interval                            => $data->{interval},
        timestamp_start                     => $timestamps->{timestamp_start},
        timestamp_end                       => $timestamps->{timestamp_end},
        timestamp_start_cluster_node        => $timestamps->{timestamp_start_cluster_node},
        timestamp_start_vm                  => $timestamps->{timestamp_start_vm},
        timestamp_start_disk_container_pool => $timestamps->{timestamp_start_disk_container_pool},
        timestamp_start_vdisk               => $timestamps->{timestamp_start_vdisk},
        service_data                        => {},
    });

    eval {
        # Process all entities in the same order as nutanix-service.pl
        nutanix_cluster->new($ctx)->process();
        my $has_data = nutanix_host->new($ctx)->process();

        # Save cluster & host perf (same as main code)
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

        # Save architecture & conf
        $ctx->save_architecture();
        $ctx->save_conf();
    };
    ok(!$@, "new processor completed without errors") or diag "Error: $@";

    $new_perf   = $new_xormon->get_merged_perf();
    $new_arch   = $new_xormon->get_architecture();
    $new_conf   = $new_xormon->get_conf();
    $new_events = $new_xormon->get_events();
};

# ===== Comparison (only for non-v4 types) =====
if (!$is_v4_only) {

    # --- Architecture Comparison ---
    subtest 'architecture comparison' => sub {
        my @old_sorted = sort { $a->{item_id} cmp $b->{item_id} } @{$old_arch};
        my @new_sorted = sort { $a->{item_id} cmp $b->{item_id} } @{$new_arch};

        # Filter out known differences: new implementation may have host_vm entries
        # that old doesn't have (or vice versa depending on conditions)
        my @old_no_host_vm = grep { $_->{subsystem} ne 'host_vm' } @old_sorted;
        my @new_no_host_vm = grep { $_->{subsystem} ne 'host_vm' } @new_sorted;

        is(scalar(@old_no_host_vm), scalar(@new_no_host_vm),
            "architecture entry count matches (excluding host_vm)")
            or diag "OLD: " . scalar(@old_no_host_vm) . " entries, NEW: " . scalar(@new_no_host_vm) . " entries";

        # Build lookup by item_id for detailed comparison
        my %old_by_id = map { $_->{item_id} => $_ } @old_no_host_vm;
        my %new_by_id = map { $_->{item_id} => $_ } @new_no_host_vm;

        # Check for missing/extra entries
        my @missing_in_new = grep { !exists $new_by_id{$_} } keys %old_by_id;
        my @extra_in_new   = grep { !exists $old_by_id{$_} } keys %new_by_id;

        is(scalar(@missing_in_new), 0, "no architecture entries missing in new")
            or diag "Missing in NEW: " . join(", ", @missing_in_new);
        is(scalar(@extra_in_new), 0, "no extra architecture entries in new")
            or diag "Extra in NEW: " . join(", ", @extra_in_new);

        # Per-entry comparison
        my $mismatches = 0;
        for my $id (sort keys %old_by_id) {
            next unless exists $new_by_id{$id};
            my $old_entry = $old_by_id{$id};
            my $new_entry = $new_by_id{$id};

            if ($old_entry->{label} ne ($new_entry->{label} // '')) {
                diag "  arch $id label: OLD='$old_entry->{label}' NEW='" . ($new_entry->{label} // '') . "'";
                $mismatches++;
            }
            if ($old_entry->{subsystem} ne ($new_entry->{subsystem} // '')) {
                diag "  arch $id subsystem: OLD='$old_entry->{subsystem}' NEW='" . ($new_entry->{subsystem} // '') . "'";
                $mismatches++;
            }

            # Compare sorted parents
            my @old_parents = sort @{$old_entry->{parents} // []};
            my @new_parents = sort @{$new_entry->{parents} // []};
            my $old_p = join(",", @old_parents);
            my $new_p = join(",", @new_parents);
            if ($old_p ne $new_p) {
                diag "  arch $id parents: OLD=[$old_p] NEW=[$new_p]";
                $mismatches++;
            }
        }
        is($mismatches, 0, "all architecture entries match");
    };

    # --- Conf Comparison ---
    subtest 'conf comparison' => sub {
        my @old_uuids = sort keys %{$old_conf};
        my @new_uuids = sort keys %{$new_conf};

        # Known differences to skip:
        # - 'alerts' key contains JSON with timestamps that may differ
        # - 'hs' key contains health status JSON

        my $mismatches = 0;
        my $compared = 0;

        for my $uuid (@old_uuids) {
            next unless exists $new_conf->{$uuid};

            for my $key (sort keys %{$old_conf->{$uuid}}) {
                # Skip known-different keys
                next if $key eq 'alerts';
                next if $key eq 'hs';
                # Old code stores some fields that new doesn't
                next if $key eq 'attached_volume_group_id';
                next if $key eq 'capacity_used_logical';

                my $old_val = $old_conf->{$uuid}{$key};
                my $new_val = $new_conf->{$uuid}{$key};

                # Skip if both are undefined/empty
                next if !defined $old_val && !defined $new_val;
                next if (defined $old_val && $old_val eq '') && !defined $new_val;
                next if !defined $old_val && (defined $new_val && $new_val eq '');

                $compared++;

                if (!defined $new_val) {
                    diag "  conf $uuid.$key: OLD='" . ($old_val // '') . "' NEW=<undef>";
                    $mismatches++;
                    next;
                }

                if (!defined $old_val) {
                    diag "  conf $uuid.$key: OLD=<undef> NEW='$new_val'";
                    $mismatches++;
                    next;
                }

                # Numeric comparison with tolerance (exclude IP-like strings)
                if (_is_numeric($old_val) && _is_numeric($new_val) && $old_val !~ /\..*\./) {
                    if (abs($old_val - $new_val) > 0.01) {
                        diag "  conf $uuid.$key: OLD=$old_val NEW=$new_val (diff=" . abs($old_val - $new_val) . ")";
                        $mismatches++;
                    }
                } else {
                    if ("$old_val" ne "$new_val") {
                        diag "  conf $uuid.$key: OLD='$old_val' NEW='$new_val'";
                        $mismatches++;
                    }
                }
            }
        }

        diag "Compared $compared conf values across " . scalar(@old_uuids) . " entities";
        is($mismatches, 0, "all conf values match (within tolerance)");
    };

    # --- Perf Comparison ---
    subtest 'perf comparison' => sub {
        my $mismatches = 0;
        my $total_points = 0;

        for my $hw_type (sort keys %{$old_perf}) {
            for my $subsystem (sort keys %{$old_perf->{$hw_type}}) {
                for my $uuid (sort keys %{$old_perf->{$hw_type}{$subsystem}}) {
                    for my $ts (sort keys %{$old_perf->{$hw_type}{$subsystem}{$uuid}}) {
                        for my $metric (sort keys %{$old_perf->{$hw_type}{$subsystem}{$uuid}{$ts}}) {
                            $total_points++;

                            my $old_val = $old_perf->{$hw_type}{$subsystem}{$uuid}{$ts}{$metric};
                            my $new_val = $new_perf->{$hw_type}{$subsystem}{$uuid}{$ts}{$metric};

                            if (!defined $new_val) {
                                if ($mismatches < 20) {
                                    diag "  perf $subsystem/$uuid/$ts/$metric: OLD=$old_val NEW=<undef>";
                                }
                                $mismatches++;
                                next;
                            }

                            if (_is_numeric($old_val) && _is_numeric($new_val)) {
                                my $tolerance = abs($old_val) > 1 ? abs($old_val) * 0.001 : 0.001;
                                if (abs($old_val - $new_val) > $tolerance) {
                                    if ($mismatches < 20) {
                                        diag "  perf $subsystem/$uuid/$ts/$metric: OLD=$old_val NEW=$new_val";
                                    }
                                    $mismatches++;
                                }
                            } else {
                                if ("$old_val" ne "$new_val") {
                                    if ($mismatches < 20) {
                                        diag "  perf $subsystem/$uuid/$ts/$metric: OLD='$old_val' NEW='$new_val'";
                                    }
                                    $mismatches++;
                                }
                            }
                        }
                    }
                }
            }
        }

        diag "Compared $total_points perf data points";
        is($mismatches, 0, "all perf values match (within tolerance)")
            or diag "Total mismatches: $mismatches out of $total_points points";

        # Also check for extra data points in new that old doesn't have
        my $extra_points = 0;
        for my $hw_type (sort keys %{$new_perf}) {
            for my $subsystem (sort keys %{$new_perf->{$hw_type}}) {
                # Skip host_vm subsystem (known difference)
                next if $subsystem eq 'host_vm';

                for my $uuid (sort keys %{$new_perf->{$hw_type}{$subsystem}}) {
                    for my $ts (sort keys %{$new_perf->{$hw_type}{$subsystem}{$uuid}}) {
                        for my $metric (sort keys %{$new_perf->{$hw_type}{$subsystem}{$uuid}{$ts}}) {
                            if (!defined $old_perf->{$hw_type}{$subsystem}{$uuid}{$ts}{$metric}) {
                                $extra_points++;
                                if ($extra_points <= 10) {
                                    diag "  EXTRA in new: $subsystem/$uuid/$ts/$metric = "
                                        . $new_perf->{$hw_type}{$subsystem}{$uuid}{$ts}{$metric};
                                }
                            }
                        }
                    }
                }
            }
        }
        is($extra_points, 0, "no unexpected extra perf data in new implementation")
            or diag "Total extra data points: $extra_points";
    };

    # --- Events Comparison ---
    subtest 'events comparison' => sub {
        my @old_events_sorted = sort { ($a->{time} // 0) <=> ($b->{time} // 0) } @{$old_events};
        my @new_events_sorted = sort { ($a->{time} // 0) <=> ($b->{time} // 0) } @{$new_events};

        is(scalar(@old_events_sorted), scalar(@new_events_sorted),
            "event count matches")
            or diag "OLD: " . scalar(@old_events_sorted) . " events, NEW: " . scalar(@new_events_sorted);

        my $mismatches = 0;
        my $count = scalar(@old_events_sorted) < scalar(@new_events_sorted)
            ? scalar(@old_events_sorted)
            : scalar(@new_events_sorted);

        for my $i (0 .. $count - 1) {
            my $old_ev = $old_events_sorted[$i];
            my $new_ev = $new_events_sorted[$i];

            if (($old_ev->{time} // 0) != ($new_ev->{time} // 0)) {
                diag "  event[$i] time: OLD=$old_ev->{time} NEW=$new_ev->{time}";
                $mismatches++;
            }
            if (($old_ev->{item_id} // '') ne ($new_ev->{item_id} // '')) {
                diag "  event[$i] item_id: OLD=$old_ev->{item_id} NEW=$new_ev->{item_id}";
                $mismatches++;
            }
        }
        is($mismatches, 0, "all events match");
    };

} else {
    # v4-only smoke test
    subtest 'v4 smoke test - architecture generated' => sub {
        ok(scalar(@{$new_arch}) > 0, "architecture has entries: " . scalar(@{$new_arch}));
    };

    subtest 'v4 smoke test - conf generated' => sub {
        ok(scalar(keys %{$new_conf}) > 0, "conf has entries: " . scalar(keys %{$new_conf}));
    };

    subtest 'v4 smoke test - perf generated' => sub {
        my $has_perf = exists $new_perf->{nutanix} && scalar(keys %{$new_perf->{nutanix}}) > 0;
        ok($has_perf, "perf has data");
    };
}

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
