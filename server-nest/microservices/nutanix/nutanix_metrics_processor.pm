package nutanix_metrics_processor;

# Metrics processing module for Nutanix Service

use strict;
use warnings;
use POSIX qw(ceil);
use nutanix_config qw(get_metrics_dictionary);

sub new {
    my ($class, $options) = @_;
    my $self = {
        dictionary => get_metrics_dictionary(),
        interval   => $options->{interval} // 60,
    };
    bless $self, $class;
    return $self;
}

sub transform_metric {
    my ($self, $metric_name, $raw_value) = @_;
    my $value = $raw_value;
    if ($value < 0) {
        $value = 0;
    }
    my $dictionary = $self->{dictionary};
    my $result = {
        label => $metric_name,
        value => $value,
    };
    if (exists $dictionary->{$metric_name}) {
        my $dict_entry = $dictionary->{$metric_name};
        $result->{label} = $dict_entry->{label};
        if (exists $dict_entry->{division} && defined $dict_entry->{division}) {
            $result->{value} = $value / $dict_entry->{division};
        }
        elsif (exists $dict_entry->{multiplication} && defined $dict_entry->{multiplication}) {
            $result->{value} = $value * $dict_entry->{multiplication};
        }
    }
    return $result;
}

sub transform_metric_with_interval {
    my ($self, $metric_name, $raw_value) = @_;
    my $result = $self->transform_metric($metric_name, $raw_value);
    $result->{value} = $result->{value} / $self->{interval};
    return $result;
}

sub is_rate_metric {
    my ($self, $metric_name) = @_;
    my @rate_metrics = (
        'controller_num_read_io', 'controller_num_write_io', 'controller_num_io',
        'num_read_io', 'num_write_io', 'num_io',
        'hypervisor_num_transmitted_bytes', 'hypervisor_num_received_bytes',
    );
    for my $rate_metric (@rate_metrics) {
        if ($metric_name eq $rate_metric) {
            return 1;
        }
    }
    return 0;
}

sub process_perf_data_v2 {
    my ($self, $perf_data, $perf_hash, $subsystem, $entity_uuid, $rate_metrics_ref) = @_;
    my $rate_metrics = $rate_metrics_ref // {};
    my $responses = $perf_data->{stats_specific_responses};
    return if !defined $responses || ref($responses) ne 'ARRAY';

    my $response_count = scalar(@{$responses});
    for my $response_index (0 .. $response_count - 1) {
        my $metrics_data = $responses->[$response_index];
        my $metric_name = $metrics_data->{metric};
        my $start_time = ceil($metrics_data->{start_time_in_usecs} / 1000000);
        my $values = $metrics_data->{values};
        next if !defined $values || ref($values) ne 'ARRAY';

        my $current_time = $start_time;
        my $value_count = scalar(@{$values});
        for my $value_index (0 .. $value_count - 1) {
            my $raw_value = $values->[$value_index];
            my $is_rate = exists $rate_metrics->{$metric_name};
            my $result;
            if ($is_rate) {
                $result = $self->transform_metric_with_interval($metric_name, $raw_value);
            } else {
                $result = $self->transform_metric($metric_name, $raw_value);
            }
            $perf_hash->{'nutanix'}{$subsystem}{$entity_uuid}{$current_time}{$result->{label}} = $result->{value};
            $current_time = $current_time + $self->{interval};
        }
    }
    return;
}

sub process_perf_data_v1 {
    my ($self, $perf_data, $perf_hash, $subsystem, $entity_uuid, $rate_metrics_ref) = @_;
    my $rate_metrics = $rate_metrics_ref // {};
    my $responses = $perf_data->{statsSpecificResponses};
    return if !defined $responses || ref($responses) ne 'ARRAY';

    my $response_count = scalar(@{$responses});
    for my $response_index (0 .. $response_count - 1) {
        my $metrics_data = $responses->[$response_index];
        my $metric_name = $metrics_data->{metric};
        my $start_time = ceil($metrics_data->{startTimeInUsecs} / 1000000);
        my $values = $metrics_data->{values};
        next if !defined $values || ref($values) ne 'ARRAY';

        my $current_time = $start_time;
        my $value_count = scalar(@{$values});
        for my $value_index (0 .. $value_count - 1) {
            my $raw_value = $values->[$value_index];
            my $is_rate = exists $rate_metrics->{$metric_name};
            my $result;
            if ($is_rate) {
                $result = $self->transform_metric_with_interval($metric_name, $raw_value);
            } else {
                $result = $self->transform_metric($metric_name, $raw_value);
            }
            $perf_hash->{'nutanix'}{$subsystem}{$entity_uuid}{$current_time}{$result->{label}} = $result->{value};
            $current_time = $current_time + $self->{interval};
        }
    }
    return;
}

sub process_perf_data_v4 {
    my ($self, $perf_data, $perf_hash, $subsystem, $entity_uuid, $rate_metrics_ref) = @_;
    my $rate_metrics = $rate_metrics_ref // {};
    my $responses = $perf_data->{statsResponses};
    return if !defined $responses || ref($responses) ne 'ARRAY';

    my $response_count = scalar(@{$responses});
    for my $response_index (0 .. $response_count - 1) {
        my $metrics_data = $responses->[$response_index];
        my $metric_name = $metrics_data->{metric};
        my $start_time = ceil($metrics_data->{startTimeUsecs} / 1000000);
        my $values = $metrics_data->{values};
        next if !defined $values || ref($values) ne 'ARRAY';

        my $current_time = $start_time;
        my $value_count = scalar(@{$values});
        for my $value_index (0 .. $value_count - 1) {
            my $raw_value = $values->[$value_index];
            my $is_rate = exists $rate_metrics->{$metric_name};
            my $result;
            if ($is_rate) {
                $result = $self->transform_metric_with_interval($metric_name, $raw_value);
            } else {
                $result = $self->transform_metric($metric_name, $raw_value);
            }
            $perf_hash->{'nutanix'}{$subsystem}{$entity_uuid}{$current_time}{$result->{label}} = $result->{value};
            $current_time = $current_time + $self->{interval};
        }
    }
    return;
}

sub get_last_timestamp_v1 {
    my ($self, $perf_data) = @_;
    my $responses = $perf_data->{statsSpecificResponses};
    return undef if !defined $responses || ref($responses) ne 'ARRAY' || scalar(@{$responses}) == 0;

    my $first_response = $responses->[0];
    my $start_time = ceil($first_response->{startTimeInUsecs} / 1000000);
    my $values = $first_response->{values};
    return undef if !defined $values || ref($values) ne 'ARRAY';

    my $value_count = scalar(@{$values});
    return $start_time + (($value_count - 1) * $self->{interval});
}

sub get_last_timestamp_v2 {
    my ($self, $perf_data) = @_;
    my $responses = $perf_data->{stats_specific_responses};
    return undef if !defined $responses || ref($responses) ne 'ARRAY' || scalar(@{$responses}) == 0;

    my $first_response = $responses->[0];
    my $start_time = ceil($first_response->{start_time_in_usecs} / 1000000);
    my $values = $first_response->{values};
    return undef if !defined $values || ref($values) ne 'ARRAY';

    my $value_count = scalar(@{$values});
    return $start_time + (($value_count - 1) * $self->{interval});
}

sub get_last_timestamp_v4 {
    my ($self, $perf_data) = @_;
    my $responses = $perf_data->{statsResponses};
    return undef if !defined $responses || ref($responses) ne 'ARRAY' || scalar(@{$responses}) == 0;

    my $first_response = $responses->[0];
    my $start_time = ceil($first_response->{startTimeUsecs} / 1000000);
    my $values = $first_response->{values};
    return undef if !defined $values || ref($values) ne 'ARRAY';

    my $value_count = scalar(@{$values});
    return $start_time + (($value_count - 1) * $self->{interval});
}

sub get_metric_label {
    my ($self, $metric_name) = @_;
    my $dictionary = $self->{dictionary};
    if (exists $dictionary->{$metric_name}) {
        return $dictionary->{$metric_name}{label};
    }
    return $metric_name;
}

1;
