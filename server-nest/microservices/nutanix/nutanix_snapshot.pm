package nutanix_snapshot;

# Snapshot (Recovery Point) processor for Nutanix Service
# Supports v4 (dataprotection API) and v3 (vm_recovery_points)
# Stores snapshot_list as VM config property (same pattern as VMware)

use strict;
use warnings;
use parent 'nutanix_entity_processor';
use POSIX qw(ceil);
use JSON;
use Xormon;

# Get entity type
sub get_entity_type {
    my ($self) = @_;
    return 'snapshot';
}

# Get subsystem name
sub get_subsystem {
    my ($self) = @_;
    return 'snapshot';
}

# Process recovery points
sub process {
    my ($self) = @_;

    my $ctx = $self->ctx;
    my $api_version = $self->get_api_version();

    # Skip if snapshot API not configured
    if (!defined $api_version) {
        return;
    }

    my @all_recovery_points = ();

    if ($api_version eq 'v4') {
        @all_recovery_points = $self->fetch_v4();
    }
    elsif ($api_version eq 'v3') {
        @all_recovery_points = $self->fetch_v3();
    }
    else {
        return;
    }

    my $total_rp = scalar(@all_recovery_points);
    $self->log_info("fetching $total_rp recovery points");

    if ($total_rp == 0) {
        return;
    }

    # Group recovery points by VM UUID and store
    my %vm_snapshots = ();

    for my $rp (@all_recovery_points) {
        my $rp_uuid = $rp->{id};
        my $vm_uuid = $rp->{vm_uuid};

        if (!defined $vm_uuid || !defined $rp_uuid) {
            next;
        }

        # Resolve VM UUID through resolver (v4→v3 mapping)
        $vm_uuid = $ctx->resolve_uuid($vm_uuid);

        $vm_snapshots{$vm_uuid} //= {};
        $vm_snapshots{$vm_uuid}{$rp_uuid} = {
            name           => $rp->{name},
            createTime     => $rp->{createTime},
            expirationTime => $rp->{expirationTime},
            status         => $rp->{status},
            type           => $rp->{type},
            id             => $rp_uuid,
            diskCount      => $rp->{diskCount},
            sizeBytes      => $rp->{sizeBytes},
        };
    }

    # Store snapshot_list as VM config property and total_snapshots_size as perf metric
    my $vm_count = scalar(keys %vm_snapshots);
    $self->log_info("storing snapshot_list for $vm_count VMs");

    my $timestamp = $ctx->{timestamp_end};

    for my $vm_uuid (keys %vm_snapshots) {
        # utf8(0) keeps this a character string: encode_json would hand back
        # UTF-8 bytes, and the payload POST encodes the whole thing again --
        # double-encoding every accent in a snapshot name (same as vmw2rrd.pl)
        my $snapshot_json = JSON->new->utf8(0)->encode($vm_snapshots{$vm_uuid});
        $ctx->set_conf($vm_uuid, 'snapshot_list', $snapshot_json);

        # Calculate total snapshots size and count
        my $total_size = 0;
        my $snapshot_count = scalar(keys %{$vm_snapshots{$vm_uuid}});
        for my $rp_uuid (keys %{$vm_snapshots{$vm_uuid}}) {
            $total_size += $vm_snapshots{$vm_uuid}{$rp_uuid}{sizeBytes} // 0;
        }

        # Store as perf metric in all existing VM timestamps (like cpu_cores)
        my $vm_perf = $ctx->get_perf()->{'nutanix'}{'vm'}{$vm_uuid};
        if (defined $vm_perf && ref($vm_perf) eq 'HASH') {
            for my $ts (keys %{$vm_perf}) {
                $vm_perf->{$ts}{'total_snapshots_size'} = $total_size;
            }
        } else {
            $ctx->set_perf('vm', $vm_uuid, $timestamp, 'total_snapshots_size', $total_size);
        }

        # Store as conf properties (overview display)
        $ctx->set_conf($vm_uuid, 'snapshot_count', $snapshot_count);
        $ctx->set_conf($vm_uuid, 'total_snapshots_size_cfg', $total_size);
    }

    return;
}

# Fetch recovery points from v4 dataprotection API
sub fetch_v4 {
    my ($self) = @_;

    my $ctx = $self->ctx;
    my $nutanix = $ctx->get_nutanix();
    my $page_max = $ctx->{page_max};

    # Step 1: Fetch list of recovery points (basic metadata only)
    my @rp_list = ();
    my $offset = 0;

    while (1) {
        my $response = $nutanix->getRecoveryPoints('v4', $self->page_size('v4'), $offset);

        if (!defined $response || !defined $response->{data} || ref($response->{data}) ne 'ARRAY') {
            last;
        }

        my $data = $response->{data};
        if (scalar(@{$data}) == 0) {
            last;
        }

        for my $rp (@{$data}) {
            my $vm_recovery_points = $rp->{vmRecoveryPoints};
            if (!defined $vm_recovery_points || ref($vm_recovery_points) ne 'ARRAY') {
                next;
            }

            for my $vm_rp (@{$vm_recovery_points}) {
                push(@rp_list, {
                    rp_id          => $rp->{extId} // '',
                    name           => $rp->{name} // '',
                    createTime     => $rp->{creationTime} // '',
                    expirationTime => $rp->{expirationTime} // '',
                    status         => $rp->{status} // '',
                    type           => $rp->{recoveryPointType} // '',
                    vm_uuid        => $vm_rp->{vmExtId},
                });
            }
        }

        my $total = $response->{metadata}{totalAvailableResults} // 0;
        $offset += scalar(@{$data});
        if ($offset >= $total) {
            last;
        }
    }

    if (scalar(@rp_list) == 0) {
        return ();
    }

    # Step 2: Fetch VM disks for each unique VM → build diskExtId→size map
    my %vm_disk_sizes = ();  # diskExtId → diskSizeBytes
    my %seen_vms = ();
    for my $rp (@rp_list) {
        my $vm_uuid = $rp->{vm_uuid};
        next if !defined $vm_uuid || $seen_vms{$vm_uuid}++;
        my $vm_disks = $nutanix->getVMDisks($vm_uuid);
        if (defined $vm_disks && defined $vm_disks->{data} && ref($vm_disks->{data}) eq 'ARRAY') {
            for my $disk (@{$vm_disks->{data}}) {
                my $disk_ext_id = $disk->{extId};
                my $size = $disk->{backingInfo}{diskSizeBytes} // 0;
                $vm_disk_sizes{$disk_ext_id} = $size if defined $disk_ext_id;
            }
        }
    }

    # Step 3: Fetch detail for each unique recovery point → get diskRecoveryPoints
    my %rp_disk_info = ();  # rp_id → { diskCount, sizeBytes }
    my %seen_rps = ();
    for my $rp (@rp_list) {
        my $rp_id = $rp->{rp_id};
        next if !defined $rp_id || $rp_id eq '' || $seen_rps{$rp_id}++;

        my $detail = $nutanix->getRecoveryPointDetailV4($rp_id);
        if (!defined $detail || !defined $detail->{data}) {
            $rp_disk_info{$rp_id} = { diskCount => 0, sizeBytes => 0 };
            next;
        }

        my $disk_count = 0;
        my $size_bytes = 0;
        my $vm_rps = $detail->{data}{vmRecoveryPoints} // [];
        for my $vm_rp (@{$vm_rps}) {
            my $drps = $vm_rp->{diskRecoveryPoints} // [];
            if (ref($drps) eq 'ARRAY') {
                $disk_count += scalar(@{$drps});
                for my $drp (@{$drps}) {
                    my $disk_ext_id = $drp->{diskExtId};
                    if (defined $disk_ext_id && defined $vm_disk_sizes{$disk_ext_id}) {
                        $size_bytes += $vm_disk_sizes{$disk_ext_id};
                    }
                }
            }
        }
        $rp_disk_info{$rp_id} = { diskCount => $disk_count, sizeBytes => $size_bytes };
    }

    # Step 4: Build final results
    my @results = ();
    for my $rp (@rp_list) {
        my $info = $rp_disk_info{$rp->{rp_id}} // { diskCount => 0, sizeBytes => 0 };
        push(@results, {
            id             => $rp->{rp_id},
            name           => $rp->{name},
            createTime     => $rp->{createTime},
            expirationTime => $rp->{expirationTime},
            status         => $rp->{status},
            type           => $rp->{type},
            vm_uuid        => $rp->{vm_uuid},
            diskCount      => $info->{diskCount},
            sizeBytes      => $info->{sizeBytes},
        });
    }

    return @results;
}

# Fetch recovery points from v3 vm_recovery_points API
sub fetch_v3 {
    my ($self) = @_;

    my $ctx = $self->ctx;
    my $nutanix = $ctx->get_nutanix();
    my $page_max = $ctx->{page_max};

    # Step 1: Fetch list of recovery points
    my @rp_list = ();
    my $offset = 0;

    while (1) {
        my $response = $nutanix->getRecoveryPoints('v3', $page_max, $offset);

        if (!defined $response || !defined $response->{entities} || ref($response->{entities}) ne 'ARRAY') {
            last;
        }

        my $entities = $response->{entities};
        if (scalar(@{$entities}) == 0) {
            last;
        }

        for my $entity (@{$entities}) {
            my $status = $entity->{status} // {};
            my $resources = $status->{resources} // {};
            my $metadata = $entity->{metadata} // {};
            my $vm_ref = $resources->{parent_vm_reference} // {};

            push(@rp_list, {
                id             => $metadata->{uuid} // '',
                name           => $status->{name} // '',
                createTime     => $resources->{creation_time} // '',
                expirationTime => $resources->{expiration_time} // '',
                status         => $status->{state} // '',
                type           => $resources->{recovery_point_type} // '',
                vm_uuid        => $vm_ref->{uuid},
            });
        }

        my $total = $response->{metadata}{total_matches} // 0;
        $offset += scalar(@{$entities});
        if ($offset >= $total) {
            last;
        }
    }

    if (scalar(@rp_list) == 0) {
        return ();
    }

    # Step 2: Fetch VM disks for each unique VM → sum all disk sizes as snapshot size
    my %vm_disk_info = ();  # vm_uuid → { diskCount, sizeBytes }
    my %seen_vms = ();
    for my $rp (@rp_list) {
        my $vm_uuid = $rp->{vm_uuid};
        next if !defined $vm_uuid || $seen_vms{$vm_uuid}++;
        my $vm_disks = $nutanix->getVMDisks($vm_uuid);
        my $disk_count = 0;
        my $size_bytes = 0;
        if (defined $vm_disks && defined $vm_disks->{data} && ref($vm_disks->{data}) eq 'ARRAY') {
            $disk_count = scalar(@{$vm_disks->{data}});
            for my $disk (@{$vm_disks->{data}}) {
                $size_bytes += $disk->{backingInfo}{diskSizeBytes} // 0;
            }
        }
        $vm_disk_info{$vm_uuid} = { diskCount => $disk_count, sizeBytes => $size_bytes };
    }

    # Step 3: Build final results with disk info from VM
    my @results = ();
    for my $rp (@rp_list) {
        my $info = $vm_disk_info{$rp->{vm_uuid}} // { diskCount => 0, sizeBytes => 0 };
        push(@results, {
            id             => $rp->{id},
            name           => $rp->{name},
            createTime     => $rp->{createTime},
            expirationTime => $rp->{expirationTime},
            status         => $rp->{status},
            type           => $rp->{type},
            vm_uuid        => $rp->{vm_uuid},
            diskCount      => $info->{diskCount},
            sizeBytes      => $info->{sizeBytes},
        });
    }

    return @results;
}

1;
