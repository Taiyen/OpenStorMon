##!/usr/bin/perl
#
# svcperf.pl
#
# $Revision: 2.5.0 $  2026-03-16
my ($revision) = ( '$Revision: 2.5.0 $' =~ /([\d\.-]+)/ );

# Changes:
# 1.1.1 Add FlashSystem 840/900 support
# 1.1.7 Add FlashSystem 9100 support
# 1.2.x Reduce ssh/scp login sessions
# 2.1.x Implement Net::OpenSSH
# 2.2.x Implement tier_scm
# 2.3.x Does not start copying iostats files from non-config nodes - cpdumps (fw 8.3.1.2 and later)
# 2.3.6 XorMon
# 2.4.0 Implemented multi-processor runtime for larger installations (SVC_MPROC_THRESHOLD) - SVC.pm 2.4
# 2.4.1 Implemented suppression of FlashCopy snapshot target volumes (SVC_NO_FCSNAPSHOT=1)
# 2.4.2 Copy only used data from IOSTAT files (SVC_IOSTAT_COPY=1); Maximum number of statistic loads (SVC_MAX_STATS=4)
# 2.5.x STOR2RRD is not supported, Nextgen only
# 2.5.0 Capacity info redefinition

use Data::Dumper;
use Date::Parse;

my $storage;    # SVC/Storwize V7000 alias
my $svc;        # SVC/Storwize V7000 cluster host name (IP address)
my $xormonNG = ( $ENV{XormonNG} ) ? $ENV{XormonNG} : 0;
my $logger;

if ( defined $ENV{STORAGE_NAME} ) {
  $storage = $ENV{STORAGE_NAME};
}
else {
  $storage = "Unknown";
  message("SVC/Storwize V7000 storage name alias is required.");
  exit(1);
}
if ( defined $ENV{SVC_IP} ) {
  $svc = $ENV{SVC_IP};
}
else {
  message("SVC/Storwize V7000 host name or IP address is required.");
  exit(1);
}

# XormonNG uses different libs
if ($xormonNG) {

  #require FindBin;
  use FindBin;
  use lib "$FindBin::Bin/";    # use lib in this folder
  use lib "../../../perl-modules";
  require Xormon;
  require XML::Simple;
  require XormonLogger;

  if ( exists $ENV{SVC_HOSTCFG_ID} ) {
    $logger = XormonLogger->new( 'swiz', $ENV{SVC_HOSTCFG_ID}, $storage );
    #$logger->info("############################ svcperf.pl: logger info test");
    #$logger->error("############################ svcperf.pl: logger error test");
    #$logger->info(Dumper $logger);  # example for Data::Dumper
  }
  else {
    error("SVC_HOSTCFG_ID is required.");
    exit(1);
  }
}
else {
  #use Xorux_lib;
  unless ( exists $ENV{BINDIR} ) { error( "BINDIR is not defined! $!" . __FILE__ . ":" . __LINE__ ) && exit 1; }
  require Xorux_lib;
  require "$ENV{BINDIR}/xml.pl";    # it replaces above line and fixes an issue on Perl 5.10.1 on AIX 7100-00-06-1216
}

# Modules
use strict;

use SVC 2.5;
use FlashSystem 2.2.1;

use Storable qw(retrieve nstore);
# Bug: Max. recursion depth with nested structures exceeded
$Storable::recursion_limit=-1;
$Storable::recursion_limit_hash=-1;

# Constant
use constant SVCPRF101W => 101;
use constant SVCPRF102W => 102;
use constant SVCPRF103W => 103;
use constant SVCPRF104W => 104;
use constant SVCPRF105W => 105;
use constant SVCPRF106W => 106;
use constant SVCPRF107W => 107;
use constant SVCPRF108W => 108;
use constant SVCPRF109W => 109;
use constant SVCPRF110E => 110;
use constant SVCPRF111E => 111;
use constant SVCPRF112E => 112;
use constant SVCPRF113E => 113;
use constant SVCPRF114E => 114;
use constant SVCPRF115E => 115;
use constant SVCPRF116E => 116;
use constant SVCPRF117E => 117;
use constant SVCPRF118E => 118;
use constant SVCPRF119E => 119;
use constant SVCPRF120E => 120;
use constant SVCPRF121E => 121;

# Options and their default value
my $user            = "admin";    # SVC/Storwize V7000 user name
my $key             = "";         # SSH key filename
my $interval        = 1;          # interval time for data collection
my $dir             = "..";       # Data directory
my $ssh_timeout     = 900;        # SSH Command timeout - 15 min
my $net_openssh     = 1;          # Use Net::OpenSSH Perl Modul
my $password        = "";
my $password_enable = "";

my $debug      = 0;               # Debug mode 0:off, 1:on
my $debug_full = 0;               # Debug mode 0:off, 1:on
my $codevrmn = 0;
my $multiproc_threshold = 40000;  # Multi Precess Threshhold: Calculate performance data on single process or multiple processes.
                                  #                           It is the number of objects for calculation, determined as a multiple of the number of nodes and volumes.
my $nofcsnapshot = 1;
my $iostat_copy = 1;              # Copy only used data from IOSTAT files
my $max_num_stats = 4;            # Maximum number of statistic loads
my $iostat_file_missing_max = 1;  # Max wait for IOSTAT file
my $timeout;                      #

if ( defined $ENV{SVC_USER} )            { $user            = $ENV{SVC_USER} }
if ( defined $ENV{SVC_KEY} )             { $key             = $ENV{SVC_KEY} }
if ( defined $ENV{SVC_INTERVAL} )        { $interval        = $ENV{SVC_INTERVAL} }
if ( defined $ENV{SVC_DIR} )             { $dir             = $ENV{SVC_DIR} }
if ( defined $ENV{DEBUG} )               { $debug           = $ENV{DEBUG} }
if ( defined $ENV{SVC_PASSWORD_ENABLE} ) { $password_enable = $ENV{SVC_PASSWORD_ENABLE} }
if ( defined $ENV{SVC_PASSWORD} )        { $password        = $ENV{SVC_PASSWORD} }

if ( defined $ENV{SVC_DEBUG_FULL} ) {
  if    ( $ENV{SVC_DEBUG_FULL} =~ /^\s*(\d{1})\s*$/ ) { $debug      = $1; $debug_full = $1; }
  elsif ( $ENV{SVC_DEBUG_FULL} eq $storage )          { $debug      = 1; $debug_full = 1; }
  else                                                { $debug_full = 0; }
}
if ( defined $ENV{SVC_MPROC_THRESHOLD} )        { $multiproc_threshold        = $ENV{SVC_MPROC_THRESHOLD} }
if ( defined $ENV{SVC_NO_FCSNAPSHOT} ) {
    if ( $ENV{SVC_NO_FCSNAPSHOT} =~ /^\s*(\d{1})\s*$/ ) { $nofcsnapshot = $1; }
    elsif ( $ENV{SVC_NO_FCSNAPSHOT} eq $storage ) { $nofcsnapshot = 1; }
    else { $nofcsnapshot = 1; }
}
if ( defined $ENV{SVC_IOSTAT_COPY} )        { $iostat_copy        = $ENV{SVC_IOSTAT_COPY}; }
if ( defined $ENV{SVC_MAX_STATS} )          { $max_num_stats      = $ENV{SVC_MAX_STATS}; }
$max_num_stats--;
if ( defined $ENV{SVC_MAX_MISS} )           { $iostat_file_missing_max = $ENV{SVC_MAX_MISS}; }
#
#
if ( defined $ENV{NET_OPENSSH} ) { $net_openssh = $ENV{NET_OPENSSH} }

my $sshPort = ( exists $ENV{SVC_PORT} ) ? $ENV{SVC_PORT} : 22;

#
if ($net_openssh) {

  # use require here to do not affect all storage whe it does not exist and "use" is on the top
  require Xorux::Net::OpenSSH;
  if ( $Xorux::Net::OpenSSH::VERSION < 0.78 ) {
    &error( "Current version of Xorux::Net::OpenSSH is " . $Xorux::Net::OpenSSH::VERSION . ". Use version 0.78 and higher." );
  }
  Xorux::Net::OpenSSH->import();
}

# Global variables with their value
my $net_ssh;
my $cmd_ssh;
my $cmd_scp;
my $cmd_ls   = "/bin/ls";
my $cmd_mv   = "/bin/mv";
my $cmd_rm   = "/bin/rm";
my $cmd_grep = "/bin/grep";
my $cmd_ps   = "/bin/ps";
my $cmd_uname = "/usr/bin/uname";

$cmd_ssh = ( exists $ENV{SSH} ) ? $ENV{SSH} : "ssh";

my $iosdir = "$dir/iostats/";    # Directory for iostats files
my $tmpdir = "$dir/";            # Directory for temporary files

# Global variables
my $terminate_pgm;
my $iostatsdumps_name;           # SVC, Storwize V7000 dependent
my ( $node, $front_panel_id);    # Current scan data
my ( @Nn_last, @Nm_last, @Nv_last, @Nd_last );       # Last scan data

my ( $command, $ret );
my $cfg_ref;
my $mdiskgrp_cap;
my %node_front_panel;
my $run_stats = {};

# Storage Hardware Types
my %storage_info = ( "is_svc" => 0, "is_storwize" => 0, "is_fs840" => 0, "is_fs9100" => 0, "is_v9000" => 0 );

# SVC Hardware Types
my %svc_g1 = ( "CG8" => 1, "CF8" => 1, "8A4" => 1, "8G4" => 1, "8F4" => 1, "8F2" => 1, "4F2" => 1 );
my %svc_g2 = ( "DH8" => 1, "SV1" => 1, "SV2" => 1, "SV3" => 1 );

if ( defined $password && $password ne "" ) {
  unless ($xormonNG) {
    $password = Xorux_lib::unobscure_password($password);
  }
}

# Main process

# Display options
print( "
svcperf.pl: Starts with the following options ...
\tRevision:                                $revision
\tSVC/Storwize V7000 cluster name alias:   $storage
\tSVC/Storwize V7000 cluster host name:    $svc
\tInterval:                                $interval
\tDirectory for iostats files:             $iosdir
\tDirectory for temporary files:           $tmpdir
\tDebug:                                   $debug
" );

# Open remote session to the storage (Net::OpenSSH) or setup SSH/SCP commands
if ($net_openssh) {
  &message( "Open SSH session - host: " . $svc . ", user: " . $user . " key: " . $key . " port: " . $sshPort );
  $net_ssh = SVC::openssh_new( $svc, $sshPort, $user, $key, $ssh_timeout, $password, $password_enable );
  if ( not defined $net_ssh ) {
    &error( "Unable to connect to remote machine " . $svc, 2 );
    exit 2;
  }
}
else {
  &message( "Setup SSH command - host: " . $svc . ", user: " . $user . " key: " . $key . " port: " . $sshPort );
  $cmd_ssh = SVC::cmdssh_setup( $svc, $sshPort, $user, $key, $cmd_ssh );
  $cmd_scp = SVC::cmdscp_setup( $svc, $sshPort, $user, $key, $cmd_scp );
}

# Examine system name
my $svc_name;
my $lssystem = &LsSystem();

if ( not defined $lssystem->{'name'} ) {
  message("Cannot connect storage.");
  exit 1;
}
$svc_name = $lssystem->{'name'};
if ( "x$svc_name" eq "x" ) {
  message("Cannot get system name.");
  exit 1;
}
if ($debug) { message("System name    : $svc_name"); }

&SetStorageInfo($lssystem);

# Set filenames
my $logfile       = $tmpdir . "../../logs/" . $storage . ".svcperf.log";    # log file
my $tmp_perf_file = $tmpdir . $storage . "_svcperf.data";                   #
my $out_perf_file;
my $tmp_conf_file;
my $tmp_conf_full_file = ${storage} . "_svcconf.datafull";
my $tmp_run_stats_file = $tmpdir . $storage . "_run_stats";                   #

# Create log file
my $time = localtime();
$time = localtime();
message( "Started at " . $time );

# Read etc/.magic file
unless ($xormonNG) { &Read_magic(); }

# Handling signals
$SIG{'INT'}  = \&Sig_Handler;
$SIG{'TERM'} = \&Sig_Handler;

# Change STOUT buffer attribute
$| = 1;    # disable STDOUT buffer

if ( not $storage_info{'is_fs840'} ) {

  # Examine H/W type and Set iostats dumps file name (NOTE: change to script - same command to clear)
  my $cmd = "svcinfo lsnode -nohdr -delim :";
  debug_message( "Remote Command: " . $cmd );
  my $line_LSNODE;
  if ($net_openssh) {
    $line_LSNODE = SVC::openssh_runcmd( $net_ssh, $cmd, $ssh_timeout );
  }
  else {
    $line_LSNODE = SVC::cmdssh_runcmd( $cmd_ssh, $cmd, $ssh_timeout );
  }
  if ( not defined $line_LSNODE ) {
    &error( "Remote Command: " . $cmd . " failed", 1 );
    exit(1);
  }

  # if($debug_full) {print("The svcinfo lsnode command output: $line_LSNODE");}
  my @field_LSNODE = split( ':', $line_LSNODE );
  if ( length( $field_LSNODE[2] ) == 0 && length( $field_LSNODE[15] ) != 0 ) {

    # Storwize V7000 = UPS_serial_number is blank AND enclosure_serial_number is not blank
    $iostatsdumps_name = "dump_name";    # Storwize V7000 iostats dumps file name
    message("H/W type, iostats dumps file name (Storwize V7000): $iostatsdumps_name.");
  }
  elsif ( length( $field_LSNODE[8] ) == 0 && length( $field_LSNODE[15] ) != 0 ) {

    # Storwize V7000 = UPS_unique_id is blank AND enclosure_serial_number is not blank
    $iostatsdumps_name = "dump_name";    # Storwize V7000 iostats dumps file name
    message("H/W type, iostats dumps file name (Storwize V7000): $iostatsdumps_name.");
  }
  elsif ( $svc_g1{ $field_LSNODE[9] } ) {
    $iostatsdumps_name = "front_panel_id";    # SVC - Gen1 - with UPS - iostats dumps file name
    message("H/W type, iostats dumps file name (SVC): $iostatsdumps_name.");
  }
  elsif ( $svc_g2{ $field_LSNODE[9] } ) {
    $iostatsdumps_name = "front_panel_id";    # SVC - Gen2 - with battery - iostats dumps file name
    message("H/W type, iostats dumps file name (SVC): $iostatsdumps_name.");
  }

  # Start SVC/Storwize V7000 iostats collection
  # IBM FlashSystem 840 not supported command startstats - default 15m
  if ($debug) { message( "Statistics collection: " . $lssystem->{'statistics_status'} . " - Interval: " . $lssystem->{'statistics_frequency'} ); }
  if ( $lssystem->{'statistics_frequency'} != $interval ) {
    my $cmd = "svctask startstats -interval " . $interval;
    debug_message( "Remote Command: " . $cmd );
    my $out;
    if ($net_openssh) {
      $out = SVC::openssh_runcmd( $net_ssh, $cmd, $ssh_timeout );
    }
    else {
      $out = SVC::cmdssh_runcmd( $cmd_ssh, $cmd, $ssh_timeout );
    }
    if ( not defined $out ) {
      &error( "Remote Command: " . $cmd . " failed" );
    }
    message("Start statistics collection: interval $interval");
  }

  # Initialize Last uploaded data
  $run_stats->{time_last} = "190101_000000";    # (\d{6}_\d{6}) # SVC svqueryclock
  debug_message("IOSTATS dir list:");
  my @stats_list = (`$cmd_ls $iosdir | $cmd_grep _stats_`);
  while (1) {
    message( "Find loop - IOSTAT files - Last time: " . $run_stats->{time_last} );
    my $time_last_save = $run_stats->{time_last};
    if ( scalar(@stats_list) == 0 ) { last; }
    my $stats_onetime = &OneTimeStatsList( \@stats_list );
    if ( scalar( @{$stats_onetime} ) == 0 ) {
      last;
    }
  }

  $cmd = "svcinfo lsnode -nohdr -delim :";
  debug_message( "Remote Command: " . $cmd );
  my $fh;
  if ($net_openssh) {
    $fh = SVC::openssh_pipeout( $net_ssh, [$cmd], $ssh_timeout );
  }
  else {
    $fh = SVC::cmdssh_pipeout( $cmd_ssh, [$cmd], $ssh_timeout );
  }
  if ( not defined $fh ) {
    &error( "Remote Command: " . $cmd . " failed.", 1 );
    return (1);
  }
  while ( my $line_LSNODE = <$fh> ) {

    #if($debug_full) {message("The svcinfo lsnode command output: $line_LSNODE");}
    my @field_LSNODE = split( ':', $line_LSNODE );

    # Check none configuration nodes
    if ( $field_LSNODE[4] eq "online" or $field_LSNODE[4] eq "online_spare" ) {
      $node = $field_LSNODE[0];
      my $front_panel_id = &ID_front_panel($node);
      debug_message( "node: " . $node . " ID: " . $front_panel_id );
      if ( not defined $front_panel_id ) { next; }
      foreach my $stats_filename (@stats_list) {
        chomp($stats_filename);
        if ( $stats_filename =~ /^Nn_stats_([\w]+[-\d]*)_(\d+_\d+)$/ ) {
          if ( $1 eq $front_panel_id and $2 eq $run_stats->{time_last} ) {
            $Nn_last[$node] = $stats_filename;
            debug_message( "node: " . $node . " ID: " . $front_panel_id . " time: " . $run_stats->{time_last} . " iostat name: " . $stats_filename );
          }
        }
        elsif ( $stats_filename =~ /^Nm_stats_([\w]+[-\d]*)_(\d+_\d+)$/ ) {
          if ( $1 eq $front_panel_id and $2 eq $run_stats->{time_last} ) {
            $Nm_last[$node] = $stats_filename;
            debug_message( "node: " . $node . " ID: " . $front_panel_id . " time: " . $run_stats->{time_last} . " iostat name: " . $stats_filename );
          }
        }
        elsif ( $stats_filename =~ /^Nv_stats_([\w]+[-\d]*)_(\d+_\d+)$/ ) {
          if ( $1 eq $front_panel_id and $2 eq $run_stats->{time_last} ) {
            $Nv_last[$node] = $stats_filename;
            debug_message( "node: " . $node . " ID: " . $front_panel_id . " time: " . $run_stats->{time_last} . " iostat name: " . $stats_filename );
          }
        }
        elsif ( $stats_filename =~ /^Nd_stats_([\w]+[-\d]*)_(\d+_\d+)$/ ) {
          if ( $1 eq $front_panel_id and $2 eq $run_stats->{time_last} ) {
            $Nd_last[$node] = $stats_filename;
            debug_message( "node: " . $node . " ID: " . $front_panel_id . " time: " . $run_stats->{time_last} . " iostat name: " . $stats_filename );
          }
        }
      }
    }
  }
  close($fh);
  message( "NnSTAT: " . StatLastList( \@Nn_last ) );
}

  # Disconnect SSH Session
  if ($net_openssh) {
    message("Close SSH session");
    my $out = SVC::openssh_disconnect( $net_ssh, $ssh_timeout );
    if ( not defined $out ) {
      &error("Unable to disconnect from remote machine");
    }
  }

# main loop
$terminate_pgm             = 0;
$run_stats->{iostat_file_missing_count} = 0;
$run_stats->{main_loop_interval_time} = 0;
$run_stats->{iostats_copy_time} = 0;
$run_stats->{iostats_copy_num} = 0;
$run_stats->{active_nodes} = 0;


while (1) {
  message( "MAIN LOOP START - Revision: " . $revision . " Storage: " . $storage . " Interval: " . $interval );
  $run_stats->{main_loop_start_time} = time();
  &Retrieve_last_conf_data();
  # Get Firmware Code Level
  $codevrmn = &GetCodeLevelNum;

  # Open remote session to the storage (Net::OpenSSH) or setup SSH/SCP commands
  if ($net_openssh) {
    &message( "Open SSH session - host: " . $svc . ", user: " . $user . " key: " . $key . " port: " . $sshPort );
    $net_ssh = SVC::openssh_new( $svc, $sshPort, $user, $key, $ssh_timeout, $password, $password_enable );
    if ( not defined $net_ssh ) {
      &error( "Unable to connect to remote machine " . $svc, 2 );
      exit 2;
    }
  }
  else {
    &message( "Setup SSH command - host: " . $svc . ", user: " . $user . " key: " . $key . " port: " . $sshPort );
    $cmd_ssh = SVC::cmdssh_setup( $svc, $sshPort, $user, $key, $cmd_ssh );
    $cmd_scp = SVC::cmdscp_setup( $svc, $sshPort, $user, $key, $cmd_scp );
  }

  if ( $storage_info{'is_fs840'} ) {
    # Flash System 840/900
    &mainloopsrv_fs840();
  }
  else {
    # SVC/Storwize/V9000/FS9100
    my @active_nodes;
    my $config_node;
    my %cmd_lsdump;

    message("Start process SVC/FlashSystem/Storwize/V9000/FS9100 statistic");
    message("Code Level: [".$codevrmn."] - ".$cfg_ref->{'svc_system'}->{'code_level'} );

    my @LSNODE = keys( %{ $cfg_ref->{svc_node} } );

    # Scan all nodes and prepare storage commands                              ...get performance data
    foreach my $rec (@LSNODE) {
      if ( $cfg_ref->{svc_node}->{$rec}->{status} eq "online" or $cfg_ref->{svc_node}->{$rec}->{status} eq "online_spare" ) {    # Check none configuration nodes
        if ( $cfg_ref->{svc_node}->{$rec}->{config_node} =~ "no" ) {
          $node = $cfg_ref->{svc_node}->{$rec}->{id};
          my $front_panel_id = &ID_front_panel($node);
          message( "Non-configuration node: " . $node . " ID: " . $front_panel_id );
          if ( not defined $front_panel_id ) { next; }
          if ( $codevrmn >= 7080100 ) {
            $cmd_lsdump{$node} .= "svcinfo lsdumps -prefix /dumps/iostats -nohdr -delim : " . $node . ";";
          }
          else {
            $cmd_lsdump{$node} .= "svcinfo lsiostatsdumps -nohdr -delim : " . $node . ";";
          }
          push( @active_nodes, $front_panel_id );
        }
        else {    # Check configuration node
          $node = $cfg_ref->{svc_node}->{$rec}->{id};
          my $front_panel_id = &ID_front_panel($node);
          message( "Configuration node: " . $node . " ID: " . $front_panel_id );
          if ( not defined $front_panel_id ) { next; }
          $config_node = $node;
          if ( $codevrmn >= 7080100 ) {
            $cmd_lsdump{$node} .= "svcinfo lsdumps -prefix /dumps/iostats -nohdr -delim : " . $node . ";";
          }
          else {
            $cmd_lsdump{$node} .= "svcinfo lsiostatsdumps -nohdr -delim : " . $node . ";";
          }
          push( @active_nodes, $front_panel_id );
        }
      }
    }
    # Get list all iostats files
    my $stats_files = &List_iostats_create( \%cmd_lsdump, \%node_front_panel );
    if ($debug_full) {
      foreach my $n ( keys( %{$stats_files} ) ) {
        debug_message( "Full list of IOSTATS files - node: " . $n . " - " . scalar( @{$stats_files->{$n}} ) );
      }
    }
    # Get list iostat times
    my $num_iostats_types = Get_iostats_typenum( $stats_files, \%node_front_panel );
    if ( not defined $num_iostats_types ) {
      error( "Number of IOSTATS file types is undefined." );
      next;
    }
    else {
      message( "Number of IOSTATS file types: " . $num_iostats_types );
    }

    my $stats_times = &Get_iostats_times( $stats_files, \%node_front_panel, $num_iostats_types );
    if ( not scalar( @{$stats_times} ) ) {
      error( "Full list of IOSTATS times is empty" );
      next;
    }
    message( "Full list of IOSTATS times: " . scalar( @{$stats_times} ) . " Time: " . $stats_times->[3] . "," . $stats_times->[2] . "," . $stats_times->[1] . "," . $stats_times->[0] );
    # Limit iostat files to upload
    $stats_files = List_iostats_select( $stats_times->[$max_num_stats], \%node_front_panel, $stats_files );
    foreach my $n ( keys( %{$stats_files} ) ) {
      message( "Abbreviated list of IOSTATS files - node: " . $n . " - " . scalar( @{$stats_files->{$n}} ) );
    }
    # Reset time of last processed interval if it is older
    my $nstats = $max_num_stats + 1;
    if ( $run_stats->{time_last} le $stats_times->[$nstats] ) {
      message( "Reset time of last processed interval from: " . $run_stats->{time_last} . " to: " . $stats_times->[$nstats] );
      $run_stats->{time_last} = $stats_times->[$nstats];
    }
    # Upload iostat files
    $run_stats->{iostats_copy_start_time} = time();
    $run_stats->{iostats_copy_num} = List_iostats_upload( $config_node, \%node_front_panel, $stats_files );
    $run_stats->{iostats_copy_end_time} = time();
    $run_stats->{iostats_copy_time} = $run_stats->{iostats_copy_end_time} - $run_stats->{iostats_copy_start_time};
    # Check uploaded files
    message("Check uploaded iostat files.");
    my @stats_list = (`$cmd_ls $iosdir | $cmd_grep _stats_`);
    foreach my $rec (@LSNODE) {

      # Check none configuration nodes
      if ( $cfg_ref->{svc_node}->{$rec}->{status} eq "online" or $cfg_ref->{svc_node}->{$rec}->{status} eq "online_spare" ) {
        $node = $cfg_ref->{svc_node}->{$rec}->{id};
        my $front_panel_id = &ID_front_panel($node);
        if ( not defined $front_panel_id ) { next; }
        message( "node: " . $node . " ID: " . $front_panel_id );
        foreach my $stats_filename (@stats_list) {
          chomp($stats_filename);
          if ( $stats_filename =~ /^Nn_stats_([\w]+[-\d]*)_(\d+_\d+)$/ ) {
            if ( $1 eq $front_panel_id and $stats_filename gt $Nn_last[$node] ) {
              $Nn_last[$node] = $stats_filename;
              message( "node: " . $node . " ID: " . $front_panel_id . " time: " . $run_stats->{time_last} . " iostat name: " . $stats_filename );
            }
          }
          elsif ( $stats_filename =~ /^Nm_stats_([\w]+[-\d]*)_(\d+_\d+)$/ ) {
            if ( $1 eq $front_panel_id and $stats_filename gt $Nm_last[$node] ) {
              $Nm_last[$node] = $stats_filename;
              message( "node: " . $node . " ID: " . $front_panel_id . " time: " . $run_stats->{time_last} . " iostat name: " . $stats_filename );
            }
          }
          elsif ( $stats_filename =~ /^Nv_stats_([\w]+[-\d]*)_(\d+_\d+)$/ ) {
            if ( $1 eq $front_panel_id and $stats_filename gt $Nv_last[$node] ) {
              $Nv_last[$node] = $stats_filename;
              message( "node: " . $node . " ID: " . $front_panel_id . " time: " . $run_stats->{time_last} . " iostat name: " . $stats_filename );
            }
          }
          elsif ( $stats_filename =~ /^Nd_stats_([\w]+[-\d]*)_(\d+_\d+)$/ ) {
            if ( $1 eq $front_panel_id and $stats_filename gt $Nd_last[$node] ) {
              $Nd_last[$node] = $stats_filename;
              message( "node: " . $node . " ID: " . $front_panel_id . " time: " . $run_stats->{time_last} . " iostat name: " . $stats_filename );
            }
          }
        }
      }
    }
    message( "NnSTAT: " . StatLastList( \@Nn_last ));

    # Scan uploaded data and compute
    message( "IOSTAT files loop start - Last time: " . $run_stats->{time_last} . "  Nodes: " . scalar(@active_nodes) );
    if ($debug_full) { &log_process_state( 0 ); }
    $run_stats->{main_loop_start_time} = time();
    $run_stats->{active_nodes} = scalar(@active_nodes);
    #
    my $proc = fork;
    if ( not defined $proc ) { error( "Fork failed: $!", 101 ); exit 101; }
    if ($proc) {
      # IOSTAT files loop parent process
      # parent waits until all child processes have finished
      &message("[$$] IOSTAT files loop parent process");
      if ( not defined($timeout) or $timeout eq '' ) {
        $timeout = 900;    # previous default 360 was not enough, changed in 2.30 to 600
      }
      else {
        $timeout = $timeout + 600;    # same as above, originally there was 60
      }
      eval {
        local $SIG{ALRM} = sub { &error( "[$$] IOSTAT Child process died in SIG ALRM", 201 ); kill( 'TERM', "-" . $$ ); exit 201; };
        debug_message( sprintf( "[%s] IOSTAT Parent process: Set alarm with timeout: %d", $$, $timeout ) );
        alarm( $timeout );
        # Waiting for childs ends.
        debug_message( "[$$] IOSTAT Parent process: Waiting to all child processes done." );
        my $res = waitpid( $proc, 0 );
        if ($res == -1) {
          my $rc = $? >> 8;
          &error( sprintf( "[%s] IOSTAT Parent process: Some error occurred - return code: %s", $rc )  );
          exit( $rc );
        }
        if ($res) {
          my $rc = $? >> 8;
          message( sprintf( "[%s,%s] IOSTAT child process ended with retun code: %s", $$, $res, $rc ) );
          if ( $rc != 0 ) {
            &error( sprintf( "[%s,%s] IOSTAT child process ended with retun code: %s", $$, $res, $rc ) );
            exit( $rc );
          }
        }
        Retrieve_run_stats( $tmp_run_stats_file, $run_stats, $$, $res );
        alarm(0);
      };
      if ( $@ =~ /die in SIGALRM/ ) {
        my $index    = -1;
        $index++;
        error( "Process: $index timed out after: $timeout seconds " . __FILE__ . ":" . __LINE__ );
        kill -15, $proc;
        waitpid( $proc, 0 );
      }
      &message("[$$] All IOSTAT child processes done!");
    }
    else {
      message( sprintf( "[%s,%s] Start IOSTAT child process", getppid(), $$ ) );
      &iostat_childsrv( $run_stats );
      message( sprintf( "[%s,%s] End IOSTAT child process", getppid(), $$ ) );
      exit(0);
    }
    message( "IOSTAT files loop end." );
    if ($debug_full) { &log_process_state( 1 ); }
  }

  # Disconnect SSH Session
  if ($net_openssh) {
    message("Close SSH session");
    my $out = SVC::openssh_disconnect( $net_ssh, $ssh_timeout );
    if ( not defined $out ) {
      &error("Unable to disconnect from remote machine");
    }
  }
  message( "MAIN LOOP END." );
}
continue {
  my $max;
  if ( $storage_info{'is_fs840'} ) {
    $max = 160;    # Wait about 480 seconds
  }
  else {
    $run_stats->{main_loop_end_time}      = time();
    $run_stats->{main_loop_interval_time} = $run_stats->{main_loop_end_time} - $run_stats->{main_loop_start_time};
    message( sprintf( "Run perf statistic        - Nodes: %6d Last proc. time:   %6d sec. - IOstats copy - num.files: %6d time: %6d sec.", $run_stats->{active_nodes}, $run_stats->{main_loop_interval_time}, $run_stats->{iostats_copy_num}, $run_stats->{iostats_copy_time} ) );
    if ( $run_stats->{main_loop_interval_time} >= ( $interval * 60 ) ) {
      $max = 0;    # No wait
    }
    else {
      $max = ( ( $interval * 60 ) - $run_stats->{main_loop_interval_time} ) / 3;    # Wait about 150 seconds
    }
  }

  ## Wait
  my $maxsec = 3 * $max;
  message( "Main loop done. Wait about " . $maxsec . " sec." );
  for ( my $i = 0; $i < $max; $i++ ) {

    # Terminate program?
    if ($terminate_pgm) {
      if ($debug) { message("Exitting"); }
      exit(3);
    }
    sleep(3);
  }

  ## Continue
  # Read etc/.magic file
  unless ($xormonNG) { &Read_magic(); }
}

exit 0;


sub mainloopsrv_fs840 {
  # Flash System 840/900
  my $timeout;
  my $prev_data_ref = {};

  # Flash System 840/900
  message("Start process FlashSystem 840/900 statistic");
  message("Code Level: [".$codevrmn."] - ".$cfg_ref->{'svc_system'}->{'code_level'} );
  &Retrieve_prev_perf_data( $prev_data_ref );
  my $timestamp = &FlashSystem::Last_timestamps( $prev_data_ref, $iosdir . "current_short/timestamp", $cfg_ref, $debug_full );
  message( "Last Timestamp: " . &FlashSystem::Print_timestamps($timestamp) );
  if ($net_openssh) {
    $out_perf_file = $tmpdir . $storage . "_svcflashperf_";
    &message( "Performance Output Filename prefix: " . $out_perf_file . "." );
    &FlashSystem::Upload_iostats_files_openssh( $debug_full, $net_ssh, $ssh_timeout, $iosdir, $cfg_ref );
  }
  else {
    $out_perf_file = $tmpdir . $storage . "_svcflashperf_";
    &message( "Performance Output Filename prefix: " . $out_perf_file . "." );
    &FlashSystem::Upload_iostats_files_cmdssh( $debug_full, $cmd_scp, $ssh_timeout, $iosdir, $cfg_ref );
  }
  &FlashSystem::Process_iostats_files( $debug_full, $timestamp, $iosdir, $out_perf_file, $cfg_ref );
  &Store_prev_perf_data( $prev_data_ref );
  message("End process FlashSystem 840/900 statistic");
  #
  if ( $debug_full ) { &log_process_state( 110 ); }

}

sub iostat_childsrv {
  my $run_stats = shift;
  # SVC/Storwize/V9000/FS9100
  my $ppid = getppid();
  my $timeout;

  if ( not defined $timeout or $timeout eq '' ) {
    $timeout = 660;
  }
  else {
    $timeout = $timeout + 60;
  }
  # set alarm to make sure it does not hang
  eval {
    local $SIG{ALRM} = sub { &error( sprintf( "[%s,%s] IOSTAT Child process: %s - died in SIG ALRM", $ppid, $$, "childsrv_svc" ), 202 ); kill( 'TERM', "-" . $$ ); exit 202; };
    debug_message( sprintf( "[%s,%s] IOSTAT Child process: %s - %s", $ppid, $$, "iostat_childsrv", "Set alarm with timeout: " . $timeout ) );
    alarm($timeout);

    my $active_nodes = &GetActiveNodes;

    while (1) {
      message( sprintf( "[%s,%s] IOSTAT Child process: %s - %s", $ppid, $$, "iostat_childsrv", "IOstat files loop start." ) );
      my $prev_data_ref = {};
      my $last_data_ref = {};

      if ($debug_full) { &log_process_state( 10 ); }

      debug_message( sprintf( "[%s,%s] IOSTAT Child process: %s - %s", $ppid, $$, "iostat_childsrv", "Start IOSTAT files loop - Last time: " . $run_stats->{time_last} . "  Nodes: " . scalar(@{$active_nodes}) ) );
      # Scan uploaded data and compute
      $run_stats->{active_nodes} = scalar(@{$active_nodes});
      my $time_last_save = $run_stats->{time_last};
      my @stats_list     = (`$cmd_ls $iosdir | $cmd_grep _stats_`);
      if ( scalar(@stats_list) == 0 ) {
        Store_run_stats( $tmp_run_stats_file, $run_stats, $ppid, $$ );
        last;
      }
      my $stats_onetime = &OneTimeStatsList( \@stats_list );
      if ( scalar( @{$stats_onetime} ) == 0 ) {
        Store_run_stats( $tmp_run_stats_file, $run_stats, $ppid, $$ );
        last;
      }
      if ( &Check_iostats_files( $active_nodes, $stats_onetime ) ) {

        # All expected IO stats files
        message( sprintf( "[%s,%s] IOSTAT Child process: %s - %s", $ppid, $$, "iostat_childsrv", "Start process IOSTAT files - Time: " . $run_stats->{time_last} . "  Nodes: " . scalar(@{$active_nodes}) ) );

        debug_message( sprintf( "[%s,%s] IOSTAT Child process: %s - %s", $ppid, $$, "iostat_childsrv", "IOSTAT files:\n" . join( "\n", @{$stats_onetime} ) . "\n" ) );
        $run_stats->{iostat_file_missing_count} = 0;
        &Process_iostats_files( $last_data_ref, $stats_onetime );                         # Instert data in to last data
        if ($debug_full) { &log_process_state( 11 ); }
        if ( &Validate_iostat_data( $last_data_ref ) == 1 )                   { next; }
        if ( &Retrieve_previous_data( $prev_data_ref, $last_data_ref ) == 1 ) { next; }   # Instert data in to prev data
        if ($debug_full) { &log_process_state( 12 ); }
        if ( &Validate_iostat_data( $prev_data_ref ) == 1 )                   { next; }
        if ( &Process_iostat_data( $prev_data_ref, $last_data_ref ) == 1 )    { next; }   # Process data
        if ($debug_full) { &log_process_state( 17 ); }
      }
      else {
        # Some IO stats file missing, waiting ...
        $run_stats->{iostat_file_missing_count}++;
        if ( $run_stats->{iostat_file_missing_count} <= $iostat_file_missing_max ) {
          message( "Some IOSTAT file missing in " . $run_stats->{time_last} . " interval. Waiting (" . $run_stats->{iostat_file_missing_count} . ")." );
          debug_message( "IOSTAT files:\n" . join( "\n", @{$stats_onetime} ) . "\n" );
          $run_stats->{time_last} = $time_last_save;
          Store_run_stats( $tmp_run_stats_file, $run_stats, $ppid, $$ );
          last;
        }
        else {
          message( "Some IOSTAT file missing in " . $run_stats->{time_last} . " interval. The maximum wait time has been exceeded." );
          debug_message( "IOSTAT files:\n" . join( "\n", @{$stats_onetime} ) . "\n" );
        }
      }
      debug_message( sprintf( "[%s,%s] IOSTAT Child process: %s - %s", $ppid, $$, "iostat_childsrv", "End process IOSTAT files" ) );
      if ($debug_full) { &log_process_state( 20 ); }
      #
      # end of alarm
      debug_message( sprintf( "[%s,%s] IOSTAT Child process: %s - Disable alarm", $ppid, $$, "iostat_childsrv" ) );
      alarm(0);
    }
    continue {
      # Clear Data
      #&ClearData( $prev_data_ref, $last_data_ref );
      # Clear Accumulated Data
      &SVC::ClearAccumData();
      message("IOSTAT files loop done");
      # Terminate program?
      if ($terminate_pgm) {
        debug_message("Exitting");
        exit(3);
      }
    }
  };
  exit 0;    # End the child process.
}



sub message {
  my $msg = shift;
  if ($xormonNG) {
    #print( $storage. " - INFO    - svcperf.pl: " . $msg . "\n" );
    $logger->info( " - INFO    - svcperf.pl:   " . $msg );
  }
  else {
    my $tm  = localtime();
    print( $tm. " - INFO    - svcperf.pl:   " . $msg . "\n" );
  }
}

sub debug_message {
  my $msg = shift;
  if ( $debug_full ) {
    if ($xormonNG) {
      $logger->info( " - DEBUG   - svcperf.pl:   " . $msg );
    }
    else {
      my $tm  = localtime();
      print( $tm. " - DEBUG   - svcperf.pl:   " . $msg . "\n" );
    }
  }
}

sub warning {
  my ( $msg, $rc ) = @_;
  if ($xormonNG) {
    #print STDERR ( $storage . " - WARNING - svcperf.pl: " . $msg . "\n" );
    $logger->error( " - WARNING - svcperf.pl:   " . $msg );
  }
  else {
    my $tm = localtime();
    print STDERR ( $tm . " - WARNING - svcperf.pl:   " . $msg . "\n" );
  }
}

sub error {
  my ( $msg, $rc ) = @_;
  if ($xormonNG) {
    if ( defined $rc ) {
      #print STDERR ( $storage . " - ERROR   - svcperf.pl: " . $msg . " - Return code: " . $rc . "\n" );
      $logger->error( " - ERROR   - svcperf.pl:   " . $msg . " - Return code: " . $rc );
    }
    else {
      #print STDERR ( $storage . " - ERROR   - svcperf.pl: " . $msg . "\n" );
      $logger->error( " - ERROR   - svcperf.pl:   " . $msg );
    }
  }
  else {
    my $tm = localtime();
    if ( defined $rc ) {
    print STDERR ( $tm . " - ERROR   - svcperf.pl:   " . $msg . " - Return code: " . $rc . "\n" );
    }
    else {
      print STDERR ( $tm . " - ERROR   - svcperf.pl:   " . $msg . "\n" );
    }
  }
}

# SVC:  Nv_stats_78E34DT_251006_065044    - enclosure_id = 78E34DT; serial_number = 78E34DT
# SWIZ: Nv_stats_7813MD4-1_251006_142442  - enclosure_id = 01-1; site_id = 7813MD4
sub GetActiveNodes {
	my @an;
	foreach my $name (keys(%{$cfg_ref->{'svc_node'}})) {
		if ($cfg_ref->{'svc_node'}->{$name}->{'enclosure_id'} =~ /^\d{2}-(\d{1})$/ && $cfg_ref->{'svc_node'}->{$name}->{'status'} eq "online") {
			# Storwize
			my $dumpname = $cfg_ref->{'svc_node'}->{$name}->{'site_id'} . "-" . $1;
			push(@an,$dumpname);
		  debug_message("Nodename: " . $name . " Status:   " . $cfg_ref->{'svc_node'}->{$name}->{'status'} . " - " . $dumpname );
		}
    elsif ($svc_g2{$cfg_ref->{'svc_node'}->{$name}->{'hardware'}} && $cfg_ref->{'svc_node'}->{$name}->{'status'} eq "online") {
			# SVC - Gen2 - with internall battery
			my $dumpname = $cfg_ref->{'svc_node'}->{$name}->{'serial_number'};
			push(@an,$dumpname);
		  debug_message("Nodename: " . $name . " Status:   " . $cfg_ref->{'svc_node'}->{$name}->{'status'} . " - " . $dumpname );
		}
    elsif ($svc_g1{$cfg_ref->{'svc_node'}->{$name}->{'hardware'}} && $cfg_ref->{'svc_node'}->{$name}->{'status'} eq "online") {
			# SVC - Gen1 - with UPS
			my $dumpname = $cfg_ref->{'svc_node'}->{$name}->{'panel_name'};
			push(@an,$dumpname);
		  debug_message("Nodename: " . $name . " Status:   " . $cfg_ref->{'svc_node'}->{$name}->{'status'} . " - " . $dumpname );
		}
	}
	#
	return(\@an);
}

sub LsSystem {
  my $line;
  my $delim = ":";
  my %cfg;
  my $cmd = "svcinfo lssystem -delim " . $delim;
  debug_message( "Remote Command: " . $cmd );
  my $fh;
  if ($net_openssh) {
    $fh = SVC::openssh_pipeout( $net_ssh, [$cmd], $ssh_timeout );
  }
  else {
    $fh = SVC::cmdssh_pipeout( $cmd_ssh, [$cmd], $ssh_timeout );
  }
  if ( not defined $fh ) {
    &error( "Remote Command: " . $cmd . " failed.", 1 );
    return (undef);
  }
  while ( $line = <$fh> ) {
    chomp($line);
    if ( $line =~ /^(\w+)$delim(.*)$/ ) {    # system
      $cfg{$1} = $2;
    }
  }
  close($fh);
  return ( \%cfg );
}

sub ID_front_panel {
  my $node = shift;
  if ( defined $node_front_panel{$node} ) {
    return ( $node_front_panel{$node} );
  }
  else {
    my $front_panel_id;

    # Create $front_panel_id
    my $cmd = "svcinfo lsnodevpd -delim : " . $node;
    debug_message( "Remote Command: " . $cmd );
    my $fh;
    if ($net_openssh) {
      $fh = SVC::openssh_pipeout( $net_ssh, [$cmd], $ssh_timeout );
    }
    else {
      $fh = SVC::cmdssh_pipeout( $cmd_ssh, [$cmd], $ssh_timeout );
    }
    if ( not defined $fh ) {
      &error( "Remote Command: " . $cmd . " failed.", 1 );
      return undef;
    }
    while ( my $line_LSNODEVPD = <$fh> ) {

      #if($debug_full) {print("The svcinfo lsnodevpd command output: $line_LSNODEVPD");}
      my @field_LSNODEVPD = split( ':', $line_LSNODEVPD );
      if ( $field_LSNODEVPD[0] =~ $iostatsdumps_name ) {

        #if($debug_full) {message("Check: $field_LSNODEVPD[1]");}
        $front_panel_id = $field_LSNODEVPD[1];
        chomp($front_panel_id);
        $node_front_panel{$node} = $front_panel_id;
      }
    }
    close($fh);
    if ( not defined $node_front_panel{$node} ) {
      warning( "Front panel ID/Dump name for node:".$node." is not defined. IOstat dumps name:". $iostatsdumps_name );
      return undef;
    }
    debug_message("Front panel ID/Dump name: $front_panel_id");
    return ( $node_front_panel{$node} );
  }
}

sub List_iostats_create {
  my $cmd_list         = shift;
  my $node_front_panel = shift;

  # create CLI command
  my $cmd;
  if ($net_openssh) {
    $cmd = " ";
  }
  else {
    $cmd = " \"";
  }
  foreach my $node ( keys( %{$cmd_list} ) ) {
    #
    $cmd .= " echo __LSIOSTATSDUMPS__:" . $node . ";";
    $cmd .= $cmd_list->{$node};
  }
  $cmd .= " echo __END__;";
  if ($net_openssh) {
    $cmd .= " ";
  }
  else {
    $cmd .= "\"";
  }

  my %stats_files;
  my $nd;
  my $flag = 0;    # 0 ... End; 1 ... node;
  debug_message( "Remote Command: " . $cmd );
  my $fh;
  if ($net_openssh) {
    $fh = SVC::openssh_pipeout( $net_ssh, [$cmd], $ssh_timeout );
  }
  else {
    $fh = SVC::cmdssh_pipeout( $cmd_ssh, [$cmd], $ssh_timeout );
  }
  if ( not defined $fh ) {
    &error( "Remote Command: " . $cmd . " failed.", 1 );
    return undef;
  }
  while ( my $line = <$fh> ) {
    chomp($line);
    debug_message("lsdumps command output:" . $line);
    if ( $line =~ /^__END__$/ ) { last; }                     # End of commands output
    elsif ( $line =~ /^__LSIOSTATSDUMPS__:([-\.\w]+)$/ ) {    # First entry by node
      $flag = 1;
      $nd   = $1;
      my @a;
      $stats_files{$nd} = \@a;
      next;
    }
    else {
      # create local node's I/O stats file list array (@stats_files)
      my @field_LSIOSTATSDUMPS = split( ':', $line );
      chomp( $field_LSIOSTATSDUMPS[1] );
      if ( index( $field_LSIOSTATSDUMPS[1], $node_front_panel->{$nd} ) > 0 ) {
        unshift( @{ $stats_files{$nd} }, $field_LSIOSTATSDUMPS[1] );
      }
    }
  }
  return ( \%stats_files );
}

sub List_iostats_upload {
  my ( $config_node, $node_front_panel, $stats_files ) = @_;
  my $_cmd_ssh;
  my $upload_files = [];
  my $flg_ssh      = 0;
  my $flg_scp      = 0;

  # Prepare commands
  if ($net_openssh) {
    $_cmd_ssh = " ";
  }
  else {
    $_cmd_ssh = " \"";
  }
  foreach my $node ( keys( %{$node_front_panel} ) ) {

    # Scan all (Node, VDisk, MDisk, Drive) stats files
    while ( defined( my $stats_file = shift( @{ $stats_files->{$node} } ) ) ) {

      # Handle Node stats file
      if ( not defined $Nn_last[$node] ) { $Nn_last[$node] = "" }
      if ( $stats_file =~ m/Nn/ && $stats_file gt $Nn_last[$node] ) {
      # Cannot copy data - cpdumps (fw 8.3.1.2 and later)
      if ( $codevrmn < 8030102 && $node != $config_node ) {    # non-config node
          $flg_ssh++;
          $_cmd_ssh .= "svctask cpdumps -prefix /dumps/iostats/" . $stats_file . " " . $node . "\;";
          $_cmd_ssh .= "sleep 4\;";
        }
        $flg_scp++;
        push( @{$upload_files}, "/dumps/iostats/" . $stats_file );

        #$Nn_last[$node] = $stats_file;
      }

      # Handle VDisk stats file
      if ( not defined $Nv_last[$node] ) { $Nv_last[$node] = "" }
      if ( $stats_file =~ m/Nv/ && $stats_file gt $Nv_last[$node] ) {
        if ( $codevrmn < 8030102 && $node != $config_node ) {    # non-config node
          $flg_ssh++;
          $_cmd_ssh .= "svctask cpdumps -prefix /dumps/iostats/" . $stats_file . " " . $node . "\;";
          $_cmd_ssh .= "sleep 4\;";
        }
        $flg_scp++;
        push( @{$upload_files}, "/dumps/iostats/" . $stats_file );

        #$Nv_last[$node] = $stats_file;
      }

      # Handle MDisk stats file
      if ( not defined $Nm_last[$node] ) { $Nm_last[$node] = "" }
      if ( $stats_file =~ m/Nm/ && $stats_file gt $Nm_last[$node] ) {
        if ( $codevrmn < 8030102 && $node != $config_node ) {    # non-config node
          $flg_ssh++;
          $_cmd_ssh .= "svctask cpdumps -prefix /dumps/iostats/" . $stats_file . " " . $node . "\;";
          $_cmd_ssh .= "sleep 4\;";
        }
        $flg_scp++;
        push( @{$upload_files}, "/dumps/iostats/" . $stats_file );

        #$Nm_last[$node] = $stats_file;
      }

      # Handle Drive stats file
      if ( not defined $Nd_last[$node] ) { $Nd_last[$node] = "" }
      if ( $stats_file =~ m/Nd/ && $stats_file gt $Nd_last[$node] ) {
        if ( $codevrmn < 8030102 && $node != $config_node ) {    # non-config node
          $flg_ssh++;
          $_cmd_ssh .= "svctask cpdumps -prefix /dumps/iostats/" . $stats_file . " " . $node . "\;";
          $_cmd_ssh .= "sleep 4\;";
        }
        $flg_scp++;
        push( @{$upload_files}, "/dumps/iostats/" . $stats_file );

        #$Nd_last[$node] = $stats_file;
      }
    }
  }
  if ($net_openssh) {
    $_cmd_ssh .= " ";
  }
  else {
    $_cmd_ssh .= "\"";
  }

  # Copy all iostats files from non-config node to config node
  if ($flg_ssh) {
    message( "Copy iostat file.      [" . $flg_ssh . "]\nRemote Command: " . $_cmd_ssh );
    my $fh;
    if ($net_openssh) {
      $fh = SVC::openssh_pipeout( $net_ssh, [$_cmd_ssh], $ssh_timeout );
    }
    else {
      $fh = SVC::cmdssh_pipeout( $cmd_ssh, [$_cmd_ssh], $ssh_timeout );
    }
    if ( not defined $fh ) {
      &error( "Remote Command: " . $_cmd_ssh . " failed.", 1 );
      return undef;
    }

    while ( my $line = <$fh> ) {
      if ($debug_full) { chomp($line); debug_message( "cpdumps command output:" . $line ); }
    }
    close($fh);
    sleep(5);
  }

  # Upload iostats files for config node
  if ($flg_scp) {
    message( "Download files.      [" . $flg_scp . "]: " . join( " ", @{$upload_files} ) . ", in to directory " . $iosdir );
    my $out;
    if ($net_openssh) {
      $out = SVC::openssh_getfile( $net_ssh, $upload_files, $iosdir, $ssh_timeout );
    }
    else {
      $out = SVC::cmdssh_getfile( $cmd_scp, $upload_files, $iosdir, $ssh_timeout );
    }
    if ( not defined $out ) {
      &error( "Download files: " . join( " ", @{$upload_files} ) . ", failed", 1 );
      return undef;
    }
  }
  return($flg_scp);
}

sub OneTimeStatsList {
  my $stats_list = shift;
  my ( @tlist, @a );

  # Get timestamp form filenames
  foreach my $line ( @{$stats_list} ) {
    chomp($line);
    if ( $line =~ /^[-\w]+_(\d{6}_\d{6})$/ ) {
      my $tm = $1;
      push( @tlist, $tm );
    }
  }
  @tlist = sort(@tlist);

  #print STDERR Dumper(\@tlist);
  # Search next time after last time
  my $tm = shift(@tlist);
  while (@tlist) {

    if ( $tm le $run_stats->{time_last} ) {
      $tm = shift(@tlist);
    }
    else {
      last;
    }
  }
  if ( $tm lt $run_stats->{time_last} ) {
    return \@a;
  }
  if ( $tm eq $run_stats->{time_last} ) {
    return \@a;
  }

  # Search file with last time
  foreach my $line ( @{$stats_list} ) {
    chomp($line);
    if ( $line =~ /^[-\w]+_$tm$/ ) {
      push( @a, $line );
    }
  }

  # Set new last time
  $run_stats->{time_last} = $tm;
  return \@a;
}

sub Check_iostats_files {
  my ( $nodes, $stats ) = @_;
  my $nd;
  foreach $nd ( @{$nodes} ) {
    if ( not defined $nd ) { next; }
    my $num_files = 0;
    foreach my $stats_name ( @{$stats} ) {
      chomp($stats_name);
      if ( $stats_name =~ /^N[dmnv]_stats_${nd}_.*$/ ) {
        $num_files++;
      }
    }
    if ( $num_files != 4 ) { return 0; }
  }
  return 1;
}

sub Process_iostats_files {
  my $last_data_ref = shift;
  my $stats = shift;
  if ( $iostat_copy ) {
    message("Copy data from IOSTAT files:");
    foreach my $line_DIR ( @{$stats} ) {
      my $stats_file = $line_DIR;
      chomp($stats_file);
      message( "        " . $stats_file );
      &SVC::Data_copy( $iosdir, $stats_file, $last_data_ref, $debug_full, $logger );
    }
  }
  else {
    message("Insert data from IOSTAT files:");
  foreach my $line_DIR ( @{$stats} ) {
    my $stats_file = $line_DIR;
    chomp($stats_file);
    message( "        " . $stats_file );
    &SVC::Data_insert( $iosdir, $stats_file, $last_data_ref, $debug_full, $logger );
    }
  }
}

sub Retrieve_previous_data {
  my $prev_data_ref = shift;
  my $last_data_ref = shift;
  my $data;

  # Chech if exist previous data
  if ( not -r $tmp_perf_file ) {
    if ($debug) { &message("No previous data. Store data to file: $tmp_perf_file.\n Continue.") }
    if ( !defined nstore( $last_data_ref, $tmp_perf_file ) ) {
      message("svcperf.pl: ERROR: Store data to file $tmp_perf_file failed.");
      system( "$cmd_rm -f " . $tmp_perf_file );
      exit SVCPRF110E;
    }
    return 1;
  }

  # Retrieve previous data from temporary file
  eval { $data = retrieve($tmp_perf_file); };
  if ($@) {
    &message( $@ . __FILE__ . ":" . __LINE__ . " file:" . $tmp_perf_file );
    &message("Retrieve data from file $tmp_perf_file failed.");
    system( "$cmd_rm -f " . $tmp_perf_file );
    exit SVCPRF112E;
  }
  else {
    &debug_message("Retrieve data from file $tmp_perf_file");
  }
  if ( !defined $data ) {
    &message("Retrieve data from file $tmp_perf_file failed.");
    system( "$cmd_rm -f " . $tmp_perf_file );
    exit SVCPRF112E;
  }
  foreach my $key ( keys( %{$data} ) ) {
    $prev_data_ref->{$key} = $data->{$key};
  }
  return 0;
}

sub Validate_iostat_data {
  my $data_ref = shift;

  # Check perf data validity
  my @nodes = keys( %{ $data_ref->{svc_node} } );
  if ( scalar(@nodes) == 0 ) {
    if ($debug) { message("Data is not valid. Continue.") }
    return 1;
  }
  if ( not defined $data_ref->{svc_node}->{ $nodes[0] }->{timestamp} || "x$data_ref->{svc_drive}->{$nodes[0]}->{timestamp}" eq "x" ) {
    return 1;
  }
}

sub Process_iostat_data {
  my $prev_data_ref = shift;
  my $last_data_ref = shift;

  my @prev_nodes = keys( %{ $prev_data_ref->{svc_node} } );
  my $prev_time  = str2time( $prev_data_ref->{svc_node}->{ $prev_nodes[0] }->{timestamp} );
  my @last_nodes = keys( %{ $last_data_ref->{svc_node} } );
  my $last_time  = str2time( $last_data_ref->{svc_node}->{ $last_nodes[0] }->{timestamp} );

  if ( $last_time < $prev_time ) {
    message("svcperf.pl: Previous data is not valid. Exiting.");
    system( "$cmd_rm -f " . $tmp_perf_file );
    exit SVCPRF117E;
  }
  if ( $last_time == $prev_time ) {
    &message("No new data. Continue.");
    return 1;
  }
  if ($debug_full) { &log_process_state(13); }

  # Store latest data
  message( "svcperf.pl: Store actual data to file: " . $tmp_perf_file );
  if ( !defined nstore( $last_data_ref, $tmp_perf_file ) ) {
    message("ERROR: Store data to file $tmp_perf_file failed.");
    system( "$cmd_rm -f " . $tmp_perf_file );
    exit SVCPRF111E;
  }
  if ($debug_full) { &log_process_state(14); }

  # Set output filename
  my ( $sec, $min, $hour, $mday, $mon, $year, $wday, $yday, $isdst ) = localtime($last_time);
  $year += 1900;
  $mon++;
  my $date = sprintf( "%4d%2.2d%2.2d",   $year, $mon, $mday );
  my $time = sprintf( "%2.2d%2.2d%2.2d", $hour, $min, $sec );
  $out_perf_file = $tmpdir . $storage . "_svcperf_" . $date . "_" . $time . ".out";
  message( "Performance Output Filename: " . $out_perf_file );

  # Get Latest Config Data
  $tmp_conf_file = &GetConfigFilename();
  if ($debug) { message( "Config Filename: " . $tmpdir . $tmp_conf_file ) }
  if ( !defined $tmp_conf_file || !-r $tmpdir . $tmp_conf_file ) {
    message("Config File not found");
    exit SVCPRF114E;
  }
  eval { $cfg_ref = retrieve( $tmpdir . $tmp_conf_file ); };
  if ($@) {
    message( $@ . __FILE__ . ":" . __LINE__ . " file:" . $tmpdir . $tmp_conf_file );
    message( "Retrieve data from file " . $tmpdir . $tmp_conf_file . " failed." );
    system( "$cmd_rm -f " . $tmpdir . $tmp_conf_file );
    exit SVCPRF119E;
  }
  if ($debug_full) { &log_process_state(15); }

  # Check configuration data validity
  if ( !scalar( %{$cfg_ref} ) ) {
    if ($debug) { message("Configuration data is not valid. Exiting.") }
    system( "$cmd_rm -f " . $tmpdir . $tmp_conf_file );
    exit SVCPRF119E;
  }

  message("Configuration and Previous performance data is valid. Continue.");

  # Count performance data
  my $active_nodes = &GetActiveNodes;
  my $vdisk_list = GetVdiskList( $cfg_ref->{svc_vdsk}, $nofcsnapshot);
  my $num_nodes = scalar( @{ $active_nodes } );
  my $num_vdisk = scalar( keys( %{$vdisk_list} ) );
  if ( $num_nodes * $num_vdisk < $multiproc_threshold ) {
    # Is below threshold - run calculation in single process
    message( sprintf("Num. Nodes: %s Num. Volumes: %s - Objects for calculation: %s is below threshold %s. Run on single process.", $num_nodes, $num_vdisk, $num_nodes * $num_vdisk, $multiproc_threshold ) );
    $ret = &SVC::CountPerfData( $out_perf_file, $prev_data_ref, $last_data_ref, $cfg_ref, $debug_full, $nofcsnapshot, $vdisk_list, $logger );
  }
  else {
    # Is over threshold - run calculation in multiple processes (40 000 objects => 2 min on VDiskCacheStatistics)
    #
    # First level division - CommonStatistics, VDiskStatistics, VDiskCacheStatistics
    # Second level division - volume list for VDiskStatistics, VDiskCacheStatistics by divisor ( rounded num nodes * num volumes / threshold)
    my $divisor = sprintf( "%.0f", $num_nodes * $num_vdisk / $multiproc_threshold );
    message( sprintf("Num. Nodes: %s Num. Volumes: %s - Objects for calculation: %s is over threshold %s. Run on multiple processes [%d].", $num_nodes, $num_vdisk, $num_nodes * $num_vdisk, $multiproc_threshold, $divisor ) );
    $ret = &SVC::CountPerfDataMultiproc( $out_perf_file, $prev_data_ref, $last_data_ref, $cfg_ref, $debug_full, $nofcsnapshot, $vdisk_list, $divisor, $logger );
  }
  if ($debug_full) { &log_process_state(16); }

  if ($ret) {
    &warning("Latest data is not valid. Continue.");
    return 1;
  }
  return 0;
}

sub GetConfigFilename {
  my @a;
  foreach my $line_LS (`$cmd_ls $tmpdir`) {
    chomp($line_LS);

    # Select Config Data file
    if ( $line_LS =~ /^${storage}_svcconf_\d+_\d+.data$/ ) {
      push( @a, $line_LS );
    }
  }
  my @b = sort @a;
  return ( pop @b );
}

sub ClearData {
  my $prev_data_ref = shift;
  my $last_data_ref = shift;

  undef %{$last_data_ref};
  undef %{$prev_data_ref};
  undef %{$mdiskgrp_cap};
}

sub Localtime_str {

  # OUT: 150425_095000
  my ( $sec, $min, $hour, $mday, $mon, $year, $wday, $yday, $isdst ) = localtime();
  my $y   = $year - 100;
  my $m   = $mon + 1;
  my $str = sprintf( "%02d%02d%02d_%02d%02d%02d", $y, $m, $mday, $hour, $min, $sec );
  return ($str);
}

sub Read_magic {
  my $magic_file = $ENV{BINDIR} . "/../etc/.magic";
  if ( -r $magic_file ) {
    my $ret = open( MAGIC, $magic_file );
    if ( $ret != 1 ) { warning( "Cannot open magic file: " . $magic_file ); return; }
    my $debug_full_pre = $debug_full;
    while ( my $line = <MAGIC> ) {
      chomp($line);
      if ( $line =~ /^\s*#.*$/ ) { next; }
      if ( $line =~ /^.*SVC_DEBUG_FULL\s*=\s*(\d{1})\s*$/ ) {
        $debug      = $1;
        $debug_full = $1;
      }
      elsif ( $line =~ /^.*SVC_DEBUG_FULL\s*=\s*([\w -\.]*)\s*$/ ) {
        if ( $1 eq $storage ) {
          $debug      = 1;
          $debug_full = 1;
        }
      }
    }
    if ( $debug_full_pre == 0 && $debug_full ) {
      message("Enable full debug mode");
    }
    elsif ( $debug_full_pre && $debug_full == 0 ) {
      message("Disble full debug mode");
    }
    close(MAGIC);
  }
}

sub cmd_exec {
  my $cmd = shift;
  $ret = 1;
  my $out;
  my $count = 0;    # let it run only 5 times ( 10 x 80 sec timeout in ssh = 800secs)
  while ( $ret && !$terminate_pgm ) {
    $count++;

    #if($debug_full) {message("Run: $cmd");}
    ( $ret, $out ) = &runcmd("$cmd 2>&1");
    if ( $ret && $count < 5 ) {
      for my $line ( @{$out} ) {
        chomp($line);
        if ( $line =~ /No such file or directory/ ) {
          return 2;
        }
        else {
          warning( "Command output: " . $line );
        }
      }
      warning("Wait 5s and Retry $cmd");
      sleep 5;
      next;
    }
    if ( $ret && $count == 5 ) {
      error("Failed: $cmd : too many attempts : $count");
      return 1;
    }
  }
  return $ret;
}

sub runcmd {
  my $cmd = "@_";
  my $ret_value;
  my $msg;
  my $rc = 0;
  my @out;
  #
  debug_message("runcmd: Execute: @_");
  ( @out = `@_` );
  $ret_value = $?;
  if ( $ret_value == -1 ) {
    $msg = sprintf "runcmd: Failed to execute: $!";
    debug_message($msg);
    $rc = -1;
  }
  elsif ( $ret_value & 127 ) {
    $msg = sprintf "runcmd: Command \'%s\' died with signal %d", $cmd, ( $ret_value & 127 );
    debug_message($msg);
    $rc = ( $ret_value & 127 );
  }
  else {
    $msg = sprintf "runcmd: Command \'%s\' exited with value %d", $cmd, $ret_value >> 8;
    debug_message($msg);
    $rc = ( $ret_value >> 8 );
  }
  return ( $rc, \@out );
}

sub SetStorageInfo {
  my $lssys  = shift;
  my $isprod = &ProductName( $lssys->{product_name} );
  if ( defined $isprod ) {
    $storage_info{$isprod} = 1;
  }
  if ($debug_full) {
    my $msg;
    my @a;
    foreach my $k ( sort( keys(%storage_info) ) ) {
      push( @a, $k . "=" . $storage_info{$k} );
    }
    debug_message( "HW Type Info: " . join( ",", @a ) . "\n" );
  }
}

sub ProductName {
  my $prod = shift;
  if ( defined $prod ) {

    # IBM Storwize ('product_name' => 'IBM Storwize V7000')
    return ("is_storwize") if ( $prod =~ m/^IBM\s+Storwize\s+V/ );

    # IBM Storwize ('product_name' => 'Lenovo Storage V3700 V2 XP')
    return ("is_storwize") if ( $prod =~ m/^Lenovo\s+Storage\s+V3700/ );

    # IBM FlashSystem ('product_name' => 'IBM SAN Volume Controller')
    return ("is_svc") if ( $prod =~ m/^IBM\s+SAN\s+Volume\s+Controller/ );

    # IBM FlashSystem V9000 ('product_name' => 'IBM FlashSystem V9000')
    return ("is_v9000") if ( $prod =~ m/^IBM\s+FlashSystem\s+V9000$/ );

    # IBM FlashSystem 9100 ('product_name' => 'IBM FlashSystem 9100')
    return ("is_fs9100") if ( $prod =~ m/^IBM\s+FlashSystem\s+9100$/ );

    # Inspur AS5600/5500/2600/2200 ('product_name' => 'Inspur AS2600G2') --> it uses this xml file name: mcs.config.cron.xml_9793365-2
    return ("is_inspur") if ( $prod =~ m/^Inspur\s+AS/ );

    # IBM FlashSystem 840/900
    return ("is_fs840") if ( $prod =~ m/^IBM\s+FlashSystem\s+840$/
      || $prod =~ m/^IBM\s+FlashSystem\s+900$/ );
    return ("is_unknown");
  }
  return (undef);
}

sub Retrieve_prev_perf_data {
  my $prev_data_ref = shift;
  # Retrieve previous data from temporary file
  eval { $prev_data_ref = retrieve($tmp_perf_file); };
  if ($@) {
    &message( $@ . __FILE__ . ":" . __LINE__ . " file:" . $tmp_perf_file );
    &message("Retrieve data from file $tmp_perf_file failed.");
    &runcmd( "$cmd_rm -f " . $tmp_perf_file );
    exit SVCPRF112E if ( not $storage_info{is_fs840} );
  }
  if ( !defined $prev_data_ref ) {
    &message("Retrieve data from file $tmp_perf_file failed.");
    &runcmd( "$cmd_rm -f " . $tmp_perf_file );
    exit SVCPRF112E if ( not $storage_info{is_fs840} );
  }
}

sub Retrieve_last_conf_data {

  # Get Latest Config Data
  $tmp_conf_file = &GetConfigFilename();
  if ($debug) { message( "Config Filename: " . $tmpdir . $tmp_conf_file ) }
  if ( !defined $tmp_conf_file || !-r $tmpdir . $tmp_conf_file ) {
    message("Config File not found");
    exit SVCPRF114E;
  }
  eval { $cfg_ref = retrieve( $tmpdir . $tmp_conf_file ); };
  if ($@) {
    &message( $@ . __FILE__ . ":" . __LINE__ . " file:" . $tmpdir . $tmp_conf_file );
    &message( "Retrieve data from file " . $tmpdir . $tmp_conf_file . " failed." );
    system( "$cmd_rm -f " . $tmpdir . $tmp_conf_file );
    exit SVCPRF119E;
  }

  # Check configuration data validity
  if ( !scalar( %{$cfg_ref} ) ) {
    if ($debug) { message("Configuration data is not valid. Exiting.") }
    system( "$cmd_rm -f " . $tmpdir . $tmp_conf_file );
    exit SVCPRF119E;
  }

  message("Configuration and Previous performance data is valid. Continue.");

}

sub Store_prev_perf_data {
  my $prev_data_ref = shift;
  message( "Store data to file " . $tmp_perf_file );
  if ( !defined nstore( $prev_data_ref, $tmp_perf_file ) ) {
    error( "SVCPRF121E Store data to file $tmp_perf_file failed.", SVCPRF121E );
    runcmd( "$cmd_rm -f " . $tmp_perf_file );
    exit SVCPRF121E;
  }
}

###############################################################################
#
# Sig_Handler
#
# 1. Catch SIGINT and SIGTERM
# 2. Close SSH Session
# 3. Ternimate process
#
###############################################################################

sub Sig_Handler {
  my $sig = shift;
  $terminate_pgm = 1;
  message( "Terminating by SIG" . $sig . "\n" );
  if ($net_openssh) {
    message("Close SSH session");
    my $out = SVC::openssh_disconnect( $net_ssh, $ssh_timeout );
    if ( not defined $out ) {
      error("Unable to disconnect from remote machine");
    }
  }
}

sub epoch2datestr {

  # Vystup: 2012-04-25 09:50:00 GMT+01:00
  my $tm = shift;
  my ( $sec, $min, $hour, $mday, $mon, $year, $wday, $yday, $isdst ) = localtime($tm);
  my $y   = $year + 1900;
  my $m   = $mon + 1;
  my $tz  = tzoffset();
  my $str = sprintf( "%4s-%02s-%02s %02s:%02s:%02s %s", $y, $m, $mday, $hour, $min, $sec, $tz );
  return ($str);
}

sub tzoffset {
  my $sign       = "";
  my $t          = time();
  my $local_time = localtime($t);
  my $gm_time    = gmtime($t);
  my $local      = str2time($local_time);
  my $utc        = str2time($gm_time);
  my $tzo        = ( ( $local - $utc ) / 3600 );
  if ( $tzo > 0 ) { $sign = "+"; }
  return sprintf( "%s%s%02d:00", "GMT", $sign, $tzo );
}

sub GetCodeLevelNum {
  #
  my %code_level;
  if ( defined $cfg_ref->{'svc_system'}->{'code_level'} &&
               $cfg_ref->{'svc_system'}->{'code_level'} =~ /^(\d+)\.(\d+)\.(\d+)\.(\d+)\s+\(build\s+(.*)\).*$/ ) {
    return( $1 * 1000000 + $2 * 10000 + $3 * 100 + $4 );
  }
  else {
    return(0);
  }
}

sub Get_iostats_times {
  my $stats = shift;
  my $node = shift;
  my $ni = shift;    # Number of types IOSTAT files - fw < 8.6 = 4, fw > 8.6 = 5
  my @a;
  my %h;
  my $nn = scalar( keys( %{$node} ) ) * $ni;

  foreach my $n ( keys( %{$node} ) ) {
    foreach my $name ( @{$stats->{$n}} ) {
      if ( $name =~ /^[-\w]+_(\d{6}_\d{6})$/ ) {
        $h{$1} += 1;
      }
    }
  }

  while ( my ( $tm, $num ) = each( %h ) ) {
    if ( $num != $nn ) {
      delete( $h{$tm} );
    }
  }
  @a = sort {$b cmp $a} ( keys( %h ) );
  if ( $debug_full ) {
    foreach my $k ( @a ) {
      debug_message( "IOSTATS time: " . $k . " num.files: " . $h{$k} );
    }
  }
  return( \@a );
}

sub List_iostats_select {
  my ( $time_last, $node_front_panel, $stats_files ) = @_;
  my %h;
  foreach my $node ( keys( %{$node_front_panel} ) ) {
    $h{$node} = ();
    # Scan all (Node, VDisk, MDisk, Drive) iostats files
    for ( my $i = 0; $i < @{ $stats_files->{$node} }; $i++ ) {
      # Remove old iostats files from list
      if ( $stats_files->{$node}->[$i] =~ /^N[nmdv]_stats_[\w]+[-\d]*_(\d+_\d+)$/ ) {
        if ( $1 ge $time_last ) {
          push( @{ $h{$node} }, $stats_files->{$node}->[$i]);
        }
      }
    }
  }
  return(\%h);
}

sub StatLastList {
  my $inp = shift;
  my @out;
  foreach my $ent ( @{$inp} ) {
    if ( defined $ent ) {
      push( @out, $ent );
    }
    else {
      push( @out, "" );
    }
  }
  return( join( ",", @out ) );
}

sub Get_iostats_typenum {
  my $stats = shift;
  my $node = shift;
  my %h;
  foreach my $n ( keys( %{$node} ) ) {
    foreach my $name ( @{$stats->{$n}} ) {
      if ( $name =~ /^N(\w{1})_stats_[-\w]+_\d{6}_\d{6}$/ ) {
        $h{$1} += 1;
      }
    }
  }
  return( scalar( keys(%h) ) );
}

sub log_process_state {
  my $step = shift;
  my $pid = $$;
  my $cmd;
  my $st = {};
  my $os = `$cmd_uname`;
  chomp($os);
  if ( $os eq "AIX" ) {
    $cmd = $cmd_ps . " -o pid,rssize,start,time -p " . $pid;
  }
  else {
    $cmd = $cmd_ps . " -o pid,rss,start,time -p " . $pid;
  }
  foreach my $line (`$cmd`) {
    chomp($line);
    if ( $line =~ /^\s*PID\s+/ ) { next; }
    if ( $line =~ /^\s*(\d+)\s+(\d+)\s+([\.\:\w]+)\s+([\.\:\w]+)\s*/ ) {
      $st->{proc_pid} = $1;
      $st->{proc_rss} = $2;
      $st->{proc_start} = $3;
      $st->{proc_time} = $4;
    }
  }
  debug_message( sprintf( "[%d] Step: %3d - Process - resid.size: %6.1f MB start: %10s time: %10s",
                    $st->{proc_pid},
                    $step,
                    $st->{proc_rss} / 1024,
                    $st->{proc_start},
                    $st->{proc_time} ) );
}

sub GetVdiskList {
  my ( $vdsk, $nofc) = @_;
  my %h;
  foreach my $vid ( keys( %{$vdsk} ) ) {
    # Suppress FC target snapshot Volumes
    if ( defined $cfg_ref->{svc_vdsk}->{$vid}->{'is_snapshot'} && $cfg_ref->{svc_vdsk}->{$vid}->{'is_snapshot'} eq "yes" ) { next; }
    if ( $nofcsnapshot && defined $cfg_ref->{svc_vdsk}->{$vid}->{'fc_tgt_volume_type'} && $cfg_ref->{svc_vdsk}->{$vid}->{'fc_tgt_volume_type'} eq "snapshot" ) { next; }
    $h{$vid} = 1;
  }
  return( \%h );
}

sub Retrieve_run_stats {
  my ( $tmp_file, $run_stats, $ppid, $pid ) = @_;
  # Retrieve run statistic from temporary file
  $tmp_file = sprintf( "%s.%s.%s", $tmp_file, $ppid, $pid );
  my $data;
  message( "Retrieve run statistic from file " . $tmp_file );
  eval { $data = retrieve($tmp_file); };
  if ($@) {
    &message( $@ . __FILE__ . ":" . __LINE__ . " file:" . $tmp_file );
    &message("Retrieve data from file $tmp_file failed.");
    &runcmd( "$cmd_rm -f " . $tmp_file );
    exit SVCPRF112E;
  }
  if ( !defined $data ) {
    &message("Retrieve data from file $tmp_file failed.");
    &runcmd( "$cmd_rm -f " . $tmp_file );
    exit SVCPRF112E;
  }
  &runcmd( "$cmd_rm -f " . $tmp_file );
  $run_stats->{time_last} = $data->{time_last};
  $run_stats->{iostat_file_missing_count} = $data->{iostat_file_missing_count};
}

sub Store_run_stats {
  my ( $tmp_file, $run_stats, $ppid, $pid ) = @_;
  $tmp_file = sprintf( "%s.%s.%s", $tmp_file, $ppid, $pid );
  message( "Store run statistic to file " . $tmp_file );
  if ( !defined nstore( $run_stats, $tmp_file ) ) {
    error( "SVCPRF121E Store data to file $tmp_file failed.", SVCPRF121E );
    runcmd( "$cmd_rm -f " . $tmp_file );
    exit SVCPRF121E;
  }
}

## EOF
