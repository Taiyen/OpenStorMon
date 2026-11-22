package Nutanix;

use strict;
use warnings;

use HTTP::Request::Common;
use LWP;
use Data::Dumper;
use JSON;
use POSIX qw(strftime ceil);
use Date::Parse;
use Time::Local;
use Time::Piece;
use Xormon qw (VrDump);

sub new {
  my($self, $protocol, $ip, $port, $username, $password) = @_;
  
  my $o = {};
  $o->{protocol} = $protocol;
  $o->{ip} = $ip;
  $o->{port} = $port;
  $o->{username} = $username;
  $o->{password} = $password;
  bless $o;

  return $o;
}

sub getClusters {
  my ($self, $api, $page_max, $page) = @_;
  my ($data,$url);
  if ($api eq "v4") {
    # v4 API has max limit of 100, page is 0-based
    my $v4_limit = defined $page_max ? ($page_max > 100 ? 100 : $page_max) : 100;
    $page = $page // 1;
    my $v4_page = $page - 1;  # Convert from 1-based to 0-based
    $url = "clustermgmt/v4.0/config/clusters?\$limit=$v4_limit&\$page=$v4_page";
    return decode_json_eval($self->restCallv4($url));
  } elsif ($api eq "v3") {
    $data = "{\"kind\":\"cluster\"}";
    $url = "clusters/list";
    return decode_json_eval($self->restCallv3($url, $data));
  } elsif ($api eq "v2") {
    return decode_json_eval($self->restCallv2("clusters/"," ","GET"));
  } elsif ($api eq "v1") {
    return decode_json_eval($self->restCallv1("clusters/"," ","GET"));
  }
}

sub getClusterPerf {
  my ($self, $uuid, $metrics, $start, $end, $interval, $api) = @_;
  if ($api eq "v4") {
    # V4 returns all metrics, no $select needed (metric names are camelCase)
    my $start_v4 = gmtime($start)->datetime . 'Z';
    my $end_v4 = gmtime($end)->datetime . 'Z';
    return decode_json_eval($self->restCallv4("clustermgmt/v4.0/stats/clusters/$uuid?\$startTime=$start_v4&\$endTime=$end_v4&\$samplingInterval=$interval"));
  } elsif ($api eq "v2" || $api eq "v3") {
    return decode_json_eval($self->restCallv2("clusters/$uuid/stats/?metrics=$metrics&start_time_in_usecs=".$start."000000&end_time_in_usecs=".$end."000000&interval_in_secs=$interval"," ","GET"));
  } elsif ($api eq "v1") {
    return decode_json_eval($self->restCallv1("clusters/$uuid/stats/?metrics=$metrics&startTimeInUsecs=".$start."000000&endTimeInUsecs=".$end."000000&intervalInSecs=$interval"," ","GET"));
  }
}

sub getNodes {
  my ($self, $api, $page_max, $page) = @_;
  my ($data,$url);
  if ($api eq "v4") {
    # v4 API has max limit of 100, page is 0-based
    my $v4_limit = defined $page_max ? ($page_max > 100 ? 100 : $page_max) : 100;
    $page = $page // 1;
    my $v4_page = $page - 1;  # Convert from 1-based to 0-based
    $url = "clustermgmt/v4.0/config/hosts?\$limit=$v4_limit&\$page=$v4_page";
    return decode_json_eval($self->restCallv4($url));
  } elsif ($api eq "v3") {
    $data = "{\"kind\":\"host\"}";
    $url = "hosts/list";
    return decode_json_eval($self->restCallv3($url, $data));
  } elsif ($api eq "v2") {
    return decode_json_eval($self->restCallv2("hosts/"," ","GET"));
  } elsif ($api eq "v1") {
    return decode_json_eval($self->restCallv1("hosts/"," ","GET"));
  }
}

sub getNodePerf {
  my ($self, $uuid, $metrics, $start, $end, $interval, $api, $cluster_uuid) = @_;
  if ($api eq "v4") {
    # V4 returns all metrics, no $select needed
    my $start_v4 = gmtime($start)->datetime . 'Z';
    my $end_v4 = gmtime($end)->datetime . 'Z';
    return decode_json_eval($self->restCallv4("clustermgmt/v4.0/stats/clusters/$cluster_uuid/hosts/$uuid?\$startTime=$start_v4&\$endTime=$end_v4&\$samplingInterval=$interval"));
  } elsif ($api eq "v2" || $api eq "v3") {
    return decode_json_eval($self->restCallv2("hosts/$uuid/stats/?metrics=$metrics&start_time_in_usecs=".$start."000000&end_time_in_usecs=".$end."000000&interval_in_secs=$interval"," ","GET"));
  } elsif ($api eq "v1") {
    return decode_json_eval($self->restCallv1("hosts/$uuid/stats/?metrics=$metrics&startTimeInUsecs=".$start."000000&endTimeInUsecs=".$end."000000&intervalInSecs=$interval"," ","GET"));
  }
}

# Host network counters, for every host in one call. The v4 host stats resource
# has no network metrics at all, so all deployment types read them here. Not the
# .../hosts/<id>/stats/ time-series endpoint: that scales the counter by the
# number of 30s windows per bucket without saying how many, while this snapshot
# carries hypervisor_timespan_usecs.
sub getHostsNetworkCounters {
  my ($self) = @_;

  return decode_json_eval($self->restCallv2("hosts/", " ", "GET"));
}

# Host NICs (MAC, link state, speed, MTU). V4 only -- there is no legacy
# equivalent: /PrismGateway/.../hosts/<id>/host_nics exists but returns [] on AHV.
# One flat list per cluster; callers group by the nodeUuid on each NIC.
sub getHostNics {
  my ($self, $page_max, $page) = @_;

  # v4 API has max limit of 100, page is 0-based
  my $v4_limit = defined $page_max ? ($page_max > 100 ? 100 : $page_max) : 100;
  $page = $page // 1;
  my $v4_page = $page - 1;

  return decode_json_eval($self->restCallv4("clustermgmt/v4.0/config/host-nics?\$limit=$v4_limit&\$page=$v4_page"));
}

sub getVMs {
  my ( $self, $api, $page_max, $page ) = @_;
  my ( $data, $url );
  my $start = ($page - 1) * $page_max;

  #
  my $offset = 5;
  if  ($start > $offset) {
    $start = $start - 5;
    if ( $api ne "v1" ) {
      $page_max = $page_max + 5;
    }
  }

  if ( $api eq "v4" ) {
    # v4 API has max limit of 100, page is 0-based
    my $v4_limit = $page_max > 100 ? 100 : $page_max;
    my $v4_page = $page - 1;  # Convert from 1-based to 0-based
    $url = "vmm/v4.0/ahv/config/vms?\$limit=$v4_limit&\$page=$v4_page";
    return decode_json_eval( $self->restCallv4( $url ) );
  }
  elsif ( $api eq "v3" ) {
    $data = "{\"kind\":\"vm\", \"offset\": $start, \"length\": $page_max}";
    $url  = "vms/list";
    return decode_json_eval( $self->restCallv3( $url, $data ) );
  }
  elsif ( $api eq "v2" ) {
    return decode_json_eval( $self->restCallv2( "vms/?offset=" . $start . "&length=" . $page_max . "&projection=BASIC_INFO", " ", "GET" ) );
  }
  elsif ( $api eq "v1" ) {
    return decode_json_eval( $self->restCallv1( "vms/?count=" . $page_max . "&page=" . $page . "&projection=BASIC_INFO", " ", "GET" ) );
  }
}

sub getVMPerf {
  my ($self, $uuid, $metrics, $start, $end, $interval, $api) = @_;
  $api = $api // 'v1';  # Default to v1 for backward compatibility

  if ($api eq 'v4') {
    my $start_v4 = gmtime($start)->datetime . 'Z';
    my $end_v4 = gmtime($end)->datetime . 'Z';
    return decode_json_eval($self->restCallv4("vmm/v4.0/ahv/stats/vms/$uuid?\$startTime=$start_v4&\$endTime=$end_v4&\$select=*&\$statType=AVG&\$samplingInterval=$interval"));
  }

  return decode_json_eval($self->restCallv1("vms/$uuid/stats/?metrics=$metrics&startTimeInUsecs=".$start."000000&endTimeInUsecs=".$end."000000&intervalInSecs=$interval"," ","GET", 1));
}

# Create v4 VM perf request for async processing
sub getVMPerfRequestV4 {
  my ($self, $uuid, $start, $end, $interval) = @_;
  my $start_v4 = gmtime($start)->datetime . 'Z';
  my $end_v4 = gmtime($end)->datetime . 'Z';
  return $self->createPerfRequest("GET", $self->restUrlv4("vmm/v4.0/ahv/stats/vms/$uuid?\$startTime=$start_v4&\$endTime=$end_v4&\$select=*&\$statType=AVG&\$samplingInterval=$interval"), $uuid);
}

sub getVMPerfRequest {
  my ($self, $uuid, $metrics, $start, $end, $interval) = @_;
  return $self->createPerfRequest("GET", $self->restUrlv1("vms/$uuid/stats/?metrics=$metrics&startTimeInUsecs=".$start."000000&endTimeInUsecs=".$end."000000&intervalInSecs=$interval"), $uuid);
}

# Get VM disks (v4 only - vdisks as sub-resource of VM)
sub getVMDisks {
  my ($self, $vm_uuid) = @_;
  return decode_json_eval($self->restCallv4("vmm/v4.0/ahv/config/vms/$vm_uuid/disks"));
}

# Get VM CD-ROMs (v4 only - cd-roms as sub-resource of VM)
sub getVMCdRoms {
  my ($self, $vm_uuid) = @_;
  return decode_json_eval($self->restCallv4("vmm/v4.0/ahv/config/vms/$vm_uuid/cd-roms"));
}

# Get VM disk stats (v4 only)
sub getVMDiskPerf {
  my ($self, $vm_uuid, $disk_uuid, $start, $end, $interval) = @_;
  my $start_v4 = gmtime($start)->datetime . 'Z';
  my $end_v4 = gmtime($end)->datetime . 'Z';
  return decode_json_eval($self->restCallv4("vmm/v4.0/ahv/stats/vms/$vm_uuid/disks/$disk_uuid?\$startTime=$start_v4&\$endTime=$end_v4&\$select=*&\$statType=AVG&\$samplingInterval=$interval"));
}

# Async variant of getVMDiskPerf: builds the request so it can be run through
# HTTP::Async (bounded concurrency) instead of one serial blocking call per disk.
# The disk_uuid is carried in the 'uuid' header so the response can be mapped back.
sub getVMDiskPerfRequest {
  my ($self, $vm_uuid, $disk_uuid, $start, $end, $interval) = @_;
  my $start_v4 = gmtime($start)->datetime . 'Z';
  my $end_v4 = gmtime($end)->datetime . 'Z';
  return $self->createPerfRequest("GET", $self->restUrlv4("vmm/v4.0/ahv/stats/vms/$vm_uuid/disks/$disk_uuid?\$startTime=$start_v4&\$endTime=$end_v4&\$select=*&\$statType=AVG&\$samplingInterval=$interval"), $disk_uuid);
}

sub getDisks {
  my ($self, $api, $page_max, $page) = @_;
  if ($api eq "v4") {
    # v4 API has max limit of 100, page is 0-based
    my $v4_limit = $page_max > 100 ? 100 : $page_max;
    my $v4_page = $page - 1;  # Convert from 1-based to 0-based
    return decode_json_eval($self->restCallv4("clustermgmt/v4.0/config/disks?\$limit=$v4_limit&\$page=$v4_page"));
  } elsif ($api eq "v2" || $api eq "v3") {
    return decode_json_eval($self->restCallv2("disks/?count=".$page_max."&page=".$page.""," ","GET"));
  } elsif ($api eq "v1") {
    return decode_json_eval($self->restCallv1("disks/?count=".$page_max."&page=".$page.""," ","GET"));
  }
}

sub getDiskPerf {
  my ($self, $uuid, $metrics, $start, $end, $interval, $api) = @_;
  if ($api eq "v4") {
    # V4 returns all metrics, no $select needed
    my $start_v4 = gmtime($start)->datetime . 'Z';
    my $end_v4 = gmtime($end)->datetime . 'Z';
    return decode_json_eval($self->restCallv4("clustermgmt/v4.0/stats/disks/$uuid?\$startTime=$start_v4&\$endTime=$end_v4&\$samplingInterval=$interval"));
  } elsif ($api eq "v2" || $api eq "v3") {
    return decode_json_eval($self->restCallv2("disks/$uuid/stats/?metrics=$metrics&start_time_in_usecs=".$start."000000&end_time_in_usecs=".$end."000000&interval_in_secs=$interval"," ","GET"));
  } elsif ($api eq "v1") {
    return decode_json_eval($self->restCallv1("disks/$uuid/stats/?metrics=$metrics&startTimeInUsecs=".$start."000000&endTimeInUsecs=".$end."000000&intervalInSecs=$interval"," ","GET"));
  }
}

sub getStorageContainers {
  my ($self, $api, $page_max, $page) = @_;
  my ($data,$url);
  if ($api eq "v4") {
    # v4 API has max limit of 100, page is 0-based
    my $v4_limit = defined $page_max ? ($page_max > 100 ? 100 : $page_max) : 100;
    $page = $page // 1;
    my $v4_page = $page - 1;  # Convert from 1-based to 0-based
    return decode_json_eval($self->restCallv4("clustermgmt/v4.0/config/storage-containers?\$limit=$v4_limit&\$page=$v4_page"));
  } elsif ($api eq "v1") {
    return decode_json_eval($self->restCallv1("containers/?projection=BASIC_INFO"," ","GET"));
  } elsif ($api eq "v2" || $api eq "v3") {
    return decode_json_eval($self->restCallv2("storage_containers/?projection=BASIC_INFO"," ","GET"));
  }
}

sub getStorageContainerPerf {
  my ($self, $uuid, $metrics, $start, $end, $interval, $api) = @_;
  if ($api eq "v4") {
    # V4 returns all metrics, no $select needed
    my $start_v4 = gmtime($start)->datetime . 'Z';
    my $end_v4 = gmtime($end)->datetime . 'Z';
    return decode_json_eval($self->restCallv4("clustermgmt/v4.0/stats/storage-containers/$uuid?\$startTime=$start_v4&\$endTime=$end_v4&\$samplingInterval=$interval"));
  } elsif ($api eq "v1") {
    return decode_json_eval($self->restCallv1("containers/$uuid/stats/?metrics=$metrics&startTimeInUsecs=".$start."000000&endTimeInUsecs=".$end."000000&intervalInSecs=$interval"," ","GET"));
  } elsif ($api eq "v2" || $api eq "v3") {
    return decode_json_eval($self->restCallv2("storage_containers/$uuid/stats/?metrics=$metrics&start_time_in_usecs=".$start."000000&end_time_in_usecs=".$end."000000&interval_in_secs=$interval"," ","GET"));
  }
}

sub getStoragePools {
  my ($self, $api) = @_;
  my ($data,$url);
  # Storage pools API v4 doesn't exist, always use v1
  return decode_json_eval($self->restCallv1("storage_pools/"," ","GET"));
}

sub getStoragePoolPerf {
  my ($self, $uuid, $metrics, $start, $end, $interval, $api) = @_;
  # Storage pools stats API v4 doesn't exist, always use v1
  return decode_json_eval($self->restCallv1("storage_pools/$uuid/stats/?metrics=$metrics&startTimeInUsecs=".$start."000000&endTimeInUsecs=".$end."000000&intervalInSecs=$interval"," ","GET"));
}

# Volume Groups - v4 only
sub getVolumeGroups {
  my ($self, $api, $page_max, $page) = @_;
  if ($api eq "v4") {
    # v4 API has max limit of 100, page is 0-based
    my $v4_limit = $page_max > 100 ? 100 : $page_max;
    my $v4_page = $page - 1;  # Convert from 1-based to 0-based
    return decode_json_eval($self->restCallv4("volumes/v4.0/config/volume-groups?\$limit=$v4_limit&\$page=$v4_page"));
  }
  # No volume groups endpoint for older APIs
  return {};
}

sub getVolumeGroupPerf {
  my ($self, $uuid, $start, $end, $interval, $api) = @_;
  if ($api eq "v4") {
    # V4 returns all metrics, no $select needed
    my $start_v4 = gmtime($start)->datetime . 'Z';
    my $end_v4 = gmtime($end)->datetime . 'Z';
    return decode_json_eval($self->restCallv4("volumes/v4.0/stats/volume-groups/$uuid?\$startTime=$start_v4&\$endTime=$end_v4&\$samplingInterval=$interval"));
  }
  # No volume group stats for older APIs
  return {};
}

sub getVolumeGroupDisks {
  my ($self, $uuid) = @_;
  return decode_json_eval($self->restCallv4("volumes/v4.0/config/volume-groups/$uuid/disks?\$limit=100"));
}

sub getVdisks {
  my ($self, $api, $page_max, $page) = @_;
  # Vdisks API v4 doesn't exist, use v2 as fallback
  if ($api eq "v4" || $api eq "v2" || $api eq "v3") {
    return decode_json_eval($self->restCallv2("virtual_disks/?count=".$page_max."&page=".$page."&?projection=BASIC_INFO"," ","GET"));
  } elsif ($api eq "v1") {
    return decode_json_eval($self->restCallv1("virtual_disks/?count=".$page_max."&page=".$page."&?projection=BASIC_INFO"," ","GET"));
  }
}

sub getVdiskPerf {
  my ($self, $uuid, $metrics, $start, $end, $interval, $api) = @_;
  # Vdisks stats API v4 doesn't exist, use v2 as fallback
  if ($api eq "v4" || $api eq "v2" || $api eq "v3") {
    return decode_json_eval($self->restCallv2("virtual_disks/$uuid/stats/?metrics=$metrics&start_time_in_usecs=".$start."000000&end_time_in_usecs=".$end."000000&interval_in_secs=$interval"," ","GET"));
  } elsif ($api eq "v1") {
    return decode_json_eval($self->restCallv1("virtual_disks/$uuid/stats/?metrics=$metrics&startTimeInUsecs=".$start."000000&endTimeInUsecs=".$end."000000&intervalInSecs=$interval"," ","GET"));
  }
}

sub getVdiskPerfRequest {
  my ($self, $uuid, $metrics, $start, $end, $interval, $api) = @_;
  # Vdisks stats API v4 doesn't exist, use v2 as fallback
  if ($api eq "v4" || $api eq "v2" || $api eq "v3") {
    return $self->createPerfRequest("GET", $self->restUrlv2("virtual_disks/$uuid/stats/?metrics=$metrics&start_time_in_usecs=".$start."000000&end_time_in_usecs=".$end."000000&interval_in_secs=$interval"), $uuid);
  } elsif ($api eq "v1") {
    return $self->createPerfRequest("GET", $self->restUrlv1("virtual_disks/$uuid/stats/?metrics=$metrics&startTimeInUsecs=".$start."000000&endTimeInUsecs=".$end."000000&intervalInSecs=$interval"), $uuid);
  }
}

sub getRecoveryPoints {
  my ($self, $api, $page_max, $offset) = @_;
  $offset //= 0;
  if ($api eq "v4") {
    my $v4_page = int($offset / 100);
    return decode_json_eval($self->restCallv4("dataprotection/v4.0/config/recovery-points?\$limit=100&\$page=$v4_page"));
  }
  elsif ($api eq "v3") {
    my $data = "{\"kind\":\"vm_recovery_point\", \"offset\": $offset, \"length\": $page_max}";
    return decode_json_eval($self->restCallv3("vm_recovery_points/list", $data));
  }
  return {};
}

sub getRecoveryPointDetailV4 {
  my ($self, $uuid) = @_;
  return decode_json_eval($self->restCallv4("dataprotection/v4.0/config/recovery-points/$uuid"));
}

sub getEvents {
  my ($self, $start, $api) = @_;
  if (defined $api && $api eq "v1") {
    return ();
  }
  if (defined $api && $api eq "v4") {
    my @all_data = ();
    my $page = 0;
    while (1) {
      my $result = decode_json_eval($self->restCallv4("monitoring/v4.0/serviceability/events?\$limit=100&\$page=$page"));
      if (!defined $result || !defined $result->{data} || ref($result->{data}) ne 'ARRAY' || scalar(@{$result->{data}}) == 0) {
        last;
      }
      push(@all_data, @{$result->{data}});
      my $total = $result->{metadata}{totalAvailableResults} // 0;
      if (scalar(@all_data) >= $total) {
        last;
      }
      $page++;
    }
    if (scalar(@all_data) > 0) {
      return { data => \@all_data };
    }
    # Fallback to v2
    &log("Events v4 endpoint failed or empty, falling back to v2");
  }
  return decode_json_eval($self->restCallv2("events/?start_time_in_usecs=".$start."000000"," ","GET"));
}

sub getAlerts {
  my ($self, $start, $api) = @_;
  if (defined $api && $api eq "v1") {
    return ();
  }
  if (defined $api && $api eq "v4") {
    # Fetch all alerts (no time filter) with pagination
    my @all_data = ();
    my $page = 0;
    while (1) {
      my $result = decode_json_eval($self->restCallv4("monitoring/v4.0/serviceability/alerts?\$limit=100&\$page=$page"));
      if (!defined $result || !defined $result->{data} || ref($result->{data}) ne 'ARRAY' || scalar(@{$result->{data}}) == 0) {
        last;
      }
      push(@all_data, @{$result->{data}});
      my $total = $result->{metadata}{totalAvailableResults} // 0;
      if (scalar(@all_data) >= $total) {
        last;
      }
      $page++;
    }
    if (scalar(@all_data) > 0) {
      return { data => \@all_data };
    }
    # Fallback to v2
    &log("Alerts v4 endpoint failed or empty, falling back to v2");
  }
  return decode_json_eval($self->restCallv2("alerts/?start_time_in_usecs=".$start."000000"," ","GET"));
}

sub getItemHealth {
  my ($self, $item) = @_;
  return decode_json_eval($self->restCallv1("$item?projection=health"," ","GET"));
}

sub getHealthCheck {
  my ($self, $item) = @_;
  $item = $item // '';
  return decode_json_eval($self->restCallv2("health_checks/$item"," ","GET"));
}

sub getHealthSummary {
  my ($self) = @_;
  return decode_json_eval($self->restCallv1("ncc/run_summary/"," ","GET"));
}

#v3 for Prism Central
sub restCallv3() {
  my ($self, $url, $data) = @_;

  my $ua = LWP::UserAgent->new(
    timeout => 60,
    ssl_opts => { SSL_cipher_list => 'DEFAULT:!DH', verify_hostname => 0, SSL_verify_mode => 0 },
  );

  my $header = ['Content-Type' => 'application/json; charset=UTF-8'];
  my $request = HTTP::Request->new('POST', $self->{protocol}."://".$self->{ip}.":".$self->{port}."/api/nutanix/v3/$url", $header, $data);

  $request->authorization_basic($self->{username}, $self->{password});
  my $response = $ua->request($request);

  if ($response->is_success) {
    return $response->content;
  }
  else {
    error("ERROR: [/api/nutanix/v3/$url] Can't handle request : ".Dumper($response->content));
    return ();
  }
}

sub restUrlv3() {
  my ($self, $url) = @_;

  return $self->{protocol}."://".$self->{ip}.":".$self->{port}."/api/nutanix/v3/$url";
}

#v4 for Prism Central
sub restCallv4() {
  my ($self, $url) = @_;

  my $ua = LWP::UserAgent->new(
    timeout => 60,
    ssl_opts => { SSL_cipher_list => 'DEFAULT:!DH', verify_hostname => 0, SSL_verify_mode => 0 },
  );

  my $header = ['Content-Type' => 'application/json; charset=UTF-8'];
  my $request = HTTP::Request->new('GET', $self->{protocol}."://".$self->{ip}.":".$self->{port}."/api/$url", $header);
  $request->authorization_basic($self->{username}, $self->{password});

  my $max_retries = 3;
  my $retry_delay = 2;  # Initial delay in seconds

  for my $attempt (1 .. $max_retries) {
    my $response = $ua->request($request);

    if ($response->is_success) {
      return $response->content;
    }

    # Check for rate limit error (HTTP 429 or Nutanix PLAT-10003)
    my $content = $response->content // '';
    my $is_rate_limit = ($response->code == 429) || ($content =~ /RATE_LIMIT_EXCEEDED|PLAT-10003/);

    if ($is_rate_limit && $attempt < $max_retries) {
      my $sleep_time = $retry_delay * (2 ** ($attempt - 1));  # Exponential backoff: 2, 4, 8 seconds
      &log("Rate limit hit for /api/$url, retrying in ${sleep_time}s (attempt $attempt/$max_retries)");
      sleep($sleep_time);
      next;
    }

    # Not a rate limit or max retries exceeded
    error("ERROR: [/api/$url] Can't handle request : ".Dumper($content));
    return ();
  }

  return ();
}

sub restUrlv4() {
  my ($self, $url) = @_;

  return $self->{protocol}."://".$self->{ip}.":".$self->{port}."/api/$url";
}

#v2 for Prism Element
sub restCallv2 {
  my ($self, $url, $data, $method) = @_;

  my $ua = LWP::UserAgent->new(
    timeout => 60,
    ssl_opts => { SSL_cipher_list => 'DEFAULT:!DH', verify_hostname => 0, SSL_verify_mode => 0 },
  );

  my $header = ['Content-Type' => 'application/json; charset=UTF-8'];
  my $request = HTTP::Request->new($method, $self->{protocol}."://".$self->{ip}.":".$self->{port}."/PrismGateway/services/rest/v2.0/$url", $header, $data);

  $request->authorization_basic($self->{username}, $self->{password});
  my $response = $ua->request($request);

  if ($response->is_success) {
    return $response->content;
  }
  else {
    error("ERROR: [/PrismGateway/services/rest/v2.0/$url] Can't handle request : ".Dumper($response->content));
    return ();
  }
}

sub restUrlv2() {
  my ($self, $url) = @_;

  return $self->{protocol}."://".$self->{ip}.":".$self->{port}."/PrismGateway/services/rest/v2.0/$url";
}

#v1 for Prism Element
sub restCallv1 {
  my ($self, $url, $data, $method, $test) = @_;

  my $ua = LWP::UserAgent->new(
    timeout => 60,
    ssl_opts => { SSL_cipher_list => 'DEFAULT:!DH', verify_hostname => 0, SSL_verify_mode => 0 },
  );

  my $header = ['Content-Type' => 'application/json; charset=UTF-8'];
  my $request = HTTP::Request->new($method, $self->{protocol}."://".$self->{ip}.":".$self->{port}."/PrismGateway/services/rest/v1/$url", $header, $data);

  $request->authorization_basic($self->{username}, $self->{password});

  if (defined $test) {
    #print Dumper($request);
  }

  my $response = $ua->request($request);

  if (defined $test) {
    #print Dumper($response);
  }

  if ($response->is_success) {
    return $response->content;
  }
  else {
    error("ERROR: [/PrismGateway/services/rest/v1/$url] Can't handle request : ".Dumper($response->content));
    return ();
  }
}

sub restUrlv1() {
  my ($self, $url) = @_;

  return $self->{protocol}."://".$self->{ip}.":".$self->{port}."/PrismGateway/services/rest/v1/$url";
}

sub authTest {
  my ($self, $api) = @_;

  my $ua = LWP::UserAgent->new(
    timeout => 60,
    ssl_opts => { SSL_cipher_list => 'DEFAULT:!DH', verify_hostname => 0, SSL_verify_mode => 0 },
  );

  my $header = ['Content-Type' => 'application/json; charset=UTF-8'];
  my $request;

  if (defined $api && $api eq "v4") {
    $request = HTTP::Request->new("GET", $self->{protocol}."://".$self->{ip}.":".$self->{port}."/api/clustermgmt/v4.0/config/clusters?\$limit=1", $header);
  } elsif (defined $api && $api eq "v3") {
    my $data = '{"kind":"cluster"}';
    $request = HTTP::Request->new("POST", $self->{protocol}."://".$self->{ip}.":".$self->{port}."/api/nutanix/v3/clusters/list", $header, $data);
  } elsif (defined $api && $api eq "v1") {
    $request = HTTP::Request->new("GET", $self->{protocol}."://".$self->{ip}.":".$self->{port}."/PrismGateway/services/rest/v1/clusters/", $header);
  } else {
    $request = HTTP::Request->new("GET", $self->{protocol}."://".$self->{ip}.":".$self->{port}."/PrismGateway/services/rest/v2.0/clusters/?projection=BASIC_INFO", $header);
  }

  $request->authorization_basic($self->{username}, $self->{password});
  my $response = $ua->request($request);

  if ( $response->is_success ) {
    delete $self->{auth_failure};
    return 1;
  }

  # Keep why it failed. Every non-2xx used to surface as "Wrong credentials",
  # which sends people to reset a password over a 403, a 503 or a timeout.
  my $body = $response->content // '';
  $body =~ s/\s+/ /g;
  $body = substr($body, 0, 300) . '...' if length($body) > 300;

  $self->{auth_failure} = {
    url         => $request->uri->as_string,
    code        => $response->code,
    status_line => $response->status_line,
    body        => $body,
  };

  return 0;
}

# Human-readable reason for the last failed authTest, for the connection test.
sub authFailureText {
  my ($self) = @_;

  my $failure = $self->{auth_failure};
  return "Authentication failed." if !defined $failure;

  my $code = $failure->{code} // 0;
  my $reason;
  if ($code == 401) {
    $reason = "Wrong credentials.";
  } elsif ($code == 403) {
    $reason = "The credentials are valid but the account is not authorized for this API. "
            . "Check the user's role on the device.";
  } else {
    $reason = "The device did not answer the authentication request. "
            . "This is not necessarily a credentials problem.";
  }

  my $text = "$reason\n" . $failure->{status_line} . " -- " . $failure->{url};
  $text .= "\n" . $failure->{body} if length($failure->{body});

  return $text;
}

sub createPerfRequest {
  my ($self, $method, $url, $id) = @_;

  my $header = ['Content-Type' => 'application/json; charset=UTF-8'];
  my $request = HTTP::Request->new($method, $url, $header);
  if (defined $id) {
    $request->header( 'uuid' => $id );
  }
  $request->authorization_basic($self->{username}, $self->{password});
  return $request;
}

sub decode_json_eval {
  my ($json, $title) = @_;
  my $hash = ();

  # Handle undefined or empty JSON
  if (!defined $json || length($json) == 0) {
    my $errTitle = defined $title ? "$title [Error]" : "[Error]";
    error("$errTitle [Decode JSON] Empty or undefined body");
    return ();
  }

  eval {
    $hash = decode_json($json);
  };
  if ($@) {
    my $error = $@;
    my $errTitle = defined $title ? "$title [Error]" : "[Error]";
    error("$errTitle [Decode JSON] Raw body: $json");
    return ();
  } else {
    return $hash;
  }
}

sub log {
  my $text     = shift;
  my $act_time = localtime();
  chomp($text);

  print "[$act_time]: $text \n";
  return 1;
} ## end sub error

sub error {
  my $text     = shift;
  my $act_time = localtime();
  chomp($text);

  print STDERR "$act_time: $text : $!\n";
  return 1;
} ## end sub error

sub error_die {
  my $message  = shift;
  my $act_time = localtime();
  print STDERR "$act_time: $message : $!\n";
  exit(1);
} ## end sub error_die

1;
