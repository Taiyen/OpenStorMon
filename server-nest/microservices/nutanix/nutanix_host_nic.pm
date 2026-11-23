package nutanix_host_nic;

# Host NIC entity processor for Nutanix Service
#
# V4 API only. There is no legacy equivalent -- the PrismGateway
# /hosts/<id>/host_nics endpoint exists on v1/v2 but returns an empty list on
# AHV, so older deployments simply get no interfaces.
#
# Configuration only: Nutanix exposes no per-NIC stats resource in v4 (every
# .../stats/.../host-nics path 404s), and the legacy per-NIC stats route is
# Prism Element scoped and returns "No stats available" on Prism Central. Host
# level throughput is collected in nutanix_host.pm instead.

use strict;
use warnings;
use parent 'nutanix_entity_processor';
use Xormon;

# Get entity type
sub get_entity_type {
    my ($self) = @_;
    return 'host_nic';
}

# Get subsystem name
sub get_subsystem {
    my ($self) = @_;
    return 'host_nic';
}

# Process host NICs
sub process {
    my ($self) = @_;

    my $ctx = $self->ctx;
    my $api_version = $self->get_api_version();

    # Skip if host_nic API not configured or not v4
    if (!defined $api_version || $api_version ne 'v4') {
        return;
    }

    my $nutanix = $ctx->get_nutanix();
    my $adapter = $self->get_adapter();
    my $page_max = $ctx->{page_max};

    my $page = 1;
    my $continue_loop = 1;
    my $processed = 0;

    # host_uuid -> [mac, ...], rolled up onto the host below
    $self->{host_macs} = {};

    while ($continue_loop) {
        my $host_nics = $nutanix->getHostNics($self->page_size(), $page);
        Xormon::keepLastResponse($host_nics, 'nutanix', $ctx->{hostcfg_id}, 'host_nics_' . $page);

        if (!$self->should_continue_pagination($host_nics, $page)) {
            $continue_loop = 0;
            last;
        }

        my ($count, $current_page, $total_pages) = $self->get_entity_count_for_log($host_nics, $page);
        $self->log_info("fetching $count host NICs [step $current_page / $total_pages]");

        my $entities = $adapter->get_entities($host_nics);
        for my $nic (@{$entities}) {
            $processed += $self->process_host_nic($nic, $adapter);
        }

        $page = $page + 1;
    }

    if ($processed == 0) {
        $self->log_info("no host NIC found");
    }

    $self->set_host_mac_addresses();

    return;
}

# Roll the per-NIC MACs up onto the host itself, so the host Summary can show
# them next to its IP -- same comma-joined shape the VM uses for its own MACs.
# Set from here rather than nutanix_host.pm because only the NIC payload carries
# the addresses.
sub set_host_mac_addresses {
    my ($self) = @_;

    my $ctx = $self->ctx;

    for my $host_uuid (keys %{$self->{host_macs}}) {
        $ctx->set_conf($host_uuid, 'mac_address',
            join(',', sort(@{$self->{host_macs}{$host_uuid}})));
    }

    return;
}

# Process single host NIC
sub process_host_nic {
    my ($self, $nic, $adapter) = @_;

    my $ctx = $self->ctx;

    my $nic_uuid = $adapter->get_host_nic_uuid($nic);
    my $nic_name = $adapter->get_host_nic_name($nic);
    my $raw_host_uuid = $adapter->get_host_nic_node_uuid($nic);

    # Without a NIC id there is nothing stable to key perf/config on, and
    # without a host the interface has nowhere to hang in the topology
    if (!defined $nic_uuid || !defined $raw_host_uuid) {
        return 0;
    }

    my $host_uuid = $ctx->resolve_uuid($raw_host_uuid);

    # Skip NICs whose host was not collected -- the architecture save would
    # create a dangling parent reference
    if (!$ctx->is_saved($host_uuid)) {
        return 0;
    }

    # The cluster is emitted as a second parent so the configuration table can
    # fill a Cluster column: ConfigurationTable reads only direct parents, it
    # does not walk the ancestor chain (same reason nutanix_disk.pm does this)
    my $cluster_uuid = $ctx->get_host_cluster($host_uuid);

    my $label = $nic_name // $nic_uuid;

    my $mac_address = $adapter->get_host_nic_mac_address($nic);
    if (defined $mac_address) {
        push(@{$self->{host_macs}{$host_uuid}}, $mac_address);
    }

    $self->set_conf($nic_uuid, 'name', $label);
    $self->set_conf($nic_uuid, 'mac_address', $mac_address);
    $self->set_conf($nic_uuid, 'interface_status', $adapter->get_host_nic_interface_status($nic));
    $self->set_conf($nic_uuid, 'link_speed', $adapter->get_host_nic_link_speed($nic));
    $self->set_conf($nic_uuid, 'link_capacity', $adapter->get_host_nic_link_capacity($nic));
    $self->set_conf($nic_uuid, 'mtu', $adapter->get_host_nic_mtu($nic));
    my $ip_addresses = $adapter->get_host_nic_ip_addresses($nic);
    $self->set_conf($nic_uuid, 'ip_address', $ip_addresses);
    $self->set_conf($nic_uuid, 'parent_host', $host_uuid);

    my $parents = $ctx->build_parents($host_uuid, $cluster_uuid);
    $self->add_architecture($nic_uuid, $label, $parents);

    # Structured MAC/IP on the host, linked back to this NIC's own item
    $ctx->add_item_interface($host_uuid, {
        interface_name    => $label,
        interface_item_id => $nic_uuid,
        mac               => $mac_address,
        ips               => [ split(/,/, $ip_addresses // '') ],
    });

    return 1;
}

1;
