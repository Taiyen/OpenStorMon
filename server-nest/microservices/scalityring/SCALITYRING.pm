package SCALITYRING;

use strict;
use warnings;

use FindBin;
use lib "$FindBin::Bin/"; # use lib in this folder
use lib "../../../perl-modules";
use Data::Dumper;
use Xormon;
#use Date::parse;
use JSON qw(encode_json decode_json);
use Test;
use XormonLogger;


my %data;
my %cfg_in;
my $xormon;
my $cfg;
my $hash;
my $logger;
# my $ms_status;

# my $service_data_in  = {};
# my $service_data_out = {};
my %ip_to_id; # to map server labels to IDs
my $connection_test = 0;
my @rows;
my $end;

sub collect {
  $xormon = shift;
  $cfg    = shift;
  # $ms_status = "successful";

  # print Dumper $cfg;
  unless ( exists $cfg->{'hostcfg_id'} )    { Xormon::error("Cannot continue, 'hostcfg_id' is not configured!")     && return "error"; }
  unless ( exists $cfg->{'hostalias'} )     { Xormon::error("Cannot continue, 'hostalias' is not configured!")      && return "error"; }
  $logger = XormonLogger->new( 'scalityring', $cfg->{hostcfg_id}, $cfg->{hostalias} );
  unless ( exists $cfg->{'apiUsername'} )   { $logger->error("Cannot continue, 'apiUsername' is not configured!")   && return "error"; }
  unless ( exists $cfg->{'apiPassword'} )   { $logger->error("Cannot continue, 'apiPassword' is not configured!")   && return "error"; }
  unless ( exists $cfg->{'apiHost'} )       { $logger->error("Cannot continue, 'apiHost' is not configured!")       && return "error"; }
  my $status = "";
  $end = time();

  ## API VERSION
  my $api_version = get_api_version();
  unless ($api_version) {
    $logger->error("Failed to determine API version");
    return "error";
  }
  $cfg->{'apiVersion'} = $api_version;

  ## GET TOKEN
  my $token = get_api_token();
  unless ($token) {
    $xormon->isConnected(0, "Unsuccessful login! Failed to get API token!");
    $xormon->hasData(-1);
    $logger->error("Failed to get API token");
    return "error";
  }
  $xormon->isConnected(1);
  $cfg->{'apiToken'} = $token;

  get_rings();
  get_zones();
  get_servers();
  get_nodes();
  get_volumes();
  get_connectors();
  get_disks();
  get_totals();

  send_conf();
  health_status();

  if ( exists $data{'perf'} ) {
    my $idx = 0;
    foreach my $timestamp ( sort { $a <=> $b } keys( %{ $data{'perf'} } ) ) {
      if ( ! Xormon::isdigit($timestamp) ) { next; }
      $idx++;
      if ( $idx == 1 ) { next; }
      my $perf_out = prepare_perf($timestamp);
      # print Dumper $perf_out;
      my $rc       = $xormon->saveJSON2($perf_out);
      $logger->info("save perf: $rc : ".localtime($timestamp)." : $timestamp");

      if ( $rc eq "201" ) {
        $status = "successful";
      }
      elsif ( $rc eq "401" ) {
        $status = "unauthorized";
        last;
      }
      else {
        $status = "error";
        last;
      }
    }
  }

  # ## SAVE TO DB
  # #print Dumper $service_data_out;
  # $xormon->saveData(\%{ $service_data_out });

  # print Dumper \%data{'perf'};
  # print Dumper \%data{'conf'};
  # print Dumper \%data;
  return "successful";
}

sub prepare_perf {
  my $timestamp = shift;
  my %data_out;

  ########
  # RING #
  ########
  if ( exists $data{'perf'}{$timestamp}{ring} && $data{'perf'}{$timestamp}{ring} ne "" ) {
    foreach my $ring ( keys( %{ $data{'perf'}{$timestamp}{ring} } ) ) {
      if (exists $data{'conf'}{'RING'}{$ring} && $data{'conf'}{'RING'}{$ring} ne "" ) {
        my $hash_key = lc( Xormon::create_hash_key($cfg->{'hostcfg_id'}."ring".$ring) );
        foreach my $metric ( keys( %{ $data{'perf'}{$timestamp}{ring}{$ring} } ) ) {
          if ( Xormon::isdigit($data{'perf'}{$timestamp}{ring}{$ring}{$metric}) ) {
            if ($metric =~ /resp_t/) {
              $data_out{scalityring}{pool}{$hash_key}{$timestamp}{$metric} = Xormon::formatNumberByType("float4", $data{'perf'}{$timestamp}{ring}{$ring}{$metric} * 1000); # convert to ms
            }
            elsif ($metric eq "capacity_total" || $metric eq "capacity_free" || $metric eq "capacity_used" || $metric eq "capacity_stored") {
              $data_out{scalityring}{pool}{$hash_key}{$timestamp}{$metric} = Xormon::returnBytes ($data{'perf'}{$timestamp}{ring}{$ring}{$metric}, "MB");
              if ( Xormon::isdigit( $data_out{scalityring}{device}{$cfg->{hostcfg_id}}{$timestamp}{$metric} ) ) {
                $data_out{scalityring}{device}{$cfg->{hostcfg_id}}{$timestamp}{$metric} += Xormon::returnBytes ($data{'perf'}{$timestamp}{ring}{$ring}{$metric}, "MB");
              }
              else {
                $data_out{scalityring}{device}{$cfg->{hostcfg_id}}{$timestamp}{$metric} = Xormon::returnBytes ($data{'perf'}{$timestamp}{ring}{$ring}{$metric}, "MB");
              }
            } else {
              $data_out{scalityring}{pool}{$hash_key}{$timestamp}{$metric} = $data{'perf'}{$timestamp}{ring}{$ring}{$metric};
            }
          }
        }
        # CALCULATE OTHER METRICS
        if ( Xormon::isdigit($data{'perf'}{$timestamp}{ring}{$ring}{capacity_total}) && Xormon::isdigit($data{'perf'}{$timestamp}{ring}{$ring}{capacity_used}) && ($data{'perf'}{$timestamp}{ring}{$ring}{capacity_total} != 0) ){
          $data_out{scalityring}{pool}{$hash_key}{$timestamp}{capacity_used_percent} = Xormon::formatNumberByType("float4", $data{'perf'}{$timestamp}{ring}{$ring}{capacity_used} / ($data{'perf'}{$timestamp}{ring}{$ring}{capacity_total} / 100) );
        } # capacity percent
        my $hashdata = $data_out{scalityring}{pool}{$hash_key}{$timestamp};
        if ( defined $hashdata->{get_ops_rate} || defined $hashdata->{put_ops_rate} || defined $hashdata->{delete_ops_rate} ) { # total ops rate
          $hashdata->{ops_rate} = 0;
          $hashdata->{ops_rate} += $hashdata->{get_ops_rate} if defined $hashdata->{get_ops_rate};
          $hashdata->{ops_rate} += $hashdata->{put_ops_rate} if defined $hashdata->{put_ops_rate};
          $hashdata->{ops_rate} += $hashdata->{delete_ops_rate} if defined $hashdata->{delete_ops_rate};
        }
        if ( defined $hashdata->{get_data_rate} || defined $hashdata->{put_data_rate} ) { # total data rate
          $hashdata->{data_rate} = 0;
          $hashdata->{data_rate} += $hashdata->{get_data_rate} if defined $hashdata->{get_data_rate};
          $hashdata->{data_rate} += $hashdata->{put_data_rate} if defined $hashdata->{put_data_rate};
        }
        # LATENCY
        my @latency_metrics = (
          { latency => 'get_resp_t', ops => 'get_ops_rate' },
          { latency => 'put_resp_t', ops => 'put_ops_rate' },
          { latency => 'delete_resp_t', ops => 'delete_ops_rate' },
        );

        my @weighted_data;
        foreach my $lat (@latency_metrics) {
          next unless ref $hashdata eq 'HASH';
          my $lat_val = $hashdata->{ $lat->{latency} };
          my $ops_val = $hashdata->{ $lat->{ops} };
          if (defined $lat_val && defined $ops_val && Xormon::isdigit($lat_val) && Xormon::isdigit($ops_val)) {
            push @weighted_data, { value => $lat_val, count => $ops_val };
          }
        }
        my $avg = Xormon::calculate_weighted_avg(\@weighted_data);
        if (defined $avg) {
          $data_out{scalityring}{pool}{$hash_key}{$timestamp}{resp_t} = $avg;
        }
      }
    }
  }

  ### DEVICE PERFORMANCE DATA
  if (exists $data{'perf'}{$timestamp}{device} && ref $data{'perf'}{$timestamp}{device}{$cfg->{'hostcfg_id'}} eq 'HASH') {
    foreach my $metric (keys %{$data{'perf'}{$timestamp}{device}{$cfg->{'hostcfg_id'}}}) {
      if (Xormon::isdigit($data{'perf'}{$timestamp}{device}{$cfg->{'hostcfg_id'}}{$metric})) {
        $data_out{scalityring}{device}{$cfg->{'hostcfg_id'}}{$timestamp}{$metric} = Xormon::formatNumberByType("float4", $data{'perf'}{$timestamp}{device}{$cfg->{'hostcfg_id'}}{$metric});
      }
    }
  }
  my $hashdata = $data_out{scalityring}{device}{$cfg->{hostcfg_id}}{$timestamp};
  # S3 TOTAL
  if (defined $hashdata->{s3_rx} || defined $hashdata->{s3_tx}) {
    $hashdata->{s3_total} = 0;
    $hashdata->{s3_total} += $hashdata->{s3_rx} if defined $hashdata->{s3_rx};
    $hashdata->{s3_total} += $hashdata->{s3_tx} if defined $hashdata->{s3_tx};
  }
  # SOFS DATA RATE
  if (defined $hashdata->{sofs_read} || defined $hashdata->{sofs_write}) {
    $hashdata->{sofs_data_rate} = 0;
    $hashdata->{sofs_data_rate} += $hashdata->{sofs_read} if defined $hashdata->{sofs_read};
    $hashdata->{sofs_data_rate} += $hashdata->{sofs_write} if defined $hashdata->{sofs_write};
  }
  # used percent
  if ( Xormon::isdigit($hashdata->{capacity_total}) && Xormon::isdigit($hashdata->{capacity_used}) && ($hashdata->{capacity_total} != 0) ){
    $hashdata->{capacity_used_percent} = Xormon::formatNumberByType("float4", $hashdata->{capacity_used} / ($hashdata->{capacity_total} / 100) );
  } # capacity percent

  ##########
  # SERVER #
  ##########
  if ( exists $data{'perf'}{$timestamp}{server} && $data{'perf'}{$timestamp}{server} ne "" ) {
    foreach my $id ( keys( %{ $data{'perf'}{$timestamp}{server} } ) ) {
      if (exists $data{'conf'}{'SERVER'}{$id} && $data{'conf'}{'SERVER'}{$id} ne "" ) {
        my $hash_key = lc( Xormon::create_hash_key($cfg->{'hostcfg_id'}."server".$id) );
        foreach my $metric ( keys( %{ $data{'perf'}{$timestamp}{server}{$id} } ) ) {
          if ( Xormon::isdigit($data{'perf'}{$timestamp}{server}{$id}{$metric}) ) {
            if ($metric eq "cpu_system" || $metric eq "memory_used_percent") {
              $data_out{scalityring}{server}{$hash_key}{$timestamp}{$metric} = Xormon::formatNumberByType("float4", $data{'perf'}{$timestamp}{server}{$id}{$metric} * 100); # convert to percent
            }
            else {
              $data_out{scalityring}{server}{$hash_key}{$timestamp}{$metric} = $data{'perf'}{$timestamp}{server}{$id}{$metric};
            }
          }
        }
        my $hashdata = $data_out{scalityring}{server}{$hash_key}{$timestamp};
        if ( defined $hashdata->{network_rx} || defined $hashdata->{network_tx} ) { # total network rate
          $hashdata->{network_rate} = 0;
          $hashdata->{network_rate} += $hashdata->{network_rx} if defined $hashdata->{network_rx};
          $hashdata->{network_rate} += $hashdata->{network_tx} if defined $hashdata->{network_tx};
        }
        if ( defined $hashdata->{error_packet_rx} || defined $hashdata->{error_packet_tx} ) { # total error rate
          $hashdata->{error_packet_rate} = 0;
          $hashdata->{error_packet_rate} += $hashdata->{error_packet_rx} if defined $hashdata->{error_packet_rx};
          $hashdata->{error_packet_rate} += $hashdata->{error_packet_tx} if defined $hashdata->{error_packet_tx};
        }
        if ( defined $hashdata->{drop_packet_rx} || defined $hashdata->{drop_packet_tx} ) { # total drop rate
          $hashdata->{drop_packet_rate} = 0;
          $hashdata->{drop_packet_rate} += $hashdata->{drop_packet_rx} if defined $hashdata->{drop_packet_rx};
          $hashdata->{drop_packet_rate} += $hashdata->{drop_packet_tx} if defined $hashdata->{drop_packet_tx};
        }
      }
    }
  }

  ################
  # S3_CONNECTOR #
  ################
  if ( exists $data{'perf'}{$timestamp}{connector} && $data{'perf'}{$timestamp}{connector} ne "" ) {
    foreach my $id ( keys( %{ $data{'perf'}{$timestamp}{connector} } ) ) {
      if (exists $data{'conf'}{'CONNECTOR'}{$id} && $data{'conf'}{'CONNECTOR'}{$id} ne "" ) {
        my $hash_key = lc( Xormon::create_hash_key($cfg->{'hostcfg_id'}."s3_connector".$id) );
        foreach my $metric ( keys( %{ $data{'perf'}{$timestamp}{connector}{$id} } ) ) {
          if ( Xormon::isdigit($data{'perf'}{$timestamp}{connector}{$id}{$metric}) ) {
            if ($metric eq "s3_ttfb" || $metric eq "s3_ttfb_ro" || $metric eq "get_resp_t" || $metric eq "post_resp_t" || $metric eq "unknown_resp_t") {
              $data_out{scalityring}{s3_connector}{$hash_key}{$timestamp}{$metric} = Xormon::formatNumberByType("float4", $data{'perf'}{$timestamp}{connector}{$id}{$metric} * 1000); # convert sec to ms
            }
            else {
              $data_out{scalityring}{s3_connector}{$hash_key}{$timestamp}{$metric} = $data{'perf'}{$timestamp}{connector}{$id}{$metric};
            }
          }
        }
        my $hashdata = $data_out{scalityring}{s3_connector}{$hash_key}{$timestamp};
        if ( defined $hashdata->{get_request_rate} || defined $hashdata->{post_request_rate} || defined $hashdata->{unknown_request_rate} ) { # total request rate
          $hashdata->{request_rate} = 0;
          $hashdata->{request_rate} += $hashdata->{get_request_rate} if defined $hashdata->{get_request_rate};
          $hashdata->{request_rate} += $hashdata->{post_request_rate} if defined $hashdata->{post_request_rate};
          $hashdata->{request_rate} += $hashdata->{unknown_request_rate} if defined $hashdata->{unknown_request_rate};
        }
        if ( defined $hashdata->{read} || defined $hashdata->{write} ) { # total data rate
          $hashdata->{data_rate} = 0;
          $hashdata->{data_rate} += $hashdata->{read} if defined $hashdata->{read};
          $hashdata->{data_rate} += $hashdata->{write} if defined $hashdata->{write};
        }
        if ( defined $hashdata->{error_code_4xx} || defined $hashdata->{error_code_5xx} ) { # total error request rate
          $hashdata->{request_error_rate} = 0;
          $hashdata->{request_error_rate} += $hashdata->{error_code_4xx} if defined $hashdata->{error_code_4xx};
          $hashdata->{request_error_rate} += $hashdata->{error_code_5xx} if defined $hashdata->{error_code_5xx};
        }
        # LATENCY
        my @latency_metrics = (
          { latency => 'get_resp_t', ops => 'get_request_rate' },
          { latency => 'post_resp_t', ops => 'post_request_rate' },
          { latency => 'unknown_resp_t', ops => 'unknown_request_rate' },
        );
        my @weighted_data;
        foreach my $lat (@latency_metrics) {
          next unless ref $hashdata eq 'HASH';
          my $lat_val = $hashdata->{ $lat->{latency} };
          my $ops_val = $hashdata->{ $lat->{ops} };
          if (defined $lat_val && defined $ops_val && Xormon::isdigit($lat_val) && Xormon::isdigit($ops_val)) {
            push @weighted_data, { value => $lat_val, count => $ops_val };
          }
        }
        my $avg = Xormon::calculate_weighted_avg(\@weighted_data);
        if (defined $avg) {
          $data_out{scalityring}{s3_connector}{$hash_key}{$timestamp}{resp_t} = $avg;
        }
      }
    }
  }
  ########
  # NODE #
  ########
  if ( exists $data{'perf'}{$timestamp}{node} && $data{'perf'}{$timestamp}{node} ne "" ) {
    foreach my $id ( keys( %{ $data{'perf'}{$timestamp}{node} } ) ) {
      if (exists $data{'conf'}{'NODE'}{$id} && $data{'conf'}{'NODE'}{$id} ne "" ) {
        my $hash_key = lc( Xormon::create_hash_key($cfg->{'hostcfg_id'}."node".$id) );
        foreach my $metric ( keys( %{ $data{'perf'}{$timestamp}{node}{$id} } ) ) {
          if ( Xormon::isdigit($data{'perf'}{$timestamp}{node}{$id}{$metric}) ) {
            $data_out{scalityring}{node}{$hash_key}{$timestamp}{$metric} = $data{'perf'}{$timestamp}{node}{$id}{$metric};
          }
        }
        my $hashdata = $data_out{scalityring}{node}{$hash_key}{$timestamp};
        if ( defined $hashdata->{read_ops} || defined $hashdata->{write_ops} ) { # total network rate
          $hashdata->{ops_rate} = 0;
          $hashdata->{ops_rate} += $hashdata->{read_ops} if defined $hashdata->{read_ops};
          $hashdata->{ops_rate} += $hashdata->{write_ops} if defined $hashdata->{write_ops};
        }
        if ( defined $hashdata->{read} || defined $hashdata->{write} ) { # total data rate
          $hashdata->{data_rate} = 0;
          $hashdata->{data_rate} += $hashdata->{read} if defined $hashdata->{read};
          $hashdata->{data_rate} += $hashdata->{write} if defined $hashdata->{write};
        }
        if ( defined $hashdata->{read_error} || defined $hashdata->{write_error} ) { # total error rate
          $hashdata->{error_rate} = 0;
          $hashdata->{error_rate} += $hashdata->{read_error} if defined $hashdata->{read_error};
          $hashdata->{error_rate} += $hashdata->{write_error} if defined $hashdata->{write_error};
        }
        # LATENCY
        my @latency_metrics = (
          { latency => 'resp_t_r', ops => 'read_ops' },
          { latency => 'resp_t_w', ops => 'write_ops' },
        );

        my @weighted_data;
        foreach my $lat (@latency_metrics) {
          next unless ref $hashdata eq 'HASH';
          my $lat_val = $hashdata->{ $lat->{latency} };
          my $ops_val = $hashdata->{ $lat->{ops} };
          if (defined $lat_val && defined $ops_val && Xormon::isdigit($lat_val) && Xormon::isdigit($ops_val)) {
            push @weighted_data, { value => $lat_val, count => $ops_val };
          }
        }
        my $avg = Xormon::calculate_weighted_avg(\@weighted_data);
        if (defined $avg) {
          $data_out{scalityring}{node}{$hash_key}{$timestamp}{resp_t} = $avg;
        }
      }
    }
  }
  ##########
  # VOLUME #
  ##########  
  if ( exists $data{'perf'}{$timestamp}{volume} && $data{'perf'}{$timestamp}{volume} ne "" ) {
    foreach my $id ( keys( %{ $data{'perf'}{$timestamp}{volume} } ) ) {
      if (exists $data{'conf'}{'VOLUME'}{$id} && $data{'conf'}{'VOLUME'}{$id} ne "" ) {
        my $hash_key = lc( Xormon::create_hash_key($cfg->{'hostcfg_id'}."volume".$id) );
        my $data_rate = "";
        foreach my $metric ( keys( %{ $data{'perf'}{$timestamp}{volume}{$id} } ) ) {
          if ( exists $data{'perf'}{$timestamp}{volume}{$id}{$metric} && Xormon::isdigit($data{'perf'}{$timestamp}{volume}{$id}{$metric}) ) {
            if ($metric =~ /resp_t/) {
              $data_out{scalityring}{volume}{$hash_key}{$timestamp}{$metric} = Xormon::formatNumberByType("float4", $data{'perf'}{$timestamp}{volume}{$id}{$metric} * 1000); # convert to ms
            }
            else {
              $data_out{scalityring}{volume}{$hash_key}{$timestamp}{$metric} = $data{'perf'}{$timestamp}{volume}{$id}{$metric};
            }
          }
        }
        ### CALCULATE OTHER METRICS
        # IO
        my $volume_data = $data_out{scalityring}{volume}{$hash_key}{$timestamp};
        if (defined $volume_data->{read_ops} || defined $volume_data->{write_ops} || defined $volume_data->{other_ops_rate}) {
          $volume_data->{ops_rate} = 0;
          $volume_data->{ops_rate} += $volume_data->{read_ops} if defined $volume_data->{read_ops};
          $volume_data->{ops_rate} += $volume_data->{write_ops} if defined $volume_data->{write_ops};
          $volume_data->{ops_rate} += $volume_data->{other_ops_rate} if defined $volume_data->{other_ops_rate};
        }
        # DATA
        if (defined $volume_data->{read} || defined $volume_data->{write}) {
          $volume_data->{data_rate} = 0;
          $volume_data->{data_rate} += $volume_data->{read} if defined $volume_data->{read};
          $volume_data->{data_rate} += $volume_data->{write} if defined $volume_data->{write};
        }
        # LATENCY
        my @latency_metrics = (
          { latency => 'resp_t_r', iops => 'read_ops' },
          { latency => 'resp_t_w', iops => 'write_ops' },
          { latency => 'other_resp_t', iops => 'other_ops_rate' },
        );

        my @weighted_data;
        foreach my $lat (@latency_metrics) {
          next unless ref $volume_data eq 'HASH';
          my $lat_val  = $volume_data->{ $lat->{latency} };
          my $iops_val = $volume_data->{ $lat->{iops} };
          if (defined $lat_val && defined $iops_val && Xormon::isdigit($lat_val) && Xormon::isdigit($iops_val)) {
            push @weighted_data, { value => $lat_val, count => $iops_val };
          }
        }
        my $avg = Xormon::calculate_weighted_avg(\@weighted_data);
        if (defined $avg) {
          $volume_data->{resp_t} = $avg;
        }
      }
    }
  }
  return \%data_out;
}

sub get_volumes {
  my %volume_label_to_id; # to map volume labels to IDs

  my $response = new_get_request('/volumes?limit=10000');
  unless ($response) {
    $logger->error("Failed to volumes disks data");
    return "error";
  }

  if (ref($response) eq 'HASH' && exists $response->{_items} && ref($response->{_items}) eq 'ARRAY') {
    foreach my $element (@{$response->{_items}}) {
      my $id = $element->{id};
      if (defined $id && $id ne '') {
        my $label = $element->{name} // $id;

        $data{'conf'}{'VOLUME'}{$id} = {
          label       => $label,
          type        => $element->{server_type},
          status      => $element->{status},
          device_id   => $element->{device_id},
          description => $element->{description},
        };
        $volume_label_to_id{$label} = $id; # fill the mapping
      }
    }
  } else {
    $logger->info("No volumes found or invalid response format");
  }

  my %query_map = (
    read_ops  => 'sum by (volume_name) (rate(sofs_connector:transport:read_ops_total[5m]))',
    write_ops => 'sum by (volume_name) (rate(sofs_connector:transport:write_ops_total[5m]))',
    other_ops_rate => 'sum by (volume_name) (rate(sofs_connector:transport:other_ops_total[5m]))',
    read  => 'sum by (volume_name) (rate(sofs_connector:transport:read_bytes_total[5m]))',
    write => 'sum by (volume_name) (rate(sofs_connector:transport:write_bytes_total[5m]))',
    resp_t_r => 'sum(rate(sofs_connector:transport:read_total_seconds[5m])) by (volume_name) / sum(rate(sofs_connector:transport:read_ops_total[5m])) by (volume_name)',
    resp_t_w => 'sum(rate(sofs_connector:transport:write_total_seconds[5m])) by (volume_name) / sum(rate(sofs_connector:transport:write_ops_total[5m])) by (volume_name)',
    other_resp_t => 'avg by (volume_name) (avg_over_time(sofs_connector:transport:other_ops_max_latency1m_seconds[5m]))',
    error_rate => 'sum by (volume_name) (rate(sofs_connector:transport:errors_ops_total[5m]))'
  );

  foreach my $metric_key (keys %query_map) {
    my $query = $query_map{$metric_key};
    my $response = new_get_request('/prometheus/api/v1/query_range', $query);
    # print Dumper $response;
    next unless $response && ref($response) eq 'HASH' && ref($response->{data}{result}) eq 'ARRAY';

    foreach my $result (@{$response->{data}{result}}) {
      my $volume_name = $result->{metric}{volume_name} // next;
      next unless exists $volume_label_to_id{$volume_name};

      my $vol_id = $volume_label_to_id{$volume_name};

      foreach my $point (@{$result->{values}}) {
        my ($ts, $val) = @$point;
        next if defined $val && $val eq 'NaN'; # skip NaN values
        $data{perf}{$ts}{volume}{$vol_id}{$metric_key} = $val;
      }
    }
  }
  return 1;
  # "_links": {},
  # "id": 0,
  # "declared_version": "8.5.0.0",
  # "name": "string",
  # "description": "",
  # "device_id": 1,
  # "data_ring": "DATA",
  # "data_replication": "ARC8+4,3",
  # "metadata_ring": "META",
  # "metadata_replication": 4,
  # "status": "OK",
  # "supv2_id": 1,
  # "dlm": {
  #   "enabled": false,
  #   "rpc_addr_selector": "10.200.0.0/16"
  # },
  # "volume_config_groups": [
  #   "Unknown Type: any"
  # ]
}

sub get_nodes {
  my %query_map = (
    write_ops  => 'sum by (instance,name) (rate(scality_node_chord_cmd_received_total[300s]))',
    read_ops => 'sum by (instance,name) (rate(scality_node_chord_cmd_sent_total[300s]))',
    write  => 'sum by (instance,name) (rate(scality_node_http_server_bytes_received_total{service="chord"}[300s]))', #ring?
    read => 'sum by (instance,name) (rate(scality_node_http_server_bytes_sent_total{service="chord"}[300s]))', #ring?
    # resp_t_r => 'rate(scality_node_chord_cmd_sent_duration_sum{ring="META"}[300s]) / rate(scality_node_chord_cmd_sent_duration_count{ring="META"}[300s])',
    resp_t_w => 'sum by (name) ( rate(scality_node_chord_cmd_received_duration_sum[300s]) ) / sum by (name) (rate(scality_node_chord_cmd_received_duration_count[300s]) )',
    resp_t_r => 'sum by (name) ( rate(scality_node_chord_cmd_sent_duration_sum[300s]) ) / sum by (name) (rate(scality_node_chord_cmd_sent_duration_count[300s]) )',
    write_error => 'sum by (instance,name) (rate(scality_node_chord_cmd_received_errors_total[300s]))',
    read_error => 'sum by (instance,name) (rate(scality_node_chord_cmd_sent_errors_total[300s]))',
    scanned => 'sum by (instance,name,type) (rate(scality_node_chord_task_operation_total{type=~"rebuild|repair|move|purge_reindex"}[300s]))',
    pushed  => 'sum by (instance,name,type) (rate(scality_node_chord_task_pushed_total{type=~"rebuild|repair|move"}[300s]))',
  );

  my %type_to_metric = (
    scanned => {
      rebuild       => 'rebuild_scanned',
      repair        => 'repair_scanned',
      move          => 'balance_scanned',
      purge_reindex => 'purge_scanned',
    },
    pushed => {
      rebuild => 'rebuild',
      repair  => 'repaired',
      move    => 'balanced',
    },
  );

  foreach my $metric_key (keys %query_map) {
    my $query = $query_map{$metric_key};
    my $response = new_get_request('/prometheus/api/v1/query_range', $query);
    # print Dumper $response;
    next unless $response && ref($response) eq 'HASH' && ref($response->{data}{result}) eq 'ARRAY';
    foreach my $result (@{$response->{data}{result}}) {
      my $node_name = $result->{metric}{name};
      my $instance = $result->{metric}{instance};

      if ( defined $node_name && $node_name ne '') {
        $data{'conf'}{'NODE'}{$node_name} = { # fill conf by node name, because no ID is available, more nodes on same server/instance/ip
          label => $node_name,
        };

        my $is_multi_type = exists $result->{metric}{type};
        my $type = $is_multi_type ? $result->{metric}{type} : undef;
        my $final_metric_key = $metric_key;

        if ($is_multi_type) {
          next unless exists $type_to_metric{$metric_key}{$type};
          $final_metric_key = $type_to_metric{$metric_key}{$type};
        }

        foreach my $point (@{$result->{values}}) {
          my ($ts, $val) = @$point;
          next if defined $val && $val eq 'NaN'; # skip NaN values
          $data{perf}{$ts}{node}{$node_name}{$final_metric_key} = $val;
          # fill also server performance data, because more nodes can be on same server
          if (defined $instance && $instance =~ /^([\d.]+):\d+$/) { #  'instance' => '10.160.180.87:9091'
            my $ip = $1;
            next unless exists $ip_to_id{$ip};
            my $server_id = $ip_to_id{$ip};

            if (defined $data{perf}{$ts}{server}{$server_id}{$final_metric_key} && Xormon::isdigit($data{perf}{$ts}{server}{$server_id}{$final_metric_key})) {
              $data{perf}{$ts}{server}{$server_id}{$final_metric_key} += $val;
            } else {
              $data{perf}{$ts}{server}{$server_id}{$final_metric_key} = $val;
            }
          }
        }
      }
    }
  }
  return 1;
}

sub get_connectors {
  my %type_to_metric = (
    requests => {
      GET  => 'get_request_rate',
      POST => 'post_request_rate',
    },
    resp_t => {
      GET  => 'get_resp_t',
      POST => 'post_resp_t',
    },
  );

  my %query_map = (
    requests  => 'group by (instance,method) (rate(s3_frontend_nginx_http_requests_total{instance=~".*(?::[0-9]+)?",service!="metrics"}[300s]))',
    write => 'sum by (instance) (rate(s3_frontend_nginx_http_upstream_received_size_bytes{instance=~".*(?::[0-9]+)?",service!="metrics",addr=""}[300s]))', #out
    read => 'sum by (instance) (rate(s3_frontend_nginx_http_upstream_sent_bytes{instance=~".*(?::[0-9]+)?",service!="metrics",addr=""}[300s]))', #in
    s3_ttfb => 'histogram_quantile(0.95, sum by(le, service, instance) (rate(s3_frontend_nginx_http_upstream_header_time_seconds_bucket{instance=~".*(?::[0-9]+)?", service!="metrics", addr=""}[300s])))',
    s3_ttfb_ro => 'histogram_quantile(0.95, sum by(le, service, instance) (rate(s3_frontend_nginx_http_upstream_header_time_seconds_bucket{instance=~".*(?::[0-9]+)?", service="s3", method=~"HEAD|GET|OPTIONS", addr=""}[300s])))',
    resp_t => 'histogram_quantile(0.95, sum by (le,method,instance) (rate(s3_frontend_nginx_http_request_duration_seconds_bucket{instance=~".*(?::[0-9]+)?",service!="metrics"}[300s])))',
    errors=> 'sum by (instance, code) (rate(s3_frontend_nginx_http_requests_total{code=~"4..|5..", service!="metrics"}[300s]))'
  );



  foreach my $metric_key (keys %query_map) {
    my $query = $query_map{$metric_key};
    my $response = new_get_request('/prometheus/api/v1/query_range', $query);
    # print Dumper $response;
    next unless $response && ref($response) eq 'HASH' && ref($response->{data}{result}) eq 'ARRAY';

    foreach my $result (@{$response->{data}{result}}) {
      my $instance = $result->{metric}{instance} // next;
      my $server_label = "";
      if ($instance =~ /^([\d.]+):\d+$/) { #  'instance' => '10.160.180.87:9091'
        my $ip = $1;
        next unless exists $ip_to_id{$ip};
        my $server_id = $ip_to_id{$ip};
        if (defined $data{conf}{SERVER}{$server_id} && $data{conf}{SERVER}{$server_id} ne '') {
          $server_label = $data{conf}{SERVER}{$server_id}{label} // $server_id;
          $data{'conf'}{'CONNECTOR'}{$server_id} = {
            label => $server_label,
          };

          # special case for errors 5.. and 4.. codes
          if ($metric_key eq 'errors') {
            my $code = $result->{metric}{code} // '';
            my $error_type;
            if ($code =~ /^4/) {
              $error_type = 'error_code_4xx';
            } elsif ($code =~ /^5/) {
              $error_type = 'error_code_5xx';
            } else {
              next;
            }
            foreach my $point (@{$result->{values}}) {
              my ($ts, $val) = @$point;
              next if defined $val && $val eq 'NaN';
              $data{perf}{$ts}{connector}{$server_id}{$error_type} += $val;
            }
            next;
          }

          my $method = exists $result->{metric}{method} ? $result->{metric}{method} : undef;
          my $final_metric_key = $metric_key;

          if (defined $method) {
            next unless exists $type_to_metric{$metric_key}{$method};
            $final_metric_key = $type_to_metric{$metric_key}{$method};
          } else {
            # no method => use unknown_resp_t or unknown_request_rate
            if ($metric_key eq 'resp_t') {
              $final_metric_key = 'unknown_resp_t';
            } elsif ($metric_key eq 'requests') {
              $final_metric_key = 'unknown_request_rate';
            } else {
              $final_metric_key = $metric_key;
            }
          }

          foreach my $point (@{$result->{values}}) {
            my ($ts, $val) = @$point;
            if (defined $val && $val eq 'NaN') {
              # only save 0 for resp_t and requests metrics, otherwise skip
              if ($metric_key eq 'resp_t' || $metric_key eq 'requests') {
                $val = 0;
              } else {
                next;
              }
            }
            $data{perf}{$ts}{connector}{$server_id}{$final_metric_key} = $val;
          }
        }
      }
    }
  }
  return 1;
}

sub get_disks {
  my $response = new_get_request('/disks?limit=10000');
  unless ($response) {
    $logger->error("Failed to fetch disks data");
    return "error";
  }
  if (ref($response) eq 'HASH' && exists $response->{_items} && ref($response->{_items}) eq 'ARRAY') {
    foreach my $element (@{$response->{_items}}) {
      my $id = $element->{id};
      if (defined $id && $id ne '') {
        $data{'conf'}{'DISK'}{$id} = {
          label => $element->{name} // $id,
          host => $element->{host},
          status => $element->{status},
          state => join_array_field($element->{state}),
          server => $element->{server},
          rings => join_array_field($element->{rings}),
          diskspace_available => $element->{diskspace_available},
          diskspace_stored => $element->{diskspace_stored},
          diskspace_total => $element->{diskspace_total},
          diskspace_used => $element->{diskspace_used},
          number_inodes => $element->{number_inodes},
          fsid => $element->{fsid},
        };
      }
    }
  } else {
    $logger->info("No disks found or invalid response format");
  }
  return 1;
    # "_links": {},
    #   "id": "string",
    #   "name": "disk1",
    #   "host": "10.0.0.1",
    #   "rings": [
    #     "DATA",
    #     "META"
    #   ],
    #   "state": [
    #     "FULL"
    #   ],
    #   "status": "OK",
    #   "fsid": "2346404F47904C70",
    #   "diskspace_available": 66427,
    #   "diskspace_stored": 42,
    #   "diskspace_total": 69217,
    #   "diskspace_used": 2790,
    #   "number_inodes": 671,
    #   "server": "feb33aac-6614-11e7-8d3d-09488a936903"
}

sub get_zones {
  my $response = new_get_request('/server_zones');
  unless ($response) {
    $logger->error("Failed to fetch server_zones data");
    return "error";
  }

  if (ref($response) eq 'HASH' && exists $response->{_items} && ref($response->{_items}) eq 'ARRAY') {
    foreach my $element (@{$response->{_items}}) {
      my $id = $element->{id};
      if (defined $id && $id ne '') {

        $data{'conf'}{'ZONE'}{$id} = {
          label => $element->{name} // $id,
          location => $element->{location},
          description => $element->{description},
        };
      }
    }
  } else {
    $logger->info("No zones found or invalid response format");
  }
  return 1;
}

sub get_servers {
  my $response = new_get_request('/servers?limit=10000');
  unless ($response) {
    $logger->error("Failed to fetch servers data");
    return "error";
  }
  # print Dumper $response;

  if (ref($response) eq 'HASH' && exists $response->{_items} && ref($response->{_items}) eq 'ARRAY') {
    foreach my $element (@{$response->{_items}}) {
      my $id = $element->{id};
      if (defined $id && $id ne '') {
        if (defined $element->{data_ip_address}) {
          $ip_to_id{$element->{data_ip_address}} = $id; # map management IP to server ID
        }
        if (defined $element->{hardware}) {
          my $hw_id = $element->{hardware};
          my $hw_response = new_get_request('/servers/'. $hw_id . '/hardware');
          if ($hw_response && ref($hw_response) eq 'HASH' && ref($hw_response->{_items}) eq 'ARRAY' && @{$hw_response->{_items}}) {
            my $hw = $hw_response->{_items}[0];
            $data{'conf'}{'SERVER'}{$id}{ram} = $hw->{ram} if exists $hw->{ram};
            $data{'conf'}{'SERVER'}{$id}{cpu_count} = $hw->{cpu_count} if exists $hw->{cpu_count};
            $data{'conf'}{'SERVER'}{$id}{server_type} = $hw->{server_type} if exists $hw->{server_type};
            if (exists $hw->{cpu}{model}) {
              $data{'conf'}{'SERVER'}{$id}{cpu_model} = $hw->{cpu}{model};
            }
          }
        }
        my $server_ref = $data{'conf'}{'SERVER'}{$id};
        $server_ref->{label} = $element->{name} // $id;
        $server_ref->{type} = $element->{server_type};
        $server_ref->{status} = $element->{status};
        $server_ref->{state} = join_array_field($element->{state});
        $server_ref->{zone} = $element->{zone};
        $server_ref->{hardware} = $element->{hardware};
        $server_ref->{description} = $element->{description};
        $server_ref->{distribution} = $element->{distribution};
        $server_ref->{scality_version} = $element->{scality_version};
        $server_ref->{disks} = join_array_field($element->{disks});
        $server_ref->{rings} = join_array_field($element->{rings});
        $server_ref->{roles} = join_array_field($element->{roles});
        $server_ref->{ip_address} = join_array_field($element->{ip_addresses});
        $server_ref->{data_ip_address} = $element->{data_ip_address};
      }
    }
  } else {
    $logger->info("No servers found or invalid response format");
  }
  
  my %query_map = (
    cpu_system  => 'avg_over_time(grain_role:node_cpu_utilisation:rate1m[5m])',
    cpu_load_5m => 'avg_over_time(grain_role:node_cpu_load5:ratio[5m])',
    memory_used_percent => 'avg_over_time(grain_role:node_memory_utilisation:ratio[5m])',
    network_rx  => 'avg_over_time(grain_role:node_network_receive_bytes:rate1m[5m])',
    network_tx  => 'avg_over_time(grain_role:node_network_transmit_bytes:rate1m[5m])',
    error_packet_rx  => 'avg_over_time(grain_role:node_network_receive_errors:rate1m[5m])',
    error_packet_tx  => 'avg_over_time(grain_role:node_network_transmit_errors:rate1m[5m])',
    drop_packet_rx  => 'avg_over_time(grain_role:node_network_transmit_drops:rate1m[5m])',
    drop_packet_tx  => 'avg_over_time(grain_role:node_network_receive_drops:rate1m[5m])',
    # relocation_ops_rate => 'sum by (instance,name) (rate(bizio_operation_total{operation="rec_relocate"}[300s]))', # multiple disks per instance returned
    # reclaim => 'sum by (instance,name) (bizio_space_reclaim_ready_count)', # multiple disks per instance returned
    relocation_ops_rate => 'sum by (instance) (rate(bizio_operation_total{operation="rec_relocate"}[5m]))', # testing sum for each instance
    reclaim_size => 'sum by (instance) (bizio_space_reclaim_ready_count)', # testing sum for each instance
  );

  foreach my $metric_key (keys %query_map) {
    my $query = $query_map{$metric_key};
    my $response = new_get_request('/prometheus/api/v1/query_range', $query);
    # print Dumper $response;
    next unless $response && ref($response) eq 'HASH' && ref($response->{data}{result}) eq 'ARRAY';

    foreach my $result (@{$response->{data}{result}}) {
      my $instance = $result->{metric}{instance} // next;
      if ($instance =~ /^([\d.]+):\d+$/) { #  'instance' => '10.160.180.87:9091'
        my $ip = $1;
        next unless exists $ip_to_id{$ip};
        my $server_id = $ip_to_id{$ip};
        foreach my $point (@{$result->{values}}) {
          my ($ts, $val) = @$point;
          next if defined $val && $val eq 'NaN'; # skip NaN values
          $data{perf}{$ts}{server}{$server_id}{$metric_key} = $val;
        }
      }
    }
  }
  return 1;
  # "_items": [
  #   {
  #     "_links": {},
  #     "id": 1,
  #     "name": "storage05",
  #     "zone": "default",
  #     "server_type": "VIRTUAL MACHINE",
  #     "description": "Storage server #05, 2017-1742",
  #     "distribution": "Centos7",
  #     "scality_version": "7.1.0.r170720075220.506ab05e3b",
  #     "disks": [
  #       "10.24.33.1:disk1"
  #     ],
  #     "rings": [
  #       "DATA"
  #     ],
  #     "roles": [
  #       "S3"
  #     ],
  #     "state": [
  #       "ONLINE"
  #     ],
  #     "status": "OK",
  #     "diskcount_status_ok": 50,
  #     "diskcount_status_warning": 8,
  #     "diskcount_status_critical": 2,
  #     "management_ip_address": "10.0.0.1",
  #     "data_ip_address": "10.1.0.1",
  #     "ip_addresses": [
  #       "10.0.0.1",
  #       "10.1.0.1"
  #     ],
  #     "hardware": "Unknown Type: any",
  #     "hpe_ilo_ready": false
  #   }
  # ],
  # "_meta": {
  #   "count": 0,
  #   "limit": 0,
  #   "offset": 0
  # }
}

sub get_rings {
  my %label_to_ring_id; # mapping labels to ring IDs
  my $response = new_get_request('/rings');
  unless ($response) {
    $logger->error("Failed to fetch rings data");
    return "error";
  }

  if (ref($response) eq 'HASH' && exists $response->{_items} && ref($response->{_items}) eq 'ARRAY') {
    $xormon->hasData(1);
    foreach my $ring (@{$response->{_items}}) {
      my $ring_id = $ring->{id};
      if (defined $ring_id && $ring_id ne '') {

        my $label = $ring->{name} // $ring_id; # map labels to ids
        $label_to_ring_id{$label} = $ring_id;

        $data{'conf'}{'RING'}{$ring_id} = {
          unique_number_of_objects => $ring->{unique_number_of_objects},
          number_of_objects => $ring->{number_of_objects},
          number_of_nodes => $ring->{number_of_nodes},
          label => $ring->{name} // $ring_id,
          type => $ring->{type},
          status => $ring->{status},
          state => $ring->{state},
          diskspace_total => $ring->{diskspace_total},
          diskspace_used => $ring->{diskspace_used},
          diskspace_available => $ring->{diskspace_available}
        };
      }
    }
  } else {
    $xormon->hasData(0);
    $logger->info("No rings found or invalid response format");
  }
  # CAPACITY RINGS
  $response = new_get_request('/prometheus/api/v1/query', '{__name__=~"scality_sup_disk_(total|available|used)_mb"}');
  if (exists $response->{data}{result} && ref($response->{data}{result}) eq 'ARRAY') {
    my %metrics;
    foreach my $result (@{$response->{data}{result}}) {
      my $metric = $result->{metric};
      next unless $metric->{ring};
      my $ring = $metric->{ring};
      my ($timestamp, $value) = @{$result->{value}};

      if ($metric->{__name__} eq 'scality_sup_disk_total_mb') {
        $metrics{$ring}{total} = $value;
      } elsif ($metric->{__name__} eq 'scality_sup_disk_available_mb') {
        $metrics{$ring}{free} = $value;
      } elsif ($metric->{__name__} eq 'scality_sup_disk_used_mb') {
        $metrics{$ring}{stored} = $value;
      }
      $metrics{$ring}{timestamp} = int( $timestamp / 300 ) * 300; # round to 5 minute intervals because this query gets instant timestamp
    }
    foreach my $ring (keys %metrics) {
      my $entry = $metrics{$ring};
      $entry->{used} = $entry->{total} - $entry->{free};

      my $ts = $entry->{timestamp};
      $data{perf}{$ts}{ring}{$ring} = {
        capacity_total => $entry->{total},
        capacity_free => $entry->{free},
        capacity_used => $entry->{used},
        capacity_stored => $entry->{stored}
      };
    }
  }
  # OPS RATE PER RING (GET, PUT, DELETE)
  foreach my $op (['get.*', 'get_ops_rate'], ['put.*', 'put_ops_rate'], ['delete.*', 'delete_ops_rate']) {
    my ($pattern, $field) = @$op;
    my $query = "sum by (ring)(rate(scality_node_chunkapi_operations_total{op=~\"$pattern\"}[300s]))";
    my $response = new_get_request('/prometheus/api/v1/query', $query);

    if (exists $response->{data}{result} && ref($response->{data}{result}) eq 'ARRAY') {
      foreach my $result (@{$response->{data}{result}}) {
        my $metric = $result->{metric};
        next unless $metric->{ring};
        my $label = $metric->{ring};
        my $ring_id = $label_to_ring_id{$label};
        next unless $ring_id;

        my ($timestamp, $value) = @{$result->{value}};
        $timestamp = int($timestamp / 300) * 300;

        $data{perf}{$timestamp}{ring}{$ring_id}{$field} = $value;
      }
    }
  }
  # DATA RATE PER RING (GET, PUT)
  foreach my $op (['get.*', 'get_data_rate'], ['put.*', 'put_data_rate']) {
    my ($pattern, $field) = @$op;
    my $query = "sum by (ring)(rate(scality_node_chunkapi_operations_bytes_total{op=~\"$pattern\"}[300s]))";
    my $response = new_get_request('/prometheus/api/v1/query', $query);

    if (exists $response->{data}{result} && ref($response->{data}{result}) eq 'ARRAY') {
      foreach my $result (@{$response->{data}{result}}) {
        my $metric = $result->{metric};
        next unless $metric->{ring};
        my $label = $metric->{ring};
        my $ring_id = $label_to_ring_id{$label};
        next unless $ring_id;

        my ($timestamp, $value) = @{$result->{value}};
        $timestamp = int($timestamp / 300) * 300;

        $data{perf}{$timestamp}{ring}{$ring_id}{$field} = $value;
      }
    }
  }
  # LATENCY PER RING
  $response = new_get_request('/prometheus/api/v1/query', 'avg by (ring, op) (node:chunkapi:operation:latency:rate5m)'); # not sure about this query

  if (exists $response->{data}{result} && ref($response->{data}{result}) eq 'ARRAY') {
    foreach my $result (@{$response->{data}{result}}) {
      my $metric = $result->{metric};
      next unless $metric->{ring} && $metric->{op};

      my $label   = $metric->{ring};
      my $op      = $metric->{op};
      my $ring_id = $label_to_ring_id{$label};
      next unless $ring_id;
      next if $op eq 'stat'; # skip stat operation, we want only get, put, delete

      my ($timestamp, $value) = @{$result->{value}};
      next if ($value eq 'NaN');  # skip NaN results
      $timestamp = int($timestamp / 300) * 300;
      $data{perf}{$timestamp}{ring}{$ring_id}{"${op}_resp_t"} = $value;
    }
  }
  return 1;
  #   {
  #   "_links": {},
  #   "id": "string",
  #   "name": "RING",
  #   "type": "DATA",
  #   "state": [
  #     "RUN"
  #   ],
  #   "status": "WARNING",
  #   "number_of_nodes": 36,
  #   "unique_number_of_objects": 4983,
  #   "number_of_objects": 6800,
  #   "diskspace_available": 321324,
  #   "diskspace_stored": 45238,
  #   "diskspace_used": 463910,
  #   "diskspace_total": 785234,
  #   "diskspace_net": 21234,
  #   "diskspace_est_net_available": 259829,
  #   "object_average_unique_size": 100,
  #   "object_average_size": 100,
  #   "planning_daily_capacity_growth": 4235,
  #   "planning_days_before_threshold": 450,
  #   "planning_usage_growth": 99555,
  #   "planning_threshold": 0.8,
  #   "protections": [
  #     "2",
  #     "4"
  #   ]
  # }
}

# API port from the hostcfg, 443 when unset.
sub api_port {
  return $cfg->{'apiPort'} || 443;
}

sub new_get_request {
  my ($url_path, $query_expr, $step) = @_;
  $step = 300 unless defined $step;
  my $url;

  # prometheus GET request
  if ($url_path =~ m{/prometheus/api/v1/}) {
    $url = "https://$cfg->{apiHost}:" . api_port() . $url_path;

    $query_expr =~ s/ /+/g;

    if ($url_path =~ m{/query_range$}) {
      my $start = $end - 300;
      $url .= "?query=$query_expr&start=$start&end=$end&step=$step&dedup=true&partial_response=false&engine=prometheus&analyze=false";
    } elsif ($url_path =~ m{/query$}) {
      $url .= "?query=$query_expr";
    } else {
      $logger->error("No query for prometheus API request provided!");
      return 0;
    }
  } else {
    $url = "https://$cfg->{apiHost}:" . api_port() . "/api/$cfg->{'apiVersion'}" . $url_path;
  }

  my $agent   = LWP::UserAgent->new( ssl_opts => { verify_hostname => 0, SSL_verify_mode => 0 } );
  my $headers = HTTP::Headers->new(
    'Content-Type' => 'application/json',
    'Authorization' => "Bearer " . $cfg->{'apiToken'}
  );

  my $request = HTTP::Request->new('GET', $url, $headers);
  my $response = $agent->request($request);
  # print Dumper $response;

  # debug TIME TO RESPOND

  # if redirect, follow it, make another request to Location header
  if ($response->code == 308 || $response->code == 301) {
    my $redirect_url = $response->header('Location');
    $request = HTTP::Request->new('GET', $redirect_url, $headers);
    $response = $agent->request($request);
  }

  if ( !$response->is_success ) {
    my $st_line = $response->status_line;
    my $res_con = $response->content;
    $logger->error("GET url      : $url");
    $logger->error("Request error: $st_line");
    $logger->error("Request error: $res_con");

    # if ( $connection_test ) {
    #   push(@rows, "GET url      : $url\n");
    #   push(@rows, "Request error: $st_line\n");
    #   push(@rows, "Request error: $res_con\n");
    # }

    return 0;
  }

  my $result = decode_json( $response->content );

  return $result;
}

sub get_api_version {
    my $url = "https://$cfg->{apiHost}:" . api_port() . "/api";
    my $agent = LWP::UserAgent->new(
      ssl_opts => {
        SSL_cipher_list => 'DEFAULT:!DH',
        verify_hostname => 0,
        SSL_verify_mode => 0
      },
    );

    my $request = HTTP::Request->new('GET', $url);
    my $response = $agent->request($request);

    # if redirect, follow it, make another request to Location header
    if ($response->code == 308 || $response->code == 301) {
      my $redirect_url = $response->header('Location');
      $request = HTTP::Request->new('GET', $redirect_url);
      $response = $agent->request($request);
    }

    if (!$response->is_success) {
      my $status = $response->status_line;
      $logger->error("API version check failed: $status");
      $logger->error("Response: " . $response->content);
      return 0;
    }
    # get latest api version
    my $result = decode_json($response->content);
    if (defined $result->{'_links'}) {
      my $highest_version = 'v0.1';  # default
      foreach my $key (keys %{$result->{'_links'}}) {
        next unless $key =~ /^v\d+\.\d+$/;
        if ($key gt $highest_version) {
          $highest_version = $key;
        }
      }
      $logger->info("Using API version: $highest_version");
      return $highest_version;
    }

    $logger->error("No API version found in response");
    return 0;
}

sub get_api_token {
  #   curl --location --request POST "https://$SUPERVISOR/auth/realms/ring/protocol/openid-connect/token"\
  # --header 'Content-Type: application/x-www-form-urlencoded'\
  # --data-urlencode 'client_id=kc_supapi'\
  # --data-urlencode 'grant_type=password'\
  # --data-urlencode 'username=john_doe'\
  # --data-urlencode 'password=john_password'

  ## Note: The access token is valid for 5 minutes.

  my $url = 'https://' . $cfg->{apiHost} . ':' . api_port() . '/auth/realms/ring/protocol/openid-connect/token';
  my $agent = LWP::UserAgent->new(
    ssl_opts => {
      SSL_cipher_list => 'DEFAULT:!DH',
      verify_hostname => 0,
      SSL_verify_mode => 0
    }
  );

  my $form_data =
    'client_id=kc_supapi&' .
    'grant_type=password&' .
    'username=' . $cfg->{'apiUsername'} . '&' .
    'password=' . $cfg->{'apiPassword'};

  my $request = HTTP::Request->new('POST', $url);
  $request->header('Content-Type' => 'application/x-www-form-urlencoded');
  $request->content($form_data);

  my $response = $agent->request($request);

  if (!$response->is_success) {
    my $status = $response->status_line;
    my $res_con = $response->content;
    $logger->error("Authentication failed: $status");
    $logger->error("Response: " . $response->content);

    if ( $connection_test ) {
      push(@rows, "GET url      : $url\n");
      push(@rows, "Request error: $status\n");
      push(@rows, "Request error: $res_con\n");
    }
    return 0;
  }

  my $result = decode_json($response->content);
  if (defined $result->{'access_token'}) {
    return $result->{'access_token'};
  }

  $logger->error("No access token found in response");
  return 0;
}

sub get_totals {
  # one query for more metrics, looks strange but works
  my $query = 'label_replace(rate(s3:throughput_in_bytes[300s]), "metric", "s3_rx", "", "")' # in
    . ' or label_replace(rate(s3:throughput_out_bytes[300s]), "metric", "s3_tx", "", "")' # out
    . ' or label_replace(rate(s3:errors_total[300s]), "metric", "error_rate", "", "")'
    . ' or label_replace(sum(rate(sofs_connector:transport:read_bytes_total[300s])), "metric", "sofs_read", "", "")' # out
    . ' or label_replace(sum(rate(sofs_connector:transport:write_bytes_total[300s])), "metric", "sofs_write", "", "")'; # in
  my $response = new_get_request('/prometheus/api/v1/query_range', $query);
  # print Dumper $response;

  unless ($response) {
    $logger->error("Failed to fetch totals data");
    return "error";
  }

  if (ref($response) eq 'HASH' && exists $response->{data}{result} && ref($response->{data}{result}) eq 'ARRAY') {
    foreach my $result (@{$response->{data}{result}}) {
      my $metric_name = $result->{metric}{metric} // '';  # get metric label (like 'throughput_out')
      foreach my $value (@{$result->{values}}) {
        my ($timestamp, $val) = @$value;
        next if defined $val && $val eq 'NaN';  # skip NaN values
        my $formatted_val = Xormon::formatNumberByType("float4", $val);
        $data{perf}{$timestamp}{device}{$cfg->{hostcfg_id}} //= {};
        if ($metric_name ne "") {
          $data{perf}{$timestamp}{device}{$cfg->{hostcfg_id}}{$metric_name} = $formatted_val;
        }
      }
    }
  } else {
    $logger->info("No totals data found or invalid response format");
  }

  # $query = 'sum by (instance,method) (rate(s3_frontend_nginx_http_requests_total{instance=~".*(?::[0-9]+)?",service!="metrics"}[300s]))';
  # $response = new_get_request('/prometheus/api/v1/query_range', $query);
  # print Dumper $response;
  # $response = new_get_request('/volume_connectors');
  # print Dumper $response;
  return 1;
}

sub send_conf {
  my @architecture;
  my %conf;
  #
  # DEVICE
  #
  my %device_arch = (
    "item_id"    => $cfg->{'hostcfg_id'},
    "hostcfg_id" => $cfg->{'hostcfg_id'},
    "label"      => $cfg->{'hostalias'},
    "hw_type"    => "SCALITYRING",
    "subsystem"  => "device",
    "parents"    => []
  );
  $conf{$cfg->{'hostcfg_id'}}{model} = 'Scality RING';
  $conf{$cfg->{'hostcfg_id'}}{ip_address} = $cfg->{'apiHost'};
  push(@{$conf{$cfg->{'hostcfg_id'}}{conf}{device}}, {
    ip_address => $cfg->{'apiHost'},
    model => 'Scality RING',
  });
  push(@architecture, \%device_arch);

  ### RING ARCH
  if ( exists $data{conf}{RING} ) {
    foreach my $id ( sort keys %{ $data{conf}{RING} } ) {
      my $var = $data{conf}{RING}{$id};
      if ( exists $var->{label} ) {
        my $hash_id   = lc( Xormon::create_hash_key($cfg->{'hostcfg_id'}."ring".$id) );
        my %arch = (
          "item_id"   => $hash_id,
          "label"     => $var->{label},
          "hw_type"   => "SCALITYRING",
          "subsystem" => "pool",
          "hostcfg_id" => $cfg->{'hostcfg_id'},
          "parents"   => [$cfg->{'hostcfg_id'}]
        );
        push(@architecture, \%arch);
        my $ring_hash = {
          hash_id => $hash_id,
          unique_number_of_objects => $var->{unique_number_of_objects},
          number_of_objects => $var->{number_of_objects},
          number_of_nodes => $var->{number_of_nodes},
          label => $var->{label},
          type => $var->{type},
          state => $var->{state},
          # status => $ring->{status},
          # diskspace_total => $ring->{diskspace_total},
          # diskspace_used => $ring->{diskspace_used},
          # diskspace_available => $ring->{diskspace_available}
        };
        push(@{$conf{$cfg->{'hostcfg_id'}}{conf}{ring}}, $ring_hash);
      }
    }
  }
  ### SERVER ARCH
  if ( exists $data{conf}{SERVER} ) {
    foreach my $id ( sort keys %{ $data{conf}{SERVER} } ) {
      my $var = $data{conf}{SERVER}{$id};
      if ( exists $var->{label} ) {
        my $hash_id   = lc( Xormon::create_hash_key($cfg->{'hostcfg_id'}."server".$id) );
        my %arch = (
          "item_id"   => $hash_id,
          "label"     => $var->{label},
          "hw_type"   => "SCALITYRING",
          "subsystem" => "server",
          "hostcfg_id" => $cfg->{'hostcfg_id'},
          "parents"   => [$cfg->{'hostcfg_id'}]
        );
        push(@architecture, \%arch);

        my $server_hash = {
          scality_version => $var->{scality_version},
          distribution => $var->{distribution},
          description => $var->{description},
          type => $var->{type},
          ip_address => $var->{data_ip_address},
          ram => $var->{ram},
          cpu_count => $var->{cpu_count},
          cpu_model => $var->{cpu_model},
          server_type => $var->{server_type},
          label => $var->{label},
          roles => $var->{roles},
          rings => $var->{rings},
          hash_id => $hash_id,
        };
        if (exists $var->{zone} && exists $data{conf}{ZONE}{$var->{zone}}{label}) {
          $server_hash->{zone} = $data{conf}{ZONE}{$var->{zone}}{label};
        }
        push(@{$conf{$cfg->{'hostcfg_id'}}{conf}{server}}, $server_hash);
      }
    }
  }
  ### S3 CONNECTOR ARCH
  if ( exists $data{conf}{CONNECTOR} ) {
    foreach my $id ( sort keys %{ $data{conf}{CONNECTOR} } ) {
      my $var = $data{conf}{CONNECTOR}{$id};
      if ( exists $var->{label} ) {
        my $hash_id   = lc( Xormon::create_hash_key($cfg->{'hostcfg_id'}."s3_connector".$id) );
        my %arch = (
          "item_id"   => $hash_id,
          "label"     => $var->{label},
          "hw_type"   => "SCALITYRING",
          "subsystem" => "s3_connector",
          "hostcfg_id" => $cfg->{'hostcfg_id'},
          "parents"   => [$cfg->{'hostcfg_id'}]
        );
        push(@architecture, \%arch);
      }
    }
  }
  ### NODE ARCH
  if ( exists $data{conf}{NODE} ) {
    foreach my $id ( sort keys %{ $data{conf}{NODE} } ) {
      my $var = $data{conf}{NODE}{$id};
      if ( exists $var->{label} ) {
        my $hash_id   = lc( Xormon::create_hash_key($cfg->{'hostcfg_id'}."node".$id) );
        my %arch = (
          "item_id"   => $hash_id,
          "label"     => $var->{label},
          "hw_type"   => "SCALITYRING",
          "subsystem" => "node",
          "hostcfg_id" => $cfg->{'hostcfg_id'},
          "parents"   => [$cfg->{'hostcfg_id'}]
        );
        push(@architecture, \%arch);
      }
    }
  }
  ### VOLUME ARCH
  if ( exists $data{conf}{VOLUME} ) {
    foreach my $id ( sort keys %{ $data{conf}{VOLUME} } ) {
      my $var = $data{conf}{VOLUME}{$id};
      if ( exists $var->{label} ) {
        my $hash_id   = lc( Xormon::create_hash_key($cfg->{'hostcfg_id'}."volume".$id) );
        my %arch = (
          "item_id"   => $hash_id,
          "label"     => $var->{label},
          "hw_type"   => "SCALITYRING",
          "subsystem" => "volume",
          "hostcfg_id" => $cfg->{'hostcfg_id'},
          "parents"   => [$cfg->{'hostcfg_id'}]
        );
        push(@architecture, \%arch);
      }
    }
  }
  ## DISK
  if ( exists $data{conf}{DISK} ) {
    foreach my $id ( sort keys %{ $data{conf}{DISK} } ) {
      my $var = $data{conf}{DISK}{$id};
      my $disk_hash = {
        label => $var->{label},
        host => $var->{host},
        status => $var->{status},
        state => $var->{state},
        rings => $var->{rings},
        diskspace_available => $var->{diskspace_available},
        diskspace_used => $var->{diskspace_used},
        diskspace_total => $var->{diskspace_total},
        diskspace_stored => $var->{diskspace_stored},
        number_inodes => $var->{number_inodes},
        fsid => $var->{fsid},
      };
      if (exists $var->{server} && exists $data{conf}{SERVER}{$var->{server}}{label}) {
        $disk_hash->{server_label} = $data{conf}{SERVER}{$var->{server}}{label};
        $disk_hash->{server_id} = Xormon::create_hash_key($cfg->{'hostcfg_id'}."server".$var->{server});
      }
      push(@{$conf{$cfg->{'hostcfg_id'}}{conf}{disk}}, $disk_hash);
    }
  }

  #save architecture
  # print Dumper \@architecture;
  my $rc_arch = $xormon->saveArchitecture(\@architecture);
  $logger->info("save architecture: $rc_arch");

  #save configuration
  my $rc_conf = $xormon->saveConfJSON(\%conf);
  $logger->info("save conf: $rc_conf");

  return 1;
}

sub health_status {
  my $main_state     = "";
  my $error_health   = 0;
  my $warning_health = 0;
  my @error_message = ();
  my %hs_data;

  if ( exists $data{conf}{RING} ) {
    $main_state     = "ok";
    foreach my $id ( sort keys %{ $data{conf}{RING} } ) {
      my $hash_id = lc( Xormon::create_hash_key($cfg->{'hostcfg_id'}."ring".$id) );
      my $hash_ref = $data{conf}{RING}{$id};
      my $label           = ( defined $hash_ref->{label} )           ? $hash_ref->{label}           : "";
      my $type            = ( defined $hash_ref->{type} )            ? $hash_ref->{type}            : "";
      my $status          = ( defined $hash_ref->{status} )          ? $hash_ref->{status}          : "";
      my $state = "";
      if (defined $hash_ref->{state} && ref($hash_ref->{state}) eq 'ARRAY') {
        $state = join_array_field($hash_ref->{state});
      }
      if (defined $status && $status ne "") {
        $status = lc($status);
        if ($status eq "critical") {
          $status = "error"; # change critical to error because of colored dots in HS page
          $error_health++;
          my $error_line = "RING $label STATUS: $status";
          push(@error_message, "$error_line\n");
        } elsif ($status eq "warning") {
          $warning_health++;
          my $error_line = "RING $label STATUS: $status";
          push(@error_message, "$error_line\n");
        }
      }
      else {
        $status = "unknown";
        $warning_health++;
        my $error_line = "RING $label STATUS: $status";
        push( @error_message, "$error_line\n" );
      }

      my %ring;
      $ring{name}   = $label;
      $ring{type}   = $type;
      $ring{state}  = $state;
      $ring{status} = $status;
      $ring{hash_id}= $hash_id;
      push(@{ $hs_data{ $cfg->{'hostcfg_id'} }{health_status_data}{ring} }, \%ring );

    }
  }
  if ( exists $data{conf}{SERVER} ) {
    foreach my $id ( sort keys %{ $data{conf}{SERVER} } ) {
      my $hash_id = lc( Xormon::create_hash_key($cfg->{'hostcfg_id'}."server".$id) );
      my $hash_ref = $data{conf}{SERVER}{$id};
      my $label           = ( defined $hash_ref->{label} )           ? $hash_ref->{label}           : "";
      my $status          = ( defined $hash_ref->{status} )          ? $hash_ref->{status}          : "";
      my $ip              = ( defined $hash_ref->{data_ip_address} ) ? $hash_ref->{data_ip_address} : "";
      my $state           = ( defined $hash_ref->{state} )           ? $hash_ref->{state}           : "";

      if (defined $status && $status ne "") {
        $status = lc($status);
        if ($status eq "critical") {
          $status = "error"; # change critical to error because of colored dots in HS page
          $error_health++;
          my $error_line = "SERVER $label STATUS: $status";
          push(@error_message, "$error_line\n");
        } elsif ($status eq "warning") {
          $warning_health++;
          my $error_line = "SERVER $label STATUS: $status";
          push(@error_message, "$error_line\n");
        }
      }
      else {
        $status = "unknown";
        $warning_health++;
        my $error_line = "SERVER $label STATUS: $status";
        push( @error_message, "$error_line\n" );
      }

      my %server;
      $server{hash_id}= $hash_id;
      $server{name}   = $label;
      $server{status} = $status;
      $server{state}  = $state;
      $server{ip}     = $ip;
      push(@{ $hs_data{ $cfg->{'hostcfg_id'} }{health_status_data}{server} }, \%server );

    }
  }

  if ( exists $data{conf}{DISK} ) {
    foreach my $id ( sort keys %{ $data{conf}{DISK} } ) {
      my $hash_ref = $data{conf}{DISK}{$id};
      my $label           = ( defined $hash_ref->{label} )           ? $hash_ref->{label}           : "";
      my $status          = ( defined $hash_ref->{status} )          ? $hash_ref->{status}          : "";
      my $state           = ( defined $hash_ref->{state} )           ? $hash_ref->{state}           : "";

      if (defined $status && $status ne "") {
        $status = lc($status);
        if ($status eq "critical") {
          $status = "error"; # change critical to error because of colored dots in HS page
          $error_health++;
          my $error_line = "DISK $label STATUS: $status";
          push(@error_message, "$error_line\n");
        } elsif ($status eq "warning") {
          $warning_health++;
          my $error_line = "DISK $label STATUS: $status";
          push(@error_message, "$error_line\n");
        }
      }
      else {
        $status = "unknown";
        $warning_health++;
        my $error_line = "DISK $label STATUS: $status";
        push( @error_message, "$error_line\n" );
      }

      my %disk;
      $disk{name}   = $label;
      $disk{status} = $status;
      $disk{state}  = $state;
      if (defined $hash_ref->{server} && exists $data{conf}{SERVER}{$hash_ref->{server}}{label}) {
        $disk{server_label} = $data{conf}{SERVER}{$hash_ref->{server}}{label};
        $disk{server_id} = Xormon::create_hash_key($cfg->{'hostcfg_id'}."server".$hash_ref->{server});
      }
      push(@{ $hs_data{ $cfg->{'hostcfg_id'} }{health_status_data}{disk} }, \%disk );

    }
  }

  if ( exists $data{conf}{VOLUME} ) {
    foreach my $id ( sort keys %{ $data{conf}{VOLUME} } ) {
      my $hash_id = lc( Xormon::create_hash_key($cfg->{'hostcfg_id'}."volume".$id) );
      my $hash_ref = $data{conf}{VOLUME}{$id};
      my $label           = ( defined $hash_ref->{label} )           ? $hash_ref->{label}           : "";
      my $status          = ( defined $hash_ref->{status} )          ? $hash_ref->{status}          : "";

      if (defined $status && $status ne "") {
        $status = lc($status);
        if ($status eq "critical") {
          $status = "error"; # change critical to error because of colored dots in HS page
          $error_health++;
          my $error_line = "SERVER $label STATUS: $status";
          push(@error_message, "$error_line\n");
        } elsif ($status eq "warning") {
          $warning_health++;
          my $error_line = "SERVER $label STATUS: $status";
          push(@error_message, "$error_line\n");
        }
      }
      else {
        $status = "unknown";
        $warning_health++;
        my $error_line = "SERVER $label STATUS: $status";
        push( @error_message, "$error_line\n" );
      }

      my %volume;
      $volume{hash_id}= $hash_id;
      $volume{name}   = $label;
      $volume{status} = $status;
      push(@{ $hs_data{ $cfg->{'hostcfg_id'} }{health_status_data}{volume} }, \%volume );
    }
  }

  ## ALERTS
  my $response = new_get_request('/prometheus/api/v1/query', 'ring_alerts{alertstate="firing",severity=~"(critical|warning)"}');
  if ( exists $response->{'data'}{'result'} ) {
    foreach my $alert ( @{ $response->{'data'}{'result'} } ) {
      my $metric = $alert->{'metric'};
      my $value  = $alert->{'value'};
      my $time = defined $value->[0] ? $value->[0] : "unknown";
      my $severity = ( defined $metric->{'severity'} )    ? lc($metric->{'severity'}) : "unknown";
      my $alertname = ( defined $metric->{'alertname'} ) ? $metric->{'alertname'}  : "unknown";
      my $component = ( defined $metric->{'exported_job'} ) ? $metric->{'exported_job'}  : "unknown";
      my $state = ( defined $metric->{'state'} ) ? $metric->{'state'}  : "unknown";
      my $domain = ( defined $metric->{'domain'} ) ? $metric->{'domain'}  : "unknown";
      my $data_ip = ( defined $metric->{'exported_instance'} ) ? $metric->{'exported_instance'}  : "unknown";
      ($data_ip) = $data_ip =~ /^([\d\.]+):\d+$/; # cut ip only without port

      if ($severity eq "critical") {
        $severity = "error";  # normalize to 'error'
        # $error_health++;
        # push(@error_message, "ALERT $label - $alertname STATUS: $severity\n");
      } elsif ($severity eq "warning") {
        # $warning_health++;
        # push(@error_message, "ALERT $label - $alertname STATUS: $severity\n");
      } else {
        $severity = "unknown";
        # $warning_health++;
      }

      my %alert_info;
      $alert_info{alertname}   = $alertname;
      $alert_info{severity}    = $severity;
      $alert_info{component}   = $component;
      $alert_info{state}       = $state;
      $alert_info{domain}      = $domain;
      $alert_info{data_ip}     = $data_ip;
      $alert_info{time}        = $time;

      push(@{ $hs_data{ $cfg->{'hostcfg_id'} }{health_status_data}{alerts} }, \%alert_info);
    }
  }

  if ( $error_health == 0 ) {
    if ( $warning_health == 0 ) {
      $main_state = "ok";
    }
    else {
      $main_state = "warning";
    }
  }
  else {
    $main_state = "error";
  }

  # if ($debug == 2) {
  #   eval { Xormon::save_as_json( "$wrkdir/hs.json", \%hs_data ); };
  # }

  if ( exists $hs_data{ $cfg->{'hostcfg_id'} }{health_status_data} ) {
    $hs_data{ $cfg->{'hostcfg_id'} }{health_status_data} = encode_json($hs_data{ $cfg->{'hostcfg_id'} }{health_status_data});
  }

  my @hs = (
    {
      "item_id" => $cfg->{'hostcfg_id'},
      "status" => $main_state,
      "data" => join("\n", @error_message),
    }
  );

  # if ($debug == 2) {
  #   eval { Xormon::save_as_json( "$wrkdir/hs_state.json", \@hs ); };
  # }

  # print Dumper \%hs_data;

  my $rc = $xormon->saveStatus(\@hs);
  $logger->info("save health status: $rc");
  my $rc_hs = $xormon->saveConfJSON(\%hs_data, 1);
  $logger->info("save health status table: $rc_hs");

  return 1;
}


sub connection_test {
  my $client = shift;
  $cfg = shift;

  $connection_test = 1;

  $logger = XormonLogger->new('scalityring', $cfg->{hostcfg_id}, $cfg->{hostalias} );
  my $test = Test->new($client);

  ### VARIABLES CHECK ###
  my @variables = ("hostcfg_id", "hostalias", "apiHost", "apiPassword", "apiUsername" );
  foreach my $variable (@variables){
    unless ( exists $cfg->{$variable} ){
      $test->addSection("Validation of variables", 0 , "Cannot continue, $variable is not configured!");
      return $test->stop();
    }
  }
  $test->addSection("Validation of variables", 1 , "");
  ### NETWORK CONNECTION TEST ###
  my ($code, $text) = Xormon::conntest_tcp($cfg->{'apiHost'},api_port());
  $test->addSection("Network connection", $code, $text);
  if ($code == 0){
    return $test->stop();
  }
  ### API VERSION TEST ###
  my $api_version = get_api_version();
  unless ($api_version) {
    $test->addSection("API Version", 0 , $api_version);
    return $test->stop();
  }
  $cfg->{'apiVersion'} = $api_version;
  $test->addSection("API Version", 1 , "RING API version: $api_version");

  ### API CONNECTION TEST ###
  my $token = get_api_token();
  unless ($token) {
    $test->addSection("API Authorization", 0 , \@rows);
  }
  $cfg->{'apiToken'} = $token;
  $test->addSection("API Authorization", 1 , "Successfully authorized with RING API token");

  ### RINGS TEST ###
  my $response = new_get_request('/rings');
  unless ($response) {
    $test->addSection("API Data", 0 , "Unable to fetch RING data");
    return $test->stop();
  }
  if (ref($response) eq 'HASH' && exists $response->{_items} && ref($response->{_items}) eq 'ARRAY') {
    my $ring_count = scalar(@{$response->{_items}});
    push(@rows, "Found $ring_count Rings:\n");
    push(@rows, "ID:LABEL\n");
    push(@rows, "-----------------\n");
    foreach my $ring (@{$response->{_items}}) {
      my $ring_id = $ring->{id};
      if (defined $ring_id && $ring_id ne '') {
        my $ring_name = $ring->{name} // 'Unknown';
        push(@rows, "$ring_id:$ring_name\n");
      }
    }
    $test->addSection("API Data:", 1 , \@rows);
  }
  return $test->stop();
}

sub join_array_field {
  my $field = shift;
  return '' unless defined $field && ref($field) eq 'ARRAY';
  return join(',', @$field);
}

1;
