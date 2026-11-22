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
use nutanix_adapter_factory;
use nutanix_context;
use nutanix_cluster;
use nutanix_host;
use nutanix_host_nic;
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
use nutanix_async;

$SIG{CHLD} = 'IGNORE';

my $DEFAULT_PORT = 3105;

# How far back a per-entity start may be pulled to re-read a window a previous
# cycle lost. Kept well under the one hour start_offset of the _1m and _5m
# continuous aggregates (src/service/metrics/TableGenerator.ts): samples
# written later than that land in the raw table but never reach the views the
# graphs read, and every coarser aggregate is built from _1m in turn.
my $BACKFILL_MAX = 2400;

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

        my $decoded = eval { decode_json($data) };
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

# Where one entity type should resume reading stats.
#
# A stored timestamp newer than the global start avoids re-reading what we
# already have. One that is older means a previous cycle lost data there, so we
# deliberately go back for it -- but never further than the continuous
# aggregates can still absorb, or the backfilled samples would only ever reach
# the raw table.
sub entity_start {
    my ($stored, $default, $floor) = @_;

    # After a long outage the global start is already older than the floor, and
    # that catch-up read predates this backfill logic -- don't shorten it.
    $floor = $default if $default < $floor;

    my $start = defined $stored ? $stored : $default;
    $start = $floor if $start < $floor;

    return $start;
}

# What to store as the resume point of one entity type.
#
# The default keeps the five minute overlap this collector has always had. When
# an entity reported a watermark -- it failed, or its newest sample is older
# than that -- the stored value follows the watermark instead, so the window we
# did not get is asked for again next cycle rather than skipped for good.
sub watermark_timestamp {
    my ($ctx, $entity, $timestamp_end) = @_;

    my $default = $timestamp_end - 300;
    my $watermark = $ctx->get_perf_watermark($entity);

    return $default if !defined $watermark || $watermark > $default;
    return $watermark;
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

    # Initialize async HTTP client. The slots are the concurrency of an
    # unpaced batch; nutanix_async never adds more than one wave at a time
    # while pacing, so this does not widen a paced burst.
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
    my $backfill_floor = $timestamp_end - $BACKFILL_MAX;

    my $timestamp_start_cluster_node = entity_start($service_data->{timestamp_cluster_node}, $timestamp_start, $backfill_floor);
    my $timestamp_start_vm = entity_start($service_data->{timestamp_vm}, $timestamp_start, $backfill_floor);
    my $timestamp_start_disk_container_pool = entity_start($service_data->{timestamp_disk_container_pool}, $timestamp_start, $backfill_floor);
    my $timestamp_start_vdisk = entity_start($service_data->{timestamp_vdisk}, $timestamp_start, $backfill_floor);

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

    # Process host NICs (v4 only, configuration only) -- after hosts so the
    # owning host is already in the architecture
    my $host_nic_processor = nutanix_host_nic->new($ctx);
    $host_nic_processor->process();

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
    $ctx->update_service_data('timestamp_cluster_node', watermark_timestamp($ctx, 'cluster_node', $timestamp_end), 1);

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
    $ctx->update_service_data('timestamp_vm', watermark_timestamp($ctx, 'vm', $timestamp_end), 1);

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
    $ctx->update_service_data('timestamp_disk_container_pool', watermark_timestamp($ctx, 'disk_container_pool', $timestamp_end), 1);

    # Persist newly confirmed pool UUIDs so future runs skip the backend lookup
    if ($ctx->{pool_uuid_map_dirty}) {
        $ctx->update_service_data('pool_uuid_map', $ctx->{pool_uuid_map}, 1);
    }

    # Process virtual disks
    my $vdisk_processor = nutanix_vdisk->new($ctx);
    $vdisk_processor->process();

    # Save vdisk data
    $ctx->save_perf();
    $ctx->update_service_data('timestamp_vdisk', watermark_timestamp($ctx, 'vdisk', $timestamp_end), 1);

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

    # One write for every service_data key staged during the run
    $ctx->flush_service_data();

    return 1;
}

# API test function
sub apitest {
    my ($client, $data) = @_;

    my $test = Test->new($client);
    my $logger = test_logger($data);

    if (defined $logger) {
        $logger->info("Connection test started for " . ($data->{host} // '?')
            . ", API type " . ($data->{type} // '?'));
    }

    # Configuration validation
    my @variables = ("host", "port", "username", "password");
    foreach my $variable (@variables) {
        unless (defined $data->{$variable} && $data->{$variable} ne '') {
            test_section($test, $logger, "Configuration check", 0, "Cannot continue, $variable is not configured!");
            $test->stop();
            return;
        }
    }
    test_section($test, $logger, "Configuration check", 1);

    # TCP connection test
    my $connected = Test::connTest($data->{host}, $data->{port});
    if ($connected == 1) {
        test_section($test, $logger, "TCP connection test", 1);
    }
    else {
        test_section($test, $logger, "TCP connection test", 0,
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
        test_section($test, $logger, "Auth test", 1);
    }
    else {
        test_section($test, $logger, "Auth test", 0, $nutanix->authFailureText());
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

    # A Prism Central answers for itself as well as for its registered Prism
    # Elements, so the bare cluster count says nothing about what can be
    # monitored -- count the AOS clusters out of the same response.
    my $is_central = defined $data->{type} && $data->{type} =~ /^central/;
    my $aos_count = count_aos_clusters($cluster_api, $clusters);

    if (defined $cluster_count && $cluster_count >= 1) {
        my $data_text = "Number of clusters: $cluster_count";
        $data_text .= ", Prism Element (AOS): $aos_count" if $is_central;
        test_section($test, $logger, "Data test", 1, $data_text);
    }
    else {
        test_section($test, $logger, "Data test", 0, "Can not list clusters");
        $test->stop();
        return;
    }

    version_test($test, $logger, $nutanix, $cluster_api, $aos_count) if $is_central;

    $test->stop();

    return;
}

# The connection test answers over the websocket only, so the reason a device
# failed is gone the moment the dialog is closed -- and support is asked about it
# days later. Mirror every section into the per-device log as well.
sub test_logger {
    my ($data) = @_;

    return undef if !defined $data->{hostcfg_id} || !defined $data->{hostalias};

    # A log that cannot be opened must not take the connection test down with it.
    my $logger = eval { XormonLogger->new('nutanix', $data->{hostcfg_id}, $data->{hostalias}) };

    return $logger;
}

# addSection, plus the same verdict in the device log.
sub test_section {
    my ($test, $logger, $label, $success, $text, $acceptable) = @_;

    $test->addSection($label, $success, $text, $acceptable);

    return if !defined $logger;

    my $line = "Connection test - $label: " . ($success ? "OK" : "FAILED");
    if (defined $text && $text ne '') {
        # Sections are multi-line for the dialog; the log wants one line per entry.
        my $flat = $text;
        $flat =~ s/\s*\n\s*/ | /g;
        $line .= " - $flat";
    }

    $success ? $logger->info($line) : $logger->error($line);

    return;
}

# Number of Prism Element (AOS) clusters in a cluster list response.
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

# A Prism Central that lists only itself has nothing to monitor: no hosts, no
# VMs, no performance -- while auth and the cluster list both still pass, so the
# connection test would otherwise come back green. Say so, and where the other
# API version does see the registered Prism Elements, name the fix.
sub version_test {
    my ($test, $logger, $nutanix, $cluster_api, $aos_count) = @_;

    if ($aos_count >= 1) {
        test_section($test, $logger, "Registered Prism Element", 1,
            "Prism Element clusters visible over API $cluster_api: $aos_count");
        return;
    }

    test_section($test, $logger, "Registered Prism Element", 0,
          "Prism Central reports no Prism Element (AOS) cluster over API $cluster_api. "
        . "Only the Prism Central itself is visible, so no hosts, VMs or performance data "
        . "will be collected.", 1);

    # Only recommend the other API version when it actually sees more -- a Prism
    # Central with nothing registered must not be told to switch versions.
    my $other_api  = $cluster_api eq "v4" ? "v3" : "v4";
    my $other_type = $cluster_api eq "v4" ? "Prism Central (API v3)" : "Prism Central (API v4)";
    my $other_aos  = count_aos_clusters($other_api, $nutanix->getClusters($other_api));

    if ($other_aos >= 1) {
        test_section($test, $logger, "API version", 0,
              "API $other_api lists $other_aos Prism Element cluster(s) where API $cluster_api lists none. "
            . "Change this device's type to '$other_type'.", 1);
    }
    else {
        test_section($test, $logger, "API version", 0,
              "API $other_api does not see them either. Check that a Prism Element is registered to "
            . "this Prism Central and that the monitoring account has a role covering it.", 1);
    }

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
