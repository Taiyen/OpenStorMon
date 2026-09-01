package nutanix_events;

# Events processor for Nutanix Service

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

# Process events
sub process {
    my ($self) = @_;

    my $ctx = $self->ctx;
    my $nutanix = $ctx->get_nutanix();
    my $api_version = $ctx->get_api_version('events');

    # Use timestamp_start from context (last read time)
    my $events_start = $ctx->{timestamp_start};
    my $events_response = $nutanix->getEvents($events_start, $api_version);

    $ctx->log_info("fetching events");

    my @events_data = ();

    # Detect v4 format (data key) vs v2 format (entities key)
    my $is_v4 = exists $events_response->{data};
    my $entities = $is_v4 ? $events_response->{data} : $events_response->{entities};

    if (defined $entities && ref($entities) eq 'ARRAY') {
        my $entity_count = scalar(@{$entities});

        for my $entity_index (0 .. $entity_count - 1) {
            my $event = $entities->[$entity_index];

            if ($is_v4) {
                # V4 format processing (monitoring/v4.0/serviceability/events)
                # Skip events older than start time (v4 API doesn't support time filtering)
                my $event_time_ms = _iso_to_msecs($event->{creationTime});
                if ($event_time_ms > 0 && $events_start > 0 && $event_time_ms < $events_start * 1000) {
                    next;
                }

                my $severity = $event->{severity} // '';

                # Skip audit and info events (v4 uses AUDIT/INFO without k-prefix)
                if ($severity eq "AUDIT" || $severity eq "INFO" ||
                    $severity eq "kAudit" || $severity eq "kInfo") {
                    next;
                }

                # Build context dictionary from parameters array
                my $dict = {};
                my $params = $event->{parameters} // [];

                if (ref($params) eq 'ARRAY') {
                    for my $param (@{$params}) {
                        my $name = $param->{paramName} // next;
                        my $pv = $param->{paramValue} // {};
                        my $value = $pv->{stringValue} // $pv->{intValue} // $pv->{floatValue} // '';
                        $dict->{$name} = $value;
                    }
                }

                # Get message and substitute parameters
                my $message = $event->{message} // '';
                if ($message) {
                    for my $key (keys %{$dict}) {
                        $message =~ s/\{$key\}/$dict->{$key}/g;
                    }
                }

                # Convert ISO timestamp to milliseconds
                my $time_ms = _iso_to_msecs($event->{creationTime});

                # Cluster ID from sourceClusterUUID or sourceEntity
                my $cluster_id = $event->{sourceClusterUUID}
                    // $event->{clusterUUID}
                    // ($event->{sourceEntity} ? $event->{sourceEntity}{extId} : undef)
                    // '';

                push @events_data, {
                    "item_id" => $cluster_id,
                    "type"    => "nutanix_event",
                    "time"    => $time_ms,
                    "data"    => [$severity, $message],
                };
            } else {
                # V2 format processing (original logic)
                if ($event->{severity} eq "kAudit" || $event->{severity} eq "kInfo") {
                    next;
                }

                my $dict = {};
                my $context_types = $event->{context_types};
                my $context_values = $event->{context_values};

                if (defined $context_types && ref($context_types) eq 'ARRAY') {
                    my $context_count = scalar(@{$context_types});
                    for my $ctx_index (0 .. $context_count - 1) {
                        my $ctx_type = $context_types->[$ctx_index];
                        my $ctx_value = $context_values->[$ctx_index];
                        $dict->{$ctx_type} = $ctx_value;
                    }
                }

                my $message = $event->{message};
                if (defined $message) {
                    for my $key (keys %{$dict}) {
                        $message =~ s/\{$key\}/$dict->{$key}/g;
                    }
                }

                push @events_data, {
                    "item_id" => $event->{cluster_uuid},
                    "type"    => "nutanix_event",
                    "time"    => ceil($event->{created_time_stamp_in_usecs} / 1000),
                    "data"    => [$event->{severity}, $message],
                };
            }
        }
    }

    # Save events via xormon
    $ctx->{xormon}->saveEvents(\@events_data);

    return \@events_data;
}

# Convert ISO 8601 timestamp to milliseconds (epoch * 1000)
sub _iso_to_msecs {
    my ($iso_str) = @_;
    return 0 unless defined $iso_str && $iso_str ne '';

    # Parse ISO 8601 format (e.g. "2026-01-15T12:31:00.000Z" or "2026-01-15T12:31:00Z")
    $iso_str =~ s/\.\d+Z$/Z/;  # Strip fractional seconds
    my $t = eval { Time::Piece->strptime($iso_str, "%Y-%m-%dT%H:%M:%SZ") };
    return 0 unless defined $t;
    return $t->epoch * 1000;
}

1;
