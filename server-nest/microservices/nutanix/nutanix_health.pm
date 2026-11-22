package nutanix_health;

# Health status processor for Nutanix Service
# Supports v4 (derived from context data + alerts) and legacy v1/v2 (NCC API)

use strict;
use warnings;
use JSON qw(encode_json decode_json);
use Xormon;

# Constructor
sub new {
    my ($class, $context) = @_;

    my $self = {
        context => $context,
    };

    bless $self, $class;
    return $self;
}

# Get context
sub ctx {
    my ($self) = @_;
    return $self->{context};
}

# Process health status — routes to v4 or legacy based on API version
sub process {
    my ($self) = @_;

    my $ctx = $self->ctx;
    my $api_version = $ctx->get_api_version('health');

    if (defined $api_version && $api_version eq 'v4') {
        return $self->process_v4();
    }

    return $self->process_legacy();
}

# V4 health processor — derives health from context data (hosts, clusters, alerts)
# No direct API calls; reads from conf populated by host/cluster/alerts processors
sub process_v4 {
    my ($self) = @_;

    my $ctx = $self->ctx;
    my $first_cluster_id = $ctx->{first_cluster_id};
    my $host_cluster_map = $ctx->{host_cluster_map};

    # Fallback to legacy if no host data available (context not populated)
    if (!defined $host_cluster_map || scalar(keys %{$host_cluster_map}) == 0) {
        $ctx->log_info("v4 health: no host data in context, falling back to legacy");
        return $self->process_legacy();
    }

    $ctx->log_info("processing health status from v4 context data");

    my @health_status = ();
    my %cluster_status = ();  # cluster_uuid => {status, issues[]}

    # Initialize cluster statuses
    for my $cluster_uuid (@{$ctx->{cluster_uuids}}) {
        $cluster_status{$cluster_uuid} = { status => 'ok', issues => [] };
    }

    # Phase 1: Derive host health from conf data
    for my $host_uuid (keys %{$host_cluster_map}) {
        my $cluster_uuid = $host_cluster_map->{$host_uuid};
        my $node_status = $ctx->get_conf($host_uuid, 'node_status') // '';
        my $acropolis_state = $ctx->get_conf($host_uuid, 'acropolis_state') // '';
        my $maintenance_state = $ctx->get_conf($host_uuid, 'maintenance_state') // '';
        my $host_name = $ctx->get_conf($host_uuid, 'name') // $host_uuid;

        if ($node_status ne '' && $node_status ne 'NORMAL') {
            my $issue = "Host $host_name: node_status=$node_status";
            $self->_escalate_cluster_status(\%cluster_status, $cluster_uuid, 'error', $issue);
        }

        if ($acropolis_state ne '' && $acropolis_state ne 'CONNECTED') {
            my $issue = "Host $host_name: acropolis_state=$acropolis_state";
            $self->_escalate_cluster_status(\%cluster_status, $cluster_uuid, 'error', $issue);
        }

        if ($maintenance_state ne '' && lc($maintenance_state) ne 'normal') {
            my $issue = "Host $host_name: maintenance_state=$maintenance_state";
            $self->_escalate_cluster_status(\%cluster_status, $cluster_uuid, 'warning', $issue);
        }
    }

    # Phase 2: Derive health from alerts
    if (defined $first_cluster_id) {
        my $alerts_json = $ctx->get_conf($first_cluster_id, 'alerts');
        if (defined $alerts_json && $alerts_json ne '') {
            my $alerts = eval { decode_json($alerts_json) };
            if (defined $alerts && ref($alerts) eq 'ARRAY') {
                for my $alert (@{$alerts}) {
                    # Skip resolved alerts
                    next if defined $alert->{resolved_time_stamp_in_usecs}
                        && $alert->{resolved_time_stamp_in_usecs};

                    my $severity = $alert->{severity} // '';
                    my $alert_cluster = $alert->{cluster} // $first_cluster_id;

                    # Resolve cluster UUID if needed
                    $alert_cluster = $ctx->resolve_uuid($alert_cluster)
                        if defined $alert_cluster && $alert_cluster ne '';
                    $alert_cluster = $first_cluster_id
                        if !defined $alert_cluster || $alert_cluster eq ''
                           || !exists $cluster_status{$alert_cluster};

                    my $alert_title = $alert->{alert_title} // $alert->{message} // 'Unknown alert';

                    if ($severity =~ /critical/i) {
                        $self->_escalate_cluster_status(\%cluster_status, $alert_cluster, 'error', $alert_title);
                    }
                    elsif ($severity =~ /warning/i) {
                        $self->_escalate_cluster_status(\%cluster_status, $alert_cluster, 'warning', $alert_title);
                    }
                }
            }
        }
    }

    # Build health_status array
    for my $cluster_uuid (keys %cluster_status) {
        my $cs = $cluster_status{$cluster_uuid};
        my $data = scalar(@{$cs->{issues}}) > 0
            ? join('; ', @{$cs->{issues}}[0 .. (scalar(@{$cs->{issues}}) > 5 ? 4 : $#{$cs->{issues}})])
            : undef;

        push(@health_status, {
            item_id => $cluster_uuid,
            status  => $cs->{status},
            data    => $data,
        });
    }

    # Process detailed health status
    my %hs_detail = ();
    $self->process_v4_detailed_health(\%hs_detail);

    # Store hs detail in cluster config for all clusters
    my $cluster_uuids = $ctx->{cluster_uuids};
    # utf8(0): the payload POST encodes this again, see nutanix_snapshot.pm
    my $hs_json = JSON->new->utf8(0)->encode(\%hs_detail);
    for my $cluster_index (0 .. $#{$cluster_uuids}) {
        my $cluster_uuid = $cluster_uuids->[$cluster_index];
        $ctx->set_conf($cluster_uuid, 'hs', $hs_json);
    }

    return \@health_status;
}

# V4 detailed health — builds hs_detail from conf data + alerts
sub process_v4_detailed_health {
    my ($self, $hs_detail) = @_;

    my $ctx = $self->ctx;
    my $host_cluster_map = $ctx->{host_cluster_map};
    my $first_cluster_id = $ctx->{first_cluster_id};

    # Fallback if no host data
    if (!defined $host_cluster_map || scalar(keys %{$host_cluster_map}) == 0) {
        return $self->process_detailed_health($hs_detail);
    }

    # Parse alerts once for reuse
    my $alerts = [];
    if (defined $first_cluster_id) {
        my $alerts_json = $ctx->get_conf($first_cluster_id, 'alerts');
        if (defined $alerts_json && $alerts_json ne '') {
            $alerts = eval { decode_json($alerts_json) } // [];
        }
    }

    # Build host-level detail
    for my $host_uuid (keys %{$host_cluster_map}) {
        my $node_status = $ctx->get_conf($host_uuid, 'node_status') // 'NORMAL';
        my $acropolis_state = $ctx->get_conf($host_uuid, 'acropolis_state') // 'CONNECTED';
        my $maintenance_state = $ctx->get_conf($host_uuid, 'maintenance_state') // '';

        my $status = 'Good';
        if ($node_status ne 'NORMAL' || $acropolis_state ne 'CONNECTED') {
            $status = 'Error';
        }
        elsif ($maintenance_state ne '' && lc($maintenance_state) ne 'normal') {
            $status = 'Warning';
        }

        $hs_detail->{hosts}{$host_uuid}{status} = $status;

        if ($status ne 'Good') {
            if ($node_status ne 'NORMAL') {
                $hs_detail->{hosts}{$host_uuid}{errors}{"node_status"} = {
                    id          => "node_status",
                    status      => 'Error',
                    name        => "Node Status",
                    description => "Node status is $node_status",
                };
            }
            if ($acropolis_state ne 'CONNECTED') {
                $hs_detail->{hosts}{$host_uuid}{errors}{"acropolis_state"} = {
                    id          => "acropolis_state",
                    status      => 'Error',
                    name        => "Acropolis Connection",
                    description => "Acropolis connection state is $acropolis_state",
                };
            }
            if ($maintenance_state ne '' && lc($maintenance_state) ne 'normal') {
                $hs_detail->{hosts}{$host_uuid}{errors}{"maintenance_state"} = {
                    id          => "maintenance_state",
                    status      => 'Warning',
                    name        => "Maintenance State",
                    description => "Host is in maintenance state: $maintenance_state",
                };
            }
        }
    }

    # Build VM-level detail — default Good (v4 has no VM health checks)
    my $vm_uuids = $ctx->get_vm_uuids();
    for my $vm_uuid (@{$vm_uuids}) {
        $hs_detail->{vms}{$vm_uuid}{status} = 'Good';
    }

    # Build cluster-level detail from alerts
    for my $cluster_uuid (@{$ctx->{cluster_uuids}}) {
        $hs_detail->{clusters}{$cluster_uuid}{status} = 'Good';
    }

    # Process alerts as health issues
    for my $alert (@{$alerts}) {
        # Skip resolved alerts
        next if defined $alert->{resolved_time_stamp_in_usecs}
            && $alert->{resolved_time_stamp_in_usecs};

        my $alert_id = $alert->{id} // '';
        my $severity = $alert->{severity} // '';
        my $alert_cluster = $alert->{cluster} // $first_cluster_id // '';

        # Resolve cluster UUID
        $alert_cluster = $ctx->resolve_uuid($alert_cluster)
            if defined $alert_cluster && $alert_cluster ne '';

        # Fall back to first cluster if not found
        if (!defined $alert_cluster || $alert_cluster eq ''
            || !exists $hs_detail->{clusters}{$alert_cluster}) {
            $alert_cluster = $first_cluster_id;
        }
        next if !defined $alert_cluster;

        my $alert_status;
        if ($severity =~ /critical/i) {
            $alert_status = 'Critical';
        }
        elsif ($severity =~ /warning/i) {
            $alert_status = 'Warning';
        }
        else {
            next;
        }

        # Escalate cluster status
        my $current = $hs_detail->{clusters}{$alert_cluster}{status} // 'Good';
        if ($alert_status eq 'Critical'
            || ($alert_status eq 'Warning' && $current eq 'Good')) {
            $hs_detail->{clusters}{$alert_cluster}{status} = $alert_status;
        }

        # Add alert as error entry
        $hs_detail->{clusters}{$alert_cluster}{errors}{$alert_id} = {
            id          => $alert_id,
            status      => $alert_status,
            name        => $alert->{alert_title} // 'Alert',
            description => $alert->{message} // '',
        };
    }

    return;
}

# Escalate cluster status (ok < warning < error)
sub _escalate_cluster_status {
    my ($self, $cluster_status, $cluster_uuid, $new_status, $issue) = @_;

    return if !defined $cluster_uuid || !exists $cluster_status->{$cluster_uuid};

    my $cs = $cluster_status->{$cluster_uuid};
    push(@{$cs->{issues}}, $issue);

    if ($new_status eq 'error') {
        $cs->{status} = 'error';
    }
    elsif ($new_status eq 'warning' && $cs->{status} ne 'error') {
        $cs->{status} = 'warning';
    }

    return;
}

# Legacy health processor (v1/v2 NCC API)
sub process_legacy {
    my ($self) = @_;

    my $ctx = $self->ctx;
    my $nutanix = $ctx->get_nutanix();
    my $first_cluster_id = $ctx->{first_cluster_id};

    $ctx->log_info("fetching health status");

    my @health_status = ();
    my %hs_mapping = ();
    my $global_status;

    my $healths = $nutanix->getHealthSummary();
    Xormon::keepLastResponse($healths, 'nutanix', $ctx->{hostcfg_id}, 'health');

    if (ref($healths) eq 'ARRAY') {
        my $health_count = scalar(@{$healths});

        for my $health_index (0 .. $health_count - 1) {
            my $health = $healths->[$health_index];

            if (!defined $health->{entityType}) {
                next;
            }

            my $entity_type = $health->{entityType};
            if ($entity_type ne "CLUSTER" && $entity_type ne "HOST" && $entity_type ne "VM") {
                next;
            }

            my $status = 'ok';
            my $detailed_summary = $health->{detailedCheckSummary};

            if (defined $detailed_summary && ref($detailed_summary) eq 'HASH') {
                my @check_ids = keys(%{$detailed_summary});

                for my $check_index (0 .. $#check_ids) {
                    my $check_id = $check_ids[$check_index];
                    my $test = $detailed_summary->{$check_id};

                    my $has_critical = ($test->{Critical} eq "1");
                    my $has_error = ($test->{Error} eq "1");
                    my $has_warning = ($test->{Warning} eq "1");

                    if ($has_critical || $has_error || $has_warning) {
                        if ($has_critical || $has_error) {
                            $status = 'error';
                        }
                        else {
                            $status = 'warning';
                        }

                        # Update global status
                        if (!defined $global_status) {
                            $global_status = $status;
                        }
                        elsif ($status eq 'error') {
                            $global_status = $status;
                        }
                        elsif ($status eq 'warning' && $global_status ne 'error') {
                            $global_status = $status;
                        }

                        # Get check details
                        my $test_response = $nutanix->getHealthCheck($check_id);
                        if (exists $test_response->{name}) {
                            my @id_parts = split(/::/, $test_response->{id});
                            my $mapping_id = $id_parts[0];

                            if (!defined $hs_mapping{$mapping_id}) {
                                $hs_mapping{$mapping_id}{status} = $status;
                                $hs_mapping{$mapping_id}{data} = $test_response->{description};
                            }
                            elsif ($hs_mapping{$mapping_id}{status} ne 'error') {
                                $hs_mapping{$mapping_id}{status} = $status;
                                $hs_mapping{$mapping_id}{data} = $test_response->{description};
                            }
                        }
                    }
                }

                # Handle case where detailedCheckSummary is empty but healthSummary exists
                my $summary_key_count = scalar(@check_ids);
                if ($summary_key_count == 0 && $entity_type eq "CLUSTER" && defined $health->{healthSummary}) {
                    my $health_summary = $health->{healthSummary};
                    if ($health_summary->{Critical} != 0 || $health_summary->{Error} != 0) {
                        $status = 'error';
                    }
                    elsif ($health_summary->{Warning} != 0) {
                        $status = 'warning';
                    }

                    $hs_mapping{$first_cluster_id}{status} = $status;
                    $hs_mapping{$first_cluster_id}{data} = "API did not return status details";
                }

                if (!defined $hs_mapping{$first_cluster_id}) {
                    $hs_mapping{$first_cluster_id}{status} = $status;
                }
            }
        }
    }

    # Build health status array
    my @mapping_ids = keys(%hs_mapping);
    for my $mapping_index (0 .. $#mapping_ids) {
        my $id = $mapping_ids[$mapping_index];
        my %status_entry = (
            "item_id" => $id,
            "status"  => $hs_mapping{$id}{status},
            "data"    => $hs_mapping{$id}{data},
        );
        push(@health_status, \%status_entry);
    }

    # Process detailed health status
    my %hs_detail = ();
    $self->process_detailed_health(\%hs_detail);

    # Store hs detail in cluster config for all clusters
    my $cluster_uuids = $ctx->{cluster_uuids};
    # utf8(0): the payload POST encodes this again, see nutanix_snapshot.pm
    my $hs_json = JSON->new->utf8(0)->encode(\%hs_detail);
    for my $cluster_index (0 .. $#{$cluster_uuids}) {
        my $cluster_uuid = $cluster_uuids->[$cluster_index];
        $ctx->set_conf($cluster_uuid, 'hs', $hs_json);
    }

    return \@health_status;
}

# Process detailed health status (legacy v1/v2)
sub process_detailed_health {
    my ($self, $hs_detail) = @_;

    my $ctx = $self->ctx;
    my $nutanix = $ctx->get_nutanix();

    my @health_items = (
        { item => "vms",      uuid_text => "uuid" },
        { item => "hosts",    uuid_text => "uuid" },
        { item => "clusters", uuid_text => "uuid" },
    );

    my $item_count = scalar(@health_items);
    for my $item_index (0 .. $item_count - 1) {
        my $health_item = $health_items[$item_index];
        my $item_name = $health_item->{item};
        my $uuid_key = $health_item->{uuid_text};

        my $healths = $nutanix->getItemHealth($item_name);
        my $entities = $healths->{entities};

        if (!defined $entities || ref($entities) ne 'ARRAY') {
            next;
        }

        my $entity_count = scalar(@{$entities});
        for my $entity_index (0 .. $entity_count - 1) {
            my $health = $entities->[$entity_index];
            my $entity_uuid = $health->{$uuid_key};
            my $health_status = $health->{healthSummary}{healthStatus};

            $hs_detail->{$item_name}{$entity_uuid}{status} = $health_status;

            if ($health_status ne "Good") {
                my $check_summaries = $health->{healthSummary}{healthCheckSummaries};

                if (defined $check_summaries && ref($check_summaries) eq 'HASH') {
                    my @check_keys = keys(%{$check_summaries});

                    for my $check_index (0 .. $#check_keys) {
                        my $check_key = $check_keys[$check_index];
                        my $check_status = $check_summaries->{$check_key}{healthStatus};

                        if ($check_status ne "Good") {
                            $hs_detail->{$item_name}{$entity_uuid}{errors}{$check_key}{id} = $check_key;
                            $hs_detail->{$item_name}{$entity_uuid}{errors}{$check_key}{status} = $check_status;

                            my $test_response = $nutanix->getHealthCheck($check_key);
                            if (exists $test_response->{name}) {
                                $hs_detail->{$item_name}{$entity_uuid}{errors}{$check_key}{name} = $test_response->{name};
                                $hs_detail->{$item_name}{$entity_uuid}{errors}{$check_key}{description} = $test_response->{description};
                            }
                        }
                    }
                }
            }
        }
    }

    return;
}

1;
