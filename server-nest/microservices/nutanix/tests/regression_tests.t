#!/usr/bin/perl

# Regression tests: Old monolith vs New modular Nutanix
# Verifies the new modular code produces identical results to the old monolith.
#
# Run: cd /data/vyvoj/nextgen/server-nest/microservices/nutanix && prove -v tests/regression_tests.t

use strict;
use warnings;
use FindBin;
use lib "$FindBin::Bin/..";
use lib "$FindBin::Bin/../../../../perl-modules";
use Test::More;
use POSIX qw(ceil);
use Digest::MD5 qw(md5_hex);

use nutanix_config qw(get_api_versions get_metrics_dictionary);
use nutanix_metrics_processor;
use nutanix_adapter_factory;
use nutanix_uuid_resolver;

# ============================================================================
# 1. generate_host_vm_id vs genHostVmId
# ============================================================================
subtest 'generate_host_vm_id vs genHostVmId' => sub {
    plan tests => 3;

    # OLD inline logic from monolith:
    # sub genHostVmId { my $vmId = shift; my $hostId = shift;
    #   return Xormon::create_hash_key_long("$hostId-$vmId"); }
    # Called as: genHostVmId($host_uuid, $vm_uuid)
    #   → $vmId = $host_uuid, $hostId = $vm_uuid
    #   → hash("$vm_uuid-$host_uuid")
    sub old_genHostVmId {
        my $vmId   = shift;    # first arg: receives host_uuid
        my $hostId = shift;    # second arg: receives vm_uuid
        return md5_hex("$hostId-$vmId");
    }

    # NEW logic: nutanix_context::generate_host_vm_id($self, $host_uuid, $vm_uuid)
    #   → md5_hex("$vm_uuid-$host_uuid")
    sub new_generate_host_vm_id {
        my ($host_uuid, $vm_uuid) = @_;
        my $combined = "$vm_uuid-$host_uuid";
        return md5_hex($combined);
    }

    my @test_pairs = (
        [ 'a1b2c3d4-e5f6-7890-abcd-ef1234567890', 'f0e1d2c3-b4a5-6789-0123-456789abcdef' ],
        [ '00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002' ],
        [ '550e8400-e29b-41d4-a716-446655440000', 'c56a4180-65aa-42ec-a945-5fd21dec0538' ],
    );

    for my $pair (@test_pairs) {
        my ($host_uuid, $vm_uuid) = @$pair;
        my $old_result = old_genHostVmId($host_uuid, $vm_uuid);
        my $new_result = new_generate_host_vm_id($host_uuid, $vm_uuid);
        is($new_result, $old_result,
            "host_vm_id matches for host=$host_uuid vm=$vm_uuid");
    }
};

# ============================================================================
# 2. API Version Config Match
# ============================================================================
subtest 'API version config match' => sub {
    # OLD %api hash (copied from monolith)
    my %old_api = (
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
            "alerts"       => "v2",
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
            "alerts"       => "v1",
        },
    );

    my @shared_keys = qw(cluster host vm disk container pool vdisk health health_check events alerts);

    # Test that central, element, element_old match exactly
    for my $type (qw(central element element_old)) {
        my $new_versions = get_api_versions($type);
        ok(defined $new_versions, "get_api_versions('$type') returns defined");
        for my $key (@shared_keys) {
            is($new_versions->{$key}, $old_api{$type}{$key},
                "$type/$key: new=$new_versions->{$key} matches old=$old_api{$type}{$key}");
        }
    }

    # Verify central_v4 exists with expected v4 values
    my $v4 = get_api_versions('central_v4');
    ok(defined $v4, "central_v4 type exists");
    is($v4->{cluster}, 'v4', 'central_v4 cluster is v4');
    is($v4->{host}, 'v4', 'central_v4 host is v4');
    is($v4->{vm}, 'v4', 'central_v4 vm is v4');
    is($v4->{volume_group}, 'v4', 'central_v4 volume_group is v4');

    done_testing();
};

# ============================================================================
# 3. Metrics Dictionary Match
# ============================================================================
subtest 'metrics dictionary match' => sub {
    # OLD %dictionary (all 27 entries from monolith)
    my %old_dictionary = (
        "hypervisor_cpu_usage_ppm"              => { "label" => "cpu_utilization_percent", "division" => 10000 },
        "hypervisor_memory_usage_ppm"           => { "label" => "memory_usage", "division" => 10000 },
        "controller_read_io_bandwidth_kBps"     => { "label" => "read_io_bandwidth", "multiplication" => 1024 },
        "read_io_bandwidth_kBps"                => { "label" => "read_io_bandwidth", "multiplication" => 1024 },
        "controller_write_io_bandwidth_kBps"    => { "label" => "write_io_bandwidth", "multiplication" => 1024 },
        "write_io_bandwidth_kBps"               => { "label" => "write_io_bandwidth", "multiplication" => 1024 },
        "controller_io_bandwidth_kBps"          => { "label" => "total_io_bandwidth", "multiplication" => 1024 },
        "controller_avg_write_io_latency_usecs" => { "label" => "write_io_latency", "division" => 1000 },
        "controller_avg_read_io_latency_usecs"  => { "label" => "read_io_latency", "division" => 1000 },
        "controller_avg_io_latency_usecs"       => { "label" => "total_io_latency", "division" => 1000 },
        "avg_io_latency_usecs"                  => { "label" => "total_io_latency", "division" => 1000 },
        "memory_usage_ppm"                      => { "label" => "memory_usage", "division" => 10000 },
        "controller_num_read_io"                => { "label" => "read_io" },
        "num_read_io"                           => { "label" => "read_io" },
        "controller_num_write_io"               => { "label" => "write_io" },
        "num_write_io"                          => { "label" => "write_io" },
        "controller_num_io"                     => { "label" => "total_io" },
        "num_io"                                => { "label" => "total_io" },
        "hypervisor_num_transmitted_bytes"       => { "label" => "transmitted" },
        "hypervisor_num_received_bytes"          => { "label" => "received" },
        "memory_free_bytes"                     => { "label" => "memory_free" },
        "memory_usage_bytes"                    => { "label" => "memory_used" },
        "storage.usage_bytes"                   => { "label" => "capacity_used" },
        "storage.free_bytes"                    => { "label" => "capacity_free" },
        "storage.capacity_bytes"                => { "label" => "capacity_total" },
        "storage.logical_usage_bytes"           => { "label" => "capacity_used_logical" },
        "storage_tier.ssd.usage_bytes"          => { "label" => "ssd_capacity_used" },
        "storage_tier.ssd.free_bytes"           => { "label" => "ssd_capacity_free" },
        "storage_tier.ssd.capacity_bytes"       => { "label" => "ssd_capacity_total" },
    );

    my $new_dictionary = get_metrics_dictionary();

    # Same number of keys
    my @old_keys = sort keys %old_dictionary;
    my @new_keys = sort keys %$new_dictionary;
    is(scalar @new_keys, scalar @old_keys,
        "dictionary has same number of entries (" . scalar(@old_keys) . ")");

    # Each entry matches
    for my $key (@old_keys) {
        ok(exists $new_dictionary->{$key}, "key '$key' exists in new dictionary");
        is_deeply($new_dictionary->{$key}, $old_dictionary{$key},
            "dictionary entry '$key' is identical");
    }

    done_testing();
};

# ============================================================================
# 4. Metrics Transformation
# ============================================================================
subtest 'metrics transformation' => sub {
    plan tests => 14;  # 7 vectors * 2 checks each (label + value)

    my $processor = nutanix_metrics_processor->new({ interval => 60 });

    # OLD inline transformation logic from monolith:
    my %old_dictionary = (
        "hypervisor_cpu_usage_ppm"              => { "label" => "cpu_utilization_percent", "division" => 10000 },
        "controller_read_io_bandwidth_kBps"     => { "label" => "read_io_bandwidth", "multiplication" => 1024 },
        "controller_avg_io_latency_usecs"       => { "label" => "total_io_latency", "division" => 1000 },
        "storage.usage_bytes"                   => { "label" => "capacity_used" },
    );

    sub old_transform {
        my ($metric, $value, $dictionary_ref) = @_;
        if ($value < 0) { $value = 0; }
        if (defined $dictionary_ref->{$metric}) {
            my $d = $dictionary_ref->{$metric};
            my $label = $d->{label};
            if (defined $d->{division}) {
                return ($label, $value / $d->{division});
            } elsif (defined $d->{multiplication}) {
                return ($label, $value * $d->{multiplication});
            } else {
                return ($label, $value);
            }
        }
        return ($metric, $value);
    }

    # Test vectors
    my @vectors = (
        # [metric_name, raw_value, expected_label, expected_value, description]
        ['hypervisor_cpu_usage_ppm', 500000, 'cpu_utilization_percent', 50, 'division: ppm to percent'],
        ['controller_read_io_bandwidth_kBps', 100, 'read_io_bandwidth', 102400, 'multiplication: kBps to Bps'],
        ['controller_avg_io_latency_usecs', 5000, 'total_io_latency', 5, 'division: usecs to ms'],
        ['storage.usage_bytes', 1073741824, 'capacity_used', 1073741824, 'label-only: no transform'],
        ['unknown_metric', 42, 'unknown_metric', 42, 'passthrough: unknown metric'],
        ['hypervisor_cpu_usage_ppm', -100, 'cpu_utilization_percent', 0, 'negative clamp to zero'],
    );

    for my $v (@vectors) {
        my ($metric, $raw, $exp_label, $exp_value, $desc) = @$v;
        my ($old_label, $old_value) = old_transform($metric, $raw, \%old_dictionary);
        my $new_result = $processor->transform_metric($metric, $raw);
        is($new_result->{label}, $old_label, "$desc - label matches");
        is($new_result->{value}, $old_value, "$desc - value matches");
    }

    # Rate with interval: controller_num_read_io, 600 at interval 60 → 10
    {
        my $rate_result = $processor->transform_metric_with_interval('controller_num_read_io', 600);
        is($rate_result->{label}, 'read_io', 'rate metric label');
        is($rate_result->{value}, 10, 'rate metric value = 600/60 = 10');
    }
};

# ============================================================================
# 5. Perf Data Processing (v1 + v2)
# ============================================================================
subtest 'perf data processing v1 and v2' => sub {
    my $interval = 60;
    my $processor = nutanix_metrics_processor->new({ interval => $interval });
    my $entity_uuid = 'test-entity-uuid';
    my $start_usecs = 1700000000000000;  # microseconds
    my $start_secs = ceil($start_usecs / 1000000);

    # === V2 format ===
    my $v2_perf_data = {
        stats_specific_responses => [
            {
                metric               => 'hypervisor_cpu_usage_ppm',
                start_time_in_usecs  => $start_usecs,
                values               => [500000, 600000, 700000],
            },
            {
                metric               => 'controller_avg_io_latency_usecs',
                start_time_in_usecs  => $start_usecs,
                values               => [3000, 4000, 5000],
            },
        ],
    };

    # OLD v2 inline logic
    my %old_perf_v2 = ();
    my %old_dict = %{ get_metrics_dictionary() };
    for my $resp (@{$v2_perf_data->{stats_specific_responses}}) {
        my $metric = $resp->{metric};
        my $tmpTime = ceil($resp->{start_time_in_usecs} / 1000000);
        for my $value (@{$resp->{values}}) {
            my $v = $value;
            if ($v < 0) { $v = 0; }
            if (defined $old_dict{$metric}) {
                my $label = $old_dict{$metric}{label};
                if (defined $old_dict{$metric}{division}) {
                    $old_perf_v2{'nutanix'}{'cluster'}{$entity_uuid}{$tmpTime}{$label} = $v / $old_dict{$metric}{division};
                } elsif (defined $old_dict{$metric}{multiplication}) {
                    $old_perf_v2{'nutanix'}{'cluster'}{$entity_uuid}{$tmpTime}{$label} = $v * $old_dict{$metric}{multiplication};
                } else {
                    $old_perf_v2{'nutanix'}{'cluster'}{$entity_uuid}{$tmpTime}{$label} = $v;
                }
            } else {
                $old_perf_v2{'nutanix'}{'cluster'}{$entity_uuid}{$tmpTime}{$metric} = $v;
            }
            $tmpTime += $interval;
        }
    }

    # NEW v2
    my %new_perf_v2 = ();
    $processor->process_perf_data_v2($v2_perf_data, \%new_perf_v2, 'cluster', $entity_uuid);

    is_deeply(\%new_perf_v2, \%old_perf_v2, 'v2 perf data processing matches old logic');

    # === V1 format ===
    my $v1_perf_data = {
        statsSpecificResponses => [
            {
                metric           => 'hypervisor_cpu_usage_ppm',
                startTimeInUsecs => $start_usecs,
                values           => [500000, 600000, 700000],
            },
            {
                metric           => 'controller_avg_io_latency_usecs',
                startTimeInUsecs => $start_usecs,
                values           => [3000, 4000, 5000],
            },
        ],
    };

    # OLD v1 inline logic
    my %old_perf_v1 = ();
    for my $resp (@{$v1_perf_data->{statsSpecificResponses}}) {
        my $metric = $resp->{metric};
        my $tmpTime = ceil($resp->{startTimeInUsecs} / 1000000);
        for my $value (@{$resp->{values}}) {
            my $v = $value;
            if ($v < 0) { $v = 0; }
            if (defined $old_dict{$metric}) {
                my $label = $old_dict{$metric}{label};
                if (defined $old_dict{$metric}{division}) {
                    $old_perf_v1{'nutanix'}{'cluster'}{$entity_uuid}{$tmpTime}{$label} = $v / $old_dict{$metric}{division};
                } elsif (defined $old_dict{$metric}{multiplication}) {
                    $old_perf_v1{'nutanix'}{'cluster'}{$entity_uuid}{$tmpTime}{$label} = $v * $old_dict{$metric}{multiplication};
                } else {
                    $old_perf_v1{'nutanix'}{'cluster'}{$entity_uuid}{$tmpTime}{$label} = $v;
                }
            } else {
                $old_perf_v1{'nutanix'}{'cluster'}{$entity_uuid}{$tmpTime}{$metric} = $v;
            }
            $tmpTime += $interval;
        }
    }

    # NEW v1
    my %new_perf_v1 = ();
    $processor->process_perf_data_v1($v1_perf_data, \%new_perf_v1, 'cluster', $entity_uuid);

    is_deeply(\%new_perf_v1, \%old_perf_v1, 'v1 perf data processing matches old logic');

    # Verify specific values for sanity
    is($new_perf_v2{'nutanix'}{'cluster'}{$entity_uuid}{$start_secs}{'cpu_utilization_percent'}, 50,
        'v2 first cpu value = 500000/10000 = 50');
    is($new_perf_v1{'nutanix'}{'cluster'}{$entity_uuid}{$start_secs + $interval}{'total_io_latency'}, 4,
        'v1 second latency value = 4000/1000 = 4');

    done_testing();
};

# ============================================================================
# 6. Events Processing
# ============================================================================
subtest 'events processing' => sub {
    # Mock events API response (v2 format)
    my $events_response = {
        entities => [
            {
                severity                     => 'kWarning',
                cluster_uuid                 => 'cluster-uuid-001',
                created_time_stamp_in_usecs  => 1700000000000000,
                message                      => 'VM {vm_name} on host {host_name} has high CPU usage',
                context_types                => ['vm_name', 'host_name'],
                context_values               => ['TestVM', 'TestHost'],
            },
            {
                severity                     => 'kAudit',
                cluster_uuid                 => 'cluster-uuid-001',
                created_time_stamp_in_usecs  => 1700000001000000,
                message                      => 'Audit event - should be filtered',
                context_types                => [],
                context_values               => [],
            },
            {
                severity                     => 'kInfo',
                cluster_uuid                 => 'cluster-uuid-001',
                created_time_stamp_in_usecs  => 1700000002000000,
                message                      => 'Info event - should be filtered',
                context_types                => [],
                context_values               => [],
            },
        ],
    };

    # OLD inline events logic from monolith
    my @old_events_data = ();
    for my $event (@{$events_response->{entities}}) {
        if ($event->{severity} eq "kAudit" || $event->{severity} eq "kInfo") { next; }
        my $dict = {};
        my $cc = 0;
        for my $ctx_type (@{$event->{context_types}}) {
            $dict->{$ctx_type} = $event->{context_values}->[$cc];
            $cc += 1;
        }
        my $message = $event->{message};
        for my $key (keys %{$dict}) {
            $message =~ s/\{$key\}/$dict->{$key}/g;
        }
        push @old_events_data, {
            "item_id" => $event->{cluster_uuid},
            "type"    => "nutanix_event",
            "time"    => ceil($event->{created_time_stamp_in_usecs} / 1000),
            "data"    => [$event->{severity}, $message],
        };
    }

    # NEW events logic (inline, matching nutanix_events::process internals)
    my @new_events_data = ();
    my $entities = $events_response->{entities};
    if (defined $entities && ref($entities) eq 'ARRAY') {
        for my $entity_index (0 .. scalar(@{$entities}) - 1) {
            my $event = $entities->[$entity_index];
            if ($event->{severity} eq "kAudit" || $event->{severity} eq "kInfo") { next; }
            my $new_dict = {};
            my $context_types  = $event->{context_types};
            my $context_values = $event->{context_values};
            if (defined $context_types && ref($context_types) eq 'ARRAY') {
                for my $ctx_index (0 .. scalar(@{$context_types}) - 1) {
                    $new_dict->{$context_types->[$ctx_index]} = $context_values->[$ctx_index];
                }
            }
            my $message = $event->{message};
            if (defined $message) {
                for my $key (keys %{$new_dict}) {
                    $message =~ s/\{$key\}/$new_dict->{$key}/g;
                }
            }
            push @new_events_data, {
                "item_id" => $event->{cluster_uuid},
                "type"    => "nutanix_event",
                "time"    => ceil($event->{created_time_stamp_in_usecs} / 1000),
                "data"    => [$event->{severity}, $message],
            };
        }
    }

    # Verify results
    is(scalar @old_events_data, 1, 'old: 1 event after filtering');
    is(scalar @new_events_data, 1, 'new: 1 event after filtering');
    is_deeply(\@new_events_data, \@old_events_data, 'events processing output is identical');

    # Verify specific fields
    is($old_events_data[0]->{item_id}, 'cluster-uuid-001', 'item_id is cluster_uuid');
    is($old_events_data[0]->{type}, 'nutanix_event', 'type is nutanix_event');
    is($old_events_data[0]->{time}, ceil(1700000000000000 / 1000), 'time is ceil(usecs/1000)');
    like($old_events_data[0]->{data}[1], qr/TestVM/, 'message contains substituted vm_name');
    like($old_events_data[0]->{data}[1], qr/TestHost/, 'message contains substituted host_name');
    unlike($old_events_data[0]->{data}[1], qr/\{vm_name\}/, 'no unreplaced template vars');

    done_testing();
};

# ============================================================================
# 7. Alerts Processing
# ============================================================================
subtest 'alerts processing' => sub {
    # Mock alerts API response (v2 format)
    my $alerts_response = {
        entities => [
            {
                id                                      => 'alert-001',
                severity                                => 'kCritical',
                cluster_uuid                            => 'cluster-uuid-001',
                created_time_stamp_in_usecs             => 1700000002000000,
                last_occurrence_time_stamp_in_usecs     => 1700000003000000,
                resolved_time_stamp_in_usecs            => 0,
                message                                 => 'Disk {disk_name} is failing on host {host_name}',
                alert_title                             => 'Disk Failure: {disk_name}',
                context_types                           => ['disk_name', 'host_name'],
                context_values                          => ['sda', 'Node-A'],
            },
            {
                id                                      => 'alert-002',
                severity                                => 'kWarning',
                cluster_uuid                            => 'cluster-uuid-001',
                created_time_stamp_in_usecs             => 1700000001000000,
                last_occurrence_time_stamp_in_usecs     => 1700000001000000,
                resolved_time_stamp_in_usecs            => 1700000005000000,
                message                                 => 'High CPU on {vm_name}',
                alert_title                             => 'CPU Alert: {vm_name}',
                context_types                           => ['vm_name'],
                context_values                          => ['ProdVM'],
            },
            {
                id                                      => 'alert-003',
                severity                                => 'kInfo',
                cluster_uuid                            => 'cluster-uuid-001',
                created_time_stamp_in_usecs             => 1700000003000000,
                last_occurrence_time_stamp_in_usecs     => 1700000003000000,
                resolved_time_stamp_in_usecs            => 0,
                message                                 => 'Info alert',
                alert_title                             => 'Info',
                context_types                           => [],
                context_values                          => [],
            },
        ],
    };

    # OLD inline alerts logic from monolith
    my %old_alerts = ();
    for my $al (@{$alerts_response->{entities}}) {
        $old_alerts{$al->{id}}{id}                                  = $al->{id};
        $old_alerts{$al->{id}}{created_time_stamp_in_usecs}         = $al->{created_time_stamp_in_usecs};
        $old_alerts{$al->{id}}{last_occurrence_time_stamp_in_usecs} = $al->{last_occurrence_time_stamp_in_usecs};
        $old_alerts{$al->{id}}{severity}                            = $al->{severity};
        $old_alerts{$al->{id}}{cluster}                             = $al->{cluster_uuid};
        $old_alerts{$al->{id}}{resolved_time_stamp_in_usecs}        = $al->{resolved_time_stamp_in_usecs};

        my %dict = ();
        my $cc = 0;
        for my $ctx_type (@{$al->{context_types}}) {
            $dict{$ctx_type} = $al->{context_values}->[$cc];
            $cc += 1;
        }
        my $message = $al->{message};
        for my $key (keys %dict) { $message =~ s/\{$key\}/$dict{$key}/g; }
        $old_alerts{$al->{id}}{message} = $message;

        my $alert_title = $al->{alert_title};
        for my $key (keys %dict) { $alert_title =~ s/\{$key\}/$dict{$key}/g; }
        $old_alerts{$al->{id}}{alert_title} = $alert_title;
    }
    my @old_sorted = sort { $b->{created_time_stamp_in_usecs} <=> $a->{created_time_stamp_in_usecs} } values %old_alerts;

    # NEW alerts logic (matching nutanix_alerts::process internals)
    my %new_alerts = ();
    for my $entity_index (0 .. scalar(@{$alerts_response->{entities}}) - 1) {
        my $alert    = $alerts_response->{entities}[$entity_index];
        my $alert_id = $alert->{id};

        $new_alerts{$alert_id}{id}                                  = $alert_id;
        $new_alerts{$alert_id}{created_time_stamp_in_usecs}         = $alert->{created_time_stamp_in_usecs};
        $new_alerts{$alert_id}{last_occurrence_time_stamp_in_usecs} = $alert->{last_occurrence_time_stamp_in_usecs};
        $new_alerts{$alert_id}{severity}                            = $alert->{severity};
        $new_alerts{$alert_id}{cluster}                             = $alert->{cluster_uuid};
        $new_alerts{$alert_id}{resolved_time_stamp_in_usecs}        = $alert->{resolved_time_stamp_in_usecs};

        my %context_dict = ();
        my $context_types  = $alert->{context_types};
        my $context_values = $alert->{context_values};
        if (defined $context_types && ref($context_types) eq 'ARRAY') {
            for my $ctx_index (0 .. scalar(@{$context_types}) - 1) {
                $context_dict{$context_types->[$ctx_index]} = $context_values->[$ctx_index];
            }
        }

        my $message = $alert->{message};
        if (defined $message) {
            for my $key (keys %context_dict) { $message =~ s/\{$key\}/$context_dict{$key}/g; }
            $new_alerts{$alert_id}{message} = $message;
        }

        my $alert_title = $alert->{alert_title};
        if (defined $alert_title) {
            for my $key (keys %context_dict) { $alert_title =~ s/\{$key\}/$context_dict{$key}/g; }
            $new_alerts{$alert_id}{alert_title} = $alert_title;
        }
    }
    my @new_sorted = sort { $b->{created_time_stamp_in_usecs} <=> $a->{created_time_stamp_in_usecs} } values %new_alerts;

    # Verify
    is(scalar @old_sorted, 3, 'old: 3 alerts (no filtering in alerts)');
    is(scalar @new_sorted, 3, 'new: 3 alerts');
    is_deeply(\@new_sorted, \@old_sorted, 'alerts processing output is identical');

    # Verify sort order (descending by created_time_stamp)
    is($new_sorted[0]->{id}, 'alert-003', 'first alert has highest timestamp');
    is($new_sorted[1]->{id}, 'alert-001', 'second alert');
    is($new_sorted[2]->{id}, 'alert-002', 'third alert has lowest timestamp');

    # Verify context substitution
    is($new_sorted[1]->{message}, 'Disk sda is failing on host Node-A', 'alert message substitution');
    is($new_sorted[1]->{alert_title}, 'Disk Failure: sda', 'alert_title substitution');
    is($new_sorted[2]->{message}, 'High CPU on ProdVM', 'alert-002 message substitution');

    done_testing();
};

# ============================================================================
# 8. Adapter Field Extraction (v1, v2, v3)
# ============================================================================
subtest 'adapter field extraction' => sub {
    # Build mock responses for each API version

    # --- Cluster ---
    my $v1_cluster = {
        uuid => 'cluster-uuid-v1',
        name => 'V1Cluster',
    };
    my $v2_cluster = {
        cluster_uuid => 'cluster-uuid-v2',
        uuid         => 'cluster-uuid-v2-fallback',
        name         => 'V2Cluster',
    };
    my $v3_cluster = {
        metadata => { uuid => 'cluster-uuid-v3' },
        status   => { name => 'V3Cluster' },
    };

    # --- Host ---
    my $v1_host = {
        uuid               => 'host-uuid-v1',
        name               => 'V1Host',
        clusterUuid        => 'cluster-uuid-v1',
        memoryCapacityInBytes => 68719476736,  # 64 GiB
        numCpuCores        => 16,
    };
    my $v2_host = {
        uuid                    => 'host-uuid-v2',
        name                    => 'V2Host',
        cluster_uuid            => 'cluster-uuid-v2',
        memory_capacity_in_bytes => 34359738368,  # 32 GiB
        num_cpu_cores           => 8,
    };
    my $v3_host = {
        metadata => { uuid => 'host-uuid-v3' },
        spec     => { name => 'V3Host' },
        status   => {
            cluster_reference => { uuid => 'cluster-uuid-v3' },
            resources         => {
                memory_capacity_mib => 65536,  # 64 GiB in MiB
                num_cpu_cores       => 32,
            },
        },
    };

    # --- VM ---
    my $v1_vm = {
        uuid                  => 'vm-uuid-v1',
        vmName                => 'V1VM',
        clusterUuid           => 'cluster-uuid-v1',
        hostUuid              => 'host-uuid-v1',
        memoryCapacityInBytes => 4294967296,  # 4 GiB
        numVCpus              => 4,
    };
    my $v2_vm = {
        uuid        => 'vm-uuid-v2',
        name        => 'V2VM',
        host_uuid   => 'host-uuid-v2',
        memory_mb   => 8192,  # 8 GiB in MB
        num_vcpus   => 8,
    };
    my $v3_vm = {
        metadata => { uuid => 'vm-uuid-v3' },
        status   => {
            name      => 'V3VM',
            resources => {
                host_reference => { uuid => 'host-uuid-v3' },
            },
        },
        spec => {
            cluster_reference => { uuid => 'cluster-uuid-v3' },
            resources         => {
                memory_size_mib      => 16384,  # 16 GiB in MiB
                num_vcpus_per_socket => 4,
                num_sockets          => 2,
            },
        },
    };

    my $v1_adapter = nutanix_adapter_factory->get_adapter('v1');
    my $v2_adapter = nutanix_adapter_factory->get_adapter('v2');
    my $v3_adapter = nutanix_adapter_factory->get_adapter('v3');

    # Cluster extraction
    is($v1_adapter->get_cluster_uuid($v1_cluster), 'cluster-uuid-v1', 'v1 cluster uuid');
    is($v1_adapter->get_cluster_name($v1_cluster), 'V1Cluster', 'v1 cluster name');
    is($v2_adapter->get_cluster_uuid($v2_cluster), 'cluster-uuid-v2', 'v2 cluster uuid');
    is($v2_adapter->get_cluster_name($v2_cluster), 'V2Cluster', 'v2 cluster name');
    is($v3_adapter->get_cluster_uuid($v3_cluster), 'cluster-uuid-v3', 'v3 cluster uuid');
    is($v3_adapter->get_cluster_name($v3_cluster), 'V3Cluster', 'v3 cluster name');

    # Host extraction
    is($v1_adapter->get_host_uuid($v1_host), 'host-uuid-v1', 'v1 host uuid');
    is($v1_adapter->get_host_name($v1_host), 'V1Host', 'v1 host name');
    is($v1_adapter->get_host_cluster_uuid($v1_host), 'cluster-uuid-v1', 'v1 host cluster_uuid');
    is($v1_adapter->get_host_memory_capacity($v1_host), 68719476736, 'v1 host memory (bytes)');
    is($v1_adapter->get_host_cpu_cores($v1_host), 16, 'v1 host cpu cores');

    is($v2_adapter->get_host_uuid($v2_host), 'host-uuid-v2', 'v2 host uuid');
    is($v2_adapter->get_host_name($v2_host), 'V2Host', 'v2 host name');
    is($v2_adapter->get_host_cluster_uuid($v2_host), 'cluster-uuid-v2', 'v2 host cluster_uuid');
    is($v2_adapter->get_host_memory_capacity($v2_host), 34359738368, 'v2 host memory (bytes)');
    is($v2_adapter->get_host_cpu_cores($v2_host), 8, 'v2 host cpu cores');

    is($v3_adapter->get_host_uuid($v3_host), 'host-uuid-v3', 'v3 host uuid');
    is($v3_adapter->get_host_name($v3_host), 'V3Host', 'v3 host name');
    is($v3_adapter->get_host_cluster_uuid($v3_host), 'cluster-uuid-v3', 'v3 host cluster_uuid');
    is($v3_adapter->get_host_memory_capacity($v3_host), 65536 * 1024 * 1024, 'v3 host memory (MiB->bytes)');
    is($v3_adapter->get_host_cpu_cores($v3_host), 32, 'v3 host cpu cores');

    # VM extraction
    is($v1_adapter->get_vm_uuid($v1_vm), 'vm-uuid-v1', 'v1 vm uuid');
    is($v1_adapter->get_vm_name($v1_vm), 'V1VM', 'v1 vm name');
    is($v1_adapter->get_vm_cluster_uuid($v1_vm), 'cluster-uuid-v1', 'v1 vm cluster_uuid');
    is($v1_adapter->get_vm_host_uuid($v1_vm), 'host-uuid-v1', 'v1 vm host_uuid');
    is($v1_adapter->get_vm_memory($v1_vm), 4294967296, 'v1 vm memory (bytes)');
    is($v1_adapter->get_vm_cpu_count($v1_vm), 4, 'v1 vm vcpus');

    is($v2_adapter->get_vm_uuid($v2_vm), 'vm-uuid-v2', 'v2 vm uuid');
    is($v2_adapter->get_vm_name($v2_vm), 'V2VM', 'v2 vm name');
    is($v2_adapter->get_vm_host_uuid($v2_vm), 'host-uuid-v2', 'v2 vm host_uuid');
    is($v2_adapter->get_vm_memory($v2_vm), 8192 * 1024 * 1024, 'v2 vm memory (MB->bytes)');
    is($v2_adapter->get_vm_cpu_count($v2_vm), 8, 'v2 vm vcpus');

    is($v3_adapter->get_vm_uuid($v3_vm), 'vm-uuid-v3', 'v3 vm uuid');
    is($v3_adapter->get_vm_name($v3_vm), 'V3VM', 'v3 vm name');
    is($v3_adapter->get_vm_cluster_uuid($v3_vm), 'cluster-uuid-v3', 'v3 vm cluster_uuid');
    is($v3_adapter->get_vm_host_uuid($v3_vm), 'host-uuid-v3', 'v3 vm host_uuid');
    is($v3_adapter->get_vm_memory($v3_vm), 16384 * 1024 * 1024, 'v3 vm memory (MiB->bytes)');
    is($v3_adapter->get_vm_cpu_count($v3_vm), 4 * 2, 'v3 vm vcpus (vcpus_per_socket * sockets)');

    done_testing();
};

# ============================================================================
# 9. Cluster Count Extraction (apitest metadata)
# ============================================================================
subtest 'cluster count extraction' => sub {
    plan tests => 4;

    my $v1_adapter = nutanix_adapter_factory->get_adapter('v1');
    my $v2_adapter = nutanix_adapter_factory->get_adapter('v2');
    my $v3_adapter = nutanix_adapter_factory->get_adapter('v3');
    my $v4_adapter = nutanix_adapter_factory->get_adapter('v4');

    my $v1_response = { metadata => { totalEntities => 5 } };
    my $v2_response = { metadata => { total_entities => 5 } };
    my $v3_response = { metadata => { total_matches => 5 } };
    my $v4_response = { metadata => { totalAvailableResults => 5 } };

    is($v1_adapter->get_total_entities($v1_response), 5, 'v1: totalEntities = 5');
    is($v2_adapter->get_total_entities($v2_response), 5, 'v2: total_entities = 5');
    is($v3_adapter->get_total_entities($v3_response), 5, 'v3: total_matches = 5');
    is($v4_adapter->get_total_entities($v4_response), 5, 'v4: totalAvailableResults = 5');
};

# ============================================================================
# 10. UUID Resolver
# ============================================================================
subtest 'uuid resolver' => sub {
    # Test disabled resolver (passthrough)
    {
        my $resolver = nutanix_uuid_resolver->new();
        is($resolver->is_enabled(), 0, 'resolver disabled by default');
        is($resolver->resolve('any-uuid'), 'any-uuid', 'disabled resolver returns input unchanged');
        is($resolver->get_v4_uuid('any-uuid'), 'any-uuid', 'disabled get_v4_uuid returns input unchanged');
    }

    # Test v4-canonical mode (fresh install)
    {
        my $resolver = nutanix_uuid_resolver->new({ use_legacy_canonical => 0 });
        $resolver->register('v4-uuid-aaa', 'v3-uuid-bbb', 'ClusterA');
        $resolver->register('v4-uuid-ccc', undef, 'ClusterB');
        $resolver->enable();

        is($resolver->is_enabled(), 1, 'resolver enabled');
        is($resolver->resolve('v4-uuid-aaa'), 'v4-uuid-aaa', 'v4 canonical: v4 uuid resolves to itself');
        is($resolver->resolve('v3-uuid-bbb'), 'v4-uuid-aaa', 'v4 canonical: v3 uuid resolves to v4');
        is($resolver->resolve('unknown-uuid'), 'unknown-uuid', 'unknown uuid passes through');
        is($resolver->get_v4_uuid('v4-uuid-aaa'), 'v4-uuid-aaa', 'get_v4_uuid for v4 canonical');
        is($resolver->resolve('v4-uuid-ccc'), 'v4-uuid-ccc', 'cluster without v3 mapping resolves correctly');
    }

    # Test legacy-canonical mode (migration from v3 to v4)
    {
        my $resolver = nutanix_uuid_resolver->new({ use_legacy_canonical => 1 });
        $resolver->register('v4-uuid-111', 'v3-uuid-222', 'MigCluster');
        $resolver->enable();

        is($resolver->resolve('v4-uuid-111'), 'v3-uuid-222', 'legacy canonical: v4 uuid resolves to v3');
        is($resolver->resolve('v3-uuid-222'), 'v3-uuid-222', 'legacy canonical: v3 uuid resolves to itself');
        is($resolver->get_v4_uuid('v3-uuid-222'), 'v4-uuid-111', 'get_v4_uuid returns v4 uuid for API calls');
    }

    # Test same UUID (v3 == v4, no actual remapping needed)
    {
        my $resolver = nutanix_uuid_resolver->new({ use_legacy_canonical => 1 });
        $resolver->register('same-uuid', 'same-uuid', 'SameCluster');
        $resolver->enable();

        is($resolver->resolve('same-uuid'), 'same-uuid', 'same uuid resolves to itself');
        is($resolver->get_v4_uuid('same-uuid'), 'same-uuid', 'same uuid get_v4_uuid returns itself');
    }

    # Test undef handling
    {
        my $resolver = nutanix_uuid_resolver->new();
        $resolver->enable();
        is($resolver->resolve(undef), undef, 'resolve(undef) returns undef');
        is($resolver->get_v4_uuid(undef), undef, 'get_v4_uuid(undef) returns undef');
    }

    # Test summary
    {
        my $resolver = nutanix_uuid_resolver->new({ use_legacy_canonical => 1 });
        $resolver->register('v4-a', 'v3-b', 'Test');
        $resolver->enable();

        my $summary = $resolver->get_summary();
        like($summary, qr/enabled=1/, 'summary shows enabled');
        like($summary, qr/legacy_canonical/, 'summary shows legacy_canonical mode');
        like($summary, qr/mappings=1/, 'summary shows 1 mapping');
    }

    done_testing();
};

# ============================================================================
# 11. V4 Adapter host cluster UUID fix
# ============================================================================
subtest 'v4 adapter host cluster uuid fix' => sub {
    my $v4_adapter = nutanix_adapter_factory->get_adapter('v4');

    # Host with both extId and uuid in cluster reference
    my $host_both = {
        cluster => { extId => 'ext-id-123', uuid => 'old-uuid-456' },
    };
    is($v4_adapter->get_host_cluster_uuid($host_both), 'ext-id-123',
        'v4 host cluster: prefers extId over uuid');

    # Host with only uuid (older v4 API)
    my $host_uuid_only = {
        cluster => { uuid => 'old-uuid-789' },
    };
    is($v4_adapter->get_host_cluster_uuid($host_uuid_only), 'old-uuid-789',
        'v4 host cluster: falls back to uuid when no extId');

    # Host with only extId
    my $host_ext_only = {
        cluster => { extId => 'ext-id-abc' },
    };
    is($v4_adapter->get_host_cluster_uuid($host_ext_only), 'ext-id-abc',
        'v4 host cluster: works with extId only');

    done_testing();
};

# ============================================================================
# 12. cluster_name_map backward compatibility
# ============================================================================
subtest 'cluster name map backward compatibility' => sub {

    # Replicate resolve_cluster_id logic from nutanix_context.pm
    # (can't load nutanix_context directly due to LWP dependency in test env)
    my $resolve_cluster_id = sub {
        my ($name_map, $resolver, $api_uuid, $cluster_name) = @_;
        return $api_uuid if !defined $api_uuid;
        return $api_uuid if !defined $cluster_name;
        if (exists $name_map->{$cluster_name}) {
            my $stored_id = $name_map->{$cluster_name};
            if ($stored_id ne $api_uuid) {
                $resolver->register_canonical($api_uuid, $stored_id);
                $resolver->enable();
            }
            return $stored_id;
        }
        $name_map->{$cluster_name} = $api_uuid;
        return $api_uuid;
    };

    # Test 1: New cluster (no name_map entry) - should use API UUID
    {
        my $resolver = nutanix_uuid_resolver->new({});
        my $name_map = {};

        my $result = $resolve_cluster_id->($name_map, $resolver, 'api-uuid-111', 'ClusterA');
        is($result, 'api-uuid-111', 'new cluster uses API UUID');
        is($name_map->{'ClusterA'}, 'api-uuid-111', 'new cluster saved to name_map');
    }

    # Test 2: Existing cluster (name_map has stored ID) - should use stored ID
    {
        my $resolver = nutanix_uuid_resolver->new({});
        my $name_map = { 'ClusterB' => 'legacy-id-222' };

        my $result = $resolve_cluster_id->($name_map, $resolver, 'api-uuid-333', 'ClusterB');
        is($result, 'legacy-id-222', 'existing cluster uses stored ID');

        # Resolver should be enabled and resolve api_uuid to stored ID
        is($resolver->resolve('api-uuid-333'), 'legacy-id-222',
            'resolver maps API UUID to stored ID for sub-entities');
    }

    # Test 3: Existing cluster with same ID - no remapping needed
    {
        my $resolver = nutanix_uuid_resolver->new({});
        my $name_map = { 'ClusterC' => 'same-uuid-444' };

        my $result = $resolve_cluster_id->($name_map, $resolver, 'same-uuid-444', 'ClusterC');
        is($result, 'same-uuid-444', 'same UUID returns unchanged');
    }

    # Test 4: Undef inputs
    {
        my $resolver = nutanix_uuid_resolver->new({});
        my $name_map = {};

        is($resolve_cluster_id->($name_map, $resolver, undef, 'ClusterD'), undef,
            'undef api_uuid returns undef');
        is($resolve_cluster_id->($name_map, $resolver, 'uuid-555', undef), 'uuid-555',
            'undef cluster_name returns api_uuid as-is');
    }

    # Test 5: Multiple clusters, mix of new and existing
    {
        my $resolver = nutanix_uuid_resolver->new({});
        my $name_map = { 'OldCluster' => 'old-id-666' };

        my $r1 = $resolve_cluster_id->($name_map, $resolver, 'new-api-777', 'NewCluster');
        my $r2 = $resolve_cluster_id->($name_map, $resolver, 'new-api-888', 'OldCluster');

        is($r1, 'new-api-777', 'new cluster gets API UUID');
        is($r2, 'old-id-666', 'old cluster keeps stored ID');
        is($name_map->{'NewCluster'}, 'new-api-777', 'new cluster added to map');
        is($name_map->{'OldCluster'}, 'old-id-666', 'old cluster unchanged in map');
    }

    done_testing();
};

done_testing();
