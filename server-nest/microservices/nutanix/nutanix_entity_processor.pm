package nutanix_entity_processor;

# Base class for entity processors
# Provides common functionality for processing Nutanix entities

use strict;
use warnings;
use POSIX qw(ceil);
use Time::Local;

# The v4 API caps $limit at 100 no matter what is asked for, so the request and
# the pagination arithmetic have to agree on that number -- otherwise the stride
# runs ahead of the pages actually returned and the last page is fetched and
# then dropped, silently losing every entity past the first 100.
use constant V4_PAGE_MAX => 100;

# Constructor
sub new {
    my ($class, $context) = @_;

    my $self = {
        context => $context,
    };

    bless $self, $class;
    return $self;
}

# Get entity type - must be overridden by subclasses
sub get_entity_type {
    my ($self) = @_;
    die "get_entity_type must be implemented by subclass";
}

# Get subsystem name - must be overridden by subclasses
sub get_subsystem {
    my ($self) = @_;
    die "get_subsystem must be implemented by subclass";
}

# Process entities - must be overridden by subclasses
sub process {
    my ($self) = @_;
    die "process must be implemented by subclass";
}

# Get context
sub ctx {
    my ($self) = @_;
    return $self->{context};
}

# Get API adapter for this entity type
sub get_adapter {
    my ($self) = @_;
    return $self->ctx->get_adapter($self->get_entity_type());
}

# Get API version for this entity type
sub get_api_version {
    my ($self) = @_;
    return $self->ctx->get_api_version($self->get_entity_type());
}

# Process performance data from API response
# Supports v1, v2/v3, and v4 response formats
sub process_perf_response {
    my ($self, $perf_data, $entity_uuid, $rate_metrics_ref) = @_;

    my $api_version = $self->get_api_version();
    my $subsystem = $self->get_subsystem();
    my $perf_hash = $self->ctx->get_perf();
    my $metrics_processor = $self->ctx->get_metrics_processor();

    if ($api_version eq 'v1') {
        $metrics_processor->process_perf_data_v1(
            $perf_data,
            $perf_hash,
            $subsystem,
            $entity_uuid,
            $rate_metrics_ref
        );
    }
    elsif ($api_version eq 'v4') {
        $metrics_processor->process_perf_data_v4(
            $perf_data,
            $perf_hash,
            $subsystem,
            $entity_uuid,
            $rate_metrics_ref
        );
    }
    else {
        $metrics_processor->process_perf_data_v2(
            $perf_data,
            $perf_hash,
            $subsystem,
            $entity_uuid,
            $rate_metrics_ref
        );
    }

    return;
}

# Process performance data with custom subsystem
sub process_perf_response_with_subsystem {
    my ($self, $perf_data, $entity_uuid, $subsystem, $rate_metrics_ref, $api_version) = @_;

    my $perf_hash = $self->ctx->get_perf();
    my $metrics_processor = $self->ctx->get_metrics_processor();
    $api_version = $api_version // $self->get_api_version();

    if ($api_version eq 'v1') {
        $metrics_processor->process_perf_data_v1(
            $perf_data,
            $perf_hash,
            $subsystem,
            $entity_uuid,
            $rate_metrics_ref
        );
    }
    elsif ($api_version eq 'v4') {
        $metrics_processor->process_perf_data_v4(
            $perf_data,
            $perf_hash,
            $subsystem,
            $entity_uuid,
            $rate_metrics_ref
        );
    }
    else {
        $metrics_processor->process_perf_data_v2(
            $perf_data,
            $perf_hash,
            $subsystem,
            $entity_uuid,
            $rate_metrics_ref
        );
    }

    return;
}

# Get last timestamp from performance data
sub get_last_perf_timestamp {
    my ($self, $perf_data) = @_;

    my $api_version = $self->get_api_version();
    my $metrics_processor = $self->ctx->get_metrics_processor();

    if ($api_version eq 'v1') {
        return $metrics_processor->get_last_timestamp_v1($perf_data);
    }
    elsif ($api_version eq 'v4') {
        return $metrics_processor->get_last_timestamp_v4($perf_data);
    }
    else {
        return $metrics_processor->get_last_timestamp_v2($perf_data);
    }
}

# Add architecture entry
sub add_architecture {
    my ($self, $item_id, $label, $parents) = @_;
    $self->ctx->add_architecture($item_id, $label, $self->get_subsystem(), $parents);
    return;
}

# Set configuration value
sub set_conf {
    my ($self, $uuid, $key, $value) = @_;
    $self->ctx->set_conf($uuid, $key, $value);
    return;
}

# Set performance value
sub set_perf {
    my ($self, $uuid, $timestamp, $metric, $value) = @_;
    $self->ctx->set_perf($self->get_subsystem(), $uuid, $timestamp, $metric, $value);
    return;
}

# Log info message
sub log_info {
    my ($self, $message) = @_;
    $self->ctx->log_info($message);
    return;
}

# Log error message
sub log_error {
    my ($self, $message) = @_;
    $self->ctx->log_error($message);
    return;
}

# Effective page size for an API version: what the request must ask for and
# what the pagination arithmetic must count in.
sub page_size {
    my ($self, $api_version) = @_;

    $api_version = $api_version // $self->get_api_version();

    return V4_PAGE_MAX if defined $api_version && $api_version eq 'v4';

    return $self->ctx->{page_max};
}

# Check if pagination should continue
sub should_continue_pagination {
    my ($self, $response, $page) = @_;

    my $adapter = $self->get_adapter();
    my $api_version = $self->get_api_version();
    my $page_max = $self->page_size($api_version);

    if ($api_version eq 'v4') {
        my $total = $adapter->get_total_entities($response);
        my $length = $adapter->get_length($response);

        if (!defined $total || $total < ($page - 1) * $page_max) {
            return 0;
        }
        if (!defined $length || $length eq "0") {
            return 0;
        }
        return 1;
    }
    elsif ($api_version eq 'v3') {
        my $total = $adapter->get_total_entities($response);
        my $length = $adapter->get_length($response);

        if (!defined $total || $total < ($page - 1) * $page_max) {
            return 0;
        }
        if (!defined $length || $length eq "0") {
            return 0;
        }
        return 1;
    }
    else {
        my $total = $adapter->get_total_entities($response);
        my $start_index = $adapter->get_start_index($response);

        if (!defined $total || $total < ($page - 1) * $page_max) {
            return 0;
        }
        if (!defined $start_index || $start_index eq "-1") {
            return 0;
        }
        return 1;
    }
}

# Get entities count for logging
sub get_entity_count_for_log {
    my ($self, $response, $page) = @_;

    my $adapter = $self->get_adapter();
    my $api_version = $self->get_api_version();
    my $page_max = $self->page_size($api_version);

    if ($api_version eq 'v4' || $api_version eq 'v3') {
        my $total = $adapter->get_total_entities($response);
        my $length = $adapter->get_length($response);
        my $total_pages = defined $total ? ceil($total / $page_max) : 1;
        return ($length, $page, $total_pages);
    }
    else {
        my $total = $adapter->get_total_entities($response);
        my $start_index = $adapter->get_start_index($response);
        my $end_index = $adapter->get_end_index($response);

        my $count = 0;
        if (defined $start_index && defined $end_index) {
            $count = ($end_index + 1) - $start_index;
        }

        my $total_pages = defined $total ? ceil($total / $page_max) : 1;
        return ($count, $page, $total_pages);
    }
}

# Compute usage percent (used / total * 100) for every timestamp where both the
# used and total metric are present. Operates on this entity's subsystem in the
# perf hash, so it works for every entity type (pool, container, cluster, host,
# disk, volume group). Pass an arrayref of {used,total,percent} triplets to
# derive several percents (e.g. main capacity + SSD); defaults to main capacity.
sub compute_capacity_percent {
    my ($self, $uuid, $pairs) = @_;

    $pairs //= [
        { used => 'capacity_used', total => 'capacity_total', percent => 'capacity_used_percent' },
    ];

    my $subsystem = $self->get_subsystem();
    my $perf_hash = $self->ctx->get_perf();
    my $entity_perf = $perf_hash->{'nutanix'}{$subsystem}{$uuid};

    return unless defined $entity_perf;

    for my $timestamp (keys %{$entity_perf}) {
        for my $pair (@{$pairs}) {
            my $used  = $entity_perf->{$timestamp}{$pair->{used}};
            my $total = $entity_perf->{$timestamp}{$pair->{total}};

            next unless defined $used && defined $total && $total > 0;

            $entity_perf->{$timestamp}{$pair->{percent}} = ($used / $total) * 100;
        }
    }

    return;
}

# Populate config (set_conf) for the given metrics from the most recent perf
# sample. Used by v3/v4 paths, which have no inline usage stats on the entity
# but do collect capacity as a perf time-series — so the configuration tables
# (which read config, not perf) would otherwise be empty.
sub set_conf_from_latest_perf {
    my ($self, $uuid, $metrics) = @_;

    my $subsystem = $self->get_subsystem();
    my $perf_hash = $self->ctx->get_perf();
    my $entity_perf = $perf_hash->{'nutanix'}{$subsystem}{$uuid};

    return unless defined $entity_perf;

    # Newest timestamp per metric rather than one global newest: a sparse metric
    # published at a newer timestamp than the rest would otherwise hide all the
    # others behind a row that does not carry them.
    my @timestamps = sort { $b <=> $a } keys %{$entity_perf};

    for my $metric (@{$metrics}) {
        for my $timestamp (@timestamps) {
            my $value = $entity_perf->{$timestamp}{$metric};
            next unless defined $value;

            $self->set_conf($uuid, $metric, ceil($value));
            last;
        }
    }

    return;
}

# Parse ISO 8601 timestamp to Unix epoch
sub parse_iso_timestamp {
    my ($self, $timestamp_str) = @_;

    # Format: 2026-01-15T12:31:00Z or 2026-01-15T12:31:00.123456Z
    $timestamp_str =~ s/\.\d+Z$/Z/;  # Remove milliseconds/microseconds

    if ($timestamp_str =~ /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})Z$/) {
        my ($year, $mon, $day, $hour, $min, $sec) = ($1, $2, $3, $4, $5, $6);
        return Time::Local::timegm($sec, $min, $hour, $day, $mon - 1, $year);
    }

    return undef;
}

1;
