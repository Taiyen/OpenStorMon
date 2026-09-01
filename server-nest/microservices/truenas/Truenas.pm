package Truenas;

use strict;
use warnings;

use FindBin;
use lib "$FindBin::Bin/"; # use lib in this folder
use lib "../../../perl-modules";

use Data::Dumper;
use Xormon qw(VrDump);
use XormonLogger; # for this microservice
use Api;

use Test;
use JSON;
use Time::Piece;
use POSIX qw(strftime);
use Socket;

# use constant 'DEBUG_CMD' => 0; # use constant 'DEBUG' => 1; # use constant 'DEBUG_SAVE_JSON_DATA' => 0; # use constant 'PERF_COUNT' => 1; # use constant 'PERF_timeout' => 300; #  use constant 'PERF_SAMPLE_RATE' => 300; # use constant 'DATA_LOADING_CONFIGURATION_FILENAME' => './data_loading_configuration.json'; # use constant 'ONLY_CONFIGURED_METRICS' => 0;
use Time::Local;
use Time::Zone;
use POSIX qw(tzset);
use Date::Parse;

$ENV{'TZ'} = 'Europe/Prague';
tzset();
my $tzoffset = (tz_local_offset() / 60 / 60); # offset is in seconds. convert to hours

my $max_retries = 1;
my $server_time_lt;
my $perf_data_step = 60;
my $perf_data_count = 8;
my $perf_data_end;
my $perf_data_start;
my $perf_data_fetch_error = 0;
my $cfg;
my $last_perf_timestamp;
my $logger;
my %data;
my %uuid_cache;
my $api_client;
my $act_time;
my $DEBUG;
my $truenas_version;
my %iscsi_zvol_map;
my $listOfMetrics = listOfMetrics();
my $listOfMetrics250 = listOfMetricsVer250();

my %supported_metrics;
my %status_code = ('0' => 'error', '1' => 'ok', '2' => 'warning');

# constructor, initializes the loggeer and the $cmd basic settings
sub init {

    $cfg = shift;
    $last_perf_timestamp = shift;
    $DEBUG = defined($cfg->{'debug'}) ? $cfg->{'debug'} : 0;
    $logger = XormonLogger->new('truenas', $cfg->{'hostcfg_id'}, $cfg->{'hostalias'}, 0, $DEBUG);

    # basic settings of the client cli application
    $api_client = Api->new($DEBUG);
    $api_client->set_logger($logger);
    $api_client->set_servername($cfg->{'apiHost'});
    $api_client->set_proto($cfg->{'proto'});
    $api_client->set_port(defined($cfg->{'apiPort'}) ? $cfg->{'apiPort'} : ($cfg->{'proto'} eq 'http' ? 80 : 443));
    $api_client->set_username($cfg->{'apiUsername'});
    $api_client->set_password($cfg->{'apiPassword'});

    return 1;

}

# basic function to collect data from unity storage # performs basic setup and collection of all data # @Param #   @var $xormon XORMON - xormon service #   @var $cfg hash - microservice configuration data #   @var $service_name - string -micro service name #
sub collect {

    $logger->info("Starting collect conf information");

    # $xormon = shift; # $service_name = shift;
    $act_time = time();
    $perf_data_end = $act_time;
    if (!defined($last_perf_timestamp) or ($act_time - $last_perf_timestamp) > 3600) {
        $logger->info("the time of the last data is unknown or older than one hour");
        $perf_data_start = $perf_data_end - ($perf_data_step * $perf_data_count);
    }
    else {
        $perf_data_start = $last_perf_timestamp;
    }

    # recalculate the number of steps based on the actual time gap
    $perf_data_count = int(($perf_data_end - $perf_data_start) / $perf_data_step);
    $perf_data_count = 1 if $perf_data_count < 1;
    $perf_data_count = 60 if $perf_data_count > 60; # max 60 minutes

    $logger->info("last   data (UTC): " . strftime("%Y-%m-%d %H:%M:%S", gmtime($last_perf_timestamp // 0)));
    $logger->info("start  data (UTC): " . strftime("%Y-%m-%d %H:%M:%S", gmtime($perf_data_start)));
    $logger->info("end    data (UTC): " . strftime("%Y-%m-%d %H:%M:%S", gmtime($perf_data_end)));
    $logger->info("perf_data_count  : " . $perf_data_count);
    my $is_connected = collect_system();
    $logger->info("server time (UTC): " . strftime("%Y-%m-%d %H:%M:%S", gmtime($server_time_lt)));
    $logger->info("server time diff s: " . ($server_time_lt - $act_time));
    $logger->info("truenas version: " . $data{'CONF'}{'device'}{ $cfg->{'hostcfg_id'} }{'version'});
    if ($is_connected) {
        if ($truenas_version >= 220) {
            $logger->debug("TrueNAS version >= 220, using reporting API for metrics");
            fetch_available_metrics();
        }

        if ($truenas_version < 220) {
            $logger->debug("TrueNAS version < 220, using legacy stats API");
            collect_cpu();
        }
        collect_memory();
        collect_cache();
        collect_iscsi();
        collect_systemdata();
        collect_drive();
        collect_pool();
        collect_port();
        collect_alert();
        $logger->info("Configuration data collected");
        collec_perf();
        $logger->info("Performance data collected");
        gen_architecture();
        $logger->debug("Architecture generated: " . scalar(@{$data{'architecture'} // []}) . " items");
        clean_conf();
        clean_perf();
        $data{'perf_data_fetch_error'} = $perf_data_fetch_error;
        return \%data;
    }
    else {
        return {};
    }

}

sub collec_perf {
    $logger->debug("Starting performance data collection (truenas_version=$truenas_version, steps=$perf_data_count)");

    if ($truenas_version >= 220) {
        for (my $i = 0; $i < $perf_data_count; $i++) {
            my $start = $perf_data_start + ($i * $perf_data_step);
            my $end = $perf_data_start + (($i + 1) * $perf_data_step);
            fetch_reporting_data('cpu', $start, $end);
            fetch_reporting_data('disk', $start, $end);
            fetch_reporting_data('interface', $start, $end);
            fetch_reporting_data('memory', $start, $end);
            fetch_reporting_data('arcsize', $start, $end);

            # Extended ARC/L2ARC metrics - only fetch if available
            for my $arc_graph (qw(
                demandaccessespersecond demanddataaccessespersecond
                demanddatahitpercentage demanddatamissespersecond
                l2archhitspersecond l2arcmissespersecond
                l2architpercentage l2arcbytesreadpersecond l2arcbyteswrittenpersecond
            )) {
                if (exists $data{'AVAILABLE_METRICS'}{$arc_graph}) {
                    fetch_reporting_data($arc_graph, $start, $end);
                }
            }
        }

        # Fallback: if extended ARC/L2ARC metrics weren't collected from reporting API
        # (e.g., due to 422 errors from Pydantic whitelist), try reading from procfs
        my $cache_uuid = get_UUID('cache', 'cache');
        my $has_extended_arc = 0;
        foreach my $perf_time (keys %{$data{'PERF'}{'cache'}{$cache_uuid} // {}}) {
            if (defined $data{'PERF'}{'cache'}{$cache_uuid}{$perf_time}{'cache_demand_data_hit'}) {
                $has_extended_arc = 1;
                last;
            }
        }
        if (!$has_extended_arc) {
            $logger->debug("Extended ARC/L2ARC metrics not available from reporting API, trying /proc/spl/kstat/zfs/arcstats");
            fetch_arcstats_from_proc();
        }
    }
    else {
        fetch_perf_data('CACHE', 'ARCSIZE ARCHITRATIO DATAACCESS PREFETCHDATAACCESS ARCL2SIZE ARCL2HITRATIO ARCL2THROUGHPUT');
        fetch_perf_data('MEMORY', 'USAGE SWAP');
        fetch_perf_data('CPU', 'USAGE(perCPU)');
        fetch_perf_data('DRIVE', 'IOPS BUSY LATENCY DATA QUEUE');
        fetch_perf_data('PORT', 'DATA PACKETS ERRORS');
        fetch_perf_data('ISCSI', 'IOPS DATA DISKTIME');
    }

    agregate_drive();
    agregate_perf_pool();
    agregate_port();
    if ($truenas_version >= 220) {
        agregate_iscsi_from_drives();
    }
    agregate_iscsi();
    agregate_memory();
    agregate_system();
    agregate_device();

    # Log any available reporting graphs that we didn't collect
    if ($truenas_version >= 220) {
        my %collected_graphs = map { $_ => 1 } qw(
            cpu disk interface memory arcsize
            demandaccessespersecond demanddataaccessespersecond
            demanddatahitpercentage demanddatamissespersecond
            l2archhitspersecond l2arcmissespersecond
            l2architpercentage l2arcbytesreadpersecond l2arcbyteswrittenpersecond
        );
        foreach my $graph_name (sort keys %{$data{'AVAILABLE_METRICS'} // {}}) {
            if (!$collected_graphs{$graph_name}) {
                $logger->debug("Unused reporting graph available: $graph_name");
            }
        }
    }

}

sub agregate_perf_pool {
    my %io_metric = ('resp_t' => 'io_rate', 'resp_t_w' => 'write_io', 'resp_t_r' => 'read_io');
    $logger->debug("Aggregating pool perf from " . scalar(keys %{$data{'CONF'}{'pool'} // {}}) . " pools, " . scalar(keys %{$data{'PERF'}{'drive'} // {}}) . " drives");
    foreach my $pool_uuid (keys %{$data{'CONF'}{'pool'} // {}}) {
        my %resp_t_data = ();
        foreach my $drive_uuid (@{$data{'CONF'}{'pool'}{$pool_uuid}{'drives'} // []}) {
            foreach my $perf_time (keys %{$data{'PERF'}{'drive'}{$drive_uuid} // {}}) {
                foreach my $metric_name (keys %{$data{'PERF'}{'drive'}{$drive_uuid}{$perf_time} // {}}) {
                    if (index($metric_name, "resp_") != 0) {
                        my $new_metric_name = $metric_name . "_b";
                        $data{'PERF'}{'pool'}{$pool_uuid}{$perf_time}{$new_metric_name} += $data{'PERF'}{'drive'}{$drive_uuid}{$perf_time}{$metric_name} // 0;
                    }
                    else {
                        push(@{$resp_t_data{$perf_time}{$metric_name}}, { 'value' => $data{'PERF'}{'drive'}{$drive_uuid}{$perf_time}{$metric_name}, 'count' => $data{'PERF'}{'drive'}{$drive_uuid}{$perf_time}{ $io_metric{$metric_name} } });
                    }
                }
                $data{'PERF'}{'pool'}{$pool_uuid}{$perf_time}{'capacity_total'} = $data{'CONF'}{'pool'}{$pool_uuid}{'capacity_total'};
                $data{'PERF'}{'pool'}{$pool_uuid}{$perf_time}{'capacity_free'} = $data{'CONF'}{'pool'}{$pool_uuid}{'capacity_free'};
                $data{'PERF'}{'pool'}{$pool_uuid}{$perf_time}{'capacity_used'} = $data{'CONF'}{'pool'}{$pool_uuid}{'capacity_used'};
                $data{'PERF'}{'pool'}{$pool_uuid}{$perf_time}{'capacity_used_percent'} = ($data{'PERF'}{'pool'}{$pool_uuid}{$perf_time}{'capacity_used'} / $data{'PERF'}{'pool'}{$pool_uuid}{$perf_time}{'capacity_total'}) * 100;
                $data{'PERF'}{'pool'}{$pool_uuid}{$perf_time}{'block_size_b'} = calculate_block_size($data{'PERF'}{'pool'}{$pool_uuid}{$perf_time}{'io_rate_b'}, $data{'PERF'}{'pool'}{$pool_uuid}{$perf_time}{'data_rate_b'}) // 0;
                $data{'PERF'}{'pool'}{$pool_uuid}{$perf_time}{'block_size_r_b'} = calculate_block_size($data{'PERF'}{'pool'}{$pool_uuid}{$perf_time}{'read_io_b'}, $data{'PERF'}{'pool'}{$pool_uuid}{$perf_time}{'read_b'} // 0);
                $data{'PERF'}{'pool'}{$pool_uuid}{$perf_time}{'block_size_w_b'} = calculate_block_size($data{'PERF'}{'pool'}{$pool_uuid}{$perf_time}{'write_io_b'}, $data{'PERF'}{'pool'}{$pool_uuid}{$perf_time}{'write_b'} // 0);

                foreach my $perftime (keys %resp_t_data) {
                    foreach my $metric_name (keys %{$resp_t_data{$perf_time}}) {
                        my $new_metric_name = $metric_name . "_b";
                        $data{'PERF'}{'pool'}{$pool_uuid}{$perf_time}{$new_metric_name} = Xormon::calculate_weighted_avg($resp_t_data{$perf_time}{$metric_name}) // 0;
                    }
                }
            }
        }

    }
}

sub calculate_block_size {
    my ($io_rate, $data_rate) = @_;
    my $block_size;

    if (defined $io_rate && Xormon::isdigit($io_rate) && defined $data_rate) {
        $block_size = $io_rate == 0 ? 0 : Xormon::formatNumberByType("float4", $data_rate / $io_rate);
    }

    return $block_size;
}

sub agregate_drive {
    foreach my $drive_uuid (keys(%{$data{'PERF'}{drive}})) {
        foreach my $perf_time (keys(%{$data{'PERF'}{drive}{$drive_uuid}})) {
            my $drive_data = $data{'PERF'}{drive}{$drive_uuid}{$perf_time};
            $drive_data->{'data_rate'} = ($drive_data->{'read'} // 0) + ($drive_data->{'write'} // 0);
            $drive_data->{'io_rate'} = ($drive_data->{'read_io'} // 0) + ($drive_data->{'write_io'} // 0);
            $drive_data->{'resp_t'} = ($drive_data->{'resp_t_r'} // 0) + ($drive_data->{'resp_t_w'} // 0);
        }
    }
}

sub agregate_iscsi {
    foreach my $iscsi_uuid (keys(%{$data{'PERF'}{iscsi}})) {
        foreach my $perf_time (keys(%{$data{'PERF'}{iscsi}{$iscsi_uuid}})) {
            my $iscsi_data = $data{'PERF'}{iscsi}{$iscsi_uuid}{$perf_time};
            $iscsi_data->{'data_rate'} = ($iscsi_data->{'read'} // 0) + ($iscsi_data->{'write'} // 0);
            $iscsi_data->{'io_rate'} = ($iscsi_data->{'read_io'} // 0) + ($iscsi_data->{'write_io'} // 0);
            $iscsi_data->{'resp_t'} = ($iscsi_data->{'resp_t_r'} // 0) + ($iscsi_data->{'resp_t_w'} // 0);
            $iscsi_data->{'block_size'} = calculate_block_size($iscsi_data->{'data_rate'}, $iscsi_data->{'io_rate'});
            $iscsi_data->{'block_size_r'} = calculate_block_size($iscsi_data->{'read'}, $iscsi_data->{'read_io'});
            $iscsi_data->{'block_size_w'} = calculate_block_size($iscsi_data->{'write'}, $iscsi_data->{'write_io'});
        }
    }
}

sub agregate_iscsi_from_drives {
    # On TrueNAS SCALE >= 24.10 (netdata backend), /reporting/graphs only has physical disk
    # metrics (sdb, sdc...) - no zvol or iSCSI data. The previous approach of mapping
    # zvol paths (e.g. "zvol/zPOOL/vol-name") to physical disk names
    # (e.g. "PHYK514100DL240A_5c8d6b70006d2f71") cannot work because these are
    # fundamentally different identifiers.
    #
    # Strategy: Try SCST sysfs probe first, then fall back gracefully.

    if (%iscsi_zvol_map) {
        $logger->debug("iSCSI zvol mappings found: " . scalar(keys %iscsi_zvol_map) . " entries");
        foreach my $zvol_disk (keys %iscsi_zvol_map) {
            $logger->debug("  zvol: $zvol_disk -> target UUID: $iscsi_zvol_map{$zvol_disk}");
        }
    }

    # Try to collect iSCSI perf data from SCST sysfs
    my $scst_ok = collect_iscsi_perf_from_scst();

    if (!$scst_ok && %iscsi_zvol_map) {
        $logger->info("WARN: iSCSI extents exist but no performance data source available - "
            . "SCST sysfs not accessible and reporting API has no iSCSI metrics on netdata backend");
    }
}

sub read_scst_stat {
    my $path = shift;
    # Read a single SCST sysfs stat file (contains a single number)
    my $content = read_remote_file($path);
    return undef unless defined $content;
    $content =~ s/^\s+|\s+$//g;
    return $content if $content =~ /^\d+$/;
    return undef;
}

sub collect_iscsi_perf_from_scst {
    # Collect iSCSI performance data from SCST sysfs via filesystem.get API
    # SCST exposes per-session IO counters:
    #   /sys/kernel/scst_tgt/targets/iscsi/<iqn>/sessions/<initiator>/
    #     read_cmd_count, read_io_count_kb, write_cmd_count, write_io_count_kb

    # Step 1: Quick check - can we read from SCST sysfs at all?
    my $test_content = read_remote_file('/sys/kernel/scst_tgt/version');
    if (!defined($test_content)) {
        $logger->debug("SCST sysfs not available via filesystem.get - iSCSI performance data cannot be collected");
        return 0;
    }
    $logger->debug("SCST sysfs accessible via filesystem.get (version: " . ($test_content =~ s/\s+//gr) . ")");

    # Step 2: List iSCSI targets via filesystem/listdir
    my $targets_dir = $api_client->post('/filesystem/listdir', { path => '/sys/kernel/scst_tgt/targets/iscsi' });
    if (!$targets_dir || ref($targets_dir->{'result'}) ne 'ARRAY' || !@{$targets_dir->{'result'}}) {
        $logger->debug("SCST iSCSI targets directory not readable or empty");
        return 0;
    }

    my @iscsi_targets;
    foreach my $entry (@{$targets_dir->{'result'}}) {
        next unless ($entry->{'type'} // '') eq 'DIRECTORY';
        my $name = $entry->{'name'} // '';
        next if $name eq '.' || $name eq '..' || $name eq 'mgmt' || $name eq 'enabled';
        push @iscsi_targets, $name;
    }

    if (!@iscsi_targets) {
        $logger->debug("No SCST iSCSI targets found");
        return 0;
    }
    $logger->debug("SCST iSCSI targets found: " . scalar(@iscsi_targets));

    # Step 3: Take two snapshots of session stats for rate calculation
    my %snap1;
    my $time1 = time();

    foreach my $tgt_iqn (@iscsi_targets) {
        my $sessions_dir = $api_client->post('/filesystem/listdir',
            { path => "/sys/kernel/scst_tgt/targets/iscsi/$tgt_iqn/sessions" });
        next if !$sessions_dir || ref($sessions_dir->{'result'}) ne 'ARRAY';

        foreach my $sess_entry (@{$sessions_dir->{'result'}}) {
            next unless ($sess_entry->{'type'} // '') eq 'DIRECTORY';
            my $sess_name = $sess_entry->{'name'} // '';
            next if $sess_name eq '.' || $sess_name eq '..';

            my $base = "/sys/kernel/scst_tgt/targets/iscsi/$tgt_iqn/sessions/$sess_name";
            $snap1{$tgt_iqn}{$sess_name} = {
                read_cmd   => read_scst_stat("$base/read_cmd_count") // 0,
                read_kb    => read_scst_stat("$base/read_io_count_kb") // 0,
                write_cmd  => read_scst_stat("$base/write_cmd_count") // 0,
                write_kb   => read_scst_stat("$base/write_io_count_kb") // 0,
            };
        }
    }

    my $session_count = 0;
    foreach my $tgt (keys %snap1) { $session_count += scalar(keys %{$snap1{$tgt}}); }

    if ($session_count == 0) {
        $logger->debug("No active SCST iSCSI sessions found");
        return 0;
    }
    $logger->debug("SCST snapshot 1: $session_count active sessions across " . scalar(@iscsi_targets) . " targets");

    # Wait for delta
    sleep(2);

    # Second snapshot
    my %snap2;
    my $time2 = time();
    my $interval = $time2 - $time1;
    $interval = 1 if $interval < 1;

    foreach my $tgt_iqn (keys %snap1) {
        foreach my $sess_name (keys %{$snap1{$tgt_iqn}}) {
            my $base = "/sys/kernel/scst_tgt/targets/iscsi/$tgt_iqn/sessions/$sess_name";
            $snap2{$tgt_iqn}{$sess_name} = {
                read_cmd   => read_scst_stat("$base/read_cmd_count") // 0,
                read_kb    => read_scst_stat("$base/read_io_count_kb") // 0,
                write_cmd  => read_scst_stat("$base/write_cmd_count") // 0,
                write_kb   => read_scst_stat("$base/write_io_count_kb") // 0,
            };
        }
    }

    # Step 4: Calculate rates per target and map to our iSCSI UUIDs
    # We need to map SCST target IQN -> our iscsi target UUID
    # SCST IQN format: iqn.2005-10.org.freenas.ctl:<target_name>
    # Our target UUID is based on target name from /iscsi/target API

    my $perf_time = $time2;

    foreach my $tgt_iqn (@iscsi_targets) {
        # Extract target name from IQN (last part after colon)
        my $tgt_name;
        if ($tgt_iqn =~ /:([^:]+)$/) {
            $tgt_name = $1;
        } else {
            $tgt_name = $tgt_iqn;
        }

        # Find matching target UUID from our config
        my $target_uuid;
        foreach my $uuid (keys %{$data{'CONF'}{'iscsi'} // {}}) {
            my $conf_name = $data{'CONF'}{'iscsi'}{$uuid}{'name'} // '';
            if ($conf_name eq $tgt_name) {
                $target_uuid = $uuid;
                last;
            }
        }

        if (!$target_uuid) {
            $logger->debug("SCST target $tgt_iqn ($tgt_name) - no matching iSCSI config found, skipping");
            next;
        }

        # Aggregate all sessions for this target
        my ($total_read_io, $total_read_kb, $total_write_io, $total_write_kb) = (0, 0, 0, 0);

        foreach my $sess_name (keys %{$snap1{$tgt_iqn} // {}}) {
            my $s1 = $snap1{$tgt_iqn}{$sess_name};
            my $s2 = $snap2{$tgt_iqn}{$sess_name} // $s1;

            $total_read_io  += ($s2->{'read_cmd'}  - $s1->{'read_cmd'});
            $total_read_kb  += ($s2->{'read_kb'}   - $s1->{'read_kb'});
            $total_write_io += ($s2->{'write_cmd'}  - $s1->{'write_cmd'});
            $total_write_kb += ($s2->{'write_kb'}   - $s1->{'write_kb'});
        }

        # Convert to rates (per second) and bytes
        my $read_io_rate  = $total_read_io / $interval;
        my $write_io_rate = $total_write_io / $interval;
        my $read_rate     = ($total_read_kb * 1024) / $interval;   # KB -> bytes/sec
        my $write_rate    = ($total_write_kb * 1024) / $interval;  # KB -> bytes/sec

        $data{'PERF'}{'iscsi'}{$target_uuid}{$perf_time}{'read'}     = $read_rate;
        $data{'PERF'}{'iscsi'}{$target_uuid}{$perf_time}{'write'}    = $write_rate;
        $data{'PERF'}{'iscsi'}{$target_uuid}{$perf_time}{'read_io'}  = $read_io_rate;
        $data{'PERF'}{'iscsi'}{$target_uuid}{$perf_time}{'write_io'} = $write_io_rate;

        my $sess_count = scalar(keys %{$snap1{$tgt_iqn} // {}});
        $logger->debug("SCST iSCSI target $tgt_name: read=${read_rate}B/s write=${write_rate}B/s " .
            "read_io=${read_io_rate}/s write_io=${write_io_rate}/s (${sess_count} sessions, interval: ${interval}s)");
    }

    return 1;
}

sub agregate_port {
    foreach my $port_uuid (keys(%{$data{'PERF'}{port}})) {
        foreach my $perf_time (keys(%{$data{'PERF'}{port}{$port_uuid}})) {
            my $port_data = $data{'PERF'}{port}{$port_uuid}{$perf_time};
            $port_data->{'data_rate'} = ($port_data->{'read'} // 0) + ($port_data->{'write'} // 0);
            $port_data->{'packet_rate'} = ($port_data->{'read_packet'} // 0) + ($port_data->{'write_packet'} // 0);
            $port_data->{'error_rate'} = ($port_data->{'read_error'} // 0) + ($port_data->{'write_error'} // 0);
        }
    }
}

sub agregate_memory {
    my $memory_total = $data{'CONF'}{device}{ $cfg->{'hostcfg_id'} }{memory};
    foreach my $memory_uuid (keys(%{$data{'PERF'}{memory}})) {
        foreach my $perf_time (keys(%{$data{'PERF'}{memory}{$memory_uuid}})) {
            my $memory_data = \%{$data{'PERF'}{memory}{$memory_uuid}{$perf_time}};
            $memory_data->{'memory_total'} = $memory_total;
            $memory_data->{'memory_used'} = $memory_total - $memory_data->{'memory_free'};
            if (defined($memory_total) and $memory_total != 0) {
                $memory_data->{'memory_used_percent'} = ($memory_data->{'memory_used'} / $memory_total) * 100;
            }
            else {
                $memory_data->{'memory_used_percent'} = 0;
            }
        }
    }
}

sub agregate_system {
    my $system_uuid = get_UUID('system', $cfg->{'hostcfg_id'});

    # copy memory data
    foreach my $memory_uuid (keys(%{$data{'PERF'}{memory}})) {
        foreach my $perf_time (keys(%{$data{'PERF'}{memory}{$memory_uuid}})) {
            foreach my $metric_name (keys(%{$data{'PERF'}{memory}{$memory_uuid}{$perf_time}})) {
                $data{'PERF'}{'system'}{$system_uuid}{$perf_time}{$metric_name} = $data{'PERF'}{memory}{$memory_uuid}{$perf_time}{$metric_name} // 0;
            }
        }
    }

    # copy cache data
    foreach my $cache_uuid (keys(%{$data{'PERF'}{cache}})) {
        foreach my $perf_time (keys(%{$data{'PERF'}{cache}{$cache_uuid}})) {
            foreach my $metric_name (keys(%{$data{'PERF'}{cache}{$cache_uuid}{$perf_time}})) {
                $data{'PERF'}{'system'}{$system_uuid}{$perf_time}{$metric_name} = $data{'PERF'}{cache}{$cache_uuid}{$perf_time}{$metric_name} // 0;
            }
        }
    }
}

sub agregate_device {
    $logger->debug("Aggregating device-level perf from " . scalar(keys %{$data{'PERF'}{'pool'} // {}}) . " pools");
    # agregate pool data
    foreach my $pool_uuid (keys(%{$data{'PERF'}{pool}})) {
        foreach my $perf_time (keys(%{$data{'PERF'}{pool}{$pool_uuid}})) {
            foreach my $metric_name (keys(%{$data{'PERF'}{pool}{$pool_uuid}{$perf_time}})) {
                my $new_metric_name = $metric_name =~ s/_b$//r;
                if ($new_metric_name ne 'capacity_used_percent' and index($new_metric_name, "block_size") != 0) {
                    $data{'PERF'}{device}{ $cfg->{'hostcfg_id'} }{$perf_time}{$new_metric_name} += $data{'PERF'}{pool}{$pool_uuid}{$perf_time}{$metric_name} // 0;
                }
            }
            if ($data{'PERF'}{device}{ $cfg->{'hostcfg_id'} }{$perf_time}{'capacity_total'} != 0) {
                $data{'PERF'}{device}{ $cfg->{'hostcfg_id'} }{$perf_time}{'capacity_used_percent'} = ($data{'PERF'}{device}{ $cfg->{'hostcfg_id'} }{$perf_time}{'capacity_used'} / $data{'PERF'}{device}{ $cfg->{'hostcfg_id'} }{$perf_time}{'capacity_total'}) * 100;
            }
        }
    }

}

sub get_version_number {
    my ($str) = @_;

    if (
        $str =~ /
        (?:TrueNAS(?:-SCALE)?)?   # optional prefix
        -?                        # optional dash
        (\d+)\.(\d+)              # the first two issues
    /x
    ) {
        return "$1$2";
    }

    return undef;
}

sub collect_system {
    my $api_data_ref = $api_client->get('/system/info');
    Xormon::keepLastResponse($api_data_ref, 'truenas', $cfg->{'hostcfg_id'}, 'api-conf-system-info');
    if ($api_data_ref and keys %{$api_data_ref}) {
        my %out;
        my $uuid = get_UUID('device', $api_data_ref->{'hostname'}, $cfg->{'hostcfg_id'});
        $out{'serial'} = $api_data_ref->{'system_serial'};
        $out{'hostname'} = $api_data_ref->{'hostname'};
        $out{'system_product'} = $api_data_ref->{'system_product'};
        $out{'memory'} = $api_data_ref->{'physmem'};
        $out{'system_manufacturer'} = $api_data_ref->{'system_manufacturer'};
        $out{'model'} = $api_data_ref->{'model'};
        $out{'version'} = $api_data_ref->{'version'};
        $out{'uptime'} = $api_data_ref->{'uptime'};
        $out{'boottime'} = strftime("%Y-%m-%d %H:%M:%S", localtime(($api_data_ref->{'boottime'}{'$date'} / 1000)));
        $server_time_lt = ($api_data_ref->{'datetime'}{'$date'}) / 1000;
        $data{'CONF'}{'device'}{$uuid} = \%out;

        $api_data_ref = $api_client->get('/system/state');
        my $status = $api_data_ref->{'result'};
        $logger->debug("System state: " . ($status // 'unknown'));
        if ($status) {
            $status = uc($status);
            add_health_status($uuid, ($status eq 'READY'));
        }

        $truenas_version = get_version_number($out{'version'});
        return 1;
    }
    else {
        return 0;
    }
}

sub collect_memory {
    my %out;
    $out{'uuid'} = get_UUID('memory', 'memory');
    $data{'CONF'}{'memory'}{ $out{'uuid'} } = \%out;

}

sub collect_cache {

    my %out;
    $out{'uuid'} = get_UUID('cache', 'cache');
    $data{'CONF'}{'cache'}{ $out{'uuid'} } = \%out;

}

sub collect_iscsi {
    %iscsi_zvol_map = ();

    # Fetch iSCSI targets
    my $targets_ref = $api_client->get('/iscsi/target');
    Xormon::keepLastResponse($targets_ref, 'truenas', $cfg->{'hostcfg_id'}, 'api-conf-iscsi-target');
    my @targets = ref($targets_ref->{'result'}) eq 'ARRAY' ? @{$targets_ref->{'result'}} : ();

    # Fetch iSCSI extents
    my $extents_ref = $api_client->get('/iscsi/extent');
    Xormon::keepLastResponse($extents_ref, 'truenas', $cfg->{'hostcfg_id'}, 'api-conf-iscsi-extent');
    my @extents = ref($extents_ref->{'result'}) eq 'ARRAY' ? @{$extents_ref->{'result'}} : ();
    if (!@extents) {
        $logger->info("WARN: No iSCSI extents found - zvol performance mapping not possible");
    }

    # Fetch target-extent mappings
    my $te_ref = $api_client->get('/iscsi/targetextent');
    Xormon::keepLastResponse($te_ref, 'truenas', $cfg->{'hostcfg_id'}, 'api-conf-iscsi-targetextent');
    my @targetextents = ref($te_ref->{'result'}) eq 'ARRAY' ? @{$te_ref->{'result'}} : ();

    # Fetch portals
    my $portals_ref = $api_client->get('/iscsi/portal');
    Xormon::keepLastResponse($portals_ref, 'truenas', $cfg->{'hostcfg_id'}, 'api-conf-iscsi-portal');
    my @portals = ref($portals_ref->{'result'}) eq 'ARRAY' ? @{$portals_ref->{'result'}} : ();

    $logger->debug("iSCSI API: " . scalar(@targets) . " targets, " . scalar(@extents) . " extents, " . scalar(@targetextents) . " mappings, " . scalar(@portals) . " portals");

    # If no targets found, create a generic fallback entry (backward compat)
    if (!@targets) {
        my %out;
        $out{'uuid'} = get_UUID('iscsi', 'iscsi');
        $data{'CONF'}{'iscsi'}{ $out{'uuid'} } = \%out;
        return;
    }

    # Build extent lookup: extent_id -> extent data
    my %extent_by_id;
    foreach my $ext (@extents) {
        $extent_by_id{ $ext->{'id'} } = $ext;
    }

    # Build portal lookup: portal_id -> listen addresses
    my %portal_by_id;
    foreach my $portal (@portals) {
        my @listens;
        foreach my $listen (@{$portal->{'listen'} // []}) {
            push @listens, ($listen->{'address'} // '0.0.0.0') . ':' . ($listen->{'port'} // 3260);
        }
        $portal_by_id{ $portal->{'id'} } = join(', ', @listens);
    }

    # Build target-extent mapping: target_id -> [ { extent data, lunid } ]
    my %te_by_target;
    foreach my $te (@targetextents) {
        push @{$te_by_target{ $te->{'target'} }}, {
            extent_id => $te->{'extent'},
            lunid     => $te->{'lunid'},
        };
    }

    # Process each target
    foreach my $target (@targets) {
        my $target_id = $target->{'id'};
        my $target_uuid = get_UUID('iscsi', $target->{'name'} // "target_$target_id");

        my @extent_names;
        my @zvol_paths;

        # Find portal for this target from groups
        my $portal_str = '';
        foreach my $group (@{$target->{'groups'} // []}) {
            if (defined($group->{'portal'}) && defined($portal_by_id{ $group->{'portal'} })) {
                $portal_str = $portal_by_id{ $group->{'portal'} };
                last;
            }
        }

        # Map extents for this target
        foreach my $te_entry (@{$te_by_target{$target_id} // []}) {
            my $ext = $extent_by_id{ $te_entry->{'extent_id'} };
            next unless $ext;
            push @extent_names, $ext->{'name'} // '';

            # For DISK type extents, extract zvol path for proxy mapping
            if (($ext->{'type'} // '') eq 'DISK' && defined($ext->{'disk'})) {
                my $zvol_disk = $ext->{'disk'};
                # disk field is like "zvol/pool/vol-name" - extract the device path
                # The drive name in NAMES.DRIVE comes from /disk API or reporting API identifiers
                # Store the disk path for matching against drive names
                push @zvol_paths, $zvol_disk;
                $iscsi_zvol_map{$zvol_disk} = $target_uuid;
            }
        }

        $data{'CONF'}{'iscsi'}{$target_uuid} = {
            name    => $target->{'name'},
            alias   => $target->{'alias'} // '',
            extents => join(', ', @extent_names),
            portal  => $portal_str,
            zvol    => join(', ', @zvol_paths),
        };
    }
}

sub collect_systemdata {

    my %out;
    $out{'uuid'} = get_UUID('system', $cfg->{'hostcfg_id'});
    $data{'CONF'}{'system'}{ $out{'uuid'} } = \%out;

}

sub collect_cpu {

    my $api_data_ref = $api_client->get('/stats/get_sources');
    if ($api_data_ref) {
        %supported_metrics = %{$api_data_ref};
        foreach my $key (keys(%{$api_data_ref})) {
            if ($key =~ 'cpu\-\d+') {
                $key =~ s/\w+\-//;
                my $uuid = get_UUID('cpu', $key);
                $data{'CONF'}{'cpu'}{$uuid}{'name'} = $key;
                push(@{$data{'NAMES'}{'CPU'}}, $key);
            }
        }
        $logger->debug("CPU sources: " . scalar(keys %supported_metrics) . " total sources, " . scalar(@{$data{'NAMES'}{'CPU'} // []}) . " CPUs");
    }

}

sub collect_pool {

    my $api_data_ref = $api_client->get('/pool');
    if (ref($api_data_ref->{'result'}) eq 'ARRAY') {
        my @result = @{$api_data_ref->{'result'}};
        $logger->debug("Pools fetched: " . scalar(@result));
        foreach my $item (@result) {
            my (%out, $size, $free, $used);
            $out{'id'} = $item->{'id'};
            $out{'name'} = $item->{'name'};
            $out{'decrypted'} = $item->{'is_decrypted'} ? 1 : 0;
            $out{'encrypt'} = $item->{'encrypt'};
            $out{'status'} = $item->{'status'};
            $out{'status_detail'} = $item->{'status_detail'};
            my $uuid = get_UUID('pool', $item->{'name'}, $item->{'guid'});
            $out{'raid_type'} = lc($item->{'topology'}{'data'}[0]{'type'});

            if ($out{'raid_type'} eq 'disk') {
                $out{'raid_type'} = 'stripe';
            }

            foreach my $vd (@{[ qw(data log cache spare) ]}) {
                next if !@{$item->{topology}{$vd}}; # next if empty
                foreach my $dev (@{$item->{topology}{$vd}}) {
                    if ($vd eq 'data') {
                        $size += $dev->{stats}{size};
                        $used += $dev->{stats}{allocated};
                    }

                    if ($out{'raid_type'} eq 'stripe') {
                        my $status = $dev->{status} eq 'ONLINE' ? 1 : 0;
                        my $status_detail = $dev->{status};
                        add_drive2pool($out{'name'}, $vd, $dev->{disk} // $dev->{device}, $status, $status_detail);
                    }
                    elsif ($out{'raid_type'} eq 'mirror') {
                        if ($vd eq 'data') {
                            foreach (@{$dev->{children}}) {
                                my $status = $_->{status} eq 'ONLINE' ? 1 : 0;
                                my $status_detail = $_->{status};
                                add_drive2pool($out{'name'}, $vd, $_->{disk} // $_->{device}, $status, $status_detail);
                            }
                        }
                        else {
                            add_drive2pool($out{'name'}, $out{'raid_type'}, $dev->{disk} // $dev->{device});
                        }
                    }
                    else {
                        if ($vd eq 'data') {
                            my $paritNum = $out{'raid_type'};
                            $paritNum =~ s/\D+//;
                            $size -= ($dev->{stats}{size} / @{$dev->{children}}) * $paritNum;
                            foreach (@{$dev->{children}}) {
                                my $status = $_->{status} eq 'ONLINE' ? 1 : 0;
                                my $status_detail = $_->{status};
                                add_drive2pool($out{'name'}, $vd, $_->{disk} // $_->{device}, $status, $status_detail);
                            }
                        }
                        else {
                            add_drive2pool($out{'name'}, $vd, $dev->{disk} // $dev->{device});
                        }
                    }
                }
            }

            my $status = 0;
            if ($out{'status'} eq 'ONLINE') {
                $status = 1;
            }
            elsif ($out{'status'} eq 'DEGRADED') {
                $status = 0;
            }
            add_health_status($uuid, $status, $out{'status_detail'});
            if ($status != 1) {
                $logger->info('Pool is not okay, I also change health for the whole device');
                change_health_status($cfg->{'hostcfg_id'}, $status, 'POOL: ' . $out{'name'} . ' - ' . $out{'status_detail'});
            }
            $out{'capacity_used'} = $used;
            $out{'capacity_free'} = ($size - $used);
            $out{'capacity_total'} = $size;
            push(@{$data{'NAMES'}{'POOL'}}, $out{'id'});
            $data{'CONF'}{'pool'}{$uuid} //= {};
            $data{'CONF'}{'pool'}{$uuid} = { %{$data{'CONF'}{'pool'}{$uuid}}, %out };
        }
    }
}

sub add_health_status {
    my $uuid = shift;
    my $status = shift;
    my $status_detail = shift;
    my %hs;
    $hs{'item_id'} = $uuid;
    $hs{'status'} = $status_code{$status} // '';
    if (defined($status_detail)) {
        if ($hs{'data'}) {
            $hs{'data'} .= ', ';
        }
        $hs{'data'} .= $status_detail;
    }
    if ($hs{'status'} ne '') {
        push(@{$data{'health_status'}}, \%hs)
    };
}

sub change_health_status {
    my $uuid = shift;
    my $new_status = shift;
    my $new_status_detail = shift;
    foreach my $item (@{$data{'health_status'}}) {
        if ($item->{'item_id'} eq $uuid) {
            $item->{'status'} = $status_code{$new_status};
            $item->{'data'} = $new_status_detail;
        }
    }
}

sub add_drive2pool {
    my ($pool, $vd, $dev, $status, $status_detail) = @_;
    if ($dev) {
        $dev =~ s/p\d//;

        return if grep(/^$dev$/, keys %{$data{'drive2pool'}});

        $data{'drive2pool'}{$dev} = \%{{ pool => $pool, vd => $vd }};
        my $uuid_pool = get_UUID('pool', $pool);
        my $uuid_drive = get_UUID('drive', $dev);
        push(@{$data{'CONF'}{'pool'}{$uuid_pool}{'drives'}}, $uuid_drive);
        push(@{$data{'CONF'}{'drive'}{$uuid_drive}{'pools'}}, $uuid_pool);
        if (!defined($data{'CONF'}{'drive'}{$uuid_drive}{'name'})){
            $data{'CONF'}{'drive'}{$uuid_drive}{'name'} = $dev;
        }
        add_health_status($uuid_drive, $status, $status_detail);
    }

}

sub collect_drive {

    my $api_data_ref = $api_client->get('/disk');
    if (ref($api_data_ref->{'result'}) eq 'ARRAY') {
        my @result = @{$api_data_ref->{'result'}};
        $logger->debug("Drives fetched: " . scalar(@result));
        foreach my $item (@result) {
            my (%out, $uuid, $id_type);
            $out{'name'} = $item->{'name'};
            $out{'subsystem'} = $item->{'subsystem'};
            $out{'number'} = $item->{'number'};
            $out{'serial'} = $item->{'serial'};
            $out{'size'} = $item->{'size'};
            $out{'description'} = $item->{'description'};
            $out{'devname'} = $item->{'devname'};
            $out{'enclosure'} = $item->{'enclosure'};
            $out{'identifier'} = $item->{'identifier'};
            $out{'id'} = $item->{'identifier'};

            if ($out{'id'} =~ s/^\{(.*?)\}//) {
                $id_type = lc($1);
            }
            $out{'id'} = $out{'name'} if (!$out{'id'});

            if ($out{'id'} and ($id_type eq 'uuid' or $id_type eq 'serial_lunid')) {
                $uuid = $out{'id'};
                $uuid =~ s/\-//g;
                if ($id_type eq 'serial_lunid') {
                    $out{'lun_id'} = Xormon::formatWWN($uuid);
                }
            }

            $uuid = get_UUID('drive', $out{'name'}, $uuid);
            push(@{$data{'NAMES'}{'DRIVE'}}, $out{'name'});
            $data{'CONF'}{'drive'}{$uuid} //= {};
            $data{'CONF'}{'drive'}{$uuid} = { %{$data{'CONF'}{'drive'}{$uuid}}, %out };
        }
    }

}

sub collect_port {

    my $url;
    if ($truenas_version >= 113) {$url = '/interface';}
    else {$url = '/interfaces/query';}
    my $api_data_ref = $api_client->get($url);
    if (ref($api_data_ref->{'result'}) eq 'ARRAY') {
        my @result = @{$api_data_ref->{'result'}};
        $logger->debug("Network interfaces fetched from $url: " . scalar(@result));
        foreach my $item (@result) {
            my (%out, $uuid);
            $out{'name'} = $item->{'name'};
            $out{'ipv4_dhcp'} = $item->{'ipv4_dhcp'};
            $out{'ipv4_dhcp'} = $item->{'dhcp'} if ($truenas_version < 113);
            $item = $item->{'state'} if ($truenas_version >= 113); # since version 113 the positions have been moved to the nested state branch
            $out{'mtu'} = $item->{'mtu'};
            $out{'link_state'} = $item->{'link_state'};
            $out{'active_media_subtype'} = $item->{'active_media_subtype'};
            $out{'media_type'} = $item->{'media_type'};
            $out{'mac_address'} = $item->{'link_address'};

            if ($out{'mac_address'}) {
                $uuid = $out{'mac_address'};
                $uuid =~ s/://g;
            }

            if (ref($item->{'aliases'}) eq 'ARRAY') {
                my @ip_list;
                foreach my $row (@{$item->{'aliases'}}) {
                    if ($row->{'type'} eq 'INET') {
                        push @ip_list, $row->{'address'};
                    }
                }
                my @sorted_ip = sort @ip_list;
                $out{'ip_address'} = join(',', @sorted_ip);
                $data{'CONF'}{'device'}{ $cfg->{'hostcfg_id'} }{'ip_address'} = join(',', @sorted_ip);
            }

            $uuid = get_UUID('port', $out{'name'}, $uuid);

            push(@{$data{'NAMES'}{'PORT'}}, $out{'name'});
            $data{'CONF'}{'port'}{$uuid} = \%out;
        }
    }

}

sub collect_alert {

    my $api_data_ref = $api_client->get('/alert/list');
    if (ref($api_data_ref->{'result'}) eq 'ARRAY') {
        my @result = @{$api_data_ref->{'result'}};
        $logger->debug("Alerts fetched: " . scalar(@result));
        foreach my $item (@result) {
            my (%out);
            $out{'uuid'} = $item->{'uuid'};
            $out{'level'} = $item->{'level'};
            $out{'dismissed'} = $item->{'dismissed'};
            $out{'formatted'} = $item->{'formatted'};
            $out{'datetime'} = $item->{'datetime'}{'$date'};
            push(@{$data{'ALERT'}}, \%out);
        }
        $data{'CONF'}{'device'}{ $cfg->{'hostcfg_id'} }{'events'} = JSON::to_json($data{'ALERT'});
    }

}

sub read_remote_file {
    my $path = shift;
    # Use TrueNAS filesystem.get API to read file contents (works for /proc/, /sys/ virtual filesystems)
    # The API returns base64-encoded content, we need to decode it
    my $ref = $api_client->post('/filesystem/get', $path);
    if ($api_client->get_status_code() == 200 && $ref && defined($ref->{'result'})) {
        # filesystem.get returns the file content directly
        return $ref->{'result'};
    }
    # Fallback: try job-based download approach
    # filesystem.get for newer TrueNAS may return content in response body
    if ($api_client->get_status_code() == 200 && $ref) {
        # Response might be the raw content string
        return $ref if !ref($ref);
    }
    return undef;
}

sub read_remote_file_raw {
    my $path = shift;
    # Alternative: use filesystem.stat to check if file exists, then get content
    # Try direct GET request with the path as parameter
    my $ref = $api_client->post('/filesystem/get', $path);
    my $status = $api_client->get_status_code();
    if ($status && $status < 400) {
        # The response content is the file data
        return $ref;
    }
    return undef;
}

sub parse_arcstats {
    my $content = shift;
    # Parse /proc/spl/kstat/zfs/arcstats format:
    #   name                            type data
    #   hits                            4    12345678
    #   misses                          4    1234567
    my %stats;
    return \%stats unless $content;
    foreach my $line (split(/\n/, $content)) {
        $line =~ s/^\s+|\s+$//g;
        next if $line =~ /^name\s+type\s+data/; # header
        next if $line =~ /^\d+\s+\d+\s+/;       # first line (module version)
        if ($line =~ /^(\S+)\s+\d+\s+(\d+)$/) {
            $stats{$1} = $2;
        }
    }
    return \%stats;
}

sub fetch_arcstats_from_proc {
    # Read ZFS ARC statistics directly from /proc/spl/kstat/zfs/arcstats
    # This bypasses the broken /reporting/get_data endpoint for extended ARC metrics
    # Returns: 1 if successful, 0 if not available

    my $cache_uuid = get_UUID('cache', 'cache');

    # Take first snapshot
    my $content1 = read_remote_file('/proc/spl/kstat/zfs/arcstats');
    if (!$content1) {
        $logger->debug("Cannot read /proc/spl/kstat/zfs/arcstats via filesystem.get API");
        return 0;
    }
    my $time1 = time();
    my $stats1 = parse_arcstats($content1);

    if (!$stats1 || !defined($stats1->{'hits'})) {
        $logger->debug("Failed to parse arcstats content");
        return 0;
    }
    $logger->debug("arcstats snapshot 1 collected: " . scalar(keys %{$stats1}) . " counters");
    Xormon::keepLastResponse({ result => $content1 }, 'truenas', $cfg->{'hostcfg_id'}, 'api-proc-arcstats');

    # Wait briefly for a meaningful delta (2 seconds)
    sleep(2);

    # Take second snapshot
    my $content2 = read_remote_file('/proc/spl/kstat/zfs/arcstats');
    if (!$content2) {
        $logger->debug("Cannot read second arcstats snapshot");
        return 0;
    }
    my $time2 = time();
    my $stats2 = parse_arcstats($content2);
    my $interval = $time2 - $time1;
    $interval = 1 if $interval < 1;

    # Calculate rates (per second) from cumulative counters
    my $perf_time = $time2;

    # ARC demand data hit/miss rates
    my $demand_data_hits_1 = $stats1->{'demand_data_hits'} // 0;
    my $demand_data_hits_2 = $stats2->{'demand_data_hits'} // 0;
    my $demand_data_misses_1 = $stats1->{'demand_data_misses'} // 0;
    my $demand_data_misses_2 = $stats2->{'demand_data_misses'} // 0;

    my $demand_data_hits_rate = ($demand_data_hits_2 - $demand_data_hits_1) / $interval;
    my $demand_data_misses_rate = ($demand_data_misses_2 - $demand_data_misses_1) / $interval;
    my $demand_data_total_rate = $demand_data_hits_rate + $demand_data_misses_rate;
    my $demand_data_hit_pct = $demand_data_total_rate > 0 ? ($demand_data_hits_rate / $demand_data_total_rate) * 100 : 0;

    # ARC overall demand accesses
    my $demand_hits_1 = $stats1->{'demand_hits'} // (($stats1->{'demand_data_hits'} // 0) + ($stats1->{'demand_metadata_hits'} // 0));
    my $demand_hits_2 = $stats2->{'demand_hits'} // (($stats2->{'demand_data_hits'} // 0) + ($stats2->{'demand_metadata_hits'} // 0));
    my $demand_misses_1 = $stats1->{'demand_misses'} // (($stats1->{'demand_data_misses'} // 0) + ($stats1->{'demand_metadata_misses'} // 0));
    my $demand_misses_2 = $stats2->{'demand_misses'} // (($stats2->{'demand_data_misses'} // 0) + ($stats2->{'demand_metadata_misses'} // 0));

    my $demand_accesses_hit_rate = ($demand_hits_2 - $demand_hits_1) / $interval;
    my $demand_accesses_miss_rate = ($demand_misses_2 - $demand_misses_1) / $interval;

    # L2ARC metrics
    my $l2_hits_1 = $stats1->{'l2_hits'} // 0;
    my $l2_hits_2 = $stats2->{'l2_hits'} // 0;
    my $l2_misses_1 = $stats1->{'l2_misses'} // 0;
    my $l2_misses_2 = $stats2->{'l2_misses'} // 0;

    my $l2_hits_rate = ($l2_hits_2 - $l2_hits_1) / $interval;
    my $l2_misses_rate = ($l2_misses_2 - $l2_misses_1) / $interval;
    my $l2_total_rate = $l2_hits_rate + $l2_misses_rate;
    my $l2_hit_pct = $l2_total_rate > 0 ? ($l2_hits_rate / $l2_total_rate) * 100 : 0;

    my $l2_read_bytes_1 = $stats1->{'l2_read_bytes'} // 0;
    my $l2_read_bytes_2 = $stats2->{'l2_read_bytes'} // 0;
    my $l2_write_bytes_1 = $stats1->{'l2_write_bytes'} // 0;
    my $l2_write_bytes_2 = $stats2->{'l2_write_bytes'} // 0;

    my $l2_read_rate = ($l2_read_bytes_2 - $l2_read_bytes_1) / $interval;
    my $l2_write_rate = ($l2_write_bytes_2 - $l2_write_bytes_1) / $interval;

    # L2ARC size (instantaneous, not a rate)
    my $l2_size = $stats2->{'l2_size'} // 0;

    # Store into PERF cache data - using same metric names as listOfMetricsVer250
    $data{'PERF'}{'cache'}{$cache_uuid}{$perf_time}{'cache_demand_accesses_hit'} = $demand_accesses_hit_rate;
    $data{'PERF'}{'cache'}{$cache_uuid}{$perf_time}{'cache_demand_accesses_miss'} = $demand_accesses_miss_rate;
    $data{'PERF'}{'cache'}{$cache_uuid}{$perf_time}{'cache_demand_data_hit'} = $demand_data_hits_rate;
    $data{'PERF'}{'cache'}{$cache_uuid}{$perf_time}{'cache_demand_data_miss'} = $demand_data_misses_rate;
    $data{'PERF'}{'cache'}{$cache_uuid}{$perf_time}{'cache_demand_data_hit_pct'} = $demand_data_hit_pct;
    $data{'PERF'}{'cache'}{$cache_uuid}{$perf_time}{'cache_demand_data_misses_per_sec'} = $demand_data_misses_rate;
    $data{'PERF'}{'cache'}{$cache_uuid}{$perf_time}{'cache_l2_hits_per_sec'} = $l2_hits_rate;
    $data{'PERF'}{'cache'}{$cache_uuid}{$perf_time}{'cache_l2_misses_per_sec'} = $l2_misses_rate;
    $data{'PERF'}{'cache'}{$cache_uuid}{$perf_time}{'cache_l2_hit_ratio'} = $l2_hit_pct;
    $data{'PERF'}{'cache'}{$cache_uuid}{$perf_time}{'cache_l2_read'} = $l2_read_rate;
    $data{'PERF'}{'cache'}{$cache_uuid}{$perf_time}{'cache_l2_write'} = $l2_write_rate;

    # Also store ARC size if not already populated from reporting API
    if (!defined($data{'PERF'}{'cache'}{$cache_uuid}{$perf_time}{'cache_size'})) {
        $data{'PERF'}{'cache'}{$cache_uuid}{$perf_time}{'cache_size'} = $stats2->{'size'} // 0;
    }

    # Overall ARC hit ratio from cumulative counters
    my $total_hits = $stats2->{'hits'} // 0;
    my $total_misses = $stats2->{'misses'} // 0;
    my $total_accesses = $total_hits + $total_misses;
    if ($total_accesses > 0) {
        $data{'PERF'}{'cache'}{$cache_uuid}{$perf_time}{'cache_hit_ratio'} = ($total_hits / $total_accesses) * 100;
    }

    $logger->debug("ARC/L2ARC stats collected from /proc/spl/kstat/zfs/arcstats (interval: ${interval}s)");
    return 1;
}

sub fetch_available_metrics() {
    my $api_data_ref = $api_client->get('/reporting/graphs');
    Xormon::keepLastResponse($api_data_ref, 'truenas', $cfg->{'hostcfg_id'}, 'api-reporting-graphs');
    foreach my $graph (@{$api_data_ref->{'result'}}) {
        $data{'AVAILABLE_METRICS'}{ $graph->{'name'} } = $graph->{'identifiers'};
        my $id_count = ref($graph->{'identifiers'}) eq 'ARRAY' ? scalar(@{$graph->{'identifiers'}}) : 0;
        $logger->debug("Available metric: " . $graph->{'name'} . " (" . $id_count . " ids)");
    }
}

sub fetch_reporting_data() {
    my $subsystem = shift;
    my $start = shift;
    my $end = shift;
    $logger->debug("Fetching reporting: $subsystem " . strftime("%H:%M:%S", gmtime($start)) . "-" . strftime("%H:%M:%S", gmtime($end)));

    # TrueNAS >= 25.04 renamed 'reporting_query' to 'query' (Pydantic model migration)
    my $query_key = $truenas_version >= 2504 ? 'query' : 'reporting_query';

    my $ids = $data{'AVAILABLE_METRICS'}{$subsystem} // undef;
    my %params;
    foreach my $id (ref($ids) eq 'ARRAY' ? @{$ids} : undef) {
        $params{'graphs'} = [ { 'name' => $subsystem, 'identifier' => $id } ];
        $params{$query_key}{'start'} = $start;
        $params{$query_key}{'end'} = $end;
        $params{$query_key}{'aggregate'} = JSON::true;
        my $api_data_ref;
        my $success = 0;
        my $got_422 = 0;
        for my $attempt (0 .. $max_retries) {
            $api_data_ref = $api_client->post('/reporting/get_data', \%params);
            Xormon::keepLastResponse($api_data_ref, 'truenas', $cfg->{'hostcfg_id'}, 'api-perf-' . $subsystem);
            my $status_code = $api_client->get_status_code();
            if ($status_code == 422) {
                # TrueNAS Pydantic GraphIdentifier.name whitelist doesn't include this graph name
                $logger->debug("Graph '$subsystem' not supported by reporting API (HTTP 422 - graph name not in whitelist)");
                $got_422 = 1;
                last;
            }
            if ($status_code < 500) {
                $success = 1;
                last;
            }
            if ($attempt < $max_retries) {
                $logger->debug("API error for $subsystem (status $status_code), retrying...");
            }
        }
        if ($got_422) {
            next;
        }
        if (!$success) {
            $logger->error("API error for $subsystem after " . ($max_retries + 1) . " attempts, skipping");
            $perf_data_fetch_error = 1;
        }
        else {
            if (!$api_data_ref || ref($api_data_ref->{'result'}) ne 'ARRAY' || !@{$api_data_ref->{'result'}}) {
                $logger->info("WARN: Empty result for $subsystem reporting data");
                next;
            }
            my $device_uuid;
            if (defined($id) and ($id =~ /^.*\{uuid\}(\S+).*$/ or $id =~ /^.*\{serial_lunid\}(\S+).*$/)) {
                $device_uuid = $1;
                $device_uuid =~ s/\-//g;
            }
            elsif (defined($id) and $id =~ /^.*\{devicename\}(\S+).*$/) {
                $id = $1;
            }
            elsif (defined($id) and $id =~ /^(\S+)\s*\|/) {
                $id = $1;
            }
            my $end_time = $api_data_ref->{'result'}[0]{'end'} // 0;
            my $target_subsystem = $listOfMetrics250->{$subsystem}{'subsystem'} // $subsystem;
            if ($subsystem ne 'cpu') {
                if (!$device_uuid) {
                    $device_uuid = get_UUID($target_subsystem, $id // $target_subsystem);
                }

                foreach my $api_metric_name (keys %{$api_data_ref->{'result'}[0]{aggregations}{'mean'}}) {
                    my $metric_name = $listOfMetrics250->{$subsystem}{'metrics'}{$api_metric_name} // $api_metric_name;
                    my $value = $api_data_ref->{'result'}[0]{aggregations}{'mean'}{$api_metric_name};
                    $data{'PERF'}{$target_subsystem}{$device_uuid}{$end_time}{$metric_name} = $value;
                }
            }
            else {
                foreach my $cpu_name (keys %{$api_data_ref->{'result'}[0]{aggregations}{'mean'}}) {
                    if ($cpu_name =~ /^cpu(\d)+$/) {
                        my $cpu_id = $1;
                        my $metric_name = $listOfMetrics250->{$subsystem}{'metrics'}{'cpu'};
                        my $uuid = get_UUID($target_subsystem, $cpu_id);
                        my $value = $api_data_ref->{'result'}[0]{aggregations}{'mean'}{$cpu_name};
                        $data{'CONF'}{'cpu'}{$uuid}{'name'} = $cpu_id;
                        $data{'PERF'}{$target_subsystem}{$uuid}{$end_time}{$metric_name} = $value;
                    }
                }
            }
        }
    }

}

sub fetch_perf_data {

    my $type = shift;
    my $metrics_names = shift;
    my @list_metrics_names = split(' ', $metrics_names);
    $logger->debug("Fetching perf data: type=$type, metrics=" . join(',', @list_metrics_names));
    my $object_item_names = undef;

    if (defined($data{NAMES}{$type}) and ref($data{NAMES}{$type}) eq 'ARRAY') {
        $object_item_names = $data{NAMES}{$type};
    }

    my ($stats, $order, $device_names, $missing_metrics) = metrics($type, \@{[ { $type => \@list_metrics_names } ]}, $object_item_names);

    my $i = 0;
    my $metric_index = 0;
    my %uuids;
    for my $stats_item (@{$stats}) {
        if (!$stats_item->{'stats_list'} || !@{$stats_item->{'stats_list'}}) {
            next;
        }
        my $api_data_ref;
        for my $attempt (0 .. $max_retries) {
            $api_data_ref = $api_client->post('/stats/get_data', $stats_item);
            if (defined($api_data_ref->{'data'})) {
                last;
            }
            my $status_code = $api_client->get_status_code() // 0;
            if ($status_code > 0 && $status_code < 500) {
                $logger->debug("API error for $type (status $status_code), skipping");
                last;
            }
            if ($attempt < $max_retries) {
                $logger->debug("API error for $type (status $status_code), retrying...");
            }
            else {
                $logger->error("API error for $type after " . ($max_retries + 1) . " attempts, skipping");
                $perf_data_fetch_error = 1;
            }
        }
        if (defined($api_data_ref->{'data'})) {
            my @perf_data = @{$api_data_ref->{'data'}};
            my $ii = 0;
            my $metric_index_tmp = 0;
            for my $item (@perf_data) {
                $metric_index_tmp = $metric_index;
                my $time = $perf_data_start + ($ii * $perf_data_step);
                my $time_if_any_item = 0;
                for my $index (0 .. $#{$order}) {
                    my $uuid = get_UUID(lc($type), $device_names->[$metric_index_tmp]);
                    $uuids{$uuid} = 1;
                    if (defined($item->[$index])) {
                        $data{'PERF'}{ lc($type) }{$uuid}{$time}{ $order->[$index] } = $item->[$index];
                        $time_if_any_item = $time;
                    }
                    $metric_index_tmp++;
                }
                foreach my $miss_metric (@{$missing_metrics}) {
                    foreach my $uuid (keys %uuids) {
                        if ($time_if_any_item > 0) {
                            $data{'PERF'}{ lc($type) }{$uuid}{$time_if_any_item}{$miss_metric} = 0;
                        }
                    }
                }
                $ii++;
            }
            $metric_index = $metric_index_tmp;
        }
        $i++;
    }

}

# the connection test performs a basic query using uemcli to determine if there is a functional connection to the device
sub test_connection {

    my $test = shift;

    my %api_data = %{$api_client->get('/system/info')};
    $logger->info("TEST: status: " . $api_client->get_status_line());

    # Check for authentication errors
    if ( $api_client->is_auth_error() ) {
        my $error = $api_client->get_error_message() . "\n";
        $error .= "Please verify username and password in the configuration.";
        $test->addSection( "Connection test", 0, $error );
        $logger->error("TEST: Connection test ERROR: $error");
        return 0;
    }

    if (%api_data and defined($api_data{'hostname'}) and defined($api_data{'version'})) {
        my $message = "hostname: " . $api_data{'hostname'} . "\n version: " . $api_data{'version'};
        $test->addSection("Connection test", 1, $message);
        $logger->info("TEST: Connection test OK: $message");
        return 1;
    }
    elsif (defined($api_data{'errorCode'})) {
        my $error = "Error: " . $api_data{'errorCode'} . " - " . $api_data{'errorMessage'} . "\n" . join("\n", @{$api_data{'errorDetails'}});
        $test->addSection("Connection test", 0, $error);
        $logger->error("TEST: Connection test ERROR: $error");
        return 0;
    }
    else {
        my $error = "Error: Not an expected TrueNAS API response";
        if ($api_client->get_status_code() == 500) {
            my $proto = $api_client->get_proto();
            my $new_proto;
            if ($proto eq 'http') {
                $new_proto = 'https';
            }
            else {
                $new_proto = 'http';
            }
            $api_client->set_proto($new_proto);
            $api_client->login();
            %api_data = %{$api_client->run('/system/info')};
            if (%api_data and defined($api_data{'hostname'}) and defined($api_data{'version'})) {
                $error .= "\nThe server did not respond over " . uc($proto) . ", but " . uc($new_proto) . " works. Please adjust the protocol in the configuration.";
            }
            $api_client->set_proto($proto);
            $api_client->login();
        }
        $test->addSection("Connection test", 0, $error);
        $logger->error("TEST: Connection test ERROR: $error");
        return 0;
    }

}

# the connection test performs a basic query using uemcli to determine if there is a functional connection to the device
sub test_ip_connection {

    my $test = shift;
    my $config = shift;

    my ($code, $text) = Xormon::conntest_tcp($config->{'apiHost'}, defined($cfg->{'apiPort'}) ? $cfg->{'apiPort'} : ($cfg->{'proto'} eq 'http' ? 80 : 443));
    $test->addSection("Device network connection", $code, $text);
    if ($code != 0) {
        $logger->info("TEST: Device network connection OK, $code, $text");
        return 1;
    }
    else {
        $logger->error("TEST: Device network connection ERROR, $code, $text");
        return 0;
    }
}

# test whether unity is configured
sub test_configuration {

    my $test = shift;
    my $config = shift; # test configuration values
    my @variables = ("apiHost", "proto", "apiUsername", "apiPassword");

    foreach my $variable (@variables) {
        unless (defined $config->{$variable} && $config->{$variable} ne '') {
            $test->addSection("Configuration check", 0, "Cannot continue, $variable is not configured!");
            $logger->error('TEST: Configuration check ERROR - Cannot continue, $variable is not configured! ');
            return 0;
        }
    }
    $test->addSection("Configuration check", 1, "");
    $logger->info('TEST: Configuration check OK');
    return 1;

}

sub test_time {
    my $test = shift;
    my $api_data_ref = $api_client->get('/system/info');
    if (!$api_data_ref or !%{$api_data_ref} or !defined($api_data_ref->{'datetime'}{'$date'})) {
        my $error = "Time test: unable to read server time from /system/info";
        if (defined($test)) {
            $test->addSection("Time test", 0, $error);
        }
        Xormon::error("Time test:\n" . $error);
        return 0;
    }
    else {
        $server_time_lt = ($api_data_ref->{'datetime'}{'$date'}) / 1000;
        my $server_time_unix = $server_time_lt;
        my $server_time = strftime("%Y-%m-%d %H:%M:%S", gmtime($server_time_unix));
        my $message = "Server time (UTC): $server_time \n";
        my $xormon_time_unix = time();
        my $xormon_time = strftime("%Y-%m-%d %H:%M:%S", gmtime($xormon_time_unix));
        $message .= "Xormon time (UTC): $xormon_time \n";

        my $sec_diff = $server_time_unix - $xormon_time_unix;
        my $diff = strftime("%H:%M:%S", gmtime(abs($sec_diff)));
        if ($sec_diff > 0) {
            $message .= "Time difference: $diff \n";
        }
        else {
            $message .= "Time difference: -$diff \n";
        }
        if (abs($sec_diff) >= 3600) {
            $message .= "Time difference is greater than 1 hour\n";
            $message .= "Correct the time on the device\n";
            if (defined($test)) {
                $test->addSection("Time test", 0, $message);
            }
            Xormon::error("Time test:\n" . $message);
            return 0;
        }
        else {
            if (defined($test)) {
                $test->addSection("Time test", 1, $message);
            }
            Xormon::log("Time test:\n" . $message);
            return 1;
        }
    }
}

# encrypts the unique call to Xormon::create_hash_key and returns the unique uuid
sub get_UUID {

    my $subsystem = shift;
    my $id = shift;
    my $force_uuid = shift;
    my $uuid;
    if (defined($subsystem) and defined($id)) {
        if (!defined($uuid_cache{$subsystem}{$id})) {
            if (!defined($force_uuid)) {
                $uuid = lc(Xormon::create_hash_key($cfg->{'hostcfg_id'} . $subsystem . $id));
            }
            else {
                $uuid = $force_uuid;
            }
            $uuid_cache{$subsystem}{$id} = $uuid;
        }
        else {
            $uuid = $uuid_cache{$subsystem}{$id};
        }
        return $uuid;
    }
    else {
        $logger->info("WARN:  SUBSYSTEM or ID not defined, subsystem: " . (defined($subsystem) ? $subsystem : "undef") . " id: " . (defined($id) ? $id : "undef"));
    }

}

sub metrics {

    my $subsystem_name = shift;
    my $reqMetrics = shift;
    ;       ### include first and second level (h1 and h2) of data from %metrics witch is required from element
    my $nr; ### ref on used array with names

    my @result;          ### contain hash for post request
    my @order;           ### contain name order for final perf
    my @device_names;    ### contain device name for final perf
    my @missing_metrics; ### contains metrics that the device does not support

    if ($_[0]) {
        $nr = shift; ### if name contain colon (:) then is need to add backslash (\)
        for (0 .. $#{$nr}) {
            $nr->[$_] =~ s/:/\\:/g if $nr->[$_] =~ m/:/g;
        }
    }
    else {
        $nr = \@{[ '' ]};
    }

    ### anonymous sub is making stats-filter for post request
    my $statsFilter = sub {
        my (%result);
        $result{step} = $perf_data_step;
        $result{start} = $perf_data_start;
        $result{end} = $perf_data_end;

        return \%result;
    };

    for (my $n = 0; $n < @{$nr}; $n++) {
        foreach my $cat (@{$reqMetrics}) { ## %
            foreach my $sub (keys %{$cat}) {
                foreach my $subs (@{$cat->{$sub}}) {
                    foreach (@{$listOfMetrics->{$sub}{$subs}}) {
                        ### metric hash from listOfMetrics

                        if ($_->{source} =~ m/^\w+(|\-\w+|\w+)*\-$/) {
                            push(@{$result[$n]{'stats_list'}}, \%{{ dataset => $_->{dataset}, source => "$_->{source}$nr->[$n]", type => $_->{type} }});
                        }
                        elsif ($_->{type} =~ m/\w+(|\-\w+|\w+)*\-$/) {
                            push(@{$result[$n]{'stats_list'}}, \%{{ dataset => $_->{dataset}, source => $_->{source}, type => "$_->{type}$nr->[$n]" }});
                        }
                        else {
                            push(@{$result[$n]{'stats_list'}}, \%{{ dataset => $_->{dataset}, source => $_->{source}, type => $_->{type} }});
                        }
                        my $device_name = $nr->[$n] ne '' ? $nr->[$n] : lc($subsystem_name);
                        push(@device_names, $device_name);
                        push(@order, $_->{name}) if $n == 0; ### each item has same metrisc
                    }
                }
            }
        }
        $result[$n]{'stats-filter'} = $statsFilter->();
    }

    for my $item (@result) {
        my $i = 0;
        for my $metric_ref (@{$item->{'stats_list'}}) {
            my $source = $metric_ref->{'source'};
            my $type = $metric_ref->{'type'};
            if (!grep {$_ eq $type} @{$supported_metrics{$source}}) {

                # $logger->error( 'non existent metrics: ' . $metric_ref->{source} . ':' . $metric_ref->{type} );
                splice(@{$item->{'stats_list'}}, $i, 1);
                splice(@order, $i, 1);
                push(@missing_metrics, $metric_ref->{type});
                $i--;
            }
            $i++;
        }
    }
    if (@missing_metrics) {
        $logger->debug("Metrics not supported by device for $subsystem_name: " . join(', ', @missing_metrics));
    }
    return (\@result, \@order, \@device_names, \@missing_metrics);

}

sub gen_architecture {
    my %arch = (
        "hw_type"    => 'truenas',
        "subsystem"  => "device",
        "hostcfg_id" => $cfg->{'hostcfg_id'},
        "item_id"    => $cfg->{'hostcfg_id'},
        "label"      => $cfg->{'hostalias'},
        "parents"    => [],
    );
    push(@{$data{'architecture'}}, \%arch);

    my @subsystem = ('system', 'device', 'port', 'cpu', 'memory', 'pool', 'drive', 'iscsi', 'cache',);

    for my $subsystem_name (@subsystem) {
        if ($subsystem_name ne 'device') {
            for my $uuid (keys(%{$data{'CONF'}{$subsystem_name}})) {
                my $item_ref = $data{'CONF'}{$subsystem_name}{$uuid};
                my %arch_item = (
                    "hw_type"    => 'truenas',
                    "subsystem"  => $subsystem_name,
                    "hostcfg_id" => $cfg->{'hostcfg_id'},
                    "item_id"    => $uuid,
                    "parents"    => [ $cfg->{'hostcfg_id'} ],
                );
                if (defined($item_ref->{'name'})) {
                    $arch_item{'label'} = $item_ref->{'name'};
                }
                elsif ($item_ref->{'hostName'}) {
                    $arch_item{'label'} = $item_ref->{'hostName'};
                }
                else {
                    $arch_item{'label'} = $subsystem_name;
                }
                if (defined($item_ref->{'lun_id'})) {
                    $arch_item{'wwn'} = $item_ref->{'lun_id'};
                }
                if ($subsystem_name eq 'drive') {
                    foreach my $pool_uuid (@{$item_ref->{'pools'}}) {
                        if (defined($pool_uuid)) {
                            push(@{$arch_item{'parents'}}, $pool_uuid);
                        }
                    }
                }
                push(@{$data{'architecture'}}, \%arch_item);
            }
        }
    }
}

sub clean_conf() {
    for my $subsystem_name (keys(%{$data{'CONF'}})) {
        for my $uuid (keys(%{$data{'CONF'}{$subsystem_name}})) {
            my %clean_item;
            my $item_ref = $data{'CONF'}{$subsystem_name}{$uuid};
            for my $key (keys(%{$item_ref})) {
                my $value = $item_ref->{$key};
                if (defined($value) and ref($value) eq 'ARRAY') {
                    if (@{$value} > 0) {
                        $clean_item{$key} = join(", ", map {defined($_) ? $_ : ''} @{$value});
                    }
                }
                else {
                    $clean_item{$key} = $value;
                }
            }
            $data{'configuration'}{$uuid} = \%clean_item;
        }
    }
}

sub clean_perf {
    delete($data{'PERF'}{'memory'});
    delete($data{'PERF'}{'cache'});
}

sub listOfMetricsVer250 {
    return {
        'cpu'       => { 'subsystem' => 'cpu', 'metrics' => { 'cpu' => 'cpu_system' } },
        'disk'      => { 'subsystem' => 'drive', 'metrics' => { 'reads' => 'read', 'writes' => 'write' } },
        'interface' => { 'subsystem' => 'port', 'metrics' => { 'received' => 'read', 'sent' => 'write' } },
        'memory'    => { 'subsystem' => 'memory', 'metrics' => { 'available' => 'memory_free' } },
        'arcsize'   => { 'subsystem' => 'cache', 'metrics' => { 'size' => 'cache_size' } },

        # Extended ARC/L2ARC metrics (available in TrueNAS SCALE >= v25.10 with netdata backend)
        'demandaccessespersecond'     => { 'subsystem' => 'cache', 'metrics' => { 'hits'   => 'cache_demand_accesses_hit', 'misses' => 'cache_demand_accesses_miss' } },
        'demanddataaccessespersecond' => { 'subsystem' => 'cache', 'metrics' => { 'hits'   => 'cache_demand_data_hit', 'misses' => 'cache_demand_data_miss' } },
        'demanddatahitpercentage'     => { 'subsystem' => 'cache', 'metrics' => { 'value'  => 'cache_demand_data_hit_pct' } },
        'demanddatamissespersecond'   => { 'subsystem' => 'cache', 'metrics' => { 'misses' => 'cache_demand_data_misses_per_sec' } },
        'l2archhitspersecond'         => { 'subsystem' => 'cache', 'metrics' => { 'value'  => 'cache_l2_hits_per_sec' } },
        'l2arcmissespersecond'        => { 'subsystem' => 'cache', 'metrics' => { 'value'  => 'cache_l2_misses_per_sec' } },
        'l2architpercentage'          => { 'subsystem' => 'cache', 'metrics' => { 'value'  => 'cache_l2_hit_ratio' } },
        'l2arcbytesreadpersecond'     => { 'subsystem' => 'cache', 'metrics' => { 'value'  => 'cache_l2_read' } },
        'l2arcbyteswrittenpersecond'  => { 'subsystem' => 'cache', 'metrics' => { 'value'  => 'cache_l2_write' } },
    };
}

sub listOfMetrics {

    return {
        SYSTEM => { names => [ qw(cpu_cores idle sys user nice interrupt load_short pool_io_r_w pool_data_rate pool_resp_t dsk_io_r_w dsk_data_rate dsk_resp_t dsk_busy dsk_queue ifc_data_rate ifc_packet_rate ifc_r_w_error iscsi_resp_t) ] },
        POOL   => { names => [ qw(pool_name pool_id read_io write_io io_r_w resp_t_r resp_t_w resp_t read write data_rate cap used free) ] },

        CPU    => {
            names            => [ qw(cpu_id cpu_idle cpu_systeem cpu_user cpu_nice cpu_interrupt cpu_util) ],
            'USAGE(perCPU)'  => [
                { name => 'cpu_idle', source => 'cpu-', type => 'cpu-idle', dataset => 'value' },
                { name => 'cpu_system', source => 'cpu-', type => 'cpu-system', dataset => 'value' },
                { name => 'cpu_user', source => 'cpu-', type => 'cpu-user', dataset => 'value' },
                { name => 'cpu_nice', source => 'cpu-', type => 'cpu-nice', dataset => 'value' },
                { name => 'cpu_interrupt', source => 'cpu-', type => 'cpu-interrupt', dataset => 'value' }
            ],
            'USAGE(average)' => [
                { name => 'idle', source => 'aggregation-cpu-average', type => 'cpu-idle', dataset => 'value' },
                { name => 'sys', source => 'aggregation-cpu-average', type => 'cpu-system', dataset => 'value' },
                { name => 'user', source => 'aggregation-cpu-average', type => 'cpu-user', dataset => 'value' },
                { name => 'nice', source => 'aggregation-cpu-average', type => 'cpu-nice', dataset => 'value' },
                { name => 'interrupt', source => 'aggregation-cpu-average', type => 'cpu-interrupt', dataset => 'value' }
            ]
        },
        LOAD   => { LOAD => [ { name => 'load_short', source => 'load', type => 'load', dataset => 'shortterm' } ] },
        ISCSI  => {
            names    => [ qw(read_io write_io io_r_w read write data_rate resp_t_r resp_t_w resp_t) ],
            DATA     => [
                { name => 'read', source => 'ctl-iscsi', type => 'disk_octets', dataset => 'read' },
                { name => 'write', source => 'ctl-iscsi', type => 'disk_octets', dataset => 'write' }
            ],
            DISKTIME => [
                { name => 'resp_t_r', source => 'ctl-iscsi', type => 'disk_time', dataset => 'read' },
                { name => 'resp_t_w', source => 'ctl-iscsi', type => 'disk_time', dataset => 'write' }
            ],
            IOPS     => [
                { name => 'read_io', source => 'ctl-iscsi', type => 'disk_ops', dataset => 'read' },
                { name => 'write_io', source => 'ctl-iscsi', type => 'disk_ops', dataset => 'write' }
            ]
        },
        MEMORY => {
            names => [ qw(wired active inact cache laundry free swap_used swap_free) ],
            SWAP  => [
                { name => 'swap_used', source => 'swap', type => 'swap-used', dataset => 'value' },
                { name => 'swap_free', source => 'swap', type => 'swap-free', dataset => 'value' }
            ],
            USAGE => [
                { name => 'memory_wired', source => 'memory', type => 'memory-wired', dataset => 'value' },
                { name => 'memory_active', source => 'memory', type => 'memory-active', dataset => 'value' },
                { name => 'memory_inactive', source => 'memory', type => 'memory-inactive', dataset => 'value' },
                { name => 'memory_cache', source => 'memory', type => 'memory-cache', dataset => 'value' },
                { name => 'memory_laundry', source => 'memory', type => 'memory-laundry', dataset => 'value' },
                { name => 'memory_free', source => 'memory', type => 'memory-free', dataset => 'value' }
            ]
        },
        DRIVE  => {
            names   => [ qw(disk_id read_io write_io io_r_w disk_busy resp_t_r resp_t_w resp_t read write data_rate disk_queue) ],
            DATA    => [
                { name => 'read', source => 'geom_stat', type => 'geom_bw-', dataset => 'read' },
                { name => 'write', source => 'geom_stat', type => 'geom_bw-', dataset => 'write' }
            ],
            BUSY    => [ { name => 'disk_busy', source => 'geom_stat', type => 'geom_busy_percent-', dataset => 'value' } ],
            LATENCY => [
                { name => 'resp_t_r', source => 'geom_stat', type => 'geom_latency-', dataset => 'read' },
                { name => 'resp_t_w', source => 'geom_stat', type => 'geom_latency-', dataset => 'write' }
            ],
            QUEUE   => [ { name => 'disk_queue', source => 'geom_stat', type => 'geom_queue-', dataset => 'length' } ],
            IOPS    => [
                { name => 'read_io', source => 'geom_stat', type => 'geom_ops_rwd-', dataset => 'read' },
                { name => 'write_io', source => 'geom_stat', type => 'geom_ops_rwd-', dataset => 'write' }
            ]
        },
        CACHE  => {
            names              => [ qw(cache_size cache_hit_ratio cache_hit cache_miss cache_prefetch_hit cache_prefetch_miss cache_l2_size cache_l2_hit_ratio cache_l2_write cache_l2_read cache_l2_data_rate) ],
            DATAACCESS         => [
                { name => 'cache_hit', source => 'zfs_arc', type => 'cache_result-demand_data-hit', dataset => 'value' },
                { name => 'cache_miss', source => 'zfs_arc', type => 'cache_result-demand_data-miss', dataset => 'value' }
            ],
            ARCHITRATIO        => [ { name => 'cache_hit_ratio', source => 'zfs_arc', type => 'cache_ratio-arc', dataset => 'value' } ],
            ARCSIZE            => [ { name => 'cache_size', source => 'zfs_arc', type => 'cache_size-arc', dataset => 'value' } ],
            ARCL2HITRATIO      => [ { name => 'cache_hit_ratio', source => 'zfs_arc', type => 'cache_ratio-L2', dataset => 'value' } ],
            PREFETCHDATAACCESS => [
                { name => 'cache_prefetch_hit', source => 'zfs_arc', type => 'cache_result-prefetch_data-hit', dataset => 'value' },
                { name => 'cache_prefetch_miss', source => 'zfs_arc', type => 'cache_result-prefetch_data-miss', dataset => 'value' }
            ],
            ARCL2THROUGHPUT    => [
                { name => 'cache_l2_write', source => 'zfs_arc', type => 'io_octets-L2', dataset => 'rx' },
                { name => 'cache_l2_read', source => 'zfs_arc', type => 'io_octets-L2', dataset => 'tx' }
            ],
            ARCL2SIZE          => [ { name => 'cache_l2_size', source => 'zfs_arc', type => 'cache_size-L2', dataset => 'value' } ]
        },
        PORT   => {
            names   => [ qw(interface_name write read data_rate write_packet read_packet packet_rate write_error read_error error_rate) ],
            DATA    => [
                { name => 'write', source => 'interface-', type => 'if_octets', dataset => 'rx' },
                { name => 'read', source => 'interface-', type => 'if_octets', dataset => 'tx' }
            ],
            ERRORS  => [
                { name => 'write_error', source => 'interface-', type => 'if_errors', dataset => 'rx' },
                { name => 'read_error', source => 'interface-', type => 'if_errors', dataset => 'tx' }
            ],
            PACKETS => [
                { name => 'write_packet', source => 'interface-', type => 'if_packets', dataset => 'rx' },
                { name => 'read_packet', source => 'interface-', type => 'if_packets', dataset => 'tx' }
            ]
        }
    };
}

1;
