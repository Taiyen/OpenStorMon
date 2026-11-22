package VSPGCommon;

use strict;
use warnings;
use POSIX;
use Xormon;
use Data::Dumper;

# Shared utility functions for VSPG.pm and OpsCenter.pm
# Pure functions only — no cmd_ calls, no global variables

# ---------------------------------------------------------------------------
# Math / formatting
# ---------------------------------------------------------------------------

sub round {
  my $number         = shift;
  my $decimal_plates = shift;
  if ( !defined $decimal_plates ) {
    $decimal_plates = 3;
  }
  my $num = $number;
  if ( $number =~ /\./ ) {
    $number =~ s/.*\.//g;
    my $length = length($number);
    if ( $length > $decimal_plates ) {
      my $rounded = sprintf( "%.$decimal_plates" . "f", $num );
      return $rounded;
    }
    else {
      return $num;
    }
  }
  else {
    return $num;
  }
}

sub get_difference_of_values {
  my $item1     = shift;
  my $item2     = shift;
  my $data_tmp  = shift;
  my %data      = %{$data_tmp};
  my $value1    = $data{$item1};
  my $value2    = $data{$item2};
  if ( Xormon::isdigit($value2) && Xormon::isdigit($value1) ) {
    return ( $value1 - $value2 );
  }
  if ( Xormon::isdigit($value1) && !Xormon::isdigit($value2) ) {
    return $value1;
  }
  return "";
}

sub get_percent_used {
  my $data_tmp = shift;
  my %data     = %{$data_tmp};
  my $item1    = shift;
  my $item2    = shift;
  if ( Xormon::isdigit( $data{$item1} ) && Xormon::isdigit( $data{$item2} ) && $data{$item1} > 0 ) {
    return round( ( $data{$item2} / $data{$item1} ) * 100, 0 );
  }
  return 0;
}

sub get_percent_from_ratio {
  my $item     = shift;
  my $data_tmp = shift;
  my %data     = %{$data_tmp};
  my $ratio    = $data{$item};
  my $percent  = "";
  if ( Xormon::isdigit($ratio) && $ratio > 0 ) {
    $percent = round( ( ( $ratio - 1 ) * 100 ) / $ratio, 0 );
  }
  return $percent;
}

# ---------------------------------------------------------------------------
# Volume ID formatting
# ---------------------------------------------------------------------------

sub get_hexa_volume {
  my $vol_source = shift;
  my $hex = sprintf( "0x%X", $vol_source );
  $hex =~ s/x//;
  my $len = length($hex);
  if ( $len < 6 ) {
    my $add_null = 6 - $len;
    for ( my $i = 0; $i < $add_null; $i++ ) {
      $hex = "0$hex";
    }
  }
  my @chars = split( "", $hex );
  return "$chars[0]$chars[1]:$chars[2]$chars[3]:$chars[4]$chars[5]";
}

# ---------------------------------------------------------------------------
# Config / environment
# ---------------------------------------------------------------------------

sub get_env_variable {
  my $name = shift;
  my $cfg  = shift;
  my ($key) = grep { lc($_) eq lc($name) } keys %{$cfg};
  return defined $key ? $cfg->{$key} : undef;
}

# delete_unnecessary_items(\%configuration_data, $uuid)
# Removes non-essential metrics from configuration_data in place
sub delete_unnecessary_items {
  my $conf_ref = shift;
  my $uuid     = shift // "";
  my @skip_metrics = qw(
    total_ratio snapshot_ratio compression_ratio
    accelerated_compression_total_ratio accelerated_compression_ratio
    accelerated_compression_reclaim_ratio dkc_total_ratio
    dkc_dedupe_saving_ratio dkc_compression_saving_ratio dkc_zpr_saving_ratio
  );
  foreach my $uid ( keys %{$conf_ref} ) {
    if ( $uid eq $uuid ) { next; }
    my $type = $conf_ref->{$uid}{TYPE};
    if ( !defined $type || $type !~ m/^volume$|^pool$|port$/ ) {
      delete $conf_ref->{$uid};
      next;
    }
    foreach my $metric ( keys %{ $conf_ref->{$uid} } ) {
      if ( $metric !~ m/^wwn$|^capacity|lun_id/ && !grep { $_ eq $metric } @skip_metrics ) {
        if ( ( $metric eq "id" || $metric eq "label" ) && defined $conf_ref->{$uid}{TYPE} && $conf_ref->{$uid}{TYPE} eq "pool" ) { next; }
        delete $conf_ref->{$uid}{$metric};
      }
      if ( !keys %{ $conf_ref->{$uid} } ) {
        delete $conf_ref->{$uid};
      }
    }
  }
}

# ---------------------------------------------------------------------------
# Configuration data builders
# ---------------------------------------------------------------------------

# set_data_port_conf($data, $st_serial)
# Returns: %out — to be merged into %configuration_data by caller
sub set_data_port_conf {
  my $data      = shift;
  my $st_serial = shift // "";
  my %out;
  my $section = "port";
  if ( $data ne "" && defined $data->{data} && ref( $data->{data} ) eq "ARRAY" ) {
    foreach my $port ( @{ $data->{data} } ) {
      my $port_id  = $port->{portId};
      my $port_wwn = $port->{wwn};
      if ( !defined $port_id )  { next; }
      if ( !defined $port_wwn ) { $port_wwn = ""; }
      my $uid = Xormon::create_hash_key( $st_serial . $section . $port_id );
      $out{$uid}{id}    = $port_id;
      $out{$uid}{label} = $port_id;
      $out{$uid}{wwn}   = $port_wwn;
      $out{$uid}{TYPE}  = $section;
    }
  }
  return %out;
}

# set_data_raid_group_conf($data, $st_serial)
# Returns: (\%conf_out, \@rg_table)
sub set_data_raid_group_conf {
  my $data      = shift;
  my $st_serial = shift // "";
  my $section   = "raid_group";
  my (%conf_out, @rg_table);
  if ( $data eq "" || !defined $data->{data} || ref( $data->{data} ) ne "ARRAY" ) {
    return ( \%conf_out, \@rg_table );
  }
  foreach my $rg ( @{ $data->{data} } ) {
    my $id            = $rg->{parityGroupId};
    my $used_capacity = "";
    my $physical_capacity_used = "";
    if ( !defined $id || $id eq "" ) { next; }
    my $uid             = Xormon::create_hash_key( $st_serial . $section . $id );
    my $capacity        = $rg->{totalCapacity};
    my $raid_type       = $rg->{raidType};
    my $compression     = $rg->{isAcceleratedCompressionEnabled};
    my $raid_level      = $rg->{raidLevel};
    my $drive_type_name = $rg->{driveTypeName};
    my $physical_capacity_total = $rg->{physicalCapacity};
    my $physical_capacity_free  = $rg->{availablePhysicalCapacity};
    if ( !Xormon::isdigit($capacity) ) { $capacity = ""; }
    else { $capacity = round( $capacity * (1024 * 1024 * 1024) ); }
    my $free_capacity = $rg->{availableVolumeCapacity};
    if ( !Xormon::isdigit($free_capacity) ) { $free_capacity = ""; }
    else {
      $free_capacity = round( $free_capacity * (1024 * 1024 * 1024) );
      if ( Xormon::isdigit($capacity) ) {
        $used_capacity = round( $capacity - $free_capacity );
      }
    }
    $compression     //= "";
    $raid_type       //= "";
    $raid_level      //= "";
    $drive_type_name //= "";
    if ( Xormon::isdigit($physical_capacity_total) ) { $physical_capacity_total *= 1024 * 1024 * 1024; }
    else                                             { $physical_capacity_total = ""; }
    if ( Xormon::isdigit($physical_capacity_free) ) {
      $physical_capacity_free *= 1024 * 1024 * 1024;
      if ( Xormon::isdigit($physical_capacity_total) ) {
        $physical_capacity_used = $physical_capacity_total - $physical_capacity_free;
      }
    } else { $physical_capacity_free = ""; }
    $conf_out{$uid}{label}                  = $id;
    $conf_out{$uid}{id}                     = $id;
    $conf_out{$uid}{TYPE}                   = $section;
    $conf_out{$uid}{capacity_used}          = $used_capacity;
    $conf_out{$uid}{capacity_total}         = $capacity;
    $conf_out{$uid}{capacity_free}          = $free_capacity;
    $conf_out{$uid}{drive_type}             = $drive_type_name;
    $conf_out{$uid}{hw_compression}         = $compression;
    $conf_out{$uid}{raid_level}             = $raid_level;
    $conf_out{$uid}{raid_type}              = $raid_type;
    $conf_out{$uid}{physical_capacity_total} = $physical_capacity_total;
    $conf_out{$uid}{physical_capacity_used}  = $physical_capacity_used;
    $conf_out{$uid}{physical_capacity_free}  = $physical_capacity_free;
    push( @rg_table, $conf_out{$uid} );
  }
  return ( \%conf_out, \@rg_table );
}

# set_data_local_mirror($data, $st_serial, \%configuration_data)
# Returns: (\@out, \@hs_messages)
sub set_data_local_mirror {
  my $data      = shift;
  my $st_serial = shift // "";
  my $conf_ref  = shift // {};
  my (@out, @hs_messages);
  my %FIELD_MAP = (
    replicationType    => 'replication_type',
    copyMode           => 'copy_mode',
    pvolLdevId         => 'source_volume_id',
    svolLdevId         => 'target_volume_id',
    pvolStatus         => 'status',
    svolStatus         => 'status',
    consistencyGroupId => 'consistency_group_id',
    transitionStatus   => 'transition_status',
  );
  if ( $data eq "" || ref( $data->{data} ) ne "ARRAY" ) { return ( \@out, \@hs_messages ); }
  foreach my $item ( @{ $data->{data} } ) {
    my %d;
    foreach my $k ( keys %FIELD_MAP ) {
      if ( defined $item->{$k} ) {
        if ( $k =~ m/pvolLdevId|svolLdevId/ ) { $d{ $FIELD_MAP{$k} } = get_hexa_volume( $item->{$k} ); next; }
        $d{ $FIELD_MAP{$k} } = $item->{$k};
      } elsif ( !defined $d{ $FIELD_MAP{$k} } ) { $d{ $FIELD_MAP{$k} } = ""; }
    }
    push( @out, \%d );
  }
  foreach my $item (@out) {
    foreach my $metric ( keys %{$item} ) {
      next if $metric !~ m/volume_id/;
      my $label_metric = $metric;
      $label_metric =~ s/_.*//;
      $label_metric .= "_volume";
      my $uid = Xormon::create_hash_key( $st_serial . "volume" . $item->{$metric} );
      $item->{$label_metric} = defined $conf_ref->{$uid}{label} ? $conf_ref->{$uid}{label} : $item->{$metric};
    }
  }
  return ( \@out, \@hs_messages );
}

# set_data_quorum_disk($data, \%remote_system_name)
# Returns: (\@out, \@hs_messages)
sub set_data_quorum_disk {
  my $data            = shift;
  my $remote_sys_ref  = shift // {};
  my (@out, @hs_messages);
  my %FIELD_MAP = (
    quorumDiskId               => 'quorum_disk_id',
    remoteSerialNumber         => 'remote_storage_serial_number',
    ldevId                     => 'volume_id',
    readResponseGuaranteedTime => 'resp_t_r_sla',
    status                     => 'status',
  );
  if ( $data eq "" || ref( $data->{data} ) ne "ARRAY" ) { return ( \@out, \@hs_messages ); }
  foreach my $item ( @{ $data->{data} } ) {
    my %d;
    foreach my $k ( keys %FIELD_MAP ) {
      if ( defined $item->{$k} ) {
        if ( $k =~ m/ldevId/ ) { $d{ $FIELD_MAP{$k} } = get_hexa_volume( $item->{$k} ); next; }
        if ( $k =~ m/remoteSerialNumber/ && defined $remote_sys_ref->{ $item->{$k} } ) {
          $d{remote_storage} = $remote_sys_ref->{ $item->{$k} };
        }
        $d{ $FIELD_MAP{$k} } = $item->{$k};
      } elsif ( !defined $d{ $FIELD_MAP{$k} } ) { $d{ $FIELD_MAP{$k} } = ""; }
    }
    push( @out, \%d );
  }
  foreach my $item (@out) {
    next if !defined $item->{status} || $item->{status} eq "" || $item->{status} =~ m/NORMAL/;
    my $line = "Quorum Disk ";
    $line .= "$_ = $item->{$_};" for ("quorum_disk_id","remote_storage","remote_storage_serial_number","volume_id","resp_t_r_sla","status");
    chomp $line;
    push( @hs_messages, $line );
  }
  return ( \@out, \@hs_messages );
}

# set_data_remote_path_group($data, \%remote_system_name)
# Returns: (\@out, \@hs_messages)
sub set_data_remote_path_group {
  my $data           = shift;
  my $remote_sys_ref = shift // {};
  my (@out, @hs_messages);
  my %FIELD_MAP = (
    pathGroupId                      => 'path_group_id',
    remoteSerialNumber               => 'remote_storage_serial_number',
    portType                         => 'port_type',
    minNumOfPaths                    => 'min_num_of_paths',
    cuStatus                         => 'status',
    numOfPaths                       => 'num_of_paths',
    roundTripTimeInMilliSeconds      => 'round_trip_time_ms',
    timeoutValueForRemoteIOInSeconds => 'remote_io_timeout_sec',
  );
  my %STATE = ( NML => 'Normal', Warning => 'Warning', Unknown => 'Unknown', ERR => 'Failing' );
  if ( $data eq "" || ref( $data->{data} ) ne "ARRAY" ) { return ( \@out, \@hs_messages ); }
  foreach my $item ( @{ $data->{data} } ) {
    my %d;
    foreach my $k ( keys %FIELD_MAP ) {
      if ( defined $item->{$k} ) {
        if ( $k =~ m/cuStatus/ && defined $STATE{ $item->{$k} } ) { $d{ $FIELD_MAP{$k} } = $STATE{ $item->{$k} }; next; }
        if ( $k =~ m/remoteSerialNumber/ && defined $remote_sys_ref->{ $item->{$k} } ) {
          $d{remote_storage} = $remote_sys_ref->{ $item->{$k} };
        }
        $d{ $FIELD_MAP{$k} } = $item->{$k};
      } elsif ( !defined $d{ $FIELD_MAP{$k} } ) { $d{ $FIELD_MAP{$k} } = ""; }
    }
    push( @out, \%d );
  }
  foreach my $item (@out) {
    next if !defined $item->{status} || $item->{status} eq "" || $item->{status} =~ m/Normal/;
    my $line = "Remote Path Group ";
    $line .= "$_ = $item->{$_};" for ("remote_storage","remote_storage_serial_number","path_group_id","port_type","status");
    chomp $line;
    push( @hs_messages, $line );
  }
  return ( \@out, \@hs_messages );
}

# set_data_journal($data)
# Returns: (\@out, \@hs_messages)
sub set_data_journal {
  my $data = shift;
  my (@out, @hs_messages);
  my %FIELD_MAP = (
    journalId          => 'journal_id',
    muNumber           => 'mirror_unit',
    consistencyGroupId => 'consistency_group_id',
    journalStatus      => 'status',
    numOfActivePaths   => 'count_active_paths',
    usageRate          => 'capacity_used_percent',
    qMarker            => 'queue_marker',
    qCount             => 'queue_depth',
    blockCapacity      => 'capacity_total',
    numOfLdevs         => 'volume_count',
    firstLdevId        => 'first_volume_id',
  );
  if ( $data eq "" || ref( $data->{data} ) ne "ARRAY" ) { return ( \@out, \@hs_messages ); }
  foreach my $item ( @{ $data->{data} } ) {
    my %d;
    foreach my $k ( keys %FIELD_MAP ) {
      if ( defined $item->{$k} ) {
        if ( $k =~ m/firstLdevId/ )                                    { $d{ $FIELD_MAP{$k} } = get_hexa_volume( $item->{$k} ); next; }
        if ( $k =~ m/blockCapacity/ && Xormon::isdigit( $item->{$k} ) ) { $d{ $FIELD_MAP{$k} } = $item->{$k} * 512; next; }
        $d{ $FIELD_MAP{$k} } = $item->{$k};
      } elsif ( !defined $d{ $FIELD_MAP{$k} } ) { $d{ $FIELD_MAP{$k} } = ""; }
    }
    push( @out, \%d );
  }
  foreach my $item (@out) {
    next if !defined $item->{status} || $item->{status} eq "" || $item->{status} =~ m/PJNN|SJNN|PJNS|SJNS|SMPL/;
    my $line = "Journal ";
    $line .= "$_ = $item->{$_};" for ("journal_id","consistency_group_id","mirror_unit","status");
    chomp $line;
    push( @hs_messages, $line );
  }
  return ( \@out, \@hs_messages );
}

# set_data_host_group_conf($data, $st_serial)
# Returns: \%conf_out
sub set_data_host_group_conf {
  my $data      = shift;
  my $st_serial = shift // "";
  my $section   = "host_group";
  my %conf_out;
  if ( $data eq "" || ref( $data->{data} ) ne "ARRAY" ) { return \%conf_out; }
  foreach my $host_group ( @{ $data->{data} } ) {
    my $host_group_name = $host_group->{hostGroupName};
    if ( !defined $host_group_name || $host_group_name =~ m/^-/ ) { next; }
    my $uid = Xormon::create_hash_key( $st_serial . $section . $host_group_name );
    $conf_out{$uid}{label} = $host_group_name;
    $conf_out{$uid}{TYPE}  = $section;
  }
  return \%conf_out;
}

# set_data_node_conf($data, $st_serial)
# Returns: \%conf_out
sub set_data_node_conf {
  my $data      = shift;
  my $st_serial = shift // "";
  my $section   = "node";
  my %conf_out;
  if ( $data eq "" || ref( $data->{ctls} ) ne "ARRAY" ) { return \%conf_out; }
  foreach my $node ( @{ $data->{ctls} } ) {
    my $local = $node->{location};
    if ( !defined $local || $local eq "" ) { next; }
    my $uid = Xormon::create_hash_key( $st_serial . $section . $local );
    $conf_out{$uid}{id}    = $local;
    $conf_out{$uid}{label} = $local;
    $conf_out{$uid}{TYPE}  = $section;
  }
  return \%conf_out;
}

# set_data_pool_conf(\%pool_data, $st_serial, \%perf_section, $section)
# $pool_data — result of get_data_pool_capacity(); $perf_section — $performance_data{$st_type}{pool}
# Returns: \%conf_out
sub set_data_pool_conf {
  my $pool_data_ref  = shift;
  my $st_serial      = shift // "";
  my $perf_pool_ref  = shift // {};
  my $section        = "pool";
  my %conf_out;
  foreach my $pool ( keys %{$pool_data_ref} ) {
    foreach my $item ( keys %{ $pool_data_ref->{$pool} } ) {
      $conf_out{$pool}{$item} = $pool_data_ref->{$pool}{$item};
    }
  }
  return \%conf_out;
}

# set_data_volume_conf($data, $st_serial, \%perf_pool, \&get_volume_uuid)
# Returns: (\%conf_out, \%volumes_out)
sub set_data_volume_conf {
  my $data          = shift;
  my $st_serial     = shift // "";
  my $perf_pool_ref = shift // {};
  my $get_uuid_fn   = shift;
  my $section = "volume";
  my (%conf_out, %volumes_out);
  if ( $data eq "" || ref( $data->{data} ) ne "ARRAY" ) { return ( \%conf_out, \%volumes_out ); }
  foreach my $volume ( @{ $data->{data} } ) {
    my $type = $volume->{emulationType};
    if ( defined $type && $type eq "NOT DEFINED" ) { next; }
    my $id = $volume->{ldevId};
    if ( !defined $id ) { next; }
    my $uuid    = defined $get_uuid_fn ? $get_uuid_fn->($id) : "";
    my $id_hex  = get_hexa_volume($id);
    my $uid     = Xormon::create_hash_key( $st_serial . $section . $id_hex );
    my $pool_id = $volume->{poolId};
    if ( !defined $pool_id || $pool_id eq "" ) { $pool_id = "-1"; }
    my $capacity = $volume->{blockCapacity};
    my $label    = $volume->{label};
    if ( !defined $label || $label eq "" ) { $label = $id_hex; }
    if ( $id_hex ne $label ) { $label = "$id_hex $label"; }
    if ( !Xormon::isdigit($capacity) ) { $capacity = ""; }
    else                               { $capacity = $capacity * 512; }
    my $used_capacity = $volume->{numOfUsedBlock};
    if ( !Xormon::isdigit($used_capacity) ) { $used_capacity = ""; }
    else                                    { $used_capacity = $used_capacity * 512; }
    my $ports = $volume->{ports};
    if ( defined $ports && ref($ports) eq "ARRAY" ) {
      foreach my $host_group ( @{$ports} ) {
        my $name = $host_group->{hostGroupName};
        if ( defined $name && $name ne "" ) {
          push( @{ $volumes_out{$uid}{host_group} }, $name );
        }
      }
    }
    $conf_out{$uid}{label}         = $label;
    $conf_out{$uid}{capacity_used} = $used_capacity;
    $conf_out{$uid}{capacity_total} = $capacity;
    $conf_out{$uid}{id}            = $id_hex;
    $conf_out{$uid}{TYPE}          = $section;
    $conf_out{$uid}{wwn}           = $uuid;
    $conf_out{$uid}{lun_id}        = $uuid;
    my $pool_uid = Xormon::create_hash_key( $st_serial . "pool" . $pool_id );
    if ( defined $perf_pool_ref->{$pool_uid} ) {
      push( @{ $conf_out{$uid}{parents} }, $pool_uid );
      $conf_out{$uid}{pool_id} = $pool_id;
    }
    if ( Xormon::isdigit($used_capacity) && Xormon::isdigit($capacity) ) {
      $conf_out{$uid}{capacity_free} = $capacity - $used_capacity;
      if ( $conf_out{$uid}{capacity_free} < 0 ) {
        $conf_out{$uid}{capacity_free} = 0;
      }
    }
  }
  return ( \%conf_out, \%volumes_out );
}

# ---------------------------------------------------------------------------
# Disk / drive type
# ---------------------------------------------------------------------------

sub convert_type {
  my $type  = shift;
  my $speed = shift;
  if ( $type =~ m/SAS/ && defined $speed && $speed =~ m/10000/ ) { $type = "SAS(10K)"; }
  if ( $type =~ m/SAS/ && defined $speed && $speed =~ m/15000/ ) { $type = "SAS(15K)"; }
  if ( $type =~ m/SAS/ && defined $speed && $speed =~ m/7200/ )  { $type = "SAS(NL)"; }
  return $type;
}

# get_data_disks($data)
# Returns: (\@disks, \@drive_types)
sub get_data_disks {
  my $data = shift;
  my @data_out;
  my @data_drive_types_out;
  my @search_items   = ( "driveLocationId", "driveTypeName", "driveSpeed", "driveType", "parityGroupId", "totalCapacity", "usageType" );
  my @items_convert  = ( "location_id",     "type",          "rpm",        "code",      "parity_group",  "capacity_total","usage" );
  my %drives_types;
  if ( $data eq "" ) { $data = undef; $data->{data} = (); }
  foreach my $drive ( @{ $data->{data} } ) {
    my %d;
    my $index = -1;
    foreach my $item (@search_items) {
      $index++;
      if ( !defined $drive->{$item} ) {
        $d{ $items_convert[$index] } = "";
      } else {
        if ( $item eq "totalCapacity" && Xormon::isdigit( $drive->{$item} ) ) {
          $d{ $items_convert[$index] } = $drive->{$item} * 1000000000;
        } else {
          $d{ $items_convert[$index] } = $drive->{$item};
        }
      }
    }
    push( @data_out, \%d );
  }
  foreach my $element (@data_out) {
    my $type     = $element->{type};
    my $rpm      = $element->{rpm};
    my $capacity = $element->{capacity_total};
    my $usage    = $element->{usage};
    next if $usage eq "";
    $usage = lc($usage);
    my $key = "$type : $rpm : $capacity";
    if ( defined $drives_types{$key} ) {
      $drives_types{$key}{total_capacity} += $capacity if Xormon::isdigit( $drives_types{$key}{total_capacity} );
      $drives_types{$key}{total_capacity}  = $capacity unless Xormon::isdigit( $drives_types{$key}{total_capacity} );
      $drives_types{$key}{$usage} += $capacity if Xormon::isdigit( $drives_types{$key}{$usage} );
      $drives_types{$key}{$usage}  = $capacity unless Xormon::isdigit( $drives_types{$key}{$usage} );
    } else {
      $drives_types{$key} = { drive_type => $type, rmp => $rpm, drive_size => $capacity, total_capacity => $capacity, $usage => $capacity };
    }
  }
  foreach my $key ( keys %drives_types ) {
    my $drive_type = $drives_types{$key}{drive_type} // "";
    my $rpm        = $drives_types{$key}{rpm}        // "";
    my $drive_size = $drives_types{$key}{drive_size} // "";
    my $data_val   = $drives_types{$key}{data}       // "";
    my $spare      = $drives_types{$key}{spare}      // "";
    my $total      = $drives_types{$key}{total_capacity} // "";
    my $free = "";
    if ( Xormon::isdigit($total) ) {
      if    ( Xormon::isdigit($data_val) && Xormon::isdigit($spare) ) { $free = $total - $data_val - $spare; }
      elsif ( Xormon::isdigit($data_val) )                            { $free = $total - $data_val; }
      elsif ( Xormon::isdigit($spare) )                               { $free = $total - $spare; }
      else                                                            { $free = $total; }
    }
    push( @data_drive_types_out, {
      drive_type               => $drive_type,
      rpm                      => $rpm,
      drive_size_capacity_total => $drive_size,
      capacity_total           => $total,
      data                     => $data_val,
      spare                    => $spare,
      free                     => $free,
    });
  }
  return ( \@data_out, \@data_drive_types_out );
}

# get_data_tier_raw_capacity($data, $st_serial, \%raid_group_perf)
# $raid_group_perf — $performance_data{$st_type}{"raid_group"} from caller
# Returns: %data (type => {metric => value})
sub get_data_tier_raw_capacity {
  my $data           = shift;
  my $st_serial      = shift;
  my $rg_perf_ref    = shift // {};
  my %data;
  my %convert_metrics = (
    DATA  => "raw_data_capacity_used",
    SPARE => "spare_capacity_total",
    FREE  => "raw_capacity_free",
    USED  => "raw_capacity_used",
    TOTAL => "raw_capacity_total",
  );
  my %disk_check;
  if ( $data eq "" ) { $data = undef; $data->{data} = (); }
  foreach my $drive ( @{ $data->{data} } ) {
    my $type    = $drive->{driveTypeName};
    my $usage   = $drive->{usageType};
    my $group   = $drive->{parityGroupId};
    my $speed   = $drive->{driveSpeed} // "";
    my $cap     = $drive->{totalCapacity};
    next if ( !defined $type || $type eq "" || !defined $usage || $usage eq "" || !Xormon::isdigit($cap) );
    $cap   = $cap * 1000000000;
    $type  = convert_type( $type, $speed );
    next if $type eq " ";
    $usage = $convert_metrics{$usage} if defined $convert_metrics{$usage};
    if ( Xormon::isdigit( $data{$type}{$usage} ) ) { $data{$type}{$usage} += $cap; }
    else                                            { $data{$type}{$usage}  = $cap; }
    if ( defined $group ) {
      my $group_uid = Xormon::create_hash_key( $st_serial . "raid_group" . $group );
      if ( !defined $disk_check{$group_uid} && defined $rg_perf_ref->{$group_uid} ) {
        foreach my $timestamp ( keys %{ $rg_perf_ref->{$group_uid} } ) {
          my $count_disk = $rg_perf_ref->{$group_uid}{$timestamp}{count_disk};
          next unless defined $count_disk;
          push( @{ $data{$type}{GROUPS} }, $group_uid ) unless grep { /^$group_uid$/ } @{ $data{$type}{GROUPS} };
          if ( Xormon::isdigit( $data{$type}{physical_capacity_total} ) ) {
            $data{$type}{physical_capacity_total} += $cap * $count_disk;
          } else {
            $data{$type}{physical_capacity_total} = $cap * $count_disk;
          }
          $disk_check{$group_uid} = 1;
          last;
        }
      }
    }
  }
  my @keys = ( "raw_data_capacity_used", "raw_capacity_free", "spare_capacity_total" );
  foreach my $type ( keys %data ) {
    foreach my $key (@keys) {
      $data{$type}{$key} = 0 unless Xormon::isdigit( $data{$type}{$key} );
      if ( Xormon::isdigit( $data{$type}{raw_capacity_total} ) ) {
        $data{$type}{raw_capacity_total} += $data{$type}{$key};
      } else {
        $data{$type}{raw_capacity_total} = $data{$type}{$key};
      }
    }
    if ( Xormon::isdigit( $data{$type}{raw_capacity_total} ) ) {
      $data{$type}{raw_capacity_used} = $data{$type}{raw_capacity_total} - $data{$type}{raw_capacity_free};
    }
  }
  return %data;
}

sub set_data_health_status{
  my ($cfg, $cmd_fn, $st_serial, $debug_data, $global_hs_msg_ref) = @_;
  my @health_status;
  my $message_global = "";
  my $status_global = "ok";

  ### VSPG_EXCLUDE_ALERTS
  #export VSPG_EXCLUDE_ALERTS="<Section>;<Component name>;<Status>|<Section2>;<Component name2>;<Status2> ..."
  my %exclude_alerts;
  my $vspg_exclude_alerts = get_env_variable("vspg_exclude_alerts",$cfg);
  if ( defined $vspg_exclude_alerts ) {
    my @alerts = split( m/\|/, $vspg_exclude_alerts);
    foreach my $rule (@alerts) {
      my ( $section, $component, $status ) = split( ";", $rule );
      if ( !defined $section || $section eq "" || !defined $component || $component eq "" || !defined $status || $status eq "" ) { next; }
      $exclude_alerts{$section}{$component}{$status} = 1;
    }
  }
  #print Dumper \%exclude_alerts;
  ###

  my $cmd = "v1/objects/components/instance";
  my $data = $cmd_fn->($cmd, "GET", "components", 1, "");
  if ($data eq ""){
    $cmd = "v1/services/storage-cache-service/actions/refresh/invoke";
    my $refresh = $cmd_fn->($cmd, "POST", "invoke", 1, "");
    $cmd  = "v1/objects/components/instance?componentOption=class";
    $data = $cmd_fn->($cmd, "GET", "components_class", 1, "");
  }
  if ( $data ne "" && !defined $data->{bkmfs} && !defined $data->{cacheMemories} && !defined $data->{driveBoxes} && !defined $data->{fans} && defined $data->{ctls} ) {
    if ( ref( $data->{ctls} ) eq "ARRAY" ) {
      foreach my $node ( @{ $data->{ctls} } ) {
        my $local  = $node->{location};
        my $status = $node->{status};
        if ( !defined $local || !defined $status ) { next; }
        if ( $status ne "Normal" && !defined $exclude_alerts{"Storage System"}{$local}{$status}) {
          $status_global = "error";
          $message_global .= "Storage System $local $status\n";
          my %data;
          $data{section} = "Storage System";
          $data{"component_unit"} = "$local";
          $data{"status"} = $status;
          push(@health_status,\%data);
        }
      }
      if ($status_global ne "error"){
        my %data;
        $data{section} = "Storage System";
        $data{"component_unit"} = "Controllers";
        $data{"status"} = "Normal";
        push(@health_status,\%data);
      }
    }
    $cmd = "v1/services/storage-cache-service/actions/refresh/invoke";
    my $refresh = $cmd_fn->($cmd, "POST", "invoke", 1, "");
    $cmd  = "v1/objects/components/instance?componentOption=class";
    $data = $cmd_fn->($cmd, "GET", "components_class", 1, "");
  }
  ### fix sometimes cmd is failing -> change status
  if ($data eq "" && -f "$debug_data/components_class.json"){
    $data = $cmd_fn->($cmd, "GET", "components_class", 0, "");
  }
  if ( $data eq "" ) {
    #### check hs for local mirror, quorum disks, journal, remote path group
    if (@$global_hs_msg_ref){
      foreach my $line (@$global_hs_msg_ref){
        $message_global .= $line . "\n";
      }
      if ($status_global ne "error"){$status_global = "warning";}
      chop $message_global;
    }
  ####

    my %vm_status = (
    "item_id" => $st_serial,
    "status" => $status_global,
    "data" => $message_global
    );
    return (\@health_status, \%vm_status);
  }
  #$data = ();
  my $active_alert_drive         = 0;
  my $active_alert_ps            = 0;
  my $active_alert_enc           = 0;
  my $active_alert_fan           = 0;
  my $active_alert_backup_module = 0;
  my $active_alert_battery       = 0;
  my $active_alert_cache         = 0;
  my $active_alert_channel_board = 0;
  my $active_alert_node          = 0;
  my $active_alert_disk_board    = 0;
  my $active_alert_power_supply  = 0;
  my $active_alert_sfp           = 0;
  if ( $cmd =~ m/componentOption/ ) {
    $active_alert_drive         = -1;
    $active_alert_ps            = -1;
    $active_alert_enc           = -1;
    $active_alert_fan           = -1;
    $active_alert_backup_module = -1;
    $active_alert_battery       = -1;
    $active_alert_cache         = -1;
    $active_alert_channel_board = -1;
    $active_alert_node          = -1;
    $active_alert_disk_board    = -1;
    $active_alert_power_supply  = -1;
    $active_alert_sfp           = -1;
    my %convert_component_name;
    $convert_component_name{powerSupply}   = "Power supplies";
    $convert_component_name{"dkcps"}       = "Power supplies";
    $convert_component_name{"fan"}         = "Fans";
    $convert_component_name{"battery"}     = "Batteries";
    $convert_component_name{"cacheMemory"} = "Cache";
    $convert_component_name{"bkmf"}        = "Backup Modules";
    foreach my $section ( keys %{$data} ) {
      foreach my $component ( keys %{ $data->{$section} } ) {
        if ($section =~ m/lanbSummary/i){next;}  #### Vendor guidance: lanbSummary not considered per Hitachi Ops Center API docs
        if ( $section =~ m/driveBoxSummary/ ) {
          my $component_new = $component;
          $component_new =~ s/Status//g;
          if ( defined $convert_component_name{$component_new} ) {
            $component_new = $convert_component_name{$component_new};
          }
          my $status = $data->{$section}->{$component};
          if ( $status =~ m/Service|Serious|Acute/ && !defined $exclude_alerts{"Disk Unit"}{$component_new}{$status} ) {
            $status_global = "error";
            $message_global .= "Disk Unit $component_new $status\n";

          }
          if ($status =~ m/Moderate/ && $status_global eq "ok"){
            $status_global = "warning";
            $message_global .= "Disk Unit $component_new $status\n";
          }
          my %data;
          $data{section} = "Disk Unit";
          $data{"component_unit"} = $component_new;
          $data{"status"} = $status;
          push(@health_status,\%data);
        }
        else {
          my $section_new = $section;
          $section_new =~ s/Summary//g;
          if ( defined $convert_component_name{$section_new} ) {
            $section_new = $convert_component_name{$section_new};
          }
          if ( $component =~ m/status/i ) {
            my $status = $data->{$section}->{$component};
            if ( $status =~ m/Service|Serious|Acute/ && !defined $exclude_alerts{"Storage Unit"}{$section_new}{$status}) {
              $status_global = "error";
              $message_global .= "Storage Unit $section_new $status\n";

            }
            if ($status =~ m/Moderate/ && $status_global eq "ok"){
              $status_global = "warning";
              $message_global .= "Storage Unit $section_new $status\n";
            }
            my %data;
            $data{section} = "Storage Unit";
            $data{"component_unit"} = $section_new;
            $data{"status"} = $status;
            push(@health_status,\%data);
          }
        }
      }
    }
  }
  if ( defined $data->{driveBoxes} && ref( $data->{driveBoxes} ) eq "ARRAY" ) {
    foreach my $drives ( @{ $data->{driveBoxes} } ) {
      if ( defined $drives->{drives} && ref( $drives->{drives} ) eq "ARRAY" ) {
        foreach my $drive ( @{ $drives->{drives} } ) {
          my $local  = $drive->{location};
          my $status = $drive->{status};
          if ( !defined $local || !defined $status ) { next; }
          if ( $status eq "Failed" || $status =~ m/Warning|incomplete/ && !defined $exclude_alerts{"Disk Unit"}{$local}{$status} ) {
            $status_global = "error";
            $message_global .= "Disk Unit $local $status\n";
            $active_alert_drive++;
            my %data;
            $data{section} = "Disk Unit";
            $data{"component_unit"} = $local;
            $data{"status"} = $status;
            push(@health_status,\%data);
          }
        }
      }
      if ( defined $drives->{dbps} && ref( $drives->{dbps} ) eq "ARRAY" ) {
        foreach my $drive ( @{ $drives->{dbps} } ) {
          my $local  = $drive->{location};
          my $status = $drive->{status};
          if ( !defined $local || !defined $status ) { next; }
          if ( $status ne "Normal" && !defined $exclude_alerts{"Disk Unit"}{$local}{$status}) {
            my %data;
            $data{section} = "Disk Unit";
            $data{"component_unit"} = $local;
            $data{"status"} = $status;
            push(@health_status,\%data);
            $active_alert_ps++;
            $status_global = "error";
            $message_global .= "Disk Unit $local $status\n";
          }
        }
      }
      else {
        $active_alert_ps = -1;
      }
      if ( defined $drives->{enc} && ref( $drives->{enc} ) eq "ARRAY" ) {
        foreach my $drive ( @{ $drives->{enc} } ) {
          my $local  = $drive->{location};
          my $status = $drive->{status};
          if ( !defined $local || !defined $status ) { next; }
          if ( $status ne "Normal" && !defined $exclude_alerts{"Disk Unit"}{$local}{$status}) {
            $active_alert_enc++;
            my %data;
            $data{section} = "Disk Unit";
            $data{"component_unit"} = $local;
            $data{"status"} = $status;
            push(@health_status,\%data);
            $status_global = "error";
            $message_global .= "Disk Unit $local $status\n";
          }
        }
      }
      else {
        $active_alert_enc = -1;
      }
    }
  }
  elsif ( $cmd !~ m/componentOption/ ) {
    $active_alert_ps  = -1;
    $active_alert_enc = -1;
    #foreach my $disk ( keys %disks_status ) {
    #  push( @datas,         "<tr><td>Disk Unit</td><td>$disk</td><td>$disks_status{$disk}</td></tr>\n" );
    #  push( @error_message, "Disk Unit;$disk;$disks_status{$disk}" );
    #  $active_alert_drive++;
    #  $error_health++;
    #}
  }
  if ( defined $data->{fans} && ref( $data->{fans} ) eq "ARRAY" ) {
    foreach my $fan ( @{ $data->{fans} } ) {
      my $local  = $fan->{location};
      my $status = $fan->{status};
      if ( !defined $local || !defined $status ) { next; }
      if ( $status ne "Normal" && !defined $exclude_alerts{"Storage System"}{$local}{$status}) {
        $active_alert_fan++;
        my %data;
        $data{section} = "Storage System";
        $data{"component_unit"} = $local;
        $data{"status"} = $status;
        push(@health_status,\%data);
        $status_global = "error";
        $message_global .= "Storage System $local $status\n";
      }
    }
  }
  else {
    $active_alert_fan = -1;
  }
  if ( defined $data->{bkmfs} && ref( $data->{bkmfs} ) eq "ARRAY" ) {
    foreach my $bac ( @{ $data->{bkmfs} } ) {
      my $local  = $bac->{location};
      my $status = $bac->{status};
      if ( !defined $local || !defined $status ) { next; }
      if ( $status ne "Normal" && !defined $exclude_alerts{"Storage System"}{$local}{$status}) {
        $active_alert_backup_module++;
        my %data;
        $data{section} = "Storage System";
        $data{"component_unit"} = $local;
        $data{"status"} = $status;
        push(@health_status,\%data);
        $status_global = "error";
        $message_global .= "Storage System $local $status\n";
      }
      if ( defined $bac->{batteries} && ref( $bac->{batteries} ) eq "ARRAY" ) {
        foreach my $battery ( @{ $bac->{batteries} } ) {
          my $local  = $battery->{location};
          my $status = $battery->{status};
          if ( !defined $local || !defined $status ) { next; }
          if ( $status ne "Normal" && !defined $exclude_alerts{"Storage System"}{$local}{$status}) {
            $active_alert_battery++;
            my %data;
            $data{section} = "Storage System";
            $data{"component_unit"} = $local;
            $data{"status"} = $status;
            push(@health_status,\%data);
            $status_global = "error";
            $message_global .= "Storage System $local $status\n";
          }
        }
      }
      else {
        $active_alert_battery = -1;
      }
    }
  }
  else {
    $active_alert_backup_module = -1;
    $active_alert_battery       = -1;
  }
  if ( defined $data->{cacheMemories} && ref( $data->{cacheMemories} ) eq "ARRAY" ) {
    foreach my $cache ( @{ $data->{cacheMemories} } ) {
      my $local  = $cache->{location};
      my $status = $cache->{status};
      if ( !defined $local || !defined $status ) { next; }
      if ( $status ne "Normal" && !defined $exclude_alerts{"Storage System"}{$local}{$status}) {
        $active_alert_cache++;
        my %data;
        $data{section} = "Storage System";
        $data{"component_unit"} = $local;
        $data{"status"} = $status;
        push(@health_status,\%data);
        $status_global = "error";
        $message_global .= "Storage System $local $status\n";
      }
    }
  }
  else {
    $active_alert_cache = -1;
  }

  if ( defined $data->{chbs} && ref( $data->{chbs} ) eq "ARRAY" ) {
    foreach my $channel ( @{ $data->{chbs} } ) {
      my $local  = $channel->{location};
      my $status = $channel->{status};
      if ( !defined $local || !defined $status ) { next; }
      if ( $status ne "Normal" && !defined $exclude_alerts{"Storage System"}{$local}{$status}) {
        $active_alert_channel_board++;
        my %data;
        $data{section} = "Storage System";
        $data{"component_unit"} = $local;
        $data{"status"} = $status;
        push(@health_status,\%data);
        $status_global = "error";
        $message_global .= "Storage System $local $status\n";
      }
    }
  }
  else {
    $active_alert_channel_board = -1;
  }
  if ( defined $data->{ctls} && ref( $data->{ctls} ) eq "ARRAY" ) {
    foreach my $node ( @{ $data->{ctls} } ) {
      my $local  = $node->{location};
      my $status = $node->{status};
      if ( !defined $local || !defined $status ) { next; }
      if ( $status ne "Normal" && !defined $exclude_alerts{"Storage System"}{$local}{$status}) {
        $active_alert_node++;
        my %data;
        $data{section} = "Storage System";
        $data{"component_unit"} = $local;
        $data{"status"} = $status;
        push(@health_status,\%data);
        $status_global = "error";
        $message_global .= "Storage System $local $status\n";
      }
    }
  }
  else {
    $active_alert_node = -1;
  }
  if ( defined $data->{dkbs} && ref( $data->{dkbs} ) eq "ARRAY" ) {
    foreach my $disk ( @{ $data->{dkbs} } ) {
      my $local  = $disk->{location};
      my $status = $disk->{status};
      if ( !defined $local || !defined $status ) { next; }
      if ( $status ne "Normal" && !defined $exclude_alerts{"Storage System"}{$local}{$status}) {
        $active_alert_disk_board++;
        my %data;
        $data{section} = "Storage System";
        $data{"component_unit"} = $local;
        $data{"status"} = $status;
        push(@health_status,\%data);
        $status_global = "error";
        $message_global .= "Storage System $local $status\n";
      }
    }
  }
  else {
    $active_alert_disk_board = -1;
  }
  if ( defined $data->{dkcpss} && ref( $data->{dkcpss} ) eq "ARRAY" ) {
    foreach my $disk ( @{ $data->{dkcpss} } ) {
      my $local  = $disk->{location};
      my $status = $disk->{status};
      if ( !defined $local || !defined $status ) { next; }
      if ( $status ne "Normal" && !defined $exclude_alerts{"Storage System"}{$local}{$status}) {
        $active_alert_power_supply++;
        my %data;
        $data{section} = "Storage System";
        $data{"component_unit"} = $local;
        $data{"status"} = $status;
        push(@health_status,\%data);
        $status_global = "error";
        $message_global .= "Storage System $local $status\n";
      }
    }
  }
  else {
    $active_alert_power_supply = -1;
  }
  if ( defined $data->{sfps} && ref( $data->{sfps} ) eq "ARRAY" ) {
    foreach my $sfp ( @{ $data->{sfps} } ) {
      my $local  = $sfp->{location};
      my $status = $sfp->{status};
      if ( !defined $local || !defined $status ) { next; }
      if ( $status ne "Normal" && !defined $exclude_alerts{"Storage System"}{$local}{$status}) {
        $active_alert_sfp++;
        my %data;
        $data{section} = "Storage System";
        $data{"component_unit"} = $local;
        $data{"status"} = $status;
        push(@health_status,\%data);
        $status_global = "error";
        $message_global .= "Storage System $local $status\n";
      }
    }
  }
  else {
    $active_alert_sfp = -1;
  }
  if ( $active_alert_drive == 0 ) {
    my %data;
    $data{section} = "Disk Unit";
    $data{"component_unit"} = "Drives";
    $data{"status"} = "Normal";
    push(@health_status,\%data);
  }
  if ( $active_alert_ps == 0 ) {
    my %data;
    $data{section} = "Disk Unit";
    $data{"component_unit"} = "Power supplies";
    $data{"status"} = "Normal";
    push(@health_status,\%data);
  }
  if ( $active_alert_enc == 0 ) {
    my %data;
    $data{section} = "Disk Unit";
    $data{"component_unit"} = "ENC";
    $data{"status"} = "Normal";
    push(@health_status,\%data);
  }
  if ( $active_alert_fan == 0 ) {
    my %data;
    $data{section} = "Storage System";
    $data{"component_unit"} = "Fans";
    $data{"status"} = "Normal";
    push(@health_status,\%data);
  }
  if ( $active_alert_backup_module == 0 ) {
    my %data;
    $data{section} = "Storage System";
    $data{"component_unit"} = "Backup Modules";
    $data{"status"} = "Normal";
    push(@health_status,\%data);
  }
  if ( $active_alert_battery == 0 ) {
    my %data;
    $data{section} = "Storage System";
    $data{"component_unit"} = "Batteries";
    $data{"status"} = "Normal";
    push(@health_status,\%data);
  }
  if ( $active_alert_cache == 0 ) {
    my %data;
    $data{section} = "Storage System";
    $data{"component_unit"} = "Cache";
    $data{"status"} = "Normal";
    push(@health_status,\%data);
  }
  if ( $active_alert_channel_board == 0 ) {
    my %data;
    $data{section} = "Storage System";
    $data{"component_unit"} = "Channel Board";
    $data{"status"} = "Normal";
    push(@health_status,\%data);
  }
  if ( $active_alert_node == 0 ) {
    my %data;
    $data{section} = "Storage System";
    $data{"component_unit"} = "Controllers";
    $data{"status"} = "Normal";
    push(@health_status,\%data);
  }
  if ( $active_alert_disk_board == 0 ) {
    my %data;
    $data{section} = "Storage System";
    $data{"component_unit"} = "Disk Board";
    $data{"status"} = "Normal";
    push(@health_status,\%data);
  }
  if ( $active_alert_power_supply == 0 ) {
    my %data;
    $data{section} = "Storage System";
    $data{"component_unit"} = "Power supplies";
    $data{"status"} = "Normal";
    push(@health_status,\%data);
  }
  if ( $active_alert_sfp == 0 ) {
    my %data;
    $data{section} = "Storage System";
    $data{"component_unit"} = "SFP";
    $data{"status"} = "Normal";
    push(@health_status,\%data);
  }
  if ($message_global ne ""){
    chop $message_global;
  }
  #### check hs for local mirror, quorum disks, journal, remote path group
  if (@$global_hs_msg_ref){
    foreach my $line (@$global_hs_msg_ref){
      $message_global .= $line . "\n";
    }
    if ($status_global ne "error"){$status_global = "warning";}
    chop $message_global;
  }
  ####
  my %vm_status = (
    "item_id" => $st_serial,
    "status" => $status_global,
    "data" => $message_global
  );
  return (\@health_status, \%vm_status);
}

1;
