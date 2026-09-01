#
# SVC.pm
#
# $Revision: 2.4.2-3 $ 2026-01-19

# Changes:
# New release
# 2.1.x Implement Net::OpenSSH
# 2.2.x Implement tier_scm
# 2.4.1 Implementing multi-processor runtime for larger installations (SVC.pm 2.4)
#
package SVC;    #
our $VERSION = 2.4;

# Modules
use strict;
use Storable qw(retrieve store);
use Data::Dumper;
use Date::Parse;
use File::Temp qw/tempdir/;

#use XML::Simple;
#my $bindir = $ENV{BINDIR};
#require "$bindir/xml.pl"; # it replaces above line and fixes an issue on Perl 5.10.1 on AIX 7100-00-06-1216

# Constant
use constant SVCPRF201W => 201;
use constant SVCPRF202W => 202;
use constant SVCPRF203W => 203;
use constant SVCPRF204W => 204;
use constant SVCPRF205W => 205;
use constant SVCPRF206W => 206;
use constant SVCPRF207W => 207;
use constant SVCPRF208W => 208;
use constant SVCPRF209W => 209;
use constant SVCPRF210W => 210;

# Global variables
my $debug      = 0;
my $debug_full = 1;
#my %drive_accum;
my $drive_accum = {}; # \%drive_accum;
#my %mdisk_accum;
my $mdisk_accum = {}; # \%mdisk_accum;
#my %vdisk_accum;
my $vdisk_accum = {}; # \%vdisk_accum;
#my %vdiskcache_accum;
my $vdiskcache_accum = {}; # \%vdiskcache_accum;
#my %port_accum;
my $port_accum = {}; # \%port_accum;
#my %cpunode_accum;
my $cpunode_accum = {}; # \%cpunode_accum;
#my %cpucore_accum;
my $cpucore_accum = {}; # \%cpucore_accum;
#my %nodenode_accum;
my $nodenode_accum = {}; # \%nodenode_accum;
#my %nodecache_accum;
my $nodecache_accum = {}; # \%nodecache_accum;
#my %node_accum;
my $node_accum = {}; # \%node_accum;
my $cfg_ref;
my $mdiskgrp_cap;
my $password;
my $nofcsnapshot = 1;
my $xormonNG = 0;
my $logger;

#my %mdiskgrp_cap; my $mdiskgrp_cap = \%mdiskgrp_cap;

# Commands
my $putty    = 0;
my $cmd_ls   = "/bin/ls";
my $cmd_mv   = "/bin/mv";
my $cmd_rm   = "/bin/rm";
my $cmd_grep = "/bin/grep";
my $cmd_ps   = "/bin/ps";
my $cmd_uname   = "/usr/bin/uname";

if ($putty) {
  $cmd_rm   = "c:\\unix\\rm";
  $cmd_mv   = "c:\\unix\\mv";
  $cmd_ls   = "c:\\unix\\ls";
  $cmd_grep = "c:\\unix\\grep";
}

sub message {
  my $msg = shift;
  if ($xormonNG) {
    #print( $storage. " - INFO    - svcperf.pl: " . $msg . "\n" );
    $logger->info( " - INFO    - SVC.pm:       " . $msg );
  }
  else {
    my $tm  = localtime();
    print( $tm. " - INFO    - SVC.pm:       " . $msg . "\n" );
  }
}

sub warning {
  my ( $msg, $rc ) = @_;
  if ($xormonNG) {
    $logger->error( " - WARNING - SVC.pm:       " . $msg );
  }
  else {
    my $tm = localtime();
    print STDERR ( $tm . " - WARNING - SVC.pm:       " . $msg . "\n" );
  }
}

sub error {
  my ( $msg, $rc ) = @_;
  if ($xormonNG) {
    if ( defined $rc ) {
      $logger->error( " - ERROR   - SVC.pm:       " . $msg . " - Return code: " . $rc );
    }
    else {
      $logger->error( " - ERROR   - SVC.pm:       " . $msg );
    }
  }
  else {
    my $tm = localtime();
    if ( defined $rc ) {
    print STDERR ( $tm . " - ERROR   - SVC.pm:       " . $msg . " - Return code: " . $rc . "\n" );
    }
    else {
      print STDERR ( $tm . " - ERROR   - SVC.pm:       " . $msg . "\n" );
    }
  }
}

sub debug_message {
  my ( $msg, $rc ) = @_;
  if ($debug) {
    if ($xormonNG) {
      $logger->info( " - DEBUG   - SVC.pm:       " . $msg );
    }
    else {
      my $tm  = localtime();
      print( $tm . " - DEBUG   - SVC.pm:       " . $msg . "\n" );
    }
  }
}

sub Data_insert {
  my ( $iosdir, $stats_file, $last_data_ref, $dbg, $logger_ref ) = @_;
  if ( defined $dbg ) { $debug = $dbg; }
  if ( defined $logger_ref ) {  $logger = $logger_ref; }
  $xormonNG = ( $ENV{XormonNG} ) ? $ENV{XormonNG} : 0;
  my $xmlfile = $iosdir . $stats_file;
  #
  $XML::Simple::PREFERRED_PARSER = "XML::Parser";
  if (0) { message( "XML Parser: " . $XML::Simple::PREFERRED_PARSER ) }
  #
  my $simple  = XML::Simple->new( keyattr => [], ForceArray => 1 );
  my $xmldata = $simple->XMLin($xmlfile);

  my %record;
  my $record_ref = \%record;

  # Create common part
  my $comkeys   = "";
  my $comvalues = "";
  while ( ( my $key, my $value ) = each %{$xmldata} ) {
    if ( ( $key !~ m/^x/s ) && ( $value !~ m/^ARRAY/s ) && ( $value !~ m/^HASH/s ) ) {
      $comkeys   = $comkeys . ", " . $key;
      $comvalues = $comvalues . ", '" . $value . "'";
    }
  }
  $comkeys   =~ s/^, //g;
  $comvalues =~ s/^, //g;

  # Nn XML file
  if ( $stats_file =~ m/^Nn/s ) {

    # parse node data
    $last_data_ref->{svc_node}->{ $xmldata->{'id'} } = $xmldata;
  }

  # Nv XML file
  if ( $stats_file =~ m/^Nv/s ) {

    # parse vdsk data
    $last_data_ref->{svc_vdsk}->{ $xmldata->{'id'} } = $xmldata;
  }

  # Nm XML file
  if ( $stats_file =~ m/^Nm/s ) {

    # parse mdsk data
    $last_data_ref->{svc_mdsk}->{ $xmldata->{'id'} } = $xmldata;
  }

  # Nd XML file
  if ( $stats_file =~ m/^Nd/s ) {

    # parse drive data
    $last_data_ref->{svc_drive}->{ $xmldata->{'id'} } = $xmldata;
  }

  # Print stats file and remove (if not debug mode)
  #system("echo $stats_file >> $logfile 2>&1");
  #if(!($debug)) {
  # system("$cmd_rm -f $iosdir" . $stats_file);
  #}

}

sub Data_copy {
  my ( $iosdir, $stats_file, $last_data_ref, $dbg, $logger_ref ) = @_;
  if ( defined $dbg ) { $debug = $dbg; }
  if ( defined $logger_ref ) {  $logger = $logger_ref; }
  $xormonNG = ( $ENV{XormonNG} ) ? $ENV{XormonNG} : 0;
  my $xmlfile = $iosdir . $stats_file;
  #
  $XML::Simple::PREFERRED_PARSER = "XML::Parser";
  if (0) { message( "XML Parser: " . $XML::Simple::PREFERRED_PARSER ) }
  #
  my $simple  = XML::Simple->new( keyattr => [], ForceArray => 1 );
  my $xmldata = $simple->XMLin($xmlfile);

  my %record;
  my $record_ref = \%record;

  # Create common part
  my $comkeys   = "";
  my $comvalues = "";
  while ( ( my $key, my $value ) = each %{$xmldata} ) {
    if ( ( $key !~ m/^x/s ) && ( $value !~ m/^ARRAY/s ) && ( $value !~ m/^HASH/s ) ) {
      $comkeys   = $comkeys . ", " . $key;
      $comvalues = $comvalues . ", '" . $value . "'";
    }
  }
  $comkeys   =~ s/^, //g;
  $comvalues =~ s/^, //g;

  # Nn XML file
  if ( $stats_file =~ m/^Nn/s ) {

    # parse node data
    $last_data_ref->{svc_node}->{ $xmldata->{'id'} } = $xmldata;
  }

  # Nv XML file
  if ( $stats_file =~ m/^Nv/s ) {

    # parse vdsk data
    $last_data_ref->{svc_vdsk}->{ $xmldata->{'id'} } = {};
    VDiskCopy( $xmldata, $last_data_ref->{svc_vdsk}->{ $xmldata->{'id'} } );
  }

  # Nm XML file
  if ( $stats_file =~ m/^Nm/s ) {

    # parse mdsk data
    $last_data_ref->{svc_mdsk}->{ $xmldata->{'id'} } = $xmldata;
  }

  # Nd XML file
  if ( $stats_file =~ m/^Nd/s ) {

    # parse drive data
    $last_data_ref->{svc_drive}->{ $xmldata->{'id'} } = $xmldata;
  }
  # Print stats file and remove (if not debug mode)
  #system("echo $stats_file >> $logfile 2>&1");
  #if(!($debug)) {
  # system("$cmd_rm -f $iosdir" . $stats_file);
  #}

}

sub VDiskCopy {
  my ( $xml, $data ) = @_;

  my @a;
  $data->{timestamp} = $xml->{timestamp};
  $data->{sizeUnits} = $xml->{sizeUnits};
  $data->{timeUnits} = $xml->{timeUnits};
  $data->{vdsk} = \@a;

  while ( @{$xml->{vdsk}} ) {
    my $x = shift( @{$xml->{vdsk}} );
    my $d = {};
    #
    my @items;
    #
    # Volume perf  ... (ro wo rb wb rops wops rbps wbps rl wl xl rlw wlw)
    # Volume cache ... (cv vm ctps ctds ctrhs ctrhps ctrs ctwhs ctws ctwfts ctwwts ctwfws ctwfwshs)
    @items = qw(idx ro wo rb wb rops wops rbps wbps rl wl xl rlw wlw cv cm ctps ctds ctrhs ctrhps ctrs ctwhs ctws ctwfts ctwwts ctwfws ctwfwshs);
    while ( @items ) {
      my $var = shift( @items );
      if ( defined $x->{$var} ) {
        $d->{$var} = $x->{$var};
      }
    }
    # Volume upper cache ... cau_(r,dcn,dav,teav,wt,d,ri,tsav,wh,wi,rh,tav,ft,scn,v,m,pp,fw,sav)
    $d->{ca}->[0] = {};
    @items = qw(v m dcn scn dav tav teav tsav sav r wt d ri wh wi rh ft pp fw rhpcn whpcn);
    while ( @items ) {
      my $var = shift( @items );
      if   ( defined $x->{ca}->[0]->{$var} ) { $d->{ca}->[0]->{$var} = $x->{ca}->[0]->{$var}; }
    }
    # Volume lower cache - copy 0 - 1 ... cal_cpy0_(r,dcn,dav,teav,wt,ph,d,ri,tsav,wh,pav,wi,rh,tav,ft,scn,v,m,pp,fw,p,sav,pm,pcn)
    foreach my $i ( ( 0, 1 ) ) {
      if ( defined $x->{cpy}->[$i]->{idx} ) {
        $d->{cpy}->[$i]->{idx} = $x->{cpy}->[$i]->{idx};
        $d->{cpy}->[$i]->{ca}->[0] = {};
        @items = qw(v m dcn scn pcn dav tav teav tsav sav r wt ph d ri wh pav wi rh ft pp fw p pm rhpcn whpcn);
        while ( @items ) {
          my $var = shift( @items );
          if   ( defined $x->{cpy}->[$i]->{ca}->[0]->{$var} ) { $d->{cpy}->[$i]->{ca}->[0]->{$var} = $x->{cpy}->[$i]->{ca}->[0]->{$var}; }
        }
      }
    }
    #
    push( @a, $d );
  }
}

sub ClearAccumData {
  undef %{$drive_accum};
  undef %{$mdisk_accum};
  undef %{$vdisk_accum};
  undef %{$vdiskcache_accum};
  undef %{$port_accum};
  undef %{$cpucore_accum};
  undef %{$cpunode_accum};
  undef %{$nodenode_accum};
  undef %{$nodecache_accum};
  undef %{$node_accum};

  #undef %mdiskgrp_cap;
}

sub CountPerfData {
  my ( $out_perf_file, $prev_ref, $last_ref, $config_ref, $dbg, $nofc, $vdsk_list, $logger_ref ) = @_;
  $cfg_ref      = $config_ref;
  $mdiskgrp_cap = $cfg_ref->{svc_pool};
  if ( defined $dbg ) { $debug = $dbg; }
  if ( defined $nofc ) { $nofcsnapshot = $nofc; }
  if ( defined $logger_ref ) {  $logger = $logger_ref; }
  $xormonNG = ( $ENV{XormonNG} ) ? $ENV{XormonNG} : 0;
  my %run_stats;
  my $run_stats_start_time;
  my $ret        = 0;
  my $rflag      = 0;
  my @prev_nodes = keys( %{ $prev_ref->{svc_node} } );
  my @last_nodes = keys( %{ $last_ref->{svc_node} } );
  debug_message( "Node list: " . join( " ", @last_nodes ) );
  debug_message( "Previos data time: " . $prev_ref->{svc_node}->{ $prev_nodes[0] }->{timestamp} );
  debug_message( "Last data time:    " . $last_ref->{svc_node}->{ $last_nodes[0] }->{timestamp} );
  debug_message( "Storage Timezone:  " . $cfg_ref->{svc_system}->{'time_zone'} );

  # Open output file
  my $fh;
  open( $fh, ">>${out_perf_file}.tmp" ) || error("Couldn't open file ${out_perf_file}.tmp.") && return "";

  # Count and print data
  message("Count Performance Statistic Data - START");
  if ( $debug ) { &log_process_state(100); }

  $run_stats{overall_starttime} = time();
  #
  # Common Statistic (short process time)
  debug_message("CPUNodeStatistics");
  $run_stats_start_time = time();
  if ( &CPUNodeStatistics( $prev_ref, $last_ref, $fh ) )            { $rflag = 1; }
  $run_stats{cpunode_proctime} = time() - $run_stats_start_time;
  #
  debug_message("CPUCoreStatistics");
  $run_stats_start_time = time();
  if ( &CPUCoreStatistics( $prev_ref, $last_ref, $fh ) )            { $rflag = 1; }
  $run_stats{cpucore_proctime} = time() - $run_stats_start_time;
  #
  debug_message("NodeNodeStatistics");
  $run_stats_start_time = time();
  if ( &NodeNodeStatistics( $prev_ref, $last_ref, $fh ) )           { $rflag = 1; }
  #
  debug_message("PortStatistics");
  $run_stats_start_time = time();
  if ( &PortStatistics( $prev_ref, $last_ref, $fh ) )               { $rflag = 1; }
  #
  debug_message("DriveStatistics");
  $run_stats_start_time = time();
  if ( &DriveStatistics( $prev_ref, $last_ref, $fh ) )              { $rflag = 1; }
  #
  debug_message("MDiskStatistics");
  $run_stats_start_time = time();
  if ( &MDiskStatistics( $prev_ref, $last_ref, $fh ) )              { $rflag = 1; }
  #
  debug_message("NodeCacheStatistics");
  $run_stats_start_time = time();
  if ( &NodeCacheStatistics( $prev_ref, $last_ref, $fh ) )          { $rflag = 1; }
  #
  debug_message("MDiskGroupCapacityStatistics");
  $run_stats_start_time = time();
  if ( &MDiskGroupCapacityStatistics( $prev_ref, $last_ref, $fh ) ) { $rflag = 1; }
  $run_stats{common_proctime} = time() - $run_stats_start_time;
  #
  # VDisk Statistics
  debug_message("VDiskStatistics");
  if ( $debug ) { &log_process_state(101); }
  $run_stats_start_time = time();
  if ( &VDiskPrintHeader( $prev_ref, $last_ref, $fh ) )                         { $rflag = 1; }
  if ( &VDiskStatistics( $prev_ref, $last_ref, $fh, $vdsk_list ) )              { $rflag = 1; }
  $run_stats{vdisk_proctime} = time() - $run_stats_start_time;
  #
  # VDiskCache Statistics
  debug_message("VDiskCacheStatistics");
  if ( $debug ) { &log_process_state(102); }
  $run_stats_start_time = time();
  if ( &VDiskCachePrintHeader( $prev_ref, $last_ref, $fh ) )                    { $rflag = 1; }
  if ( &VDiskCacheStatistics( $prev_ref, $last_ref, $fh, $vdsk_list ) )         { $rflag = 1; }
  $run_stats{vdiskcache_proctime} = time() - $run_stats_start_time;
  #
  $run_stats{overall_proctime} = time() - $run_stats{overall_starttime};
  if ( $debug ) { &log_process_state(110); }
  message("Count Performance Statistic Data - DONE");
  message("Count Performance Statistic Data Statistic" .
    " - Overall: "     . $run_stats{overall_proctime} .
    " - Common: "      . $run_stats{common_proctime} .
    " - Vdisk: "       . $run_stats{vdisk_proctime} .
    " - VdiskCache: "  . $run_stats{vdiskcache_proctime}
    );

  # Release memory
  ClearAccumData();

  # Invalid data - close and remove output file
  # Close output file
  close($fh);
  if ($rflag) {
    close($fh);
    system("$cmd_rm '${out_perf_file}.tmp'");
    return SVCPRF201W;
  }
  if ( not -f ${out_perf_file} . ".tmp" ) { return; }
  debug_message("Rename file from name: " . $out_perf_file . ".tmp" . " to name: " . $out_perf_file );
  $ret = system("$cmd_mv '${out_perf_file}.tmp' '${out_perf_file}'");
  if ($ret) { error("Couldn't rename file ${out_perf_file}.tmp."); return; }
}

sub CountPerfDataMultiproc {
  my ( $out_perf_file, $prev_ref, $last_ref, $config_ref, $dbg, $nofc, $vdsk_list, $div, $logger_ref ) = @_;
  $cfg_ref      = $config_ref;
  $mdiskgrp_cap = $cfg_ref->{svc_pool};
  if ( defined $dbg ) { $debug = $dbg; }
  if ( defined $nofc ) { $nofcsnapshot = $nofc; }
  if ( defined $logger_ref ) {  $logger = $logger_ref; }
  $xormonNG = ( $ENV{XormonNG} ) ? $ENV{XormonNG} : 0;
  my $timeout;
  my %run_stats;
  my @prev_nodes = keys( %{ $prev_ref->{svc_node} } );
  my @last_nodes = keys( %{ $last_ref->{svc_node} } );
  debug_message( "Node list: " . join( " ", @last_nodes ) );
  debug_message( "Previos data time: " . $prev_ref->{svc_node}->{ $prev_nodes[0] }->{timestamp} );
  debug_message( "Last data time:    " . $last_ref->{svc_node}->{ $last_nodes[0] }->{timestamp} );
  debug_message( "Storage Timezone:  " . $cfg_ref->{svc_system}->{'time_zone'} );

  # Count and print data
  #
  # Parent server
  #
  message("Count Performance Statistic Data - START");
  if ( $debug ) { &log_process_state(100); }
  $run_stats{overall_starttime} = time();
  #
  #my @servers  = qw(CommonStatistics VDiskStatistics VDiskCacheStatistics);
  my @servers;
  if ( $div == 1 ) {
      @servers  = (
        { "name" => "CommonStatistics" },
        { "name" => "VDiskStatistics", "vdsk_list" => $vdsk_list },
        { "name" => "VDiskCacheStatistics", "vdsk_list" => $vdsk_list }
      );
  }
  else {
    @servers  = ( { "name" => "CommonStatistics" } );
    my $maxvol = sprintf( "%.0f", scalar( keys( %{$vdsk_list} ) ) / $div )    ;
    message( "Divisor: " . $div . "  One server num. volumes: " . $maxvol );
    my $ind = 0;
    my $lvol = {};
    my $nvol = 0;
    foreach my $vid ( sort( keys( %{$vdsk_list} ) ) ) {
      $lvol->{$vid} = 1;
      $nvol++;
      if ( $nvol > $maxvol + 1 ) {
        $ind++;
        push( @servers,  { "name" => "VDiskStatistics." . $ind, "vdsk_list" => $lvol } );
        push( @servers,  { "name" => "VDiskCacheStatistics." . $ind, "vdsk_list" => $lvol } );
        if ( $ind >= $div ) { last; }
        my %h;
        $lvol = \%h;
        $nvol = 0;
      }
    }
    $ind++;
    push( @servers,  { "name" => "VDiskStatistics." . $ind, "vdsk_list" => $lvol } );
    push( @servers,  { "name" => "VDiskCacheStatistics." . $ind, "vdsk_list" => $lvol } );
  }

  my @parent;
  my @children = {};
  foreach my $server (@servers) {
    my $proc = fork;
    if ( not defined $proc ) { error( "Fork failed: $!", 101 ); exit 101; }
    if ($proc) {
      # Parent
      push( @parent, "$proc" );
    }
    else {
      message( sprintf( "[%s,%s] Start child process: %s", getppid(), $$, $server->{name} ) );
      &childsrv( $server, $prev_ref, $last_ref, $out_perf_file );
      exit(0);
    }
  }

  # parent waits until all child processes have finished
  &message("[$$] Parent process");
  if ( not defined($timeout) or $timeout eq '' ) {
    $timeout = 900;    # previous default 360 was not enough, changed in 2.30 to 600
  }
  else {
    $timeout = $timeout + 600;    # same as above, originally there was 60
  }

  foreach my $pid (@parent) {
    eval {
      local $SIG{ALRM} = sub { &error( "Child process died in SIG ALRM", 203 ); kill( 'TERM', "-" . $$ ); exit 203; };
      debug_message( sprintf( "[%s] Parent process: Set alarm with timeout: %d", $$, $timeout ) );
      alarm( $timeout );
      # Waiting for childs ends.
      debug_message( "[$$] Parent process: Waiting to all child processes done." );
      waitpid( $pid, 0 );
      alarm(0);
    };
    if ( $@ =~ /die in SIGALRM/ ) {
      my $index    = -1;
      foreach my $proc (@parent) {
        $index++;
        error( "Process: $index timed out after: $timeout seconds " . __FILE__ . ":" . __LINE__ );
        kill -15, $proc;
        waitpid( $proc, 0 );
      }
    }
  }


  &message("[$$] All child processes done!");
  if ( $debug ) { &log_process_state(110); }

  #
  $run_stats{overall_proctime} = time() - $run_stats{overall_starttime};
  #
  message("Count Performance Statistic Data - DONE");
  message("Count Performance Statistic Data Statistic - Overall: "     . $run_stats{overall_proctime} );

  # Create performace output file
  #
  message( "Create performance output file: " . $out_perf_file . ".tmp" );
  # Open output file
  if ( -e $out_perf_file . ".tmp" ) {
    if ( not unlink( $out_perf_file . ".tmp" ) ) { error( "Cannot delete file: " . $out_perf_file . ".tmp" ); }
  }
  open( my $out_perf_fh, ">", $out_perf_file . ".tmp" ) || error( "Couldn't open file " . $out_perf_file . ".tmp") && return "";

  # Copy child server files
  my @child_files;
  # CommonStatistics
  my $child_out_file = $out_perf_file . ".CommonStatistics";
  if ( -r $child_out_file ) {
    open( my $child_fh, "<", $child_out_file ) || error( "Couldn't open file " . $child_out_file ) && return "";
    debug_message( "Copy child process output file " . $child_out_file . " to file " . $out_perf_file . ".tmp" );
    while ( my $line = <$child_fh> ) {
      print $out_perf_fh ( $line );
    }
    print $out_perf_fh ( "\n" );
    close( $child_fh );
    if ( -e $child_out_file ) {
      if ( not unlink( $child_out_file ) ) { error( "Cannot delete file: " . $child_out_file ); }
    }
  }

  # VDiskStatistics
  &VDiskPrintHeader( $prev_ref, $last_ref, $out_perf_fh );
  my $file_expr = $out_perf_file . ".VDiskStatistics*";
  @child_files = (`$cmd_ls $file_expr`);
  foreach $child_out_file ( @child_files ) {
    chomp($child_out_file);
    if ( -r $child_out_file ) {
      open( my $child_fh, "<", $child_out_file ) || error( "Couldn't open file " . $child_out_file ) && return "";
      debug_message( "Copy child process output file " . $child_out_file . " to file " . $out_perf_file . ".tmp" );
      while ( my $line = <$child_fh> ) {
        print $out_perf_fh ( $line );
      }
      close( $child_fh );
      if ( -e $child_out_file ) {
        if ( not unlink( $child_out_file ) ) { error( "Cannot delete file: " . $child_out_file ); }
      }
    }
  }

  # VDiskCacheStatistics
  &VDiskCachePrintHeader( $prev_ref, $last_ref, $out_perf_fh );
  $file_expr = $out_perf_file . ".VDiskCacheStatistics*";
  @child_files = (`$cmd_ls $file_expr`);
  foreach $child_out_file ( @child_files ) {
    chomp($child_out_file);
    if ( -r $child_out_file ) {
      open( my $child_fh, "<", $child_out_file ) || error( "Couldn't open file " . $child_out_file ) && return "";
      debug_message( "Copy child process output file " . $child_out_file . " to file " . $out_perf_file . ".tmp" );
      while ( my $line = <$child_fh> ) {
        print $out_perf_fh ( $line );
      }
      close( $child_fh );
      if ( -e $child_out_file ) {
        if ( not unlink( $child_out_file ) ) { error( "Cannot delete file: " . $child_out_file ); }
      }
    }
  }


  # Invalid data - close and remove output file
  # Close output file
  close( $out_perf_fh );
  if ( not -f $out_perf_file . ".tmp" ) { return; }
  debug_message("Rename output file from name: " . $out_perf_file . ".tmp" . " to name: " . $out_perf_file );
  if ( not rename( $out_perf_file . ".tmp", $out_perf_file) ) { error("Couldn't rename file " . $out_perf_file . ".tmp"); return; }
  return;
}


sub childsrv {
  my ( $srv, $prev_ref, $last_ref, $file_name ) = @_;
  my $rflag = 0;
  my $ppid = getppid();
  my $timeout;

  if ( not defined $timeout or $timeout eq '' ) {
    $timeout = 360;
  }
  else {
    $timeout = $timeout + 60;
  }

  # set alarm to make sure it does not hang
  eval {
    local $SIG{ALRM} = sub { my $ppid = getppid(); &error( sprintf( "[%s,%s] Child process: %s - died in SIG ALRM", $ppid, $$, $srv->{name} ), 204 ); kill( 'TERM', "-" . $$ ); exit 204; };
    debug_message( sprintf( "[%s,%s] Child process: %s - Set alarm with timeout: %d", $ppid, $$, $srv->{name}, $timeout ) );
    alarm($timeout);

    debug_message( sprintf( "[%s,%s] Child process: %s - START", $ppid, $$, $srv->{name} ) );
    # Open output file
    open( my $out_fh, ">", ${file_name} . "." . $srv->{name} ) || error( "Couldnt open file " . $file_name . "." . $srv->{name} ) && return "";
    if ( $srv->{name} eq "CommonStatistics" ) {
      if ( $debug ) { &log_process_state(101); }
      #
      debug_message( sprintf( "[%s,%s] Child process: %s - %s", $ppid, $$, $srv->{name}, "CPUNodeStatistics" ) );
      if ( &CPUNodeStatistics( $prev_ref, $last_ref, $out_fh ) )            { $rflag = 1; }
      #
      debug_message( sprintf( "[%s,%s] Child process: %s - %s", $ppid, $$, $srv->{name}, "CPUCoreStatistics") );
      if ( &CPUCoreStatistics( $prev_ref, $last_ref, $out_fh ) )            { $rflag = 1; }
      #
      debug_message( sprintf( "[%s,%s] Child process: %s - %s", $ppid, $$, $srv->{name}, "NodeNodeStatistics") );
      if ( &NodeNodeStatistics( $prev_ref, $last_ref, $out_fh ) )           { $rflag = 1; }
      #
      debug_message( sprintf( "[%s,%s] Child process: %s - %s", $ppid, $$, $srv->{name}, "PortStatistics") );
      if ( &PortStatistics( $prev_ref, $last_ref, $out_fh ) )               { $rflag = 1; }
      #
      debug_message( sprintf( "[%s,%s] Child process: %s - %s", $ppid, $$, $srv->{name}, "DriveStatistics") );
      if ( &DriveStatistics( $prev_ref, $last_ref, $out_fh ) )              { $rflag = 1; }
      #
      debug_message( sprintf( "[%s,%s] Child process: %s - %s", $ppid, $$, $srv->{name}, "MDiskStatistics") );
      if ( &MDiskStatistics( $prev_ref, $last_ref, $out_fh ) )              { $rflag = 1; }
      #
      debug_message( sprintf( "[%s,%s] Child process: %s - %s", $ppid, $$, $srv->{name}, "NodeCacheStatistics") );
      if ( &NodeCacheStatistics( $prev_ref, $last_ref, $out_fh ) )          { $rflag = 1; }
      #
      debug_message( sprintf( "[%s,%s] Child process: %s - %s", $ppid, $$, $srv->{name}, "MDiskGroupCapacityStatistics") );
      if ( &MDiskGroupCapacityStatistics( $prev_ref, $last_ref, $out_fh ) ) { $rflag = 1; }
    }
    elsif ( $srv->{name} =~ /^VDiskStatistics/ ) {
      if ( $debug ) { &log_process_state(102); }
      #
      debug_message( sprintf( "[%s,%s] Child process: %s - %s - %d", $ppid, $$, $srv->{name}, "VDiskStatistics", scalar( keys( %{$srv->{vdsk_list}} ) ) ) );
      if ( &VDiskStatistics( $prev_ref, $last_ref, $out_fh, $srv->{vdsk_list} ) )              { $rflag = 1; }
    }
    elsif ( $srv->{name} =~ /^VDiskCacheStatistics/ ) {
      if ( $debug ) { &log_process_state(103); }
      #
      debug_message( sprintf( "[%s,%s] Child process: %s - %s - %d", $ppid, $$, $srv->{name}, "VDiskCacheStatistics", scalar( keys( %{$srv->{vdsk_list}} ) ) ) );
      if ( &VDiskCacheStatistics( $prev_ref, $last_ref, $out_fh, $srv->{vdsk_list} ) )              { $rflag = 1; }
    }
    close( $out_fh );
    debug_message( sprintf( "[%s,%s] Child process: %s - DONE (%d)", $ppid, $$, $srv->{name}, $rflag ) );
    if ( $debug ) { &log_process_state(110); }
    if ($rflag && -e $file_name . "." . $srv->{name} ) {
      if ( not unlink( $file_name . "." . $srv->{name} ) ) { error( "Cannot delete file: " . $file_name . "." . $srv->{name} ); }
      exit SVCPRF201W;
    }
    #
    # end of alarm
    debug_message( sprintf( "[%s,%s] Child process: %s - Disable alarm", $ppid, $$, $srv->{name} ) );
    alarm(0);
  };
  exit 0;    # Ends the child process.
}



###############################################################################
#
# CPUNodeStatistics
#
# 1. Called by CountData
#
###############################################################################
sub CPUNodeStatistics {
  my ( $prev_data_ref, $last_data_ref, $fh ) = @_;
  my @nodes = keys( %{ $prev_data_ref->{svc_node} } );
  #
  my $p_time   = $prev_data_ref->{svc_node}->{ $nodes[0] }->{timestamp};
  my $l_time   = $last_data_ref->{svc_node}->{ $nodes[0] }->{timestamp};
  my $interval = str2time($l_time) - str2time($p_time);
  #
  print $fh "\nCPU-Node Level Statistics\n";
  print $fh "\tInterval Start:   ", $p_time,   "\n";
  print $fh "\tInterval End:     ", $l_time,   "\n";
  print $fh "\tInterval Length:  ", $interval, " seconds\n";
  print $fh "\tStorage Timezone: ", $cfg_ref->{svc_system}->{'time_zone'}, "\n";
  print $fh "---------------------\n";
  #
  foreach my $node ( sort(@nodes) ) {
    my $ptm = $prev_data_ref->{svc_node}->{$node}->{timestamp};
    my $ltm = $last_data_ref->{svc_node}->{$node}->{timestamp};
    my $int = str2time($ltm) - str2time($ptm);
    if ( $int <= 0 ) {
      &warning("Interval lengt is <= 0 for CPU-Node Level Statistic. Time: $ltm. Node: $node.");
      return SVCPRF202W;
    }
    my $szunit    = &GetSizeUnits( $prev_data_ref->{svc_node}->{$node}->{sizeUnits} );
    my $tmunit    = &GetTimeUnits( $prev_data_ref->{svc_node}->{$node}->{timeUnits} );
    my $pdata_ref = \@{ $prev_data_ref->{svc_node}->{$node}->{cpu} };
    my $ldata_ref = \@{ $last_data_ref->{svc_node}->{$node}->{cpu} };

    &CPUNodeDiff( $ldata_ref->[0], $pdata_ref->[0], $int, $node, $szunit, $tmunit, $l_time );
  }
  &CPUNodePrint( $fh );
  undef %{$cpunode_accum};
  return 0;
}

sub GetCPUNodeData {
  my ( $d, $d_ref ) = @_;
  foreach my $a ( @{$d_ref} ) {
    if ( $d == $a->{id} ) {
      return \%{$a};
    }
  }
}

sub CPUNodeDiff {
  my ( $l, $p, $int, $node, $szu, $tmu, $tm ) = @_;
  #
  my %a;
  $cpunode_accum->{$node} = \%a;
  my @keylist = keys( %{$p} );
  foreach my $var (@keylist) {
    if   ( ( $l->{$var} - $p->{$var} ) >= 0 ) { $a{$var} = $l->{$var} - $p->{$var}; }
    else                                      { $a{$var} = $l->{$var}; }
  }
  $a{time}     = $tm;
  $a{interval} = $int;
  $a{node}     = $node;
  $a{timeunit} = $tmu;
  $a{sizeunit} = $szu;
}

sub CPUNodePrint {
  my $fh = shift;

  # CPU Core,Time,Interval,
  # Node,CPU Core ID,
  # CPU Utilization - System $PCENT,CPU Utilization - Compression $PCENT,
  print $fh "Node,Time,Interval,CPU Busy,CPU Limited,CPU Utilization - System,CPU Utilization - Compression,\n";
  my @nodes = keys( %{$cpunode_accum} );
  foreach my $nod ( sort (@nodes) ) {
    my ( $ttps, $trps );
    my $p = $cpunode_accum->{$nod};
    #
    if ( ! exists $p->{comp} ) { $p->{comp} = 0 }  # not in IOSTATS 8.6.3 and up
    if ( exists $p->{time} && exists $p->{interval} && exists $p->{busy} && exists $p->{limited} && exists $p->{system} ) {
      printf $fh (
        "%s,%s,%d,%.3f,%.3f,%.3f,%.3f,\n",
        $nod,                               $p->{time}, $p->{interval},
        $p->{busy} / $p->{interval} / 10,   $p->{limited} / $p->{interval} / 10,
        $p->{system} / $p->{interval} / 10, $p->{comp} / $p->{interval} / 10,
      );
    }
    else {
      print STDERR ( "Error: Some required items are missing!" . __FILE__ . ":" . __LINE__ . "\n" );
      print STDERR Dumper $p;
    }
  }

}

###############################################################################
#
# CPUCoreStatistics
#
# 1. Called by CountData
#
###############################################################################
sub CPUCoreStatistics {
  my ( $prev_data_ref, $last_data_ref, $fh ) = @_;
  my @nodes = keys( %{ $prev_data_ref->{svc_node} } );
  #
  my $p_time   = $prev_data_ref->{svc_node}->{ $nodes[0] }->{timestamp};
  my $l_time   = $last_data_ref->{svc_node}->{ $nodes[0] }->{timestamp};
  my $interval = str2time($l_time) - str2time($p_time);
  #
  print $fh "\nCPU-Core Level Statistics\n";
  print $fh "\tInterval Start:   ", $p_time,   "\n";
  print $fh "\tInterval End:     ", $l_time,   "\n";
  print $fh "\tInterval Length:  ", $interval, " seconds\n";
  print $fh "\tStorage Timezone: ", $cfg_ref->{svc_system}->{'time_zone'}, "\n";
  print $fh "---------------------\n";
  #
  foreach my $node ( sort(@nodes) ) {
    my $ptm = $prev_data_ref->{svc_node}->{$node}->{timestamp};
    my $ltm = $last_data_ref->{svc_node}->{$node}->{timestamp};
    my $int = str2time($ltm) - str2time($ptm);
    if ( $int <= 0 ) {
      &warning("Interval lengt is <= 0 for CPU-Core Level Statistic. Time: $ltm. Node: $node.");
      return SVCPRF203W;
    }
    my $szunit    = &GetSizeUnits( $prev_data_ref->{svc_node}->{$node}->{sizeUnits} );
    my $tmunit    = &GetTimeUnits( $prev_data_ref->{svc_node}->{$node}->{timeUnits} );
    my $pdata_ref = \@{ $prev_data_ref->{svc_node}->{$node}->{cpu_core} };
    my $ldata_ref = \@{ $last_data_ref->{svc_node}->{$node}->{cpu_core} };

    my $cores = &GetCPUCoreList($pdata_ref);
    foreach my $rec ( @{$cores} ) {
      my $precdata_ref = 0;
      my $lrecdata_ref = 0;
      $precdata_ref = &GetCPUCoreData( $rec, $pdata_ref );
      $lrecdata_ref = &GetCPUCoreData( $rec, $ldata_ref );
      if ( $precdata_ref == 0 || $lrecdata_ref == 0 ) {
        &warning("Data for CPU-Core $rec not valid. Continue.");
        next;
      }
      &CPUCoreDiff( $lrecdata_ref, $precdata_ref, $int, $node, $szunit, $tmunit, $l_time );
    }
  }
  &CPUCorePrint( $fh );
  undef %{$cpucore_accum};
  return 0;
}

sub GetCPUCoreList {
  my ($p_ref) = @_;
  my $d;
  foreach my $a ( @{$p_ref} ) {
    push( @{$d}, $a->{id} );
  }
  return $d;
}

sub GetCPUCoreData {
  my ( $d, $d_ref ) = @_;
  foreach my $a ( @{$d_ref} ) {
    if ( $d == $a->{id} ) {
      return \%{$a};
    }
  }
}

sub CPUCoreDiff {
  my ( $l, $p, $int, $node, $szu, $tmu, $tm ) = @_;
  my $id = $p->{id};
  #

  my %a;
  $cpucore_accum->{ $node . "_core" . sprintf( "%02d", $id ) } = \%a;
  my @keylist = keys( %{$p} );
  foreach my $var (@keylist) {
    if   ( $var eq "id" )                     { $a{$var} = $l->{$var}; next; }
    if   ( ( $l->{$var} - $p->{$var} ) >= 0 ) { $a{$var} = $l->{$var} - $p->{$var}; }
    else                                      { $a{$var} = $l->{$var}; }
  }
  $a{time}     = $tm;
  $a{interval} = $int;
  $a{node}     = $node;
  $a{timeunit} = $tmu;
  $a{sizeunit} = $szu;
}

sub CPUCorePrint {
  my $fh = shift;

  # CPU Core,Time,Interval,
  # Node,CPU Core ID,
  # CPU Utilization - System $PCENT,CPU Utilization - Compression $PCENT,
  print $fh "CPU Core,Time,Interval,Node,CPU Core ID,CPU Utilization - System,CPU Utilization - Compression,\n";
  my @cores = keys( %{$cpucore_accum} );
  foreach my $cor ( sort (@cores) ) {
    my ( $ttps, $trps );
    my $p = $cpucore_accum->{$cor};
    #
    if ( ! exists $p->{comp} ) { $p->{comp} = 0 }  # not in IOSTATS 8.6.3 and up
    if ( exists $p->{time} && exists $p->{interval} && exists $p->{node} && exists $p->{id} && exists $p->{system} ) {
      printf $fh (
        "%s,%s,%d,%s,%d,%.3f,%.3f,\n",
        $cor,                               $p->{time}, $p->{interval},
        $p->{node},                         $p->{id},
        $p->{system} / $p->{interval} / 10, $p->{comp} / $p->{interval} / 1000000,
      );
    }
    else {
      print STDERR ( "Error: Some required items are missing!" . __FILE__ . ":" . __LINE__ . "\n" );
      print STDERR Dumper $p;
    }
  }

}

###############################################################################
#
# NodeNodeStatistics
#
# 1. Called by CountData
#
###############################################################################

sub NodeNodeStatistics {
  my ( $prev_data_ref, $last_data_ref, $fh ) = @_;

  # Node to Node Level Statistics
  #   Interval Start:   2012-04-25 11:01:00 GMT+01:00
  #   Interval End:     2012-04-25 11:06:00 GMT+01:00
  #   Interval Length:  300 seconds
  #---------------------
  my @nodes = keys( %{ $prev_data_ref->{svc_node} } );
  #
  my $p_time   = $prev_data_ref->{svc_node}->{ $nodes[0] }->{timestamp};
  my $l_time   = $last_data_ref->{svc_node}->{ $nodes[0] }->{timestamp};
  my $interval = str2time($l_time) - str2time($p_time);
  #
  print $fh "\nNode to Node Level Statistics\n";
  print $fh "\tInterval Start:   ", $p_time,   "\n";
  print $fh "\tInterval End:     ", $l_time,   "\n";
  print $fh "\tInterval Length:  ", $interval, " seconds\n";
  print $fh "\tStorage Timezone: ", $cfg_ref->{svc_system}->{'time_zone'}, "\n";
  print $fh "---------------------\n";
  #
  foreach my $node ( sort(@nodes) ) {
    my $ptm = $prev_data_ref->{svc_node}->{$node}->{timestamp};
    my $ltm = $last_data_ref->{svc_node}->{$node}->{timestamp};
    my $int = str2time($ltm) - str2time($ptm);
    if ( $int <= 0 ) {
      &warning("Interval lengt is <= 0 for Node to Node Level Statistic. Time: $ltm. Node: $node.");
      return SVCPRF204W;
    }
    my $szunit    = &GetSizeUnits( $prev_data_ref->{svc_node}->{$node}->{sizeUnits} );
    my $tmunit    = &GetTimeUnits( $prev_data_ref->{svc_node}->{$node}->{timeUnits} );
    my $pdata_ref = \@{ $prev_data_ref->{svc_node}->{$node}->{node} };
    my $ldata_ref = \@{ $last_data_ref->{svc_node}->{$node}->{node} };

    my $reclist = &GetNodeNodeList($pdata_ref);
    foreach my $rec ( @{$reclist} ) {
      my $precdata_ref = 0;
      my $lrecdata_ref = 0;
      $precdata_ref = &GetNodeNodeData( $rec, $pdata_ref );
      $lrecdata_ref = &GetNodeNodeData( $rec, $ldata_ref );
      if ( $precdata_ref == 0 || $lrecdata_ref == 0 ) {
        &warning("Data for Node $rec not valid. Continue.");
        next;
      }
      &NodeNodeDiff( $lrecdata_ref, $precdata_ref, $int, $node, $szunit, $tmunit, $l_time );
    }
  }
  &NodeNodePrint( $fh );
  undef %{$nodenode_accum};
  return 0;
}

sub GetNodeNodeList {
  my ($p_ref) = @_;
  my $d;
  foreach my $a ( @{$p_ref} ) {
    push( @{$d}, $a->{id} );
  }
  return $d;
}

sub GetNodeNodeData {
  my ( $d, $d_ref ) = @_;
  foreach my $a ( @{$d_ref} ) {
    if ( $d eq $a->{id} ) {
      return \%{$a};
    }
  }
}

sub NodeNodeDiff {
  my ( $l, $p, $int, $node, $szu, $tmu, $tm ) = @_;
  my ( $ro, $wo, $rb, $wb, $rops, $wops, $rbps, $wbps, $rl, $wl, $xl );
  #
  my %a;
  $nodenode_accum->{ $node . "_" . $p->{cluster} . "_" . $p->{id} } = \%a;
  my @keylist = keys( %{$p} );
  foreach my $var (@keylist) {
    if ( $var eq "cluster"
      or $var eq "cluster_id"
      or $var eq "type_id"
      or $var eq "id"
      or $var eq "node_id" )
    {
      if   ( defined $l->{$var} ) { $a{$var} = $l->{$var}; }
      else                        { $a{$var} = ""; }
      next;
    }
    if ( defined $l->{$var} && defined $p->{$var} ) { $a{$var} = DiffCalc( $l->{$var}, $p->{$var}, "Node: " . $node . " var: " . $var ); }
    else                                            { $a{$var} = 0; }
  }
  $a{time}     = $tm;
  $a{interval} = $int;
  $a{node}     = $node;
  $a{timeunit} = $tmu;
  $a{sizeunit} = $szu;
}

sub NodeNodePrint {
  my $fh = shift;

  # Node,Time,Interval (s),
  # Read IO Rate (IO/s),Write IO Rate (IO/s),Total IO Rate (IO/s),
  # Read Data Rate (KB/s),Write Data Rate,Total Data Rate,
  # Read Transfer Size (kB),Write Transfer Size (kB),Overall Transfer Size (kB),
  # Receive latency excluding inbound queue time (ms),Send latency excluding outbound queue time (ms),Overall latency excluding queue time (ms),
  # Receive latency including inbound queue time (ms),Send latency including outbound queue time (ms),Overall latency including queue time (ms),
  # Node,Remote Cluster,Remote Node,
  print $fh "Node,Time,Interval (s),Read IO Rate (IO/s),Write IO Rate (IO/s),Total IO Rate (IO/s),Read Data Rate (KB/s),Write Data Rate (KB/s),Total Data Rate (KB/s),Read Transfer Size (kB),Write Transfer Size (kB),Overall Transfer Size (kB),Receive latency excluding inbound queue time (ms),Send latency excluding outbound queue time (ms),Overall latency excluding queue time (ms),Receive latency including inbound queue time (ms),Send latency including outbound queue time (ms),Overall latency including queue time (ms),Node,Remote Cluster,Remote Node,\n";
  my @idlist = keys( %{$nodenode_accum} );
  foreach my $id ( sort (@idlist) ) {
    my ( $rtpo, $wtpo, $repo, $wepo, $rqpo, $wqpo );
    my $p = $nodenode_accum->{$id};
    #
    if ( $p->{ro} > 0 ) {
      $rtpo = $p->{rb} * $p->{sizeunit} / 1024 / $p->{ro};
      $repo = $p->{re} * $p->{sizeunit} / $p->{ro};
      $rqpo = $p->{rq} * $p->{sizeunit} / $p->{ro};
    }
    else {
      $rtpo = 0;
      $repo = 0;
      $rqpo = 0;
    }
    if ( $p->{wo} > 0 ) {
      $wtpo = $p->{wb} * $p->{sizeunit} / 1024 / $p->{wo};
      $wepo = $p->{we} * $p->{sizeunit} / $p->{wo};
      $wqpo = $p->{wq} * $p->{sizeunit} / $p->{wo};
    }
    else {
      $wtpo = 0;
      $wepo = 0;
      $wqpo = 0;
    }
    printf $fh (
      "%s,%s,%d,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%s,%s,%s,\n",
      $id,                                               $p->{time}, $p->{interval},
      $p->{ro} / $p->{interval},                         $p->{wo} / $p->{interval}, ( $p->{ro} + $p->{wo} ) / $p->{interval},
      $p->{rb} * $p->{sizeunit} / 1024 / $p->{interval}, $p->{wb} * $p->{sizeunit} / 1024 / $p->{interval}, ( $p->{rb} + $p->{wb} ) * $p->{sizeunit} / 1024 / $p->{interval},
      $rtpo,                                             $wtpo, ( $rtpo + $wtpo ) / 2,
      $repo,                                             $wepo, ( $repo + $wepo ) / 2,
      $rqpo,                                             $wqpo, ( $rqpo + $wqpo ) / 2,
      $p->{node},                                        $p->{cluster}, $p->{id},
    );
  }

}

###############################################################################
#
# NodeCacheStatistics
#
# 1. Called by CountData
#
###############################################################################

sub NodeCacheStatistics {
  my ( $prev_data_ref, $last_data_ref, $fh ) = @_;

  # Node Cache Level Statistics
  #   Interval Start:   2012-04-25 11:01:00 GMT+01:00
  #   Interval End:     2012-04-25 11:06:00 GMT+01:00
  #   Interval Length:  300 seconds
  #---------------------
  my @nodes = keys( %{ $prev_data_ref->{svc_node} } );
  #
  my $p_time   = $prev_data_ref->{svc_node}->{ $nodes[0] }->{timestamp};
  my $l_time   = $last_data_ref->{svc_node}->{ $nodes[0] }->{timestamp};
  my $interval = str2time($l_time) - str2time($p_time);
  #
  print $fh "\nNode Cache Level Statistics\n";
  print $fh "\tInterval Start:   ", $p_time,   "\n";
  print $fh "\tInterval End:     ", $l_time,   "\n";
  print $fh "\tInterval Length:  ", $interval, " seconds\n";
  print $fh "\tStorage Timezone: ", $cfg_ref->{svc_system}->{'time_zone'}, "\n";
  print $fh "---------------------\n";
  #
  foreach my $node ( sort(@nodes) ) {
    my $ptm = $prev_data_ref->{svc_node}->{$node}->{timestamp};
    my $ltm = $last_data_ref->{svc_node}->{$node}->{timestamp};
    my $int = str2time($ltm) - str2time($ptm);
    if ( $int <= 0 ) {
      &warning("Interval lengt is <= 0 for Node Cache Level Statistic. Time: $ltm. Node: $node.");
      return SVCPRF205W;
    }
    my $szunit    = &GetSizeUnits( $prev_data_ref->{svc_node}->{$node}->{sizeUnits} );
    my $tmunit    = &GetTimeUnits( $prev_data_ref->{svc_node}->{$node}->{timeUnits} );
    my $uca_ref = \@{ $last_data_ref->{svc_node}->{$node}->{uca} };
    my $lca_ref = \@{ $last_data_ref->{svc_node}->{$node}->{lca} };
    &NodeCacheDiff( $uca_ref->[0], $lca_ref->[0], $int, $node, $szunit, $tmunit, $l_time );
  }
  &NodeCachePrint( $fh );
  undef %{$nodecache_accum};
  return 0;
}

sub NodeCacheDiff {
  my ( $uca, $lca, $int, $node, $szu, $tmu, $tm ) = @_;
  #
  my %a;
  $nodecache_accum->{$node} = \%a;

  # Upper cache ... cau_(r,dcn,dav,teav,wt,d,ri,tsav,wh,wi,rh,tav,ft,scn,v,m,pp,fw,sav)
  foreach my $var (qw(rfav rfmx rfmn wfav wfmx wfmn dcn scn pcn)) {
    if   ( defined $uca->{ca}->[0]->{$var} ) { $a{ 'uca_' . $var } = $uca->{ca}->[0]->{$var}; }
    else                                   { $a{ 'uca_' . $var } = 0; }
  }
  foreach my $var (qw(dav dmx dmn sav smx smn pav pmx pmn)) {
    if   ( defined $uca->{ca}->[0]->{$var} ) { $a{ 'uca_' . $var } = $uca->{ca}->[0]->{$var} / 1000; }
    else                                   { $a{ 'uca_' . $var } = 0; }
  }
  # Lower cache ... cau_(r,dcn,dav,teav,wt,d,ri,tsav,wh,wi,rh,tav,ft,scn,v,m,pp,fw,sav)
  foreach my $var (qw(rfav rfmx rfmn wfav wfmx wfmn dcn scn pcn)) {
    if   ( defined $lca->{ca}->[0]->{$var} ) { $a{ 'lca_' . $var } = $lca->{ca}->[0]->{$var}; }
    else                                   { $a{ 'lca_' . $var } = 0; }
  }
  foreach my $var (qw(dav dmx dmn sav smx smn pav pmx pmn)) {
    if   ( defined $lca->{ca}->[0]->{$var} ) { $a{ 'lca_' . $var } = $lca->{ca}->[0]->{$var} / 1000; }
    else                                   { $a{ 'lca_' . $var } = 0; }
  }
  $a{time}     = $tm;
  $a{interval} = $int;
  $a{node}     = $node;
  $a{timeunit} = $tmu;
  $a{sizeunit} = $szu;
}

sub NodeCachePrint {
  my $fh = shift;

  # Node,Time,Interval (s),
  # cvb = Total cache usage (byte),cmb = Write cache usage (byte),

  my @idlist = keys( %{$nodecache_accum} );
  my @hdr_fullness   = qw(uca_rfav uca_rfmx uca_rfmn uca_wfav uca_wfmx uca_wfmn lca_rfav lca_rfmx lca_rfmn lca_wfav lca_wfmx lca_wfmn);
  my @hdr_latency    = qw(uca_dav uca_dmx uca_dmn uca_sav uca_smx uca_smn uca_pav uca_pmx uca_pmn lca_dav lca_dmx lca_dmn lca_sav lca_smx lca_smn lca_pav lca_pmx lca_pmn);
  my @hdr_iocount    = qw(uca_dcn uca_scn uca_pcn lca_dcn lca_scn lca_pcn);
  print $fh "Node,Time,Interval (s),";
  print $fh "Total Read Cache Fullness Average (%),Total Read Cache Fullness Maximum (%),Total Read Cache Fullness Minimum (%),";
  print $fh "Total Write Cache Fullness Average (%),Total Write Cache Fullness Maximum (%),Total Write Cache Fullness Minimum (%),";
  print $fh "Upper Read Cache Fullness Average (%),Upper Read Cache Fullness Maximum (%),Upper Read Cache Fullness Minimum (%),";
  print $fh "Upper Write Cache Fullness Average (%),Upper Write Cache Fullness Maximum (%),Upper Write Cache Fullness Minimum (%),";
  print $fh "Lower Read Cache Fullness Average (%),Lower Read Cache Fullness Maximum (%),Lower Read Cache Fullness Minimum (%),";
  print $fh "Lower Write Cache Fullness Average (%),Lower Write Cache Fullness Maximum (%),Lower Write Cache Fullness Minimum (%),";
  print $fh "Upper Cache to Disk Latency Average (ms),Upper Cache to Disk Latency Maximum (ms),Upper Cache to Disk Latency Minimum (ms),";
  print $fh "Disk to Upper Cache Latency Average (ms),Disk to Upper Cache Latency Maximum (ms),Disk to Upper Cache Latency Minimum (ms),";
  print $fh "Prefetched Disk to Upper Cache Latency Average (ms),Prefetched Disk to Upper Cache Latency Maximum (ms),Prefetched Disk to Upper Cache Latency Minimum (ms),";
  print $fh "Lower Cache to Disk Latency Average (ms),Lower Cache to Disk Latency Maximum (ms),Lower Cache to Disk Latency Minimum (ms),";
  print $fh "Disk to Lower Cache Latency Average (ms),Disk to Lower Cache Latency Maximum (ms),Disk to Lower Cache Latency Minimum (ms),";
  print $fh "Prefetched Disk to Lower Cache Latency Average (ms),Prefetched Disk to Lower Cache Latency Maximum (ms),Prefetched Disk to Lower Cache Latency Minimum (ms),";
  print $fh "Upper Cache to Disk IO Rate (IO/s),Disk to Upper Cache IO Rate (IO/s),Prefetched Disk to Upper Cache IO Rate (IO/s),";
  print $fh "Lower Cache to Disk IO Rate (IO/s),Disk to Lower Cache IO Rate (IO/s),Prefetched Disk to Lower Cache IO Rate (IO/s),\n";
  #
  foreach my $id ( sort (@idlist) ) {
    my $p = $nodecache_accum->{$id};
    #
    printf $fh ("%s,%s,%d,%d,%d,%d,%d,%d,%d,", $id, $p->{'time'}, $p->{'interval'},
      # Total Read Cache Fullness - Average, Maximum, Minimum
      $p->{'uca_rfav'} + $p->{'lca_rfav'}, $p->{'uca_rfmx'} + $p->{'lca_rfmx'}, $p->{'uca_rfmn'} + $p->{'lca_rfmn'},
      # Total Write Cache Fullness - Average, Maximum, Minimum
      $p->{'uca_wfav'} + $p->{'lca_wfav'}, $p->{'uca_wfmx'} + $p->{'lca_wfmx'}, $p->{'uca_wfmn'} + $p->{'lca_wfmn'},
    );
    foreach my $hf (@hdr_fullness) {
      printf $fh ( "%d,", $p->{$hf} );
    }
    foreach my $hl (@hdr_latency) {
      printf $fh ( "%.3f,", $p->{$hl} );
    }
    foreach my $hi (@hdr_iocount) {
      printf $fh ( "%.3f,", $p->{$hi} / $p->{'interval'} );
    }
    print $fh ("\n");
  }
}

###############################################################################
#
# DriveStatistics
#
# 1. Called by CountData
#
###############################################################################

sub DriveStatistics {
  my ( $prev_data_ref, $last_data_ref, $fh ) = @_;

  # Drive Level Statistics
  my @nodes = keys( %{ $prev_data_ref->{svc_node} } );
  #
  my $p_time   = $prev_data_ref->{svc_drive}->{ $nodes[0] }->{timestamp};
  my $l_time   = $last_data_ref->{svc_drive}->{ $nodes[0] }->{timestamp};
  my $interval = str2time($l_time) - str2time($p_time);
  #
  print $fh "\nDrive Level Statistics\n";
  print $fh "\tInterval Start:   ", $p_time,   "\n";
  print $fh "\tInterval End:     ", $l_time,   "\n";
  print $fh "\tInterval Length:  ", $interval, " seconds\n";
  print $fh "\tStorage Timezone: ", $cfg_ref->{svc_system}->{'time_zone'}, "\n";
  print $fh "---------------------\n";
  #
  foreach my $node ( sort(@nodes) ) {
    my $ptm = $prev_data_ref->{svc_drive}->{$node}->{timestamp};
    my $ltm = $last_data_ref->{svc_drive}->{$node}->{timestamp};
    my $int = str2time($ltm) - str2time($ptm);
    if ( $int <= 0 ) {
      &warning("Interval lengt is <= 0 for Drive Level Statistic. Time: $ltm. Node: $node.");
      return SVCPRF206W;
    }
    my $szunit    = &GetSizeUnits( $prev_data_ref->{svc_drive}->{$node}->{sizeUnits} );
    my $tmunit    = &GetTimeUnits( $prev_data_ref->{svc_drive}->{$node}->{timeUnits} );
    my $pdata_ref = \@{ $prev_data_ref->{svc_drive}->{$node}->{mdsk} };
    my $ldata_ref = \@{ $last_data_ref->{svc_drive}->{$node}->{mdsk} };

    my $drives = &GetDriveList($pdata_ref);
    foreach my $rec ( @{$drives} ) {
      my $precdata_ref = 0;
      my $lrecdata_ref = 0;
      $precdata_ref = &GetDriveData( $rec, $pdata_ref );
      $lrecdata_ref = &GetDriveData( $rec, $ldata_ref );
      if ( $precdata_ref == 0 || $lrecdata_ref == 0 ) {
        &warning("Data for Drive $rec not valid. Continue.");
        next;
      }
      &DriveDiff( $lrecdata_ref, $precdata_ref, $int, $szunit, $tmunit, $l_time );
    }
  }
  &DrivePrint( $fh );
  undef %{$drive_accum};
  return 0;
}

sub GetDriveList {
  my ($p_ref) = @_;
  my $d;
  foreach my $a ( @{$p_ref} ) {
    push( @{$d}, $a->{idx} );
  }
  return $d;
}

sub GetDriveData {
  my ( $d, $d_ref ) = @_;
  foreach my $a ( @{$d_ref} ) {
    if ( $d == $a->{idx} ) {
      return \%{$a};
    }
  }
}

sub DriveDiff {
  my ( $l, $p, $int, $szu, $tmu, $tm ) = @_;
  my %t;
  my $drv = $p->{idx};
  #
  foreach my $var (qw(ro wo)) {
    if ( defined $l->{$var} && defined $p->{$var} ) {
      $t{$var} = DiffCalc( $l->{$var}, $p->{$var}, "Drive: " . $drv . " var: " . $var );
      $t{ $var . "ps" } = $t{$var} / $int;
    }
    else {
      $t{$var} = 0;
      $t{ $var . "ps" } = 0;
    }
  }
      #
  foreach my $var (qw(rb wb)) {
    if ( defined $l->{$var} && defined $p->{$var} ) {
      $t{$var} = DiffCalc( $l->{$var}, $p->{$var}, "Drive: " . $drv . " var: " . $var ) * $szu;
      $t{ $var . "ps" } = $t{$var} / $int;
    }
    else {
      $t{$var} = 0;
      $t{ $var . "ps" } = 0;
    }
  }
      #
  foreach my $var (qw(pre pro pwe pwo)) {
    if   ( defined $l->{$var} ) { $t{$var} = $l->{$var}; }
    else                        { $t{$var} = 0; }
  }
  #
  foreach my $var (qw(ure urq uwe uwq re we rq wq)) {
    if ( defined $l->{$var} && defined $p->{$var} ) { $t{$var} = DiffCalc( $l->{$var}, $p->{$var}, "Drive: " . $drv . " var: " . $var ); }
    else                                            { $t{$var} = 0; }
  }
  #
  if ( exists( $drive_accum->{$drv} ) ) {
    my $a = $drive_accum->{$drv};
    foreach my $var (qw(ro wo rb wb rops wops rbps wbps ure urq uwe uwq pre pro pwe pwo re we rq wq)) {
      $a->{$var} = $a->{$var} + $t{$var};
    }
  }
  else {
    my %a;
    $drive_accum->{$drv} = \%a;
    $a{time}           = $tm;
    $a{int}            = $int;
    foreach my $var (qw(ro wo rb wb rops wops rbps wbps ure urq uwe uwq pre pro pwe pwo re we rq wq)) {
      $a{$var} = $t{$var};
    }
  }
}

sub DrivePrint {
  my $fh = shift;

  # Drive,Time,Interval (s),
  # Read IO Rate (IO/s),Write IO Rate (IO/s),Total IO Rate (IO/s),
  # Read Data Rate (B/s),Write Data Rate (KB/s),Total Data Rate (B/s),
  # Read Transfer Size (kB),Write Transfer Size (kB),Overall Transfer Size (kB),
  # Backend Read Response Time (ms),Backend Write Response Time (ms),Overall Backend Response Time (ms),
  # Backend Read Queue Time (ms),Backend Write Queue Time (ms),Overall Backend Queue Time (ms),
  # Peak Read Response Time (ms),Peak Write Response Time(ms),
  #
  # Enclosure ID,Slot ID,Node ID,Node Name,Mdisk (aka Array) ID,Mdisk (aka Array) Name,
  # Member ID,Vendor,RPM,Product,FRU Part Number,Quorum ID,UID,
  # Firmware Level,FPGA Level,Block Size (bytes),
  # Use,Capacity $BYTES,Capacity $TB
  print $fh "Drive,Time,Interval (s),Read IO Rate (IO/s),Write IO Rate (IO/s),Total IO Rate (IO/s),Read Data Rate (KB/s),Write Data Rate (KB/s),Total Data Rate (KB/s),Read Transfer Size (kB),Write Transfer Size (kB),Overall Transfer Size (kB),Backend Read Response Time (ms),Backend Write Response Time (ms),Overall Backend Response Time (ms),Backend Read Queue Time (ms),Backend Write Queue Time (ms),Overall Backend Queue Time (ms),Peak Read Response Time (ms),Peak Write Response Time(ms),Enclosure ID,Slot ID,Node ID,Node Name,Mdisk (aka Array) ID,Mdisk (aka Array) Name,Member ID,Vendor,RPM,Product,FRU Part Number,Quorum ID,UID,Firmware Level,FPGA Level,Block Size (bytes),Use,Capacity (bytes),Capacity (TB)\n";
  my @drives = keys( %{$drive_accum} );
  foreach my $drv ( sort { $a <=> $b } (@drives) ) {
    my ( $rtpo, $wtpo, $repo, $rqpo, $wepo, $wqpo, $oepo, $oqpo, $prepo, $pwepo );
    my $p = $drive_accum->{$drv};
    my $c = $cfg_ref->{svc_drive}->{ sprintf( "%04d", $drv ) };
    if   ( $p->{ro} > 0 ) { $rtpo = $p->{rb} / $p->{ro} / 1024; }
    else                  { $rtpo = 0; }
    if   ( $p->{wo} > 0 ) { $wtpo = $p->{wb} / $p->{wo} / 1024; }
    else                  { $wtpo = 0; }
    if   ( $p->{ro} > 0 ) { $repo = $p->{re} / $p->{ro} }
    else                  { $repo = 0 }
    if   ( $p->{wo} > 0 ) { $wepo = $p->{we} / $p->{wo} }
    else                  { $wepo = 0 }
    if   ( ( $p->{ro} + $p->{wo} ) > 0 ) { $oepo = ( $p->{re} + $p->{we} ) / ( $p->{ro} + $p->{wo} ) }
    else                                 { $oepo = 0 }
    if   ( $p->{ro} > 0 ) { $rqpo = $p->{rq} / $p->{ro} }
    else                  { $rqpo = 0 }
    if   ( $p->{wo} > 0 ) { $wqpo = $p->{wq} / $p->{wo} }
    else                  { $wqpo = 0 }
    if   ( ( $p->{ro} + $p->{wo} ) > 0 ) { $oqpo = ( $p->{rq} + $p->{wq} ) / ( $p->{ro} + $p->{wo} ) }
    else                                 { $oqpo = 0 }

    if   ( $p->{ro} > 0 ) { $prepo = ( $p->{pre} + $p->{pro} ) / $p->{ro} }
    else                  { $prepo = 0 }
    if   ( $p->{wo} > 0 ) { $pwepo = ( $p->{pwe} + $p->{pwo} ) / $p->{wo} }
    else                  { $pwepo = 0 }

    if ( not defined $c->{node_id} )   { $c->{node_id}   = "" }
    if ( not defined $c->{node_name} ) { $c->{node_name} = "" }

    printf $fh (
      "%04d,%s,%d,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,",
      $drv,              $p->{time}, $p->{int},
      $p->{rops},        $p->{wops}, $p->{rops} + $p->{wops},
      $p->{rbps} / 1024, $p->{wbps} / 1024, ( $p->{rbps} + $p->{wbps} ) / 1024,
      $rtpo,             $wtpo, ( $rtpo + $wtpo ) / 2,
      $repo,             $wepo, $oepo,
      $rqpo - $repo,     $wqpo - $wepo, $oqpo - $oepo,
      $prepo,            $pwepo
    );
    printf $fh (
      "%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%.3f,%.3f,\n",
      $c->{enclosure_id}, $c->{slot_id}, $c->{node_id}, $c->{node_name},
      $c->{mdisk_id},     $c->{mdisk_name},
      $c->{member_id}, "", "", "", "", "", "",    # Vendor,RPM,Product,FRU Part Number,Quorum ID,UID,
      "", "", 0,                                  # Firmware Level,FPGA Level,Block Size (bytes),
      $c->{use}, $c->{capacity}, $c->{capacity} / 1099511627776,    # Use,Capacity $BYTES,Capacity $TB
    );
  }
  return 0;
}

###############################################################################
#
# MDiskStatistics
#
# 1. Called by CountData
#
###############################################################################
sub MDiskStatistics {
  my ( $prev_data_ref, $last_data_ref, $fh ) = @_;

  # Managed Disk Level Statistics
  my @nodes = keys( %{ $prev_data_ref->{svc_node} } );
  #
  my $p_time   = $prev_data_ref->{svc_mdsk}->{ $nodes[0] }->{timestamp};
  my $l_time   = $last_data_ref->{svc_mdsk}->{ $nodes[0] }->{timestamp};
  my $interval = str2time($l_time) - str2time($p_time);
  #
  print $fh "\nManaged Disk Level Statistics\n";
  print $fh "\tInterval Start:   ", $p_time,   "\n";
  print $fh "\tInterval End:     ", $l_time,   "\n";
  print $fh "\tInterval Length:  ", $interval, " seconds\n";
  print $fh "\tStorage Timezone: ", $cfg_ref->{svc_system}->{'time_zone'}, "\n";
  print $fh "---------------------\n";
  #
  foreach my $node ( sort(@nodes) ) {
    my $ptm = $prev_data_ref->{svc_mdsk}->{$node}->{timestamp};
    my $ltm = $last_data_ref->{svc_mdsk}->{$node}->{timestamp};
    my $int = str2time($ltm) - str2time($ptm);
    if ( $int <= 0 ) {
      &warning("Interval lengt is <= 0 for Managed Disk Level Statistic. Time: $ltm. Node: $node.");
      return SVCPRF207W;
    }
    my $szunit    = &GetSizeUnits( $prev_data_ref->{svc_mdsk}->{$node}->{sizeUnits} );
    my $tmunit    = &GetTimeUnits( $prev_data_ref->{svc_mdsk}->{$node}->{timeUnits} );
    my $pdata_ref = \@{ $prev_data_ref->{svc_mdsk}->{$node}->{mdsk} };
    my $ldata_ref = \@{ $last_data_ref->{svc_mdsk}->{$node}->{mdsk} };

    my $disks = &GetMDiskList($pdata_ref);
    foreach my $rec ( @{$disks} ) {
      my $precdata_ref = 0;
      my $lrecdata_ref = 0;
      $precdata_ref = &GetMDiskData( $rec, $pdata_ref );
      $lrecdata_ref = &GetMDiskData( $rec, $ldata_ref );
      if ( $precdata_ref == 0 || $lrecdata_ref == 0 ) {
        &warning("Data for Managed Disk $rec not valid. Continue.");
        next;
      }
      &MDiskDiff( $lrecdata_ref, $precdata_ref, $int, $szunit, $tmunit, $l_time );
    }
  }
  &MDiskPrint( $fh );
  undef %{$mdisk_accum};
  return 0;
}

sub GetMDiskList {
  my ($p_ref) = @_;
  my $d;
  foreach my $a ( @{$p_ref} ) {
    push( @{$d}, $a->{idx} );
  }
  return $d;
}

sub GetMDiskData {
  my ( $d, $d_ref ) = @_;
  foreach my $a ( @{$d_ref} ) {
    if ( $d == $a->{idx} ) {
      return \%{$a};
    }
  }
}

sub MDiskDiff {
  my ( $l, $p, $int, $szu, $tmu, $tm ) = @_;
  my %t;
  my $dsk = $p->{idx};
  #
  foreach my $var (qw(ro wo)) {
    if ( defined $l->{$var} && defined $p->{$var} ) {
      $t{$var} = DiffCalc( $l->{$var}, $p->{$var}, "MDisk: " . $dsk . " var: " . $var );
      $t{ $var . "ps" } = $t{$var} / $int;
    }
    else {
      $t{$var} = 0;
      $t{ $var . "ps" } = 0;
    }
  }
      #
  foreach my $var (qw(rb wb)) {
    if ( defined $l->{$var} && defined $p->{$var} ) {
      $t{$var} = DiffCalc( $l->{$var}, $p->{$var}, "MDisk: " . $dsk . " var: " . $var ) * $szu;
      $t{ $var . "ps" } = $t{$var} / $int;
    }
    else {
      $t{$var} = 0;
      $t{ $var . "ps" } = 0;
    }
  }
      #
  foreach my $var (qw(pre pro pwe pwo)) {
    if   ( defined $l->{$var} ) { $t{$var} = $l->{$var}; }
    else                        { $t{$var} = 0; }
  }
  #
  foreach my $var (qw(ure urq uwe uwq re we rq wq)) {
    if ( defined $l->{$var} && defined $p->{$var} ) { $t{$var} = DiffCalc( $l->{$var}, $p->{$var}, "MDisk: " . $dsk . " var: " . $var ); }
    else                                            { $t{$var} = 0; }
  }
  #
  if ( exists( $mdisk_accum->{$dsk} ) ) {
    my $a = $mdisk_accum->{$dsk};
    foreach my $var (qw(ro wo rb wb rops wops rbps wbps ure urq uwe uwq pre pro pwe pwo re we rq wq)) {
      $a->{$var} = $a->{$var} + $t{$var};
    }
  }
  else {
    my %a;
    $mdisk_accum->{$dsk} = \%a;
    $a{time}           = $tm;
    $a{int}            = $int;
    foreach my $var (qw(ro wo rb wb rops wops rbps wbps ure urq uwe uwq pre pro pwe pwo re we rq wq)) {
      $a{$var} = $t{$var};
    }
  }
}

sub MDiskPrint {
  my $fh = shift;

  # Managed Disk,Time,Interval (s),
  # Read IO Rate (IO/s),Write IO Rate (IO/s),Total IO Rate (IO/s),
  # Read Data Rate (KB/s),Write Data Rate (KB/s),Total Data Rate (KB/s),
  # Read Transfer Size (kB),Write Transfer Size (kB),Overall Transfer Size (kB),
  # Backend Read Response Time (ms),Backend Write Response Time (ms),Overall Backend Response Time (ms),
  # Backend Read Queue Time (ms),Backend Write Queue Time (ms),Overall Backend Queue Time (ms),
  # Peak Read Response Time (ms),Peak Write Response Time(ms),
  #
  # Managed Disk Name,Managed Disk Group ID,Managed Disk Group Name,
  # Controller ID,Controller Name,Controller WWNN,Controller LUN (Decimal),Controller LUN (Hex),
  # Preferred WWPN,Quorum Index,Tier
  print $fh "Managed Disk ID,Time,Interval (s),Read IO Rate (IO/s),Write IO Rate (IO/s),Total IO Rate (IO/s),Read Data Rate (KB/s),Write Data Rate (KB/s),Total Data Rate (KB/s),Read Transfer Size (kB),Write Transfer Size (kB),Overall Transfer Size (kB),Backend Read Response Time (ms),Backend Write Response Time (ms),Overall Backend Response Time (ms),Backend Read Queue Time (ms),Backend Write Queue Time (ms),Overall Backend Queue Time (ms),Peak Read Response Time (ms),Peak Write Response Time(ms),Managed Disk Name,Managed Disk Group ID,Managed Disk Group Name,Controller ID,Controller Name,Controller WWNN,Controller LUN (Decimal),Controller LUN (Hex),Preferred WWPN,Quorum Index,Tier\n";

  my @disks = keys( %{$mdisk_accum} );
  foreach my $dsk ( sort { $a <=> $b } (@disks) ) {
    my ( $rtpo, $wtpo, $repo, $rqpo, $wepo, $wqpo, $oepo, $oqpo, $prepo, $pwepo );
    my $p = $mdisk_accum->{$dsk};
    my $c = $cfg_ref->{svc_mdsk}->{ sprintf( "%04d", $dsk ) };
    if   ( $p->{ro} > 0 ) { $rtpo = $p->{rb} / $p->{ro} / 1024; }
    else                  { $rtpo = 0; }
    if   ( $p->{wo} > 0 ) { $wtpo = $p->{wb} / $p->{wo} / 1024; }
    else                  { $wtpo = 0; }
    if   ( $p->{ro} > 0 ) { $repo = $p->{re} / $p->{ro} }
    else                  { $repo = 0 }
    if   ( $p->{wo} > 0 ) { $wepo = $p->{we} / $p->{wo} }
    else                  { $wepo = 0 }
    if   ( ( $p->{ro} + $p->{wo} ) > 0 ) { $oepo = ( $p->{re} + $p->{we} ) / ( $p->{ro} + $p->{wo} ) }
    else                                 { $oepo = 0 }
    if   ( $p->{ro} > 0 ) { $rqpo = $p->{rq} / $p->{ro} }
    else                  { $rqpo = 0 }
    if   ( $p->{wo} > 0 ) { $wqpo = $p->{wq} / $p->{wo} }
    else                  { $wqpo = 0 }
    if   ( ( $p->{ro} + $p->{wo} ) > 0 ) { $oqpo = ( $p->{rq} + $p->{wq} ) / ( $p->{ro} + $p->{wo} ) }
    else                                 { $oqpo = 0 }

    if   ( $p->{ro} > 0 ) { $prepo = ( $p->{pre} + $p->{pro} ) / $p->{ro} }
    else                  { $prepo = 0 }
    if   ( $p->{wo} > 0 ) { $pwepo = ( $p->{pwe} + $p->{pwo} ) / $p->{wo} }
    else                  { $pwepo = 0 }

    printf $fh (
      "%04d,%s,%d,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,",
      $dsk,              $p->{time}, $p->{int},
      $p->{rops},        $p->{wops}, $p->{rops} + $p->{wops},
      $p->{rbps} / 1024, $p->{wbps} / 1024, ( $p->{rbps} + $p->{wbps} ) / 1024,
      $rtpo,             $wtpo, ( $rtpo + $wtpo ) / 2,
      $repo,             $wepo, $oepo,
      $rqpo - $repo,     $wqpo - $wepo, $oqpo - $oepo,
      $prepo,            $pwepo,
    );

    if ( not defined $c->{controller_name} ) {
      $c->{controller_name} = "";
    }
    if ( not defined $c->{'ctrl_LUN_#'} ) {
      $c->{'ctrl_LUN_#'} = "";
    }
    if ( not defined $c->{name} ) {
      printf $fh (",,,,,,,,,,,\n");
    }
    elsif ( not defined $c->{mdisk_grp_id} ) {
      printf $fh (
        "%s,%s,%s,%d,%s,%s,%s,%s,%s,%d,%s,\n",
        $c->{name}, "", "",
        0, $c->{controller_name}, "", $c->{'ctrl_LUN_#'}, "",    # Controller ID,Controller WWNN,Controller LUN (Hex),
        "", 0, $c->{tier},                                       # Preferred WWPN,Quorum Index,
      );
    }
    else {
      printf $fh (
        "%s,%s,%s,%d,%s,%s,%s,%s,%s,%d,%s,\n",
        $c->{name}, $c->{mdisk_grp_id}, $c->{mdisk_grp_name},
        0, $c->{controller_name}, "", $c->{'ctrl_LUN_#'}, "",    # Controller ID,Controller WWNN,Controller LUN (Hex),
        "", 0, $c->{tier},                                       # Preferred WWPN,Quorum Index,
      );
    }
  }
}

###############################################################################
#
# VDiskStatistics
#
# 1. Called by CountPerfData
#
###############################################################################
sub VDiskStatistics {
  my ( $prev_data_ref, $last_data_ref, $fh, $vlst ) = @_;
  my @nodes = keys( %{ $prev_data_ref->{svc_node} } );
  my $l_time   = $last_data_ref->{svc_vdsk}->{ $nodes[0] }->{timestamp};
  #
  foreach my $node ( sort(@nodes) ) {
    if ( not defined $prev_data_ref->{svc_vdsk}->{$node}->{vdsk} ) {
      # Volumes not configured
      next;
    }
    my $ptm = $prev_data_ref->{svc_vdsk}->{$node}->{timestamp};
    my $ltm = $last_data_ref->{svc_vdsk}->{$node}->{timestamp};
    my $int = str2time($ltm) - str2time($ptm);
    if ( $int <= 0 ) {
      &warning("Interval lengt is <= 0 for Volume Level Statistic. Time: $ltm. Node: $node.");
      return SVCPRF208W;
    }
    my $szunit    = &GetSizeUnits( $prev_data_ref->{svc_vdsk}->{$node}->{sizeUnits} );
    my $tmunit    = &GetTimeUnits( $prev_data_ref->{svc_vdsk}->{$node}->{timeUnits} );
    my $pdata_ref = \@{ $prev_data_ref->{svc_vdsk}->{$node}->{vdsk} };
    my $ldata_ref = \@{ $last_data_ref->{svc_vdsk}->{$node}->{vdsk} };

    my $disks = &GetVDiskList($pdata_ref);
    #foreach my $rec ( @{$disks} ) {
    while ( @{$disks} ) {
      my $rec = shift( @{$disks} );
      # Suppress FC target snapshot Volumes
      my $vid = sprintf( "%04d", $rec );
      if ( $nofcsnapshot && defined $cfg_ref->{svc_vdsk}->{$vid}->{'fc_tgt_volume_type'} && $cfg_ref->{svc_vdsk}->{$vid}->{'fc_tgt_volume_type'} eq "snapshot" ) { next; }
      if ( defined $vlst->{$vid} && $vlst->{$vid} ) {
        my $precdata_ref = 0;
        my $lrecdata_ref = 0;
        $precdata_ref = &GetVDiskData( $rec, $pdata_ref );
        $lrecdata_ref = &GetVDiskData( $rec, $ldata_ref );
        if ( $precdata_ref == 0 || $lrecdata_ref == 0 ) {
          &warning("Data for Volume $rec not valid. Continue.");
          next;
        }
        &VDiskDiff( $lrecdata_ref, $precdata_ref, $int, $szunit, $tmunit, $l_time );
      }
    }
  }
  &VDiskPrint( $fh );
  undef %{$vdisk_accum};
  return 0;
}

sub GetVDiskList {
  my ($p_ref) = @_;
  my $d;
  foreach my $a ( @{$p_ref} ) {
    push( @{$d}, $a->{idx} );
  }
  return $d;
}

sub GetVDiskData {
  my ( $d, $d_ref ) = @_;
  foreach my $a ( @{$d_ref} ) {
    if ( $d == $a->{idx} ) {
      return \%{$a};
    }
  }
}

sub VDiskDiff {
  my ( $l, $p, $int, $szu, $tmu, $tm ) = @_;
  my %t;
  my $dsk = $p->{idx};
  #
  #foreach my $var (qw(rlw wlw)) {
  my @a;
  @a = qw(rlw wlw);
  while ( @a ) {
    my $var = shift( @a );
    if ( defined $l->{$var} ) {
      $t{$var} = $l->{$var};
    }
    else {
      $t{$var} = 0;
    }
  }
  #
  #foreach my $var (qw(ro wo)) {
  @a = qw(ro wo);
  while ( @a ) {
    my $var = shift( @a );
    if ( defined $l->{$var} && defined $p->{$var} ) {
      $t{$var} = DiffCalc( $l->{$var}, $p->{$var}, "Volume: " . $dsk . " var: " . $var );
      $t{ $var . "ps" } = $t{$var} / $int;
    }
    else {
      $t{$var} = 0;
      $t{ $var . "ps" } = 0;
    }
  }
  #
  #foreach my $var (qw(rb wb)) {
  @a = qw(rb wb);
  while ( @a ) {
    my $var = shift( @a );
    if ( defined $l->{$var} && defined $p->{$var} ) {
      $t{$var} = DiffCalc( $l->{$var}, $p->{$var}, "Volume: " . $dsk . " var: " . $var ) * $szu;
      $t{ $var . "ps" } = $t{$var} / $int;
    }
    else {
      $t{$var} = 0;
      $t{ $var . "ps" } = 0;
    }
  }

  # Volume perf
  #foreach my $var (qw(rl wl xl)) {
  @a = qw(rl wl xl);
  while ( @a ) {
    my $var = shift( @a );
    if ( defined $l->{$var} && defined $p->{$var} ) { $t{$var} = DiffCalc( $l->{$var}, $p->{$var}, "Volume: " . $dsk . " var: " . $var ); }
    else                                            { $t{$var} = 0; }
  }
  #
  if ( exists( $vdisk_accum->{$dsk} ) ) {
    my $a = $vdisk_accum->{$dsk};
    #
    #foreach my $var (qw(ro wo rb wb rops wops rbps wbps rl wl xl rlw wlw)) {
    @a = qw(ro wo rb wb rops wops rbps wbps rl wl xl rlw wlw);
    while ( @a ) {
      my $var = shift( @a );
      $a->{$var} = $a->{$var} + $t{$var};
    }
  }
  else {
    my %a;
    $vdisk_accum->{$dsk} = \%a;
    $a{time}           = $tm;
    $a{int}            = $int;
    $a{timeunit}       = $tmu;
    $a{sizeunit}       = $szu;
    #
    #foreach my $var (qw(ro wo rb wb rops wops rbps wbps rl wl xl rlw wlw)) {
    @a = qw(ro wo rb wb rops wops rbps wbps rl wl xl rlw wlw);
    while ( @a ) {
      my $var = shift( @a );
      $a{$var} = $t{$var};
    }
  }
}

sub VDiskPrintHeader {
  my ( $prev_data_ref, $last_data_ref, $fh ) = @_;
  #
  my @nodes = keys( %{ $prev_data_ref->{svc_node} } );
  my $p_time   = $prev_data_ref->{svc_vdsk}->{ $nodes[0] }->{timestamp};
  my $l_time   = $last_data_ref->{svc_vdsk}->{ $nodes[0] }->{timestamp};
  my $interval = str2time($l_time) - str2time($p_time);
  #
  print $fh "\nVolume Level Statistics\n";
  print $fh "\tInterval Start:   ", $p_time,   "\n";
  print $fh "\tInterval End:     ", $l_time,   "\n";
  print $fh "\tInterval Length:  ", $interval, " seconds\n";
  print $fh "\tStorage Timezone: ", $cfg_ref->{svc_system}->{'time_zone'}, "\n";
  print $fh "---------------------\n";

  # Volume ID,Time,Interval (s),
  # Read IO Rate (IO/s),Write IO Rate (IO/s),Total IO Rate (IO/s),
  # Read Data Rate (KB/s),Write Data Rate (KB/s),Total Data Rate (KB/s),
  # Read Transfer Size (kB),Write Transfer Size (kB),Overall Transfer Size (kB),
  # Read Response Time (ms),Write Response Time (ms),Overall Response Time (ms),
  # Peak Read Response Time (ms),Peak Write Response Time (ms),
  # Host Delay (assuming that all host delay is writes) (ms),Host Delay (assuming that host delay is evenly spread between read and writes) (ms),
  # Read Hits,Write Hits,Data Read (KB),Data Written (KB),
  # Volume (Vdisk) Name,Managed Disk Group ID,Managed Disk Group Name,IO Group ID,IO Group Name,
  # Remote Copy relationship ID,Remote Copy relationship name,Remote Copy Change Volume relationship,
  # FlashCopy map ID,FlashCopy map name,FlashCopy map count,
  # Copy Count,Space Efficient Copy Count,Cache state,Easy Tier On/Off,Easy Tier Status,
  # Preferred Node ID,Capacity (TB),Real Capacity (TB),Used Capacity (TB),
  # Auto Expand,Grain Size,Throttle Unit,Throttle Rate,UDID (for HPUX),
  # Tier High Capacity Flash Real Capacity (B),Tier Storage Capacity Memory Real Capacity (B)
  #
  print $fh "Volume ID,Time,Interval (s),Read IO Rate (IO/s),Write IO Rate (IO/s),Total IO Rate (IO/s),Read Data Rate (KB/s),Write Data Rate (KB/s),Total Data Rate (KB/s),Read Transfer Size (kB),Write Transfer Size (kB),Overall Transfer Size (kB),Read Response Time (ms),Write Response Time (ms),Overall Response Time (ms),Peak Read Response Time (ms),Peak Write Response Time (ms),Host Delay (assuming that all host delay is writes) (ms),Host Delay (assuming that host delay is evenly spread between read and writes) (ms),Read Hits,Write Hits,Data Read (KB),Data Written (KB),Volume (Vdisk) Name,Managed Disk Group ID,Managed Disk Group Name,IO Group ID,IO Group Name,Remote Copy relationship ID,Remote Copy relationship name,Remote Copy Change Volume relationship,FlashCopy map ID,FlashCopy map name,FlashCopy map count,Copy Count,Space Efficient Copy Count,Cache state,Easy Tier On/Off,Easy Tier Status,Preferred Node ID,Capacity (B),Real Capacity (B),Used Capacity (B),Tier 0 Real Capacity (B),Tier 1 Real Capacity (B),Tier 2 Real Capacity (B),Auto Expand,Grain Size,Throttle Unit,Throttle Rate,UDID (for HPUX),Tier High Capacity Flash Real Capacity (B),Tier Storage Capacity Memory Real Capacity (B),\n";
  return 0;
}

sub VDiskPrint {
  my $fh = shift;
  #
  #my @disks = keys( %{$vdisk_accum} );
  #foreach my $dsk ( sort { $a <=> $b } (@disks) ) {
  #
  my @disks = sort { $a <=> $b } ( keys( %{$vdisk_accum} ) );
  while ( @disks ) {
    my $dsk = shift( @disks );
    my ( $c, $rtpo, $wtpo, $rlpo, $wlpo, $xlpo, $olpo, $rlwpo, $wlwpo );
    my $p = $vdisk_accum->{$dsk};
    if ( defined $cfg_ref->{svc_vdsk}->{ sprintf( "%04d", $dsk ) } && defined $cfg_ref->{svc_vdsk}->{ sprintf( "%04d", $dsk ) }->{name} ) {
      $c = $cfg_ref->{svc_vdsk}->{ sprintf( "%04d", $dsk ) };
    }
    else {
      $c = {
        "name"        => "", "mdisk_grp_id"  => "", "mdisk_grp_name" => "",
        "IO_group_id" => "", "IO_group_name" => "",
        "RC_id"      => "", "RC_name"           => "", "RC_change"        => "",
        "FC_id"      => "", "FC_name"           => "", "fc_map_count"     => 0,
        "copy_count" => 0,  "se_copy_count"     => 0,  "fast_write_state" => "",
        "capacity"   => 0,  "preferred_node_id" => "", "autoexpand"       => "", "grainsize" => ""
      };
    }
    my @a;
    my @b;
    if ( not defined $c->{mdisk_grp_id} ) {
      if ( defined $c->{"copy_0_mdisk_grp_id"} ) {
        push( @a, $c->{"copy_0_mdisk_grp_id"} );
      }
      if ( defined $c->{"copy_1_mdisk_grp_id"} ) {
        push( @a, $c->{"copy_1_mdisk_grp_id"} );
      }
      if ( defined $c->{"copy_0_mdisk_grp_name"} ) {
        push( @b, $c->{"copy_0_mdisk_grp_name"} );
      }
      if ( defined $c->{"copy_1_mdisk_grp_name"} ) {
        push( @b, $c->{"copy_1_mdisk_grp_name"} );
      }
      if ( scalar(@a) ) {
        $c->{mdisk_grp_id}   = join( " ", @a );
        $c->{mdisk_grp_name} = join( " ", @b );
      }
      else {
        $c->{mdisk_grp_id}   = "";
        $c->{mdisk_grp_name} = "";
      }
    }
    elsif ( $c->{mdisk_grp_id} eq "many" ) {
      if ( defined $c->{"copy_0_mdisk_grp_id"} ) {
        push( @a, $c->{"copy_0_mdisk_grp_id"} );
      }
      if ( defined $c->{"copy_1_mdisk_grp_id"} ) {
        push( @a, $c->{"copy_1_mdisk_grp_id"} );
      }
      if ( defined $c->{"copy_0_mdisk_grp_name"} ) {
        push( @b, $c->{"copy_0_mdisk_grp_name"} );
      }
      if ( defined $c->{"copy_1_mdisk_grp_name"} ) {
        push( @b, $c->{"copy_1_mdisk_grp_name"} );
      }
      if ( scalar(@a) ) {
        $c->{mdisk_grp_id}   = join( " ", @a );
        $c->{mdisk_grp_name} = join( " ", @b );
      }
      else {
        $c->{mdisk_grp_id}   = "";
        $c->{mdisk_grp_name} = "";
      }
    }

    # Capacity
    my $realcap     = 0;
    my $usedcap     = 0;
    my $t0_realcap  = 0;
    my $t0n_realcap = 0;
    my $scm_realcap = 0;
    my $t1_realcap  = 0;
    my $t2_realcap  = 0;

    if ( $c->{copy_count} == 1 ) {
      $realcap     = $c->{copy_0_real_capacity}     if ( defined $c->{copy_0_real_capacity} );
      $usedcap     = $c->{copy_0_used_capacity}     if ( defined $c->{copy_0_used_capacity} );
      $t0_realcap  = $c->{copy_0_tier_0_capacity}   if ( defined $c->{copy_0_tier_0_capacity} );
      $t0n_realcap = $c->{copy_0_tier_0n_capacity}  if ( defined $c->{copy_0_tier_0n_capacity} );
      $scm_realcap = $c->{copy_0_tier_scm_capacity} if ( defined $c->{copy_0_tier_scm_capacity} );
      $t1_realcap  = $c->{copy_0_tier_1_capacity}   if ( defined $c->{copy_0_tier_1_capacity} );
      $t2_realcap  = $c->{copy_0_tier_2_capacity}   if ( defined $c->{copy_0_tier_2_capacity} );
      #
      $realcap     = $c->{copy_1_real_capacity}     if ( defined $c->{copy_1_real_capacity} );
      $usedcap     = $c->{copy_1_used_capacity}     if ( defined $c->{copy_1_used_capacity} );
      $t0_realcap  = $c->{copy_1_tier_0_capacity}   if ( defined $c->{copy_1_tier_0_capacity} );
      $t0n_realcap = $c->{copy_1_tier_0n_capacity}  if ( defined $c->{copy_1_tier_0n_capacity} );
      $scm_realcap = $c->{copy_1_tier_scm_capacity} if ( defined $c->{copy_1_tier_scm_capacity} );
      $t1_realcap  = $c->{copy_1_tier_1_capacity}   if ( defined $c->{copy_1_tier_1_capacity} );
      $t2_realcap  = $c->{copy_1_tier_2_capacity}   if ( defined $c->{copy_1_tier_2_capacity} );
      #
      $t0_realcap  = $c->{copy_0_tier0_flash_capacity}   if ( defined $c->{copy_0_tier0_flash_capacity} );
      $t0n_realcap = $c->{copy_0_tier1_flash_capacity}  if ( defined $c->{copy_0_tier1_flash_capacity} );
      $scm_realcap = $c->{copy_0_tier_scm_capacity} if ( defined $c->{copy_0_tier_scm_capacity} );
      $t1_realcap  = $c->{copy_0_tier_enterprise_capacity}   if ( defined $c->{copy_0_tier_enterprise_capacity} );
      $t2_realcap  = $c->{copy_0_tier_nearline_capacity}   if ( defined $c->{copy_0_tier_nearline_capacity} );
      #
      $t0_realcap  = $c->{copy_1_tier0_flash_capacity}  if ( defined $c->{copy_1_tier0_flash_capacity} );
      $t0n_realcap = $c->{copy_1_tier1_flash_capacity}  if ( defined $c->{copy_1_tier1_flash_capacity} );
      $scm_realcap = $c->{copy_1_tier_scm_capacity} if ( defined $c->{copy_1_tier_scm_capacity} );
      $t1_realcap  = $c->{copy_1_tier_enterprise_capacity}   if ( defined $c->{copy_1_tier_enterprise_capacity} );
      $t2_realcap  = $c->{copy_1_tier_nearline_capacity}   if ( defined $c->{copy_1_tier_nearline_capacity} );
    }
    elsif ( $c->{copy_count} == 2 ) {
      $realcap     = $c->{copy_0_real_capacity} + $c->{copy_1_real_capacity}         if ( defined $c->{copy_0_real_capacity}     && $c->{copy_0_real_capacity} ne "" );
      $usedcap     = $c->{copy_0_used_capacity} + $c->{copy_1_used_capacity}         if ( defined $c->{copy_0_used_capacity}     && $c->{copy_0_used_capacity} ne "" );
      #
      $t0_realcap  = $c->{copy_0_tier_0_capacity} + $c->{copy_1_tier_0_capacity}     if ( defined $c->{copy_0_tier_0_capacity}   && $c->{copy_1_tier_0_capacity} );
      $t0n_realcap = $c->{copy_0_tier_0n_capacity} + $c->{copy_1_tier_0n_capacity}   if ( defined $c->{copy_0_tier_0n_capacity}  && $c->{copy_1_tier_0n_capacity} ne "" );
      $scm_realcap = $c->{copy_0_tier_scm_capacity} + $c->{copy_1_tier_scm_capacity} if ( defined $c->{copy_0_tier_scm_capacity} && $c->{copy_1_tier_scm_capacity} ne "" );
      $t1_realcap  = $c->{copy_0_tier_1_capacity} + $c->{copy_1_tier_1_capacity}     if ( defined $c->{copy_0_tier_1_capacity}   && $c->{copy_1_tier_1_capacity} ne "" );
      $t2_realcap  = $c->{copy_0_tier_2_capacity} + $c->{copy_1_tier_2_capacity}     if ( defined $c->{copy_0_tier_2_capacity}   && $c->{copy_1_tier_2_capacity} ne "" );
      #
      $t0_realcap  = $c->{copy_0_tier0_flash_capacity}     + $c->{copy_1_tier0_flash_capacity}     if ( defined $c->{copy_0_tier0_flash_capacity}     && $c->{copy_1_tier0_flash_capacity} );
      $t0n_realcap = $c->{copy_0_tier1_flash_capacity}     + $c->{copy_1_tier1_flash_capacity}     if ( defined $c->{copy_0_tier1_flash_capacity}     && $c->{copy_1_tier1_flash_capacity} ne "" );
      $scm_realcap = $c->{copy_0_tier_scm_capacity}        + $c->{copy_1_tier_scm_capacity}        if ( defined $c->{copy_0_tier_scm_capacity}        && $c->{copy_1_tier_scm_capacity} ne "" );
      $t1_realcap  = $c->{copy_0_tier_enterprise_capacity} + $c->{copy_1_tier_enterprise_capacity} if ( defined $c->{copy_0_tier_enterprise_capacity} && $c->{copy_1_tier_enterprise_capacity} ne "" );
      $t2_realcap  = $c->{copy_0_tier_nearline_capacity}   + $c->{copy_1_tier_nearline_capacity}   if ( defined $c->{copy_0_tier_nearline_capacity}   && $c->{copy_1_tier_nearline_capacity} ne "" );
    }

    if   ( $p->{ro} > 0 ) { $rtpo = $p->{rb} / $p->{ro} / 1024; }
    else                  { $rtpo = 0; }
    if   ( $p->{wo} > 0 ) { $wtpo = $p->{wb} / $p->{wo} / 1024; }
    else                  { $wtpo = 0; }
    if   ( $p->{ro} > 0 ) { $rlpo = $p->{rl} / $p->{ro} }
    else                  { $rlpo = 0 }
    if   ( $p->{wo} > 0 ) { $wlpo = $p->{wl} / $p->{wo} }
    else                  { $wlpo = 0 }
    if   ( $p->{ro} > 0 ) { $rlwpo = $p->{rlw} / $p->{ro} }
    else                  { $rlwpo = 0 }
    if   ( $p->{wo} > 0 ) { $wlwpo = $p->{wlw} / $p->{wo} }
    else                  { $wlwpo = 0 }

    #if (($p->{ro} + $p->{wo}) > 0) {$olpo = ($p->{rl} + $p->{wl}) / ($p->{ro} + $p->{wo})} else {$olpo = 0}
    $olpo = ( $rlpo + $wlpo ) / 2;

    no warnings qw(numeric);
    printf $fh (
      "%04d,%s,%d,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,",
      $dsk,              $p->{time}, $p->{int},
      $p->{rops},        $p->{wops}, $p->{rops} + $p->{wops},
      $p->{rbps} / 1024, $p->{wbps} / 1024, ( $p->{rbps} + $p->{wbps} ) / 1024
    );
    printf $fh (
      "%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,",
      $rtpo, $wtpo, ( $rtpo + $wtpo ) / 2,
      $rlpo, $wlpo, $olpo,
      $rlwpo,   $wlwpo,   0,               0,
      $p->{ro}, $p->{wo}, $p->{rb} / 1024, $p->{wb} / 1024
    );

    ####
    my $rc_id        = "";
    my $rc_name      = "";
    my $rc_change    = "";
    my $fc_id        = "";
    my $fc_name      = "";
    my $fc_map_count = 0;
    printf $fh ( "%s,",    $c->{name} );
    printf $fh ( "%s,%s,", $c->{mdisk_grp_id}, $c->{mdisk_grp_name} );
    printf $fh ( "%s,%s,", $c->{IO_group_id}, $c->{IO_group_name} );
    $rc_id     = $c->{'RC_id}'}     if ( defined $c->{'RC_id}'} );
    $rc_name   = $c->{'RC_name}'}   if ( defined $c->{'RC_name}'} );
    $rc_change = $c->{'RC_change}'} if ( defined $c->{'RC_change}'} );
    printf $fh ( "%s,%s,%s,", $rc_id, $rc_name, $rc_change );
    $fc_id        = $c->{'FC_id}'}        if ( defined $c->{'FC_id}'} );
    $fc_name      = $c->{'FC_name}'}      if ( defined $c->{'FC_name}'} );
    $fc_map_count = $c->{'fc_map_count}'} if ( defined $c->{'fc_map_count}'} );
    printf $fh ( "%s,%s,%d,", $fc_id, $fc_name, $fc_map_count );
    printf $fh ( "%d,%d,%s,%s,%s,", $c->{copy_count}, $c->{se_copy_count}, $c->{fast_write_state}, "", "" );
    ####

    #printf $fh (
    #  "%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%d,%d,%d,%s,%s,%s,",
    #  $c->{name},       $c->{mdisk_grp_id},  $c->{mdisk_grp_name},   $c->{IO_group_id}, $c->{IO_group_name},
    #  $c->{RC_id},      $c->{RC_name},       $c->{RC_change},
    #  $c->{FC_id},      $c->{FC_name},       $c->{fc_map_count},
    #  $c->{copy_count}, $c->{se_copy_count}, $c->{fast_write_state}, "",                ""                    # Easy Tier On/Off,Easy Tier Status,
    #);
    printf $fh (
      "%s,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%s,%s,%s,%d,%s,%.3f,%.3f,\n",
      "", $c->{capacity}, $realcap, $usedcap,    # Preferred Node ID,Real Capacity (TB),Used Capacity (TB),
      $t0_realcap, $t1_realcap, $t2_realcap,     # Tier 0 Real Capacity (B),Tier 1 Real Capacity (B),Tier 2 Real Capacity (B)
      "", "", "", 0, "",                         # Auto Expand,Grain Size,Throttle Unit,Throttle Rate,UDID (for HPUX)
      $t0n_realcap, $scm_realcap                 # Tier 0-NL Real Capacity (B)
    );
  }

}

###############################################################################
#
# VDiskCacheStatistics
#
# 1. Called by CountData
#
###############################################################################
sub VDiskCacheStatistics {
  my ( $prev_data_ref, $last_data_ref, $fh, $vlst ) = @_;
  my @nodes = keys( %{ $prev_data_ref->{svc_node} } );
  my $l_time   = $last_data_ref->{svc_vdsk}->{ $nodes[0] }->{timestamp};
  #
  foreach my $node ( sort(@nodes) ) {
    if ( not defined $prev_data_ref->{svc_vdsk}->{$node}->{vdsk} ) {
      # Volumes not configured
      next;
    }
    my $ptm = $prev_data_ref->{svc_vdsk}->{$node}->{timestamp};
    my $ltm = $last_data_ref->{svc_vdsk}->{$node}->{timestamp};
    my $int = str2time($ltm) - str2time($ptm);
    if ( $int <= 0 ) {
      &warning("Interval lengt is <= 0 for Volume Cache Level Statistic. Time: $ltm. Node: $node.");
      return SVCPRF209W;
    }
    my $szunit    = &GetSizeUnits( $prev_data_ref->{svc_vdsk}->{$node}->{sizeUnits} );
    my $tmunit    = &GetTimeUnits( $prev_data_ref->{svc_vdsk}->{$node}->{timeUnits} );
    my $pdata_ref = \@{ $prev_data_ref->{svc_vdsk}->{$node}->{vdsk} };
    my $ldata_ref = \@{ $last_data_ref->{svc_vdsk}->{$node}->{vdsk} };

    my $disks = &GetVDiskCacheList($pdata_ref);
    #foreach my $rec ( @{$disks} ) {
    while ( @{$disks} ) {
      my $rec = shift( @{$disks} );
      # Suppress FC target snapshot Volumes
      my $vid = sprintf( "%04d", $rec );
      if ( $nofcsnapshot && defined $cfg_ref->{svc_vdsk}->{$vid}->{'fc_tgt_volume_type'} && $cfg_ref->{svc_vdsk}->{$vid}->{'fc_tgt_volume_type'} eq "snapshot" ) { next; }
      if ( defined $vlst->{$vid} && $vlst->{$vid} ) {
        my $precdata_ref = 0;
        my $lrecdata_ref = 0;
        $precdata_ref = &GetVDiskCacheData( $rec, $pdata_ref );
        $lrecdata_ref = &GetVDiskCacheData( $rec, $ldata_ref );
        if ( $precdata_ref == 0 || $lrecdata_ref == 0 ) {
          &warning("Data for Volume $rec not valid. Continue.");
          next;
        }
        &VDiskCacheDiff( $lrecdata_ref, $precdata_ref, $int, $szunit, $tmunit, $l_time );
      }
    }
  }
  &VDiskCachePrint( $fh );
  undef %{$vdiskcache_accum};
  return 0;
}

sub GetVDiskCacheList {
  my ($p_ref) = @_;
  my $d;
  foreach my $a ( @{$p_ref} ) {
    push( @{$d}, $a->{idx} );
  }
  return $d;
}

sub GetVDiskCacheData {
  my ( $d, $d_ref ) = @_;
  foreach my $a ( @{$d_ref} ) {
    if ( $d == $a->{idx} ) {
      return \%{$a};
    }
  }
}

sub VDiskCacheDiff {
  my ( $l, $p, $int, $szu, $tmu, $tm ) = @_;
  my %t;
  my $dsk = $p->{idx};

  # Volume cache perf
  #foreach my $var (qw(cv cm)) {
  my @items;
  @items = qw(cv cm);
  while ( @items ) {
    my $var = shift( @items );
    if   ( defined $l->{$var} ) { $t{$var} = $l->{$var}; }
    else                        { $t{$var} = 0; }
  }
  #
  #foreach my $var (qw(ctps ctds ctrhs ctrhps ctrs ctwhs ctws ctwfts ctwwts ctwfws ctwfwshs)) {
  @items = qw(ctps ctds ctrhs ctrhps ctrs ctwhs ctws ctwfts ctwwts ctwfws ctwfwshs);
  while ( @items ) {
    my $var = shift( @items );
    if ( defined $l->{$var} && defined $p->{$var} ) { $t{$var} = DiffCalc( $l->{$var}, $p->{$var}, "VolumeCache: " . $dsk . " var: " . $var ); }
    else                                            { $t{$var} = 0; }
  }

  # Upper cache ... cau_(r,dcn,dav,teav,wt,d,ri,tsav,wh,wi,rh,tav,ft,scn,v,m,pp,fw,sav)
  #foreach my $var (qw(v m dcn scn dav tav teav tsav sav)) {
  @items = qw(v m dcn scn dav tav teav tsav sav);
  while ( @items ) {
    my $var = shift( @items );
    if   ( defined $l->{ca}->[0]->{$var} ) { $t{ 'cau_' . $var } = $l->{ca}->[0]->{$var}; }
    else                                   { $t{ 'cau_' . $var } = 0; }
  }
  #foreach my $var (qw(r wt d ri wh wi rh ft pp fw)) {
  @items = qw(r wt d ri wh wi rh ft pp fw);
  while ( @items ) {
    my $var = shift( @items );
    if ( defined $l->{ca}->[0]->{$var} && defined $p->{ca}->[0]->{$var} ) { $t{ 'cau_' . $var } = DiffCalc( $l->{ca}->[0]->{$var}, $p->{ca}->[0]->{$var}, "VolumeUpperCache: " . $dsk . " var: " . $var ); }
    else                                                                  { $t{ 'cau_' . $var } = 0; }
  }

  # Lower cache - copy 0 - 1 ... cal_cpy0_(r,dcn,dav,teav,wt,ph,d,ri,tsav,wh,pav,wi,rh,tav,ft,scn,v,m,pp,fw,p,sav,pm,pcn)
  foreach my $idx ( ( 0, 1 ) ) {
    #foreach my $var (qw(r dcn dav teav wt ph d ri tsav wh pav wi rh tav ft scn v m pp fw p sav pm pcn)) {
    @items = qw(r dcn dav teav wt ph d ri tsav wh pav wi rh tav ft scn v m pp fw p sav pm pcn);
    while ( @items ) {
      my $var = shift( @items );
      $t{ 'cal_cpy' . $idx . '_' . $var } = 0;
    }
  }

  if ( defined $l->{cpy}->[0]->{idx} ) {
    my $idx = $l->{cpy}->[0]->{idx};
    #foreach my $var (qw(v m dcn scn pcn dav tav teav tsav sav)) {
  @items = qw(v m dcn scn pcn dav tav teav tsav sav);
  while ( @items ) {
    my $var = shift( @items );
      if   ( defined $l->{cpy}->[0]->{ca}->[0]->{$var} ) { $t{ 'cal_cpy' . $idx . '_' . $var } = $l->{cpy}->[0]->{ca}->[0]->{$var}; }
      else                                               { $t{ 'cal_cpy' . $idx . '_' . $var } = 0; }
    }
    #foreach my $var (qw(r wt ph d ri wh wi rh ft pp fw p pm)) {
    @items = qw(r wt ph d ri wh wi rh ft pp fw p pm);
    while ( @items ) {
      my $var = shift( @items );
      if ( defined $l->{cpy}->[0]->{ca}->[0]->{$var} && defined $p->{cpy}->[0]->{ca}->[0]->{$var} ) { $t{ 'cal_cpy' . $idx . '_' . $var } = DiffCalc( $l->{cpy}->[0]->{ca}->[0]->{$var}, $p->{cpy}->[0]->{ca}->[0]->{$var}, "Volume:lowerCache-copy[" . $idx . "]: " . $dsk . " var: " . $var ); }
      else                                                                                          { $t{ 'cal_cpy' . $idx . '_' . $var } = 0; }
    }
  }
  if ( defined $l->{cpy}->[1]->{idx} ) {
    my $idx = $l->{cpy}->[1]->{idx};
    #foreach my $var (qw(v m dcn scn pcn dav tav teav tsav sav)) {
    @items = qw(v m dcn scn pcn dav tav teav tsav sav);
    while ( @items ) {
      my $var = shift( @items );
      if   ( defined $l->{cpy}->[1]->{ca}->[0]->{$var} ) { $t{ 'cal_cpy' . $idx . '_' . $var } = $l->{cpy}->[1]->{ca}->[0]->{$var}; }
      else                                               { $t{ 'cal_cpy' . $idx . '_' . $var } = 0; }
    }
    #foreach my $var (qw(r wt ph d ri wh wi rh ft pp fw p pm)) {
    @items = qw(r wt ph d ri wh wi rh ft pp fw p pm);
    while ( @items ) {
      my $var = shift( @items );
      if ( defined $l->{cpy}->[1]->{ca}->[0]->{$var} && defined $p->{cpy}->[1]->{ca}->[0]->{$var} ) { $t{ 'cal_cpy' . $idx . '_' . $var } = DiffCalc( $l->{cpy}->[1]->{ca}->[0]->{$var}, $p->{cpy}->[1]->{ca}->[0]->{$var}, "Volume:lowerCache-copy[" . $idx . "]: " . $dsk . " var: " . $var ); }
      else                                                                                          { $t{ 'cal_cpy' . $idx . '_' . $var } = 0; }
    }
  }
  #
  if ( exists( $vdiskcache_accum->{$dsk} ) ) {
    my $a = $vdiskcache_accum->{$dsk};
    #foreach my $var (qw(cv cm ctps ctds ctrhs ctrhps ctrs ctwhs ctws ctwfts ctwwts ctwfws ctwfwshs)) {
    @items = qw(cv cm ctps ctds ctrhs ctrhps ctrs ctwhs ctws ctwfts ctwwts ctwfws ctwfwshs);
    while ( @items ) {
      my $var = shift( @items );
      $a->{$var} = $a->{$var} + $t{$var};
    }
    #foreach my $var (qw(r dcn dav teav wt d ri tsav wh wi rh tav ft scn v m pp fw sav)) {
    @items = qw(r dcn dav teav wt d ri tsav wh wi rh tav ft scn v m pp fw sav);
    while ( @items ) {
      my $var = shift( @items );
      $a->{ 'cau_' . $var } = $a->{ 'cau_' . $var } + $t{ 'cau_' . $var };
    }
    foreach my $idx ( ( 0, 1 ) ) {
      #foreach my $var (qw(r dcn dav teav wt ph d ri tsav wh pav wi rh tav ft scn v m pp fw p sav pm pcn)) {
      my @items2 = qw(r dcn dav teav wt ph d ri tsav wh pav wi rh tav ft scn v m pp fw p sav pm pcn);
      while ( @items2 ) {
        my $var = shift( @items2 );
        $a->{ 'cal_cpy' . $idx . '_' . $var } = $a->{ 'cal_cpy' . $idx . '_' . $var } + $t{ 'cal_cpy' . $idx . '_' . $var };
      }
    }
  }
  else {
    my %a;
    $vdiskcache_accum->{$dsk} = \%a;
    $a{time}                = $tm;
    $a{int}                 = $int;
    $a{timeunit}            = $tmu;
    $a{sizeunit}            = $szu;
    #foreach my $var (qw(cv cm ctps ctds ctrhs ctrhps ctrs ctwhs ctws ctwfts ctwwts ctwfws ctwfwshs)) {
    @items = qw(cv cm ctps ctds ctrhs ctrhps ctrs ctwhs ctws ctwfts ctwwts ctwfws ctwfwshs);
    while ( @items ) {
      my $var = shift( @items );
      $a{$var} = $t{$var};
    }
    #foreach my $var (qw(r dcn dav teav wt d ri tsav wh wi rh tav ft scn v m pp fw sav)) {
    @items = qw(r dcn dav teav wt d ri tsav wh wi rh tav ft scn v m pp fw sav);
    while ( @items ) {
      my $var = shift( @items );
      $a{ 'cau_' . $var } = $t{ 'cau_' . $var };
    }
    foreach my $idx ( ( 0, 1 ) ) {
      #foreach my $var (qw(r dcn dav teav wt ph d ri tsav wh pav wi rh tav ft scn v m pp fw p sav pm pcn)) {
      my @items2 = qw(r dcn dav teav wt ph d ri tsav wh pav wi rh tav ft scn v m pp fw p sav pm pcn);
      while ( @items2 ) {
        my $var = shift( @items2 );
        $a{ 'cal_cpy' . $idx . '_' . $var } = $t{ 'cal_cpy' . $idx . '_' . $var };
      }
    }
  }
}

sub VDiskCachePrintHeader {
  my ( $prev_data_ref, $last_data_ref, $fh ) = @_;
  #
  my @nodes = keys( %{ $prev_data_ref->{svc_node} } );
  my $p_time   = $prev_data_ref->{svc_vdsk}->{ $nodes[0] }->{timestamp};
  my $l_time   = $last_data_ref->{svc_vdsk}->{ $nodes[0] }->{timestamp};
  my $interval = str2time($l_time) - str2time($p_time);
  #
  print $fh "\nVolume Cache Level Statistics\n";
  print $fh "\tInterval Start:   ", $p_time,   "\n";
  print $fh "\tInterval End:     ", $l_time,   "\n";
  print $fh "\tInterval Length:  ", $interval, " seconds\n";
  print $fh "\tStorage Timezone: ", $cfg_ref->{svc_system}->{'time_zone'}, "\n";
  print $fh "---------------------\n";
  #
  print $fh "Volume ID,Time,Interval (s),Volume (Vdisk) Name,Cache read hits (%),Cache write hits (%),Read cache usage (kB),Write cache usage (kB),Total cache usage (kB),Cache data prestaged (kB/s),Cache data destaged (kB/s),Cache read hits (%),Cache read hits on prestaged data (%),Cache write hits on dirty data (%),Cache writes in Flush Through mode (kB/s),Cache writes in Write Through mode (kB/s),Cache writes in Fast Write mode (kB/s),Cache writes in Fast Write mode that were written in Write Through mode due to the lack of memory (kB/s),";
  print $fh "Upper cache read IOs,Upper cache read (kB/s),Upper cache read misses (kB/s),Upper cache read hits (kB/s),Upper cache read hit percentage,Upper cache write IOs,Upper cache writethrough writes (kB/s),Upper cache write hits (kB/s),Upper cache flush through writes (kB/s),Upper cache fast write writes (kB/s),Upper cache write hit percentage,";
  print $fh "Lower cache copy 0 read IOs,Lower cache copy 0 read (kB/s),Lower cache copy 0 read misses (kB/s),Lower cache copy 0 read hits (kB/s),Lower cache copy 0 read hit percentage,Lower cache copy 0 write IOs,Lower cache copy 0 write through writes (kB/s),Lower cache copy 0 write hits (kB/s),Lower cache copy 0 flush through writes (kB/s),Lower cache copy 0 fast write writes (kB/s),Lower cache copy 0 write hit percentage,";
  print $fh "Lower cache copy 1 read IOs,Lower cache copy 1 read (kB/s),Lower cache copy 1 read misses (kB/s),Lower cache copy 1 read hits (kB/s),Lower cache copy 1 read hit percentage,Lower cache copy 1 write IOs,Lower cache copy 1 write through writes (kB/s),Lower cache copy 1 write hits (kB/s),Lower cache copy 1 flush through writes (kB/s),Lower cache copy 1 fast write writes (kB/s),Lower cache copy 1 write hit percentage,\n";
  return 0;
}

sub VDiskCachePrint {
  my $fh = shift;
  #
  #my @disks = keys( %{$vdisk_accum} );
  #foreach my $dsk ( sort { $a <=> $b } (@disks) ) {
  #
  my @disks = sort { $a <=> $b } ( keys( %{$vdiskcache_accum} ) );
  while ( @disks ) {
    my $dsk = shift( @disks );
    my ( $c, $rtpo, $wtpo, $rlpo, $wlpo, $xlpo, $olpo );
    my $p = $vdiskcache_accum->{$dsk};
    if ( defined $cfg_ref->{svc_vdsk}->{ sprintf( "%04d", $dsk ) } && defined $cfg_ref->{svc_vdsk}->{ sprintf( "%04d", $dsk ) }->{name} ) {
      $c = $cfg_ref->{svc_vdsk}->{ sprintf( "%04d", $dsk ) };
    }
    else {
      %{$c} = ( "name" => "" );
    }

    # Cache
    $p->{ctpps} = $p->{ctps} * $p->{sizeunit} / $p->{int};
    $p->{ctdps} = $p->{ctds} * $p->{sizeunit} / $p->{int};
    if   ( $p->{ctrs} > 0 ) { $p->{ctrhr} = $p->{ctrhs} * 100 / $p->{ctrs}; }
    else                    { $p->{ctrhr} = 0; }
    if   ( $p->{ctrs} > 0 ) { $p->{ctrhrp} = $p->{ctrhps} * 100 / $p->{ctrs}; }
    else                    { $p->{ctrhrp} = 0; }
    if   ( $p->{ctws} > 0 ) { $p->{ctwhr} = $p->{ctwhs} * 100 / $p->{ctws}; }
    else                    { $p->{ctwhr} = 0; }
    $p->{ctwftps}   = $p->{ctwfts} * $p->{sizeunit} / $p->{int};
    $p->{ctwwtps}   = $p->{ctwwts} * $p->{sizeunit} / $p->{int};
    $p->{ctwfwps}   = $p->{ctwfws} * $p->{sizeunit} / $p->{int};
    $p->{ctwfwshps} = $p->{ctwfwshs} * $p->{sizeunit} / $p->{int};

    # Upper cache
    $p->{cau_rall}   = $p->{cau_r} + $p->{cau_rh};
    $p->{cau_rips}   = $p->{cau_ri} / $p->{int};
    $p->{cau_rallps} = $p->{cau_rall} / 2 / $p->{int};
    $p->{cau_rps}    = $p->{cau_r} / 2 / $p->{int};
    $p->{cau_rhps}   = $p->{cau_rh} / 2 / $p->{int};
    if   ( $p->{cau_rall} > 0 ) { $p->{cau_rhpcn} = $p->{cau_rh} * 100 / $p->{cau_rall}; }
    else                        { $p->{cau_rhpcn} = 0; }
    $p->{cau_wall} = $p->{cau_wt} + $p->{cau_ft} + $p->{cau_fw};
    $p->{cau_wips} = $p->{cau_wi} / $p->{int};
    $p->{cau_wtps} = $p->{cau_wt} / 2 / $p->{int};
    $p->{cau_whps} = $p->{cau_wh} / 2 / $p->{int};
    $p->{cau_ftps} = $p->{cau_ft} / 2 / $p->{int};
    $p->{cau_fwps} = $p->{cau_fw} / 2 / $p->{int};
    if   ( $p->{cau_wall} ) { $p->{cau_whpcn} = $p->{cau_wh} * 100 / $p->{cau_wall}; }
    else                    { $p->{cau_whpcn} = 0; }

    # Lower cache - copy0
    $p->{cal_cpy0_rall}   = $p->{cal_cpy0_r} + $p->{cal_cpy0_rh};
    $p->{cal_cpy0_rips}   = $p->{cal_cpy0_ri} / $p->{int};
    $p->{cal_cpy0_rallps} = $p->{cal_cpy0_rall} / 2 / $p->{int};
    $p->{cal_cpy0_rps}    = $p->{cal_cpy0_r} / 2 / $p->{int};
    $p->{cal_cpy0_rhps}   = $p->{cal_cpy0_rh} / 2 / $p->{int};
    if   ( $p->{cal_cpy0_rall} > 0 ) { $p->{cal_cpy0_rhpcn} = $p->{cal_cpy0_rh} * 100 / $p->{cal_cpy0_rall}; }
    else                             { $p->{cal_cpy0_rhpcn} = 0; }
    $p->{cal_cpy0_wall} = $p->{cal_cpy0_wt} + $p->{cal_cpy0_ft} + $p->{cal_cpy0_fw};
    $p->{cal_cpy0_wips} = $p->{cal_cpy0_wi} / $p->{int};
    $p->{cal_cpy0_wtps} = $p->{cal_cpy0_wt} / 2 / $p->{int};
    $p->{cal_cpy0_whps} = $p->{cal_cpy0_wh} / 2 / $p->{int};
    $p->{cal_cpy0_ftps} = $p->{cal_cpy0_ft} / 2 / $p->{int};
    $p->{cal_cpy0_fwps} = $p->{cal_cpy0_fw} / 2 / $p->{int};
    if   ( $p->{cal_cpy0_wall} ) { $p->{cal_cpy0_whpcn} = $p->{cal_cpy0_wh} * 100 / $p->{cal_cpy0_wall}; }
    else                         { $p->{cal_cpy0_whpcn} = 0; }

    # Lower cache - copy1
    $p->{cal_cpy1_rall}   = $p->{cal_cpy1_r} + $p->{cal_cpy1_rh};
    $p->{cal_cpy1_rips}   = $p->{cal_cpy1_ri} / $p->{int};
    $p->{cal_cpy1_rallps} = $p->{cal_cpy1_rall} / 2 / $p->{int};
    $p->{cal_cpy1_rps}    = $p->{cal_cpy1_r} / 2 / $p->{int};
    $p->{cal_cpy1_rhps}   = $p->{cal_cpy1_rh} / 2 / $p->{int};
    if   ( $p->{cal_cpy1_rall} > 0 ) { $p->{cal_cpy1_rhpcn} = $p->{cal_cpy1_rh} * 100 / $p->{cal_cpy1_rall}; }
    else                             { $p->{cal_cpy1_rhpcn} = 0; }
    $p->{cal_cpy1_wall} = $p->{cal_cpy1_wt} + $p->{cal_cpy1_ft} + $p->{cal_cpy1_fw};
    $p->{cal_cpy1_wips} = $p->{cal_cpy1_wi} / $p->{int};
    $p->{cal_cpy1_wtps} = $p->{cal_cpy1_wt} / 2 / $p->{int};
    $p->{cal_cpy1_whps} = $p->{cal_cpy1_wh} / 2 / $p->{int};
    $p->{cal_cpy1_ftps} = $p->{cal_cpy1_ft} / 2 / $p->{int};
    $p->{cal_cpy1_fwps} = $p->{cal_cpy1_fw} / 2 / $p->{int};
    if   ( $p->{cal_cpy1_wall} ) { $p->{cal_cpy1_whpcn} = $p->{cal_cpy1_wh} * 100 / $p->{cal_cpy1_wall}; }
    else                         { $p->{cal_cpy1_whpcn} = 0; }

    # Cache read hits (%)
    if ( $p->{cal_cpy0_rhpcn} > 0 && $p->{cal_cpy1_rhpcn} ) {
      $p->{ctrhr} = $p->{cau_rhpcn} + ( $p->{cal_cpy0_rhpcn} + $p->{cal_cpy1_rhpcn} ) / 2;
    }
    else {
      $p->{ctrhr} = $p->{cau_rhpcn} + $p->{cal_cpy0_rhpcn} + $p->{cal_cpy1_rhpcn};
    }

    # Cache write hits (%),
    if ( $p->{cal_cpy0_whpcn} > 0 && $p->{cal_cpy1_whpcn} ) {
      $p->{ctwhr} = $p->{cau_whpcn} + ( $p->{cal_cpy0_whpcn} + $p->{cal_cpy1_whpcn} ) / 2;
    }
    else {
      $p->{ctwhr} = $p->{cau_whpcn} + $p->{cal_cpy0_whpcn} + $p->{cal_cpy1_whpcn};
    }

    # Total cache usage (kB) - v
    if ( $p->{cal_cpy0_v} > 0 && $p->{cal_cpy1_v} ) {
      $p->{cvb} = ( $p->{cau_v} + ( $p->{cal_cpy0_v} + $p->{cal_cpy1_v} ) / 2 ) / 2;
    }
    else {
      $p->{cvb} = ( $p->{cau_v} + $p->{cal_cpy0_v} + $p->{cal_cpy1_v} ) / 2;
    }

    printf $fh (
      "%04d,%s,%d,%s,%.3f,%.3f,%d,%d,%d,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,",

      # Volume ID,Time,Interval (s),
      $dsk, $p->{time}, $p->{int},

      # Volume (Vdisk) Name,
      $c->{name},

      # Cache read hits (%),Cache write hits (%),
      $p->{ctrhr}, $p->{ctwhr},

      # Read cache usage (kB),Write cache usage (kB),Total cache usage (kB)
      ( $p->{cv} - $p->{cm} ) / 2, $p->{cm} / 2, $p->{cvb},

      # Cache data prestaged (kB/s),Cache data destaged (kB/s),
      ConvSizeUnits( "KB", $p->{ctpps} ), ConvSizeUnits( "KB", $p->{ctdps} ),

      # Cache read hits (%),Cache read hits on prestaged data (%),Cache write hits on dirty data (%),
      $p->{ctrhr}, $p->{ctrhrp}, $p->{ctwhr},

      # Cache writes in Flush Through mode (kB/s),Cache writes in Write Through mode (kB/s),
      ConvSizeUnits( "KB", $p->{ctwftps} ), ConvSizeUnits( "KB", $p->{ctwwtps} ),

      # Cache writes in Fast Write mode (kB/s),Cache writes in Fast Write mode that were written in Write Through mode due to the lack of memory (kB/s)
      ConvSizeUnits( "KB", $p->{ctwfwps} ), ConvSizeUnits( "KB", $p->{ctwfwshps} ),
    );
    printf $fh (
      "%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,",

      # Upper cache read IOs,Upper cache read (kB/s),Upper cache read misses (kB/s),Upper cache read hits (kB/s),Upper cache read hit percentage,
      $p->{cau_rips}, $p->{cau_rallps}, $p->{cau_rps}, $p->{cau_rhps}, $p->{cau_rhpcn},

      # Upper cache write IOs,Upper cache writethrough writes (kB/s),Upper cache write hits (kB/s),Upper cache flush through writes (kB/s),Upper cache fast write writes (kB/s),
      $p->{cau_wips}, $p->{cau_wtps}, $p->{cau_whps}, $p->{cau_ftps}, $p->{cau_fwps}, $p->{cau_whpcn},
    );
    printf $fh (
      "%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,",

      # Lower cache copy 0 read IOs,Lower cache copy 0 read (kB/s),Lower cache copy 0 read misses (kB/s),Lower cache copy 0 read hits (kB/s),Lower cache copy 0 read hit percentage,
      $p->{cal_cpy0_rips}, $p->{cal_cpy0_rallps}, $p->{cal_cpy0_rps}, $p->{cal_cpy0_rhps}, $p->{cal_cpy0_rhpcn},

      # Lower cache copy 0 write IOs,Lower cache copy 0 write through writes (kB/s),Lower cache copy 0 write hits (kB/s),Lower cache copy 0 flush through writes (kB/s),Lower cache copy 0 fast write writes (kB/s),
      $p->{cal_cpy0_wips}, $p->{cal_cpy0_wtps}, $p->{cal_cpy0_whps}, $p->{cal_cpy0_ftps}, $p->{cal_cpy0_fwps}, $p->{cal_cpy0_whpcn},
    );
    printf $fh (
      "%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,\n",

      # Lower cache copy 1 read IOs,Lower cache copy 1 read (kB/s),Lower cache copy 1 read misses (kB/s),Lower cache copy 1 read hits (kB/s),Lower cache copy 1 read hit percentage,
      $p->{cal_cpy1_rips}, $p->{cal_cpy1_rallps}, $p->{cal_cpy1_rps}, $p->{cal_cpy1_rhps}, $p->{cal_cpy1_rhpcn},

      # Lower cache copy 1 write IOs,Lower cache copy 1 write through writes (kB/s),Lower cache copy 1 write hits (kB/s),Lower cache copy 1 flush through writes (kB/s),Lower cache copy 1 fast write writes (kB/s),
      $p->{cal_cpy1_wips}, $p->{cal_cpy1_wtps}, $p->{cal_cpy1_whps}, $p->{cal_cpy1_ftps}, $p->{cal_cpy1_fwps}, $p->{cal_cpy1_whpcn},
    );
  }

}

###############################################################################
#
# PortStatistics
#
# 1. Called by CountData
#
###############################################################################
sub PortStatistics {
  my ( $prev_data_ref, $last_data_ref, $fh ) = @_;
  my @nodes = keys( %{ $prev_data_ref->{svc_node} } );
  #
  my $p_time   = $prev_data_ref->{svc_node}->{ $nodes[0] }->{timestamp};
  my $l_time   = $last_data_ref->{svc_node}->{ $nodes[0] }->{timestamp};
  my $interval = str2time($l_time) - str2time($p_time);
  #
  print $fh "\nPort Level Statistics\n";
  print $fh "\tInterval Start:   ", $p_time,   "\n";
  print $fh "\tInterval End:     ", $l_time,   "\n";
  print $fh "\tInterval Length:  ", $interval, " seconds\n";
  print $fh "\tStorage Timezone: ", $cfg_ref->{svc_system}->{'time_zone'}, "\n";
  print $fh "---------------------\n";
  #
  foreach my $node ( sort(@nodes) ) {
    my $ptm = $prev_data_ref->{svc_node}->{$node}->{timestamp};
    my $ltm = $last_data_ref->{svc_node}->{$node}->{timestamp};
    my $int = str2time($ltm) - str2time($ptm);
    if ( $int <= 0 ) {
      &warning("Interval lengt is <= 0 for Port Level Statistic. Time: $ltm. Node: $node.");
      return SVCPRF210W;
    }
    my $szunit    = &GetSizeUnits( $prev_data_ref->{svc_node}->{$node}->{sizeUnits} );
    my $tmunit    = &GetTimeUnits( $prev_data_ref->{svc_node}->{$node}->{timeUnits} );
    my $pdata_ref = \@{ $prev_data_ref->{svc_node}->{$node}->{port} };
    my $ldata_ref = \@{ $last_data_ref->{svc_node}->{$node}->{port} };

    my $ports = &GetPortList($pdata_ref);
    foreach my $rec ( @{$ports} ) {
      my $precdata_ref = 0;
      my $lrecdata_ref = 0;
      $precdata_ref = &GetPortData( $rec, $pdata_ref );
      $lrecdata_ref = &GetPortData( $rec, $ldata_ref );
      if ( $precdata_ref == 0 || $lrecdata_ref == 0 ) {
        &warning("Data for Port $rec not valid. Continue.");
        next;
      }
      &PortDiff( $lrecdata_ref, $precdata_ref, $int, $node, $szunit, $tmunit, $l_time );
    }
  }
  &PortPrint( $fh );
  undef %{$port_accum};
  return 0;
}

sub GetPortList {
  my ($p_ref) = @_;
  my $d;
  foreach my $a ( @{$p_ref} ) {
    push( @{$d}, $a->{id} );
  }
  return $d;
}

sub GetPortData {
  my ( $d, $d_ref ) = @_;
  foreach my $a ( @{$d_ref} ) {
    if ( $d == $a->{id} ) {
      return \%{$a};
    }
  }
}

sub PortDiff {
  my ( $l, $p, $int, $node, $szu, $tmu, $tm ) = @_;
  my ( $ro, $wo, $rb, $wb, $rops, $wops, $rbps, $wbps, $rl, $wl, $xl );
  my $prt = $p->{id};
  #

  my %a = ( 'bbcz', 0, 'icrc', 0, 'itw', 0, 'lf', 0, 'lsi', 0, 'lsy', 0, 'pspe', 0 );
  $port_accum->{ $node . "_p" . sprintf( "%02d", $prt ) } = \%a;

  foreach my $var (qw(cet het lnet rmet cer her lner rmer cbt hbt lnbt rmbt cbr hbr lnbr rmbr lf lsi lsy pspe itw icrc bbcz dtdt)) {
    if ( defined $l->{$var} && defined $p->{$var} ) {
      $a{$var} = DiffCalc( $l->{$var}, $p->{$var}, "Port: " . $prt . " var: " . $var );
    }
    else {
      $a{$var} = 0;
    }
  }
      #
  foreach my $var (qw(node type wwpn fc_wwpn fcoe_wwpn iqn txpwr rxpwr)) {
    if   ( defined $l->{$var} ) { $a{$var} = $l->{$var}; }
    else                        { $a{$var} = ""; }
  }
  #
  $a{time}     = $tm;
  $a{interval} = $int;
  $a{node}     = $node;
  $a{timeunit} = $tmu;
  $a{sizeunit} = $szu;
}

sub DiffCalc {
  my ( $l, $p, $m ) = @_;
  my $res;
  if ( ($p) =~ /[\s_a-zA-Z]+/ ) {
    $res = $l;
    warning( "$m - Argument " . $p . " is not numeric (prev = $p, last = $l)" );
  }
  elsif ( ($l) =~ /[\s_a-zA-Z]+/ ) {
    $res = $p;
    warning( "$m - Argument " . $l . " is not numeric (prev = $p, last = $l)" );
  }
  elsif ( $l >= $p ) {
    $res = $l - $p;
  }
  else {
    $res = $l;
    warning("$m - Negative difference occured (prev = $p, last = $l)");
  }
  return ($res);
}

sub PortPowerDbm {
  my $pwr = shift;
  my $status = shift;
  if ( $status ne "active" ) { return ""; }
  if ( $pwr eq "" ) { return ""; }
  if ( $pwr le 0 ) {
    warning( "SFP Power less or equal to zero [" . $pwr . "]" );
    return "";
  }
  # return ( sprintf( "%.3f", 10 * log( $pwr / 1000 ) ) ); # --> it is wrong logarythm implementation
  return ( sprintf( "%.3f", 10 * log( $pwr / 1000 ) / log(10) ) );
}    ## sub PortPowerDbm

sub PortPrint {
  my $fh = shift;

  # Port,Time,Interval (s),
  # Port Send IO Rate (IO/s),Port Receive IO Rate (IO/s),Total Port IO Rate (IO/s),
  # Port Send Data Rate (KB/s),Port Receive Data Rate (KB/s),Total Port Data Rate (KB/s),
  # Port Send Transfer Size (kB),Port Receive Transfer Size (kB),Overall Port Transfer Size (kB),
  # Port to Host Send IO Rate (IO/s),Port to Host Receive IO Rate (IO/s),Overall Port to Host IO Rate (IO/s),
  # Port to Host Send Data Rate (KB/s),Port to Host Receive Data Rate (KB/s),Overall Port to Host Data Rate (KB/s),
  # Port to Controller Send IO Rate (IO/s),Port to Controller Receive IO Rate (IO/s),Overall Port to Controller IO Rate (IO/s),
  # Port to Controller Send Data Rate (KB/s),Port to Controller Receive Data Rate (KB/s),Overall Port to Controller Data Rate (KB/s),
  # Port to Local Node Send IO Rate (IO/s),Port to Local Node Receive IO Rate (IO/s),Overall Port to Local Node IO Rate (IO/s),
  # Port to Local Node Send Data Rate (KB/s),Port to Local Node Receive Data Rate (KB/s),Overall Port to Local Node Data Rate (KB/s),
  # Port to Remote Node Send IO Rate (IO/s),Port to Remote Node Receive IO Rate (IO/s),Overall Port to Remote Node IO Rate (IO/s),
  # Port to Remote Node Send Data Rate (KB/s),Port to Remote Node Receive Data Rate (KB/s),Overall Port to Reomte Node Data Rate (KB/s),
  # Link Failure,Loss of Synch,Loss of Signal,Primitive Sequence Protocol Error,Invalid Transmission Word Count,Invalid CRC Count,Zero b2b / Delayed Transmission (%),
  # Node,Port type,WWPN,FC WWPN,FCoE WWPN,iSCSI IQN
  # SFP TxPower (dBm),SFP RxPower (dBm)
  print $fh "Port,Time,Interval (s),Port Send IO Rate (IO/s),Port Receive IO Rate (IO/s),Total Port IO Rate (IO/s),Port Send Data Rate (KB/s),Port Receive Data Rate (KB/s),Total Port Data Rate (KB/s),Port Send Transfer Size (kB),Port Receive Transfer Size (kB),Overall Port Transfer Size (kB),Port to Host Send IO Rate (IO/s),Port to Host Receive IO Rate (IO/s),Overall Port to Host IO Rate (IO/s),Port to Host Send Data Rate (KB/s),Port to Host Receive Data Rate (KB/s),Overall Port to Host Data Rate (KB/s),Port to Controller Send IO Rate (IO/s),Port to Controller Receive IO Rate (IO/s),Overall Port to Controller IO Rate (IO/s),Port to Controller Send Data Rate (KB/s),Port to Controller Receive Data Rate (KB/s),Overall Port to Controller Data Rate (KB/s),Port to Local Node Send IO Rate (IO/s),Port to Local Node Receive IO Rate (IO/s),Overall Port to Local Node IO Rate (IO/s),Port to Local Node Send Data Rate (KB/s),Port to Local Node Receive Data Rate (KB/s),Overall Port to Local Node Data Rate (KB/s),Port to Remote Node Send IO Rate (IO/s),Port to Remote Node Receive IO Rate (IO/s),Overall Port to Remote Node IO Rate (IO/s),Port to Remote Node Send Data Rate (KB/s),Port to Remote Node Receive Data Rate (KB/s),Overall Port to Reomte Node Data Rate (KB/s),Link Failure,Loss of Synch,Loss of Signal,Primitive Sequence Protocol Error,Invalid Transmission Word Count,Invalid CRC Count,Zero b2b / Delayed Transmission (%),Node,Port type,WWPN,FC WWPN,FCoE WWPN,iSCSI IQN,SFP TxPower (dBm),SFP RxPower (dBm),\n";
  my @ports = keys( %{$port_accum} );
  foreach my $prt ( sort (@ports) ) {
    my ( $et, $etps, $er, $erps, $bt, $btps, $br, $brps, $ttps, $trps ) = ( 0, 0, 0, 0, 0, 0, 0, 0, 0, 0 );
    my $p = $port_accum->{$prt};
    #
    $et   = ( $p->{cet} + $p->{het} + $p->{lnet} + $p->{rmet} );
    $etps = $et / $p->{interval};                                                   # Send IO Rate (IO/s);
    $er   = ( $p->{cer} + $p->{her} + $p->{lner} + $p->{rmer} );
    $erps = $er / $p->{interval};                                                   # Receive IO Rate (IO/s)
    $bt   = ( $p->{cbt} + $p->{hbt} + $p->{lnbt} + $p->{rmbt} ) * $p->{sizeunit};
    $btps = $bt / 1024 / $p->{interval};                                            # Send Data Rate (KB/s)
    $br   = ( $p->{cbr} + $p->{hbr} + $p->{lnbr} + $p->{rmbr} ) * $p->{sizeunit};
    $brps = $br / 1024 / $p->{interval};                                            # Receive Data Rate (KB/s)
    if   ( $et > 0 ) { $ttps = $bt / 1024 / $et }
    else             { $ttps = 0 }                                                  # Send Transfer Size (kB)
    if   ( $er > 0 ) { $trps = $br / 1024 / $er }
    else             { $trps = 0 }                                                  # Receive Transfer Size (kB)

    # Port 8Gbps -> Zero b2b (%) / Port 16Gbps -> Data Transmission Delayed Time (the total time in microseconds)
    my $bbcz = 0;
    my $fcportstatus="";
    if ( $p->{type} eq "FC" && defined $cfg_ref->{svc_portfc}->{$prt} ) {
      if ( $cfg_ref->{svc_portfc}->{$prt}->{type} eq "fc" ) {
        $fcportstatus = $cfg_ref->{svc_portfc}->{$prt}->{'status'};
        if ( $cfg_ref->{svc_portfc}->{$prt}->{port_speed} eq "8Gb" ) {
          $bbcz = $p->{bbcz} / $p->{interval} / 10000;
        }
        elsif ( $cfg_ref->{svc_portfc}->{$prt}->{port_speed} eq "16Gb" ) {
          $bbcz = $p->{dtdt} / $p->{interval} / 10000;
        }
        else {
          $bbcz = $p->{bbcz} / $p->{interval} / 10000;
        }
      }
    }

    printf $fh (
      "%s,%s,%d,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%d,%s,%d,%d,%d,%d,%.3f,%s,%s,%s,%s,%s,%s,%s,%s,\n",
      $prt,                                                $p->{time}, $p->{interval},
      $etps,                                               $erps,      $etps + $erps,
      $btps,                                               $brps,      $btps + $brps,
      $ttps,                                               $trps, ( $ttps + $trps ) / 2,
      $p->{het} / $p->{interval},                          $p->{her} / $p->{interval}, ( $p->{het} + $p->{her} ) / $p->{interval},
      $p->{hbt} * $p->{sizeunit} / 1024 / $p->{interval},  $p->{hbr} * $p->{sizeunit} / 1024 / $p->{interval}, ( $p->{hbt} + $p->{hbr} ) * $p->{sizeunit} / 1024 / $p->{interval},
      $p->{cet} / $p->{interval},                          $p->{cer} / $p->{interval}, ( $p->{cet} + $p->{cer} ) / $p->{interval},
      $p->{cbt} * $p->{sizeunit} / 1024 / $p->{interval},  $p->{cbr} * $p->{sizeunit} / 1024 / $p->{interval}, ( $p->{cbt} + $p->{cbr} ) * $p->{sizeunit} / 1024 / $p->{interval},
      $p->{lnet} / $p->{interval},                         $p->{lner} / $p->{interval}, ( $p->{lnet} + $p->{lner} ) / $p->{interval},
      $p->{lnbt} * $p->{sizeunit} / 1024 / $p->{interval}, $p->{lnbr} * $p->{sizeunit} / 1024 / $p->{interval}, ( $p->{lnbt} + $p->{lnbr} ) * $p->{sizeunit} / 1024 / $p->{interval},
      $p->{rmet} / $p->{interval},                         $p->{rmer} / $p->{interval}, ( $p->{rmet} + $p->{rmer} ) / $p->{interval},
      $p->{rmbt} * $p->{sizeunit} / 1024 / $p->{interval}, $p->{rmbr} * $p->{sizeunit} / 1024 / $p->{interval}, ( $p->{rmbt} + $p->{rmbr} ) * $p->{sizeunit} / 1024 / $p->{interval},
      $p->{lf},                                            $p->{lsy}, $p->{lsi}, $p->{pspe}, $p->{itw}, $p->{icrc}, $bbcz,
      $p->{node},                                          $p->{type}, $p->{wwpn}, $p->{fc_wwpn}, $p->{fcoe_wwpn}, $p->{iqn},
      PortPowerDbm( $p->{txpwr}, $fcportstatus ),                         PortPowerDbm( $p->{rxpwr}, $fcportstatus ),
    );
  }

}

###############################################################################
#
# MDiskGroupCapacityStatistics
#
# 1. Called by CountData
#
###############################################################################
sub MDiskGroupCapacityStatistics {
  my ( $prev_data_ref, $last_data_ref, $fh ) = @_;
  #
  my @nodes = keys( %{ $prev_data_ref->{svc_node} } );
  #
  my $p_time   = $prev_data_ref->{svc_node}->{ $nodes[0] }->{timestamp};
  my $l_time   = $last_data_ref->{svc_node}->{ $nodes[0] }->{timestamp};
  my $interval = str2time($l_time) - str2time($p_time);
  #
  print $fh "\nPool Capacity Statistics\n";
  print $fh "\tInterval Start:   ", $p_time,   "\n";
  print $fh "\tInterval End:     ", $l_time,   "\n";
  print $fh "\tInterval Length:  ", $interval, " seconds\n";
  print $fh "\tStorage Timezone: ", $cfg_ref->{svc_system}->{'time_zone'}, "\n";
  print $fh "---------------------\n";

  print $fh "name,id,status,mdisk count,volume count,capacity (TB),extent size,free capacity (TB),virtual capacity (TB),used capacity (TB),real capacity (TB),overallocation,warning (%),easy tier,easy tier status,TIER-0 type,TIER-0 mdisk count,TIER-0 capacity (TB),TIER-0 free capacity (TB),TIER-1 type,TIER-1 mdisk count,TIER-1 capacity (TB),TIER-1 free capacity (TB),TIER-2 type,TIER-2 mdisk count,TIER-2 capacity (TB),TIER-2 free capacity (TB),compression active,compression virtual capacity (TB),compression compressed capacity (TB),compression uncompressed capacity (TB),TIER-HCF type,TIER-HCF mdisk count,TIER-HCF capacity (TB),TIER-HCF free capacity (TB),reclaimable capacity (GB),physical capacity (TB),physical free capacity (TB),TIER-SCM type,TIER-SCM mdisk count,TIER-SCM capacity (TB),TIER-SCM free capacity (TB),type,parent_mdisk_grp_id,parent_mdisk_grp_name,child_mdisk_grp_count,child_mdisk_grp_capacity (TB),\n";

  # id,name,status,mdisk_count,vdisk_count,
  # capacity (TB),extent_size,free_capacity (TB),virtual_capacity (TB),used_capacity (TB),real_capacity (TB),overallocation,warning,
  # easy_tier,easy_tier_status,
  # tier_0,tier_0_mdisk_count,tier_0_capacity,tier_0_free_capacity,
  # tier_1,tier_1_mdisk_count,tier_1_capacity,tier_1_free_capacity,
  # tier_2,tier_2_mdisk_count,tier_2_capacity,tier_2_free_capacity,
  # compression_active,compression_virtual_capacity,compression_compressed_capacity,compression_uncompressed_capacity,
  # tier_0n,tier_0n_mdisk_count,tier_0n_capacity,tier_0n_free_capacity,
  # reclaimable_capacity,physical_capacity,physical_free_capacity
  # tier_scm,tier_scm_mdisk_count,tier_scm_capacity,tier_scm_free_capacity,
  # type,parent_mdisk_grp_id,parent_mdisk_grp_name,child_mdisk_grp_count,child_mdisk_grp_capacity (TB),

  my @rec = keys( %{$mdiskgrp_cap} );
  foreach my $name ( sort (@rec) ) {
    my $c = $mdiskgrp_cap->{$name};
    #foreach my $tn (qw(tier_0 tier_0n tier_scm tier_1 tier_2)) {
    #  if ( not defined( $c->{$tn} ) ) {
    #    if    ( $tn eq "tier_0" )   { $c->{$tn} = "tier0_flash"; }
    #    elsif ( $tn eq "tier_0n" )  { $c->{$tn} = "tier1_flash"; }
    #    elsif ( $tn eq "tier_scm" ) { $c->{$tn} = "tier_scm"; }
    #    elsif ( $tn eq "tier_1" )   { $c->{$tn} = "enterprise"; }
    #    elsif ( $tn eq "tier_2" )   { $c->{$tn} = "nearline"; }
    #    $c->{ $tn . "_mdisk_count" }   = 0;
    #    $c->{ $tn . "_capacity" }      = 0;
    #    $c->{ $tn . "_free_capacity" } = 0;
    #  }
    #}
    foreach my $tn (qw(tier_scm tier0_flash tier1_flash tier_enterprise tier_nearline)) {
      if ( not defined( $c->{$tn} ) ) {
        $c->{ $tn . "_mdisk_count" }   = 0;
        $c->{ $tn . "_capacity" }      = 0;
        $c->{ $tn . "_free_capacity" } = 0;
      }
    }
    if ( not defined( $c->{easy_tier} ) )          { $c->{easy_tier}          = "no"; }
    if ( not defined( $c->{easy_tier_status} ) )   { $c->{easy_tier_status}   = "no"; }
    if ( not defined( $c->{compression_active} ) ) { $c->{compression_active} = "no"; }

    if ( not defined( $c->{parent_mdisk_grp_id} ) )      { $c->{parent_mdisk_grp_id}      = ""; }
    if ( not defined( $c->{parent_mdisk_grp_name} ) )    { $c->{parent_mdisk_grp_name}    = ""; }
    if ( not defined( $c->{child_mdisk_grp_count} ) )    { $c->{child_mdisk_grp_count}    = 0; }
    if ( not defined( $c->{child_mdisk_grp_capacity} ) ) { $c->{child_mdisk_grp_capacity} = 0; }

    my $pool_capacity = $c->{capacity};
    my $pool_physical_capacity = $c->{physical_capacity};

    # Child pool capacity correction - DISABLED (Splitting Parent Pool and Child pool)
    #if ( defined( $c->{child_mdisk_grp_capacity} ) && $c->{child_mdisk_grp_capacity} ne "" ) {
    #  $pool_capacity = $c->{capacity} - $c->{child_mdisk_grp_capacity};
    #  $pool_physical_capacity = $c->{physical_capacity} - $c->{child_mdisk_grp_capacity};
    #}
    printf $fh (
      "%s,%s,%s,%d,%d,%.3f,%d,%.3f,%.3f,%.3f,%.3f,%d,%d,%s,%s,%s,%d,%.3f,%.3f,%s,%d,%.3f,%.3f,%s,%d,%.3f,%.3f,%s,%.3f,%.3f,%.3f,%s,%d,%.3f,%.3f,%.3f,%.3f,%.3f,%s,%d,%.3f,%.3f,%s,%s,%s,%d,%.3f,\n",
      $c->{name}, $c->{id}, $c->{status}, $c->{mdisk_count}, $c->{vdisk_count},
      ConvSizeUnits( "TB", $pool_capacity ),         $c->{extent_size}, ConvSizeUnits( "TB", $c->{free_capacity} ),
      ConvSizeUnits( "TB", $c->{virtual_capacity} ), ConvSizeUnits( "TB", $c->{used_capacity} ),
      ConvSizeUnits( "TB", $c->{real_capacity} ),    $c->{overallocation}, $c->{warning},
      $c->{easy_tier}, $c->{easy_tier_status},
      $c->{tier0_flash},             $c->{tier0_flash_mdisk_count}, ConvSizeUnits( "TB", $c->{tier0_flash_capacity} ), ConvSizeUnits( "TB", $c->{tier0_flash_free_capacity} ),
      $c->{tier_enterprise},             $c->{tier_enterprise_mdisk_count}, ConvSizeUnits( "TB", $c->{tier_enterprise_capacity} ), ConvSizeUnits( "TB", $c->{tier_enterprise_free_capacity} ),
      $c->{tier_nearline},             $c->{tier_nearline_mdisk_count}, ConvSizeUnits( "TB", $c->{tier_nearline_capacity} ), ConvSizeUnits( "TB", $c->{tier_nearline_free_capacity} ),
      $c->{compression_active}, ConvSizeUnits( "TB",      $c->{compression_virtual_capacity} ),
      ConvSizeUnits( "TB", $c->{compression_compressed_capacity} ), ConvSizeUnits( "TB", $c->{compression_uncompressed_capacity} ),
      $c->{tier1_flash}, $c->{tier1_flash_mdisk_count}, ConvSizeUnits( "TB", $c->{tier1_flash_capacity} ), ConvSizeUnits( "TB", $c->{tier1_flash_free_capacity} ),
      ConvSizeUnits( "GB", $c->{reclaimable_capacity} ), ConvSizeUnits( "TB", $pool_physical_capacity ), ConvSizeUnits( "TB", $c->{physical_free_capacity} ),
      $c->{tier_scm}, $c->{tier_scm_mdisk_count}, ConvSizeUnits( "TB",         $c->{tier_scm_capacity} ),   ConvSizeUnits( "TB", $c->{tier_scm_free_capacity} ),
      $c->{type},     $c->{parent_mdisk_grp_id},  $c->{parent_mdisk_grp_name}, $c->{child_mdisk_grp_count}, ConvSizeUnits( "TB", $c->{child_mdisk_grp_capacity} )
    );
  }

}

###############################################################################
#
###############################################################################

sub ConvSizeUnits {
  my ( $unit, $size ) = @_;
  if ( !defined $size ) { $size = 0; }
  if ( $unit eq "KB" )  { return ( $size / 1024 ) }
  if ( $unit eq "MB" )  { return ( $size / 1048576 ) }
  if ( $unit eq "GB" )  { return ( $size / 1073741824 ) }
  if ( $unit eq "TB" )  { return ( $size / 1099511627776 ) }
}

sub GetSizeUnits {
  my $unit = shift;
  if ( not defined $unit ) {
    message("Size Units is not defined. Use defalt value 512B. Continue.");
    return 512;
  }
  if    ( $unit eq "1B" )   { return 1; }
  elsif ( $unit eq "512B" ) { return 512; }
  elsif ( $unit eq "1K" )   { return 1024; }
  elsif ( $unit eq "1M" )   { return 1024 * 1024; }
  elsif ( $unit eq "1G" )   { return 1024 * 1024 * 1024; }
}

sub GetTimeUnits {
  my $unit = shift;

  # msec
  return $unit;
}

sub mi_login_handler {
  my ( $ssh, $pty, $data ) = @_;

  # print "custom login handler called!";
  my $read = sysread( $pty, $$data, 1024, length $$data );
  if ($read) {

    # print "buffer: >$$data<\n";
    if ( $$data =~ s/.*://s ) {
      print $pty "$password\n";
      return 1;
    }
  }
  return 0;
}

# SSH Commands
sub openssh_new {
  my ( $host, $port, $user, $key, $timeout, $passwd, $pass_enable, $ctl_dir ) = @_;
  my $ssh;
  if ( !defined $ctl_dir ) {
    $ctl_dir = "";
  }

  eval {
    #Set alarm
    my $act_time = localtime();
    local $SIG{ALRM} = sub { die "$act_time: died in SIG ALRM"; };
    alarm($timeout);
    $password = $passwd;
    if ( !defined($ctl_dir) || $ctl_dir eq "" ) {
      $ctl_dir = tempdir( CLEANUP => 1 );    # It must be there because of : too long for Unix domain socket
    }
    if ( defined $pass_enable && $pass_enable eq "1" ) {
      $ssh = Xorux::Net::OpenSSH->new(
        $host, user => $user, strict_mode => 0, ctl_dir => $ctl_dir,
        master_opts => [
          '-q', -o => 'NumberOfPasswordPrompts=1',
          -p => $port,
          -o => 'StrictHostKeyChecking=no',
          -o => 'ConnectTimeout=80',
          -o => 'PreferredAuthentications=keyboard-interactive,password',
          -o => 'Compression=yes',
          -o => 'KexAlgorithms=+ecdh-sha2-nistp521,ecdh-sha2-nistp384,ecdh-sha2-nistp256'
        ],
        login_handler => \&mi_login_handler
      );
    }
    elsif ( defined $key && -r $key ) {
      $ssh = Xorux::Net::OpenSSH->new(
        $host, user => $user, key_path => $key, strict_mode => 0, ctl_dir => $ctl_dir,
        master_opts => [
          '-q',
          -p => $port,
          -o => 'StrictHostKeyChecking=no',
          -o => 'PreferredAuthentications=publickey',
          -o => 'ConnectTimeout=80',
          -o => 'Compression=yes',
          -o => 'KexAlgorithms=+ecdh-sha2-nistp521,ecdh-sha2-nistp384,ecdh-sha2-nistp256'
        ],
      );
    }
    else {    # with default keyfile (.ssh/id_rsa)
      $ssh = Xorux::Net::OpenSSH->new(
        $host, user => $user, strict_mode => 0, ctl_dir => $ctl_dir,
        master_opts => [
          '-q',
          -p => $port,
          -o => 'StrictHostKeyChecking=no',
          -o => 'PreferredAuthentications=publickey',
          -o => 'ConnectTimeout=80',
          -o => 'Compression=yes',
          -o => 'KexAlgorithms=+ecdh-sha2-nistp521,ecdh-sha2-nistp384,ecdh-sha2-nistp256'
        ],
      );
    }
    if ( $ssh->error ) {
      print STDERR ( "Error: Unable to connect to remote machine. " . $ssh->error . "\n" );
      $ssh = undef;
    }
    alarm(0);
  };
  if ($@) {
    if ( $@ =~ /died in SIG ALRM/ ) {
      my $act_time = localtime();
      print STDERR "Error: SSH connection timed out after : $timeout seconds\n";
      return undef;
    }
    print STDERR "Error: " . $@ . "\n";
    return undef;
  }
  return $ssh;
}

sub openssh_runcmd {
  my ( $ssh, $cmd, $timeout ) = @_;
  my $data = {};
  eval {
    #Set alarm
    my $act_time = localtime();
    local $SIG{ALRM} = sub { die "$act_time: died in SIG ALRM"; };
    alarm($timeout);
    $data = $ssh->capture($cmd);
    alarm(0);
  };
  if ($@) {
    if ( $@ =~ /died in SIG ALRM/ ) {
      my $act_time = localtime();
      print STDERR "Error: Command: $cmd timed out after : " . $timeout . " seconds\n";
      return undef;
    }
    print STDERR "Error: " . $@ . "\n";
    return undef;
  }
  return $data;
}

sub openssh_getfile {
  my ( $ssh, $files, $dir, $timeout ) = @_;
  eval {
    #Set alarm
    my $act_time = localtime();
    local $SIG{ALRM} = sub { die "$act_time: died in SIG ALRM"; };
    alarm($timeout);
    foreach my $fl ( @{$files} ) {
      $ssh->scp_get( { glob => 1, legacy => 1 }, $fl, $dir );
    }
    alarm(0);
  };
  if ($@) {
    if ( $@ =~ /died in SIG ALRM/ ) {
      my $act_time = localtime();
      print STDERR "Error: Command: scp_get timed out after : " . $timeout . " seconds\n";
      return undef;
    }
    print STDERR "Error: " . $@ . "\n";
    return undef;
  }
  return 0;
}

sub openssh_pipeout {
  my ( $ssh, $cmd, $timeout ) = @_;
  my $fh;
  eval {
    #Set alarm
    my $act_time = localtime();
    local $SIG{ALRM} = sub { die "$act_time: died in SIG ALRM"; };
    alarm($timeout);
    my $pid;
    ( $fh, $pid ) = $ssh->pipe_out( {}, @{$cmd} );
    if ( $ssh->error ) {
      print STDERR ( "Error: openssh_pipe_out failed. " . $ssh->error . "\n" );
      $fh = undef;
    }
    alarm(0);
  };
  if ($@) {
    if ( $@ =~ /died in SIG ALRM/ ) {
      my $act_time = localtime();
      print STDERR "Error: Command: " . join( " ", @{$cmd} ) . " timed out after : " . $timeout . " seconds\n";
      return undef;
    }
    print STDERR "Error: " . $@ . "\n";
    return undef;
  }
  return $fh;
}

sub openssh_disconnect {
  my ( $ssh, $timeout ) = @_;
  my $async = 0;
  my $rc    = 0;
  eval {
    #Set alarm
    my $act_time = localtime();
    local $SIG{ALRM} = sub { die "$act_time: died in SIG ALRM"; };
    alarm($timeout);
    my $pid;
    $ssh->disconnect($async);
    if ( $ssh->error ) {
      if ( $ssh->error =~ /aborted/ ) {    # async==0 -> aborted
                                           #print STDERR ("openssh_disconnect: ".$ssh->error."\n");
        $rc = 1;
      }
      elsif ( $ssh->error =~ /exit/ ) {    # async==0 -> exit
                                           #print STDERR ("openssh_disconnect: ".$ssh->error."\n");
        $rc = 1;
      }
      else {
        #print STDERR ("Error: openssh_disconnect failed. ".$ssh->error."\n");
        $rc = undef;
      }
    }
    alarm(0);
  };
  if ($@) {
    if ( $@ =~ /died in SIG ALRM/ ) {
      my $act_time = localtime();

      #print STDERR "Error: Session clossing on timed out after : $timeout seconds\n";
      return undef;
    }

    #print STDERR "Error: ".$@."\n";
    return undef;
  }
  return $rc;
}

sub cmdssh_setup {
  my ( $svc, $port, $user, $key, $ssh ) = @_;
  if ( not defined $ssh || "x" . $ssh eq "x" ) {
    $ssh = "ssh";
    $ssh .= " -o ConnectTimeout=80 -o StrictHostKeyChecking=no -o PreferredAuthentications=publickey -o SendEnv=no -o HostKeyAlgorithms=+ssh-rsa";
    $ssh .= " -o Compression=yes -o KexAlgorithms=+ecdh-sha2-nistp521,ecdh-sha2-nistp384,ecdh-sha2-nistp256";
  }

  if ( defined $key && -r $key ) {    #
    $ssh .= " -i " . $key . " " . $user . "\@" . $svc;
  }    ## if ( defined $key && -r $key )
  else {    # with default keyfile (.ssh/id_rsa)
    $ssh .= " " . $user . "\@" . $svc;
  }

  return ($ssh);
}

sub cmdscp_setup {
  my ( $svc, $port, $user, $key, $scp ) = @_;
  if ( not defined $scp || "x" . $scp eq "x" ) {
    $scp = "scp";
  }

  if ( defined $key && -r $key ) {    #
    $scp .= " -i " . $key . " " . $user . "\@" . $svc;
  }
  else {                              # with default keyfile (.ssh/id_rsa)
    $scp .= " " . $user . "\@" . $svc;
  }

  return ($scp);
}

sub cmdssh_runcmd {
  my ( $ssh, $cmd, $timeout ) = @_;
  my $data = {};
  eval {
    #Set alarm
    my $act_time = localtime();
    local $SIG{ALRM} = sub { die "$act_time: died in SIG ALRM"; };
    alarm($timeout);
    $data = `$ssh $cmd`;
    alarm(0);
  };
  if ($@) {
    if ( $@ =~ /died in SIG ALRM/ ) {
      my $act_time = localtime();
      print STDERR "Error: Command: $cmd timed out after : " . $timeout . " seconds\n";
      return undef;
    }
    print STDERR "Error: " . $@ . "\n";
    return undef;
  }
  return $data;
}

sub cmdssh_pipeout {
  my ( $ssh, $cmd, $timeout ) = @_;
  my $fh;
  eval {
    #Set alarm
    my $act_time = localtime();
    local $SIG{ALRM} = sub { die "$act_time: died in SIG ALRM"; };
    alarm($timeout);
    $cmd->[0] = $ssh . " " . $cmd->[0];
    my $pid = open( $fh, "-|", @{$cmd} );
    if ( not $pid ) {
      print( "Error: cmdssh_pipe_out failed: " . $! . "\n" );
      $fh = undef;
    }
    alarm(0);
  };
  if ($@) {
    if ( $@ =~ /died in SIG ALRM/ ) {
      my $act_time = localtime();
      print STDERR "Error: Command: " . join( " ", @{$cmd} ) . " timed out after : " . $timeout . " seconds\n";
      return undef;
    }
    print STDERR "Error: " . $@ . "\n";
    return undef;
  }
  return $fh;
}

sub cmdssh_getfile {
  my ( $scp, $file, $dir, $timeout ) = @_;
  eval {
    #Set alarm
    my $act_time = localtime();
    local $SIG{ALRM} = sub { die "$act_time: died in SIG ALRM"; };
    alarm($timeout);
    foreach my $fl ( @{$file} ) {
      my $cmd = $scp . ":" . $fl . " " . $dir;
      `$cmd`;
    }
    alarm(0);
  };
  if ($@) {
    if ( $@ =~ /died in SIG ALRM/ ) {
      my $act_time = localtime();
      print STDERR "Error: Command: $scp timed out after : " . $timeout . " seconds\n";
      return undef;
    }
    print STDERR "Error: " . $@ . "\n";
    return undef;
  }
  return 0;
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

return 1;
