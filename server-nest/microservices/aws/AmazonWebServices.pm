package AmazonWebServices;

use strict;
use warnings;

use FindBin;
use lib "$FindBin::Bin/"; # use lib in this folder
use lib "../../../perl-modules";

use AWS::CLIWrapper;
use HTTP::Request::Common;
use LWP;
use Data::Dumper;
use JSON;
use POSIX qw(strftime ceil);
use Date::Parse;
use Time::Local;
use Digest::MD5 qw(md5_hex);
use Xormon qw(VrDump);

#my @regions = ('us-east-2', 'eu-central-1');
my @regions;

my %ec2;
my @ec2_metrics = ( 'NetworkIn', 'NetworkOut', 'CPUUtilization', 'DiskReadBytes', 'DiskWriteBytes', 'DiskWriteOps', 'DiskReadOps' );
my %ec2_cpu_count;

my @volumes;
my @volume_metrics = ( 'VolumeReadBytes', 'VolumeWriteBytes', 'VolumeReadOps', 'VolumeWriteOps' );

my @rds;
my @rds_metrics = ( 'CPUUtilization', 'BurstBalance', 'DatabaseConnections', 'DiskQueueDepth', 'FreeableMemory', 'FreeStorageSpace', 'NetworkReceiveThroughput', 'NetworkTransmitThroughput', 'ReadIOPS', 'ReadLatency', 'ReadThroughput', 'WriteIOPS', 'WriteLatency', 'WriteThroughput' );

my @s3;
my @s3_metrics = ( 'BucketSizeBytes', 'NumberOfObjects' );

my @api;
my @api_metrics = ( 'Count', 'Latency', '5XXError', '4XXError', 'IntegrationLatency' );

my @lambda;
my @lambda_metrics = ( 'Invocations', 'Errors', 'Throttles', 'Duration', 'ConcurrentExecutions' );

sub new {
  my ( $self, $interval, $name, $uuid ) = @_;
  my $o = {};
  bless $o, $self;
  $o->{interval} = $interval;

  $o->{uuid} = defined $uuid ? $uuid : $name;

  $ENV{'AWS_DEFAULT_REGION'} = 'us-east-2';

  if ( defined $name ) {
    $o->{name} = $name;
  }
  return $o;
}

sub set_aws_access_key_id {
  my ( $self, $aws_access_key_id ) = @_;
  $self->{aws_access_key_id} = $aws_access_key_id;

  #system("export AWS_ACCESS_KEY_ID=$aws_access_key_id");
  $ENV{'AWS_ACCESS_KEY_ID'} = $aws_access_key_id;
}

sub set_aws_secret_access_key {
  my ( $self, $aws_secret_access_key ) = @_;
  $self->{aws_secret_access_key} = $aws_secret_access_key;

  #system("export AWS_SECRET_ACCESS_KEY=$aws_secret_access_key");
  $ENV{'AWS_SECRET_ACCESS_KEY'} = $aws_secret_access_key;
}

sub get_all_regions() {
  my ($self) = @_;

  my $aws = AWS::CLIWrapper->new(
    region => 'us-east-2',
  );
  my $res = $aws->ec2(
    'describe-regions' => {},
    timeout            => 60,    # optional. default is 30 seconds
  );

  my $regions;
  if ($res) {
    foreach my $result ( @{ $res->{Regions} } ) {
      push( @{$regions}, $result->{RegionName} );
    }
  }
  else {
    warn $AWS::CLIWrapper::Error->{Code};
    warn $AWS::CLIWrapper::Error->{Message};
  }

  return $regions;
}

sub add_region() {
  my ( $self, $region ) = @_;
  push( @{ $self->{regions} }, $region );
}

sub get_metrics() {
  my ($self, $timeStmpFrom) = @_;

  my %json_request;

  my %data;

  my $lastHour = time() - 600;
  my $timestamp_diff = 0;
  my $interval = $self->{interval};

  my $timeStmpNow = ceil( time() / $interval ) * $interval;
  if ( $timeStmpFrom <= ( $timeStmpNow - 1800 ) ) {
    $timeStmpFrom = ceil( ( $timeStmpNow - 1800 ) / $interval ) * $interval;
  }

  if ( $timeStmpNow > time() ) {
    $timeStmpNow = $timeStmpNow - $interval;
  }

  my $timeFrom = strftime( '%Y-%m-%dT%H:%M:%SZ', gmtime($timeStmpFrom) );
  my $timeTo   = strftime( '%Y-%m-%dT%H:%M:%SZ', gmtime($timeStmpNow) );

  my @t    = localtime(time);
  my $diff = timegm(@t) - timelocal(@t);

  foreach my $region ( @{ $self->{regions} } ) {

    my $aws;
    eval {
      $aws = AWS::CLIWrapper->new(
        region => $region,
      );
    };
    if ($@) {
      logger("[perf] region error: $@");
      next;
    }

    my $loop     = 1;
    my $first    = 1;
    my $step     = 50;
    my $sum      = 0;

    if ( exists $self->{ec2}{$region} && scalar @{ $self->{ec2}{$region} } >= 1 ) {

      $sum = scalar @{ $self->{ec2}{$region} };
      logger("fetching $sum vms in region $region");

      $loop     = 1;
      my $vm_start = 0;
      my $vm_stop  = 0;
      $first    = 1;
      $step     = 50;
      while ( $loop eq "1" ) {

        my $i = 0;
        %json_request = ();
        if ( $first eq "0" ) {
          $vm_start = $vm_stop + 1;
        }
        else {
          $first = 0;
        }
        if ( $sum - 1 <= $vm_start + $step ) {
          $vm_stop = $sum - 1;
          $loop    = 0;
        }
        else {
          $vm_stop = $vm_start + $step - 1;
        }

        for ( $vm_start .. $vm_stop ) {
          my $ct       = $_;
          my $instance = $self->{ec2}{$region}[$ct];

          if ( !defined $instance ) {
            $loop = 0;
            next;
          }

          for my $metric (@ec2_metrics) {
            my $stat = ( $metric eq "CPUUtilization" ) ? "Average" : "Sum";
            $json_request{MetricDataQueries}[$i]{Id}                                       = "id$i";
            $json_request{MetricDataQueries}[$i]{MetricStat}{Metric}{Namespace}            = "AWS/EC2";
            $json_request{MetricDataQueries}[$i]{MetricStat}{Metric}{MetricName}           = "$metric";
            $json_request{MetricDataQueries}[$i]{MetricStat}{Metric}{Dimensions}[0]{Name}  = "InstanceId";
            $json_request{MetricDataQueries}[$i]{MetricStat}{Metric}{Dimensions}[0]{Value} = "$instance";
            $json_request{MetricDataQueries}[$i]{MetricStat}{Period}                       = $interval;
            $json_request{MetricDataQueries}[$i]{MetricStat}{Stat}                         = $stat;

            #$json_request{MetricDataQueries}[0]{MetricStat}{Unit} = "Bytes";
            $json_request{MetricDataQueries}[$i]{Label}      = $instance . "_" . $metric;
            $json_request{MetricDataQueries}[$i]{ReturnData} = \1;

            $i++;
          }
        }

        $json_request{StartTime} = "$timeFrom";
        $json_request{EndTime}   = "$timeTo";

	      my $res;
	      eval {
          $res = $aws->cloudwatch(
            'get-metric-data' => { 'cli-input-json' => {%json_request} },
            timeout           => 60,                                        # optional. default is 30 seconds
          );
	      };
	      if ($@) {
          logger("[perf] ec2 error: $@");
          next;
        }

        if ($res) {
          foreach my $result ( @{ $res->{MetricDataResults} } ) {
            my @splits = split /_/, $result->{Label};
            my $order  = 0;
            foreach my $c ( @{ $result->{Timestamps} } ) {
              my $time = str2time($c);
              if ( $time > $timestamp_diff ) {
                $timestamp_diff = $time;
              }
              $data{aws}{ec2}{ $splits[0] }{$time}{ $splits[1] } = $result->{Values}->[$order];
              $order++;

              if ( !exists $data{aws}{ec2}{ $splits[0] }{$time}{CpuCount} ) {
                $data{aws}{ec2}{ $splits[0] }{$time}{CpuCount} = $self->{ec2_cpu_count}->{ $splits[0] };
              }
            }
            #agregate cpu_cores_utilization
            for my $time (keys %{$data{aws}{ec2}{ $splits[0] }}){
              my $row_ref = $data{aws}{ec2}{ $splits[0] }{$time};
              if (!defined $row_ref->{CPUUtilization} || $row_ref->{CPUUtilization} == 0) {
                $row_ref->{'CpuCoresUtilization'} = 0;
                next;
              }
              $row_ref->{'CpuCoresUtilization'} = $row_ref->{CpuCount} * ( $row_ref->{CPUUtilization} / 100 );
            }
          }
        }
        else {
          warn $AWS::CLIWrapper::Error->{Code};
          warn $AWS::CLIWrapper::Error->{Message};
        }
      }
    }

    #Volumes
    my $i;
    my $res;

    if ( exists $self->{volumes}{$region} && scalar @{ $self->{volumes}{$region} } >= 1 ) {

      $sum = scalar @{ $self->{volumes}{$region} };
      logger("fetching $sum volumes in region $region");

      $loop = 1;
      my $vol_start = 0;
      my $vol_stop  = 0;
      $first = 1;
      while ( $loop eq "1" ) {

        my $i = 0;
        %json_request = ();
        if ( $first eq "0" ) {
          $vol_start = $vol_stop + 1;
        }
        else {
          $first = 0;
        }
        if ( $sum - 1 <= $vol_start + $step ) {
          $vol_stop = $sum - 1;
          $loop     = 0;
        }
        else {
          $vol_stop = $vol_start + $step - 1;
        }

        for ( $vol_start .. $vol_stop ) {
          my $ct     = $_;
          my $volume = $self->{volumes}{$region}[$ct];

          if ( !defined $volume ) {
            $loop = 0;
            next;
          }

          for my $metric (@volume_metrics) {
            $json_request{MetricDataQueries}[$i]{Id}                                       = "id$i";
            $json_request{MetricDataQueries}[$i]{MetricStat}{Metric}{Namespace}            = "AWS/EBS";
            $json_request{MetricDataQueries}[$i]{MetricStat}{Metric}{MetricName}           = "$metric";
            $json_request{MetricDataQueries}[$i]{MetricStat}{Metric}{Dimensions}[0]{Name}  = "VolumeId";
            $json_request{MetricDataQueries}[$i]{MetricStat}{Metric}{Dimensions}[0]{Value} = "$volume";
            $json_request{MetricDataQueries}[$i]{MetricStat}{Period}                       = $interval;
            $json_request{MetricDataQueries}[$i]{MetricStat}{Stat}                         = "Sum";

            #$json_request{MetricDataQueries}[0]{MetricStat}{Unit} = "Bytes";
            $json_request{MetricDataQueries}[$i]{Label}      = $volume . "_" . $metric;
            $json_request{MetricDataQueries}[$i]{ReturnData} = \1;
            $i++;
          }
        }

        $json_request{StartTime} = "$timeFrom";
        $json_request{EndTime}   = "$timeTo";

	      eval {
          $res = $aws->cloudwatch(
            'get-metric-data' => { 'cli-input-json' => {%json_request} },
            timeout           => 60,                                        # optional. default is 30 seconds
          );
	      };
	      if ($@) {
          logger("[perf] volumes error: $@");
          next;
        }

        if ($res) {
          foreach my $result ( @{ $res->{MetricDataResults} } ) {
            my @splits = split /_/, $result->{Label};
            my $order  = 0;
            foreach my $c ( @{ $result->{Timestamps} } ) {
              my $time = str2time($c);
              $data{aws}{ebs}{ $splits[0] }{$time}{ $splits[1] } = $result->{Values}->[$order];
              $order++;
            }

            #print Dumper($result);
          }
        }
        else {
          warn $AWS::CLIWrapper::Error->{Code};
          warn $AWS::CLIWrapper::Error->{Message};
        }
      }
    }

    #RDS

    if ( exists $self->{rds}{$region} && scalar @{ $self->{rds}{$region} } >= 1 ) {

      $sum = scalar @{ $self->{rds}{$region} };
      logger("fetching $sum RDS in region $region");

      $step = 30;
      $loop = 1;
      my $rds_start = 0;
      my $rds_stop  = 0;
      $first = 1;
      while ( $loop eq "1" ) {

        my $i = 0;
        %json_request = ();
        if ( $first eq "0" ) {
          $rds_start = $rds_stop + 1;
        }
        else {
          $first = 0;
        }
        if ( $sum - 1 <= $rds_start + $step ) {
          $rds_stop = $sum - 1;
          $loop     = 0;
        }
        else {
          $rds_stop = $rds_start + $step - 1;
        }

        for ( $rds_start .. $rds_stop ) {
          my $ct  = $_;
          my $rds = $self->{rds}{$region}[$ct];

          if ( !defined $rds ) {
            $loop = 0;
            next;
          }

          for my $metric (@rds_metrics) {
            $json_request{MetricDataQueries}[$i]{Id}                                       = "id$i";
            $json_request{MetricDataQueries}[$i]{MetricStat}{Metric}{Namespace}            = "AWS/RDS";
            $json_request{MetricDataQueries}[$i]{MetricStat}{Metric}{MetricName}           = "$metric";
            $json_request{MetricDataQueries}[$i]{MetricStat}{Metric}{Dimensions}[0]{Name}  = "DBInstanceIdentifier";
            $json_request{MetricDataQueries}[$i]{MetricStat}{Metric}{Dimensions}[0]{Value} = "$rds->[1]";
            $json_request{MetricDataQueries}[$i]{MetricStat}{Period}                       = $interval;
            $json_request{MetricDataQueries}[$i]{MetricStat}{Stat}                         = "Average";

            #$json_request{MetricDataQueries}[0]{MetricStat}{Unit} = "Bytes";
            $json_request{MetricDataQueries}[$i]{Label}      = $rds->[0] . "_" . $metric;
            $json_request{MetricDataQueries}[$i]{ReturnData} = \1;
            $i++;
          }
        }

        $json_request{StartTime} = "$timeFrom";
        $json_request{EndTime}   = "$timeTo";

	      eval {
          $res = $aws->cloudwatch(
            'get-metric-data' => { 'cli-input-json' => {%json_request} },
            timeout           => 60,                                        # optional. default is 30 seconds
          );
	      };
	      if ($@) {
          logger("[perf] rds error: $@");
          next;
        }

        if ($res) {
          foreach my $result ( @{ $res->{MetricDataResults} } ) {
            my @splits = split /_/, $result->{Label};
            my $order  = 0;
            foreach my $c ( @{ $result->{Timestamps} } ) {
              my $time = str2time($c);
              $data{aws}{rds}{ $splits[0] }{$time}{ $splits[1] } = $result->{Values}->[$order];
              $order++;
            }

            #print Dumper($result);
          }
        }
        else {
          warn $AWS::CLIWrapper::Error->{Code};
          warn $AWS::CLIWrapper::Error->{Message};
        }
      }
    }

    #S3

    # if (exists $self->{s3} && scalar @{$self->{s3}} >= 1) {
    #
    #  $i = 0;
    #  %json_request = ();
    #
    #  for my $instance (@{$self->{s3}}) {
    #
    #    for my $metric (@s3_metrics) {
    #
    #      $json_request{MetricDataQueries}[$i]{Id} = "id$i";
    #      $json_request{MetricDataQueries}[$i]{MetricStat}{Metric}{Namespace} = "AWS/S3";
    #      $json_request{MetricDataQueries}[$i]{MetricStat}{Metric}{MetricName} = "$metric";
    #      $json_request{MetricDataQueries}[$i]{MetricStat}{Metric}{Dimensions}[0]{Name} = "BucketName";
    #      $json_request{MetricDataQueries}[$i]{MetricStat}{Metric}{Dimensions}[0]{Value} = "$instance";
    #      $json_request{MetricDataQueries}[$i]{MetricStat}{Period} = $interval;
    #      $json_request{MetricDataQueries}[$i]{MetricStat}{Stat} = "Sum";
    #      #$json_request{MetricDataQueries}[0]{MetricStat}{Unit} = "Bytes";
    #      $json_request{MetricDataQueries}[$i]{Label} = $instance."_".$metric;
    #      $json_request{MetricDataQueries}[$i]{ReturnData} = \1;
    #
    #      $i++;
    #
    #    }
    #
    #  }
    #
    #  $json_request{StartTime} = "$timeFrom";
    #  $json_request{EndTime} = "$timeTo";
    #
    #  $res = $aws->cloudwatch(
    #    'get-metric-data' => {
    #      'cli-input-json' => { %json_request }
    #    },
    #    timeout => 18, # optional. default is 30 seconds
    #  );
    #
    #  if ($res) {
    #    foreach my $result (@{$res->{MetricDataResults}}) {
    #      my @splits = split /_/, $result->{Label};
    #      my $order = 0;
    #      foreach my $c (@{$result->{Timestamps}}) {
    #        my $time = str2time($c);
    #        $data{s3}{$splits[0]}{$time}{$splits[1]} = $result->{Values}->[$order];
    #        $order++;
    #       }
    #
    #       #print Dumper($result);
    #     }
    #  } else {
    #    warn $AWS::CLIWrapper::Error->{Code};
    #    warn $AWS::CLIWrapper::Error->{Message};
    #  }
    #
    #}

    #API GATEWAY

    if ( exists $self->{api}{$region} && scalar @{ $self->{api}{$region} } >= 1 ) {

      $sum = scalar @{ $self->{api}{$region} };
      logger("fetching $sum APIs GW in region $region");

      $step = 50;
      $loop = 1;
      my $api_start = 0;
      my $api_stop  = 0;
      $first = 1;
      while ( $loop eq "1" ) {

        my $i = 0;
        %json_request = ();
        if ( $first eq "0" ) {
          $api_start = $api_stop + 1;
        }
        else {
          $first = 0;
        }
        if ( $sum - 1 <= $api_start + $step ) {
          $api_stop = $sum - 1;
          $loop     = 0;
        }
        else {
          $api_stop = $api_start + $step - 1;
        }

        for ( $api_start .. $api_stop ) {
          my $ct  = $_;
          my $api = $self->{api}{$region}[$ct];

          if ( !defined $api ) {
            $loop = 0;
            next;
          }

          for my $metric (@api_metrics) {
            $json_request{MetricDataQueries}[$i]{Id}                                       = "id$i";
            $json_request{MetricDataQueries}[$i]{MetricStat}{Metric}{Namespace}            = "AWS/ApiGateway";
            $json_request{MetricDataQueries}[$i]{MetricStat}{Metric}{MetricName}           = "$metric";
            $json_request{MetricDataQueries}[$i]{MetricStat}{Metric}{Dimensions}[0]{Name}  = "ApiName";
            $json_request{MetricDataQueries}[$i]{MetricStat}{Metric}{Dimensions}[0]{Value} = "$api->[1]";
            $json_request{MetricDataQueries}[$i]{MetricStat}{Period}                       = $interval;
            $json_request{MetricDataQueries}[$i]{MetricStat}{Stat}                         = "Sum";

            #$json_request{MetricDataQueries}[0]{MetricStat}{Unit} = "Bytes";
            $json_request{MetricDataQueries}[$i]{Label}      = $api->[0] . "_" . $metric;
            $json_request{MetricDataQueries}[$i]{ReturnData} = \1;
            $i++;
          }
        }

        $json_request{StartTime} = "$timeFrom";
        $json_request{EndTime}   = "$timeTo";

	      eval {
          $res = $aws->cloudwatch(
            'get-metric-data' => { 'cli-input-json' => {%json_request} },
            timeout           => 60,                                        # optional. default is 30 seconds
          );
	      };
	      if ($@) {
          logger("[perf] api error: $@");
          next;
        }

        if ($res) {
          foreach my $result ( @{ $res->{MetricDataResults} } ) {
            my @splits = split /_/, $result->{Label};
            my $order  = 0;
            foreach my $c ( @{ $result->{Timestamps} } ) {
              my $time = str2time($c);
              $data{aws}{api}{ $splits[0] }{$time}{ $splits[1] } = $result->{Values}->[$order];
              $order++;
            }

            #print Dumper($result);
          }
        }
        else {
          warn $AWS::CLIWrapper::Error->{Code};
          warn $AWS::CLIWrapper::Error->{Message};
        }
      }
    }

    #Lambda

    if ( exists $self->{lambda}{$region} && scalar @{ $self->{lambda}{$region} } >= 1 ) {

      $sum = scalar @{ $self->{lambda}{$region} };
      logger("fetching $sum lambdas in region $region");

      $loop = 1;
      my $lam_start = 0;
      my $lam_stop  = 0;
      $first = 1;
      while ( $loop eq "1" ) {

        my $i = 0;
        %json_request = ();
        if ( $first eq "0" ) {
          $lam_start = $lam_stop + 1;
        }
        else {
          $first = 0;
        }
        if ( $sum - 1 <= $lam_start + $step ) {
          $lam_stop = $sum - 1;
          $loop     = 0;
        }
        else {
          $lam_stop = $lam_start + $step - 1;
        }

        for ( $lam_start .. $lam_stop ) {
          my $ct     = $_;
          my $lambda = $self->{lambda}{$region}[$ct];

          if ( !defined $lambda ) {
            $loop = 0;
            next;
          }

          for my $metric (@lambda_metrics) {
            $json_request{MetricDataQueries}[$i]{Id}                                       = "id$i";
            $json_request{MetricDataQueries}[$i]{MetricStat}{Metric}{Namespace}            = "AWS/Lambda";
            $json_request{MetricDataQueries}[$i]{MetricStat}{Metric}{MetricName}           = "$metric";
            $json_request{MetricDataQueries}[$i]{MetricStat}{Metric}{Dimensions}[0]{Name}  = "FunctionName";
            $json_request{MetricDataQueries}[$i]{MetricStat}{Metric}{Dimensions}[0]{Value} = "$lambda->[1]";
            $json_request{MetricDataQueries}[$i]{MetricStat}{Period}                       = $interval;
            $json_request{MetricDataQueries}[$i]{MetricStat}{Stat}                         = "Sum";

            #$json_request{MetricDataQueries}[0]{MetricStat}{Unit} = "Bytes";
            $json_request{MetricDataQueries}[$i]{Label}      = $lambda->[0] . "_" . $metric;
            $json_request{MetricDataQueries}[$i]{ReturnData} = \1;
            $i++;
          }
        }

        $json_request{StartTime} = "$timeFrom";
        $json_request{EndTime}   = "$timeTo";

	      eval {
          $res = $aws->cloudwatch(
            'get-metric-data' => { 'cli-input-json' => {%json_request} },
            timeout           => 60,                                        # optional. default is 30 seconds
          );
        };
	      if ($@) {
          logger("[perf] ec2 error: $@");
          next;
        }

        if ($res) {
          foreach my $result ( @{ $res->{MetricDataResults} } ) {
            my @splits = split /_/, $result->{Label};
            my $order  = 0;
            foreach my $c ( @{ $result->{Timestamps} } ) {
              my $time = str2time($c);
              $data{aws}{lambda}{ $splits[0] }{$time}{ $splits[1] } = $result->{Values}->[$order];
              $order++;
            }

            #print Dumper($result);
          }
        }
        else {
          warn $AWS::CLIWrapper::Error->{Code};
          warn $AWS::CLIWrapper::Error->{Message};
        }
      }
    }
  }

  if (%data) {
    return %data;
  }
  else {
    return ();
  }
}

sub get_configuration() {
  my ($self) = @_;

  my %data;

  foreach my $region ( @{ $self->{regions} } ) {

    logger("Region: $region");
    my $region_id = md5_hex($region);

    #architecture
    my %region_arch = (
      "item_id" => $region_id,
      "label" => $region,
      "hw_type" => "aws",
      "subsystem" => "region",
      "hostcfg_id" => $self->{uuid}
    );

    if (!defined $data{architecture}[0]) {
      $data{architecture}[0] = \%region_arch
    } else {
        push(@{$data{architecture}}, \%region_arch);
    }

    my $aws;
    eval {
      $aws = AWS::CLIWrapper->new(
        region => $region,
      );
    };
    if ($@) {
      logger("[conf] region error: $@");
      next;
    }

    if (!defined $data{configuration}{$region_id}) {
      $data{configuration}{$region_id}{running} = 0;
      $data{configuration}{$region_id}{stopped} = 0;
    }

    my $res;
    eval {
      $res = $aws->ec2(
        'describe-instances' => {
	  'query' => 'Reservations[*].Instances[*].{InstanceType:InstanceType,PrivateIpAddress:PrivateIpAddress,CpuOptions:CpuOptions,Placement:Placement,State:State,StateReason:StateReason,Hypervisor:Hypervisor,LaunchTime:LaunchTime,VirtualizationType:VirtualizationType,PublicDnsName:PublicDnsName,CpuOptions:CpuOptions,InstanceId:InstanceId,Tags:Tags,BlockDeviceMappings:BlockDeviceMappings}'
	},
        timeout              => 60,    # optional. default is 30 seconds
      );
    };
    if ($@) {
      logger("[conf] ec2 error: $@");
      next;
    }

    if (defined $res) {
      for my $reservation ( @{ $res } ) {
        for my $is ( @{ $reservation } ) {

	        $data{configuration}{ $is->{InstanceId} }{InstanceType}       = $is->{InstanceType};
          $data{configuration}{ $is->{InstanceId} }{ip_address}         = $is->{PrivateIpAddress};
          $data{configuration}{ $is->{InstanceId} }{CoreCount}          = $is->{CpuOptions}->{CoreCount} * $is->{CpuOptions}->{ThreadsPerCore};
          $data{configuration}{ $is->{InstanceId} }{Zone}               = $is->{Placement}->{AvailabilityZone};
          $data{configuration}{ $is->{InstanceId} }{State}              = $is->{State}->{Name};
          $data{configuration}{ $is->{InstanceId} }{StateReason}        = $is->{StateReason}->{Message};
          $data{configuration}{ $is->{InstanceId} }{Hypervisor}         = $is->{Hypervisor};
          $data{configuration}{ $is->{InstanceId} }{LaunchTime}         = $is->{LaunchTime};
          $data{configuration}{ $is->{InstanceId} }{VirtualizationType} = $is->{VirtualizationType};
          $data{configuration}{ $is->{InstanceId} }{PublicDnsName}      = $is->{PublicDnsName};
          $data{configuration}{ $is->{InstanceId} }{hostcfg_uuid}       = $self->{uuid};

          $self->{ec2_cpu_count}->{ $is->{InstanceId} } = $is->{CpuOptions}->{CoreCount} * $is->{CpuOptions}->{ThreadsPerCore};

          if ( !defined $data{configuration}{$region_id}{running} ) {
            $data{configuration}{$region_id}{running} = 0;
          }
          if ( !defined $data{configuration}{$region_id}{stopped} ) {
            $data{configuration}{$region_id}{stopped} = 0;
          }

          if ( $is->{State}->{Name} eq "running" ) {
            $data{configuration}{$region_id}{running}++;
            #print "\n$is->{State}->{Name} - running!";
          }
          else {
            $data{configuration}{$region_id}{stopped}++;
            #print "\n$is->{State}->{Name} - stopped!";
          }

          if ( $is->{State}->{Name} eq "stopped" || $is->{State}->{Name} eq "terminated" ) {
            $data{configuration}{ $is->{InstanceId} }{power_state} = "off";
          }
          else {
            $data{configuration}{ $is->{InstanceId} }{power_state} = "on";
          }

          my $label = $is->{InstanceId};
          for ( @{ $is->{Tags} } ) {
            my $tag = $_;
            if ( $tag->{Key} eq 'Name' ) {
              $data{configuration}{ $is->{InstanceId} }{Name} = $tag->{Value};
	            $tag->{Value} =~ s/[^\x00-\x7f]//g;
	            $label = $tag->{Value};
            }
          }

          my @volumes;
          for ( @{ $is->{BlockDeviceMappings} } ) {
            my $volume = $_;
            push(@volumes, $volume->{Ebs}->{VolumeId});
          }

          if ( defined $self->{ec2}{$region}[0] ) {
            push( @{ $self->{ec2}{$region} }, $is->{InstanceId} );
          }
          else {
            $self->{ec2}{$region}[0] = $is->{InstanceId};
          }

          #architecture
          my %ec2_arch = (
              "item_id" => $is->{InstanceId},
              "label" => $label." [$is->{InstanceId}]",
              "hw_type" => "aws",
              "subsystem" => "ec2",
              "parents" => [$region_id],
              "hostcfg_id" => $self->{uuid}
          );

          if (!defined $data{architecture}[0]) {
            $data{architecture}[0] = \%ec2_arch
          } else {
            push(@{$data{architecture}}, \%ec2_arch);
          }

          #print Dumper($is);
        }
      }
    }
    else {
      warn $AWS::CLIWrapper::Error->{Code};
      warn $AWS::CLIWrapper::Error->{Message};
    }

    eval {
      $res = $aws->ec2(
        'describe-volumes' => {
	  'query' => 'Volumes[*].{VolumeId:VolumeId,VolumeType:VolumeType,Size:Size,State:State,AvailabilityZone:AvailabilityZone}'
	},
        timeout            => 60,    # optional. default is 30 seconds
      );
    };
    if ($@) {
      logger("[conf] volumes error: $@");
      next;
    }

    #print Dumper($res);

    if ($res) {
      for my $volume ( @{ $res } ) {

        #print Dumper($volume);

        #$data{label}{volume}{ $volume->{VolumeId} }                       = $volume->{VolumeId};
        $data{configuration}{ $volume->{VolumeId} }{VolumeType}   = $volume->{VolumeType};
        $data{configuration}{ $volume->{VolumeId} }{Size}         = $volume->{Size} * 1024 * 1024 * 1024;# GiB -> B
        $data{configuration}{ $volume->{VolumeId} }{State}        = $volume->{State};
        $data{configuration}{ $volume->{VolumeId} }{Zone}         = $volume->{AvailabilityZone};
        $data{configuration}{ $volume->{VolumeId} }{hostcfg_uuid} = $self->{uuid};

        #architecture
        my %ebs_arch = (
            "item_id" => $volume->{VolumeId},
            "label" => $volume->{VolumeId},
            "hw_type" => "aws",
            "subsystem" => "ebs",
            "parents" => [$region_id],
            "hostcfg_id" => $self->{uuid}
        );

        if (!defined $data{architecture}[0]) {
          $data{architecture}[0] = \%ebs_arch
        } else {
          push(@{$data{architecture}}, \%ebs_arch);
        }

        if ( defined $self->{volumes}{$region}[0] ) {
          push( @{ $self->{volumes}{$region} }, $volume->{VolumeId} );
        }
        else {
          $self->{volumes}{$region}[0] = $volume->{VolumeId};
        }

      }

    }
    else {
      warn $AWS::CLIWrapper::Error->{Code};
      warn $AWS::CLIWrapper::Error->{Message};
    }

    eval {
      $res = $aws->rds(
        'describe-db-instances' => {
	  'query' => 'DBInstances[*].{DbiResourceId:DbiResourceId,DBInstanceIdentifier:DBInstanceIdentifier,DBInstanceStatus:DBInstanceStatus,AvailabilityZone:AvailabilityZone,DBInstanceClass:DBInstanceClass,AllocatedStorage:AllocatedStorage,StorageType:StorageType,Engine:Engine,DBInstanceIdentifier:DBInstanceIdentifier}'
	},
        timeout                 => 60,    # optional. default is 30 seconds
      );
    };
    if ($@) {
      logger("[conf] rds error: $@");
      next;
    }

    if ($res) {
      for my $db ( @{ $res } ) {

        #print Dumper($db);

        #$data{label}{rds}{ $db->{DbiResourceId} }                       = $db->{DBInstanceIdentifier};
        $data{configuration}{ $db->{DbiResourceId} }{status}       = $db->{DBInstanceStatus};
        $data{configuration}{ $db->{DbiResourceId} }{zone}         = $db->{AvailabilityZone};
        $data{configuration}{ $db->{DbiResourceId} }{class}        = $db->{DBInstanceClass};
        $data{configuration}{ $db->{DbiResourceId} }{storage}      = $db->{AllocatedStorage} * 1024 * 1024 * 1024; # GiB->B
        $data{configuration}{ $db->{DbiResourceId} }{storageType}  = $db->{StorageType};
        $data{configuration}{ $db->{DbiResourceId} }{engine}       = $db->{Engine};
        $data{configuration}{ $db->{DbiResourceId} }{name}         = $db->{DBInstanceIdentifier};
        $data{configuration}{ $db->{DbiResourceId} }{instance_id}  = $db->{DbiResourceId};
        $data{configuration}{ $db->{DbiResourceId} }{hostcfg_uuid} = $self->{uuid};

        #architecture
        my %rds_arch = (
            "item_id" => $db->{DbiResourceId},
            "label" => $db->{DBInstanceIdentifier},
            "hw_type" => "aws",
            "subsystem" => "rds",
            "parents" => [$region_id],
            "hostcfg_id" => $self->{uuid}
        );

        if (!defined $data{architecture}[0]) {
          $data{architecture}[0] = \%rds_arch
        } else {
          push(@{$data{architecture}}, \%rds_arch);
        }

        my @rds_arr = ( $db->{DbiResourceId}, $db->{DBInstanceIdentifier} );

        if ( defined $self->{rds}{$region}[0] ) {
          push( @{ $self->{rds}{$region} }, \@rds_arr );
        }
        else {
          $self->{rds}{$region}[0] = \@rds_arr;
        }
      }

    }
    else {
      warn $AWS::CLIWrapper::Error->{Code};
      warn $AWS::CLIWrapper::Error->{Message};
    }

    #$res = $aws->s3api(
    #  'list-buckets' => {},
    #   timeout => 18, # optional. default is 30 seconds
    #);
    #
    #if ($res) {
    #  for my $s3 ( @{ $res->{Buckets} }) {
    #    $data{label}{s3}{$s3->{Name}} = $s3->{Name};
    #    $data{specification}{s3}{$s3->{Name}}{name} = $s3->{Name};
    #    $data{specification}{s3}{$s3->{Name}}{created} = $s3->{CreationDate};
    #
    #	push(@{$self->{s3}}, $s3->{Name});
    #  }
    #
    #
    #} else {
    #  warn $AWS::CLIWrapper::Error->{Code};
    #  warn $AWS::CLIWrapper::Error->{Message};
    #}

    #API

    eval {
      $res = $aws->apigateway(
        'get-rest-apis' => {
	  'query' => 'items[*].{id:id,name:name,createdDate:createdDate,apiKeySource:apiKeySource,description:description}'
	},
        timeout         => 60,    # optional. default is 30 seconds
      );
    };
    if ($@) {
      logger("[conf] api error: $@");
      next;
    }

    if ($res) {
      for my $api ( @{ $res } ) {
        #$data{label}{api}{ $api->{id} }                       = $api->{name};
        $data{configuration}{ $api->{id} }{name}         = $api->{name};
        $data{configuration}{ $api->{id} }{created}      = $api->{createdDate};
        $data{configuration}{ $api->{id} }{sourceKey}    = $api->{apiKeySource};
        $data{configuration}{ $api->{id} }{description}  = $api->{description};
        $data{configuration}{ $api->{id} }{region}       = $region;
        $data{configuration}{ $api->{id} }{hostcfg_uuid} = $self->{uuid};

        my @api_arr = ( $api->{id}, $api->{name} );

        if ( defined $self->{api}{$region}[0] ) {
          push( @{ $self->{api}{$region} }, \@api_arr );
        }
        else {
          $self->{api}{$region}[0] = \@api_arr;
        }

        #architecture
        my %api_arch = (
            "item_id" => $api->{id},
            "label" => $api->{name},
            "hw_type" => "aws",
            "subsystem" => "api",
            "parents" => [$region_id],
            "hostcfg_id" => $self->{uuid}
        );

        if (!defined $data{architecture}[0]) {
          $data{architecture}[0] = \%api_arch
        } else {
          push(@{$data{architecture}}, \%api_arch);
        }
      }

    }
    else {
      warn $AWS::CLIWrapper::Error->{Code};
      warn $AWS::CLIWrapper::Error->{Message};
    }

    #Lambda

    eval {
      $res = $aws->lambda(
        'list-functions' => {
	  'query' => 'Functions[*].{RevisionId:RevisionId,FunctionName:FunctionName,Handler:Handler,MemorySize:MemorySize,Runtime:Runtime}'
	},
        timeout          => 60,    # optional. default is 30 seconds
      );
    };
    if ($@) {
      logger("[conf] lambda error: $@");
      next;
    }

    if ($res) {
      for my $lambda ( @{ $res } ) {
        #$data{label}{lambda}{ $lambda->{RevisionId} }                       = $lambda->{FunctionName};
        $data{configuration}{ $lambda->{RevisionId} }{name}         = $lambda->{FunctionName};
        $data{configuration}{ $lambda->{RevisionId} }{handler}      = $lambda->{Handler};
        $data{configuration}{ $lambda->{RevisionId} }{memory}       = $lambda->{MemorySize} * 1024 * 1024 * 1024; #GiB ->B
        $data{configuration}{ $lambda->{RevisionId} }{runtime}      = $lambda->{Runtime};
        $data{configuration}{ $lambda->{RevisionId} }{region}       = $region;
        $data{configuration}{ $lambda->{RevisionId} }{lambda_id}    = $lambda->{RevisionId};
        $data{configuration}{ $lambda->{RevisionId} }{hostcfg_uuid} = $self->{uuid};

        my @lambda_arr = ( $lambda->{RevisionId}, $lambda->{FunctionName} );

        if ( defined $self->{lambda}{$region}[0] ) {
          push( @{ $self->{lambda}{$region} }, \@lambda_arr );
        }
        else {
          $self->{lambda}{$region}[0] = \@lambda_arr;
        }

        #architecture
        my %lambda_arch = (
            "item_id" => $lambda->{RevisionId},
            "label" => $lambda->{FunctionName},
            "hw_type" => "aws",
            "subsystem" => "lambda",
            "parents" => [$region_id],
            "hostcfg_id" => $self->{uuid}
        );

        if (!defined $data{architecture}[0]) {
          $data{architecture}[0] = \%lambda_arch
        } else {
          push(@{$data{architecture}}, \%lambda_arch);
        }
      }
    }
    else {
      warn $AWS::CLIWrapper::Error->{Code};
      warn $AWS::CLIWrapper::Error->{Message};
    }

  }

  if (%data) {
    return %data;
  }
  else {
    return 0;
  }

}

sub logger {
  my $text     = shift;
  my $act_time = localtime();
  chomp($text);

  print "[$act_time]: $text \n";
  return 1;
}

1;
