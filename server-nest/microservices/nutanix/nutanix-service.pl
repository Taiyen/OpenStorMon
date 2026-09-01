#!/usr/bin/perl

# Nutanix Service - Refactored version
# Main entry point for Nutanix data collection service

use strict;
use warnings;

use LWP;
use JSON;
use Data::Dumper;
use FindBin;
use lib "$FindBin::Bin/";
use lib "../../../perl-modules";
use Test;
use Nutanix;
use Xormon qw(VrDump);
use POSIX;
use HTTP::Async;
use Net::HTTPS::NB;
use XormonLogger;
use IO::Socket qw(AF_INET AF_UNIX SOCK_STREAM SHUT_WR);

# Load refactored modules
use nutanix_config qw(get_api_versions get_page_max);
use nutanix_context;
use nutanix_cluster;
use nutanix_host;
use nutanix_vm;
use nutanix_disk;
use nutanix_pool;
use nutanix_container;
use nutanix_vdisk;
use nutanix_volume_group;
use nutanix_snapshot;
use nutanix_health;
use nutanix_alerts;
use nutanix_events;

$SIG{CHLD} = 'IGNORE';

my $DEFAULT_PORT = 3105;
my $port = Xormon::checkPrefixPort($DEFAULT_PORT);

my $server = IO::Socket->new(
    Domain => AF_INET,
    Type => SOCK_STREAM,
    Proto => 'tcp',
    LocalHost => Xormon::getServiceHost(),
    LocalPort => $port,
    ReusePort => 1,
    Listen    => 5,
) || die "Can't open socket: $@";

Xormon::log("Service listening on port $port");

# Main server loop - waiting for client connections
my $client;
while ($client = $server->accept()) {

    my $pid;
    unless (defined($pid = fork())) {
        Xormon::error("Wait for fork");
        sleep 5;
    }

    if ($pid == 0) {
        # Child process - handle client request

        my $client_address = $client->peerhost();
        my $client_port = $client->peerport();
        Xormon::log("Connection from $client_address:$client_port");

        # Read request data
        my $data = "";
        my $recv_result = $client->recv($data, 2048);
        if (!defined $recv_result || length($data) == 0) {
            Xormon::error("Empty or failed recv from $client_address:$client_port");
            exit();
        }

        my $decoded = eval { from_json($data) };
        if ($@ || !defined $decoded) {
            Xormon::error("Invalid JSON from $client_address:$client_port: $@");
            $client->send("Invalid JSON request");
            $client->shutdown(SHUT_WR);
            exit();
        }

        my $cfg = $decoded->{data};

        Xormon::log("Received task: " . $decoded->{task});

        my $response = '';
        my $task = $decoded->{task};

        if ($task eq "fetch") {
            $client->send("Task successfully started");
            $client->shutdown(SHUT_WR);

            my $xormon = Xormon->new(
                "$client_address",
                $decoded->{jwt},
                'nutanix',
                $cfg->{hostcfg_id},
                $cfg->{hostalias},
                $cfg->{debug}
            );

            # Set target destinations if provided
            if (defined $decoded->{destinations}) {
                $xormon->setDestinations($decoded->{destinations});
            }

            process($xormon, $cfg);
        }
        elsif ($task eq "test") {
            apitest($client, $cfg);
        }
        else {
            $response = "undefined task";
            $client->send($response);
            $client->shutdown(SHUT_WR);
        }

        exit();
    }
    else {
        # Parent process - close client socket (child handles it)
        $client->close();
    }
}

$server->close();

# Process fetch task
sub process {
    my ($xormon, $cfg) = @_;

    $xormon->startJob('fetch', $cfg->{hostalias}, $$);

    # Set default interval
    $cfg->{interval} = 60;

    eval {
        api2json($xormon, $cfg);
    };

    if ($@) {
        Xormon::error("Error: " . $@);
        $xormon->endJob('fetch', $cfg->{hostalias}, "error", $$);
    }
    else {
        $xormon->endJob('fetch', $cfg->{hostalias}, "successful", $$);
    }

    Xormon::log("Task [fetch] for " . $cfg->{hostalias} . " is done");

    return;
}

# Main data collection function
sub api2json {
    my ($xormon, $data) = @_;

    my $logger = XormonLogger->new('nutanix', $data->{hostcfg_id}, $data->{hostalias});

    # Test TCP connection
    my $connected = Test::connTest($data->{host}, $data->{port});
    if ($connected != 1) {
        my $error_message = "TCP connection to " . $data->{host} . ":" . $data->{port} . " has failed!";
        $xormon->isConnected(0, $error_message);
        $logger->error($error_message);
        $xormon->hasData(-1);

        # Update health status for existing clusters
        my $service_data = $xormon->getData();
        my @health_status = ();

        if (defined $service_data->{cluster_uuids} && ref($service_data->{cluster_uuids}) eq 'ARRAY') {
            my $cluster_count = scalar(@{$service_data->{cluster_uuids}});
            for my $cluster_index (0 .. $cluster_count - 1) {
                my $cluster_uuid = $service_data->{cluster_uuids}[$cluster_index];
                push(@health_status, {
                    item_id => $cluster_uuid,
                    type    => "connection",
                    status  => "error",
                    data    => $error_message
                });
                push(@health_status, {
                    item_id => $cluster_uuid,
                    type    => "data",
                    status  => "error",
                    data    => $error_message
                });
            }
            $xormon->saveStatus(\@health_status);
        }
        return ();
    }

    $xormon->isConnected(1);

    # Initialize async HTTP client
    my $async_slots = defined $data->{async_slots} ? $data->{async_slots} : 6;
    my $async = HTTP::Async->new(
        ssl_options => { SSL_verify_mode => 0, verify_hostname => 0 },
        slots       => $async_slots,
        timeout     => 30
    );

    # Calculate timestamps
    my $service_data = $xormon->getData();
    my $timestamp_start = (defined $service_data->{timestamp}) ? $service_data->{timestamp} : time() - 1200;
    my $timestamp_end = time() - 180;

    $timestamp_start = $timestamp_start - ($timestamp_start % 60) - 180;
    $timestamp_end = $timestamp_end - ($timestamp_end % 60);

    # Limit to 1 hour of data
    if ($timestamp_end - $timestamp_start > 3600) {
        $timestamp_start = $timestamp_end - 3600;
    }

    # Calculate entity-specific timestamps
    my $timestamp_start_cluster_node = $timestamp_start;
    if (defined $service_data->{timestamp_cluster_node} && $service_data->{timestamp_cluster_node} >= $timestamp_start) {
        $timestamp_start_cluster_node = $service_data->{timestamp_cluster_node};
    }

    my $timestamp_start_vm = $timestamp_start;
    if (defined $service_data->{timestamp_vm} && $service_data->{timestamp_vm} >= $timestamp_start) {
        $timestamp_start_vm = $service_data->{timestamp_vm};
    }

    my $timestamp_start_disk_container_pool = $timestamp_start;
    if (defined $service_data->{timestamp_disk_container_pool} && $service_data->{timestamp_disk_container_pool} >= $timestamp_start) {
        $timestamp_start_disk_container_pool = $service_data->{timestamp_disk_container_pool};
    }

    my $timestamp_start_vdisk = $timestamp_start;
    if (defined $service_data->{timestamp_vdisk} && $service_data->{timestamp_vdisk} >= $timestamp_start) {
        $timestamp_start_vdisk = $service_data->{timestamp_vdisk};
    }

    # Initialize Nutanix API client
    my $nutanix = Nutanix->new(
        $data->{protocol},
        $data->{host},
        $data->{port},
        $data->{username},
        $data->{password}
    );

    # Create processing context (pass service_data for migration detection)
    my $ctx = nutanix_context->new({
        xormon                          => $xormon,
        nutanix                         => $nutanix,
        logger                          => $logger,
        async                           => $async,
        data                            => $data,
        type                            => $data->{type},
        hostcfg_id                      => $data->{hostcfg_id},
        interval                        => $data->{interval},
        timestamp_start                 => $timestamp_start,
        timestamp_end                   => $timestamp_end,
        timestamp_start_cluster_node    => $timestamp_start_cluster_node,
        timestamp_start_vm              => $timestamp_start_vm,
        timestamp_start_disk_container_pool => $timestamp_start_disk_container_pool,
        timestamp_start_vdisk           => $timestamp_start_vdisk,
        service_data                    => $service_data,
    });

    # Process clusters
    my $cluster_processor = nutanix_cluster->new($ctx);
    $cluster_processor->process();

    # Process hosts/nodes
    my $host_processor = nutanix_host->new($ctx);
    my $has_actual_data = $host_processor->process();

    # Update health status based on data availability
    my @health_status = ();
    my $cluster_uuids = $ctx->{cluster_uuids};
    my $cluster_count = scalar(@{$cluster_uuids});

    if ($has_actual_data) {
        for my $cluster_index (0 .. $cluster_count - 1) {
            my $cluster_uuid = $cluster_uuids->[$cluster_index];
            push(@health_status, { item_id => $cluster_uuid, type => "connection", status => "ok", data => '' });
            push(@health_status, { item_id => $cluster_uuid, type => "data", status => "ok", data => '' });
        }
        $xormon->hasData(1);
    }
    else {
        for my $cluster_index (0 .. $cluster_count - 1) {
            my $cluster_uuid = $cluster_uuids->[$cluster_index];
            push(@health_status, { item_id => $cluster_uuid, type => "data", status => "error", data => "Unable to get actual node perf data" });
        }
        $xormon->hasData(0, "Unable to get actual node perf data");
    }
    $xormon->saveStatus(\@health_status);

    # Save cluster & node data
    $ctx->save_perf();
    $ctx->update_service_data('cluster_uuids', $cluster_uuids, 1);
    $ctx->update_service_data('timestamp_cluster_node', $timestamp_end - 300);

    # Save cluster_name_map for backward-compatible cluster ID resolution
    $ctx->update_service_data('cluster_name_map', $ctx->get_cluster_name_map(), 1);

    # Save uuid_format for migration detection on next run
    my $cluster_api_version = $ctx->get_api_version('cluster');
    if (defined $cluster_api_version) {
        $ctx->update_service_data('uuid_format', $cluster_api_version, 1);
    }

    # Process VMs
    my $vm_processor = nutanix_vm->new($ctx);
    $vm_processor->process();

    # Process recovery points / snapshots (before save_perf so snapshot size is included in VM perf data)
    my $snapshot_processor = nutanix_snapshot->new($ctx);
    $snapshot_processor->process();

    # Save VM data
    $ctx->save_perf();
    $ctx->update_service_data('timestamp_vm', $timestamp_end - 300);

    # Process disks
    my $disk_processor = nutanix_disk->new($ctx);
    $disk_processor->process();

    # Process storage pools
    my $pool_processor = nutanix_pool->new($ctx);
    $pool_processor->process();

    # Process storage containers
    my $container_processor = nutanix_container->new($ctx);
    $container_processor->process();

    # Process volume groups (v4 only)
    my $volume_group_processor = nutanix_volume_group->new($ctx);
    $volume_group_processor->process();

    # Save disk, pool, container, volume_group data
    $ctx->save_perf();
    $ctx->update_service_data('timestamp_disk_container_pool', $timestamp_end - 300);

    # Persist newly confirmed pool UUIDs so future runs skip the backend lookup
    if ($ctx->{pool_uuid_map_dirty}) {
        $ctx->update_service_data('pool_uuid_map', $ctx->{pool_uuid_map}, 1);
    }

    # Process virtual disks
    my $vdisk_processor = nutanix_vdisk->new($ctx);
    $vdisk_processor->process();

    # Save vdisk data
    $ctx->save_perf();
    $ctx->update_service_data('timestamp_vdisk', $timestamp_end - 300);

    # Process alerts (before health — v4 health reads alerts from conf)
    my $alerts_processor = nutanix_alerts->new($ctx);
    $alerts_processor->process();

    # Process health status
    my $health_processor = nutanix_health->new($ctx);
    my $hs = $health_processor->process();

    # Process events
    my $events_processor = nutanix_events->new($ctx);
    $events_processor->process();

    # Save final timestamp
    $ctx->update_service_data('timestamp', $timestamp_end - 300);

    # Save architecture
    $ctx->save_architecture();

    # Save configuration
    $ctx->save_conf();

    # Save health status
    $xormon->saveStatus($hs);

    return 1;
}

# API test function
sub apitest {
    my ($client, $data) = @_;

    my $test = Test->new($client);

    # Configuration validation
    my @variables = ("host", "port", "username", "password");
    foreach my $variable (@variables) {
        unless (defined $data->{$variable} && $data->{$variable} ne '') {
            $test->addSection("Configuration check", 0, "Cannot continue, $variable is not configured!");
            $test->stop();
            return;
        }
    }
    $test->addSection("Configuration check", 1);

    # TCP connection test
    my $connected = Test::connTest($data->{host}, $data->{port});
    if ($connected == 1) {
        $test->addSection("TCP connection test", 1);
    }
    else {
        $test->addSection("TCP connection test", 0,
            "TCP connection to " . $data->{host} . ":" . $data->{port} . " has failed! Open it on the firewall.");
        $test->stop();
        return;
    }

    # Auth test - use deployment type's cluster API version
    my $api_versions = get_api_versions($data->{type});
    my $cluster_api = $api_versions->{cluster};

    my $nutanix = Nutanix->new(
        $data->{protocol},
        $data->{host},
        $data->{port},
        $data->{username},
        $data->{password}
    );

    my $auth_test = $nutanix->authTest($cluster_api);
    if ($auth_test == 1) {
        $test->addSection("Auth test", 1);
    }
    else {
        $test->addSection("Auth test", 0, "Wrong credentials");
        $test->stop();
        return;
    }

    # Data test - use deployment type's cluster API version
    my $clusters = $nutanix->getClusters($cluster_api);

    my $cluster_count;
    if ($cluster_api eq "v4") {
        $cluster_count = $clusters->{metadata}{totalAvailableResults};
    } elsif ($cluster_api eq "v3") {
        $cluster_count = $clusters->{metadata}{total_matches};
    } elsif ($cluster_api eq "v2") {
        $cluster_count = $clusters->{metadata}{total_entities};
    } else {
        $cluster_count = $clusters->{metadata}{totalEntities};
    }

    if (defined $cluster_count && $cluster_count >= 1) {
        $test->addSection("Data test", 1, "Number of clusters: $cluster_count");
    }
    else {
        $test->addSection("Data test", 0, "Can not list clusters");
    }

    $test->stop();

    return;
}

__END__

=head1 NAME

nutanix-service.pl - Nutanix data collection service

=head1 DESCRIPTION

This service collects performance and configuration data from Nutanix clusters.
It supports API versions v1, v2, v3, and v4 with automatic version detection based
on deployment type (central_v4, central, element, element_old).

=head1 ARCHITECTURE

This version uses modular components:
- nutanix_config - API version maps and metrics dictionary
- nutanix_context - Shared processing context
- nutanix_cluster, nutanix_host, nutanix_vm, etc. - Entity processors
- nutanix_v1_adapter..nutanix_v4_adapter - API version adapters
- nutanix_metrics_processor - Metrics transformation

=cut
