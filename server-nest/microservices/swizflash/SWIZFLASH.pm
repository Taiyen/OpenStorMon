package SWIZFLASH;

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
my $translator;
my %mirror_translator;
my @arch_tiers = ();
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
  $logger = XormonLogger->new( 'swizflash', $cfg->{hostcfg_id}, $cfg->{hostalias} );

  if ( exists $cfg->{'sampleRate'}     && Xormon::isdigit($cfg->{'sampleRate'}) )     { $sample_rate = $cfg->{'sampleRate'} * 60; } # from minutes to seconds
  if ( exists $cfg->{'svc_debug_full'} && Xormon::isdigit($cfg->{'svc_debug_full'}) ) { $debug       = $cfg->{'svc_debug_full'}; }

  opendir( my $dir, "$wrkdir" ) || $logger->error( "Cannot open directory '$wrkdir' " . __FILE__ . ":" . __LINE__ ) && return "error";
  my @files = grep !/^\.\.?$/, readdir($dir);
  closedir($dir);
  chomp @files;

  my @conf_files         = grep( /$cfg->{'hostalias'}\_svcconf\_20.*out$/, @files );
  my @svcflashperf_files = grep( /$cfg->{'hostalias'}\_svcflashperf\_20.*out$/, @files );
  my @svccapacity_files  = grep( /$cfg->{'hostalias'}\_svccapacity\_20.*out$/, @files );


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
  if ( scalar(@conf_files) > 0 || scalar(@svcflashperf_files) > 0 ) {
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
  if ( scalar(@svcflashperf_files) > 0 ) {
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
  # get microservice data
  #
  #my $service_data_in  = $xormon->getData();
  #my $service_data_out = {};
  #if ( exists $service_data_in->{last_conf_timestamp} ) {
  #  $service_data_out->{last_conf_timestamp} = $service_data_in->{last_conf_timestamp};
  #}

  #
  # capacity files
  #
  if ( scalar(@svccapacity_files) > 0 ) {
    chomp @svccapacity_files;

    foreach my $file ( sort { lc $a cmp lc $b } @svccapacity_files ) {
      $logger->info("parse capacity file: $wrkdir/$file");
      my $data = parse_cap("$wrkdir/$file");
      if ( defined $data ) {
        prepare_cap($data); # data stored to %stats
      }
      remove_file("$wrkdir/$file");
    }
  }

  # KZ: cannot be used as above, bcs information about hosts come only once per day, so therefore we have to parse each conf file... grrr
  if ( scalar(@conf_files) > 0 ) {
    chomp @conf_files;

    foreach my $file ( sort { lc $b cmp lc $a } @conf_files ) {
      $logger->info("parse conf file: $wrkdir/$file");
      my $data = parse_conf("$wrkdir/$file");
      if ( defined $data ) {
        send_conf($data);
      }
      remove_file("$wrkdir/$file");
    }
  }

  #
  # save microservice data
  #
  #$xormon->saveData(\%{ $service_data_out });

  #
  # perf files
  #
  if ( scalar(@svcflashperf_files) > 0 ) {
    chomp @svcflashperf_files;

    foreach my $file ( sort { lc $a cmp lc $b } @svcflashperf_files ) {
      $logger->info("parse perf file: $wrkdir/$file");
      my $data = parse_perf("$wrkdir/$file");
      #print Dumper $data;

      remove_file("$wrkdir/$file"); # must be here, remove perf file even if saving statistics fails

      if ( defined $data ) {
        my $perf_out = prepare_flashperf($data);
        #print Dumper $perf_out;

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
  if ( defined $last_perf_timestamp ) { $service_data->{last_perf_timestamp} = $last_perf_timestamp; }
  $xormon->saveData(\%{ $service_data });

  return $status;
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
            "hw_type"   => "swizflash",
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
          push(@arch_tiers, \%arch);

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

sub prepare_flashperf {
  my $data_in = shift;

  my %data_out;
  my %system;
  my %interface;

  foreach my $timestamp ( sort { $a <=> $b } keys %{ $data_in } ) {
    $last_perf_timestamp = $timestamp;

    #
    # SYSTEM (cpu-system and system)
    #
    if ( exists $data_in->{$timestamp}{'cpu-system'} ) {
      foreach my $line_idx ( sort { $a <=> $b } keys %{ $data_in->{$timestamp}{'cpu-system'} } ) {
        my $var = $data_in->{$timestamp}{'cpu-system'}{$line_idx};
        #print Dumper $var;

        if ( exists $var->{'Node'} ) {
          my $id = lc( Xormon::create_hash_key($cfg->{'hostcfg_id'}."system".$var->{'Node'}) );

          if ( exists $var->{'CPU Utilization - System'} )      { $data_out{swizflash}{'system'}{$id}{$timestamp}{'cpu_system'}   = Xormon::formatNumberByType("float4",$var->{'CPU Utilization - System'}); }
          if ( exists $var->{'CPU Utilization - Compression'} ) { $data_out{swizflash}{'system'}{$id}{$timestamp}{'cpu_compress'} = Xormon::formatNumberByType("float4",$var->{'CPU Utilization - Compression'}); }

          $system{$id} = $var->{'Node'};
        }
      }
    }
    if ( exists $data_in->{$timestamp}{'system'} ) {
      foreach my $line_idx ( sort { $a <=> $b } keys %{ $data_in->{$timestamp}{'system'} } ) {
        my $var = $data_in->{$timestamp}{'system'}{$line_idx};
        #print Dumper $var;
        if ( exists $var->{'System'} ) {
          my $id = lc( Xormon::create_hash_key($cfg->{'hostcfg_id'}."system".$var->{'System'}) );

          if ( exists $var->{'Backend Total Data Rate (KB/s)'} )     { $data_out{swizflash}{'system'}{$id}{$timestamp}{'data_rate_b'} = Xormon::formatNumberByType("float4",Xormon::returnBytes($var->{'Backend Total Data Rate (KB/s)'},"kB")); }
          if ( exists $var->{'Backend Read Data Rate (KB/s)'} )      { $data_out{swizflash}{'system'}{$id}{$timestamp}{'read_b'}      = Xormon::formatNumberByType("float4",Xormon::returnBytes($var->{'Backend Read Data Rate (KB/s)'},"kB")); }
          if ( exists $var->{'Backend Write Data Rate (KB/s)'} )     { $data_out{swizflash}{'system'}{$id}{$timestamp}{'write_b'}     = Xormon::formatNumberByType("float4",Xormon::returnBytes($var->{'Backend Write Data Rate (KB/s)'},"kB")); }
          if ( exists $var->{'Backend Total IO Rate (IO/s)'} )       { $data_out{swizflash}{'system'}{$id}{$timestamp}{'io_rate_b'}   = Xormon::formatNumberByType("float4",$var->{'Backend Total IO Rate (IO/s)'}); }
          if ( exists $var->{'Backend Read IO Rate (IO/s)'} )        { $data_out{swizflash}{'system'}{$id}{$timestamp}{'read_io_b'}   = Xormon::formatNumberByType("float4",$var->{'Backend Read IO Rate (IO/s)'}); }
          if ( exists $var->{'Backend Write IO Rate (IO/s)'} )       { $data_out{swizflash}{'system'}{$id}{$timestamp}{'write_io_b'}  = Xormon::formatNumberByType("float4",$var->{'Backend Write IO Rate (IO/s)'}); }
          if ( exists $var->{'Overall Backend Response Time (ms)'} ) { $data_out{swizflash}{'system'}{$id}{$timestamp}{'resp_t_b'}      = Xormon::formatNumberByType("float4",$var->{'Overall Backend Response Time (ms)'}); }
          if ( exists $var->{'Backend Read Response Time (ms)'} )    { $data_out{swizflash}{'system'}{$id}{$timestamp}{'resp_t_r_b'}    = Xormon::formatNumberByType("float4",$var->{'Backend Read Response Time (ms)'}); }
          if ( exists $var->{'Backend Write Response Time (ms)'} )   { $data_out{swizflash}{'system'}{$id}{$timestamp}{'resp_t_w_b'}    = Xormon::formatNumberByType("float4",$var->{'Backend Write Response Time (ms)'}); }

          $system{$id} = $var->{'System'};
        }
      }
    }

    #
    # INTERFACE
    #
    if ( exists $data_in->{$timestamp}{"interface"} ) {
      foreach my $line_idx ( sort { $a <=> $b } keys %{ $data_in->{$timestamp}{'interface'} } ) {
        my $var = $data_in->{$timestamp}{'interface'}{$line_idx};
        #print Dumper $var;

        if ( exists $var->{'Interface'} ) {
          my $id = lc( Xormon::create_hash_key($cfg->{'hostcfg_id'}."interface".$var->{'Interface'}) );

          if ( exists $var->{'Total Data Rate (KB/s)'} )    { $data_out{swizflash}{'interface'}{$id}{$timestamp}{'data_rate'} = Xormon::formatNumberByType("float4",Xormon::returnBytes($var->{'Total Data Rate (KB/s)'},"kB")); }
          if ( exists $var->{'Read Data Rate (KB/s)'} )     { $data_out{swizflash}{'interface'}{$id}{$timestamp}{'read'}      = Xormon::formatNumberByType("float4",Xormon::returnBytes($var->{'Read Data Rate (KB/s)'},"kB")); }
          if ( exists $var->{'Write Data Rate (KB/s)'} )    { $data_out{swizflash}{'interface'}{$id}{$timestamp}{'write'}     = Xormon::formatNumberByType("float4",Xormon::returnBytes($var->{'Write Data Rate (KB/s)'},"kB")); }
          if ( exists $var->{'Total IO Rate (IO/s)'} )      { $data_out{swizflash}{'interface'}{$id}{$timestamp}{'io_rate'}   = Xormon::formatNumberByType("float4",$var->{'Total IO Rate (IO/s)'}); }
          if ( exists $var->{'Read IO Rate (IO/s)'} )       { $data_out{swizflash}{'interface'}{$id}{$timestamp}{'read_io'}   = Xormon::formatNumberByType("float4",$var->{'Read IO Rate (IO/s)'}); }
          if ( exists $var->{'Write IO Rate (IO/s)'} )      { $data_out{swizflash}{'interface'}{$id}{$timestamp}{'write_io'}  = Xormon::formatNumberByType("float4",$var->{'Write IO Rate (IO/s)'}); }
          if ( exists $var->{'OverallResponse Time (ms)'} ) { $data_out{swizflash}{'interface'}{$id}{$timestamp}{'resp_t'}      = Xormon::formatNumberByType("float4",$var->{'OverallResponse Time (ms)'}); }
          if ( exists $var->{'Read Response Time (ms)'} )   { $data_out{swizflash}{'interface'}{$id}{$timestamp}{'resp_t_r'}    = Xormon::formatNumberByType("float4",$var->{'Read Response Time (ms)'}); }
          if ( exists $var->{'Write Response Time (ms)'} )  { $data_out{swizflash}{'interface'}{$id}{$timestamp}{'resp_t_w'}    = Xormon::formatNumberByType("float4",$var->{'Write Response Time (ms)'}); }

          $interface{$id} = $var->{'Interface'};
        }
      }
    }

    #
    # POOL
    #
    if ( exists $data_in->{$timestamp}{"pool-cap"} ) {
      foreach my $pool_line_idx ( sort { $a <=> $b } keys %{ $data_in->{$timestamp}{"pool-cap"} } ) {
        my $pool_var = $data_in->{$timestamp}{"pool-cap"}{$pool_line_idx};

        if ( exists $pool_var->{'id'} ) {
          my $id  = lc( Xormon::create_hash_key($cfg->{'hostcfg_id'}."pool".$pool_var->{'id'}) );

          # KZ: IBM changed capacity terminology, they show up usable capacity which is physical in perf files since FW 8.3
          if ( test_version(8, 3) ) {
            if ( exists $pool_var->{'physical capacity (TB)'} )      { $data_out{swizflash}{pool}{$id}{$timestamp}{capacity_total} = Xormon::formatNumberByType("int",Xormon::returnBytes($pool_var->{'physical capacity (TB)'},"TiB")); }
            if ( exists $pool_var->{'physical free capacity (TB)'} ) { $data_out{swizflash}{pool}{$id}{$timestamp}{capacity_free}  = Xormon::formatNumberByType("int",Xormon::returnBytes($pool_var->{'physical free capacity (TB)'},"TiB")); }
            if ( exists $data_out{swizflash}{pool}{$id}{$timestamp}{capacity_total} && exists $data_out{swizflash}{pool}{$id}{$timestamp}{capacity_free} ) {
              $data_out{swizflash}{pool}{$id}{$timestamp}{capacity_used} = $data_out{swizflash}{pool}{$id}{$timestamp}{capacity_total} - $data_out{swizflash}{pool}{$id}{$timestamp}{capacity_free};
            }
          }
          else {
            if ( exists $pool_var->{'capacity (TB)'} )         { $data_out{swizflash}{pool}{$id}{$timestamp}{capacity_total}         = Xormon::formatNumberByType("int",Xormon::returnBytes($pool_var->{'capacity (TB)'},"TiB")); }
            if ( exists $pool_var->{'free capacity (TB)'} )    { $data_out{swizflash}{pool}{$id}{$timestamp}{capacity_free}          = Xormon::formatNumberByType("int",Xormon::returnBytes($pool_var->{'free capacity (TB)'},"TiB")); }
            if ( exists $pool_var->{'used capacity (TB)'} )    { $data_out{swizflash}{pool}{$id}{$timestamp}{capacity_used}          = Xormon::formatNumberByType("int",Xormon::returnBytes($pool_var->{'used capacity (TB)'},"TiB")); }
          }
          if ( exists $pool_var->{'real capacity (TB)'} )    { $data_out{swizflash}{pool}{$id}{$timestamp}{capacity_real}          = Xormon::formatNumberByType("int",Xormon::returnBytes($pool_var->{'real capacity (TB)'},"TiB")); }
          if ( exists $pool_var->{'virtual capacity (TB)'} ) { $data_out{swizflash}{pool}{$id}{$timestamp}{virtual_capacity_total} = Xormon::formatNumberByType("int",Xormon::returnBytes($pool_var->{'virtual capacity (TB)'},"TiB")); }
          if ( exists $data_out{swizflash}{pool}{$id}{$timestamp}{capacity_total} && $data_out{swizflash}{pool}{$id}{$timestamp}{capacity_total} ne '0' && exists $data_out{swizflash}{pool}{$id}{$timestamp}{capacity_used} ) {
            $data_out{swizflash}{pool}{$id}{$timestamp}{capacity_used_percent} = $data_out{swizflash}{pool}{$id}{$timestamp}{capacity_used} / ( $data_out{swizflash}{pool}{$id}{$timestamp}{capacity_total} / 100 );
          }
          if ( exists $data_out{swizflash}{pool}{$id}{$timestamp}{capacity_total} && $data_out{swizflash}{pool}{$id}{$timestamp}{capacity_total} ne '0' && exists $data_out{swizflash}{pool}{$id}{$timestamp}{virtual_capacity_total} ) {
            if ( $data_out{swizflash}{pool}{$id}{$timestamp}{capacity_total} < $data_out{swizflash}{pool}{$id}{$timestamp}{virtual_capacity_total} ) {
              $data_out{swizflash}{pool}{$id}{$timestamp}{capacity_oversubscr}         = $data_out{swizflash}{pool}{$id}{$timestamp}{virtual_capacity_total} - $data_out{swizflash}{pool}{$id}{$timestamp}{capacity_total};
              $data_out{swizflash}{pool}{$id}{$timestamp}{capacity_oversubscr_percent} = ( $data_out{swizflash}{pool}{$id}{$timestamp}{virtual_capacity_total} / $data_out{swizflash}{pool}{$id}{$timestamp}{capacity_total} ) * 100;
            }
            else {
              $data_out{swizflash}{pool}{$id}{$timestamp}{capacity_oversubscr}         = 0;
              $data_out{swizflash}{pool}{$id}{$timestamp}{capacity_oversubscr_percent} = 0;
            }
          }

          # add additional capacity information from the last parsed capacity file
          #if ( exists $capacity{pool}{$id} ) {
          #  # merge 2 hashes
          #  %{ $data_out{swizflash}{pool}{$id}{$timestamp} } = ( %{ $capacity{pool}{$id} }, %{ $data_out{swizflash}{pool}{$id}{$timestamp} });
          #}

          #
          # aggregate stats from interfaces
          #
          if ( exists $data_out{swizflash}{interface} ) {
            my @met_aggregate    = ("io_rate","read_io","write_io","read","write","data_rate");
            my @met_weighted_avg = ( { count_key => 'read_io', value_key => 'resp_t_r' }, { count_key => 'write_io', value_key => 'resp_t_w' }, { count_key => 'io_rate', value_key => 'resp_t' } );

            my $values2avg;
            my $values2weighted_avg;

            foreach my $interface_id ( %{ $data_out{swizflash}{interface} } ) {
              if ( exists $data_out{swizflash}{interface}{$interface_id} && exists $data_out{swizflash}{interface}{$interface_id}{$timestamp} ) { # must be like this
                # aggregate stats
                foreach my $met_act ( @met_aggregate ) {
                  if ( exists $data_out{swizflash}{interface}{$interface_id}{$timestamp}{$met_act} && Xormon::isdigit($data_out{swizflash}{interface}{$interface_id}{$timestamp}{$met_act}) ) {
                    if ( exists $data_out{swizflash}{pool}{$id}{$timestamp}{$met_act} ) {
                      $data_out{swizflash}{pool}{$id}{$timestamp}{$met_act} += $data_out{swizflash}{interface}{$interface_id}{$timestamp}{$met_act};
                    }
                    else {
                      $data_out{swizflash}{pool}{$id}{$timestamp}{$met_act} = $data_out{swizflash}{interface}{$interface_id}{$timestamp}{$met_act};
                    }
                  }
                }
                # weighted avg stats
                foreach my $met_act ( @met_weighted_avg ) {
                  if ( exists $data_out{swizflash}{interface}{$interface_id}{$timestamp}{ $met_act->{count_key} } && exists $data_out{swizflash}{interface}{$interface_id}{$timestamp}{ $met_act->{value_key} } ) {
                    push(@{ $values2weighted_avg->{ $met_act->{value_key} } }, { count => $data_out{swizflash}{interface}{$interface_id}{$timestamp}{ $met_act->{count_key} }, value => $data_out{swizflash}{interface}{$interface_id}{$timestamp}{ $met_act->{value_key} } } );
                  }
                }
              }
            }

            # calculate weighted avg
            foreach my $met_act ( @met_weighted_avg ) {
              if ( exists $values2weighted_avg->{ $met_act->{value_key} } ) {
                my $value = Xormon::calculate_weighted_avg($values2weighted_avg->{ $met_act->{value_key} });
                #print "$met_act->{value_key} = $value\n";
                if ( defined $value ) { $data_out{swizflash}{pool}{$id}{$timestamp}{ $met_act->{value_key} } = $value; }
              }
            }
            # format aggregated values
            foreach my $metric_key ( sort keys %{ $data_out{swizflash}{pool}{$id}{$timestamp} } ) {
              $data_out{swizflash}{pool}{$id}{$timestamp}{$metric_key} = Xormon::formatNumberByType("float4",$data_out{swizflash}{pool}{$id}{$timestamp}{$metric_key});
            }
          }

          #
          # aggregate stats from system
          #
          if ( exists $data_out{swizflash}{system} ) {
            my @met_aggregate    = ("io_rate_b","read_io_b","write_io_b","read_b","write_b","data_rate_b");
            my @met_weighted_avg = ( { count_key => 'read_io_b', value_key => 'resp_t_r_b' }, { count_key => 'write_io_b', value_key => 'resp_t_w_b' }, { count_key => 'io_rate_b', value_key => 'resp_t_b' } );

            my $values2avg;
            my $values2weighted_avg;

            foreach my $system_id ( %{ $data_out{swizflash}{system} } ) {
              if ( exists $data_out{swizflash}{system}{$system_id} && exists $data_out{swizflash}{system}{$system_id}{$timestamp} ) { # must be like this
                # aggregate stats
                foreach my $met_act ( @met_aggregate ) {
                  if ( exists $data_out{swizflash}{system}{$system_id}{$timestamp}{$met_act} && Xormon::isdigit($data_out{swizflash}{system}{$system_id}{$timestamp}{$met_act}) ) {
                    if ( exists $data_out{swizflash}{pool}{$id}{$timestamp}{$met_act} ) {
                      $data_out{swizflash}{pool}{$id}{$timestamp}{$met_act} += $data_out{swizflash}{system}{$system_id}{$timestamp}{$met_act};
                    }
                    else {
                      $data_out{swizflash}{pool}{$id}{$timestamp}{$met_act} = $data_out{swizflash}{system}{$system_id}{$timestamp}{$met_act};
                    }
                  }
                }
                # weighted avg stats
                foreach my $met_act ( @met_weighted_avg ) {
                  if ( exists $data_out{swizflash}{system}{$system_id}{$timestamp}{ $met_act->{count_key} } && exists $data_out{swizflash}{system}{$system_id}{$timestamp}{ $met_act->{value_key} } ) {
                    push(@{ $values2weighted_avg->{ $met_act->{value_key} } }, { count => $data_out{swizflash}{system}{$system_id}{$timestamp}{ $met_act->{count_key} }, value => $data_out{swizflash}{system}{$system_id}{$timestamp}{ $met_act->{value_key} } } );
                  }
                }
              }
            }

            # calculate weighted avg
            foreach my $met_act ( @met_weighted_avg ) {
              if ( exists $values2weighted_avg->{ $met_act->{value_key} } ) {
                my $value = Xormon::calculate_weighted_avg($values2weighted_avg->{ $met_act->{value_key} });
                #print "$met_act->{value_key} = $value\n";
                if ( defined $value ) { $data_out{swizflash}{pool}{$id}{$timestamp}{ $met_act->{value_key} } = $value; }
              }
            }
            # format aggregated values
            foreach my $metric_key ( sort keys %{ $data_out{swizflash}{pool}{$id}{$timestamp} } ) {
              $data_out{swizflash}{pool}{$id}{$timestamp}{$metric_key} = Xormon::formatNumberByType("float4",$data_out{swizflash}{pool}{$id}{$timestamp}{$metric_key});
            }
          }

          # calculate block size
          if ( exists $data_out{swizflash}{pool}{$id}{$timestamp}{io_rate} && exists $data_out{swizflash}{pool}{$id}{$timestamp}{data_rate} ) {
            if ( $data_out{swizflash}{pool}{$id}{$timestamp}{io_rate} == 0 ) {
              $data_out{swizflash}{pool}{$id}{$timestamp}{block_size} = 0;
            }
            else {
              $data_out{swizflash}{pool}{$id}{$timestamp}{block_size} = $data_out{swizflash}{pool}{$id}{$timestamp}{data_rate} / $data_out{swizflash}{pool}{$id}{$timestamp}{io_rate};
            }
          }
          if ( exists $data_out{swizflash}{pool}{$id}{$timestamp}{read_io} && exists $data_out{swizflash}{pool}{$id}{$timestamp}{read} ) {
            if ( $data_out{swizflash}{pool}{$id}{$timestamp}{read_io} == 0 ) {
              $data_out{swizflash}{pool}{$id}{$timestamp}{block_size_r} = 0;
            }
            else {
              $data_out{swizflash}{pool}{$id}{$timestamp}{block_size_r} = $data_out{swizflash}{pool}{$id}{$timestamp}{read} / $data_out{swizflash}{pool}{$id}{$timestamp}{read_io};
            }
          }
          if ( exists $data_out{swizflash}{pool}{$id}{$timestamp}{write_io} && exists $data_out{swizflash}{pool}{$id}{$timestamp}{write} ) {
            if ( $data_out{swizflash}{pool}{$id}{$timestamp}{write_io} == 0 ) {
              $data_out{swizflash}{pool}{$id}{$timestamp}{block_size_w} = 0;
            }
            else {
              $data_out{swizflash}{pool}{$id}{$timestamp}{block_size_w} = $data_out{swizflash}{pool}{$id}{$timestamp}{write} / $data_out{swizflash}{pool}{$id}{$timestamp}{write_io};
            }
          }


        }
      }
    }

    #
    # DEVICE
    #
    if ( exists $data_out{swizflash}{pool} ) {
      my $id = $cfg->{'hostcfg_id'};

      # calculate data from the pools stats
      #
      my @met_aggregate    = ("io_rate","read_io","write_io","read","write","data_rate");
      my @met_weighted_avg = ( { count_key => 'read_io', value_key => 'resp_t_r' }, { count_key => 'write_io', value_key => 'resp_t_w' }, { count_key => 'io_rate', value_key => 'resp_t' } );

      my $values2avg;
      my $values2weighted_avg;

      foreach my $pool_id ( %{ $data_out{swizflash}{pool} } ) {
        if ( exists $data_out{swizflash}{pool}{$pool_id} && exists $data_out{swizflash}{pool}{$pool_id}{$timestamp} ) { # must be like this
          # aggregate stats
          foreach my $met_act ( @met_aggregate ) {
            if ( exists $data_out{swizflash}{pool}{$pool_id}{$timestamp}{$met_act} && Xormon::isdigit($data_out{swizflash}{pool}{$pool_id}{$timestamp}{$met_act}) ) {
              if ( exists $data_out{swizflash}{device}{$id}{$timestamp}{$met_act} ) {
                $data_out{swizflash}{device}{$id}{$timestamp}{$met_act} += $data_out{swizflash}{pool}{$pool_id}{$timestamp}{$met_act};
              }
              else {
                $data_out{swizflash}{device}{$id}{$timestamp}{$met_act} = $data_out{swizflash}{pool}{$pool_id}{$timestamp}{$met_act};
              }
            }
          }
          # weighted avg stats
          foreach my $met_act ( @met_weighted_avg ) {
            if ( exists $data_out{swizflash}{pool}{$pool_id}{$timestamp}{ $met_act->{count_key} } && exists $data_out{swizflash}{pool}{$pool_id}{$timestamp}{ $met_act->{value_key} } ) {
              push(@{ $values2weighted_avg->{ $met_act->{value_key} } }, { count => $data_out{swizflash}{pool}{$pool_id}{$timestamp}{ $met_act->{count_key} }, value => $data_out{swizflash}{pool}{$pool_id}{$timestamp}{ $met_act->{value_key} } } );
            }
          }
        }
      }

      # calculate weighted avg
      foreach my $met_act ( @met_weighted_avg ) {
        if ( exists $values2weighted_avg->{ $met_act->{value_key} } ) {
          my $value = Xormon::calculate_weighted_avg($values2weighted_avg->{ $met_act->{value_key} });
          #print "$met_act->{value_key} = $value\n";
          if ( defined $value ) { $data_out{swizflash}{device}{$id}{$timestamp}{ $met_act->{value_key} } = $value; }
        }
      }
      # format aggregated values
      foreach my $metric_key ( sort keys %{ $data_out{swizflash}{device}{$id}{$timestamp} } ) {
        $data_out{swizflash}{device}{$id}{$timestamp}{$metric_key} = Xormon::formatNumberByType("float4",$data_out{swizflash}{device}{$id}{$timestamp}{$metric_key});
      }

      # aggregate capacity metrics from all pools
      #
      if ( exists $data_in->{$timestamp}{"pool-cap"} ) {
        foreach my $pool_line_idx ( sort { $a <=> $b } keys %{ $data_in->{$timestamp}{"pool-cap"} } ) {
          my $pool_var = $data_in->{$timestamp}{"pool-cap"}{$pool_line_idx};

          # do not aggregate child pool stats
          if ( exists $pool_var->{'type'} && ( $pool_var->{'type'} eq "child_thick" || $pool_var->{'type'} eq "child_quotaless" ) ) { next; }

          if ( exists $cfg->{debug_device_capacity} && $cfg->{debug_device_capacity} eq "1" ) { $logger->info(Dumper $pool_var); }

          if ( test_version(8, 3) ) {
            if ( exists $pool_var->{'physical capacity (TB)'} && $pool_var->{'physical capacity (TB)'} ne '' && exists $pool_var->{'physical free capacity (TB)'} && $pool_var->{'physical free capacity (TB)'} ne '' ) {
              my $cap_total = Xormon::formatNumberByType("int",Xormon::returnBytes($pool_var->{'physical capacity (TB)'},"TiB"));
              my $cap_free  = Xormon::formatNumberByType("int",Xormon::returnBytes($pool_var->{'physical free capacity (TB)'},"TiB"));
              my $cap_used  = $cap_total - $cap_free;

              # KZ: exclude pools for Quorum ('capacity (TB)' == 0 && 'physical capacity (TB)' != 0)
              if ( exists $pool_var->{'capacity (TB)'} && Xormon::isdigit($pool_var->{'capacity (TB)'}) && $pool_var->{'capacity (TB)'} == 0 && $cap_total > 0 ) { next; }

              if ( exists $data_out{swizflash}{device}{$id}{$timestamp}{capacity_total} ) {
                $data_out{swizflash}{device}{$id}{$timestamp}{capacity_total} += $cap_total;
              }
              else {
                $data_out{swizflash}{device}{$id}{$timestamp}{capacity_total} = $cap_total;
              }
              if ( exists $data_out{swizflash}{device}{$id}{$timestamp}{capacity_free} ) {
                $data_out{swizflash}{device}{$id}{$timestamp}{capacity_free} += $cap_free;
              }
              else {
                $data_out{swizflash}{device}{$id}{$timestamp}{capacity_free} = $cap_free;
              }
              if ( exists $data_out{swizflash}{device}{$id}{$timestamp}{capacity_used} ) {
                $data_out{swizflash}{device}{$id}{$timestamp}{capacity_used} += $cap_used;
              }
              else {
                $data_out{swizflash}{device}{$id}{$timestamp}{capacity_used} = $cap_used;
              }
            }
          }
          else {
            if ( exists $pool_var->{'capacity (TB)'} && $pool_var->{'capacity (TB)'} ne '' ) {
              if ( exists $data_out{swizflash}{device}{$id}{$timestamp}{capacity_total} ) {
                $data_out{swizflash}{device}{$id}{$timestamp}{capacity_total} += Xormon::formatNumberByType("int",Xormon::returnBytes($pool_var->{'capacity (TB)'},"TiB"));
              }
              else {
                $data_out{swizflash}{device}{$id}{$timestamp}{capacity_total} = Xormon::formatNumberByType("int",Xormon::returnBytes($pool_var->{'capacity (TB)'},"TiB"));
              }
            }
            if ( exists $pool_var->{'free capacity (TB)'} && $pool_var->{'free capacity (TB)'} ne '' ) {
              if ( exists $data_out{swizflash}{device}{$id}{$timestamp}{capacity_free} ) {
                $data_out{swizflash}{device}{$id}{$timestamp}{capacity_free} += Xormon::formatNumberByType("int",Xormon::returnBytes($pool_var->{'free capacity (TB)'},"TiB"));
              }
              else {
                $data_out{swizflash}{device}{$id}{$timestamp}{capacity_free} = Xormon::formatNumberByType("int",Xormon::returnBytes($pool_var->{'free capacity (TB)'},"TiB"));
              }
            }
            if ( exists $pool_var->{'used capacity (TB)'} && $pool_var->{'used capacity (TB)'} ne '' ) {
              if ( exists $data_out{swizflash}{device}{$id}{$timestamp}{capacity_used} ) {
                $data_out{swizflash}{device}{$id}{$timestamp}{capacity_used} += Xormon::formatNumberByType("int",Xormon::returnBytes($pool_var->{'used capacity (TB)'},"TiB"));
              }
              else {
                $data_out{swizflash}{device}{$id}{$timestamp}{capacity_used} = Xormon::formatNumberByType("int",Xormon::returnBytes($pool_var->{'used capacity (TB)'},"TiB"));
              }
            }
          }
          if ( exists $data_out{swizflash}{device}{$id}{$timestamp}{capacity_total} && $data_out{swizflash}{device}{$id}{$timestamp}{capacity_total} > 0 && exists $data_out{swizflash}{device}{$id}{$timestamp}{capacity_used} ) {
            $data_out{swizflash}{device}{$id}{$timestamp}{capacity_used_percent} = $data_out{swizflash}{device}{$id}{$timestamp}{capacity_used} / ( $data_out{swizflash}{device}{$id}{$timestamp}{capacity_total} / 100 );
          }
          if ( exists $pool_var->{'real capacity (TB)'} && $pool_var->{'real capacity (TB)'} ne '' ) {
            if ( exists $data_out{swizflash}{device}{$id}{$timestamp}{capacity_real} ) {
              $data_out{swizflash}{device}{$id}{$timestamp}{capacity_real} += Xormon::formatNumberByType("int",Xormon::returnBytes($pool_var->{'real capacity (TB)'},"TiB"));
            }
            else {
              $data_out{swizflash}{device}{$id}{$timestamp}{capacity_real} = Xormon::formatNumberByType("int",Xormon::returnBytes($pool_var->{'real capacity (TB)'},"TiB"));
            }
          }
          if ( exists $pool_var->{'virtual capacity (TB)'} && $pool_var->{'virtual capacity (TB)'} ne '' ) {
            if ( exists $data_out{swizflash}{device}{$id}{$timestamp}{virtual_capacity_total} ) {
              $data_out{swizflash}{device}{$id}{$timestamp}{virtual_capacity_total} += Xormon::formatNumberByType("int",Xormon::returnBytes($pool_var->{'virtual capacity (TB)'},"TiB"));
            }
            else {
              $data_out{swizflash}{device}{$id}{$timestamp}{virtual_capacity_total} = Xormon::formatNumberByType("int",Xormon::returnBytes($pool_var->{'virtual capacity (TB)'},"TiB"));
            }
          }
        }
      }

      # add additional capacity information from the last parsed capacity file
      #if ( exists $capacity{device}{$id} ) {
      #  if ( exists $cfg->{debug_device_capacity} && $cfg->{debug_device_capacity} eq "1" ) { $logger->info(Dumper $data_out{swizflash}{device}{$id}); }

      #  # merge 2 hashes
      #  %{ $data_out{swizflash}{device}{$id}{$timestamp} } = ( %{ $capacity{device}{$id} }, %{ $data_out{swizflash}{device}{$id}{$timestamp} });

      #  if ( exists $cfg->{debug_device_capacity} && $cfg->{debug_device_capacity} eq "1" ) { $logger->info(Dumper $data_out{swizflash}{device}{$id}); }
      #}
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
              if ( exists $var->{'Invalid CRC Count'} )                   { $data_out{swizflash}{port}{$id}{$timestamp}{'crc'} = Xormon::formatNumberByType("float4",$var->{'Invalid CRC Count'}); }
              if ( exists $var->{'Zero b2b / Delayed Transmission (%)'} ) { $data_out{swizflash}{port}{$id}{$timestamp}{'b2b'} = Xormon::formatNumberByType("float4",$var->{'Zero b2b / Delayed Transmission (%)'}); }
              if ( exists $var->{'Zero b2b (%)'} )                        { $data_out{swizflash}{port}{$id}{$timestamp}{'b2b'} = Xormon::formatNumberByType("float4",$var->{'Zero b2b (%)'}); }
            }
          }

          if ( exists $var->{'Total Port IO Rate (IO/s)'} )     { $data_out{swizflash}{port}{$id}{$timestamp}{'io_rate'}      = Xormon::formatNumberByType("float4",$var->{'Total Port IO Rate (IO/s)'}); }
          if ( exists $var->{'Port Receive IO Rate (IO/s)'} )   { $data_out{swizflash}{port}{$id}{$timestamp}{'read_io'}      = Xormon::formatNumberByType("float4",$var->{'Port Receive IO Rate (IO/s)'}); }
          if ( exists $var->{'Port Send IO Rate (IO/s)'} )      { $data_out{swizflash}{port}{$id}{$timestamp}{'write_io'}     = Xormon::formatNumberByType("float4",$var->{'Port Send IO Rate (IO/s)'}); }
          if ( exists $var->{'Total Port Data Rate (KB/s)'} )   { $data_out{swizflash}{port}{$id}{$timestamp}{'data_rate'}    = Xormon::formatNumberByType("float4",Xormon::returnBytes($var->{'Total Port Data Rate (KB/s)'},"kB")); }
          if ( exists $var->{'Port Receive Data Rate (KB/s)'} ) { $data_out{swizflash}{port}{$id}{$timestamp}{'read'}         = Xormon::formatNumberByType("float4",Xormon::returnBytes($var->{'Port Receive Data Rate (KB/s)'},"kB")); }
          if ( exists $var->{'Port Send Data Rate (KB/s)'} )    { $data_out{swizflash}{port}{$id}{$timestamp}{'write'}        = Xormon::formatNumberByType("float4",Xormon::returnBytes($var->{'Port Send Data Rate (KB/s)'},"kB")); }
          if ( exists $var->{'SFP TxPower (dBm)'} )             { $data_out{swizflash}{port}{$id}{$timestamp}{'sfp_power_tx'} = Xormon::formatNumberByType("float4",$var->{'SFP TxPower (dBm)'}); }
          if ( exists $var->{'SFP RxPower (dBm)'} )             { $data_out{swizflash}{port}{$id}{$timestamp}{'sfp_power_rx'} = Xormon::formatNumberByType("float4",$var->{'SFP RxPower (dBm)'}); }
        }
      }

      # save port info to json file for the further use
      # it's necessary bcs there are not all ports presented in the conf files (only FC ports are in conf files)
      if ( $port_idx > 0 ) {
        Xormon::save_as_json("$wrkdir/ports.json",$ports);
      }
    }

    #
    # TIER (only capacity stats)
    #
    # add capacity information from the last parsed capacity file
    #if ( exists $capacity{tier} ) {
    #  foreach my $id ( %{ $capacity{tier} } ) {
    #    if ( exists $capacity{tier}{$id} && scalar( keys(%{ $capacity{tier}{$id} }) ) ) {
    #      $data_out{swizflash}{tier}{$id}{$timestamp} = $capacity{tier}{$id};
    #    }
    #  }
    #}

  }



  #
  # save arch for System and Interface
  #
  my @arch_system = ();
  foreach my $id ( sort keys %system ) {
    my %arch = (
      "item_id"    => $id,
      "label"      => $system{$id},
      "hw_type"    => "swizflash",
      "subsystem"  => "system",
      "hostcfg_id" => $cfg->{'hostcfg_id'},
      "parents"    => [$cfg->{'hostcfg_id'}]
    );
    push(@arch_system, \%arch);
  }
  my $items_count_system = scalar(@arch_system);
  my $rc_arch_system     = $xormon->saveArchitecture(\@arch_system);
  $logger->info("save architecture: system: $rc_arch_system ($items_count_system items)");

  my @arch_interface = ();
  foreach my $id ( sort keys %interface ) {
    my %arch = (
      "item_id"    => $id,
      "label"      => $interface{$id},
      "hw_type"    => "swizflash",
      "subsystem"  => "interface",
      "hostcfg_id" => $cfg->{'hostcfg_id'},
      "parents"    => [$cfg->{'hostcfg_id'}]
    );
    push(@arch_interface, \%arch);
  }
  my $items_count_interface = scalar(@arch_interface);
  my $rc_arch_interface     = $xormon->saveArchitecture(\@arch_interface);
  $logger->info("save architecture: interface: $rc_arch_interface ($items_count_interface items)");

  #print "#################### PERF\n";
  #print Dumper \%data_out;
  #print Dumper \%{$data_out{swizflash}{host}};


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
    if ( $line =~ m/CPU-System Level Statistics/ )       { $section = "cpu-system";    next; } # old flashsystem 840/900
    if ( $line =~ m/Interface Level Statistics/ )        { $section = "interface";     next; } # old flashsystem 840/900
    if ( $line =~ m/System Level Statistics/ )           { $section = "system";        next; } # old flashsystem 840/900

    if ( $line =~ m/^Port,Time,Interval / )            { $act_header = $line; next; }
    if ( $line =~ m/^Managed Disk ID,Time,Interval / ) { $act_header = $line; next; }
    if ( $line =~ m/^Volume ID,Time,Interval / )       { $act_header = $line; next; }
    if ( $line =~ m/^Drive,Time,Interval / )           { $act_header = $line; next; }
    if ( $line =~ m/^Node,Time,Interval/ )             { $act_header = $line; next; }
    if ( $line =~ m/^CPU Core,Time,Interval/ )         { $act_header = $line; next; }
    if ( $line =~ m/^name,id,/ )                       { $act_header = $line; next; }
    if ( $line =~ m/^System,Time,Interval / )          { $act_header = $line; next; }
    if ( $line =~ m/^Interface,Time,Interval / )       { $act_header = $line; next; }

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
      my $converted_stat_time = convert_time($time_orig, $tz, $stat_time);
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

    if ( $section eq "port" || $section eq "rank" || $section eq "volume" || $section eq "drive"|| $section eq "cpu-node" || $section eq "cpu-core" || $section eq "pool-cap" || $section eq "volume-cache" || $section eq "cpu-system" || $section eq "interface" || $section eq "system" ) {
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

    return $timestamp;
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
  my @arch_volumes     = ();
  my @arch_pools       = ();
  my @arch_child_pools = ();
  my @arch_io_groups   = ();
  my @arch_nodes       = ();
  my @arch_ports       = ();
  my @arch_drives      = ();
  my @arch_mdisks      = ();
  my @arch_cpus        = ();
  my @arch_hosts       = ();
  my %conf;
  my %pools;
  my %child_pools;
  my $io_group;
  my $cluster;
  my $host;

  my %mirrors_hash; # hash to send all mirrors to saving function
  my %consistency_groups_hash;

  my $oldflashsystem = 0;

  #
  # DEVICE
  #
  # Architecture
  my %device_arch = (
    "item_id"    => $cfg->{'hostcfg_id'},
    "hostcfg_id" => $cfg->{'hostcfg_id'},
    "label"      => $cfg->{'hostalias'},
    "hw_type"    => "swizflash",
    "subsystem"  => "device",
    "parents"    => []
  );
  push(@architecture, { 'device' => [ \%device_arch ] } );
  # conf
  if ( exists $cfg->{'host'} )                                     { $conf{ $cfg->{'hostcfg_id'} }{'ip_address'}                      = $cfg->{'host'}; }
  if ( exists $data->{device}{'Machine Serial'} )                  { $conf{ $cfg->{'hostcfg_id'} }{'serial'}                          = $data->{device}{'Machine Serial'}; }
  if ( exists $data->{device}{'Machine Type-Model'} )              { $conf{ $cfg->{'hostcfg_id'} }{'model'}                           = $data->{device}{'Machine Type-Model'}; }
  if ( exists $data->{device}{'Machine Name'} )                    { $conf{ $cfg->{'hostcfg_id'} }{'machine_name'}                    = $data->{device}{'Machine Name'}; }
  #if ( exists $data->{device}{'Product Name'} )                    { $conf{ $cfg->{'hostcfg_id'} }{'product_name'}                    = $data->{device}{'Product Name'}; }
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
  if ( exists $data->{device}{'Product Name'} ) {
    $conf{ $cfg->{'hostcfg_id'} }{'product_name'} = $data->{device}{'Product Name'};

    if ( $conf{ $cfg->{'hostcfg_id'} }{'product_name'} =~ m/IBM FlashSystem 900$/ || $conf{ $cfg->{'hostcfg_id'} }{'product_name'} =~ m/IBM FlashSystem 900/=~ m/IBM FlashSystem 840$/ ) {
      $oldflashsystem = 1;
    }
  }
  if ( exists $data->{device}{'Performance Statistic Frequency'} ) {
    $conf{ $cfg->{'hostcfg_id'} }{'performance_statistic_frequency'} = $data->{device}{'Performance Statistic Frequency'};

    #if ( $data->{device}{'Performance Statistic Frequency'} ne '5' ) {
    #  $logger->error( "Performance Statistic Frequency is $data->{device}{'Performance Statistic Frequency'} minutes. It must be 5 minutes. Run the connection test for this device and fix it!" );
    #}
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
          "hw_type"    => "swizflash",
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

          push(@arch_child_pools, \%arch);
          next;
        }

        push(@arch_pools, \%arch);
      }
    }
    if ( scalar(@arch_pools) > 0 ) {
      push(@architecture, { 'pools' => \@arch_pools } );
    }
  }

  #
  # CHILD POOL
  #
  if ( scalar(@arch_child_pools) > 0 ) {
    push(@architecture, { 'child_pools' => \@arch_child_pools } );

    # find parent pool id
    foreach my $child_pool_id ( sort keys %child_pools ) {
      if ( exists $child_pools{$child_pool_id}{parent_pool_name} ) {
        foreach ( sort keys %{ $data->{pool} } ) {
          my $var = $data->{pool}{$_};
          if ( exists $var->{id} && exists $var->{name} ) {
            if ( $var->{name} eq $child_pools{$child_pool_id}{parent_pool_name} ) {
              $child_pools{$child_pool_id}{parent_pool_id} = $var->{id};
            }
          }
        }
      }
    }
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
          "hw_type"    => "swizflash",
          "subsystem"  => "volume",
          "hostcfg_id" => $cfg->{'hostcfg_id'},
          "parents"    => [$cfg->{'hostcfg_id'}]
        );
        # WWN for mapping
        $arch{wwn} = Xormon::formatWWN($var->{'vdisk_UID'});
        # conf
        unless ( $oldflashsystem ) {
          $conf{$id}{'lun_id'} = $var->{'vdisk_UID'};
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

        push(@arch_volumes, \%arch); # arch for volumes must be after io_group, bcs parents must be stored firts
      }
    }
  }

  #
  # IO_GROUP
  #
  foreach my $io_group_id ( keys %{ $io_group } ) {
    # Architecture
    my %arch = (
      "item_id"    => $io_group_id,
      "label"      => $io_group->{$io_group_id}{label},
      "hw_type"    => "swizflash",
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
  # add arch for volumes
  # arch for volumes must be after io_group, bcs parents must be stored firts
  if ( scalar(@arch_volumes) > 0 ) {
    push(@architecture, { 'volumes' => \@arch_volumes } );
  }

  #
  # NODE (CPU-NODE)
  #
  if ( exists $data->{'cpu-node'} ) {
    if ( $oldflashsystem ) {
      # old flashsystem has only one node called system...
      my $id = lc( Xormon::create_hash_key($cfg->{'hostcfg_id'}."node"."system") );
      # Architecture
      my %arch = (
        "item_id"    => $id,
        "label"      => "system",
        "hw_type"    => "swizflash",
        "subsystem"  => "node",
        "hostcfg_id" => $cfg->{'hostcfg_id'},
        "parents"    => [$cfg->{'hostcfg_id'}]
      );
      push(@arch_nodes, \%arch);
    }
    else {
      foreach ( sort keys %{ $data->{'cpu-node'} } ) {
        my $var = $data->{'cpu-node'}{$_};
        #print Dumper $var;
        if ( exists $var->{id} && exists $var->{name} ) {
          my $id = lc( Xormon::create_hash_key($cfg->{'hostcfg_id'}."node".$var->{id}) );
          # Architecture
          my %arch = (
            "item_id"    => $id,
            "label"      => $var->{name},
            "hw_type"    => "swizflash",
            "subsystem"  => "node",
            "hostcfg_id" => $cfg->{'hostcfg_id'},
            "parents"    => [$cfg->{'hostcfg_id'}]
          );
          # translator
          $translator->{'cpu-node'}{ $var->{'name'} } = $id; # find this id in the perf processing
          # conf
          #if ( exists $var->{'IO_group_name'} )           { $conf{$id}{'io_group_name'} = $var->{'IO_group_name'}; }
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
  }
  if ( scalar(@arch_nodes) > 0 ) {
    push(@architecture, { 'nodes' => \@arch_nodes } );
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
          "hw_type"    => "swizflash",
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
        "hw_type"    => "swizflash",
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
          "hw_type"    => "swizflash",
          "subsystem"  => "drive",
          "hostcfg_id" => $cfg->{'hostcfg_id'},
          "parents"    => [$cfg->{'hostcfg_id'}]
        );
        # conf
        #if ( exists $var->{'mdisk_name'} ) { $conf{$id}{'mdisk_name'}     = $var->{'mdisk_name'}; }
        #if ( exists $var->{'mdisk_id'} )   { $conf{$id}{'mdisk_id'}       = $var->{'mdisk_id'}; }
        #if ( exists $var->{'status'} )     { $conf{$id}{'status'}         = $var->{'status'}; }
        #if ( exists $var->{'member_id'} )  { $conf{$id}{'member_id'}      = $var->{'member_id'}; }
        #if ( exists $var->{'id'} )         { $conf{$id}{'id'}             = $var->{'id'}; }
        #if ( exists $var->{'slot_id'} )    { $conf{$id}{'slot_id'}        = $var->{'slot_id'}; }
        #if ( exists $var->{'capacity'} )   { $conf{$id}{'capacity_total'} = $var->{'capacity'}; }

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
  # MDISK (RANK)
  #
  if ( exists $data->{'rank'} ) {
    foreach ( sort keys %{ $data->{'rank'} } ) {
      my $var = $data->{'rank'}{$_};
      #print Dumper $var; next;
      if ( exists $var->{mdisk_id} && exists $var->{name} ) {
        my $id = lc( Xormon::create_hash_key($cfg->{'hostcfg_id'}."mdisk".$var->{mdisk_id}) );
        # Architecture
        my %arch = (
          "item_id"    => $id,
          "label"      => $var->{name},
          "hw_type"    => "swizflash",
          "subsystem"  => "mdisk",
          "hostcfg_id" => $cfg->{'hostcfg_id'},
          "parents"    => [$cfg->{'hostcfg_id'}]
        );
        # conf
        #if ( exists $var->{'mdisk_grp_name'} ) { $conf{$id}{'mdisk_grp_name'} = $var->{'mdisk_grp_name'}; }
        #if ( exists $var->{'mdisk_grp_id'} )   { $conf{$id}{'mdisk_grp_id'}   = $var->{'mdisk_grp_id'}; }
        #if ( exists $var->{'status'} )         { $conf{$id}{'status'}         = $var->{'status'}; }
        #if ( exists $var->{'id'} )             { $conf{$id}{'id'}             = $var->{'id'}; }
        #if ( exists $var->{'tier'} )           { $conf{$id}{'tier'}           = $var->{'tier'}; }
        #if ( exists $var->{'capacity'} )       { $conf{$id}{'capacity_total'} = $var->{'capacity'}; }

        #'dedupe' => 'no',
        #'mode' => 'array',
        #'hw_compressed' => 'no',

        push(@arch_mdisks, \%arch);
      }
    }
  }
  if ( scalar(@arch_mdisks) > 0 ) {
    push(@architecture, { 'mdisks' => \@arch_mdisks } );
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
        "hw_type"    => "swizflash",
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
      #print Dumper $var;
      if ( exists $var->{host_id} && exists $var->{name}) {
        my $id = lc( Xormon::create_hash_key($cfg->{'hostcfg_id'}."host".$var->{host_id}) );
        # Architecture
        my %arch = (
          "item_id"    => $id,
          "label"      => $var->{name},
          "hw_type"    => "swizflash",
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
      }
    }
  }
  if ( scalar(@arch_hosts) > 0 ) {
    push(@architecture, { 'hosts' => \@arch_hosts } );
  }

  #
  # tier arch from capacity file
  #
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
          # source, target systems, for swizflash using 'master_cluster_name' and 'aux_cluster_name'
          $mirror_hash{'system_name'}           = $var->{'master_cluster_name'} if exists $var->{'master_cluster_name'};
          $mirror_hash{'remote_system_name'}    = $var->{'aux_cluster_name'}    if exists $var->{'aux_cluster_name'};
          # source/target vol ids
          $mirror_hash{'source_vol_id'}         = $var->{'id'};
          $mirror_hash{'source_vol_name'}       = $var->{'master_vdisk_name'}   if exists $var->{'master_vdisk_name'};
          $mirror_hash{'target_vol_id'}         = $var->{'aux_vdisk_id'}        if exists $var->{'aux_vdisk_id'};
          $mirror_hash{'target_vol_name'}       = $var->{'aux_vdisk_name'}      if exists $var->{'aux_vdisk_name'};
          # swizflash returns master/aux, we change it for BE to primary/secondary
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
                my $freeze_time = convert_time($formatted_time, $tz); # convert with tz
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

  #print "#################### Architecture\n";
  #print Dumper @architecture;
  #print "#################### CONF\n";
  #print Dumper \%conf;

  #save architecture
  foreach my $item ( @architecture ) {
    while ( my ( $key, $val ) = each( %{ $item } ) ) {

      # exclude unsupported subsystems for old flashsystem
      if ( $oldflashsystem ) {
        if ( $key eq "child_pools" ) { next; }
        if ( $key eq "cpus" )        { next; }
        if ( $key eq "drives" )      { next; }
        if ( $key eq "hosts" )       { next; }
        if ( $key eq "io_groups" )   { next; }
        if ( $key eq "mdisks" )      { next; }
        if ( $key eq "volumes" )     { next; }
        if ( $key eq "nodes" )       { next; }
      }

      my $items_count = scalar(@{ $val });
      my $rc_arch     = $xormon->saveArchitecture(\@{ $val });
      $logger->info("save architecture: $key: $rc_arch ($items_count items)");
    }
  }

  #save configuration
  my $rc_conf = $xormon->saveConfJSON(\%conf);
  $logger->info("save conf: $rc_conf");

  # Save mirrors
  if ( exists $mirrors_hash{'mirrors'} && scalar(@{ $mirrors_hash{'mirrors'} }) > 0 ) {
    my $rc_mirror = $xormon->saveMirrors(\%mirrors_hash);
    $logger->info("save mirror: $rc_mirror");
  }

  # save translator
  Xormon::save_as_json("$wrkdir/translator.txt",$translator);

  #print "#################### Architecture\n";
  #print Dumper @architecture;
  #print "#################### CONF\n";
  #print Dumper \%conf;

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

    if ( $line =~ m/^$/ && $section ne "device" )          { $section = "NA";        next; }
    if ( $line =~ m/Configuration Data/ )                  { $section = "device";    next; }
    if ( $line =~ m/Node Level Configuration/ )            { $section = "cpu-node";  next; }
    if ( $line =~ m/Port Level Configuration/ )            { $section = "port";      next; }
    if ( $line =~ m/Drive Level Configuration/ )           { $section = "drive";     next; }
    if ( $line =~ m/Pool Level Configuration/ )            { $section = "pool";      next; }
    if ( $line =~ m/Managed Disk Level Configuration/ )    { $section = "rank";      next; }
    if ( $line =~ m/Volume Level Configuration/ )          { $section = "volume";    next; }
    if ( $line =~ m/Host Level Configuration/ )            { $section = "host";      next; }
    if ( $line =~ m/RC Relationship Level Configuration/ ) { $section = "mirror";    next; }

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
