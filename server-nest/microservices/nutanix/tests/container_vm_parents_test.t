#!/usr/bin/perl

# container_vm_parents_test.t - storage_container_vm must never reference a parent
# that is not itself in the architecture payload.
#
# A vdisk carries its attached VM uuid even when the VM list came back empty
# (Prism Central 7.5 answers /v3/vms/list with zero entities), so the composite
# (container, vm) item used to be emitted with a parent nothing had created.
# The metrics-server then fails the item_relations insert on its foreign key and
# drops the whole 250-item architecture chunk, taking unrelated vdisk edges with it.
#
# Run: cd server-nest/microservices/nutanix && perl tests/container_vm_parents_test.t

use strict;
use warnings;

use Test::More tests => 4;
use FindBin;
use lib "$FindBin::Bin/";
use lib "$FindBin::Bin/../";
use lib "$FindBin::Bin/../../../../perl-modules";

use nutanix_context;
use nutanix_vdisk;

my $CONTAINER = 'ctr-00000000-0000-0000-0000-000000000001';
my $VM_SAVED  = 'vm-000000000-0000-0000-0000-000000000002';
my $VM_GONE   = 'vm-000000000-0000-0000-0000-000000000003';

sub build_vdisk_processor {
    my $ctx = nutanix_context->new({
        type          => 'central',
        hostcfg_id    => 'test-hostcfg',
        interval      => 60,
        timestamp_end => 1_788_843_496,
        timestamp_start_vdisk => 1_788_843_496,
    });

    # The container and one of the two VMs were collected this run.
    $ctx->add_architecture($CONTAINER, 'container', 'storage_container', []);
    $ctx->add_architecture($VM_SAVED,  'collected vm', 'vm', [$CONTAINER]);

    my $vdisk = nutanix_vdisk->new($ctx);
    $vdisk->accumulate_container_vm($CONTAINER, $VM_SAVED, 'collected vm', 1024);
    $vdisk->accumulate_container_vm($CONTAINER, $VM_GONE,  'missing vm',   2048);

    return ($ctx, $vdisk);
}

my ($ctx, $vdisk) = build_vdisk_processor();
$vdisk->emit_container_vm_capacity();

my $arch = $ctx->get_all_data()->{architecture};
my %ids  = map { $_->{item_id} => 1 } @{$arch};

my @composites = grep { $_->{subsystem} eq 'storage_container_vm' } @{$arch};
is(scalar(@composites), 1, 'only the collected VM gets a storage_container_vm item');

my @orphans;
for my $item (@{$arch}) {
    push(@orphans, "$item->{item_id} -> $_") for grep { !$ids{$_} } @{$item->{parents} // []};
}
is_deeply(\@orphans, [], 'no architecture entry references an uncollected parent');

my $composite_saved = $ctx->generate_container_vm_id($CONTAINER, $VM_SAVED);
my $composite_gone  = $ctx->generate_container_vm_id($CONTAINER, $VM_GONE);

my $perf = $ctx->get_perf()->{'nutanix'}{'storage_container_vm'} // {};
ok(exists $perf->{$composite_saved}, 'perf is kept for the collected VM');
ok(!exists $perf->{$composite_gone}, 'no orphan perf for the uncollected VM');
