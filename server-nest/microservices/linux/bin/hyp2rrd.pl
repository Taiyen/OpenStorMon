# This program is free software; you can redistribute it and/or modify
# it under the terms of the GNU General Public License as published by
# the Free Software Foundation.

# This program is distributed in the hope that it will be useful,
# but WITHOUT ANY WARRANTY; without even the implied warranty of
# MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
# GNU General Public License for more details.

# You should have received a copy of the GNU General Public License
# along with this program; if not, write to the Free Software
# Foundation, Inc., 675 Mass Ave, Cambridge, MA 02139, USA.

use strict;
use Date::Parse;
use File::Compare;
# use LoadDataModuleHyperV;
use File::Copy;
use POSIX qw(strftime);
use POSIX ":sys_wait_h";

#use File::Glob ':glob';

use Data::Dumper;
use Time::Local;
use File::Glob qw(bsd_glob GLOB_TILDE);
# use XoruxEdition;
use Xormon;

# touch tmp/hyperv-debug to have debug info in load output

# set unbuffered stdout
$| = 1;

# get cmd line params
my $version = "$ENV{version}";
my $xormon;

# example: $tmpdir/HYPERV_X/Notebook   or  $tmpdir/HYPERV/Notebook

# exit if $host !~ "444"; # my home debug

my $alias;
my $username;
my $hmc_user = $ENV{HMC_USER};
my $basedir  = $ENV{INPUTDIR};
my $tmpdir   = "$basedir/tmp";
my $wrkdir   = "$basedir/data";
my $win_data = $ENV{WIN_DATA};
my $client_address = $ENV{WIN_CLIENT_ADDRESS};

my $DEBUG   = $ENV{DEBUG};
$DEBUG = 1 if not defined $DEBUG;
$DEBUG = 2 if ( -f "$tmpdir/hyperv-debug" );    # for extensive debug prints

# later in this script
#  sub print_if {
#    my ($text) = @_;
#    print $text if -f "${tmpdir}/print_hyperv_cluster_storage";
#  }

my $STEP                    = $ENV{SAMPLE_RATE};
my $managed_systems_exclude = $ENV{MANAGED_SYSTEMS_EXCLUDE};
my $upgrade                 = $ENV{UPGRADE};
my $SSH                     = $ENV{SSH} . " -q ";              # doubles -q from lpar2rrd.cfg, just to be sure ...

###  HYPER-V def section

my $agent_version = ""; # sent from win computer
my $command_date;                                              # server time when starting this script

my $et_VirtualMachine         = "VirtualMachine";
my $et_HostSystem             = "HostSystem";
my $et_Datastore              = "Datastore";
my $et_ResourcePool           = "ResourcePool";
my $et_ClusterComputeResource = "ClusterComputeResource";

my $no_inserted                = 66;
my $real_sampling_period_limit = 900;
my %vm_name_uuid;
my %vm_uuid_mac;
my %vm_uuid_mem;
my %vm_name_powerstat;
my %vm_name_vcpu;
my %vm_id_path = ();    # contains vm_id : $wrkdir/$server/host/vm_uuid.rrm
my $samples_number;
my @vm_view = ();       # VM names

# longer line to omit - possible error sub hyperv_load
my $max_line_length = 10000;

my $pth = "";           # keeps actual path to WIN data files

# hyperv VM EnabledState
my %enabledstate = (
  1     => "OTHER",
  2     => "ON",
  3     => "OFF",
  4     => "STOPPING",
  5     => "NA",
  6     => "OFFLINE",
  7     => "TEST",
  8     => "DEFERRED",
  9     => "QUIESCE",
  32768 => "PAUSED",
  32769 => "SUSPENDED",
  32770 => "STARTING",
  32771 => "SNAPSHOTTING",
  32773 => "SAVING",
  32774 => "STOPPING",
  32776 => "PAUSINIG",
  32777 => "RESUMING"
);

my %cpu_status = (
  0 => "Unknown (0)",
  1 => "CPU Enabled (1)",
  2 => "CPU Disabled by User via BIOS Setup (2)",
  3 => "CPU Disabled By BIOS (POST Error) (3)",
  4 => "CPU is Idle (4)",
  5 => "Reserved (5)",
  6 => "Reserved (6)",
  7 => "Other (7)"
);

my $UnDeF = "UnDeFiNeD";    # const for testing data

#   perf values Hostsystem or VM HYPER-V
my @vm_PercentTotalRunTime;
my @vm_Timestamp_PerfTime;
my @vm_Frequency_PerfTime;
my @vm_AvailableMBytes;
my @vm_CacheBytes;
my @vm_MemoryAvailable;
my @vm_TotalPhysicalMemory;
my @vm_DiskBytesPersec;
my @vm_DiskReadBytesPersec;
my @vm_DiskReadsPersec;
my @vm_DiskTransfersPersec;
my @vm_DiskWriteBytesPerse;
my @vm_DiskWritesPersec;
my @vm_BytesReceivedPersec;
my @vm_BytesSentPersec;
my @vm_BytesTotalPersec;
my @vm_PagesInputPersec;
my @vm_PagesOutputPersec;
my @vm_vCPU;

my @vm_Memory_active_KB;
my @vm_Memory_granted_KB;
my @vm_Memory_baloon_MB;
my @vm_Disk_usage_KBps;
my @vm_Disk_read_KBps;
my @vm_Disk_write_KBps;
my @vm_Network_usage_KBps;
my @vm_Network_received_KBps;
my @vm_Network_transmitted_KBps;
my @vm_Memory_swapin_KBps;
my @vm_Memory_swapout_KBps;
my @vm_Memory_compres_KBps;
my @vm_Memory_decompres_KBps;
my @vm_CPU_usage_Percent;
my @Host_memory_size;
my @Host_processes;
my @Host_threads;
my @Host_SystemCallsPersec;
my @vm_CPU_ready_ms;

my @arr_pointers;
my $pointer_arr = \@arr_pointers;

#   perf values cluster, some also for resourcepool
my @cl_CPU_usage_Proc;
my @cl_CPU_usage_MHz;
my @cl_CPU_reserved_MHz;
my @cl_Memory_usage_Proc;
my @cl_Memory_reserved_MB;
my @cl_Memory_granted_KB;
my @cl_Memory_active_KB;
my @cl_Memory_shared_KB;
my @cl_Memory_zero_KB;
my @cl_Memory_swap_KB;
my @cl_Memory_baloon_KB;
my @cl_Memory_consumed_KB;
my @cl_Memory_overhead_KB;
my @cl_Memory_compressed_KB;
my @cl_Memory_compression_KBps;
my @cl_Memory_decompress_KBps;
my @cl_Power_usage_Watt;
my @cl_Power_cup_Watt;
my @cl_Power_energy_usage_Joule;
my @cl_Cluster_eff_CPU_MHz;
my @cl_Cluster_eff_memory_MB;
my @cl_CPU_total_MHz;
my @cl_Memory_total_MB;

my @cl_cpu_limit;
my @cl_cpu_reservation;
my @cl_mem_limit;
my @cl_mem_reservation;
my $cluster_effectiveMemory;
my $cluster_effectiveCpu;

my $rp_cpu_reservation = 0;
my $rp_mem_reservation = 0;
my $rp_cpu_limit       = 0;
my $rp_mem_limit       = 0;

#   perf values datastore
my @ds_Datastore_freeSpace_KB;
my @ds_Datastore_used_KB;
my @ds_Datastore_provision_KB;
my @ds_Datastore_capacity_KB;
my @ds_Datastore_read_KBps;
my @ds_Datastore_write_KBps;
my @ds_Datastore_numberReadAveraged;
my @ds_Datastore_numberWriteAveraged;

my $ds_accessible;    # true/false 1/0
my $ds_freeSpace;
my $ds_used;
my $ds_provisioned;
my $ds_capacity;
my $ds_type = "";     # or 'NFS' when NFS type

my $service_instance; # vmware TOP
my $apiType_top;
my $fullName_top;
my $do_fork;          # 1 means do!, 0 do not!
my @managednamelist_un;

my $host_hz;
my $host_cpuAlloc;
my $host_memorySize;

my $server;
my $command_unix;        # holds server UTC unix time - integer
my $vm_host;             # host hash
my $h_name;              # host name
my $fail_entity_type;    # for error printing
my $fail_entity_name;    # for error printing
my $numCpu;
my $win_domain_uuid = "";
my $c_cores = "";
my $log_proc = "";

# keeps all VMs: $wrkdir/$all_hyperv_VMs
#  NO, prepare it per domain
my $all_hyperv_VMs = "hyperv_VMs";
my $vm_uuid_active = "";
my $wrkdir_windows = "";
my ( $CPU_ProcessorQueueLength, $CPU_processes, $CPU_threads, $CPU_SystemCallsPersec, $Timestamp_PerfTime ) = (0) x 5;

# in the beginning of file can be GLOBAL INFO
# GLOBAL INFO BEGIN
# any lines of info, e.g. cluster nodes, agent mode or ...:6500
# GLOBAL INFO END
my @global_info = ();
my @local_info  = ();

# keeps server domain until end of script for possible cluster
my %server_domain = ();

# skipped computers - probably clusters
my %skipped_computers = ();

# keeps uuid{name} for all hyperv VMs
my $all_vm_uuid_names = "vm_uuid_name.txt";

# keeps all Cluster Storages UUID
my %all_clusterstorage = ();

# keeps computer names in a cluster
my %cluster_computers = ();

my $i_am_fork          = "main";                             # in fork is 'fork'

my $lpm        = $ENV{LPM};
my $h          = $ENV{HOSTNAME};
my $new_change = "$tmpdir/$version-run";

my $delimiter = "XORUX";                                     # this is for rrdtool print lines for clickable legend

# Global definitions
my $loadhours        = "";
my $loadmins         = "";
my $loadsec_vm       = "";
my $type_sam         = "";
my $managedname      = "";
my $step             = "";
my $NO_TIME_MULTIPLY = 60;                                   # just for windows
my $no_time          = $STEP * $NO_TIME_MULTIPLY;            # says the time interval when RRDTOOL consideres a gap in input data 60 mins now!

my $INIT_LOAD_IN_HOURS_BACK = "18";                          # not need more as 1 minute samples are no longer there, daily are not more used since 4.60

my @pool_list = "";

# my @managednamelist_un=();
my @managednamelist     = ();
my @managednamelist_vmw = ();
my $HMC                 = 1;                                 # if HMC then 1, if IVM/SDMC then 0
my $SDMC                = 0;
my $IVM                 = 0;
my $FSM                 = 0;                                 # so far only for setting lslparutil AMS parames
my @lpar_trans          = "";                                # lpar translation names/ids for IVM systems

# last timestamp files --> must be for each load separated
my $last_file = "last.txt";                                  # for ESXi server

# last file for every resource pool is 'rp_name.last'
my $last_rec     = "";
my $sec          = "";
my $ivmmin       = "";
my $ivmh         = "";
my $ivmd         = "";
my $ivmm         = "";
my $ivmy         = "";
my $wday         = "";
my $yday         = "";
my $isdst        = "";
my $timeout_save = 600;    # timeout for downloading whole server/lpar cfg from the HMC (per 1 server), it prevents hanging

my $server_count = 0;
my @pid          = "";
my $cycle_count  = 1;

my @lpm_excl_vio = "";

# print "Host           : $h \$tmpdir=$tmpdir\n"             if $DEBUG;
my $date     = "";
my $act_time = localtime();

my $pwd_h = $basedir;
$pwd_h =~ s/logs\/linux/microservices\/linux\/bin/;
my $actprogsize = -s "$pwd_h/hyp2rrd.pl";
print "Hyper-V   start: Host=,$h, \$tmpdir=$tmpdir ($actprogsize)\n" if $DEBUG;

my %hyp_data     = ();    # structure with all data of last (newer) date
my %hyp_data_one = ();    # structure with all data of last but one date

my $hyperv_host = "";

### get tmp/HYPERV/comp_uuid containing more than one data files "1234567890.txt"
my $tmp_hypdir               = "$tmpdir/HYPERV";
my $host                     = "";
my @tmphypdir_folders        = ();
my @active_tmphypdir_folders = ();
my @s2d_active_folders       = ();    # s2d json files
my $total_file_count         = 0;
my %active_comps             = ();
my $hyp_utc                  = 0;  
my $fork_limit = 10000;    # not more perf files in one fork, good for average file size 20 kB
if ( defined $ENV{WINDOWS_FORK_LIMIT} && $ENV{WINDOWS_FORK_LIMIT} > 0 ) {
  $fork_limit = $ENV{WINDOWS_FORK_LIMIT};
}

#@tmphypdir_folders = grep { -d "$tmp_hypdir/$_" && !/^..?$/ } readdir($tmphypdirFH);

push @tmphypdir_folders, "$win_data";

# print "490 @tmphypdir_folders\n";

# global architecture vars
my @win_arch_arr = ();
my %perf         = ();
my @vm_arch_arr  = ();
my @all_vms_arch  = ();
my %server_has_vm = ();
my %vm_perf      = ();
my %vm_topo_and_capacity = ();
my @all_server_arch = ();
my %perf_of_nodes = ();
my $first_sorted_file;

my %s2d_save_perf; # full perf hash for s2d
my %s2d_conf;
my @s2d_arch;
my $windows_data_dir_name;

sub hyp2rrd_main {
  $xormon = shift;
  $windows_data_dir_name = shift;
  # print "381 \$tmp_hypdir $tmp_hypdir \$windows_data_dir_name $windows_data_dir_name\n";

  @tmphypdir_folders = ();
  push @tmphypdir_folders,$windows_data_dir_name;

# choose the active ones
 foreach (@tmphypdir_folders) {

  my $s2d_enabled = 0; # true/false based on files included in tmp folder

  #my $comp_folder = "$tmp_hypdir/$_";
  my $comp_folder = "$_";

  # print "496 \$comp_folder $comp_folder\n";
  if ( opendir my $tmphypdirFH, "$tmp_hypdir/$comp_folder" ) {
    my @files = readdir($tmphypdirFH);
    my $file_count = scalar grep {/^\d{10}\.txt$/} @files;

    # check s2d json files
    if (grep { /^s2d_.*\.json$/ } @files) {
      $s2d_enabled = 1;
    }
    close $tmphypdirFH;

    # print "500 $comp_folder has $file_count files\n";
    if ( $file_count > 1 ) {
      $total_file_count += $file_count;
      push @active_tmphypdir_folders, $comp_folder;
      if ( $s2d_enabled == 1 ) {
        push @s2d_active_folders, $comp_folder; # if s2d enabled push to active folders
      }
      $active_comps{$comp_folder} = $file_count;
      # print "               : 508 $comp_folder has $file_count files\n";
    }
  }
  else {
    error("Cannot open $comp_folder");
  }
}

# print Dumper %active_comps;
  if ( $total_file_count < 2 ) {
    print "perf files     : not detected > exit\n";
    return;
  }
  win_pef_data_parse_engine( \@active_tmphypdir_folders );
  s2d_process_json_files( \@s2d_active_folders );
  return;
}
### ----------------------- exit main --------------------------

sub win_pef_data_parse_engine {
  my $active_comps_ref = shift;

  print "Perl version   : $] \n" if $DEBUG == 2;

  foreach (@$active_comps_ref) {

    # in the beginning of file can be GLOBAL INFO
    # GLOBAL INFO BEGIN
    # any lines of info, e.g. cluster nodes, agent mode or ...:6500
    # GLOBAL INFO END
    @global_info = ();
    @local_info  = ();

    # keeps server domain until end of script for possible cluster
    %server_domain = ();

    # skipped computers - probably clusters
    %skipped_computers = ();

    # keeps uuid{name} for all hyperv VMs
    $all_vm_uuid_names = "vm_uuid_name.txt";

    # keeps all Cluster Storages UUID
    %all_clusterstorage = ();

    # keeps computer names in a cluster
    %cluster_computers = ();

    $date     = "";
    $act_time = localtime();

    %hyp_data     = ();    # structure with all data of last (newer) date
    %hyp_data_one = ();    # structure with all data of last but one date

    $hyperv_host = "";

    $host = $_;
    # print "#####          : start parsing \$host  $host\n";
    load_hmc();
  }

  $date = localtime();
  print "Hyper-V     end: $hyperv_host\n" if $DEBUG;
}

sub delta_get_hyp_val {    # creates delta value from actual and last but one values
  my ( $class, $item, $hyp_data_comp_act, $hyp_data_comp_last, $line_contains ) = @_;

  my $values_act = get_hyp_val( $class, $item, $hyp_data_comp_act,  $line_contains );
  my $values_one = get_hyp_val( $class, $item, $hyp_data_comp_last, $line_contains );
  if ( $item =~ "ReadBytesPersec" || $item =~ "WriteBytesPerse" ) {
    print "485 \$values_act $values_act \$values_one $values_one \$line_contains $line_contains\n" if $DEBUG == 2;
  }
  if ( $item =~ "PercentTotalRunTime" ) {
    print_hyperv_debug("467000 \$values_act $values_act \$values_one $values_one\n") if $DEBUG == 2;
  }
  if ( $values_act eq "UnDeFiNeD" ) {
    print_hyperv_debug("467001 \$class $class \$item $item \$line_contains $line_contains\n") if $DEBUG == 2;
  }

  # result is one or more values delimited by ','
  my @values_act_arr = split( /,/, $values_act );
  my @values_one_arr = split( /,/, $values_one );
  my $ret_str        = "";
  print_hyperv_debug("469 hyp2rrd.pl \@values_act_arr @values_act_arr \@values_one_arr @values_one_arr\n") if $DEBUG == 2;

  my $i = 0;
  while ( defined $values_act_arr[$i] && defined $values_one_arr[$i] && isdigit( $values_act_arr[$i] ) && isdigit( $values_one_arr[$i] ) ) {
    my $diff = $values_act_arr[$i] - $values_one_arr[$i];
    $diff = 0 if $diff < 0;
    if ( $ret_str eq "" ) {
      $ret_str = $diff;
    }
    else {
      $ret_str .= ",$diff";
    }
    $i++;
  }
  if ( $item =~ "PercentTotalRunTime" ) {
    print_hyperv_debug("487 \$ret_str $ret_str\n") if $DEBUG == 2;
  }
  if ( $values_act eq "UnDeFiNeD" && $values_one eq "UnDeFiNeD" ) {
    $ret_str = "UnDeFiNeD";
  }
  return $ret_str;
}

sub get_hyp_val {
  my ( $class, $item, $ref_data, $line_contains ) = @_;

  # data example
  # 'Msvm_ComputerSystem' => [
  #                             'Caption|CreationClassName|Description|ElementName|EnabledState|HealthState|Name|NumberOfNumaNodes|OperatingStatus|Status|StatusDescriptions|Hyperv_UTC',
  #                             'Hosting Computer System|Msvm_ComputerSystem|Microsoft Hosting Computer System|HYPERV01|2|5|HYPERV01|1|0|OK|(OK)|1508229032',
  #                             'Virtual Machine|Msvm_ComputerSystem|Microsoft Virtual Machine|XoruX|3|5|143E4B15-1E45-4D7B-B352-ECE54359A778|1|0|OK|(Operating normally)|1508229032',
  #                             'Virtual Machine|Msvm_ComputerSystem|Microsoft Virtual Machine|XoruX-master|2|5|3138F59F-11AD-46FB-951C-9C147C98896C|1|0|OK|(Operating normally)|150822903
  #                             'Virtual Machine|Msvm_ComputerSystem|Microsoft Virtual Machine|WinXP|2|5|8E3AB390-A112-4DCB-AAB4-CE51042A7A4A|1|0|OK|(Operating normally)|1508229032'
  #                          ],
  # format $line_contains is either a string or special string starting with 'ITEM='
  # $line_contains = "ITEM=Name=\"$csv_number\"";

  my $line_contains_or     = "";
  my $line_contains_bslash = "";
  my $item_name            = "";
  my $item_contain         = "";

  if ( not defined $line_contains ) {
    $line_contains = "";
  }
  elsif ( $line_contains =~ "^ITEM=" ) {
    ( undef, $item_name, $item_contain ) = split( "=", $line_contains );
  }
  else {
    #  # $line_contains = "\"$line_contains";
    #
    $line_contains_or     = $line_contains . "\"" if $line_contains ne "";    # differ two strings having same beginning
    $line_contains_bslash = $line_contains . "\\" if $line_contains ne "";    # differ two strings having same beginning
  }

  # $ref_data is a pointer to hash of computer data

  #  print "get_hyp_val, \$class $class \$line_contains $line_contains \$line_contains_bslash $line_contains_bslash\n";

  my $ret_val = $UnDeF;    # return it when any error
                           # print "524XX \$class ,$class,\n";

  if ( !defined $$ref_data->{$class}[0] ) {
    error( "not defined \$ref_data { $class } [0]" . __FILE__ . ":" . __LINE__ );
    return $ret_val;
  }
  my $hyp_line = $$ref_data->{$class}[0];

  my @os_arr     = split( /,/, $hyp_line );
  my $index      = -1;                        # the last one is Hyperv_UTC
  my $item_index = "";

  if ( $item ne "Hyperv_UTC" ) {              #&& $item ne "computerdomain" ) left_curly                       # always the last
                                              # what is index of item?
    ($index) = grep { $os_arr[$_] eq "\"$item\"" } 0 .. $#os_arr;
    if ( !defined $index ) {
      error( "not defined \$item $item in \$hyp_line $hyp_line" . __FILE__ . ":" . __LINE__ );
      return $ret_val;
    }
    if ( $item_name ne "" ) {
      ($item_index) = grep { $os_arr[$_] eq "\"$item_name\"" } 0 .. $#os_arr;
      if ( !defined $item_index ) {
        error( "not defined \$item_name $item_name in \$hyp_line $hyp_line" . __FILE__ . ":" . __LINE__ );
        return $ret_val;
      }
    }
  }

  # print "\$index $index\n";
  $ret_val = "";
  my $line_x = 1;
  my $coma   = "";
  while ( defined $$ref_data->{$class}[$line_x] ) {
    $hyp_line = $$ref_data->{$class}[$line_x];
    $line_x++;
    print_hyperv_debug("531 \$hyp_line ,$hyp_line, \$line_contains ,$line_contains, \$item_name ,$item_name, \$item_index ,$item_index,\n") if $DEBUG == 2;
    if ( $item_name eq "" ) {

      # next if $line_contains ne "" && index($hyp_line, $line_contains_or) == -1 && index($hyp_line, $line_contains_bslash) == -1 && index($hyp_line, $line_contains.":") == -1 && index($hyp_line, $line_contains.".") == -1 && index($hyp_line, $line_contains."_") == -1; # exact test
      next if lc($line_contains) ne "" && index( lc($hyp_line), lc($line_contains_or) ) == -1 && index( lc($hyp_line), lc($line_contains_bslash) ) == -1 && index( lc($hyp_line), lc($line_contains) . ":" ) == -1 && index( lc($hyp_line), lc($line_contains) . "." ) == -1 && index( lc($hyp_line), lc($line_contains) . "_" ) == -1 && index( lc($hyp_line), lc($line_contains) . "-" ) == -1;    # exact test
    }
    else {
      # next if ( split( /,/, $hyp_line ) )[$item_index] ne $item_contain;
      next if lc( ( split( /,/, $hyp_line ) )[$item_index] ) ne lc($item_contain);
    }
    $ret_val .= $coma;
    my $atom = ( split( /,/, $hyp_line ) )[$index];

    # remove quotes in the beginning and end
    $atom =~ s/^\"//;
    $atom =~ s/\"$//;
    $ret_val .= $atom;
    $coma = ",";
  }
  $ret_val = $UnDeF if $ret_val eq "";
  return $ret_val;
}

sub load_hmc {

  # take sorted <<files>> from dir $tmpdir/HYPERV/$HYPDIR
  # for every two timely consecutive files call load_hmc_all_comps
  # finished file mv to dir lpar2rrd/tmp/hyperv_uuid... so that there are always two latest files

  $hyperv_host = $host;
  $host =~ s/\//&&1/g;    # general replacement for slash
  my $comp_uuid = $host;

  $pth = "$tmpdir/HYPERV/$host";    # real data # is global var
                                    # my $pth = "$tmpdir/HYPERV_X/$host"; # debug data
                                    # my $pth = $host;
  $pth =~ s/\&\&1/\//g;

  # reading & working with data txt files in HYPERV
  # print "615 \$pth $pth\n";

  my $dirios;
  if ( !opendir( $dirios, "$pth" ) ) {
    error("cannot open dir $pth, exiting");
    return;
  }
  my @files_iostats = grep /\d{10}.txt$/, ( grep !/^\.\.?$/, readdir($dirios) );
  closedir($dirios);

  my @sorted_files       = sort @files_iostats;
  my $sorted_files_count = scalar @sorted_files;

  # print "\@sorted_files  : @sorted_files\n";
  print "\@sorted_files  : $sorted_files_count files prepared from $host for pushing to DB ";
  print "$sorted_files[0] is the 1st one"        if $sorted_files_count > 0;
  print " and $sorted_files[-1] is the last one" if $sorted_files_count > 1;
  print "\n";
  return if scalar @sorted_files < 2;    # at least two files
  my $indx = 1;
  while ( defined $sorted_files[$indx] ) {

    # 1504012098 1504012998 limit max 3600 sec
    my $old_time = $sorted_files[ $indx - 1 ];
    $old_time =~ s/\.txt$//;

    #$old_time =~ /_(\d+)\.prf/;
    #$old_time =$1;
    my $new_time = $sorted_files[$indx];
    $new_time =~ s/\.txt$//;

    #$new_time =~ /_(\d+)\.prf/;
    #$new_time =$1;

    if ( (( $new_time - $old_time ) < 3601 ) and (($new_time + 3600) > time)) {    # only when lower time diff and not older 1 hour
      # clean for every run
      %hyp_data     = ();    # structure with all data of last (newer) date
      %hyp_data_one = ();    # structure with all data of last but one date
      @all_server_arch = ();
	  %perf_of_nodes = ();

      $first_sorted_file = "$pth/$sorted_files[$indx]";
      load_hmc_all_comps( "$pth/$sorted_files[$indx]", "$pth/$sorted_files[$indx-1]" );
    }
	else {
      print "742 skipping old file $pth $old_time\n";
	}

    # save files to lpar2rrd/tmp/hyperv_$host_[last & act]
    my $file_last = $sorted_files[ $indx - 1 ];
    $file_last =~ s/$old_time.txt/hyperv_/;
    $file_last = "$file_last$comp_uuid" . "_last.txt";
    my $file_act = $sorted_files[$indx];
    $file_act =~ s/$new_time.txt/hyperv_/;
    $file_act = "$file_act$comp_uuid" . "_act.txt";
    print "598 move $pth/$sorted_files[$indx-1] to $tmpdir/$file_last & copy $pth/$sorted_files[$indx] to $tmpdir/$file_act\n" if $DEBUG == 2;

    if ( !move "$pth/$sorted_files[$indx-1]", "$tmpdir/$file_last" ) {
      error("cannot move $pth/$sorted_files[$indx-1] to $tmpdir/$file_last");
    }
    if ( !copy "$pth/$sorted_files[$indx]", "$tmpdir/$file_act" ) {
      error("cannot copy $pth/$sorted_files[$indx] to $tmpdir/$file_act");
    }
    $indx++;
  }
  return;
}

sub load_hmc_all_comps {
  my $file_act          = shift;
  my $file_last_but_one = shift;

  %cluster_computers = ();

  print_hyperv_debug("641 $file_act $file_last_but_one\n") if $DEBUG == 2;

  hyperv_load( $file_act, $file_last_but_one );

  # print "715 result from hyperv_load.pl\n";
  # print Dumper (\%hyp_data);
  # print Dumper (\%hyp_data_one);

  # cycle on comp in actual data hash
  # if the same comp in last but one hash then load data

  foreach my $comp ( keys %hyp_data ) {
    if ( exists $hyp_data_one{$comp} ) {
      print_hyperv_debug("653 loading data for computer $comp\n") if $DEBUG == 2;
      load_hmc_one_comp( \$hyp_data{$comp}, \$hyp_data_one{$comp} );
    }
  }
  print Dumper ( "728 cluster computers:", \%cluster_computers ) if $DEBUG == 2;
  print Dumper ( "729 skipped computers:", \%skipped_computers ) if $DEBUG == 2;
  print Dumper ( "730 cluster storage:",   \%all_clusterstorage ) if $DEBUG == 2;

  if ( keys %cluster_computers ) {

    # as you can see: cluster CLUSTER_XY has 2 nodes COMP026 & COMP028 cus they have common Volumes
    #   $VAR1 = '728 cluster computers:'; from %cluster_computers
    #   $VAR2 = {
    #     'CLUSTER_XY' => 'COMP026'
    #   };
    #   $VAR1 = '730 cluster storage:'; from %all_clusterstorage
    #   $VAR2 = {
    #     'COMP028' => {
    #     '?Volume{a51424c5-ae85-43c8-9bea-8d882f8a716a}' => 'ahojte',
    #     '?Volume{e0612b02-f45e-4489-b108-9d54be3f1b16}' => 'ahojte'
    #     },
    #     'COMP026' => {
    #     '?Volume{a51424c5-ae85-43c8-9bea-8d882f8a716a}' => 'ahojte',
    #     '?Volume{e0612b02-f45e-4489-b108-9d54be3f1b16}' => 'ahojte'
    #     }
    #   }

    foreach my $cluster_name ( keys %cluster_computers ) {
      my %cluster_nodes   = ();
      my $comp_in_cluster = $cluster_computers{$cluster_name};
      print "756 \$cluster_name $cluster_name \$comp_in_cluster $comp_in_cluster\n" if $DEBUG == 2;
      if ( !exists $all_clusterstorage{$comp_in_cluster} ) {
        error("cluster $cluster_name has no nodes","noer");
        next;
      }
      #my $storage_hash = $all_clusterstorage{$comp_in_cluster};    #test only 1st storage volume
                                                                   # print Dumper ("storage_hash",\$storage_hash);
      #my $storage      = each %$storage_hash;

      # print "761 \$cluster_name $cluster_name \$comp_in_cluster $comp_in_cluster \$storage $storage\n";
      # print Dumper ("762 ",$storage);

      # # get all nodes containing the volume
      # foreach my $cmp ( keys %all_clusterstorage ) {
      #   if ( exists $all_clusterstorage{$cmp}{$storage} ) {
      #     $cluster_nodes{$cmp} = "cluster_node";
      #   }
      # }

      ### JDjr change here ###
      # => each %$storage_hash was causing issues for %cluster_perf with 0 values sometimes, so changed to keys instead of each, keeping orig code above commented
      # => example of bad cluster perf data:
      # time item_id cpu_usage avail_m_bytes cache_bytes used_bytes vCPU
      # 2025-09-11 11:32:10.000 +0200	S2D-Cluster	0.0	0.0	0.0	0.0	0.0
      # 2025-09-11 11:27:08.000 +0200	S2D-Cluster	1.0753596	36784787456	664055808	14087557120	12.0
      # 2025-09-11 11:22:02.000 +0200	S2D-Cluster	0.83818877	23852150784	479006720	10026442752	8.0
      # 2025-09-11 11:17:09.000 +0200	S2D-Cluster	0.0	0.0	0.0	0.0	0.0
      
      my $storage_hash = $all_clusterstorage{$comp_in_cluster} || {};
      my @storages = keys %$storage_hash;
      foreach my $storage (@storages) {
        # get all nodes containing the volume
        foreach my $cmp ( keys %all_clusterstorage ) {
          if ( defined $storage && exists $all_clusterstorage{$cmp}{$storage} ) {
            $cluster_nodes{$cmp} = "cluster_node";
          }
        }
      }

      print "cluster nodes  : for cluster $cluster_name\n" if $DEBUG == 2;
      print Dumper( \%cluster_nodes ) if $DEBUG == 2;
      print Dumper ("808", @all_server_arch) if $DEBUG == 2;

      # prepare table cluster nodes  !!!! see MSCluster node to node
      my @node_list = ();
      my %node_conf = ();

      my $cache_bytes = 0;
      my $used_bytes = 0;
      my $cpu_usage = 0;
      my $avail_m_bytes = 0;
      my $vCPU = 0;
	  my $cluster_memory_total = 0;
	  my $cluster_memory_percent = 0;

      foreach ( keys %cluster_nodes ) {
        my $node_name = $_;
        print_hyperv_debug("816 \$node_name $node_name\n") if $DEBUG == 2;
        my $RoleOfNode  = "Undefined"; #UnDeFiNeD
        my $StateOfNode = "Undefined";
        my $domain_name = "Undefined";
        if ( exists $server_domain{$node_name} ) {
          $domain_name = $server_domain{$node_name};
        }

        my $line = $cluster_name . "," . $domain_name . "," . $node_name . "," . $RoleOfNode . "," . $StateOfNode . "\n";
        push @node_list, $line;

		$node_conf{$node_name} = {
            'Cluster'     => $cluster_name,
            'Domain'      => $domain_name,
            'Node'        => $node_name,
            'RoleOfNode'  => "$RoleOfNode",
            'StateOfNode' => $StateOfNode
        };
		foreach (@all_server_arch) {
          # find the node architecture and add the cluster parent
		  my $label = $_->{label};
		  my $server_item_id  = $_->{item_id};
		  print "843 \$node_name $node_name \$label $label\n" if $DEBUG == 2;
		  if ($node_name eq $label) {
            print "845 add cluster parent to $label server=node\n" if $DEBUG == 2;
			push @{ $_->{parents} }, "$cluster_name";
            if ($server_has_vm{$server_item_id}) {
			  # VMs for this node add the cluster parent
 			  while(my($k, $v) = each %{$server_has_vm{$server_item_id}}){
                # print Dumper ("848",$k, $v);
				push @{ $v->{parents} }, "$cluster_name";
				# print Dumper ("850",$k,$v);
 			  }
			}
			if (exists $perf_of_nodes{$server_item_id}) {
			  $cache_bytes += $perf_of_nodes{$server_item_id}{cache_bytes};
			  $used_bytes  += $perf_of_nodes{$server_item_id}{used_bytes};
			  $avail_m_bytes += $perf_of_nodes{$server_item_id}{avail_m_bytes};
			  $cpu_usage += $perf_of_nodes{$server_item_id}{cpu_usage};
			  $vCPU += $perf_of_nodes{$server_item_id}{vCPU};
			  $cluster_memory_total += $perf_of_nodes{$server_item_id}{memory_total};
			}
		  }
		}
		$cluster_memory_percent = (100 - $avail_m_bytes / $cluster_memory_total * 100) if $cluster_memory_total != 0 ;
      }

      # if does not exist cluster dir, prepare it
      my $cluster_dir = "$wrkdir_windows/cluster_$cluster_name";

      # sometime can happen so do not create this dir
      if ( $cluster_name eq "skip_this_comp" ) {
        print "mkdir          : DO NOT create $cluster_dir\n";
        next;
      }
	 
	  my @win_cluster_arr = (); 
      #architecture
      my %win_cluster_arch = (
        "item_id" => "$cluster_name",
        "label"   => $cluster_name,
        "hw_type" => "windows",
        "subsystem" => "cluster",
		"parents" => []
      );

      push @win_cluster_arr, \%win_cluster_arch;
      my $file_to_save = "$tmpdir/winarch_$cluster_name.json";
      if ( !Xormon::save_as_json( $file_to_save, \%win_cluster_arch ) ) {
        error( "Cannot save $file_to_save: " . __FILE__ . ":" . __LINE__ );
      }

      #save architecture
      if (@win_cluster_arr) {
        # print Dumper ("900",@win_cluster_arr);
        my $rc = $xormon->saveArchitectureAgent(\@win_cluster_arr);
        # status code
        if ($rc eq "401") {
          Xormon::error("904 Unauthorized");
          # return ();
        } elsif ($rc ne "201" ) {
          Xormon::error("Error 907 \$rc $rc");
          print Dumper ("907",@win_cluster_arr);
          # return ();
        }
        else {
          # print "912 seems to be ok \$rc $rc\n";
        }
      }

      my %conf = ();
	  #save configuration
      if (%node_conf) {
        $conf{"$cluster_name"}{NODE_CONF} = encode_json(\%node_conf);
        # print Dumper ("918",\%conf);
		my $rc = $xormon->saveConfJSON(\%conf);
        # status code
        if ($rc eq "401") {
          Xormon::error("922 Unauthorized");
          # return ();
        } elsif ($rc ne "201" ) {
          Xormon::error("Error 925 \$rc $rc");
          print Dumper ("925",\%conf);
          # return ();
        }
        else {
          # print "930 seems to be ok \$rc $rc\n";
        }
      }
      %conf = ();

      # print Dumper ("899",@all_server_arch);
      # print Dumper ("900",@all_vms_arch);
      # print Dumper ("901",\%perf_of_nodes);
      # print Dumper ("902",$cache_bytes, $used_bytes, $cpu_usage, $avail_m_bytes, $vCPU);

      #save architecture with possibly added cluster parents
      if (@all_server_arch) {
        # print Dumper ("944",@all_server_arch);
        my $rc = $xormon->saveArchitectureAgent(\@all_server_arch);
        # status code
        if ($rc eq "401") {
          Xormon::error("948 Unauthorized");
          # return ();
        } elsif ($rc ne "201" ) {
          Xormon::error("Error 951 \$rc $rc");
          print Dumper ("951",@all_server_arch);
          # return ();
        }
        else {
          # print "956 seems to be ok \$rc $rc\n";
        }
      }

      #save architecture with possibly added cluster parents
      if (@all_vms_arch) {
        # print Dumper ("961",@all_vms_arch);
        my $rc = $xormon->saveArchitectureAgent(\@all_vms_arch);
        # status code
        if ($rc eq "401") {
          Xormon::error("965 Unauthorized");
          # return ();
        } elsif ($rc ne "201" ) {
          Xormon::error("Error 968 \$rc $rc");
          print Dumper ("968",@all_vms_arch);
          # return ();
        }
        else {
          # print "973 seems to be ok \$rc $rc\n";
        }
      }
      
	  @all_vms_arch = ();

      # save cluster perf data
	  my %cluster_perf = (
				"cpu_usage"     => $cpu_usage,
				"cache_bytes"   => $cache_bytes,
				"used_bytes"    => $used_bytes,
				"avail_m_bytes" => $avail_m_bytes,
				"vCPU"          => $vCPU,
				"memory_percent" => $cluster_memory_percent
				);
	  #print "960 \$cluster_memory_percent $cluster_memory_percent\n";
	  my %perf_clu = ();
	  $perf_clu{'windows'}{'cluster'}{$cluster_name}{$hyp_utc} = (\%cluster_perf) if %cluster_perf;

      # send data to backend
	  if (%perf_clu) {
		# print Dumper ("934",\%perf_clu);
        my $rc = $xormon->saveJSON2(\%perf_clu);
        # status code
        if ($rc eq "401") {
          Xormon::error("994 Unauthorized");
          # return ();
        } elsif ($rc ne "201" ) {
            Xormon::error("Error 941 \$rc $rc");
			print Dumper ("9412",\%perf_clu);
            # return ();
        }
        else {
          # print "945 seems to be ok \$rc $rc\n";
        }
	  }

      if ( !-d "$cluster_dir" ) {
        print "mkdir          : $cluster_dir\n";
        mkdir( "$cluster_dir", 0755 ) || error( " Cannot mkdir $cluster_dir: $!" . __FILE__ . ":" . __LINE__ ) && return 0;
      }

      #prepare node_list table
      my $res_ret = FormatResults(@node_list);

      open my $FH_node, '>:encoding(UTF-8)', "$cluster_dir/node_list.html" or error( "can't open $cluster_dir/node_list.html: $!" . __FILE__ . ":" . __LINE__ ) && next;
      binmode( $FH_node, ":utf8" );

      print $FH_node "<BR><CENTER><TABLE class=\"tabconfig tablesorter\">";
      print $FH_node "<thead><TR> <TH class=\"sortable\" valign=\"center\">CLUSTER&nbsp;&nbsp;&nbsp;&nbsp;</TH>
            <TH align=\"center\" class=\"sortable\" valign=\"center\">&nbsp;&nbsp;&nbsp;DOMAIN&nbsp;&nbsp;&nbsp;</TH>
            <TH align=\"center\" class=\"sortable\" valign=\"center\">&nbsp;&nbsp;&nbsp;Node&nbsp;&nbsp;&nbsp;</TH>
            <TH align=\"center\" class=\"sortable\" valign=\"center\">&nbsp;&nbsp;&nbsp;RoleOfNode&nbsp;&nbsp;&nbsp;</TH>
  			    <TH align=\"center\" class=\"sortable\" valign=\"center\">&nbsp;&nbsp;&nbsp;StateOfNode&nbsp;&nbsp;&nbsp;</TH>
            </TR></thead><tbody>\n";
      print $FH_node "$res_ret";

      print $FH_node "</tbody></TABLE></CENTER>\n";
      close $FH_node;

    }
  }
  elsif ( keys %skipped_computers ) {
    print "skipped comps  :\n";
    print Dumper( \%skipped_computers );

    # try to find nodes of possible cluster
    # cluster storage:
    # $VAR1 = {
    #           'HVNODE01' => {
    #                          '?Volume{b994eb5b-844f-45a7-86ea-6116e3175653}' => 'ahojte',
    #                          '?Volume{1d2ac989-641d-4fa0-9ee0-6a391c8be0da}' => 'ahojte'
    #                         },
    #           'HVNODE02' => {
    #                           '?Volume{1d2ac989-641d-4fa0-9ee0-6a391c8be0da}' => 'ahojte',
    #                           '?Volume{b994eb5b-844f-45a7-86ea-6116e3175653}' => 'ahojte'
    #                         }
    #         };
    # skipped comps  :
    # $VAR1 = {
    #           'HVNODE01' => 'MSNET-HVCL'
    #         };
    # looking for cluster nodes
    # $VAR1 = {
    #          'HVNODE01' => 'cluster_node',
    #          'HVNODE02' => 'cluster_node'
    #         };

    if ( keys %all_clusterstorage ) {

      # seems there is cluster here
      foreach my $comp ( keys %skipped_computers ) {
        my $cluster_name  = $skipped_computers{$comp};
        my %cluster_nodes = ();
        if ( exists $all_clusterstorage{$comp} && $cluster_name ne "" ) {
          $cluster_nodes{$comp} = "cluster_node";
          foreach my $storage ( keys %{ $all_clusterstorage{$comp} } ) {
            foreach my $cmp ( keys %all_clusterstorage ) {
              if ( exists $all_clusterstorage{$cmp}{$storage} ) {
                $cluster_nodes{$cmp} = "cluster_node";
              }
            }
          }
          print "cluster nodes  : for cluster $cluster_name\n" if $DEBUG == 2;
          print Dumper( \%cluster_nodes ) if $DEBUG == 2;

          # prepare table cluster nodes  !!!! see MSCluster node to node
          my @node_list = ();
          foreach ( keys %cluster_nodes ) {
            my $node_name = $_;
            print_hyperv_debug("745 \$node_name $node_name\n") if $DEBUG == 2;
            my $RoleOfNode  = "UnDeFiNeD";
            my $StateOfNode = "UnDeFiNeD";
            my $domain_name = "UnDeFiNeD";
            if ( exists $server_domain{$node_name} ) {
              $domain_name = $server_domain{$node_name};
            }

            my $line = $cluster_name . "," . $domain_name . "," . $node_name . "," . $RoleOfNode . "," . $StateOfNode . "\n";
            push @node_list, $line;
          }

          # if does not exist cluster dir, prepare it
          my $cluster_dir = "$wrkdir_windows/cluster_$cluster_name";

          if ( !-d "$cluster_dir" ) {
            print "mkdir          : $cluster_dir\n";
            mkdir( "$cluster_dir", 0755 ) || error( " Cannot mkdir $cluster_dir: $!" . __FILE__ . ":" . __LINE__ ) && return 0;
          }

          #prepare node_list table
          my $res_ret = FormatResults(@node_list);

          open my $FH_node, '>:encoding(UTF-8)', "$cluster_dir/node_list.html" or error( "can't open $cluster_dir/node_list.html: $!" . __FILE__ . ":" . __LINE__ ) && return 0;
          binmode( $FH_node, ":utf8" );

          print $FH_node "<BR><CENTER><TABLE class=\"tabconfig tablesorter\">";
          print $FH_node "<thead><TR> <TH class=\"sortable\" valign=\"center\">CLUSTER&nbsp;&nbsp;&nbsp;&nbsp;</TH>
            <TH align=\"center\" class=\"sortable\" valign=\"center\">&nbsp;&nbsp;&nbsp;DOMAIN&nbsp;&nbsp;&nbsp;</TH>
            <TH align=\"center\" class=\"sortable\" valign=\"center\">&nbsp;&nbsp;&nbsp;Node&nbsp;&nbsp;&nbsp;</TH>
            <TH align=\"center\" class=\"sortable\" valign=\"center\">&nbsp;&nbsp;&nbsp;RoleOfNode&nbsp;&nbsp;&nbsp;</TH>
  			    <TH align=\"center\" class=\"sortable\" valign=\"center\">&nbsp;&nbsp;&nbsp;StateOfNode&nbsp;&nbsp;&nbsp;</TH>
            </TR></thead><tbody>\n";
          print $FH_node "$res_ret";

          print $FH_node "</tbody></TABLE></CENTER>\n";
          close $FH_node;
        }
        else {
          print "skipped comp   : $comp ,$cluster_name,\n";
        }
      }
    }
    else {
      print "skipped comps  :\n";
      print Dumper( \%skipped_computers );
    }
  }
  else {
    #save non cluster servers architecture with possibly added disk wwns
    if (@all_server_arch) {
      # print Dumper ("1106",@all_server_arch);
      my $rc = $xormon->saveArchitectureAgent(\@all_server_arch);
      # status code
      if ($rc eq "401") {
        Xormon::error("1110 Unauthorized");
        # return ();
      } elsif ($rc ne "201" ) {
        Xormon::error("Error 1113 \$rc $rc");
        print Dumper ("1113",@all_server_arch);
        # return ();
      }
      else {
        # print "1118 seems to be ok \$rc $rc\n";
      }
    }
  }
}

sub load_hmc_one_comp {
  my $hyp_data_comp_act  = shift;    # hash pointer
  my $hyp_data_comp_last = shift;    # hash pointer

  # get system time

  $command_date = get_hyp_val( "Win32_OperatingSystem", "LocalDateTime", $hyp_data_comp_act );
  chomp($command_date);

  $command_unix = get_hyp_val( "Win32_OperatingSystem", "Hyperv_UTC", $hyp_data_comp_act );

  print "system UTC     : $command_date : $command_unix" if $DEBUG == 2;

  # fetch server SW Type
  $apiType_top  = get_hyp_val( "Win32_OperatingSystem", "Caption", $hyp_data_comp_act );
  $fullName_top = "";
  print "system      UTC: $apiType_top $fullName_top UTC:$command_date : $command_unix\n";

  # system SW type test
  # if ( $apiType_top ne "Microsoft Windows Server 2012 R2 Datacenter Evaluation" ) {
  #  error("Unknown server SW type $apiType_top\n");

  #    return
  # }

  # fetch HostSystem   'Win32_ComputerSystemProduct' UUID  'Win32_OperatingSystem' CSName
  my %pole = ();
  $pole{'name'}              = get_hyp_val( 'Win32_OperatingSystem',       'CSName',            $hyp_data_comp_act );
  $pole{'UUID'}              = get_hyp_val( 'Win32_ComputerSystemProduct', 'UUID',              $hyp_data_comp_act );
  $pole{'IdentifyingNumber'} = get_hyp_val( 'Win32_ComputerSystemProduct', 'IdentifyingNumber', $hyp_data_comp_act );

  my @spole = ();
  $spole[0]              = \%pole;
  $managednamelist_un[0] = \@spole;

  if ( !defined $managednamelist_un[0] || $managednamelist_un[0] eq '' ) {
    error("hyperv name: $host either has not been resolved or ssh key based access is not allowed or other communication error");
    exit(1);
  }
  if ( !defined $managednamelist_un[0] ) {
    error("hyperv name: $host has not array of hosts ?!?");
    print Dumper( $managednamelist_un[0] );
    exit(1);
  }

  if ( $managednamelist_un[0] =~ "no address associated with hostname" || $managednamelist_un[0] =~ "Could not resolve hostname" ) {
    error("vmware : $managednamelist_un[0]");
    exit(1);
  }

  hostsystem_perf( $hyp_data_comp_act, $hyp_data_comp_last );    # Host and all Virtual Machines

  return;
}

sub hostsystem_perf {
  my $hyp_data_comp_act  = shift;                                # hash pointer
  my $hyp_data_comp_last = shift;                                # hash pointer

  $do_fork = "0";
  my $model  = "";
  my $serial = "";
  my $line   = "";
  my $hmcv   = "";

  # sorting non case sensitive - not for vmware
  #  @managednamelist = sort { lc($a) cmp lc($b) } @managednamelist_un;
  my $managednamelist = $managednamelist_un[0];

  my $managed_ok;
  my $managedname_exl = "";
  my @m_excl          = "";
  my $once            = 0;
  my $hmcv_num        = "";

  # print Dumper ($managednamelist);
  # print Dumper (\$managednamelist);

  #
###     cycle on $managedname_list (on servers)
  #       get data for all managed systems which are connected

  # servers organized under domain incl VMs
# print "1025 hostsystem_perf exit\n";
#return;

  foreach my $vm_host_tmp ( @{ $managednamelist || [] } ) {
    $vm_host = $vm_host_tmp;
    $h_name  = $$vm_host{'name'};

    my $change_vm_uuid_names = 0;    # if changes must be saved

    # some windows do not supply Win23_ComputerSystem
    my $domain = $UnDeF;
    if ( exists $$hyp_data_comp_act->{'Win32_ComputerSystem'} ) {

      # my $part_of_domain = get_hyp_val( "Win32_ComputerSystem", "PartOfDomain", $hyp_data_comp_act );
      $domain = get_hyp_val( "Win32_ComputerSystem", "Domain", $hyp_data_comp_act );
    }

    # trying to get domain from my own created item
    elsif ( exists $$hyp_data_comp_act->{'Win32_OperatingSystem'} ) {

      #print Dumper (1568, $$hyp_data_comp_act->{'Win32_OperatingSystem'});
      $domain = get_hyp_val( "Win32_OperatingSystem", "computerdomain", $hyp_data_comp_act );    # my own created item
      if ( $domain eq $UnDeF ) {
        error( "Not detected domain name ($domain) for $h_name, using this name (anycomp) " . __FILE__ . ":" . __LINE__ );
        $domain = "anycomp";
      }
    }
    if ( $domain eq $UnDeF ) {
      error( "Detected domain name $domain, skipping this computer $h_name " . __FILE__ . ":" . __LINE__,"noer" ) && next;
    }
    my $serv_dom = $domain;
    $domain = "domain_$domain";

    $wrkdir = "$basedir/data";
    my $server_path        = "$wrkdir/windows/$domain";
    my %vm_uuid_names      = ();
    my $vm_uuid_names_file = "$server_path/$all_hyperv_VMs/$all_vm_uuid_names";
    if ( -f "$vm_uuid_names_file" ) {
      open FH, '<:encoding(UTF-8)', "$vm_uuid_names_file" or error( "can't open $vm_uuid_names_file: $!" . __FILE__ . ":" . __LINE__ ) && return 0;
      while ( my $line = <FH> ) {
        chomp $line;
        ( my $word1, my $word2 ) = split /,/, $line, 2;
        $vm_uuid_names{$word1} = $word2;
      }
      close FH;
    }

    # keep orig for tracking if there is a change
    my %vm_uuid_names_orig = %vm_uuid_names;

    # print Dumper ($vm_host);
    # print Dumper (\$vm_host);
    # $h_name = $$vm_host{'name'};
    print_hyperv_debug("\$h_name $h_name \$vm_host ,$vm_host, pid $$\n") if $DEBUG == 2;
    $fail_entity_name = $h_name;
    $fail_entity_type = "Host_System";

    $server_domain{$h_name} = $serv_dom;

    push @managednamelist_vmw, $h_name;

    my $o_uuid = $$vm_host{'UUID'};
    if ( exists $$hyp_data_comp_act->{'Win32_ComputerSystem'} ) {
      $host_memorySize = get_hyp_val( 'Win32_ComputerSystem', 'TotalPhysicalMemory', $hyp_data_comp_act );    # in Bytes
    }
    else {
      $host_memorySize = get_hyp_val( 'Win32_OperatingSystem', 'TotalVisibleMemorySize', $hyp_data_comp_act );    # in kB
      $host_memorySize = 0 if !isdigit($host_memorySize);
      $host_memorySize *= 1024;                                                                                   # to be Bytes
    }

    $vm_TotalPhysicalMemory[0] = $host_memorySize;

    $vm_Frequency_PerfTime[0] = $UnDeF;
    if ( exists $$hyp_data_comp_act->{'Win32_PerfRawData_HvStats_HyperVHypervisorLogicalProcessor'} ) {
      $vm_Frequency_PerfTime[0] = get_hyp_val( 'Win32_PerfRawData_HvStats_HyperVHypervisorLogicalProcessor', 'Frequency_PerfTime', $hyp_data_comp_act, '_Total' );
    }
    if ( $vm_Frequency_PerfTime[0] eq $UnDeF ) {
      if ( exists $$hyp_data_comp_act->{'Win32_PerfRawData_PerfOS_Processor'} ) {
        $vm_Frequency_PerfTime[0] = get_hyp_val( 'Win32_PerfRawData_PerfOS_Processor', 'Frequency_PerfTime', $hyp_data_comp_act, '_Total' );
      }
      else {
        # not sufficient data
        print_hyperv_debug("1471 no data for Win32_PerfRawData_PerfOS_Processor - exiting\n");
        error("1471 no data for Win32_PerfRawData_PerfOS_Processor - exiting\n");
        return;
      }
    }
    $vm_Frequency_PerfTime[0] = 1 if !isdigit( $vm_Frequency_PerfTime[0] );

    # print "\$vm_Frequency_PerfTime[0] $vm_Frequency_PerfTime[0]\n";
    my $host_parent = "";

    $line = $h_name . "," . $h_name . "," . $o_uuid;

    chomp($line);

    if ( $line =~ m/Error:/ || $line =~ m/Permission denied/ || $line =~ m/undefined/ ) {
      error( "problem connecting to $vm_host : $line " . __FILE__ . ":" . __LINE__ );
      next;
    }

    if ( $line !~ ".*,.*,.*" ) {

      # it must look like : DESKTOP-ISG7U4Q,DESKTOP-ISG7U4Q,3F757480-66A4-11E5-9D28-5065F325A3E5
      next;
    }

    if ( $line =~ /No results were found/ ) {
      print "$host does not contain any managed system\n" if $DEBUG;
      return 0;
    }
    ( $managedname, $model, $serial ) = split( /,/, $line );

    print "managed system : $host:$managedname (serial : $serial) \n" if $DEBUG;

    #rename_server( $host, $managedname, $serial );    # this is for hyper_v servers, serial is uuid

    # create sym link serial for recognizing of renamed managed systems - not for WINDOWS
    # it must be here due to skipping some server (exclude, not running util collection) and saving cfg
    if ( !-d "$wrkdir" ) {
      print "mkdir          : $host:$managedname $wrkdir\n" if $DEBUG;
      touch("$host:$managedname $wrkdir");
      mkdir( "$wrkdir", 0755 ) || error( " Cannot mkdir $wrkdir: $!" . __FILE__ . ":" . __LINE__ ) && next;
    }
    # create log dir
	my $logdir = "$basedir/logs";
    if ( !-d "$logdir" ) {
      print "mkdir          : $host:$managedname $logdir\n" if $DEBUG;
      touch("$host:$managedname $logdir");
      mkdir( "$logdir", 0755 ) || error( " Cannot mkdir $logdir: $!" . __FILE__ . ":" . __LINE__ ) && next;
    }

    #
    ### starting here : change of $wrkdir (only 1st time)
    #
    if ( $wrkdir !~ /windows$/ ) {
      $wrkdir = "$wrkdir/windows";
    }
    $wrkdir_windows = $wrkdir;

    if ( !-d "$wrkdir" ) {
      print "mkdir          : $host:$managedname $wrkdir\n" if $DEBUG;
      touch("$host:$managedname $wrkdir");
      mkdir( "$wrkdir", 0755 ) || error( " Cannot mkdir $wrkdir: $!" . __FILE__ . ":" . __LINE__ ) && next;
    }

    $wrkdir = "$wrkdir/$domain";

    if ( !-d "$wrkdir" ) {
      print "mkdir          : $host:$managedname $wrkdir\n" if $DEBUG;
      touch("$host:$managedname $wrkdir");
      mkdir( "$wrkdir", 0755 ) || error( " Cannot mkdir $wrkdir: $!" . __FILE__ . ":" . __LINE__ ) && next;
    }

    $win_domain_uuid = "$domain"; # is global

    #architecture
    my %win_arch = (
        "item_id" => $win_domain_uuid,
        "label" => $serv_dom,
        "hw_type" => "windows",
        "subsystem" => "domain"
    );# "parents" => [$hostcfg_id],

    @win_arch_arr = ();
    push @win_arch_arr, \%win_arch;
    my $file_to_save = "$tmpdir/winarch_$win_domain_uuid.json";
    if ( !Xormon::save_as_json( $file_to_save, \@win_arch_arr ) ) {
      error( "Cannot save $file_to_save: " . __FILE__ . ":" . __LINE__ );
    }

    my $agent_uuid;
    eval {
      my $mapping = $xormon->linuxAgentMapping($o_uuid);
       if ( !defined $mapping->{item_id} ) {
          my $id_be = "";
          if ( length($o_uuid) == 36 ) {
            $id_be = uuid_big_endian_format( $o_uuid, '-' );

            # print "332 get big endian uuid for $id is $id_be\n";
            $mapping = $xormon->linuxAgentMapping("$id_be");
          }
        }
      $agent_uuid = $mapping->{item_id} if defined $mapping->{item_id};
    };

    #architecture
    my %win_server_arch = (
        "item_id" => "$win_domain_uuid"."_$managedname",
        "label"   => $managedname,
        "hw_type" => "windows",
        "subsystem" => "server",
		"parents" => [$win_domain_uuid]
    );
    $win_server_arch{'agent_mapping'} = $agent_uuid if $agent_uuid;

    push @win_arch_arr, \%win_server_arch;
	push @all_server_arch, \%win_server_arch;

    if ( exists $$hyp_data_comp_act->{'MSFC_FibrePortNPIVAttributes'} ) {
		# CLASS: MSFC_FibrePortNPIVAttributes
        # "InstanceName","WWNN","WWPN"
        # "PCI\VEN_10DF&DEV_FE00&SUBSYS_FE0010DF&REV_02\4&ef75c45&0&00E6_0","32 0 0 0 201 122 127 90","16 0 0 0 201 122 127 90"
        # "PCI\VEN_10DF&DEV_FE00&SUBSYS_FE0010DF&REV_02\4&ef75c45&0&01E6_0","32 0 0 0 201 122 127 91","16 0 0 0 201 122 127 91"

       my @all_fc_arch = ();
       my @fc_adapter_wwnn = split /,/,(get_hyp_val( 'MSFC_FibrePortNPIVAttributes', 'WWNN', $hyp_data_comp_act ));
       my @fc_adapter_wwpn = split /,/,(get_hyp_val( 'MSFC_FibrePortNPIVAttributes', 'WWPN', $hyp_data_comp_act ));
       my @fc_adapter_name = split /,/,(get_hyp_val( 'MSFC_FibrePortNPIVAttributes', 'InstanceName', $hyp_data_comp_act ));

       for my $i (0 .. $#fc_adapter_name) {
		 my $InstanceName_hashed = Xormon::create_hash_key($fc_adapter_name[$i]);
		 my $hex_wwnn = join ':', map { sprintf("%02x", $_) } split /\s+/, $fc_adapter_wwnn[$i];
		 my $hex_wwpn = join ':', map { sprintf("%02x", $_) } split /\s+/, $fc_adapter_wwpn[$i];
		 my %win_fc_arch = (
		     "item_id" => "$win_domain_uuid"."_$managedname"."_$InstanceName_hashed",
             "label"   => $fc_adapter_name[$i],
             "hw_type" => "windows",
             "subsystem" => "fc",
			 "wwns"    => [$hex_wwnn,$hex_wwpn],
             "parents" => ["$win_domain_uuid"."_$managedname"]
         );
         push @all_fc_arch, \%win_fc_arch;
		 # print Dumper ("1410",\%win_fc_arch);
	   }
       push @win_arch_arr, @all_fc_arch if @all_fc_arch;
	}

    my $file_to_save = "$tmpdir/winarch_$win_domain_uuid"."_$managedname.json";
    if ( !Xormon::save_as_json( $file_to_save, \%win_server_arch ) ) {
      error( "Cannot save $file_to_save: " . __FILE__ . ":" . __LINE__ );
    }

    # new system all VMs in domain dir
    # it also holds file uuid->name of VMs

    if ( !-d "$wrkdir/$all_hyperv_VMs" ) {
      print "mkdir          : $host: $wrkdir/$all_hyperv_VMs\n" if $DEBUG;
      touch("$wrkdir/$all_hyperv_VMs");
      mkdir( "$wrkdir/$all_hyperv_VMs", 0755 ) || error( " Cannot mkdir $wrkdir/$all_hyperv_VMs: $!" . __FILE__ . ":" . __LINE__ ) && next;
    }

    if ( !-d "$wrkdir/$managedname" ) {
      print "mkdir          : $host:$managedname $wrkdir/$managedname\n" if $DEBUG;
      touch("$wrkdir/$managedname");
      mkdir( "$wrkdir/$managedname", 0755 ) || error( " Cannot mkdir $wrkdir/$managedname: $!" . __FILE__ . ":" . __LINE__ ) && next;
    }

    #    if ( !-l "$wrkdir/$serial" ) {    # uuid only
    #      print "ln -s          : $host:$managedname $wrkdir/$managedname $wrkdir/$serial \n" if $DEBUG;
    #      LoadDataModuleHyperV::touch("$wrkdir/$serial");
    #      symlink( "$wrkdir/$managedname", "$wrkdir/$serial" ) || error( " Cannot ln -s $wrkdir/$managedname $wrkdir/$serial: $!" . __FILE__ . ":" . __LINE__ ) && next;
    #    }

    # tohle asi nhradime jen touchnutim  jmena hosta, to je jen smluvene jmeno na posilani dat z windows
    #
    #if ( !-d "$wrkdir/$managedname/$host" ) {
    #  print "mkdir          : $host:$managedname $wrkdir/$managedname/$host\n" if $DEBUG;
    #  LoadDataModuleHyperV::touch("$wrkdir/$managedname/$host");
    #  mkdir( "$wrkdir/$managedname/$host", 0755 ) || error( " Cannot mkdir $wrkdir/$managedname/$host: $!" . __FILE__ . ":" . __LINE__ ) && next;
    #}

    $managed_ok = 1;
    @pool_list  = "";    # clean pool_list for each managed name
    if ( $managed_systems_exclude ne '' ) {
      @m_excl = split( /:/, $managed_systems_exclude );
      foreach $managedname_exl (@m_excl) {
        chomp($managedname_exl);
        if ( $managedname =~ m/^$managedname_exl$/ ) {
          $managed_ok = 0;
        }
      }
    }
    if ( $managed_ok == 0 ) {
      print "managed system : $host:$managedname is excluded in load.sh, continuing with the others ...\n" if $DEBUG;
      next;
    }
    my $vm_names = "";
    if ( exists $$hyp_data_comp_act->{'Msvm_ComputerSystem'} ) {
      $vm_names = get_hyp_val( 'Msvm_ComputerSystem', 'ElementName', $hyp_data_comp_act, 'Virtual Machine' );

      # print "1944 \$vm_names $vm_names\n";
      if ( $vm_names eq $UnDeF ) {    # maybe another language ?
        $vm_names = get_hyp_val( 'Msvm_ComputerSystem', 'ElementName', $hyp_data_comp_act, 'Виртуальная машина' );

        # print "1947 \$vm_names $vm_names\n";
      }
      if ( $vm_names eq $UnDeF ) {    # French Virtual Machine
        $vm_names = get_hyp_val( 'Msvm_ComputerSystem', 'ElementName', $hyp_data_comp_act, 'Ordinateur virtuel' );

        # print "1947 \$vm_names $vm_names\n";
      }
      print_hyperv_debug("---------- \$vm_names $vm_names\n") if $DEBUG == 2;

      prepare_vm_topo_and_capacity ();
    }

    @vm_view = split( ",", $vm_names );

    my @lpar_trans        = ();    # original array
    my @lpar_trans_new    = ();    # if there is new VM
    my @lpar_trans_renew  = ();    # if there is change in orig arr
    my $lpar_trans_change = 0;

    # lpar_trans.txt keeps names of all VMS that anytime has/had been registered under this server
    my $lpar_trans_name = "$wrkdir/$managedname/lpar_trans.txt";
    if ( -f "$lpar_trans_name" ) {
      open my $FH, "$lpar_trans_name" or error( "can't open $lpar_trans_name: $!" . __FILE__ . ":" . __LINE__ ) && return 0;
      @lpar_trans = <$FH>;
      close $FH;
    }

    # new system of tracking VM presence in hostsystem
    # for every hostsystem ( resourcepool too)
    # - open VM hosting file
    # - track every VM - active and also non-active
    # - save Vm hosting file
    # during cycle hold hosting info in an array

    my @hosting_arr = ();
    VM_hosting_read( \@hosting_arr, "$wrkdir/$managedname/VM_hosting.vmh" );

    %vm_name_uuid      = ();
    %vm_uuid_mac       = ();
    %vm_name_powerstat = ();
    %vm_uuid_mem       = ();
    %vm_name_vcpu      = ();
    my @cpu_cfg  = ();
    my @disk_cfg = ();
    my @vhd_list = ();

    my %vm_conf = (); # for VMs configuration
    my %vm_vhd_conf = (); # for vhd files
    my %conf = ();
    my @all_controller_arch = ();

    foreach my $each_vm (@vm_view) {

      next if $each_vm eq $UnDeF;

      # report if name contains "/" slash
      if ( $each_vm =~ /\// ) {
        error("VM name contains / $each_vm, this could cause problems! Rename is recomended.");
      }

      #  new lpar will be added to lpar_trans.txt
      my $test_atom    = "ITEM=ElementName=" . "\"" . $each_vm . "\"";
      my $each_vm_uuid = get_hyp_val( 'Msvm_ComputerSystem', 'Name', $hyp_data_comp_act, $test_atom );

      # print "1877 \$each_vm_uuid $each_vm_uuid \$each_vm $each_vm\n";
      if ( index( $each_vm_uuid, "," ) != -1 ) {
        ( $each_vm_uuid, undef ) = split( ",", $each_vm_uuid );    # in case 2 or more uuids returned
      }
      my $each_vm_name = $each_vm;
      my $each_vm_url  = $each_vm_name;

      if ( !defined $each_vm_uuid || $each_vm_uuid eq "" || !uuid_check($each_vm_uuid) ) {
        error( "Bad VM uuid in $wrkdir/$managedname: $!" . __FILE__ . ":" . __LINE__ ) && next;
      }
      if ( !defined $each_vm_name || $each_vm_name eq "" ) {
        error( "Bad VM name in $wrkdir/$managedname: $!" . __FILE__ . ":" . __LINE__ ) && next;
      }

      my $powerstate = get_hyp_val( 'Msvm_ComputerSystem', 'EnabledState', $hyp_data_comp_act, $test_atom );
      if ( exists $enabledstate{$powerstate} ) {
        $powerstate = $enabledstate{$powerstate};    # from system table
      }
      else {
        $powerstate = "UNKNOWN";
      }
      # skip not ON VMs for configuration because it is not in architecture
      if ( $powerstate ne "ON" ) {
         print "checking VM    : " . $each_vm_name. " is powered " . $powerstate . " Skip it.\n" if $DEBUG;
        next;
      }
      # print "checking VM    : " . $each_vm_name. " is powered " . $powerstate . "\n" if $DEBUG;

      # for new system, do not test possible uuid collision
      # prepare url name for install-html.sh
      $each_vm_url =~ s/([^A-Za-z0-9\+-_])/sprintf("%%%02X", ord($1))/seg;
      my $new_item = "$each_vm_name" . "," . "$each_vm_url";
      if ( !defined $vm_uuid_names{$each_vm_uuid} || $vm_uuid_names{$each_vm_uuid} ne $new_item ) {
        $vm_uuid_names{$each_vm_uuid} = $new_item;
        $change_vm_uuid_names++;
      }

      VM_hosting_update( \@hosting_arr, $each_vm_uuid, $command_unix );

      #  print "\@hosting_arr @hosting_arr\n";

      my $line_test = $each_vm_uuid;    # do not know if with or without name

      if ( ( defined $line_test ) && ( !uuid_check($line_test) ) ) {
        if ( defined $each_vm_name ) {
          error( "Bad VM uuid for VM:$each_vm_name in $wrkdir/$managedname: $!" . __FILE__ . ":" . __LINE__ ) && next;
        }
        else {
          error( "Bad VM uuid, undef Name in $wrkdir/$managedname: $!" . __FILE__ . ":" . __LINE__ ) && next;
        }
      }
      if ( !defined $line_test ) {
        if ( defined $each_vm_name ) {
          error( "Undefined VM uuid for VM:$each_vm_name in $wrkdir/$managedname: $!" . __FILE__ . ":" . __LINE__ ) && next;
        }
        else {
          error( "Undefined VM uuid nor Name in $wrkdir/$managedname: $!" . __FILE__ . ":" . __LINE__ ) && next;
        }
      }
      if ( !defined $each_vm_name ) {
        error( "Undefined VM name in $wrkdir/$managedname: $!" . __FILE__ . ":" . __LINE__ ) && next;
      }
      my $vm_uuid  = $line_test;
      my $line_upd = $line_test . "," . $each_vm_name;

      # there is no moref in hyperv
      my $vm_mo_ref_id = 'moref_' . $each_vm_name;
      if ( !defined $vm_mo_ref_id ) {
        error( "VM change ID   : not defined mo_ref for VM $each_vm_name " . __FILE__ . ":" . __LINE__ );
        next;
      }
      my $match = grep {/$line_test/} @lpar_trans;
      my ($arr_index) = grep { $lpar_trans[$_] =~ $line_test } 0 .. $#lpar_trans;
      if ( $match < 1 ) {
        push @lpar_trans_new, "$line_upd" . "," . $vm_mo_ref_id . "\n";
        print "VM change ID   : new registration in lpar_trans for $line_upd,$vm_mo_ref_id\n";
      }
      else {
        # print "VM test ID     : VM found index $arr_index in arr lpar_trans\n";
        if ( !defined $lpar_trans[$arr_index] ) {
          error( "VM change ID   : not defined $arr_index in arr lpar_trans, if persist, contact lpar2rrd support " . __FILE__ . ":" . __LINE__ );
        }
        else {
          my $lpar_trans_item = $lpar_trans[$arr_index];
          chomp $lpar_trans_item;
          ( my $uuid, undef, my $old_mo_ref_id ) = split( ",", $lpar_trans_item );
          if ( !defined $old_mo_ref_id ) {
            $old_mo_ref_id = "undefined";
          }
          if ( ( $old_mo_ref_id eq "undefined" ) || ( $old_mo_ref_id ne $vm_mo_ref_id ) ) {
            print "VM change ID   : VM $lpar_trans[$arr_index] changed (or had not set) mo_ref_Id to $vm_mo_ref_id\n";

            # remove all VM-uuid items
            @lpar_trans_renew = grep { $_ !~ $uuid } @lpar_trans;
            @lpar_trans       = @lpar_trans_renew;
            push @lpar_trans, "$line_upd" . "," . $vm_mo_ref_id . "\n";
            $lpar_trans_change++;
          }
        }
      }
	  # print "1535 --------------------- \$each_vm_name $each_vm_name \$line_test $line_test\n";

      $vm_name_uuid{"$each_vm_name"} = "$line_test";

#      my $powerstate = get_hyp_val( 'Msvm_ComputerSystem', 'EnabledState', $hyp_data_comp_act, $test_atom );
#      if ( exists $enabledstate{$powerstate} ) {
#        $powerstate = $enabledstate{$powerstate};    # from system table
#      }
#      else {
#        $powerstate = "UNKNOWN";
#      }
      $vm_name_powerstat{$each_vm} = $powerstate;

      # print "2106 ".$$hyp_data_comp_act->{'Msvm_ComputerSystem'}[0]."\n";
      if ( exists $$hyp_data_comp_act->{'Msvm_ComputerSystem'}
        && ( index( $$hyp_data_comp_act->{'Msvm_ComputerSystem'}[0], 'OnTimeInMilliseconds' ) > -1 ) )
      {

        my $OnTimeInMilliseconds = get_hyp_val( 'Msvm_ComputerSystem', 'OnTimeInMilliseconds', $hyp_data_comp_act, $test_atom );

        # print "2111 \$OnTimeInMilliseconds $OnTimeInMilliseconds\n";
        if ( defined $OnTimeInMilliseconds && $OnTimeInMilliseconds ne "" ) {
		   if ($OnTimeInMilliseconds =~ /,/) {
            Xormon::error("----------- \$OnTimeInMilliseconds $OnTimeInMilliseconds \$test_atom $test_atom probably 2 VMs with same name");
            ($OnTimeInMilliseconds,undef) = split(/,/,$OnTimeInMilliseconds);
          }
          $OnTimeInMilliseconds = int( $OnTimeInMilliseconds / 1000 );    # to be seconds
          my $days  = int( $OnTimeInMilliseconds / 86400 );
          my $hours = ( $OnTimeInMilliseconds / 3600 ) % 24;
          my $mins  = ( $OnTimeInMilliseconds / 60 ) % 60;
          my $secs  = ( $OnTimeInMilliseconds % 60 );
          $powerstate = "$days days " . sprintf( "%02d:%02d:%02d", $hours, $mins, $secs ) . "\n";
        }
      }

      # CLASS: Msvm_ProcessorSettingData
      # InstanceID|Limit|Reservation|VirtualQuantity|Weight
      # Microsoft:09672167-2837-4FFE-97D7-8163745E8AB3\b637f346-6a0e-4dec-af52-bd70cb80a21d\0|100000|0|1|100

      my $max_limit = "U";
      $max_limit = get_hyp_val( 'Msvm_ProcessorSettingData', 'Limit', $hyp_data_comp_act, $each_vm_uuid );
      if ( $max_limit ne $UnDeF ) {
        if ( index( $max_limit, "," ) != -1 ) {
          Xormon::error( "more data in \$max_limit $max_limit " . __FILE__ . ":" . __LINE__ );
          ( $max_limit, undef ) = split( ",", $max_limit );
        }
        $max_limit /= 1000;
      }

      my $numCpu = get_hyp_val( 'Msvm_ProcessorSettingData', 'VirtualQuantity', $hyp_data_comp_act, $each_vm_uuid );
      $vm_name_vcpu{$each_vm_name} = $numCpu;
      print_hyperv_debug("1799 \$each_vm_uuid $each_vm_uuid \$numCpu $numCpu\n") if $DEBUG == 2;

      my $cpuAllocation_reservation = get_hyp_val( 'Msvm_ProcessorSettingData', 'Reservation', $hyp_data_comp_act, $each_vm_uuid );
      $cpuAllocation_reservation /= 1000 if $cpuAllocation_reservation ne $UnDeF;

      my $cpu_weight = get_hyp_val( 'Msvm_ProcessorSettingData', 'Weight', $hyp_data_comp_act, $each_vm_uuid );

      # looking for MAC addr -> PermanentAddress
      # CLASS: Msvm_SyntheticEthernetPort
      # CreationClassName|DeviceID|Name|PermanentAddress|SystemCreationClassName|SystemName
      # Msvm_SyntheticEthernetPort|Microsoft:DD639889-6BC7-451E-AF48-FBAD2418F7E6|Ethernet Port|00155D01BB01|Msvm_ComputerSystem|3138F59F-11AD-46FB-951C-9C147C98896C

      $vm_uuid_mac{$each_vm_uuid} = $UnDeF;

      if ( exists $$hyp_data_comp_act->{'Msvm_SyntheticEthernetPort'} ) {
        my $mac_add = get_hyp_val( 'Msvm_SyntheticEthernetPort', 'PermanentAddress', $hyp_data_comp_act, $each_vm_uuid );
		my $mac_add_norm = "";
        # $vm_uuid_mac{$each_vm_uuid} =~ s/,/ /g;    # if there are more addresses
        foreach my $atom (split /,/, $mac_add) {
          # print "Atom: $atom\n";
		  my $atom_norm = $atom;
		  $atom_norm =~ s/(..)(?=.)/$1:/g;
		  if ($mac_add_norm eq "") {
            $mac_add_norm = $atom_norm;
		  }
		  else {
            $mac_add_norm .= ",$atom_norm";
		  }
        }
		$vm_uuid_mac{$each_vm_uuid} = $mac_add_norm;
      }

      my $dynamic_mem = get_hyp_val( 'Msvm_MemorySettingData', 'DynamicMemoryEnabled', $hyp_data_comp_act, $each_vm_uuid );

      my $heartbeat = $UnDeF;
      if ( exists $$hyp_data_comp_act->{'Msvm_HeartbeatComponent'} ) {
        $heartbeat = get_hyp_val( 'Msvm_HeartbeatComponent', 'StatusDescriptions', $hyp_data_comp_act, $each_vm_uuid );
      }
      my $timesync = $UnDeF;
      if ( exists $$hyp_data_comp_act->{'Msvm_TimeSyncComponent'} ) {
        $timesync = get_hyp_val( 'Msvm_TimeSyncComponent', 'StatusDescriptions', $hyp_data_comp_act, $each_vm_uuid );
      }
      my $vss_status = $UnDeF;
      if ( exists $$hyp_data_comp_act->{'Msvm_VssComponent'} ) {
        $vss_status = get_hyp_val( 'Msvm_VssComponent', 'StatusDescriptions', $hyp_data_comp_act, $each_vm_uuid );
      }
      $heartbeat  =~ s/,/ /g;
      $timesync   =~ s/,/ /g;
      $vss_status =~ s/,/ /g;

      my $guestFullName      = "";
      my $toolsRunningStatus = "";
      # print "1690 \$each_vm_uuid $each_vm_uuid\n";

      # CLASS: Msvm_Memory
      # "SystemName","BlockSize","NumberOfBlocks","Name"
      # "71ACA269-B7E0-42F7-BCB6-558E042B0CCB","1048576","8192","71ACA269-B7E0-42F7-BCB6-558E042B0CCB"
      # "71ACA269-B7E0-42F7-BCB6-558E042B0CCB","1048576","4096","71ACA269-B7E0-42F7-BCB6-558E042B0CCB"
      # "71ACA269-B7E0-42F7-BCB6-558E042B0CCB","1048576","4096","71ACA269-B7E0-42F7-BCB6-558E042B0CCB"
      # sometimes can be more than 1 line , in this case choose the biggest number

      my $BlockSize      = get_hyp_val( 'Msvm_Memory', 'BlockSize',      $hyp_data_comp_act, $each_vm_uuid );
      my $NumberOfBlocks = get_hyp_val( 'Msvm_Memory', 'NumberOfBlocks', $hyp_data_comp_act, $each_vm_uuid );
      if ( index( $BlockSize, "," ) ne -1 ) {
        my $max;
        my $index     = 0;
        my $max_index = 0;
        my @array     = split( ",", $NumberOfBlocks );
        for (@array) {
          if ( !$max || $_ > $max ) {
            $max       = $_;
            $max_index = $index;
          }
          $index++;
        }

        # print "max: $max index:$max_index $array[$max_index]\n";
        $NumberOfBlocks = $max;
        $BlockSize      = ( split( ",", $BlockSize ) )[$max_index];
        print "1907 \$NumberOfBlocks $NumberOfBlocks \$BlockSize $BlockSize \$each_vm_uuid $each_vm_uuid\n" if $DEBUG == 2;
      }
      my $storage_com = 0;
      if ( $BlockSize ne $UnDeF && $NumberOfBlocks ne $UnDeF ) {
        $storage_com = $BlockSize * $NumberOfBlocks / 1024 / 1024;
      }
      $vm_uuid_mem{$each_vm_uuid} = $storage_com;
      my $storage_total = $storage_com;
      $line = "$each_vm_name,$storage_total,$storage_com\n";
      push @disk_cfg, $line;

      # prepare hash for easy VM pick up (resourcepool)
      $vm_id_path{"$vm_mo_ref_id"} = "$wrkdir/$h_name/$vm_uuid.rrm";
      # print "filling vm_id_path{\"$vm_mo_ref_id\"} = \"$wrkdir/$h_name/$host/$vm_uuid.rrm\n";

      $vm_conf{$each_vm_uuid} = {
            'VM'  => $each_vm_name,
            'vCPU'          => $numCpu,
            'Reservation'  => $cpuAllocation_reservation,
            'Max_Limit'    => "$max_limit",
            'Weight'     => $cpu_weight,
            'Enabled_state_or_Uptime' => $powerstate,
            'HeartBeat' => $heartbeat,
			'MacAddr' => $vm_uuid_mac{$each_vm_uuid},
			'DynamicMem' => $dynamic_mem,
			'Memory' => $storage_com,
			'TimeSync' => $timesync,
			'Vss_Status' => $vss_status
      };
      $conf{"vm_$each_vm_uuid"} = { 
            'VM'  => $each_vm_name,
            'vCPU'          => $numCpu,
            'Reservation'  => $cpuAllocation_reservation,
            'Max_Limit'    => "$max_limit",
            'Weight'     => $cpu_weight,
            'Enabled_state_or_Uptime' => $powerstate,
            'HeartBeat' => $heartbeat,
			'MacAddr' => $vm_uuid_mac{$each_vm_uuid},
			'DynamicMem' => $dynamic_mem,
			'Memory' => $storage_com * 1024 * 1024,
			'wwns' => $vm_topo_and_capacity{$each_vm_uuid}{disk_unique_id},
			'Volume_total' => $vm_topo_and_capacity{$each_vm_uuid}{volume_total},
			'Volume_free' => $vm_topo_and_capacity{$each_vm_uuid}{volume_free},
			'Volume_used' => $vm_topo_and_capacity{$each_vm_uuid}{volume_used},
			'Volume_percent' => $vm_topo_and_capacity{$each_vm_uuid}{volume_percent},
			'TimeSync' => $timesync,
			'Vss_Status' => $vss_status
      };

      my $line = $each_vm_name . "," . $numCpu . "," . $cpuAllocation_reservation . "," . $max_limit . "," . $cpu_weight . "," . $powerstate . "," . $heartbeat . "," . $vm_uuid_mac{$each_vm_uuid} . "," . $dynamic_mem . "," . $storage_com . "," . $timesync . "," . $vss_status . "," . "comment_$each_vm_uuid" . "\n";
      push @cpu_cfg, $line;


      my $vhd_path = get_hyp_val( 'Msvm_StorageAllocationSettingData', 'HostResource', $hyp_data_comp_act, $each_vm_uuid );
      print_hyperv_debug("1780 hyp2rrd.pl for \$each_vm_uuid $each_vm_uuid \$vhd_path $vhd_path\n") if $DEBUG == 2;

      # my @vhd_path_array = split( /\)/,$vhd_path); # do not know why this )
      my @vhd_path_array = split( /,/, $vhd_path );

      #                                   HostResource                                    InstanceID
      # raw line example: Hard Disk Image|(E:\Export\XoruX\Virtual Hard Disks\XoruX.vhdx)|Microsoft:143E4B15-1E45-4D7B-B352-ECE54359A778\83F8638B-8DCA-4152-9EDA-2CA8B33039B4\0\0\L
      my $instance_vhd = get_hyp_val( 'Msvm_StorageAllocationSettingData', 'InstanceId', $hyp_data_comp_act, $each_vm_uuid );
      print_hyperv_debug("1787 hyp2rrd.pl for \$each_vm_uuid $each_vm_uuid \$instance_vhd $instance_vhd \@vhd_path_array @vhd_path_array\n") if $DEBUG == 2;
      my @instance_vhd_array = split /,/, $instance_vhd;

      # can be more than 1 e.g.
      # (C:\Users\netadmin\Desktop\XP\Virtual Hard Disks\WinXP.vhdx)   (C:\Windows\system32\vmguest.iso)

      my $vhd_inx = 0;
	     
      foreach (@vhd_path_array) {
        my $vhd_path_line = $_;
        my $item_ide = "";

        # $vhd_path_line .= ")";
        $vhd_path_line =~ s/^\s+//;
        $vhd_path_line =~ s/^,//;     # second and other atoms have it

        # find controller type
        my $class      = 'Msvm_IDEController';
        my $i          = 0;
        my $controller = "";
        my $location   = " ";
		my %controller_arch_double = ();
        print_hyperv_debug("1804 go for IDEController\n") if $DEBUG == 2;

        # Microsoft:83F8638B-8DCA-4152-9EDA-2CA8B33039B4\0,IDE Controller 0,5,37,3138F59F-11AD-46FB-951C-9C147C98896C,1525161659
        while ( defined $$hyp_data_comp_act->{$class}[$i] ) {
          my $hyp_line = $$hyp_data_comp_act->{$class}[$i];
          $hyp_line =~ s/\"//g;
          $i++;
          next                                              if $hyp_line !~ "$each_vm_uuid";
          print_hyperv_debug("1809 hyp2rrd.pl $hyp_line\n") if $DEBUG == 2;
          my @item_arr = split( /,/, $hyp_line );
          $item_ide = $item_arr[0];
          $item_ide = ( split( /:/, $item_ide ) )[1];
#		  $item_ide =~ s/\\/_/g;
          print_hyperv_debug("1817 ,,,,,,,,,,,,,,,,, \$instance_vhd_array[$vhd_inx] $instance_vhd_array[$vhd_inx] \$item_ide $item_ide\n") if $DEBUG == 2;

          if ( $instance_vhd_array[$vhd_inx] =~ /\Q$item_ide\E/ ) {
			$item_ide =~ s/\\/_/g;
            $controller = $item_arr[1];
            $location   = ( split /\\/, $instance_vhd_array[$vhd_inx] )[-2];
			if (! exists $controller_arch_double{"vm_$each_vm_uuid"."_$item_ide"}) {
		      my %controller_arch = (
		        "item_id" => "vm_$each_vm_uuid"."_$item_ide",
                "label"   => $item_arr[1],
                "hw_type" => "windows",
                "subsystem" => "controller",
                "parents" => ["$win_domain_uuid"."_$managedname","vm_$each_vm_uuid"]
              );
              push @all_controller_arch, \%controller_arch;
              $conf{"vm_$each_vm_uuid"."_$item_ide"} = { 
                'Controller' => $controller,
                'Location'   => $location,
		        'Path' => $vhd_path_line
              };
			}
			$controller_arch_double{"vm_$each_vm_uuid"."_$item_ide"} = $item_arr[1];
		    # print Dumper ("1889",\%controller_arch);
          }
        }

        # if not IDE controller try SCSI
        if ( $controller eq "" ) {
          my $class = 'Msvm_SCSIProtocolController';
          my $i     = 0;
          print_hyperv_debug("1829 go for SCSI Controller\n") if $DEBUG == 2;

          # "Microsoft:C3A13785-9C34-449F-AFDF-3F5174FFB28B\0","SCSI Controller","5","3138F59F-11AD-46FB-951C-9C147C98896C,1525161659"
          while ( defined $$hyp_data_comp_act->{$class}[$i] ) {
            my $hyp_line = $$hyp_data_comp_act->{$class}[$i];
            $hyp_line =~ s/\"//g;
            $i++;
            next                                              if $hyp_line !~ "$each_vm_uuid";
            print_hyperv_debug("1835 hyp2rrd.pl $hyp_line\n") if $DEBUG == 2;
            my @item_arr = split( /,/, $hyp_line );
            $item_ide = $item_arr[0];
            $item_ide = ( split( /:/, $item_ide ) )[1];
#			$item_ide =~ s/\\/_/g;
            print_hyperv_debug("1839 ,,,,,,,,,,,,,,,,, \$instance_vhd_array[$vhd_inx] $instance_vhd_array[$vhd_inx] \$item_ide $item_ide\n") if $DEBUG == 2;

            if ( $instance_vhd_array[$vhd_inx] =~ /\Q$item_ide\E/ ) {
			  $item_ide =~ s/\\/_/g;
              $controller = $item_arr[1];
              $location   = ( split /\\/, $instance_vhd_array[$vhd_inx] )[-2];
		      my %controller_arch = (
		        "item_id" => "vm_$each_vm_uuid"."_$item_ide",
                "label"   => $item_arr[1],
                "hw_type" => "windows",
                "subsystem" => "controller",
                "parents" => ["$win_domain_uuid"."_$managedname","vm_$each_vm_uuid"]
              );
              push @all_controller_arch, \%controller_arch;
              $conf{"vm_$each_vm_uuid"."_$item_ide"} = { 
                'Controller' => $controller,
                'Location'   => $location,
		        'Path' => $vhd_path_line
              };
		      # print Dumper ("1889",\%controller_arch);
            }
          }
        }

        print_hyperv_debug("1846 hyp2rrd.pl $instance_vhd_array[$vhd_inx]\n") if $DEBUG == 2;
        $line = $each_vm_name . "," . $controller . "," . $location . "," . $vhd_path_line . "\n";
        push @vhd_list, $line;

		$vm_vhd_conf{"$each_vm_name"."_"."$vhd_inx"} = {
          'VM'  => $each_vm_name,
          'Controller' => $controller,
          'Location'   => $location,
		  'Path' => $vhd_path_line
        };
        $vhd_inx++;
      }
    }
    # architecture controller adapters save
	if (@all_controller_arch) {
      my $file_to_save = "$tmpdir/winarch_controller_"."$win_domain_uuid"."_$managedname".".json";
      if ( !Xormon::save_as_json( $file_to_save, \@all_controller_arch ) ) {
        error( "Cannot save $file_to_save: " . __FILE__ . ":" . __LINE__ );
      }
	  # print Dumper ("1948",@all_controller_arch);
	  my $rc = $xormon->saveArchitectureAgent(\@all_controller_arch);
	  # status code
	  if ($rc eq "401") {
	    Xormon::error("1952 Unauthorized");
	    # return ();
	  } elsif ($rc ne "201" ) {
	    Xormon::error("Error 1955 \$rc $rc $win_domain_uuid $managedname");
	    # print Dumper ("1955",@all_controller_arch);
	    print Dumper ("1956",$all_controller_arch[0]);
	    # return ();
	  }
	  else {
	    # print "1960 seems to be ok \$rc $rc\n";
	  }
	}
    # configuration
    if (%vm_conf) {
      #$conf{"$win_domain_uuid"."_$managedname"}{VM_CONF} = encode_json(\%vm_conf);
      # print Dumper ("1658",\%conf);
	}
    if (%vm_vhd_conf) {
	  #$conf{"$win_domain_uuid"."_$managedname"}{VM_VHD_CONF} = encode_json(\%vm_vhd_conf);
      # print Dumper ("1662",\%conf);	
	} 
    #save configuration
    if (%conf) {
      # print Dumper ("1849",\%conf);
      my $rc = $xormon->saveConfJSON(\%conf);
      # status code
      if ($rc eq "401") {
        Xormon::error("1853 Unauthorized");
        # return ();
      } elsif ($rc ne "201" ) {
        Xormon::error("Error 1856 \$rc $rc");
        print Dumper ("1856",\%conf);
        # return ();
      }
      else {
        # print "1861 seems to be ok \$rc $rc\n";
      }
    }

    %conf = ();

    # for new system, if change in VM then save
    if ($change_vm_uuid_names) {
      open my $FH, '>:encoding(UTF-8)', "$vm_uuid_names_file" or error( "can't open $vm_uuid_names_file: $!" . __FILE__ . ":" . __LINE__ ) && return 0;
      binmode( $FH, ":utf8" );
      my ( $k, $v );

      # Write key/value pairs from %vm_uuid_names to file, joined by ':'
      while ( ( $k, $v ) = each %vm_uuid_names ) {
        print $FH "$k" . "," . "$v\n";

        # print "2179 vm_uuid_names written: $k" . "," . "$v\n";
      }
      close $FH;
      print "all_vm_uuid    : changed content has been written\n";
    }

    VM_hosting_write( \@hosting_arr, "$wrkdir/$managedname/VM_hosting.vmh", $command_unix );

    # there can be new VM, or VM can possibly change ID

    if ($lpar_trans_change) {    # changed Id > rewrite file

      open my $FH, ">$lpar_trans_name" or error( "can't open $lpar_trans_name: $!" . __FILE__ . ":" . __LINE__ ) && return 0;
      foreach my $new_line (@lpar_trans) {
        chomp($new_line);
        print $FH $new_line . "\n";
      }
      close $FH;
    }

    if ( @lpar_trans_new > 0 ) {    # just add new VM
      open my $FH, ">>$lpar_trans_name" or error( "can't open $lpar_trans_name: $!" . __FILE__ . ":" . __LINE__ ) && return 0;
      foreach my $new_line (@lpar_trans_new) {
        chomp($new_line);
        print $FH $new_line . "\n";
      }
      close $FH;
    }

    my $cpu_cores = $UnDeF;
#    if ( exists $$hyp_data_comp_act->{'Win32_PerfRawData_HvStats_HyperVHypervisorLogicalProcessor'} ) {
#      $cpu_cores = get_hyp_val( 'Win32_PerfRawData_HvStats_HyperVHypervisorLogicalProcessor', 'Name', $hyp_data_comp_act );    # example Hv LP 3,Hv LP 2,Hv LP 1,Hv LP 0,_Total
#    }
#    $c_cores = $cpu_cores =~ tr/,//; # is global # count number of commas
                                                                                                                               # print  "1959 \$cpu_cores $cpu_cores\n";

    # in case of standalone windows
#    if ( $cpu_cores eq $UnDeF ) {
#      if ( exists $$hyp_data_comp_act->{'Win32_ComputerSystem'} ) {
#        $c_cores = get_hyp_val( 'Win32_ComputerSystem', 'NumberOfLogicalProcessors', $hyp_data_comp_act );    #Logical
#      }
#      else {
#        # $c_cores = get_hyp_val( 'Win32_Processor', 'NumberOfCores', $hyp_data_comp_act );
#        $c_cores = get_hyp_val( 'Win32_Processor', 'NumberOfLogicalProcessors', $hyp_data_comp_act );
#
#        #  print "2766 \$vm_vCPU[0] $vm_vCPU[0] standalone windows\n";
#      }    # for W2008 can be like 8,8
#      if ( index( $c_cores, "," ) > -1 ) {
#        ( $c_cores, undef ) = split( ",", $c_cores );
#      }
#    }

     $c_cores  = get_hyp_val( 'Win32_Processor', 'NumberOfCores', $hyp_data_comp_act );
     $log_proc = get_hyp_val( 'Win32_Processor', 'NumberOfLogicalProcessors', $hyp_data_comp_act );

     $cpu_cores = 0;
	 my $tot = 0;
     foreach my $number (split /,/, $c_cores) {
       $tot += $number;
	   $cpu_cores += 1;
     }
	 $c_cores  = $tot;
	 $tot = 0;
     foreach my $number (split /,/, $log_proc) {
       $tot += $number;
     }
	 $log_proc = $tot;

      #  print "2074 \$c_cores $c_cores \$log_proc $log_proc \$cpu_cores $cpu_cores\n";
      # for W2008 can be like 8,8
#     if ( index( $c_cores, "," ) > -1 ) {
#        ( $c_cores, undef ) = split( ",", $c_cores );
#     }
    

    my $res_ret = FormatResults(@cpu_cfg);

    # print STDERR "1714 hyp2rrd.pl \$res_ret $res_ret \@cpu_cfg @cpu_cfg\n";

    # print VMs info if there are some VMs
    my $cpu_file = "$wrkdir/$managedname/cpu.html";

    #    if (scalar @cpu_cfg) {
    open my $FHcpu, '>:encoding(UTF-8)', "$cpu_file" or error( "can't open $cpu_file: $!" . __FILE__ . ":" . __LINE__ ) && return 0;
    binmode( $FHcpu, ":utf8" );

    #            <TH align=\"center\" class=\"sortable\" valign=\"center\">&nbsp;&nbsp;&nbsp;OS&nbsp;&nbsp;&nbsp;</TH>
    #            <TH align=\"center\" class=\"sortable\" valign=\"center\">&nbsp;&nbsp;&nbsp;toolsStatus&nbsp;&nbsp;&nbsp;</TH>

    print $FHcpu "<BR><CENTER><TABLE class=\"tabconfig tablesorter\"><!cores:$c_cores>\n";    # max CPU cores hidden here
    print $FHcpu "<thead><TR> <TH class=\"sortable\" valign=\"center\">VM&nbsp;&nbsp;&nbsp;</TH>
		  	<TH align=\"center\" class=\"sortable\" valign=\"center\">&nbsp;&nbsp;&nbsp;vCPU&nbsp;&nbsp;</TH>
			  <TH align=\"center\" class=\"sortable\" valign=\"center\">&nbsp;&nbsp;&nbsp;Reservation %&nbsp;&nbsp;</TH>
  			<TH align=\"center\" class=\"sortable\" valign=\"center\">&nbsp;&nbsp;&nbsp;Max Limit %&nbsp;&nbsp;</TH>
	  		<TH align=\"center\" class=\"sortable\" valign=\"center\">&nbsp;&nbsp;&nbsp;Weight (0-10000)&nbsp;&nbsp;</TH>
		  	<TH align=\"center\" class=\"sortable\" valign=\"center\">&nbsp;&nbsp;&nbsp;EnabledState or Uptime&nbsp;&nbsp;</TH>
        <TH align=\"center\" class=\"sortable\" valign=\"center\">&nbsp;&nbsp;&nbsp;HeartBeat&nbsp;&nbsp;</TH>
  			<TH align=\"center\" class=\"sortable\" valign=\"center\">&nbsp;&nbsp;&nbsp;MAC addr&nbsp;&nbsp;</TH>
        <TH align=\"center\" class=\"sortable\" valign=\"center\">&nbsp;&nbsp;&nbsp;DynamicMem&nbsp;&nbsp;</TH>
		  	<TH align=\"center\" class=\"sortable\" valign=\"center\">&nbsp;&nbsp;&nbsp;Time Sync&nbsp;&nbsp;</TH>
        <TH align=\"center\" class=\"sortable\" valign=\"center\">&nbsp;&nbsp;&nbsp;Vss status&nbsp;&nbsp;</TH>
  			</TR></thead><tbody>\n";
    if ( scalar @cpu_cfg ) {
      print $FHcpu "$res_ret";
    }
    print $FHcpu "</tbody></TABLE></CENTER><BR><BR>\n";
    close $FHcpu;

    #    }
    #    else {
    #      unlink $cpu_file if (-f $cpu_file);
    #    }

    # CLASS: Win32_NetworkAdapterConfiguration where IPEnabled='True'
    # "Description","DHCPEnabled","DHCPServer","DNSHostName","IPAddress","MACAddress","ServiceName","SettingID"
    # "Microsoft Failover Cluster Virtual Adapter","False",,"hvnode01","169.254.2.246 fe80::fd1f:7e9e:5894:87e","02:66:3A:56:2D:D5","Netft","{06DF9D69-2654-44C3-B5D3-DE25FD09D96F}"
    # "Hyper-V Virtual Ethernet Adapter","True","10.22.88.10","hvnode01","10.22.88.102 10.22.88.100 fe80::70df:4be7:df12:2595","00:50:56:9C:79:E0","VMSMP","{510E9C58-FEDD-436C-A3ED-001433970ABC}"
    if ( exists $$hyp_data_comp_act->{"Win32_NetworkAdapterConfiguration where IPEnabled='True'"} ) {

      # print Dumper $$hyp_data_comp_act->{"Win32_NetworkAdapterConfiguration where IPEnabled='True'"};
      # print "2059 Win32_NetworkAdapterConfiguration\n";
      # problem: can be adapter without MAC address, must be addedd for following script
      # "WireGuard Tunnel #2","False",,"DESKTOP-O79DK45","10.11.12.101",,"wintun","{41F8ADFF-E68B-68DA-E41A-B233337FD3BF}"
      # there can be same Mac addresses ?!
      #my %used_macaddr = ();
      my $i = 0;
      @cpu_cfg = ();
      my %adapters = ();
      my $mac_address = "";
      my %conf = ();
	  my %architecture = ();
	  my @all_net_arch = ();

      while ( defined $$hyp_data_comp_act->{"Win32_NetworkAdapterConfiguration where IPEnabled='True'"}[$i] ) {
        my $hyp_line = $$hyp_data_comp_act->{"Win32_NetworkAdapterConfiguration where IPEnabled='True'"}[$i];
		$hyp_line =~ s/\"//g;

        # print "2284 \$hyp_line $hyp_line\n";
        ( my $at1, my $at2, my $at3, my $at4, my $at5, my $at6, my $at7, my $at8, undef ) = split( ",", $hyp_line );
        if ( $at1 eq "Description" ) {
          $i++;
          next;
        }

        $at6 = "not defined" if $at6 eq "";

        # print "2390 $at1,$at2,$at3,$at4,$at5,$at6,$at7,$at8\n";
        push @cpu_cfg, "$at1,$at3,$at4,$at5,$at6,$at7,$at8\n";
#        $at8 =~ s/\{//;
#		$at8 =~ s/\}//;

        $adapters{$i} = {
			'Description'  => $at1,
			'DHCPServer'   => $at3,
			'DNSHostName'  => $at4,
			'IPAddress'    => $at5,
			'MACAddress'   => $at6,
			'ServiceName'  => $at7,
			'SettingID'    => $at8
		};
		$at8 =~ s/\{//;
		$at8 =~ s/\}//;
		$conf{"$win_domain_uuid"."_$managedname"."_$at8"} = {
			'Description'  => $at1,
			'DHCPServer'   => $at3,
			'DNSHostName'  => $at4,
			'IPAddress'    => $at5,
			'MACAddress'   => $at6,
			'ServiceName'  => $at7,
			'SettingID'    => $at8
		};
		my %architecture = (
		     "item_id" => "$win_domain_uuid"."_$managedname"."_$at8",
             "label"   => $at1,
             "hw_type" => "windows",
             "subsystem" => "net_adapter",
             "parents" => ["$win_domain_uuid"."_$managedname"]
        );
        push @all_net_arch, \%architecture;
		 # print Dumper ("2120",\%architecture);

		$mac_address .= "$at6,";
        #        if ($at6 eq "") {
        #          $at6 = "\"MacAddress$i\"";
        #          $$hyp_data_comp_act->{"Win32_NetworkAdapterConfiguration where IPEnabled='True'"}[$i] = "$at1,$at2,$at3,$at4,$at5,\"MacAddress$i\",$at7";
        #          # print "2288 \$hyp_line $hyp_line\n";
        #        }
        #        if (exists $used_macaddr{$at6}) {
        #          print "same mac addr  : $at6\n";
        #          $at6 =~ s/\"$/x$i\"/;
        #          $$hyp_data_comp_act->{"Win32_NetworkAdapterConfiguration where IPEnabled='True'"}[$i] = "$at1,$at2,$at3,$at4,$at5,$at6,$at7";
        #        }
        #        $used_macaddr{$at6} = 1;
        $i++;
      }
	  #my %conf = ();
	  $conf{"$win_domain_uuid"."_$managedname"}{version} = $agent_version;
	  $conf{"$win_domain_uuid"."_$managedname"}{ip_address} = $client_address if defined $client_address && $client_address ne "";
      if (%adapters) {
        #$conf{"$win_domain_uuid"."_$managedname"}{ADAPTERS} = encode_json(\%adapters);
        # print Dumper ("1789",\%conf);
	  }
	  if ($mac_address) {
        $mac_address =~ s/\"//g;
		$mac_address = substr $mac_address, 0, -1;
        $conf{"$win_domain_uuid"."_$managedname"}{mac_address} = $mac_address;
		# print "2082,$mac_address\n";
	  }

      # architecture NET adapters save
	  if (@all_net_arch) {
	    # print Dumper ("2152",@all_net_arch);
	    my $rc = $xormon->saveArchitectureAgent(\@all_net_arch);
	    # status code
	    if ($rc eq "401") {
	      Xormon::error("2156 Unauthorized");
	      # return ();
	    } elsif ($rc ne "201" ) {
	      Xormon::error("Error 2159 \$rc $rc");
	      print Dumper ("2159",@all_net_arch);
	      # return ();
	    }
	    else {
	      # print "2164 seems to be ok \$rc $rc\n";
	    }
	  }
      #save configuration
      if (%conf) {
        # print Dumper ("2024",\%conf);
        my $rc = $xormon->saveConfJSON(\%conf);
        # status code
        if ($rc eq "401") {
          Xormon::error("2028 Unauthorized");
          # return ();
        } elsif ($rc ne "201" ) {
          Xormon::error("Error 2031 \$rc $rc");
          print Dumper ("2031",\%conf);
          # return ();
        }
        else {
          # print "2036 seems to be ok \$rc $rc\n";
        }
      }


      #      # print Dumper $$hyp_data_comp_act->{"Win32_NetworkAdapterConfiguration where IPEnabled='True'"};
      #      # problem: if there are more adapters, test of MACAddress, how many of them
      #      my $mac_adrs  = get_hyp_val( "Win32_NetworkAdapterConfiguration where IPEnabled='True'", 'MACAddress', $hyp_data_comp_act );
      #      my @mac_adrs_list = split(",",$mac_adrs);
      #      # print "2283 \$mac_adrs $mac_adrs\n";
      #      @cpu_cfg = ();
      #      foreach my $MACAddress (@mac_adrs_list) {
      #        my $adapter     = get_hyp_val( "Win32_NetworkAdapterConfiguration where IPEnabled='True'", 'Description', $hyp_data_comp_act, $MACAddress );
      #        my $DHCPServer  = get_hyp_val( "Win32_NetworkAdapterConfiguration where IPEnabled='True'", 'DHCPServer', $hyp_data_comp_act, $MACAddress );
      #        my $DNSHostName = get_hyp_val( "Win32_NetworkAdapterConfiguration where IPEnabled='True'", 'DNSHostName', $hyp_data_comp_act, $MACAddress );
      #        my $IPAddress   = get_hyp_val( "Win32_NetworkAdapterConfiguration where IPEnabled='True'", 'IPAddress', $hyp_data_comp_act, $MACAddress );
      #        # my $MACAddress  = get_hyp_val( "Win32_NetworkAdapterConfiguration where IPEnabled='True'", 'MACAddress', $hyp_data_comp_act );
      #        print_hyperv_debug("2065 \$MACAddress $MACAddress \$adapter $adapter\n") if $DEBUG == 2;
      #        my $ServiceName = get_hyp_val( "Win32_NetworkAdapterConfiguration where IPEnabled='True'", 'ServiceName', $hyp_data_comp_act, $MACAddress );
      #        my $SettingID   = get_hyp_val( "Win32_NetworkAdapterConfiguration where IPEnabled='True'", 'SettingID', $hyp_data_comp_act, $MACAddress );
      #
      #        my $line = $adapter .",". $DHCPServer .",". $DNSHostName .",". $IPAddress .",". $MACAddress .",". $ServiceName .",". $SettingID . "\n";
      #        push @cpu_cfg,$line;
      #      }
      $res_ret = FormatResults(@cpu_cfg);
      my $file_name = "$wrkdir/$managedname/NetworkAdapterConfiguration.html";
      open my $FHnet, '>:encoding(UTF-8)', "$file_name" or error( "can't open $file_name : $!" . __FILE__ . ":" . __LINE__ ) && return 0;
      binmode( $FHnet, ":utf8" );

      print $FHnet "<BR><CENTER><TABLE class=\"tabconfig tablesorter\">";
      print $FHnet "<thead><TR> <TH class=\"sortable\" valign=\"center\">Description&nbsp;&nbsp;&nbsp;</TH>
        <TH align=\"center\" class=\"sortable\" valign=\"center\">&nbsp;&nbsp;&nbsp;DHCPServer&nbsp;&nbsp;</TH>
  			<TH align=\"center\" class=\"sortable\" valign=\"center\">&nbsp;&nbsp;&nbsp;DNSHostName&nbsp;&nbsp;</TH>
	  		<TH align=\"center\" class=\"sortable\" valign=\"center\">&nbsp;&nbsp;&nbsp;IPAddress&nbsp;&nbsp;</TH>
		  	<TH align=\"center\" class=\"sortable\" valign=\"center\">&nbsp;&nbsp;&nbsp;MACAddress&nbsp;&nbsp;</TH>
  			<TH align=\"center\" class=\"sortable\" valign=\"center\">&nbsp;&nbsp;&nbsp;ServiceName&nbsp;&nbsp;</TH>
	  		<TH align=\"center\" class=\"sortable\" valign=\"center\">&nbsp;&nbsp;&nbsp;SettingID&nbsp;&nbsp;</TH>
  			</TR></thead><tbody>\n";
      print $FHnet "$res_ret";

      print $FHnet "</tbody></TABLE></CENTER><BR><BR>\n";
      close $FHnet;
    }

    # licensing
    # CLASS: SoftwareLicensingProduct where ApplicationID='55c92734-d682-4d71-983e-d6ec3f16059f' AND PartialProductKey IS NOT NULL
    # "Description","LicenseStatus","PartialProductKey"
    # "Windows(R) Operating System, RETAIL channel","1","8HVX7"

    my $licensestatus = "";
    if ( exists $$hyp_data_comp_act->{"SoftwareLicensingProduct where ApplicationID='55c92734-d682-4d71-983e-d6ec3f16059f' AND PartialProductKey IS NOT NULL"} ) {
      $licensestatus = get_hyp_val( "SoftwareLicensingProduct where ApplicationID='55c92734-d682-4d71-983e-d6ec3f16059f' AND PartialProductKey IS NOT NULL", 'LicenseStatus', $hyp_data_comp_act );
    }
    my %lic_statuses = (
      "0" => "Unlicensed",
      "1" => "Licensed",
      "2" => "Out-Of-Box Grace Period",
      "3" => "Out-Of-Tolerance Grace Period",
      "4" => "Non-Genuine Grace Period",
      "5" => "Notification",
      "6" => "Extended Grace"
    );
    if ( exists $lic_statuses{$licensestatus} ) {
      $licensestatus = $lic_statuses{$licensestatus};
    }
    else {
      $licensestatus = "unknown";
    }

    my $LastBootUpTime = "";
    my $uptime         = "";

    if ( index( $$hyp_data_comp_act->{'Win32_OperatingSystem'}[0], 'LastBootUpTime' ) > -1 ) {
      $LastBootUpTime = get_hyp_val( 'Win32_OperatingSystem', 'LastBootUpTime', $hyp_data_comp_act );
      $LastBootUpTime = "" if ( !defined $LastBootUpTime or $LastBootUpTime eq $UnDeF );

      if ( index( $LastBootUpTime, ":" ) > -1 ) {    # ciminstance date format
                                                     # $hyperv_time = str2time( $hyperv_time );
        $uptime = time() - str2time($LastBootUpTime);

        my $days  = int( $uptime / 86400 );
        my $hours = ( $uptime / 3600 ) % 24;
        my $mins  = ( $uptime / 60 ) % 60;
        my $secs  = ( $uptime % 60 );
        $uptime = "$days days " . sprintf( "%02d:%02d:%02d", $hours, $mins, $secs );
      }
      else {
        if ( $LastBootUpTime ne "" ) {
          $LastBootUpTime =~ s/\.\d*//;
          my @arr = unpack '(a2)*', $LastBootUpTime;
          my ( $century, $year, $month, $day, $hour, $min, $sec ) = unpack '(a2)*', $LastBootUpTime;
          $uptime = time() - timelocal( $sec, $min, $hour, $day, $month - 1, $century . $year );

          # print "2500 $sec,$min,$hour,$day,$month-1,".$century.$year." \$uptime $uptime time ".time()."\n";
          my $days  = int( $uptime / 86400 );
          my $hours = ( $uptime / 3600 ) % 24;
          my $mins  = ( $uptime / 60 ) % 60;
          my $secs  = ( $uptime % 60 );

          # $uptime = "$days days " . sprintf( "%02d:%02d:%02d", $hours, $mins, $secs ) . "\n";
          $uptime = "$days days " . sprintf( "%02d:%02d:%02d", $hours, $mins, $secs );
        }
      }
    }

    ### not for standalone workstation
    # print "2160 \$host_memorySize $host_memorySize\n";
    if ( exists $$hyp_data_comp_act->{'Msvm_VirtualSystemManagementServiceSettingData'} ) {
      my $InstanceID          = get_hyp_val( 'Msvm_VirtualSystemManagementServiceSettingData', 'InstanceID',          $hyp_data_comp_act );
      my $CurrentWWNN         = get_hyp_val( 'Msvm_VirtualSystemManagementServiceSettingData', 'CurrentWWNNAddress',  $hyp_data_comp_act );
      my $MinMacAddress       = get_hyp_val( 'Msvm_VirtualSystemManagementServiceSettingData', 'MinimumMacAddress',   $hyp_data_comp_act );
	  $MinMacAddress =~ s/(..)(?=.)/$1:/g;
      my $MaxMacAddress       = get_hyp_val( 'Msvm_VirtualSystemManagementServiceSettingData', 'MaximumMacAddress',   $hyp_data_comp_act );
	  $MaxMacAddress =~ s/(..)(?=.)/$1:/g;
      my $MinWWPNAddress      = get_hyp_val( 'Msvm_VirtualSystemManagementServiceSettingData', 'MinimumWWPNAddress',  $hyp_data_comp_act );
      my $MaxWWPNAddress      = get_hyp_val( 'Msvm_VirtualSystemManagementServiceSettingData', 'MaximumWWPNAddress',  $hyp_data_comp_act );
      my $NumaSpanningEnabled = get_hyp_val( 'Msvm_VirtualSystemManagementServiceSettingData', 'NumaSpanningEnabled', $hyp_data_comp_act );
      $InstanceID =~ s/Microsoft://;

      my $cs_caption        = get_hyp_val( 'Win32_OperatingSystem',       'Caption',           $hyp_data_comp_act );
      my $cs_version        = get_hyp_val( 'Win32_OperatingSystem',       'Version',           $hyp_data_comp_act );
      my $IdentifyingNumber = get_hyp_val( 'Win32_ComputerSystemProduct', 'IdentifyingNumber', $hyp_data_comp_act );
      if ( !defined $IdentifyingNumber ) {
        $IdentifyingNumber = "";
      }
      my %licence = ();
      $licence{1} = {
            'InstanceID'  => $InstanceID,
            'OS'          => $cs_caption,
            'OS_version'  => $cs_version,
            'LastBoot'    => "$LastBootUpTime\n$uptime",
            'License'     => $licensestatus,
            'Cores'       => $c_cores,
            'CurrentWWNN' => $CurrentWWNN,
			'Min_MacAddress' => $MinMacAddress,
			'Max_MacAddress' => $MaxMacAddress,
			'Min_WWPNAddress' => $MinWWPNAddress,
			'Max_WWPNAddress' => $MaxWWPNAddress,
			'Numa_Spanning_Enabled' => $NumaSpanningEnabled,
			'IdentifyingNumber' => $IdentifyingNumber
      };
	  my %conf = ();
      if (%licence) {
#        $conf{"$win_domain_uuid"."_$managedname"}{LICENCE_MAX} = encode_json(\%licence);
		$conf{"$win_domain_uuid"."_$managedname"}{Licence} = $licensestatus;
		$conf{"$win_domain_uuid"."_$managedname"}{InstanceID} = $InstanceID;
		$conf{"$win_domain_uuid"."_$managedname"}{OS}         = $cs_caption;
		$conf{"$win_domain_uuid"."_$managedname"}{OS_version} = $cs_version;
		$conf{"$win_domain_uuid"."_$managedname"}{Last_Boot  } = "$LastBootUpTime\n$uptime";
		$conf{"$win_domain_uuid"."_$managedname"}{Cores}      = $c_cores;
        $conf{"$win_domain_uuid"."_$managedname"}{Log_processors} = $log_proc;
        $conf{"$win_domain_uuid"."_$managedname"}{Processor_status} = "";    #$status;
		$conf{"$win_domain_uuid"."_$managedname"}{IdentifyingNumber} = $IdentifyingNumber;
		$conf{"$win_domain_uuid"."_$managedname"}{TotalVisibleMemory} = $host_memorySize;
        # print Dumper ("1931",\%conf);
	  }
      #save configuration
      if (%conf) {
        # print Dumper ("2182",\%conf);
        my $rc = $xormon->saveConfJSON(\%conf);
        # status code
        if ($rc eq "401") {
          Xormon::error("2186 Unauthorized");
          # return ();
        } elsif ($rc ne "201" ) {
          Xormon::error("Error 2189 \$rc $rc");
          print Dumper ("2189",\%conf);
          # return ();
        }
        else {
          # print "2036 seems to be ok \$rc $rc\n";
        }
      }

      my $line_server = $InstanceID . "," . $cs_caption . "," . $cs_version . "," . $LastBootUpTime . "<BR>" . $uptime . "," . $licensestatus . "," . $c_cores . "," . $CurrentWWNN . "," . $MinMacAddress . "," . $MaxMacAddress . "," . $MinWWPNAddress . "," . $MaxWWPNAddress . "," . $NumaSpanningEnabled . "," . $IdentifyingNumber . "\n";
      @cpu_cfg = ();
      push @cpu_cfg, $line_server;
      $res_ret = FormatResults(@cpu_cfg);

      open my $FHserver, '>:encoding(UTF-8)', "$wrkdir/$managedname/server.html" or error( "can't open '$wrkdir/$managedname/server.html': $!" . __FILE__ . ":" . __LINE__ ) && return 0;
      binmode( $FHserver, ":utf8" );

      print $FHserver "<BR><CENTER><TABLE class=\"tabconfig tablesorter\">";
      print $FHserver "<thead><TR> <TH class=\"sortable\" valign=\"center\">InstanceID&nbsp;&nbsp;</TH>
        <TH align=\"center\" class=\"sortable\" valign=\"center\">&nbsp;&nbsp;&nbsp;OS&nbsp;</TH>
        <TH align=\"center\" class=\"sortable\" valign=\"center\">&nbsp;&nbsp;&nbsp;OS-version&nbsp;</TH>
        <TH align=\"center\" class=\"sortable\" valign=\"center\">&nbsp;&nbsp;&nbsp;LastBoot<BR>UpTime&nbsp;</TH>
        <TH align=\"center\" class=\"sortable\" valign=\"center\">&nbsp;&nbsp;&nbsp;License&nbsp;</TH>
        <TH align=\"center\" class=\"sortable\" valign=\"center\">&nbsp;&nbsp;&nbsp;Cores&nbsp;</TH>
  			<TH align=\"center\" class=\"sortable\" valign=\"center\">&nbsp;&nbsp;&nbsp;CurrentWWNN&nbsp;</TH>
	  		<TH align=\"center\" class=\"sortable\" valign=\"center\">&nbsp;&nbsp;&nbsp;Min MacAddress&nbsp;</TH>
		  	<TH align=\"center\" class=\"sortable\" valign=\"center\">&nbsp;&nbsp;&nbsp;Max MacAddress&nbsp;</TH>
  			<TH align=\"center\" class=\"sortable\" valign=\"center\">&nbsp;&nbsp;&nbsp;Min WWPNAddress&nbsp;</TH>
	  		<TH align=\"center\" class=\"sortable\" valign=\"center\">&nbsp;&nbsp;&nbsp;Max WWPNAddress&nbsp;</TH>
		  	<TH align=\"center\" class=\"sortable\" valign=\"center\">&nbsp;&nbsp;&nbsp;Numa Spanning Enabled&nbsp;</TH>
        <TH align=\"center\" class=\"sortable\" valign=\"center\">&nbsp;&nbsp;&nbsp;IdentifyingNumber&nbsp;</TH>
  			</TR></thead><tbody>\n";
      print $FHserver "$res_ret";

      print $FHserver "</tbody></TABLE></CENTER><BR><BR>\n";
      close $FHserver;
    }
    else {    ### for standalone workstation

      my $InstanceID = "";
#      my $log_proc   = "";
#      my $cores      = "";
      my $status     = "";
      my $cs_caption = get_hyp_val( 'Win32_OperatingSystem', 'Caption', $hyp_data_comp_act );
      my $cs_version = get_hyp_val( 'Win32_OperatingSystem', 'Version', $hyp_data_comp_act );

      my $IdentifyingNumber = get_hyp_val( 'Win32_ComputerSystemProduct', 'IdentifyingNumber', $hyp_data_comp_act );
      if ( !defined $IdentifyingNumber ) {
        $IdentifyingNumber = "";
      }

      # Win32_ComputerSystem sometimes is not presented (Win version < 2012 ?
      if ( exists $$hyp_data_comp_act->{'Win32_ComputerSystem'} ) {
        $InstanceID = get_hyp_val( 'Win32_ComputerSystem', 'Name',                      $hyp_data_comp_act );
#        $log_proc   = get_hyp_val( 'Win32_ComputerSystem', 'NumberOfLogicalProcessors', $hyp_data_comp_act );
#        $cores      = get_hyp_val( 'Win32_ComputerSystem', 'NumberOfProcessors',        $hyp_data_comp_act );
        $status     = get_hyp_val( 'Win32_ComputerSystem', 'Status',                    $hyp_data_comp_act );
      }
      else {

        # CLASS: Win32_OperatingSystem
        # "CSName","Name","LocalDateTime","Caption","OtherTypeDescription","CSDVersion","Version","LastBootUpTime"
        # "DESKTOP-O79DK45","Microsoft Windows 10 Home|C:\WINDOWS|\Device\Harddisk0\Partition5","20180917082509.846000+120","Microsoft Windows 10 Home",,,"10.0.16299","20210317120455.825023+060"
        $InstanceID = get_hyp_val( 'Win32_OperatingSystem', 'CSName', $hyp_data_comp_act );

#        $cores = get_hyp_val( 'Win32_Processor', 'NumberOfCores', $hyp_data_comp_act );
#        my @num_cpu = split( ",", $cores );
#        my $suma    = 0;
#        foreach my $num_proc (@num_cpu) {
#          $suma += $num_proc;
#        }
#        $cores    = $suma;
#        $log_proc = get_hyp_val( 'Win32_Processor', 'NumberOfLogicalProcessors', $hyp_data_comp_act );
#        @num_cpu  = split( ",", $log_proc );
#        $suma     = 0;
#        foreach my $num_proc (@num_cpu) {
#          $suma += $num_proc;
#        }
#        $log_proc = $suma;
        $status   = get_hyp_val( 'Win32_Processor', 'CpuStatus', $hyp_data_comp_act );
        $status =~ s/,/ /g;
        if ( isdigit($status) && exists $cpu_status{$status} ) {
          $status = $cpu_status{$status};
        }
      }
      # print "2368 \$status $status\n";

      my %licence = ();
      $licence{1} = {
            'InstanceID'  => $InstanceID,
            'OS'          => $cs_caption,
            'OS_version'  => $cs_version,
            'LastBoot'    => "$LastBootUpTime\n$uptime",
            'License'     => $licensestatus,
            'Cores'       => $c_cores,
            'Log_processors' => $log_proc,
			'Proc_status' => $status,
			'IdentifyingNumber' => $IdentifyingNumber
      };
	  my %conf = ();
      if (%licence) {
 #       $conf{"$win_domain_uuid"."_$managedname"}{LICENCE_MAX} = encode_json(\%licence);
        $conf{"$win_domain_uuid"."_$managedname"}{Licence} = $licensestatus;
        $conf{"$win_domain_uuid"."_$managedname"}{InstanceID} = $InstanceID;
        $conf{"$win_domain_uuid"."_$managedname"}{OS}         = $cs_caption;
        $conf{"$win_domain_uuid"."_$managedname"}{OS_version} = $cs_version;
        $conf{"$win_domain_uuid"."_$managedname"}{Last_Boot  } = "$LastBootUpTime\n$uptime";
        $conf{"$win_domain_uuid"."_$managedname"}{Cores}      = $c_cores;
        $conf{"$win_domain_uuid"."_$managedname"}{Log_processors} = $log_proc;
        $conf{"$win_domain_uuid"."_$managedname"}{Processor_status} = $status;
        $conf{"$win_domain_uuid"."_$managedname"}{IdentifyingNumber} = $IdentifyingNumber;
        $conf{"$win_domain_uuid"."_$managedname"}{TotalVisibleMemory} = $host_memorySize;
        # print Dumper ("2006",\%conf);
	  }
      #save configuration
      if (%conf) {
        # print Dumper ("2295",\%conf);
        my $rc = $xormon->saveConfJSON(\%conf);
        # status code
        if ($rc eq "401") {
          Xormon::error("2299 Unauthorized");
          # return ();
        } elsif ($rc ne "201" ) {
          Xormon::error("Error 2302 \$rc $rc");
          print Dumper ("2302",\%conf);
          # return ();
        }
        else {
          # print "2307 seems to be ok \$rc $rc\n";
        }
      }

      my $line_server = $InstanceID . "," . $cs_caption . "," . $cs_version . "," . $LastBootUpTime . "<BR>" . $uptime . "," . $licensestatus . "," . $c_cores . "," . $log_proc . "," . $status . "," . $IdentifyingNumber . "\n";
      @cpu_cfg = ();
      push @cpu_cfg, $line_server;
      $res_ret = FormatResults(@cpu_cfg);

      open my $FHstand, '>:encoding(UTF-8)', "$wrkdir/$managedname/server.html" or error( "can't open '$wrkdir/$managedname/server.html': $!" . __FILE__ . ":" . __LINE__ ) && return 0;
      binmode( $FHstand, ":utf8" );

      print $FHstand "<BR><CENTER><TABLE class=\"tabconfig tablesorter\">";
      print $FHstand "<thead><TR> <TH class=\"sortable\" valign=\"center\">InstanceID&nbsp;&nbsp;</TH>
        <TH align=\"center\" class=\"sortable\" valign=\"center\">&nbsp;&nbsp;&nbsp;OS&nbsp;</TH>
        <TH align=\"center\" class=\"sortable\" valign=\"center\">&nbsp;&nbsp;&nbsp;OS-version&nbsp;</TH>
        <TH align=\"center\" class=\"sortable\" valign=\"center\">&nbsp;&nbsp;&nbsp;LastBoot<BR>UpTime&nbsp;</TH>
        <TH align=\"center\" class=\"sortable\" valign=\"center\">&nbsp;&nbsp;&nbsp;License&nbsp;</TH>
  			<TH align=\"center\" class=\"sortable\" valign=\"center\">&nbsp;&nbsp;&nbsp;Cores&nbsp;</TH>
        <TH align=\"center\" class=\"sortable\" valign=\"center\">&nbsp;&nbsp;&nbsp;Log.processors&nbsp;</TH>
	  		<TH align=\"center\" class=\"sortable\" valign=\"center\">&nbsp;&nbsp;&nbsp;Proc.Status&nbsp;</TH>
        <TH align=\"center\" class=\"sortable\" valign=\"center\">&nbsp;&nbsp;&nbsp;IdentifyingNumber&nbsp;</TH>
  			</TR></thead><tbody>\n";
      print $FHstand "$res_ret";

      print $FHstand "</tbody></TABLE></CENTER><BR><BR>\n";
      close $FHstand;
    }

    #prepare VHD_list table if there are some VMs
    my $vhd_file = "$wrkdir/$managedname/vhd_list.html";
    if ( scalar @vhd_list ) {
      $res_ret = FormatResults(@vhd_list);

      open my $FH, '>:encoding(UTF-8)', "$vhd_file" or error( "can't open $vhd_file: $!" . __FILE__ . ":" . __LINE__ ) && return 0;
      binmode( $FH, ":utf8" );

      print $FH "<BR><CENTER><TABLE class=\"tabconfig tablesorter\">";
      print $FH "<thead><TR> <TH class=\"sortable\" valign=\"center\">VM&nbsp;&nbsp;&nbsp;&nbsp;</TH>
        <TH align=\"center\" class=\"sortable\" valign=\"center\">&nbsp;&nbsp;&nbsp;ControllerType&nbsp;&nbsp;&nbsp;</TH>
        <TH align=\"center\" class=\"sortable\" valign=\"center\">&nbsp;&nbsp;&nbsp;Location&nbsp;&nbsp;&nbsp;</TH>
  			<TH align=\"center\" class=\"sortable\" valign=\"center\">&nbsp;&nbsp;&nbsp;Path&nbsp;&nbsp;&nbsp;</TH>
	  		</TR></thead><tbody>\n";
      print $FH "$res_ret";

      print $FH "</tbody></TABLE></CENTER><BR><BR>\n";
      close $FH;
    }
    else {
      unlink $vhd_file if ( -f $vhd_file );
    }

    #prepare disk config file for host config
    $res_ret = FormatResults(@disk_cfg);
    open my $FHdisk, '>:encoding(UTF-8)', "$wrkdir/$managedname/disk.html" or error( "can't open '$wrkdir/$managedname/disk.html': $!" . __FILE__ . ":" . __LINE__ ) && return 0;
    print $FHdisk "<BR><CENTER><TABLE class=\"tabconfig tablesorter\">\n";
    print $FHdisk "<thead><TR> <TH class=\"sortable\" valign=\"center\">VM&nbsp;&nbsp;&nbsp;&nbsp;</TH>
						<TH align=\"center\" class=\"sortable\" valign=\"right\">&nbsp;&nbsp;&nbsp;Provisioned Space GB&nbsp;&nbsp;&nbsp;</TH>
						<TH align=\"center\" class=\"sortable\" valign=\"right\">&nbsp;&nbsp;&nbsp;Used Space GB&nbsp;&nbsp;&nbsp;</TH>
			</TR></thead><tbody>\n";
    $res_ret =~ s/center/right/g;
    print $FHdisk "$res_ret";

    # print STDERR "1727 hyp2rrd.pl \$res_ret $res_ret \@disk_cfg @disk_cfg\n";
    print $FHdisk "</tbody></TABLE></CENTER><BR><BR>\n";
    close $FHdisk;

    #prepare host config file
    #for Host CPU
    my $host_cpu_shares = "";
    my $host_cpuAlloc   = "";
    my $host_memAlloc   = "";

    my $cpu_res    = $host_cpuAlloc;
    my $cpu_shares = $host_cpu_shares;
    my $comp_res   = $host_parent;

    #print Dumper($comp_res);

    my $l_info1 = "InfO maxUsage reservationUsed unreservedForPool reservationUsedForVm unreservedForVm cpu_res cpu_shares\n";

    #    my $l_info2 = "CPU $maxUsage $reservationUsed $unreservedForPool $reservationUsedForVm $unreservedForVm $cpu_res $cpu_shares\n";
    my $l_info2 = "\n";

    #for Host MEM
    my $mem_res = $host_memAlloc;

    my $maxUsage             = 0;
    my $reservationUsed      = 0;
    my $unreservedForPool    = 0;
    my $reservationUsedForVm = 0;
    my $unreservedForVm      = 0;

    my $l_info3   = "MEM $maxUsage $reservationUsed $unreservedForPool $reservationUsedForVm $unreservedForVm\n";
    my $host_uuid = get_hyp_val( 'Win32_ComputerSystemProduct', 'UUID', $hyp_data_comp_act );
    chomp $host_uuid;
    $host_uuid = "$host_uuid\n";
    my @host_cfg = ( $l_info1, $l_info2, $l_info3, $host_uuid );

    # following has sense only for vmware = only one ESXi, for windows the 4th line '$host_uuid' is OK and then used for mapping with oVirt
    open my $FHhost, ">$wrkdir/$managedname/host.cfg" or error( "can't open '$wrkdir/$managedname/host.cfg': $!" . __FILE__ . ":" . __LINE__ ) && return 0;
    print $FHhost @host_cfg;
    close $FHhost;

    $step = $STEP;    # do not know if vmware will have sometimes other value

    #LoadDataModuleHyperV::smdc_touch ($SDMC,$wrkdir,$managedname,$host,$act_time);

    $type_sam = "m";

    $host = "";       # working directly with domain name

    prepare_last_time( $hyp_data_comp_act, $hyp_data_comp_last, $managedname, $et_HostSystem );

    #print "prepare_last_time($managedname,$et_HostSystem);\n";

    #
    ### what about cluster
    #

    # CLASS: MSCluster_Cluster
    # "Dedicated","Fqdn","MaxNumberOfNodes","Name","SharedVolumesRoot","Status"
    # ,"MSNET-HVCL.ad.xorux.com","64","MSNET-HVCL","C:\ClusterStorage",

    if ( exists $$hyp_data_comp_act->{'MSCluster_Cluster'} ) {
      my $cluster_name = get_hyp_val( 'MSCluster_Cluster', 'Name', $hyp_data_comp_act );
      if ( index( $cluster_name, "," ) != -1 ) {    # just to be sure, it shoudnt be
        print "this is probably ERROR \$cluster_name $cluster_name\n";
        $cluster_name = ( split( ",", $cluster_name ) )[0];
      }
      $cluster_name =~ s/\"//g;
      my $dedicated = get_hyp_val( 'MSCluster_Cluster', 'Dedicated',         $hyp_data_comp_act );
      my $fqdn      = get_hyp_val( 'MSCluster_Cluster', 'Fqdn',              $hyp_data_comp_act );
      my $max_nodex = get_hyp_val( 'MSCluster_Cluster', 'MaxNumberOfNodes',  $hyp_data_comp_act );
      my $sv_root   = get_hyp_val( 'MSCluster_Cluster', 'SharedVolumesRoot', $hyp_data_comp_act );
      my $status    = get_hyp_val( 'MSCluster_Cluster', 'Status',            $hyp_data_comp_act );

      my $line         = $cluster_name . "," . $fqdn . "," . $dedicated . "," . $max_nodex . "," . $sv_root . "," . $status . "\n";
      my @cluster_list = ();
      push @cluster_list, $line;

      print_hyperv_debug("2323 \$cluster_name $cluster_name \$line $line\n") if $DEBUG == 2;

      # if does not exist cluster dir, prepare it
      my $cluster_dir = "$wrkdir_windows/cluster_$cluster_name";

      if ( !-d "$cluster_dir" ) {
        print "mkdir          : $cluster_dir\n";
        mkdir( "$cluster_dir", 0755 ) || error( " Cannot mkdir $cluster_dir: $!" . __FILE__ . ":" . __LINE__ ) && return 0;
      }

      #prepare cluster table
      $res_ret = FormatResults(@cluster_list);

      open my $FHcluster, '>:encoding(UTF-8)', "$cluster_dir/cluster_list.html" or error( "can't open $cluster_dir/cluster_list.html: $!" . __FILE__ . ":" . __LINE__ ) && return 0;
      binmode( $FHcluster, ":utf8" );

      print $FHcluster "<BR><CENTER><TABLE class=\"tabconfig tablesorter\">";
      print $FHcluster "<thead><TR> <TH class=\"sortable\" valign=\"center\">CLUSTER&nbsp;&nbsp;&nbsp;&nbsp;</TH>
        <TH align=\"center\" class=\"sortable\" valign=\"center\">&nbsp;&nbsp;&nbsp;FQDN&nbsp;&nbsp;&nbsp;</TH>
        <TH align=\"center\" class=\"sortable\" valign=\"center\">&nbsp;&nbsp;&nbsp;Dedicated&nbsp;&nbsp;&nbsp;</TH>
        <TH align=\"center\" class=\"sortable\" valign=\"center\">&nbsp;&nbsp;&nbsp;MaxNumberOfNodes&nbsp;&nbsp;&nbsp;</TH>
  			<TH align=\"center\" class=\"sortable\" valign=\"center\">&nbsp;&nbsp;&nbsp;SharedVolumesRoot&nbsp;&nbsp;&nbsp;</TH>
        <TH align=\"center\" class=\"sortable\" valign=\"center\">&nbsp;&nbsp;&nbsp;Status&nbsp;&nbsp;&nbsp;</TH>
	  		</TR></thead><tbody>\n";
      print $FHcluster "$res_ret";

      print $FHcluster "</tbody></TABLE></CENTER>\n";
      close $FHcluster;
    }

    # CLASS: MSCluster_ClusterToNode
    # "Antecedent","Dependent","RoleOfNode","StateOfNode"
    # "MSCluster_Cluster.Name="MSNET-HVCL"","MSCluster_Node.Name="HVNODE02"",,
    # "MSCluster_Cluster.Name="MSNET-HVCL"","MSCluster_Node.Name="HVNODE01"",,

    if ( exists $$hyp_data_comp_act->{'MSCluster_ClusterToNode'} ) {
      my $cluster_name = get_hyp_val( 'MSCluster_ClusterToNode', 'Antecedent', $hyp_data_comp_act );

      # MSCluster_Cluster.Name="MSNET-HVCL",MSCluster_Cluster.Name="MSNET-HVCL"
      $cluster_name = ( split( ",", $cluster_name ) )[0];
      $cluster_name = ( split( "=", $cluster_name ) )[1];
      $cluster_name =~ s/\"//g;
      my $node_names = get_hyp_val( 'MSCluster_ClusterToNode', 'Dependent', $hyp_data_comp_act );

      # MSCluster_Node.Name="HVNODE02",MSCluster_Node.Name="HVNODE01"
      my @nodes       = split( ",", $node_names );
      my @node_list   = ();
      my $domain_name = $domain;
      $domain_name =~ s/^domain_//;
      foreach (@nodes) {
        my $node_name = ( split( "=", $_ ) )[1];
        $node_name =~ s/\"//g;
        print_hyperv_debug("2197 \$node_name $node_name\n") if $DEBUG == 2;
        my $RoleOfNode  = get_hyp_val( 'MSCluster_ClusterToNode', 'RoleOfNode',  $hyp_data_comp_act, $node_name );
        my $StateOfNode = get_hyp_val( 'MSCluster_ClusterToNode', 'StateOfNode', $hyp_data_comp_act, $node_name );

        my $line = $cluster_name . "," . $domain_name . "," . $node_name . "," . $RoleOfNode . "," . $StateOfNode . "\n";
        push @node_list, $line;
      }
      print_hyperv_debug("2188 \$cluster_name $cluster_name \$node_names $node_names\n") if $DEBUG == 2;

      # if does not exist cluster dir, prepare it
      my $cluster_dir = "$wrkdir_windows/cluster_$cluster_name";

      if ( !-d "$cluster_dir" ) {
        print "mkdir          : $cluster_dir\n";
        mkdir( "$cluster_dir", 0755 ) || error( " Cannot mkdir $cluster_dir: $!" . __FILE__ . ":" . __LINE__ ) && return 0;
      }

      #prepare node_list table
      $res_ret = FormatResults(@node_list);

      open my $FHnode, '>:encoding(UTF-8)', "$cluster_dir/node_list.html" or error( "can't open $cluster_dir/node_list.html: $!" . __FILE__ . ":" . __LINE__ ) && return 0;
      binmode( $FHnode, ":utf8" );

      print $FHnode "<BR><CENTER><TABLE class=\"tabconfig tablesorter\">";
      print $FHnode "<thead><TR> <TH class=\"sortable\" valign=\"center\">CLUSTER&nbsp;&nbsp;&nbsp;&nbsp;</TH>
        <TH align=\"center\" class=\"sortable\" valign=\"center\">&nbsp;&nbsp;&nbsp;DOMAIN&nbsp;&nbsp;&nbsp;</TH>
        <TH align=\"center\" class=\"sortable\" valign=\"center\">&nbsp;&nbsp;&nbsp;Node&nbsp;&nbsp;&nbsp;</TH>
        <TH align=\"center\" class=\"sortable\" valign=\"center\">&nbsp;&nbsp;&nbsp;RoleOfNode&nbsp;&nbsp;&nbsp;</TH>
  			<TH align=\"center\" class=\"sortable\" valign=\"center\">&nbsp;&nbsp;&nbsp;StateOfNode&nbsp;&nbsp;&nbsp;</TH>
	  		</TR></thead><tbody>\n";
      print $FHnode "$res_ret";

      print $FHnode "</tbody></TABLE></CENTER>\n";
      close $FHnode;

    }
  }    # end of cycle on $managedname_list (on servers)

#  print "All chld finish: $host \n" if $DEBUG;

  #  waitpid( -1, "WNOHANG" );    # take stats of all forks

  return 0;
}

sub VM_hosting_read {
  my $a_ref        = shift;
  my $hosting_file = shift;

  if ( -f "$hosting_file" ) {
    open my $FH, "$hosting_file" or error( "can't open $hosting_file: $!" . __FILE__ . ":" . __LINE__ ) && return 0;
    @$a_ref = <$FH>;
    close $FH;
  }
}

sub VM_hosting_update {
  my $a_ref    = shift;
  my $vm_uuid  = shift;
  my $cmd_time = shift;

  #  if ($vm_uuid eq "522368c5-61e5-a937-b4e7-06bd2f1a3603") {
  #	return
  #  }

  my $found = 0;
  for ( my $i = 0; $i < scalar @$a_ref; $i++ ) {
    my $pos = rindex( @$a_ref[$i], ':' );
    next if $pos < 0;                                         # some trash
    next if ( substr( @$a_ref[$i], 0, 36 ) ne "$vm_uuid" );
    if ( substr( @$a_ref[$i], $pos + 1, 3 ) eq "sta" ) {      # keep item
      substr( @$a_ref[$i], length( @$a_ref[$i] ) - 1, 5 ) = ":act\n";
      $found++;
      last;
    }
    if ( substr( @$a_ref[$i], $pos + 1, 3 ) eq "end" ) {      # restart item
      substr( @$a_ref[$i], length( @$a_ref[$i] ) - 1, 22 ) = ":start=$cmd_time:new\n";
      $found++;
      last;
    }
  }
  if ( !$found ) {                                            # new item
    push @$a_ref, "$vm_uuid" . ":start=$cmd_time" . ":new\n";
  }
}

sub VM_hosting_write {
  my $a_ref        = shift;
  my $hosting_file = shift;
  my $cmd_time     = shift;

  # preparing info
  my $change = 0;                                             # write file only when is change

  for ( my $i = 0; $i < scalar @$a_ref; $i++ ) {
    my $pos = rindex( @$a_ref[$i], ':' );
    next if $pos < 0;                                          # some trash
    next if ( substr( @$a_ref[$i], $pos + 1, 3 ) eq "end" );
    if ( substr( @$a_ref[$i], $pos + 1, 3 ) eq "act" ) {
      substr( @$a_ref[$i], $pos, 4 ) = "";
    }
    if ( substr( @$a_ref[$i], $pos + 1, 3 ) eq "new" ) {
      substr( @$a_ref[$i], $pos, 4 ) = "";
      $change++;
    }
    if ( substr( @$a_ref[$i], $pos + 1, 3 ) eq "sta" ) {       # not registered anymore
      substr( @$a_ref[$i], length( @$a_ref[$i] ) - 1, 16 ) = ":end=$cmd_time\n";
      $change++;
    }

  }

  if ($change) {
    open my $FH, ">$hosting_file" or error( "can't open $hosting_file: $!" . __FILE__ . ":" . __LINE__ ) && return 0;
    print $FH @$a_ref;
    close $FH;
  }
}

sub prepare_last_time {
  my $hyp_data_comp_act  = shift;    # hash pointer
  my $hyp_data_comp_last = shift;    # hash pointer

  my $entity      = shift;
  my $entity_type = shift;
  my $entity_name = shift;
  my $entity_uuid = shift;

  # if ($entity_name eq "CUSTOMER2") { return };

  $step    = $STEP;                       # do not know if vmware will have sometimes other value
  $no_time = $step * $NO_TIME_MULTIPLY;

  $loadhours = 0;                         # must be here before rrd_check

  if ( $entity_type eq $et_ResourcePool ) {

    # print "----------------------------------- getting perf for RP $entity,\$host $host,\$managedname $managedname,\$wrkdir $wrkdir\n";
    $last_file = "$entity_uuid.last";     # RP name
  }
  if ( $entity_type eq $et_Datastore ) {

    # print "----------------------------------- getting perf for datastore $entity,\$host $host,\$managedname $managedname,\$wrkdir $wrkdir\n";
    $last_file = "$entity_uuid.last";     # DS name
  }
  if ( $entity_type eq $et_ClusterComputeResource ) {
    $last_file = "last.txt";
  }

  rrd_check($managedname);                # testing if first load

  print "sample rate    : $host:$managedname $step seconds\n" if $DEBUG == 2;

  #my $t=str2time($date);
  my $t     = $command_unix;
  my $t_int = int($t);

  # print "DATE: $t -- $t_int -- $date\n" ;
  # my $date = $command_date; # can be diff time zone for W10
  my $date = $command_unix;

  my $time_act = strftime "%d/%m/%y %H:%M:%S", localtime( time() );
  print "HyperV date    : $host:$managedname $date (local time: $time_act) \n" if $DEBUG;

  my $last_rec_file = "";

  my $where = "file";
  if ( !$loadhours ) {    # all except the initial load --> check rrd_check
    print_hyperv_debug("checking last file $wrkdir/$managedname/$host/$last_file\n") if $DEBUG == 2;
    if ( -f "$wrkdir/$managedname/$host/$last_file" ) {
      $where = "$last_file";

      # read timestamp of last record
      # this is main loop how to get corectly timestamp of last record!!!

      open( my $FHLT, "< $wrkdir/$managedname/$host/$last_file" ) || error( " Can't open $wrkdir/$managedname/$host/$last_file: $!" . __FILE__ . ":" . __LINE__ ) && return 0;
      foreach my $line1 (<$FHLT>) {
        chomp($line1);
        $last_rec_file = $line1;
      }
      close($FHLT);
      print "last rec 1     : $host:$managedname $last_rec_file $wrkdir/$managedname/$host/$last_file\n";

      my $ret = substr( $last_rec_file, 0, 1 );
      if ( $last_rec_file eq '' || $ret =~ /\D/ ) {

        # in case of an issue with last file, remove it and use default 60 min? for further run ...
        error("Wrong input data, deleting file : $wrkdir/$managedname/$host/$last_file : $last_rec_file");
        unlink("$wrkdir/$managedname/$host/$last_file");

        # place there last 1h when an issue with last.txt
        $loadhours = 1;
        $loadmins  = 60;
        $last_rec  = $t - 3600;
      }
      else {
        $last_rec  = str2time($last_rec_file);
        $loadhours = sprintf( "%.0f", ( $t - $last_rec ) / 3600 );
        $loadhours++;
        $loadmins   = sprintf( "%.0f", ( $t - $last_rec ) / 60 );    # nothing more
        $loadsec_vm = sprintf( "%.0f", ( $t - $last_rec ) );         # for vmware
      }
    }
    else {
      # old not accurate way how to get last time stamp, keeping it here as backup if above temp fails for any reason
      if ( -f "$wrkdir/$managedname/$host/mem.rr$type_sam" ) {
        $where = "mem.rr$type_sam";

        # find out last record in the db (hourly)
#        RRDp::cmd qq(last "$wrkdir/$managedname/$host/mem.rr$type_sam" );
        my $last_rec_raw = ""; #RRDp::read;
        chomp($$last_rec_raw);
        $last_rec  = $$last_rec_raw;
        $loadhours = sprintf( "%.0f", ( $t - $last_rec ) / 3600 );
        $loadhours++;
        $loadmins = sprintf( "%.0f", ( $t - $last_rec ) / 60 + 5 - 5 );    # +5mins to be sure, not for vmware
        ( my $sec, $ivmmin, $ivmh, $ivmd, $ivmm, $ivmy, my $wday, my $yday, my $isdst ) = localtime($last_rec);
        $ivmy += 1900;
        $ivmm += 1;

        if ( $loadhours < 0 ) {                                            # Do not know why, but it sometimes happens!!!
          if ( -f "$wrkdir/$managedname/$host/pool.rr$type_sam" ) {

            # find out last record in the db (hourly)
#            RRDp::cmd qq(last "$wrkdir/$managedname/$host/pool.rr$type_sam" );
            my $last_rec_raw = ""; #RRDp::read;
            chomp($$last_rec_raw);
            $last_rec  = $$last_rec_raw;
            $loadhours = sprintf( "%.0f", ( $t - $last_rec ) / 3600 );
            $loadhours++;
            $loadmins   = sprintf( "%.0f", ( $t - $last_rec ) / 60 + 5 - 5 );    # +5mins to be sure, not for vmware
            $loadsec_vm = sprintf( "%.0f", ( $t - $last_rec ) );                 # # for vmware
            error("++2 $loadhours -- $last_rec -- $t");
          }
        }
      }
      else {
        if ( -f "$wrkdir/$managedname/$host/pool.rr$type_sam" ) {
          $where = "pool.rr$type_sam";

          # find out last record in the db (hourly)
#          RRDp::cmd qq(last "$wrkdir/$managedname/$host/pool.rr$type_sam" );
          my $last_rec_raw = ""; #RRDp::read;
          chomp($$last_rec_raw);
          $last_rec  = $$last_rec_raw;
          $loadhours = sprintf( "%.0f", ( $t - $last_rec ) / 3600 );
          $loadhours++;
          $loadmins = sprintf( "%.0f", ( $t - $last_rec ) / 60 + 5 );    # +5mins to be sure
        }
        else {
          $where     = "init";
          $loadmins  = $INIT_LOAD_IN_HOURS_BACK * 60;
          $loadhours = $INIT_LOAD_IN_HOURS_BACK;
        }
      }
    }
  }
  else {
    $where = "init";
    my $loadsecs = $INIT_LOAD_IN_HOURS_BACK * 3600;
    $last_rec = $t - $loadsecs;
  }

  if ( $loadhours <= 0 || $loadmins <= 0 ) {    # something wrong is here
    error("Last rec issue: $last_file:  $loadhours - $loadmins -  $last_rec -- $last_rec_file : $date : $t : 01");

    # place some reasonable defaults
    $loadhours = 1;
    $loadmins  = 60;
    $last_rec  = time();
    $last_rec  = $last_rec - 3600;
  }

  ( $sec, $ivmmin, $ivmh, $ivmd, $ivmm, $ivmy, $wday, $yday, $isdst ) = localtime($last_rec);
  $ivmy += 1900;
  $ivmm += 1;
  print "last rec 2     : $host:$managedname min:$loadmins , hour:$loadhours, $ivmm/$ivmd/$ivmy $ivmh:$ivmmin : $where\n" if $DEBUG == 2;

  lpm_exclude_vio( $host, $managedname, $wrkdir );

  hmc_load_data( $hyp_data_comp_act, $hyp_data_comp_last, $t, $managedname, $host, $last_rec, $t, $entity, $entity_type, $entity_uuid );

  print "date load FIN  : $host:$managedname\n" if $DEBUG;
}

# provides easy uuid check, pays for 1 arg only
sub uuid_check {

  return ( $_[0] =~ m{.{8}-.{4}-.{4}-.{4}-.{12}} );
}

sub hmc_load_data {
  my $hyp_data_comp_act  = shift;    # hash pointer
  my $hyp_data_comp_last = shift;    # hash pointer

  my $hmc_utime = shift;

  #my $loadhours = shift; # it must be GLOBAL variable
  my $managedname = shift;
  my $host        = shift;
  my $last_rec    = shift;
  my $t           = shift;
  my $entity      = shift;
  my $entity_type = shift;
  my $entity_uuid = shift;

  print_hyperv_debug("1905 hyp2rrd.pl \$hmc_utime $hmc_utime \$managedname $managedname \$host $host \$last_rec $last_rec \$t $t \$vm_host ,$vm_host,\n") if $DEBUG == 2;

  if ( $loadhours == $INIT_LOAD_IN_HOURS_BACK ) {

    # just to be sure ....
    $loadmins = $INIT_LOAD_IN_HOURS_BACK * 60;
  }

  if ( $loadhours <= 0 || $loadmins <= 0 ) {    # workaround as this sometimes is negative , need to check it out ...
    if ( !$last_rec eq '' ) {
      error("$act_time: time issue 1   : $host:$managedname hours:$loadhours mins:$loadmins Last saved record (vmware time) : $last_rec ; vmware time : $t");
    }
    $loadhours = 1;
    $loadmins  = 60;
  }

  my $loadsecs        = $loadmins * 60;
  my $hmc_start_utime = $hmc_utime - $loadsecs;

  if ( $loadmins > 0 ) {

    #  if ( $loadmins  > 60 ) { $loadmins = 60 };

    if ( $loadhours != $INIT_LOAD_IN_HOURS_BACK ) {
      print "download data  : $host:$managedname last $loadmins  minute(s) ($loadhours hours) ($loadsec_vm sec VM)\n" if $DEBUG;
    }

    my $pef_time_sec = $loadsec_vm;
    if ( $loadsec_vm eq "" ) {
      $pef_time_sec = $loadmins * 60;
    }

    ###   forking for hyperv NO

    print "No fork        : $host:$managedname : $server_count\n" if $DEBUG == 2;
    load_data_and_graph( $hyp_data_comp_act, $hyp_data_comp_last, $pef_time_sec, $entity, $entity_type, $entity_uuid );
  }
  else {
    my $t1 = localtime($last_rec);
    my $t2 = localtime($t);
    error("$act_time: time issue 2   : $host:$managedname hours:$loadhours mins:$loadmins Last saved record (HMC lslparutil time) : $last_rec ; HMC time : $t - $t1 - $t2");
  }
}

sub load_data_and_graph {
  my $hyp_data_comp_act  = shift;    # hash pointer
  my $hyp_data_comp_last = shift;    # hash pointer

  my $pef_time_sec = shift;
  my $entity       = shift;
  my $entity_type  = shift;
  my $entity_uuid  = shift;

  if ( !defined $entity_type ) {
    $entity_type = "";
  }

  my $st_date;
  my $end_date;

  ( $st_date, $end_date, $pef_time_sec ) = get_last_date_range( $pef_time_sec, $entity_type );
  print "dates          : \$st_date $st_date \$end_date $end_date total sec $pef_time_sec (F$server_count)\n" if $DEBUG == 2;

  # print "$entity_type, $st_date, $end_date, $pef_time_sec, $entity_uuid\n";

  if ( $entity_type eq $et_ClusterComputeResource ) {
    get_entity_perf( $entity, $entity_type, $st_date, $end_date, $pef_time_sec );
    return;
  }

  if ( $entity_type eq $et_ResourcePool ) {
    get_entity_perf( $entity, $entity_type, $st_date, $end_date, $pef_time_sec, $entity_uuid );
    return;
  }

  if ( $entity_type eq $et_Datastore ) {
    get_entity_perf( $entity, $entity_type, $st_date, $end_date, $pef_time_sec, $entity_uuid );
    return;
  }

  $entity_type = $et_HostSystem;
  my $entity_host = $vm_host;
  get_entity_perf( $hyp_data_comp_act, $hyp_data_comp_last, $entity_host, $entity_type, $st_date, $end_date, $pef_time_sec );

  $entity_type = $et_VirtualMachine;

  @vm_arch_arr = ();
  %vm_perf     = ();
  foreach my $entity ( sort { $a cmp $b } @vm_view ) {

    #check if the vm is on to collect stats

    next if $entity eq $UnDeF;    # server has no VMs

    if ( $vm_name_powerstat{$entity} ne "ON" ) {
      print "fetching VM    : " . $entity . " is powered " . $vm_name_powerstat{$entity} . " No stats available. (F$server_count)\n" if $DEBUG;
      next;
    }
    $fail_entity_name = $entity;
    $fail_entity_type = "VM";

    get_entity_perf( $hyp_data_comp_act, $hyp_data_comp_last, $entity, $entity_type, $st_date, $end_date, $pef_time_sec );
  }
  # architecture VMs save
  if (@vm_arch_arr) {
    # print Dumper ("2860",@vm_arch_arr);
    my $rc = $xormon->saveArchitectureAgent(\@vm_arch_arr);
    # status code
    if ($rc eq "401") {
      Xormon::error("2920 Unauthorized");
      # return ();
    } elsif ($rc ne "201" ) {
      Xormon::error("Error 2867 \$rc $rc");
      print Dumper ("2867",@vm_arch_arr);
      # return ();
    }
    else {
      # print "2872 seems to be ok \$rc $rc\n";
    }
  }
  # send data to backend
  if (%vm_perf) {
	# print Dumper ("2866",\%vm_perf);
    my $rc = $xormon->saveJSON2(\%vm_perf);
    # status code
    if ($rc eq "401") {
   	  Xormon::error("2837 Unauthorized");
      # return ();
    } elsif ($rc ne "201" ) {
      Xormon::error("Error 2775 \$rc $rc");
	  print Dumper ("2775",\%vm_perf);
      # return ();
    }
    else {
      # print "2878 seems to be ok \$rc $rc\n";
    }
  }
}

sub get_entity_perf {
  my ( $hyp_data_comp_act, $hyp_data_comp_last, $entity, $entity_type, $st_date, $end_date, $pef_time_sec, $entity_uuid ) = @_;

  my $entity_nick = "VM    : ";
  $entity_nick = "HS    : " if $entity_type eq $et_HostSystem;
  $entity_nick = "clust : " if $entity_type eq $et_ClusterComputeResource;
  $entity_nick = "RP    : " if $entity_type eq $et_ResourcePool;
  $entity_nick = "DS    : " if $entity_type eq $et_Datastore;

  print_hyperv_debug("in sub get_entity_perf \$entity_type $entity_type \$entity ,$entity, \$vm_host ,$vm_host, \$st_date $st_date \$end_date $end_date \$pef_time_sec $pef_time_sec\n") if $DEBUG == 2;

  # return if $entity_type eq "VirtualMachine";

  my $intervals;
  my $refreshRate = "-1";    # for any case

  my @fake_arr = ();         # just for DS ESXi using
  $fake_arr[0]{'sample'} = 'ahoj';
  my $perf_metric_ids = \@fake_arr;

  my $intervalId;

  my $maxsample;
  my $perf_query_spec;

  my $real_sampling_period = "Nothing";
  my $time_stamps;
  my $perf_data;

  my $spec_routine = 0;

  $vm_vCPU[0]            = "U";    # in any case
  $vm_MemoryAvailable[0] = "U";    # in any case, only for VMs under 2016

  if ( $entity_type eq $et_VirtualMachine ) {

    # $DEBUG = 2; # just for VMs debug; see end of this if (

    # number of vcpu is in $vm_name_vcpu{$entity};

    # print "2443 hyp2rrd.pl computing for $entity\n" if $DEBUG ==2;

    #return if $entity eq "CentOS01";
    #return if $entity eq "WinXP";
    #return if $entity eq "XoruX-image";
    #return if $entity eq "XoruX-master";

    $vm_uuid_active = $vm_name_uuid{$entity};
    $last_file      = "$vm_uuid_active.last";
    if ( !-f "$wrkdir/$all_hyperv_VMs/$last_file" ) {
      `touch "$wrkdir/$all_hyperv_VMs/$last_file"`;
    }
    #architecture VM
    my %vm_arch = (
        "item_id" => "vm_$vm_uuid_active",
        "label"   => $entity,
        "hw_type" => "windows",
        "subsystem" => "vm",
		"wwns" => $vm_topo_and_capacity{$vm_uuid_active}{disk_unique_id},
		"parents" => [$win_domain_uuid,"$win_domain_uuid"."_$managedname"]
    );
    $server_has_vm{"$win_domain_uuid"."_$managedname"}{"vm_$vm_uuid_active"} = \%vm_arch; # used if server is in cluster

    push @vm_arch_arr, \%vm_arch;
    push @all_vms_arch, \%vm_arch;

    #
    ### data digging from Virtual Machine
    #

    # Memory
    #
    $vm_TotalPhysicalMemory[0] = $vm_uuid_mem{$vm_uuid_active};

    # there are no these counters for VM
    $vm_AvailableMBytes[0]   = "U";
    $vm_CacheBytes[0]        = "U";
    $vm_PagesInputPersec[0]  = "U";
    $vm_PagesOutputPersec[0] = "U";

    $vm_MemoryAvailable[0] = "U";

    if ( exists $$hyp_data_comp_act->{'Msvm_SummaryInformation'} ) {
      $vm_MemoryAvailable[0] = get_hyp_val( 'Msvm_SummaryInformation', 'MemoryAvailable', $hyp_data_comp_act, $vm_uuid_active );    # not name but UUID
                                                                                                                                    # print "3409 \$vm_MemoryAvailable[0] $vm_MemoryAvailable[0]\n";
                                                                                                                                    # if 0-100 it is %, or >100 is Bytes or <0 when memory deficit

      if ( $vm_MemoryAvailable[0] eq $UnDeF || $vm_MemoryAvailable[0] < 0 ) {
        $vm_MemoryAvailable[0] = "U";
      }
      elsif ( $vm_MemoryAvailable[0] > 100 && $vm_TotalPhysicalMemory[0] > 0 ) {
        $vm_MemoryAvailable[0] = ( 1 - ( $vm_MemoryAvailable[0] / 1024 / 1024 / $vm_TotalPhysicalMemory[0] ) ) * 100;               # means used memory
      }
      else {
        # let % used goes to be saved
      }
    }

    # print "3420 \$vm_MemoryAvailable[0] $vm_MemoryAvailable[0] \$vm_TotalPhysicalMemory[0] $vm_TotalPhysicalMemory[0]\n";

    # sometimes the VM name in Msvm_ComputerSystem is not the same as in other classes
    # e.g. difference: cl00242_isoc-etu-cl2 X cl00242-isoc-etu-cl2 hyphen or undescore
    # the diff name can be in CLASS: Msvm_LANEndpoint
    # "Name","MacAddress","ElementName","SystemName"
    # "Microsoft:89A2D2DE-6EC9-49D0-9059-48F7E6096B20","001DD8B71D0F","cl00242-isoc-etu-cl2","349484D8-6FD1-40F9-A5CF-51218221BEF7"
    # CLASS: Msvm_ComputerSystem
    # "Name","Caption","Description","ElementName","EnabledState","HealthState","NumberOfNumaNodes","OnTimeInMilliseconds","OperatingStatus","Status","StatusDescriptions"
    # "349484D8-6FD1-40F9-A5CF-51218221BEF7","Virtual Machine","Microsoft Virtual Machine","cl00242_isoc-etu-cl2","2","5","1","6112203228",,"OK","Operating normally"
    my $vm_name_diff = "";    # different VM name
    if ( exists $$hyp_data_comp_act->{'Msvm_LANEndpoint'} ) {
      $vm_name_diff = get_hyp_val( 'Msvm_LANEndpoint', 'ElementName', $hyp_data_comp_act, $vm_uuid_active );
	  if ( defined $vm_name_diff && $vm_name_diff ne $UnDeF && $vm_name_diff ne "" && $vm_name_diff ne 'Network Adapter' && $vm_name_diff ne 'Síťový adaptér' && $vm_name_diff ne 'Carte réseau') {

        # can be more adapters result like: Síťový adaptér,JDS2-VM_ELANOR_JDS_ARCHIVE
        if ( index( $vm_name_diff, "," ) ne -1 ) {
          $vm_name_diff =~ s/Síťový adaptér,//;

          # other possibilities?
        }
        if ( $vm_name_diff ne $entity ) {
          print "VM name diff   : $entity X $vm_name_diff\n";
        }
        else {
          $vm_name_diff = "";    # as a signal for no diff VM name
        }
      }
    }

    # Disk
    #
    # CLASS: Win32_PerfRawData_Counters_HyperVVirtualStorageDevice
    # Frequency_PerfTime|Name|ReadBytesPersec|Timestamp_PerfTime|WriteBytesPersec
    # 3117912|C:-Users-Public-Documents-Hyper-V-Virtual hard disks-XoruX-master.vhdx|200728064|6790638553965|883835904
    # entity name BRNEO343
    # "C:-ClusterStorage-Volume1-BRNEO343-BRNEO928_disk_1.vhdx","4132664320","2248264625084","2922823","520192"

    #$DEBUG = 2;

    $vm_DiskBytesPersec[0] = "U";

    # "
    $vm_DiskReadBytesPersec[0] = delta_get_hyp_val( 'Win32_PerfRawData_Counters_HyperVVirtualStorageDevice', 'ReadBytesPersec', $hyp_data_comp_act, $hyp_data_comp_last, $entity );
    print "2965 for \$entity $entity \$vm_DiskReadBytesPersec[0] $vm_DiskReadBytesPersec[0]\n" if $DEBUG == 2;
    if ( $vm_DiskReadBytesPersec[0] eq "" ) {
      if ( index( $entity, "(" ) ne -1 or index( $entity, ")" ) ne -1 ) {
        my $entity_ch = $entity;
        $entity_ch =~ s/\(/\[/g;
        $entity_ch =~ s/\)/\]/g;
        $vm_DiskReadBytesPersec[0] = delta_get_hyp_val( 'Win32_PerfRawData_Counters_HyperVVirtualStorageDevice', 'ReadBytesPersec', $hyp_data_comp_act, $hyp_data_comp_last, $entity_ch );
      }
    }
    if ( $vm_DiskReadBytesPersec[0] eq "" && $vm_name_diff ne "" ) {
      $vm_DiskReadBytesPersec[0] = delta_get_hyp_val( 'Win32_PerfRawData_Counters_HyperVVirtualStorageDevice', 'ReadBytesPersec', $hyp_data_comp_act, $hyp_data_comp_last, $vm_name_diff );
    }
    if ( $vm_DiskReadBytesPersec[0] eq "" || $vm_DiskReadBytesPersec[0] eq $UnDeF ) {
      $vm_DiskReadBytesPersec[0] = "U";
    }
    else {    # sum if more numbers like "0,1,2"
      my @narr = split( ",", $vm_DiskReadBytesPersec[0] );
      $vm_DiskReadBytesPersec[0] = 0;
      foreach (@narr) { $vm_DiskReadBytesPersec[0] += $_; }
    }

    $vm_DiskReadsPersec[0]     = "U";
    $vm_DiskTransfersPersec[0] = "U";
    $vm_DiskWriteBytesPerse[0] = delta_get_hyp_val( 'Win32_PerfRawData_Counters_HyperVVirtualStorageDevice', 'WriteBytesPersec', $hyp_data_comp_act, $hyp_data_comp_last, $entity );
    print "2979 for \$entity $entity \$vm_DiskWriteBytesPerse[0] $vm_DiskWriteBytesPerse[0]\n" if $DEBUG == 2;
    if ( $vm_DiskWriteBytesPerse[0] eq "" ) {
      if ( index( $entity, "(" ) ne -1 or index( $entity, ")" ) ne -1 ) {
        my $entity_ch = $entity;
        $entity_ch =~ s/\(/\[/g;
        $entity_ch =~ s/\)/\]/g;
        $vm_DiskWriteBytesPerse[0] = delta_get_hyp_val( 'Win32_PerfRawData_Counters_HyperVVirtualStorageDevice', 'WriteBytesPersec', $hyp_data_comp_act, $hyp_data_comp_last, $entity_ch );
      }
    }
    if ( $vm_DiskWriteBytesPerse[0] eq "" && $vm_name_diff ne "" ) {
      $vm_DiskWriteBytesPerse[0] = delta_get_hyp_val( 'Win32_PerfRawData_Counters_HyperVVirtualStorageDevice', 'WriteBytesPersec', $hyp_data_comp_act, $hyp_data_comp_last, $vm_name_diff );
    }
    if ( $vm_DiskWriteBytesPerse[0] eq "" || $vm_DiskWriteBytesPerse[0] eq $UnDeF ) {
      $vm_DiskWriteBytesPerse[0] = "U";
    }
    else {    # sum if more numbers like "0,1,2"
      my @narr = split( ",", $vm_DiskWriteBytesPerse[0] );
      $vm_DiskWriteBytesPerse[0] = 0;
      foreach (@narr) { $vm_DiskWriteBytesPerse[0] += $_; }
    }
    print "2986 for \$entity $entity \$vm_DiskReadBytesPersec[0] $vm_DiskReadBytesPersec[0] \$vm_DiskWriteBytesPerse[0] $vm_DiskWriteBytesPerse[0]\n" if $DEBUG == 2;

    # $DEBUG = 0;

    # Net

    # CLASS: Win32_PerfRawData_NvspNicStats_HyperVVirtualNetworkAdapter
    # "Name","BytesPersec","Timestamp_PerfTime","Frequency_PerfTime","BytesReceivedPersec","BytesSentPersec"
    # "hvlinux02_Network Adapter_61538264-853b-43a0-99f5-dcfe083864c0--d599bf62-f009-4ef2-add6-1d5892df4f3b","60712415","29903862368223","2994772","53888216","6824199"
    # "hvlinux01_Network Adapter_cbd9d469-a221-4228-816f-3860110150ad--77392ce0-a661-4e13-8249-60c765b43746","66790581","29903862368223","2994772","60484772","6305809"
    # "Intel[R] 82574L Gigabit Network Connection__DEVICE_{BFEF4FE9-43CC-47AC-8097-E0B4BD66CC80}","239408559995","29903862368223","2994772","181198964451","58209595544"
    # "Virtual Switch_D576DFFB-56B1-4997-897E-0942AEBF39BB","238969981569","29903862368223","2994772","57784427572","181185553997"

    # there are two possibilities to find NET for VM
    $vm_BytesReceivedPersec[0] = "U";
    $vm_BytesSentPersec[0]     = "U";
    $vm_BytesTotalPersec[0]    = "U";

    # prepare time coeff, hmm: do not know if it would be more precise to get it directly from Timestamp_PerfTime ?
    my $vm_time_step        = delta_get_hyp_val( 'Win32_PerfRawData_PerfOS_Memory', 'Hyperv_UTC', $hyp_data_comp_act, $hyp_data_comp_last );
    my $vm_time_coefficient = $vm_time_step / 300;                                                                                             #  adjusted to 5 minutes base
    if ( $vm_time_coefficient < 1 ) {                                                                                                          # can happen when another (debug) load from cmd line or so
      $vm_time_coefficient = 1;
    }

    if ( exists $$hyp_data_comp_act->{'Win32_PerfRawData_NvspNicStats_HyperVVirtualNetworkAdapter'} ) {

      # one VM can have more adapters, add counters to one sum
      # CLASS: Win32_PerfRawData_NvspNicStats_HyperVVirtualNetworkAdapter
      # "Name","BytesPersec","Timestamp_PerfTime","Frequency_PerfTime","BytesReceivedPersec","BytesSentPersec"
      # "SRV-SQL-DEV-N02_SRV-SQL-DEV-N02_b053d289-110c-499e-98a4-6dff50bc93bd--c14392fb-3d89-440e-a56b-44a7e072a3cd","89636251572","37027116702875","2539067","89544667302","91584270"
      # "SRV-SQL-DEV-N02_SRV-SQL-DEV-N02_b053d289-110c-499e-98a4-6dff50bc93bd--11ca85b9-839d-4368-b9c6-eb7998d2d7d9","628113439","37027116702875","2539067","549465020","78648419"

      $vm_BytesReceivedPersec[0] = delta_get_hyp_val( 'Win32_PerfRawData_NvspNicStats_HyperVVirtualNetworkAdapter', 'BytesReceivedPersec', $hyp_data_comp_act, $hyp_data_comp_last, $entity );
      if ( $vm_BytesReceivedPersec[0] eq $UnDeF ) {
        if ( index( $entity, "(" ) ne -1 or index( $entity, ")" ) ne -1 ) {
          my $entity_ch = $entity;
          $entity_ch =~ s/\(/\[/g;
          $entity_ch =~ s/\)/\]/g;

          # print "3331 \$entity $entity \$entity_ch $entity_ch ,$vm_BytesReceivedPersec[0],\n";
          $vm_BytesReceivedPersec[0] = delta_get_hyp_val( 'Win32_PerfRawData_NvspNicStats_HyperVVirtualNetworkAdapter', 'BytesReceivedPersec', $hyp_data_comp_act, $hyp_data_comp_last, $entity_ch );
        }
      }
      if ( $vm_BytesReceivedPersec[0] eq $UnDeF && $vm_name_diff ne "" ) {
        $vm_BytesReceivedPersec[0] = delta_get_hyp_val( 'Win32_PerfRawData_NvspNicStats_HyperVVirtualNetworkAdapter', 'BytesReceivedPersec', $hyp_data_comp_act, $hyp_data_comp_last, $vm_name_diff );
      }
      if ( $vm_BytesReceivedPersec[0] ne $UnDeF ) {
        my @narr = split( ",", $vm_BytesReceivedPersec[0] );
        $vm_BytesReceivedPersec[0] = 0;
        foreach (@narr) { $vm_BytesReceivedPersec[0] += $_; }
        $vm_BytesReceivedPersec[0] /= $vm_time_coefficient;
      }

      $vm_BytesSentPersec[0] = delta_get_hyp_val( 'Win32_PerfRawData_NvspNicStats_HyperVVirtualNetworkAdapter', 'BytesSentPersec', $hyp_data_comp_act, $hyp_data_comp_last, $entity );
      if ( $vm_BytesSentPersec[0] eq $UnDeF ) {
        if ( index( $entity, "(" ) ne -1 or index( $entity, ")" ) ne -1 ) {
          my $entity_ch = $entity;
          $entity_ch =~ s/\(/\[/g;
          $entity_ch =~ s/\)/\]/g;
          $vm_BytesSentPersec[0] = delta_get_hyp_val( 'Win32_PerfRawData_NvspNicStats_HyperVVirtualNetworkAdapter', 'BytesSentPersec', $hyp_data_comp_act, $hyp_data_comp_last, $entity_ch );
        }
      }
      if ( $vm_BytesSentPersec[0] eq $UnDeF && $vm_name_diff ne "" ) {
        $vm_BytesSentPersec[0] = delta_get_hyp_val( 'Win32_PerfRawData_NvspNicStats_HyperVVirtualNetworkAdapter', 'BytesSentPersec', $hyp_data_comp_act, $hyp_data_comp_last, $vm_name_diff );
      }
      if ( $vm_BytesSentPersec[0] ne $UnDeF ) {
        my @narr = split( ",", $vm_BytesSentPersec[0] );
        $vm_BytesSentPersec[0] = 0;
        foreach (@narr) { $vm_BytesSentPersec[0] += $_; }
        $vm_BytesSentPersec[0] /= $vm_time_coefficient;
      }

      $vm_BytesTotalPersec[0] = delta_get_hyp_val( 'Win32_PerfRawData_NvspNicStats_HyperVVirtualNetworkAdapter', 'BytesPersec', $hyp_data_comp_act, $hyp_data_comp_last, $entity );
      if ( $vm_BytesTotalPersec[0] eq $UnDeF ) {
        if ( index( $entity, "(" ) ne -1 or index( $entity, ")" ) ne -1 ) {
          my $entity_ch = $entity;
          $entity_ch =~ s/\(/\[/g;
          $entity_ch =~ s/\)/\]/g;
          $vm_BytesTotalPersec[0] = delta_get_hyp_val( 'Win32_PerfRawData_NvspNicStats_HyperVVirtualNetworkAdapter', 'BytesPersec', $hyp_data_comp_act, $hyp_data_comp_last, $entity_ch );
        }
      }
      if ( $vm_BytesTotalPersec[0] eq $UnDeF && $vm_name_diff ne "" ) {
        $vm_BytesTotalPersec[0] = delta_get_hyp_val( 'Win32_PerfRawData_NvspNicStats_HyperVVirtualNetworkAdapter', 'BytesPersec', $hyp_data_comp_act, $hyp_data_comp_last, $vm_name_diff );
      }
      if ( $vm_BytesTotalPersec[0] ne $UnDeF ) {
        my @narr = split( ",", $vm_BytesTotalPersec[0] );
        $vm_BytesTotalPersec[0] = 0;
        foreach (@narr) { $vm_BytesTotalPersec[0] += $_; }
        $vm_BytesTotalPersec[0] /= $vm_time_coefficient;
      }

      # print "3032 $vm_BytesReceivedPersec[0] $vm_BytesSentPersec[0] $vm_BytesTotalPersec[0]  $entity\n";
    }
    if ( $vm_BytesReceivedPersec[0] eq $UnDeF && exists $$hyp_data_comp_act->{'Win32_PerfRawData_NvspPortStats_HyperVVirtualSwitchPort'} && exists $$hyp_data_comp_act->{'Msvm_ElementSettingData'} ) {

      $entity_uuid = get_hyp_val( 'Msvm_ComputerSystem', 'Name', $hyp_data_comp_act, $entity );
      print "Note           : (F$server_count) no data from Win32_PerfRawData_NvspNicStats_HyperVVirtualNetworkAdapter for entity $entity $entity_uuid\n" if $DEBUG == 2;

      # way to identify switch port to VM, which is using it
      # CLASS: Msvm_ElementSettingData
      # "ManagedElement","SettingData"
      # "\\HVNODE01\root\virtualization\v2:Msvm_EthernetSwitchPort.CreationClassName="Msvm_EthernetSwitchPort",DeviceID="Microsoft:D71D793B-0D88-43E9-A66A-453C98082258",SystemCreationClassName="Msvm_VirtualEthernetSwitch",SystemName="6EB18D68-71D3-46AD-B6FF-CF1FD5256D8E"","\\HVNODE01\root\virtualization\v2:Msvm_EthernetPortAllocationSettingData.InstanceID="Microsoft:61538264-853B-43A0-99F5-DCFE083864C0\\d599bf62-f009-4ef2-add6-1d5892df4f3b\\C""
      # "\\HVNODE01\root\virtualization\v2:Msvm_EthernetSwitchPort.CreationClassName="Msvm_EthernetSwitchPort",DeviceID="Microsoft:D266985C-51AC-4C00-81E9-91A17B7E08AC",SystemCreationClassName="Msvm_VirtualEthernetSwitch",SystemName="6EB18D68-71D3-46AD-B6FF-CF1FD5256D8E"","\\HVNODE01\root\virtualization\v2:Msvm_EthernetPortAllocationSettingData.InstanceID="Microsoft:CBD9D469-A221-4228-816F-3860110150AD\\77392ce0-a661-4e13-8249-60c765b43746\\C""

      # CLASS: Win32_PerfRawData_NvspPortStats_HyperVVirtualSwitchPort
      # "Name","BytesPersec","Timestamp_PerfTime","Frequency_PerfTime","BytesReceivedPersec","BytesSentPersec"
      # "6EB18D68-71D3-46AD-B6FF-CF1FD5256D8E_D71D793B-0D88-43E9-A66A-453C98082258","23934152268","61482940656805","2994772","101419968","23832732300"
      # "6EB18D68-71D3-46AD-B6FF-CF1FD5256D8E_D266985C-51AC-4C00-81E9-91A17B7E08AC","170350118","61482940656805","2994772","13672846","156677272"

      # CLASS: Msvm_ComputerSystem
      # "Name","Caption","Description","ElementName","EnabledState","HealthState","NumberOfNumaNodes","OperatingStatus","Status","StatusDescriptions"
      # "HVNODE01","Hosting Computer System","Microsoft Hosting Computer System","HVNODE01","2","5","1",,"OK","OK"
      # "61538264-853B-43A0-99F5-DCFE083864C0","Virtual Machine","Microsoft Virtual Machine","hvlinux02","2","5","1",,"OK","Operating normally"
      # "CBD9D469-A221-4228-816F-3860110150AD","Virtual Machine","Microsoft Virtual Machine","hvlinux01","2","5","1",,"OK","Operating normally"

      my @vm_ports_m_e = split( ",", get_hyp_val( 'Msvm_ElementSettingData', 'ManagedElement', $hyp_data_comp_act, 'Msvm_EthernetSwitchPort' ) );
      my @vm_ports_s_d = split( ",", get_hyp_val( 'Msvm_ElementSettingData', 'SettingData',    $hyp_data_comp_act, 'Msvm_EthernetSwitchPort' ) );

      # print "3057 \@vm_ports_s_d       : (F$server_count) @vm_ports_s_d\n @vm_ports_m_e\n";
      my ($index) = grep { $vm_ports_s_d[$_] =~ $entity_uuid } 0 .. $#vm_ports_s_d;    # is it  ?
      # print "3059 \$index $index found $entity_uuid\n";
      my $vm_port = $vm_ports_m_e[$index];
      # print "3061 \$vm_port $vm_port\n";
      $vm_port =~ s/.*.DeviceID="Microsoft://;
      $vm_port =~ s/".SystemCreation.*//;
      # print "3064 \$vm_port $vm_port\n";
      $vm_BytesReceivedPersec[0] = delta_get_hyp_val( 'Win32_PerfRawData_NvspPortStats_HyperVVirtualSwitchPort', 'BytesSentPersec', $hyp_data_comp_act, $hyp_data_comp_last, $vm_port );
      $vm_BytesReceivedPersec[0] = 0;
      $vm_BytesReceivedPersec[0] /= $vm_time_coefficient if $vm_BytesReceivedPersec[0] ne "UnDeFiNeD";

      $vm_BytesSentPersec[0] = delta_get_hyp_val( 'Win32_PerfRawData_NvspPortStats_HyperVVirtualSwitchPort', 'BytesReceivedPersec', $hyp_data_comp_act, $hyp_data_comp_last, $vm_port );
      $vm_BytesSentPersec[0] = 0;
      $vm_BytesSentPersec[0] /= $vm_time_coefficient if $vm_BytesSentPersec[0] ne "UnDeFiNeD";

      $vm_BytesTotalPersec[0] = $vm_BytesReceivedPersec[0] + $vm_BytesSentPersec[0];

      # print "3068 $vm_BytesReceivedPersec[0] $vm_BytesSentPersec[0] $vm_BytesTotalPersec[0]\n";

    }
    else {
      print "Note           : (F$server_count) no data from Win32_PerfRawData_NvspPortStats_HyperVVirtualSwitchPort or Msvm_ElementSettingData\n" if $DEBUG == 2;
      $vm_BytesReceivedPersec[0] = "U" if $vm_BytesReceivedPersec[0] eq $UnDeF;
      $vm_BytesSentPersec[0]     = "U" if $vm_BytesSentPersec[0] eq $UnDeF;
      $vm_BytesTotalPersec[0]    = "U" if $vm_BytesTotalPersec[0] eq $UnDeF;
    }
    # print "3086 \$vm_BytesReceivedPersec[0] $vm_BytesReceivedPersec[0] \$vm_BytesSentPersec[0] $vm_BytesSentPersec[0] \$vm_BytesTotalPersec[0] $vm_BytesTotalPersec[0]  $entity\n";

    $vm_vCPU[0] = "$vm_name_vcpu{$entity}";

    # CPU
    #
    # class: Win32_PerfRawData_HvStats_HyperVHypervisorVirtualProcessor
    # Frequency_PerfTime|Name|PercentTotalRunTime|Timestamp_PerfTime
    # 3117912|WinXP:Hv VP 1|3272009389048|6220968390660
    # 3117912|WinXP:Hv VP 0|3283077517400|6220968390660
    # 3117912|XoruX-master:Hv VP 1|9806837924|6220968390660
    # 3117912|XoruX-master:Hv VP 0|14282384764|6220968390660
    # 3117912|CentOS01:Hv VP 0|57059017497|6220968390660
    # 3117912|_Total|6636235146633|6220968390660

    my $summ      = 0;
    my @value_arr = "";

    my $values = delta_get_hyp_val( 'Win32_PerfRawData_HvStats_HyperVHypervisorVirtualProcessor', 'PercentTotalRunTime', $hyp_data_comp_act, $hyp_data_comp_last, $entity );

    # print "2893 \$values ,$values, \$entity $entity\n";
    if ( $values eq "" || $values eq $UnDeF ) {    # something wrong, if Name contains '(' or ')' try againg with '[' or ']'
      if ( index( $entity, "(" ) ne -1 or index( $entity, ")" ) ne -1 ) {
        my $entity_ch = $entity;
        $entity_ch =~ s/\(/\[/g;
        $entity_ch =~ s/\)/\]/g;
        $values = delta_get_hyp_val( 'Win32_PerfRawData_HvStats_HyperVHypervisorVirtualProcessor', 'PercentTotalRunTime', $hyp_data_comp_act, $hyp_data_comp_last, $entity_ch );
      }
    }
    if ( ( $values eq "" || $values eq $UnDeF ) && $vm_name_diff ne "" ) {
      $values = delta_get_hyp_val( 'Win32_PerfRawData_HvStats_HyperVHypervisorVirtualProcessor', 'PercentTotalRunTime', $hyp_data_comp_act, $hyp_data_comp_last, $vm_name_diff );
    }
    if ( $values eq "" || $values eq $UnDeF ) {
      error( "(F$server_count) not valid vm_Timestamp_PerfTime[0] for entity $entity " . __FILE__ . ":" . __LINE__ );
      $vm_PercentTotalRunTime[0] = "U";
    }
    else {
      @value_arr = split( /,/, $values );
      $summ      = 0;
      if ( $vm_name_vcpu{$entity} ne $UnDeF ) {
        for ( my $i = 0; $i < $vm_name_vcpu{$entity}; $i++ ) {
          $summ += $value_arr[$i] if defined $value_arr[$i] && $value_arr[$i] ne $UnDeF;
        }
        $vm_PercentTotalRunTime[0] = int( $summ / $vm_name_vcpu{$entity} );    # in case of 2012
                                                                               # $vm_PercentTotalRunTime[0] = int ($summ);
      }
    }

    # print "2917 \$values ,$values, \$entity $entity\n";
    $values = delta_get_hyp_val( 'Win32_PerfRawData_HvStats_HyperVHypervisorVirtualProcessor', 'Timestamp_PerfTime', $hyp_data_comp_act, $hyp_data_comp_last, $entity );
    if ( $values eq "" || $values eq $UnDeF ) {    # something wrong, if Name contains '(' or ')' try againg with '[' or ']'
      if ( index( $entity, "(" ) ne -1 or index( $entity, ")" ) ne -1 ) {
        my $entity_ch = $entity;
        $entity_ch =~ s/\(/\[/g;
        $entity_ch =~ s/\)/\]/g;
        $values = delta_get_hyp_val( 'Win32_PerfRawData_HvStats_HyperVHypervisorVirtualProcessor', 'Timestamp_PerfTime', $hyp_data_comp_act, $hyp_data_comp_last, $entity_ch );
      }
    }
    if ( ( $values eq "" || $values eq $UnDeF ) && $vm_name_diff ne "" ) {
      $values = delta_get_hyp_val( 'Win32_PerfRawData_HvStats_HyperVHypervisorVirtualProcessor', 'Timestamp_PerfTime', $hyp_data_comp_act, $hyp_data_comp_last, $vm_name_diff );
    }
    if ( $values eq "" || $values eq $UnDeF ) {
      error( "(F$server_count) not valid vm_Timestamp_PerfTime[0] for entity $entity " . __FILE__ . ":" . __LINE__ );
      $vm_Timestamp_PerfTime[0] = "U";
    }
    else {
      # $vm_Timestamp_PerfTime[0] = int ($summ / $vm_name_vcpu{$entity});
      # $vm_Timestamp_PerfTime[0] = int($summ);  # no, you cannot make summ here, get only one time difference e.g. 1st
      $vm_Timestamp_PerfTime[0] = ( split( /,/, $values ) )[0];
      if ( $vm_Timestamp_PerfTime[0] eq "" ) {
        print "Note           : (F$server_count) not valid vm_Timestamp_PerfTime[0]\n";
        $vm_Timestamp_PerfTime[0] = "U";
      }
    }
    print "\$entity $entity \$vm_PercentTotalRunTime[0] $vm_PercentTotalRunTime[0] \$vm_Timestamp_PerfTime[0] $vm_Timestamp_PerfTime[0]\n" if $DEBUG == 2;

    # $DEBUG = 0;
    # return;
  }
  else {    # host_system
            #
    ### data digging
    #

    # in case of standalone windows
#    if ( $vm_vCPU[0] eq "U" ) {
      if ( exists $$hyp_data_comp_act->{'Win32_ComputerSystem'} ) {
#        $vm_vCPU[0] = get_hyp_val( 'Win32_ComputerSystem', 'NumberOfProcessors', $hyp_data_comp_act );
        $vm_vCPU[0] = get_hyp_val( 'Win32_ComputerSystem', 'NumberOfLogicalProcessors', $hyp_data_comp_act );
      }
      if ( $vm_vCPU[0] eq $UnDeF || $vm_vCPU[0] eq "U" ) {
        $vm_vCPU[0] = get_hyp_val( 'Win32_Processor', 'NumberOfCores', $hyp_data_comp_act );
        if ( $vm_vCPU[0] ne $UnDeF ) {
          my @num_cpu = split( ",", $vm_vCPU[0] );
          my $suma    = 0;
          foreach my $num_proc (@num_cpu) {
            $suma += $num_proc;
          }
          $vm_vCPU[0] = $suma;

          # print "3440 \$vm_vCPU[0] $vm_vCPU[0] \@num_cpu @num_cpu\n";
        }
      }
      if ( not isdigit( $vm_vCPU[0] ) ) {
        $vm_vCPU[0] = "U";
        error( "(F$server_count) cannot get vm_vCPU[0] for standalone windows" . __FILE__ . ":" . __LINE__ );
      }

      # print "3362 \$vm_vCPU[0] $vm_vCPU[0]\n";
      # print Dumper($$hyp_data_comp_act->{'Win32_Processor'});
      print_hyperv_debug("2766 \$vm_vCPU[0] $vm_vCPU[0] standalone windows ?\n") if $DEBUG == 2;
#    }

    $vm_PercentTotalRunTime[0] = "";

    my $standalone = 0;
    system("touch $wrkdir/$managedname/standalone");
#    $standalone = 1;
    # print "standalone     : touch file $wrkdir/$managedname/standalone\n";

    # comment following 'if clause' for using PerfOS counter - i.e. without hyperv counter
    if ( exists $$hyp_data_comp_act->{'Win32_PerfRawData_HvStats_HyperVHypervisorLogicalProcessor'} ) {
#      $vm_PercentTotalRunTime[0] = delta_get_hyp_val( 'Win32_PerfRawData_HvStats_HyperVHypervisorLogicalProcessor', 'PercentTotalRunTime', $hyp_data_comp_act, $hyp_data_comp_last, '_Total' );
      unlink "$wrkdir/$managedname/standalone";
	  print "NOT standalone : unlink file $wrkdir/$managedname/standalone\n";
    }

    # print "3528 \$vm_PercentTotalRunTime[0] $vm_PercentTotalRunTime[0]\n";
    my $source_vm_PercentTotalRunTime = "source_vm_PercentTotalRunTime";
    my $source_vm_Timestamp_PerfTime  = "source_vm_Timestamp_PerfTime";

    # CLASS: Win32_PerfRawData_PerfOS_Processor
    # "Name","PercentUserTime","Timestamp_PerfTime","Frequency_PerfTime","Timestamp_Sys100NS","PercentProcessorTime"
    # "0","8263013125000","46105455298518","2243482","134371416343178504","189738397500000"
    # "1","9311644375000","46105455298518","2243482","134371416343178504","190899835625000"
    # "_Total","8787328750000","46105455298518","2243482","134371416343178504","190319116562500"

    # use only CLASS: Win32_PerfRawData_PerfOS_Processor for all types of windows 10/26
	

    if ( $vm_PercentTotalRunTime[0] eq "" ) {

      # probably standalone windows !!! use PercentProcessorTime
      # old win e.g. 2008 does not have PercentProcessorTime and Timestamp_Sys100NS so use PercentUserTime and Timestamp_PerfTime
      if ( exists $$hyp_data_comp_act->{'Win32_PerfRawData_PerfOS_Processor'} && exists $$hyp_data_comp_last->{'Win32_PerfRawData_PerfOS_Processor'} ) {
        if ( index( $$hyp_data_comp_act->{'Win32_PerfRawData_PerfOS_Processor'}[0], "PercentProcessorTime" ) != -1 ) {
          $vm_PercentTotalRunTime[0] = delta_get_hyp_val( 'Win32_PerfRawData_PerfOS_Processor', 'PercentProcessorTime', $hyp_data_comp_act, $hyp_data_comp_last, '_Total' );
          $source_vm_PercentTotalRunTime = "PercentProcessorTime";
        }
        else {
          $vm_PercentTotalRunTime[0] = delta_get_hyp_val( 'Win32_PerfRawData_PerfOS_Processor', 'PercentUserTime', $hyp_data_comp_act, $hyp_data_comp_last, '_Total' );
          $source_vm_PercentTotalRunTime = "PercentUserTime";
        }
        if ( $vm_PercentTotalRunTime[0] eq $UnDeF ) {    # || ($managedname eq "DESKTOP-ISG7U4Q" || $managedname eq "DESKTOP-O79DK45")) l_curly # probably old win agent
                                                         # not sufficient data
          print_hyperv_debug("3740 no data for Win32_PerfRawData_PerfOS_Processor - exiting\n");
          return;
        }
        system("touch $wrkdir/$managedname/standalone");
        $standalone = 1;
        print "standalone     : touch file $wrkdir/$managedname/standalone\n";
      }
      else {
        # not sufficient data
        print_hyperv_debug("3749 no data for Win32_PerfRawData_PerfOS_Processor - exiting\n");
        return;
      }
    }

    # print "3540 \$vm_PercentTotalRunTime[0] $vm_PercentTotalRunTime[0]\n";
    $vm_Timestamp_PerfTime[0] = "";

    # comment following 'if clause' for using PerfOS counter - i.e. without hyperv counter (debug purpose)
#    if ( exists $$hyp_data_comp_act->{'Win32_PerfRawData_HvStats_HyperVHypervisorLogicalProcessor'} ) {
#      $vm_Timestamp_PerfTime[0] = delta_get_hyp_val( 'Win32_PerfRawData_HvStats_HyperVHypervisorLogicalProcessor', 'Timestamp_PerfTime', $hyp_data_comp_act, $hyp_data_comp_last, '_Total' );
#    }

    # print "3547 \$vm_Timestamp_PerfTime[0] $vm_Timestamp_PerfTime[0]\n";
    if ( $vm_Timestamp_PerfTime[0] eq "" ) {    # !!! use Timestamp_Sys100NS
      if ( exists $$hyp_data_comp_act->{'Win32_PerfRawData_PerfOS_Processor'} && exists $$hyp_data_comp_last->{'Win32_PerfRawData_PerfOS_Processor'} ) {
        if ( index( $$hyp_data_comp_act->{'Win32_PerfRawData_PerfOS_Processor'}[0], "Timestamp_Sys100NS" ) != -1 ) {
          $vm_Timestamp_PerfTime[0] = delta_get_hyp_val( 'Win32_PerfRawData_PerfOS_Processor', 'Timestamp_Sys100NS', $hyp_data_comp_act, $hyp_data_comp_last, '_Total' );
          $source_vm_Timestamp_PerfTime = "Timestamp_Sys100NS";
        }
        else {
          $vm_Timestamp_PerfTime[0] = delta_get_hyp_val( 'Win32_PerfRawData_PerfOS_Processor', 'Timestamp_PerfTime', $hyp_data_comp_act, $hyp_data_comp_last, '_Total' );
          $source_vm_Timestamp_PerfTime = "Timestamp_PerfTime";
        }
      }
      if ( ( $vm_Timestamp_PerfTime[0] eq $UnDeF ) or ( $vm_Timestamp_PerfTime[0] eq "" ) ) {    # || ($managedname eq "DESKTOP-ISG7U4Q" || $managedname eq "DESKTOP-O79DK45")) l_curly # probably old win agent
        print_hyperv_debug("3772 no data for Win32_PerfRawData_PerfOS_Processor - exiting\n");
        return;
      }
    }

    # print "3557 \$vm_Timestamp_PerfTime[0] $vm_Timestamp_PerfTime[0] \$vm_Frequency_PerfTime[0] $vm_Frequency_PerfTime[0] \$vm_PercentTotalRunTime[0] $vm_PercentTotalRunTime[0]\n";

    # special case ERR DATA from Win32_PerfRawData_PerfOS_Processor','PercentProcessorTime' delta is < 0, delta_get_hyp_val returns 0 # no, it is not err
    # print "3758 \$vm_PercentTotalRunTime[0] ,$vm_PercentTotalRunTime[0],\n";
    if ( $standalone && ( $vm_PercentTotalRunTime[0] > $vm_Timestamp_PerfTime[0] ) ) {
      error( "Win32_PerfRawData_PerfOS_Processor',$source_vm_PercentTotalRunTime ($vm_PercentTotalRunTime[0]) > $source_vm_Timestamp_PerfTime ($vm_Timestamp_PerfTime[0]), BAD DATA (corrected) for $managedname " . __FILE__ . ":" . __LINE__ );
      $vm_PercentTotalRunTime[0] = $vm_Timestamp_PerfTime[0];
    }

    # if ($vm_PercentTotalRunTime[0] == 0) {
    #  # $vm_PercentTotalRunTime[0] = $vm_Timestamp_PerfTime[0];
    #  error( "delta Win32_PerfRawData_PerfOS_Processor','PercentProcessorTime' is 0, BAD DATA ($vm_PercentTotalRunTime[0]) " . __FILE__ . ":" . __LINE__ );
    # }
    # print "3763 \$vm_Timestamp_PerfTime[0] $vm_Timestamp_PerfTime[0] \$vm_Frequency_PerfTime[0] $vm_Frequency_PerfTime[0] \$vm_PercentTotalRunTime[0] $vm_PercentTotalRunTime[0]\n";

    $vm_AvailableMBytes[0] = get_hyp_val( 'Win32_PerfRawData_PerfOS_Memory', 'AvailableMbytes', $hyp_data_comp_act );
    $vm_CacheBytes[0]      = get_hyp_val( 'Win32_PerfRawData_PerfOS_Memory', 'CacheBytes',      $hyp_data_comp_act );
    my $vm_time_step        = delta_get_hyp_val( 'Win32_PerfRawData_PerfOS_Memory', 'Hyperv_UTC', $hyp_data_comp_act, $hyp_data_comp_last );
    my $vm_time_coefficient = $vm_time_step / 300;                                                                                             #  adjusted to 5 minutes base
    if ( $vm_time_coefficient < 1 ) {                                                                                                          # can happen when another (debug) load from cmd line or so
      $vm_time_coefficient = 1;
    }
    print_hyperv_debug("3012 \$vm_AvailableMBytes[0] $vm_AvailableMBytes[0] \$vm_CacheBytes[0] $vm_CacheBytes[0] \$vm_time_step $vm_time_step\n") if $DEBUG == 2;
    $vm_PagesInputPersec[0] = delta_get_hyp_val( 'Win32_PerfRawData_PerfOS_Memory', 'PagesInputPersec', $hyp_data_comp_act, $hyp_data_comp_last );
    $vm_PagesInputPersec[0] /= $vm_time_coefficient;
	$vm_PagesInputPersec[0] *= 10;
    $vm_PagesOutputPersec[0] = delta_get_hyp_val( 'Win32_PerfRawData_PerfOS_Memory', 'PagesOutputPersec', $hyp_data_comp_act, $hyp_data_comp_last );
    $vm_PagesOutputPersec[0] /= $vm_time_coefficient;
	$vm_PagesOutputPersec[0] *= 10;
    # * 10 came from comparison with lpar2rrd

    # CLASS: Win32_PageFileUsage
    # "AllocatedBaseSize","CurrentUsage","Name","Status"
    # "9729","1312","C:\pagefile.sys",
    # there can be more pagefiles in different discs
    if ( exists $$hyp_data_comp_act->{'Win32_PageFileUsage'} ) {
      $vm_DiskBytesPersec[0] = get_hyp_val( 'Win32_PageFileUsage', 'AllocatedBaseSize', $hyp_data_comp_act );
      if ( index( $vm_DiskBytesPersec[0], "," ) ne -1 ) {
        my $sum   = 0;
        my @array = split( ",", $vm_DiskBytesPersec[0] );
        for (@array) {
          $sum += $_;
        }
        $vm_DiskBytesPersec[0] = $sum;
      }
      $vm_DiskTransfersPersec[0] = get_hyp_val( 'Win32_PageFileUsage', 'CurrentUsage', $hyp_data_comp_act );
      if ( index( $vm_DiskTransfersPersec[0], "," ) ne -1 ) {
        my $sum   = 0;
        my @array = split( ",", $vm_DiskTransfersPersec[0] );
        for (@array) {
          $sum += $_;
        }
        $vm_DiskTransfersPersec[0] = $sum;
      }
      # prepare paging 2 in percent
      $vm_DiskTransfersPersec[0] = $vm_DiskTransfersPersec[0]/$vm_DiskBytesPersec[0] * 100;

      my $page_file_path      = get_hyp_val( 'Win32_PageFileUsage', 'Name', $hyp_data_comp_act );
      my $page_file_name_save = "$wrkdir/$managedname/$host/page_file_name.txt";
      if ( open my $FH, ">", "$page_file_name_save" ) {
        print $FH "$page_file_path";
        close FH;
      }
      else {
        error( "can't open $page_file_name_save: $!" . __FILE__ . ":" . __LINE__ );
      }

      # print "3078 \$vm_DiskBytesPersec[0] $vm_DiskBytesPersec[0] \$vm_DiskTransfersPersec[0] $vm_DiskTransfersPersec[0]\n";
      # print Dumper (3079, $$hyp_data_comp_act->{'Win32_PageFileUsage'});

      # necessary to cleanup old data
      $$hyp_data_comp_act->{'Win32_PageFileUsage'} = ();

      # print STDERR "3078 server page file is $page_file_path in $page_file_name_save\n";
      # in case more page files
      # 3078 $vm_DiskBytesPersec[0] 1280,4096 $vm_DiskTransfersPersec[0] 21,86
      # $VAR1 = 3079;
      # $VAR2 = [
      #           '"AllocatedBaseSize","CurrentUsage","Name","Status",Hyperv_UTC',
      #           '"1280","21","C:\\pagefile.sys",,1662638175',
      #           '"4096","86","D:\\pagefile.sys",,1662638175'
      #         ];
    }
    else {
      $vm_DiskBytesPersec[0]     = "U";
      $vm_DiskTransfersPersec[0] = "U";
    }
    # here add queue & process metrics to main data line for server
    # CPU queue, processes, threads, calls

    #date 11/01/2021 10:22:03  Unix 1635758523
    #Get-wmiobject -Query select ProcessorQueueLength,Processes,Threads,SystemCallsPersec,Timestamp_PerfTime from Win32_PerfRawData_PerfOS_System -cn @{Name=s2d}.Name -EA silentlyContinue |
    #Select-Object ProcessorQueueLength Processes Threads SystemCallsPersec Timestamp_PerfTime
    #CLASS: Win32_PerfRawData_PerfOS_System
    #"ProcessorQueueLength","Processes","Threads","SystemCallsPersec","Timestamp_PerfTime"
    #"0","129","1961","3127817546","23314349945129"

    my $class = 'Win32_PerfRawData_PerfOS_System';
    my $i     = 0;
    print_hyperv_debug("4336 go for PerfOS_System\n") if $DEBUG == 2;
    while ( defined $$hyp_data_comp_act->{$class}[$i] ) {
      my $hyp_line = $$hyp_data_comp_act->{$class}[$i];
      $i++;
      print_hyperv_debug("4340 hyp2rrd.pl $hyp_line\n") if $DEBUG == 2;
      $hyp_line =~ s/\"//g;
      # $update_string = "$first_update_time";
      # $input_vm_uuid = "CPUqueue";
      $type_sam      = "m";
      $last_file     = "";
#      my ( $CPU_ProcessorQueueLength, $CPU_processes, $CPU_threads, $CPU_SystemCallsPersec, $Timestamp_PerfTime ) = (0) x 5;

      if ( exists $$hyp_data_comp_act->{'Win32_PerfRawData_PerfOS_System'} && exists $$hyp_data_comp_last->{'Win32_PerfRawData_PerfOS_System'} ) {
        $CPU_ProcessorQueueLength = get_hyp_val( 'Win32_PerfRawData_PerfOS_System', 'ProcessorQueueLength', $hyp_data_comp_act );
        $CPU_ProcessorQueueLength = "U" if !defined $CPU_ProcessorQueueLength or $CPU_ProcessorQueueLength eq $UnDeF;
        ( $CPU_ProcessorQueueLength, undef ) = split( ",", $CPU_ProcessorQueueLength );    # in case more values -> take only the 1st
        $CPU_processes = get_hyp_val( 'Win32_PerfRawData_PerfOS_System', 'Processes', $hyp_data_comp_act );
        $CPU_processes = "U" if !defined $CPU_processes or $CPU_processes eq $UnDeF;
        ( $CPU_processes, undef ) = split( ",", $CPU_processes );                          # in case more values -> take only the 1st
        $CPU_threads = get_hyp_val( 'Win32_PerfRawData_PerfOS_System', 'Threads', $hyp_data_comp_act );
        $CPU_threads = "U" if !defined $CPU_threads or $CPU_threads eq $UnDeF;
        ( $CPU_threads, undef ) = split( ",", $CPU_threads );                              # in case more values -> take only the 1st
        $CPU_SystemCallsPersec = delta_get_hyp_val( 'Win32_PerfRawData_PerfOS_System', 'SystemCallsPersec', $hyp_data_comp_act, $hyp_data_comp_last );
        $CPU_SystemCallsPersec = "U" if !defined $CPU_SystemCallsPersec or $CPU_SystemCallsPersec eq $UnDeF;
        ( $CPU_SystemCallsPersec, undef ) = split( ",", $CPU_SystemCallsPersec );          # in case more values -> take only the 1st
        $Timestamp_PerfTime = delta_get_hyp_val( 'Win32_PerfRawData_PerfOS_System', 'Timestamp_PerfTime', $hyp_data_comp_act, $hyp_data_comp_last );
        $Timestamp_PerfTime = "U" if !defined $Timestamp_PerfTime or $Timestamp_PerfTime eq $UnDeF;
        ( $Timestamp_PerfTime, undef ) = split( ",", $Timestamp_PerfTime );                # in case more values -> take only the 1st
      }
      print_hyperv_debug("4374 $CPU_ProcessorQueueLength $CPU_processes $CPU_threads $CPU_SystemCallsPersec $Timestamp_PerfTime\n") if $DEBUG == 2;

      # U instead of SystemCalls because of big numbers
      # $update_string .= ",$CPU_ProcessorQueueLength,$CPU_processes,$CPU_threads,$CPU_SystemCallsPersec,$Timestamp_PerfTime";
      # print_hyperv_debug("3332 load_data ($managedname_save,$host_save,$wrkdir,\$update_string,$type_sam,$act_time,$HMC,$IVM,$SDMC,$step,$DEBUG,\@lpar_trans,$last_file,$no_time,$SSH,$hmc_user,$input_vm_uuid,$entity_type,(F$server_count)); \$update_string $update_string\n") if $DEBUG == 2;
#     my $res_update = load_data( $managedname_save, $host_save, $wrkdir, \$update_string, $type_sam, $act_time, $HMC, $IVM, $SDMC, $step, $DEBUG, \@lpar_trans, $last_file, $no_time, $SSH, $hmc_user, $input_vm_uuid, $entity_type, "(F$server_count)" );
      $i++;
    }


    # CLASS: Win32_PerfRawData_PerfDisk_PhysicalDisk

    $vm_DiskReadBytesPersec[0] = "U";
    $vm_DiskReadsPersec[0]     = "U";
    $vm_DiskWriteBytesPerse[0] = "U";
    $vm_DiskWritesPersec[0]    = "U";

    if ( exists $$hyp_data_comp_act->{'Win32_PerfRawData_PerfDisk_PhysicalDisk'} && exists $$hyp_data_comp_last->{'Win32_PerfRawData_PerfDisk_PhysicalDisk'} ) {

      #    $vm_DiskBytesPersec[0] = delta_get_hyp_val('Win32_PerfRawData_PerfDisk_PhysicalDisk','DiskBytesPersec', $hyp_data_comp_act, $hyp_data_comp_last,'_Total');
      $vm_DiskReadBytesPersec[0] = delta_get_hyp_val( 'Win32_PerfRawData_PerfDisk_PhysicalDisk', 'DiskReadBytesPersec', $hyp_data_comp_act, $hyp_data_comp_last, '_Total' );
      $vm_DiskReadBytesPersec[0] = "U" if !defined $vm_DiskReadBytesPersec[0] or $vm_DiskReadBytesPersec[0] eq $UnDeF;

      $vm_DiskReadsPersec[0] = delta_get_hyp_val( 'Win32_PerfRawData_PerfDisk_PhysicalDisk', 'DiskReadsPersec', $hyp_data_comp_act, $hyp_data_comp_last, '_Total' );
      $vm_DiskReadsPersec[0] = "U" if !defined $vm_DiskReadsPersec[0] or $vm_DiskReadsPersec[0] eq $UnDeF;

      #    $vm_DiskTransfersPersec[0] = delta_get_hyp_val('Win32_PerfRawData_PerfDisk_PhysicalDisk','DiskTransfersPersec', $hyp_data_comp_act, $hyp_data_comp_last,'_Total');
      $vm_DiskWriteBytesPerse[0] = delta_get_hyp_val( 'Win32_PerfRawData_PerfDisk_PhysicalDisk', 'DiskWriteBytesPersec', $hyp_data_comp_act, $hyp_data_comp_last, '_Total' );
      $vm_DiskWriteBytesPerse[0] = "U" if !defined $vm_DiskWriteBytesPerse[0] or $vm_DiskWriteBytesPerse[0] eq $UnDeF;

      $vm_DiskWritesPersec[0] = delta_get_hyp_val( 'Win32_PerfRawData_PerfDisk_PhysicalDisk', 'DiskWritesPersec', $hyp_data_comp_act, $hyp_data_comp_last, '_Total' );
      $vm_DiskWritesPersec[0] = "U" if !defined $vm_DiskWritesPersec[0] or $vm_DiskWritesPersec[0] eq $UnDeF;
    }

    # CLASS: Win32_PerfRawData_Tcpip_NetworkInterface

    my @values = split( ",", delta_get_hyp_val( 'Win32_PerfRawData_Tcpip_NetworkInterface', 'BytesReceivedPersec', $hyp_data_comp_act, $hyp_data_comp_last ) );

    # prepare summ
    # example 16038813212 0 501059 0 0 0
    # print "3686-------- \@values @values\n";
    $vm_BytesReceivedPersec[0] = eval join '+', @values;
    @values                    = split( ",", delta_get_hyp_val( 'Win32_PerfRawData_Tcpip_NetworkInterface', 'BytesSentPersec', $hyp_data_comp_act, $hyp_data_comp_last ) );
	# print "3689-------- \@values @values\n";
    $vm_BytesSentPersec[0]     = eval join '+', @values;
    @values                    = split( ",", delta_get_hyp_val( 'Win32_PerfRawData_Tcpip_NetworkInterface', 'BytesTotalPersec', $hyp_data_comp_act, $hyp_data_comp_last ) );
	# print "3692-------- \@values @values\n";
    $vm_BytesTotalPersec[0]    = eval join '+', @values;
#    $vm_BytesReceivedPersec[0] /= 1024; # according lpar2rrd graph
#	$vm_BytesSentPersec[0]     /= 1024; # according lpar2rrd graph 
#    $vm_BytesTotalPersec[0]    /= 1024; # this is not used then in graphs

    my $Timestamp_PerfTime = delta_get_hyp_val( 'Win32_PerfRawData_Tcpip_NetworkInterface', 'Timestamp_PerfTime', $hyp_data_comp_act, $hyp_data_comp_last );
	my @time_time_arr = split( ",", $Timestamp_PerfTime );
	$Timestamp_PerfTime = 0;
	foreach (@time_time_arr) {
      if ($_ != 0) {
		$Timestamp_PerfTime = $_;
		last;
	  }
	}
    # ( $Timestamp_PerfTime, undef ) = split( ",", $Timestamp_PerfTime );    # in case more values -> take the one which is not 0
    my $Frequency_PerfTime = get_hyp_val( 'Win32_PerfRawData_Tcpip_NetworkInterface', 'Frequency_PerfTime', $hyp_data_comp_act );
    ( $Frequency_PerfTime, undef ) = split( ",", $Frequency_PerfTime );      # in case more values -> take the 1st
    # print "3702-------- \$vm_BytesTotalPersec[0] $vm_BytesTotalPersec[0] \$vm_BytesSentPersec[0] $vm_BytesSentPersec[0] \$vm_BytesReceivedPersec[0] $vm_BytesReceivedPersec[0]\n";
    # print "3703-------- \$Timestamp_PerfTime $Timestamp_PerfTime \$Frequency_PerfTime $Frequency_PerfTime\n";
	my $n_vm_BytesTotalPersec = 0;
    $n_vm_BytesTotalPersec = $vm_BytesTotalPersec[0] / ($Timestamp_PerfTime/$Frequency_PerfTime) if $Timestamp_PerfTime != 0;
    my $n_vm_BytesSentPersec = 0; 
    $n_vm_BytesSentPersec  = $vm_BytesSentPersec[0] / ($Timestamp_PerfTime/$Frequency_PerfTime) if $Timestamp_PerfTime != 0;
	my $n_vm_BytesReceivedPersec = 0;
    $n_vm_BytesReceivedPersec = $vm_BytesReceivedPersec[0] / ($Timestamp_PerfTime/$Frequency_PerfTime) if $Timestamp_PerfTime != 0;
    # print "3707-------- \$n_vm_BytesTotalPersec $n_vm_BytesTotalPersec \$n_vm_BytesSentPersec $n_vm_BytesSentPersec \$n_vm_BytesReceivedPersec $n_vm_BytesReceivedPersec\n";
    $vm_BytesReceivedPersec[0] = $n_vm_BytesReceivedPersec;
    $vm_BytesSentPersec[0]     = $n_vm_BytesSentPersec;
    $vm_BytesTotalPersec[0]    = $n_vm_BytesTotalPersec;

    # win processes: JOB graphs
    #
    if ( exists $$hyp_data_comp_act->{'Win32_Process'} ) {

      # print "3790 Process -----------------------------------start\n";
      # print Dumper $$hyp_data_comp_act->{'Win32_Process'};

      my $line = $$hyp_data_comp_act->{'Win32_Process'}[1];

      # $line "System Idle Process","0","0","8192",1630567256
      ( undef, undef, undef, undef, $hyp_utc, undef ) = split ",", $line;

      # print "3794 Process \$line $line \$hyp_utc $hyp_utc for data in $pth for \$managedname $managedname\n";
      my $managedname_dir     = "$pth/$managedname";
      my $job_managedname_dir = "$pth/$managedname/JOB/";

      # create JOB dir if it is not
      my $dirs_ok = 1;
      if ( ( -e $managedname_dir or mkdir $managedname_dir ) and ( -e $job_managedname_dir or mkdir $job_managedname_dir ) ) {

      }
      else {
        error( "cannot create job dir " . __FILE__ . ":" . __LINE__ );
        $dirs_ok = 0;
      }
      my $dirios;
      my @process_files = ();
      if ( opendir( $dirios, "$job_managedname_dir" ) ) {
        @process_files = grep /\d{10}\.txt$/, readdir($dirios);
      }
      else {
        error("cannot open dir $job_managedname_dir");
        @process_files = ();
      }
      if ( !scalar @process_files ) {

        # 1st file always save
        my $file_name = "$job_managedname_dir/$hyp_utc" . ".txt";
        if ( open FH, ">$file_name" ) {
          print FH join "\n", @{ $$hyp_data_comp_act->{'Win32_Process'} };
          print FH "\n";
          close FH;
        }
        else {
          error( "can't open $file_name: $!" . __FILE__ . ":" . __LINE__ );
        }
      }
      else {    # save only if time is in new half_hour since latest file
                # take the time from latest file name
        my $latest_file_name = ( sort @process_files )[-1];
        $latest_file_name =~ s/\.txt//;
        my $latest_time = $latest_file_name;
        if ( $latest_time !~ /\d\d\d\d\d\d\d\d\d\d/ ) {
          error( "bad file name \$latest_file_name $latest_file_name, skip processes lines " . __FILE__ . ":" . __LINE__ );
        }
        else {
          # get next half_time time
          $latest_time = ( int( $latest_time / 1800 ) + 1 ) * 1800;
          $latest_time = $latest_time + 100;                          # it seems to be better, it must be more than half hour
          if ( $hyp_utc > $latest_time ) {

            # print "3846 \$latest_file_name $latest_file_name \$latest_time $latest_time \$hyp_utc $hyp_utc\n";
            my $file_name = "$job_managedname_dir/$hyp_utc" . ".txt";
            if ( open FH, ">$file_name" ) {
              print FH join "\n", @{ $$hyp_data_comp_act->{'Win32_Process'} };
              print FH "\n";
              close FH;
              push @process_files, "$hyp_utc" . ".txt";
            }
            else {
              error( "can't open $file_name: $!" . __FILE__ . ":" . __LINE__ );
            }
          }
        }
      }

      # print "3862 \@process_files ,@process_files,\n";
      # print "Process        : process files count = " . scalar @process_files . "\n";

      # saving process' data to rrd files
      my @process_files_sorted = sort @process_files;
      for ( my $i = 0; $i < ( scalar @process_files_sorted ) - 1; $i++ ) {
        my $file1 = "$job_managedname_dir/$process_files_sorted[$i]";
        my $file2 = "$job_managedname_dir/$process_files_sorted[$i+1]";
        # print "Process        : files for reading data $file1 $file2\n";

        # remove files older 1 day
        if ( (time - (stat($file1))[9]) > 86400 ) {
          print "- - - - - - job file is older 1 day $file1, removing it\n";
          unlink $file1;
          next;
        }

        # test files time diff - must be less 1 hour
        my $low = $process_files_sorted[$i];
        $low =~ s/\.txt//;
        my $hig = $process_files_sorted[ $i + 1 ];
        $hig =~ s/\.txt//;
        my $time_diff_update = $hig - $low;

        # round time to lower half  hour border
        $hig = int( $hig / 1800 ) * 1800;
        if ( $time_diff_update > 3600 ) {    # will be removed after 7 days
          print "- - - - - - job files time diff is $time_diff_update, skipping it\n";
          next;
        }

        my %pok1 = ();
        my %pok2 = ();

        open( my $file_d, "<", $file1 );
        while (<$file_d>) {
          my $line = $_;
          chomp $line;
          next if $line eq "" or $line eq " ";

          # "RuntimeBroker.exe","8996","156250","6516736"
          $line =~ s/\"//g;
          ( my $name, my $job_no, my $cpu_sec, my $mem_byte ) = split( ",", $line );
          next if $cpu_sec  !~ /^\d*$/;    # only digits
          next if $mem_byte !~ /^\d*$/;
          my $ident = "$name" . "_XORUX_" . "$job_no";
          $pok1{$ident}{CPU} = $cpu_sec;
          $pok1{$ident}{MEM} = $mem_byte / 1024;
        }
        close $file_d;
        open( $file_d, "<", $file2 );
        while (<$file_d>) {
          my $line = $_;
          chomp $line;
          next if $line eq "";

          # "RuntimeBroker.exe","8996","156250","6516736"
          $line =~ s/\"//g;
          ( my $name, my $job_no, my $cpu_sec, my $mem_byte ) = split( ",", $line );
          next if $cpu_sec  !~ /^\d*$/;    # only digits
          next if $mem_byte !~ /^\d*$/;
          my $ident = "$name" . "_XORUX_" . "$job_no";
          $pok2{$ident}{CPU} = $cpu_sec;
          $pok2{$ident}{MEM} = $mem_byte;
        }
        close $file_d;

        #print Dumper \%pok1, \%pok2;
        my %result = ();
        keys %pok1;    # reset the internal iterator so a prior each() doesn't affect the loop
        while ( my ( $k, $v ) = each %pok1 ) {

          # print Dumper($k, $v);
          if ( !exists $pok2{$k} ) {

            # print "3913 ! exists key $k\n";
            next;
          }
          my $diff = $pok2{$k}{CPU} - $pok1{$k}{CPU};

          # next if $diff <1;
          # for CPU prepare the difference, time is the newer
          $result{$k}{CPU} = $diff / 10000000;    # Time in user mode, in 100 nanosecond units > to be in seconds
          $result{$k}{MEM} = $pok2{$k}{MEM};
        }

        # print Dumper \%result;
        # sort hash according CPU values, only top ten
        my $top            = 0;
        my $top_ten        = 15;
        my @update_strings = ();

        # prepare top ten jobs with time_diff > 1 sec, or at least 2 jobs if there are not those
        foreach my $name ( sort { $result{$b}{CPU} <=> $result{$a}{CPU} } keys %result ) {

          # print "$name $result{$name}{CPU} $result{$name}{MEM}\n";
          $name =~ s/:/===colon===/g;
          if ( $top > 1 ) {
            last if ( $result{$name}{CPU} < 1 );
          }
          push @update_strings, "$name:$result{$name}{CPU}:" . $result{$name}{MEM} / 1024;    # MEM to be in GB
          last if ++$top >= $top_ten;
        }
		my @win_job_architecture;
		my %win_job_conf;
		my %perf;
        $top = 0;
		foreach (@update_strings) {

          # Discord.exe_XORUX_10288:123:456
		  (my $job_name_pid, my $cpu, my $mem ) = split ":", $_;
		  ( my $job_name, my $pid ) = split "_XORUX_", $job_name_pid;
		  my $type_sam         = "c";
		  my $no_time          = 1800;
		  my $input_vm_uuid    = "JOB/CPUTOP$top";
		  my $managedname_save = $managedname;
		  my $host_save        = $host;

		  my $update_string = "$hig,$pid,$cpu,$mem,U";
  		  my $uuid_job = "$win_domain_uuid"."_$managedname"."_job_"."$pid";

          # architecture;
		  my %job_arch = (
				"item_id" => $uuid_job,
				"label" => $pid,
				"hw_type" => "windows",
				"subsystem" => "job",
				"parents" => ["$win_domain_uuid"."_$managedname"]
				);
		  push(@win_job_architecture, \%job_arch);

          # Configuration
		  $win_job_conf{$uuid_job}{pid} = $pid;
		  $win_job_conf{$uuid_job}{user} = "noname";
		  $win_job_conf{$uuid_job}{command} = $job_name;

          # time_difference is devided 1/2 an hour because data is scanned every 30 minutes
          # rss from kB changed to B
		  my %job_perf = (
				"time_1_sec"       => 1800,
				"time_difference"  => $cpu / 1800,
				"rss"              => $mem * 1024,
				"vzs"              => 0
				);
		  $perf{'windows'}{'job'}{$uuid_job}{$hyp_utc} = (\%job_perf) if %job_perf;


# print "3964 \$update_string = $update_string for \$input_vm_uuid $input_vm_uuid\n";
# 3964 $update_string = 1635426053 5020:1732.25:18694144:U for $input_vm_uuid JOB/CPUTOP0

# print "$managedname_save, $host_save, $wrkdir, \$update_string, $type_sam, $act_time, \$job_name, $IVM, $SDMC, $step, $DEBUG, \@lpar_trans, $last_file, $no_time, $SSH, $hmc_user, $input_vm_uuid, $entity_type\n";
# DESKTOP-O79DK45, , /home/lpar2rrd/lpar2rrd/data/windows/domain_WORKGROUP, $update_string, , Thu Nov  4 13:27:46 2021, 1, 0, 0, 60, 1, @lpar_trans, last.txt, 1800, ssh -q -o ConnectTimeout=80 -o StrictHostKeyChecking=no -o PreferredAuthentications=publickey  -q , lpar2rrd, JOB/CPUTOP0, HostSystem

#          my $res_update = load_data( $managedname_save, $host_save, $wrkdir, \$update_string, $type_sam, $act_time, \$job_name, $IVM, $SDMC, $step, $DEBUG, \@lpar_trans, $last_file, $no_time, $SSH, $hmc_user, $input_vm_uuid, $entity_type, "(F$server_count)" );

		  $top++;
		}
        # print Dumper ("3808",\@win_job_architecture);
        # print Dumper \%win_job_conf;
        # print Dumper \%perf;

        #save architecture
        if (@win_job_architecture) {
          # print Dumper ("3815",@win_job_architecture);
          my $rc = $xormon->saveArchitectureAgent(\@win_job_architecture);
          # status code
          if ($rc eq "401") {
            Xormon::error("3819 Unauthorized");
            # return ();
          } elsif ($rc ne "201" ) {
            Xormon::error("Error 3822 \$rc $rc");
            print Dumper ("3822",@win_job_architecture);
            # return ();
          }
          else {
            # print "3827 seems to be ok \$rc $rc\n";
          }
        }

        #save configuration
        if (%win_job_conf) {
          # print Dumper ("3890",\%win_job_conf);
          my $rc = $xormon->saveConfJSON(\%win_job_conf);
          # status code
          if ($rc eq "401") {
            Xormon::error("3894 Unauthorized");
            # return ();
          } elsif ($rc ne "201" ) {
            Xormon::error("Error 3897 \$rc $rc");
            print Dumper ("3897",\%win_job_conf);
            # return ();
          }
          else {
            # print "3902 seems to be ok \$rc $rc\n";
          }
        }

        # send data to backend
		if (%perf) {
          # print Dumper ("3908",\%perf);
		  my $rc = $xormon->saveJSON2(\%perf);
          # status code
		  if ($rc eq "401") {
			Xormon::error("3911 Unauthorized");
            # return ();
	  	  } elsif ($rc ne "201" ) {
		 	  Xormon::error("Error 3915 \$rc $rc");
			  print Dumper ("3915",\%perf);
              # return ();
		  }
		  else {
            # print "3920 seems to be ok \$rc $rc\n";
		  }
		}

        if ( -f "$job_managedname_dir/keep_files" ) {
          rename( "$file1", "$file1.snd" ) || error( " Cannot mv $file1 $file1.snd: $!" . __FILE__ . ":" . __LINE__ );
        }
        else {
          unlink $file1;
          unlink glob("$job_managedname_dir/*.snd");    # unlink glob('path/to/folder/*.trg');
        }

        #last; # if debug
      }
    }
  }

  my $samples_number_must = 1;

  my $values;

  $samples_number = 1;
  my $entity_name = $entity;
  $entity_name = $entity->{'name'} if $entity_nick =~ /HS/;
  # print "fetching " . $entity_nick . $entity_name . " refreshRate=$refreshRate real_sampling_period=$real_sampling_period samples_expected X real=$samples_number_must X $samples_number (F$server_count)\n" if $DEBUG;

  my $first_time_stamp_unix = $UnDeF;
  if ( exists $$hyp_data_comp_act->{'Win32_PerfRawData_HvStats_HyperVHypervisorLogicalProcessor'} ) {
    $first_time_stamp_unix = get_hyp_val( 'Win32_PerfRawData_HvStats_HyperVHypervisorLogicalProcessor', 'Hyperv_UTC', $hyp_data_comp_act, '_Total' );
  }
  if ( !defined $first_time_stamp_unix || $first_time_stamp_unix eq $UnDeF ) {

    # error( "(F$server_count) not valid data timestamp $first_time_stamp_unix, use \$command_unix $command_unix instead " . __FILE__ . ":" . __LINE__ ) ; # && return 0;
    print "Note           : (F$server_count) not valid data timestamp $first_time_stamp_unix, use \$command_unix $command_unix instead\n" if $DEBUG == 2;

    # could be stand alone windows > use original machine time
    $first_time_stamp_unix = $command_unix;
  }

  my @vm_time_stamps = ();
  $vm_time_stamps[0] = $first_time_stamp_unix;

  # prepare other metrics array with 'U'

  if ( ( $entity_type eq $et_HostSystem ) || ( $entity_type eq $et_VirtualMachine ) ) {

    #          @vm_Frequency_PerfTime       = ($host_hz)x $samples_number;
    #          @vm_PercentTotalRunTime      = ($PercentTotalRunTime)x $samples_number;
    #          @vm_Timestamp_PerfTime       = ($Timestamp_PerfTime)x $samples_number;
    #          @vm_Memory_active_KB         = ('U')x $samples_number;
    #          @vm_Memory_granted_KB        = ('U')x $samples_number;
    #          @vm_Memory_baloon_MB         = ('U')x $samples_number;
    #          @vm_Disk_usage_KBps          = ('U')x $samples_number;
    #          @vm_Disk_read_KBps           = ('U')x $samples_number;
    #          @vm_Disk_write_KBps          = ('U')x $samples_number;
    #          @vm_Network_usage_KBps       = ('U')x $samples_number;
    #          @vm_Network_received_KBps    = ('U')x $samples_number;
    #          @vm_Network_transmitted_KBps = ('U')x $samples_number;
    #          @vm_Memory_swapin_KBps       = ('U')x $samples_number;
    #          @vm_Memory_swapout_KBps      = ('U')x $samples_number;
    #          @vm_Memory_compres_KBps      = ('U')x $samples_number;
    #          @vm_Memory_decompres_KBps    = ('U')x $samples_number;
    #          @vm_CPU_usage_Percent        = ('U')x $samples_number;
    #          @vm_CPU_ready_ms             = ('U')x $samples_number;

    if ( $entity_type eq $et_HostSystem ) {

      #             @Host_memory_size         = ($host_memorySize)x $samples_number;
    }

    # rank is according to @counter_hsvm_eng(ger1,ger2) used in sub prepare_vm_metric(), see global definitions
    #          $arr_pointers[0]  = \@vm_CPU_usage_MHz;
    $arr_pointers[1]  = \@vm_Disk_usage_KBps;
    $arr_pointers[2]  = \@vm_Disk_read_KBps;
    $arr_pointers[3]  = \@vm_Disk_write_KBps;
    $arr_pointers[4]  = \@vm_Network_usage_KBps;
    $arr_pointers[5]  = \@vm_Network_received_KBps;
    $arr_pointers[6]  = \@vm_Network_transmitted_KBps;
    $arr_pointers[7]  = \@vm_Memory_active_KB;
    $arr_pointers[8]  = \@vm_Memory_granted_KB;
    $arr_pointers[9]  = \@vm_Memory_swapin_KBps;
    $arr_pointers[11] = \@vm_Memory_swapout_KBps;
    $arr_pointers[12] = \@vm_Memory_decompres_KBps;
    $arr_pointers[13] = \@vm_Memory_compres_KBps;
    $arr_pointers[10] = \@vm_Memory_baloon_MB;
    $arr_pointers[14] = \@vm_CPU_usage_Percent;
    $arr_pointers[15] = \@vm_CPU_ready_ms;
  }
  elsif ( $entity_type eq $et_ClusterComputeResource ) {
    @cl_CPU_usage_Proc          = ('U') x $samples_number;
    @cl_CPU_usage_MHz           = ('U') x $samples_number;
    @cl_CPU_reserved_MHz        = ('U') x $samples_number;
    @cl_Memory_usage_Proc       = ('U') x $samples_number;
    @cl_Memory_reserved_MB      = ('U') x $samples_number;
    @cl_Memory_granted_KB       = ('U') x $samples_number;
    @cl_Memory_active_KB        = ('U') x $samples_number;
    @cl_Memory_shared_KB        = ('U') x $samples_number;
    @cl_Memory_zero_KB          = ('U') x $samples_number;
    @cl_Memory_swap_KB          = ('U') x $samples_number;
    @cl_Memory_baloon_KB        = ('U') x $samples_number;
    @cl_Memory_consumed_KB      = ('U') x $samples_number;
    @cl_Memory_overhead_KB      = ('U') x $samples_number;
    @cl_Memory_compressed_KB    = ('U') x $samples_number;
    @cl_Memory_compression_KBps = ('U') x $samples_number;
    @cl_Memory_decompress_KBps  = ('U') x $samples_number;
    @cl_Power_usage_Watt        = ('U') x $samples_number;
    @cl_Power_cup_Watt          = ('U') x $samples_number;
    @cl_Cluster_eff_CPU_MHz     = ('U') x $samples_number;
    @cl_Cluster_eff_memory_MB   = ('U') x $samples_number;
    @cl_CPU_total_MHz           = ($cluster_effectiveCpu) x $samples_number;
    @cl_Memory_total_MB         = ($cluster_effectiveMemory) x $samples_number;

    # rank is according to @counter_cl_eng(ger1,ger2) used in sub prepare_vm_metric(), see global definitions
    $arr_pointers[0]  = \@cl_CPU_usage_MHz;
    $arr_pointers[1]  = \@cl_CPU_usage_Proc;
    $arr_pointers[2]  = \@cl_CPU_reserved_MHz;
    $arr_pointers[3]  = \@cl_CPU_total_MHz;
    $arr_pointers[4]  = \@cl_Cluster_eff_CPU_MHz;
    $arr_pointers[5]  = \@cl_Cluster_eff_memory_MB;
    $arr_pointers[6]  = \@cl_Memory_total_MB;
    $arr_pointers[7]  = \@cl_Memory_shared_KB;
    $arr_pointers[8]  = \@cl_Memory_zero_KB;
    $arr_pointers[9]  = \@cl_Memory_baloon_KB;
    $arr_pointers[10] = \@cl_Memory_consumed_KB;
    $arr_pointers[11] = \@cl_Memory_overhead_KB;
    $arr_pointers[12] = \@cl_Memory_active_KB;
    $arr_pointers[13] = \@cl_Memory_granted_KB;
    $arr_pointers[14] = \@cl_Memory_compressed_KB;
    $arr_pointers[15] = \@cl_Memory_reserved_MB;
    $arr_pointers[16] = \@cl_Memory_swap_KB;
    $arr_pointers[17] = \@cl_Memory_compression_KBps;
    $arr_pointers[18] = \@cl_Memory_decompress_KBps;
    $arr_pointers[19] = \@cl_Memory_usage_Proc;
    $arr_pointers[20] = \@cl_Power_cup_Watt;
    $arr_pointers[21] = \@cl_Power_usage_Watt;
  }
  elsif ( $entity_type eq $et_ResourcePool ) {
    @cl_CPU_usage_MHz           = ('U') x $samples_number;
    @cl_Memory_granted_KB       = ('U') x $samples_number;
    @cl_Memory_active_KB        = ('U') x $samples_number;
    @cl_Memory_shared_KB        = ('U') x $samples_number;
    @cl_Memory_zero_KB          = ('U') x $samples_number;
    @cl_Memory_swap_KB          = ('U') x $samples_number;
    @cl_Memory_baloon_KB        = ('U') x $samples_number;
    @cl_Memory_consumed_KB      = ('U') x $samples_number;
    @cl_Memory_overhead_KB      = ('U') x $samples_number;
    @cl_Memory_compressed_KB    = ('U') x $samples_number;
    @cl_Memory_compression_KBps = ('U') x $samples_number;
    @cl_Memory_decompress_KBps  = ('U') x $samples_number;
    @cl_cpu_limit               = ($rp_cpu_limit) x $samples_number;
    @cl_cpu_reservation         = ($rp_cpu_reservation) x $samples_number;
    @cl_mem_limit               = ($rp_mem_limit) x $samples_number;
    @cl_mem_reservation         = ($rp_mem_reservation) x $samples_number;

    # rank is according to @counter_rp_eng(ger1,ger2) used in sub prepare_vm_metric(), see global definitions
    $arr_pointers[0]  = \@cl_CPU_usage_MHz;
    $arr_pointers[1]  = \@cl_Memory_shared_KB;
    $arr_pointers[2]  = \@cl_Memory_zero_KB;
    $arr_pointers[3]  = \@cl_Memory_baloon_KB;
    $arr_pointers[4]  = \@cl_Memory_consumed_KB;
    $arr_pointers[5]  = \@cl_Memory_overhead_KB;
    $arr_pointers[6]  = \@cl_Memory_active_KB;
    $arr_pointers[7]  = \@cl_Memory_granted_KB;
    $arr_pointers[8]  = \@cl_Memory_compressed_KB;
    $arr_pointers[9]  = \@cl_Memory_swap_KB;
    $arr_pointers[10] = \@cl_Memory_compression_KBps;
    $arr_pointers[11] = \@cl_Memory_decompress_KBps;
    $arr_pointers[12] = \@cl_cpu_limit;
    $arr_pointers[13] = \@cl_cpu_reservation;
    $arr_pointers[14] = \@cl_mem_limit;
    $arr_pointers[15] = \@cl_mem_reservation;
  }
  elsif ( $entity_type eq $et_Datastore ) {
    @ds_Datastore_freeSpace_KB        = ($ds_freeSpace) x $samples_number;
    @ds_Datastore_used_KB             = ($ds_used) x $samples_number;
    @ds_Datastore_provision_KB        = ($ds_provisioned) x $samples_number;
    @ds_Datastore_capacity_KB         = ($ds_capacity) x $samples_number;
    @ds_Datastore_read_KBps           = ('U') x $samples_number;
    @ds_Datastore_write_KBps          = ('U') x $samples_number;
    @ds_Datastore_numberReadAveraged  = ('U') x $samples_number;
    @ds_Datastore_numberWriteAveraged = ('U') x $samples_number;

    # rank is according to @counter_ds_eng(ger1,ger2) used in sub prepare_vm_metric(), see global definitions
    $arr_pointers[0] = \@ds_Datastore_used_KB;
    $arr_pointers[1] = \@ds_Datastore_provision_KB;
    $arr_pointers[2] = \@ds_Datastore_capacity_KB;
    $arr_pointers[3] = \@ds_Datastore_read_KBps;
    $arr_pointers[4] = \@ds_Datastore_write_KBps;
    $arr_pointers[5] = \@ds_Datastore_numberReadAveraged;
    $arr_pointers[6] = \@ds_Datastore_numberWriteAveraged;
  }
  else {
    error( "(F$server_count) unknown entity_type $entity_type " . __FILE__ . ":" . __LINE__ ) && exit 0;
  }
  my $ts_size = $samples_number;

  # print "Number of samples : $ts_size \n";
  # print "time stamps array @vm_time_stamps\n\n";

  my $success_metric = 0;

  # if ($entity_type eq $et_Datastore) {
  #  	print Dumper(@$values);
  #}

  $samples_number = 1;
  my $first_update_time = $vm_time_stamps[0];
  my $last_update_time  = $vm_time_stamps[ $samples_number - 1 ];

  my $update_string     = "";
  my $two_update_string = "";
  my $one_update;
  my $two_update;
  for ( my $i = 0; $i < $samples_number; $i++ ) {
    $update_string .= "$vm_time_stamps[$i],";

    #          $two_update_string .= "$vm_time_stamps[$i],";

    my $diff_item = "U";
    if ( ( $entity_type eq $et_HostSystem ) || ( $entity_type eq $et_VirtualMachine ) ) {

      #            if ($entity_type eq $et_HostSystem) {
      #              $diff_item = $Host_memory_size[$i];
      #            };
      #            if ($entity_type eq $et_VirtualMachine) {
      #              $diff_item = $numCpu;
      #            };
      #
	  #create memory free and memory used metrics in Bytes
      $vm_AvailableMBytes[$i] = $vm_AvailableMBytes[$i] * 1024 * 1024 - $vm_CacheBytes[$i]; # because it consists it
	  my $vm_Used = $vm_TotalPhysicalMemory[$i] - $vm_AvailableMBytes[$i] - $vm_CacheBytes[$i];
	  $vm_Used = 0 if $vm_Used < 0; # sometimes can happen

      $one_update = "$vm_PercentTotalRunTime[$i],$vm_Timestamp_PerfTime[$i],$vm_Frequency_PerfTime[$i],$vm_TotalPhysicalMemory[$i],$vm_AvailableMBytes[$i],$vm_MemoryAvailable[$i],$vm_CacheBytes[$i],$vm_Used,";

	  $vm_DiskBytesPersec[$i] = $vm_DiskBytesPersec[$i] * 1024 * 1024; # paging file size in Bytes
	  # $vm_DiskTransfersPersec[$i] = $vm_DiskTransfersPersec[$i] / 100; # in percent # is already prepared
 
      my $filter = 5000000000000;
      if ($vm_DiskReadBytesPersec[$i] ne $UnDeF) { # compute value as in lpar2rrd graph Data
		if (($vm_Timestamp_PerfTime[$i] ne $UnDeF) and ($vm_Timestamp_PerfTime[$i] > 0)) {
		  $vm_DiskReadBytesPersec[$i] = $vm_DiskReadBytesPersec[$i] / $vm_Timestamp_PerfTime[$i] * $vm_Frequency_PerfTime[$i] /1;
		}
		else {
          $vm_DiskReadBytesPersec[$i] = 0;
		}
		$vm_DiskReadBytesPersec[$i] = 0 if $vm_DiskReadBytesPersec[$i] > $filter;
	  }
      if ($vm_DiskWriteBytesPerse[$i] ne $UnDeF) { # compute value as in lpar2rrd graph Data
		if (($vm_Timestamp_PerfTime[$i] ne $UnDeF) and ($vm_Timestamp_PerfTime[$i] > 0)) {
		  $vm_DiskWriteBytesPerse[$i] = $vm_DiskWriteBytesPerse[$i] / $vm_Timestamp_PerfTime[$i] * $vm_Frequency_PerfTime[$i] /1;
		}
		else {
		  $vm_DiskWriteBytesPerse[$i] = 0;
		}
		$vm_DiskWriteBytesPerse[$i] = 0 if $vm_DiskWriteBytesPerse[$i] > $filter;
      }

      if ($vm_DiskReadsPersec[$i] ne $UnDeF) { # compute value as in lpar2rrd graph IOPS
		if (($vm_Timestamp_PerfTime[$i] ne $UnDeF) and ($vm_Timestamp_PerfTime[$i] > 0)) {
		  $vm_DiskReadsPersec[$i] = $vm_DiskReadsPersec[$i] / $vm_Timestamp_PerfTime[$i] * $vm_Frequency_PerfTime[$i] /1;
		}
		else {
		  $vm_DiskReadsPersec[$i] = 0;
		}
		$vm_DiskReadsPersec[$i] = 0 if $vm_DiskReadsPersec[$i] > $filter;
	  }
      if ($vm_DiskWritesPersec[$i] ne $UnDeF) { # compute value as in lpar2rrd graph IOPS
		if (($vm_Timestamp_PerfTime[$i] ne $UnDeF) and ($vm_Timestamp_PerfTime[$i] > 0)) {
		  $vm_DiskWritesPersec[$i] = $vm_DiskWritesPersec[$i] / $vm_Timestamp_PerfTime[$i] * $vm_Frequency_PerfTime[$i] /1;
		}
		else {
		  $vm_DiskWritesPersec[$i] = 0;
		}
		$vm_DiskWritesPersec[$i] = 0 if $vm_DiskWritesPersec[$i] > $filter;
		$vm_DiskWritesPersec[$i] = 0 if $vm_DiskWritesPersec[$i] < 0.001; #sometimes it is e-49 ???
      }

	  $one_update .= "$vm_DiskBytesPersec[$i],$vm_DiskReadBytesPersec[$i],$vm_DiskReadsPersec[$i],$vm_DiskTransfersPersec[$i],";
      $one_update .= "$vm_DiskWriteBytesPerse[$i],$vm_DiskWritesPersec[$i],";
      $one_update .= "$vm_BytesReceivedPersec[$i],$vm_BytesSentPersec[$i],$vm_BytesTotalPersec[$i],$vm_PagesInputPersec[$i],$vm_PagesOutputPersec[$i],$vm_vCPU[$i]";

      # insert also queue & process metrics
	  # $update_string .= ",$CPU_ProcessorQueueLength,$CPU_processes,$CPU_threads,$CPU_SystemCallsPersec,$Timestamp_PerfTime";
      $one_update .= ",$CPU_ProcessorQueueLength,$CPU_processes,$CPU_threads,$CPU_SystemCallsPersec";

      $update_string .= "$one_update";
    }
    elsif ( $entity_type eq $et_ClusterComputeResource ) {
      $one_update = "$cl_CPU_usage_MHz[$i],$cl_CPU_usage_Proc[$i],$cl_CPU_reserved_MHz[$i],";
      $one_update    .= "$cl_CPU_total_MHz[$i],$cl_Cluster_eff_CPU_MHz[$i],$cl_Cluster_eff_memory_MB[$i],";
      $one_update    .= "$cl_Memory_total_MB[$i],$cl_Memory_shared_KB[$i],$cl_Memory_zero_KB[$i],";
      $one_update    .= "$cl_Memory_baloon_KB[$i],$cl_Memory_consumed_KB[$i],$cl_Memory_overhead_KB[$i],";
      $one_update    .= "$cl_Memory_active_KB[$i],$cl_Memory_granted_KB[$i],$cl_Memory_compressed_KB[$i],";
      $one_update    .= "$cl_Memory_reserved_MB[$i],$cl_Memory_swap_KB[$i],$cl_Memory_compression_KBps[$i],";
      $one_update    .= "$cl_Memory_decompress_KBps[$i],$cl_Memory_usage_Proc[$i],";
      $one_update    .= "$cl_Power_cup_Watt[$i],$cl_Power_usage_Watt[$i] ";
      $update_string .= "$one_update";
    }    # do not take $cl_Power_energy_usage_Joule[$i]
    elsif ( $entity_type eq $et_ResourcePool ) {
      $one_update = "$cl_CPU_usage_MHz[$i],";
      $one_update    .= "$cl_Memory_shared_KB[$i],$cl_Memory_zero_KB[$i],";
      $one_update    .= "$cl_Memory_baloon_KB[$i],$cl_Memory_consumed_KB[$i],$cl_Memory_overhead_KB[$i],";
      $one_update    .= "$cl_Memory_active_KB[$i],$cl_Memory_granted_KB[$i],$cl_Memory_compressed_KB[$i],";
      $one_update    .= "$cl_Memory_swap_KB[$i],$cl_Memory_compression_KBps[$i],";
      $one_update    .= "$cl_Memory_decompress_KBps[$i],$cl_cpu_limit[$i],$cl_cpu_reservation[$i],";
      $one_update    .= "$cl_mem_limit[$i],$cl_mem_reservation[$i],'U' ";                                     # U for added CPU proc
      $update_string .= "$one_update";
    }
    elsif ( $entity_type eq $et_Datastore ) {

      # cus 30 minutes getting data for used/provisioned/capacity/(freeSpace) there are two data files
      # datastore.rrs - for mentioned above
      # datastore.rrt - for the rest ds's (regular update)
      # example for load time = 10 minutes
      # 1442308800,3697908121600,-1,-1,-1,559,2570,34,116 1442309100,3697908121600,1757208576,4664769308,5368446976,501,4631,36,121
      # 1442326200,2587793293312,U,U,U,43,2736,4,293 1442326500,2587793293312,U,U,U,156,2499,4,270

      $one_update = "$ds_Datastore_read_KBps[$i],$ds_Datastore_write_KBps[$i],";
      $one_update    .= "$ds_Datastore_numberReadAveraged[$i],$ds_Datastore_numberWriteAveraged[$i] ";
      $update_string .= "$one_update";

      $two_update = "$ds_Datastore_freeSpace_KB[$i],$ds_Datastore_used_KB[$i],";
      $two_update .= "$ds_Datastore_provision_KB[$i],$ds_Datastore_capacity_KB[$i] ";
      if ( ( index( $two_update, '-1,-1,-1' ) < 0 ) && ( index( $two_update, 'U,U,U' ) < 0 ) ) {
        $two_update_string .= "$vm_time_stamps[$i],$two_update";
      }
    }
    else {
      error( "(F$server_count) unknown entity type $entity_type $fail_entity_type: $fail_entity_name " . __FILE__ . ":" . __LINE__ ) && exit 0;
    }
  }
  print_hyperv_debug("string for RRD file update is:\n$update_string\n---------------------------------------------------\n\n") if $DEBUG == 2;

  my $input_vm_uuid = $vm_name_uuid{$entity};

  if ( $entity_type eq 'HostSystem' ) {
    $input_vm_uuid = 'pool';
  }
  if ( $entity_type eq $et_ClusterComputeResource ) {
    $input_vm_uuid = 'cluster';
    $type_sam      = "c";
  }
  if ( $entity_type eq $et_ResourcePool ) {
    $input_vm_uuid = $entity_uuid;
    $type_sam      = "c";
  }
  if ( $entity_type eq $et_Datastore ) {
    $input_vm_uuid = $entity_uuid;
    $type_sam      = "t";            # regular update
  }

  $SSH = "";

  my $managedname_save = $managedname;
  my $host_save        = $host;
  if ( $entity_type eq $et_VirtualMachine ) {
    $managedname_save = "hyperv_VMs";
    $host_save        = "";
  }

  if ( $entity_type ne $et_Datastore ) {
    my $res_update = load_data( $managedname_save, $host_save, $wrkdir, \$update_string, $log_proc, $win_domain_uuid, $HMC, $IVM, $SDMC, $step, $DEBUG, \@lpar_trans, $last_file, $no_time, $SSH, $hmc_user, $input_vm_uuid, $entity_type, "(F$server_count)" );

    #          return
  }

  print_hyperv_debug("2885 load_data ($managedname_save,$host_save,$wrkdir,\$update_string,$log_proc,$act_time,$HMC,$IVM,$SDMC,$step,$DEBUG,\@lpar_trans,$last_file,$no_time,$SSH,$hmc_user,$input_vm_uuid,$entity_type,(F$server_count));\n") if $DEBUG == 2;

  if ( $entity_type eq 'HostSystem' ) {    # go for fixed disks
                                           # CLASS: Win32_LogicalDisk
                                           # "Description","DeviceID","FreeSpace","Size"
                                           # "3 1/2 Inch Floppy Drive","A:",,
                                           # "Local Fixed Disk","C:","26691719168","42423283712"
                                           # "CD-ROM Disc","D:",,
                                           # "Local Fixed Disk","E:","10691956736","10737414144"
                                           # "Local Fixed Disk","F:","10555826176","10601099264"
                                           #
                                           #  other languages
                                           # "Místní pevný disk","C:","809388072960","955295649792"
                                           #
                                           #CLASS: Win32_PerfRawData_PerfDisk_LogicalDisk
                                           #"Name","Timestamp_PerfTime","Frequency_PerfTime","DiskReadBytesPersec","DiskWriteBytesPersec","DiskReadsPersec","DiskWritesPersec",
                                           #                                                 "AvgDisksecPerRead","AvgDisksecPerRead_Base","AvgDisksecPerWrite","AvgDisksecPerWrite_Base"
                                           #"E:","46731001377229","3117921","85475017216","118810357760","310433","1252304","1725749165","310433","804897803","1252304"
                                           #"HarddiskVolume3","46731001377229","3117921","0","0","0","0","0","0","0","0"
                                           #"C:","46731001377229","3117921","417952291328","715197595648","8757488","52200515","2497936692","8757488","499778004","52200515"
                                           # this is special case not in Win32_LogicalDisk
                                           # "C:\Users\jihampl","52696736742916","3117921","3332608","119705088","207","7148","16523598","207","2179586129","7148"
                                           # but in Win32_Volume
                                           # "C:\Users\jihampl\","3","21472735232","21327249408","User Disk"
                                           #
                                           #"_Total","46731001377229","3117921","503427308544","834007953408","9067921","53452819","4223685857","9067921","1304675807","53452819"
                                           # CLASS: Win32_Volume
                                           # "Name","DriveType","Capacity","FreeSpace","Label"
                                           # "\\?\Volume{e57611ae-0000-0000-0000-100000000000}\","3","524283904","177479680","System Reserved"
                                           # "E:\","3","10737414144","10691956736","FreeNAS 1st half"
                                           # "F:\","3","10601099264","10555826176","FreeNAS 2nd half"
                                           # "C:\","3","42423283712","26691719168",
                                           # "D:\","5",,,

    # CLASS: Win32_LogicalDiskToPartition
    # "Antecedent","Dependent"
    # "Win32_DiskPartition (DeviceID = "Disk #0, Partition #1")","Win32_LogicalDisk (DeviceID = "C:")"
    # "Win32_DiskPartition (DeviceID = "Disk #1, Partition #0")","Win32_LogicalDisk (DeviceID = "T:")"
	#
	# according DeviceID = "C:" we need to get 0 from Disk #0 to be able to get proper line (DeviceId) from

	# from HVNODE01

	# CLASS: MSFT_PhysicalDisk
    # "DeviceId","FriendlyName","UniqueId"
    # "2","COMPELNT Compellent Vol","6000D3100377CE000000000000000013"
    # "1","COMPELNT Compellent Vol","6000D3100377CE000000000000000012"
    # "0","VMware Virtual disk","6000C291E05E523CB8B6D3DDC97A0AEE"

    # CLASS: MSFT_Disk
    # "UniqueId","Number"
    # "6000C291E05E523CB8B6D3DDC97A0AEE","0"
    # "6000D3100377CE000000000000000013","2"
    # "6000D3100377CE000000000000000012","1"

    # CLASS: MSFT_Partition
    # "DiskNumber","AccessPaths","PartitionNumber","DriveLetter"
    # "0","\\?\Volume{bca2817d-0000-0000-0000-100000000000}\","1","^@"
    # "0","C:\ \\?\Volume{bca2817d-0000-0000-0000-501f00000000}\","2","C"
    # "2",,"3","^@"
    # "2",,"1","^@"
    # "2","C:\ClusterStorage\Volume1\ \\?\Volume{f1ea9933-8bdb-492d-b2f7-b06c91560aa6}\ \\?\Volume{f1ea9933-8bdb-492d-b2f7-b06c91560aa6}\","2","^@"
    # "1",,"3","^@"
    # "1",,"1","^@"
    # "1","C:\ClusterStorage\Volume2\ \\?\Volume{da3e0265-30e4-416a-8abe-37fbfb02c165}\ \\?\Volume{da3e0265-30e4-416a-8abe-37fbfb02c165}\","2","^@"

    # CLASS: Win32_Volume
    # "Name","DriveType","Capacity","FreeSpace","Label","DeviceID","DriveLetter"
    # "\\?\Volume{bca2817d-0000-0000-0000-100000000000}\","3","524283904","162033664","System Reserved","\\?\Volume{bca2817d-0000-0000-0000-100000000000}\",
    # "C:\","3","42423283712","28331532288",,"\\?\Volume{bca2817d-0000-0000-0000-501f00000000}\","C:"
    # "C:\ClusterStorage\Volume1\","3","53550772224","53428838400","Volume4","\\?\Volume{f1ea9933-8bdb-492d-b2f7-b06c91560aa6}\",
    # "C:\ClusterStorage\Volume2\","3","53550772224","46700638208","Volume3","\\?\Volume{da3e0265-30e4-416a-8abe-37fbfb02c165}\",
    # "D:\","5",,,,"\\?\Volume{5a967bac-6904-11e8-9d58-806e6f6e6963}\","D:"

    # CLASS: Win32_PerfRawData_PerfDisk_PhysicalDisk
    # "Name","Timestamp_PerfTime","Frequency_PerfTime","DiskReadBytesPersec","DiskWriteBytesPersec","DiskReadsPersec","DiskWritesPersec","AvgDisksecPerRead","AvgDisksecPerRead_Base","AvgDisksecPerWrite","AvgDisksecPerWrite_Base"
    # "0 C:","48022338671400","2243482","100493869056","545536974848","1916080","24967391","2276497873","1916080","443684017","24967391"
    # "1","48022338671400","2243482","77974016","1964492288","26542","338689","206701234","26542","678389843","338689"
    # "2","48022338671400","2243482","2061824","0","2116","0","30775398","2116","0","0"
    # "_Total","48022338671400","2243482","100573904896","547501467136","1944738","25306080","2513974505","1944738","1122073860","25306080"


# TRY to get new AI solution
  sub print_if {
	my ($text) = @_;
    print $text if -f "${tmpdir}/print_hyperv_cluster_storage"; 	
  } 
    my $index = 1;
	my %disk_config = ();
    my @disk_wwns_ai = ();

    my %uuid_disk_wwns = ();

    while ( defined $$hyp_data_comp_act->{'MSFT_PhysicalDisk'}[$index] ) {
	  my $hyp_line = $$hyp_data_comp_act->{'MSFT_PhysicalDisk'}[$index];
      $index++;
      print_if ("4651 \$hyp_line $hyp_line\n");
      (my $DeviceId, my $FriendlyName, my $UniqueId) = split( ",", $hyp_line );
	  my $ind = 1;
	  my $dNumber = "";
      while ( defined $$hyp_data_comp_act->{'MSFT_Disk'}[$ind] ) {
        my $hypd_line = $$hyp_data_comp_act->{'MSFT_Disk'}[$ind];
        $ind++;
        print_if ("4658 \$hypd_line $hypd_line\n");
        (my $UniqueIdd, $dNumber) = split( ",", $hypd_line );
		print_if ("4660 \$UniqueIdd $UniqueIdd \$UniqueId $UniqueId\n");
		if ($UniqueId eq $UniqueIdd) {
          last; 
		}
		else {
          $dNumber = "";
		}
	  }
      next if ! $dNumber;
	  $dNumber =~ s/\"//g;
	  $ind = 1;
      while ( defined $$hyp_data_comp_act->{'MSFT_Partition'}[$ind] ) {
        my $hypd_line = $$hyp_data_comp_act->{'MSFT_Partition'}[$ind];
        $ind++;
        print_if ("4670 \$hypd_line $hypd_line\n");
		$hypd_line =~ s/\"//g;
        (my $DiskNumber, my $AccessPaths, my $PartitionNumber, my $DriveLetter) = split( ",", $hypd_line );
		next if length ($AccessPaths) == 0;
		print_if ("4673 \$DiskNumber $DiskNumber \$dNumber $dNumber\n");
		if ($DiskNumber eq $dNumber) {
          my $indv = 1;
          while ( defined $$hyp_data_comp_act->{'Win32_Volume'}[$indv] ) {
            my $hypd_line = $$hyp_data_comp_act->{'Win32_Volume'}[$indv];
            $indv++;
			print_if ("4678 \$hypd_line $hypd_line\n");
			$hypd_line =~ s/\"//g;
            (my $volName,my $volDriveType,my $volCapacity,my $volFreeSpace,my $volLabel,my $volDeviceID,my $volDriveLetter) = split( ",", $hypd_line );
			my $volName_x = $volName;
			$volName_x =~ s/\\+$//;
			next if ((index($AccessPaths,"ClusterStorage") != -1) and (index($volName_x,"ClusterStorage") == -1));
#                $_.DeviceID -in $partition.AccessPaths -or 
#                $_.Name -in $partition.AccessPaths -or
#                $_.Name.TrimEnd('\') -in $partition.AccessPaths
            print_if ("4687 \$AccessPaths $AccessPaths \$volDeviceID $volDeviceID \$volName $volName \$volName_x $volName_x\n");
            if ((index($AccessPaths, $volDeviceID) != -1) or (index($AccessPaths, $volName) != -1) or (index($AccessPaths, $volName_x) != -1)) {
		      print "###############: $FriendlyName $UniqueId $dNumber $PartitionNumber $volName $volLabel $volDeviceID\n";		
   
              my $input_vm_uuid = "Local_Fixed_Disk_"."$volName_x";
              my $uuid_disk = "$win_domain_uuid"."_$managedname"."_Local_Fixed_Disk_"."$volName_x";
			  if (index($volName_x,"ClusterStorage") != -1) {
                $input_vm_uuid = "Cluster_Storage_".(split("\\\\", $volName_x))[-1];
				$volName_x =~ s/\\//g;
				$uuid_disk = "$win_domain_uuid"."_$managedname"."_ClusterStorage_"."$volName_x";
			  }

              $UniqueId =~ s/\"//g;
			  $FriendlyName =~ s/\"//g;
    		  # architecture
	  		  my %disk_arch = (
				"item_id" => $uuid_disk,
				"label" => $input_vm_uuid,
				"hw_type" => "windows",
				"subsystem" => "fixed_disk",
				"wwns" => [$UniqueId],
				"parents" => [$win_domain_uuid,"$win_domain_uuid"."_$managedname"]
      		  );
		      # print Dumper ("4725", \%disk_arch);
			  $uuid_disk_wwns{$uuid_disk}{UniqueId} = $UniqueId;
			  $uuid_disk_wwns{$uuid_disk}{FriendlyName} = $FriendlyName;
			}
		  } 
        }
	  }
    }

    my $ix = 0;
	my %disk_letter_to_ID = ();
	my %disk_conf = ();
    my @disk_wwns = ();

    while ( defined $$hyp_data_comp_act->{'Win32_LogicalDiskToPartition'}[$ix] ) {
	  my $hyp_line = $$hyp_data_comp_act->{'Win32_LogicalDiskToPartition'}[$ix];
      $ix++;
      next if $hyp_line !~ "DeviceID";
	   # print "4442 \$hyp_line $hyp_line\n";
       #4442 $hyp_line "Win32_DiskPartition (DeviceID = "Disk #0, Partition #1")","Win32_LogicalDisk (DeviceID = "C:")",1789554349
       #4442 $hyp_line "Win32_DiskPartition (DeviceID = "Disk #1, Partition #0")","Win32_LogicalDisk (DeviceID = "T:")",1789554349
	   #4442 $hyp_line "\\DESKTOP-O79DK45\root\cimv2:Win32_DiskPartition.DeviceID="Disk #0, Partition #1"","\\DESKTOP-O79DK45\root\cimv2:Win32_LogicalDisk.DeviceID="C:"",1789557065
      my @d_arr = split( ",", $hyp_line );
	  # print Dumper \@d_arr;
	  my $disk_letter = $d_arr[2];
	  (undef,$disk_letter) = split( /=/, $disk_letter);
	  $disk_letter =~ s/\"\)\"//;
	  $disk_letter =~ s/\"//g;
	  $disk_letter =~ s/\)//g;
	  $disk_letter =~ s/ //g;
	  # print "4450 \$disk_letter $disk_letter\n";
	  my $disk_id = $d_arr[0];
	  (undef,$disk_id) = split( /#/, $disk_id);
	  # print "4453 \$disk_id $disk_id\n";
	  $disk_letter_to_ID{$disk_letter} = $disk_id;
	  my $ixx = -1;
	  while ( defined $$hyp_data_comp_act->{'MSFT_PhysicalDisk'}[$ixx + 1] ) {
        $ixx++;
		next if $ixx == 0;
		my $hyp_line = $$hyp_data_comp_act->{'MSFT_PhysicalDisk'}[$ixx];
		$hyp_line =~ s/\"//g;
		# print "4465 \$hyp_line $hyp_line\n";
        # 4465 $hyp_line 1,TrueNAS iSCSI Disk,6589CFC000000C0C75CE7E5FB4E8370F,1789644067
        # 4465 $hyp_line 0,MB1000GCWCV,5000C50066B54387,1789644067
        my @d_arr = split( ",", $hyp_line );
		if ($disk_id == $d_arr[0]) {
          $disk_conf{$disk_letter}{FriendlyName} = $d_arr[1];
          $disk_conf{$disk_letter}{UniqueId} = $d_arr[2];
		  push @disk_wwns, $d_arr[2];
		  # last;
		}
		else {
          $disk_conf{$d_arr[0]}{FriendlyName} = $d_arr[1];
          $disk_conf{$d_arr[0]}{UniqueId} = $d_arr[2];
		  push @disk_wwns, $d_arr[2];
		}
	  }
	}
	# print Dumper ("4474", \%disk_conf);
        # $VAR1 = '4474';
        # $VAR2 = {
        #   'C:' => {
        #              'UniqueId' => '5000C50066B54387',
        #              'FriendlyName' => 'MB1000GCWCV'
        #            },
        #   'T:' => {
        #              'UniqueId' => '6589CFC000000C0C75CE7E5FB4E8370F',
        #              'FriendlyName' => 'TrueNAS iSCSI Disk'
        #            }
        # };
    # print Dumper ("4475", \%disk_letter_to_ID);
    # $VAR2 = {
    #       'T:' => '1',
    #       'C:' => '0'
    #     };

    my $class = 'Win32_LogicalDisk';
    my $i     = 0;
    print_hyperv_debug("3296 go for fixed disks\n") if $DEBUG == 2;

	%perf = ();
    my @win_disk_architecture = ();
    my %conf_disk = ();
#    my @disk_wwns = ();

    while ( defined $$hyp_data_comp_act->{$class}[$i] ) {
      my $hyp_line = $$hyp_data_comp_act->{$class}[$i];
      $i++;
	  next if $hyp_line !~ "\"Local Fixed Disk\"" && $hyp_line !~ "\"Místní pevný disk\"" && $hyp_line !~ "\"Локальный несъемный диск\"" && $hyp_line !~ "\"Lokale Festplatte\"" && $hyp_line !~ "\"Disque monté local\"";
      print_hyperv_debug("3301 hyp2rrd.pl $hyp_line\n") if $DEBUG == 2;
      $hyp_line =~ s/\"//g;
	  # "Local Fixed Disk","C:","26691719168","42423283712",1789554349
      my @disk_arr = split( /,/, $hyp_line );
      next if scalar @disk_arr < 5;    # sometimes can happen
      $update_string = "$first_update_time,$disk_arr[-3],$disk_arr[-2]";

      $input_vm_uuid = "Local_Fixed_Disk_$disk_arr[-4]";
	  my $uuid_disk = "$win_domain_uuid"."_$managedname"."_Local_Fixed_Disk_$disk_arr[-4]";

      $type_sam      = "m";
      $last_file     = "";
      my ( $Timestamp_PerfTime, $Frequency_PerfTime, $DiskReadBytesPersec, $DiskWriteBytesPerse, $DiskReadsPersec, $DiskWritesPersec, $AvgDisksecPerRead, $AvgDisksecPerReadB, $AvgDisksecPerWrite, $AvgDisksecPerWriteB ) = (0) x 10;

      if ( exists $$hyp_data_comp_act->{'Win32_PerfRawData_PerfDisk_LogicalDisk'} && exists $$hyp_data_comp_last->{'Win32_PerfRawData_PerfDisk_LogicalDisk'} ) {
        $Timestamp_PerfTime = delta_get_hyp_val( 'Win32_PerfRawData_PerfDisk_LogicalDisk', 'Timestamp_PerfTime', $hyp_data_comp_act, $hyp_data_comp_last, $disk_arr[-4] );
        $Timestamp_PerfTime = "U" if !defined $Timestamp_PerfTime or $Timestamp_PerfTime eq $UnDeF;
        ( $Timestamp_PerfTime, undef ) = split( ",", $Timestamp_PerfTime );      # in case more values -> take only the 1st
        $Frequency_PerfTime = get_hyp_val( 'Win32_PerfRawData_PerfDisk_LogicalDisk', 'Frequency_PerfTime', $hyp_data_comp_act, $disk_arr[-4] );
        $Frequency_PerfTime = "U" if !defined $Frequency_PerfTime or $Frequency_PerfTime eq $UnDeF;
        ( $Frequency_PerfTime, undef ) = split( ",", $Frequency_PerfTime );      # in case more values -> take only the 1st
        $DiskReadBytesPersec = delta_get_hyp_val( 'Win32_PerfRawData_PerfDisk_LogicalDisk', 'DiskReadBytesPersec', $hyp_data_comp_act, $hyp_data_comp_last, $disk_arr[-4] );
        $DiskReadBytesPersec = "U" if !defined $DiskReadBytesPersec or $DiskReadBytesPersec eq $UnDeF;
        ( $DiskReadBytesPersec, undef ) = split( ",", $DiskReadBytesPersec );    # in case more values -> take only the 1st
        $DiskWriteBytesPerse = delta_get_hyp_val( 'Win32_PerfRawData_PerfDisk_LogicalDisk', 'DiskWriteBytesPersec', $hyp_data_comp_act, $hyp_data_comp_last, $disk_arr[-4] );
        $DiskWriteBytesPerse = "U" if !defined $DiskWriteBytesPerse or $DiskWriteBytesPerse eq $UnDeF;
        ( $DiskWriteBytesPerse, undef ) = split( ",", $DiskWriteBytesPerse );    # in case more values -> take only the 1st
        $DiskReadsPersec = delta_get_hyp_val( 'Win32_PerfRawData_PerfDisk_LogicalDisk', 'DiskReadsPersec', $hyp_data_comp_act, $hyp_data_comp_last, $disk_arr[-4] );
        $DiskReadsPersec = "U" if !defined $DiskReadsPersec or $DiskReadsPersec eq $UnDeF;
        ( $DiskReadsPersec, undef ) = split( ",", $DiskReadsPersec );            # in case more values -> take only the 1st
        $DiskWritesPersec = delta_get_hyp_val( 'Win32_PerfRawData_PerfDisk_LogicalDisk', 'DiskWritesPersec', $hyp_data_comp_act, $hyp_data_comp_last, $disk_arr[-4] );
        $DiskWritesPersec = "U" if !defined $DiskWritesPersec or $DiskWritesPersec eq $UnDeF;
        ( $DiskWritesPersec, undef ) = split( ",", $DiskWritesPersec );          # in case more values -> take only the 1st
        $AvgDisksecPerRead = delta_get_hyp_val( 'Win32_PerfRawData_PerfDisk_LogicalDisk', 'AvgDisksecPerRead', $hyp_data_comp_act, $hyp_data_comp_last, $disk_arr[-4] );
        $AvgDisksecPerRead = "U" if !defined $AvgDisksecPerRead or $AvgDisksecPerRead eq $UnDeF;
        ( $AvgDisksecPerRead, undef ) = split( ",", $AvgDisksecPerRead );        # in case more values -> take only the 1st
        $AvgDisksecPerReadB = delta_get_hyp_val( 'Win32_PerfRawData_PerfDisk_LogicalDisk', 'AvgDisksecPerRead_Base', $hyp_data_comp_act, $hyp_data_comp_last, $disk_arr[-4] );
        $AvgDisksecPerReadB = "U" if !defined $AvgDisksecPerReadB or $AvgDisksecPerReadB eq $UnDeF;
        ( $AvgDisksecPerReadB, undef ) = split( ",", $AvgDisksecPerReadB );      # in case more values -> take only the 1st
        $AvgDisksecPerWrite = delta_get_hyp_val( 'Win32_PerfRawData_PerfDisk_LogicalDisk', 'AvgDisksecPerWrite', $hyp_data_comp_act, $hyp_data_comp_last, $disk_arr[-4] );
        $AvgDisksecPerWrite = "U" if !defined $AvgDisksecPerWrite or $AvgDisksecPerWrite eq $UnDeF;
        ( $AvgDisksecPerWrite, undef ) = split( ",", $AvgDisksecPerWrite );      # in case more values -> take only the 1st
        $AvgDisksecPerWriteB = delta_get_hyp_val( 'Win32_PerfRawData_PerfDisk_LogicalDisk', 'AvgDisksecPerWrite_Base', $hyp_data_comp_act, $hyp_data_comp_last, $disk_arr[-4] );
        $AvgDisksecPerWriteB = "U" if !defined $AvgDisksecPerWriteB or $AvgDisksecPerWriteB eq $UnDeF;
        ( $AvgDisksecPerWriteB, undef ) = split( ",", $AvgDisksecPerWriteB );    # in case more values -> take only the 1st
      }
      print_hyperv_debug("3331 $Timestamp_PerfTime,$Frequency_PerfTime,$DiskReadBytesPersec $DiskWriteBytesPerse $DiskReadsPersec $DiskWritesPersec $AvgDisksecPerRead $AvgDisksecPerReadB $AvgDisksecPerWrite $AvgDisksecPerWriteB\n") if $DEBUG == 2;
      $update_string .= ",$Timestamp_PerfTime,$Frequency_PerfTime,$DiskReadBytesPersec,$DiskWriteBytesPerse,$DiskReadsPersec,$DiskWritesPersec,$AvgDisksecPerRead,$AvgDisksecPerReadB,$AvgDisksecPerWrite,$AvgDisksecPerWriteB";
      print_hyperv_debug("3332 load_data ($managedname_save,$host_save,$wrkdir,\$update_string,$log_proc,$act_time,$HMC,$IVM,$SDMC,$step,$DEBUG,\@lpar_trans,$last_file,$no_time,$SSH,$hmc_user,$input_vm_uuid,$entity_type,(F$server_count)); \$update_string $update_string\n") if $DEBUG == 2;
      my $res_update = load_data( $managedname_save, $host_save, $wrkdir, \$update_string, $log_proc, $act_time, $HMC, $IVM, $SDMC, $step, $DEBUG, \@lpar_trans, $last_file, $no_time, $SSH, $hmc_user, $input_vm_uuid, $entity_type, "(F$server_count)" );

      # architecture
	  my %disk_arch = (
				"item_id" => $uuid_disk,
				"label" => $input_vm_uuid,
				"hw_type" => "windows",
				"subsystem" => "fixed_disk",
				"parents" => [$win_domain_uuid,"$win_domain_uuid"."_$managedname"]
      );
	  if (exists $disk_conf{$disk_arr[-4]}) {
        $disk_arch{wwns} = [$disk_conf{$disk_arr[-4]}{UniqueId}];
#		push @disk_wwns, $disk_conf{$disk_arr[-4]}{UniqueId};
	  }
	  # print Dumper ("4760", @disk_arr);
	  # print Dumper ("4761", \%disk_arch);

	  push(@win_disk_architecture, \%disk_arch);
      my %disk_perf = ();
      if ($Timestamp_PerfTime && ($Timestamp_PerfTime ne "U") && $Frequency_PerfTime && ($Frequency_PerfTime ne "U")) {
		my $AvgDisksecPerRead_result  = 0;
		my $AvgDisksecPerWrite_result = 0;
		$AvgDisksecPerRead_result  = $AvgDisksecPerRead/$AvgDisksecPerReadB/$Frequency_PerfTime*1000 if $AvgDisksecPerReadB && ($AvgDisksecPerReadB ne "U");
		$AvgDisksecPerWrite_result = $AvgDisksecPerWrite/$AvgDisksecPerWriteB/$Frequency_PerfTime*1000 if $AvgDisksecPerWriteB && ($AvgDisksecPerWriteB ne "U");
        my $drbpc = $DiskReadBytesPersec/$Timestamp_PerfTime*$Frequency_PerfTime if $DiskReadBytesPersec ne "U";
		my $dwbpc = $DiskWriteBytesPerse/$Timestamp_PerfTime*$Frequency_PerfTime if $DiskWriteBytesPerse ne "U";
        my $drpc  = $DiskReadsPersec/$Timestamp_PerfTime*$Frequency_PerfTime if $DiskReadsPersec ne "U";
		my $dwpc  = $DiskWritesPersec/$Timestamp_PerfTime*$Frequency_PerfTime if $DiskWritesPersec ne "U";
	    %disk_perf = (
				"UsedSpace"       => $disk_arr[-2] - $disk_arr[-3],
				"Size"            => $disk_arr[-2],
				"disk_percent_used"    => ($disk_arr[-2] - $disk_arr[-3])/$disk_arr[-2] * 100,
				"DiskReadBytesPersec"  => $drbpc,
				"DiskWriteBytesPerse"  => $dwbpc,
				"DiskReadsPersec"      => $drpc,
				"DiskWritesPersec"     => $dwpc,
				"AvgDisksecPerRead"    => $AvgDisksecPerRead_result,
				"AvgDisksecPerReadB"   => 0,
				"AvgDisksecPerWrite"   => $AvgDisksecPerWrite_result,
				"AvgDisksecPerWriteB"  => 0
        );
        $conf_disk{$uuid_disk} = { 
            'TotalSpace'  => $disk_arr[-2],
            'UsedSpace'   => $disk_arr[-2] - $disk_arr[-3],
            'FreeSpace'   => $disk_arr[-3],
        };
	    if (exists $disk_conf{$disk_arr[-4]}) {
		  my $UniqueId_clean = $disk_conf{$disk_arr[-4]}{'UniqueId'};
		  $UniqueId_clean =~ s/\"//g;
          $conf_disk{$uuid_disk}{'wwns'} = $UniqueId_clean;
          $conf_disk{$uuid_disk}{'FriendlyName'} = $disk_conf{$disk_arr[-4]}{'FriendlyName'};
	    }
	  }
	  $perf{'windows'}{'fixed_disk'}{$uuid_disk}{$first_update_time} = (\%disk_perf) if %disk_perf;
    }

    # print Dumper ("4039",\@win_disk_architecture);
    # print Dumper \%perf;
    # print Dumper ("4628", @win_arch_arr);
    # print Dumper ("4629", @all_server_arch);
    # print Dumper ("4632 disk wwns", @disk_wwns);
    if (@disk_wwns) {
      foreach (@all_server_arch) {
        #print "4637 item_id look for $win_domain_uuid _ $managedname\n";
		if ($_->{item_id} eq "$win_domain_uuid"."_$managedname") {
          #print "4639 add @disk_wwns to ".$_->{item_id}."\n";
		  $_->{wwns} = [@disk_wwns];
	      last;
	    }
	  }
      foreach (@win_arch_arr) {
        # print "4643 item_id look for $win_domain_uuid _ $managedname\n";
		if ($_->{item_id} eq "$win_domain_uuid"."_$managedname") {
          # print "4645 add @disk_wwns to ".$_->{item_id}."\n";
		  $_->{wwns} = [@disk_wwns];
	      last;
	    }
	  }
	}
    # print Dumper ("4651", @all_server_arch);
    # print Dumper ("4652", @win_arch_arr);

    #save architecture
    if (@win_disk_architecture) {
      # print Dumper ("4397",@win_disk_architecture);
      my $rc = $xormon->saveArchitectureAgent(\@win_disk_architecture);
      # status code
      if ($rc eq "401") {
        Xormon::error("4400 Unauthorized");
        # return ();
      } elsif ($rc ne "201" ) {
        Xormon::error("Error 4404 \$rc $rc");
        print Dumper ("4404",@win_disk_architecture);
        # return ();
      }
      else {
        # print "4409 seems to be ok \$rc $rc\n";
      }
    }

    #save configuration
    if (%conf_disk) {
      # print Dumper ("4602",\%conf_disk);
      my $rc = $xormon->saveConfJSON(\%conf_disk);
      # status code
      if ($rc eq "401") {
        Xormon::error("4606 Unauthorized");
        # return ();
      } elsif ($rc ne "201" ) {
        Xormon::error("Error 4609 \$rc $rc");
        print Dumper ("4609",\%conf_disk);
        # return ();
      }
      else {
        # print "4614 seems to be ok \$rc $rc\n";
      }
    }

    # send data to backend
    if (%perf) {
      # print Dumper ("4418",\%perf);
      my $rc = $xormon->saveJSON2(\%perf);
      # status code
      if ($rc eq "401") {
        Xormon::error("4422 Unauthorized");
        # return ();
      } elsif ($rc ne "201" ) {
          Xormon::error("Error 4425 \$rc $rc");
          print Dumper ("4425",\%perf);
          # return ();
      }
      else {
        # print "4430 seems to be ok \$rc $rc\n";
      }
    }
    else {
      # print "4437 No Fixed disk data\n";
    }

    # get Cluster Shared Storage if exists, it is in nodes, in cluster is same data as in coordinating node, do not take this data
    # Get-wmiobject -Query select Name,DriveType,Capacity,FreeSpace,Label from Win32_Volume -cn CN=HVNODE02,CN=Computers,DC=ad,DC=xorux,DC=com.Name -EA silentlyContinue |Select-Object Name DriveType Capacity FreeSpace Label
    # CLASS: Win32_Volume
    # "Name","DriveType","Capacity","FreeSpace","Label","DeviceID"
    # "\\?\Volume{22ef4fe2-0000-0000-0000-100000000000}\","3","524283904","162037760","System Reserved","\\?\Volume{22ef4fe2-0000-0000-0000-100000000000}\"
    # "C:\","3","42423283712","34396155904",,"\\?\Volume{22ef4fe2-0000-0000-0000-501f00000000}\"
    # "C:\ClusterStorage\Volume2\","3","32209104896","32110993408","CLVOL02","\\?\Volume{b994eb5b-844f-45a7-86ea-6116e3175653}\"
    # "C:\ClusterStorage\Volume1\","3","69790068736","63375728640","CLVOL01","\\?\Volume{1d2ac989-641d-4fa0-9ee0-6a391c8be0da}\"
    # "D:\","5",,,,"\\?\Volume{770da79b-8ac9-11e8-9d58-806e6f6e6963}\"
    #
    # e.g. next line is ignored, it has no number for ClusterStorage
    # "C:\ClusterStorage\Scripts\","3","107355303936","76146524160","Scripts","\\?\Volume{51134c8b-472f-4f7f-a665-2190f7f497d4}\"
    # "C:\ClusterStorage\ConfigStoreRoot\","3","107237863424","107104804864",,"\\?\Volume{17c4e69e-b277-4047-a789-4f01807793db}\"
    # but CLASS: Win32_PerfRawData_PerfDisk_PhysicalDisk has enough lines that is even for that 'no number' line, would you do something with/for it?


    # nonitoring data for CSV is in _PhysicalDisk under Name "1" resp. "2" and so on
    # CLASS: Win32_PerfRawData_PerfDisk_PhysicalDisk
    # "Name","Timestamp_PerfTime","Frequency_PerfTime","DiskReadBytesPersec","DiskWriteBytesPersec","DiskReadsPersec","DiskWritesPersec",
    #                                                  "AvgDisksecPerRead","AvgDisksecPerRead_Base","AvgDisksecPerWrite","AvgDisksecPerWrite_Base"
    # "0 C:","11479970095690","2994772","9944602112","44117474816","203855","3165451","193855528","203855","1699987602","3165451"
    # "1","11479970095690","2994772","96223707648","107430872064","2949239","371297","3609052217","2949239","3791159777","371297"
    # "2","11479970095690","2994772","49052672","68931584","1391","901","2442905","1391","2112507","901"
    # "_Total","11479970095690","2994772","106217362432","151617278464","3154485","3537649","3805350650","3154485","1198292590","3537649"

    # $DEBUG = 2;
    my %name_hash = ();
    $class = 'Win32_Volume';
    $i     = 0;
    my $freespace = "\"FreeSpace\"";
    my $capacity  = "\"Capacity\"";
    my $name      = "\"Name\"";
    my $deviceid  = "\"DeviceID\"";
    print_hyperv_debug("4222 go for cluster shared volumes\n") if $DEBUG == 2;

    @win_disk_architecture = ();
	%perf = ();
    %conf_disk = ();
    # get CSV numbers
    my %csv_num_hash = ();

    while ( defined $$hyp_data_comp_act->{$class}[$i] ) {
      my $hyp_line = $$hyp_data_comp_act->{$class}[$i];
      if ( $hyp_line =~ /Name/ && $hyp_line =~ /DeviceID/ ) {

        # this is the 1st line "Name","DriveType","Capacity","FreeSpace","Label","DeviceID", prepare hash with indexes
        my @name_arr = split( ",", $hyp_line );
        my $name_ind = 0;
        while ( defined $name_arr[$name_ind] ) {
          $name_hash{ $name_arr[$name_ind] } = $name_ind;
          $name_ind++;
        }
      }

      # print "4240 from class $class ---------------------\n";
      # print Dumper (%name_hash);
      $i++;
      next if $hyp_line !~ "ClusterStorage";
      next if !keys %name_hash;                # older agent does not send DeviceID

      print_hyperv_debug("4246 hyp2rrd.pl $hyp_line\n") if $DEBUG == 2;
      $hyp_line =~ s/\"//g;
      $hyp_line =~ s/\\//g;
      my @disk_arr = split( /,/, $hyp_line );

      #$update_string = "$first_update_time,$disk_arr[-4],$disk_arr[-5]";
#      $update_string = "$first_update_time,$disk_arr[$name_hash{$freespace}],$disk_arr[$name_hash{$capacity}]";

      # $input_vm_uuid = "Local_Fixed_Disk_$disk_arr[-5]";
      $input_vm_uuid = "$disk_arr[$name_hash{$name}]";

#      my $uuid_disk = "$win_domain_uuid"."_$managedname"."_ClusterStorage_$disk_arr[$name_hash{$name}]";

      # keeps all cluster storages
      $all_clusterstorage{$h_name}{ $disk_arr[ $name_hash{$deviceid} ] } = "ahojte";    #computer name
      ( undef, $input_vm_uuid ) = split( "ClusterStorage", $input_vm_uuid );
      if ( $input_vm_uuid eq "" ) {
        error( "can't find ClusterStorage name in line $hyp_line " . __FILE__ . ":" . __LINE__ ) && next;
      }
      my $csv_number = $input_vm_uuid;
      $input_vm_uuid = "Cluster_Storage_$input_vm_uuid";
      $type_sam      = "m";
      $last_file     = "";

      # here can be different type of texts
      $csv_number =~ s/VM-VOLUME-//;
      $csv_number =~ s/Volume//;

      if ( !isdigit($csv_number) ) {    # try to get last number from end of string eg 'V5030E-LUN08' gives '8'
        $csv_number = ( $csv_number =~ /(\d+)/g )[-1];
        if ( defined $csv_number and $csv_number ne "" ) {
          $csv_number *= 1;
        }
        else {
          $csv_number = 0;
        }
      }
      $csv_num_hash{$csv_number} = $csv_number;
	}
	print Dumper ("3961",\%csv_num_hash) if %csv_num_hash;

    $i     = 0;
    $class = 'Win32_PerfRawData_PerfDisk_PhysicalDisk';
    my @atom_arr = ();

    # get PerfRawData line numbers
    my %perf_data_num = ();
    while ( defined $$hyp_data_comp_act->{$class}[$i] ) {
      my $hyp_line = $$hyp_data_comp_act->{$class}[$i];
      $i++;
      if ( $hyp_line =~ /Timestamp_PerfTime/ or $hyp_line =~ /_Total/) {
        next; # it is 1st line or Total
      }
      (my $atom1, undef) = split( ",", $hyp_line );
      next if $atom1 =~ / /; # eg "0 C:"
      $atom1 =~ s/\"//g;
      print "3971 \$atom1 $atom1\n"; # must be number
      $perf_data_num{$atom1} = $atom1;
    }
    print Dumper ("3989",\%perf_data_num) if %perf_data_num;

    # prepare relation Win32_volume => Win32_PerfRawData_PerfDisk_PhysicalDisk that is number to line
    $i = 0;
    my @cs_perf_num_arr = ();
    my %csv_num_hash_new = ();
    foreach my $num (sort {$perf_data_num{$a} <=> $perf_data_num{$b}} keys %perf_data_num) {
      if ($csv_num_hash{$num}) {
        print "3992 direct assign \$num $num\n";
        $csv_num_hash_new{$num} = $num;
        next;
      }
      print "3995: $num,". $perf_data_num{$num}."\n";
      $cs_perf_num_arr[$i] = $num;
      $i++;
    }
    print Dumper ("3999",\@cs_perf_num_arr) if @cs_perf_num_arr;

    $i     = 0;
#    my %csv_num_hash_new = ();
    if (%perf_data_num and @cs_perf_num_arr) {
      foreach my $num (sort {$csv_num_hash{$a} <=> $csv_num_hash{$b}} keys %csv_num_hash) {
        # print "4002: $num,". $csv_num_hash{$num}."\n";
        if (exists $perf_data_num{$num}) {
          print "4002 direct assign \$num $num : is already assigned\n";
          # $csv_num_hash_new{$num} = $perf_data_num{$num};
        }
        else {
          $csv_num_hash_new{$num} = $cs_perf_num_arr[$i];
          print "4007 indirect assign \$num $num \$i $i \$cs_perf_num_arr[$i] $cs_perf_num_arr[$i]\n";
          $i++;
        }
        last if !defined $cs_perf_num_arr[$i];
      }
    }
    print Dumper ("4012",\%csv_num_hash_new) if %csv_num_hash_new;

    $i     = 0;
    $class = 'Win32_Volume';
    while ( defined $$hyp_data_comp_act->{$class}[$i] ) {
      my $hyp_line = $$hyp_data_comp_act->{$class}[$i];
      if ( $hyp_line =~ /Name/ && $hyp_line =~ /DeviceID/ ) {

        # this is the 1st line "Name","DriveType","Capacity","FreeSpace","Label","DeviceID", prepare hash with indexes
        my @name_arr = split( ",", $hyp_line );
        my $name_ind = 0;
        while ( defined $name_arr[$name_ind] ) {
          $name_hash{ $name_arr[$name_ind] } = $name_ind;
          $name_ind++;
        }
      }

      # print "3717 from class $class ---------------------\n";
      # print Dumper (%name_hash);
      $i++;
      next if $hyp_line !~ "ClusterStorage";
      next if !keys %name_hash;                # older agent does not send DeviceID

      print_hyperv_debug("3350 hyp2rrd.pl $hyp_line\n") if $DEBUG == 2;
      $hyp_line =~ s/\"//g;
      $hyp_line =~ s/\\//g;
      my @disk_arr = split( /,/, $hyp_line );

      #$update_string = "$first_update_time,$disk_arr[-4],$disk_arr[-5]";
      $update_string = "$first_update_time,$disk_arr[$name_hash{$freespace}],$disk_arr[$name_hash{$capacity}]";

      # $input_vm_uuid = "Local_Fixed_Disk_$disk_arr[-5]";
      $input_vm_uuid = "$disk_arr[$name_hash{$name}]";

      my $uuid_disk = "$win_domain_uuid"."_$managedname"."_ClusterStorage_$disk_arr[$name_hash{$name}]";

      # keeps all cluster storages
      $all_clusterstorage{$h_name}{ $disk_arr[ $name_hash{$deviceid} ] } = "ahojte";    #computer name
      ( undef, $input_vm_uuid ) = split( "ClusterStorage", $input_vm_uuid );
      if ( $input_vm_uuid eq "" ) {
        error( "can't find ClusterStorage name in line $hyp_line " . __FILE__ . ":" . __LINE__ ) && next;
      }
      my $csv_number = $input_vm_uuid;
      $input_vm_uuid = "Cluster_Storage_$input_vm_uuid";
      $type_sam      = "m";
      $last_file     = "";

      # here can be different type of texts
      $csv_number =~ s/VM-VOLUME-//;
      $csv_number =~ s/Volume//;

      if ( !isdigit($csv_number) ) {    # try to get last number from end of string eg 'V5030E-LUN08' gives '8'
        $csv_number = ( $csv_number =~ /(\d+)/g )[-1];
        if ( defined $csv_number and $csv_number ne "" ) {
          $csv_number *= 1;
        }
      }

      my ( $Timestamp_PerfTime, $Frequency_PerfTime, $DiskReadBytesPersec, $DiskWriteBytesPerse, $DiskReadsPersec, $DiskWritesPersec, $AvgDisksecPerRead, $AvgDisksecPerReadB, $AvgDisksecPerWrite, $AvgDisksecPerWriteB ) = (0) x 10;
      if ( defined $csv_number && $csv_number ne "" && isdigit($csv_number) && exists $csv_num_hash_new{$csv_number} ) {
        if (! exists $csv_num_hash_new{$csv_number} ) {
          print "4093 this \$csv_number $csv_number has no Cluster Shared PerfData\n";
          error( "4093 this \$csv_number $csv_number has no Cluster Shared PerfData " . __FILE__ . ":" . __LINE__ );
          next;
        }
        #my $item_contains = "ITEM=Name=\"$csv_number\"";
        my $csv_number_cross_table = $csv_num_hash_new{$csv_number};
        my $item_contains = "ITEM=Name=\"$csv_number_cross_table\"";
        print "4079 \$csv_number $csv_number \$csv_number_cross_table $csv_number_cross_table\n";
        # work out data for cluster shared volumes
        if ( exists $$hyp_data_comp_act->{'Win32_PerfRawData_PerfDisk_PhysicalDisk'} && exists $$hyp_data_comp_last->{'Win32_PerfRawData_PerfDisk_PhysicalDisk'} ) {
          $Timestamp_PerfTime  = delta_get_hyp_val( 'Win32_PerfRawData_PerfDisk_PhysicalDisk', 'Timestamp_PerfTime', $hyp_data_comp_act, $hyp_data_comp_last, $item_contains );
          $Timestamp_PerfTime  = "U" if !defined $Timestamp_PerfTime or $Timestamp_PerfTime eq $UnDeF;
          $Frequency_PerfTime  = get_hyp_val( 'Win32_PerfRawData_PerfDisk_PhysicalDisk', 'Frequency_PerfTime', $hyp_data_comp_act, $item_contains );
          $Frequency_PerfTime  = "U" if !defined $Frequency_PerfTime or $Frequency_PerfTime eq $UnDeF;
          $DiskReadBytesPersec = delta_get_hyp_val( 'Win32_PerfRawData_PerfDisk_PhysicalDisk', 'DiskReadBytesPersec', $hyp_data_comp_act, $hyp_data_comp_last, $item_contains );
          $DiskReadBytesPersec = "U" if !defined $DiskReadBytesPersec or $DiskReadBytesPersec eq $UnDeF;
          $DiskWriteBytesPerse = delta_get_hyp_val( 'Win32_PerfRawData_PerfDisk_PhysicalDisk', 'DiskWriteBytesPersec', $hyp_data_comp_act, $hyp_data_comp_last, $item_contains );
          $DiskWriteBytesPerse = "U" if !defined $DiskWriteBytesPerse or $DiskWriteBytesPerse eq $UnDeF;
          $DiskReadsPersec     = delta_get_hyp_val( 'Win32_PerfRawData_PerfDisk_PhysicalDisk', 'DiskReadsPersec', $hyp_data_comp_act, $hyp_data_comp_last, $item_contains );
          $DiskReadsPersec     = "U" if !defined $DiskReadsPersec or $DiskReadsPersec eq $UnDeF;
          $DiskWritesPersec    = delta_get_hyp_val( 'Win32_PerfRawData_PerfDisk_PhysicalDisk', 'DiskWritesPersec', $hyp_data_comp_act, $hyp_data_comp_last, $item_contains );
          $DiskWritesPersec    = "U" if !defined $DiskWritesPersec or $DiskWritesPersec eq $UnDeF;
          $AvgDisksecPerRead   = delta_get_hyp_val( 'Win32_PerfRawData_PerfDisk_PhysicalDisk', 'AvgDisksecPerRead', $hyp_data_comp_act, $hyp_data_comp_last, $item_contains );
          $AvgDisksecPerRead   = "U" if !defined $AvgDisksecPerRead or $AvgDisksecPerRead eq $UnDeF;
          $AvgDisksecPerReadB  = delta_get_hyp_val( 'Win32_PerfRawData_PerfDisk_PhysicalDisk', 'AvgDisksecPerRead_Base', $hyp_data_comp_act, $hyp_data_comp_last, $item_contains );
          $AvgDisksecPerReadB  = "U" if !defined $AvgDisksecPerReadB or $AvgDisksecPerReadB eq $UnDeF;
          $AvgDisksecPerWrite  = delta_get_hyp_val( 'Win32_PerfRawData_PerfDisk_PhysicalDisk', 'AvgDisksecPerWrite', $hyp_data_comp_act, $hyp_data_comp_last, $item_contains );
          $AvgDisksecPerWrite  = "U" if !defined $AvgDisksecPerWrite or $AvgDisksecPerWrite eq $UnDeF;
          $AvgDisksecPerWriteB = delta_get_hyp_val( 'Win32_PerfRawData_PerfDisk_PhysicalDisk', 'AvgDisksecPerWrite_Base', $hyp_data_comp_act, $hyp_data_comp_last, $item_contains );
          $AvgDisksecPerWriteB = "U" if !defined $AvgDisksecPerWriteB or $AvgDisksecPerWriteB eq $UnDeF;
        }
        else {
          print "4104 no Win32_PerfRawData_PerfDisk_PhysicalDisk data for ClusterStorage \$csv_number_cross_table $csv_number_cross_table\n";
        }
      }
      else {
        print "4664 not number for Cluster Shared Volume in line $hyp_line\n";
        error( "can't find ClusterStorage number in line $hyp_line " . __FILE__ . ":" . __LINE__ );
        next;
      }
      print "4310 $DiskReadBytesPersec $DiskWriteBytesPerse $DiskReadsPersec $DiskWritesPersec $AvgDisksecPerRead $AvgDisksecPerReadB $AvgDisksecPerWrite $AvgDisksecPerWriteB\n"               if $csv_number eq "18";
      print_hyperv_debug("4311 $DiskReadBytesPersec $DiskWriteBytesPerse $DiskReadsPersec $DiskWritesPersec $AvgDisksecPerRead $AvgDisksecPerReadB $AvgDisksecPerWrite $AvgDisksecPerWriteB\n") if $DEBUG == 2;
      $update_string .= ",$Timestamp_PerfTime,$Frequency_PerfTime,$DiskReadBytesPersec,$DiskWriteBytesPerse,$DiskReadsPersec,$DiskWritesPersec,$AvgDisksecPerRead,$AvgDisksecPerReadB,$AvgDisksecPerWrite,$AvgDisksecPerWriteB";
      print_hyperv_debug("4313 load_data ($managedname_save,$host_save,$wrkdir,\$update_string,$log_proc,$act_time,$HMC,$IVM,$SDMC,$step,$DEBUG,\@lpar_trans,$last_file,$no_time,$SSH,$hmc_user,$input_vm_uuid,$entity_type,(F$server_count));$update_string\n") if $DEBUG == 2;
      my $res_update = load_data( $managedname_save, $host_save, $wrkdir, \$update_string, $log_proc, $act_time, $HMC, $IVM, $SDMC, $step, $DEBUG, \@lpar_trans, $last_file, $no_time, $SSH, $hmc_user, $input_vm_uuid, $entity_type, "(F$server_count)" );

      # architecture
	  my %disk_arch = (
				"item_id" => $uuid_disk,
				"label" => $input_vm_uuid,
				"hw_type" => "windows",
				"subsystem" => "fixed_disk",
				"parents" => [$win_domain_uuid,"$win_domain_uuid"."_$managedname"]
      );
# 'item_id' => 'domain_ad.xorux.com_HVNODE01_ClusterStorage_C:ClusterStorageVolume2',
# 'label' => 'Cluster_Storage_Volume2',
      if (exists $uuid_disk_wwns{$uuid_disk}) {
        $disk_arch{wwns} = [$uuid_disk_wwns{$uuid_disk}{UniqueId}];
	  }
	  # print Dumper ("5268", \%disk_arch);
	  push(@win_disk_architecture, \%disk_arch);
      my %disk_perf = ();
	  # print "4417 \$Timestamp_PerfTime ,$Timestamp_PerfTime,\n";
      if ($Timestamp_PerfTime && $Frequency_PerfTime && ($Timestamp_PerfTime ne "U") && ($Frequency_PerfTime ne "U")) {
		my $AvgDisksecPerRead_result  = 0;
		my $AvgDisksecPerWrite_result = 0;
		my $disk_percent_used         = 0;
		$AvgDisksecPerRead_result  = $AvgDisksecPerRead/$AvgDisksecPerReadB/$Frequency_PerfTime*1000 if ($AvgDisksecPerReadB && ($AvgDisksecPerReadB ne "U"));
		$AvgDisksecPerWrite_result = $AvgDisksecPerWrite/$AvgDisksecPerWriteB/$Frequency_PerfTime*1000 if ($AvgDisksecPerWriteB && ($AvgDisksecPerWriteB ne  "U"));
        $disk_percent_used        = (($disk_arr[$name_hash{$capacity}] - $disk_arr[$name_hash{$freespace}])/$disk_arr[$name_hash{$capacity}] * 100) if $disk_arr[$name_hash{$capacity}] > 0;
	    %disk_perf = (
				"UsedSpace"       => $disk_arr[$name_hash{$capacity}] - $disk_arr[$name_hash{$freespace}],
				"Size"            => $disk_arr[$name_hash{$capacity}],
				"disk_percent_used"    => $disk_percent_used,
				"DiskReadBytesPersec"  => $DiskReadBytesPersec/$Timestamp_PerfTime*$Frequency_PerfTime,
				"DiskWriteBytesPerse"  => $DiskWriteBytesPerse/$Timestamp_PerfTime*$Frequency_PerfTime,
				"DiskReadsPersec"      => $DiskReadsPersec/$Timestamp_PerfTime*$Frequency_PerfTime,
				"DiskWritesPersec"     => $DiskWritesPersec/$Timestamp_PerfTime*$Frequency_PerfTime,
				"AvgDisksecPerRead"    => $AvgDisksecPerRead_result,
				"AvgDisksecPerReadB"   => 0,
				"AvgDisksecPerWrite"   => $AvgDisksecPerWrite_result,
				"AvgDisksecPerWriteB"  => 0
        );
        $conf_disk{$uuid_disk} = { 
            'TotalSpace'  => $disk_arr[$name_hash{$capacity}],
            'UsedSpace'   => $disk_arr[$name_hash{$capacity}] - $disk_arr[$name_hash{$freespace}],
            'FreeSpace'   => $disk_arr[$name_hash{$freespace}],
        };
        if (exists $uuid_disk_wwns{$uuid_disk}) {
		  $conf_disk{$uuid_disk}{'wwns'} = ($uuid_disk_wwns{$uuid_disk}{UniqueId});
		  $conf_disk{$uuid_disk}{'FriendlyName'} = $uuid_disk_wwns{$uuid_disk}{FriendlyName};
	    }
	  }
	  $perf{'windows'}{'fixed_disk'}{$uuid_disk}{$first_update_time} = (\%disk_perf) if %disk_perf;
    }

    if (@win_disk_architecture) {
      # print Dumper ("4599",@win_disk_architecture);
      my $rc = $xormon->saveArchitectureAgent(\@win_disk_architecture);
      # status code
      if ($rc eq "401") {
        Xormon::error("4603 Unauthorized");
        # return ();
      } elsif ($rc ne "201" ) {
        Xormon::error("Error 4606 \$rc $rc");
        print Dumper ("4606",@win_disk_architecture);
        # return ();
      }
      else {
        # print "4611 seems to be ok \$rc $rc\n";
      }
    }
	else {
      print "4615 No Cluster Shared architecture\n" if $DEBUG == 2;
    }

    #save configuration
    if (%conf_disk) {
      # print Dumper ("4827",\%conf_disk);
      my $rc = $xormon->saveConfJSON(\%conf_disk);
      # status code
      if ($rc eq "401") {
        Xormon::error("4831 Unauthorized");
        # return ();
      } elsif ($rc ne "201" ) {
        Xormon::error("Error 4834 \$rc $rc");
        print Dumper ("4834",\%conf_disk);
        # return ();
      }
      else {
        # print "4839 seems to be ok \$rc $rc\n";
      }
    }

    # send data to backend
    if (%perf) {
      # print Dumper ("4845",\%perf);
      my $rc = $xormon->saveJSON2(\%perf);
      # status code
      if ($rc eq "401") {
        Xormon::error("4849 Unauthorized");
        # return ();
      } elsif ($rc ne "201" ) {
          Xormon::error("Error 4852 \$rc $rc");
          print Dumper ("4852",\%perf);
          # return ();
      }
      else {
        # print "4857 seems to be ok \$rc $rc\n";
      }
    }
    else {
      print "4851 No Cluster Shared data\n" if $DEBUG == 2;
    }

    print_hyperv_debug("4864 finito end of cluster shared volumes\n") if $DEBUG == 2;

  }
  print_hyperv_debug("4867 finito tuti of Host system\n") if $DEBUG == 2;
}

sub get_last_date_range {
  my ( $pef_time_sec, $entity_type ) = @_;

  return ( "vcera", "dnes", 3600 );

  #return ($st_date,$end_date,$pef_time_sec);

  # ServiceInstance current server time looks like e.g. 2015-04-16T11:12:28.296812Z
  #  my $server_time  = $service_instance->CurrentTime;
  my $server_time   = $command_date;
  my $apiType       = $service_instance->content->about->apiType;
  my $localeBuild   = $service_instance->content->about->localeBuild;
  my $localeVersion = $service_instance->content->about->localeVersion;
  my $fullName      = $service_instance->content->about->fullName;
  my $instanceUuid  = $service_instance->content->about->instanceUuid;
  print "apiType        : $apiType $fullName";
  if ( defined $localeBuild )   { print " locale $localeBuild" }
  if ( defined $localeVersion ) { print " localeversion $localeVersion" }
  if ( defined $instanceUuid )  { print " instanceUuid $instanceUuid" }
  print " (F$server_count)\n";

  if ( $apiType eq "HostAgent" ) {
    if ( $pef_time_sec > 3600 ) {
      $pef_time_sec = 3600 * 18;
    }
  }
  else {
    if ( $apiType ne "VirtualCenter" ) {
      error( "(F$server_count) unknown apiType $apiType " . $service_instance->about->fullName . __FILE__ . ":" . __LINE__ ) && return 0;
    }
    if ( $pef_time_sec > 3600 * 18 ) {
      $pef_time_sec = 3600 * 18;
    }
  }

  my $unix_time = str2time($server_time);

  if ( $entity_type eq $et_ResourcePool || $entity_type eq $et_Datastore || $entity_type eq $et_ClusterComputeResource ) {

    # 23/12/2015 try round low times to dividable 300
    $unix_time    = $unix_time - ( $unix_time % 300 );
    $pef_time_sec = $pef_time_sec - ( $pef_time_sec % 300 );
  }

  #   if ($pef_time_sec > 3600) {
  #     $pef_time_sec = 3500;
  #   }

  # move all 5 minutes back so vCenter has time to get values, does not help
  # $unix_time -= 300;

  my ( $gsec, $gmin, $ghour, $gday, $gmonth, $gyear, $gwday, $gyday, $gisdst ) = gmtime($unix_time);
  $gyear += 1900;
  $gmonth++;
  $gmonth = "0" . $gmonth if $gmonth < 10;
  $gday   = "0" . $gday   if $gday < 10;
  $ghour  = "0" . $ghour  if $ghour < 10;
  $gmin   = "0" . $gmin   if $gmin < 10;
  $gsec   = "0" . $gsec   if $gsec < 10;

  my $end_date = $gyear . "-" . $gmonth . "-" . $gday . "T" . $ghour . ":" . $gmin . ":" . $gsec;

  my $end_time = timelocal( $gsec, $gmin, $ghour, $gday, $gmonth - 1, $gyear - 1900 );
  my $st_time  = $end_time - ( $pef_time_sec - 1 + 1 );                                  #+ 1;  # not now 23/12/2015
                                                                                         # print "\$end_time $end_time \$st_time $st_time\n";

  my ( $sec, $min, $hour, $day, $month, $year, $wday, $yday, $isdst ) = localtime($st_time);
  $year += 1900;
  $month++;
  $month = "0" . $month if $month < 10;
  $day   = "0" . $day   if $day < 10;
  $hour  = "0" . $hour  if $hour < 10;
  $min   = "0" . $min   if $min < 10;
  $sec   = "0" . $sec   if $sec < 10;

  my $st_date = $year . "-" . $month . "-" . $day . "T" . $hour . ":" . $min . ":" . $sec;

  #print "\$end_date $end_date \$st_date $st_date\n";

  return ( $st_date, $end_date, $pef_time_sec );
}

sub rrd_check {
  my $managedname = shift;
  print_hyperv_debug("------------- rrd_check $wrkdir/$managedname/$host\n") if $DEBUG == 2;

  # Check whether do initial or normal load
  opendir( DIR, "$wrkdir/$managedname/$host" ) || error( " directory does not exists : $wrkdir/$managedname/$host" . __FILE__ . ":" . __LINE__ ) && return 0;
  my @files          = ();
  my @files_unsorted = ();

  if ( $type_sam =~ "m" ) {
    @files_unsorted = grep( /\.rrm$/, readdir(DIR) );
    @files          = sort { lc $a cmp lc $b } @files_unsorted;
  }
  if ( scalar @files > 0 ) {
    closedir(DIR);
    return;
  }
  return 0;

  # the rest of this sub is not used in windows

  rewinddir(DIR);    # for cluster

  @files_unsorted = grep( /cluster\.rrc$/, readdir(DIR) );
  @files          = sort { lc $a cmp lc $b } @files_unsorted;

  if ( scalar @files_unsorted > 0 ) {
    closedir(DIR);
    return;
  }
  rewinddir(DIR);    # for resourcepools

  @files_unsorted = grep( /\.rrc$/, readdir(DIR) );
  @files          = sort { lc $a cmp lc $b } @files_unsorted;

  if ( scalar @files_unsorted > 0 ) {
    closedir(DIR);
    return;
  }

  rewinddir(DIR);    # for datastore

  @files_unsorted = grep( /\.rrs$/, readdir(DIR) );
  @files          = sort { lc $a cmp lc $b } @files_unsorted;

  if ( scalar @files_unsorted > 0 ) {
    closedir(DIR);
    return;
  }

  closedir(DIR);

  print "There is no RRD: $host:$managedname attempting to do initial load, be patient, it might take some time\n" if $DEBUG;

  # it is for initial load
  # daily data it keeps for last 2years and monthly for last 10years
  # let load far enough backward for initial load (value in hours or in days)
  $loadhours = $INIT_LOAD_IN_HOURS_BACK;
  $loadmins  = $INIT_LOAD_IN_HOURS_BACK * 60;

  return 0;
}

sub FormatResults {
  my @results_unsort = @_;
  my $line           = "";
  my $formated       = "";
  my @items1         = "";
  my $item           = "";

  # if any param except 1st starts "comment_" it is comment in HTML
  my @results = sort { lc $a cmp lc $b } @results_unsort;
  foreach $line (@results) {
    chomp $line;
    @items1   = split /,/, $line;
    $formated = $formated . "<TR>";
    my $col = 0;
    foreach $item (@items1) {
      if ( $col == 0 ) {
        $formated = sprintf( "%s <TD><B>%s</B></TD>", $formated, $item );
      }
      else {
        if ( $item =~ /^comment_/ ) {
          $item =~ s/^comment_//;
          $formated = sprintf( "%s <!%s>", $formated, $item );
        }
        else {
          $formated = sprintf( "%s <TD align=\"center\">%s</TD>", $formated, $item );
        }
      }
      $col++;
    }
    $formated = $formated . "</TR>\n";
  }
  return $formated;
}

# error handling
sub error {
  my $text     = shift;
  my $noer     = shift;
  #  my $act_time = localtime();
  chomp($text);

  if (defined $noer) {
    print "ERROR          : $text\n";
    #  print STDERR "$act_time: $text\n";
    print STDERR "$text\n";
  }
  else {
    print "ERROR          : $text : $!\n";
    #  print STDERR "$act_time: $text : $!\n";
    print STDERR "$text : $!\n";
  }
  return 1;
}

sub rename_server {
  my $host        = shift;
  my $managedname = shift;
  my $model       = shift;
  my $serial      = shift;

  # since 4.8 can work for both IBM/VMWARE

  my $mod_ser = $model;
  if ( defined $serial ) {    # in case vmware, there is only uuid
    $mod_ser .= $serial;
  }

  if ( !-d "$wrkdir/$managedname" ) {

    # when managed system is renamed then find the original nale per a sym link with model*serial
    #   and rename it in lpar2rrd as well
    if ( -l "$wrkdir/$mod_ser" ) {
      my $link = readlink("$wrkdir/$mod_ser");

      #my $base = basename($link);
      # basename without direct function
      my @link_l = split( /\//, $link );
      my $base   = "";
      foreach my $m (@link_l) {
        $base = $m;
      }

      print "system renamed : $host:$managedname from $base to $managedname, behave as upgrade \n" if $DEBUG;
      if ( -f "$link" ) {
        rename( "$link", "$wrkdir/$managedname" ) || error( " Cannot mv $link $wrkdir/$managedname: $!" . __FILE__ . ":" . __LINE__ ) && return 0;
      }
      unlink("$wrkdir/$mod_ser") || error( " Cannot rm $wrkdir/$mod_ser: $!" . __FILE__ . ":" . __LINE__ ) && return 0;
      $upgrade = 1;    # must be like upgrade behave due to views
    }
    else {
      print "mkdir          : $host:$managedname $wrkdir/$managedname\n" if $DEBUG;
      mkdir( "$wrkdir/$managedname", 0755 ) || error( " Cannot mkdir $wrkdir/$managedname: $!" . __FILE__ . ":" . __LINE__ ) && return 0;
    }
    touch("$wrkdir/$managedname");    #must be at the end due to renaming servers
  }

  # check wherher the symlink is linked to the right targed
  # there could be an issue with symlink prior 3.37 ($managedname dirs could be created from HEA stuff without care about renaming)
  my $managedname_linked = "";
  my $link               = "";
  my $link_expected      = "$wrkdir/$mod_ser";
  if ( -l "$link_expected" ) {
    $link = readlink("$link_expected");

    # basename without direct function
    my @link_l             = split( /\//, $link );
    my $managedname_linked = "";
    foreach my $m (@link_l) {
      $managedname_linked = $m;
    }
    if ( $managedname =~ m/^$managedname_linked$/ ) {

      # ok, symlink target is properly linked
      return 1;
    }
    else {
      print "symlink correct: $host:$managedname : $link : $link_expected\n" if $DEBUG;
      unlink($link_expected);
    }
  }

  return 1;
}

# fill in @lpm_excl_vio for server
sub lpm_exclude_vio {
  my $host        = shift;
  my $managedname = shift;
  my $wrkdir      = shift;
  my $lpm_excl    = "$wrkdir/$managedname/$host/lpm-exclude.txt";

  if ( $lpm == 0 ) {
    return 0;    # LPM is switched off
  }
  open( my $FH, "< $lpm_excl" ) || return 1;
  @lpm_excl_vio = <$FH>;
  close($FH);
  return 0;
}

# return 1 if the argument is valid IP, otherwise 0
sub is_IP {
  my $ip = shift;

  if ( $ip =~ /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/ && ( ( $1 <= 255 && $2 <= 255 && $3 <= 255 && $4 <= 255 ) ) ) {
    return 1;
  }
  else {
    return 0;
  }
}

sub isdigit {
  my $digit = shift;
  my $text  = shift;

  my $digit_work = $digit;
  $digit_work =~ s/[0-9]//g;
  $digit_work =~ s/\.//;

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

sub hyperv_load {
  my $file_act          = shift;
  my $file_last_but_one = shift;

  # analyse of hyperv results actual and last_but_one file
  # - filling global %hyp_data structure with all info from actual file
  # - filling global %hyp_data_one structure with all info from last but one file

  # load actual data
  hyp_load_file( $file_act, \%hyp_data );

  #  print Dumper ("--------------6049----------", \%hyp_data );

  # load last but one data
  hyp_load_file( $file_last_but_one, \%hyp_data_one );

  #  print Dumper ("--------------6053----------", \%hyp_data_one );
}

sub hyp_load_file {
  my $filename = shift;
  my $ref_data = shift;

  my $tool_time       = "";    # this tool time updated before every wmic cmd
  my $hyperv_time     = "";    # from hyperv server
  my $tool_start_time = 0;     # this tool time when hyperv_time is read
  my $delta_time      = "";    # difference = tool_time - $tool_start_time

  my $num_of_keys     = 0;
  my $num_of_lines    = 0;
  my $num_of_comps    = 0;
  my $hyperv_comp     = "";
  my $hyperv_comp_wmi = "";

  my $index      = 0;
  my $time_index = "";
  my $class;
  my $global_info_is_read = 1;
  my $local_info_is_read  = 1;
  my $computer_domain     = "";

  my $cluster_name = "";
  %skipped_computers = ();

  open my $FH, "$filename" or error( "can't open $filename: $!" . __FILE__ . ":" . __LINE__ ) && return;

  while ( my $line = <$FH> ) {
    chomp $line;
    $line =~ s/\r$//;                 # there is one at the end of file
                                      # print "6074 \$line $line\n";
    next if $line eq "" or length($line) < 4;
    if ( $line =~ /^#/ ) { next; }    # omit comments

    if ( length($line) > $max_line_length ) {
      error( "avoid line longer than limit $max_line_length (see 1st 1000 chars) : ", substr( $line, 0, 1000 ) );
      next;
    }
    if ( $line =~ /^GLOBAL INFO BEGIN/ ) {
      $global_info_is_read = 0;
      next;
    }
    if ( $line =~ /^GLOBAL INFO END/ ) {
      $global_info_is_read = 1;
      next;
    }
    if ( !$global_info_is_read ) {
      push @global_info, $line;
      next;
    }
    if ( $line =~ /^LOCAL INFO BEGIN/ ) {
      $local_info_is_read = 0;
      next;
    }
    if ( $line =~ /^LOCAL INFO END/ ) {
      $local_info_is_read = 1;
      next;
    }
    if ( !$local_info_is_read ) {
      push @local_info, $line;
      next;
    }

    if ( $line =~ /^date / ) {
	  if ( $line =~ /version / ) { #date 06/24/2024 11:30:21 version 7.0.2-2 Unix 1719221422
	    ( undef, $agent_version ) = split( " version ", $line );
		( $agent_version, undef ) = split( " Unix ", $agent_version);
	  }
      ( undef, my $r_time ) = split( " Unix ", $line );
      chomp $r_time;
      $tool_time = $r_time if $r_time =~ /\d\d\d\d\d\d\d\d\d\d/;
      next;
    }

    if ( ( $line =~ /^Get-wmiobject / ) or ( $line =~ /^Get-ciminstance / ) ) {
      if ( $line =~ /Win32_OperatingSystem/ ) {    # test if computer is in domain
        $computer_domain = "";                     # contains domain (used then in case of not detected Win32_ComputerSystem data)

        # Get-wmiobject -Query select CSName,Name,LocalDateTime,Caption,OtherTypeDescription,CSDVersion,Version from Win32_OperatingSystem -cn CN=PTEMCZDC02,OU=Domain Controllers,DC=dmz,DC=ecom.Name -EA silentlyContinue |Select-Object CSName Name LocalDateTime Caption OtherTypeDescription CSDVersion Version
        # another type when asking list of comps (not AD)
        # Get-wmiobject -Query select CSName,Name,LocalDateTime,Caption,OtherTypeDescription,CSDVersion,TotalVisibleMemorySize,Version from Win32_OperatingSystem -cn @{Name=DC}.Name -EA silentlyContinue |Select-Object CSName Name LocalDateTime Caption OtherTypeDescription CSDVersion TotalVisibleMemorySize Version
        # Get-wmiobject -Query select CSName,Name,LocalDateTime,Caption,OtherTypeDescription,CSDVersion,TotalVisibleMemorySize,Version from Win32_OperatingSystem -cn @{Name=winhv01.wds.local}.Name -EA silentlyContinue |Select-Object CSName Name LocalDateTime Caption OtherTypeDescription CSDVersion TotalVisibleMemorySize Version
        #
        $hyperv_comp_wmi = "not in domain";    # or contains computer's name
        if ( $line =~ /-cn CN=/ ) {
          ( undef, $hyperv_comp_wmi ) = split( "-cn CN=", $line );
          ( $hyperv_comp_wmi, undef ) = split( ",", $hyperv_comp_wmi );
          print_hyperv_debug("4486 \$hyperv_comp_wmi $hyperv_comp_wmi\n");    # if $DEBUG == 2;
        }
        elsif ( $line =~ /@\{Name=/ && $line !~ /Name=localhost/ ) {          # this is standalone comp, let it be
          ( undef, $hyperv_comp_wmi ) = split( /@\{Name=/, $line );
          ( $hyperv_comp_wmi, undef ) = split( /\}/, $hyperv_comp_wmi );

          # sometimes here is domain name like "Name=ADC1CLU004.Beerdivision.africa.gcn.local" -> this can be computer domain
          $computer_domain = ( split( /\./, $hyperv_comp_wmi, 2 ) )[1] if index( $hyperv_comp_wmi, "." ) ne -1;
          $computer_domain = $hyperv_comp_wmi                          if $computer_domain eq "";

          # print_hyperv_debug("4495 \$hyperv_comp_wmi $hyperv_comp_wmi\n");    # if $DEBUG == 2;
          print "comp domain    : type @\{Name= \$hyperv_comp_wmi ,$hyperv_comp_wmi, \$computer_domain ,$computer_domain,\n" if $DEBUG == 2;
        }
        if ( $line =~ /DC=/ ) {

          # print "7037 \$line $line\n";
          my @parts = split( "DC=", $line );

          # print "arr1 @parts\n";
          shift @parts;

          # print "arr2 @parts\n";
          $computer_domain = "";
          foreach my $atom (@parts) {
            $atom =~ s/,//;
            if ( $atom =~ /\.Name/ ) {
              $atom =~ s/\.Name.*//;
              if ( $computer_domain eq "" ) {
                $computer_domain = $atom;
              }
              else {
                $computer_domain .= "." . $atom;
              }
              last;
            }
            else {
              if ( $computer_domain eq "" ) {
                $computer_domain = $atom;
              }
              else {
                $computer_domain .= "." . $atom;
              }
            }
          }
          print "comp domain    : type DC= \$hyperv_comp_wmi ,$hyperv_comp_wmi, \$computer_domain ,$computer_domain,\n";
        }
        if ( $computer_domain eq "" ) {
          $computer_domain = $UnDeF;
        }
      }
      next;
    }

    if ( $hyperv_comp_wmi eq "skip_this_comp" ) {    # this is set if cluster
                                                     # do not skip for the case: the comp has agent & is cluster too
                                                     #      next;
    }

    if ( $line =~ /^CLASS: / ) {
      ( undef, $class ) = split( "CLASS: ", $line );
      $index = 0;
      next if $class eq "";
      chomp $class;

      # print "4541 \$class $class\n";
      next if $class !~ "Win32_OperatingSystem";

      # here $class =~ "Win32_OperatingSystem"
      my $hyp_line_names  = <$FH>;
      my $hyp_line_values = <$FH>;

      # e.g.:
      # "PSComputerName","__GENUS","__CLASS","__SUPERCLASS","__DYNASTY","__RELPATH","__PROPERTY_COUNT","__DERIVATION","__SERVER","__NAMESPACE","__PATH","Caption","CSDVersion","CSName","LocalDateTime","Name","OtherTypeDescription","Version"
      #,"2","Win32_OperatingSystem",,,"Win32_OperatingSystem=@","7","System.String[]",,,,"Microsoft Windows Server 2016 Standard",,"HYPERV","20180412153005.744000+120","Microsoft Windows Server 2016 Standard|C:\Windows|\Device\Harddisk0\Partition4",,"10.0.14393"
      #"CSName","Name","LocalDateTime","Caption","OtherTypeDescription","CSDVersion","TotalVisibleMemorySize","Version"
      #"DC","Microsoft Windows Server 2016 Standard|C:\Windows|\Device\Harddisk0\Partition2","20190815145521.829000+120","Microsoft Windows Server 2016 Standard",,,"8388148","10.0.14393"

      ## later on: char "|" is used as delimiter of atoms so it is necessary:
      ## "|" replace with "!" it looks very similar :)
      ## "," or ", or ," replace with | or | or | taking care because "," can be used inside of atom
      ## and then of course remove the " in the beginning and in the end of data line
      chomp $hyp_line_names;
      $hyp_line_names =~ s/\r$//;    # there is one at the end of file, or you get debug files from upload
      chomp $hyp_line_values;
      $hyp_line_values =~ s/\r$//;

      #      print "4563 \$hyp_line_names $hyp_line_names\n";
      #      print "4564 \$hyp_line_values $hyp_line_values\n";
      next if $hyp_line_names eq "";
      next if $hyp_line_names =~ /ERROR/;

      $tool_start_time = $tool_time;    # set in Win32_OperatingSystem as this is beginning of computer data

      # this  $class =~ "Win32_OperatingSystem" starts new computer, $hyperv_comp & $hyperv_time vars must be set
      # prepared computer_domain save as last but one item with this class
      # retrieve hyperv server time immediately and save as last item with every line
      # retrieve computer name and test against name in Get-wmiobject line, this is different for Cluster
      if ( $hyp_line_names =~ /LocalDateTime/ && $hyp_line_names =~ /CSName/ ) {
        my @os_arr = split( /,/, $hyp_line_names );
        ($time_index)  = grep { $os_arr[$_] eq "\"LocalDateTime\"" } 0 .. $#os_arr;
        ($hyperv_comp) = grep { $os_arr[$_] eq "\"CSName\"" } 0 .. $#os_arr;

        #        print "6112 \$time_index $time_index \$hyperv_comp index $hyperv_comp\n";
        @os_arr      = split( /,/, $hyp_line_values );
        $hyperv_comp = $os_arr[$hyperv_comp];

        # test if this computer has already been loaded - in case of cluster, as cluster comp is the same as one of its nodes
        $hyperv_comp =~ s/\"//g;

        # print "7224 \$hyperv_time $hyperv_time comp name \$hyperv_comp $hyperv_comp \$hyperv_comp_wmi $hyperv_comp_wmi \$cluster_name $cluster_name \n";
        #$cluster_name = $hyperv_comp_wmi if lc($hyperv_comp_wmi) ne lc($hyperv_comp);

        if ( ( lc($hyperv_comp_wmi) ne lc($hyperv_comp) ) && ( lc($hyperv_comp_wmi) ne "localhost" ) && ( lc($hyperv_comp) ne "localhost" ) && ( $hyperv_comp_wmi ne "not in domain" ) ) {
          $cluster_name = $hyperv_comp_wmi;

          my $cluster_maybe = $hyperv_comp_wmi;
          $cluster_maybe =~ s/\..*//;
          if ( $cluster_maybe ne $hyperv_comp ) {
            print "diff names may be cluster \$cluster_maybe $cluster_maybe \$hyperv_comp_wmi $hyperv_comp_wmi \$hyperv_comp $hyperv_comp\n";

            #$cluster_computers{$cluster_maybe}{$hyperv_comp} = 1;
            $cluster_computers{$cluster_maybe} = $hyperv_comp;
          }

          # $ref_data->{$hyperv_comp}{cluster_name} = $cluster_name;

          # print "comp $hyperv_comp is skipped\n";
          print "comp $hyperv_comp is NOT skipped\n";
          $skipped_computers{$hyperv_comp} = $cluster_name;
          $hyperv_comp_wmi = "skip_this_comp";

          # do not skip for the case: the comp has agent & is cluster too
          #          next;

          if ( exists $ref_data->{$hyperv_comp} ) {

            # $ref_data->{$hyperv_comp}{cluster_name} = $cluster_name;
            # $ref_data->{$hyperv_comp}{cluster_name} = $cluster_name;
            # print "comp $hyperv_comp is skipped\n";
            print "comp $hyperv_comp is NOT skipped\n";

            # $skipped_computers{$hyperv_comp} = $hyperv_comp_wmi;
            $skipped_computers{$hyperv_comp} = $cluster_name;
            $hyperv_comp_wmi = "skip_this_comp";

            # do not skip for the case: the comp has agent & is cluster too
            #            next;
          }
        }

        $hyperv_time = $os_arr[$time_index];
        print_hyperv_debug("4628 \$hyperv_time $hyperv_time comp name $hyperv_comp $hyperv_comp_wmi \$class ,$class,\n") if $DEBUG == 2;

        #        if (($hyperv_comp_wmi ne "not in domain") && ($hyperv_comp ne "\"$hyperv_comp_wmi\"")) {
        #          # skipped computers can be clusters
        #          $hyperv_comp =~ s/\"//g;
        #          $skipped_computers{$hyperv_comp} = $hyperv_comp_wmi;
        #          $hyperv_comp_wmi = "skip_this_comp";
        #          next;
        #        }

        # write $class info to hash
        $index      = 0;
        $delta_time = $tool_time - $tool_start_time;

        # comma_to_pipe (\$hyp_line_names);
        $ref_data->{$hyperv_comp}{$class}[ $index++ ] = $hyp_line_names . ",\"computerdomain\",Hyperv_UTC";
        $num_of_keys++;

        # in case ciminstance the format is "04/19/2023 09:00:05"
        #        print "6138 ".substr( $hyperv_time, 1, 8 ) . "T" . substr( $hyperv_time, 9, 6 )."\n";
        # print "4648 \$hyperv_time $hyperv_time\n";
        if ( index( $hyperv_time, ":" ) > -1 ) {
          $hyperv_time =~ s/\"//g;
          $hyperv_time = str2time($hyperv_time);
        }
        else {
          $hyperv_time = str2time( substr( $hyperv_time, 1, 8 ) . "T" . substr( $hyperv_time, 9, 6 ) );
        }

        # print "4656 \$hyperv_time $hyperv_time\n";

        # my $hyperv_time_to_save = $hyperv_time + $delta_time;
        # w10 sometimes gives time in diff zones "20180918095509.693000+120" or "20180918094009.309000+060", use direct unix time sent from windows
        my $hyperv_time_to_save = $tool_time;
        $hyp_line_values .= "," . "\"" . $computer_domain . "\"" . ",$hyperv_time_to_save";

        # comma_to_pipe (\$hyp_line_values);
        $ref_data->{$hyperv_comp}{$class}[ $index++ ] = $hyp_line_values;

        # print "4666 \$hyperv_time_to_save $hyperv_time_to_save \$tool_time $tool_time\n";
        $num_of_lines++;
        next;
      }
      else {
        print "can not find LocalDateTime & CSName in Win32_OperatingSystem <$hyp_line_names>\n";
        $hyperv_comp = "";
        $index       = 0;
        $time_index  = "";
        next;
      }
    }
    $delta_time = $tool_time - $tool_start_time;

    #    print "6157 \$tool_time $tool_time \$tool_start_time $tool_start_time\n";
    if ( !defined $hyperv_time ) {
      $hyperv_time = 0;
      print "not defined hyperv_time in CLASS $class \$line $line\n";
      next;
    }
    if ( $index == 0 ) {
      next if $hyperv_comp eq "" || $class eq "";
      $line .= ",Hyperv_UTC";

      # comma_to_pipe (\$line);
      print_hyperv_debug("6716 \$hyperv_time $hyperv_time comp name $hyperv_comp $hyperv_comp_wmi \$class ,$class,\n") if $DEBUG == 2;
      $ref_data->{$hyperv_comp}{$class}[ $index++ ] = $line;
      $num_of_keys++;
    }
    else {
      #my $hyperv_time_to_save = $hyperv_time + $delta_time;
      # w10 sometimes gives time in diff zones "20180918095509.693000+120" or "20180918094009.309000+060", use direct unix time sent from windows
      my $hyperv_time_to_save = $tool_time;

      # print "6620 \$hyperv_time_to_save $hyperv_time_to_save \$tool_time $tool_time\n";
      $line .= ",$hyperv_time_to_save";

      # comma_to_pipe (\$line);
      $line =~ s/,(?!(?:[^"]*"[^"]*")*[^"]*$)/\./g;    # in case "," is inside of atom e.g. "Windows(R) Operating System, RETAIL channel","1","8HVX7"
                                                       # see demo https://regex101.com/r/t5Euq1/1
      $ref_data->{$hyperv_comp}{$class}[ $index++ ] = $line;
      $num_of_lines++;
    }
  }
  close $FH;

  #print Dumper ( \%hyp_data );
  print "Hyper_v data   : hash has keys: $num_of_keys lines: $num_of_lines from file $filename\n";
}

sub comma_to_pipe {
  my $ref_str = shift;
  $$ref_str =~ s/\|/!/g;
  $$ref_str =~ s/\"\,\"/\|/g;
  $$ref_str =~ s/\"\,/\|/g;
  $$ref_str =~ s/\,\"/\|/g;
  $$ref_str =~ s/^\"//;
  $$ref_str =~ s/\$\"//;
  $$ref_str =~ s/\|\,/\|\|/g;
  return;
}

sub print_hyperv_debug {
  my $text = shift;
  print "$text";
}

sub touch {
  my $text = shift;
  print "like as touch: $text";
}

sub load_data {    # from HyperV
  my ( $managedname, $host, $wrkdir, $input, $type_sam, $act_time, $job_name_pointer, $IVM, $SDMC, $step, $DEBUG, $trans_tmp, $last_file, $no_time, $SSH, $hmc_user, $lpar_uuid, $entity_type, $frk ) = @_;
  # print "4721 $managedname, $host, $wrkdir, $input, $type_sam, $act_time, $job_name_pointer, $IVM, $SDMC, $step, $DEBUG, $trans_tmp, $last_file, $no_time, $SSH, $hmc_user, $lpar_uuid, $entity_type, $frk, ,$$input,\n";
  if (-f "$wrkdir/$managedname/standalone") {
    # $cmd .= " CDEF:cpuutiltot=1,cpu_perc,cpu_time,/,-,$max_cpu_cores,*";    # to be in cores
	# 4680 DESKTOP-O79DK45, , /home/xormon/nextgen/server-nest/microservices/linux/data/windows/domain_WORKGROUP, SCALAR(0x5595acb5ff08), 4, domain_WORKGROUP, 1, 0, 0, , 1, ARRAY(0x5595ac967ca0), , 0, , , pool, HostSystem, (F0), ,1702623922,257968750,3050186339,10000000,8284901376,2428,U,226009088,9728,87421952,5358,908,585383424,2819,3157188,344689,3501877,19727.9605263158,23700.9868421053,1,
	if ($entity_type eq "HostSystem" and $lpar_uuid eq "pool") {
	  print "6093 $managedname is standalone\n";
	  $$input =~ s/U//g;
	  my ($line_time,$cpu_perc,$cpu_time,$host_hz,$memory_total,$avail_m_bytes,$memory_available,$cache_bytes,$used_bytes,$disk_bytes_persec,$disk_read_bytes_persec,$disk_reads_persec,$disk_tranfers_persec,$disk_write_bytes_persec,$disk_writes_persec,$bytes_received_persec,$bytes_sent_persec,$bytes_total_persec,$pages_input_persec,$pages_output_persec,$vmCPU,$ProcessorQueueLength,$processes,$threads,$SystemCallsPersec) = split ",",$$input;
	  my $cpu_util = 0;
	  my $cpu_util_perc = 0;
	  my $cpu_util = (1 - ($cpu_perc / $cpu_time)) * $type_sam if (defined $cpu_time && $cpu_time != 0);
	  my $cpu_util_perc = (1 - ($cpu_perc / $cpu_time)) * 100 if (defined $cpu_time && $cpu_time != 0); # $cmd .= " CDEF:CPU_usage_Proc=1,PercentTotalRunTime,Timestamp_PerfTime,/,-,100,*";
	  print "6099 \$cpu_perc $cpu_perc \$cpu_time $cpu_time \$type_sam $type_sam \$cpu_util $cpu_util \$cpu_util_perc $cpu_util_perc\n";
	  #if ($line_rest =~ /,1$/) {
      #  $line_rest =~ s/,1$/,$type_sam/;
	  #}
	  #print "4728 $line_time, $cpu_util, $line_rest\n";
	  my $mem_perc = 100 - $avail_m_bytes / $memory_total * 100;
      my %cpu = (
          "cpu_usage" => $cpu_util,
		  "cpu_usage_perc" => $cpu_util_perc,
          "host_hz" => $host_hz,
          "memory_total" => $memory_total,
		  "memory_percent" => $mem_perc,
		  "avail_m_bytes" => $avail_m_bytes,
		  "memory_available" => $memory_available,
		  "cache_bytes" => $cache_bytes,
		  "used_bytes"  => $used_bytes,
		  "disk_bytes_persec" => $disk_bytes_persec,
		  "disk_read_bytes_persec" => $disk_read_bytes_persec,
		  "disk_reads_persec" => $disk_reads_persec,
		  "disk_tranfers_persec" => $disk_tranfers_persec,
		  "disk_write_bytes_persec" => $disk_write_bytes_persec,
		  "disk_writes_persec" => $disk_writes_persec,
		  "bytes_received_persec" => $bytes_received_persec,
		  "bytes_sent_persec" => $bytes_sent_persec,
		  "bytes_total_persec" => $bytes_total_persec,
		  "pages_input_persec" => $pages_input_persec,
		  "pages_output_persec" => $pages_output_persec,
		  "vCPU" => $type_sam,
		  "ProcessorQueueLength" => $ProcessorQueueLength,
		  "processes" => $processes,
		  "threads" => $threads,
		  "SystemCallsPersec" => $SystemCallsPersec
        );
      my $uuid = "$act_time"."_$managedname";
      my %windows_data = (%cpu);
      %perf = ();
      $perf{'windows'}{'server'}{$uuid}{$line_time} = (\%windows_data);
	  # print Dumper ("5377",\%perf);
	  #
      $perf_of_nodes {$uuid}{cpu_usage} = $cpu_util;
      $perf_of_nodes {$uuid}{used_bytes} = $used_bytes;
      $perf_of_nodes {$uuid}{cache_bytes} = $cache_bytes;
      $perf_of_nodes {$uuid}{avail_m_bytes} = $avail_m_bytes;
      $perf_of_nodes {$uuid}{vCPU} = $type_sam;
      $perf_of_nodes {$uuid}{memory_total} = $memory_total; 

	  #save architecture
      if (@win_arch_arr) {
        # print Dumper ("5384",@win_arch_arr);
        my $rc = $xormon->saveArchitectureAgent(\@win_arch_arr);
        # status code
        if ($rc eq "401") {
          Xormon::error("5388 Unauthorized");
          # return ();
        } elsif ($rc ne "201" ) {
          Xormon::error("Error 5391 \$rc $rc");
          print Dumper ("5391",@win_arch_arr);
          # return ();
        }
        else {
          # print "5396 seems to be ok \$rc $rc\n";
        }
      }

	  # send data to backend
      if (%perf) {
        # print Dumper ("5411",\%perf);
        my $rc = $xormon->saveJSON2(\%perf);
        # status code
        if ($rc eq "401") {
          Xormon::error("5415 Unauthorized");
          # return ();
        } elsif ($rc ne "201" ) {
            Xormon::error("Error 5418 \$rc $rc");
            print Dumper ("5418",\%perf);
            # return ();
        }
        else {
          # print "5423 seems to be ok \$rc $rc\n";
        }
      }
    }
    # ($entity_type eq "HostSystem" and ((index($lpar_uuid,"Local_Fixed_Disk") != -1) or (index($lpar_uuid,"Cluster_Storage_Volume") != -1)))
    elsif ($entity_type eq "HostSystem" and ((index($lpar_uuid,"Local_Fixed_Disk") != -1) or (index($lpar_uuid,"Cluster_Storage_") != -1))) {
      # skip, it was saved before
    }
	else {
      print "5507 unknown windows data line\n";
      print "5508 $managedname, $host, $wrkdir, $input, $type_sam, $act_time, $job_name_pointer, $IVM, $SDMC, $step, $DEBUG, $trans_tmp, $last_file, $no_time, $SSH, $hmc_user, $lpar_uuid, $entity_type, $frk, ,$$input,\n";
	}
  }
  else {
    # 4721 DC, , /home/xormon/nextgen/server-nest/microservices/linux/data/windows/domain_ad.xorux.com, SCALAR(0x55f58f98c810), 2, domain_ad.xorux.com, 1, 0, 0, , 1, ARRAY(0x55f58f6e4db8), , 0, , , pool, HostSystem, (F0), ,1704443149,1507896205,517427827,2243468,8589398016,5276090368,U,139804672,3173502976,1342177280,9909.7852922858,0.221126236413257,1.95,75519.9341080355,5.6365511242595,11356.8359375,5116.7099609375,16868911,7680,0,2,0,103,1321,4867601,
    # 4721 DC, , /home/xormon/nextgen/server-nest/microservices/linux/data/windows/domain_ad.xorux.com, SCALAR(0x55f58f98c810), m, Fri Jan  5 10:45:35 2024, 1, 0, 0, , 1, ARRAY(0x55f58f6e4db8), , 0, , , Local_Fixed_Disk_C:, HostSystem, (F0), ,1704443149,19366289408,42423283712,517646027,2243468,2285568,17622528,51,1303,212149,51,7953693,1303,
	if ($entity_type eq "HostSystem" and $lpar_uuid eq "pool") {
	  print "6194 $managedname is NOT standalone\n";
	  $$input =~ s/U//g;
	  my ($line_time,$cpu_perc,$cpu_time,$host_hz,$memory_total,$avail_m_bytes,$memory_available,$cache_bytes,$used_bytes,$disk_bytes_persec,$disk_read_bytes_persec,$disk_reads_persec,$disk_tranfers_persec,$disk_write_bytes_persec,$disk_writes_persec,$bytes_received_persec,$bytes_sent_persec,$bytes_total_persec,$pages_input_persec,$pages_output_persec,$vmCPU,$ProcessorQueueLength,$processes,$threads,$SystemCallsPersec) = split ",",$$input;

      # $util = sprintf( "%6.1f", $m_arr[1] / $m_arr[2] * $m_arr[3] / 100000 / 100 );
	  my $cpu_util = 0;
	  $cpu_util = $cpu_perc / $cpu_time * $type_sam /10 if (defined $cpu_time && $cpu_time != 0);
	  my $cpu_util_perc = 0;
	  $cpu_util_perc = $cpu_perc / $cpu_time * 10 if (defined $cpu_time && $cpu_time != 0); 
	  #if ($line_rest =~ /,1$/) {
      #  $line_rest =~ s/,1$/,$type_sam/;
	  #}
	  #print "5044 $line_time, $cpu_util, $line_rest\n";
	  my $mem_perc = 100 - $avail_m_bytes / $memory_total * 100;
      my %cpu = (
          "cpu_usage" => $cpu_util,
		  "cpu_usage_perc" => $cpu_util_perc,
          "host_hz" => $host_hz,
          "memory_total" => $memory_total,
		  "memory_percent" => $mem_perc,
		  "avail_m_bytes" => $avail_m_bytes,
		  "memory_available" => $memory_available,
		  "cache_bytes" => $cache_bytes,
		  "used_bytes"  => $used_bytes,
		  "disk_bytes_persec" => $disk_bytes_persec,
		  "disk_read_bytes_persec" => $disk_read_bytes_persec,
		  "disk_reads_persec" => $disk_reads_persec,
		  "disk_tranfers_persec" => $disk_tranfers_persec,
		  "disk_write_bytes_persec" => $disk_write_bytes_persec,
		  "disk_writes_persec" => $disk_writes_persec,
		  "bytes_received_persec" => $bytes_received_persec,
		  "bytes_sent_persec" => $bytes_sent_persec,
		  "bytes_total_persec" => $bytes_total_persec,
		  "pages_input_persec" => $pages_input_persec,
		  "pages_output_persec" => $pages_output_persec,
		  "vCPU" => $type_sam,
		  "ProcessorQueueLength" => $ProcessorQueueLength,
		  "processes" => $processes,
		  "threads" => $threads,
		  "SystemCallsPersec" => $SystemCallsPersec
      );
	  my $uuid = "$act_time"."_$managedname";
	  my %windows_data = (%cpu);
	  %perf = ();
	  $perf{'windows'}{'server'}{$uuid}{$line_time} = (\%windows_data);
	   print Dumper ("5012",\%perf);
      $perf_of_nodes {$uuid}{cpu_usage} = $cpu_util;
      $perf_of_nodes {$uuid}{used_bytes} = $used_bytes;
      $perf_of_nodes {$uuid}{cache_bytes} = $cache_bytes;
      $perf_of_nodes {$uuid}{avail_m_bytes} = $avail_m_bytes;
      $perf_of_nodes {$uuid}{vCPU} = $type_sam;
      $perf_of_nodes {$uuid}{memory_total} = $memory_total; 

	  #save architecture
	  # print Dumper ("5475",$win_arch_arr[0],$win_arch_arr[1]);

      if (@win_arch_arr) {
        # print Dumper ("5479",@win_arch_arr);
        my $rc = $xormon->saveArchitectureAgent(\@win_arch_arr);
        # status code
        if ($rc eq "401") {
          Xormon::error("5483 Unauthorized");
          # return ();
        } elsif ($rc ne "201" ) {
          Xormon::error("Error 5486 \$rc $rc");
          print Dumper ("5486",@win_arch_arr);
          # return ();
        }
        else {
          # print "5491 seems to be ok \$rc $rc\n";
        }
      }

	  # send data to backend
      if (%perf) {
        # print Dumper ("5509",\%perf);
        my $rc = $xormon->saveJSON2(\%perf);
        # status code
        if ($rc eq "401") {
          Xormon::error("5513 Unauthorized");
          # return ();
        } elsif ($rc ne "201" ) {
            Xormon::error("Error 5516 \$rc $rc");
            print Dumper ("5516",\%perf);
            # return ();
        }
        else {
          # print "5521 seems to be ok \$rc $rc\n";
        }
      }
	}
	elsif ($entity_type eq "VirtualMachine") {
      print "5110 Virt Machine perf line detected\n" if $DEBUG == 2;
      # 5111 hyperv_VMs, , /home/xormon/nextgen/server-nest/microservices/linux/data/windows/domain_ad.xorux.com, SCALAR(0x5636a12c0458), 2, domain_ad.xorux.com, 1, 0, 0, , 1, ARRAY(0x5636a10074e8), 55A689CF-BB80-43E4-8C16-7B6EAB059FB3.last, 0, , , 55A689CF-BB80-43E4-8C16-7B6EAB059FB3, VirtualMachine, (F0), 
	  # print "5111 $managedname, $host, $wrkdir, $input, $type_sam, $act_time, $job_name_pointer, $IVM, $SDMC, $step, $DEBUG, $trans_tmp, $last_file, $no_time, $SSH, $hmc_user, $lpar_uuid, $entity_type, $frk, ,$$input,\n";
	  $$input =~ s/U//g;
      # ,1704793552,9580028,618917705,2243479,512,0,68,U,512,0,0,0,0,89.0841212952536,5.99931743056789e-06,1501,0,1501,U,U,1,0,45,846,1113705,
	  my ($line_time,$cpu_perc,$cpu_time,$host_hz,$memory_total,$avail_m_bytes,$memory_available,$cache_bytes,$used_bytes,$disk_bytes_persec,$disk_read_bytes_persec,$disk_reads_persec,$disk_tranfers_persec,$disk_write_bytes_persec,$disk_writes_persec,$bytes_received_persec,$bytes_sent_persec,$bytes_total_persec,$pages_input_persec,$pages_output_persec,$vmCPU,$ProcessorQueueLength,$processes,$threads,$SystemCallsPersec) = split ",",$$input;

      # <!-- 2024-01-09 14:50:00 CET / 1704808200 --> <row><v>1.0458517167e+07</v><v>6.7240923133e+08</v><v>2.2434790000e+06</v><v>5.1200000000e+02</v><v>NaN</v><v>6.8000000000e+01</v><v>NaN</v><v>NaN</v><v>0.0000000000e+00</v><v>NaN</v><v>NaN</v><v>4.0960000000e+03</v><v>1.4350000000e+02</v><v>2.6486040975e+03</v><v>1.4451827243e+02</v><v>2.7931223699e+03</v><v>NaN</v><v>NaN</v><v>1.0000000000e+00</v></row>

	  # $cmd .= " CDEF:CPU_usage_Proc=$ids[0],$ids[1],/,$ids[2],*,100000,/,100,/,$ids[3],*";    # % to be in cores
	  my $cpu_util = 0;
	  if (isdigit($cpu_time) and $cpu_time > 0) {
	    $cpu_util = $cpu_perc / $cpu_time * $host_hz /100000 / 100 * $vmCPU;
	  }
	  my $cpu_usage_perc = 0; 
	  $cpu_usage_perc = $cpu_util / $vmCPU * 100 if ((defined $vmCPU) && ($vmCPU > 0));
	  $memory_total = $memory_total * 1024 * 1024; #Bytes
	  my $memory_used = 0;
	  my $memory_usage_perc = 0;
	  if ($memory_available < 100) {
        $memory_used = (100 - $memory_available) * $memory_total / 100;
		if ($memory_total > 0) {
		  $memory_usage_perc = $memory_used / $memory_total * 100;
		}
	  }
	  #print "5131 $line_time, $cpu_util\n";
      my %cpu = (
          "cpu_utilization_cores" => $cpu_util,
          "host_hz" => $host_hz,
          "memory_total" => $memory_total,
		  "memory_used" => $memory_used,
		  "disk_bytes_persec" => $disk_bytes_persec,
		  "disk_read_bytes_persec" => $disk_read_bytes_persec,
		  "disk_reads_persec" => $disk_reads_persec,
		  "disk_tranfers_persec" => $disk_tranfers_persec,
		  "disk_write_bytes_persec" => $disk_write_bytes_persec,
		  "disk_writes_persec" => $disk_writes_persec,
		  "bytes_received_persec" => $bytes_received_persec,
		  "bytes_sent_persec" => $bytes_sent_persec,
		  "bytes_total_persec" => $bytes_total_persec,
		  "vmCPU" => $vmCPU,
		  "cpu_usage_perc" => $cpu_usage_perc,
		  "memory_usage_perc" => $memory_usage_perc
        );

	    my $uuid = "vm_$lpar_uuid";
	    my %windows_data = (%cpu);
		$vm_perf{'windows'}{'vm'}{$uuid}{$line_time} = (\%windows_data);
#		print Dumper ("5148",\%perf);
	}
	# ($entity_type eq "HostSystem" and ((index($lpar_uuid,"Local_Fixed_Disk") != -1) or (index($lpar_uuid,"Cluster_Storage_Volume") != -1)))
	elsif ($entity_type eq "HostSystem" and ((index($lpar_uuid,"Local_Fixed_Disk") != -1) or (index($lpar_uuid,"Cluster_Storage_") != -1))) {
      # skip, it was saved before
	}
	else {
      print "5653 unknown windows data line\n";
      print "5654 $managedname, $host, $wrkdir, $input, $type_sam, $act_time, $job_name_pointer, $IVM, $SDMC, $step, $DEBUG, $trans_tmp, $last_file, $no_time, $SSH, $hmc_user, $lpar_uuid, $entity_type, $frk, ,$$input,\n";
	}
  }
}

################
### S2D PART ###
################

my $s2d_cluster_name = "";

my %schema = (
  config => {
    s2d_pool  => [qw/id name health/],
    s2d_disk  => [qw/serial name usage mediatype allocated health size op_status device_id footprint/],
    s2d_volume => [qw/id name size size_free health op_status filesystem drive_type/],
    s2d_cluster => [qw/id name domain/],
  },
  perf => {
    s2d_disk => {
      'IOPS.Read'        => 'read_io',
      'IOPS.Write'       => 'write_io',
      'Throughput.Read'  => 'read',
      'Throughput.Write' => 'write',
      'Latency.Read'     => 'resp_t_r',
      'Latency.Write'    => 'resp_t_w',
    },
    s2d_volume => {
      'IOPS.Read'        => 'read_io',
      'IOPS.Write'       => 'write_io',
      'Throughput.Read'  => 'read',
      'Throughput.Write' => 'write',
      'Latency.Read'     => 'resp_t_r',
      'Latency.Write'    => 'resp_t_w',
      'Size.Total'       => 'capacity_total',
      'Size.Used'        => 'capacity_used',
      'Size.Available'   => 'capacity_free',
    },
    s2d_cluster => {
      'IOPS.Read'        => 'read_io',
      'IOPS.Write'       => 'write_io',
      'Throughput.Read'  => 'read',
      'Throughput.Write' => 'write',
      'Latency.Read'     => 'resp_t_r',
      'Latency.Write'    => 'resp_t_w',
      'Size.Total'       => 'capacity_total',
      'Size.Used'        => 'capacity_used',
      'Size.Available'   => 'capacity_free',
    }, 
  },
);

sub s2d_process_json_files {
  my $active_s2d_folders = shift;
  print "s2d_process_json_files: active_s2d_folders: @$active_s2d_folders\n" if $DEBUG == 2;
  foreach my $hyp_uuid (@$active_s2d_folders) {
    my $perf_path = "$tmp_hypdir/$hyp_uuid";

    print "$perf_path\n" if $DEBUG == 2;

    ### deleting old agent csv files from lpar2rrd ###
    opendir my $csvdirFH, $perf_path
      or error("Cannot open $perf_path") && next;
    my @csv_files = grep( /^(pd_|vol_|clu_|config_).*\.csv$/, readdir($csvdirFH) );
    closedir($csvdirFH);
    for my $csv (@csv_files) {
      my $full = "$perf_path/$csv";
      unlink $full or error ("Could not delete $full: $!");
    }
    ### DELETING ###

    # read and sort perfiles
    opendir my $perfdirFH, $perf_path || error("Cannot open $perf_path") && next;
    my @files_s2d_unsorted = grep( /^s2d_.*\.json$/, readdir($perfdirFH) );
    closedir($perfdirFH);

    my @files_s2d = sort { lc $a cmp lc $b } @files_s2d_unsorted;
    foreach my $json_file (@files_s2d) {
      my $filename = "$perf_path/$json_file";
      print "s2d_process_json_files: processing file $filename\n" if $DEBUG == 2;

      # read json file
      open my $FH, '<', $filename or error("Cannot open file $filename") && next;
      my $first = <$FH>;
      $first =~ s/^[^{]*//;  # keep from { onward
      my $json_text = $first . do { local $/; <$FH> };
      close $FH;

      # decode json
      my $decoded_json = eval { decode_json($json_text) };
      # print Dumper $decoded_json;
      if ($@) {
        error("Failed to decode JSON from file $filename: $@");
        next;
      }

      if ($decoded_json && ref($decoded_json) eq 'HASH' && exists $decoded_json->{config} && ref($decoded_json->{config}) eq 'HASH') {
        if (exists $decoded_json->{config}{s2d_cluster}) {
          my ($clu_id) = keys %{ $decoded_json->{config}{s2d_cluster} };
          $s2d_cluster_name = $decoded_json->{config}{s2d_cluster}{$clu_id}{name};

          if (defined $s2d_cluster_name && $s2d_cluster_name ne "" ) {
            print "Found s2d cluster $s2d_cluster_name (id=$clu_id)\n";
          }
        }
        # process s2d data
        print "Processing S2D data for Hyp UUID: $hyp_uuid\n" if $DEBUG == 2;
        s2d_parse($decoded_json, $hyp_uuid, $filename);
      } else {
        error("Invalid S2D data format in file $filename");
      }

      my $file_last = "s2d_$hyp_uuid" . "_last";

      if ( !move "$filename", "$tmpdir/$file_last" ) {
        error("cannot move $filename to $tmpdir/$file_last");
      }
    }
  }
}

sub s2d_parse {
  my ($decoded_json, $hyp_uuid, $filename) = @_;

  undef %s2d_save_perf;  # reset the hash for each new file
  undef %s2d_conf;
  @s2d_arch = ();

  print "s2d_parse: Hyp UUID: $hyp_uuid, Filename: $filename\n";

  foreach my $section (qw/config perf/) {
    next unless exists $decoded_json->{$section};
    my $data = $decoded_json->{$section};
    next unless ref $data eq 'HASH';

    foreach my $subsystem (sort keys %$data) {
      my $entry = $data->{$subsystem};
      s2d_process_section($section, $subsystem, $entry);
    }
  }
  # print Dumper \%s2d_save_perf;
  # print Dumper \%s2d_conf;
  # print Dumper \@s2d_arch;

  #save architecture
  my $rc_s2d_arch = $xormon->saveArchitecture(\@s2d_arch);
  if ($rc_s2d_arch eq "401") {
    Xormon::error("s2d save arch: $rc_s2d_arch Unauthorized");
  } elsif ($rc_s2d_arch ne "201" ) {
    Xormon::error("s2d save arch: $rc_s2d_arch");
    print Dumper ("s2d save arch",\@s2d_arch);
  }
  else {
    print "s2d save arch: $rc_s2d_arch\n";
  }
  #save configuration
  my $rc_s2d_conf = $xormon->saveConfJSON(\%s2d_conf);
  if ($rc_s2d_conf eq "401") {
    Xormon::error("s2d save conf: $rc_s2d_conf Unauthorized");
  } elsif ($rc_s2d_conf ne "201" ) {
    Xormon::error("s2d save conf: $rc_s2d_conf");
    print Dumper ("s2d save conf",\%s2d_conf);
  }
  else {
    print "s2d save conf: $rc_s2d_conf\n";
  }
  # save perf hash
  my $rc = $xormon->saveJSON2(\%s2d_save_perf);
  if ($rc eq "401") {
    Xormon::error("s2d save perf: $rc Unauthorized");
  } elsif ($rc ne "201" ) {
    Xormon::error("s2d save perf: $rc");
    print Dumper ("s2d save perf",\%s2d_save_perf);
  }
  else {
    print "s2d save perf: $rc\n";
  }
}

sub s2d_process_section {
  my ($section, $sub, $data) = @_;

  my $fields = $schema{$section}{$sub};
  unless ($fields) {
    error("No conf schema for section [$section][$sub]");
    return;
  }

  if ($section eq 'config') {
    if ( $sub eq 's2d_disk' || $sub eq 's2d_volume' || $sub eq 's2d_cluster' ) {
      foreach my $id (keys %$data) {
        if (defined $data->{$id}{'name'} && $data->{$id}{'name'} ne "") {
          my $item_name = $data->{$id}{'name'};
          if (defined $s2d_cluster_name && $s2d_cluster_name ne "") {
            my %item_arch = (
              "item_id"   => "$id",
              "label"     => $item_name,
              "hw_type"   => "windows",
              "subsystem" => $sub,
              "parents"   => [ $s2d_cluster_name ],
            );
            push @s2d_arch, \%item_arch;
            foreach my $field (@$fields) {
              if (defined $data->{$id}{$field}) {
                my $val = $data->{$id}{$field};
                $s2d_conf{$id}{$field} = $val;   # save it to conf hash
              }
            }
          }
        }
      }
    }
  }
  elsif ($section eq 'perf') {
    my $section_metrics = $schema{perf}{$sub} // {};
    print "s2d perf section: $sub, keys: " . scalar(keys %$data) . "\n";
    foreach my $uuid (keys %$data) {
      my @timestamps = sort { $a <=> $b } keys %{$data->{$uuid}};
      next unless @timestamps;

      # skip last timestamp because sometimes incomplete data => nulls, graphs with gaps
      pop @timestamps;

      foreach my $ts (@timestamps) {
        my $metrics = $data->{$uuid}{$ts};
        foreach my $orig_field (keys %$metrics) {
          next unless exists $section_metrics->{$orig_field};
          my $mapped_field = $section_metrics->{$orig_field};
          my $val = $metrics->{$orig_field};
          next unless defined $val;
          $s2d_save_perf{windows}{$sub}{$uuid}{$ts}{$mapped_field} = $val;
        }
      }
    }
  }
}

sub uuid_big_endian_format {
  my $uuid       = uc shift;
  my $delimiter  = shift;
  my @uuid_parts = ();

  if ($delimiter) {
    if ( $uuid =~ /(.{8})$delimiter(.{4})$delimiter(.{4})$delimiter(.{4})$delimiter(.{12})/ ) {
      @uuid_parts = ( $1, $2, $3, $4, $5 );
    }
  }
  else {
    @uuid_parts = unpack( "a8 a4 a4 a4 a12", $uuid );
  }

  for ( my $i = 0; $i < 3; $i++ ) {
    $uuid_parts[$i] = join( '', reverse( split /(..)/, $uuid_parts[$i] ) );
  }
  return join( '-', @uuid_parts );
}

sub prepare_vm_topo_and_capacity {

 binmode(STDOUT, ":utf8");

# Name of your input data text file
#my $input_file = "hyperv_data.txt";
my $input_file = $first_sorted_file;

my $current_class = "";
my @headers = ();

my @volumes = ();
my @partitions = ();
my @disks = ();
my @vm_disks = ();
my %vm_map = ();
my %all_vm_names = ();

# 1. Read and parse the input file line by line
open(my $fh, '<:encoding(utf-8)', $input_file) or die "Cannot open file $input_file: $!";
while (my $line = <$fh>) {
    chomp($line);
    $line =~ s/\r//g; # Remove Windows carriage returns
    next if $line =~ /^\s*$/; # Skip empty lines

    # Detect a new CIM class section (e.g., CLASS: Win32_Volume)
    if ($line =~ /^CLASS:\s*(\w+)/) {
        $current_class = $1;
        @headers = (); # Reset headers for the new class section
        next;
    }

    # Simple and robust splitting by commas
    # Keeps empty fields even at the end of the line (thanks to the -1 parameter)
    my @fields = split(/,/, $line, -1);
    
    # Clean up each field from quotes and leading/trailing whitespace
    foreach my $val (@fields) {
        $val =~ s/^"|"$//g;     # Remove wrapping quotes
        $val =~ s/^\s+|\s+$//g; # Trim whitespace
        $val =~ s/\\\\/\\/g;    # Fix escaped Windows backslashes (convert \\ to \)
    }

    # If headers for the current class are not populated yet, this line contains the column headers
    if (!@headers) {
        @headers = map { lc($_) } @fields; # Store headers in lowercase for consistency
        next;
    }

    # Map the parsed fields into a hash based on column headers
    my %row_data;
    for (my $i = 0; $i < scalar(@headers); $i++) {
        my $h = $headers[$i];
        $row_data{$h} = $fields[$i] // "";
    }

    # Store row data into the appropriate data structure based on the current class
    if ($current_class eq 'Win32_Volume') {
        push @volumes, \%row_data;
    }
    elsif ($current_class eq 'MSFT_Partition') {
        my $paths_str = $row_data{accesspaths} // "";
        my @paths = split(/\s+/, $paths_str);
        $row_data{AccessPathsList} = \@paths;
        push @partitions, \%row_data;
    }
    elsif ($current_class eq 'MSFT_Disk') {
        push @disks, \%row_data;
    }
    elsif ($current_class eq 'Msvm_StorageAllocationSettingData') {
        my $sub_type = $row_data{resourcesubtype} // "";
        if ($sub_type =~ /Virtual Hard Disk|Physical Disk Drive/) {
            push @vm_disks, \%row_data;
        }
    }
    elsif ($current_class eq 'Msvm_ComputerSystem') {
        my $caption = $row_data{caption} // "";
        if ($caption eq "Virtual Machine" && $row_data{name} && $row_data{elementname}) {
            $vm_map{$row_data{name}} = $row_data{elementname};
        }
    }
}
close($fh);

# print Dumper (@volumes, @partitions, @disks, @vm_disks, %vm_map);

# 2. Generate a clean and readable text output table
print   "-------------------------------------------------------------------------------------------------------------------------------------------------------\n";
printf  "%-15s | %-9s | %-32s | %-12s | %-10s | %-10s | %-32s | %-50s\n", 
        "VM Name", "Disk Type", "Volume Path", "Volume Label", "Total [GB]", "Free [GB]", "Physical Disk UniqueId", "VM_GUID";
print   "-------------------------------------------------------------------------------------------------------------------------------------------------------\n";

my $guid = "";

foreach my $vm_disk (@vm_disks) {
    # Extract the VM Name using the GUID from the InstanceId
    my $vm_name = "Unknown VM";
    my $instance_id = $vm_disk->{instanceid} // "";
    
    if ($instance_id =~ /Microsoft:([^\\\s]+)/) {
        $guid = $1;
        $guid =~ s/\\.*$//; # Remove definition paths if present in the ID
        $vm_name = $vm_map{$guid} // "Unknown VM";
    }
    if (exists $all_vm_names{$vm_name} ) {
      next; # probably from cluster control node
    }
    else {
      $all_vm_names{$vm_name} = 1;
    }

    my $host_resource = $vm_disk->{hostresource} // "";
    next if !$host_resource;

    my $sub_type      = $vm_disk->{resourcesubtype} // "";
    my $typ_disku     = ($sub_type =~ /Virtual Hard Disk/) ? "VHDX" : "Pass-Through";
    my $volume_cesta  = "N/A";
    my $volume_label  = "N/A";
    my $volume_total  = "N/A";
    my $volume_free   = "N/A";
    my $disk_unique_id = "N/A";

    # SCENARIO A: Classic VHD / VHDX file
    if ($typ_disku eq "VHDX") {
        my @matched_volumes;
        foreach my $vol (@volumes) {
            next if !$vol->{name};
            
            # Case-insensitive comparison without trailing backslashes to ensure a 100% match
            my $norm_host_res = lc($host_resource);
            my $norm_vol_name = lc($vol->{name});
            $norm_vol_name =~ s/\\+$//; 
            
            if (index($norm_host_res, $norm_vol_name) == 0) {
                push @matched_volumes, $vol;
            }
        }

        # Sort the matched volumes by name length descending (prioritizes Volume2 over C:\)
        @matched_volumes = sort { length($b->{name}) <=> length($a->{name}) } @matched_volumes;
        
        # FIX: Correctly access the first element of the array using scalar syntax
        my $matching_volume = $matched_volumes[0]; 

        if ($matching_volume) {
            $volume_cesta = $matching_volume->{name}  // "N/A";
            $volume_label = $matching_volume->{label} // "N/A";
            if ($volume_label eq "") { $volume_label = "-"; }

            # Capacity calculations (convert bytes to gigabytes)
            if (($matching_volume->{capacity} // "") =~ /^\d+$/) {
                $volume_total = sprintf("%.1f", $matching_volume->{capacity} / 1024 / 1024 / 1024);
            }
            if (($matching_volume->{freespace} // "") =~ /^\d+$/) {
                $volume_free  = sprintf("%.1f", $matching_volume->{freespace} / 1024 / 1024 / 1024);
            }

            # Step 2 & 3: Find the disk number via MSFT_Partition and map it to UniqueId from MSFT_Disk
            my $drive_letter = "";
            if (($matching_volume->{driveletter} // '') =~ /^([A-Z]):?$/) {
                $drive_letter = $1;
            }

            my $matching_partition;
            foreach my $part (@partitions) {
                if ($drive_letter && ($part->{driveletter} // '') eq $drive_letter) {
                    $matching_partition = $part;
                    last;
                }
                # For CSV (Cluster Shared Volumes), look up inside the AccessPathsList array
                if ($part->{AccessPathsList}) {
                    foreach my $p (@{$part->{AccessPathsList}}) {
                        my $norm_p = lc($p); $norm_p =~ s/\\+$//;
                        my $norm_vc = lc($volume_cesta); $norm_vc =~ s/\\+$//;
                        if ($norm_p eq $norm_vc && $norm_p ne "") {
                            $matching_partition = $part;
                            last;
                        }
                    }
                }
            }

            if ($matching_partition && defined $matching_partition->{disknumber}) {
                foreach my $disk (@disks) {
                    if (defined $disk->{number} && $disk->{number} == $matching_partition->{disknumber}) {
                        $disk_unique_id = $disk->{uniqueid} // "N/A";
                        last;
                    }
                }
            }
        }
    }
    # SCENARIO B: Pass-Through physical disk drive
    elsif ($typ_disku eq "Pass-Through") {
        if ($host_resource =~ /PhysicalDrive(\d+)/) {
            my $disk_number = $1;
            $volume_cesta = "Direct Access (No Volume)";
            foreach my $disk (@disks) {
                if (defined $disk->{number} && $disk->{number} == $disk_number) {
                    $disk_unique_id = $disk->{uniqueid} // "N/A";
                    last;
                }
            }
        }
    }

    # Print out the formatted line item for the current disk
    printf  "%-15s | %-9s | %-32s | %-12s | %-11s | %-10s | %-32s | %-50s\n", 
            $vm_name, $typ_disku, $volume_cesta, $volume_label, $volume_total, $volume_free, $disk_unique_id, $guid;

    $vm_topo_and_capacity{$guid}{disk_unique_id} = $disk_unique_id;
    $vm_topo_and_capacity{$guid}{volume_total} = $volume_total * 1024 * 1024 * 1024;
    $vm_topo_and_capacity{$guid}{volume_free} = $volume_free * 1024 * 1024 * 1024;
    $vm_topo_and_capacity{$guid}{volume_used} = $vm_topo_and_capacity{$guid}{volume_total} - $vm_topo_and_capacity{$guid}{volume_free};
    $vm_topo_and_capacity{$guid}{volume_percent} = ($vm_topo_and_capacity{$guid}{volume_total} - $vm_topo_and_capacity{$guid}{volume_free}) / $vm_topo_and_capacity{$guid}{volume_total} * 100;

}
print "-------------------------------------------------------------------------------------------------------------------------------------------------------\n";

return;

} ## end sub prepare_vm_topo_and_capacity

1;
