package MockNutanix;

# Mock Nutanix API client for integration testing
# Returns cached JSON responses from a fixtures directory
# instead of making real HTTP calls to Nutanix API

use strict;
use warnings;
use JSON;
use POSIX qw(ceil);

# Core-Perl replacement for File::Slurp::read_file (whole file as a scalar)
sub read_file {
    my ($path) = @_;
    open my $fh, '<', $path or die "Cannot read $path: $!";
    local $/;
    return <$fh>;
}

sub new {
    my ($class, $cache_dir) = @_;

    die "MockNutanix: cache_dir is required" unless defined $cache_dir;
    die "MockNutanix: cache_dir '$cache_dir' does not exist" unless -d $cache_dir;

    my $self = {
        cache_dir  => $cache_dir,
        call_log   => [],
    };

    bless $self, $class;
    return $self;
}

# --- Internal helpers ---

sub _load_json {
    my ($self, $filename) = @_;
    my $path = "$self->{cache_dir}/$filename";

    if (!-f $path) {
        warn "MockNutanix: fixture not found: $path\n";
        return {};
    }

    my $content = read_file($path);
    my $data = eval { decode_json($content) };
    if ($@) {
        warn "MockNutanix: failed to parse JSON in $path: $@\n";
        return {};
    }

    return $data;
}

sub _log_call {
    my ($self, $method, @args) = @_;
    push @{$self->{call_log}}, { method => $method, args => \@args };
}

# --- API methods (mirror Nutanix.pm interface) ---

sub getClusters {
    my ($self, $api, $page_max, $page) = @_;
    $page //= 1;
    $self->_log_call('getClusters', $api, $page_max, $page);
    return $self->_load_json("clusters_${api}_page${page}.json");
}

sub getClusterPerf {
    my ($self, $uuid, $metrics, $start, $end, $interval, $api) = @_;
    $self->_log_call('getClusterPerf', $uuid, $metrics, $start, $end, $interval, $api);

    # Create a sanitized metrics key for filename
    my $metrics_key = $metrics;
    $metrics_key =~ s/[.,]/_/g;
    $metrics_key = substr($metrics_key, 0, 60);  # truncate for sane filenames

    return $self->_load_json("cluster_perf_${uuid}_${metrics_key}.json");
}

sub getNodes {
    my ($self, $api, $page_max, $page) = @_;
    $page //= 1;
    $self->_log_call('getNodes', $api, $page_max, $page);
    return $self->_load_json("nodes_${api}_page${page}.json");
}

sub getNodePerf {
    my ($self, $uuid, $metrics, $start, $end, $interval, $api, $cluster_uuid) = @_;
    $self->_log_call('getNodePerf', $uuid, $metrics, $start, $end, $interval, $api, $cluster_uuid);

    my $metrics_key = $metrics;
    $metrics_key =~ s/[.,]/_/g;
    $metrics_key = substr($metrics_key, 0, 60);

    return $self->_load_json("node_perf_${uuid}_${metrics_key}.json");
}

sub getVMs {
    my ($self, $api, $page_max, $page) = @_;
    $page //= 1;
    $self->_log_call('getVMs', $api, $page_max, $page);
    return $self->_load_json("vms_${api}_page${page}.json");
}

sub getVMPerf {
    my ($self, $uuid, $metrics, $start, $end, $interval, $api) = @_;
    $self->_log_call('getVMPerf', $uuid, $metrics, $start, $end, $interval, $api);

    my $metrics_key = $metrics;
    $metrics_key =~ s/[.,]/_/g;
    $metrics_key = substr($metrics_key, 0, 60);

    return $self->_load_json("vm_perf_${uuid}_${metrics_key}.json");
}

# For async VM perf: returns a mock that can be iterated synchronously
sub getVMPerfRequest {
    my ($self, $uuid, $metrics, $start, $end, $interval) = @_;
    $self->_log_call('getVMPerfRequest', $uuid, $metrics, $start, $end, $interval);

    # Return a hashref that MockAsync can use
    return {
        _mock_type => 'vm_perf',
        _uuid      => $uuid,
        _metrics   => $metrics,
        _start     => $start,
        _end       => $end,
        _interval  => $interval,
    };
}

sub getVMPerfV4 {
    my ($self, $uuid, $start, $end, $interval) = @_;
    $self->_log_call('getVMPerfV4', $uuid, $start, $end, $interval);
    return $self->_load_json("vm_perf_${uuid}_v4_all.json");
}

sub getVMPerfRequestV4 {
    my ($self, $uuid, $start, $end, $interval) = @_;
    $self->_log_call('getVMPerfRequestV4', $uuid, $start, $end, $interval);

    return {
        _mock_type => 'vm_perf_v4',
        _uuid      => $uuid,
        _start     => $start,
        _end       => $end,
        _interval  => $interval,
    };
}

sub getVMDisks {
    my ($self, $vm_uuid) = @_;
    $self->_log_call('getVMDisks', $vm_uuid);
    return $self->_load_json("vm_disks_${vm_uuid}.json");
}

sub getVMDiskPerf {
    my ($self, $vm_uuid, $disk_uuid, $start, $end, $interval) = @_;
    $self->_log_call('getVMDiskPerf', $vm_uuid, $disk_uuid, $start, $end, $interval);
    return $self->_load_json("vm_disk_perf_${vm_uuid}_${disk_uuid}.json");
}

sub getDisks {
    my ($self, $api, $page_max, $page) = @_;
    $page //= 1;
    $self->_log_call('getDisks', $api, $page_max, $page);
    return $self->_load_json("disks_${api}_page${page}.json");
}

sub getDiskPerf {
    my ($self, $uuid, $metrics, $start, $end, $interval, $api) = @_;
    $self->_log_call('getDiskPerf', $uuid, $metrics, $start, $end, $interval, $api);

    my $metrics_key = $metrics;
    $metrics_key =~ s/[.,]/_/g;
    $metrics_key = substr($metrics_key, 0, 60);

    return $self->_load_json("disk_perf_${uuid}_${metrics_key}.json");
}

sub getStorageContainers {
    my ($self, $api, $page_max, $page) = @_;
    $page //= 1;
    $self->_log_call('getStorageContainers', $api, $page_max, $page);
    return $self->_load_json("containers_${api}_page${page}.json");
}

sub getStorageContainerPerf {
    my ($self, $uuid, $metrics, $start, $end, $interval, $api) = @_;
    $self->_log_call('getStorageContainerPerf', $uuid, $metrics, $start, $end, $interval, $api);

    my $metrics_key = $metrics;
    $metrics_key =~ s/[.,]/_/g;
    $metrics_key = substr($metrics_key, 0, 60);

    return $self->_load_json("container_perf_${uuid}_${metrics_key}.json");
}

sub getStoragePools {
    my ($self, $api) = @_;
    $self->_log_call('getStoragePools', $api);
    return $self->_load_json("pools_v1.json");
}

sub getStoragePoolPerf {
    my ($self, $uuid, $metrics, $start, $end, $interval, $api) = @_;
    $self->_log_call('getStoragePoolPerf', $uuid, $metrics, $start, $end, $interval, $api);

    my $metrics_key = $metrics;
    $metrics_key =~ s/[.,]/_/g;
    $metrics_key = substr($metrics_key, 0, 60);

    return $self->_load_json("pool_perf_${uuid}_${metrics_key}.json");
}

sub getVolumeGroups {
    my ($self, $api, $page_max, $page) = @_;
    $page //= 1;
    $self->_log_call('getVolumeGroups', $api, $page_max, $page);
    return $self->_load_json("volume_groups_${api}_page${page}.json");
}

sub getVolumeGroupPerf {
    my ($self, $uuid, $start, $end, $interval, $api) = @_;
    $self->_log_call('getVolumeGroupPerf', $uuid, $start, $end, $interval, $api);
    return $self->_load_json("volume_group_perf_${uuid}.json");
}

sub getVdisks {
    my ($self, $api, $page_max, $page) = @_;
    $page //= 1;
    $self->_log_call('getVdisks', $api, $page_max, $page);
    # Vdisks always use v2 (even when api is v4), mirror the real Nutanix.pm behavior
    my $actual_api = ($api eq 'v4' || $api eq 'v3') ? 'v2' : $api;
    return $self->_load_json("vdisks_${actual_api}_page${page}.json");
}

sub getVdiskPerf {
    my ($self, $uuid, $metrics, $start, $end, $interval, $api) = @_;
    $self->_log_call('getVdiskPerf', $uuid, $metrics, $start, $end, $interval, $api);

    my $metrics_key = $metrics;
    $metrics_key =~ s/[.,]/_/g;
    $metrics_key = substr($metrics_key, 0, 60);

    return $self->_load_json("vdisk_perf_${uuid}_${metrics_key}.json");
}

sub getVdiskPerfRequest {
    my ($self, $uuid, $metrics, $start, $end, $interval, $api) = @_;
    $self->_log_call('getVdiskPerfRequest', $uuid, $metrics, $start, $end, $interval, $api);

    return {
        _mock_type => 'vdisk_perf',
        _uuid      => $uuid,
        _metrics   => $metrics,
        _start     => $start,
        _end       => $end,
        _interval  => $interval,
        _api       => $api,
    };
}

sub getEvents {
    my ($self, $start, $api) = @_;
    $self->_log_call('getEvents', $start, $api);
    if (defined $api && $api eq "v1") {
        return ();
    }
    if (defined $api && $api eq "v4") {
        # Try v4 fixture first, fallback to v2 fixture
        my $v4_path = "$self->{cache_dir}/events_v4.json";
        if (-f $v4_path) {
            return $self->_load_json("events_v4.json");
        }
        # Fallback to v2 fixture (simulates v4 endpoint not available)
    }
    return $self->_load_json("events.json");
}

sub getAlerts {
    my ($self, $start, $api) = @_;
    $self->_log_call('getAlerts', $start, $api);
    if (defined $api && $api eq "v1") {
        return ();
    }
    if (defined $api && $api eq "v4") {
        # Try v4 fixture first, fallback to v2 fixture
        my $v4_path = "$self->{cache_dir}/alerts_v4.json";
        if (-f $v4_path) {
            return $self->_load_json("alerts_v4.json");
        }
        # Fallback to v2 fixture (simulates v4 endpoint not available)
    }
    return $self->_load_json("alerts.json");
}

sub getItemHealth {
    my ($self, $item) = @_;
    $self->_log_call('getItemHealth', $item);
    return $self->_load_json("health_${item}.json");
}

sub getHealthCheck {
    my ($self, $item) = @_;
    $self->_log_call('getHealthCheck', $item);
    $item //= '';
    return $self->_load_json("health_check_${item}.json");
}

sub getHealthSummary {
    my ($self) = @_;
    $self->_log_call('getHealthSummary');
    return $self->_load_json("health_summary.json");
}

sub authTest {
    my ($self, $api) = @_;
    $self->_log_call('authTest', $api);
    return 1;
}

# For createPerfRequest (used in async patterns)
sub createPerfRequest {
    my ($self, $method, $url, $id) = @_;
    return {
        _mock_type => 'raw_request',
        _method    => $method,
        _url       => $url,
        _uuid      => $id,
    };
}

# URL builders (for async request construction)
sub restUrlv1 {
    my ($self, $url) = @_;
    return "mock://v1/$url";
}

sub restUrlv2 {
    my ($self, $url) = @_;
    return "mock://v2/$url";
}

sub restUrlv4 {
    my ($self, $url) = @_;
    return "mock://v4/$url";
}

# --- Test introspection ---

sub get_call_log {
    my ($self) = @_;
    return $self->{call_log};
}

sub get_cache_dir {
    my ($self) = @_;
    return $self->{cache_dir};
}

1;
