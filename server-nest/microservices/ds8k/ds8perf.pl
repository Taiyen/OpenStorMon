#
# ds8perf.pl
# $Revision: 2.3 $ 2026-09-14
# March 23, 2013    ... expansion of logical disk statistics
# March 28, 2013    ... repair statistics Logical Disk
# April 25, 2013    ... diversification of the output array configuration (rank, volume, host)
# April 29, 2013    ... alarm handling when calling DSCL
# April 30, 2013    ... Adding a separate log output to a file
# April 30, 2013    ... adjust the output control Reports
# May 01, 2013      ... adjust the output control Reports
# May 02, 2013      ... fix the time zones
# May 06, 2013      ... repair first run
# May 07, 2013      ... location correction script file offline elements
# May 20, 2013      ... detected error condition DSCL
# May 22, 2013      ... repair of alarm
# January 16, 2014  ... Detection of incomplete data
# January 20, 2014  ... fix date to epoch conversion
# July 14, 2016     ... add zOS support
# May 17, 2018      ... add FlashCopy and Metro Mirror configuration
# June 06, 2018     ... add FCP Ports statistics (b2b)
# December 13, 2018 ... add lsda,lshba,... Status
# March 19, 2019    ... Fix rank configuration
# July 1, 2020      ... Fix port configuration
# November 7, 2021  ... Fix pool capacity configuration
# January 7, 2022   ... Change delimiter character in DSCLI script
# March 3, 2022     ... Add SFP Power statistics, correct duplicated Extpool names.
# November 5, 2022  ... Implement Thin Pool Capacity Data
# April 12, 2026    ... Implemented multi-processor runtime for larger installations (v2.0)
# May 18, 2026      ... DS8k Code Release 9.1 support
# September 1, 2026 ... DS8k Code Release 10.1 support - Physical Capacity

use strict;
use Data::Dumper;
use Date::Parse;
use Storable;
#
my ($revision) = ( '$Revision: 2.3-1 $' =~ /([\d\.-]+)/ );
my $xormonNG = ( $ENV{XormonNG} ) ? $ENV{XormonNG} : 0;
my $logger;
if ($xormonNG) {

  #require FindBin;
  use FindBin;
  use lib "$FindBin::Bin/";    # use lib in this folder
  use lib "../../../perl-modules";
  require Xormon;
  require XML::Simple;
  require XormonLogger;

  if ( exists $ENV{DS8_HOSTCFG_ID} && defined $ENV{STORAGE_NAME} ) {
    $logger = XormonLogger->new( 'ds8k', $ENV{DS8_HOSTCFG_ID}, $ENV{STORAGE_NAME} );
  }
  else {
    print STDERR "DS8_HOSTCFG_ID or STORAGE_NAME is required.";
    exit(1);
  }
}

#
my $inputdir;
if ( defined $ENV{INPUTDIR} ) {
  $inputdir = $ENV{INPUTDIR};
}
else {
  error("Input directory is required.\n");
  exit(1);
}
my $ds8_name;
if ( defined $ENV{STORAGE_NAME} ) {
  $ds8_name = $ENV{STORAGE_NAME};
}
else {
  error("Storage name alias is required.\n");
  exit(1);
}
#
my $ds8_user    = $ENV{STORAGE_USER};
my $ds8_clidir  = $ENV{DS8_CLIDIR};
my $ds8_hmc1    = $ENV{DS8_HMC1};
my $ds8_hmc2    = $ENV{DS8_HMC2};
my $ds8_devid   = $ENV{DS8_DEVID};
my $ds8_outfile = $ENV{DS8_OUTFILE};

my $ds8_ckdskip        = ( exists $ENV{DS8K_CKD_SKIP}        )  ? $ENV{DS8K_CKD_SKIP}          : 0;
my $ds8_copyservskip   = ( exists $ENV{DS8K_COPYSERV_SKIP}   )  ? $ENV{DS8K_COPYSERV_SKIP}     : 0;
my $ds8_debug          = ( exists $ENV{DS8K_DEBUG}           )  ? $ENV{DS8K_DEBUG}             : 0;
my $ds8_debug_cliout   = ( exists $ENV{DS8K_DEBUG_CLIOUT}    )  ? $ENV{DS8K_DEBUG_CLIOUT}      : 0;
my $ds8_volume_exclude = ( exists $ENV{DS8K_VOLUME_EXCLUDE}  )  ? $ENV{DS8K_VOLUME_EXCLUDE}    : "";
my $ds8_clitimeout     = ( exists $ENV{DS8_CLITIMEOUT}       )  ? $ENV{DS8_CLITIMEOUT}         : 600;
my $ds8_mprocmax       = ( exists $ENV{DS8_MPROC_MAX}        )  ? $ENV{DS8_MPROC_MAX}          : 10;
my $ds8_mprocseq       = ( exists $ENV{DS8_MPROC_SEQUENT}    )  ? $ENV{DS8_MPROC_SEQUENT}      : 0;
#
if ( defined $ENV{DS8_USER} ) {
  $ds8_user = $ENV{DS8_USER};
}


my $cmd_rm = "/bin/rm";
my $cmd_ps   = "/bin/ps";
my $cmd_uname   = "/usr/bin/uname";

# -PH
$ds8_outfile .= "-tmp";    # work with a temp file until it does not finish

# Set filenames
my $ds8_perf_script        = "${inputdir}/tmp/${ds8_name}.ds8perf.scr";
my $ds8_conf_script        = "${inputdir}/tmp/${ds8_name}.ds8conf.scr";
my $ds8_conf_script_detail = "${inputdir}/tmp/${ds8_name}.ds8conf_detail.scr";
my $tmp_perf_file          = "${inputdir}/tmp/${ds8_name}.ds8perf.tmp";
my $tmp_conf_file          = "${inputdir}/tmp/${ds8_name}.ds8conf.tmp";
my $tmp_conf_first         = "${inputdir}/tmp/${ds8_name}.ds8conf.first.tmp";
my $ds8_perf_cliout        = "${inputdir}/tmp/${ds8_name}.ds8perf.cliout";
my $ds8_conf_cliout        = "${inputdir}/tmp/${ds8_name}.ds8conf.cliout";

# Save current time. Outputs from the DSCLI have a time off the storage. Is not usually synchronized using NTP.
my $local_time  = localtime();
my $local_epoch = str2time($local_time);
my %time_record;
$time_record{'local_time'}  = $local_time;
$time_record{'local_epoch'} = $local_epoch;
my %run_stats;
#

message( "Start - version v" . $revision );

# Data Collection Header Information
#
my $config;
my $version;
$run_stats{overall_starttime} = time();

ds8ver();
if ( not defined $version->{Release} ) {
  error("Cannot load Firmware Release. Exiting.");
  exit 1;
}
message("Firmware - LMC: " . $version->{LMC} . "     Release: " . $version->{Release} );

if ( once_a_hour($tmp_conf_file) || !-f $tmp_conf_file ) {
  message("Proces storage configuration.");
  confscript();
  ds8config();
  confscript_detail();

  #ds8config_detail();
  message("Proces storage configuration. Done.");
}
elsif ( -f $tmp_conf_first ) {
  message("Proces storage configuration 2 pass. ");
  unlink $tmp_conf_first;
  ds8config();
  message("Proces storage configuration. Done.");
}

message("Proces storage performance data.");

# Calculation and print data
#
# Parent server
#
message("Calculation Performance Statistic Data - START");
if ( $ds8_debug ) { &log_process_state("Perf_Start"); }
$run_stats{performance_starttime} = time();
#

if( exists $config->{lslss} || exists $config->{lslcu} ) {
  message( sprintf( "[%s] %s", $$, "LSS or LCU informations found." ) );
}
else {
  message( sprintf( "[%s] %s", $$, "Retrieve data from file " . $tmp_conf_file ) );
  eval { $config = retrieve($tmp_conf_file); };
  if ($@) {
    message( sprintf( "[%s] %s", $$, $@ . __FILE__ . ":" . __LINE__ . " file:" . $tmp_conf_file ) );
    error( sprintf( "[%s] %s", $$, "Retrieve data from file " . $tmp_conf_file . " failed." ) );
    unlink( $tmp_conf_file );
    exit 1;
  }
  if ( exists $config->{lslss} || exists $config->{lslcu} ) {
    message( sprintf( "[%s] %s", $$, "LSS or LCU informations found." ) );
  }
  else {
    error( sprintf( "[%s] %s", $$, "Retrieve data from file $tmp_conf_file failed. LSS or LCU informations not found." ) );
    unlink( $tmp_conf_file );
    exit 1;
  }
}

my @lsslist; # = ("10", "11", "13", "17", "21", "23", "25", "30", "31", "32", "33", "34", "35");
push( @lsslist, sort( keys(%{$config->{lslss}}) ) );
push( @lsslist, sort( keys(%{$config->{lslcu}}) ) );

my $mproctotal  = scalar @lsslist;
my @groups = map { [] } 1 .. $ds8_mprocmax;

if ( $ds8_mprocseq ) {
    # Sequential: each process gets a contiguous block
    my $chunk_size = int(($mproctotal + $ds8_mprocmax - 1) / $ds8_mprocmax);  # ceil
    for my $i (0 .. $mproctotal - 1) {
        push @{ $groups[int($i / $chunk_size)] }, $lsslist[$i];
    }
}
else {
    # Round-robin: each additional ID goes to the next process
    for my $i (0 .. $mproctotal - 1) {
        push @{ $groups[$i % $ds8_mprocmax] }, $lsslist[$i];
    }
} 


my @parent;
my @children = {};
foreach my $group (@groups) {
  my $proc = fork;
  if ( not defined $proc ) { error( "Fork failed: $!", 101 ); exit 101; }
  if ($proc) {
    # Parent
    push( @parent, "$proc" );
  }
  else {
    &childsrv( $group );
    exit(0);
  }
}

# Parent run Common Performance
common_statistics();
if ( $ds8_debug ) { &log_process_state("Common_Performance_statistic_Done"); }

# parent waits until all child processes have finished
&message("[$$] Parent process");

my $timeout  = $ENV{SAMPLE_RATE};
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
if ( $ds8_debug ) { &log_process_state("Perf_Done"); }

#
$run_stats{overall_proctime} = time() - $run_stats{overall_starttime};
#
message("Calculation Performance Statistic Data - DONE");
message("Calculation Performance Statistic Data Statistic - Overall: "     . $run_stats{overall_proctime} );

# Create performace output file
#
message( "Create performance output file: " . $ds8_outfile );
# Open output file with config data and add performance data
open( my $out_perf_fh, ">>", $ds8_outfile ) || error( "Couldn't open file " . $ds8_outfile ) && return "";
#
# Common Performance
my $child_out_file = $tmp_perf_file . ".common.out";
if ( -r $child_out_file ) {
  open( my $child_fh, "<", $child_out_file ) || error( "Couldn't open file " . $child_out_file ) && return "";
  debug_message( "Copy child process output file " . $child_out_file . " to file " . $ds8_outfile );
  while ( my $line = <$child_fh> ) {
    print $out_perf_fh ( $line );
  }
  close( $child_fh );
  if ( -e $child_out_file ) {
    if ( not unlink( $child_out_file ) ) { error( "Cannot delete file: " . $child_out_file ); }
  }
}
# Volume Performance
foreach my $pid ( @parent ) {
  $child_out_file = $tmp_perf_file . "." . $pid . ".out";
  if ( -r $child_out_file ) {
    open( my $child_fh, "<", $child_out_file ) || error( "Couldn't open file " . $child_out_file ) && return "";
    debug_message( "Copy child process output file " . $child_out_file . " to file " . $ds8_outfile );
    while ( my $line = <$child_fh> ) {
      print $out_perf_fh ( $line );
    }
    close( $child_fh );
    if ( -e $child_out_file ) {
      if ( not unlink( $child_out_file ) ) { error( "Cannot delete file: " . $child_out_file ); }
    }
  }
}
#
close( $out_perf_fh );

# -PH
# move the output file from temp to final name, this makes thatb ready for further processing
my $ds8_outfile_finall = $ENV{DS8_OUTFILE};
rename $ds8_outfile, $ds8_outfile_finall;

# Create performace script file
#
message( "Create performance script file: " . $ds8_perf_script . ".tmp" );
if ( -e $ds8_perf_script . ".tmp" ) {
  if ( not unlink( $ds8_perf_script . ".tmp" ) ) { error( "Cannot delete file: " . $ds8_perf_script . ".tmp" ); }
}
# Open output file with config data and add performance data
open( my $scr_perf_fh, ">>", $ds8_perf_script . ".tmp" ) || error( "Couldn't open file " . $ds8_perf_script . ".tmp" );
#
# Common Performance
my $child_scr_file = $ds8_perf_script . ".common.scr";
if ( -r $child_scr_file ) {
  open( my $child_fh, "<", $child_scr_file ) || error( "Couldn't open file " . $child_scr_file );
  debug_message( "Copy child process script file " . $child_scr_file . " to file " . $ds8_perf_script . ".tmp" );
  while ( my $line = <$child_fh> ) {
    print $scr_perf_fh ( $line );
  }
  close( $child_fh );
  if ( -e $child_scr_file ) {
    if ( not unlink( $child_scr_file ) ) { error( "Cannot delete file: " . $child_scr_file ); }
  }
}
# Volume Performance
foreach my $pid ( @parent ) {
  $child_scr_file = $ds8_perf_script . "." . $pid . ".scr";
  if ( -r $child_scr_file ) {
    open( my $child_fh, "<", $child_scr_file ) || error( "Couldn't open file " . $child_scr_file );
    debug_message( "Copy child process output file " . $child_scr_file . " to file " . $ds8_perf_script . ".tmp" );
    while ( my $line = <$child_fh> ) {
      print $scr_perf_fh ( $line );
    }
    close( $child_fh );
    if ( -e $child_scr_file ) {
      if ( not unlink( $child_scr_file ) ) { error( "Cannot delete file: " . $child_scr_file ); }
    }
  }
}
#
close( $scr_perf_fh );
rename $ds8_perf_script . ".tmp", $ds8_perf_script;

if ( $ds8_debug_cliout ) {
  if ( -e "${ds8_perf_cliout}.tmp" ) {
    unlink( "${ds8_perf_cliout}.tmp" );
  }
  message( "Create debug cli output file: ${ds8_perf_cliout}.tmp" );
  # Open output file with config data and add performance data
  open( my $out_cliout_fh, ">>", "${ds8_perf_cliout}.tmp" ) || error( "Couldn't open file ${ds8_perf_cliout}.tmp" );
  #
  # Common debug cli 
  my $child_out_file = $ds8_perf_cliout . ".common.tmp";
  if ( -r $child_out_file ) {
    open( my $child_fh, "<", $child_out_file ) || error( "Couldn't open file " . $child_out_file );
    debug_message( "Copy child cli output file " . $child_out_file . " to file " . ${ds8_perf_cliout} . ".tmp" );
    while ( my $line = <$child_fh> ) {
      print $out_cliout_fh ( $line );
    }
    close( $child_fh );
    if ( -e $child_out_file ) {
      if ( not unlink( $child_out_file ) ) { error( "Cannot delete file: " . $child_out_file ); }
    }
  }
  # Volume debug cli 
  foreach my $pid ( @parent ) {
    $child_out_file = $ds8_perf_cliout . "." . $pid . ".tmp";
    if ( -r $child_out_file ) {
      open( my $child_fh, "<", $child_out_file ) || error( "Couldn't open file " . $child_out_file );
      debug_message( "Copy child cli output file " . $child_out_file . " to file " . ${ds8_perf_cliout} . ".tmp" );
      while ( my $line = <$child_fh> ) {
        print $out_cliout_fh ( $line );
      }
      close( $child_fh );
      if ( -e $child_out_file ) {
        if ( not unlink( $child_out_file ) ) { error( "Cannot delete file: " . $child_out_file ); }
      }
    }
  }
  #
  close( $out_cliout_fh );
  if ( -e "${ds8_perf_cliout}.txt" ) {
    unlink( "${ds8_perf_cliout}.txt" ) or warning("Deleting file ${ds8_perf_cliout}.txt failed.");
  }
  rename( "${ds8_perf_cliout}.tmp", "${ds8_perf_cliout}.txt" );
  &message( "Rename debug cli output file to ${ds8_perf_cliout}.txt" );
}

exit 0;


#----------------------------------------------------------------------------------------------------------------------

sub common_statistics {

  my $script = $ds8_perf_script . ".common.scr";
  my $tmpfile = $tmp_perf_file . ".common.tmp";
  my $outfile = $tmp_perf_file . ".common.out";
  my $clioutfile = $ds8_perf_cliout . ".common.tmp";
  message("Calculation Common Performance Statistic Data - START");
  if ( $ds8_debug ) { &log_process_state("Calculation Common Performance Statistic Data - START"); }
  $run_stats{common_perf_starttime} = time();

  # Delete a script and create a new one
  if ( -e $script ) {
    if ( not unlink( $script ) ) { error( "Cannot delete file: " . $script ); }
  }
  #
  perfscript_common( $script );
  # Run script
  ds8perf_common( $script, $tmpfile, $outfile, $clioutfile );

  $run_stats{common_perf_proctime} = time() - $run_stats{common_perf_starttime};
  #
  message("Calculation Common Performance Statistic Data - DONE");
  message("Calculation Common Performance Statistic Data - Time consumed: "     . $run_stats{common_perf_proctime} );
  if ( $ds8_debug ) { &log_process_state("Calculation Common Performance Statistic Data - DONE"); }

}


sub childsrv {
  my $group = shift;

  my $lss;
  my $ppid = getppid();
  my $group_list = join( ',', @{$group} );

  message( sprintf( "[%s,%s] Child process: %s", $ppid, $$, "Calculation Volume Performance Statistic Data in LSS/LCU: " . $group_list . " - START" ) );
  if ( $ds8_debug ) { &log_process_state("Calculation Volume Performance Statistic Data in LSS/LCU: " . $group_list . " - START"); }

  $run_stats{"childsrv_" . $$ . "_starttime"} = time();

  my $script = $ds8_perf_script . "." . $$ . ".scr";
  my $tmpfile = $tmp_perf_file;
  my $outfile = $tmp_perf_file . "." . $$ . ".out";
  my $clioutfile = $ds8_perf_cliout . "." . $$ . ".tmp";
  # Delete a script and create a new one
  if ( -e $script ) {
    if ( not unlink( $script ) ) { error( "Cannot delete file: " . $script ); }
  }
  # Add items to a script
  foreach $lss ( @{$group} ) {
    perfscript_volume( $script, $lss );
  }
  # Run script
  ds8perf_volume( $script, $tmpfile, $outfile, $clioutfile, $group );

  $run_stats{"childsrv_" . $$ . "_proctime"} = time() - $run_stats{"childsrv_" . $$ . "_starttime"};
  message( sprintf( "[%s,%s] Child process: %s", $ppid, $$, "Calculation Volume Performance Statistic Data in LSS/LCU: " . $group_list . " - DONE" ) );
  message( sprintf( "[%s,%s] Child process: %s", $ppid, $$, "Calculation Volume Performance Statistic Data in LSS/LCU: " . $group_list . " - Time consumed: " . $run_stats{"childsrv_" . $$ . "_proctime"} ) );
  if ( $ds8_debug ) { &log_process_state("Calculation Volume Performance Statistic Data in LSS/LCU: " . $group_list . " - DONE"); }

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
  debug_message( sprintf( "[%d] Step: %s - Process - size: %6.1f MB start: %10s time: %10s",
                    $st->{proc_pid},
                    $step,
                    $st->{proc_rss} / 1024,
                    $st->{proc_start},
                    $st->{proc_time} ) );
}

#----------------------------------------------------------------------------------------------------------------------

# error handling
sub error {
  my $text     = shift;
  my $act_time = localtime();
  if ($xormonNG) {
    $logger->error( " - ERROR   - ds8perf.pl: $ds8_name: $text" );
  }
  else{
    print STDERR ( $act_time . " - ERROR   - ds8perf.pl: $ds8_name: $text\n" );
  }
  return 1;
}

# info message handling
sub message {
  my $text     = shift;
  my $act_time = localtime();
  if ($xormonNG) {
    $logger->info(" - INFO    - ds8perf.pl: $ds8_name: $text");
  }
  else{
    print( $act_time . " - INFO    - ds8perf.pl: $ds8_name: $text\n");
  }
  return 0;
}

# debug message handling
sub debug_message {
  my $text     = shift;

  if ( not $ds8_debug ) { return 0; }
  my $act_time = localtime();
  if ($xormonNG) {
    $logger->info(" - DEBUG   - ds8perf.pl: $ds8_name: $text");
  }
  else{
    print( $act_time . " - DEBUG   - ds8perf.pl: $ds8_name: $text\n");
  }
  return 0;
}

# warning message handling
sub warning {
  my $text     = shift;
  my $act_time = localtime();
  if ($xormonNG) {
    $logger->info( " - WARNING - ds8perf.pl: $ds8_name: $text" );
  }
  else{
    print STDERR ( $act_time . " - WARNING - ds8perf.pl: $ds8_name: $text\n" );
  }
  return 0;
}

#----------------------------------------------------------------------------------------------------------------------

sub confscript {
  my @a = split( /\./, $version->{Release} );
  my $release = int( sprintf( "%d%02d", $a[0], $a[1] ) );
  my $scr;
  my $delim = ';';
  if ( $release >= 901 ) {
    $scr = "setoutput -fmt delim -delim " . $delim . " -p off -hdr on -v off -bnr off \n" . "setenv -timeout " . $ds8_clitimeout . "\n" .
                  "echo ___VER___\n" .            "ver -l\n" .                                                 "echo ___END___\n" .
                  "echo ___SHOWSI___\n" .         "showsi -fullid " . $ds8_devid . "\n" .                      "echo ___END___\n" .
                  "echo ___LSPNODE___\n" .        "lspnode -l\n" .                                            "echo ___END___\n" .
                  "echo ___LSHMC___\n" .          "lshmc -l\n" .                                              "echo ___END___\n" .
                  ## "echo ___LSUPS___\n" .          "lsups -l\n" .                                              "echo ___END___\n" .
                  "echo ___LSSTGENCLOSURE___\n" . "lsstgenclosure -l\n" .                                     "echo ___END___\n" .
                  "echo ___LSDACARD___\n" .       "lsdacard -l\n" .                                           "echo ___END___\n" .
                  "echo ___LSHACARD___\n" .       "lshacard -l\n" .                                           "echo ___END___\n" .
                  "echo ___LSIOPORT___\n" .       "lsioport -dev " . $ds8_devid . " -l -fullid\n" .            "echo ___END___\n" .
                  "echo ___LSDRIVE___\n" .        "lsdrive -l\n" .                                            "echo ___END___\n" .
                  "echo ___LSARRAYSITE___\n" .    "lsarraysite -dev " . $ds8_devid . " -l -fullid\n" .         "echo ___END___\n" .
                  "echo ___LSARRAY___\n" .        "lsarray -dev " . $ds8_devid . " -l -fullid\n" .             "echo ___END___\n" .
                  "echo ___LSEXTPOOL___\n" .      "lsextpool -dev " . $ds8_devid . " -l -fullid\n" .           "echo ___END___\n" .
                  "echo ___LSRANK___\n" .         "lsrank -dev " . $ds8_devid . " -l -fullid\n" .              "echo ___END___\n" .
                  "echo ___LSLSS___\n" .          "lslss -dev " . $ds8_devid . " -l -fullid\n" .               "echo ___END___\n" .
                  "echo ___LSFBVOL___\n" .        "lsfbvol -dev " . $ds8_devid . " -l -fullid\n" .             "echo ___END___\n";
    if ( not $ds8_ckdskip ) {
    $scr = $scr . "echo ___LSLCU___\n" .          "lslcu -dev " . $ds8_devid . " -l -fullid\n" .               "echo ___END___\n" .
                  "echo ___LSCKDVOL___\n" .       "lsckdvol -dev " . $ds8_devid . " -l -fullid\n" .            "echo ___END___\n";
    }
    $scr = $scr . "echo ___LSHOSTCONNECT___\n" .  "lshostconnect -dev " . $ds8_devid . " -l -fullid\n" .          "echo ___END___\n" .
                  "echo ___LSVOLGRP___\n" .       "lsvolgrp -dev " . $ds8_devid . " -l -fullid\n" .            "echo ___END___\n";
    if ( not $ds8_copyservskip ) {
    $scr = $scr . "echo ___LSFLASH___\n" .        "lsflash -dev " . $ds8_devid . " -l -fullid 0000-FFFF\n" .   "echo ___END___\n" .
                  "echo ___LSPPRCPATH___\n" .     "lspprcpath -dev " . $ds8_devid . " -l -fullid 00-FF\n" .    "echo ___END___\n" .
                  "echo ___LSPPRC___\n" .         "lspprc -dev " . $ds8_devid . " -l -fullid 0000-FFFF\n" .    "echo ___END___\n";
    }
  }
  else {
    $scr = "setoutput -fmt delim -delim ; -p off -hdr on -v off -bnr off \n" . "setenv -timeout " . $ds8_clitimeout . "\n" .
                  "echo ___VER___\n" .           "ver -l\n" .                                                "echo ___END___\n" .
                  "echo ___SHOWSI___\n" .        "showsi -fullid " . $ds8_devid . "\n" .                     "echo ___END___\n" .
                  "echo ___LSSTGENCL___\n" .     "lsstgencl -l " . $ds8_devid . "\n" .                       "echo ___END___\n" .
                  "echo ___LSDA___\n" .          "lsda -l " . $ds8_devid . "\n" .                            "echo ___END___\n" .
                  "echo ___LSHBA___\n" .         "lshba -l " . $ds8_devid . "\n" .                           "echo ___END___\n" .
                  "echo ___LSIOPORT___\n" .      "lsioport -dev " . $ds8_devid . " -l -fullid\n" .           "echo ___END___\n" .
                  "echo ___LSDDM___\n" .         "lsddm -l -fullid " . $ds8_devid . "\n" .                   "echo ___END___\n" .
                  "echo ___LSARRAYSITE___\n" .   "lsarraysite -dev " . $ds8_devid . " -l -fullid\n" .        "echo ___END___\n" .
                  "echo ___LSARRAY___\n" .       "lsarray -dev " . $ds8_devid . " -l -fullid\n" .            "echo ___END___\n" .
                  "echo ___LSEXTPOOL___\n" .     "lsextpool -dev " . $ds8_devid . " -l -fullid\n" .          "echo ___END___\n" .
                  "echo ___LSRANK___\n" .        "lsrank -dev " . $ds8_devid . " -l -fullid\n" .             "echo ___END___\n" .
                  "echo ___LSLSS___\n" .         "lslss -dev " . $ds8_devid . " -l -fullid\n" .              "echo ___END___\n" .
                  "echo ___LSFBVOL___\n" .       "lsfbvol -dev " . $ds8_devid . " -l -fullid\n" .            "echo ___END___\n";
    if ( not $ds8_ckdskip ) {
    $scr = $scr . "echo ___LSLCU___\n" .         "lslcu -dev " . $ds8_devid . " -l -fullid\n" .              "echo ___END___\n" .
                  "echo ___LSCKDVOL___\n" .      "lsckdvol -dev " . $ds8_devid . " -l -fullid\n" .           "echo ___END___\n";
    }
    $scr = $scr . "echo ___LSHOSTCONNECT___\n" . "lshostconnect -dev " . $ds8_devid . " -l -fullid\n" .      "echo ___END___\n" .
                  "echo ___LSVOLGRP___\n" .      "lsvolgrp -dev " . $ds8_devid . " -l -fullid\n" .           "echo ___END___\n";
    if ( not $ds8_copyservskip ) {
    $scr = $scr . "echo ___LSFLASH___\n" .       "lsflash -dev " . $ds8_devid . " -l -fullid 0000-FFFF\n" .  "echo ___END___\n" .
                  "echo ___LSPPRCPATH___\n" .    "lspprcpath -dev " . $ds8_devid . " -l -fullid 00-FF\n" .   "echo ___END___\n" .
                  "echo ___LSPPRC___\n" .        "lspprc -dev " . $ds8_devid . " -l -fullid 0000-FFFF\n" .   "echo ___END___\n";
    }
  }


  if ( -f $ds8_conf_script ) {
    unlink($ds8_conf_script);
  }

  open( SCRIPT, ">$ds8_conf_script" ) || die "Couldn't open file $ds8_conf_script.";
  print SCRIPT $scr;
  close(SCRIPT);
}

sub confscript_detail {
  my @elem  = sort keys( %{$config} );
  my $r_ref = $config->{_CFG_};
  my $dev   = $r_ref->{ID};
  my $delim = ';';

  if ( -f $ds8_conf_script_detail ) {
    unlink($ds8_conf_script_detail);
  }

  open( SCRIPT, ">$ds8_conf_script_detail" ) || die "Couldn't open file " . $ds8_conf_script_detail . ".";
  print SCRIPT "setoutput -fmt delim -delim " . $delim . "
   -p off -hdr on -v off -bnr off \n" . "setenv -timeout " . $ds8_clitimeout . "\n";

  foreach my $id (@elem) {
    $r_ref = $config->{$id};
    if ( $id =~ /^(P\d+)$/ ) {
      print SCRIPT "showextpool -dev " . $ds8_devid . " -fullid ", $1, "\n", "echo ___END___\n";
    }
  }
  close(SCRIPT);
}

sub ds8ver {

  my %record = ();
  $version = \%record;
  
  my $timeout  = $ENV{SAMPLE_RATE};
  if ( $timeout eq '' ) {
    $timeout = 900;
  }
  else {
    $timeout = $timeout * 3;
  }

  # set alarm on first DSCLI command to make sure it does not hang
  eval {
    my $act_time = localtime();
    local $SIG{ALRM} = sub { die "$act_time: died in SIG ALRM"; };
    alarm($timeout);

    my $dscli_cmd;
    if ($ds8_hmc2) {
      $dscli_cmd = ${ds8_clidir} . "/dscli -hmc1 " . $ds8_hmc1 . " -hmc2 " . $ds8_hmc2 . " -user " . $ds8_user . " ver -l";
    }
    else {
      $dscli_cmd = ${ds8_clidir} . "/dscli -hmc1 " . $ds8_hmc1 . " -user " . $ds8_user . " ver -l";
    }
    &debug_message("DSCLI command \"ver -l\" - Start.");
    &debug_message( " +" . $dscli_cmd );
    open( DSCLI, "$dscli_cmd 2>&1 |" ) || die "DSCLI command failed. Exiting.";

    my $flag = 0;
    while ( my $line = <DSCLI> ) {
      chomp($line);
      &debug_message( "DSCLI ver: " . $line );
      get_conf_ver( \%record, $line );
    }

    close(DSCLI);
    &debug_message("DSCLI command \"ver -l\" - Done.");

    # end of alarm
    alarm(0);
  };

  if ($@) {
    if ( $@ =~ /died in SIG ALRM/ ) {
      my $act_time = localtime();
      error("command timed out after : $timeout seconds\n");
      exit(0);
    }
  }

}

sub ds8config {

  # Launching DSCLI script - storage configuration

  my $ckd_flag = 0;
  my $line;
  my $id;
  my $record_ref;
  my %data;
  my $data_ref = \%data;
  $config = $data_ref;
  my @storage_hdr        = qw(Name ID StorageUnit Model WWNN State ESSNet);
  my @lsstgencl_hdr_12   = qw(ID Frame enclnum loc FC Interfaces interadd storslot stordev cap_GB RPM State); # 8-
  my @lsstgencl_hdr_13   = qw(ID Frame enclnum loc FC Interfaces interadd storslot stordev cap_GB RPM State DA_Pair_Type); # 8.0+
  my @lsstgenclosure_hdr = qw(ID Frame State Drive_class Drive_capacity Installed Location SN); # 9.1 - 9.x only? Command lsstgencl -> lsstgenclosure
  my @lsda_hdr_7    = qw(ID State loc FC Server DA_Pair interfs);
  my @lsda_hdr_9    = qw(ID State loc FC Server DA_Pair interfs Type WWN); # 8.5+
  my @lsdacard_hdr  = qw(ID IO_enclosure Frame State DA_pair Location_code SN); # 9.1+ Command lsda -> lsdacard
  my @lshba_hdr     = qw(ID State loc FC interfID);
  my @lshacard_hdr  = qw(ID IO_enclosure Frame State Type Speed FC_ports Encryption_capadle Location_code SN); # 9.1+ Command lshba -> lshacard
  my @lsddm_hdr_17  = qw(ID Model loc firmwarelevel DA_Pair DualLoop dkcap_10_9B diskrpm dkinf dkrate_Gb_sec dkuse arsite Position State diskclass encrypt DDMSN);
  my @lsddm_hdr_18  = qw(ID Model loc firmwarelevel DA_Pair DualLoop dkcap_10_9B diskrpm dkinf dkrate_Gb_sec dkuse arsite Position State diskclass DDMSN WWNN encrypt); # 8.5+
  my @lsdrive_hdr   = qw(Storage_enclosure ID Frame State Class Capacity Array Location Interface Firmware SN); # 9.1+ Command lsddm -> lsdrive
  my @lspnode_hdr   = qw(ID State Release Processor Memory Location); # 9.1+
  my @lshmc_hdr_6   = qw(Name State Role Release Management_IP Location); # 9.1+
  my @lshmc_hdr_10  = qw(Name State Role Release Management_IP Location Machine_Type Machine_Model Memory Disk); # 9.4+
  my @lsups_hdr     = qw(ID Frame State Input_power EPLD Switch Location SN); # 9.1+
  my @arraysite_hdr = qw(ID DA_Pair dkcap_10_9B diskrpm State Array diskclass encrypt);
  my @array_hdr     = qw(ID State Data RAIDtype arsite Rank DA_Pair dkcap_10_9B diskclass encrypt);
  my @rank_hdr_12   = qw(ID Group State datastate Array RAIDtype extpoolID extpoolnam stgtype exts usedexts encryptgrp);            # 8.0-
  my @rank_hdr_14   = qw(ID Group State datastate Array RAIDtype extpoolID extpoolnam stgtype exts usedexts keygrp marray extsize); # 8.1+
  my @rank_hdr_20     = qw(ID Group State datastate Array RAIDtype extpoolID extpoolnam stgtype exts usedexts keygrp marray extsize totalLogicalCap_MiB_cyl usedLogicalCap_MiB_cyl totalPhysicalCap_MiB_cyl usedPhysicalCap_MiB_cyl compressionRatio compressionType); # 10.0+
  my @extpool_hdr_14  = qw(Name ID stgtype rankgrp status availstor_2_30B allocated available reserved numvols numranks encryptgrp numtiers etmanaged);  # 6.3
  my @extpool_hdr_15  = qw(Name ID stgtype rankgrp status availstor_2_30B allocated available reserved numvols numranks encryptgrp numtiers etmanaged extsize);
  my @extpool_hdr_24  = qw(Name ID stgtype rankgrp status availstor_2_30B allocated available reserved numvols numranks encryptgrp numtiers etmanaged extsize totalLogicalCap_MiB_cyl usedLogicalCap_MiB_cyl provisionedCap_MiB_cyl totalPhysicalCap_MiB_cyl usedPhysicalCap_MiB_cyl compressionRatio compressionThreshold compressionStatus compressionType); # 10.0+
  my @ioprt_hdr_7   = qw(ID WWPN State Type topo portgrp Speed);
  my @ioprt_hdr_10  = qw(ID WWPN State Type topo portgrp Speed Frame IO_enclosure HA_Card);
  my @ioprt_hdr_11  = qw(ID WWPN State Type topo portgrp Security Speed Frame IO_enclosure HA_Card); # 9.0+
  my @fbvol_hdr_19  = qw(Name ID accstate datastate configstate deviceMTM datatype extpool sam captype cap_2_30B cap_10_9B cap_blocks volgrp reqcap_blocks eam perfgrp resgrp GUID); # 8.2+
  my @fbvol_hdr_23  = qw(Name ID accstate datastate configstate deviceMTM datatype extpool sam captype cap_2_30B cap_10_9B cap_blocks volgrp reqcap_blocks eam perfgrp resgrp GUID safeguardedcap_2_30B safeguardedloc usedsafeguardedcap_2_30B safeguarded); # 8.5+
  my @fbvol_hdr_21  = qw(Name ID accstate datastate configstate deviceMTM datatype extpool sam captype cap_2_30B cap_10_9B cap_blocks volgrp reqcap_blocks eam perfgrp resgrp GUID safeguardedcap_2_30B safeguardedloc); # 9.1+
  my @fbvol_hdr_25  = qw(Name ID accstate datastate configstate deviceMTM datatype extpool sam captype cap_2_30B cap_10_9B cap_blocks volgrp reqcap_blocks eam perfgrp resgrp GUID safeguardedcap_2_30B safeguardedloc totalLogicalCap_MiB usedLogicalCap_MiB usedPhysicalCap_MiB compressionType); # 10.0+
  my @ckdvol_hdr_19 = qw(Name ID accstate datastate configstate deviceMTM volser datatype voltype orgbvols extpool sam cap_cyl cap_2_30B cap_10_9B reqcap_cyl eam perfgrp resgrp);
  my @ckdvol_hdr_23 = qw(Name ID accstate datastate configstate deviceMTM volser datatype voltype orgbvols extpool sam cap_cyl cap_2_30B cap_10_9B reqcap_cyl eam perfgrp resgrp safeguardedcap_cyl safeguardedloc usedsafeguardedcap_cyl safeguarded); # 8.5+
  my @ckdvol_hdr_21 = qw(Name ID accstate datastate configstate deviceMTM volser datatype voltype orgbvols extpool sam cap_cyl cap_2_30B cap_10_9B reqcap_cyl eam perfgrp resgrp safeguardedcap_cyl safeguardedloc); # 9.1+
  my @ckdvol_hdr_25 = qw(Name ID accstate datastate configstate deviceMTM volser datatype voltype orgbvols extpool sam cap_cyl cap_2_30B cap_10_9B reqcap_cyl eam perfgrp resgrp safeguardedcap_cyl safeguardedloc totalLogicalCap_cyl usedLogicalCap_cyl usedPhysicalCap_cyl compressionType); # 10.0+
  my @hsprt_hdr_13  = qw(Name ID WWPN HostType LBS addrDiscovery Profile portgrp volgrpID atchtopo ESSIOport speed desc); # lshostconnect
  my @hsprt_hdr_14  = qw(Name ID WWPN HostType LBS addrDiscovery Profile portgrp volgrpID atchtopo ESSIOport speed desc host); # lshostconnect - 9.1+
  my @host_hdr      = qw(Name ID Type);
  my @fcpair_hdr_17 = qw(ID SrcLSS SequenceNum Timeout ActiveCopy Recording Persistent Revertible SourceWriteEnabled TargetWriteEnabled BackgroundCopy OutOfSyncTracks DateCreated DateSynced State isTgtSE Pmir);
  my @fcpair_hdr_18 = qw(ID SrcLSS SequenceNum Timeout ActiveCopy Recording Persistent Revertible SourceWriteEnabled TargetWriteEnabled BackgroundCopy SGCRecovered OutOfSyncTracks DateCreated DateSynced State isTgtSE Pmir);  # 8.5.3+
  my @pprcpath_hdr  = qw(Src Tgt State SS Port Attached_Port Tgt_WWNN Failed_Reason PPRC_CG);
  my @pprcpair_hdr_19  = qw(ID State Reason Type Out_Of_Sync_Tracks Tgt_Read Src_Cascade Tgt_Cascade Date_Suspended SourceLSS Timeout Critical_Mode First_Pass_Status Incremental_Resync Tgt_Write GMIR_CG PPRC_CG isTgtSE DisableAutoResync);
  my @pprcpair_hdr_20  = qw(ID State Reason Type Out_Of_Sync_Tracks Tgt_Read Src_Cascade Tgt_Cascade Date_Suspended SourceLSS Timeout Critical_Mode First_Pass_Status Incremental_Resync Tgt_Write GMIR_CG PPRC_CG isTgtSE Pmir DisableAutoResync);
  my @lss_hdr          = qw(ID Group Addrgrp Stgtype Confgvols Subsys resgrp);
  my @lcu_hdr          = qw(ID Group Addrgrp Confgvols Subsys Conbasetype resgrp);

  my $timeout  = $ENV{SAMPLE_RATE};
  if ( $timeout eq '' ) {
    $timeout = 900;
  }
  else {
    $timeout = $timeout * 3;
  }

  if ( $ds8_debug_cliout ) {
    if ( -e "${ds8_conf_cliout}.tmp" ) {
      unlink( "${ds8_conf_cliout}.tmp" );
    }
    open( CLIOUT, ">${ds8_conf_cliout}.tmp" ) or warning("Opening file ${ds8_conf_cliout}.tmp failed.");
    &message( "Creating debug cli output file ${ds8_conf_cliout}.tmp" );
  }

  # set alarm on first SSH command to make sure it does not hang
  eval {
    my $act_time = localtime();
    local $SIG{ALRM} = sub { die "$act_time: died in SIG ALRM"; };
    alarm($timeout);

    my $dscli_cmd;
    if ($ds8_hmc2) {
      $dscli_cmd = ${ds8_clidir} . "/dscli -hmc1 " . $ds8_hmc1 . " -hmc2 " . $ds8_hmc2 . " -user " . $ds8_user . " -script " . $ds8_conf_script;
    }
    else {
      $dscli_cmd = ${ds8_clidir} . "/dscli -hmc1 " . $ds8_hmc1 . " -user " . $ds8_user . " -script " . $ds8_conf_script;
    }
    &message( "DSCLI script " . $ds8_conf_script . " - Start" );
    &debug_message( " +" . $dscli_cmd );
    open( DSCLI, "$dscli_cmd 2>&1 |" ) || die "DSCLI command failed. Exiting.";

    my @header;
    my $delim = ';';
    my $flag = 0;
    while ( $line = <DSCLI> ) {
      chomp($line);
      printf CLIOUT ( "%s\n", $line ) if ( $ds8_debug_cliout );
      if    ( $line =~ /^___END___$/ )           { $flag =  0; debug_message( "End" );                                                                     next; }    # End of commands output
      elsif ( $line =~ /^___VER___$/ )           { $flag =  1; debug_message( "Get Version Informations" );                                                next; }    # Version
      elsif ( $line =~ /^___SHOWSI___$/ )        { $flag =  2; debug_message( "Get showsi" );                                                              next; }    # showsi
      elsif ( $line =~ /^___LSSTGENCL___$/ )     { $flag =  3; debug_message( "Get lsstgencl" );                                                           next; }    # lsstgencl
      elsif ( $line =~ /^___LSDA___$/ )          { $flag =  4; debug_message( "Get lsda" );                                                                next; }    # lsda
      elsif ( $line =~ /^___LSHBA___$/ )         { $flag =  5; debug_message( "Get lshba" );                                                               next; }    # lshba
      elsif ( $line =~ /^___LSIOPORT___$/ )      { $flag =  6; debug_message( "Get lsioport" );                                                            next; }    # lsioport
      elsif ( $line =~ /^___LSDDM___$/ )         { $flag =  7; debug_message( "Get lsddm" );                                                               next; }    # lsddm
      elsif ( $line =~ /^___LSARRAYSITE___$/ )   { $flag =  8; debug_message( "Get lsarraysite" );                                                         next; }    # lsarraysite
      elsif ( $line =~ /^___LSARRAY___$/ )       { $flag =  9; debug_message( "Get lsarray" );                                                             next; }    # lsarray
      elsif ( $line =~ /^___LSRANK___$/ )        { $flag = 10; debug_message( "Get lsrank" );                                                              next; }    # lsrank
      elsif ( $line =~ /^___LSEXTPOOL___$/ )     { $flag = 11; debug_message( "Get lsextpool" );                                                           next; }    # lsextpool
      elsif ( $line =~ /^___LSFLASH___$/ )       { $flag = 12; debug_message( "Get lsflash" );                                                             next; }    # lsflash
      elsif ( $line =~ /^___LSPPRCPATH___$/ )    { $flag = 13; debug_message( "Get lspprcpath" );                                                          next; }    # lspprcpath
      elsif ( $line =~ /^___LSPPRC___$/ )        { $flag = 14; debug_message( "Get lspprc" );                                                              next; }    # lspprc
      elsif ( $line =~ /^___LSFBVOL___$/ )       { $flag = 15; debug_message( "Get lsfbvol" );                                                             next; }    # lsfbvol
      elsif ( $line =~ /^___LSCKDVOL___$/ )      { $flag = 16; debug_message( "Get lsckdvol" );                                                            next; }    # lsckdvol
      elsif ( $line =~ /^___LSHOSTCONNECT___$/ ) { $flag = 17; debug_message( "Get lshostconnect" );                                                       next; }    # lshostconnect
      elsif ( $line =~ /^___LSVOLGRP___$/ )      { $flag = 18; debug_message( "Get lsvolgrp" );                                                            next; }    # lsvolgrp
      elsif ( $line =~ /^___LSLSS___$/ )         { $flag = 19; debug_message( "Get lslss" );                                                               next; }    # lslss
      elsif ( $line =~ /^___LSLCU___$/ )         { $flag = 20; debug_message( "Get lslcu" );                                                               next; }    # lslcu
      elsif ( $line =~ /^___LSSTGENCLOSURE___$/ )  { $flag = 21; debug_message( "Get lsstgenclosure" );                                                    next; }    # 
      elsif ( $line =~ /^___LSPNODE___$/ )       { $flag = 22; debug_message( "Get lspnode" );                                                             next; }    # 
      elsif ( $line =~ /^___LSHMC___$/ )         { $flag = 23; debug_message( "Get lshmc" );                                                               next; }    # 
      elsif ( $line =~ /^___LSUPS___$/ )         { $flag = 24; debug_message( "Get lsups" );                                                               next; }    # 
      elsif ( $line =~ /^___LSDACARD___$/ )      { $flag = 25; debug_message( "Get lsdacard" );                                                            next; }    # 
      elsif ( $line =~ /^___LSHACARD___$/ )      { $flag = 26; debug_message( "Get lshacard" );                                                            next; }    # 
      elsif ( $line =~ /^___LSDRIVE___$/ )       { $flag = 27; debug_message( "Get lsdrive" );                                                             next; }    # 
      #
      # CMMCI9013E Command: lsups was not found. - ignore
      elsif ( $line =~ /^CMMCI.*$/ )             { debug_message( "DSCLI: " . $line );  next; }
      elsif ( $line =~ /^CMMVC.*$/ )             { debug_message( "DSCLI: " . $line );  next; }
      elsif ( $line =~ /^=+$/ )                  { next; }
      #
      # CMUC00234I No data found for section: lsflash
      # CMUC00234I lsflash: No Flash Copy found.
      elsif ( $line =~ /^CMUC00234I.*$/ )        { next; }
      elsif ( $line =~ /^CMUC.*$/ )              { debug_message( "DSCLI: " . $line );  next; }
      #
      if    ( $flag == 1 ) {                                       # Version
        if ( $line =~ /^DSCLI\s+.*$/ ) {
          my %record;
          $data_ref->{'_CFG_'} = \%record;
        }
        get_conf_ver( $data_ref->{'_CFG_'}, $line );
      }
      elsif    ( $flag == 2 ) {                                    # showsi
        get_conf_showsi( $data_ref->{'_CFG_'}, $line );
      }
      elsif    ( $flag == 3 ) {                                    # lsstgencl - Storage Enclosure
        if ( $line =~ /^ID${delim}Frame${delim}enclnum${delim}loc${delim}FC${delim}Interfaces.*$/ ) {
          debug_message( "lsstgencl - Storage Enclosure header: " . $line );
          @header = split( /${delim}/, $line );
          my $length = scalar( @header );
          if ( $length == 12 ) {
            @header = @lsstgencl_hdr_12;
          }
          elsif ( $length == 13 ) {
            @header = @lsstgencl_hdr_13;
          }
          else {
            &warning( "Error parse config data: " . $line . " (" . scalar(@header) . ")" );
          }        
        }
        else {
          my %record;
          my $id;
          @record{@header} = split( /$delim/, $line );
          if ( $record{ID} =~ /^IBM.\d{4}-D\d{2}-\w{5}\/(R\d{1,2}-S\d{1,2})$/ ) {
            $id = $1;
          }
          $data_ref->{lsstgencl}->{ $id } = \%record;
        }
      }
      elsif    ( $flag == 4 ) {                                    # lsda - Device Adapter
        if ( $line =~ /^ID${delim}State${delim}loc${delim}FC${delim}Server.*$/ ) {
          debug_message( "lsda - Device Adapter header: " . $line );
          @header = split( /${delim}/, $line );
          my $length = scalar( @header );
          if ( $length == 7 ) {
            @header = @lsda_hdr_7;
          }
          elsif ( $length == 9 ) {
            @header = @lsda_hdr_9;
          }
          else {
            &warning( "Error parse config data: " . $line . " (" . scalar(@header) . ")" );
          }        
        }
        else {
          my %record;
          @record{@header} = split( /$delim/, $line );
          $data_ref->{lsda}->{ $record{ID} } = \%record;
        }
      }
      elsif    ( $flag == 5 ) {                                    # lshba - Host Adapter
        if ( $line =~ /^ID${delim}State${delim}loc${delim}FC${delim}interfID.*$/ ) {
          debug_message( "lshba - Host Adapter header: " . $line );
          @header = @lshba_hdr;
        }
        else {
          my %record;
          @record{@header} = split( /$delim/, $line );
          $data_ref->{lshba}->{ $record{ID} } = \%record;
        }
      }
      elsif    ( $flag == 6 ) {                                    # lsioport - IO Port
        if ( $line =~ /^ID${delim}WWPN${delim}State${delim}Type${delim}topo.*$/ ) {
          debug_message( "lsioport - IO Port header: " . $line );
          @header = split( /${delim}/, $line );
          my $length = scalar( @header );
          if ( $length == 7 ) {
            @header = @ioprt_hdr_7;
          }
          elsif ( $length == 10 ) {
            @header = @ioprt_hdr_10;
          }
          elsif ( $length == 11 ) {
            @header = @ioprt_hdr_11;
          }
          else {
            &warning( "Error parse config data: " . $line . " (" . scalar(@header) . ")" );
          }        
        }
        else {
          my %record;
          my $id;
          @record{@header} = split( /$delim/, $line );
          if ( $record{ID} =~ /^IBM.\d{4}-\w{7}\/(I\d{4})$/ ) {
            $id = $1;
          }
          $data_ref->{lsioport}->{ $id } = \%record;
        }
      }
      elsif    ( $flag == 7 ) {                                    # lsddm - Drive
        if ( $line =~ /^ID${delim}Model${delim}loc${delim}firmwarelevel.*$/ ) {
          debug_message( "lsddm - Drive: " . $line );
          @header = split( /${delim}/, $line );
          my $length = scalar( @header );
          if ( $length == 17 ) {
            @header = @lsddm_hdr_17;
          }
          elsif ( $length == 18 ) {
            @header = @lsddm_hdr_18;
          }
          else {
            &warning( "Error parse config data: " . $line . " (" . scalar(@header) . ")" );
          }        
        }
        else {
          my %record;
          @record{@header} = split( /$delim/, $line );
          $data_ref->{lsddm}->{ $record{ID} } = \%record;
        }
      }
      elsif    ( $flag == 8 ) {                                    # lsarraysite - Arraysite
        if ( $line =~ /^arsite${delim}DA Pair${delim}dkcap.*$/ ) {
          debug_message( "lsarraysite - Arraysite header: " . $line );
          @header = @arraysite_hdr;
        }
        else {
          my %record;
          my $id;
          @record{@header} = split( /$delim/, $line );
          if ( $record{ID} =~ /^IBM.\d{4}-\w{7}\/(S\d{1,2})$/ ) {
            $id = $1;
          }
          $data_ref->{lsarraysite}->{ $id } = \%record;
        }
      }
      elsif    ( $flag == 9 ) {                                    # lsarray - Array
        if ( $line =~ /^Array${delim}State${delim}Data${delim}RAIDtype${delim}arsite.*$/ ) {
          debug_message( "lsarray - Array header: " . $line );
          @header = @array_hdr;
        }
        else {
          my %record;
          my $id;
          my $arsiteid;
          @record{@header} = split( /$delim/, $line );
          if ( $record{ID} =~ /^IBM.\d{4}-\w{7}\/(A\d{1,2})$/ ) {
            $id = $1;
          }
          if ( exists $record{arsite} && $record{arsite} =~ /^IBM.\d{4}-\w{7}\/(S\d{1,2})$/ ) { #IBM.2107-75XXX99/S1
            $arsiteid = $1;
            $record{diskrpm} = $data_ref->{lsarraysite}->{$arsiteid}->{diskrpm};
          }
          else {
            $record{diskrpm} = "";
          }
          $data_ref->{lsarray}->{ $id } = \%record;
        }
      }
      elsif    ( $flag == 10 ) {                                    # lsrank - Rank
        if ( $line =~ /^ID${delim}Group${delim}State${delim}datastate${delim}Array${delim}RAIDtype${delim}extpoolID.*$/ ) {
          debug_message( "lsrank - Rank header: " . $line );
          @header = split( /${delim}/, $line );
          my $length = scalar( @header );
          if ( $length == 12 ) {
            @header = @rank_hdr_12;
          }
          elsif ( $length == 14 ) {
            @header = @rank_hdr_14;
          }
          elsif ( $length == 20 ) {
            @header = @rank_hdr_20;
          }
          else {
            &warning( "Error parse config data: " . $line . " (" . scalar(@header) . ")" );
          }        
        }
        else {
          my %record;
          my $id;
          my $poolid;
          @record{@header} = split( /$delim/, $line );
          if ( $record{ID} =~ /^IBM.\d{4}-\w{7}\/(R\d{1,3})$/ ) {
            $id = $1;
          }
          if ( $record{extpoolID} =~ /^IBM.\d{4}-\w{7}\/(P\d{1,2})$/ ) {
            $poolid = $1;
          }
          $data_ref->{lsextpool}->{$poolid}->{exts}     += $record{exts};
          $data_ref->{lsextpool}->{$poolid}->{usedexts} += $record{usedexts};
          $ckd_flag = 1 if ( $record{stgtype} eq "ckd" );
          if ( not defined $record{extsize} ) {
            $record{extsize} = ( $record{stgtype} eq "fb" )? "1GiB" : "1113cyl";
          }
          $data_ref->{lsrank}->{ $id } = \%record;
        }
      }
      elsif    ( $flag == 11 ) {                                    # lsextpool - Pool
        if ( $line =~ /^Name${delim}ID${delim}stgtype${delim}rankgrp${delim}status${delim}availstor.*$/ ) {
          debug_message( "lsextpool - Pool header: " . $line );
          @header = split( /${delim}/, $line );
          my $length = scalar( @header );
          if ( $length == 14 ) {
            @header = @extpool_hdr_14;
          }
          elsif ( $length == 15 ) {
            @header = @extpool_hdr_15;
          }
          elsif ( $length == 24 ) {
            @header = @extpool_hdr_24;
          }
          else {
            &warning( "Error parse config data: " . $line . " (" . scalar(@header) . ")" );
          }        
        }
        else {
          my %record;
          my $id;
          @record{@header} = split( /$delim/, $line );
          if ( $record{ID} =~ /^IBM.\d{4}-\w{7}\/(P\d+)$/ ) {
            $id = $1;
          }
          if ( not defined $record{extsize} ) {
            $record{extsize} = ( $record{stgtype} eq "fb" )? "1GiB" : "1113cyl";
          }
          $data_ref->{lsextpool}->{ $id } = \%record;
        }
      }
      elsif    ( $flag == 12 ) {                                    # lsflash - Flashcopy
        if ( $line =~ /^ID${delim}SrcLSS${delim}SequenceNum${delim}Timeout${delim}ActiveCopy${delim}Recording.*$/ ) {
          debug_message( "lsflash - Flashcopy Pair header: " . $line );
          @header = split( /${delim}/, $line );
          my $length = scalar( @header );
          if ( $length == 17 ) {
            @header = @fcpair_hdr_17;
          }
          elsif ( $length == 18 ) {
            @header = @fcpair_hdr_18;
          }
          else {
            &warning( "Error parse config data: " . $line . " (" . scalar(@header) . ")" );
          }        
        }
        else {
          my %record;
          my $id;
          @record{@header} = split( /$delim/, $line );
          if ( $record{ID} =~ /^IBM.\d{4}-\w{7}\/([0-9A-Fa-f]{4}):IBM.\d{4}-\w{7}\/([0-9A-Fa-f]{4})$/ ) {
            $id                  = "FC:" . $1 . ":" . $2;
          }
          ( $record{'Src'}, $record{'Tgt'} ) = split( /:/, $record{'ID'});
          $data_ref->{lsflash}->{ $id } = \%record;
        }
      }
      elsif    ( $flag == 13 ) {                                    # lspprcpath - PPRC Path
        if ( $line =~ /^Src${delim}Tgt${delim}State${delim}SS${delim}Port.*$/ ) {
          debug_message( "lspprcpath - PPRC Path header: " . $line );
          @header = @pprcpath_hdr;
        }
        else {
          my %record;
          my $id;
          @record{@header} = split( /$delim/, $line );
          $id                    = "RP:" . $record{'Src'} . ":" . $record{'Tgt'};
          $data_ref->{lspprcpath}->{ $id } = \%record;
        }
      }
      elsif    ( $flag == 14 ) {                                    # lspprc - PPRC Pair
        if ( $line =~ /^ID${delim}State${delim}Reason${delim}Type${delim}Out.*$/ ) {
          debug_message( "lspprc - PPRC Pair header: " . $line );
          @header = split( /${delim}/, $line );
          my $length = scalar( @header );
          if ( $length == 19 ) {
            @header = @pprcpair_hdr_19;
          }
          elsif ( $length == 20 ) {
            @header = @pprcpair_hdr_20;
          }
          else {
            &warning( "Error parse config data: " . $line . " (" . scalar(@header) . ")" );
          }        
        }
        else {
          my %record;
          my $id;
          @record{@header} = split( /$delim/, $line );
          if ( $record{ID} =~ /^(IBM.\d{4}-\w{7}\/[0-9A-Fa-f]{4}):(IBM.\d{4}-\w{7}\/[0-9A-Fa-f]{4})$/ ) {
            $id                  = "RC:" . $1 . ":" . $2;
          }
          ( $record{'Src'}, $record{'Tgt'} ) = split( /:/, $record{'ID'});
          $data_ref->{lspprc}->{ $id } = \%record;
        }
      }
      elsif    ( $flag == 15 ) {                                    # lsfbvol - FB Volume
        if ( $line =~ /^Name${delim}ID${delim}accstate${delim}datastate${delim}configstate${delim}deviceMTM${delim}datatype${delim}extpool.*$/ ) {
          debug_message( "lsfbvol - FB Volume header: " . $line );
          @header = split( /${delim}/, $line );
          my $length = scalar( @header );
          if ( $length == 19 ) {
            @header = @fbvol_hdr_19;
          }
          elsif ( $length == 21 ) {
            @header = @fbvol_hdr_21;
          }
          elsif ( $length == 23 ) {
            @header = @fbvol_hdr_23;
          }
          elsif ( $length == 25 ) {
            @header = @fbvol_hdr_25;
          }
          else {
            &warning( "Error parse config data: " . $line . " (" . scalar(@header) . ")" );
          }        
        }
        else {
          my %record;
          my $id;
          @record{@header} = split( /$delim/, $line );
          if ( $record{ID} =~ /^IBM.\d{4}-\w{7}\/([0-9A-Fa-f]{4})$/ ) {
            $id = $1;
          }
          $data_ref->{lsfbvol}->{ $id } = \%record;
        }
      }
      elsif    ( $flag == 16 ) {                                    # lsckdvol - CKD Volume
        if ( $line =~ /^Name${delim}ID${delim}accstate${delim}datastate${delim}configstate${delim}deviceMTM${delim}volser${delim}datatype.*$/ ) {
          debug_message( "lsckdvol - CKD Volume header: " . $line );
          @header = split( /${delim}/, $line );
          my $length = scalar( @header );
          if ( $length == 19 ) {
            @header = @ckdvol_hdr_19;
          }
          elsif ( $length == 21 ) {
            @header = @ckdvol_hdr_21;
          }
          elsif ( $length == 23 ) {
            @header = @ckdvol_hdr_23;
          }
          elsif ( $length == 25 ) {
            @header = @ckdvol_hdr_25;
          }
          else {
            &warning( "Error parse config data: " . $line . " (" . scalar(@header) . ")" );
          }        
        }
        else {
          my %record;
          my $dev;
          my $id;
          @record{@header} = split( /$delim/, $line );
          if ( $record{ID} =~ /^(IBM.\d{4}-\w{7})\/([0-9A-Fa-f]{4})$/ ) {
            $dev = $1;
            $id = $2;
          }
          $record{volgrp} = $dev . "/V10";
          $data_ref->{lsckdvol}->{ $id } = \%record;
        }
      }
      elsif    ( $flag == 17 ) {                                    # lshostconnect - Host Connection Port
        if ( $line =~ /^Name${delim}ID${delim}WWPN${delim}HostType.*$/ ) {
          debug_message( "lshostconnect - Host Connection Port header: " . $line );
          @header = split( /${delim}/, $line );
          my $length = scalar( @header );
          if ( $length == 13 ) {
            @header = @hsprt_hdr_13;
          }
          elsif ( $length == 14 ) {
            @header = @hsprt_hdr_14;
          }
          else {
            &warning( "Error parse config data: " . $line . " (" . scalar(@header) . ")" );
          }        
        }
        else {
          my %record;
          my $id;
          @record{@header} = split( /$delim/, $line );
          if ( $record{ID} =~ /^IBM.\d{4}-\w{7}\/([0-9A-Fa-f]{4})$/ ) {
            $id = "H" . $1;
          }
          $data_ref->{lshostconnect}->{ $id } = \%record;
        }
      }
      elsif    ( $flag == 18 ) {                                    # lsvolgrp - Host
        if ( $line =~ /^Name${delim}ID${delim}Type.*$/ ) {
          debug_message( "lsvolgrp - Host header: " . $line );
          @header = @host_hdr;
        }
        else {
          my %record;
          my $id;
          @record{@header} = split( /$delim/, $line );
          if ( $record{ID} =~ /^IBM.\d{4}-\w{7}\/(V\d+)$/ ) {
            $id = $1;
          }
          if ( $ckd_flag == 0 && $id eq "V10" ) { next; }
          if ( $id eq "V20" || $id eq "V30" )   { next; }
          $data_ref->{lsvolgrp}->{ $id } = \%record;
        }
      }
      elsif    ( $flag == 19 ) {                                    # lslss - LSS
        if ( $line =~ /^ID${delim}Group${delim}[Aa]ddrgrp${delim}[Ss]tgtype.*$/ ) {
          debug_message( "lslss - LSS header: " . $line );
          @header = @lss_hdr;
        }
        else {
          my %record;
          my $id;
          @record{@header} = split( /$delim/, $line );
          if ( $record{ID} =~ /^IBM.\d{4}-\w{7}\/([0-9A-Fa-f]{2})$/ ) {
            $id = $1;
          }
          $data_ref->{lslss}->{ $id } = \%record;
        }
      }
      elsif    ( $flag == 20 ) {                                    # lslcu - LCU
        if ( $line =~ /^ID${delim}[Gg]roup${delim}[Aa]ddrgrp${delim}[Cc]onfgvols.*$/ ) {
          debug_message( "lslcu - LCU header: " . $line );
          @header = @lcu_hdr;
        }
        else {
          my %record;
          my $id;
          @record{@header} = split( /$delim/, $line );
          if ( $record{ID} =~ /^IBM.\d{4}-\w{7}\/([0-9A-Fa-f]{2})$/ ) {
            $id = $1;
          }
          $data_ref->{lslcu}->{ $id } = \%record;
        }
      }
      elsif    ( $flag == 21 ) {                                    # lsstgenclosure - Storage Enclosure
        if ( $line =~ /^ID${delim}Frame${delim}State${delim}Drive.*$/ ) {
          debug_message( "lsstgenclosure - Storage Enclosure header: " . $line );
          @header = @lsstgenclosure_hdr;
        }
        else {
          my %record;
          my $id;
          @record{@header} = split( /$delim/, $line );
          $data_ref->{lsstgenclosure}->{ $record{ID} } = \%record;
        }
      }
      elsif    ( $flag == 22 ) {                                    # lspnode - Power Node
        if ( $line =~ /^ID${delim}State${delim}Release${delim}Processor${delim}Memory.*$/ ) {
          debug_message( "lspnode - Power Node header: " . $line );
          @header = @lspnode_hdr;
        }
        else {
          my %record;
          @record{@header} = split( /$delim/, $line );
          $data_ref->{lspnode}->{ $record{ID} } = \%record;
        }
      }
      elsif    ( $flag == 23 ) {                                    # lshmc - HMC
        if ( $line =~ /^Name${delim}State${delim}Role${delim}Release${delim}Management.*$/ ) {
          debug_message( "lshmc - HMC: " . $line );
          @header = split( /${delim}/, $line );
          my $length = scalar( @header );
          if ( $length == 6 ) {
            @header = @lshmc_hdr_6;
          }
          elsif ( $length == 10 ) {
            @header = @lshmc_hdr_10;
          }
          else {
            &warning( "Error parse config data: " . $line . " (" . scalar(@header) . ")" );
          }        
        }
        else {
          my %record;
          @record{@header} = split( /$delim/, $line );
          $data_ref->{lshmc}->{ $record{Name} } = \%record;
        }
      }
      elsif    ( $flag == 24 ) {                                    # lsups - UPS
        if ( $line =~ /^ID${delim}Frame${delim}State${delim}Input.*$/ ) {
          debug_message( "lsups - UPS header: " . $line );
          @header = @lsups_hdr;
        }
        else {
          my %record;
          @record{@header} = split( /$delim/, $line );
          $data_ref->{lsups}->{ $record{ID} } = \%record;
        }
      }
      elsif    ( $flag == 25 ) {                                    # lsdacard - Device Adapater Card
        if ( $line =~ /^ID${delim}I\/O-Enclosure${delim}Frame${delim}State${delim}DA.*$/ ) {
          debug_message( "lsdacard - Device Adapater Card header: " . $line );
          @header = @lsdacard_hdr;
        }
        else {
          my %record;
          @record{@header} = split( /$delim/, $line );
          my $id = "F" . sprintf( "%02d", $record{Frame} ) . "_E" . sprintf( "%02d", $record{IO_enclosure} ) . "_C" . sprintf( "%02d", $record{ID} );
          $data_ref->{lsdacard}->{ $id } = \%record;
        }
      }
      elsif    ( $flag == 26 ) {                                    # lshacard - Host Adapater Card
        if ( $line =~ /^ID${delim}I\/O Enclosure${delim}Frame${delim}State${delim}Type.*$/ ) {
          debug_message( "lshacard - Host Adapater Card header: " . $line );
          @header = @lshacard_hdr;
        }
        else {
          my %record;
          @record{@header} = split( /$delim/, $line );
          my $id = "F" . sprintf( "%02d", $record{Frame} ) . "_E" . sprintf( "%02d", $record{IO_enclosure} ) . "_C" . sprintf( "%02d", $record{ID} );
          $data_ref->{lshacard}->{ $id } = \%record;
        }
      }
      elsif    ( $flag == 27 ) {                                    # lsdrive - Drive
        if ( $line =~ /^Storage-Enclosure${delim}ID${delim}Frame${delim}State${delim}Class.*$/ ) {
          debug_message( "lsdrive - Drive header: " . $line );
          @header = @lsdrive_hdr;
        }
        else {
          my %record;
          @record{@header} = split( /$delim/, $line );
          my $id = "F" . sprintf( "%02d", $record{Frame} ) . "_E" . $record{Storage_enclosure} . "_D" . sprintf( "%02d", $record{ID} );
          $data_ref->{lsdrive}->{ $id } = \%record;
        }
      }
      # CLI Messages
      elsif ( $line =~ /^CMMCI\d{4}[WE]\s+.*|^CMU[A-Z]\d{5}[WE]\s+.*/ ) {
        error("$line");
        error("Proces storage config data. Exiting.");
        exit(1);
      }
    }
    close(DSCLI);
    &message( "DSCLI script " . $ds8_conf_script . " - Done" );

    # end of alarm
    alarm(0);
  };

  if ($@) {
    if ( $@ =~ /died in SIG ALRM/ ) {
      my $act_time = localtime();
      error("command timed out after : $timeout seconds\n");
      exit(0);
    }
  }

  if ( $ds8_debug_cliout ) {
    if ( -e "${ds8_conf_cliout}.txt" ) {
      unlink( "${ds8_conf_cliout}.txt" ) or warning("Deleting file ${ds8_conf_cliout}.txt failed.");
    }
    close( CLIOUT );
    rename( "${ds8_conf_cliout}.tmp", "${ds8_conf_cliout}.txt" );
    &message( "Rename debug cli output file to ${ds8_conf_cliout}.txt" );
  }

  # Correct duplicated Extpool names
  correct_data($data_ref);

  store $data_ref, $tmp_conf_file or error("Store data to file $tmp_conf_file failed.");

  message("Configuration Statistic - Pools: " . scalar( keys( %{$data_ref->{lsextpool}} ) ) . 
                                      "  LSS: " . scalar( keys( %{$data_ref->{lslss}} ) ) . "  FB Volumes: " . scalar( keys( %{$data_ref->{lsfbvol}} ) ) . 
                                      "  LCU: " . scalar( keys( %{$data_ref->{lslcu}} ) ) . "  CKD Volumes: " . scalar( keys( %{$data_ref->{lsckdvol}} ) ) );

if ( $ds8_debug ) {
  my $lss;
  my $vol;
  my %h;
  foreach $vol ( keys( %{$data_ref->{lsfbvol}} ) ) {
    if ( $vol =~ /^(\w{2})\w{2}$/ ) {
      $lss = $1;
      if ( exists( $h{$lss} ) ) {
        $h{$lss} =  $h{$lss} + 1;
      }
      else {
        $h{$lss} = 1;
      }
    }
  }
  foreach $vol ( keys( %{$data_ref->{lsckdvol}} ) ) {
    if ( $vol =~ /^(\w{2})\w{2}$/ ) {
      $lss = $1;
      $h{$lss} = ( exists( $h{$lss} ) ) ? $h{$lss} + 1 : 1;
    }
  }
  foreach $lss ( sort( keys( %h ) ) )  {
    debug_message("Volume Configuration Statistic - LSS/LCU: " . $lss . " # Volumes: " . $h{$lss} );
  }
}

  #print Dumper(\%data);
  if ( -e $ds8_outfile ) {
     if ( not unlink( $ds8_outfile . ".tmp" ) ) { error( "Cannot delete file: " . $ds8_outfile . ".tmp" ); }
  }
  open( CONFOUT, ">$ds8_outfile" ) || die "Couldn't open file $ds8_outfile.";

  #Data Collection Header
  data_collection_header($data_ref);

  #Print Configuration data
  print_configuration_data($data_ref);
  close(CONFOUT);
}

# Parse output from DSCLI ver -l
sub get_conf_ver {
  my $rec = shift;
  my $ln  = shift;
  my $delim = ';';
  if ( $ln =~ /^DSCLI\s+([\d.]+)\s*$/ ) {
    $rec->{'DSCLI'} = $1;
  }
  elsif ( $ln =~ /^StorageManager\s+([\d.]+)\s*$/ ) {
    $rec->{'StorageManager'} = $1;
  }
  elsif ( $ln =~ /^HMC DSCLI\s+([\d.]+)\s*$/ ) {
    $rec->{'HMC DSCLI'} = $1;
  }
  elsif ( $ln =~ /^(IBM.2107-\w+)[${delim}\s]+([\d.]+)[${delim}\s]+([\d.]+)\s*$/ ) {
    $rec->{'Storage Image'}  = $1;
    $rec->{'LMC'}            = $2;
    $rec->{'Bundle Version'} = $3;
    my @a = split( /\./, $rec->{'LMC'} );
    $rec->{'Release'} = sprintf( "%d.%d", $a[1], int( $a[2] / 10 ) );
  }
  elsif ( $ln =~ /^(IBM.2107-\w+)[${delim}\s]+([\d.]+)\s*$/ ) {
    $rec->{'Storage Image'}  = $1;
    $rec->{'LMC'}            = $2;
    $rec->{'Bundle Version'} = undef;
    my @a = split( /\./, $rec->{'LMC'} );
    $rec->{'Release'} = sprintf( "%d.%d", $a[1], int( $a[2] / 10 ) );
  }
}

# Parse output from DSCLI showsi
sub get_conf_showsi {
  my $rec = shift;
  my $ln  = shift;
  if ( $ln =~ /^(\w+ \w+)\s+(.*)\s*$/ ) {
    $rec->{$1} = $2;
  }
  elsif ( $ln =~ /^(\w+)\s+(.*)\s*$/ ) {
    $rec->{$1} = $2;
  }
}

# Correct config data
sub correct_data {
  my $d_ref = shift;

  # Correct Extent pool name duplications
  my %h;
  my $pool      = \%h;
  my $pool_flag = 0;
  foreach my $id ( keys( %{$d_ref->{lsextpool}} ) ) {
    if ( $id =~ /^P(\d+)$/ ) {
      if ( defined $pool->{ $d_ref->{lsextpool}->{$id}->{'Name'} } ) {
        push( @{ $pool->{ $d_ref->{lsextpool}->{$id}->{'Name'} } }, $id );
      }
      else {
        my @a;
        push( @a, $id );
        $pool->{ $d_ref->{lsextpool}->{$id}->{'Name'} } = \@a;
      }
    }
  }
  foreach my $pn ( keys( %{$pool} ) ) {
    if ( scalar @{ $pool->{$pn} } > 1 ) {
      $pool_flag = 1;
      foreach my $pi ( @{ $pool->{$pn} } ) {
        $d_ref->{lsextpool}->{$pi}->{'Name'} = $d_ref->{lsextpool}->{$pi}->{'Name'} . "-" . $pi;
      }
    }
  }
  if ($pool_flag) {
    foreach my $id ( keys( %{$d_ref->{lsrank}} ) ) {
      if ( $id =~ /^R(\d+)$/ ) {
        if ( $d_ref->{lsrank}->{$id}->{'extpoolID'} =~ /^IBM.\d{4}-\w{7}\/(P\d{1,2})$/ ) {
          my $pi = $1;
          $d_ref->{lsrank}->{$id}->{'extpoolnam'} = $d_ref->{lsextpool}->{$pi}->{'Name'};
        }
      }
    }
  }
}

#Data Collection Header
sub data_collection_header {
  my $d_ref = shift;
  my $r_ref = $d_ref->{'_CFG_'};
  print CONFOUT "\nPerformance Data Collection\n";
  print CONFOUT "---------------------------\n";
  print CONFOUT "\tDS Device ID:                ", $r_ref->{ID}, "\n";
  print CONFOUT "\tData Collection Start:       ", epoch2datestr($local_epoch), "\n";
  print CONFOUT "\tData Collection Frequency:   ", " \n";
  print CONFOUT "\tData Collection Duration:    ", " \n";
  print CONFOUT "\tPerformance Data Collection Utility version  ", " \n";
  print CONFOUT "\n======================================================================\n";
}

#Print configuration data
sub print_configuration_data {
  my $d_ref = shift;
  my $r_ref = $d_ref->{_CFG_};
  my $mtype;
  my $pool_virt_cap = {};
  if ( $r_ref->{'MTS'} =~ /IBM.(\d{4})-\w{7}/ ) {
    $mtype = $1;
  }
  my $codel;
  if ( defined $r_ref->{'Bundle Version'} ) {
    $codel = sprintf( "%s (%s)", $r_ref->{'LMC'}, $r_ref->{'Bundle Version'} );
  }
  else {
    $codel = sprintf( "%s", $r_ref->{'LMC'} );
  }
  my @a = split( /\./, $r_ref->{Release} );
  my $release = int( sprintf( "%d%02d", $a[0], $a[1] ) );

  print CONFOUT "\nConfiguration Data\n";
  print CONFOUT   "------------------\n";
  print CONFOUT "\tMachine Type:      ", $mtype, "\n";
  print CONFOUT "\tModel Number:      ", $r_ref->{Model},              "\n";
  print CONFOUT "\tCache Memory:      ", $r_ref->{'Cache Memory'},     "\n";
  print CONFOUT "\tNVS Memory:        ", $r_ref->{'NVS Memory'},       "\n";
  print CONFOUT "\tProcessor Memory:  ", $r_ref->{'Processor Memory'}, "\n";
  print CONFOUT "\tLMC:               ", $r_ref->{'LMC'},              "\n";
  print CONFOUT "\tBundle Version:    ", $r_ref->{'Bundle Version'},   "\n" if ( defined $r_ref->{'Bundle Version'} );
  print CONFOUT "\tCode Release:      ", $r_ref->{'Release'},          "\n";

  print CONFOUT "\nStorage Image Level Configuration\n";
  print CONFOUT   "---------------------------------\n";
  print CONFOUT "Name,ID,Storage Unit,Model,WWNN,State,ESSNet,Code Level,\n";
  printf CONFOUT (
    "%s,%s,%s,%s,%s,%s,%s,%s,\n",
    $r_ref->{'Name'}, $r_ref->{'ID'},    $r_ref->{'Storage Unit'}, $mtype . "-" . $r_ref->{'Model'},
    $r_ref->{'WWNN'}, $r_ref->{'State'}, $r_ref->{'ESSNet'},       $codel
  );

  if ( $release >= 901 ) {
    print CONFOUT "\nPower Node Level Configuration\n";
    print CONFOUT   "------------------------------\n";
    print CONFOUT "Power Node ID,State,Release,Processor,Memory,Location,\n";
    foreach my $id ( sort keys( %{$d_ref->{lspnode}} ) ) {
      $r_ref = $d_ref->{lspnode}->{$id};
      printf CONFOUT (
        "%s,%s,%s,%s,%s,%s,\n",
        $r_ref->{'ID'}, $r_ref->{'State'}, $r_ref->{'Release'}, $r_ref->{'Processor'}, $r_ref->{'Memory'}, $r_ref->{'Location'}
      );
    }

    print CONFOUT "\nHMC Level Configuration\n";
    print CONFOUT "-------------------------\n";
    print CONFOUT "Name,State,Role,Release,Management IP,Location,\n";
    foreach my $id ( sort keys( %{$d_ref->{lshmc}} ) ) {
      $r_ref = $d_ref->{lshmc}->{$id};
      printf CONFOUT (
        "%s,%s,%s,%s,%s,%s,\n",
        $r_ref->{'Name'}, $r_ref->{'State'}, $r_ref->{'Role'}, $r_ref->{'Release'},$r_ref->{'Management_IP'}, $r_ref->{'Location'},
      );
    }

    if ( scalar( keys( %{$d_ref->{lsups}} ) ) ) {
      print CONFOUT "\nUPS Level Configuration\n";
      print CONFOUT   "-----------------------\n";
      print CONFOUT "UPS ID,Frame,State,Input power,EPLD,Switch,Location,SN,\n";
      foreach my $id ( sort keys( %{$d_ref->{lsups}} ) ) {
        $r_ref = $d_ref->{lsups}->{$id};
        printf CONFOUT (
          "%s,%s,%s,%s,%s,%s,%s,%s,\n",
          $r_ref->{'ID'}, $r_ref->{'Frame'}, $r_ref->{'State'}, $r_ref->{'Input_power'}, $r_ref->{'EPLD'}, $r_ref->{'Switch'}, $r_ref->{'Location'}, $r_ref->{'SN'}
        );
      }
    }
  }

  if ( $release >= 901 ) {

    print CONFOUT "\nStorage Enclosure Level Configuration\n";
    print CONFOUT   "-------------------------------------\n";
    print CONFOUT "Enclosure ID,Frame,State,Drive class,Drive capacity,Installed,Location code,SN,\n";
    
    foreach my $id ( sort keys( %{$d_ref->{lsstgenclosure}} ) ) {
      $r_ref = $d_ref->{lsstgenclosure}->{$id};
    printf CONFOUT (
        "%s,%s,%s,%s,%s,%s,%s,%s,\n",
        $r_ref->{'ID'}, $r_ref->{'Frame'}, $r_ref->{'State'}, $r_ref->{'Drive_class'}, $r_ref->{'Drive_capacity'}, $r_ref->{'Installed'}, $r_ref->{'Location'}, $r_ref->{'SN'},
    );
  }

    print CONFOUT "\nDevice Adapter Level Configuration\n";
    print CONFOUT   "----------------------------------\n";
    print CONFOUT "DA ID,IO enclosure,Frame,State,DA pair,Location code,SN,\n";
    foreach my $id ( sort keys( %{$d_ref->{lsdacard}} ) ) {
      $r_ref = $d_ref->{lsdacard}->{$id};
      printf CONFOUT (
        "%s,%s,%s,%s,%s,%s,%s,\n",
        $r_ref->{'ID'}, $r_ref->{'IO_enclosure'}, $r_ref->{'Frame'}, $r_ref->{'State'}, $r_ref->{'DA_pair'}, $r_ref->{'Location_code'}, $r_ref->{'SN'}
      );
    }
    
    print CONFOUT "\nHost Adapter Level Configuration\n";
    print CONFOUT   "--------------------------------\n";
    print CONFOUT "ID,IO enclosure,Frame,State,Type,Speed,FC ports,Encryption capadle,Location code,SN\n";
    foreach my $id ( sort keys( %{$d_ref->{lshacard}} ) ) {
      $r_ref = $d_ref->{lshacard}->{$id};
      printf CONFOUT (
        "%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,\n",
        $r_ref->{'ID'}, $r_ref->{'IO_enclosure'}, $r_ref->{'Frame'}, $r_ref->{'State'}, $r_ref->{'Type'}, $r_ref->{'Speed'}, $r_ref->{'FC_ports'}, $r_ref->{'Encryption_capadle'}, $r_ref->{'Location_code'}, $r_ref->{'SN'}
      );
    }
  }
  else {

    print CONFOUT "\nStorage Enclosure Level Configuration\n";
    print CONFOUT   "-------------------------------------\n";
    print CONFOUT "Enclosure ID,Frame,enclnum,loc,Interfaces,State,\n";
    foreach my $id ( sort keys( %{$d_ref->{lsstgencl}} ) ) {
      $r_ref = $d_ref->{lsstgencl}->{$id};
      my @a = split( /,/, $r_ref->{'Interfaces'} );
      printf CONFOUT (
        "%s,%s,%s,%s,%s,%s,\n",
        $r_ref->{'ID'}, $r_ref->{'Frame'}, $r_ref->{'enclnum'}, $r_ref->{'loc'}, join( ":", @a ), $r_ref->{'State'},
      );
    }

    print CONFOUT "\nDevice Adapter Level Configuration\n";
    print CONFOUT   "----------------------------------\n";
    print CONFOUT "DA ID,State,loc,FC,Server,DA pair,interfs\n";
    foreach my $id ( sort keys( %{$d_ref->{lsda}} ) ) {
      $r_ref = $d_ref->{lsda}->{$id};
      my @a = split( /,/, $r_ref->{'interfs'} );
      printf CONFOUT (
        "%s,%s,%s,%s,%s,%s,%s,\n",
        $r_ref->{'ID'}, $r_ref->{'State'}, $r_ref->{'loc'}, $r_ref->{'FC'}, $r_ref->{'Server'}, $r_ref->{'DA_Pair'}, join( ":", @a )
      );
    }
    
    print CONFOUT "\nHost Adapter Level Configuration\n";
    print CONFOUT   "--------------------------------\n";
    print CONFOUT "ID,State,loc,FC,interfID\n";
    foreach my $id ( sort keys( %{$d_ref->{lshba}} ) ) {
      $r_ref = $d_ref->{lshba}->{$id};
      my @a = split( /,/, $r_ref->{'interfID'} );
      printf CONFOUT (
        "%s,%s,%s,%s,%s,\n",
        $r_ref->{'ID'}, $r_ref->{'State'}, $r_ref->{'loc'}, $r_ref->{'FC'}, join( ":", @a )
      );
    }
  }

  print CONFOUT "\nPort Level Configuration\n";
  print CONFOUT "------------------------\n";
  print CONFOUT "Port ID,Location,Type,Speed (Gbps),WWPN,Topology,State,\n";
  foreach my $id ( sort keys( %{$d_ref->{lsioport}} ) ) {
    $r_ref = $d_ref->{lsioport}->{$id};
    my $i;
    my $s;
    if ( $id =~ /^I(\d{4})$/ ) {
      $i = $1;
      $s = $1 if ( $r_ref->{Speed} =~ /^(\d+)\s+Gb\/s$/ );
      printf CONFOUT ( "0x%04d,%s,%s,%d,0x%s,%s,%s,\n", $i, "", $r_ref->{Type}, $s, $r_ref->{WWPN}, $r_ref->{topo}, $r_ref->{State} );

    }
  }

  if ( $release >= 901 ) {
    print CONFOUT "\nDrive Level Configuration\n";
    print CONFOUT   "-------------------------\n";
    print CONFOUT "ID,Storage enclosure,Frame,State,Class,Capacity,Array,Location,Interface,Firmware,SN,\n";
    foreach my $id ( sort keys( %{$d_ref->{lsdrive}} ) ) {
      $r_ref = $d_ref->{lsdrive}->{$id};
      printf CONFOUT (
        "%s,%s,%s,%s,%s,%s,",
        $r_ref->{ID}, $r_ref->{Storage_enclosure}, $r_ref->{Frame}, $r_ref->{State}, $r_ref->{Class}, $r_ref->{Capacity} 
      );
      printf CONFOUT (
        "%s,%s,%s,%s,%s,\n",
        $r_ref->{Array}, $r_ref->{Location}, $r_ref->{Interface}, $r_ref->{Firmware}, $r_ref->{SN}
      );
    }
  }
  else {
    print CONFOUT "\nDrive Level Configuration\n";
    print CONFOUT   "-------------------------\n";
    print CONFOUT "Drive ID,Model,loc,firmwarelevel,DA Pair,DualLoop,dkcap (10^9B),diskrpm,dkinf,dkrate (Gb/sec),dkuse,arsite,Position,State,diskclass,encrypt,DDMSN,\n";
    foreach my $id ( sort keys( %{$d_ref->{lsddm}} ) ) {
      $r_ref = $d_ref->{lsddm}->{$id};
      my $i;
      my $s;
      printf CONFOUT (
        "%s,%s,%s,%s,%s,%s,",
        $id, $r_ref->{Model}, $r_ref->{loc}, $r_ref->{firmwarelevel}, $r_ref->{DA_Pair}, $r_ref->{DualLoop} 
      );
      printf CONFOUT (
        "%s,%s,%s,%s,%s,%s,",
        $r_ref->{dkcap_10_9B}, $r_ref->{diskrpm}, $r_ref->{dkinf}, $r_ref->{dkrate_Gb_sec}, $r_ref->{dkuse}, $r_ref->{arsite}
      );
      printf CONFOUT (
        "%s,%s,%s,%s,%s,\n",
        $r_ref->{Position}, $r_ref->{State}, $r_ref->{diskclass}, $r_ref->{encrypt}, $r_ref->{DDMSN}
      );
    }
  }

  print CONFOUT "\nArray Site Level Configuration\n";
  print CONFOUT "------------------------------\n";
  print CONFOUT "arsite,DA Pair,dkcap (10^9B),diskrpm,State,Array,diskclass,encrypt\n";
  foreach my $id ( sort keys( %{$d_ref->{lsarraysite}} ) ) {
    $r_ref = $d_ref->{lsarraysite}->{$id};
    if ( $id =~ /^S\d{1,2}$/ ) {
      printf CONFOUT (
        "%s,%s,%s,%s,%s,%s,%s,%s,\n",
        $r_ref->{'ID'},    $r_ref->{'DA_Pair'}, $r_ref->{'dkcap_10_9B'}, $r_ref->{'diskrpm'},
        $r_ref->{'State'}, $r_ref->{'Array'},   $r_ref->{'diskclass'},   $r_ref->{'encrypt'},
      );
    }
  }

  print CONFOUT "\nArray Level Configuration\n";
  print CONFOUT "-------------------------\n";
  print CONFOUT "Array ID,State,Data,RAIDtype,arsite,Rank,DA Pair,DDMcap (10^9B),RPM,diskclass,encrypt,\n";
  foreach my $id ( sort keys( %{$d_ref->{lsarray}} ) ) {
    $r_ref = $d_ref->{lsarray}->{$id};
    my $i;
    my $s;
    if ( $id =~ /^A\d{1,2}$/ ) {
      printf CONFOUT (
        "%s,%s,%s,%s,%s,%s,",
        $id, $r_ref->{State}, $r_ref->{Data}, $r_ref->{RAIDtype}, $r_ref->{arsite}, $r_ref->{Rank}
      );
      printf CONFOUT (
        "%s,%s,%s,%s,%s,\n",
        $r_ref->{DA_Pair}, $r_ref->{dkcap_10_9B}, $r_ref->{diskrpm}, $r_ref->{diskclass}, $r_ref->{encrypt}
      );
    }
  }
  print CONFOUT "\nRank Level Configuration\n";
  print CONFOUT "------------------------\n";
  print CONFOUT "Rank ID,Pool ID,Extent Type,Capacity,RAID,Num Arrays,Disk RPM,Disk Size,Pool Name,Used Capacity,State,Total Logical Capacity MiB,Total Physical Capacity MiB,Used Logical Capacity MiB,Used Physical Capacity MiB,Compression Ratio,Compression Type\n";
  foreach my $id ( sort keys( %{$d_ref->{lsrank}} ) ) {
    $r_ref = $d_ref->{lsrank}->{$id};
    my $i;
    my $s;
    my ( $totalLogicalCap_MiB, $totalPhysicalCap_MiB, $usedLogicalCap_MiB, $usedPhysicalCap_MiB, $compressionRatio, $compressionType );
    if ( $id =~ /^R(\d+)$/ ) {
      $i = $1;
      my $arrid;
      if ( $r_ref->{Array} =~ /^IBM.\d{4}-\w{7}\/(A\d{1,2})$/ ) {
        $arrid = $1;
      }

      my $extsize = $r_ref->{extsize};
      if ( $extsize =~ m/1GiB/ ) {
        $extsize =~ s/GiB//g;
        $extsize = $extsize * 1024;    # Convert to MiB
      }
      elsif ( $extsize =~ m/16MiB/ ) {
        $extsize =~ s/MiB//g;
      }
      elsif ( $extsize =~ m/cyl/ ) {
        $extsize =~ s/cyl//g;
        $extsize = $extsize * 849960 / 1048576;    # 1 cylinder =	849960 B + Convert to MiB
      }
      else {
        &warning( "Unknown extent size " . $r_ref->{extsize} . " on rank " . $r_ref->{ID} . " type " . $r_ref->{stgtype} );
        $extsize = 1024;
      }
      if ( $release >= 1000 && $r_ref->{stgtype} eq "ckd" ) {
        $totalLogicalCap_MiB = $r_ref->{'totalLogicalCap_MiB_cyl'} * $extsize;
        $totalPhysicalCap_MiB = $r_ref->{'totalPhysicalCap_MiB_cyl'} * $extsize;
        $usedLogicalCap_MiB = $r_ref->{'usedLogicalCap_MiB_cyl'} * $extsize;
        $usedPhysicalCap_MiB = $r_ref->{'usedPhysicalCap_MiB_cyl'} * $extsize;
        $compressionRatio = $r_ref->{'compressionRatio'};
        $compressionType = $r_ref->{'compressionType'};
      }
      elsif ( $release >= 1000 && $r_ref->{stgtype} eq "fb" ) {
        $totalLogicalCap_MiB = $r_ref->{'totalLogicalCap_MiB_cyl'};
        $totalPhysicalCap_MiB = $r_ref->{'totalPhysicalCap_MiB_cyl'};
        $usedLogicalCap_MiB = $r_ref->{'usedLogicalCap_MiB_cyl'};
        $usedPhysicalCap_MiB = $r_ref->{'usedPhysicalCap_MiB_cyl'};
        $compressionRatio = $r_ref->{'compressionRatio'};
        $compressionType = $r_ref->{'compressionType'};
      }
      else {
        $totalPhysicalCap_MiB = $totalLogicalCap_MiB = $r_ref->{'exts'} * $extsize;
        $usedPhysicalCap_MiB = $usedLogicalCap_MiB = $r_ref->{'usedexts'} * $extsize;
        $compressionRatio = 1;
        $compressionType = "no";
      }
      #Rank ID,Pool ID,Extent Type,Capacity,RAID,Num Arrays,
      if ( $i <= 99 ) {
        printf CONFOUT ( "0x%02d,", $i );
      }
      else {
        printf CONFOUT ( "0x%d,", $i );
      }
      printf CONFOUT (
        "%s,%s,%d,%s,1,",
        $r_ref->{extpoolID}, $r_ref->{stgtype}, $r_ref->{exts}, $d_ref->{lsarray}->{$arrid}->{RAIDtype}
      );
      #Disk RPM,Disk Size,Pool Name,Used Capacity
      printf CONFOUT (
        "%s,%s,%s,%d,%s,",
        $d_ref->{lsarray}->{$arrid}->{diskrpm}, $d_ref->{lsarray}->{$arrid}->{dkcap_10_9B}, $r_ref->{extpoolnam}, $r_ref->{usedexts}, $r_ref->{State}
      );
      #Total Logical Capacity MiB,Total Physical Capacity MiB,Used Logical Capacity MiB,Used Physical Capacity MiB,Compression Ratio,Compression Type
      printf CONFOUT (
        "%.3f,%.3f,%.3f,%.3f,%.3f,%s,\n",
        $totalLogicalCap_MiB, $totalPhysicalCap_MiB, $usedLogicalCap_MiB, $usedPhysicalCap_MiB, $compressionRatio, $compressionType
      );
    }
  }
  print CONFOUT "\nLSS Level Configuration\n";
  print CONFOUT   "-----------------------\n";
  print CONFOUT "LSS ID,ID,Group,Addrgrp,Stgtype,Confgvols,Subsys,resgrp,\n";
  foreach my $id ( sort keys( %{$d_ref->{lslss}} ) ) {
    $r_ref = $d_ref->{lslss}->{$id};
    my $i;
    if ( $id =~ /^([0-9a-fA-F]{2})$/ ) {
      $i = $1;
      printf CONFOUT (
        "0x%02s,%s,%s,%s,%s,%s,%s,%s,\n",
        $i, $r_ref->{ID}, $r_ref->{Group}, $r_ref->{Addrgrp}, $r_ref->{Stgtype}, $r_ref->{Confgvols}, $r_ref->{Subsys}, $r_ref->{resgrp}
      );
    }
  }
  print CONFOUT "\nLCU Level Configuration\n";
  print CONFOUT   "-----------------------\n";
  print CONFOUT "LSS ID,ID,Group,Addrgrp,Confgvols,Subsys,Conbasetype,resgrp,\n";
  foreach my $id ( sort keys( %{$d_ref->{lslcu}} ) ) {
    $r_ref = $d_ref->{lslcu}->{$id};
    my $i;
    if ( $id =~ /^([0-9a-fA-F]{2})$/ ) {
      $i = $1;
      printf CONFOUT (
        "0x%02s,%s,%s,%s,%s,%s,%s,%s,\n",
        $i, $r_ref->{ID}, $r_ref->{Group}, $r_ref->{Addrgrp}, $r_ref->{Confgvols}, $r_ref->{Subsys}, $r_ref->{Conbasetype}, $r_ref->{resgrp}
      );
    }
  }
  print CONFOUT "\nVolume Level Configuration\n";
  print CONFOUT "--------------------------\n";
  print CONFOUT "Volume ID,Volume SN,Volume Nickname,LSS Number,Volume Number,Volume Size,Volume Type,Host Maps,Pool ID,Accstate,Datastate,Allocation Method,Volume UID,Total Logical Capacity MiB,Used Logical Capacity MiB,Used Physical Capacity MiB,Compression Type,\n";
  # FB Volumes
  foreach my $id ( sort keys( %{$d_ref->{lsfbvol}} ) ) {
    $r_ref = $d_ref->{lsfbvol}->{$id};
    my $i;
    my $lss;
    my $num;
    if ( $id =~ /^([0-9a-fA-F]\w{3})$/ ) {
      $i = $1;
      if ( $id =~ /^(\w{2})(\w{2})$/ ) { $lss = $1; $num = $2; }
      my $volgrp;
        # Add Volume capacity to Pool virtual capacity
      if ( $r_ref->{extpool} =~ /^.*\/(P\d+)$/ ) {
        my $pool = $1;
          $pool_virt_cap->{$pool} += $r_ref->{cap_2_30B};
      }
      if ( not defined $r_ref->{'GUID'} ) {
        $r_ref->{'GUID'} = "";
      }
    if ( defined $r_ref->{volgrp} ) {
        $volgrp = $r_ref->{volgrp};
        $volgrp =~ s/,/:/g;
      }
      else {
        $volgrp = "";
      }
      my ( $totalLogicalCap_MiB, $usedLogicalCap_MiB, $usedPhysicalCap_MiB, $compressionType );
      if ( $release >= 1000 ) {
        $totalLogicalCap_MiB = sprintf( "%.3f", $r_ref->{'totalLogicalCap_MiB'} );
        $usedLogicalCap_MiB  = sprintf( "%.3f", $r_ref->{'usedLogicalCap_MiB'} );
        $usedPhysicalCap_MiB = sprintf( "%.3f", $r_ref->{'usedPhysicalCap_MiB'} );
        $compressionType     = $r_ref->{'compressionType'};
      }
      else {
        $totalLogicalCap_MiB = sprintf( "%.3f", $r_ref->{cap_blocks} / 2048 );      # 512 / POWER(2,20) = 512 / 1048576 = 1 / 2048
        $usedPhysicalCap_MiB = $usedLogicalCap_MiB = "";
        $compressionType = "no";
      }
        printf CONFOUT (
        "0x%04s,%s,%s,0x%s,0x%s,%f,%s,%s,%s,%s,%s,%s,%s,",
        $i, $r_ref->{ID}, $r_ref->{Name}, $lss, $num, $r_ref->{cap_2_30B}, $r_ref->{datatype}, $volgrp, $r_ref->{extpool}, $r_ref->{accstate}, $r_ref->{datastate}, $r_ref->{sam}, $r_ref->{'GUID'}
        );
      # Total Logical Capacity MiB,Used Logical Capacity MiB,Used Physical Capacity MiB,Compression Type
      printf CONFOUT (
        "%s,%s,%s,%s,\n",
        $totalLogicalCap_MiB, $usedLogicalCap_MiB, $usedPhysicalCap_MiB, $compressionType
      );
    }
  }
  # CKD Volumes
  foreach my $id ( sort keys( %{$d_ref->{lsckdvol}} ) ) {
    $r_ref = $d_ref->{lsckdvol}->{$id};
    my $i;
    my $lss;
    my $num;
    if ( $id =~ /^([0-9a-fA-F]{4})$/ ) {
      $i = $1;
      if ( $id =~ /^(\w{2})(\w{2})$/ ) { $lss = $1; $num = $2; }
      my $volgrp;
        # Add Volume capacity to Pool virtual capacity
      if ( $r_ref->{extpool} =~ /^.*\/(P\d+)$/ ) {
        my $pool = $1;
          $pool_virt_cap->{$pool} += $r_ref->{cap_2_30B};
      }
      if ( not defined $r_ref->{'GUID'} ) {
        $r_ref->{'GUID'} = "";
      }
    if ( defined $r_ref->{volgrp} ) {
        $volgrp = $r_ref->{volgrp};
        $volgrp =~ s/,/:/g;
      }
      else {
        $volgrp = "";
      }
      my ( $totalLogicalCap_MiB, $usedLogicalCap_MiB, $usedPhysicalCap_MiB, $compressionType );
      if ( $release >= 1000 ) {
        $totalLogicalCap_MiB = sprintf( "%.3f", $r_ref->{'totalLogicalCap_cyl'} );
        $usedLogicalCap_MiB  = sprintf( "%.3f", $r_ref->{'usedLogicalCap_cyl'} );
        $usedPhysicalCap_MiB = sprintf( "%.3f", $r_ref->{'usedPhysicalCap_cyl'} );
        $compressionType = $r_ref->{'compressionType'};
      }
      else {
        my $cyl = 849960;                          # 1 cylinder =	849960 B
        $totalLogicalCap_MiB = sprintf( "%.3f", $r_ref->{cap_cyl} * $cyl / 1048576 );
        $usedPhysicalCap_MiB = $usedLogicalCap_MiB = "";
        $compressionType = "no";
      }
        printf CONFOUT (
        "0x%04s,%s,%s,0x%s,0x%s,%f,%s,%s,%s,%s,%s,%s,%s,",
        $i, $r_ref->{ID}, $r_ref->{Name}, $lss, $num, $r_ref->{cap_2_30B}, $r_ref->{datatype}, $volgrp, $r_ref->{extpool}, $r_ref->{accstate}, $r_ref->{datastate}, $r_ref->{sam}, $r_ref->{'GUID'}
        );
      # Total Logical Capacity MiB,Used Logical Capacity MiB,Used Physical Capacity MiB,Compression Type
      printf CONFOUT (
        "%s,%s,%s,%s,\n",
        $totalLogicalCap_MiB, $usedLogicalCap_MiB, $usedPhysicalCap_MiB, $compressionType
      );
    }
  }

  print CONFOUT "\nPool Level Configuration\n";
  print CONFOUT "------------------------\n";

  print CONFOUT "Pool Name,Pool ID,stgtype,rankgrp,status,extsize,exts,usedexts,availstor_2_30B,available,reserved,numvols,numranks,encryptgrp,numtiers,etmanaged,extsize_mib,capacity_tib,used_capacity_tib,available_capacity_tib,virtual_capacity_tib,Total Logical Capacity TiB,Total Physical Capacity TiB,Used Logical Capacity TiB,Used Physical Capacity TiB,Provisioned Capacity TiB,Compression Ratio,\n";
  foreach my $id ( sort keys( %{$d_ref->{lsextpool}} ) ) {
    $r_ref = $d_ref->{lsextpool}->{$id};
    my $i;
    my $s;
    if ( $id =~ /^P(\d+)$/ ) {
      $i = $1;
      my $capacity;
      my $usedcap;
      my $availcap;
      my $extsize = $r_ref->{extsize};
      if ( $extsize =~ m/1GiB/ ) {
        $extsize =~ s/GiB//g;
        $extsize = $extsize * 1024;    # Convert to MiB
      }
      elsif ( $extsize =~ m/16MiB/ ) {
        $extsize =~ s/MiB//g;
      }
      elsif ( $extsize =~ m/cyl/ ) {
        $extsize =~ s/cyl//g;
        $extsize = $extsize * 849960 / 1048576;    # 1 cylinder =	849960 B + Convert to MiB
      }
      else {
        &warning( "Unknown extent size " . $r_ref->{extsize} . " on pool " . $r_ref->{Name} . " poll type " . $r_ref->{stgtype} );
        $extsize = 1024;
      }

      # Extsize in MiB - calculate capacity and convert to TiB
      $capacity = round( $r_ref->{exts} * $extsize / 1048576,      3 );
      $usedcap  = round( $r_ref->{usedexts} * $extsize / 1048576,  3 );
      $availcap = round( $r_ref->{available} * $extsize / 1048576, 3 );
      # Pool virtual capacity - convert to TiB
      my $virtcap = round( $pool_virt_cap->{$id} / 1024, 3);

      # Logical and Physical Capacity - calculate capacity and convert to TiB
    my ( $totalLogicalCap_TiB, $totalPhysicalCap_TiB, $usedLogicalCap_TiB, $usedPhysicalCap_TiB, $provisionedCap_TiB, $compressionRatio, $compressionType );
      if ( $release >= 1000 && $r_ref->{stgtype} eq "ckd" ) {
        $totalLogicalCap_TiB  = round( $r_ref->{'totalLogicalCap_MiB_cyl'}  * $extsize / 1048576,  3 );
        $totalPhysicalCap_TiB = round( $r_ref->{'totalPhysicalCap_MiB_cyl'} * $extsize / 1048576,  3 );
        $usedLogicalCap_TiB   = round( $r_ref->{'usedLogicalCap_MiB_cyl'}   * $extsize / 1048576,  3 );
        $usedPhysicalCap_TiB  = round( $r_ref->{'usedPhysicalCap_MiB_cyl'}  * $extsize / 1048576,  3 );
        $provisionedCap_TiB   = round( $r_ref->{'provisionedCap_MiB_cyl'}   * $extsize / 1048576,  3 );
        $compressionRatio     = round( $r_ref->{'compressionRatio'}                              , 3 );
        $compressionType      = $r_ref->{'compressionType'};
      }
      elsif ( $release >= 1000 && $r_ref->{stgtype} eq "fb" ) {
        $totalLogicalCap_TiB  = round( $r_ref->{'totalLogicalCap_MiB_cyl'}  / 1048576,  3 );
        $totalPhysicalCap_TiB = round( $r_ref->{'totalPhysicalCap_MiB_cyl'} / 1048576,  3 );
        $usedLogicalCap_TiB   = round( $r_ref->{'usedLogicalCap_MiB_cyl'}   / 1048576,  3 );
        $usedPhysicalCap_TiB  = round( $r_ref->{'usedPhysicalCap_MiB_cyl'}  / 1048576,  3 );
        $provisionedCap_TiB   = round( $r_ref->{'provisionedCap_MiB_cyl'}   / 1048576,  3 );
        $compressionRatio     = round( $r_ref->{'compressionRatio'}                  ,  3 );
        $compressionType      = $r_ref->{'compressionType'};
      }
      else {
        $totalPhysicalCap_TiB = $totalLogicalCap_TiB = $capacity;
        $usedPhysicalCap_TiB  = $usedLogicalCap_TiB  = $usedcap;
        $provisionedCap_TiB   = $virtcap;
        $compressionRatio = 1;
        $compressionType = "no";
      }


      #Pool Name,Pool ID,stgtype,rankgrp,status,extsize,capacity,used,
      printf CONFOUT (
        "%s,%s,%s,%s,%s,%s,%s,%s,",
        $r_ref->{Name}, $id, $r_ref->{stgtype}, $r_ref->{rankgrp}, $r_ref->{status}, $r_ref->{extsize}, $r_ref->{exts}, $r_ref->{usedexts}
      );

      #availstor_2_30B,available,reserved,numvols,numranks,encryptgrp,numtiers,etmanaged
      printf CONFOUT (
        "%s,%s,%s,%s,%s,%s,%s,%s,",
        $r_ref->{availstor_2_30B}, $r_ref->{available}, $r_ref->{reserved}, $r_ref->{numvols}, $r_ref->{numranks}, $r_ref->{encryptgrp}, $r_ref->{numtiers}, $r_ref->{etmanaged}
      );

      #extsize_mib,capacity_tib,used_capacity_tib,available_capacity_tib,virtual_capacity_tib,
      printf CONFOUT (
        "%s,%s,%s,%s,%s,",
        $extsize, $capacity, $usedcap, $availcap, $virtcap
      );

      #Total Logical Capacity MiB,Total Physical Capacity MiB,Used Logical Capacity MiB,Used Physical Capacity MiB,Provisioned Capacity TiB,Compression Ratio,
      printf CONFOUT (
        "%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,\n",
        $totalLogicalCap_TiB, $totalPhysicalCap_TiB, $usedLogicalCap_TiB, $usedPhysicalCap_TiB, $provisionedCap_TiB, $compressionRatio
      );

    }
  }

  print CONFOUT "\nHost Level Configuration\n";
  print CONFOUT "--------------------------\n";
  print CONFOUT "host_id,id,name,port_count,Type,volume_count,WWPN,Volume IDs,Volume Names,\n";
  foreach my $id ( sort keys( %{$d_ref->{lsvolgrp}} ) ) {
    $r_ref = $d_ref->{lsvolgrp}->{$id};
    #
    my $i;
    my $lss;
    my $num;
    if ( $id =~ /^V(\d+)$/ ) {
      $i = $1;
      my $wwpn  = &listhostwwpn( $d_ref, $r_ref->{'ID'} );
      my @a     = split( / /, $wwpn );
      my $pcnt  = scalar(@a);
      my $volid = &listvolumeid( $d_ref, $r_ref->{'ID'} );
      @a = split( / /, $volid );
      $r_ref->{'volid'} = \@a;
      my $vcnt    = scalar(@a);
      my $volname = &listvolumename( $d_ref, $r_ref->{'ID'} );
      printf CONFOUT (
        "0x%04s,%s,%s,%d,%s,%d,%s,%s,%s,\n",
        $i, $r_ref->{ID}, $r_ref->{Name}, $pcnt, $r_ref->{Type}, $vcnt, $wwpn, $volid, $volname
      );
    }
  }
  print CONFOUT "\nFlashCopy Level Configuration\n";
  print CONFOUT "------------------------\n";
  print CONFOUT "Src,Tgt,SrcLSS,SequenceNum,Timeout,ActiveCopy,Recording,Persistent,Revertible,SourceWriteEnabled,TargetWriteEnabled,BackgroundCopy,OutOfSyncTracks,DateCreated,DateSynced,State,isTgtSE,Pmir,\n";
  foreach my $id ( sort keys( %{$d_ref->{lsflash}} ) ) {
    $r_ref = $d_ref->{lsflash}->{$id};
    my $i;
    my $s;
    if ( $id =~ /^FC:[0-9a-fA-F]\w{3}:[0-9a-fA-F]\w{3}$/ ) {

      #Src,Tgt,SrcLSS,SequenceNum,Timeout,ActiveCopy,Recording,Persistent,Revertible,
      printf CONFOUT (
        "%s,%s,%s,%s,%s,%s,%s,%s,%s,",
        $r_ref->{Src}, $r_ref->{Tgt}, $r_ref->{SrcLSS}, $r_ref->{SequenceNum}, $r_ref->{Timeout}, $r_ref->{ActiveCopy}, $r_ref->{Recording}, $r_ref->{Persistent}, $r_ref->{Revertible},
      );

      #SourceWriteEnabled,TargetWriteEnabled,BackgroundCopy,OutOfSyncTracks,DateCreated,DateSynced,State,isTgtSE,Pmir
      printf CONFOUT (
        "%s,%s,%s,%s,%s,%s,%s,%s,%s,\n",
        $r_ref->{SourceWriteEnabled}, $r_ref->{TargetWriteEnabled}, $r_ref->{BackgroundCopy}, $r_ref->{OutOfSyncTracks}, $r_ref->{DateCreated}, $r_ref->{DateSynced}, $r_ref->{State}, $r_ref->{isTgtSE}, $r_ref->{Pmir}
      );
    }
  }
  print CONFOUT "\nRC Path Level Configuration\n";
  print CONFOUT "------------------------\n";
  print CONFOUT "Src,Tgt,State,SS,Port,Attached_Port,Tgt_WWNN,Failed_Reason,PPRC_CG,\n";
  foreach my $id ( sort keys( %{$d_ref->{lspprcpath}} ) ) {
    $r_ref = $d_ref->{lspprcpath}->{$id};
    my $i;
    my $s;
    if ( $id =~ /^RP:IBM.\d{4}-\w{7}\/[0-9A-Fa-f]{2}:IBM.\d{4}-\w{7}\/[0-9A-Fa-f]{2}$/ ) {

      #Src,Tgt,State,SS,Port,Attached_Port,Tgt_WWNN,Failed_Reason,PPRC_CG,
      printf CONFOUT (
        "%s,%s,%s,%s,%s,%s,%s,%s,%s,\n",
        $r_ref->{Src}, $r_ref->{Tgt}, $r_ref->{State}, $r_ref->{SS}, $r_ref->{Port}, $r_ref->{Attached_Port}, $r_ref->{Tgt_WWNN}, $r_ref->{Failed_Reason}, $r_ref->{PPRC_CG}
      );
    }
  }
  print CONFOUT "\nRC Pair Level Configuration\n";
  print CONFOUT "------------------------\n";
  print CONFOUT "Src,Tgt,State,Reason,Type,Out_Of_Sync_Tracks,Tgt_Read,Src_Cascade,Tgt_Cascade,Date_Suspended,SourceLSS,Timeout,Critical_Mode,First_Pass_Status,Incremental_Resync,Tgt_Write,GMIR_CG,PPRC_CG,isTgtSE,DisableAutoResync,\n";
  foreach my $id ( sort keys( %{$d_ref->{lspprc}} ) ) {
    $r_ref = $d_ref->{lspprc}->{$id};
    my $i;
    my $s;
    if ( $id =~ /^RC:IBM.\d{4}-\w{7}\/[0-9A-Fa-f]{4}:IBM.\d{4}-\w{7}\/[0-9A-Fa-f]{4}$/ ) {

      #Src,Tgt,State,Reason,Type,Out_Of_Sync_Tracks,Tgt_Read,Src_Cascade,Tgt_Cascade,Date_Suspended,
      printf CONFOUT (
        "%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,",
        $r_ref->{Src}, $r_ref->{Tgt}, $r_ref->{State}, $r_ref->{Reason}, $r_ref->{Type}, $r_ref->{Out_Of_Sync_Tracks}, $r_ref->{Tgt_Read}, $r_ref->{Src_Cascade}, $r_ref->{Tgt_Cascade}, $r_ref->{Date_Suspended}
      );

      #SourceLSS,Timeout,Critical_Mode,First_Pass_Status,Incremental_Resync,Tgt_Write,GMIR_CG,PPRC_CG,isTgtSE,DisableAutoResync,
      printf CONFOUT (
        "%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,\n",
        $r_ref->{SourceLSS}, $r_ref->{Timeout}, $r_ref->{Critical_Mode}, $r_ref->{First_Pass_Status}, $r_ref->{Incremental_Resync}, $r_ref->{Tgt_Write}, $r_ref->{GMIR_CG}, $r_ref->{PPRC_CG}, $r_ref->{isTgtSE}, $r_ref->{DisableAutoResync}
      );
    }
  }

  print CONFOUT "\n======================================================================\n";

  #print STDERR (Dumper($d_ref->{S16}));
  #print STDERR (Dumper($d_ref->{A0}));
  #print STDERR (Dumper($d_ref->{R0}));
  #print STDERR (Dumper($d_ref->{P0}));
  #print STDERR (Dumper($d_ref->{4000}));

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

sub listhostwwpn {
  my ( $d_ref, $hstid ) = @_;
  my @elem = sort keys( %{$d_ref} );
  my @a;
  foreach my $id (@elem) {
    my $r_ref = $d_ref->{$id};
    #
    my $i;
    my $lss;
    my $num;
    if ( $id =~ /^H([0-9a-fA-F]{4})$/ ) {
      if ( $hstid eq $r_ref->{'volgrpID'} ) {
        push( @a, $r_ref->{'WWPN'} );
      }
    }
  }
  if ( scalar(@a) == 0 ) {
    return "";
  }
  else {
    return ( join( " ", @a ) );
  }
}

sub listvolumeid {
  my ( $d_ref, $hstid ) = @_;
  my @elem = sort keys( %{$d_ref} );
  my @a;
  foreach my $id (@elem) {
    my $r_ref = $d_ref->{$id};
    #
    if ( defined $r_ref->{'volgrp'} && $id =~ /^[0-9a-fA-F]{4}$/ ) {    # FB Volume
      my @z = split( /,/, $r_ref->{'volgrp'} );                         # Volume in multiple VG
      foreach my $vid (@z) {
        if ( $hstid eq $vid ) {
          push( @a, sprintf( "0x%04s", $id ) );
        }
      }
    }
  }
  if ( scalar(@a) == 0 ) {
    return "";
  }
  else {
    return ( join( " ", @a ) );
  }
}

sub listvolumename {
  my ( $d_ref, $hstid ) = @_;
  my @elem = sort keys( %{$d_ref} );
  my @a;
  foreach my $id (@elem) {
    my $r_ref = $d_ref->{$id};
    #
    #
    if ( defined $r_ref->{'volgrp'} && $id =~ /^[0-9a-fA-F]{4}$/ ) {    # FB Volume
      my @z = split( /,/, $r_ref->{'volgrp'} );                         # Volume in multiple VG
      foreach my $vgid (@z) {
        if ( $hstid eq $vgid ) {
          push( @a, $r_ref->{'Name'} );
        }
      }
    }
  }
  if ( scalar(@a) == 0 ) {
    return "";
  }
  else {
    return ( join( " ", @a ) );
  }
}

#----------------------------------------------------------------------------------------------------------------------


sub perfscript_common {
  my $script = shift;
  my $r_ref;
  my $dev   = $config->{_CFG_}->{ID};

  my $script_fh;
  open( $script_fh, ">", $script ) || die "Couldn't open file $script.";

    # IO Port
  print $script_fh "setenv -timeout " . $ds8_clitimeout . "\n";
    foreach my $id ( keys( %{$config->{lsioport}} ) ) {
      $r_ref = $config->{lsioport}->{$id};
      if ( $id =~ /^(I\d{4})$/ ) {
        if ( $r_ref->{'State'} eq "Online" || $r_ref->{'State'} eq "Communication established" ) {
        print $script_fh "showioport -dev ", $dev, " -metrics ", $1, "\n", "echo ___end___\n";
        }
      }
    }
    # Rank
    foreach my $id ( keys( %{$config->{lsrank}} ) ) {
      $r_ref = $config->{lsrank}->{$id};
      if ( $id =~ /^(R\d+)$/ && $r_ref->{'State'} eq "Normal" ) {
      print $script_fh "showrank -dev ", $dev, " -metrics ", $1, "\n", "echo ___end___\n";
      }
    }

  close($script_fh);
  return 0;
}


sub perfscript_volume {
  my $script = shift;
  my $lss = shift;
  my $r_ref;
  my $dev   = $config->{_CFG_}->{ID};

  my $script_fh;
  open( $script_fh, ">>", $script ) || die "Couldn't open file $script.";

  # Volume
  print $script_fh "setenv -timeout " . $ds8_clitimeout . "\n";
  # Volume exclude
  my @volexclude;
  my $id;
  if ($ds8_volume_exclude) {
    my @e = split( /\s/, $ds8_volume_exclude );
    foreach my $ent (@e) {
      my @e = $ent =~ m/^IBM.2107-\w{7}\/(V\d+)$/;
      if ( defined $config->{ $e[0] }->{volid} && $ent eq $config->{ $e[0] }->{ID} ) {
        push( @volexclude, @{ $config->{ $e[0] }->{volid} } );
      }
    }
  }
  foreach $id ( keys( %{$config->{lsfbvol}} ) ) {
    $r_ref = $config->{lsfbvol}->{$id};
    #if ( $id =~ /^([0-9A-Fa-f]{4})$/ && $r_ref->{'accstate'} eq "Online" ) {
    if ( $id =~ /^${lss}[0-9A-Fa-f]{2}$/ && $r_ref->{'accstate'} eq "Online" ) {
      if ( grep( /$id/, @volexclude ) ) { next; }
      print $script_fh "showfbvol -dev ", $dev, " -metrics ", $id, "\n", "echo ___end___\n";
    }
  }
  foreach $id ( keys( %{$config->{lsckdvol}} ) ) {
    $r_ref = $config->{lsckdvol}->{$id};
    #if ( $id =~ /^([0-9A-Fa-f]{4})$/ && $r_ref->{'accstate'} eq "Online" ) {
    if ( $id =~ /^${lss}[0-9A-Fa-f]{2}$/ && $r_ref->{'accstate'} eq "Online" ) {
      if ( grep( /$id/, @volexclude ) ) { next; }
      print $script_fh "showckdvol -dev ", $dev, " -metrics ", $id, "\n", "echo ___end___\n";
    }
  }

  close($script_fh);
  return 0;
}


#----------------------------------------------------------------------------------------------------------------------

sub ds8perf_common {
  my $script = shift;
  my $tmpfile = shift;
  my $outfile = shift;
  my $clioutfile = shift;

  my $ppid = getppid();
  
  my $line;
  my $id;
  my $record_ref;
  my %data;
  my $data_ref = \%data;
  my $timeout  = $ENV{SAMPLE_RATE};

  if ( $timeout eq '' ) {
    $timeout = 1500;
  }
  else {
    $timeout = $timeout * 5;
  }

  my $timeout_ext = $ENV{DS8K_TIMEOUT};
  if ( defined($timeout_ext) && !$timeout_ext eq '' ) {
    if ( isdigit($timeout_ext) ) {
      $timeout = $timeout_ext;
    }
  }

  if ( $ds8_debug_cliout ) {
    if ( -e "${clioutfile}" ) {
      unlink( "${clioutfile}" );
    }
    open( CLIOUT, ">${clioutfile}" ) or warning("Opening file ${clioutfile} failed.");
    message( sprintf( "[%s,%s] Child process: %s", $ppid, $$, "Creating debug cli output file ${clioutfile}" ) );
  }

  # set alarm on first SSH command to make sure it does not hang
  eval {
    my $act_time = localtime();
    local $SIG{ALRM} = sub { die "$act_time: died in SIG ALRM"; };
    alarm($timeout);

    # Launching DSCLI script - performace
    my $dscli_cmd;
    if ($ds8_hmc2) {
      $dscli_cmd = ${ds8_clidir} . "/dscli -hmc1 " . $ds8_hmc1 . " -hmc2 " . $ds8_hmc2 . " -user " . $ds8_user . " -script " . $script;
    }
    else {
      $dscli_cmd = ${ds8_clidir} . "/dscli -hmc1 " . $ds8_hmc1 . " -user " . $ds8_user . " -script " . $script;
    }
    message( sprintf( "[%s,%s] Child process: %s", $ppid, $$, "DSCLI script " . $script . " - Start" ) );
    debug_message( sprintf( "[%s,%s] Child process: %s", $ppid, $$, " +" . $dscli_cmd ) );
    open( DSCLI, "$dscli_cmd 2>&1 |" ) || die "DSCLI command failed. Exiting.";

    $data_ref->{TIME} = \%time_record;

    while ( $line = <DSCLI> ) {
      chomp($line);
      printf CLIOUT ( "%s\n", $line ) if ( $ds8_debug_cliout );
      if ( $line =~ /^CMMCI\d{4}[WE]\s+.*|^CMU[A-Z]\d{5}[WE]\s+.*/ ) {
        error("$line");
        error("Proces storage performance data. Exiting.");
        exit(1);
      }
      elsif ( $line =~ /^ID\s+(.*)$/ ) {
        $id = $1;

        my %record;
        $record_ref = \%record;
        $record_ref->{'ID'} = $id;

        # First entry in record.
        # Resolve type of record (RANK | IOPORT | VOLUME).
        # Create new data structure for record
      }
      elsif ( $line =~ /^___end___$/ ) {

        # Last entry
        my $id = $record_ref->{'ID'};
        $data_ref->{$id} = $record_ref;
      }
      elsif ( $line =~ /^(\w+)\s+\(PPRC\)\s+(\d+)$/ ) {
        $record_ref->{ 'pprc_' . $1 } = $2;
      }
      elsif ( $line =~ /^(\w+)\s+\(SCSI\)\s+(\d+)$/ ) {
        $record_ref->{ 'scsi_' . $1 } = $2;
      }
      elsif ( $line =~ /^(\w+)\s+\(FICON\/ESCON\)\s+(\d+)$/ ) {
        $record_ref->{ 'ficon_' . $1 } = $2;
      }
      elsif ( $line =~ /^(\w+)\s+\(FC\)\s+(\d+)$/ ) {
        $record_ref->{ 'fc_' . $1 } = $2;
      }
      elsif ( $line =~ /^(\w+)\s*\(RDP\)\s+(.*)$/ ) {
        $record_ref->{ 'rdp_' . $1 } = $2;
      }
      elsif ( $line =~ /^(CurrentSpeed)\s+\(FC\)\s+(\d+)\s+Gb\/s$/ ) {
        $record_ref->{ 'fc_' . $1 } = $2;
      }
      elsif ( $line =~ /^Date\s+(.*)$/ ) {
        $record_ref->{'Date'}  = $1;
        $record_ref->{'Epoch'} = str2time_ntz($1);
      }
      elsif ( $line =~ /^(\w+)\s+(\d+)$/ ) {
        $record_ref->{$1} = $2;
      }
    }
    close(DSCLI);
    message( sprintf( "[%s,%s] Child process: %s", $ppid, $$, "DSCLI script " . $script . " - Done" ) );

    # end of alarm
    alarm(0);
  };

  if ( $ds8_debug_cliout ) {
    close( CLIOUT );
  }

  if ($@) {
    if ( $@ =~ /died in SIG ALRM/ ) {
      my $act_time = localtime();
      error( sprintf( "[%s,%s] Child process: %s", $ppid, $$, "Command timed out after : $timeout seconds" ) );
      exit(0);
    }
  }

  if ( not -r $tmpfile ) {
    message( sprintf( "[%s,%s] Child process: %s", $ppid, $$, "No previous data. Store actual data and exit." ) );
    store \%data, $tmpfile;

    # First pass
    open( TMP, ">$tmp_conf_first" ) || die "Cannot create file $tmp_conf_first. Exiting.";
    print TMP ($local_time);
    close(TMP);
    return 0;
  }

  eval { $config = retrieve($tmp_conf_file); };
  if ($@) {
    message( sprintf( "[%s,%s] Child process: %s", $ppid, $$, $@ . __FILE__ . ":" . __LINE__ . " file:" . $tmp_conf_file ) );
    error( sprintf( "[%s,%s] Child process: %s", $ppid, $$, "Retrieve data from file " . $tmp_conf_file . " failed." ) );
    unlink( $tmp_conf_file );
    exit 1;
  }
  if ( !defined $config ) {
    error( sprintf( "[%s,%s] Child process: %s", $ppid, $$, "Retrieve data from file $tmp_conf_file failed." ) );
    exit 1;
  }
  my $prev_ref;
  eval { $prev_ref = retrieve($tmpfile); };
  if ($@) {
    message( sprintf( "[%s,%s] Child process: %s", $ppid, $$, $@ . __FILE__ . ":" . __LINE__ . " file:" . $tmp_perf_file ) );
    error( sprintf( "[%s,%s] Child process: %s", $ppid, $$, "Retrieve data from file " . $tmpfile . " failed." ) );
    unlink( $tmp_perf_file );
    exit 1;
  }
  if ( !defined $prev_ref ) {
    error( sprintf( "[%s,%s] Child process: %s", $ppid, $$, "Retrieve data from file $tmpfile failed." ) );
    exit 1;
  }

  message("Store actual data.");
  store( \%data, $tmpfile ) or error( sprintf( "[%s,%s] Child process: %s", $ppid, $$, "Store data to file $tmpfile failed." ) );

  # Perform the calculation of statistics for interval and writes the output to a file
  open( PERFOUT, ">$outfile" ) || die "Couldn't open file $outfile.";

  message( "Time: " . epoch2datestr( ( $data{TIME} )->{local_epoch} ) );

  message( sprintf( "[%s,%s] Child process: %s", $ppid, $$, "Calculation Common Performance Statistic Data - START" ) );

  #
    port_statistics( \%data, $prev_ref );
    rank_statistics( \%data, $prev_ref );
    volume_statistics_header( \%data, $prev_ref );
  close(PERFOUT);

  message( sprintf( "[%s,%s] Child process: %s", $ppid, $$, "Calculation Common Performance Statistic Data - DONE" ) );

  return 0;
}

sub ds8perf_volume {
  my $script = shift;
  my $tmpfile = shift;
  my $outfile = shift;
  my $clioutfile = shift;
  my $group = shift;

  my $ppid = getppid();
  
  my $line;
  my $id;
  my $record_ref;
  my %data;
  my $data_ref = \%data;
  my $timeout  = $ENV{SAMPLE_RATE};

  if ( $timeout eq '' ) {
    $timeout = 1500;
  }
  else {
    $timeout = $timeout * 5;
  }

  my $timeout_ext = $ENV{DS8K_TIMEOUT};
  if ( defined($timeout_ext) && !$timeout_ext eq '' ) {
    if ( isdigit($timeout_ext) ) {
      $timeout = $timeout_ext;
    }
  }

  if ( $ds8_debug_cliout ) {
    if ( -e "${clioutfile}" ) {
      unlink( "${clioutfile}" );
    }
    open( CLIOUT, ">${clioutfile}" ) or warning("Opening file ${clioutfile} failed.");
    &message( "Creating debug cli output file ${clioutfile}" );
  }

  # set alarm on first SSH command to make sure it does not hang
  eval {
    my $act_time = localtime();
    local $SIG{ALRM} = sub { die "$act_time: died in SIG ALRM"; };
    alarm($timeout);

    # Launching DSCLI script - performace
    my $dscli_cmd;
    if ($ds8_hmc2) {
      $dscli_cmd = ${ds8_clidir} . "/dscli -hmc1 " . $ds8_hmc1 . " -hmc2 " . $ds8_hmc2 . " -user " . $ds8_user . " -script " . $script;
    }
    else {
      $dscli_cmd = ${ds8_clidir} . "/dscli -hmc1 " . $ds8_hmc1 . " -user " . $ds8_user . " -script " . $script;
    }
    message( sprintf( "[%s,%s] Child process: %s", $ppid, $$, "DSCLI script " . $script . " - Start" ) );
    debug_message( sprintf( "[%s,%s] Child process: %s", $ppid, $$, " +" . $dscli_cmd ) );
    open( DSCLI, "$dscli_cmd 2>&1 |" ) || die "DSCLI command failed. Exiting.";

    $data_ref->{TIME} = \%time_record;
    message( sprintf( "[%s,%s] Child process: %s", $ppid, $$, "Reading Volume Performance Statistic Data - START - Time: " . epoch2datestr( ( $data{TIME} )->{local_epoch} ) ) );

    while ( $line = <DSCLI> ) {
      chomp($line);
      printf CLIOUT ( "%s\n", $line ) if ( $ds8_debug_cliout );
      if ( $line =~ /^CMMCI\d{4}[WE]\s+.*|^CMU[A-Z]\d{5}[WE]\s+.*/ ) {
        error("$line");
        error("Proces storage performance data.");
        next;
      }
      elsif ( $line =~ /^ID\s+(.*)$/ ) {
        $id = $1;

        my %record;
        $record_ref = \%record;
        $record_ref->{'ID'} = $id;

        # First entry in record.
        # Resolve type of record (RANK | IOPORT | VOLUME).
        # Create new data structure for record
      }
      elsif ( $line =~ /^___end___$/ ) {

        # Last entry
        my $id = $record_ref->{'ID'};
        $data_ref->{$id} = $record_ref;
      }
      elsif ( $line =~ /^Date\s+(.*)$/ ) {
        $record_ref->{'Date'}  = $1;
        $record_ref->{'Epoch'} = str2time_ntz($1);
      }
      elsif ( $line =~ /^(\w+)\s+(\d+)$/ ) {
        $record_ref->{$1} = $2;
      }
    }
    close(DSCLI);
    message( sprintf( "[%s,%s] Child process: %s", $ppid, $$, "DSCLI script " . $script . " - Done" ) );

    # end of alarm
    alarm(0);
  };

  if ( $ds8_debug_cliout ) {
    close( CLIOUT );
  }

  if ($@) {
    if ( $@ =~ /died in SIG ALRM/ ) {
      my $act_time = localtime();
      error( sprintf( "[%s,%s] Child process: %s", $ppid, $$, "Command timed out after : $timeout seconds" ) );
      exit(0);
    }
  }

  # Read configuration data
  eval { $config = retrieve($tmp_conf_file); };
  if ($@) {
    message( sprintf( "[%s,%s] Child process: %s", $ppid, $$, $@ . __FILE__ . ":" . __LINE__ . " file:" . $tmp_conf_file ) );
    error( sprintf( "[%s,%s] Child process: %s", $ppid, $$, "Retrieve data from file " . $tmp_conf_file . " failed." ) );
    unlink( $tmp_conf_file );
    exit 1;
  }
  if ( !defined $config ) {
    error( sprintf( "[%s,%s] Child process: %s", $ppid, $$, "Retrieve data from file $tmp_conf_file failed." ) );
    exit 1;
  }

  open( PERFOUT, ">>$outfile" ) || die "Couldn't open file $outfile.";

  my $volnum = 0;
  foreach $id ( keys( %data ) ) {
    $volnum += 1 if ( $id =~ /^[0-9a-fA-F]{4}$/ );
  } 

  message( sprintf( "[%s,%s] Child process: %s", $ppid, $$, "Calculation Volume Performance Statistic Data in LSS/LCU: " . join( ' ', @{$group} ) . " - #LSS/LCU: " . scalar( @{$group} ) . " #Volumes: " . $volnum ) );

  # Process by LSS/LSU
  foreach my $lss ( @{$group} ) {
    my $tmpfile = $tmp_perf_file . "." . $lss . ".tmp";
    my %lss_data;
    my @lss_volume_list;

    if ( not -r $tmpfile ) {
      message( sprintf( "[%s,%s] Child process: %s", $ppid, $$, "No previous data for LSS/LCU [$lss]. Store actual data and exit." ) );
      $lss_data{TIME} = $data{TIME};
      foreach $id ( keys( %data ) ) {
        if ( $id =~ /^(\w{2})\w{2}$/ ) {
          if ( $lss eq $1 ) {
            $lss_data{$id} = $data{$id};
            push( @lss_volume_list, $id );
          }
        }
      } 
      debug_message( sprintf( "[%s,%s] Child process: #Volumes: %d - Volume list: %s", $ppid, $$, scalar( @lss_volume_list ), join( ' ', @lss_volume_list ) ) );
      debug_message( sprintf( "[%s,%s] Child process: %s", $ppid, $$, "Store current data to file " . $tmpfile ) );
      store \%lss_data, $tmpfile or error( sprintf( "[%s,%s] Child process: %s", $ppid, $$, "Store data to file $tmpfile failed." ) );

      # First pass
      open( TMP, ">$tmp_conf_first" ) || die "Cannot create file $tmp_conf_first. Exiting.";
      print TMP ($local_time);
      close(TMP);
      next;
    }

    my $prev_ref;
    debug_message( sprintf( "[%s,%s] Child process: %s", $ppid, $$, "Retrieve previous data from file " . $tmpfile ) );
    eval { $prev_ref = retrieve($tmpfile); };
    if ($@) {
      message( sprintf( "[%s,%s] Child process: %s", $ppid, $$, $@ . __FILE__ . ":" . __LINE__ . " file:" . $tmpfile ) );
      error( sprintf( "[%s,%s] Child process: %s", $ppid, $$, "Retrieve data from file " . $tmpfile . " failed." ) );
      unlink( $tmpfile );
      next;
    }
    if ( !defined $prev_ref ) {
      error( sprintf( "[%s,%s] Child process: %s", $ppid, $$, "Retrieve data from file $tmpfile failed." ) );
      next;
    }

    debug_message( sprintf( "[%s,%s] Child process: Previous data - #Volumes: %d - Volume list: %s", $ppid, $$, scalar( keys( %{$prev_ref} ) ) - 1, join( ' ', keys( %{$prev_ref} ) ) ) );

    message( sprintf( "[%s,%s] Child process: %s", $ppid, $$, "Store actual data for LSS/LCU [$lss]") );
    $lss_data{TIME} = $data{TIME};
    foreach $id ( keys( %data ) ) {
      if ( $id =~ /^(\w{2})\w{2}$/ ) {
        if ( $lss eq $1 ) {
          $lss_data{$id} = $data{$id};
          push( @lss_volume_list, $id );
        }
      }
    } 
    store( \%lss_data, $tmpfile ) or error( sprintf( "[%s,%s] Child process: %s", $ppid, $$, "Store actual data to file $tmpfile failed." ) );

    debug_message( sprintf( "[%s,%s] Child process: Actual data - #Volumes: %d - Volume list: %s", $ppid, $$, scalar( @lss_volume_list ), join( ' ', @lss_volume_list ) ) );
    # Perform the calculation of statistics for interval and writes the output to a file
    message( sprintf( "[%s,%s] Child process: %s", $ppid, $$, "Calculation Volume Performance Statistic Data for LSS/LCU [" . $lss . "] - START - Time: " . epoch2datestr( ( $data{TIME} )->{local_epoch} ) ) );
    volume_statistics( \%lss_data, $prev_ref );
    message( sprintf( "[%s,%s] Child process: %s", $ppid, $$, "Calculation Volume Performance Statistic Data for LSS/LCU [" . $lss . "] - DONE" ) );
  }
  
  close(PERFOUT);

  message( sprintf( "[%s,%s] Child process: %s", $ppid, $$, "Calculation Volume Performance Statistic Data - DONE" ) );

  return 0;
}




# perf_out - Perform the calculation of statistics for interval and writes the output to a file
#
sub perf_out {

  # ID,byteread,bytewrit,Reads,Writes,timeread,timewrite,dataencrypted
  my ( $curr_ref, $prev_ref, $outfile ) = @_;
  my %data;
  my %date;
  my @id;
  my $c_ref;
  my $p_ref;
  my @elem = sort keys( %{$curr_ref} );

  open( PERFOUT, ">$outfile" ) || die "Couldn't open file $outfile.";

  message( "Time: " . epoch2datestr( ( $curr_ref->{TIME} )->{local_epoch} ) );

  # Port Level Statistics
  port_statistics( $curr_ref, $prev_ref );
  rank_statistics( $curr_ref, $prev_ref );
  volume_statistics( $curr_ref, $prev_ref );

  close(PERFOUT);

}

sub port_statistics {
  my ( $curr_ref, $prev_ref ) = @_;
  my $c_ref;
  my $p_ref;

  # Port Level Statistics
  #	Interval Start:   2012-04-25 11:01:00 GMT+01:00
  #   Interval End:     2012-04-25 11:06:00 GMT+01:00
  #   Interval Length:  300 seconds
  #---------------------
  #Port ID,Speed (Gbps),I/O Rate,Data Rate,Avg Xfer Size,Avg Resp Time,FB Read I/Os,FB Write I/Os,FB KBs Read,FB KBs Written,FB Accum Read Time,FB Accum Write Time,CKD Read I/Os,CKD Write I/Os,CKD KBs Read,CKD KBs Written,CKD Accum Read Time,CKD Accum Write Time,PPRC Receive I/Os,PPRC Send I/Os,PPRC KBs Received,PPRC KBs Sent,PPRC Accum Recv Time,PPRC Accum Send Time,Interval Length
  #0x30,4.0,14.489708805207625,1161.809116011045,80.1816745684695,0.504487917146145,26,4319,262.144,348127.232,0.0,2192.0,0,0,0.0,0.0,0,0,0,0,0.0,0.0,0,0,299.868
  #0x31,4.0,858.6378006322782,52915.203756319446,61.62692082430344,0.28839745531657074,216527,40951,1.398276096E7,1884815.36,57728.0,16528.0,0,0,0.0,0.0,0,0,0,0,0.0,0.0,0,0,299.868
  #
  my @elem = sort keys( %{$curr_ref} );
  $p_ref = $prev_ref->{TIME};
  $c_ref = $curr_ref->{TIME};

  #
  print PERFOUT "\nPort Level Statistics\n";
  print PERFOUT "\tInterval Start:   ", epoch2datestr( $p_ref->{local_epoch} ), "\n";
  print PERFOUT "\tInterval End:     ", epoch2datestr( $c_ref->{local_epoch} ), "\n";
  print PERFOUT "\tInterval Length:  ", $c_ref->{local_epoch} - $p_ref->{local_epoch}, " seconds\n";
  print PERFOUT "---------------------\n";
  print PERFOUT "Port ID,Speed (Gbps),I/O Rate,Data Rate,Avg Xfer Size,Avg Resp Time,FB Read I/Os,FB Write I/Os,FB KBs Read,FB KBs Written,FB Accum Read Time,FB Accum Write Time,CKD Read I/Os,CKD Write I/Os,CKD KBs Read,CKD KBs Written,CKD Accum Read Time,CKD Accum Write Time,PPRC Receive I/Os,PPRC Send I/Os,PPRC KBs Received,PPRC KBs Sent,PPRC Accum Recv Time,PPRC Accum Send Time,Interval Length,CRC Error,Receive Buffer Zero,Send Buffer Zero,SFP Tx Power,SFP Rx Power,\n";

  foreach my $id (@elem) {
    if ( $id =~ /^I(\d+)/ ) {
      my $ioprt = $1;

      #message ("DBG: Port: $id");
      if ( not ref( $curr_ref->{$id} ) ) {
        message( "Incomplete data detected for Port " . $id . ". Latest data missing." );
        return;
      }
      if ( not ref( $prev_ref->{$id} ) ) {
        message( "Incomplete data detected for Port " . $id . ". Previous data missing." );
        return;
      }
      if ( not defined( ( $curr_ref->{$id} )->{Epoch} ) ) {
        message( "Incomplete data detected for Port " . $id . ". Latest data missing or corrupted." );
        return;
      }
      if ( not defined( ( $prev_ref->{$id} )->{Epoch} ) ) {
        message( "Incomplete data detected for Port " . $id . ". Previous data missing or corrupted." );
        return;
      }
      my $speed = "4.0";
      if ( defined $curr_ref->{$id}->{fc_CurrentSpeed} ) {
        $speed = $curr_ref->{$id}->{fc_CurrentSpeed};
      }
      if ( not defined $curr_ref->{$id}->{fc_CRCErr} ) { $curr_ref->{$id}->{fc_CRCErr} = 0 }
      my $iorate = port_iorate( $curr_ref->{$id}, $prev_ref->{$id} );
      my $dtrate = port_dtrate( $curr_ref->{$id}, $prev_ref->{$id} );
      my $xfsize = port_xfsize( $curr_ref->{$id}, $prev_ref->{$id} );
      my $rstime = port_rstime( $curr_ref->{$id}, $prev_ref->{$id} );
      my ( $fcp_ioread,  $fcp_iowrite,  $fcp_dtread,  $fcp_dtwrite,  $fcp_tmread,  $fcp_tmwrite )  = port_fcp( $curr_ref->{$id}, $prev_ref->{$id} );
      my ( $ckd_ioread,  $ckd_iowrite,  $ckd_dtread,  $ckd_dtwrite,  $ckd_tmread,  $ckd_tmwrite )  = port_ckd( $curr_ref->{$id}, $prev_ref->{$id} );
      my ( $pprc_ioread, $pprc_iowrite, $pprc_dtread, $pprc_dtwrite, $pprc_tmread, $pprc_tmwrite ) = port_pprc( $curr_ref->{$id}, $prev_ref->{$id} );
      my $interval = ( $curr_ref->{$id} )->{Epoch} - ( $prev_ref->{$id} )->{Epoch};
      printf PERFOUT (
        "0x%04d,%.1f,%f,%f,%f,%f,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,", $ioprt, $speed,
        $iorate, $dtrate, $xfsize, $rstime,
        $fcp_ioread,  $fcp_iowrite,  $fcp_dtread,  $fcp_dtwrite,  $fcp_tmread,  $fcp_tmwrite,
        $ckd_ioread,  $ckd_iowrite,  $ckd_dtread,  $ckd_dtwrite,  $ckd_tmread,  $ckd_tmwrite,
        $pprc_ioread, $pprc_iowrite, $pprc_dtread, $pprc_dtwrite, $pprc_tmread, $pprc_tmwrite,
        $interval
      );
      my ( $fc_crcerr, $fc_rcvBufZero, $fcp_sndBufZero ) = port_fcstat( $curr_ref->{$id}, $prev_ref->{$id} );
      my ( $fc_sfptxpwr, $fc_sfprxpwr ) = port_sfppower( $curr_ref->{$id}, $prev_ref->{$id} );
      printf PERFOUT ( "%d,%d,%d,%s,%s,\n", $fc_crcerr, $fc_rcvBufZero, $fcp_sndBufZero, $fc_sfptxpwr, $fc_sfprxpwr );
    }
  }
}

# port_iorate
# Averge I/O rate (ops per second) - all operations
sub port_iorate {
  my ( $c, $p ) = @_;
  my $diff;
  my $io;
  my $int;
  $int  = $c->{Epoch} - $p->{Epoch};                 #print "Interval: $int\n";
  $diff = $c->{scsi_Reads} - $p->{scsi_Reads};
  $io   = $diff;
  $diff = $c->{ficon_Reads} - $p->{ficon_Reads};
  $io   = $io + $diff;
  $diff = $c->{pprc_Reads} - $p->{pprc_Reads};
  $io   = $io + $diff;
  $diff = $c->{scsi_Writes} - $p->{scsi_Writes};
  $io   = $io + $diff;
  $diff = $c->{ficon_Writes} - $p->{ficon_Writes};
  $io   = $io + $diff;
  $diff = $c->{pprc_Writes} - $p->{pprc_Writes};
  $io   = $io + $diff;
  return $io / $int if $int != 0;
  return 0;
}

# port_dtrate
# Averge data rate (KBs per second) - all operations
# DSCLI byteread - value is based on increments of 128kB - 128000 bytes
sub port_dtrate {
  my ( $c, $p ) = @_;
  my $diff;
  my $dt;
  my $int;
  $int  = $c->{Epoch} - $p->{Epoch};                     #print "Interval: $int\n";
  $diff = $c->{scsi_byteread} - $p->{scsi_byteread};
  $dt   = $diff;
  $diff = $c->{ficon_byteread} - $p->{ficon_byteread};
  $dt   = $dt + $diff;
  $diff = $c->{pprc_byteread} - $p->{pprc_byteread};
  $dt   = $dt + $diff;
  $diff = $c->{scsi_bytewrit} - $p->{scsi_bytewrit};
  $dt   = $dt + $diff;
  $diff = $c->{ficon_bytewrit} - $p->{ficon_bytewrit};
  $dt   = $dt + $diff;
  $diff = $c->{pprc_bytewrit} - $p->{pprc_bytewrit};
  $dt   = $dt + $diff;
  return $dt * 128 / $int if $int != 0;
  return 0;
}

# port_xtsize
# Averge transfer size per I/O (KBs) - all operations
sub port_xfsize {
  my ( $c, $p ) = @_;
  my $diff;
  my $io;
  my $dt;

  # pocet io operaci
  $diff = $c->{scsi_Reads} - $p->{scsi_Reads};
  $io   = $diff;
  $diff = $c->{ficon_Reads} - $p->{ficon_Reads};
  $io   = $io + $diff;
  $diff = $c->{pprc_Reads} - $p->{pprc_Reads};
  $io   = $io + $diff;
  $diff = $c->{scsi_Writes} - $p->{scsi_Writes};
  $io   = $io + $diff;
  $diff = $c->{ficon_Writes} - $p->{ficon_Writes};
  $io   = $io + $diff;
  $diff = $c->{pprc_Writes} - $p->{pprc_Writes};
  $io   = $io + $diff;

  # pocet bloku
  $diff = $c->{scsi_byteread} - $p->{scsi_byteread};
  $dt   = $diff;
  $diff = $c->{ficon_byteread} - $p->{ficon_byteread};
  $dt   = $dt + $diff;
  $diff = $c->{pprc_byteread} - $p->{pprc_byteread};
  $dt   = $dt + $diff;
  $diff = $c->{scsi_bytewrit} - $p->{scsi_bytewrit};
  $dt   = $dt + $diff;
  $diff = $c->{ficon_bytewrit} - $p->{ficon_bytewrit};
  $dt   = $dt + $diff;
  $diff = $c->{pprc_bytewrit} - $p->{pprc_bytewrit};
  $dt   = $dt + $diff;
  return $dt * 128 / $io if $io != 0;
  return 0;
}

# port_rstime
# Averge response time (miliseconds per I/O) - all operations
# DSCLI timeread - value is based on increments of 16 milliseconds
sub port_rstime {
  my ( $c, $p ) = @_;
  my $diff;
  my $time;
  my $io;

  # pocet io operaci
  $diff = $c->{scsi_Reads} - $p->{scsi_Reads};
  $io   = $diff;
  $diff = $c->{ficon_Reads} - $p->{ficon_Reads};
  $io   = $io + $diff;
  $diff = $c->{pprc_Reads} - $p->{pprc_Reads};
  $io   = $io + $diff;
  $diff = $c->{scsi_Writes} - $p->{scsi_Writes};
  $io   = $io + $diff;
  $diff = $c->{ficon_Writes} - $p->{ficon_Writes};
  $io   = $io + $diff;
  $diff = $c->{pprc_Writes} - $p->{pprc_Writes};
  $io   = $io + $diff;

  # pocet 16ms intervalu
  $diff = $c->{scsi_timeread} - $p->{scsi_timeread};
  $time = $diff;
  $diff = $c->{ficon_timeread} - $p->{ficon_timeread};
  $time = $time + $diff;
  $diff = $c->{pprc_timeread} - $p->{pprc_timeread};
  $time = $time + $diff;
  $diff = $c->{scsi_timewrite} - $p->{scsi_timewrite};
  $time = $time + $diff;
  $diff = $c->{ficon_timewrite} - $p->{ficon_timewrite};
  $time = $time + $diff;
  $diff = $c->{pprc_timewrite} - $p->{pprc_timewrite};
  $time = $time + $diff;
  return $time * 16 / $io if $io != 0;
  return 0;
}

# port_fcp
# FCP operations:
# Read I/Os, Write I/Os, KBs Read, KBs Written, Accum Read Time, Accum Write Time,
sub port_fcp {
  my ( $c, $p ) = @_;

  #my $ior; my $iow; my $dtr; my $dtw;
  my ( $ior, $iow, $dtr, $dtw, $tmr, $tmw );
  $ior = $c->{scsi_Reads} - $p->{scsi_Reads};
  $iow = $c->{scsi_Writes} - $p->{scsi_Writes};
  $dtr = $c->{scsi_byteread} - $p->{scsi_byteread};
  $dtw = $c->{scsi_bytewrit} - $p->{scsi_bytewrit};
  $tmr = $c->{scsi_timeread} - $p->{scsi_timeread};
  $tmw = $c->{scsi_timewrite} - $p->{scsi_timewrite};
  return ( $ior, $iow, $dtr * 128, $dtw * 128, $tmr * 16, $tmw * 16 );
}

# port_ckd
# CKD operations:
# Read I/Os, Write I/Os, KBs Read, KBs Written, Accum Read Time, Accum Write Time,
sub port_ckd {
  my ( $c, $p ) = @_;

  #my $ior; my $iow; my $dtr; my $dtw;
  my ( $ior, $iow, $dtr, $dtw, $tmr, $tmw );
  $ior = $c->{ficon_Reads} - $p->{ficon_Reads};
  $iow = $c->{ficon_Writes} - $p->{ficon_Writes};
  $dtr = $c->{ficon_byteread} - $p->{ficon_byteread};
  $dtw = $c->{ficon_bytewrit} - $p->{ficon_bytewrit};
  $tmr = $c->{ficon_timeread} - $p->{ficon_timeread};
  $tmw = $c->{ficon_timewrite} - $p->{ficon_timewrite};
  return ( $ior, $iow, $dtr * 128, $dtw * 128, $tmr * 16, $tmw * 16 );
}

# port_pprc
# FCP operations:
# Read I/Os, Write I/Os, KBs Read, KBs Written, Accum Read Time, Accum Write Time,
sub port_pprc {
  my ( $c, $p ) = @_;

  #my $ior; my $iow; my $dtr; my $dtw;
  my ( $ior, $iow, $dtr, $dtw, $tmr, $tmw );
  $ior = $c->{pprc_Reads} - $p->{pprc_Reads};
  $iow = $c->{pprc_Writes} - $p->{pprc_Writes};
  $dtr = $c->{pprc_byteread} - $p->{pprc_byteread};
  $dtw = $c->{pprc_bytewrit} - $p->{pprc_bytewrit};
  $tmr = $c->{pprc_timeread} - $p->{pprc_timeread};
  $tmw = $c->{pprc_timewrite} - $p->{pprc_timewrite};
  return ( $ior, $iow, $dtr * 128, $dtw * 128, $tmr * 16, $tmw * 16 );
}

# port_fcstat
# FC statistic:
# CRC Error / sec ,Receive Buffer Zero %,Send Buffer Zero %
sub port_fcstat {
  my ( $c, $p ) = @_;
  my ( $crc, $rbz, $sbz );
  my $int = $c->{Epoch} - $p->{Epoch};
  if ( $int == 0 ) {
    return ( 0, 0, 0 );
  }
  if ( defined $p->{fc_CRCErr} && defined $c->{fc_CRCErr} ) {
    $crc = ( $c->{fc_CRCErr} - $p->{fc_CRCErr} ) / $int;
  }
  else {
    $crc = 0;
  }
  if ( defined $p->{fc_RcvBufZero} && defined $c->{fc_RcvBufZero} ) {
    $rbz = ( $c->{fc_RcvBufZero} - $p->{fc_RcvBufZero} ) * 100 / $int;
    $sbz = ( $c->{fc_SndBufZero} - $p->{fc_SndBufZero} ) * 100 / $int;
  }
  else {
    $rbz = 0;
    $sbz = 0;
  }
  return ( $crc, $rbz, $sbz );
}

# port_sfppower
# SFP Tx Power, SFP Rx Power
sub port_sfppower {
  my ( $c, $p ) = @_;
  my $txpwr = "";
  my $rxpwr = "";
  if ( defined $c->{'rdp_TxPower'} && $c->{'rdp_TxPower'} =~ /^(-?[\d.]+)\s+dBm.*$/ ) {
    $txpwr = $1;
  }
  if ( defined $c->{'rdp_RxPower'} && $c->{'rdp_RxPower'} =~ /^(-?[\d.]+)\s+dBm.*$/ ) {
    $rxpwr = $1;
  }
  return ( $txpwr, $rxpwr );
}

sub rank_statistics {
  my ( $curr_ref, $prev_ref ) = @_;
  my $c_ref;
  my $p_ref;
  #
  # Rank Level Statistics
  #	Interval Start:   2012-06-01 05:16:00 CEST
  #	Interval End:     2012-06-01 05:26:00 CEST
  #	Interval Length:  600 seconds
  #---------------------
  #Rank ID,RAID Type,Num of Arrays,Read I/O Rate,Write I/O Rate,Read Data Rate,Write Data Rate,Avg Read Xfer Size,Avg Write Xfer Size,Avg Read Resp Time,Avg Write Resp Time,Read I/Os,Write I/Os,KBs Read,KBs Written,Accum Read Time,Accum Write Time,Interval Length
  #0x0,RAID-5,1,0.08000173337088971,7.561830506327637,1.7476645327315425,497.8659337618982,21.845333333333333,65.83934053339212,14.0,74.01190213797663,48,4537,1048.576,298713.088,672,335792,599.987
  #0x1,RAID-5,1,0.36667461128324447,1.788372081395097,15.073606594809554,86.29093630361993,41.108945454545456,48.25110904007456,7.709090909090909,17.714818266542405,220,1073,9043.968,51773.44,1696,19008,599.987
  #
  my @elem = sort keys( %{$curr_ref} );
  $p_ref = $prev_ref->{TIME};
  $c_ref = $curr_ref->{TIME};

  #
  print PERFOUT "\nRank Level Statistics\n";
  print PERFOUT "\tInterval Start:   ", epoch2datestr( $p_ref->{local_epoch} ), "\n";
  print PERFOUT "\tInterval End:     ", epoch2datestr( $c_ref->{local_epoch} ), "\n";
  print PERFOUT "\tInterval Length:  ", $c_ref->{local_epoch} - $p_ref->{local_epoch}, " seconds\n";
  print PERFOUT "---------------------\n";
  print PERFOUT "Rank ID,RAID Type,Num of Arrays,Read I/O Rate,Write I/O Rate,Read Data Rate,Write Data Rate,Avg Read Xfer Size,Avg Write Xfer Size,Avg Read Resp Time,Avg Write Resp Time,Read I/Os,Write I/Os,KBs Read,KBs Written,Accum Read Time,Accum Write Time,Interval Length\n";
  foreach my $id (@elem) {
    if ( $id =~ /^R(\d+)/ ) {
      my $idnum = $1;

      #message ("DBG: Rank $id");
      if ( not ref( $curr_ref->{$id} ) ) {
        message( "Incomplete data detected for Rank " . $id . ". Latest data missing." );
        return;
      }
      if ( not ref( $prev_ref->{$id} ) ) {
        message( "Incomplete data detected for Rank " . $id . ". Previous data missing." );
        return;
      }
      if ( not defined( ( $curr_ref->{$id} )->{Epoch} ) ) {
        message( "Incomplete data detected for Rank " . $id . ". Latest data missing or corrupted." );
        return;
      }
      if ( not defined( ( $prev_ref->{$id} )->{Epoch} ) ) {
        message( "Incomplete data detected for Rank " . $id . ". Previous data missing or corrupted." );
        return;
      }
      my ( $ioreadps, $iowriteps, $dtreadps, $dtwriteps, $xferread, $xferwrite, $rstmread, $rstmwrite ) =
        rank_aver( $curr_ref->{$id}, $prev_ref->{$id} );
      my ( $ioread, $iowrite, $dtread, $dtwrite, $tmread, $tmwrite ) = rank_oper( $curr_ref->{$id}, $prev_ref->{$id} );
      my $interval = ( $curr_ref->{$id} )->{Epoch} - ( $prev_ref->{$id} )->{Epoch};
      my $rtype    = ( $config->{lsrank}->{$id} )->{RAIDtype};
      if ( $idnum <= 99 ) {
        printf PERFOUT ( "0x%02d,", $idnum );
      }
      else {
        printf PERFOUT ( "0x%d,", $idnum );
      }
      printf PERFOUT (
        "RAID-%d,1,%f,%f,%f,%f,%f,%f,%f,%f,%d,%d,%d,%d,%d,%d,%d\n",
        $rtype,
        $ioreadps, $iowriteps, $dtreadps, $dtwriteps, $xferread, $xferwrite, $rstmread, $rstmwrite,
        $ioread,   $iowrite,   $dtread,   $dtwrite,   $tmread,   $tmwrite,
        $interval
      );
    }
  }
}

# rank_aver
#
sub rank_aver {
  my ( $c, $p ) = @_;
  my $diff;
  my $int;
  my ( $rio, $wio, $dtr, $dtw, $tmr, $tmw );
  $int = $c->{Epoch} - $p->{Epoch};
  $rio = $c->{Reads} - $p->{Reads};
  $wio = $c->{Writes} - $p->{Writes};
  $dtr = $c->{byteread} - $p->{byteread};
  $dtw = $c->{bytewrit} - $p->{bytewrit};
  $tmr = $c->{timeread} - $p->{timeread};
  $tmw = $c->{timewrite} - $p->{timewrite};

  if ( $int == 0 ) {
    return ( 0, 0, 0, 0, 0, 0, 0, 0 );
  }
  if ( $rio == 0 && $wio == 0 ) {
    return ( $rio / $int, $wio / $int, $dtr * 128 / $int, $dtw * 128 / $int, 0, 0, 0, 0 );
  }
  elsif ( $rio == 0 ) {
    return ( $rio / $int, $wio / $int, $dtr * 128 / $int, $dtw * 128 / $int, 0, $dtw * 128 / $wio, 0, $tmw * 16 / $wio );
  }
  elsif ( $wio == 0 ) {
    return ( $rio / $int, $wio / $int, $dtr * 128 / $int, $dtw * 128 / $int, $dtr * 128 / $rio, 0, $tmr * 16 / $rio, 0 );
  }
  else {
    return ( $rio / $int, $wio / $int, $dtr * 128 / $int, $dtw * 128 / $int, $dtr * 128 / $rio, $dtw * 128 / $wio, $tmr * 16 / $rio, $tmw * 16 / $wio );
  }
}

# rank_oper
# Operations:
# Read I/Os, Write I/Os, KBs Read, KBs Written, Accum Read Time, Accum Write Time,
sub rank_oper {
  my ( $c, $p ) = @_;
  my ( $ior, $iow, $dtr, $dtw, $tmr, $tmw );
  $ior = $c->{Reads} - $p->{Reads};
  $iow = $c->{Writes} - $p->{Writes};
  $dtr = $c->{byteread} - $p->{byteread};
  $dtw = $c->{bytewrit} - $p->{bytewrit};
  $tmr = $c->{timeread} - $p->{timeread};
  $tmw = $c->{timewrite} - $p->{timewrite};
  return ( $ior, $iow, $dtr * 128, $dtw * 128, $tmr * 16, $tmw * 16 );
}

sub volume_statistics_header {
  my ( $curr_ref, $prev_ref ) = @_;

  my $p_ref = $prev_ref->{TIME};
  my $c_ref = $curr_ref->{TIME};
  #
  print PERFOUT "\nVolume Level Statistics\n";
  print PERFOUT "\tInterval Start:   ", epoch2datestr( $p_ref->{local_epoch} ), "\n";
  print PERFOUT "\tInterval End:     ", epoch2datestr( $c_ref->{local_epoch} ), "\n";
  print PERFOUT "\tInterval Length:  ", $c_ref->{local_epoch} - $p_ref->{local_epoch}, " seconds\n";
  print PERFOUT "-----------------------\n";
  print PERFOUT "Volume ID,I/O Rate,Data Rate,Avg Xfer Size,Avg Resp Time,Delayed I/O Perc,Total Hit Perc,Read Hit Perc,Write Hit Perc,Non-seq Read I/Os,Non-seq Write I/Os,Seq Read I/Os,Seq Write I/Os,Non-seq Read Hits,Non-seq Write Hits,Seq Read Hits,Seq Write Hits,KBs Read,KBs Written,Accum Read Time,Accum Write Time,Non-seq Disk->Cache Ops,Seq Disk->Cache Ops,Cache->Disk Ops,NVS Allocs,Non-seq DFW I/Os,Seq DFW I/Os,NVS Delayed DFW I/Os,Cache Delayed I/Os,Rec Mode Read I/Os,Rec Mode Read Hits,CC/XRC Trks Read,CC/XRC Contam Writes,PPRC Trk Xfers,Quick Write Prom,CFW Read I/Os,CFW Write I/Os,CFW Read Hits,CFW Write Hits,Irreg Trk Acc,Irreg Trk Acc Hits,Backend Read Ops,Backend Write Ops,Backend KBs Read,Backend KBs Written,Backend Accum Read Time,Backend Accum Write Time,ICL Read I/Os,Cache Bypass Write I/Os,Backend Data Xfer Time,Interval Length,Pool ID\n";
}

sub volume_statistics {
  my ( $curr_ref, $prev_ref ) = @_;
  my $ppid = getppid();
  my @elem = sort keys( %{$curr_ref} );
  #
  foreach my $id (@elem) {
    if ( $id =~ /^([0-9a-fA-F]{4})/ ) {
      my $poolid;
      my $volid = $1;

      #message ("DBG: Volume $id");
      if ( not ref( $curr_ref->{$id} ) ) {
        message( sprintf( "[%s,%s] Child process: %s", $ppid, $$, "Incomplete data detected for Volume " . $id . ". Latest data missing." ) );
        return;
      }
      if ( not ref( $prev_ref->{$id} ) ) {
        message( sprintf( "[%s,%s] Child process: %s", $ppid, $$, "Incomplete data detected for Volume " . $id . ". Previous data missing." ) );
        return;
      }
      if ( not defined( ( $curr_ref->{$id} )->{Epoch} ) ) {
        message( sprintf( "[%s,%s] Child process: %s", $ppid, $$, "Incomplete data detected for Volume " . $id . ". Latest data missing or corrupted." ) );
        return;
      }
      if ( not defined( ( $prev_ref->{$id} )->{Epoch} ) ) {
        message( sprintf( "[%s,%s] Child process: %s", $ppid, $$, "Incomplete data detected for Volume " . $id . ". Previous data missing or corrupted." ) );
        return;
      }
      if ( ref( $config->{lsfbvol}->{$id} ) ) {
        $poolid = $config->{lsfbvol}->{$id}->{"extpool"};
      }
      elsif ( ref( $config->{lsckdvol}->{$id} ) ) {
        $poolid = $config->{lsckdvol}->{$id}->{"extpool"};
      }
      else {
        $poolid = "";
      }
      my $iorate = volume_iorate( $curr_ref->{$id}, $prev_ref->{$id} );
      my $dtrate = volume_dtrate( $curr_ref->{$id}, $prev_ref->{$id} );
      my $xfsize = volume_xfsize( $curr_ref->{$id}, $prev_ref->{$id} );
      my $rstime = volume_rstime( $curr_ref->{$id}, $prev_ref->{$id} );
      my ( $dlioperc, $tothitperc, $readhitperc, $writehitperc ) = volume_percent( $curr_ref->{$id}, $prev_ref->{$id} );
      my ( $normreads, $normwrites, $seqreads, $seqwrites, $normreadhits, $normwritehits, $seqreadhits, $seqwritehits ) = volume_stat1( $curr_ref->{$id}, $prev_ref->{$id} );
      my ( $datareads, $datawrites, $accreadtm, $accwritetm, $normdasdtrans, $seqdasdtrans, $seqcachetrans ) = volume_stat2( $curr_ref->{$id}, $prev_ref->{$id} );
      my ( $nvsspallo, $normdfwops, $seqdfwops, $nvsspadel,  $cachspdelay,   $recmoreadops, $recmoreadhits ) = volume_stat3( $curr_ref->{$id}, $prev_ref->{$id} );
      my ( $xrctrkreads, $xrccontamwrts, $pprctrks, $qwriteprots, $cfwreadreqs, $cfwwritereqs, $cfwreadhits, $cfwwritehits ) = volume_stat4( $curr_ref->{$id}, $prev_ref->{$id} );
      my ( $ckdirtrkac,  $ckdirtrkhits,  $phread,   $phwrite,     $phbyteread,  $phbytewrite,  $timephread,  $timephwrite )  = volume_stat5( $curr_ref->{$id}, $prev_ref->{$id} );
      my ( $inbcachload, $bypasscach, $timelowifact ) = volume_stat6( $curr_ref->{$id}, $prev_ref->{$id} );
      my $interval = ( $curr_ref->{$id} )->{Epoch} - ( $prev_ref->{$id} )->{Epoch};
      #Volume ID,I/O Rate,Data Rate,Avg Xfer Size,Avg Resp Time,Delayed I/O Perc,Total Hit Perc,Read Hit Perc,Write Hit Perc,Non-seq Read I/Os,Non-seq Write I/Os,Seq Read I/Os,Seq Write I/Os,Non-seq Read Hits,Non-seq Write Hits,Seq Read Hits,Seq Write Hits,KBs Read,KBs Written,Accum Read Time,Accum Write Time,Non-seq Disk->Cache Ops,Seq Disk->Cache Ops,Cache->Disk Ops,NVS Allocs,Non-seq DFW I/Os,Seq DFW I/Os,NVS Delayed DFW I/Os,Cache Delayed I/Os,Rec Mode Read I/Os,Rec Mode Read Hits,CC/XRC Trks Read,CC/XRC Contam Writes,PPRC Trk Xfers,Quick Write Prom,CFW Read I/Os,CFW Write I/Os,CFW Read Hits,CFW Write Hits,Irreg Trk Acc,Irreg Trk Acc Hits,Backend Read Ops,Backend Write Ops,Backend KBs Read,Backend KBs Written,Backend Accum Read Time,Backend Accum Write Time,ICL Read I/Os,Cache Bypass Write I/Os,Backend Data Xfer Time,Interval Length
      #0x4101,0.373613,80.669782,215.917714,4.857142,0.0,100.0,100.0,100.0,170,54,0,0,170,54,0,0,24379.392,23986.176,832,256,0,0,369,54,0,0,0,0,146,146,0,0,0,0,0,0,0,0,0,0,0,19,0.0,23986.176,0,8480,0,0,0,599.55
      printf PERFOUT (
        "0x%04s,%f,%f,%f,%f,%f,%f,%f,%f,%d,%d,%d,%d,%d,%d,%d,%d,%f,%f,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%f,%f,%d,%d,%d,%d,%d,%d,%s\n", $volid,
        $iorate,   $dtrate,     $xfsize,      $rstime,
        $dlioperc, $tothitperc, $readhitperc, $writehitperc,
        $normreads,   $normwrites,    $seqreads,  $seqwrites,   $normreadhits,  $normwritehits, $seqreadhits, $seqwritehits,
        $datareads,   $datawrites,    $accreadtm, $accwritetm,  $normdasdtrans, $seqdasdtrans,  $seqcachetrans,
        $nvsspallo,   $normdfwops,    $seqdfwops, $nvsspadel,   $cachspdelay,   $recmoreadops,  $recmoreadhits,
        $xrctrkreads, $xrccontamwrts, $pprctrks,  $qwriteprots, $cfwreadreqs,   $cfwwritereqs,  $cfwreadhits, $cfwwritehits,
        $ckdirtrkac,  $ckdirtrkhits,  $phread,    $phwrite,     $phbyteread,    $phbytewrite,   $timephread, $timephwrite,
        $inbcachload, $bypasscach, $timelowifact,
        $interval,    $poolid
      );
    }
  }
}

# volume_iorate
# Averge I/O rate (ops per second) - all operations
sub volume_iorate {
  my ( $c, $p ) = @_;
  my $diff;
  my $io;
  my $int;
  $int  = $c->{Epoch} - $p->{Epoch};                 #print "Interval: $int\n";
  $diff = $c->{normrdrqts} - $p->{normrdrqts};
  $io   = $diff;                                     # normal non-seq read IO
  $diff = $c->{normwritereq} - $p->{normwritereq};
  $io   = $io + $diff;                               # normal non-seq write IO
  $diff = $c->{seqreadreqs} - $p->{seqreadreqs};
  $io   = $io + $diff;                               # sequential read IO
  $diff = $c->{seqwritereq} - $p->{seqwritereq};
  $io   = $io + $diff;                               # sequential write IO
  $diff = $c->{cachfwrreqs} - $p->{cachfwrreqs};
  $io   = $io + $diff;                               # CFW read IO
  $diff = $c->{cachefwreqs} - $p->{cachefwreqs};
  $io   = $io + $diff;                               # CFW write IO
  return $io / $int if $int != 0;
  return 0;
}

# volume_dtrate
# Averge data rate (KBs per second) - all operations
# DSCLI byteread - value is based on increments of 128kB - 128000 bytes
sub volume_dtrate {
  my ( $c, $p ) = @_;
  my $diff;
  my $dt;
  my $int;
  $int  = $c->{Epoch} - $p->{Epoch};         #print "Interval: $int\n";
  $diff = $c->{byteread} - $p->{byteread};
  $dt   = $diff;
  $diff = $c->{bytewrit} - $p->{bytewrit};
  $dt   = $dt + $diff;
  return $dt * 128 / $int if $int != 0;
  return 0;
}

# volume_xtsize
# Averge transfer size per I/O (KBs) - all operations
sub volume_xfsize {
  my ( $c, $p ) = @_;
  my $diff;
  my $io;
  my $dt;

  # the number of IO operations
  $diff = $c->{normrdrqts} - $p->{normrdrqts};
  $io   = $diff;                                     # normal non-seq read IO
  $diff = $c->{normwritereq} - $p->{normwritereq};
  $io   = $io + $diff;                               # normal non-seq write IO
  $diff = $c->{seqreadreqs} - $p->{seqreadreqs};
  $io   = $io + $diff;                               # sequential read IO
  $diff = $c->{seqwritereq} - $p->{seqwritereq};
  $io   = $io + $diff;                               # sequential write IO
  $diff = $c->{cachfwrreqs} - $p->{cachfwrreqs};
  $io   = $io + $diff;                               # CFW read IO
  $diff = $c->{cachefwreqs} - $p->{cachefwreqs};
  $io   = $io + $diff;                               # CFW write IO
                                                     # the number of block
  $diff = $c->{byteread} - $p->{byteread};
  $dt   = $diff;
  $diff = $c->{bytewrit} - $p->{bytewrit};
  $dt   = $dt + $diff;
  return $dt * 128 / $io if $io != 0;
  return 0;
}

# volume_rstime
# Averge response time (miliseconds per I/O) - all operations
# DSCLI timeread - value is based on increments of 16 milliseconds
sub volume_rstime {
  my ( $c, $p ) = @_;
  my $diff;
  my $time;
  my $io;

  # the number of IO operations
  $diff = $c->{normrdrqts} - $p->{normrdrqts};
  $io   = $diff;                                     # normal non-seq read IO
  $diff = $c->{normwritereq} - $p->{normwritereq};
  $io   = $io + $diff;                               # normal non-seq write IO
  $diff = $c->{seqreadreqs} - $p->{seqreadreqs};
  $io   = $io + $diff;                               # sequential read IO
  $diff = $c->{seqwritereq} - $p->{seqwritereq};
  $io   = $io + $diff;                               # sequential write IO
  $diff = $c->{cachfwrreqs} - $p->{cachfwrreqs};
  $io   = $io + $diff;                               # CFW read IO
  $diff = $c->{cachefwreqs} - $p->{cachefwreqs};
  $io   = $io + $diff;                               # CFW write IO
                                                     # the number of 16ms intervals
  $diff = $c->{timeread} - $p->{timeread};
  $time = $diff;
  $diff = $c->{timewrite} - $p->{timewrite};
  $time = $time + $diff;
  return $time * 16 / $io if $io != 0;
  return 0;
}

# volume_percent
# dlioperc - Delayed IO Percentage
#
sub volume_percent {
  my ( $c, $p ) = @_;
  my $time;
  my $diff;
  my $rio;
  my $wio;
  my $rht;
  my $wht;
  my $div;

  # Delayed IO Percentage - NVSspadel/(normwriteops + seqwriteops)
  my $dlioperc = 0;
  $div      = ( $c->{normwriteops} - $p->{normwriteops} ) + ( $c->{seqwriteops} - $p->{seqwriteops} );
  $dlioperc = $c->{NVSspadel} - $p->{NVSspadel} if $div != 0;

  # Total Hit Percentage - (normrdhits + normwritehits + seqreadhits + seqwritehits + cachfwrhits + cachfwhits)/total io * 100
  my $tothitperc   = 0;
  my $readhitperc  = 0;
  my $writehitperc = 0;

  # read io
  $diff = $c->{normrdrqts} - $p->{normrdrqts};
  $rio  = $diff;
  $diff = $c->{seqreadreqs} - $p->{seqreadreqs};
  $rio  = $rio + $diff;
  $diff = $c->{cachfwrreqs} - $p->{cachfwrreqs};
  $rio  = $rio + $diff;

  # write io
  $diff = $c->{normwritereq} - $p->{normwritereq};
  $wio  = $diff;
  $diff = $c->{seqwritereq} - $p->{seqwritereq};
  $wio  = $wio + $diff;
  $diff = $c->{cachefwreqs} - $p->{cachefwreqs};
  $wio  = $wio + $diff;

  # read hits
  $diff = $c->{normrdhits} - $p->{normrdhits};
  $rht  = $diff;
  $diff = $c->{seqreadhits} - $p->{seqreadhits};
  $rht  = $rht + $diff;
  $diff = $c->{cachfwrhits} - $p->{cachfwrhits};
  $rht  = $rht + $diff;

  # write hits
  $diff         = $c->{normwritehits} - $p->{normwritehits};
  $wht          = $diff;
  $diff         = $c->{seqwritehits} - $p->{seqwritehits};
  $wht          = $wht + $diff;
  $diff         = $c->{cachfwhits} - $p->{cachfwhits};
  $wht          = $wht + $diff;
  $tothitperc   = 100 * ( $rht + $wht ) / ( $rio + $wio ) if $rio + $wio != 0;
  $readhitperc  = 100 * $rht / $rio if $rio != 0;
  $writehitperc = 100 * $wht / $wio if $wio != 0;
  #
  return ( $dlioperc, $tothitperc, $readhitperc, $writehitperc );
}

# volume_stat1
#
sub volume_stat1 {
  my ( $c, $p ) = @_;
  my $normreads     = $c->{normrdrqts} - $p->{normrdrqts};          # Non-seq Read IOs
  my $normwrites    = $c->{normwritereq} - $p->{normwritereq};      # Non-seq Write IOs
  my $seqreads      = $c->{seqreadreqs} - $p->{seqreadreqs};        # Seq Read IOs
  my $seqwrites     = $c->{seqwritereq} - $p->{seqwritereq};        # Seq Write IOs
                                                                    #
  my $normreadhits  = $c->{normrdhits} - $p->{normrdhits};          # Non-seq Read Hits
  my $normwritehits = $c->{normwritehits} - $p->{normwritehits};    # Non-seq Write Hits
  my $seqreadhits   = $c->{seqreadhits} - $p->{seqreadhits};        # Seq Read Hits
  my $seqwritehits  = $c->{seqwritehits} - $p->{seqwritehits};      # Seq Write Hits
                                                                    #
  return ( $normreads, $normwrites, $seqreads, $seqwrites, $normreadhits, $normwritehits, $seqreadhits, $seqwritehits );
}

# volume_stat2
#
sub volume_stat2 {
  my ( $c, $p ) = @_;
  my $datareads     = ( $c->{byteread} - $p->{byteread} ) * 128;     # KBs Read
  my $datawrites    = ( $c->{bytewrit} - $p->{bytewrit} ) * 128;     # KBs Write
                                                                     #
  my $accreadtm     = ( $c->{timeread} - $p->{timeread} ) * 16;      # Accum Read Time
  my $accwritetm    = ( $c->{timewrite} - $p->{timewrite} ) * 16;    # Accum Write Time
                                                                     #
  my $normdasdtrans = $c->{DASDtrans} - $p->{DASDtrans};             # Non-seq Disk->Cache Ops
  my $seqdasdtrans  = $c->{seqDASDtrans} - $p->{seqDASDtrans};       # Seq Disk->Cache Ops
  my $seqcachetrans = $c->{cachetrans} - $p->{cachetrans};           # Cache->Disk Ops
                                                                     #
  return ( $datareads, $datawrites, $accreadtm, $accwritetm, $normdasdtrans, $seqdasdtrans, $seqcachetrans );
}

# volume_stat3
#
sub volume_stat3 {
  my ( $c, $p ) = @_;
  my $nvsspallo     = $c->{NVSspallo} - $p->{NVSspallo};                            # NVS Allocs
  my $normdfwops    = $c->{normwriteops} - $p->{normwriteops};                      # Non-seq DFW IOs
  my $seqdfwops     = $c->{seqwriteops} - $p->{seqwriteops};                        # Seq DFW IOs
  my $nvsspadel     = $c->{NVSspadel} - $p->{NVSspadel};                            # NVS Delayed DFW IOs
  my $cachspdelay   = $c->{cachspdelay} - $p->{cachspdelay};                        # Cache Delayed IOs
  my $recmoreadops  = $c->{recmoreads} - $p->{recmoreads};                          # Record Mode Read IOs
  my $recmoreadhits = $recmoreadops - ( $c->{reccachemis} - $p->{reccachemis} );    # Record Mode Read Hits
                                                                                    #
  return ( $nvsspallo, $normdfwops, $seqdfwops, $nvsspadel, $cachspdelay, $recmoreadops, $recmoreadhits );
}

# volume_stat4
#
sub volume_stat4 {
  my ( $c, $p ) = @_;
  my $xrctrkreads   = $c->{sfiletrkreads} - $p->{sfiletrkreads};    # CC/XRC Trks Read
  my $xrccontamwrts = $c->{contamwrts} - $p->{contamwrts};          # CC/XRC Contam Writes
  my $pprctrks      = $c->{PPRCtrks} - $p->{PPRCtrks};              # PPRC Trk Xfers
  my $qwriteprots   = $c->{qwriteprots} - $p->{qwriteprots};        # Quick Write Prom
  my $cfwreadreqs   = $c->{cachefwreqs} - $p->{cachefwreqs};        # CFW Read IOs
  my $cfwwritereqs  = $c->{cachfwrreqs} - $p->{cachfwrreqs};        # CFW Write IOs
  my $cfwreadhits   = $c->{cachfwhits} - $p->{cachfwhits};          # CFW Read Hits
  my $cfwwritehits  = $c->{cachfwrhits} - $p->{cachfwrhits};        # CFW Write Hits
                                                                    #
  return ( $xrctrkreads, $xrccontamwrts, $pprctrks, $qwriteprots, $cfwreadreqs, $cfwwritereqs, $cfwreadhits, $cfwwritehits );
}

# volume_stat5
#
sub volume_stat5 {
  my ( $c, $p ) = @_;
  my $ckdirtrkac   = $c->{CKDirtrkac} - $p->{CKDirtrkac};                # CKD Irreg Trk Acc
  my $ckdirtrkhits = $c->{CKDirtrkhits} - $p->{CKDirtrkhits};            # CKD Irreg Trk Acc Hits
  my $phread       = $c->{phread} - $p->{phread};                        # Backend Read Ops
  my $phwrite      = $c->{phwrite} - $p->{phwrite};                      # Backend Write Ops
  my $phbyteread   = ( $c->{phbyteread} - $p->{phbyteread} ) * 128;      # Backend KBs Read
  my $phbytewrite  = ( $c->{phbytewrite} - $p->{phbytewrite} ) * 128;    # Backend KBs Write
  my $timephread   = ( $c->{timephread} - $p->{timephread} ) * 16;       # Backend Accum Read Time
  my $timephwrite  = ( $c->{timephwrite} - $p->{timephwrite} ) * 16;     # Backend Accum Write Time
                                                                         #
  return ( $ckdirtrkac, $ckdirtrkhits, $phread, $phwrite, $phbyteread, $phbytewrite, $timephread, $timephwrite );
}

# volume_stat6
#
sub volume_stat6 {
  my ( $c, $p ) = @_;
  my $inbcachload  = $c->{inbcachload} - $p->{inbcachload};      # ICL ReadIOs
  my $bypasscach   = $c->{bypasscach} - $p->{bypasscach};        # Cache Bypass Write IOs
  my $timelowifact = $c->{timelowifact} - $p->{timelowifact};    # Backend Data Xfer Time
                                                                 #
  return ( $inbcachload, $bypasscach, $timelowifact );
}


# Calculate difference with detection of negative value
sub DiffCalc {
  my ( $l, $p, $m ) = @_;
  my $res;
  if ( $l >= $p ) {
    $res = $l - $p;
  }
  else {
    $res = $l;
    message("$m - Negative difference occured (prev = $p, last = $l).\n");
  }
  return ($res);
}

# Convert date and time without TZ
sub str2time_ntz {
  my $date_time = shift;
  my @a         = split( / /, $date_time );
  return ( str2time( $a[0] . " " . $a[1] ) );
}

sub isdigit {
  my $digit = shift;
  my $text  = shift;

  if ( !defined($digit) ) {
    return 0;
  }
  if ( $digit eq '' ) {
    return 0;
  }
  if ( $digit eq 'U' ) {
    return 1;
  }

  my $digit_work = $digit;
  $digit_work =~ s/[0-9]//g;
  $digit_work =~ s/\.//;
  $digit_work =~ s/^-//;
  $digit_work =~ s/e//;
  $digit_work =~ s/\+//;
  $digit_work =~ s/\-//;

  if ( length($digit_work) == 0 ) {

    # is a number
    return 1;
  }

  #if (($digit * 1) eq $digit){
  #  # is a number
  #  return 1;
  #}

  # NOT a number
  return 0;
}


# returns 1 when next day after modification the file in the argument
# returns 0 when there is not next day
sub once_a_hour {
  my $file = shift;

  if ( !-f $file ) {
    return 0;
  }
  else {
    my $run_time = ( stat("$file") )[9];
    ( my $sec, my $min, my $h, my $aday, my $m, my $y, my $wday, my $yday, my $isdst ) = localtime( time() );
    ( $sec, $min, my $png_h, my $png_day, $m, $y, $wday, $yday, $isdst ) = localtime($run_time);
    if ( $aday == $png_day ) {

      # If it is the same day then return 0
      if ( $h == $png_h ) {

        # If it is the same hour then return 0
        return 0;
      }
      else {
        return 1;
      }
    }
    else {
      # diff day
      return 1;
    }
  }
}

## EOF