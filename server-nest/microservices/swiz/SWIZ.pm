package SWIZ;

use strict;
use warnings;

use FindBin;
use lib "$FindBin::Bin/"; # use lib in this folder
use lib "../../../perl-modules";

use Xormon;
use Data::Dumper;
use JSON qw(encode_json decode_json);
use Date::Parse; # str2time
use POSIX;
use XormonLogger;

my $xormon;
my $cfg;
my $wrkdir;
my $sample_rate = 300; # default
my %capacity;
my %capacity_tmp;
my $translator;
my %mirror_translator;
my %tiers;
my $logger;
my $last_perf_timestamp;
my $debug = 0;
my $service_data;

sub process_collected_data {
  $xormon = shift;
  $cfg    = shift;
  $wrkdir = shift;

  my $status = "successful"; # status code

  #
  # test main variables
  #
  unless ( exists $cfg->{'hostcfg_id'} ) { Xormon::error("Cannot continue, 'hostcfg_id' is not configured!") && return "error"; }
  unless ( exists $cfg->{'hostalias'} )  { Xormon::error("Cannot continue, 'hostalias' is not configured!")  && return "error"; }
  $logger = XormonLogger->new( 'swiz', $cfg->{hostcfg_id}, $cfg->{hostalias} );

  if ( exists $cfg->{'sampleRate'}     && Xormon::isdigit($cfg->{'sampleRate'}) )     { $sample_rate = $cfg->{'sampleRate'} * 60; } # from minutes to seconds
  if ( exists $cfg->{'svc_debug_full'} && Xormon::isdigit($cfg->{'svc_debug_full'}) ) { $debug       = $cfg->{'svc_debug_full'}; }

  opendir( my $dir, "$wrkdir" ) || $logger->error( "Cannot open directory '$wrkdir' " . __FILE__ . ":" . __LINE__ ) && return "error";
  my @files = grep !/^\.\.?$/, readdir($dir);
  closedir($dir);
  chomp @files;

  my @conf_files         = grep( /$cfg->{'hostalias'}\_svcconf\_20.*out$/, @files );
  my @svcperf_files      = grep( /$cfg->{'hostalias'}\_svcperf\_20.*out$/, @files );
  my @svcflashperf_files = grep( /$cfg->{'hostalias'}\_svcflashperf\_20.*out$/, @files );
  #my @svccapacity_files  = grep( /$cfg->{'hostalias'}\_svccapacity\_20.*out$/, @files );

  #print "$$: ".localtime().": svcperf=".scalar(@svcperf_files).", svcflashperf=".scalar(@svcflashperf_files).", svccapacity=".scalar(@svccapacity_files).", svcconf=".scalar(@conf_files)."\n";

  #
  # get microservice data
  #
  $service_data = $xormon->getData();

  #
  # Hostcfg status
  #
  my $conn_ret = "";
  my $data_ret = "";
  # connection status: test conf file which is created every agent run
  if ( scalar(@conf_files) > 0 || scalar(@svcperf_files) > 0 ) {
    $conn_ret = $xormon->isConnected(1);
  }
  else {
    $conn_ret = $xormon->isConnected(0, "conf/perf file has not been created");
    $data_ret = $xormon->hasData(-1, "conf/perf file has not been created");
    $logger->info("isConnected: $conn_ret");
    $logger->info("hasData: $data_ret");
    return "error";
  }
  $logger->info("isConnected: $conn_ret");
  # data check status: sometimes there is no any perf file, so therefore it's necessary to test last perf timestamp
  if ( scalar(@svcperf_files) > 0 ) {
    $data_ret = $xormon->hasData(1);
  }
  elsif ( exists $service_data->{last_perf_timestamp} ) {
    #if ( ( time() - $service_data->{last_perf_timestamp} ) < 900 ) { # test if perf is not older than 15 minutes
    if ( ( time() - $service_data->{last_perf_timestamp} ) < 3600 ) { # test if perf is not older than an hour
      $data_ret = $xormon->hasData(1);
    }
    else {
      $data_ret = $xormon->hasData(0, "no current stats, last available stats: $service_data->{last_perf_timestamp} : ".localtime($service_data->{last_perf_timestamp})." : current time: ".localtime());
    }
  }
  else {
    $data_ret = $xormon->hasData(0, "no available stats");
  }
  $logger->info("hasData: $data_ret");

  #
  # conf files
  #
  # must do it every run, bcs information about hosts come only once per day
  if ( scalar(@conf_files) > 0 ) {
    chomp @conf_files;

    foreach my $file ( sort { lc $b cmp lc $a } @conf_files ) {
      $logger->info("parse conf file: $wrkdir/$file");
      my $data = parse_conf("$wrkdir/$file");
      prepare_capacity();
      prepare_tiers();
      if ( defined $data ) {
        send_conf($data);
      }
      remove_file("$wrkdir/$file");
    }
  }

  #
  # perf files
  #
  if ( scalar(@svcperf_files) > 0 ) {
    chomp @svcperf_files;

    foreach my $file ( sort { lc $a cmp lc $b } @svcperf_files ) {
      $logger->info("parse perf file: $wrkdir/$file");
      my $data = parse_perf("$wrkdir/$file");

      remove_file("$wrkdir/$file"); # must be here, remove perf file even if saving statistics fails

      if ( defined $data ) {
        my $perf_out = prepare_perf($data);

        foreach my $hw_type ( keys %{ $perf_out } ) {
          foreach my $subsystem ( sort keys %{ $perf_out->{$hw_type} } ) {
            my %stats_act;
            $stats_act{$hw_type}{$subsystem} = $perf_out->{$hw_type}->{$subsystem};
            my $count = keys(%{ $perf_out->{$hw_type}->{$subsystem} });
            my $rc    = $xormon->saveJSON2(\%stats_act);

            if ( defined $rc ) {
              $logger->info("save perf $subsystem: $rc ($count items)");

              if ( $rc eq "201" ) {
                #$status = "successful"; # set only error or unauthorized
              }
              elsif ( $rc eq "401" ) {
                $status = "unauthorized";
                #last;
              }
              else {
                $status = "error";
                #last;
              }
            }
            else {
              $status = "error";
              #last;
            }
          }
        }
      }
    }

    # stop if data saving fails
    if ( $status ne 'successful' ) { return $status; }
  }

  #
  # health status
  #
  health_status();

  #
  # save microservice data
  #
  if ( defined $last_perf_timestamp ) {
    $service_data->{last_perf_timestamp} = $last_perf_timestamp;

    if ( ( time() - $last_perf_timestamp ) > 3600 ) {
      $logger->error("The last statistics are more than an hour old.");
      $logger->error("Check that the time and time zone are set correctly on your device.");
      $logger->error("Time of last available statistics: ".localtime($last_perf_timestamp));
      $logger->error("Current time on XorMon: ".localtime());
    }
  }
  $xormon->saveData(\%{ $service_data });

  return $status;
}

sub prepare_tiers {
  # tier subsystem
  if ( exists $capacity{device} ) {
    foreach ( sort keys %{ $capacity{device} } ) {
      if ( $_ =~ m/^TIER-/ ) {
        my $metric      = $_;
        my ($tier_name) = split(/\s+/, $metric);
        if ( defined $tier_name ) {
          $metric =~ s/^$tier_name\s+//;

          $tiers{tier}{$tier_name}{$metric} = $capacity{device}{$_};
        }
      }
    }
  }

  # pool_tier
  if ( exists $capacity{parent_pool_capacity} ) {
    foreach my $pool_id ( sort keys %{ $capacity{parent_pool_capacity} } ) {
      foreach ( sort keys %{ $capacity{parent_pool_capacity}{$pool_id} } ) {
        if ( $_ =~ m/^TIER-/ ) {
          my $metric      = $_;
          my ($tier_name) = split(/\s+/, $metric);
          if ( defined $tier_name ) {
            $metric =~ s/^$tier_name\s+//;

            $tiers{pool}{$pool_id}{$tier_name}{$metric} = $capacity{parent_pool_capacity}{$pool_id}{$_};
          }
        }
      }
    }
  }

  # child_pool_tier
  if ( exists $capacity{child_pool_capacity} ) {
    foreach my $pool_id ( sort keys %{ $capacity{child_pool_capacity} } ) {
      foreach ( sort keys %{ $capacity{child_pool_capacity}{$pool_id} } ) {
        if ( $_ =~ m/^TIER-/ ) {
          my $metric      = $_;
          my ($tier_name) = split(/\s+/, $metric);
          if ( defined $tier_name ) {
            $metric =~ s/^$tier_name\s+//;

            $tiers{child_pool}{$pool_id}{$tier_name}{$metric} = $capacity{child_pool_capacity}{$pool_id}{$_};
          }
        }
      }
    }
  }

  return 1;
}

sub prepare_capacity {

  if ( exists $capacity_tmp{system_capacity} ) {
    foreach ( sort keys %{ $capacity_tmp{system_capacity} } ) {
      $capacity{device} = delete $capacity_tmp{system_capacity}{$_};
      #'TIER-1-Flash capacity (TB)' => '5.230',
      #'TIER-1-Flash mdisk count' => '1',
      #'logical used capacity (TB)' => '3.920',
      #'hw compression savings' => '0.000',
      #'overhead capacity (TB)' => '0.000',
      #'TIER-Nearline mdisk count' => '0',
      #'logical free capacity (TB)' => '1.311',
      #'sw compression uncompressed capacity (TB)' => '0.000',
      #'sw compression compressed capacity (TB)' => '0.000',
      #'data deduplication active' => 'no',
      #'thin savings' => '27.651',
      #'TIER-Enterprise mdisk count' => '0',
      #'data deduplication capacity ratio' => '0.000',
      #'TIER-Enterprise free capacity (TB)' => '0.000',
      #'logical overprovisioned capacity (TB)' => '5705.763',
      #'logical provisioned capacity (TB)' => '31.553',
      #'physical free capacity (TB)' => '1.311',
      #'total savings ratio' => '8.049',
      #'TIER-SCM mdisk count' => '0',
      #'hw compression ratio' => '0.000',
      #'sw compression ratio' => '0.000',
      #'mdisk count' => '1',
      #'sw compression virtual capacity (TB)' => '0.000',
      #'hw compression allocated capacity' => '0.000',
      #'total savings' => '27.633',
      #'TIER-Nearline capacity (TB)' => '0.000',
      #'TIER-1-Flash free capacity (TB)' => '1.311',
      #'TIER-Enterprise capacity (TB)' => '0.000',
      #'physical capacity (TB)' => '5.230',
      #'TIER-Nearline free capacity (TB)' => '0.000',
      #'data deduplication capacity saving' => '0.000',
      #'TIER-SCM free capacity (TB)' => '0.000',
      #'used capacity before reduction (TB)' => '0.000',
      #'TIER-0-Flash capacity (TB)' => '0.000',
      #'reclaimable capacity (TB)' => '0.000',
      #'sw compression active' => 'no',
      #'volume count' => '128',
      #'used capacity after reduction (TB)' => '0.000',
      #'physical used capacity (TB)' => '3.920',
      #'hw compression effective used capacity' => '0.000',
      #'TIER-SCM capacity (TB)' => '0.000',
      #'hw compression active' => 'no',
      #'TIER-0-Flash free capacity (TB)' => '0.000',
      #'logical capacity (TB)' => '5.230',
      #'sw compression savings' => '0.000',
      #'overallocation' => '2138',
      #'child pool capacity (TB)' => '0.269',
      #'TIER-0-Flash mdisk count' => '0'
    }
  }

  if ( exists $capacity_tmp{parent_pool_capacity} ) {
    foreach ( sort keys %{ $capacity_tmp{parent_pool_capacity} } ) {
      if ( exists $capacity_tmp{parent_pool_capacity}{$_}{'id'} ) {
        my $id = $capacity_tmp{parent_pool_capacity}{$_}{'id'};
        $capacity{parent_pool_capacity}{$id} = delete $capacity_tmp{parent_pool_capacity}{$_};
      }
      #'logical capacity (TB)' => '5.230',

      #'logical used capacity (TB)' => '3.715',
      #'logical free capacity (TB)' => '1.247',
      #'child pool capacity (TB)' => '0.269',
      # 3.715 + 1.247 + 0.269 = 5.231

      #'logical capacity (TB)' => '5.230',
      #'hw compression effective used capacity' => '0.000',
      #'used capacity before reduction (TB)' => '0.000',
      #'data deduplication capacity ratio' => '0.000',
      #'sw compression virtual capacity (TB)' => '0.000',
      #'sw compression active' => 'no',
      #'TIER-1-Flash free capacity (TB)' => '1.358',
      #'TIER-0-Flash mdisk count' => '0',
      #'logical used capacity (TB)' => '3.715',
      #'TIER-Nearline free capacity (TB)' => '0.000',
      #'TIER-Enterprise free capacity (TB)' => '0.000',
      #'sw compression uncompressed capacity (TB)' => '0.000',
      #'logical free capacity (TB)' => '1.247',
      #'child pool count' => '2',
      #'sw compression compressed capacity (TB)' => '0.000',
      #'mdisk count' => '1',
      #'total savings' => '26.097',
      #'hw compression active' => 'no',
      #'TIER-Enterprise capacity (TB)' => '0.000',
      #'hw compression savings' => '0.000',
      #'physical used capacity (TB)' => '3.872',
      #'TIER-Enterprise mdisk count' => '0',
      #'TIER-0-Flash free capacity (TB)' => '0.000',
      #'logical provisioned capacity (TB)' => '29.969',
      #'child pool capacity (TB)' => '0.269',
      #'TIER-1-Flash mdisk count' => '1',
      #'overhead capacity (TB)' => '0.000',
      #'sw compression savings' => '0.000',
      #'name' => 'pool01',
      #'status' => 'online',
      #'physical capacity (TB)' => '5.230',
      #'used capacity after reduction (TB)' => '0.000',
      #'total savings ratio' => '7.740',
      #'logical overprovisioned capacity (TB)' => '24.738',
      #'reclaimable capacity (TB)' => '0.000',
      #'type' => 'parent',
      #'data deduplication active' => 'no',
      #'data deduplication capacity saving' => '0.000',
      #'overallocation' => '572',
      #'TIER-Nearline capacity (TB)' => '0.000',
      #'hw compression ratio' => '0.000',
      #'volume count' => '91',
      #'TIER-1-Flash capacity (TB)' => '5.230',
      #'TIER-SCM free capacity (TB)' => '0.000',
      #'TIER-SCM mdisk count' => '0',
      #'TIER-0-Flash capacity (TB)' => '0.000',
      #'id' => '0',
      #'storage connection' => 'internal',
      #'physical free capacity (TB)' => '1.358',
      #'TIER-Nearline mdisk count' => '0',
      #'sw compression ratio' => '0.000',
      #'hw compression allocated capacity' => '0.000',
      #'TIER-SCM capacity (TB)' => '0.000',
      #'thin savings' => '26.261',
      #'owner type' => 'none'
    }
  }

  if ( exists $capacity_tmp{child_pool_capacity} ) {
    foreach ( sort keys %{ $capacity_tmp{child_pool_capacity} } ) {
      if ( exists $capacity_tmp{child_pool_capacity}{$_}{'id'} ) {
        my $id = $capacity_tmp{child_pool_capacity}{$_}{'id'};
        $capacity{child_pool_capacity}{$id} = delete $capacity_tmp{child_pool_capacity}{$_};
      }
      #'overallocation' => '1209',
      #'data reduction active' => 'no',
      #'TIER-SCM used capacity (TB)' => '0.000',
      #'logical capacity (TB)' => '0.073',
      #'sw compression savings' => '0.000',
      #'compression virtual capacity (TB)' => '0.000',
      #'used capacity before reduction (TB)' => '0.000',
      #'reclaimable capacity (TB)' => '0.000',
      #'sw compression active' => 'no',
      #'volume count' => '23',
      #'used capacity after reduction (TB)' => '0.000',
      #'compression uncompressed capacity (TB)' => '0.000',
      #'total savings' => '0.852',
      #'id' => '1',
      #'TIER-0-Flash used capacity (TB)' => '0.000',
      #'TIER-Nearline used capacity (TB)' => '0.000',
      #'compression active' => '0.000',
      #'deduplication capacity saving' => '0.000',
      #'parent pool id' => '0',
      #'logical provisioned capacity (TB)' => '0.886',
      #'logical overprovisioned capacity (TB)' => '0.812',
      #'status' => 'online',
      #'thin savings' => '0.852',
      #'name' => 'pool01_child1',
      #'owner type' => 'none',
      #'parent pool name' => 'pool01',
      #'type' => 'child_thick',
      #'overhead capacity (TB)' => '0.000',
      #'logical free capacity (TB)' => '0.033',
      #'TIER-1-Flash used capacity (TB)' => '0.034',
      #'TIER-Enterprise used capacity (TB)' => '0.000',
      #'logical used capacity (TB)' => '0.040',
      #'compression compressed capacity (TB)' => '0.000'
    }
  }

  if ( exists $capacity_tmp{volume_capacity} ) {
    foreach ( sort keys %{ $capacity_tmp{volume_capacity} } ) {
      my $var = $capacity_tmp{volume_capacity}{$_};

      next unless ( exists $var->{'volume id'} );
      next unless ( exists $var->{'volume copy id'} );
      next unless ( exists $var->{'volume name'} );
      next unless ( exists $var->{'pool id'} );

      if ( $var->{'volume copy id'} eq "-" ) { # volume
        $capacity{volume_capacity}{$var->{'volume id'}} = delete $capacity_tmp{volume_capacity}{$_};
      }
      elsif ( Xormon::isdigit($var->{'volume copy id'}) ) { # copy of the volume
        $capacity{volume_copy}{$var->{'volume id'}}{$var->{'volume copy id'}}          = delete $capacity_tmp{volume_capacity}{$_};
      }
      #'logical provisioned capacity (GB)' => '1.000',
      #'overallocation (perc)' => '463.000',
      #'volume id' => '3',
      #'thin savings (GB)' => '0.784',
      #'sw compression savings (GB)' => '0.000',
      #'volume name' => 'PB_test_thin_volcopy',
      #'TIER-0-Flash used capacity (GB)' => '0.000',
      #'sw compression active' => 'no',
      #'pool id' => '1',
      #'pool name' => 'pool01_child1',
      #'volume copy id' => '0',
      #'TIER-Enterprise used capacity (GB)' => '0.000',
      #'TIER-Nearline used capacity (GB)' => '0.000',
      #'TIER-1-Flash used capacity (GB)' => '0.216',
      #'logical used capacity (GB)' => '0.001',
      #'logical free capacity (GB)' => '0.215',
      #'data reduction active' => 'no',
      #'space efficient copy active' => 'yes',
      #'TIER-SCM used capacity (GB)' => '0.000',
      #'used_capacity_before_reduction (GB)' => '0.000',
      #'logical real capacity (GB)' => '0.216'
    }
  }

  return 1;
}

sub health_status {
  my @hs = ();

  my %hs_data;
  my %hs_data_subsystem;
  my $main_status = "";
  my $main_reason = "";

  if ( -f "$wrkdir/health_status.json" ) {
    %hs_data = %{ Xormon::read_json("$wrkdir/health_status.json") };
  }

  if ( -f "$wrkdir/health_status_subsystem.json" ) {
    %hs_data_subsystem = %{ Xormon::read_json("$wrkdir/health_status_subsystem.json") };
  }

  if ( exists $hs_data{status} && exists $hs_data{reason} ) {
    $main_status = $hs_data{status};
    $main_reason = $hs_data{reason};
  }
  else {
    # sometimes HS is not available
    $logger->error("Health status has not been found!" . __FILE__ . ":" . __LINE__ ) && return 1;
  }

  # add events to error message
  if ( exists $hs_data{events} && ref($hs_data{events}) eq "ARRAY" ) {
    my @events = ("", "time : event_id : object_type : object_name : description : status : fixed : sequence_number : object_id : copy_id : error_code");
    foreach my $event ( @{ $hs_data{events} } ) {
      my $time            = ( exists $event->{time} )            ? $event->{time}            : "";
      my $event_id        = ( exists $event->{event_id} )        ? $event->{event_id}        : "";
      my $object_type     = ( exists $event->{object_type} )     ? $event->{object_type}     : "";
      my $object_name     = ( exists $event->{object_name} )     ? $event->{object_name}     : "";
      my $description     = ( exists $event->{description} )     ? $event->{description}     : "";
      my $status          = ( exists $event->{status} )          ? $event->{status}          : "";
      my $fixed           = ( exists $event->{fixed} )           ? $event->{fixed}           : "";
      my $sequence_number = ( exists $event->{sequence_number} ) ? $event->{sequence_number} : "";
      my $object_id       = ( exists $event->{object_id} )       ? $event->{object_id}       : "";
      my $copy_id         = ( exists $event->{copy_id} )         ? $event->{copy_id}         : "";
      my $error_code      = ( exists $event->{error_code} )      ? $event->{error_code}      : "";

      push(@events, "$time : $event_id : $object_type : $object_name : $description : $status : $fixed : $sequence_number : $object_id : $copy_id : $error_code");
    }

    $main_reason .= "\n".join("\n", @events)."\n";
    #push(@hs, { "item_id" => $cfg->{'hostcfg_id'}, "status" => $hs_data{status}, "data" => $hs_data{reason}."\n".join("\n", @events)."\n" });
  }

  # add events to error message
  if ( exists $hs_data_subsystem{hs_data} && ref($hs_data_subsystem{hs_data}) eq "ARRAY" ) {
    my @events = ("", "section : id : name : status : description");
    foreach my $event ( @{ $hs_data_subsystem{hs_data} } ) {
      my $section     = ( exists $event->{section} )     ? $event->{section}     : "";
      my $id          = ( exists $event->{id} )          ? $event->{id}          : "";
      my $name        = ( exists $event->{name} )        ? $event->{name}        : "";
      my $status      = ( exists $event->{status} )      ? $event->{status}      : "";
      my $description = ( exists $event->{description} ) ? $event->{description} : "";

      push(@events, "$section : $id : $name : $status : $description");
    }

    $main_reason .= "\n".join("\n", @events)."\n";
    #push(@hs, { "item_id" => $cfg->{'hostcfg_id'}, "status" => $hs_data{status}, "data" => $hs_data{reason}."\n".join("\n", @events)."\n" });
  }

  push(@hs, { "item_id" => $cfg->{'hostcfg_id'}, "status" => $main_status, "data" => $main_reason });

  # send statuses
  my $rc = $xormon->saveStatus(\@hs);
  $logger->info("save health status: $rc");

  # save HS data
  my $rc_hs = $xormon->saveConfJSON( { $cfg->{'hostcfg_id'} => { "health_status_data" => encode_json(\%hs_data) } }, 1 );
  $logger->info("save health status table: $rc_hs");

  # save HS data subsystem
  my $rc_hs_subsys = $xormon->saveConfJSON( { $cfg->{'hostcfg_id'} => { "health_status_subsystem" => encode_json(\@{$hs_data_subsystem{hs_data}}) } }, 1 );
  $logger->info("save health status subsystem table: $rc_hs_subsys");

  return 1;
}

sub prepare_cap {
  my $data_in = shift;

  foreach my $timestamp ( sort { $a <=> $b } keys %{ $data_in } ) {
    if ( exists $data_in->{$timestamp}{storage} ) {
      foreach my $line_idx ( sort { $a <=> $b } keys %{ $data_in->{$timestamp}{storage} } ) {
        my $var = $data_in->{$timestamp}{storage}{$line_idx};

        if ( exists $var->{'Kapacitni vrstva'} && $var->{'Kapacitni vrstva'} ne '' && $var->{'Kapacitni vrstva'} ne '-' ) {
          #
          # TIER conf
          #
          my $id = lc( Xormon::create_hash_key($cfg->{'hostcfg_id'}."TIER".$var->{'Kapacitni vrstva'}) );
          # Architecture
          my %arch = (
            "item_id"   => $id,
            "label"     => $var->{'Kapacitni vrstva'},
            "hw_type"   => "swiz",
            "subsystem" => "tier",
            "parents"   => [$cfg->{'hostcfg_id'}],
            "hostcfg_id" => $cfg->{'hostcfg_id'}
          );
          if ( $var->{'Kapacitni vrstva'} eq "tier0_flash" || $var->{'Kapacitni vrstva'} eq "ssd" ) {
            $arch{label} = "Tier 0 Flash";
          }
          elsif ( $var->{'Kapacitni vrstva'} eq "tier1_flash" ) {
            $arch{label} = "Tier 1 Flash";
          }
          elsif ( $var->{'Kapacitni vrstva'} eq "tier_scm" ) {
            $arch{label} = "Tier SCM";
          }
          elsif ( $var->{'Kapacitni vrstva'} eq "tier_enterprise" || $var->{'Kapacitni vrstva'} eq "hdd" || $var->{'Kapacitni vrstva'} eq "enterprise" ) {
            $arch{label} = "Enterprise Disk";
          }
          elsif ( $var->{'Kapacitni vrstva'} eq "tier_nearline" || $var->{'Kapacitni vrstva'} eq "nearline" ) {
            $arch{label} = "Nearline Disk";
          }
          #push(@arch_tiers, \%arch);

          #
          # TIER perf (cap)
          #
          if ( exists $var->{'Hruba kapacita'} )                           { $capacity{tier}{$id}{raw_capacity_total}          = Xormon::formatNumberByType("int",Xormon::returnBytes($var->{'Hruba kapacita'},"GiB")); }
          if ( exists $var->{'Hruba pouzita kapacita'} )                   { $capacity{tier}{$id}{raw_capacity_used}           = Xormon::formatNumberByType("int",Xormon::returnBytes($var->{'Hruba pouzita kapacita'},"GiB")); }
          if ( exists $var->{'Hruba RAID volna kapacita'} )                { $capacity{tier}{$id}{raw_raid_capacity_free}      = Xormon::formatNumberByType("int",Xormon::returnBytes($var->{'Hruba RAID volna kapacita'},"GiB")); }
          if ( exists $var->{'Hruba RAID kapacita'} )                      { $capacity{tier}{$id}{raw_raid_capacity_total}     = Xormon::formatNumberByType("int",Xormon::returnBytes($var->{'Hruba RAID kapacita'},"GiB")); }
          if ( exists $var->{'Hruba pouzita snapshot kapacita'} )          { $capacity{tier}{$id}{raw_snapshot_capacity_used}  = Xormon::formatNumberByType("int",Xormon::returnBytes($var->{'Hruba pouzita snapshot kapacita'},"GiB")); }
          if ( exists $var->{'Hruba pouzita datova kapacita'} )            { $capacity{tier}{$id}{raw_data_capacity_used}      = Xormon::formatNumberByType("int",Xormon::returnBytes($var->{'Hruba pouzita datova kapacita'},"GiB")); }
          if ( exists $var->{'Hruba pouzita replikovana kapacita'} )       { $capacity{tier}{$id}{raw_replication_capacity_used} = Xormon::formatNumberByType("int",Xormon::returnBytes($var->{'Hruba pouzita replikovana kapacita'},"GiB")); }
          if ( exists $var->{'Formatovana RAID volna kapacita'} )          { $capacity{tier}{$id}{format_raid_capacity_free}   = Xormon::formatNumberByType("int",Xormon::returnBytes($var->{'Formatovana RAID volna kapacita'},"GiB")); }
          if ( exists $var->{'Formatovana RAID kapacita'} )                { $capacity{tier}{$id}{format_raid_capacity_total}  = Xormon::formatNumberByType("int",Xormon::returnBytes($var->{'Formatovana RAID kapacita'},"GiB")); }
          if ( exists $var->{'Formatovana pouzita replikovana kapacita'} ) { $capacity{tier}{$id}{format_replication_capacity_used} = Xormon::formatNumberByType("int",Xormon::returnBytes($var->{'Formatovana pouzita replikovana kapacita'},"GiB")); }
          if ( exists $var->{'Formatovana pouzita snapshot kapacita'} )    { $capacity{tier}{$id}{format_snapshot_capacity_used} = Xormon::formatNumberByType("int",Xormon::returnBytes($var->{'Formatovana pouzita snapshot kapacita'},"GiB")); }
          if ( exists $var->{'Formatovana pouzita datova kapacita'} )      { $capacity{tier}{$id}{format_data_capacity_used}   = Xormon::formatNumberByType("int",Xormon::returnBytes($var->{'Formatovana pouzita datova kapacita'},"GiB")); }
          if ( exists $var->{'Celkova efektivita'} )                       { $capacity{tier}{$id}{effective_capacity_total}    = Xormon::formatNumberByType("int",Xormon::returnBytes($var->{'Celkova efektivita'},"GiB")); }
          if ( exists $var->{'Uspora deduplikace'} )                       { $capacity{tier}{$id}{dedupe_saving}               = Xormon::formatNumberByType("int",Xormon::returnBytes($var->{'Uspora deduplikace'},"GiB")); }
          if ( exists $var->{'Uspora komprese'} )                          { $capacity{tier}{$id}{compression_saving}          = Xormon::formatNumberByType("int",Xormon::returnBytes($var->{'Uspora komprese'},"GiB")); }
          if ( exists $var->{'Uspora thin-provisioning'} )                 { $capacity{tier}{$id}{thin_provisioning}           = Xormon::formatNumberByType("int",Xormon::returnBytes($var->{'Uspora thin-provisioning'},"GiB")); }
          if ( exists $var->{'Spare kapacita'} )                           { $capacity{tier}{$id}{spare_capacity_total}        = Xormon::formatNumberByType("int",Xormon::returnBytes($var->{'Spare kapacita'},"GiB")); }
          #if ( exists $var->{'Hruba pouzita system kapacita'} )            { $capacity{tier}{$id}{raw_capacity_used} = $var->{'Hruba pouzita system kapacita'}; }
          #if ( exists $var->{'Formatovana pouzita system kapacita'} )      { $capacity{tier}{$id}{} = $var->{'Formatovana pouzita system kapacita'}; }

          if ( exists $capacity{tier}{$id}{raw_capacity_total} && Xormon::isdigit($capacity{tier}{$id}{raw_capacity_total}) && exists $capacity{tier}{$id}{raw_capacity_used} && Xormon::isdigit($capacity{tier}{$id}{raw_capacity_used}) ) {
            $capacity{tier}{$id}{raw_capacity_free} = Xormon::formatNumberByType("int",$capacity{tier}{$id}{raw_capacity_total} - $capacity{tier}{$id}{raw_capacity_used});
          }
          #if ( exists $capacity{tier}{$id}{raw_raid_capacity_total} && Xormon::isdigit($capacity{tier}{$id}{raw_raid_capacity_total}) && exists $capacity{tier}{$id}{raw_raid_capacity_free} && Xormon::isdigit($capacity{tier}{$id}{raw_raid_capacity_free}) ) {
          #  $capacity{tier}{$id}{raw_raid_capacity_used} = Xormon::formatNumberByType("int",$capacity{tier}{$id}{raw_raid_capacity_total} - $capacity{tier}{$id}{raw_raid_capacity_free});
          #}
          if ( exists $capacity{tier}{$id}{raw_data_capacity_used} ) {
            # same as in stor2rrd
            $capacity{tier}{$id}{raw_raid_capacity_used} = $capacity{tier}{$id}{raw_data_capacity_used};
          }
          if ( exists $capacity{tier}{$id}{format_raid_capacity_total} && Xormon::isdigit($capacity{tier}{$id}{format_raid_capacity_total}) && exists $capacity{tier}{$id}{format_raid_capacity_free} && Xormon::isdigit($capacity{tier}{$id}{format_raid_capacity_free}) ) {
            $capacity{tier}{$id}{format_raid_capacity_used} = Xormon::formatNumberByType("int",$capacity{tier}{$id}{format_raid_capacity_total} - $capacity{tier}{$id}{format_raid_capacity_free});
          }
        }
        else {
          #
          # DEVICE
          #
          my $id = $cfg->{'hostcfg_id'};

          if ( exists $var->{'Hruba kapacita'} )                           { $capacity{device}{$id}{raw_capacity_total}          = Xormon::formatNumberByType("int",Xormon::returnBytes($var->{'Hruba kapacita'},"GiB")); }
          if ( exists $var->{'Hruba pouzita kapacita'} )                   { $capacity{device}{$id}{raw_capacity_used}           = Xormon::formatNumberByType("int",Xormon::returnBytes($var->{'Hruba pouzita kapacita'},"GiB")); }
          if ( exists $var->{'Hruba RAID volna kapacita'} )                { $capacity{device}{$id}{raw_raid_capacity_free}      = Xormon::formatNumberByType("int",Xormon::returnBytes($var->{'Hruba RAID volna kapacita'},"GiB")); }
          if ( exists $var->{'Hruba RAID kapacita'} )                      { $capacity{device}{$id}{raw_raid_capacity_total}     = Xormon::formatNumberByType("int",Xormon::returnBytes($var->{'Hruba RAID kapacita'},"GiB")); }
          if ( exists $var->{'Hruba pouzita snapshot kapacita'} )          { $capacity{device}{$id}{raw_snapshot_capacity_used}  = Xormon::formatNumberByType("int",Xormon::returnBytes($var->{'Hruba pouzita snapshot kapacita'},"GiB")); }
          if ( exists $var->{'Hruba pouzita datova kapacita'} )            { $capacity{device}{$id}{raw_data_capacity_used}      = Xormon::formatNumberByType("int",Xormon::returnBytes($var->{'Hruba pouzita datova kapacita'},"GiB")); }
          if ( exists $var->{'Hruba pouzita replikovana kapacita'} )       { $capacity{device}{$id}{raw_replication_capacity_used} = Xormon::formatNumberByType("int",Xormon::returnBytes($var->{'Hruba pouzita replikovana kapacita'},"GiB")); }
          if ( exists $var->{'Formatovana RAID volna kapacita'} )          { $capacity{device}{$id}{format_raid_capacity_free}   = Xormon::formatNumberByType("int",Xormon::returnBytes($var->{'Formatovana RAID volna kapacita'},"GiB")); }
          if ( exists $var->{'Formatovana RAID kapacita'} )                { $capacity{device}{$id}{format_raid_capacity_total}  = Xormon::formatNumberByType("int",Xormon::returnBytes($var->{'Formatovana RAID kapacita'},"GiB")); }
          if ( exists $var->{'Formatovana pouzita replikovana kapacita'} ) { $capacity{device}{$id}{format_replication_capacity_used} = Xormon::formatNumberByType("int",Xormon::returnBytes($var->{'Formatovana pouzita replikovana kapacita'},"GiB")); }
          if ( exists $var->{'Formatovana pouzita snapshot kapacita'} )    { $capacity{device}{$id}{format_snapshot_capacity_used} = Xormon::formatNumberByType("int",Xormon::returnBytes($var->{'Formatovana pouzita snapshot kapacita'},"GiB")); }
          if ( exists $var->{'Formatovana pouzita datova kapacita'} )      { $capacity{device}{$id}{format_data_capacity_used}   = Xormon::formatNumberByType("int",Xormon::returnBytes($var->{'Formatovana pouzita datova kapacita'},"GiB")); }
          if ( exists $var->{'Celkova efektivita'} )                       { $capacity{device}{$id}{effective_capacity_total}    = Xormon::formatNumberByType("int",Xormon::returnBytes($var->{'Celkova efektivita'},"GiB")); }
          if ( exists $var->{'Uspora deduplikace'} )                       { $capacity{device}{$id}{dedupe_saving}               = Xormon::formatNumberByType("int",Xormon::returnBytes($var->{'Uspora deduplikace'},"GiB")); }
          if ( exists $var->{'Uspora komprese'} )                          { $capacity{device}{$id}{compression_saving}          = Xormon::formatNumberByType("int",Xormon::returnBytes($var->{'Uspora komprese'},"GiB")); }
          if ( exists $var->{'Uspora thin-provisioning'} )                 { $capacity{device}{$id}{thin_provisioning}           = Xormon::formatNumberByType("int",Xormon::returnBytes($var->{'Uspora thin-provisioning'},"GiB")); }
          if ( exists $var->{'Spare kapacita'} )                           { $capacity{device}{$id}{spare_capacity_total}        = Xormon::formatNumberByType("int",Xormon::returnBytes($var->{'Spare kapacita'},"GiB")); }
          #if ( exists $var->{'Hruba pouzita system kapacita'} )            { $capacity{device}{$id}{raw_capacity_used} = $var->{'Hruba pouzita system kapacita'}; }
          #if ( exists $var->{'Formatovana pouzita system kapacita'} )      { $capacity{device}{$id}{} = $var->{'Formatovana pouzita system kapacita'}; }

          if ( exists $capacity{device}{$id}{raw_capacity_total} && Xormon::isdigit($capacity{device}{$id}{raw_capacity_total}) && exists $capacity{device}{$id}{raw_capacity_used} && Xormon::isdigit($capacity{device}{$id}{raw_capacity_used}) ) {
            $capacity{device}{$id}{raw_capacity_free} = Xormon::formatNumberByType("int",$capacity{device}{$id}{raw_capacity_total} - $capacity{device}{$id}{raw_capacity_used});
          }
          #if ( exists $capacity{device}{$id}{raw_raid_capacity_total} && Xormon::isdigit($capacity{device}{$id}{raw_raid_capacity_total}) && exists $capacity{device}{$id}{raw_raid_capacity_free} && Xormon::isdigit($capacity{device}{$id}{raw_raid_capacity_free}) ) {
          #  $capacity{device}{$id}{raw_raid_capacity_used} = Xormon::formatNumberByType("int",$capacity{device}{$id}{raw_raid_capacity_total} - $capacity{device}{$id}{raw_raid_capacity_free});
          #}
          if ( exists $capacity{device}{$id}{raw_data_capacity_used} ) {
            # same as in stor2rrd
            $capacity{device}{$id}{raw_raid_capacity_used} = $capacity{device}{$id}{raw_data_capacity_used};
          }
          if ( exists $capacity{device}{$id}{format_raid_capacity_total} && Xormon::isdigit($capacity{device}{$id}{format_raid_capacity_total}) && exists $capacity{device}{$id}{format_raid_capacity_free} && Xormon::isdigit($capacity{device}{$id}{format_raid_capacity_free}) ) {
            $capacity{device}{$id}{format_raid_capacity_used} = Xormon::formatNumberByType("int",$capacity{device}{$id}{format_raid_capacity_total} - $capacity{device}{$id}{format_raid_capacity_free});
          }
        }

      }
    }

    #
    # POOL
    #
    if ( exists $data_in->{$timestamp}{pool} ) {
      foreach my $line_idx ( sort { $a <=> $b } keys %{ $data_in->{$timestamp}{pool} } ) {
        my $var = $data_in->{$timestamp}{pool}{$line_idx};

        if ( exists $var->{'Kapacitni vrstva'} && $var->{'Kapacitni vrstva'} eq '-' && exists $var->{'Cislo poolu'} && $var->{'Cislo poolu'} ne '' ) {
          my $id  = lc( Xormon::create_hash_key($cfg->{'hostcfg_id'}."pool".$var->{'Cislo poolu'}) );

          if ( exists $var->{'Hruba kapacita'} )                           { $capacity{pool}{$id}{raw_capacity_total}            = Xormon::formatNumberByType("int",Xormon::returnBytes($var->{'Hruba kapacita'},"GiB")); }
          if ( exists $var->{'Hruba pouzita kapacita'} )                   { $capacity{pool}{$id}{raw_capacity_used}             = Xormon::formatNumberByType("int",Xormon::returnBytes($var->{'Hruba pouzita kapacita'},"GiB")); }
          if ( exists $var->{'Hruba RAID volna kapacita'} )                { $capacity{pool}{$id}{raw_raid_capacity_free}        = Xormon::formatNumberByType("int",Xormon::returnBytes($var->{'Hruba RAID volna kapacita'},"GiB")); }
          if ( exists $var->{'Hruba RAID kapacita'} )                      { $capacity{pool}{$id}{raw_raid_capacity_total}       = Xormon::formatNumberByType("int",Xormon::returnBytes($var->{'Hruba RAID kapacita'},"GiB")); }
          if ( exists $var->{'Hruba pouzita snapshot kapacita'} )          { $capacity{pool}{$id}{raw_snapshot_capacity_used}    = Xormon::formatNumberByType("int",Xormon::returnBytes($var->{'Hruba pouzita snapshot kapacita'},"GiB")); }
          if ( exists $var->{'Hruba pouzita datova kapacita'} )            { $capacity{pool}{$id}{raw_data_capacity_used}        = Xormon::formatNumberByType("int",Xormon::returnBytes($var->{'Hruba pouzita datova kapacita'},"GiB")); }
          if ( exists $var->{'Hruba pouzita replikovana kapacita'} )       { $capacity{pool}{$id}{raw_replication_capacity_used} = Xormon::formatNumberByType("int",Xormon::returnBytes($var->{'Hruba pouzita replikovana kapacita'},"GiB")); }
          if ( exists $var->{'Hruba child pool kapacita'} )                { $capacity{pool}{$id}{raw_child_pool_capacity_used}  = Xormon::formatNumberByType("int",Xormon::returnBytes($var->{'Hruba child pool kapacita'},"GiB")); }

          if ( exists $var->{'Formatovana RAID volna kapacita'} )          { $capacity{pool}{$id}{format_raid_capacity_free}        = Xormon::formatNumberByType("int",Xormon::returnBytes($var->{'Formatovana RAID volna kapacita'},"GiB")); }
          if ( exists $var->{'Formatovana RAID kapacita'} )                { $capacity{pool}{$id}{format_raid_capacity_total}       = Xormon::formatNumberByType("int",Xormon::returnBytes($var->{'Formatovana RAID kapacita'},"GiB")); }
          if ( exists $var->{'Formatovana pouzita replikovana kapacita'} ) { $capacity{pool}{$id}{format_replication_capacity_used} = Xormon::formatNumberByType("int",Xormon::returnBytes($var->{'Formatovana pouzita replikovana kapacita'},"GiB")); }
          if ( exists $var->{'Formatovana pouzita snapshot kapacita'} )    { $capacity{pool}{$id}{format_snapshot_capacity_used}    = Xormon::formatNumberByType("int",Xormon::returnBytes($var->{'Formatovana pouzita snapshot kapacita'},"GiB")); }
          if ( exists $var->{'Formatovana pouzita datova kapacita'} )      { $capacity{pool}{$id}{format_data_capacity_used}        = Xormon::formatNumberByType("int",Xormon::returnBytes($var->{'Formatovana pouzita datova kapacita'},"GiB")); }
          if ( exists $var->{'Formatovana child pool kapacita'} )          { $capacity{pool}{$id}{format_child_pool_capacity_used}  = Xormon::formatNumberByType("int",Xormon::returnBytes($var->{'Formatovana child pool kapacita'},"GiB")); }

          if ( exists $var->{'Celkova efektivita'} )                       { $capacity{pool}{$id}{effective_capacity_total}    = Xormon::formatNumberByType("int",Xormon::returnBytes($var->{'Celkova efektivita'},"GiB")); }
          if ( exists $var->{'Uspora deduplikace'} )                       { $capacity{pool}{$id}{dedupe_saving}      = Xormon::formatNumberByType("int",Xormon::returnBytes($var->{'Uspora deduplikace'},"GiB")); }
          if ( exists $var->{'Uspora komprese'} )                          { $capacity{pool}{$id}{compression_saving} = Xormon::formatNumberByType("int",Xormon::returnBytes($var->{'Uspora komprese'},"GiB")); }
          if ( exists $var->{'Uspora thin-provisioning'} )                 { $capacity{pool}{$id}{thin_provisioning}  = Xormon::formatNumberByType("int",Xormon::returnBytes($var->{'Uspora thin-provisioning'},"GiB")); }
          if ( exists $var->{'Spare kapacita'} )                           { $capacity{pool}{$id}{spare_capacity_total}        = Xormon::formatNumberByType("int",Xormon::returnBytes($var->{'Spare kapacita'},"GiB")); }
          #if ( exists $var->{'Hruba pouzita system kapacita'} )            { $capacity{pool}{$id}{raw_capacity_used} = $var->{'Hruba pouzita system kapacita'}; }
          #if ( exists $var->{'Formatovana pouzita system kapacita'} )      { $capacity{pool}{$id}{} = $var->{'Formatovana pouzita system kapacita'}; }

          if ( exists $capacity{pool}{$id}{raw_capacity_total} && Xormon::isdigit($capacity{pool}{$id}{raw_capacity_total}) && exists $capacity{pool}{$id}{raw_capacity_used} && Xormon::isdigit($capacity{pool}{$id}{raw_capacity_used}) ) {
            $capacity{pool}{$id}{raw_capacity_free} = Xormon::formatNumberByType("int",$capacity{pool}{$id}{raw_capacity_total} - $capacity{pool}{$id}{raw_capacity_used});
          }
          #if ( exists $capacity{pool}{$id}{raw_raid_capacity_total} && Xormon::isdigit($capacity{pool}{$id}{raw_raid_capacity_total}) && exists $capacity{pool}{$id}{raw_raid_capacity_free} && Xormon::isdigit($capacity{pool}{$id}{raw_raid_capacity_free}) ) {
          #  $capacity{pool}{$id}{raw_raid_capacity_used} = Xormon::formatNumberByType("int",$capacity{pool}{$id}{raw_raid_capacity_total} - $capacity{pool}{$id}{raw_raid_capacity_free});
          #}
          if ( exists $capacity{pool}{$id}{raw_data_capacity_used} ) {
            # same as in stor2rrd
            $capacity{pool}{$id}{raw_raid_capacity_used} = $capacity{pool}{$id}{raw_data_capacity_used};
          }
          if ( exists $capacity{pool}{$id}{format_raid_capacity_total} && Xormon::isdigit($capacity{pool}{$id}{format_raid_capacity_total}) && exists $capacity{pool}{$id}{format_raid_capacity_free} && Xormon::isdigit($capacity{pool}{$id}{format_raid_capacity_free}) ) {
            $capacity{pool}{$id}{format_raid_capacity_used} = Xormon::formatNumberByType("int",$capacity{pool}{$id}{format_raid_capacity_total} - $capacity{pool}{$id}{format_raid_capacity_free});
          }

        }
      }
    }
  }

  return 1;
}

sub parse_cap {
  my $cap_file = shift;

  open( IN, "<$cap_file" ) || $logger->error( "Couldn't open file $cap_file $!" . __FILE__ . ":" . __LINE__ ) && return undef;
  my @lines = <IN>;
  close(IN);

  my %data_in;
  my $section    = "";
  my $act_header = "";
  my $stat_time  = "";

  my $line_idx = 0;
  foreach my $line (@lines) {
    chomp $line;
    $line_idx++;

    #print $line."\n";

    $line =~ s/^\s+//g;
    $line =~ s/\s+$//g;

    if ( $line =~ m/^----------/ )          { next; }

    if ( $line =~ m/^ULOZISTE/ )           { $section = "device";  next; }
    if ( $line =~ m/^Kapacita uloziste/ )  { $section = "storage"; next; }
    if ( $line =~ m/^Kapacita data pool/ ) { $section = "pool";    next; }
    if ( $line =~ m/^Kapacita Volumu/ )    { $section = "volume";  next; }

    if ( $line =~ m/^Jmeno uloziste,Kapacitni vrstva,/ ) { $act_header = $line; next; }
    if ( $line =~ m/^Cislo poolu,Jmeno poolu,/ )         { $act_header = $line; next; }
    if ( $line =~ m/^Cislo volumu,Jmeno volumu,/ )       { $act_header = $line; next; }

    # clear out type when empty line
    if ( $line =~ m/^$/ && $section ne "device" ) { $section = ""; $act_header = ""; }

    if ( $section eq "device" ) {
      #my ( $key, $value ) = split( /\s+/, $line );
      #if ( defined $key && $key ne '' && defined $value && $value ne '' ) {
      #  $data_in{$stat_time}{$section}{$key} = $value;
      #}
      if ( $line =~ m/^Date:\s+/ ) {
        # Date:           19.04.2022 16:37:33   --> cap file
        # Interval End:     2022-05-10 15:40:59 --> perf file
        $line =~ s/^Date:\s+//;
        my ( $date, $time ) = split( /\s+/, $line );
        my ( $day,  $month, $year ) = split( /\./, $date );
        my ( $hour, $min,   $sec )  = split( /:/,  $time );
        $stat_time = mktime( $sec, $min, $hour, $day, $month - 1, $year - 1900 );
        #print "$line : $stat_time : ".localtime($stat_time)."\n";
        $stat_time = int( $stat_time / $sample_rate ) * $sample_rate; # just set 5 minutes interval
      }
    }
    elsif ( defined $section && $section ne '' && defined $stat_time && $stat_time ne '' ) {
      $data_in{$stat_time}{$section}{$line_idx} = Xormon::parse_CSV_line_by_header(",",$act_header,$line);
    }
  }
  #print Dumper \%data_in;

  return \%data_in;
}

sub prepare_perf {
  my $data_in = shift;

  my %data_out;
  my %host_cluster;

  # load translator (id to uuid, etc.)
  my $translator;
  if ( -f "$wrkdir/translator.txt" ) {
    $translator = Xormon::read_json("$wrkdir/translator.txt");
  }

  # load child pools cfg
  my $child_pools;
  if ( -f "$wrkdir/child_pool.json" && Xormon::file_time_diff("$wrkdir/child_pool.json") < 14400 ) { # only if the file is no older than 4 hours
    $child_pools = Xormon::read_json("$wrkdir/child_pool.json");
  }

  # load volume groups info
  my $volume_groups;
  if ( -f "$wrkdir/volume_groups.json" && Xormon::file_time_diff("$wrkdir/volume_groups.jso") < 3599 ) { # load it only if the file is not older than an hour
    $volume_groups = Xormon::read_json("$wrkdir/volume_groups.json");
  }

  # load volume_snapshot
  my $volume_snapshot;
  if ( -f "$wrkdir/volume_snapshot.json" && Xormon::file_time_diff("$wrkdir/volume_groups.jso") < 3599 ) { # load it only if the file is not older than an hour
    $volume_snapshot = Xormon::read_json("$wrkdir/volume_snapshot.json");
  }

  # load volume_group_snapshot
  my $volume_group_snapshot;
  if ( -f "$wrkdir/volume_group_snapshot.json" && Xormon::file_time_diff("$wrkdir/volume_group_groups.jso") < 3599 ) { # load it only if the file is not older than an hour
    $volume_group_snapshot = Xormon::read_json("$wrkdir/volume_group_snapshot.json");
  }

  foreach my $timestamp ( sort { $a <=> $b } keys %{ $data_in } ) {
    $last_perf_timestamp = $timestamp;
    #
    # VOLUME
    #
    if ( exists $data_in->{$timestamp}{volume} ) {
      foreach my $line_idx ( sort { $a <=> $b } keys %{ $data_in->{$timestamp}{volume} } ) {
        my $var = $data_in->{$timestamp}{volume}{$line_idx};

        if ( exists $var->{'Volume ID'} && exists $translator->{volume}{ $var->{'Volume ID'} } ) {
          my $id = $translator->{volume}{ $var->{'Volume ID'} };

          if ( exists $var->{'Read IO Rate (IO/s)'} )     { $data_out{swiz}{volume}{$id}{$timestamp}{read_io}        = Xormon::formatNumberByType("float4",$var->{'Read IO Rate (IO/s)'}); }
          if ( exists $var->{'Write IO Rate (IO/s)'} )    { $data_out{swiz}{volume}{$id}{$timestamp}{write_io}       = Xormon::formatNumberByType("float4",$var->{'Write IO Rate (IO/s)'}); }
          if ( exists $var->{'Total IO Rate (IO/s)'} )    { $data_out{swiz}{volume}{$id}{$timestamp}{io_rate}        = Xormon::formatNumberByType("float4",$var->{'Total IO Rate (IO/s)'}); }
          if ( exists $var->{'Read Data Rate (KB/s)'} )   { $data_out{swiz}{volume}{$id}{$timestamp}{read}           = Xormon::formatNumberByType("float4",Xormon::returnBytes($var->{'Read Data Rate (KB/s)'},"kB")); }
          if ( exists $var->{'Write Data Rate (KB/s)'} )  { $data_out{swiz}{volume}{$id}{$timestamp}{write}          = Xormon::formatNumberByType("float4",Xormon::returnBytes($var->{'Write Data Rate (KB/s)'},"kB")); }
          if ( exists $var->{'Total Data Rate (KB/s)'} )  { $data_out{swiz}{volume}{$id}{$timestamp}{data_rate}      = Xormon::formatNumberByType("float4",Xormon::returnBytes($var->{'Total Data Rate (KB/s)'},"kB")); }
          if ( exists $var->{'Read Response Time (ms)'} ) { $data_out{swiz}{volume}{$id}{$timestamp}{resp_t_r}       = Xormon::formatNumberByType("float4",$var->{'Read Response Time (ms)'}); }
          if ( exists $var->{'Write Response Time (ms)'} ){ $data_out{swiz}{volume}{$id}{$timestamp}{resp_t_w}       = Xormon::formatNumberByType("float4",$var->{'Write Response Time (ms)'}); }

          my $vol_stats = $data_out{swiz}{volume}{$id}{$timestamp};

          # calculate resp_t
          if ( exists $vol_stats->{resp_t_r} && Xormon::isdigit($vol_stats->{resp_t_r}) && exists $vol_stats->{resp_t_w} && Xormon::isdigit($vol_stats->{resp_t_w}) && exists $vol_stats->{read_io} && Xormon::isdigit($vol_stats->{read_io}) && exists $vol_stats->{write_io} && Xormon::isdigit($vol_stats->{write_io}) ) {
            my $resp_t = Xormon::calculate_weighted_avg( [ { count => $vol_stats->{read_io}, value => $vol_stats->{resp_t_r} }, { count => $vol_stats->{write_io}, value => $vol_stats->{resp_t_w} } ] );
            if ( defined $resp_t ) { $data_out{swiz}{volume}{$id}{$timestamp}{resp_t} = Xormon::formatNumberByType("float4",$resp_t); }
          }
          # calculate block size
          if ( exists $vol_stats->{io_rate} && Xormon::isdigit($vol_stats->{io_rate}) && exists $vol_stats->{data_rate} ) {
            if ( $vol_stats->{io_rate} == 0 ) {
              $data_out{swiz}{volume}{$id}{$timestamp}{block_size} = 0;
            }
            else {
              $data_out{swiz}{volume}{$id}{$timestamp}{block_size} = Xormon::formatNumberByType("float4",$vol_stats->{data_rate} / $vol_stats->{io_rate});
            }
          }
          if ( exists $vol_stats->{read_io} && Xormon::isdigit($vol_stats->{read_io}) && exists $vol_stats->{read} ) {
            if ( $vol_stats->{read_io} == 0 ) {
              $data_out{swiz}{volume}{$id}{$timestamp}{block_size_r} = 0;
            }
            else {
              $data_out{swiz}{volume}{$id}{$timestamp}{block_size_r} = Xormon::formatNumberByType("float4",$vol_stats->{read} / $vol_stats->{read_io});
            }
          }
          if ( exists $vol_stats->{write_io} && Xormon::isdigit($vol_stats->{write_io}) && exists $vol_stats->{write} ) {
            if ( $vol_stats->{write_io} == 0 ) {
              $data_out{swiz}{volume}{$id}{$timestamp}{block_size_w} = 0;
            }
            else {
              $data_out{swiz}{volume}{$id}{$timestamp}{block_size_w} = Xormon::formatNumberByType("float4",$vol_stats->{write} / $vol_stats->{write_io});
            }
          }
          # find cache metrics
          if ( exists $data_in->{$timestamp}{"volume-cache"} ) {
            foreach my $cache_line_idx ( sort { $a <=> $b } keys %{ $data_in->{$timestamp}{"volume-cache"} } ) {
              my $cache_var = $data_in->{$timestamp}{"volume-cache"}{$cache_line_idx};

              if ( exists $cache_var->{'Volume ID'} && $cache_var->{'Volume ID'} eq $var->{'Volume ID'} ) {
                if ( exists $cache_var->{'Cache read hits (%)'} )    { $data_out{swiz}{volume}{$id}{$timestamp}{r_cache_hit} = Xormon::formatNumberByType("float4",$cache_var->{'Cache read hits (%)'}); }
                if ( exists $cache_var->{'Cache write hits (%)'} )   { $data_out{swiz}{volume}{$id}{$timestamp}{w_cache_hit} = Xormon::formatNumberByType("float4",$cache_var->{'Cache write hits (%)'}); }
                if ( exists $cache_var->{'Total cache usage (kB)'} ) { $data_out{swiz}{volume}{$id}{$timestamp}{cache_usage} = Xormon::formatNumberByType("float4",Xormon::returnBytes($cache_var->{'Total cache usage (kB)'},"kB")); }
                last;
              }
            }
          }
          # fing volume_snapshot capacity
          if ( exists $volume_snapshot->{$id} && ref($volume_snapshot->{$id}) eq "ARRAY" ) {
            foreach my $snap_var (@{ $volume_snapshot->{$id} }) {
              if ( exists $snap_var->{snapshot_name} && exists $snap_var->{written_capacity_bytes} ) {
                if ( exists $data_out{swiz}{volume}{$id}{$timestamp}{snapshot_capacity_used} ) {
                  $data_out{swiz}{volume}{$id}{$timestamp}{snapshot_capacity_used} += $snap_var->{written_capacity_bytes};
                }
                else {
                  $data_out{swiz}{volume}{$id}{$timestamp}{snapshot_capacity_used} = $snap_var->{written_capacity_bytes};
                }
              }
            }
          }

          #
          # add volume uuid to pool
          #
          if ( exists $var->{'Managed Disk Group ID'} ) {
            # there can be 2 or more pools separated by a space
            # if there is a child pool, then we need to add also its parent pool

            #
            # find all pool IDs (parent, child)
            #
            my %discovered_pools;
            if ( $var->{'Managed Disk Group ID'} =~ m/\s+/ ) {
              foreach my $pool_id ( split(/\s+/, $var->{'Managed Disk Group ID'}) ) {
                if ( exists $child_pools->{$pool_id} ) {
                  $discovered_pools{child_pool}{$pool_id} = $pool_id;

                  if ( exists $child_pools->{$pool_id}{parent_pool_id} ) {
                    # add also parent pool ID
                    $discovered_pools{parent_pool}{ $child_pools->{$pool_id}{parent_pool_id} } = $child_pools->{$pool_id}{parent_pool_id} ;
                  }
                  else {
                    $logger->error("volume_id=$id, child_pool_id=$pool_id : parent pool not found!");
                  }
                }
                else {
                  $discovered_pools{parent_pool}{$pool_id} = $pool_id;
                }
              }
            }
            else {
              my $pool_id = $var->{'Managed Disk Group ID'};
              if ( exists $child_pools->{$pool_id} ) {
                $discovered_pools{child_pool}{$pool_id} = $pool_id;

                if ( exists $child_pools->{$pool_id}{parent_pool_id} ) {
                  # add also parent pool ID
                  $discovered_pools{parent_pool}{ $child_pools->{$pool_id}{parent_pool_id} } = $child_pools->{$pool_id}{parent_pool_id} ;
                }
                else {
                  $logger->error("volume_id=$id, child_pool_id=$pool_id : parent pool not found!");
                }
              }
              else {
                $discovered_pools{parent_pool}{$pool_id} = $pool_id;
              }
            }

            #
            # add volume ID to all discovered pools
            #
            if ( exists $discovered_pools{parent_pool} ) {
              my $parent_pool_count = scalar keys %{ $discovered_pools{parent_pool} };

              foreach my $pool_id ( sort keys %{ $discovered_pools{parent_pool} } ) {
                $data_in->{$timestamp}{pool}{$pool_id}{type} = "parent_pool";
                $data_in->{$timestamp}{pool}{$pool_id}{volumes}{$id}{parent_pool_count} = $parent_pool_count;
              }

              if ( exists $discovered_pools{child_pool} ) {
                my $child_pool_count = scalar keys %{ $discovered_pools{child_pool} };

                foreach my $pool_id ( sort keys %{ $discovered_pools{child_pool} } ) {
                  $data_in->{$timestamp}{pool}{$pool_id}{type} = "child_pool";
                  $data_in->{$timestamp}{pool}{$pool_id}{volumes}{$id}{child_pool_count}  = $child_pool_count;
                  $data_in->{$timestamp}{pool}{$pool_id}{volumes}{$id}{parent_pool_count} = $parent_pool_count;
                }
              }
            }
          }

          #
          # add volume uuid to IO group
          #
          if ( exists $var->{'IO Group ID'} ) {
            push( @{ $data_in->{$timestamp}{'io_group'}{ $var->{'IO Group ID'} }{volumes} }, $id );
          }

          #
          # capacity
          #
          if ( exists $var->{'Volume ID'} ) {
            my $vol_id = $var->{'Volume ID'};

            if ( $vol_id eq "0000" ) {
              $vol_id = 0;
            }
            else {
              $vol_id =~ s/^[0]*//;
            }

            if ( exists $capacity{volume_capacity}{$vol_id} ) {
              my $cap_var = $capacity{volume_capacity}{$vol_id};

              if ( exists $cap_var->{'logical used capacity (GB)'} && exists $cap_var->{'logical free capacity (GB)'} ) {
                $data_out{swiz}{volume}{$id}{$timestamp}{logical_capacity_used}  = Xormon::formatNumberByType("int",Xormon::returnBytes($cap_var->{'logical used capacity (GB)'},"GiB"));
                $data_out{swiz}{volume}{$id}{$timestamp}{logical_capacity_free}  = Xormon::formatNumberByType("int",Xormon::returnBytes($cap_var->{'logical free capacity (GB)'},"GiB"));
                $data_out{swiz}{volume}{$id}{$timestamp}{logical_capacity_total} = $data_out{swiz}{volume}{$id}{$timestamp}{logical_capacity_used} + $data_out{swiz}{volume}{$id}{$timestamp}{logical_capacity_free};

                if ( $data_out{swiz}{volume}{$id}{$timestamp}{logical_capacity_total} > 0 ) {
                  $data_out{swiz}{volume}{$id}{$timestamp}{logical_capacity_used_percent} = $data_out{swiz}{volume}{$id}{$timestamp}{logical_capacity_used} / ( $data_out{swiz}{volume}{$id}{$timestamp}{logical_capacity_total} / 100 );
                }
              }
              if ( exists $cap_var->{'logical provisioned capacity (GB)'} ) {
                $data_out{swiz}{volume}{$id}{$timestamp}{logical_capacity_provisioned} = Xormon::formatNumberByType("int",Xormon::returnBytes($cap_var->{'logical provisioned capacity (GB)'},"GiB"));
                $data_out{swiz}{volume}{$id}{$timestamp}{capacity_total}               = $data_out{swiz}{volume}{$id}{$timestamp}{logical_capacity_provisioned};
              }
              if ( exists $cap_var->{'logical real capacity (GB)'} ) {
                $data_out{swiz}{volume}{$id}{$timestamp}{logical_capacity_real} = Xormon::formatNumberByType("int",Xormon::returnBytes($cap_var->{'logical real capacity (GB)'},"GiB"));
                $data_out{swiz}{volume}{$id}{$timestamp}{capacity_used}         = $data_out{swiz}{volume}{$id}{$timestamp}{logical_capacity_real};
              }
              if ( exists $cap_var->{'thin savings (GB)'} ) {
                $data_out{swiz}{volume}{$id}{$timestamp}{thin_saving_bytes} = Xormon::formatNumberByType("int",Xormon::returnBytes($cap_var->{'thin savings (GB)'},"GiB"));
                $data_out{swiz}{volume}{$id}{$timestamp}{capacity_free}     = $data_out{swiz}{volume}{$id}{$timestamp}{thin_saving_bytes};
              }
              if ( exists $data_out{swiz}{volume}{$id}{$timestamp}{capacity_total} && $data_out{swiz}{volume}{$id}{$timestamp}{capacity_total} ne '0' && exists $data_out{swiz}{volume}{$id}{$timestamp}{capacity_used} ) {
                $data_out{swiz}{volume}{$id}{$timestamp}{capacity_used_percent} = $data_out{swiz}{volume}{$id}{$timestamp}{capacity_used} / ( $data_out{swiz}{volume}{$id}{$timestamp}{capacity_total} / 100 );
              }
              if ( exists $cap_var->{'used_capacity_before_reduction (GB)'} ) {
                $data_out{swiz}{volume}{$id}{$timestamp}{logical_capacity_used_before_reduction} = Xormon::formatNumberByType("int",Xormon::returnBytes($cap_var->{'used_capacity_before_reduction (GB)'},"GiB"));
              }

              #'volume id' => '3',
              #'volume name' => 'PB_test_thin_volcopy',
              #'pool id' => '1',
              #'pool name' => 'pool01_child1',
              #'volume copy id' => '0',
              #'space efficient copy active' => 'yes',
              #'data reduction active' => 'no',
              #'sw compression active' => 'no',

              #'used_capacity_before_reduction (GB)' => '0.000',

              #'TIER-SCM used capacity (GB)' => '0.000',
              #'TIER-Enterprise used capacity (GB)' => '0.000',
              #'TIER-Nearline used capacity (GB)' => '0.000',
              #'TIER-1-Flash used capacity (GB)' => '0.216',
              #'TIER-0-Flash used capacity (GB)' => '0.000',

              #'overallocation (perc)' => '463.000',
              #'thin savings (GB)' => '0.784',
              #'sw compression savings (GB)' => '0.000',

              #'logical used capacity (GB)' => '0.001',
              #'logical free capacity (GB)' => '0.215',
              #'logical real capacity (GB)' => '0.216'
              #'logical provisioned capacity (GB)' => '1.000',
            }
          }

        }
      }
    }

    #
    # check if there are some pools which do not have assigned volumes, if so add them to have at least capacity metrics for them
    #
    if ( exists $data_in->{$timestamp}{"pool-cap"} ) {
      foreach ( sort { $a <=> $b } keys %{ $data_in->{$timestamp}{"pool-cap"} } ) {
        my $pool_var = $data_in->{$timestamp}{"pool-cap"}{$_};
        if ( exists $pool_var->{id} && exists $pool_var->{type} ) {
          # add this pool only if it has not yet been discovered (has no volumes assigned)
          unless ( exists $data_in->{$timestamp}{pool}{$pool_var->{id}} ) {
            if ( $pool_var->{'type'} eq "parent" ) {
              $data_in->{$timestamp}{pool}{$pool_var->{id}}{type} = "parent_pool";
            }
            elsif ( $pool_var->{'type'} eq "child_thick" || $pool_var->{'type'} eq "child_quotaless" ) {
              $data_in->{$timestamp}{pool}{$pool_var->{id}}{type} = "child_pool";
            }
          }
        }
      }
    }

    #
    # VOLUME_COPY
    #
    if ( exists $capacity{volume_copy} ) {
      foreach my $volume_id ( sort keys %{ $capacity{volume_copy} } ) {
        foreach my $volume_copy_id ( sort keys %{ $capacity{volume_copy}{$volume_id} } ) {
          my $var = $capacity{volume_copy}{$volume_id}{$volume_copy_id};

          if ( exists $var->{item_id} ) {
            if ( exists $var->{'logical used capacity (GB)'} && exists $var->{'logical free capacity (GB)'} ) {
              $data_out{swiz}{volume_copy}{$var->{item_id}}{$timestamp}{logical_capacity_used}  = Xormon::formatNumberByType("int",Xormon::returnBytes($var->{'logical used capacity (GB)'},"GiB"));
              $data_out{swiz}{volume_copy}{$var->{item_id}}{$timestamp}{logical_capacity_free}  = Xormon::formatNumberByType("int",Xormon::returnBytes($var->{'logical free capacity (GB)'},"GiB"));
              $data_out{swiz}{volume_copy}{$var->{item_id}}{$timestamp}{logical_capacity_total} = $data_out{swiz}{volume_copy}{$var->{item_id}}{$timestamp}{logical_capacity_used} + $data_out{swiz}{volume_copy}{$var->{item_id}}{$timestamp}{logical_capacity_free};

              if ( $data_out{swiz}{volume_copy}{$var->{item_id}}{$timestamp}{logical_capacity_total} > 0 ) {
                $data_out{swiz}{volume_copy}{$var->{item_id}}{$timestamp}{logical_capacity_used_percent} = $data_out{swiz}{volume_copy}{$var->{item_id}}{$timestamp}{logical_capacity_used} / ( $data_out{swiz}{volume_copy}{$var->{item_id}}{$timestamp}{logical_capacity_total} / 100 );
              }
            }
            if ( exists $var->{'logical provisioned capacity (GB)'} ) {
              $data_out{swiz}{volume_copy}{$var->{item_id}}{$timestamp}{logical_capacity_provisioned} = Xormon::formatNumberByType("int",Xormon::returnBytes($var->{'logical provisioned capacity (GB)'},"GiB"));
              $data_out{swiz}{volume_copy}{$var->{item_id}}{$timestamp}{capacity_total}               = $data_out{swiz}{volume_copy}{$var->{item_id}}{$timestamp}{logical_capacity_provisioned};
            }
            if ( exists $var->{'logical real capacity (GB)'} ) {
              $data_out{swiz}{volume_copy}{$var->{item_id}}{$timestamp}{logical_capacity_real} = Xormon::formatNumberByType("int",Xormon::returnBytes($var->{'logical real capacity (GB)'},"GiB"));
              $data_out{swiz}{volume_copy}{$var->{item_id}}{$timestamp}{capacity_used}         = $data_out{swiz}{volume_copy}{$var->{item_id}}{$timestamp}{logical_capacity_real};
            }
            if ( exists $var->{'thin savings (GB)'} ) {
              $data_out{swiz}{volume_copy}{$var->{item_id}}{$timestamp}{thin_saving_bytes} = Xormon::formatNumberByType("int",Xormon::returnBytes($var->{'thin savings (GB)'},"GiB"));
              $data_out{swiz}{volume_copy}{$var->{item_id}}{$timestamp}{capacity_free}     = $data_out{swiz}{volume_copy}{$var->{item_id}}{$timestamp}{thin_saving_bytes};
            }
            if ( exists $data_out{swiz}{volume_copy}{$var->{item_id}}{$timestamp}{capacity_total} && $data_out{swiz}{volume_copy}{$var->{item_id}}{$timestamp}{capacity_total} ne '0' && exists $data_out{swiz}{volume_copy}{$var->{item_id}}{$timestamp}{capacity_used} ) {
              $data_out{swiz}{volume_copy}{$var->{item_id}}{$timestamp}{capacity_used_percent} = $data_out{swiz}{volume_copy}{$var->{item_id}}{$timestamp}{capacity_used} / ( $data_out{swiz}{volume_copy}{$var->{item_id}}{$timestamp}{capacity_total} / 100 );
            }
            if ( exists $var->{'used_capacity_before_reduction (GB)'} ) {
              $data_out{swiz}{volume_copy}{$var->{item_id}}{$timestamp}{logical_capacity_used_before_reduction} = Xormon::formatNumberByType("int",Xormon::returnBytes($var->{'used_capacity_before_reduction (GB)'},"GiB"));
            }
          }
        }
      }
    }

    #
    # POOL
    #
    if ( exists $data_in->{$timestamp}{pool} ) {
      if ( exists $cfg->{debug_pool_stats} && $cfg->{debug_pool_stats} eq "1" ) {
        $logger->info( Dumper \%{ $data_in->{$timestamp}{pool} } );
      }

      foreach my $pool_id ( sort { $a <=> $b } keys %{ $data_in->{$timestamp}{pool} } ) {
        my $var = $data_in->{$timestamp}{pool}{$pool_id};
        my $id  = lc( Xormon::create_hash_key($cfg->{'hostcfg_id'}."pool".$pool_id) );

        my $child_pool = 0;

        # calculate data from the assigned volumes stats
        #
        my @met_aggregate    = ("io_rate","read_io","write_io","read","write","data_rate");
        my @met_weighted_avg = ( { count_key => 'read_io', value_key => 'resp_t_r' }, { count_key => 'write_io', value_key => 'resp_t_w' }, { count_key => 'io_rate', value_key => 'resp_t' } );

        my $values2avg;
        my $values2weighted_avg;

        if ( exists $var->{type} && $var->{type} eq "child_pool" ) { $child_pool = 1; }

        if ( exists $var->{'volumes'} ) {

          my @volume_list = ();
          foreach my $volume_id ( keys %{ $var->{'volumes'} } ) {
            push(@volume_list, $volume_id);

            # Stretched Cluster: volume is mirrored to 2 parent pools
            # if the volume has 2 parent pools, the read operation must be split in half.
            # the volume write data to both parent pools, but read data only from one of them (we cannot determine from which pool)
            my $divider = 1;
            if ( exists $var->{'volumes'}{$volume_id}{parent_pool_count} && $var->{'volumes'}{$volume_id}{parent_pool_count} > 1 ) {
              $divider = $var->{'volumes'}{$volume_id}{parent_pool_count};
            }

            if ( exists $cfg->{debug_pool_stats} && $cfg->{debug_pool_stats} eq "1" ) {
              $logger->info("Pool stats: $pool_id:$id --> volume=$volume_id, divider=$divider");
            }

            if ( exists $data_out{swiz}{volume}{$volume_id} && exists $data_out{swiz}{volume}{$volume_id}{$timestamp} ) { # must be like this
              # aggregate stats
              foreach my $met_act ( @met_aggregate ) {
                if ( exists $data_out{swiz}{volume}{$volume_id}{$timestamp}{$met_act} ) {
                  if ( $divider > 1 && $met_act =~ m/read/ ) {
                    if ( exists $data_out{swiz}{pool}{$id}{$timestamp}{$met_act} ) {
                      $data_out{swiz}{pool}{$id}{$timestamp}{$met_act} += $data_out{swiz}{volume}{$volume_id}{$timestamp}{$met_act} / $divider;
                    }
                    else {
                      $data_out{swiz}{pool}{$id}{$timestamp}{$met_act} = $data_out{swiz}{volume}{$volume_id}{$timestamp}{$met_act} / $divider;
                    }

                    # it's necessary to subtract half of the read value from total
                    if ( $met_act eq "read_io" && exists $data_out{swiz}{pool}{$id}{$timestamp}{io_rate} ) {
                      $data_out{swiz}{pool}{$id}{$timestamp}{io_rate} -= $data_out{swiz}{volume}{$volume_id}{$timestamp}{$met_act} - ( $data_out{swiz}{volume}{$volume_id}{$timestamp}{$met_act} / $divider );
                    }
                    if ( $met_act eq "read" && exists $data_out{swiz}{pool}{$id}{$timestamp}{data_rate} ) {
                      $data_out{swiz}{pool}{$id}{$timestamp}{data_rate} -= $data_out{swiz}{volume}{$volume_id}{$timestamp}{$met_act} - ( $data_out{swiz}{volume}{$volume_id}{$timestamp}{$met_act} / $divider )
                    }
                  }
                  else {
                    if ( exists $data_out{swiz}{pool}{$id}{$timestamp}{$met_act} ) {
                      $data_out{swiz}{pool}{$id}{$timestamp}{$met_act} += $data_out{swiz}{volume}{$volume_id}{$timestamp}{$met_act};
                    }
                    else {
                      $data_out{swiz}{pool}{$id}{$timestamp}{$met_act} = $data_out{swiz}{volume}{$volume_id}{$timestamp}{$met_act};
                    }
                  }
                }
              }
              # weighted avg stats
              foreach my $met_act ( @met_weighted_avg ) {
                if ( exists $data_out{swiz}{volume}{$volume_id}{$timestamp}{ $met_act->{count_key} } && exists $data_out{swiz}{volume}{$volume_id}{$timestamp}{ $met_act->{value_key} } ) {
                  if ( $divider > 1 && $met_act->{count_key} =~ m/read/ ) {
                    push(@{ $values2weighted_avg->{ $met_act->{value_key} } }, { count => ( $data_out{swiz}{volume}{$volume_id}{$timestamp}{ $met_act->{count_key} } / $divider ), value => $data_out{swiz}{volume}{$volume_id}{$timestamp}{ $met_act->{value_key} } } );
                  }
                  else {
                    push(@{ $values2weighted_avg->{ $met_act->{value_key} } }, { count => $data_out{swiz}{volume}{$volume_id}{$timestamp}{ $met_act->{count_key} }, value => $data_out{swiz}{volume}{$volume_id}{$timestamp}{ $met_act->{value_key} } } );
                  }
                }
              }
            }
          }

          # calculate weighted avg
          foreach my $met_act ( @met_weighted_avg ) {
            if ( exists $values2weighted_avg->{ $met_act->{value_key} } ) {
              my $value = Xormon::calculate_weighted_avg($values2weighted_avg->{ $met_act->{value_key} });
              if ( defined $value ) { $data_out{swiz}{pool}{$id}{$timestamp}{ $met_act->{value_key} } = $value; }
            }
          }
          # calculate block size
          if ( exists $data_out{swiz}{pool}{$id}{$timestamp}{io_rate} && exists $data_out{swiz}{pool}{$id}{$timestamp}{data_rate} ) {
            if ( $data_out{swiz}{pool}{$id}{$timestamp}{io_rate} == 0 ) {
              $data_out{swiz}{pool}{$id}{$timestamp}{block_size} = 0;
            }
            else {
              $data_out{swiz}{pool}{$id}{$timestamp}{block_size} = $data_out{swiz}{pool}{$id}{$timestamp}{data_rate} / $data_out{swiz}{pool}{$id}{$timestamp}{io_rate};
            }
          }
          if ( exists $data_out{swiz}{pool}{$id}{$timestamp}{read_io} && exists $data_out{swiz}{pool}{$id}{$timestamp}{read} ) {
            if ( $data_out{swiz}{pool}{$id}{$timestamp}{read_io} == 0 ) {
              $data_out{swiz}{pool}{$id}{$timestamp}{block_size_r} = 0;
            }
            else {
              $data_out{swiz}{pool}{$id}{$timestamp}{block_size_r} = $data_out{swiz}{pool}{$id}{$timestamp}{read} / $data_out{swiz}{pool}{$id}{$timestamp}{read_io};
            }
          }
          if ( exists $data_out{swiz}{pool}{$id}{$timestamp}{write_io} && exists $data_out{swiz}{pool}{$id}{$timestamp}{write} ) {
            if ( $data_out{swiz}{pool}{$id}{$timestamp}{write_io} == 0 ) {
              $data_out{swiz}{pool}{$id}{$timestamp}{block_size_w} = 0;
            }
            else {
              $data_out{swiz}{pool}{$id}{$timestamp}{block_size_w} = $data_out{swiz}{pool}{$id}{$timestamp}{write} / $data_out{swiz}{pool}{$id}{$timestamp}{write_io};
            }
          }
          # format aggregated values
          foreach my $metric_key ( sort keys %{ $data_out{swiz}{pool}{$id}{$timestamp} } ) {
            $data_out{swiz}{pool}{$id}{$timestamp}{$metric_key} = Xormon::formatNumberByType("float4",$data_out{swiz}{pool}{$id}{$timestamp}{$metric_key});
          }

        }

        if ( $child_pool ) {
          #
          # child_pool_capacity
          #
          if ( exists $capacity{child_pool_capacity}{$pool_id} ) {
            my $cap_var = $capacity{child_pool_capacity}{$pool_id};

            if ( exists $cap_var->{'logical free capacity (TB)'} )  { $data_out{swiz}{pool}{$id}{$timestamp}{logical_capacity_free}  = Xormon::formatNumberByType("int",Xormon::returnBytes($cap_var->{'logical free capacity (TB)'},"TiB")); }
            if ( exists $cap_var->{'logical used capacity (TB)'} )  { $data_out{swiz}{pool}{$id}{$timestamp}{logical_capacity_used}  = Xormon::formatNumberByType("int",Xormon::returnBytes($cap_var->{'logical used capacity (TB)'},"TiB")); }
            if ( exists $cap_var->{'logical capacity (TB)'} ) {
              $data_out{swiz}{pool}{$id}{$timestamp}{logical_capacity_total} = Xormon::formatNumberByType("int",Xormon::returnBytes($cap_var->{'logical capacity (TB)'},"TiB"));
            }
            # logical_capacity_used_percent
            if ( exists $data_out{swiz}{pool}{$id}{$timestamp}{logical_capacity_total} && $data_out{swiz}{pool}{$id}{$timestamp}{logical_capacity_total} ne '0' && exists $data_out{swiz}{pool}{$id}{$timestamp}{logical_capacity_used} ) {
              $data_out{swiz}{pool}{$id}{$timestamp}{logical_capacity_used_percent} = $data_out{swiz}{pool}{$id}{$timestamp}{logical_capacity_used} / ( $data_out{swiz}{pool}{$id}{$timestamp}{logical_capacity_total} / 100 );
            }
            # thin savings (%)
            if ( exists $cap_var->{'thin savings'} ) { $data_out{swiz}{pool}{$id}{$timestamp}{thin_saving} = $cap_var->{'thin savings'}; }
            # 'sw compression ratio'
            if ( exists $cap_var->{'sw compression ratio'} ) { $data_out{swiz}{pool}{$id}{$timestamp}{sw_compression_ratio} = $cap_var->{'sw compression ratio'}; }
            if ( exists $cap_var->{'sw compression savings'} ) { $data_out{swiz}{pool}{$id}{$timestamp}{sw_compression_saving} = $cap_var->{'sw compression savings'}; }
            # 'data deduplication capacity ratio'
            if ( exists $cap_var->{'data deduplication capacity ratio'} ) { $data_out{swiz}{pool}{$id}{$timestamp}{dedupe_ratio} = $cap_var->{'data deduplication capacity ratio'}; }
            # 'logical provisioned capacity (TB)'
            if ( exists $cap_var->{'logical provisioned capacity (TB)'} ) { $data_out{swiz}{pool}{$id}{$timestamp}{logical_capacity_provisioned} = Xormon::formatNumberByType("int",Xormon::returnBytes($cap_var->{'logical provisioned capacity (TB)'},"TiB")); }
            # 'logical overprovisioned capacity (TB)'
            if ( exists $cap_var->{'logical overprovisioned capacity (TB)'} ) { $data_out{swiz}{pool}{$id}{$timestamp}{logical_capacity_overprovisioned} = Xormon::formatNumberByType("int",Xormon::returnBytes($cap_var->{'logical overprovisioned capacity (TB)'},"TiB")); }
            if ( exists $cap_var->{'overallocation'} ) { $data_out{swiz}{pool}{$id}{$timestamp}{"capacity_overallocation_percent"} = $cap_var->{'overallocation'}; }
            if ( exists $cap_var->{'total savings'} )  { $data_out{swiz}{pool}{$id}{$timestamp}{"total_saving"}                    = $cap_var->{'total savings'}; }

            #
            # child_pool_tier
            #
            if ( exists $tiers{child_pool}{$pool_id} ) {
              foreach my $tier_name ( sort keys %{ $tiers{child_pool}{$pool_id} } ) {
                my $tier_var = $tiers{child_pool}{$pool_id}{$tier_name};

                if ( exists $tier_var->{'used capacity (TB)'} && Xormon::isdigit($tier_var->{'used capacity (TB)'}) && $tier_var->{'used capacity (TB)'} > 0 ) {
                  my $tier_id = lc( Xormon::create_hash_key($cfg->{'hostcfg_id'}."child_pool_tier"."$pool_id-$tier_name") );

                  $data_out{swiz}{child_pool_tier}{$tier_id}{$timestamp}{logical_capacity_used}  = Xormon::formatNumberByType("int",Xormon::returnBytes($tier_var->{'used capacity (TB)'},"TiB"));
                }
              }
            }

          }
        }
        else {
          #
          # parent_pool_capacity
          #
          if ( exists $capacity{parent_pool_capacity}{$pool_id} ) {
            my $cap_var = $capacity{parent_pool_capacity}{$pool_id};

            if ( exists $cap_var->{'physical capacity (TB)'} )      { $data_out{swiz}{pool}{$id}{$timestamp}{capacity_total} = Xormon::formatNumberByType("int",Xormon::returnBytes($cap_var->{'physical capacity (TB)'},"TiB")); }
            if ( exists $cap_var->{'physical free capacity (TB)'} ) { $data_out{swiz}{pool}{$id}{$timestamp}{capacity_free}  = Xormon::formatNumberByType("int",Xormon::returnBytes($cap_var->{'physical free capacity (TB)'},"TiB")); }
            if ( exists $cap_var->{'physical used capacity (TB)'} ) { $data_out{swiz}{pool}{$id}{$timestamp}{capacity_used}  = Xormon::formatNumberByType("int",Xormon::returnBytes($cap_var->{'physical used capacity (TB)'},"TiB")); }
            if ( exists $cap_var->{'logical free capacity (TB)'} )  { $data_out{swiz}{pool}{$id}{$timestamp}{logical_capacity_free}  = Xormon::formatNumberByType("int",Xormon::returnBytes($cap_var->{'logical free capacity (TB)'},"TiB")); }
            if ( exists $cap_var->{'logical used capacity (TB)'} )  { $data_out{swiz}{pool}{$id}{$timestamp}{logical_capacity_used}  = Xormon::formatNumberByType("int",Xormon::returnBytes($cap_var->{'logical used capacity (TB)'},"TiB")); }
            if ( exists $cap_var->{'logical capacity (TB)'} ) {
              $data_out{swiz}{pool}{$id}{$timestamp}{logical_capacity_total} = Xormon::formatNumberByType("int",Xormon::returnBytes($cap_var->{'logical capacity (TB)'},"TiB"));
            }
            # child pool capacity (TB)
            if ( exists $cap_var->{'child pool capacity (TB)'} )  { $data_out{swiz}{pool}{$id}{$timestamp}{child_pool_capacity_total} = Xormon::formatNumberByType("int",Xormon::returnBytes($cap_var->{'child pool capacity (TB)'},"TiB")); }

            # capacity_used_percent
            if ( exists $data_out{swiz}{pool}{$id}{$timestamp}{capacity_total} && $data_out{swiz}{pool}{$id}{$timestamp}{capacity_total} ne '0' && exists $data_out{swiz}{pool}{$id}{$timestamp}{capacity_used} ) {
              $data_out{swiz}{pool}{$id}{$timestamp}{capacity_used_percent} = $data_out{swiz}{pool}{$id}{$timestamp}{capacity_used} / ( $data_out{swiz}{pool}{$id}{$timestamp}{capacity_total} / 100 );
            }
            # logical_capacity_used_percent
            if ( exists $data_out{swiz}{pool}{$id}{$timestamp}{logical_capacity_total} && $data_out{swiz}{pool}{$id}{$timestamp}{logical_capacity_total} ne '0' && exists $data_out{swiz}{pool}{$id}{$timestamp}{logical_capacity_used} ) {
              $data_out{swiz}{pool}{$id}{$timestamp}{logical_capacity_used_percent} = $data_out{swiz}{pool}{$id}{$timestamp}{logical_capacity_used} / ( $data_out{swiz}{pool}{$id}{$timestamp}{logical_capacity_total} / 100 );
            }
            # thin savings (%)
            if ( exists $cap_var->{'thin savings'} ) { $data_out{swiz}{pool}{$id}{$timestamp}{thin_saving} = $cap_var->{'thin savings'}; }
            # 'hw compression ratio'
            if ( exists $cap_var->{'hw compression ratio'} ) { $data_out{swiz}{pool}{$id}{$timestamp}{hw_compression_ratio} = $cap_var->{'hw compression ratio'}; }
            if ( exists $cap_var->{'hw compression savings'} ) { $data_out{swiz}{pool}{$id}{$timestamp}{hw_compression_saving} = $cap_var->{'hw compression savings'}; }
            # 'sw compression ratio'
            if ( exists $cap_var->{'sw compression ratio'} ) { $data_out{swiz}{pool}{$id}{$timestamp}{sw_compression_ratio} = $cap_var->{'sw compression ratio'}; }
            if ( exists $cap_var->{'sw compression savings'} ) { $data_out{swiz}{pool}{$id}{$timestamp}{sw_compression_saving} = $cap_var->{'sw compression savings'}; }
            # 'data deduplication capacity ratio'
            if ( exists $cap_var->{'data deduplication capacity ratio'} ) { $data_out{swiz}{pool}{$id}{$timestamp}{dedupe_ratio} = $cap_var->{'data deduplication capacity ratio'}; }
            # capacity_oversubscr, capacity_oversubscr_percent
            if ( exists $data_out{swiz}{pool}{$id}{$timestamp}{capacity_total} && $data_out{swiz}{pool}{$id}{$timestamp}{capacity_total} ne '0' && exists $data_out{swiz}{pool}{$id}{$timestamp}{logical_capacity_total} ) {
              if ( $data_out{swiz}{pool}{$id}{$timestamp}{capacity_total} < $data_out{swiz}{pool}{$id}{$timestamp}{logical_capacity_total} ) {
                $data_out{swiz}{pool}{$id}{$timestamp}{capacity_oversubscr}         = $data_out{swiz}{pool}{$id}{$timestamp}{logical_capacity_total} - $data_out{swiz}{pool}{$id}{$timestamp}{capacity_total};
                $data_out{swiz}{pool}{$id}{$timestamp}{capacity_oversubscr_percent} = ( $data_out{swiz}{pool}{$id}{$timestamp}{logical_capacity_total} / $data_out{swiz}{pool}{$id}{$timestamp}{capacity_total} ) * 100;
              }
              else {
                $data_out{swiz}{pool}{$id}{$timestamp}{capacity_oversubscr}         = 0;
                $data_out{swiz}{pool}{$id}{$timestamp}{capacity_oversubscr_percent} = 0;
              }
            }

            if ( exists $cap_var->{'overallocation'} )                     { $data_out{swiz}{pool}{$id}{$timestamp}{"capacity_overallocation_percent"} = $cap_var->{'overallocation'}; }
            if ( exists $cap_var->{'data deduplication capacity saving'} ) { $data_out{swiz}{pool}{$id}{$timestamp}{"dedupe_saving_percent"}           = $cap_var->{'data deduplication capacity saving'}; }
            if ( exists $cap_var->{'total savings'} )                      { $data_out{swiz}{pool}{$id}{$timestamp}{"total_saving"}            = $cap_var->{'total savings'}; }
            if ( exists $cap_var->{'logical provisioned capacity (TB)'} ) {
              $data_out{swiz}{pool}{$id}{$timestamp}{logical_capacity_provisioned} = Xormon::formatNumberByType("int",Xormon::returnBytes($cap_var->{'logical provisioned capacity (TB)'},"TiB"));
              # virtual capacity = provisioned capacity (IBM: lsmdiskgrp virtual_capacity)
              $data_out{swiz}{pool}{$id}{$timestamp}{virtual_capacity_total} = $data_out{swiz}{pool}{$id}{$timestamp}{logical_capacity_provisioned};
            }
            if ( exists $cap_var->{'logical overprovisioned capacity (TB)'} ) { $data_out{swiz}{pool}{$id}{$timestamp}{logical_capacity_overprovisioned} = Xormon::formatNumberByType("int",Xormon::returnBytes($cap_var->{'logical overprovisioned capacity (TB)'},"TiB")); }

            #
            # pool_tier
            #
            if ( exists $tiers{pool}{$pool_id} ) {
              foreach my $tier_name ( sort keys %{ $tiers{pool}{$pool_id} } ) {
                my $tier_var = $tiers{pool}{$pool_id}{$tier_name};

                if ( exists $tier_var->{'mdisk count'} && Xormon::isdigit($tier_var->{'mdisk count'}) && $tier_var->{'mdisk count'} > 0 ) {
                  my $tier_id = lc( Xormon::create_hash_key($cfg->{'hostcfg_id'}."pool_tier"."$pool_id-$tier_name") );

                  if ( exists $tier_var->{'free capacity (TB)'} ) { $data_out{swiz}{pool_tier}{$tier_id}{$timestamp}{logical_capacity_free}  = Xormon::formatNumberByType("int",Xormon::returnBytes($tier_var->{'free capacity (TB)'},"TiB")); }
                  if ( exists $tier_var->{'capacity (TB)'} )      { $data_out{swiz}{pool_tier}{$tier_id}{$timestamp}{logical_capacity_total} = Xormon::formatNumberByType("int",Xormon::returnBytes($tier_var->{'capacity (TB)'},"TiB")); }

                  # logical_capacity_used, logical_capacity_used_percent
                  if ( exists $data_out{swiz}{pool_tier}{$tier_id}{$timestamp}{logical_capacity_total} && exists $data_out{swiz}{pool_tier}{$tier_id}{$timestamp}{logical_capacity_free} ) {
                    $data_out{swiz}{pool_tier}{$tier_id}{$timestamp}{logical_capacity_used} = $data_out{swiz}{pool_tier}{$tier_id}{$timestamp}{logical_capacity_total} - $data_out{swiz}{pool_tier}{$tier_id}{$timestamp}{logical_capacity_free};
                    if ( $data_out{swiz}{pool_tier}{$tier_id}{$timestamp}{logical_capacity_total} > 0 ) {
                      $data_out{swiz}{pool_tier}{$tier_id}{$timestamp}{logical_capacity_used_percent} = $data_out{swiz}{pool_tier}{$tier_id}{$timestamp}{logical_capacity_used} / ( $data_out{swiz}{pool_tier}{$tier_id}{$timestamp}{logical_capacity_total} / 100 );
                    }
                  }
                }
              }
            }

          }
        }

        #
        # CHILD POOL
        #
        if ( $child_pool ) {
          my $new_id = lc( Xormon::create_hash_key($cfg->{'hostcfg_id'}."child_pool".$pool_id) );
          $data_out{swiz}{child_pool}{$new_id} = $data_out{swiz}{pool}{$id};
          delete $data_out{swiz}{pool}{$id};
        }

      }
    }

    #
    # IO_GROUP
    #
    if ( exists $data_in->{$timestamp}{io_group} ) {
      foreach my $id ( sort { $a <=> $b } keys %{ $data_in->{$timestamp}{io_group} } ) {
        my $var = $data_in->{$timestamp}{io_group}{$id};
        my $id  = lc( Xormon::create_hash_key($cfg->{'hostcfg_id'}."io_group".$id) );

        # calculate data from the assigned volumes stats
        #
        #my @met_aggregate    = ("io_rate","read_io","write_io","read","write","data_rate","cache_usage");
        #my @met_avg          = ("r_cache_hit","w_cache_hit");
        my @met_aggregate    = ("io_rate","read_io","write_io","read","write","data_rate");
        my @met_weighted_avg = ( { count_key => 'read_io', value_key => 'resp_t_r' }, { count_key => 'write_io', value_key => 'resp_t_w' }, { count_key => 'io_rate', value_key => 'resp_t' } );

        my $values2avg;
        my $values2weighted_avg;

        if ( exists $var->{'volumes'} && ref($var->{'volumes'}) eq "ARRAY" ) {
          foreach my $volume_id ( @{ $var->{'volumes'} } ) {
            if ( exists $data_out{swiz}{volume}{$volume_id} && exists $data_out{swiz}{volume}{$volume_id}{$timestamp} ) { # must be like this
              # aggregate stats
              foreach my $met_act ( @met_aggregate ) {
                if ( exists $data_out{swiz}{volume}{$volume_id}{$timestamp}{$met_act} && Xormon::isdigit($data_out{swiz}{volume}{$volume_id}{$timestamp}{$met_act}) ) {
                  if ( exists $data_out{swiz}{io_group}{$id}{$timestamp}{$met_act} ) {
                    $data_out{swiz}{io_group}{$id}{$timestamp}{$met_act} += $data_out{swiz}{volume}{$volume_id}{$timestamp}{$met_act};
                  }
                  else {
                    $data_out{swiz}{io_group}{$id}{$timestamp}{$met_act} = $data_out{swiz}{volume}{$volume_id}{$timestamp}{$met_act};
                  }
                }
              }
              ## avg stats
              #foreach my $met_act ( @met_avg ) {
              #  if ( exists $data_out{swiz}{volume}{$volume_id}{$timestamp}{$met_act} ) {
              #    push(@{ $values2avg->{$met_act} }, $data_out{swiz}{volume}{$volume_id}{$timestamp}{$met_act});
              #  }
              #}
              # weighted avg stats
              foreach my $met_act ( @met_weighted_avg ) {
                if ( exists $data_out{swiz}{volume}{$volume_id}{$timestamp}{ $met_act->{count_key} } && exists $data_out{swiz}{volume}{$volume_id}{$timestamp}{ $met_act->{value_key} } ) {
                  push(@{ $values2weighted_avg->{ $met_act->{value_key} } }, { count => $data_out{swiz}{volume}{$volume_id}{$timestamp}{ $met_act->{count_key} }, value => $data_out{swiz}{volume}{$volume_id}{$timestamp}{ $met_act->{value_key} } } );
                }
              }
            }
          }
        }

        ## calculate avg
        #foreach my $met_act ( @met_avg ) {
        #  if ( exists $values2avg->{ $met_act } ) {
        #    my $value = Xormon::calculate_avg($values2avg->{ $met_act });
        #    #print "$met_act = $value\n";
        #    if ( defined $value ) { $data_out{swiz}{io_group}{$id}{$timestamp}{ $met_act } = $value; }
        #  }
        #}
        # calculate weighted avg
        foreach my $met_act ( @met_weighted_avg ) {
          if ( exists $values2weighted_avg->{ $met_act->{value_key} } ) {
            my $value = Xormon::calculate_weighted_avg($values2weighted_avg->{ $met_act->{value_key} });
            #print "$met_act->{value_key} = $value\n";
            if ( defined $value ) { $data_out{swiz}{io_group}{$id}{$timestamp}{ $met_act->{value_key} } = $value; }
          }
        }
        # format aggregated values
        foreach my $metric_key ( sort keys %{ $data_out{swiz}{io_group}{$id}{$timestamp} } ) {
          #if ( $metric_key =~ m/^resp_t/ || $metric_key =~ m/_cache_hit$/ ) {
          #  $data_out{swiz}{io_group}{$id}{$timestamp}{$metric_key} = Xormon::formatNumberByType("float4",$data_out{swiz}{io_group}{$id}{$timestamp}{$metric_key});
          #}
          #else {
          #  $data_out{swiz}{io_group}{$id}{$timestamp}{$metric_key} = Xormon::formatNumberByType("float4",$data_out{swiz}{io_group}{$id}{$timestamp}{$metric_key});
          #}
          $data_out{swiz}{io_group}{$id}{$timestamp}{$metric_key} = Xormon::formatNumberByType("float4",$data_out{swiz}{io_group}{$id}{$timestamp}{$metric_key});
        }
      }
    }

    #
    # volume groups
    #
    if ( exists $volume_groups->{volume_groups} ) {
      foreach my $id ( sort keys %{ $volume_groups->{volume_groups} } ) {
        my $var = $volume_groups->{volume_groups}{$id};

        # calculate data from the assigned volumes stats
        #
        my @met_aggregate    = ("io_rate","read_io","write_io","read","write","data_rate");
        my @met_weighted_avg = ( { count_key => 'read_io', value_key => 'resp_t_r' }, { count_key => 'write_io', value_key => 'resp_t_w' }, { count_key => 'io_rate', value_key => 'resp_t' } );

        my $values2avg;
        my $values2weighted_avg;

        if ( exists $var->{'volumes'} ) {
          foreach my $volume_id ( sort keys %{ $var->{'volumes'} } ) {
            if ( exists $data_out{swiz}{volume}{$volume_id} && exists $data_out{swiz}{volume}{$volume_id}{$timestamp} ) { # must be like this
              # aggregate stats
              foreach my $met_act ( @met_aggregate ) {
                if ( exists $data_out{swiz}{volume}{$volume_id}{$timestamp}{$met_act} && Xormon::isdigit($data_out{swiz}{volume}{$volume_id}{$timestamp}{$met_act}) ) {
                  if ( exists $data_out{swiz}{volume_group}{$id}{$timestamp}{$met_act} ) {
                    $data_out{swiz}{volume_group}{$id}{$timestamp}{$met_act} += $data_out{swiz}{volume}{$volume_id}{$timestamp}{$met_act};
                  }
                  else {
                    $data_out{swiz}{volume_group}{$id}{$timestamp}{$met_act} = $data_out{swiz}{volume}{$volume_id}{$timestamp}{$met_act};
                  }
                }
              }
              # weighted avg stats
              foreach my $met_act ( @met_weighted_avg ) {
                if ( exists $data_out{swiz}{volume}{$volume_id}{$timestamp}{ $met_act->{count_key} } && exists $data_out{swiz}{volume}{$volume_id}{$timestamp}{ $met_act->{value_key} } ) {
                  push(@{ $values2weighted_avg->{ $met_act->{value_key} } }, { count => $data_out{swiz}{volume}{$volume_id}{$timestamp}{ $met_act->{count_key} }, value => $data_out{swiz}{volume}{$volume_id}{$timestamp}{ $met_act->{value_key} } } );
                }
              }
            }
          }
        }

        # calculate weighted avg
        foreach my $met_act ( @met_weighted_avg ) {
          if ( exists $values2weighted_avg->{ $met_act->{value_key} } ) {
            my $value = Xormon::calculate_weighted_avg($values2weighted_avg->{ $met_act->{value_key} });
            if ( defined $value ) { $data_out{swiz}{volume_group}{$id}{$timestamp}{ $met_act->{value_key} } = $value; }
          }
        }
        # format aggregated values
        foreach my $metric_key ( sort keys %{ $data_out{swiz}{volume_group}{$id}{$timestamp} } ) {
          $data_out{swiz}{volume_group}{$id}{$timestamp}{$metric_key} = Xormon::formatNumberByType("float4",$data_out{swiz}{volume_group}{$id}{$timestamp}{$metric_key});
        }
        # fing volume_snapshot capacity
        if ( exists $volume_group_snapshot->{$id} && ref($volume_group_snapshot->{$id}) eq "ARRAY" ) {
          foreach my $snap_var (@{ $volume_group_snapshot->{$id} }) {
            if ( exists $snap_var->{name} ) {
              if ( exists $snap_var->{protection_written_capacity_bytes} ) {
                if ( exists $data_out{swiz}{volume_group}{$id}{$timestamp}{snapshot_capacity_used} ) {
                  $data_out{swiz}{volume_group}{$id}{$timestamp}{snapshot_capacity_used} += $snap_var->{protection_written_capacity_bytes};
                }
                else {
                  $data_out{swiz}{volume_group}{$id}{$timestamp}{snapshot_capacity_used} = $snap_var->{protection_written_capacity_bytes};
                }
              }
              if ( exists $snap_var->{protection_provisioned_capacity_bytes} ) {
                if ( exists $data_out{swiz}{volume_group}{$id}{$timestamp}{snapshot_capacity_allocated} ) {
                  $data_out{swiz}{volume_group}{$id}{$timestamp}{snapshot_capacity_allocated} += $snap_var->{protection_provisioned_capacity_bytes};
                }
                else {
                  $data_out{swiz}{volume_group}{$id}{$timestamp}{snapshot_capacity_allocated} = $snap_var->{protection_provisioned_capacity_bytes};
                }
              }
            }
          }
        }

      }
    }

    #
    # volume_snapshot
    #
    foreach my $volume_item_id (sort keys %{ $volume_snapshot } ) {
      if ( ref($volume_snapshot->{$volume_item_id}) eq "ARRAY" ) {
        foreach my $snap_var ( @{ $volume_snapshot->{$volume_item_id} } ) {
          if ( exists $snap_var->{snapshot_id} && exists $snap_var->{written_capacity_bytes} ) {
            my $id = lc( Xormon::create_hash_key($cfg->{'hostcfg_id'}."volume_snapshot".$volume_item_id."-".$snap_var->{snapshot_id}) );
            $data_out{swiz}{volume_snapshot}{$id}{$timestamp}{snapshot_capacity_used} = $snap_var->{written_capacity_bytes};
          }
        }
      }
    }


    #
    # DEVICE
    #
    if ( exists $data_out{swiz}{volume} ) {
      my $id = $cfg->{'hostcfg_id'};

      # calculate data from the volumes stats
      #
      my @met_aggregate    = ("io_rate","read_io","write_io","read","write","data_rate","cache_usage");
      my @met_avg          = ("r_cache_hit","w_cache_hit");
      my @met_weighted_avg = ( { count_key => 'read_io', value_key => 'resp_t_r' }, { count_key => 'write_io', value_key => 'resp_t_w' }, { count_key => 'io_rate', value_key => 'resp_t' } );

      my $values2avg;
      my $values2weighted_avg;

      foreach my $volume_id ( %{ $data_out{swiz}{volume} } ) {
        if ( exists $data_out{swiz}{volume}{$volume_id} && exists $data_out{swiz}{volume}{$volume_id}{$timestamp} ) { # must be like this
          # aggregate stats
          foreach my $met_act ( @met_aggregate ) {
            if ( exists $data_out{swiz}{volume}{$volume_id}{$timestamp}{$met_act} && Xormon::isdigit($data_out{swiz}{volume}{$volume_id}{$timestamp}{$met_act}) ) {
              if ( exists $data_out{swiz}{device}{$id}{$timestamp}{$met_act} ) {
                $data_out{swiz}{device}{$id}{$timestamp}{$met_act} += $data_out{swiz}{volume}{$volume_id}{$timestamp}{$met_act};
              }
              else {
                $data_out{swiz}{device}{$id}{$timestamp}{$met_act} = $data_out{swiz}{volume}{$volume_id}{$timestamp}{$met_act};
              }
            }
          }
          # avg stats
          foreach my $met_act ( @met_avg ) {
            if ( exists $data_out{swiz}{volume}{$volume_id}{$timestamp}{$met_act} ) {
              push(@{ $values2avg->{$met_act} }, $data_out{swiz}{volume}{$volume_id}{$timestamp}{$met_act});
            }
          }
          # weighted avg stats
          foreach my $met_act ( @met_weighted_avg ) {
            if ( exists $data_out{swiz}{volume}{$volume_id}{$timestamp}{ $met_act->{count_key} } && exists $data_out{swiz}{volume}{$volume_id}{$timestamp}{ $met_act->{value_key} } ) {
              push(@{ $values2weighted_avg->{ $met_act->{value_key} } }, { count => $data_out{swiz}{volume}{$volume_id}{$timestamp}{ $met_act->{count_key} }, value => $data_out{swiz}{volume}{$volume_id}{$timestamp}{ $met_act->{value_key} } } );
            }
          }
        }
      }

      # calculate avg
      foreach my $met_act ( @met_avg ) {
        if ( exists $values2avg->{ $met_act } ) {
          my $value = Xormon::calculate_avg($values2avg->{ $met_act });
          if ( defined $value ) { $data_out{swiz}{device}{$id}{$timestamp}{ $met_act } = $value; }
        }
      }
      # calculate weighted avg
      foreach my $met_act ( @met_weighted_avg ) {
        if ( exists $values2weighted_avg->{ $met_act->{value_key} } ) {
          my $value = Xormon::calculate_weighted_avg($values2weighted_avg->{ $met_act->{value_key} });
          if ( defined $value ) { $data_out{swiz}{device}{$id}{$timestamp}{ $met_act->{value_key} } = $value; }
        }
      }
      # format aggregated values
      foreach my $metric_key ( sort keys %{ $data_out{swiz}{device}{$id}{$timestamp} } ) {
        $data_out{swiz}{device}{$id}{$timestamp}{$metric_key} = Xormon::formatNumberByType("float4",$data_out{swiz}{device}{$id}{$timestamp}{$metric_key});
      }

      # capacity
      if ( exists $capacity{device} ) {
        my $cap_var = $capacity{device};

        if ( exists $cap_var->{'physical capacity (TB)'} )      { $data_out{swiz}{device}{$id}{$timestamp}{capacity_total} = Xormon::formatNumberByType("int",Xormon::returnBytes($cap_var->{'physical capacity (TB)'},"TiB")); }
        if ( exists $cap_var->{'physical free capacity (TB)'} ) { $data_out{swiz}{device}{$id}{$timestamp}{capacity_free}  = Xormon::formatNumberByType("int",Xormon::returnBytes($cap_var->{'physical free capacity (TB)'},"TiB")); }
        if ( exists $cap_var->{'physical used capacity (TB)'} ) { $data_out{swiz}{device}{$id}{$timestamp}{capacity_used}  = Xormon::formatNumberByType("int",Xormon::returnBytes($cap_var->{'physical used capacity (TB)'},"TiB")); }
        if ( exists $cap_var->{'logical free capacity (TB)'} )  { $data_out{swiz}{device}{$id}{$timestamp}{logical_capacity_free}  = Xormon::formatNumberByType("int",Xormon::returnBytes($cap_var->{'logical free capacity (TB)'},"TiB")); }
        if ( exists $cap_var->{'logical used capacity (TB)'} )  { $data_out{swiz}{device}{$id}{$timestamp}{logical_capacity_used}  = Xormon::formatNumberByType("int",Xormon::returnBytes($cap_var->{'logical used capacity (TB)'},"TiB")); }
        if ( exists $cap_var->{'logical capacity (TB)'} ) {
          $data_out{swiz}{device}{$id}{$timestamp}{logical_capacity_total} = Xormon::formatNumberByType("int",Xormon::returnBytes($cap_var->{'logical capacity (TB)'},"TiB"));
        }
        # child pool capacity (TB)
        if ( exists $cap_var->{'child pool capacity (TB)'} )  { $data_out{swiz}{device}{$id}{$timestamp}{child_pool_capacity_total} = Xormon::formatNumberByType("int",Xormon::returnBytes($cap_var->{'child pool capacity (TB)'},"TiB")); }

        # capacity_used_percent
        if ( exists $data_out{swiz}{device}{$id}{$timestamp}{capacity_total} && $data_out{swiz}{device}{$id}{$timestamp}{capacity_total} ne '0' && exists $data_out{swiz}{device}{$id}{$timestamp}{capacity_used} ) {
          $data_out{swiz}{device}{$id}{$timestamp}{capacity_used_percent} = $data_out{swiz}{device}{$id}{$timestamp}{capacity_used} / ( $data_out{swiz}{device}{$id}{$timestamp}{capacity_total} / 100 );
        }
        # logical_capacity_used_percent
        if ( exists $data_out{swiz}{device}{$id}{$timestamp}{logical_capacity_total} && $data_out{swiz}{device}{$id}{$timestamp}{logical_capacity_total} ne '0' && exists $data_out{swiz}{device}{$id}{$timestamp}{logical_capacity_used} ) {
          $data_out{swiz}{device}{$id}{$timestamp}{logical_capacity_used_percent} = $data_out{swiz}{device}{$id}{$timestamp}{logical_capacity_used} / ( $data_out{swiz}{device}{$id}{$timestamp}{logical_capacity_total} / 100 );
        }
        # thin savings (%)
        if ( exists $cap_var->{'thin savings'} ) { $data_out{swiz}{device}{$id}{$timestamp}{thin_saving} = $cap_var->{'thin savings'}; }
        # 'hw compression ratio'
        if ( exists $cap_var->{'hw compression ratio'} )   { $data_out{swiz}{device}{$id}{$timestamp}{hw_compression_ratio} = $cap_var->{'hw compression ratio'}; }
        if ( exists $cap_var->{'hw compression savings'} ) { $data_out{swiz}{device}{$id}{$timestamp}{hw_compression_saving} = $cap_var->{'hw compression savings'}; }
        # 'sw compression ratio'
        if ( exists $cap_var->{'sw compression ratio'} )   { $data_out{swiz}{device}{$id}{$timestamp}{sw_compression_ratio} = $cap_var->{'sw compression ratio'}; }
        if ( exists $cap_var->{'sw compression savings'} ) { $data_out{swiz}{device}{$id}{$timestamp}{sw_compression_saving} = $cap_var->{'sw compression savings'}; }
        # 'data deduplication capacity ratio'
        if ( exists $cap_var->{'data deduplication capacity ratio'} ) { $data_out{swiz}{device}{$id}{$timestamp}{dedupe_ratio} = $cap_var->{'data deduplication capacity ratio'}; }
        # capacity_oversubscr, capacity_oversubscr_percent
        if ( exists $data_out{swiz}{device}{$id}{$timestamp}{capacity_total} && $data_out{swiz}{device}{$id}{$timestamp}{capacity_total} ne '0' && exists $data_out{swiz}{device}{$id}{$timestamp}{logical_capacity_total} ) {
          if ( $data_out{swiz}{device}{$id}{$timestamp}{capacity_total} < $data_out{swiz}{device}{$id}{$timestamp}{logical_capacity_total} ) {
            $data_out{swiz}{device}{$id}{$timestamp}{capacity_oversubscr}         = $data_out{swiz}{device}{$id}{$timestamp}{logical_capacity_total} - $data_out{swiz}{device}{$id}{$timestamp}{capacity_total};
            $data_out{swiz}{device}{$id}{$timestamp}{capacity_oversubscr_percent} = ( $data_out{swiz}{device}{$id}{$timestamp}{logical_capacity_total} / $data_out{swiz}{device}{$id}{$timestamp}{capacity_total} ) * 100;
          }
          else {
            $data_out{swiz}{device}{$id}{$timestamp}{capacity_oversubscr}         = 0;
            $data_out{swiz}{device}{$id}{$timestamp}{capacity_oversubscr_percent} = 0;
          }
        }
        if ( exists $cap_var->{'logical provisioned capacity (TB)'} ) {
          $data_out{swiz}{device}{$id}{$timestamp}{logical_capacity_provisioned} = Xormon::formatNumberByType("int",Xormon::returnBytes($cap_var->{'logical provisioned capacity (TB)'},"TiB"));
          # virtual capacity = provisioned capacity (IBM: lsmdiskgrp virtual_capacity)
          $data_out{swiz}{device}{$id}{$timestamp}{virtual_capacity_total} = $data_out{swiz}{device}{$id}{$timestamp}{logical_capacity_provisioned};
        }
        if ( exists $cap_var->{'logical overprovisioned capacity (TB)'} ) { $data_out{swiz}{device}{$id}{$timestamp}{logical_capacity_overprovisioned} = Xormon::formatNumberByType("int",Xormon::returnBytes($cap_var->{'logical overprovisioned capacity (TB)'},"TiB")); }
        if ( exists $cap_var->{'overallocation'} )                     { $data_out{swiz}{device}{$id}{$timestamp}{"capacity_overallocation_percent"} = $cap_var->{'overallocation'}; }
        if ( exists $cap_var->{'data deduplication capacity saving'} ) { $data_out{swiz}{device}{$id}{$timestamp}{"dedupe_saving_percent"}           = $cap_var->{'data deduplication capacity saving'}; }
        if ( exists $cap_var->{'total savings'} )                      { $data_out{swiz}{device}{$id}{$timestamp}{"total_saving"}                    = $cap_var->{'total savings'}; }
      }

    }

    #
    # NODE (CPU-NODE)
    #
    if ( exists $data_in->{$timestamp}{'cpu-node'} ) {
      foreach my $line_idx ( sort { $a <=> $b } keys %{ $data_in->{$timestamp}{'cpu-node'} } ) {
        my $var = $data_in->{$timestamp}{'cpu-node'}{$line_idx};
        #print Dumper $var;

        if ( exists $var->{'Node'} && exists $translator->{'cpu-node'}{ $var->{'Node'} } ) {
          my $id = $translator->{'cpu-node'}{ $var->{'Node'} };

          #if ( exists $var->{'CPU Busy'}                      && Xormon::isdigit($var->{'CPU Busy'}) )                      { $data_out{SWIZ}{'node'}{$id}{$timestamp}{'bussy'}    = $var->{'CPU Busy'}; } # unused
          #if ( exists $var->{'CPU Limited'}                   && Xormon::isdigit($var->{'CPU Limited'}) )                   { $data_out{swiz}{'node'}{$id}{$timestamp}{'lim'}      = $var->{'CPU Limited'}; } # unused
          if ( exists $var->{'CPU Utilization - System'} )      { $data_out{swiz}{'node'}{$id}{$timestamp}{'cpu_system'}   = Xormon::formatNumberByType("float4",$var->{'CPU Utilization - System'}); }
          if ( exists $var->{'CPU Utilization - Compression'} ) { $data_out{swiz}{'node'}{$id}{$timestamp}{'cpu_compress'} = Xormon::formatNumberByType("float4",$var->{'CPU Utilization - Compression'}); }
        }
      }
    }

    #
    # PORT
    #
    if ( exists $data_in->{$timestamp}{'port'} ) {
      my $ports;
      my $port_idx = 0;
      foreach my $line_idx ( sort { $a <=> $b } keys %{ $data_in->{$timestamp}{'port'} } ) {
        my $var = $data_in->{$timestamp}{'port'}{$line_idx};
        #print Dumper $var; next;

        if ( exists $var->{'Port'} && $var->{'Port'} ne '' ) {
          my $id = lc( Xormon::create_hash_key($cfg->{'hostcfg_id'}."port".$var->{'Port'}) );

          $port_idx++;
          $ports->{ $var->{'Port'} }{id} = $id;
          if ( exists $var->{'Port type'} ) {
            $ports->{ $var->{'Port'} }{port_type} = $var->{'Port type'};

            # stats available only for FC ports
            if ( $var->{'Port type'} eq "FC" ) {
              if ( exists $var->{'Invalid CRC Count'} )                   { $data_out{swiz}{port}{$id}{$timestamp}{'crc'} = Xormon::formatNumberByType("float4",$var->{'Invalid CRC Count'}); }
              if ( exists $var->{'Zero b2b / Delayed Transmission (%)'} ) { $data_out{swiz}{port}{$id}{$timestamp}{'b2b'} = Xormon::formatNumberByType("float4",$var->{'Zero b2b / Delayed Transmission (%)'}); }
            }
          }

          if ( exists $var->{'Total Port IO Rate (IO/s)'} )     { $data_out{swiz}{port}{$id}{$timestamp}{'io_rate'}      = Xormon::formatNumberByType("float4",$var->{'Total Port IO Rate (IO/s)'}); }
          if ( exists $var->{'Port Receive IO Rate (IO/s)'} )   { $data_out{swiz}{port}{$id}{$timestamp}{'read_io'}      = Xormon::formatNumberByType("float4",$var->{'Port Receive IO Rate (IO/s)'}); }
          if ( exists $var->{'Port Send IO Rate (IO/s)'} )      { $data_out{swiz}{port}{$id}{$timestamp}{'write_io'}     = Xormon::formatNumberByType("float4",$var->{'Port Send IO Rate (IO/s)'}); }
          if ( exists $var->{'Total Port Data Rate (KB/s)'} )   { $data_out{swiz}{port}{$id}{$timestamp}{'data_rate'}    = Xormon::formatNumberByType("float4",Xormon::returnBytes($var->{'Total Port Data Rate (KB/s)'},"kB")); }
          if ( exists $var->{'Port Receive Data Rate (KB/s)'} ) { $data_out{swiz}{port}{$id}{$timestamp}{'read'}         = Xormon::formatNumberByType("float4",Xormon::returnBytes($var->{'Port Receive Data Rate (KB/s)'},"kB")); }
          if ( exists $var->{'Port Send Data Rate (KB/s)'} )    { $data_out{swiz}{port}{$id}{$timestamp}{'write'}        = Xormon::formatNumberByType("float4",Xormon::returnBytes($var->{'Port Send Data Rate (KB/s)'},"kB")); }
          if ( exists $var->{'SFP TxPower (dBm)'} )             { $data_out{swiz}{port}{$id}{$timestamp}{'sfp_power_tx'} = Xormon::formatNumberByType("float4",$var->{'SFP TxPower (dBm)'}); }
          if ( exists $var->{'SFP RxPower (dBm)'} )             { $data_out{swiz}{port}{$id}{$timestamp}{'sfp_power_rx'} = Xormon::formatNumberByType("float4",$var->{'SFP RxPower (dBm)'}); }
        }
      }

      # save port info to json file for the further use
      # it's necessary bcs there are not all ports presented in the conf files (only FC ports are in conf files)
      if ( $port_idx > 0 ) {
        Xormon::save_as_json("$wrkdir/ports.json",$ports);
      }
    }

    #
    # DRIVE
    #
    if ( exists $data_in->{$timestamp}{'drive'} ) {
      foreach my $line_idx ( sort { $a <=> $b } keys %{ $data_in->{$timestamp}{'drive'} } ) {
        my $var = $data_in->{$timestamp}{'drive'}{$line_idx};
        #print Dumper $var; next;

        if ( exists $var->{'Drive'} && $var->{'Drive'} ne '' ) {
          my $id = lc( Xormon::create_hash_key($cfg->{'hostcfg_id'}."drive".$var->{Drive}) );

          if ( exists $var->{'Total IO Rate (IO/s)'} )             { $data_out{swiz}{drive}{$id}{$timestamp}{'io_rate'}   = Xormon::formatNumberByType("float4",$var->{'Total IO Rate (IO/s)'}); }
          if ( exists $var->{'Read IO Rate (IO/s)'} )              { $data_out{swiz}{drive}{$id}{$timestamp}{'read_io'}   = Xormon::formatNumberByType("float4",$var->{'Read IO Rate (IO/s)'}); }
          if ( exists $var->{'Write IO Rate (IO/s)'} )             { $data_out{swiz}{drive}{$id}{$timestamp}{'write_io'}  = Xormon::formatNumberByType("float4",$var->{'Write IO Rate (IO/s)'}); }
          if ( exists $var->{'Total Data Rate (KB/s)'} )           { $data_out{swiz}{drive}{$id}{$timestamp}{'data_rate'} = Xormon::formatNumberByType("float4",Xormon::returnBytes($var->{'Total Data Rate (KB/s)'},"kB")); }
          if ( exists $var->{'Read Data Rate (KB/s)'} )            { $data_out{swiz}{drive}{$id}{$timestamp}{'read'}      = Xormon::formatNumberByType("float4",Xormon::returnBytes($var->{'Read Data Rate (KB/s)'},"kB")); }
          if ( exists $var->{'Write Data Rate (KB/s)'} )           { $data_out{swiz}{drive}{$id}{$timestamp}{'write'}     = Xormon::formatNumberByType("float4",Xormon::returnBytes($var->{'Write Data Rate (KB/s)'},"kB")); }
          if ( exists $var->{'Backend Read Response Time (ms)'} )  { $data_out{swiz}{drive}{$id}{$timestamp}{'resp_t_r'}  = Xormon::formatNumberByType("float4",$var->{'Backend Read Response Time (ms)'}); }
          if ( exists $var->{'Backend Write Response Time (ms)'} ) { $data_out{swiz}{drive}{$id}{$timestamp}{'resp_t_w'}  = Xormon::formatNumberByType("float4",$var->{'Backend Write Response Time (ms)'}); }

          # calculate resp_t
          if ( exists $data_out{swiz}{drive}{$id}{$timestamp}{resp_t_r} && exists $data_out{swiz}{drive}{$id}{$timestamp}{resp_t_w} && exists $data_out{swiz}{drive}{$id}{$timestamp}{read_io} && exists $data_out{swiz}{drive}{$id}{$timestamp}{write_io} ) {
            my $resp_t = Xormon::calculate_weighted_avg( [ { count => $data_out{swiz}{drive}{$id}{$timestamp}{read_io}, value => $data_out{swiz}{drive}{$id}{$timestamp}{resp_t_r} }, { count => $data_out{swiz}{drive}{$id}{$timestamp}{write_io}, value => $data_out{swiz}{drive}{$id}{$timestamp}{resp_t_w} } ] );
            if ( defined $resp_t ) { $data_out{swiz}{drive}{$id}{$timestamp}{resp_t} = Xormon::formatNumberByType("float4",$resp_t); }
          }
        }
      }
    }

    #
    # MDISK (RANK)
    #
    if ( exists $data_in->{$timestamp}{'rank'} ) {
      foreach my $line_idx ( sort { $a <=> $b } keys %{ $data_in->{$timestamp}{'rank'} } ) {
        my $var = $data_in->{$timestamp}{'rank'}{$line_idx};
        #print Dumper $var; next;

        if ( exists $var->{'Managed Disk ID'} && $var->{'Managed Disk ID'} ne '' ) {
          my $id = lc( Xormon::create_hash_key($cfg->{'hostcfg_id'}."mdisk".$var->{'Managed Disk ID'}) );

          if ( exists $var->{'Total IO Rate (IO/s)'} )             { $data_out{swiz}{mdisk}{$id}{$timestamp}{'io_rate'}   = Xormon::formatNumberByType("float4",$var->{'Total IO Rate (IO/s)'}); }
          if ( exists $var->{'Read IO Rate (IO/s)'} )              { $data_out{swiz}{mdisk}{$id}{$timestamp}{'read_io'}   = Xormon::formatNumberByType("float4",$var->{'Read IO Rate (IO/s)'}); }
          if ( exists $var->{'Write IO Rate (IO/s)'} )             { $data_out{swiz}{mdisk}{$id}{$timestamp}{'write_io'}  = Xormon::formatNumberByType("float4",$var->{'Write IO Rate (IO/s)'}); }
          if ( exists $var->{'Total Data Rate (KB/s)'} )           { $data_out{swiz}{mdisk}{$id}{$timestamp}{'data_rate'} = Xormon::formatNumberByType("float4",Xormon::returnBytes($var->{'Total Data Rate (KB/s)'},"kB")); }
          if ( exists $var->{'Read Data Rate (KB/s)'} )            { $data_out{swiz}{mdisk}{$id}{$timestamp}{'read'}      = Xormon::formatNumberByType("float4",Xormon::returnBytes($var->{'Read Data Rate (KB/s)'},"kB")); }
          if ( exists $var->{'Write Data Rate (KB/s)'} )           { $data_out{swiz}{mdisk}{$id}{$timestamp}{'write'}     = Xormon::formatNumberByType("float4",Xormon::returnBytes($var->{'Write Data Rate (KB/s)'},"kB")); }
          if ( exists $var->{'Backend Read Response Time (ms)'} )  { $data_out{swiz}{mdisk}{$id}{$timestamp}{'resp_t_r'}  = Xormon::formatNumberByType("float4",$var->{'Backend Read Response Time (ms)'}); }
          if ( exists $var->{'Backend Write Response Time (ms)'} ) { $data_out{swiz}{mdisk}{$id}{$timestamp}{'resp_t_w'}  = Xormon::formatNumberByType("float4",$var->{'Backend Write Response Time (ms)'}); }

          # calculate resp_t
          if ( exists $data_out{swiz}{mdisk}{$id}{$timestamp}{resp_t_r} && exists $data_out{swiz}{mdisk}{$id}{$timestamp}{resp_t_w} && exists $data_out{swiz}{mdisk}{$id}{$timestamp}{read_io} && exists $data_out{swiz}{mdisk}{$id}{$timestamp}{write_io} ) {
            my $resp_t = Xormon::calculate_weighted_avg( [ { count => $data_out{swiz}{mdisk}{$id}{$timestamp}{read_io}, value => $data_out{swiz}{mdisk}{$id}{$timestamp}{resp_t_r} }, { count => $data_out{swiz}{mdisk}{$id}{$timestamp}{write_io}, value => $data_out{swiz}{mdisk}{$id}{$timestamp}{resp_t_w} } ] );
            if ( defined $resp_t ) { $data_out{swiz}{mdisk}{$id}{$timestamp}{resp_t} = Xormon::formatNumberByType("float4",$resp_t); }
          }

          # physical capacity from the conf file (lsmdisk -bytes), same naming as pool: capacity_* = physical
          if ( exists $capacity{mdisk}{ $var->{'Managed Disk ID'} } ) {
            my $cap_var = $capacity{mdisk}{ $var->{'Managed Disk ID'} };
            my $out     = $data_out{swiz}{mdisk}{$id}{$timestamp} //= {};

            if ( Xormon::isdigit($cap_var->{'physical_capacity'} ) )      { $out->{capacity_total} = Xormon::formatNumberByType("int",$cap_var->{'physical_capacity'}); }
            if ( Xormon::isdigit($cap_var->{'physical_free_capacity'} ) ) { $out->{capacity_free}  = Xormon::formatNumberByType("int",$cap_var->{'physical_free_capacity'}); }
            if ( exists $out->{capacity_total} && exists $out->{capacity_free} ) {
              $out->{capacity_used} = $out->{capacity_total} - $out->{capacity_free};
              if ( $out->{capacity_total} > 0 ) {
                $out->{capacity_used_percent} = $out->{capacity_used} / ( $out->{capacity_total} / 100 );
              }
            }
          }
        }
      }
    }

    #
    # CPU (CPU-CORE)
    #
    if ( exists $data_in->{$timestamp}{'cpu-core'} ) {
      my $cpu;
      my $cpu_idx = 0;
      foreach my $line_idx ( sort { $a <=> $b } keys %{ $data_in->{$timestamp}{'cpu-core'} } ) {
        my $var = $data_in->{$timestamp}{'cpu-core'}{$line_idx};
        #print Dumper $var; next;

        if ( exists $var->{'CPU Core'} && $var->{'CPU Core'} ne '' ) {
          my $id = lc( Xormon::create_hash_key($cfg->{'hostcfg_id'}."cpu".$var->{'CPU Core'}) );

          $cpu_idx++;
          $cpu->{ $var->{'CPU Core'} }{id} = $id;

          if ( exists $var->{'CPU Utilization - System'} )      { $data_out{swiz}{'cpu'}{$id}{$timestamp}{'cpu_system'}   = Xormon::formatNumberByType("float4",$var->{'CPU Utilization - System'}); }
          if ( exists $var->{'CPU Utilization - Compression'} ) { $data_out{swiz}{'cpu'}{$id}{$timestamp}{'cpu_compress'} = Xormon::formatNumberByType("float4",$var->{'CPU Utilization - Compression'}); }
        }
      }

      # save port info to json file for the further use
      # it's necessary bcs there are not all ports presented in the conf files (only FC ports are in conf files)
      if ( $cpu_idx > 0 ) {
        Xormon::save_as_json("$wrkdir/cpu.json",$cpu);
      }
    }

    #
    # TIER (only capacity stats)
    #
    foreach my $tier_name ( sort keys %{ $tiers{tier} } ) {
      if ( exists $tiers{tier}{$tier_name}{'mdisk count'} && Xormon::isdigit($tiers{tier}{$tier_name}{'mdisk count'}) && $tiers{tier}{$tier_name}{'mdisk count'} > 0 ) {
        my $id = lc( Xormon::create_hash_key($cfg->{'hostcfg_id'}."TIER".$tier_name) );

        if ( exists $tiers{tier}{$tier_name}{'capacity (TB)'} && Xormon::isdigit($tiers{tier}{$tier_name}{'capacity (TB)'}) && exists $tiers{tier}{$tier_name}{'free capacity (TB)'} && Xormon::isdigit($tiers{tier}{$tier_name}{'free capacity (TB)'}) ) {
          $data_out{swiz}{tier}{$id}{$timestamp}{logical_capacity_total} = Xormon::formatNumberByType("int",Xormon::returnBytes($tiers{tier}{$tier_name}{'capacity (TB)'},"TiB"));
          $data_out{swiz}{tier}{$id}{$timestamp}{logical_capacity_free}  = Xormon::formatNumberByType("int",Xormon::returnBytes($tiers{tier}{$tier_name}{'free capacity (TB)'},"TiB"));
          $data_out{swiz}{tier}{$id}{$timestamp}{logical_capacity_used}  = $data_out{swiz}{tier}{$id}{$timestamp}{logical_capacity_total} - $data_out{swiz}{tier}{$id}{$timestamp}{logical_capacity_free};

          # logical_capacity_used_percent
          if ( $data_out{swiz}{tier}{$id}{$timestamp}{logical_capacity_total} ne '0' ) {
            $data_out{swiz}{tier}{$id}{$timestamp}{logical_capacity_used_percent} = $data_out{swiz}{tier}{$id}{$timestamp}{logical_capacity_used} / ( $data_out{swiz}{tier}{$id}{$timestamp}{logical_capacity_total} / 100 );
          }
        }
      }
    }

    #
    # HOST (aggregated stats from volumes)
    #
    if ( -f "$wrkdir/host.json" && Xormon::file_time_diff("$wrkdir/host.json") < 86400 ) {
      my %hosts = %{ Xormon::read_json("$wrkdir/host.json") };
      foreach ( sort keys %hosts ) {
        my $var = $hosts{$_};
        #print Dumper $var;
        if ( exists $var->{host_id} && exists $var->{name}) {
          my $id = lc( Xormon::create_hash_key($cfg->{'hostcfg_id'}."host".$var->{host_id}) );
          if ( exists $var->{'Volume IDs'} ) {
            # calculate data from the assigned volumes stats
            #
            my @met_aggregate    = ("io_rate","read_io","write_io","read","write","data_rate");
            my @met_weighted_avg = ( { count_key => 'read_io', value_key => 'resp_t_r' }, { count_key => 'write_io', value_key => 'resp_t_w' }, { count_key => 'io_rate', value_key => 'resp_t' } );

            my $values2avg;
            my $values2weighted_avg;

            foreach my $volume_idx ( split(/\s+/, $var->{'Volume IDs'}) ) {
              if ( exists $translator->{volume}{$volume_idx} ) {
                my $volume_id = $translator->{volume}{$volume_idx};

                if ( exists $data_out{swiz}{volume}{$volume_id} && exists $data_out{swiz}{volume}{$volume_id}{$timestamp} ) { # must be like this
                  # aggregate stats
                  foreach my $met_act ( @met_aggregate ) {
                    if ( exists $data_out{swiz}{volume}{$volume_id}{$timestamp}{$met_act} && Xormon::isdigit($data_out{swiz}{volume}{$volume_id}{$timestamp}{$met_act}) ) {
                      if ( exists $data_out{swiz}{host}{$id}{$timestamp}{$met_act} ) {
                        $data_out{swiz}{host}{$id}{$timestamp}{$met_act} += $data_out{swiz}{volume}{$volume_id}{$timestamp}{$met_act};
                      }
                      else {
                        $data_out{swiz}{host}{$id}{$timestamp}{$met_act} = $data_out{swiz}{volume}{$volume_id}{$timestamp}{$met_act};
                      }
                    }
                  }
                  ## avg stats
                  #foreach my $met_act ( @met_avg ) {
                  #  if ( exists $data_out{swiz}{volume}{$volume_id}{$timestamp}{$met_act} ) {
                  #    push(@{ $values2avg->{$met_act} }, $data_out{swiz}{volume}{$volume_id}{$timestamp}{$met_act});
                  #  }
                  #}
                  # weighted avg stats
                  foreach my $met_act ( @met_weighted_avg ) {
                    if ( exists $data_out{swiz}{volume}{$volume_id}{$timestamp}{ $met_act->{count_key} } && exists $data_out{swiz}{volume}{$volume_id}{$timestamp}{ $met_act->{value_key} } ) {
                      push(@{ $values2weighted_avg->{ $met_act->{value_key} } }, { count => $data_out{swiz}{volume}{$volume_id}{$timestamp}{ $met_act->{count_key} }, value => $data_out{swiz}{volume}{$volume_id}{$timestamp}{ $met_act->{value_key} } } );
                    }
                  }
                }
              }
            }

            # calculate weighted avg
            foreach my $met_act ( @met_weighted_avg ) {
              if ( exists $values2weighted_avg->{ $met_act->{value_key} } ) {
                my $value = Xormon::calculate_weighted_avg($values2weighted_avg->{ $met_act->{value_key} });
                #print "$met_act->{value_key} = $value\n";
                if ( defined $value ) { $data_out{swiz}{host}{$id}{$timestamp}{ $met_act->{value_key} } = $value; }
              }
            }
            # format aggregated values
            foreach my $metric_key ( sort keys %{ $data_out{swiz}{host}{$id}{$timestamp} } ) {
              $data_out{swiz}{host}{$id}{$timestamp}{$metric_key} = Xormon::formatNumberByType("float4",$data_out{swiz}{host}{$id}{$timestamp}{$metric_key});
            }
          }

          # host cluster
          if ( exists $var->{'host_cluster_id'} && $var->{'host_cluster_id'} ne '' && exists $var->{'host_cluster_name'} && $var->{'host_cluster_name'} ne '' ) {
            $host_cluster{$var->{'host_cluster_id'}}{id}    = $var->{'host_cluster_id'};
            $host_cluster{$var->{'host_cluster_id'}}{label} = $var->{'host_cluster_name'};

            if ( exists $var->{'Volume IDs'} ) {
              foreach my $volume_id ( split(/\s+/, $var->{'Volume IDs'}) ) {
                $host_cluster{$var->{'host_cluster_id'}}{volumes}{$volume_id} = $volume_id;
              }
            }
          }

        }
      }
    }

    #
    # host cluster
    #
    foreach my $cluster_id ( sort keys %host_cluster ) {
      my $id = lc( Xormon::create_hash_key($cfg->{'hostcfg_id'}."host_cluster".$cluster_id) );
      if ( exists $host_cluster{$cluster_id}{volumes} ) {
        # calculate data from the assigned volumes stats
        #
        my @met_aggregate    = ("io_rate","read_io","write_io","read","write","data_rate");
        my @met_weighted_avg = ( { count_key => 'read_io', value_key => 'resp_t_r' }, { count_key => 'write_io', value_key => 'resp_t_w' }, { count_key => 'io_rate', value_key => 'resp_t' } );

        my $values2avg;
        my $values2weighted_avg;

        foreach my $vol_id ( sort keys %{ $host_cluster{$cluster_id}{volumes} } ) {
          if ( exists $translator->{volume}{$vol_id} ) {
            my $volume_id = $translator->{volume}{$vol_id};
            if ( exists $data_out{swiz}{volume}{$volume_id} && exists $data_out{swiz}{volume}{$volume_id}{$timestamp} ) { # must be like this
              # aggregate stats
              foreach my $met_act ( @met_aggregate ) {
                if ( exists $data_out{swiz}{volume}{$volume_id}{$timestamp}{$met_act} && Xormon::isdigit($data_out{swiz}{volume}{$volume_id}{$timestamp}{$met_act}) ) {
                  if ( exists $data_out{swiz}{cluster}{$id}{$timestamp}{$met_act} ) {
                    $data_out{swiz}{cluster}{$id}{$timestamp}{$met_act} += $data_out{swiz}{volume}{$volume_id}{$timestamp}{$met_act};
                  }
                  else {
                    $data_out{swiz}{cluster}{$id}{$timestamp}{$met_act} = $data_out{swiz}{volume}{$volume_id}{$timestamp}{$met_act};
                  }
                }
              }
              # weighted avg stats
              foreach my $met_act ( @met_weighted_avg ) {
                if ( exists $data_out{swiz}{volume}{$volume_id}{$timestamp}{ $met_act->{count_key} } && exists $data_out{swiz}{volume}{$volume_id}{$timestamp}{ $met_act->{value_key} } ) {
                  push(@{ $values2weighted_avg->{ $met_act->{value_key} } }, { count => $data_out{swiz}{volume}{$volume_id}{$timestamp}{ $met_act->{count_key} }, value => $data_out{swiz}{volume}{$volume_id}{$timestamp}{ $met_act->{value_key} } } );
                }
              }
            }
          }
        }

        # calculate weighted avg
        foreach my $met_act ( @met_weighted_avg ) {
          if ( exists $values2weighted_avg->{ $met_act->{value_key} } ) {
            my $value = Xormon::calculate_weighted_avg($values2weighted_avg->{ $met_act->{value_key} });
            if ( defined $value ) { $data_out{swiz}{cluster}{$id}{$timestamp}{ $met_act->{value_key} } = $value; }
          }
        }
        # format aggregated values
        foreach my $metric_key ( sort keys %{ $data_out{swiz}{cluster}{$id}{$timestamp} } ) {
          $data_out{swiz}{cluster}{$id}{$timestamp}{$metric_key} = Xormon::formatNumberByType("float4",$data_out{swiz}{cluster}{$id}{$timestamp}{$metric_key});
        }
      }
    }
  }

  #print "#################### PERF\n";
  #print Dumper \%data_out;
  #print Dumper \%{$data_out{swiz}{host}};


  return \%data_out;
}

sub parse_perf {
  my $perf_file = shift;

  open( IN, "<$perf_file" ) || $logger->error( "Couldn't open file $perf_file $!" . __FILE__ . ":" . __LINE__ ) && return undef;
  my @lines = <IN>;
  close(IN);

  my %data_in;
  my $section    = "";
  my $act_header = "";
  my $stat_time  = "";
  my $time_orig  = "";

  my $line_idx = 0;
  foreach my $line (@lines) {
    chomp $line;
    $line_idx++;

    #print $line."\n";

    $line =~ s/^\s+//g;
    $line =~ s/\s+$//g;

    if ( $line =~ m/^----------/ )          { next; }

    if ( $line =~ m/Pool Capacity Statistics/ )          { $section = "pool-cap";      next; }
    if ( $line =~ m/Volume Cache Level Statistics/ )     { $section = "volume-cache";  next; }
    if ( $line =~ m/Managed Disk Level Statistics/ )     { $section = "rank";          next; }
    if ( $line =~ m/Port Level Statistics/ )             { $section = "port";          next; }
    if ( $line =~ m/Volume Level Statistics/ )           { $section = "volume";        next; }
    if ( $line =~ m/Drive Level Statistics/ )            { $section = "drive";         next; }
    if ( $line =~ m/CPU-Node Level Statistics/ )         { $section = "cpu-node";      next; }
    if ( $line =~ m/CPU-Core Level Statistics/ )         { $section = "cpu-core";      next; }

    if ( $line =~ m/^Port,Time,Interval / )            { $act_header = $line; next; }
    if ( $line =~ m/^Managed Disk ID,Time,Interval / ) { $act_header = $line; next; }
    if ( $line =~ m/^Volume ID,Time,Interval / )       { $act_header = $line; next; }
    if ( $line =~ m/^Drive,Time,Interval / )           { $act_header = $line; next; }
    if ( $line =~ m/^Node,Time,Interval/ )             { $act_header = $line; next; }
    if ( $line =~ m/^CPU Core,Time,Interval/ )         { $act_header = $line; next; }
    if ( $line =~ m/^name,id,/ )                       { $act_header = $line; next; }

    if ( $line =~ m/Interval End:/ ) {
      $line =~ s/Interval End:\s+//;
      $line =~ s/GMT.*//;
      $time_orig = $line;
      $stat_time = str2time($line);
      unless ( Xormon::isdigit($stat_time) ) { $stat_time = ""; }
      #print "####### $sevtion : $stat_time : ".localtime($stat_time)."\n";
      next;
    }
    if ( $line =~ m/^Storage Timezone:\s+/ ) {
      $line =~ s/Storage Timezone:\s+//;
      my (undef, $tz) = split(/\s+/, $line);
      $logger->info("parse_perf: Storage Timezone found: $line, section: $section") if $debug;
      $logger->info("parse_perf: old stats timestamp: $stat_time, local TZ:".strftime("%Z", localtime()).", localtime by timestamp:".localtime($stat_time)) if $debug;
      my ($converted_stat_time, undef) = convert_time($time_orig, $tz, $stat_time);
      if ( defined $converted_stat_time ) {
        $stat_time = $converted_stat_time;
        $logger->info("parse_perf: new stats timestamp: $stat_time, local TZ:".strftime("%Z", localtime()).", localtime by timestamp:".localtime($stat_time)) if $debug;
        $logger->info("parse perf file: $time_orig $tz --> $stat_time : localtime ".localtime($stat_time)." : $section");
      }
      next;
    }
    # clear out type when empty line
    if ( $line =~ m/^$/ ) { $section = ""; $act_header = ""; }
    # avoid other trash
    #if ( $line =~ /^name,id/ || $line =~ m/^>-Interval/ || $line =~ m/^-----------/ || $line =~ m/^Node,Time/ || $line =~ m/^Node,cfav/ || $line =~ m/^CPU Core,Time/ || $line =~ m/^Port,Time/ || $line =~ m/^Drive,Time/ || $line =~ m/^Managed Disk ID,Time/ || $line =~ m/^Volume ID,Time/ ) {
    if ( $line =~ m/^Interval\s+/ ) { next; }

    if ( $section eq "port" || $section eq "rank" || $section eq "volume" || $section eq "drive"|| $section eq "cpu-node" || $section eq "cpu-core" || $section eq "pool-cap" || $section eq "volume-cache" ) {
      if ( defined $stat_time && $stat_time ne '' ) {
        $data_in{$stat_time}{$section}{$line_idx} = Xormon::parse_CSV_line_by_header(",",$act_header,$line);
      }
    }
  }
  #print Dumper \%data_in;

  return \%data_in;
}

sub convert_time {
  my $time           = shift;
  my $tz             = shift;
  my $prev_timestamp = shift;

  #my $offset = set_offset($tz); # this is not the best solution you have to change ENV{TZ} variable...
  my $offset = `TZ=$tz date +%z`;

  if ( defined $offset ) {
    chomp $offset;
    my $timestamp = str2time($time." ".$offset);
    $logger->info("convert_time: $time $tz $offset --> $timestamp") if $debug;

    return ($timestamp, $offset);
  }

  return undef;
}

sub set_offset {
  my $tz = shift;

  use Time::Zone;

  my $tz_orig;
  if ( exists $ENV{TZ} ) {
    $tz_orig = $ENV{TZ};
  }
  else {
    $tz_orig = strftime("%Z", localtime());
  }

  $ENV{TZ} = $tz;

  my $offset_in_sec = tz_offset();

  if ( defined $tz_orig ) {
    $ENV{TZ} = $tz_orig;
  }
  else {
    $ENV{TZ} = "";
  }

  unless ( Xormon::isdigit($offset_in_sec) ) {
    $logger->error("offset_in_sec=$offset_in_sec is not a number, cannot set offset for TZ=$tz") && return undef;
  }

  my $offset_in_hours = $offset_in_sec / 3600;

  my $sign = "+";
  if ( $offset_in_hours < 0 ) {
    $sign            = "-";
    $offset_in_hours =~ s/^-//;
  }

  if ( $offset_in_hours =~ m/^[0-9]+$/ ) {
    return $sign . sprintf( '%02s00', $offset_in_hours);
  }
  elsif ( $offset_in_hours =~ m/^[0-9]+\.[0-9]+$/ ) {
    my $ratio_of_minutes = $offset_in_hours;
    $ratio_of_minutes    =~ s/^[0-9]+\./0\./;

    return $sign . sprintf( '%02s', int($offset_in_hours)) . sprintf( '%02s', int($ratio_of_minutes * 60));
  }
  else {
    $logger->error("offset_in_hours=$offset_in_hours format is not supported, cannot set offset for TZ=$tz") && return undef;
  }
}

sub send_conf {
  my $data = shift;

  my @architecture;
  my @arch_volumes             = ();
  my @arch_tiers               = ();
  my @arch_pools               = ();
  my @arch_child_pools         = ();
  my @arch_io_groups           = ();
  my @arch_nodes               = ();
  my @arch_ports               = ();
  my @arch_drives              = ();
  my @arch_mdisks              = ();
  my @arch_cpus                = ();
  my @arch_hosts               = ();
  my @arch_host_cluster        = ();
  my @arch_volume_groups       = ();
  my @arch_volume_copy         = ();
  my @arch_volumesnapshot      = ();
  my @arch_volumegroupsnapshot = ();
  my @arch_pool_tier           = ();
  my @arch_child_pool_tier     = ();
  my %conf;
  my %pools;
  my %child_pools;
  my %mdisk_translator; # numeric mdisk 'id' (as referenced by drive's 'mdisk_id') -> mdisk item_id
  my $io_group;
  my $cluster;
  my $host;
  my %host_cluster;
  my $volume_group;
  my $volume_group_json;

  my %mirrors_hash; # hash to send all mirrors to saving function
  my %consistency_groups_hash;
  my %snapshots; # hash to send all snapshots to saving function

  #
  # DEVICE
  #
  # Architecture
  my %device_arch = (
    "item_id"    => $cfg->{'hostcfg_id'},
    "hostcfg_id" => $cfg->{'hostcfg_id'},
    "label"      => $cfg->{'hostalias'},
    "hw_type"    => "swiz",
    "subsystem"  => "device",
    "parents"    => []
  );
  push(@architecture, { 'device' => [ \%device_arch ] } );
  # conf
  if ( exists $cfg->{'host'} )                                     { $conf{ $cfg->{'hostcfg_id'} }{'ip_address'}                      = $cfg->{'host'}; }
  if ( exists $data->{device}{'Machine Serial'} )                  { $conf{ $cfg->{'hostcfg_id'} }{'serial'}                          = $data->{device}{'Machine Serial'}; }
  if ( exists $data->{device}{'Machine Type-Model'} )              { $conf{ $cfg->{'hostcfg_id'} }{'model'}                           = $data->{device}{'Machine Type-Model'}; }
  if ( exists $data->{device}{'Machine Name'} )                    { $conf{ $cfg->{'hostcfg_id'} }{'machine_name'}                    = $data->{device}{'Machine Name'}; }
  if ( exists $data->{device}{'Product Name'} )                    { $conf{ $cfg->{'hostcfg_id'} }{'product_name'}                    = $data->{device}{'Product Name'}; }
  if ( exists $data->{device}{'Performance Statistic Status'} )    { $conf{ $cfg->{'hostcfg_id'} }{'performance_statistic_status'}    = $data->{device}{'Performance Statistic Status'}; }
  if ( exists $data->{device}{'Date'} )                            { $conf{ $cfg->{'hostcfg_id'} }{'last_conf_date'}                  = $data->{device}{'Date'}; } # 17.04.2023 12:25:00
  if ( exists $data->{device}{'Storage Timezone'} )                { $conf{ $cfg->{'hostcfg_id'} }{'storage_timezone'}                = $data->{device}{'Storage Timezone'}; }
  if ( exists $data->{device}{'Space in Pools'} )                  { $conf{ $cfg->{'hostcfg_id'} }{'capacity_pools'}                  = format_cap_unit($data->{device}{'Space in Pools'}); } # 1.6TB
  if ( exists $data->{device}{'Space Allocated to Volumes'} )      { $conf{ $cfg->{'hostcfg_id'} }{'volumes_allocated_capacity'}      = format_cap_unit($data->{device}{'Space Allocated to Volumes'}); }
  if ( exists $data->{device}{'Total Overallocation'} )            { $conf{ $cfg->{'hostcfg_id'} }{'total_overallocation'}            = format_cap_unit($data->{device}{'Total Overallocation'}); }
  if ( exists $data->{device}{'Total Mdisk Capacity'} )            { $conf{ $cfg->{'hostcfg_id'} }{'total_mdisk_capacity'}            = format_cap_unit($data->{device}{'Total Mdisk Capacity'}); }
  if ( exists $data->{device}{'Total Volumecopy Capacity'} )       { $conf{ $cfg->{'hostcfg_id'} }{'total_volumecopy_capacity'}       = format_cap_unit($data->{device}{'Total Volumecopy Capacity'}); }
  if ( exists $data->{device}{'Total Free_space'} )                { $conf{ $cfg->{'hostcfg_id'} }{'total_free_capacity'}             = format_cap_unit($data->{device}{'Total Free_space'}); }
  if ( exists $data->{device}{'Total Allocated Extent Capacity'} ) { $conf{ $cfg->{'hostcfg_id'} }{'total_allocated_extent_capacity'} = format_cap_unit($data->{device}{'Total Allocated Extent Capacity'}); }
  if ( exists $data->{device}{'Total Used_capacity'} )             { $conf{ $cfg->{'hostcfg_id'} }{'total_used_capacity'}             = format_cap_unit($data->{device}{'Total Used_capacity'}); }
  if ( exists $data->{device}{'Total Volume Capacity'} )           { $conf{ $cfg->{'hostcfg_id'} }{'total_volume_capacity'}           = format_cap_unit($data->{device}{'Total Volume Capacity'}); }
  if ( exists $data->{device}{'Performance Statistic Frequency'} ) {
    $conf{ $cfg->{'hostcfg_id'} }{'performance_statistic_frequency'} = $data->{device}{'Performance Statistic Frequency'};

    if ( $data->{device}{'Performance Statistic Frequency'} ne '5' ) {
      $logger->error( "Performance Statistic Frequency is $data->{device}{'Performance Statistic Frequency'} minutes. It must be 5 minutes. Run the connection test for this device and fix it!" );
    }
  }
  if ( exists $data->{device}{'Code Level'} ) {
    $conf{ $cfg->{'hostcfg_id'} }{'version'} = $data->{device}{'Code Level'};
    # save FW version for further usage, it's necessary to test version during capacity stats saving
    $service_data->{version} = $data->{device}{'Code Level'};
  }
  # add node names
  my @nodes = ();
  if ( exists $data->{'cpu-node'} ) {
    foreach ( sort keys %{ $data->{'cpu-node'} } ) {
      my $var = $data->{'cpu-node'}{$_};
      if ( exists $var->{id} && exists $var->{name} ) {
        push(@nodes, $var->{name});
      }
    }
  }
  if ( scalar(@nodes) > 0 ) { $conf{ $cfg->{'hostcfg_id'} }{node_name} = join(", ", @nodes); }
  if ( exists $capacity{device} ) {
    my $cap_var = $capacity{device};

    if ( exists $cap_var->{'sw compression active'} )        { $conf{ $cfg->{'hostcfg_id'} }{'sw_compression_active'}        = $cap_var->{'sw compression active'}; }
    if ( exists $cap_var->{'hw compression active'} )        { $conf{ $cfg->{'hostcfg_id'} }{'hw_compression_active'}        = $cap_var->{'hw compression active'}; }
    if ( exists $cap_var->{'data deduplication active'} )    { $conf{ $cfg->{'hostcfg_id'} }{'data_deduplication_active'}    = $cap_var->{'data deduplication active'}; }
  }

  #
  # POOL
  #
  if ( exists $data->{pool} ) {
    foreach ( sort keys %{ $data->{pool} } ) {
      my $var = $data->{pool}{$_};
      if ( exists $var->{id} && exists $var->{name} ) {
        my $id = lc( Xormon::create_hash_key($cfg->{'hostcfg_id'}."pool".$var->{id}) );
        # Architecture
        my %arch = (
          "item_id"    => $id,
          "label"      => $var->{name},
          "hw_type"    => "swiz",
          "subsystem"  => "pool",
          "hostcfg_id" => $cfg->{'hostcfg_id'},
          "parents"    => [$cfg->{'hostcfg_id'}]
        );
        # conf
        #if ( exists $var->{'vdisk_count'} )        { $conf{$id}{'vdisk_count'}        = $var->{'vdisk_count'}; }
        #if ( exists $var->{'mdisk_count'} )        { $conf{$id}{'mdisk_count'}        = $var->{'mdisk_count'}; }
        #if ( exists $var->{'status'} )             { $conf{$id}{'status'}             = $var->{'status'}; }
        #if ( exists $var->{'compression_active'} ) { $conf{$id}{'compression_active'} = $var->{'compression_active'}; }
        #if ( exists $var->{'extent_size'} )        { $conf{$id}{'extent_size'}        = $var->{'extent_size'}; }
        #if ( exists $var->{'warning'} )            { $conf{$id}{'warning'}            = $var->{'warning'}; }
        #if ( exists $var->{'easy_tier'} )          { $conf{$id}{'easy_tier'}          = $var->{'easy_tier'}; }
        #if ( exists $var->{'easy_tier_status'} )   { $conf{$id}{'easy_tier_status'}   = $var->{'easy_tier_status'}; }

        #if ( exists $var->{'capacity'} )           { $conf{$id}{'capacity_total'}     = Xormon::formatNumberByType("int",Xormon::returnBytes($var->{'capacity'},"MB")); }
        #if ( exists $var->{'free_capacity'} )      { $conf{$id}{'capacity_free'}      = Xormon::formatNumberByType("int",Xormon::returnBytes($var->{'free_capacity'},"MB")); }
        #if ( exists $var->{'virtual_capacity'} )   { $conf{$id}{'capacity_virtual'}   = Xormon::formatNumberByType("int",Xormon::returnBytes($var->{'virtual_capacity'},"MB")); }
        #if ( exists $var->{'used_capacity'} )      { $conf{$id}{'capacity_used'}      = Xormon::formatNumberByType("int",Xormon::returnBytes($var->{'used_capacity'},"MB")); }
        #if ( exists $var->{'real_capacity'} )      { $conf{$id}{'capacity_real'}      = Xormon::formatNumberByType("int",Xormon::returnBytes($var->{'real_capacity'},"MB")); }

        # child pool
        if ( exists $var->{'type'} && ( $var->{'type'} eq "child_thick" || $var->{'type'} eq "child_quotaless" ) ) {
          $arch{item_id}   = lc( Xormon::create_hash_key($cfg->{'hostcfg_id'}."child_pool".$var->{id}) );
          $arch{subsystem} = "child_pool";
          $child_pools{$var->{id}}{item_id} = $arch{item_id};
          $child_pools{$var->{id}}{label}   = $var->{name};
          $child_pools{$var->{id}}{id}      = $var->{id};
          $child_pools{$var->{id}}{old_id}  = $id;
          if ( exists $var->{parent_mdisk_grp_name} && $var->{parent_mdisk_grp_name} ne $var->{name} ) {
            $child_pools{$var->{id}}{parent_pool_name} = $var->{parent_mdisk_grp_name};
          }

          # conf
          if ( exists $capacity{child_pool_capacity}{$var->{id}} ) {
            my $cap_var = $capacity{child_pool_capacity}{$var->{id}};

            if ( exists $cap_var->{'sw compression active'} )     { $conf{$arch{item_id}}{'sw_compression_active'}     = $cap_var->{'sw compression active'}; }
            if ( exists $cap_var->{'data deduplication active'} ) { $conf{$arch{item_id}}{'data_deduplication_active'} = $cap_var->{'data deduplication active'}; }

            # add parent pool
            if ( exists $cap_var->{'parent pool id'} ) {
              push(@{ $arch{parents} }, lc( Xormon::create_hash_key($cfg->{'hostcfg_id'}."pool".$cap_var->{'parent pool id'}) ));
              $child_pools{$var->{id}}{parent_pool_id} = $cap_var->{'parent pool id'};
            }
          }

          push(@arch_child_pools, \%arch);

          # child_pool_tier
          if ( exists $tiers{child_pool}{$var->{id}} ) {
            foreach my $tier_name ( sort keys %{ $tiers{child_pool}{$var->{id}} } ) {
              my $tier_var = $tiers{child_pool}{$var->{id}}{$tier_name};

              if ( exists $tier_var->{'used capacity (TB)'} && Xormon::isdigit($tier_var->{'used capacity (TB)'}) && $tier_var->{'used capacity (TB)'} > 0 ) {
                my $tier_id = lc( Xormon::create_hash_key($cfg->{'hostcfg_id'}."child_pool_tier"."$var->{id}-$tier_name") );
                # Architecture
                my %tier_arch = (
                  "item_id"    => $tier_id,
                  "label"      => $tier_name,
                  "hw_type"    => "swiz",
                  "subsystem"  => "child_pool_tier",
                  "hostcfg_id" => $cfg->{'hostcfg_id'},
                  "parents"    => [$cfg->{'hostcfg_id'},$arch{item_id}]
                );
                push(@arch_child_pool_tier, \%tier_arch);
              }
            }
          }

          next;
        }

        if ( exists $capacity{parent_pool_capacity}{$var->{id}} ) {
          my $cap_var = $capacity{parent_pool_capacity}{$var->{id}};

          if ( exists $cap_var->{'sw compression active'} )        { $conf{$id}{'sw_compression_active'}        = $cap_var->{'sw compression active'}; }
          if ( exists $cap_var->{'hw compression active'} )        { $conf{$id}{'hw_compression_active'}        = $cap_var->{'hw compression active'}; }
          if ( exists $cap_var->{'data deduplication active'} )    { $conf{$id}{'data_deduplication_active'}    = $cap_var->{'data deduplication active'}; }
        }

        # pool_tier
        if ( exists $tiers{pool}{$var->{id}} ) {
          foreach my $tier_name ( sort keys %{ $tiers{pool}{$var->{id}} } ) {
            my $tier_var = $tiers{pool}{$var->{id}}{$tier_name};

            if ( exists $tier_var->{'mdisk count'} && Xormon::isdigit($tier_var->{'mdisk count'}) && $tier_var->{'mdisk count'} > 0 ) {
              my $tier_id = lc( Xormon::create_hash_key($cfg->{'hostcfg_id'}."pool_tier"."$var->{id}-$tier_name") );
              # Architecture
              my %tier_arch = (
                "item_id"    => $tier_id,
                "label"      => $tier_name,
                "hw_type"    => "swiz",
                "subsystem"  => "pool_tier",
                "hostcfg_id" => $cfg->{'hostcfg_id'},
                "parents"    => [$cfg->{'hostcfg_id'},$id]
              );
              push(@arch_pool_tier, \%tier_arch);
            }
          }
        }

        push(@arch_pools, \%arch);
      }
    }
    if ( scalar(@arch_pools) > 0 ) {
      push(@architecture, { 'pools' => \@arch_pools } );
    }
  }

  #
  # CHILD POOL TIER
  #
  if ( scalar(@arch_child_pool_tier) > 0 ) {
    push(@architecture, { 'child_pool_tiers' => \@arch_child_pool_tier } );
  }

  #
  # POOL TIER
  #
  if ( scalar(@arch_pool_tier) > 0 ) {
    push(@architecture, { 'pool_tiers' => \@arch_pool_tier } );
  }

  #
  # CHILD POOL
  #
  if ( scalar(@arch_child_pools) > 0 ) {
    push(@architecture, { 'child_pools' => \@arch_child_pools } );

    #print Dumper %child_pools;
    Xormon::save_as_json("$wrkdir/child_pool.json",\%child_pools); # save it as json for the further purposes
  }

  #
  # VOLUME
  #
  if ( exists $data->{volume} ) {
    foreach ( sort keys %{ $data->{volume} } ) {
      my $var = $data->{volume}{$_};
      if ( exists $var->{vdisk_UID} && exists $var->{name} ) {
        my $id = lc( $var->{vdisk_UID} );
        # Architecture
        my %arch = (
          "item_id"    => $id,
          "label"      => $var->{name},
          "hw_type"    => "swiz",
          "subsystem"  => "volume",
          "hostcfg_id" => $cfg->{'hostcfg_id'},
          "parents"    => [$cfg->{'hostcfg_id'}]
        );
        # WWN for mapping
        $arch{wwn} = Xormon::formatWWN($var->{'vdisk_UID'});
        # conf
        $conf{$id}{'lun_id'} = $var->{'vdisk_UID'};
        ### skip volumes for flash copy services
        if (defined $var->{'RC_change'} && $var->{'RC_change'} eq "yes"){
          $conf{$id}{'rc_change'} = $var->{'RC_change'};
        }
        if ( exists $var->{'copy_count'} ) {
          $conf{$id}{'copy_count'} = $var->{'copy_count'};
        }
        #if ( exists $var->{'id'} )                    { $conf{$id}{'id'}                    = $var->{'id'}; }
        #if ( exists $var->{'fc_map_count'} )          { $conf{$id}{'fc_map_count'}          = $var->{'fc_map_count'}; }
        #if ( exists $var->{'RC_change'} )             { $conf{$id}{'rc_change'}             = $var->{'RC_change'}; }
        #if ( exists $var->{'status'} )                { $conf{$id}{'status'}                = $var->{'status'}; }
        #if ( exists $var->{'IO_group_id'} )           { $conf{$id}{'io_group_id'}           = $var->{'IO_group_id'}; }
        #if ( exists $var->{'RC_name'} )               { $conf{$id}{'rc_name'}               = $var->{'RC_name'}; }
        #if ( exists $var->{'se_copy_count'} )         { $conf{$id}{'se_copy_count'}         = $var->{'se_copy_count'}; }
        #if ( exists $var->{'IO_group_name'} )         { $conf{$id}{'io_group_name'}         = $var->{'IO_group_name'}; }
        #if ( exists $var->{'FC_id'} )                 { $conf{$id}{'fc_id'}                 = $var->{'FC_id'}; }
        #if ( exists $var->{'FC_name'} )               { $conf{$id}{'fc_name'}               = $var->{'FC_name'}; }
        #if ( exists $var->{'fast_write_state'} )      { $conf{$id}{'fast_write_state'}      = $var->{'fast_write_state'}; }
        #if ( exists $var->{'capacity'} )              { $conf{$id}{'capacity'}              = $var->{'capacity'}; }
        #if ( exists $var->{'compressed_copy_count'} ) { $conf{$id}{'compressed_copy_count'} = $var->{'compressed_copy_count'}; }
        #if ( exists $var->{'RC_id'} )                 { $conf{$id}{'rc_id'}                 = $var->{'RC_id'}; }
        #if ( exists $var->{'copy_count'} )            { $conf{$id}{'copy_count'}            = $var->{'copy_count'}; }
        #if ( exists $var->{'type'} )                  { $conf{$id}{'type'}                  = $var->{'type'}; }
        # there can be 2 or more pools separated by a space
        #if ( exists $var->{'mdisk_grp_name'} ) {
        #  $conf{$id}{'pool_name'} = $var->{'mdisk_grp_name'}; # there can be more pools separated by a space
        #}
        if ( exists $var->{'mdisk_grp_id'} ) {
          my %discovered_pools;
          if ( $var->{'mdisk_grp_id'} =~ m/\s+/ ) {
            foreach my $pool_id ( split(/\s+/, $var->{'mdisk_grp_id'}) ) {
              unless ( exists $discovered_pools{$pool_id} ) { # do not save the same pool twice
                if ( exists $child_pools{$pool_id} ) {
                  push(@{ $arch{parents} }, lc( Xormon::create_hash_key($cfg->{'hostcfg_id'}."child_pool".$pool_id) ));
                  # add also parent pool
                  if ( exists $child_pools{$pool_id}{parent_pool_id} && ! exists $discovered_pools{ $child_pools{$pool_id}{parent_pool_id} } ) {
                    push(@{ $arch{parents} }, lc( Xormon::create_hash_key($cfg->{'hostcfg_id'}."pool".$child_pools{$pool_id}{parent_pool_id}) ));
                    $discovered_pools{ $child_pools{$pool_id}{parent_pool_id} } = $child_pools{$pool_id}{parent_pool_id};
                  }
                }
                else {
                  push(@{ $arch{parents} }, lc( Xormon::create_hash_key($cfg->{'hostcfg_id'}."pool".$pool_id) ));
                }
              }
              $discovered_pools{$pool_id} = $pool_id;
            }
          }
          else {
            if ( exists $child_pools{$var->{'mdisk_grp_id'}} ) {
              push(@{ $arch{parents} }, lc( Xormon::create_hash_key($cfg->{'hostcfg_id'}."child_pool".$var->{'mdisk_grp_id'}) ));
              # add also parent pool
              if ( exists $child_pools{ $var->{'mdisk_grp_id'} }{parent_pool_id} ) {
                push(@{ $arch{parents} }, lc( Xormon::create_hash_key($cfg->{'hostcfg_id'}."pool".$child_pools{ $var->{'mdisk_grp_id'} }{parent_pool_id}) ));
              }
            }
            else {
              push(@{ $arch{parents} }, lc( Xormon::create_hash_key($cfg->{'hostcfg_id'}."pool".$var->{'mdisk_grp_id'}) ));
            }
          }
        }
        if ( exists $var->{'volume_id'} ) {
          #$conf{$id}{'volume_id'} = $var->{'volume_id'};
          # translator
          $translator->{volume}{ $var->{'volume_id'} } = $id; # find this uuid by volume_id in the perf processing
        }
        # assign volume to IO group
        if ( exists $var->{'IO_group_id'} && exists $var->{'IO_group_name'} ) {
          my $io_id = lc( Xormon::create_hash_key($cfg->{'hostcfg_id'}."io_group".$var->{'IO_group_id'}) );
          $io_group->{$io_id}{label} = $var->{'IO_group_name'};
          $io_group->{$io_id}{id}    = $var->{'IO_group_id'};
          #push(@{ $conf{$id}{'parents'} }, $io_id);
          push(@{ $arch{parents} }, $io_id);
        }
        # for mirror translate id to uid in db for volumes
        if ( exists $var->{'id'} ) {
          $mirror_translator{$var->{'id'}} = $id;
        }
        # volume groups
        if ( exists $var->{'volume_group_id'} && $var->{'volume_group_id'} ne '' && exists $var->{'volume_group_name'} && $var->{'volume_group_name'} ne '' ) {
          my $volume_group_item_id = lc( Xormon::create_hash_key($cfg->{'hostcfg_id'}."volume_group".$var->{'volume_group_id'}) );
          $volume_group->{$volume_group_item_id}{label} = $var->{'volume_group_name'};
          $volume_group->{$volume_group_item_id}{id}    = $var->{'volume_group_id'};
          push(@{ $arch{parents} }, $volume_group_item_id);

          $volume_group_json->{volume_groups}{$volume_group_item_id}{label}        = $var->{'volume_group_name'};
          $volume_group_json->{volume_groups}{$volume_group_item_id}{id}           = $var->{'volume_group_id'};
          $volume_group_json->{volume_groups}{$volume_group_item_id}{volumes}{$id} = $var->{name};
          $volume_group_json->{volumes}{$id}{label}                                = $var->{name};
          $volume_group_json->{volumes}{$id}{volume_group}                         = $volume_group_item_id;

          $translator->{volume_group}{$var->{'volume_group_name'}} = $var->{'volume_group_id'};
        }

        push(@arch_volumes, \%arch); # arch for volumes must be after io_group, bcs parents must be stored firts

        if ( exists $var->{'volume_id'} ) {
          my $vol_id = $var->{'volume_id'};

          if ( $vol_id eq "0000" ) {
            $vol_id = 0;
          }
          else {
            $vol_id =~ s/^[0]*//;
          }

          if ( exists $capacity{volume_capacity}{$vol_id} ) {
            my $cap_var = $capacity{volume_capacity}{$vol_id};

            if ( exists $cap_var->{'logical provisioned capacity (GB)'} ) {
              $conf{$id}{capacity_total} = Xormon::formatNumberByType("int",Xormon::returnBytes($cap_var->{'logical provisioned capacity (GB)'},"GiB"));
            }
            if ( exists $cap_var->{'logical real capacity (GB)'} ) {
              $conf{$id}{capacity_used} = Xormon::formatNumberByType("int",Xormon::returnBytes($cap_var->{'logical real capacity (GB)'},"GiB"));
            }
            if ( exists $cap_var->{'thin savings (GB)'} ) {
              $conf{$id}{capacity_free} = Xormon::formatNumberByType("int",Xormon::returnBytes($cap_var->{'thin savings (GB)'},"GiB"));
            }
            if ( exists $conf{$id}{capacity_total} && $conf{$id}{capacity_total} ne '0' && exists $conf{$id}{capacity_used} ) {
              $conf{$id}{capacity_used_percent} = $conf{$id}{capacity_used} / ( $conf{$id}{capacity_total} / 100 );
            }
          }
        }

      }
    }
  }

  #
  # volume groups
  #
  foreach my $volume_group_item_id ( keys %{ $volume_group } ) {
    # Architecture
    my %arch = (
      "item_id"    => $volume_group_item_id,
      "label"      => $volume_group->{$volume_group_item_id}{label},
      "hw_type"    => "swiz",
      "subsystem"  => "volume_group",
      "hostcfg_id" => $cfg->{'hostcfg_id'},
      "parents"    => [$cfg->{'hostcfg_id'}]
    );
    # conf
    #$conf{$volume_group_item_id}{'volume_group_id'} = $volume_group->{$volume_group_item_id}{id};

    push(@arch_volume_groups, \%arch);
  }
  if ( scalar(@arch_volume_groups) > 0 ) {
    push(@architecture, { 'volume_groups' => \@arch_volume_groups } );

    $logger->info("save $wrkdir/volume_groups.json");
    Xormon::save_as_json("$wrkdir/volume_groups.json",$volume_group_json); # save it as json for the further purposes
  }

  #
  # add arch for volumes
  # arch for volumes must be after io_group, bcs parents must be stored firts
  if ( scalar(@arch_volumes) > 0 ) {
    push(@architecture, { 'volumes' => \@arch_volumes } );
  }

  #
  # VOLUME_COPY
  #
  if ( exists $capacity{volume_copy} ) {
    foreach my $volume_id ( sort keys %{ $capacity{volume_copy} } ) {
      foreach my $volume_copy_id ( sort keys %{ $capacity{volume_copy}{$volume_id} } ) {
        my $var    = $capacity{volume_copy}{$volume_id}{$volume_copy_id};
        my $id_tmp = sprintf('%04s', $volume_id); # 1 --> 0001, 22 --> 0022

        if ( exists $translator->{volume}{$id_tmp} ) {
          my $volume_item_id = $translator->{volume}{$id_tmp}; # parent volume
          $var->{item_id} = lc( Xormon::create_hash_key($cfg->{'hostcfg_id'}.$volume_item_id."volume_copy".$volume_copy_id) );

          # Architecture
          my %arch = (
            "item_id"    => $var->{item_id},
            "label"      => $var->{'volume name'}." (copy ".$volume_copy_id.")",
            "hw_type"    => "swiz",
            "subsystem"  => "volume_copy",
            "hostcfg_id" => $cfg->{'hostcfg_id'},
            "parents"    => [$cfg->{'hostcfg_id'},$volume_item_id]
          );

          if ( exists $var->{'pool id'} ) {
            my $pool_id = $var->{'pool id'};

            # check if there is only one pool, copy of the volume should be contained only in one pool
            if ( $pool_id =~ m/\s+/ ) {
              $logger->error("volume_copy: $volume_id : $volume_copy_id : volume copy has multiple pool IDs");
              $logger->error(Dumper $var);
            }
            elsif ( Xormon::isdigit($pool_id) ) {
              # add parent pool and parent child pools
              if ( exists $child_pools{$pool_id} ) {
                push(@{ $arch{parents} }, lc( Xormon::create_hash_key($cfg->{'hostcfg_id'}."child_pool".$pool_id) ));
                # add also parent pool
                if ( exists $child_pools{$pool_id}{parent_pool_id} ) {
                  push(@{ $arch{parents} }, lc( Xormon::create_hash_key($cfg->{'hostcfg_id'}."pool".$child_pools{$pool_id}{parent_pool_id}) ));
                }
              }
              else {
                push(@{ $arch{parents} }, lc( Xormon::create_hash_key($cfg->{'hostcfg_id'}."pool".$pool_id) ));
              }
            }
            else {
              $logger->error("volume_copy: $volume_id : $volume_copy_id : The pool ID was not found");
              $logger->error(Dumper $var);
            }
          }
          # add conf
          $conf{$var->{item_id}}{lun_id} = uc($volume_item_id);
          if ( exists $var->{'logical used capacity (GB)'} && exists $var->{'logical free capacity (GB)'} ) {
            $conf{$var->{item_id}}{logical_capacity_used}  = Xormon::formatNumberByType("int",Xormon::returnBytes($var->{'logical used capacity (GB)'},"GiB"));
            $conf{$var->{item_id}}{logical_capacity_free}  = Xormon::formatNumberByType("int",Xormon::returnBytes($var->{'logical free capacity (GB)'},"GiB"));
            $conf{$var->{item_id}}{logical_capacity_total} = $conf{$var->{item_id}}{logical_capacity_used} + $conf{$var->{item_id}}{logical_capacity_free};

            if ( $conf{$var->{item_id}}{logical_capacity_total} > 0 ) {
              $conf{$var->{item_id}}{logical_capacity_used_percent} = $conf{$var->{item_id}}{logical_capacity_used} / ( $conf{$var->{item_id}}{logical_capacity_total} / 100 );
            }
          }
          if ( exists $var->{'logical provisioned capacity (GB)'} ) {
            $conf{$var->{item_id}}{logical_capacity_provisioned} = Xormon::formatNumberByType("int",Xormon::returnBytes($var->{'logical provisioned capacity (GB)'},"GiB"));
            $conf{$var->{item_id}}{capacity_total}               = $conf{$var->{item_id}}{logical_capacity_provisioned};
          }
          if ( exists $var->{'logical real capacity (GB)'} ) {
            $conf{$var->{item_id}}{logical_capacity_real} = Xormon::formatNumberByType("int",Xormon::returnBytes($var->{'logical real capacity (GB)'},"GiB"));
            $conf{$var->{item_id}}{capacity_used}         = $conf{$var->{item_id}}{logical_capacity_real};
          }
          if ( exists $var->{'thin savings (GB)'} ) {
            $conf{$var->{item_id}}{thin_saving_bytes} = Xormon::formatNumberByType("int",Xormon::returnBytes($var->{'thin savings (GB)'},"GiB"));
            $conf{$var->{item_id}}{capacity_free}     = $conf{$var->{item_id}}{thin_saving_bytes};
          }
          if ( exists $var->{'used_capacity_before_reduction (GB)'} ) {
            $conf{$var->{item_id}}{logical_capacity_used_before_reduction} = Xormon::formatNumberByType("int",Xormon::returnBytes($var->{'used_capacity_before_reduction (GB)'},"GiB"));
          }
          if ( exists $conf{$var->{item_id}}{capacity_total} && $conf{$var->{item_id}}{capacity_total} ne '0' && exists $conf{$var->{item_id}}{capacity_used} ) {
            $conf{$var->{item_id}}{capacity_used_percent} = $conf{$var->{item_id}}{capacity_used} / ( $conf{$var->{item_id}}{capacity_total} / 100 );
          }

          push(@arch_volume_copy, \%arch);
        }
      }
    }
  }
  if ( scalar(@arch_volume_copy) > 0 ) {
    push(@architecture, { 'volume_copy' => \@arch_volume_copy } );
  }

  #
  # NODE (CPU-NODE)
  #
  if ( exists $data->{'cpu-node'} ) {
    foreach ( sort keys %{ $data->{'cpu-node'} } ) {
      my $var = $data->{'cpu-node'}{$_};
      #print Dumper $var;
      if ( exists $var->{id} && exists $var->{name} ) {
        my $id = lc( Xormon::create_hash_key($cfg->{'hostcfg_id'}."node".$var->{id}) );
        # Architecture
        my %arch = (
          "item_id"    => $id,
          "label"      => $var->{name},
          "hw_type"    => "swiz",
          "subsystem"  => "node",
          "hostcfg_id" => $cfg->{'hostcfg_id'},
          "parents"    => [$cfg->{'hostcfg_id'}]
        );
        # translator
        $translator->{'cpu-node'}{ $var->{'name'} } = $id; # find this id in the perf processing
        # assign node to its IO group
        if ( exists $var->{'IO_group_id'} && exists $var->{'IO_group_name'} ) {
          my $io_id = lc( Xormon::create_hash_key($cfg->{'hostcfg_id'}."io_group".$var->{'IO_group_id'}) );
          $io_group->{$io_id}{label} = $var->{'IO_group_name'};
          $io_group->{$io_id}{id}    = $var->{'IO_group_id'};
          push(@{ $arch{parents} }, $io_id);
        }
        # conf
        #if ( exists $var->{'enclosure_serial_number'} ) { $conf{$id}{'serial'}        = $var->{'enclosure_serial_number'}; }
        #if ( exists $var->{'status'} )                  { $conf{$id}{'status'}        = $var->{'status'}; }
        if ( exists $var->{'WWNN'} ) {
          #$conf{$id}{'wwn'} = $var->{'WWNN'};
          # WWN for mapping
          $arch{wwn} = Xormon::formatWWN($var->{'WWNN'});
        }

        #'product_mtm' => '6099-24C',
        #'config_node' => 'yes',
        #'IO_group_id' => '0',
        #'iscsi_name' => 'iqn.1986-03.com.ibm:2145.cluster01.node1',
        #'canister_id' => '1',
        #'panel_name' => '01-1',
        #'hardware' => 'TB4',
        #'enclosure_id' => '1',

        push(@arch_nodes, \%arch);
      }
    }
  }
  if ( scalar(@arch_nodes) > 0 ) {
    push(@architecture, { 'nodes' => \@arch_nodes } );
  }

  #
  # IO_GROUP (built after volumes and nodes, both of which can discover new IO groups)
  #
  foreach my $io_group_id ( keys %{ $io_group } ) {
    # Architecture
    my %arch = (
      "item_id"    => $io_group_id,
      "label"      => $io_group->{$io_group_id}{label},
      "hw_type"    => "swiz",
      "subsystem"  => "io_group",
      "hostcfg_id" => $cfg->{'hostcfg_id'},
      "parents"    => [$cfg->{'hostcfg_id'}]
    );
    # conf
    #$conf{$io_group_id}{'io_group_id'} = $io_group->{$io_group_id}{id};

    push(@arch_io_groups, \%arch);
  }
  if ( scalar(@arch_io_groups) > 0 ) {
    push(@architecture, { 'io_groups' => \@arch_io_groups } );
  }

  #
  # PORT
  #
  # only FC ports are presented in conf files
  my %fc_ports;
  if ( exists $data->{'port'} ) {
    foreach ( sort keys %{ $data->{'port'} } ) {
      my $var = $data->{'port'}{$_};
      #print Dumper $var; next;
      if ( exists $var->{port_name} ) {
        my $id = lc( Xormon::create_hash_key($cfg->{'hostcfg_id'}."port".$var->{port_name}) );
        # Architecture
        my %arch = (
          "item_id"    => $id,
          "label"      => $var->{port_name},
          "hw_type"    => "swiz",
          "subsystem"  => "port",
          "hostcfg_id" => $cfg->{'hostcfg_id'},
          "parents"    => [$cfg->{'hostcfg_id'}]
        );
        # WWN for mapping
        if ( exists $var->{'WWPN'} ) {
          $arch{wwn}      = Xormon::formatWWN($var->{'WWPN'});
          $conf{$id}{wwn} = $var->{'WWPN'};
        }
        # conf
        $fc_ports{$id} = $id;
        #if ( exists $var->{'status'} )        { $conf{$id}{'status'}        = $var->{'status'}; }
        #if ( exists $var->{'fc_io_port_id'} ) { $conf{$id}{'fc_io_port_id'} = $var->{'fc_io_port_id'}; }
        #if ( exists $var->{'id'} )            { $conf{$id}{'id'}            = $var->{'id'}; }
        #if ( exists $var->{'node_name'} )     { $conf{$id}{'node_name'}     = $var->{'node_name'}; }
        #if ( exists $var->{'node_id'} )       { $conf{$id}{'node_id'}       = $var->{'node_id'}; }
        #if ( exists $var->{'type'} )          { $conf{$id}{'type'}          = $var->{'type'}; }
        #if ( exists $var->{'port_id'} )       { $conf{$id}{'port_id'}       = $var->{'port_id'}; }

        #if ( exists $conf{$id}{'type'} && $conf{$id}{'type'} eq "fc" && exists $conf{$id}{'WWPN'} ) {
        if ( exists $var->{'type'} && $var->{'type'} eq "fc" && exists $var->{'WWPN'} ) {
          #$arch{label} = "$var->{port_name} (FC $conf{$id}{'WWPN'})";
          $arch{label} = "$var->{port_name} (FC $var->{'WWPN'})";
        }

        #'port_name' => 'node1_p01',
        #'port_speed' => '4Gb',
        #'attachment' => 'switch',
        #'nportid' => '750700',

        push(@arch_ports, \%arch);
      }
    }
  }
  # find the rest of the ports
  if ( -f "$wrkdir/ports.json" ) {
    my $ports = Xormon::read_json("$wrkdir/ports.json");
    foreach my $port_name ( keys %{ $ports } ) {
      my $id = $ports->{$port_name}{id};

      #if ( exists $conf{$id} ) { next; } # this FC port has been already added
      if ( exists $fc_ports{$id} ) { next; } # this FC port has been already added

      # Architecture
      my %arch = (
        "item_id"    => $id,
        "label"      => $port_name,
        "hw_type"    => "swiz",
        "subsystem"  => "port",
        "hostcfg_id" => $cfg->{'hostcfg_id'},
        "parents"    => [$cfg->{'hostcfg_id'}]
      );
      # conf
      if ( exists $ports->{$port_name}{port_type} ) {
        #$conf{$id}{'type'} = $ports->{$port_name}{port_type};
        $arch{label} = "$port_name ($ports->{$port_name}{port_type})";
      }

      push(@arch_ports, \%arch);
    }
  }
  if ( scalar(@arch_ports) > 0 ) {
    push(@architecture, { 'ports' => \@arch_ports } );
  }

  #
  # MDISK (RANK) -- built before DRIVE, since drives link to mdisks via %mdisk_translator
  #
  if ( exists $data->{'rank'} ) {
    foreach ( sort keys %{ $data->{'rank'} } ) {
      my $var = $data->{'rank'}{$_};
      #print Dumper $var; next;
      if ( exists $var->{mdisk_id} && exists $var->{name} ) {
        my $id = lc( Xormon::create_hash_key($cfg->{'hostcfg_id'}."mdisk".$var->{mdisk_id}) );
        # translator: drives reference their owning mdisk by its numeric 'id', not by
        # this section's 'mdisk_id' (which is actually the formatted drive-style label,
        # e.g. "0000", used above to compute this mdisk's own item_id)
        if ( exists $var->{'id'} ) {
          $mdisk_translator{ $var->{'id'} } = $id;
        }
        # Architecture
        my %arch = (
          "item_id"    => $id,
          "label"      => $var->{name},
          "hw_type"    => "swiz",
          "subsystem"  => "mdisk",
          "hostcfg_id" => $cfg->{'hostcfg_id'},
          "parents"    => [$cfg->{'hostcfg_id'}]
        );
        # assign mdisk to its pool (child pool if applicable, plus its parent pool)
        if ( exists $var->{'mdisk_grp_id'} && $var->{'mdisk_grp_id'} ne '' ) {
          if ( exists $child_pools{$var->{'mdisk_grp_id'}} ) {
            push(@{ $arch{parents} }, lc( Xormon::create_hash_key($cfg->{'hostcfg_id'}."child_pool".$var->{'mdisk_grp_id'}) ));
            # add also parent pool
            if ( exists $child_pools{ $var->{'mdisk_grp_id'} }{parent_pool_id} ) {
              push(@{ $arch{parents} }, lc( Xormon::create_hash_key($cfg->{'hostcfg_id'}."pool".$child_pools{ $var->{'mdisk_grp_id'} }{parent_pool_id}) ));
            }
          }
          else {
            push(@{ $arch{parents} }, lc( Xormon::create_hash_key($cfg->{'hostcfg_id'}."pool".$var->{'mdisk_grp_id'}) ));
          }
        }
        # conf
        if ( exists $var->{'status'} )   { $conf{$id}{'status'}         = $var->{'status'}; }
        if ( exists $var->{'id'} )       { $conf{$id}{'id'}             = $var->{'id'}; }
        if ( exists $var->{'tier'} )     { $conf{$id}{'tier'}           = $var->{'tier'}; }
        if ( exists $var->{'mode'} )     { $conf{$id}{'mode'}           = $var->{'mode'}; }
        if ( exists $var->{'capacity'} ) { $conf{$id}{'capacity_total'} = $var->{'capacity'}; }

        #'dedupe' => 'no',
        #'hw_compressed' => 'no',

        if ( exists $var->{'UID'} && $var->{'UID'} ne '' ) {
          $conf{$id}{'remote_lun_id'} = uc( substr($var->{'UID'}, 0, 32) );
        }

        push(@arch_mdisks, \%arch);
      }
    }
  }
  if ( scalar(@arch_mdisks) > 0 ) {
    push(@architecture, { 'mdisks' => \@arch_mdisks } );
  }

  #
  # DRIVE
  #
  if ( exists $data->{'drive'} ) {
    foreach ( sort keys %{ $data->{'drive'} } ) {
      my $var = $data->{'drive'}{$_};
      #print Dumper $var; next;
      if ( exists $var->{drive_id} ) {
        my $id = lc( Xormon::create_hash_key($cfg->{'hostcfg_id'}."drive".$var->{drive_id}) );
        # Architecture
        my %arch = (
          "item_id"    => $id,
          "label"      => $var->{drive_id},
          "hw_type"    => "swiz",
          "subsystem"  => "drive",
          "hostcfg_id" => $cfg->{'hostcfg_id'},
          "parents"    => [$cfg->{'hostcfg_id'}]
        );
        # assign drive to its owning mdisk (drive's 'mdisk_id' is the mdisk's numeric
        # 'id', looked up via %mdisk_translator built above)
        if ( exists $var->{'mdisk_id'} && exists $mdisk_translator{$var->{'mdisk_id'}} ) {
          push(@{ $arch{parents} }, $mdisk_translator{$var->{'mdisk_id'}});
        }
        # conf
        if ( exists $var->{'status'} )   { $conf{$id}{'status'}         = $var->{'status'}; }
        if ( exists $var->{'member_id'} ) { $conf{$id}{'member_id'}      = $var->{'member_id'}; }
        if ( exists $var->{'id'} )       { $conf{$id}{'id'}             = $var->{'id'}; }
        if ( exists $var->{'slot_id'} )  { $conf{$id}{'slot_id'}        = $var->{'slot_id'}; }
        if ( exists $var->{'capacity'} ) { $conf{$id}{'capacity_total'} = $var->{'capacity'}; }

        #'tech_type' => 'tier_enterprise',
        #'use' => 'member',
        #'enclosure_id' => '1',

        push(@arch_drives, \%arch);
      }
    }
  }
  if ( scalar(@arch_drives) > 0 ) {
    push(@architecture, { 'drives' => \@arch_drives } );
  }

  #
  # CPU (CPU-CORE)
  #
  if ( -f "$wrkdir/cpu.json" ) {
    my $cpu = Xormon::read_json("$wrkdir/cpu.json");
    foreach my $cpu_name ( keys %{ $cpu } ) {
      my $id = $cpu->{$cpu_name}{id};

      # Architecture
      my %arch = (
        "item_id"    => $id,
        "label"      => $cpu_name,
        "hw_type"    => "swiz",
        "subsystem"  => "cpu",
        "hostcfg_id" => $cfg->{'hostcfg_id'},
        "parents"    => [$cfg->{'hostcfg_id'}]
      );
      # conf

      push(@arch_cpus, \%arch);
    }
  }
  if ( scalar(@arch_cpus) > 0 ) {
    push(@architecture, { 'cpus' => \@arch_cpus } );
  }

  #
  # HOST (this info is collected only once per day)
  #
  my $update_hosts = 0;
  if ( exists $data->{'host'} ) {
    foreach ( sort keys %{ $data->{'host'} } ) {
      my $var = $data->{'host'}{$_};
      #print Dumper $var; next;
      if ( exists $var->{host_id} && exists $var->{name} ) {
        $update_hosts++
      }
    }
  }
  if ( $update_hosts > 0 ) {
    Xormon::save_as_json("$wrkdir/host.json",$data->{'host'}); # save it as json for the further purposes
  }
  if ( -f "$wrkdir/host.json" && Xormon::file_time_diff("$wrkdir/host.json") < 86400 ) {
    my %hosts = %{ Xormon::read_json("$wrkdir/host.json") };
    foreach ( sort keys %hosts ) {
      my $var = $hosts{$_};
      if ( exists $var->{host_id} && exists $var->{name}) {
        my $id = lc( Xormon::create_hash_key($cfg->{'hostcfg_id'}."host".$var->{host_id}) );
        # Architecture
        my %arch = (
          "item_id"    => $id,
          "label"      => $var->{name},
          "hw_type"    => "swiz",
          "subsystem"  => "host",
          "hostcfg_id" => $cfg->{'hostcfg_id'},
          "parents"    => [$cfg->{'hostcfg_id'}]
        );
        # conf
        #if ( exists $var->{'status'} )         { $conf{$id}{'status'}         = $var->{'status'}; }
        #if ( exists $var->{'id'} )             { $conf{$id}{'id'}             = $var->{'id'}; }
        #'iogrp_count' => '1',
        #'IQN WWPN' => '50014380167D073C 50014380167D073E',
        #'id' => '1',
        #'host_id' => '0001',
        #'port_count' => '2',
        #'Volume Names' => 'vmware-dev01'
        #'Volume IDs' => '0002',
        if ( exists $var->{'Volume IDs'} ) {
          my %vols;
          foreach my $volume_id ( split(/\s+/, $var->{'Volume IDs'}) ) {
            if ( exists $vols{$volume_id}) {
              next; # already discovered volume, there was an issue for some devices, where children (volumes) were twice...
            }
            else {
              $vols{$volume_id} = $volume_id;
            }
            if ( exists $translator->{volume}{$volume_id} ) {
              #print "host: $var->{name} : volume_id=$volume_id --> $translator->{volume}{$volume_id}\n";
              push(@{ $arch{children} }, $translator->{volume}{$volume_id});
            }
          }
        }

        push(@arch_hosts, \%arch);

        # host cluster
        if ( exists $var->{'host_cluster_id'} && $var->{'host_cluster_id'} ne '' && exists $var->{'host_cluster_name'} && $var->{'host_cluster_name'} ne '' ) {
          $host_cluster{$var->{'host_cluster_id'}}{id}    = $var->{'host_cluster_id'};
          $host_cluster{$var->{'host_cluster_id'}}{label} = $var->{'host_cluster_name'};

          if ( exists $var->{'Volume IDs'} ) {
            foreach my $volume_id ( split(/\s+/, $var->{'Volume IDs'}) ) {
              $host_cluster{$var->{'host_cluster_id'}}{volumes}{$volume_id} = $volume_id;
            }
          }
        }
      }
    }
  }
  if ( scalar(@arch_hosts) > 0 ) {
    push(@architecture, { 'hosts' => \@arch_hosts } );
  }

  #
  # host cluster
  #
  foreach my $id ( sort keys %host_cluster ) {
    my $item_id = lc( Xormon::create_hash_key($cfg->{'hostcfg_id'}."host_cluster".$id) );
    # Architecture
    my %arch = (
      "item_id"    => $item_id,
      "label"      => $host_cluster{$id}{label},
      "hw_type"    => "swiz",
      "subsystem"  => "cluster",
      "hostcfg_id" => $cfg->{'hostcfg_id'},
      "parents"    => [$cfg->{'hostcfg_id'}]
    );
    #print Dumper $host_cluster{$id};
    if ( exists $host_cluster{$id}{volumes} ) {
      foreach my $volume_id ( sort keys %{ $host_cluster{$id}{volumes} } ) {
        if ( exists $translator->{volume}{$volume_id} ) {
          push(@{ $arch{children} }, $translator->{volume}{$volume_id});
        }
      }
    }

    push(@arch_host_cluster, \%arch);
  }
  if ( scalar(@arch_host_cluster) > 0 ) {
    push(@architecture, { 'cluster' => \@arch_host_cluster } );
  }

  #
  # TIER
  #
  foreach my $tier_name ( sort keys %{ $tiers{tier} } ) {
    if ( exists $tiers{tier}{$tier_name}{'mdisk count'} && Xormon::isdigit($tiers{tier}{$tier_name}{'mdisk count'}) && $tiers{tier}{$tier_name}{'mdisk count'} > 0 ) {
      my $id    = lc( Xormon::create_hash_key($cfg->{'hostcfg_id'}."TIER".$tier_name) );
      my $label = $tier_name;

      if ( $tier_name eq "TIER-Enterprise" ) {
        $label = "Enterprise Disk";
      }
      elsif ( $tier_name eq "TIER-Nearline" ) {
        $label = "Nearline Disk";
      }
      else {
        $label =~ s/-/ /g;
      }
      # Architecture
      my %arch = (
        "item_id"   => $id,
        "label"     => $label,
        "hw_type"   => "swiz",
        "subsystem" => "tier",
        "parents"   => [$cfg->{'hostcfg_id'}],
        "hostcfg_id" => $cfg->{'hostcfg_id'}
      );

      push(@arch_tiers, \%arch);
    }
  }
  if ( scalar(@arch_tiers) > 0 ) {
    push(@architecture, { 'tiers' => \@arch_tiers } );
  }

  #
  # MIRROR
  #
  if ( exists $data->{mirror} ) {

    my %mirror_status_map = (
      "consistent_copying"             => "ok",
      "consistent_synchronized"        => "ok",
      "inconsistent_copying"           => "warning",
      "consistent_disconnected"        => "error",
      "inconsistent_disconnected"      => "error",
      "consistent_stopped"             => "error",
      "inconsistent_stopped"           => "error",
      "idling_disconnected"            => "error",
      "idling"                         => "error",
    );

    my %mirror_type = (
      "metro"         => "metro",
      "Metro Mirror"  => "metro",
      "Synchronous"   => "metro",
      "Active"        => "metro",
      "global"        => "global",
      "active"        => "global",
      "Global Copy"   => "global",
      "Asynchronous"  => "global",
      "Adaptive Copy" => "global",
      "activeactive"  => "global",
      "SnapshotsOnly" => "metro",
      "Async"         => "global",
      "Sync"          => "metro",
      "Periodic"      => "periodic"
    );

    foreach ( sort keys %{ $data->{mirror} } ) {
      my $var = $data->{mirror}{$_};

      my %mirror_hash;
      if (exists $var->{'id'} && exists $mirror_translator{$var->{'id'}}) {
        $mirror_hash{'item_id'} = $mirror_translator{$var->{'id'}};
        if (exists $var->{'state'} && $var->{'state'} ne "") {
          my $state = $var->{'state'};
          # set severity from mirror_status_map
          $mirror_hash{'severity'} = exists $mirror_status_map{$state}
            ? $mirror_status_map{$state}
            : "unknown";
          # set type prefix from mirror_type if possible, state only otherwise
          $mirror_hash{'type_state'} = exists $var->{'copy_type'}
            ? (exists $mirror_type{$var->{'copy_type'}}
              ? "$mirror_type{$var->{'copy_type'}} / $state"
              : "$var->{'copy_type'} / $state")
            : $state;
          # target system_name clustername
          ## check if machine name not same as master_cluster_name -> remote relation
          if ( exists $data->{device}{'Machine Name'} && exists $var->{'master_cluster_name'} && $data->{device}{'Machine Name'} ne $var->{'master_cluster_name'} ) {
            # if remote set as target
            $mirror_hash{'target_hostcfg_id'} = $cfg->{'hostcfg_id'};
          }
          else {
            $mirror_hash{'source_hostcfg_id'} = $cfg->{'hostcfg_id'};
          }
          # source, target systems, for swiz using 'master_cluster_name' and 'aux_cluster_name'
          $mirror_hash{'system_name'}           = $var->{'master_cluster_name'} if exists $var->{'master_cluster_name'};
          $mirror_hash{'remote_system_name'}    = $var->{'aux_cluster_name'}    if exists $var->{'aux_cluster_name'};
          # source/target vol ids
          $mirror_hash{'source_vol_id'}         = $var->{'id'};
          $mirror_hash{'source_vol_name'}       = $var->{'master_vdisk_name'}   if exists $var->{'master_vdisk_name'};
          $mirror_hash{'target_vol_id'}         = $var->{'aux_vdisk_id'}        if exists $var->{'aux_vdisk_id'};
          $mirror_hash{'target_vol_name'}       = $var->{'aux_vdisk_name'}      if exists $var->{'aux_vdisk_name'};
          # swiz returns master/aux, we change it for BE to primary/secondary
          if (exists $var->{'primary'}) {
            $mirror_hash{'role'} = $var->{'primary'} eq 'master' ? 'primary'
            : $var->{'primary'} eq 'aux' ? 'secondary'
            : undef;
          }
          $mirror_hash{'progress'}              = $var->{'progress'}            if exists $var->{'progress'};
          # freeze_time
          if (exists $var->{'freeze_time'} && $var->{'freeze_time'} ne "") {
            my $orig_freeze = $var->{'freeze_time'};
            if ($orig_freeze =~ m|(\d{4})/(\d{2})/(\d{2})/(\d{2})/(\d{2})/(\d{2})|) { # '2023/10/30/14/23/10'
              my $formatted_time = sprintf("%04d-%02d-%02d %02d:%02d:%02d", $1, $2, $3, $4, $5, $6); # '2023-10-30 14:22:45'
              if ( exists $data->{device}{'Storage Timezone'} && $data->{device}{'Storage Timezone'} ne "" ) {
                my $tz_full = $data->{device}{'Storage Timezone'}; # '359 Europe/Belgrade'
                my (undef, $tz) = split(/\s+/, $tz_full); # 'Europe/Belgrade'
                my ($freeze_time, undef) = convert_time($formatted_time, $tz); # convert with tz
                if (Xormon::isdigit($freeze_time)) {
                  $mirror_hash{'freeze_time'} = $freeze_time; # save ts in s
                }
              }
            }
          }

          if ( exists $var->{'master_cluster_name'} && exists $var->{'aux_cluster_name'} && $var->{'master_cluster_name'} eq $var->{'aux_cluster_name'} ) {
            $mirror_hash{'selfLink'} = 1;
            if ( exists $var->{'aux_vdisk_id'} && exists $mirror_translator{$var->{'aux_vdisk_id'}} ) {
              $mirror_hash{'selfLinkTargetVolId'} = $mirror_translator{$var->{'aux_vdisk_id'}};
            }
          }
          # consistency groups
          if (exists $var->{'consistency_group_id'} && $var->{'consistency_group_id'} ne "") {
            $mirror_hash{'consistency_group_id'} = $var->{'consistency_group_id'};

            unless (exists $consistency_groups_hash{$var->{'consistency_group_id'}}) {
              $consistency_groups_hash{$var->{'consistency_group_id'}}{'id'} = $var->{'consistency_group_id'};
            }

            if (defined $var->{'consistency_group_name'} && $var->{'consistency_group_name'} ne "") {
              $mirror_hash{'consistency_group_label'} = $var->{'consistency_group_name'};

              if (!exists $consistency_groups_hash{$var->{'consistency_group_id'}}{'label'}) {
                $consistency_groups_hash{$var->{'consistency_group_id'}}{'label'} = $var->{'consistency_group_name'};
              }
            }
          }
          push @{ $mirrors_hash{'mirrors'} }, \%mirror_hash;
        }
      }
    }
  }
  foreach my $group_id (keys %consistency_groups_hash) {
    my %group_hash = ( consistency_group_id => $consistency_groups_hash{$group_id}{'id'} );
    if ( exists $consistency_groups_hash{$group_id}{'label'} ) {
      $group_hash{'label'} = $consistency_groups_hash{$group_id}{'label'}
    }
    push @{ $mirrors_hash{'consistencyGroups'} }, \%group_hash;
  }

  # SNAPSHOT
  if (exists $data->{flashcopy}){
    my %snapshot_status_map = (
      "prepared"         => "warning",
      "suspended"        => "warning",
      "preparing"        => "warning",
      "stopped"          => "error",
      "stopping"         => "warning"
    );
    #print Dumper \$data->{flashcopy};
    foreach ( sort keys %{ $data->{flashcopy} } ) {
      my $var = $data->{flashcopy}{$_};
      my %snapshot_hash;
      if (exists $var->{'source_vdisk_id'} && exists $mirror_translator{$var->{'source_vdisk_id'}} && exists $var->{'target_vdisk_id'} && exists $mirror_translator{$var->{'target_vdisk_id'}}) {
        if (defined $conf{$mirror_translator{$var->{'source_vdisk_id'}}}{'rc_change'}){
          delete $conf{$mirror_translator{$var->{'source_vdisk_id'}}}{'rc_change'};
          next;
        }
        my $start_time;
        if ( defined $var->{'start_time'} ) {
          my @date       = split( "", $var->{'start_time'} );
          my $size_array = scalar @date;
          if ( $size_array == 12 ) {
            my $time = "20$date[0]$date[1]:$date[2]$date[3]:$date[4]$date[5]" . "T" . "$date[6]$date[7]:$date[8]$date[9]:$date[10]$date[11]";
            $start_time = str2time($time) * 1000;
          }
        }
        my $status_val = exists $var->{'status'} ? $var->{'status'} : undef;
        $snapshot_hash{'source_item_id'}    = $mirror_translator{$var->{'source_vdisk_id'}};
        $snapshot_hash{'target_item_id'}    = $mirror_translator{$var->{'target_vdisk_id'}};
        $snapshot_hash{'name'}              = $var->{'name'}         if exists $var->{'name'};
        $snapshot_hash{'group'}             = $var->{'group_name'}   if exists $var->{'group_name'};
        $snapshot_hash{'source_vol_id'}     = $var->{'source_vdisk_id'} if exists $var->{'source_vdisk_id'};
        $snapshot_hash{'start_time'}        = $start_time if defined $start_time;
        $snapshot_hash{'progress'}          = $var->{'progress'} if Xormon::isdigit($var->{'progress'});
        $snapshot_hash{'target_vol_id'}     = $var->{'target_vdisk_id'} if exists $var->{'target_vdisk_id'};
        $snapshot_hash{'source_hostcfg_id'} = $cfg->{'hostcfg_id'};
        $snapshot_hash{'severity'} = (defined $status_val && exists $snapshot_status_map{$status_val}) ? $snapshot_status_map{$status_val} : 'ok';
        push @{ $snapshots{'snapshots'} }, \%snapshot_hash;
      }
    }
  }

  #
  # Copy Data/Policy-based
  #
  #
  # arch + conf
  #
  if ( exists $data->{'volume_snapshot'} ) {
    foreach ( sort keys %{ $data->{'volume_snapshot'} } ) {
      my $var = $data->{'volume_snapshot'}{$_};

      if ( exists $var->{volume_id} && exists $var->{snapshot_id} && exists $var->{volume_name} && exists $var->{snapshot_name} ) {
        my $id_tmp = sprintf('%04s', $var->{'volume_id'}); # 1 --> 0001, 22 --> 0022
        if ( exists $translator->{volume}{$id_tmp} ) {
          #my $id = lc( Xormon::create_hash_key($cfg->{'hostcfg_id'}."volume_snapshot".$var->{volume_name}.$var->{snapshot_name}) );
          my $id = lc( Xormon::create_hash_key($cfg->{'hostcfg_id'}."volume_snapshot".$translator->{volume}{$id_tmp}."-".$var->{snapshot_id}) );
          # Architecture
          my %arch = (
            "item_id"    => $id,
            "label"      => "$var->{volume_name} - $var->{snapshot_name}",
            "hw_type"    => "swiz",
            "subsystem"  => "volume_snapshot",
            "hostcfg_id" => $cfg->{'hostcfg_id'},
            "parents"    => [$cfg->{'hostcfg_id'}]
          );
          push(@{ $arch{parents} }, $translator->{volume}{$id_tmp});
          push(@arch_volumesnapshot, \%arch);
          # conf
          #if ( exists $var->{'mdisk_name'} ) { $conf{$id}{'mdisk_name'}     = $var->{'mdisk_name'}; }
          #foreach my $metric (sort keys %{ $var }) {
          #  $conf{$id}{$metric} = $var->{$metric}
          #}
        }
      }
    }
  }
  if ( scalar(@arch_volumesnapshot) > 0 ) {
    push(@architecture, { 'volume_snapshot' => \@arch_volumesnapshot } );
  }
  #if ( exists $data->{'volume_group_snapshot'} ) {
  #  foreach ( sort keys %{ $data->{'volume_group_snapshot'} } ) {
  #    my $var = $data->{'volume_group_snapshot'}{$_};
  #    #'protection_written_capacity' => '121908756480',
  #    #'parent_uid' => '1',
  #    #'name' => 'snapshot8',
  #    #'safeguarded' => 'no',
  #    #'expiration_time' => '250909160041',
  #    #'matches_group' => 'yes',
  #    #'auto_snapshot' => 'yes',
  #    #'protection_provisioned_capacity' => '4707284156416',
  #    #'state' => 'active',
  #    #'id' => '8',
  #    #'time' => '250908160041',
  #    #'volume_group_name' => 'ESXi',
  #    #'volume_group_id' => '1'
  #
  #    if ( exists $var->{volume_group_name} && exists $var->{name} ) {
  #      my $id = lc( Xormon::create_hash_key($cfg->{'hostcfg_id'}."volume_group_snapshot".$var->{volume_group_name}.$var->{name}) );
  #      # Architecture
  #      my %arch = (
  #        "item_id"    => $id,
  #        "label"      => $var->{volume_group_name},
  #        "hw_type"    => "swiz",
  #        "subsystem"  => "volume_group_snapshot",
  #        "hostcfg_id" => $cfg->{'hostcfg_id'},
  #        "parents"    => [$cfg->{'hostcfg_id'}]
  #      );
  #      # conf
  #      #if ( exists $var->{'mdisk_name'} ) { $conf{$id}{'mdisk_name'}     = $var->{'mdisk_name'}; }
  #      foreach my $metric (sort keys %{ $var }) {
  #        $conf{$id}{$metric} = $var->{$metric}
  #      }
  #      push(@arch_volumegroupsnapshot, \%arch);
  #    }
  #  }
  #}
  #if ( scalar(@arch_volumegroupsnapshot) > 0 ) {
  #  push(@architecture, { 'volume_group_snapshot' => \@arch_volumegroupsnapshot } );
  #}


  #
  # save architecture
  #
  foreach my $item ( @architecture ) {
    while ( my ( $key, $val ) = each( %{ $item } ) ) {
      my $items_count = scalar(@{ $val });
      my $rc_arch     = $xormon->saveArchitecture(\@{ $val });
      $logger->info("save architecture: $key: $rc_arch ($items_count items)");
    }
  }

  #
  # save configuration
  #
  my $rc_conf = $xormon->saveConfJSON(\%conf);
  $logger->info("save conf: $rc_conf");

  #
  # Save mirrors
  #
  if ( exists $mirrors_hash{'mirrors'} && scalar(@{ $mirrors_hash{'mirrors'} }) > 0 ) {
    my $rc_mirror = $xormon->saveMirrors(\%mirrors_hash);
    $logger->info("save mirror: $rc_mirror");
  }

  #
  # Save snapshots
  #
  if ( exists $snapshots{'snapshots'} && scalar(@{ $snapshots{'snapshots'} }) > 0 ) {
    my $rc_snapshot = $xormon->saveSnapshots(\%snapshots);
    $logger->info("save snapshot: $rc_snapshot");
  }

  #print "#################### Architecture\n";
  #print Dumper @architecture;
  #print "#################### CONF\n";
  #print Dumper \%conf;

  #
  # Copy Data/Policy-based (only to device cfg)
  #
  #
  # volume_snapshot
  #
  my %volume_snapshot_json;
  my @volume_snapshot = ();
  if ( exists $data->{'volume_snapshot'} ) {
    foreach ( sort keys %{ $data->{'volume_snapshot'} } ) {
      # format time
      if ( exists $data->{'volume_snapshot'}{$_}{'time'} && $data->{'volume_snapshot'}{$_}{'time'} =~ /^\d{12}$/ ) {
        my ($year, $month, $day, $hours, $minutes, $seconds) = $data->{'volume_snapshot'}{$_}{'time'} =~ /\d{1,2}/g;
        $data->{'volume_snapshot'}{$_}{'time'} = "$day.$month.20$year $hours:$minutes:$seconds";
      }
      if ( exists $data->{'volume_snapshot'}{$_}{'expiration_time'} && $data->{'volume_snapshot'}{$_}{'expiration_time'} =~ /^\d{12}$/ ) {
        my ($year, $month, $day, $hours, $minutes, $seconds) = $data->{'volume_snapshot'}{$_}{'expiration_time'} =~ /\d{1,2}/g;
        $data->{'volume_snapshot'}{$_}{'expiration_time'} = "$day.$month.20$year $hours:$minutes:$seconds";
      }
      # convert capacity
      if ( exists $data->{'volume_snapshot'}{$_}{'written_capacity'} && Xormon::isdigit($data->{'volume_snapshot'}{$_}{'written_capacity'}) ) {
        $data->{'volume_snapshot'}{$_}{'written_capacity_bytes'} = $data->{'volume_snapshot'}{$_}{'written_capacity'};
        $data->{'volume_snapshot'}{$_}{'written_capacity'} = $data->{'volume_snapshot'}{$_}{'written_capacity'} / 1024; # from B to KiB
        $data->{'volume_snapshot'}{$_}{'written_capacity'} = $data->{'volume_snapshot'}{$_}{'written_capacity'} / 1024; # from KiB to MiB
        $data->{'volume_snapshot'}{$_}{'written_capacity'} = sprintf('%.2f', $data->{'volume_snapshot'}{$_}{'written_capacity'} / 1024); # from MiB to GiB
      }
      # add item_id for volume group for link purposes
      if ( exists $data->{'volume_snapshot'}{$_}{'volume_group_id'} ) {
        $data->{'volume_snapshot'}{$_}{'volume_group_item_id'} = lc( Xormon::create_hash_key($cfg->{'hostcfg_id'}."volume_group".$data->{'volume_snapshot'}{$_}{'volume_group_id'}) );
      }
      # add item_id for volume for link purposes
      if ( exists $data->{'volume_snapshot'}{$_}{'volume_id'} ) {
        my $id_tmp = sprintf('%04s', $data->{'volume_snapshot'}{$_}{'volume_id'}); # 1 --> 0001, 22 --> 0022

        if ( exists $translator->{volume}{$id_tmp} ) {
          $data->{'volume_snapshot'}{$_}{'volume_item_id'} = $translator->{volume}{$id_tmp};

          # save data for further usage in perf saving
          push(@{ $volume_snapshot_json{ $data->{'volume_snapshot'}{$_}{'volume_item_id'} } }, $data->{'volume_snapshot'}{$_});
        }
      }
      if ( scalar keys(%{ $data->{'volume_snapshot'}{$_} }) > 0 ) {
        push(@volume_snapshot, $data->{'volume_snapshot'}{$_});
      }
    }
  }
  # save volume_snapshot cfg
  my $rc_volume_snapshot = $xormon->saveConfJSON( { $cfg->{'hostcfg_id'} => { "volume_snapshot_cfg" => encode_json(\@volume_snapshot) } }, 1 );
  $logger->info("save volume_snapshot cfg: $rc_volume_snapshot"." (".scalar(@volume_snapshot)." items)");
  # save volume_snapshot json
  Xormon::save_as_json("$wrkdir/volume_snapshot.json",\%volume_snapshot_json);
  $logger->info("save volume_snapshot.json: (".scalar(@volume_snapshot)." items)");

  #
  # volume_group_snapshot
  #
  my %volume_group_snapshot_json;
  my @volume_group_snapshot = ();
  if ( exists $data->{'volume_group_snapshot'} ) {
    foreach ( sort keys %{ $data->{'volume_group_snapshot'} } ) {
      # format time
      if ( exists $data->{'volume_group_snapshot'}{$_}{'time'} && $data->{'volume_group_snapshot'}{$_}{'time'} =~ /^\d{12}$/ ) {
        my ($year, $month, $day, $hours, $minutes, $seconds) = $data->{'volume_group_snapshot'}{$_}{'time'} =~ /\d{1,2}/g;
        $data->{'volume_group_snapshot'}{$_}{'time'} = "$day.$month.20$year $hours:$minutes:$seconds";
      }
      if ( exists $data->{'volume_group_snapshot'}{$_}{'expiration_time'} && $data->{'volume_group_snapshot'}{$_}{'expiration_time'} =~ /^\d{12}$/ ) {
        my ($year, $month, $day, $hours, $minutes, $seconds) = $data->{'volume_group_snapshot'}{$_}{'expiration_time'} =~ /\d{1,2}/g;
        $data->{'volume_group_snapshot'}{$_}{'expiration_time'} = "$day.$month.20$year $hours:$minutes:$seconds";
      }
      # convert capacity
      if ( exists $data->{'volume_group_snapshot'}{$_}{'protection_written_capacity'} && Xormon::isdigit($data->{'volume_group_snapshot'}{$_}{'protection_written_capacity'}) ) {
        $data->{'volume_group_snapshot'}{$_}{'protection_written_capacity_bytes'} = $data->{'volume_group_snapshot'}{$_}{'protection_written_capacity'};
        $data->{'volume_group_snapshot'}{$_}{'protection_written_capacity'} = $data->{'volume_group_snapshot'}{$_}{'protection_written_capacity'} / 1024; # from B to KiB
        $data->{'volume_group_snapshot'}{$_}{'protection_written_capacity'} = $data->{'volume_group_snapshot'}{$_}{'protection_written_capacity'} / 1024; # from KiB to MiB
        $data->{'volume_group_snapshot'}{$_}{'protection_written_capacity'} = sprintf('%.2f', $data->{'volume_group_snapshot'}{$_}{'protection_written_capacity'} / 1024); # from MiB to GiB
      }
      if ( exists $data->{'volume_group_snapshot'}{$_}{'protection_provisioned_capacity'} && Xormon::isdigit($data->{'volume_group_snapshot'}{$_}{'protection_provisioned_capacity'}) ) {
        $data->{'volume_group_snapshot'}{$_}{'protection_provisioned_capacity_bytes'} = $data->{'volume_group_snapshot'}{$_}{'protection_provisioned_capacity'};
        $data->{'volume_group_snapshot'}{$_}{'protection_provisioned_capacity'} = $data->{'volume_group_snapshot'}{$_}{'protection_provisioned_capacity'} / 1024; # from B to KiB
        $data->{'volume_group_snapshot'}{$_}{'protection_provisioned_capacity'} = $data->{'volume_group_snapshot'}{$_}{'protection_provisioned_capacity'} / 1024; # from KiB to MiB
        $data->{'volume_group_snapshot'}{$_}{'protection_provisioned_capacity'} = sprintf('%.2f', $data->{'volume_group_snapshot'}{$_}{'protection_provisioned_capacity'} / 1024); # from MiB to GiB
      }
      # add item_id for volume group for link purposes
      if ( exists $data->{'volume_group_snapshot'}{$_}{'volume_group_id'} ) {
        $data->{'volume_group_snapshot'}{$_}{'volume_group_item_id'} = lc( Xormon::create_hash_key($cfg->{'hostcfg_id'}."volume_group".$data->{'volume_group_snapshot'}{$_}{'volume_group_id'}) );

        # save data for further usage in perf saving
        push(@{ $volume_group_snapshot_json{ $data->{'volume_group_snapshot'}{$_}{'volume_group_item_id'} } }, $data->{'volume_group_snapshot'}{$_});
      }
      if ( scalar keys(%{ $data->{'volume_group_snapshot'}{$_} }) > 0 ) {
        push(@volume_group_snapshot, $data->{'volume_group_snapshot'}{$_});
      }
    }
  }
  my $rc_volume_group_snapshot = $xormon->saveConfJSON( { $cfg->{'hostcfg_id'} => { "volume_group_snapshot_cfg" => encode_json(\@volume_group_snapshot) } }, 1 );
  $logger->info("save volume_group_snapshot cfg: $rc_volume_group_snapshot"." (".scalar(@volume_group_snapshot)." items)");
  # save volume_snapshot json
  Xormon::save_as_json("$wrkdir/volume_group_snapshot.json",\%volume_group_snapshot_json);
  $logger->info("save volume_group_snapshot.json: (".scalar(@volume_group_snapshot)." items)");

  #
  # flashcopy
  #
  my @flashcopy = ();
  if ( exists $data->{'flashcopy'} ) {
    foreach ( sort keys %{ $data->{'flashcopy'} } ) {
      # format time
      if ( exists $data->{'flashcopy'}{$_}{'start_time'} && $data->{'flashcopy'}{$_}{'start_time'} =~ /^\d{12}$/ ) {
        my ($year, $month, $day, $hours, $minutes, $seconds) = $data->{'flashcopy'}{$_}{'start_time'} =~ /\d{1,2}/g;
        $data->{'flashcopy'}{$_}{'start_time'} = "$day.$month.20$year $hours:$minutes:$seconds";
      }
      # convert capacity
      if ( exists $data->{'flashcopy'}{$_}{'written_capacity'} && Xormon::isdigit($data->{'flashcopy'}{$_}{'written_capacity'}) ) {
        $data->{'flashcopy'}{$_}{'written_capacity_bytes'} = $data->{'flashcopy'}{$_}{'written_capacity'};
        $data->{'flashcopy'}{$_}{'written_capacity'} = $data->{'flashcopy'}{$_}{'written_capacity'} / 1024; # from B to KiB
        $data->{'flashcopy'}{$_}{'written_capacity'} = $data->{'flashcopy'}{$_}{'written_capacity'} / 1024; # from KiB to MiB
        $data->{'flashcopy'}{$_}{'written_capacity'} = sprintf('%.2f', $data->{'flashcopy'}{$_}{'written_capacity'} / 1024); # from MiB to GiB
      }
      # set progress to integer
      if ( exists $data->{'flashcopy'}{$_}{'progress'} && Xormon::isdigit($data->{'flashcopy'}{$_}{'progress'}) ) {
        $data->{'flashcopy'}{$_}{'progress'} = int($data->{'flashcopy'}{$_}{'progress'});
      }
      # add item_id for volume for link purposes
      if ( exists $data->{'flashcopy'}{$_}{'source_vdisk_id'} ) {
        my $id_tmp = sprintf('%04s', $data->{'flashcopy'}{$_}{'source_vdisk_id'}); # 1 --> 0001, 22 --> 0022

        if ( exists $translator->{volume}{$id_tmp} ) {
          $data->{'flashcopy'}{$_}{'source_volume_item_id'} = $translator->{volume}{$id_tmp};
        }
      }
      if ( exists $data->{'flashcopy'}{$_}{'target_vdisk_id'} ) {
        my $id_tmp = sprintf('%04s', $data->{'flashcopy'}{$_}{'target_vdisk_id'}); # 1 --> 0001, 22 --> 0022

        if ( exists $translator->{volume}{$id_tmp} ) {
          $data->{'flashcopy'}{$_}{'target_volume_item_id'} = $translator->{volume}{$id_tmp};
        }
      }
      if ( scalar keys(%{ $data->{'flashcopy'}{$_} }) > 0 ) {
        push(@flashcopy, $data->{'flashcopy'}{$_});
      }
    }
  }
  # save flashcopy cfg
  my $rc_flashcopy = $xormon->saveConfJSON( { $cfg->{'hostcfg_id'} => { "flashcopy_cfg" => encode_json(\@flashcopy) } }, 1 );
  $logger->info("save flashcopy cfg: $rc_flashcopy"." (".scalar(@flashcopy)." items)");

  #
  # flashcopy_group
  #
  my @flashcopy_group = ();
  if ( exists $data->{'flashcopy_group'} ) {
    foreach ( sort keys %{ $data->{'flashcopy_group'} } ) {
      # format time
      if ( exists $data->{'flashcopy_group'}{$_}{'start_time'} && $data->{'flashcopy_group'}{$_}{'start_time'} =~ /^\d{12}$/ ) {
        my ($year, $month, $day, $hours, $minutes, $seconds) = $data->{'flashcopy_group'}{$_}{'start_time'} =~ /\d{1,2}/g;
        $data->{'flashcopy_group'}{$_}{'start_time'} = "$day.$month.20$year $hours:$minutes:$seconds";
      }
      # convert capacity
      if ( exists $data->{'flashcopy_group'}{$_}{'written_capacity'} && Xormon::isdigit($data->{'flashcopy_group'}{$_}{'written_capacity'}) ) {
        $data->{'flashcopy_group'}{$_}{'written_capacity_bytes'} = $data->{'flashcopy_group'}{$_}{'written_capacity'};
        $data->{'flashcopy_group'}{$_}{'written_capacity'} = $data->{'flashcopy_group'}{$_}{'written_capacity'} / 1024; # from B to KiB
        $data->{'flashcopy_group'}{$_}{'written_capacity'} = $data->{'flashcopy_group'}{$_}{'written_capacity'} / 1024; # from KiB to MiB
        $data->{'flashcopy_group'}{$_}{'written_capacity'} = sprintf('%.2f', $data->{'flashcopy_group'}{$_}{'written_capacity'} / 1024); # from MiB to GiB
      }
      # set progress to integer
      if ( exists $data->{'flashcopy_group'}{$_}{'progress'} && Xormon::isdigit($data->{'flashcopy_group'}{$_}{'progress'}) ) {
        $data->{'flashcopy_group'}{$_}{'progress'} = int($data->{'flashcopy_group'}{$_}{'progress'});
      }
      if ( scalar keys(%{ $data->{'flashcopy_group'}{$_} }) > 0 ) {
        push(@flashcopy_group, $data->{'flashcopy_group'}{$_});
      }
    }
  }
  # save flashcopy_group cfg
  my $rc_flashcopy_group = $xormon->saveConfJSON( { $cfg->{'hostcfg_id'} => { "flashcopy_group_cfg" => encode_json(\@flashcopy_group) } }, 1 );
  $logger->info("save flashcopy_group cfg: $rc_flashcopy_group"." (".scalar(@flashcopy_group)." items)");

  #
  # replication_policy
  #
  my @replication_policy = ();
  if ( exists $data->{'replication_policy'} ) {
    foreach ( sort keys %{ $data->{'replication_policy'} } ) {
      if ( scalar keys(%{ $data->{'replication_policy'}{$_} }) > 0 ) {
        push(@replication_policy, $data->{'replication_policy'}{$_});
      }
    }
  }
  my $rc_replication_policy = $xormon->saveConfJSON( { $cfg->{'hostcfg_id'} => { "replication_policy_cfg" => encode_json(\@replication_policy) } }, 1 );
  $logger->info("save replication_policy cfg: $rc_replication_policy"." (".scalar(@replication_policy)." items)");

  #
  # volume_group_replication
  #
  my @volume_group_replication = ();
  if ( exists $data->{'volume_group_replication'} ) {
    foreach ( sort keys %{ $data->{'volume_group_replication'} } ) {
      # add item_id for volume group for link purposes
      if ( exists $data->{'volume_group_replication'}{$_}{'name'} && exists $translator->{volume_group}{ $data->{'volume_group_replication'}{$_}{'name'} } ) {
        $data->{'volume_group_replication'}{$_}{'volume_group_item_id'} = lc( Xormon::create_hash_key($cfg->{'hostcfg_id'}."volume_group".$translator->{volume_group}{ $data->{'volume_group_replication'}{$_}{'name'} }) );
      }
      if ( scalar keys(%{ $data->{'volume_group_replication'}{$_} }) > 0 ) {
        push(@volume_group_replication, $data->{'volume_group_replication'}{$_});
      }
    }
  }
  # save volume_group_replication cfg
  my $rc_volume_group_replication = $xormon->saveConfJSON( { $cfg->{'hostcfg_id'} => { "volume_group_replication_cfg" => encode_json(\@volume_group_replication) } }, 1 );
  $logger->info("save volume_group_replication cfg: $rc_volume_group_replication"." (".scalar(@volume_group_replication)." items)");

  #
  # storage_partition
  #
  my @storage_partition = ();
  if ( exists $data->{'storage_partition'} ) {
    foreach ( sort keys %{ $data->{'storage_partition'} } ) {
      if ( scalar keys(%{ $data->{'storage_partition'}{$_} }) > 0 ) {
        push(@storage_partition, $data->{'storage_partition'}{$_});
      }
    }
  }
  # save storage_partition cfg
  my $rc_storage_partition = $xormon->saveConfJSON( { $cfg->{'hostcfg_id'} => { "storage_partition_cfg" => encode_json(\@storage_partition) } }, 1 );
  $logger->info("save storage_partition cfg: $rc_storage_partition"." (".scalar(@storage_partition)." items)");

  #
  # volume_lsvdiskanalysis
  #
  my @volume_lsvdiskanalysis = ();
  if ( exists $data->{'volume_lsvdiskanalysis'} ) {
    foreach ( sort keys %{ $data->{'volume_lsvdiskanalysis'} } ) {
      my $var = $data->{'volume_lsvdiskanalysis'}{$_};

      if ( exists $var->{'volume_id'} && exists $translator->{volume}{ $var->{'volume_id'} } ) {
        $var->{volume_item_id} = $translator->{volume}{ $var->{'volume_id'} };
        push(@volume_lsvdiskanalysis, $var);
      }
    }
  }
  # save volume_lsvdiskanalysis
  my $rc_volume_lsvdiskanalysis = $xormon->saveConfJSON( { $cfg->{'hostcfg_id'} => { "volume_lsvdiskanalysis_cfg" => encode_json(\@volume_lsvdiskanalysis) } }, 1 );
  $logger->info("save volume_lsvdiskanalysis cfg: $rc_volume_lsvdiskanalysis"." (".scalar(@volume_lsvdiskanalysis)." items)");

  # save translator
  Xormon::save_as_json("$wrkdir/translator.txt",$translator);

  return 1;
}

sub parse_conf {
  my $conf_file = shift;

  open( IN, "<$conf_file" ) || $logger->error( "Couldn't open file $conf_file $!" . __FILE__ . ":" . __LINE__ ) && return undef;
  my @lines = <IN>;
  close(IN);

  my %data_in;
  my $section    = "";
  my $act_header = "";

  my $line_idx = 0;
  foreach my $line (@lines) {
    chomp $line;
    $line_idx++;

    $line =~ s/^\s+//g;
    $line =~ s/\s+$//g;

    if ( $line =~ m/^----------/ )          { next; }

    if ( $line =~ m/^$/ && $section ne "device" )                   { $section = "NA";                        next; }
    if ( $line =~ m/Configuration Data/ )                           { $section = "device";                    next; }
    if ( $line =~ m/Node Level Configuration/ )                     { $section = "cpu-node";                  next; }
    if ( $line =~ m/Port Level Configuration/ )                     { $section = "port";                      next; }
    if ( $line =~ m/Drive Level Configuration/ )                    { $section = "drive";                     next; }
    if ( $line =~ m/Pool Level Configuration/ )                     { $section = "pool";                      next; }
    if ( $line =~ m/Managed Disk Level Configuration/ )             { $section = "rank";                      next; }
    if ( $line =~ m/Volume Level Configuration/ )                   { $section = "volume";                    next; }
    if ( $line =~ m/Host Level Configuration/ )                     { $section = "host";                      next; }
    if ( $line =~ m/RC Relationship Level Configuration/ )          { $section = "mirror";                    next; }
    if ( $line =~ m/Volume Snapshot Level Configuration/ )          { $section = "volume_snapshot";           next; }
    if ( $line =~ m/Volume Group Snapshot Level Configuration/ )    { $section = "volume_group_snapshot";     next; }
    if ( $line =~ m/Storage Partition Level Configuration/ )        { $section = "storage_partition";         next; }
    if ( $line =~ m/Replication Policy Level Configuration/ )       { $section = "replication_policy";        next; }
    if ( $line =~ m/Volume Group Replication Level Configuration/ ) { $section = "volume_group_replication";  next; }
    if ( $line =~ m/FC Map Level Configuration/ )                   { $section = "flashcopy";                 next; }
    if ( $line =~ m/FC Consistency Group Level Configuration/ )     { $section = "flashcopy_group";           next; }
    if ( $line =~ m/Fabric Level Configuration/ )                   { $section = "fabric";                    next; }
    if ( $line =~ m/System Capacity Statistics/ )                   { $section = "system_capacity";           next; }
    if ( $line =~ m/Parent Pool Capacity Statistics/ )              { $section = "parent_pool_capacity";      next; }
    if ( $line =~ m/Child Pool Capacity Statistics/ )               { $section = "child_pool_capacity";       next; }
    if ( $line =~ m/Volume Capacity Statistics/ )                   { $section = "volume_capacity";           next; }
    if ( $line =~ m/Volume Savings Analysis Report/ )               { $section = "volume_lsvdiskanalysis";    next; }
    #if ( $line =~ m// )              { $section = "";      next; }

    # main cfg, Configuration Data
    if ( $section eq "device" ) {
      if ( $line =~ m/^Machine Name:\s+/ ) {
        $line =~ s/^Machine Name:\s+//;
        $data_in{device}{'Machine Name'} = $line;
      }
      if ( $line =~ m/^Machine Type-Model:\s+/ ) {
        $line =~ s/^Machine Type-Model:\s+//;
        $data_in{device}{'Machine Type-Model'} = $line;
      }
      if ( $line =~ m/^Machine Serial:\s+/ ) {
        $line =~ s/^Machine Serial:\s+//;
        $data_in{device}{'Machine Serial'} = $line;
      }
      if ( $line =~ m/^Code Level:\s+/ ) {
        $line =~ s/^Code Level:\s+//;
        $data_in{device}{'Code Level'} = $line;
      }
      if ( $line =~ m/^Product Name:\s+/ ) {
        $line =~ s/^Product Name:\s+//;
        $data_in{device}{'Product Name'} = $line;
      }
      if ( $line =~ m/^Performance Statistic Status:\s+/ ) {
        $line =~ s/^Performance Statistic Status:\s+//;
        $data_in{device}{'Performance Statistic Status'} = $line;
      }
      if ( $line =~ m/^Performance Statistic Frequency:\s+/ ) {
        $line =~ s/^Performance Statistic Frequency:\s+//;
        $data_in{device}{'Performance Statistic Frequency'} = $line;
      }
      if ( $line =~ m/^Date:\s+/ ) {
        $line =~ s/^Date:\s+//;
        $data_in{device}{'Date'} = $line;
      }
      if ( $line =~ m/^Storage Timezone:\s+/ ) {
        $line =~ s/^Storage Timezone:\s+//;
        $data_in{device}{'Storage Timezone'} = $line;
      }
      if ( $line =~ m/^Total Mdisk Capacity:\s+/ ) {
        $line =~ s/^Total Mdisk Capacity:\s+//;
        $data_in{device}{'Total Mdisk Capacity'} = $line;
      }
      if ( $line =~ m/^Space in Pools:\s+/ ) {
        $line =~ s/^Space in Pools:\s+//;
        $data_in{device}{'Space in Pools'} = $line;
      }
      if ( $line =~ m/^Space Allocated to Volumes:\s+/ ) {
        $line =~ s/^Space Allocated to Volumes:\s+//;
        $data_in{device}{'Space Allocated to Volumes'} = $line;
      }
      if ( $line =~ m/^Total Free_space:\s+/ ) {
        $line =~ s/^Total Free_space:\s+//;
        $data_in{device}{'Total Free_space'} = $line;
      }
      if ( $line =~ m/^Total Used_capacity:\s+/ ) {
        $line =~ s/^Total Used_capacity:\s+//;
        $data_in{device}{'Total Used_capacity'} = $line;
      }
      if ( $line =~ m/^Total Overallocation:\s+/ ) {
        $line =~ s/^Total Overallocation:\s+//;
        $data_in{device}{'Total Overallocation'} = $line;
      }
      if ( $line =~ m/^Total Volume Capacity:\s+/ ) {
        $line =~ s/^Total Volume Capacity:\s+//;
        $data_in{device}{'Total Volume Capacity'} = $line;
      }
      if ( $line =~ m/^Total Volumecopy Capacity:\s+/ ) {
        $line =~ s/^Total Volumecopy Capacity:\s+//;
        $data_in{device}{'Total Volumecopy Capacity'} = $line;
      }
      if ( $line =~ m/^Total Allocated Extent Capacity:\s+/ ) {
        $line =~ s/^Total Allocated Extent Capacity:\s+//;
        $data_in{device}{'Total Allocated Extent Capacity'} = $line;
      }
    }

    # Node Level Configuration
    if ( $section eq "cpu-node" ) {
      # parse header
      if ( $line =~ m/^id,name,UPS_serial_number,/ ) {
        $act_header = $line;
        next;
      }
      # parse data lines
      $data_in{$section}{$line_idx} = Xormon::parse_CSV_line_by_header(",",$act_header,$line);
    }

    # Ports Level Configuration
    if ( $section eq "port" ) {
      # parse header
      if ( $line =~ m/^port_name,id,fc_io_port_id,port_id/ ) {
        $act_header = $line;
        next;
      }
      # parse data lines
      $data_in{$section}{$line_idx} = Xormon::parse_CSV_line_by_header(",",$act_header,$line);
    }

    # Drive Level Configuration
    if ( $section eq "drive" ) {
      # parse header
      if ( $line =~ m/^drive_id,id,status,error_sequence_number/ ) {
        $act_header = $line;
        next;
      }
      # parse data lines
      $data_in{$section}{$line_idx} = Xormon::parse_CSV_line_by_header(",",$act_header,$line);
    }

    # Pool Level Configuration
    if ( $section eq "pool" ) {
      # parse header
      if ( $line =~ m/^name,id,status,mdisk_count/ ) {
        $act_header = $line;
        next;
      }
      # parse data lines
      $data_in{$section}{$line_idx} = Xormon::parse_CSV_line_by_header(",",$act_header,$line);
    }

    # Managed Disk Level Configuration
    if ( $section eq "rank" ) {
      # parse header
      if ( $line =~ m/^mdisk_id,id,name,status/ ) {
        $act_header = $line;
        next;
      }
      # parse data lines
      $data_in{$section}{$line_idx} = Xormon::parse_CSV_line_by_header(",",$act_header,$line);
      # mdisk capacity is sent with the perf data (prepare_perf), keyed like the perf 'Managed Disk ID'
      if ( exists $data_in{$section}{$line_idx}{mdisk_id} ) {
        $capacity{mdisk}{ $data_in{$section}{$line_idx}{mdisk_id} } = $data_in{$section}{$line_idx};
      }
    }

    # Volume Level Configuration
    if ( $section eq "volume" ) {
      # parse header
      if ( $line =~ m/^volume_id,id,name,IO_group_id/ ) {
        $act_header = $line;
        next;
      }
      # parse data lines
      $data_in{$section}{$line_idx} = Xormon::parse_CSV_line_by_header(",",$act_header,$line);
    }

    # Host Level Configuration
    if ( $section eq "host" ) {
      # parse header
      if ( $line =~ m/^host_id,id,name,port_count/ ) {
        $act_header = $line;
        next;
      }
      # parse data lines
      $data_in{$section}{$line_idx} = Xormon::parse_CSV_line_by_header(",",$act_header,$line);
    }

    # RC Relationship Level Configuration
    if ( $section eq "mirror" ) {
      # parse header
      if ( $line =~ m/^id,name,master_cluster_id,master_cluster_name,master_vdisk_id,/ ) {
        $act_header = $line;
        next;
      }
      # parse data lines
      $data_in{$section}{$line_idx} = Xormon::parse_CSV_line_by_header(",",$act_header,$line);
    }

    # Volume Snapshot Level Configuration
    if ( $section eq "volume_snapshot" ) {
      # parse header
      if ( $line =~ m/^snapshot_id,snapshot_name,volume_id,volume_name,/ ) {
        $act_header = $line;
        next;
      }
      # parse data lines
      $data_in{$section}{$line_idx} = Xormon::parse_CSV_line_by_header(",",$act_header,$line);
    }

    # Volume Group Snapshot Level Configuration
    if ( $section eq "volume_group_snapshot" ) {
      # parse header
      if ( $line =~ m/^id,name,volume_group_id,volume_group_name,time,state,/ ) {
        $act_header = $line;
        next;
      }
      # parse data lines
      $data_in{$section}{$line_idx} = Xormon::parse_CSV_line_by_header(",",$act_header,$line);
    }

    # Storage Partition Level Configuration
    if ( $section eq "storage_partition" ) {
      # parse header
      if ( $line =~ m/^id,name,preferred_management_system_name,active_management_system_name,/ ) {
        $act_header = $line;
        next;
      }
      # parse data lines
      $data_in{$section}{$line_idx} = Xormon::parse_CSV_line_by_header(",",$act_header,$line);
    }

    # Replication Policy Level Configuration
    if ( $section eq "replication_policy" ) {
      # parse header
      if ( $line =~ m/^id,name,rpo_alert,topology,volume_group_count,location1_system_name,/ ) {
        $act_header = $line;
        next;
      }
      # parse data lines
      $data_in{$section}{$line_idx} = Xormon::parse_CSV_line_by_header(",",$act_header,$line);
    }

    # Volume Group Replication Level Configuration
    if ( $section eq "volume_group_replication" ) {
      # parse header
      if ( $line =~ m/^id,name,replication_policy_id,replication_policy_name,/ ) {
        $act_header = $line;
        next;
      }
      # parse data lines
      $data_in{$section}{$line_idx} = Xormon::parse_CSV_line_by_header(",",$act_header,$line);
    }

    # FC Map Level Configuration
    if ( $section eq "flashcopy" ) {
      # parse header
      if ( $line =~ m/^id,name,source_vdisk_id,source_vdisk_name,target_vdisk_id,/ ) {
        $act_header = $line;
        next;
      }
      # parse data lines
      $data_in{$section}{$line_idx} = Xormon::parse_CSV_line_by_header(",",$act_header,$line);
    }

    # FC Consistency Group Level Configuration
    if ( $section eq "flashcopy_group" ) {
      # parse header
      if ( $line =~ m/^id,name,fcmap_count,status,progress,start_time,/ ) {
        $act_header = $line;
        next;
      }
      # parse data lines
      $data_in{$section}{$line_idx} = Xormon::parse_CSV_line_by_header(",",$act_header,$line);
    }

    # Fabric Level Configuration
    if ( $section eq "fabric" ) {
      # parse header
      if ( $line =~ m/^remote_wwpn,remote_nportid,id,node_name,local_wwpn,/ ) {
        $act_header = $line;
        next;
      }
      # parse data lines
      $data_in{$section}{$line_idx} = Xormon::parse_CSV_line_by_header(",",$act_header,$line);
    }

    # System Capacity Statistics
    if ( $section eq "system_capacity" ) {
      # parse header
      if ( $line =~ m/^mdisk count,volume count,physical capacity / ) {
        $act_header = $line;
        next;
      }
      # parse data lines
      $capacity_tmp{$section}{$line_idx} = Xormon::parse_CSV_line_by_header(",",$act_header,$line);
    }

    # Parent Pool Capacity Statistics
    if ( $section eq "parent_pool_capacity" ) {
      # parse header
      if ( $line =~ m/^id,name,status,storage connection,type,child pool count,/ ) {
        $act_header = $line;
        next;
      }
      # parse data lines
      $capacity_tmp{$section}{$line_idx} = Xormon::parse_CSV_line_by_header(",",$act_header,$line);
    }

    # Child Pool Capacity Statistics
    if ( $section eq "child_pool_capacity" ) {
      # parse header
      if ( $line =~ m/^id,name,status,type,parent pool id,parent pool name,/ ) {
        $act_header = $line;
        next;
      }
      # parse data lines
      $capacity_tmp{$section}{$line_idx} = Xormon::parse_CSV_line_by_header(",",$act_header,$line);
    }

    # Volume Capacity Statistics
    if ( $section eq "volume_capacity" ) {
      # parse header
      if ( $line =~ m/^volume id,volume name,volume copy id,pool id,/ ) {
        $act_header = $line;
        next;
      }
      # parse data lines
      $capacity_tmp{$section}{$line_idx} = Xormon::parse_CSV_line_by_header(",",$act_header,$line);
    }

    # Volume Savings Analysis Report
    if ( $section eq "volume_lsvdiskanalysis" ) {
      # parse header
      if ( $line =~ m/^volume_id,id,name,state,analysis_time,capacity,/ ) {
        $act_header = $line;
        next;
      }
      # parse data lines
      $data_in{$section}{$line_idx} = Xormon::parse_CSV_line_by_header(",",$act_header,$line);
    }

  }
  #print Dumper \%data_in;

  return \%data_in;
}

sub remove_file {
  my $file = shift;

  # do not remove perf and conf files for debug purposes
  if ( exists $cfg->{keep_out_files} && ( $cfg->{keep_out_files} eq "1" || $cfg->{keep_out_files} eq "$cfg->{'hostalias'}" ) ) {
    $logger->info("keep_out_files: $cfg->{keep_out_files} : $file");
    return 1;
  }

  if ( -f $file ) {
    unlink($file) || $logger->error( "Couldn't remove file $file $!" . __FILE__ . ":" . __LINE__ ) && return 0;
    $logger->info("remove file: $file");
  }

  return 1;
}

sub format_cap_unit {
  my $value = shift;

  if ( defined $value ) {
    $value =~ s/PB/ PiB/;
    $value =~ s/TB/ TiB/;
    $value =~ s/GB/ GiB/;
    $value =~ s/MB/ MiB/;
  }

  return $value;
}

sub test_version {
  my $first_num  = shift;
  my $second_num = shift;

  if ( exists $service_data->{version} && $service_data->{version} ne '' ) {
    my ( $first_num_act, $second_num_act ) = split(/\./, $service_data->{version}); # 7.8.1.12 (build 135.9.2006121041000)
    if ( defined $first_num_act && Xormon::isdigit($first_num_act) && defined $second_num_act && Xormon::isdigit($second_num_act) ) {
      if ( $first_num_act > $first_num ) {
        return 1;
      }
      elsif ( $first_num_act == $first_num ) {
        if ( $second_num_act >= $second_num ) {
          return 1;
        }
        else {
          return 0;
        }
      }
      else {
        return 0;
      }
    }
    else {
      $logger->error( "Cannot test version! Unsupported format=\"$service_data->{version}\" $!" . __FILE__ . ":" . __LINE__ );
    }
  }
  else {
    $logger->error( "Cannot test version! Version not found! $!" . __FILE__ . ":" . __LINE__ );
  }

  return 0;
}

1;
