package nutanix_alerts;

# Alerts processor for Nutanix Service

use strict;
use warnings;
use JSON qw(encode_json);
use POSIX qw(ceil);
use Time::Piece;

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

# Process alerts
sub process {
    my ($self) = @_;

    my $ctx = $self->ctx;
    my $nutanix = $ctx->get_nutanix();
    my $first_cluster_id = $ctx->{first_cluster_id};
    my $api_version = $ctx->get_api_version('alerts');

    # Use timestamp_start from context (last read time)
    my $alerts_start = $ctx->{timestamp_start};
    my $alerts_response = $nutanix->getAlerts($alerts_start, $api_version);

    $ctx->log_info("fetching alerts");

    my %alerts = ();

    # Detect v4 format (data key) vs v2 format (entities key)
    my $is_v4 = exists $alerts_response->{data};
    my $entities = $is_v4 ? $alerts_response->{data} : $alerts_response->{entities};

    if (defined $entities && ref($entities) eq 'ARRAY') {
        my $entity_count = scalar(@{$entities});

        for my $entity_index (0 .. $entity_count - 1) {
            my $alert = $entities->[$entity_index];

            if ($is_v4) {
                # V4 format processing (monitoring/v4.0/serviceability/alerts)
                my $alert_id = $alert->{extId} // $alert->{id} // '';

                $alerts{$alert_id}{id} = $alert_id;
                $alerts{$alert_id}{created_time_stamp_in_usecs} = _iso_to_usecs($alert->{creationTime});
                $alerts{$alert_id}{last_occurrence_time_stamp_in_usecs} = _iso_to_usecs($alert->{lastUpdatedTime});
                $alerts{$alert_id}{severity} = $alert->{severity} // '';
                $alerts{$alert_id}{cluster} = $alert->{originatingClusterUUID}
                    // $alert->{clusterUUID}
                    // ($alert->{sourceEntity} ? $alert->{sourceEntity}{extId} : undef)
                    // '';
                $alerts{$alert_id}{resolved} = $alert->{isResolved} // 0;

                # Build context dictionary from parameters array
                my %context_dict = ();
                my $params = $alert->{parameters} // [];

                if (ref($params) eq 'ARRAY') {
                    for my $param (@{$params}) {
                        my $name = $param->{paramName} // next;
                        my $pv = $param->{paramValue} // {};
                        my $value = $pv->{stringValue} // $pv->{intValue} // $pv->{floatValue} // '';
                        $context_dict{$name} = $value;
                    }
                }

                # Process message with context substitution
                my $message = $alert->{message} // $alert->{defaultMessage};
                if (defined $message) {
                    for my $key (keys %context_dict) {
                        $message =~ s/\{$key\}/$context_dict{$key}/g;
                    }
                    $alerts{$alert_id}{message} = $message;
                }

                # Process alert title with context substitution
                my $alert_title = $alert->{title} // $alert->{alertTitle} // $alert->{alert_title};
                if (defined $alert_title) {
                    for my $key (keys %context_dict) {
                        $alert_title =~ s/\{$key\}/$context_dict{$key}/g;
                    }
                    $alerts{$alert_id}{alert_title} = $alert_title;
                }
            } else {
                # V2 format processing (original logic)
                my $alert_id = $alert->{id};

                $alerts{$alert_id}{id} = $alert_id;
                $alerts{$alert_id}{created_time_stamp_in_usecs} = $alert->{created_time_stamp_in_usecs};
                $alerts{$alert_id}{last_occurrence_time_stamp_in_usecs} = $alert->{last_occurrence_time_stamp_in_usecs};
                $alerts{$alert_id}{severity} = $alert->{severity};
                $alerts{$alert_id}{cluster} = $alert->{cluster_uuid};
                $alerts{$alert_id}{resolved_time_stamp_in_usecs} = $alert->{resolved_time_stamp_in_usecs};

                my %context_dict = ();
                my $context_types = $alert->{context_types};
                my $context_values = $alert->{context_values};

                if (defined $context_types && ref($context_types) eq 'ARRAY') {
                    my $context_count = scalar(@{$context_types});
                    for my $ctx_index (0 .. $context_count - 1) {
                        my $ctx_type = $context_types->[$ctx_index];
                        my $ctx_value = $context_values->[$ctx_index];
                        $context_dict{$ctx_type} = $ctx_value;
                    }
                }

                my $message = $alert->{message};
                if (defined $message) {
                    my @dict_keys = keys(%context_dict);
                    for my $key_index (0 .. $#dict_keys) {
                        my $key = $dict_keys[$key_index];
                        my $value = $context_dict{$key};
                        $message =~ s/\{$key\}/$value/g;
                    }
                    $alerts{$alert_id}{message} = $message;
                }

                my $alert_title = $alert->{alert_title};
                if (defined $alert_title) {
                    my @dict_keys = keys(%context_dict);
                    for my $key_index (0 .. $#dict_keys) {
                        my $key = $dict_keys[$key_index];
                        my $value = $context_dict{$key};
                        $alert_title =~ s/\{$key\}/$value/g;
                    }
                    $alerts{$alert_id}{alert_title} = $alert_title;
                }
            }
        }
    }

    # Sort alerts by creation time (descending)
    my @sorted_alerts = sort {
        ($b->{created_time_stamp_in_usecs} // 0) <=> ($a->{created_time_stamp_in_usecs} // 0)
    } values(%alerts);

    # Store in cluster config
    if (defined $first_cluster_id) {
        # utf8(0): the payload POST encodes this again, see nutanix_snapshot.pm
        $ctx->set_conf($first_cluster_id, 'alerts', JSON->new->utf8(0)->encode(\@sorted_alerts));
    }

    return \@sorted_alerts;
}

# Convert ISO 8601 timestamp to microseconds
sub _iso_to_usecs {
    my ($iso_str) = @_;
    return undef unless defined $iso_str && $iso_str ne '';

    # Parse ISO 8601 format (e.g. "2026-01-15T12:31:00.000Z" or "2026-01-15T12:31:00Z")
    $iso_str =~ s/\.\d+Z$/Z/;  # Strip fractional seconds
    my $t = eval { Time::Piece->strptime($iso_str, "%Y-%m-%dT%H:%M:%SZ") };
    return undef unless defined $t;
    return $t->epoch * 1000000;
}

1;
