#!/usr/bin/perl

# conntest_version_test.t - the connection test has to tell a Prism Central that
# exposes its registered Prism Elements from one that exposes only itself.
#
# A Prism Central answers for itself as well as for its Prism Elements, so the
# bare cluster count the test used to print says nothing: GDRFA-EMT-LE reported
# "Number of clusters: 1" four times in a row while collecting no hosts, no VMs
# and no performance at all. The role is in the same response the test already
# has - service_list in v3, clusterFunction in v4.
#
# Run: cd server-nest/microservices/nutanix && perl tests/conntest_version_test.t

use strict;
use warnings;

use Test::More tests => 8;
use FindBin;
use lib "$FindBin::Bin/";
use lib "$FindBin::Bin/../";
use lib "$FindBin::Bin/../../../../perl-modules";

use nutanix_adapter_factory;

# Shapes taken from the customer bundle 20260908-091635:
#   GDRFA-EMT-LE  -> Prism Central 7.5.0.1, one cluster, itself
#   GDRFA-NUTANIX-MORO -> Prism Central 7.3.1.3, two Prism Elements plus itself
my $EMT_LE_V3 = {
    metadata => { kind => 'cluster', total_matches => 1 },
    entities => [
        {
            metadata => { uuid => 'c9e08a12-fa17-46d0-821b-0fe68b4ad3b4' },
            status   => {
                name      => 'VSNLE-NTX-PC',
                resources => { config => { service_list => ['PRISM_CENTRAL'] } },
            },
        },
    ],
};

my $MORO_V3 = {
    metadata => { kind => 'cluster', total_matches => 3 },
    entities => [
        { status => { name => 'VSNS2NTNX',     resources => { config => { service_list => ['AOS'] } } } },
        { status => { name => 'VSN-DR-NTX-T3', resources => { config => { service_list => ['AOS'] } } } },
        { status => { name => 'Unnamed',       resources => { config => { service_list => ['PRISM_CENTRAL'] } } } },
    ],
};

my $EMT_LE_V4 = {
    metadata => { totalAvailableResults => 3 },
    data     => [
        { name => 'VSNLE-NTX-PE1', config => { clusterFunction => ['AOS'] } },
        { name => 'VSNLE-NTX-PE2', config => { clusterFunction => ['AOS'] } },
        { name => 'VSNLE-NTX-PC',  config => { clusterFunction => ['PRISM_CENTRAL'] } },
    ],
};

# Same counting the connection test does, kept here so the test does not have to
# load the service script (which opens a listening socket at compile time).
sub count_aos_clusters {
    my ($api_version, $clusters) = @_;

    return 0 if !defined $clusters;

    my $adapter = nutanix_adapter_factory->get_adapter($api_version);
    my $count = 0;
    for my $cluster (@{$adapter->get_entities($clusters)}) {
        $count++ if !$adapter->is_prism_central_cluster($cluster);
    }

    return $count;
}

my $v3 = nutanix_adapter_factory->get_adapter('v3');
my $v4 = nutanix_adapter_factory->get_adapter('v4');

ok($v3->is_prism_central_cluster($EMT_LE_V3->{entities}[0]), 'v3 service_list PRISM_CENTRAL is a Prism Central');
ok(!$v3->is_prism_central_cluster($MORO_V3->{entities}[0]), 'v3 service_list AOS is a Prism Element');
ok($v4->is_prism_central_cluster($EMT_LE_V4->{data}[2]), 'v4 clusterFunction PRISM_CENTRAL is a Prism Central');
ok(!$v4->is_prism_central_cluster($EMT_LE_V4->{data}[0]), 'v4 clusterFunction AOS is a Prism Element');

is(count_aos_clusters('v3', $EMT_LE_V3), 0, 'EMT-LE over v3: no Prism Element, so the test must warn');
is(count_aos_clusters('v3', $MORO_V3),   2, 'MORO over v3: two Prism Elements, so the test stays quiet');
is(count_aos_clusters('v4', $EMT_LE_V4), 2, 'the v4 probe sees the Prism Elements v3 misses');

# A cluster entity with no role field at all must not be mistaken for a Prism
# Central - older releases omit it, and warning there would be noise.
is(count_aos_clusters('v3', { entities => [ { status => { name => 'legacy' } } ] }), 1,
   'a cluster with no service_list counts as a Prism Element');
