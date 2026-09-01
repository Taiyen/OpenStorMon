##!/usr/bin/perl
#
# svcconfig.pl
#
# $Revision: 2.5.1-1 $  2026-06-05
my ($revision) = ( '$Revision: 2.5.1-1 $' =~ /([\d\.-]+)/ );

# Changes:
# 1.3.1 Add FlashSystem 840/900 support
# 1.3.6 Correct FC / Global Mirror with Change Volume
# 1.4.x Reduce ssh/scp login sessions
# 1.5.x Add physical capacity informations
# 2.1.x Implement Net::OpenSSH
# 2.2.x Implement tier_scm
# 2.3.x Implement Capacity Monitoring
# 2.3.11 XorMon
# 2.3.12 Change vdisk capacity data download
# 2.4.1 Add support for firmware version 8.7
# 2.4.4 Add support for Volume Groups (firmware 8.4 - CLI: mkvolumegroup, chvdisk)
# 2.4.5 Add support for Policy Based Snapshot and Replication
# 2.4.6 Implemented suppression of FlashCopy snapshot target volumes (SVC_NO_FCSNAPSHOT=1)
# 2.5.x STOR2RRD is not supported, Nextgen only
# 2.5.0 Capacity info redefinition
# 2.5.1 Add Auditlog


use Data::Dumper;
use Date::Parse;

my $storage;           # SVC/Storwize V7000 alias
my $svc;               # SVC/Storwize V7000 cluster host name (IP address)
my $xormonNG = ( $ENV{XormonNG} ) ? $ENV{XormonNG} : 0;
my $logger;

if ( defined $ENV{STORAGE_NAME} ) {
  $storage = $ENV{STORAGE_NAME};
}
else {
  $storage = "Unknown";
  &message("SVC/Storwize V7000 storage name alias is required.");
  exit(1);
}
if ( defined $ENV{SVC_IP} ) {
  $svc = $ENV{SVC_IP};
}
else {
  &message("SVC/Storwize V7000 host name or IP address is required.");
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
    #$logger->info("############################ svcconfig.pl: logger info test");
    #$logger->error("############################ svcconfig.pl: logger error test");
    #$logger->info(Dumper $logger); # example for Data::Dumper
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
use Storable qw(retrieve nstore);
use SVC 2.5;

my %code_level;

# Storage Hardware Types
my %storage_info = ( "is_svc" => 0, "is_storwize" => 0, "is_fs840" => 0, "is_fs9100" => 0, "is_v9000" => 0, "is_inspur" => 0 );

# SVC Hardware Types
my %svc_g1 = ( "CG8" => 1, "CF8" => 1, "8A4" => 1, "8G4" => 1, "8F4" => 1, "8F2" => 1, "4F2" => 1 );
my %svc_g2 = ( "DH8" => 1, "SV1" => 1, "SV2" => 1, "SV3" => 1 );

# Time Zone
my %tzoffset = (
  "A"     => "-0100", "ACDT"    => "+1030", "ACST"    => "+0930", "ACT"    => "-0500", "ACWDT"   => "+0945", "ACWST"   => "+0845", "ADDT"   => "-0200", "ADT"     => "-0300", "AEDT"   => "+1100",
  "AEST"  => "+1000", "AFT"     => "+0430", "AHDT"    => "-0900", "AHST"   => "-1000", "AKDT"    => "-0800", "AKST"    => "-0900", "AKTST"  => "+0600", "AKTT"    => "+0500", "ALMST"  => "+0700",
  "ALMT"  => "+0600", "AMST"    => "-0300", "AMT"     => "-0400", "ANAST"  => "+1200", "ANAT"    => "+1200", "ANT"     => "-0430", "APT"    => "-0300", "AQTST"   => "+0500", "AQTT"   => "+0500",
  "ARST"  => "-0200", "ART"     => "-0300", "ASHST"   => "+0500", "ASHT"   => "+0400", "AST"     => "-0400", "AT-0200" => "",      "AWDT"   => "+0900", "AWST"    => "+0800", "AWT"    => "-0300",
  "AZOMT" => "+0000", "AZOST"   => "+0000", "AZOT"    => "-0100", "AZST"   => "+0500", "AZT"     => "+0400", "B"       => "-0200", "BAKST"  => "+0400", "BAKT"    => "+0400", "BDST"   => "+0700",
  "BDT"   => "+0600", "BEAT"    => "+0230", "BEAUT"   => "+0245", "BNT"    => "+0800", "BORT"    => "+0800", "BORTST"  => "+0820", "BOT"    => "-0400", "BRST"    => "-0200", "BRT"    => "-0300",
  "BST"   => "+0100", "BT+0300" => "",      "BTT"     => "+0600", "BURT"   => "+0630", "C"       => "-0300", "CADT"    => "+1030", "CANT"   => "-0100", "CAPT"    => "-0900", "CAST"   => "+1100", "CAT"   => "+0200",
  "CAWT"  => "-0900", "CCT"     => "+0630", "CDDT"    => "-0400", "CDT"    => "-0500", "CEMT"    => "+0300", "CEST"    => "+0200", "CET"    => "+0100", "CGST"    => "-0100", "CGT"    => "-0200", "CHADT" => "+1345",
  "CHAST" => "+1245", "CHDT"    => "-0530", "CHOST"   => "+1000", "CHOT"   => "+0800", "CHST"    => "+1000", "CHUT"    => "+1000", "CKHST"  => "-0930", "CKT"     => "-1000", "CLDT"   => "-0300", "CLST"  => "-0300",
  "CLT"   => "-0300", "CMT"     => "+0155", "COST"    => "-0400", "COT"    => "-0500", "CPT"     => "-0500", "CST"     => "-0600", "CUT"    => "+0220", "CVST"    => "-0100", "CVT"    => "-0100", "CWT"   => "-0500",
  "CXT"   => "+0700", "D"       => "-0400", "DACT"    => "+0600", "DAVT"   => "+0700", "DDUT"    => "+1000", "DUSST"   => "+0600", "DUST"   => "+0600", "E"       => "-0500", "EADT"   => "+1100", "EASST" => "-0500",
  "EAST"  => "-0500", "EAT"     => "+0300", "ECT"     => "-0500", "EDDT"   => "-0300", "EDT"     => "-0400", "EEST"    => "+0300", "EET"    => "+0200", "EETDST"  => "+0300", "EETEDT" => "+0300",
  "EGST"  => "+0000", "EGT"     => "-0100", "EHDT"    => "-0430", "EPT"    => "-0400", "EST"     => "-0500", "EWT"     => "-0400", "F"      => "-0600", "FET"     => "+0300", "FJST"   => "+1300", "FJT" => "+1200",
  "FKST"  => "-0300", "FKT"     => "-0400", "FNST"    => "-0100", "FNT"    => "-0200", "FORT"    => "+0500", "FRUST"   => "+0600", "FRUT"   => "+0600", "FST"     => "+0200", "FWT"    => "+0100", "G"   => "-0700",
  "GALT"  => "-0600", "GAMT"    => "-0900", "GB+0100" => "",      "GBGT"   => "-0345", "GEST"    => "+0400", "GET"     => "+0400", "GFT"    => "-0300", "GHST"    => "+0020", "GILT"   => "+1200", "GMT" => "+0000",
  "GMT+1" => "+0100", "GMT+10"  => "+1000", "GMT+11"  => "+1100", "GMT+12" => "+1200", "GMT+2"   => "+0200", "GMT+3"   => "+0300", "GMT+4"  => "+0400", "GMT+5"   => "+0500", "GMT+6"  => "+0600",
  "GMT+7" => "+0700", "GMT+8"   => "+0800", "GMT+9"   => "+0900", "GMT-1"  => "-0100", "GMT-10"  => "-1000", "GMT-11"  => "-1100", "GMT-12" => "-1200", "GMT-13"  => "-1300", "GMT-14" => "-1400",
  "GMT-2" => "-0200", "GMT-3"   => "-0300", "GMT-4"   => "-0400", "GMT-5"  => "-0500", "GMT-6"   => "-0600", "GMT-7"   => "-0700", "GMT-8"  => "-0800", "GMT-9"   => "-0900", "GST"    => "-0200",
  "GYT"   => "-0400", "H"       => "-0800", "HADT"    => "-0900", "HAST"   => "-1000", "HDT"     => "-0930", "HKST"    => "+0900", "HKT"    => "+0800", "HOVST"   => "+0800", "HOVT"   => "+0700", "HST"   => "-1000",
  "I"     => "-0900", "ICT"     => "+0700", "IDDT"    => "+0400", "IDLE"   => "+1200", "IDLW"    => "-1200", "IDT"     => "+0300", "IHST"   => "+0600", "IOT"     => "+0600", "IRDT"   => "+0430", "IRKST" => "+0900",
  "IRKT"  => "+0800", "IRST"    => "+0330", "ISST"    => "+0000", "IST"    => "+0200", "IT+0330" => "",      "JAVT"    => "+0720", "JCST"   => "+0900", "JDT"     => "+1000", "JST"    => "+0900", "JWST"  => "+0800",
  "K"     => "-1000", "KART"    => "+0500", "KDT"     => "+1000", "KGST"   => "+0600", "KGT"     => "+0600", "KIZST"   => "+0600", "KIZT"   => "+0500", "KOST"    => "+1100", "KRAST"  => "+0800", "KRAT"  => "+0700",
  "KST"   => "+0900", "KUYST"   => "+0500", "KUYT"    => "+0300", "KWAT"   => "-1200", "L"       => "-1100", "LHDT"    => "+1100", "LHST"   => "+1030", "LINT"    => "+1400", "LKT"    => "+0600", "M"     => "-1200",
  "MADMT" => "+0100", "MADST"   => "+0000", "MADT"    => "-0100", "MAGST"  => "+1200", "MAGT"    => "+1000", "MALST"   => "+0720", "MALT"   => "+0730", "MART"    => "-0930", "MAWT"   => "+0500", "MDDT"  => "-0500",
  "MDT"   => "-0600", "MEST"    => "+0200", "MESZ"    => "+0200", "MET"    => "+0100", "METDST"  => "+0200", "MEWT"    => "+0100", "MEZ"    => "+0100", "MHT"     => "+1200", "MIST"   => "+1100", "MMT"   => "+0630",
  "MOST"  => "+0900", "MOT"     => "+0800", "MPT"     => "+1000", "MSD"    => "+0400", "MSK"     => "+0300", "MSM"     => "+0500", "MST"    => "-0700", "MUST"    => "+0500", "MUT"    => "+0400", "MVT"   => "+0500",
  "MWT"   => "-0600", "MYT"     => "+0800", "N"       => "+0100", "NCST"   => "+1200", "NCT"     => "+1100", "NDDT"    => "-0130", "NDT"    => "-0230", "NEGT"    => "-0330", "NEST"   => "+0120", "NET"   => "+0020",
  "NFT"   => "+1130", "NMT"     => "+1112", "NOVST"   => "+0700", "NOVT"   => "+0600", "NPT"     => "+0545", "NRT"     => "+1200", "NST"    => "-0330", "NT-1100" => "",      "NUT"    => "-1100", "NWT"   => "-1000",
  "NZDT"  => "+1300", "NZMT"    => "+1130", "NZST"    => "+1200", "NZT"    => "+1200", "O"       => "+0200", "OMSST"   => "+0700", "OMST"   => "+0600", "ORAST"   => "+0500", "ORAT"   => "+0500", "P"     => "+0300",
  "PDDT"  => "-0600", "PDT"     => "-0700", "PEST"    => "-0400", "PET"    => "-0500", "PETST"   => "+1200", "PETT"    => "+1200", "PGT"    => "+1000", "PHOT"    => "+1300", "PHST"   => "+0900", "PHT"   => "+0800",
  "PKST"  => "+0600", "PKT"     => "+0500", "PMDT"    => "-0200", "PMST"   => "-0300", "PMT"     => "+1000", "PNT"     => "-0830", "PONT"   => "+1100", "PPMT"    => "-0449", "PPT"    => "-0700", "PST"   => "-0800",
  "PWT"   => "+0900", "PYST"    => "-0300", "PYT"     => "-0400", "Q"      => "+0400", "QMT"     => "-0514", "QYZST"   => "+0700", "QYZT"   => "+0600", "R"       => "+0500", "RET"    => "+0400", "ROK"   => "+0900",
  "ROTT"  => "-0300", "S"       => "+0600", "SAKST"   => "+1100", "SAKT"   => "+1000", "SAMST"   => "+0400", "SAMT"    => "+0400", "SAST"   => "+0200", "SAT"     => "-0400", "SBT"    => "+1100", "SCT"   => "+0400",
  "SDMT"  => "-0440", "SDT"     => "-1000", "SGT"     => "+0800", "SHEST"  => "+0600", "SHET"    => "+0500", "SMT"     => "+0216", "SRET"   => "+1100", "SRT"     => "-0300", "SST"    => "-1100", "STAT"  => "+0400",
  "SVEST" => "+0500", "SVET"    => "+0400", "SWAT"    => "+0130", "SWT"    => "+0100", "SYOT"    => "+0300", "T"       => "+0700", "TAHT"   => "-1000", "TASST"   => "+0600", "TAST"   => "+0600", "TBIST" => "+0400",
  "TBIT"  => "+0400", "TFT"     => "+0500", "TJT"     => "+0500", "TKT"    => "+1300", "TLT"     => "+0900", "TMT"     => "+0500", "TOST"   => "+1400", "TOT"     => "+1300", "TRST"   => "+0400", "TRT"   => "+0300",
  "TSAT"  => "+0300", "TVT"     => "+1200", "U"       => "+0800", "ULAST"  => "+0900", "ULAT"    => "+0800", "URAST"   => "+0500", "URAT"   => "+0400", "UT+0000" => "",      "UTC"    => "+0000", "UYHST" => "-0230",
  "UYST"  => "-0200", "UYT"     => "-0300", "UZST"    => "+0600", "UZT"    => "+0500", "V"       => "+0900", "VET"     => "-0430", "VLAST"  => "+1100", "VLAT"    => "+1000", "VOLST"  => "+0400", "VOLT"  => "+0400",
  "VOST"  => "+0600", "VUST"    => "+1200", "VUT"     => "+1100", "W"      => "+1000", "WAKT"    => "+1200", "WARST"   => "-0300", "WART"   => "-0400", "WAST"    => "+0200", "WAT"    => "+0100", "WEMT"  => "+0200",
  "WEST"  => "+0100", "WET"     => "+0000", "WFT"     => "+1200", "WGST"   => "-0200", "WGT"     => "-0300", "WIB"     => "+0700", "WIT"    => "+0900", "WITA"    => "+0800", "WMT"    => "+0124", "WSDT"  => "+1400",
  "WSST"  => "+1300", "X"       => "+1100", "XJT"     => "+0600", "Y"      => "+1200", "YAKST"   => "+1000", "YAKT"    => "+0900", "YDDT"   => "-0700", "YDT"     => "-0800", "YEKST"  => "+0600", "YEKT"  => "+0500",
  "YERST" => "+0400", "YERT"    => "+0400", "YPT"     => "-0800", "YST"    => "-0900", "YWT"     => "-0800", "Z"       => "+0000", "ZP4"    => "+0400", "ZP5"     => "+0500", "ZP6"    => "+0600",
);

# Oprions and their default values
my $user = "admin";    # SVC/Storwize V7000 user name
my $key  = "";         # SSH key filename
my $dir  = "..";       # Data directory

my $debug            = 0;        # Debug mode 0:off, 1:on
my $debug_full       = 0;        # Debug Full mode 0:off, 1:on
my $debug_cliout     = 0;        # Create files with cli output 0:off, 1:on
my $fullcfgint       = 86400;    # Full Config Interval (sec) (24 hour = 86400)
my $voldet_interval  = 0;        # Volume Configuration Detail Update Interval (12 hour = 43200, 0 = disable)
my $volcopy_interval = 3600;     # Volume Copy Config Update Interval (1 hour = 3600, 0 = disable)
my $detcfg_interval  = 43200;    # Detail Config Update Interval (12 hour = 43200, 0 = disable)
my $ssh_timeout      = 900;      # SSH Command timeout - 15 min
my $net_openssh      = 1;        # Use Net::OpenSSH Perl Modul
my $interval         = 5;        # interval time for data collection
my $nofcsnapshot     = 1;        # Suppress FC target snapshot volumes on output

my $password        = "";
my $password_enable = "";

if ( defined $ENV{SVC_USER} )            { $user            = $ENV{SVC_USER} }
if ( defined $ENV{SVC_KEY} )             { $key             = $ENV{SVC_KEY} }
if ( defined $ENV{SVC_DIR} )             { $dir             = $ENV{SVC_DIR} }
if ( defined $ENV{DEBUG} )               { $debug           = $ENV{DEBUG} }
if ( defined $ENV{SVC_PASSWORD_ENABLE} ) { $password_enable = $ENV{SVC_PASSWORD_ENABLE} }
if ( defined $ENV{SVC_PASSWORD} )        { $password        = $ENV{SVC_PASSWORD} }
if ( defined $ENV{SVC_INTERVAL} )        { $interval        = $ENV{SVC_INTERVAL} }

if ( defined $ENV{SVC_DEBUG_FULL} ) {
  if    ( $ENV{SVC_DEBUG_FULL} =~ /^\s*(\d{1})\s*$/ ) { $debug      = $1; $debug_full = $1; }
  elsif ( $ENV{SVC_DEBUG_FULL} eq $storage )          { $debug      = 1; $debug_full = 1; }
  else                                                { $debug_full = 0; }
}
if ( defined $ENV{SVC_DEBUG_CLIOUT} ) {
  if    ( $ENV{SVC_DEBUG_CLIOUT} =~ /^\s*(\d{1})\s*$/ ) { $debug_cliout = $1; }
  elsif ( $ENV{SVC_DEBUG_CLIOUT} eq $storage )          { $debug_cliout = 1; }
  else                                                  { $debug_cliout = 0; }
}
if ( defined $ENV{NET_OPENSSH} )       { $net_openssh       = $ENV{NET_OPENSSH} }
if ( defined $ENV{SVC_VOLDETAIL_INT} ) { $voldet_interval   = $ENV{SVC_VOLDETAIL_INT} }
if ( defined $ENV{SVC_VOLCOPY_INT} )   { $volcopy_interval  = $ENV{SVC_VOLCOPY_INT} }
if ( defined $ENV{SVC_CFGDETAIL_INT} ) { $detcfg_interval   = $ENV{SVC_CFGDETAIL_INT} }
if ( defined $ENV{SVC_CFGCLEAR_INT} )  { $fullcfgint        = $ENV{SVC_CFGCLEAR_INT} }
if ( defined $ENV{SVC_NO_FCSNAPSHOT} ) {
    if ( $ENV{SVC_NO_FCSNAPSHOT} =~ /^\s*(\d{1})\s*$/ ) { $nofcsnapshot = $1; }
    elsif ( $ENV{SVC_NO_FCSNAPSHOT} eq $storage ) { $nofcsnapshot = 1; }
    else { $nofcsnapshot = 1; }
}

if ( defined $password && $password ne "" ) {
  unless ($xormonNG) {
    $password = Xorux_lib::unobscure_password($password);
  }
}
my $sshPort = ( exists $ENV{SVC_PORT} ) ? $ENV{SVC_PORT} : 22;

# Main process

# Display parameters
if ($debug_full) {
  print( "
svcconfig.pl starts with the following parameters ...
\tRevision:                             $revision
\tSVC/Storwize V7000 cluster name:      $storage
\tSVC cluster host name:                $svc
\tSVC admin user name:                  $user
\tSVC admin user SSH key filename:      $key
\tInterval:                             $interval
\tBase Directory for output files:      $dir
\tDebug:                                $debug
\n" );
}
else {
  &message( "Start: Revision: " . $revision . " Storage: " . $storage . " Interval: " . $interval );
}
#
if ($net_openssh) {

  # use require here to do not affect all storage whe it does not exist and "use" is on the top
  require Xorux::Net::OpenSSH;
  if ( $Xorux::Net::OpenSSH::VERSION < 0.78 ) {
    &error( "Current version of Xorux::Net::OpenSSH is " . $Xorux::Net::OpenSSH::VERSION . ". Use version 0.78 and higher." );
  }
  Xorux::Net::OpenSSH->import();
}
#
my $fullcfgflg = 0;
my $cfgdata;
my %cfg;
my $cfg_ref = \%cfg;
my %run_stats;
my $net_ssh;
my $cmd_ssh;
my $cmd_scp;
my $cmd_ls   = "/bin/ls";
my $cmd_mv   = "/bin/mv";
my $cmd_rm   = "/bin/rm";
my $cmd_grep = "/bin/grep";

$cmd_ssh = ( exists $ENV{SSH} ) ? $ENV{SSH} : "ssh";

my $html_chars = qr/[\x09\x0A\x0D\x20-\x{D7FF}\x{E000}-\x{FFFD}\x{10000}-\x{10FFFF}]/;
my @html_exclude_string;
if ( defined $ENV{SVC_HTML_EXCLUDE_STRING} ) {
  @html_exclude_string = split( / /, $ENV{SVC_HTML_EXCLUDE_STRING} );
}
else {
  @html_exclude_string = qw(&up; &dquot;);
}

# Date and Time
my $local_time  = localtime(time);
my $local_epoch = str2time($local_time);
my ( $sec, $min, $hour, $mday, $mon, $year, $wday, $yday, $isdst ) = localtime(time);
$year += 1900;
$mon++;
my $date = sprintf( "%4d%2.2d%2.2d",   $year, $mon, $mday );
my $time = sprintf( "%2.2d%2.2d%2.2d", $hour, $min, $sec );

# Initialize Process run statistics
$run_stats{insert_datacli_base_script_end_time} = 0;
$run_stats{insert_datacli_base_script_start_time} = 0;
$run_stats{insert_datacli_detcfg_script_end_time} = 0;
$run_stats{insert_datacli_detcfg_script_start_time} = 0;
$run_stats{insert_datacli_voldet_script_end_time} = 0;
$run_stats{insert_datacli_voldet_script_start_time} = 0;
$run_stats{insert_datacli_volcopy_script_end_time} = 0;
$run_stats{insert_datacli_volcopy_script_start_time} = 0;
$run_stats{num_mdisk} = 0;
$run_stats{num_volumes} = 0;
$run_stats{num_host} = 0;
$run_stats{num_node} = 0;
$run_stats{num_sevolumes} = 0;

$run_stats{main_start_time} = time();

# Get Latest Config Data
my $tmp_conf_file = &GetConfigFilename();

if ( defined $tmp_conf_file ) {
  &message( "Retrive data from file: " . $dir . "/" . $tmp_conf_file );
  &RetriveData;
}
else {
  $fullcfgflg = 1;
  &message("Config File is not present.");
  $tmp_conf_file = $dir . "/" . $storage . "_svcconf_" . $date . "_" . $time . ".data";
}

# Open remote session to the storage (Net::OpenSSH) or setup SSH/SCP commands
if ($net_openssh) {
  &message( "Open SSH session - host: " . $svc . ", user: " . $user . " key: " . $key . " port: " . $sshPort );
  $net_ssh = SVC::openssh_new( $svc, $sshPort, $user, $key, $ssh_timeout, $password, $password_enable );
  if ( not defined $net_ssh ) {
    $cmd_ssh = SVC::cmdssh_setup( $svc, $sshPort, $user, $key, $cmd_ssh );
    $cmd_ssh =~ s/-q //g;
    $cmd_ssh =~ s/-o ConnectTimeout=\w+ //g;
    $cmd_ssh =~ s/-o PreferredAuthentications=publickey //g;
    $cmd_ssh =~ s/-o SendEnv=no //g;
    $cmd_ssh =~ s/-o StrictHostKeyChecking=no //g;
    error( "ERROR: Unable to connect to " . $svc . "\n", 1 );
    error( "       " . $cmd_ssh . " \"lssystem\"\n",     1 );
    exit 2;
  }
}
else {
  &message( "Setup SSH command - host: " . $svc . ", user: " . $user . " key: " . $key );
  $cmd_ssh = SVC::cmdssh_setup( $svc, $sshPort, $user, $key, $cmd_ssh );
  $cmd_scp = SVC::cmdscp_setup( $svc, $sshPort, $user, $key, $cmd_scp );
}

# Get SVC/Storwize Code Level
my $sys_info = &GetSystemInfo;

if ( !defined $sys_info || !defined $code_level{'version'} ) {
  if ($net_openssh) {
    $cmd_ssh = SVC::cmdssh_setup( $svc, $sshPort, $user, $key, $cmd_ssh );
  }
  $cmd_ssh =~ s/-q //g;
  $cmd_ssh =~ s/-o ConnectTimeout=\w+ //g;
  $cmd_ssh =~ s/-o PreferredAuthentications=publickey //g;
  $cmd_ssh =~ s/-o SendEnv=no //g;
  $cmd_ssh =~ s/-o StrictHostKeyChecking=no //g;
  error( "ERROR: storage access is not working without providing password, this must work and role must be Administrator: \n", 1 );
  error( "       " . $cmd_ssh . " \"lscurrentuser\"\n",                                                                        1 );
  exit 1;
}

# Define configurations file name
my $tmp_conf_full_file = $dir . "/" . $storage . "_svcconf" . ".datafull";
my $out_conf_file      = $dir . "/" . $storage . "_svcconf_" . $date . "_" . $time . ".out";
my $out_cap_file       = $dir . "/" . $storage . "_svccapacity_" . $date . "_" . $time . ".out";
my $tmp_cap_file       = $dir . "/" . $storage . "_svccapacity" . ".data";
# Define configurations dscli debug out file name
my $dbg_out_conf_base_file = $dir . "/" . $storage . "_svcconf_cli_base" . ".out";
my $dbg_out_conf_volcopy_file = $dir . "/" . $storage . "_svcconf_cli_volcopy" . ".out";
my $dbg_out_conf_voldet_file = $dir . "/" . $storage . "_svcconf_cli_voldet" . ".out";
my $dbg_out_conf_detcfg_file = $dir . "/" . $storage . "_svcconf_cli_detcfg" . ".out";

&message( "HW Type Info: " . HwTypeList( \%storage_info ) );

&message( "SVC/Storwize code level - Version: " . $code_level{'version'} . " Release: " . $code_level{'release'} . " Major: " . $code_level{'major'} . " Minor: " . $code_level{'minor'} );

my $codevrmn = $code_level{'version'} * 1000000 + $code_level{'release'} * 10000 + $code_level{'major'} * 100 + $code_level{'minor'};

# Update date-time in config data
if ( not defined $cfg_ref->{date}->{cfg_date} ) {
  $cfg_ref->{date} = { 'cfg_date' => undef, 'cfg_epoch' => undef, 'fullcfg_epoch' => undef };
}
$cfg_ref->{date}->{'cfg_date'}  = sprintf( "%2.2d.%2.2d.%4d", $mday, $mon, $year ) . " " . sprintf( "%2.2d:%2.2d:%2.2d", $hour, $min, $sec );
$cfg_ref->{date}->{'cfg_epoch'} = $local_epoch;
# Update svc_vdiskcap in config data
if ( not defined $cfg_ref->{svc_vdiskcap}->{stime} ) {
  $cfg_ref->{svc_vdiskcap} = { 'stime' => undef, 'idlist' => [], 'max' => undef };
}
$cfg_ref->{svc_vdiskcap}->{'stime'} = $local_epoch;
#
if ($fullcfgflg) {

  if ( $codevrmn >= 8060000 ) {
    # Run without XML config file
    if ( not defined $cfg_ref->{date}->{'fullcfg_epoch'} ) {
      $cfg_ref->{date}->{'fullcfg_epoch'} = 0;
    }
    my $fullcfg_epoch_diff = $cfg_ref->{date}->{'cfg_epoch'} - $cfg_ref->{date}->{'fullcfg_epoch'};
    if ( $fullcfgint == 0 ) {
      $fullcfgflg = 0;
      &message( "Config Data Clear disabled." );
    }
    else {
      if ( $fullcfg_epoch_diff >= $fullcfgint ) {
        $cfg_ref->{date}->{'fullcfg_epoch'} = $cfg_ref->{date}->{'cfg_epoch'};
        $fullcfgflg = 1;
        &message( "Run Config Data Clear [" . $fullcfg_epoch_diff . " >= " . $fullcfgint . "]." );
      }
      else {
        $fullcfgflg = 0;
        &message( "Config Data Clear supressed [" . $fullcfg_epoch_diff . " < " . $fullcfgint . "]." );
      }
    }
    if ( $fullcfgflg ) {
      &RemoveAllCfgData;
    }
    &InsertDataCli();
  }
  else {
    # Get SVC configuration file (XML file) from SVC cluster
    my $file_name = &GetXMLCronFile();
    &message( "(" . $revision . ") Config XML file: " . $file_name );
    if ( not defined $file_name ) {
      if ( $codevrmn >= 6040000 && $codevrmn <= 7010001 ) {

        # Command svcconfig backup failed with error message
        # CMMVC6202E This command can only be run by the superuser.
        # Suggested Fixes
        # 7.1.0.2  IC90824  Configuration backup could only be run by superuser
        &RemoveOldEventsCfgData();
        &InsertDataCli();
      }
      else {
        $file_name = &GetXMLConfigFile();
        &message( "Config Backup XML file: " . $file_name );
      }
    }
    if ( not defined $file_name ) {
      &error( "Upload XML Config File failed", 1 ) && exit 1;
    }
    my $xml_epoch = &GetXMLConfigTime($file_name);
    if ( not defined $xml_epoch ) {
      warning( "Cannot get time from XML file " . $file_name);
      message( "Run svcconfig backup");
      $file_name = &GetXMLConfigFile();
      &message( "Config Backup XML file: " . $file_name );
      $xml_epoch = &GetXMLConfigTime($file_name);
      if ( not defined $xml_epoch ) {
        error( "Cannot get time from XML file " . $file_name . ". Exiting.", 1 );
        exit 1;
      }
    }
    my $pre_epoch = 0;
    if ( not defined $cfg_ref->{date}->{'fullcfg_epoch'} ) {

      # First time run
      # Insert new data from XML file
      $cfg_ref->{date}->{'fullcfg_epoch'} = $xml_epoch + 3600;
      &message( "No previous XML data in config data" );
      &message( "Insert new data from XML file. Save epoch: " . $cfg_ref->{date}->{'fullcfg_epoch'} );
      &CheckConfigFile($file_name);
      $cfgdata = &ReadConfigFile($file_name);
      &InsertDataXml();
      &message("Store data.");
      &StoreDataXml();
    }
    else {
      $pre_epoch = $cfg_ref->{date}->{'fullcfg_epoch'};
      &message( "XML Config File: " . $file_name . " Time: " . localtime($xml_epoch) . " Epoch: " . $xml_epoch . " Last epoch: " . $pre_epoch );
      if ( $pre_epoch < $xml_epoch ) {

        # new data in XML file
        # Remove old data
        &message("New data in XML file. Remove config data.");
        &RemoveAllCfgData;

        # Insert new data from XML file
        $cfg_ref->{date}->{'fullcfg_epoch'} = $xml_epoch + 3600;
        &message( "Insert new data from XML file. Save epoch: " . $cfg_ref->{date}->{'fullcfg_epoch'} );
        &CheckConfigFile($file_name);
        $cfgdata = &ReadConfigFile($file_name);
        &InsertDataXml();
        &message("Store data.");
        &StoreDataXml();
      }
      else {
        # old data in XML file - load new config file after 4 hours
        $cfg_ref->{date}->{'fullcfg_epoch'} = $local_epoch - $fullcfgint + 14400;
        &message("Old data in XML file. Insert data from CLI.");
        &RemoveOldEventsCfgData();
        &InsertDataCli();
      }
    }
  }
}
else {
  &message("Insert data from CLI.");
  &RemoveOldEventsCfgData;
  &InsertDataCli();
}

# Config Data
&message("Calculate Config Data.");
&CalculateData();
&PrintData();

$run_stats{main_end_time} = time();
$cfg_ref->{run_stats} = \%run_stats;

# Store data to file
# Define new filename with current time
$tmp_conf_file = $dir . "/" . $storage . "_svcconf_" . $date . "_" . $time . ".data";
&message( "Store data to file: " . $tmp_conf_file );
&StoreData();

my $base_detcfg_time = 0;
my $base_capacity_time = 0;
my $base_volcopy_time = 0;
my $main_time = $run_stats{main_end_time} - $run_stats{main_start_time};
my $base_script_time = $run_stats{insert_datacli_base_script_end_time} - $run_stats{insert_datacli_base_script_start_time};
$base_detcfg_time = $run_stats{insert_datacli_detcfg_script_end_time} - $run_stats{insert_datacli_detcfg_script_start_time};
$base_capacity_time = $run_stats{insert_datacli_voldet_script_end_time} - $run_stats{insert_datacli_voldet_script_start_time};
$base_volcopy_time = $run_stats{insert_datacli_volcopy_script_end_time} - $run_stats{insert_datacli_volcopy_script_start_time};



&message( sprintf( "Storage objects statistic - Nodes: %6d Host: %6d MDisk:   %6d Volumes:     %6d Volume Copy: %6d", $run_stats{num_node}, $run_stats{num_host}, $run_stats{num_mdisk}, $run_stats{num_volumes}, $run_stats{num_sevolumes} ) );
&message( sprintf( "Run times statistic [sec] -  Main: %6d Base: %6d Details: %6d Volumes Det: %6d Volume Copy: %6d", $main_time, $base_script_time, $base_detcfg_time, $base_capacity_time, $base_volcopy_time ) );

### health status
my $hs_html       = "";
my $hs_html_mtime = 0;
my $error_status  = 0;
my $section_check = 0;
my $event_check   = 0;
my $summary_dir   = "";
my @error_message = ();
my @event_header = ("time", "event_id", "object_type", "object_name", "description", "status", "fixed", "sequence_number", "object_id", "copy_id", "error_code");
my @subsystem_header = ("section","id", "name", "status", "description");
my %health_status;
my %health_status_component;

if ( $xormonNG ) {
  $hs_html = "$dir/health_status.json";
}
else{
  my $webdir   = $ENV{WEBDIR};
  my $inputdir = $ENV{INPUTDIR};
  $hs_html     = "$webdir/$storage/health_status.html";
  $summary_dir = "$inputdir/tmp/health_status_summary";

  if ( !-d "$webdir/$storage" ) {
    mkdir "$webdir/$storage" || error( "Cannot read $webdir/$storage: $!" . __FILE__ . ":" . __LINE__ );
  }
}
if ( -f $hs_html ) {
  $hs_html_mtime = ( stat($hs_html) )[9];
}

%health_status = get_event_log($out_conf_file);

#print Dumper \%health_status;
if ( $event_check > 0 || ( $section_check > 0 && ( ( defined $health_status_component{Pool} && defined $health_status_component{Port} ) || defined $health_status_component{Volume} ) ) || (time() - $hs_html_mtime > 86400) ) { ### health update when device no pool or volumes
  my $table = get_health_status_html();
  if ($xormonNG) {
    hs_xormon();
  }
  else {
    write_health_status_html( $hs_html, $table );
    summary_health_status();
  }
}

#else {
#  my $time = localtime();
#  $time = $time . "<br>\n";
#  my $report = "$time Storage $storage health status = Optimal\n";
#  if ($xormonNG) {
#    hs_xormon();
#  }
#  else {
#    write_health_status_html( $hs_html, $report );
#    summary_health_status();
#  }
#}

###
if ($net_openssh) {
  &message("Close SSH session");
  my $out = SVC::openssh_disconnect( $net_ssh, $ssh_timeout );
  if ( not defined $out ) {
    &error("Unable to disconnect from remote machine");
  }
}

exit();

sub message {
  my $msg = shift;
  if ($xormonNG) {
    #print( $storage. " - INFO    - svcconfig.pl: " . $msg . "\n" );
    $logger->info( " - INFO    - svcconfig.pl: " . $msg );
  }
  else {
    my $tm  = localtime();
    print( $tm. " - INFO    - svcconfig.pl: " . $msg . "\n" );
  }
}

sub debug_message {
  my $msg = shift;
  if ( $debug_full ) {
    if ($xormonNG) {
      $logger->info( " - DEBUG   - svcconfig.pl: " . $msg );
    }
    else {
      my $tm  = localtime();
      print( $tm. " - DEBUG   - svcconfig.pl: " . $msg . "\n" );
    }
  }
}

sub warning {
  my ( $msg, $rc ) = @_;
  if ($xormonNG) {
    #print STDERR ( $storage . " - WARNING - svcconfig.pl: " . $msg . "\n" );
    $logger->error( " - WARNING - svcconfig.pl: " . $msg );
  }
  else {
    my $tm = localtime();
    print STDERR ( $tm . " - WARNING - svcconfig.pl: " . $msg . "\n" );
  }
}

sub error {
  my ( $msg, $rc ) = @_;
  if ($xormonNG) {
    if ( defined $rc ) {
      #print STDERR ( $storage . " - ERROR   - svcconfig.pl: " . $msg . " - Return code: " . $rc . "\n" );
      $logger->error( " - ERROR   - svcconfig.pl: " . $msg . " - Return code: " . $rc );
    }
    else {
      #print STDERR ( $storage . " - ERROR   - svcconfig.pl: " . $msg . "\n" );
      $logger->error( " - ERROR   - svcconfig.pl: " . $msg );
    }
  }
  else {
    my $tm = localtime();
    if ( defined $rc ) {
      print STDERR ( $tm . " - ERROR   - svcconfig.pl: " . $msg . " - Return code: " . $rc . "\n" );
    }
    else {
      print STDERR ( $tm . " - ERROR   - svcconfig.pl: " . $msg . "\n" );
    }
  }
}

sub GetXMLConfigFile {

  # Create XML config backup file
  my $cmd = "svcconfig backup -v on";
  &debug_message( "Remote Command " . $cmd );
  my $out = undef;
  if ($net_openssh) {
    $out = SVC::openssh_runcmd( $net_ssh, $cmd, $ssh_timeout );
  }
  else {
    $out = SVC::cmdssh_runcmd( $cmd_ssh, $cmd, $ssh_timeout );
  }
  if ( not defined $out ) {
    &error( "Remote Command " . $cmd . " failed", 1 ) && return undef;
  }
  if ( $out =~ /(CMMVC6155I SVCCONFIG processing completed successfully)/ ) {
    message($1);
  }
  $cmd = "lsdumps -prefix /dumps";
  &debug_message( "Remote Command " . $cmd );
  $out = undef;
  if ($net_openssh) {
    $out = SVC::openssh_runcmd( $net_ssh, $cmd, $ssh_timeout );
  }
  else {
    $out = SVC::cmdssh_runcmd( $cmd_ssh, $cmd, $ssh_timeout );
  }
  if ( not defined $out ) {
    &error( "Remote Command " . $cmd . " failed", 1 ) && return undef;
  }

  # Upload XML config backup file
  my $upload_files = ["/dumps/svc.config.backup.xml"];
  message( "Download files: " . join( " ", @{$upload_files} ) . ", in to directory " . $dir );
  $out = ();
  if ($net_openssh) {
    $out = SVC::openssh_getfile( $net_ssh, $upload_files, $dir, $ssh_timeout );
  }
  else {
    $out = SVC::cmdssh_getfile( $cmd_scp, $upload_files, $dir, $ssh_timeout );
  }
  if ( not defined $out ) {
    &error( "Download files: " . join( " ", @{$upload_files} ) . ", failed", 1 ) && return undef;
  }
  return ( $dir . "/svc.config.backup.xml" );
}

sub ID_front_panel {
  my ( $node, $dumps_name ) = @_;

  # Create $front_panel_id
  my $cmd = "svcinfo lsnodevpd -delim : " . $node;
  &debug_message( "Remote Command: " . $cmd );
  my $fh;
  if ($net_openssh) {
    $fh = SVC::openssh_pipeout( $net_ssh, [$cmd], $ssh_timeout );
  }
  else {
    $fh = SVC::cmdssh_pipeout( $cmd_ssh, [$cmd], $ssh_timeout );
  }
  if ( not defined $fh ) {
    &error( "Remote Command: " . $cmd . " failed.", 1 );
    return 1;
  }

  while ( my $line_LSNODEVPD = <$fh> ) {

    #if($debug_full) {print("The svcinfo lsnodevpd command output: $line_LSNODEVPD");}
    my @field_LSNODEVPD = split( ':', $line_LSNODEVPD );
    if ( $field_LSNODEVPD[0] =~ $dumps_name ) {

      #if($debug_full) {message("Check: $field_LSNODEVPD[1]");}
      my $front_panel_id = $field_LSNODEVPD[1];
      chomp($front_panel_id);
      &debug_message("Front panel ID/Dump name: $front_panel_id");
      return $front_panel_id;
    }
  }
  close($fh);
}

sub GetXMLCronFile {
  my $iostatsdumps_name;
  my $filename;

  # find XML Cron config file on config node
  my $cmd = "svcinfo lsnode -nohdr -delim :";
  &debug_message( "Remote Command: " . $cmd );
  my $fh;
  if ($net_openssh) {
    $fh = SVC::openssh_pipeout( $net_ssh, [$cmd], $ssh_timeout );
  }
  else {
    $fh = SVC::cmdssh_pipeout( $cmd_ssh, [$cmd], $ssh_timeout );
  }
  if ( not defined $fh ) {
    &error( "Remote Command: " . $cmd . " failed.", 1 );
    return 1;
  }

  while ( my $line_LSNODE = <$fh> ) {

    # Get XML Cron Config Backup Filename
    #if($debug_full) {message("The svcinfo lsnode command output: $line_LSNODE");}
    my @field_LSNODE = split( ':', $line_LSNODE );

    # Check none configuration nodes
    if ( length( $field_LSNODE[2] ) == 0 && length( $field_LSNODE[15] ) != 0 ) {

      # Storwize V7000 = UPS_serial_number is blank AND enclosure_serial_number is not blank
      $iostatsdumps_name = "dump_name";    # Storwize V7000 iostats dumps file name
      &debug_message("H/W type, iostats dumps file name (Storwize V7000): $iostatsdumps_name.");
    }
    elsif ( length( $field_LSNODE[8] ) == 0 && length( $field_LSNODE[15] ) != 0 ) {

      # Storwize V7000 = UPS_unique_id is blank AND enclosure_serial_number is not blank
      $iostatsdumps_name = "dump_name";    # Storwize V7000 iostats dumps file name
      &debug_message("H/W type, iostats dumps file name (Storwize V7000): $iostatsdumps_name.");
    }
    elsif ( $svc_g1{ $field_LSNODE[9] } ) {
      $iostatsdumps_name = "front_panel_id";    # SVC - Gen1 - with UPS - iostats dumps file name
      &debug_message("H/W type, iostats dumps file name (SVC): $iostatsdumps_name.");
    }
    elsif ( $svc_g2{ $field_LSNODE[9] } ) {
      $iostatsdumps_name = "front_panel_id";    # SVC - Gen2 - with battery - iostats dumps file name
      &debug_message("H/W type, iostats dumps file name (SVC): $iostatsdumps_name.");
    }
    else {
      error( "H/W type is not recognized.\n" . $line_LSNODE );
      return undef;
    }
    if ( $field_LSNODE[4] eq "online" and $field_LSNODE[7] eq "yes" ) {
      my $node           = $field_LSNODE[0];
      my $front_panel_id = &ID_front_panel( $node, $iostatsdumps_name );
      if ( $storage_info{is_inspur} ) {
        $filename = "mcs.config.cron.xml_" . $front_panel_id;
      }
      else {
        $filename = "svc.config.cron.xml_" . $front_panel_id;
      }
      message( "node: " . $node . " ID: " . $front_panel_id . " XML filename name: " . $filename );
      last;
    }
  }
  close($fh);

  # Upload XML Cron Config Backup File
  my $upload_files = [ "/dumps/" . $filename ];
  message( "Download files: " . join( " ", @{$upload_files} ) . ", in to directory " . $dir );
  my $out = undef;
  if ($net_openssh) {
    $out = SVC::openssh_getfile( $net_ssh, $upload_files, $dir, $ssh_timeout );
  }
  else {
    $out = SVC::cmdssh_getfile( $cmd_scp, $upload_files, $dir, $ssh_timeout );
  }
  if ( not defined $out ) {
    &error( "Download files: " . join( " ", @{$upload_files} ) . ", failed", 1 ) && return undef;
  }

  return ( $dir . "/" . $filename );
}

sub GetXMLConfigTime {
  my $filename = shift;
  if ( not -r $filename ) { &message( "Config file " . $filename . " is not readable." ); return undef; }
  open( FILE, "<$filename" ) || &message( "Cannot open file " . $filename . "." ) && return undef;
  my $epoch;
  while ( my $line = <FILE> ) {
    chomp($line);

    # timestamp="2016/10/08 01:00:10" >
    if ( $line =~ /^\s*timestamp="(.*)"\s+>\s*$/ ) {
      my @t = split( /\s+/, $1 );
      if ( defined $t[2] and exists( $tzoffset{ $t[2] } ) ) {
        $t[2] = $tzoffset{ $t[2] };
      }
      $epoch = str2time( join( " ", @t ) );
      close(FILE);
      if ( not defined $epoch ) { &error( "Get time \"" . join( " ", @t ) . "\" failed. Unknown time format.\n" ) }
      return ($epoch);
    }
  }
  close(FILE);
  return (undef);
}

sub RemoveOldEventsCfgData {
  foreach my $key ( keys( %{ $cfg_ref->{svc_event} } ) ) {
    &debug_message( "Remove Event id - " . $key );
    delete( $cfg_ref->{svc_event}->{$key} );
  }
}

sub RemoveAllCfgData {
  foreach my $key ( keys( %{$cfg_ref} ) ) {
    if ( $key eq "date" ) { next; }
    &debug_message( "Remove objects - " . $key );
    delete( $cfg_ref->{$key} );
  }
  # Clear
  $cfg_ref->{date}->{'voldet_epoch'}  = 0 if ( defined $cfg_ref->{date}->{'voldet_epoch'} );
  $cfg_ref->{date}->{'volcopy_epoch'} = 0 if ( defined $cfg_ref->{date}->{'volcopy_epoch'} );
  $cfg_ref->{date}->{'detcfg_epoch'}  = 0 if ( defined $cfg_ref->{date}->{'detcfg_epoch'} );
}

sub GetSystemInfo {
  my $line;
  my $delim = ":";
  my $codeent;
  my $prodent;
  if ( defined $cfg_ref->{info} ) {
    foreach my $k ( sort( keys(%storage_info) ) ) {
      $storage_info{$k} = $cfg_ref->{info}->{$k};
    }
  }
  if ( defined $cfg_ref->{svc_system}->{code_level} ) {
    $codeent = $cfg_ref->{svc_system}->{code_level};
  }
  else {
    my $cmd = "svcinfo lssystem -delim " . $delim;
    &debug_message( "Remote Command: " . $cmd );
    my $fh;
    if ($net_openssh) {
      $fh = SVC::openssh_pipeout( $net_ssh, [$cmd], $ssh_timeout );
    }
    else {
      $fh = SVC::cmdssh_pipeout( $cmd_ssh, [$cmd], $ssh_timeout );
    }
    if ( not defined $fh ) {
      error( "Remote Command: " . $cmd . " failed.", 1 );
      return undef;
    }

    # code_level:7.3.0.7 (build 97.5.1410080000)
    # product_name:IBM Storwize V7000
    while ( my $line = <$fh> ) {
      chomp($line);
      if ( $line =~ /^\s*code_level$delim(.*$)/ ) {    # Code Level
        $codeent = $1;
        &debug_message( "  - \"" . $line . "\"" );
      }
      if ( $line =~ /^\s*product_name$delim(.*$)/ ) {
        $prodent = $1;
        &debug_message( "  - \"" . $line . "\"" );
      }
    }
    close($fh);
  }    ## if ( defined $cfg_ref->{code_level} )

  # Set product
  if ( defined $prodent ) {
    my $ent = &ProductName($prodent);
    if ( defined $ent ) {
      $storage_info{$ent} = 1;
    }
    else {
      return (undef);
    }
  }

  # Set Code Level
  if ( defined $codeent && $codeent =~ /^(\d+)\.(\d+)\.(\d+)\.(\d+)\s+\(build\s+(.*)\).*$/ ) {
    $code_level{version} = $1;
    $code_level{release} = $2;
    $code_level{major}   = $3;
    $code_level{minor}   = $4;
    $code_level{build}   = $5;
  }
  else {
    return (undef);
  }
  return (0);
}

sub GetConfigFilename {
  my @a;
  foreach my $line_LS (`$cmd_ls $dir`) {
    chomp($line_LS);

    # Select Config Data file
    if ( $line_LS =~ /^${storage}_svcconf_\d+_\d+.data$/ ) {
      push( @a, $line_LS );
    }
  }
  my @b = sort @a;
  return ( pop @b );
}

sub GetCronXMLConfigFile {

  # Change STOUT buffer attribute
  $| = 1;    # disable STDOUT buffer

  # Clear SVC/Storwize V7000 iostats files  (NOTE: channge to script)
  my $cmd = "svcinfo lsnode -nohdr -delim :";
  &debug_message( "Remote Command: " . $cmd );
  my $fh;
  if ($net_openssh) {
    $fh = SVC::openssh_pipeout( $net_ssh, [$cmd], $ssh_timeout );
  }
  else {
    $fh = SVC::cmdssh_pipeout( $cmd_ssh, [$cmd], $ssh_timeout );
  }
  if ( not defined $fh ) {
    &error( "Remote Command: " . $cmd . " failed.", 1 );
    return 1;
  }

  while ( my $line_LSNODE = <$fh> ) {

    # if($debug_full) {message("The svcinfo lsnode command output: $line_LSNODE");}
    my @field_LSNODE = split( ':', $line_LSNODE );
    my $cmd2         = "svctask cleardumps -prefix /dumps/iostats " . $field_LSNODE[0];
    &debug_message( "Remote Command: " . $cmd2 );
    my $out;
    if ($net_openssh) {
      $out = SVC::openssh_runcmd( $net_ssh, $cmd2, $ssh_timeout );
    }
    else {
      $out = SVC::cmdssh_runcmd( $cmd_ssh, $cmd2, $ssh_timeout );
    }
    if ( not defined $out ) {
      &error( "Remote Command: " . $cmd2 . " failed", 1 ) && return 1;
    }
    message( "Clear iostats files: node " . $field_LSNODE[1] );
  }
  close($fh);

}

sub CheckConfigFile {
  my $xmlfile = shift;
  my $tmpfile = $dir . "/" . "svc.config.backup.xml.check";
  &debug_message( "." );
  open( my $data, '<', $xmlfile ) || die "svcconfig.pl: Cannot open file " . $xmlfile . ". Exiting.";
  open( my $out,  '>', $tmpfile ) || die "svcconfig.pl: Cannot open file " . $tmpfile . ". Exiting.";
  &message( "Check XML file: " . $xmlfile );
  while ( my $line = <$data> ) {
    chomp($line);

    #$line =~ s/[:^print:]//g;
    $line =~ s{ ( &\# ( x[0-9A-Z]+ | [0-9]+ ) ; ) } {
            my ($entity, $code) = ($1, $2);
            $code = hex $code if $code =~ s/x//i;
            chr($code) =~ $html_chars ? $entity : '';
        }eixg;

    #if ($debug_full) {print("*")};
    foreach my $exclude (@html_exclude_string) {
      $line =~ s/$exclude/_/g;
    }
    print $out $line;
  }
  &debug_message("\n");
  close($data);
  close($out);
}

# remove all non ASCII characters at first, there could appear some UTF16 chars which cause failing of XML parsing include xmllint
sub ASCIIFilter {
  my $xml_file     = shift;
  my $xml_file_new = $xml_file . "-tmp";

  open( FD, "< $xml_file" ) || error( "Can't open $xml_file : $! " . __FILE__ . ":" . __LINE__ ) && return 0;
  my @filter = <FD>;
  close(FD);
  open( FW, "> $xml_file_new" ) || error( "Can't open $xml_file_new : $! " . __FILE__ . ":" . __LINE__ ) && return 0;

  foreach my $line (@filter) {
    $line =~ s/[^[:ascii:]]+//g;
    print FW "$line";
  }
  close(FW);

  if ( !-z $xml_file_new ) {
    unlink($xml_file);
    rename( $xml_file_new, $xml_file );
  }
  else {
    error( "ASCIIFilter produces en empty file " . __FILE__ . ":" . __LINE__ );
    unlink($xml_file_new);
  }
  return 0;
}

sub ReadConfigFile {
  my $xmldata;
  my $xmlfile = $dir . "/" . "svc.config.backup.xml.check";

  ASCIIFilter($xmlfile);
  #
  $XML::Simple::PREFERRED_PARSER = "XML::Parser";
  if ($debug) { &message( "XML Parser: " . $XML::Simple::PREFERRED_PARSER ) }
  #
  my $simple = XML::Simple->new( keyattr => [], ForceArray => 1 );
  eval { $xmldata = $simple->XMLin($xmlfile); };
  if ($@) {
    warning("XML parsing error: $@");
    message("XML parsing error. Trying to recover XML with xmllint");
    eval {
      my $linted = `xmllint --recover $xmlfile`;
      $xmldata = $simple->XMLin($linted);
    };
    if ($@) {
      &error( "XML parsing error: " . $@ . __FILE__ . ":" . __LINE__ . " file:" . $xmlfile );
      &message( "XML parsing error: File: " . $xmlfile );
      exit(1);
    }
  }
  my $data = $xmldata->{'object'};
  return $data;
}

# -------------------------------------------------------------------------------------------------
# Insert CLI

sub InsertDataCli {
  # Save time of full config.
  if ($fullcfgflg) {
    if ( not defined $cfg_ref->{date}->{'fullcfg_epoch'} ) { $cfg_ref->{date}->{'fullcfg_epoch'} = $local_epoch; }
    &message( "Insert Full Config Epoch " . $cfg_ref->{date}->{'fullcfg_epoch'} . " to config data." )
  }
  # Set Volume details update flag and save time of Volume details update
  my $voldet_flag = 0;
  if ( $voldet_interval == 0 ) {
    $voldet_flag = 0;
    &message( "Volume details update disabled." );
  }
  elsif ( not defined $cfg_ref->{date}->{'voldet_epoch'} ) {
    $cfg_ref->{date}->{'voldet_epoch'} = $cfg_ref->{date}->{'cfg_epoch'};
    $voldet_flag = 1;
    &message( "Run Volume details update. Initial - Update interval: [" . $voldet_interval . "]." );
  }
  else {
    my $voldet_epoch_diff = $cfg_ref->{date}->{'cfg_epoch'} - $cfg_ref->{date}->{'voldet_epoch'};
    if ( $voldet_interval == 0 ) {
      $voldet_flag = 0;
      &message( "Volume details update disabled." );
    }
    else {
      if ( $voldet_epoch_diff >= $voldet_interval ) {
        $cfg_ref->{date}->{'voldet_epoch'} = $cfg_ref->{date}->{'cfg_epoch'};
        $voldet_flag = 1;
        &message( "Run Volume details update [" . $voldet_epoch_diff . " >= " . $voldet_interval . "]." );
      }
      else {
        &message( "Volume details update supressed [" . $voldet_epoch_diff . " < " . $voldet_interval . "]." );
      }
    }
    if ( scalar( @{$cfg_ref->{svc_vdiskcap}->{'idlist'}} ) ) {
      # Vdisk ID found in list, download capacity data
      $voldet_flag = 1;
    }
  }
  if ( $debug_cliout && $voldet_interval ) {
    $voldet_flag = 1;
    &message( "SVC_DEBUG_CLIOUT=" . $ENV{SVC_DEBUG_CLIOUT} ." Run Volume details update." );
  }

  # Set Volume Copy update flag and save time of Volume Copy update
  my $volcopy_flag = 0;
  if ( $volcopy_interval == 0 ) {
    $volcopy_flag = 0;
    &message( "Volume Copy update disabled." );
  }
  elsif ( not defined $cfg_ref->{date}->{'volcopy_epoch'} ) {
    $cfg_ref->{date}->{'volcopy_epoch'} = $cfg_ref->{date}->{'cfg_epoch'};
    $volcopy_flag = 1;
    &message( "Run Volume Copy update. Initial - Update interval: [" . $volcopy_interval . "]." );
  }
  else {
    my $volcopy_epoch_diff = $cfg_ref->{date}->{'cfg_epoch'} - $cfg_ref->{date}->{'volcopy_epoch'};
    if ( $volcopy_interval == 0 ) {
      $volcopy_flag = 0;
      &message( "Volume Copy update disabled." );
    }
    else {
      if ( $volcopy_epoch_diff >= $volcopy_interval ) {
        $cfg_ref->{date}->{'volcopy_epoch'} = $cfg_ref->{date}->{'cfg_epoch'};
        $volcopy_flag = 1;
        &message( "Run Volume Copy update [" . $volcopy_epoch_diff . " >= " . $volcopy_interval . "]." );
      }
      else {
        &message( "Volume Copy update supressed [" . $volcopy_epoch_diff . " < " . $volcopy_interval . "]." );
      }
    }
  }
  if ( $debug_cliout && $volcopy_interval ) {
    $volcopy_flag = 1;
    &message( "SVC_DEBUG_CLIOUT=" . $ENV{SVC_DEBUG_CLIOUT} ." Run Volume Copy update." );
  }

  # Set Detail Config update flag and save time of Detail Config update
  my $detcfg_flag = 0;
  if ( not defined $cfg_ref->{date}->{'detcfg_epoch'} ) {
    $cfg_ref->{date}->{'detcfg_epoch'} = $cfg_ref->{date}->{'cfg_epoch'};
    $detcfg_flag = 1;
    &message( "Run Detail config update. Initial - Update interval: [" . $detcfg_interval . "]." );
  }
  else {
    my $detcfg_epoch_diff = $cfg_ref->{date}->{'cfg_epoch'} - $cfg_ref->{date}->{'detcfg_epoch'};
    if ( $detcfg_epoch_diff >= $detcfg_interval ) {
      $cfg_ref->{date}->{'detcfg_epoch'} = $cfg_ref->{date}->{'cfg_epoch'};
      $detcfg_flag = 1;
      &message( "Run Detail config update [" . $detcfg_epoch_diff . " >= " . $detcfg_interval . "]." );
    }
    else {
      &message( "Detail config update supressed [" . $detcfg_epoch_diff . " < " . $detcfg_interval . "]." );
    }
  }
  if ( $debug_cliout && $detcfg_interval ) {
    $detcfg_flag = 1;
    &message( "SVC_DEBUG_CLIOUT=" . $ENV{SVC_DEBUG_CLIOUT} ." Run Detail config update." );
  }

  # Get base config data
  &InsertDataCliBase();

  # Get volume capacity data
  &InsertDataCliDetailsConfig()       if $detcfg_flag;
  &InsertDataCliVolumeDetailsUpdate() if $voldet_flag;
  &InsertDataCliVolumeCopyUpdate()    if $volcopy_flag;
}

sub InsertDataCliBase {

  # List drive,mdisk and pool with hw compression
  my @drive_compr;
  my %mdisk_compr;
  my %pool_compr;
  my @reclist = keys( %{ $cfg_ref->{svc_drive} } );
  foreach my $rec ( sort(@reclist) ) {
    if ( defined $cfg_ref->{svc_drive}->{$rec}->{compressed} && $cfg_ref->{svc_drive}->{$rec}->{compressed} eq "yes" ) {
      push( @drive_compr, $cfg_ref->{svc_drive}->{$rec}->{id} );
      if ( defined $cfg_ref->{svc_drive}->{$rec}->{mdisk_id} && $cfg_ref->{svc_drive}->{$rec}->{mdisk_id} ne "" ) {
        $mdisk_compr{ $cfg_ref->{svc_drive}->{$rec}->{mdisk_id} } = 1;
      }
    }
  }
  if ( $cfg_ref->{info}->{is_fs840} ) {
    $pool_compr{'mdiskgrp0'} = 1;
  }
  else {
    foreach my $rec ( sort( keys(%mdisk_compr) ) ) {
      my $mdsk_id = sprintf( "%04d", $rec );
      if ( defined $cfg_ref->{svc_mdsk}->{$mdsk_id}->{mdisk_grp_name} ) { $pool_compr{ $cfg_ref->{svc_mdsk}->{$mdsk_id}->{mdisk_grp_id} } = 1; }
    }
  }
  &message( "List Drive with Hardware Compression: #" . scalar(@drive_compr) . " - " . join( " ", @drive_compr ) );
  &message( "List MDisks with Hardware Compression: #" . scalar( keys(%mdisk_compr) ) . " - " . join( " ", keys(%mdisk_compr) ) );
  &message( "List Pools with Hardware Compression: #" . scalar( keys(%pool_compr) ) . " - " . join( " ", keys(%pool_compr) ) );

  # Create micro script for storage CLI
  my $line;
  my $delim = ",";
  my $cmd;
  if ($net_openssh) {
    $cmd = " ";
    $cmd .= " echo __SYSTEM__; svcinfo lssystem -delim " . $delim . ";";
    $cmd .= " echo __SYSTEM_END__;";
    $cmd .= " echo __TZ__; svcinfo showtimezone -nohdr -delim " . $delim . ";";
    $cmd .= " echo __NODE__; svcinfo lsnode -bytes -delim " . $delim . ";";
    $cmd .= " echo __ENCLOSURE__; svcinfo lsenclosure -delim " . $delim . ";";
    $cmd .= " echo __PORT__; svcinfo lsportfc -delim " . $delim . ";";
    $cmd .= " echo __DRIVE__; svcinfo lsdrive -bytes -delim " . $delim . ";";
    $cmd .= " echo __MDISK__; svcinfo lsmdisk -bytes -delim " . $delim . ";";
    $cmd .= " echo __POOL__; svcinfo lsmdiskgrp -nohdr |while read id line; do svcinfo lsmdiskgrp -bytes -delim " . $delim . " \${id};echo __POOL_END__;done;";
    if ( $codevrmn >= 8070000 ) {
      $cmd .= " echo __PART__; svcinfo lspartition -delim " . $delim . "; echo __PART_END__;";
    }
    if ( $codevrmn >= 8060000 ) {
      $cmd .= " echo __VOLUME__; svcinfo lsvdisk -bytes -showhidden -delim " . $delim . ";";
      $cmd .= " echo __VOLSNAP__; svcinfo lsvolumesnapshot -bytes -delim " . $delim . "; echo __VOLSNAP_END__;";
      $cmd .= " echo __VOLGRPSNAP__; svcinfo lsvolumegroupsnapshot -bytes -delim " . $delim . "; echo __VOLGRPSNAP_END__;";
      $cmd .= " echo __REPPOL__; svcinfo lsreplicationpolicy -delim " . $delim . "; echo __REPPOL_END__;";
      $cmd .= " echo __VOLGRPREP__; svcinfo lsvolumegroupreplication -bytes -delim " . $delim . "; echo __VOLGRPREP_END__;";
    }
    else {
      $cmd .= " echo __VOLUME__; svcinfo lsvdisk -bytes -delim " . $delim . ";";
    }
    $cmd .= " echo __RCREL__; svcinfo lsrcrelationship -delim " . $delim . ";";
    $cmd .= " echo __FCMAP__; svcinfo lsfcmap -delim " . $delim . ";";
    $cmd .= " echo __FCCG__; svcinfo lsfcconsistgrp -delim " . $delim . "; echo __FCCG_END__;";
    $cmd .= " echo __EVENT__; svcinfo lseventlog -alert yes -fixed no -message no -monitoring no -expired no -order date -delim " . $delim . ";";
    $cmd .= " echo __AUDIT__; svcinfo catauditlog -delim " . $delim . ";";
    $cmd .= " echo __SVCSN__; svcinfo lsnode -nohdr | while read id name rest; do [[ \${rest} = \*\\ spare\* ]] && continue;echo node_name:\${name};svcinfo lsnodevpd -delim " . $delim . " \${id}|while read line;do [[ \${line} = \*system_serial_number\* ]] && echo \${line};done;echo __LSNODEVPD_END__;done;";

    if ( scalar(@drive_compr) ) {
      $cmd .= " echo __DRIVEALL__; for id in " . join( " ", @drive_compr ) . "; do svcinfo lsdrive -bytes -delim " . $delim . " \${id}; done; echo __DRIVEALL_END__;";
    }
    if ( scalar( keys(%mdisk_compr) ) ) {
      $cmd .= " echo __MDISKALL__; for id in " . join( " ", keys(%mdisk_compr) ) . "; do svcinfo lsmdisk -bytes -delim " . $delim . " \${id}; done; echo __MDISKALL_END__;";
    }
    $cmd .= " echo __HOST__; svcinfo lshost -delim " . $delim . ";";
    $cmd .= " echo __END__;";
    $cmd .= " ";
  }
  else {
    $cmd = " \"";
    $cmd .= " echo __SYSTEM__; svcinfo lssystem -delim " . $delim . ";";
    $cmd .= " echo __SYSTEM_END__;";
    $cmd .= " echo __TZ__; svcinfo showtimezone -nohdr -delim " . $delim . ";";
    $cmd .= " echo __NODE__; svcinfo lsnode -bytes -delim " . $delim . ";";
    $cmd .= " echo __ENCLOSURE__; svcinfo lsenclosure -delim " . $delim . ";";
    $cmd .= " echo __PORT__; svcinfo lsportfc -delim " . $delim . ";";
    $cmd .= " echo __DRIVE__; svcinfo lsdrive -bytes -delim " . $delim . ";";
    $cmd .= " echo __MDISK__; svcinfo lsmdisk -bytes -delim " . $delim . ";";
    $cmd .= " echo __POOL__; svcinfo lsmdiskgrp -nohdr |while read id line; do svcinfo lsmdiskgrp -bytes -delim " . $delim . " \\\${id};echo __POOL_END__;done;";
    if ( $codevrmn >= 8070000 ) {
      $cmd .= " echo __PART__; svcinfo lspartition -delim " . $delim . "; echo __PART_END__;";
    }
    if ( $codevrmn >= 8060000 ) {
      $cmd .= " echo __VOLUME__; svcinfo lsvdisk -bytes -showhidden -delim " . $delim . ";";
      $cmd .= " echo __VOLSNAP__; svcinfo lsvolumesnapshot -bytes -delim " . $delim . "; echo __VOLSNAP_END__;";
      $cmd .= " echo __VOLGRPSNAP__; svcinfo lsvolumegroupsnapshot -bytes -delim " . $delim . "; echo __VOLGRPSNAP_END__;";
      $cmd .= " echo __REPPOL__; svcinfo lsreplicationpolicy -delim " . $delim . "; echo __REPPOL_END__;";
      $cmd .= " echo __VOLGRPREP__; svcinfo lsvolumegroupreplication -bytes -delim " . $delim . "; echo __VOLGRPREP_END__;";
    }
    else {
      $cmd .= " echo __VOLUME__; svcinfo lsvdisk -bytes -delim " . $delim . ";";
    }
    $cmd .= " echo __RCREL__; svcinfo lsrcrelationship -delim " . $delim . ";";
    $cmd .= " echo __FCMAP__; svcinfo lsfcmap -delim " . $delim . ";";
    $cmd .= " echo __FCCG__; svcinfo lsfcconsistgrp -delim " . $delim . "; echo __FCCG_END__;";
    $cmd .= " echo __EVENT__; svcinfo lseventlog -alert yes -fixed no -message no -monitoring no -expired no -order date -delim " . $delim . ";";
    $cmd .= " echo __AUDIT__; svcinfo catauditlog -delim " . $delim . ";";
    $cmd .= " echo __SVCSN__; svcinfo lsnode -nohdr | while read id name rest; do do [[ \\\${rest} = \\\*\\\\ spare\\\* ]] && continue;echo node_name:\\\${name};svcinfo lsnodevpd -delim " . $delim . " \\\${id}|while read line;do [[ \\\${line} = \\\*system_serial_number\\\* ]] && echo \\\${line};done;echo __LSNODEVPD_END__;done;";

    if ( scalar(@drive_compr) ) {
      $cmd .= " echo __DRIVEALL__; for id in " . join( " ", @drive_compr ) . "; do svcinfo lsdrive -bytes -delim " . $delim . " \\\${id}; done; echo __DRIVEALL_END__;";
    }
    if ( scalar( keys(%mdisk_compr) ) ) {
      $cmd .= " echo __MDISKALL__; for id in " . join( " ", keys(%mdisk_compr) ) . "; do svcinfo lsmdisk -bytes -delim " . $delim . " \\\${id}; done; echo __MDISKALL_END__;";
    }
    $cmd .= " echo __HOST__; svcinfo lshost -delim " . $delim . ";";
    $cmd .= " echo __END__;";
    $cmd .= "\"";
  }

  # List of current konfiguration objects
  my %currcfg;
  my $currcfg_ref = \%currcfg;
  my @header;
  my $record_idx;
  my $flag = 0;    # 0 ... End; 1 ... System; 2 ... Node;
  my $mdisk_id;
  my $drive_id;
  my $pool_record;
  my $pool_tier     = 1;
  my $pool_tier_ref = \$pool_tier;
  my $volume_args   = { 'volume_id' => undef, 'copy_id' => undef, 'tier_name' => undef };
  my $svcsn_node_name;
  my $tiername = "";
  my $out;
  my $fh;
  my $debug_once;

  message( "Remote Command: " . $cmd );
  $run_stats{insert_datacli_base_script_start_time} = time();

  if ( $debug_cliout ) {
    if ( -e "${dbg_out_conf_base_file}.tmp" ) {
      unlink( "${dbg_out_conf_base_file}.tmp" );
    }
    open( CLIOUT, ">${dbg_out_conf_base_file}.tmp" ) or warning("Opening file ${dbg_out_conf_base_file}.tmp failed.");
    &message( "Creating debug cli output file ${dbg_out_conf_base_file}.tmp" );
  }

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

  while ( $line = <$fh> ) {
    chomp($line);
    printf CLIOUT ( "%s\n", $line ) if ( $debug_cliout );
    if    ( $line =~ /^__END__$/ )        { $flag = 0; debug_message( "End Of Data" );               next; }    # End of commands output
    elsif ( $line =~ /^__SYSTEM__$/ )     { $flag = 1; debug_message( "Get System Configuration" );  next; }    # System
    elsif ( $line =~ /^__SYSTEM_END__$/ ) { $flag = 2; }                                                       # System
    elsif ( $line =~ /^__NODE__$/ )       { $flag = 3; debug_message( "Get Node Configuration" );    next; }    # Node
    elsif ( $line =~ /^__ENCLOSURE__$/ )  { $flag = 4;                                              next; }    # Enclosure
    elsif ( $line =~ /^__PORT__$/ )       { $flag = 5; debug_message( "Get Port Configuration" );    next; }    # Port
    elsif ( $line =~ /^__DRIVE__$/ )      { $flag = 6; debug_message( "Get Drive Configuration" );   next; }    # Drive
    elsif ( $line =~ /^__MDISK__$/ )      { $flag = 7; debug_message( "Get MDisk Configuration" );   next; }    # MDisk
    elsif ( $line =~ /^__POOL__$/ )       { $flag = 8; debug_message( "Get Pool Configuration" );    next; }    # Pool
    elsif ( $line =~ /^__VOLUME__$/ )     { $flag = 9; debug_message( "Get Volume Configuration" );  next; }    # Volume
    elsif ( $line =~ /^__RCREL__$/ )      { $flag = 10; debug_message( "Get RC Rel Configuration" ); next; }    # RC Relatinship
    elsif ( $line =~ /^__FCMAP__$/ )      { $flag = 11; debug_message( "Get FC Map Configuration" ); next; }    # FC Map
    elsif ( $line =~ /^__EVENT__$/ )      { $flag = 12; debug_message( "Get Event List" );           next; }    # Event List
    elsif ( $line =~ /^__SVCSN__$/ )      { $flag = 13;                                             next; }    # SVC G1 - system serial number
    elsif ( $line =~ /^__DRIVEALL__$/ )   { $flag = 14; debug_message( "Get Drive - Compression Configuration" ); next; }    # Drive with Compression
    elsif ( $line =~ /^__MDISKALL__$/ )   { $flag = 15; debug_message( "Get MDisk - Compression Configuration" ); next; }    # Mdisk with Compression
    elsif ( $line =~ /^__TZ__$/ )         { $flag = 17; debug_message( "Get Storage Timezone" );     next; }    # Storage Timezone
    elsif ( $line =~ /^__HOST__$/ )       { $flag = 18; debug_message( "Get Host Configuration" );   next; }    # Host
    elsif ( $line =~ /^__VOLSNAP_END__$/ )    {             debug_message( "Volume Snapshot End Of Data" );          next; } # End of Volume Snapshot commands output
    elsif ( $line =~ /^__VOLSNAP__$/ )        { $flag = 19; debug_message( "Get Volume Snapshot Configuration" );    next; } # Volume Snapshot Configuration
    elsif ( $line =~ /^__VOLGRPSNAP_END__$/ ) {             debug_message( "Volume Group Snapshot End Of Data" );          next; } # End of Volume Group Snapshot commands output
    elsif ( $line =~ /^__VOLGRPSNAP__$/ )     { $flag = 20; debug_message( "Get Volume Group Snapshot Configuration" );    next; } # Volume Group Snapshot Configuration
    elsif ( $line =~ /^__VOLGRPREP_END__$/ )  {             debug_message( "Volume Group Replication End Of Data" );          next; } # End of Volume Group Replication commands output
    elsif ( $line =~ /^__VOLGRPREP__$/ )      { $flag = 21; debug_message( "Get Volume Group Replication Configuration" );    next; } # Volume Group Replication Configuration
    elsif ( $line =~ /^__PART_END__$/ )   {             debug_message( "Storage Partition End Of Data" );          next; } # End of Storage Partition commands output
    elsif ( $line =~ /^__PART__$/ )       { $flag = 22; debug_message( "Get Volume Group Replication Configuration" );    next; } # Storage Partition Configuration
    elsif ( $line =~ /^__REPPOL_END__$/ ) {             debug_message( "Replication Policy End Of Data" );          next; } # End of Replication Policy commands output
    elsif ( $line =~ /^__REPPOL__$/ )     { $flag = 23; debug_message( "Get Replication Policy Configuration" );    next; } # Replication Policy Configuration
    elsif ( $line =~ /^__FCCG_END__$/ )   {             debug_message( "FC Consistency Group End Of Data" );       next; }    # End of FC Consistency Group commands output
    elsif ( $line =~ /^__FCCG__$/ )       { $flag = 24; debug_message( "Get FC Consistency Group Configuration" ); next; }    # FC Consistency Group Configuration
    elsif ( $line =~ /^__AUDIT__$/ )      { $flag = 25; debug_message( "Get Auditlog List" );                      next; }    # Auditlog List
    elsif ( $line =~ /^CMMVC.*$/ )         { next; }
    elsif ( $line =~ /^\s*$/ )            { next; }
    #
    # lsvolumesnapshot: snapshot_id,snapshot_name,volume_id,volume_name,volume_group_id,volume_group_name,parent_uid,time,expiration_time,state,safeguarded,volume_size_mismatch,mirrored,written_capacity
    # lsvolumegroupsnapshot: id,name,volume_group_id,volume_group_name,time,state,matches_group,parent_uid,expiration_time,protection_provisioned_capacity,protection_written_capacity,operation_start_time,operation_completion_estimate,owner_id,owner_name,auto_snapshot,safeguarded,last_restored_from
    # lsvolumegroupreplication: id,name,replication_policy_id,replication_policy_name,ha_replication_policy_id,ha_replication_policy_name,location1_system_name,location1_replication_mode,location1_within_rpo,location2_system_name,location2_replication_mode,location2_within_rpo,link1_status,partition_id,partition_name,recovery_test_active
    # lspartition: id,name,preferred_management_system_name,active_management_system_name,replication_policy_id,replication_policy_name,location1_system_name,location1_status,location2_system_name,location2_status,host_count,volume_group_count,ha_status,link_status,desired_location_system_name,migration_status,draft,draft_volume_group_count,draft_host_count,uuid
    # lsreplicationpolicy: id,name,rpo_alert,topology,volume_group_count,location1_system_name,location1_iogrp_id,location2_system_name,location2_iogrp_id,partition_count
    # lsfcconsistgrp: id,name,status,start_time,owner_id,owner_name,size_mismatch
    #
    if ( $flag == 1 ) {                                            # System
      if ( $line =~ /^(\w+)$delim(.*)$/ ) {
        # Tier Capacity
        if ( $1 eq "tier" ) {
          if ( $2 =~ /ssd/ || $2 =~ /tier0_flash/ ) {
            $tiername = "tier0_flash";
          }
          elsif ( $2 =~ /tier1_flash/ ) {
            $tiername = "tier1_flash";
          }
          elsif ( $2 =~ /tier_scm/ ) {
            $tiername = "tier_scm";
          }
          elsif ( $2 =~ /tier_enterprise/ || $2 =~ /enterprise/ || $2 =~ /hdd/ ) {
            $tiername = "tier_enterprise";
          }
          elsif ( $2 =~ /tier_nearline/ || $2 =~ /nearline/ || $2 =~ /Nearline/ ) {
            $tiername = "tier_nearline";
          }
          else {
            warning("Unknown tiername " . $2 );
            $tiername    = "tier_unknown";
          }
        }
        elsif ( $1 eq "tier_capacity" ) {
          $cfg_ref->{svc_system}->{ $tiername . "_capacity" } = $2;
        }
        elsif ( $1 eq "tier_free_capacity" ) {
          $cfg_ref->{svc_system}->{ $tiername . "_free_capacity" } = $2;
        }
        else {
          $cfg_ref->{svc_system}->{ $1 } = $2;
        }
        if ( $1 eq "name" or $1 eq "statistics_status" or $1 eq "statistics_frequency" or
             $1 eq "code_level" or $1 eq "console_IP" or $1 eq "product_name" ) {
          debug_message( "System: " . $line );
        }
      }
    }
    elsif ( $flag == 2 ) {                                         # System end
      &GetSystemDataCli();
    }
    elsif ( $flag == 3 ) {                                         # Node
      if ( $line =~ /^id${delim}name${delim}UPS_serial_number.*$/ ) {    # Node header
        @header = split( /$delim/, $line );
        debug_message( "Node header: " . $line );
      }
      else {
        my %record;
        @record{@header} = split( /$delim/, $line );
        if ( defined $cfg_ref->{svc_node}->{ $record{name} } ) {

          # Update values
          while ( my ( $key, $val ) = each(%record) ) {
            $cfg_ref->{svc_node}->{ $record{name} }->{$key} = $val;
          }
        }
        else {
          $cfg_ref->{svc_node}->{ $record{name} } = \%record;
        }
        $currcfg_ref->{svc_node}->{ $record{name} } = 1;
      }
    }
    elsif ( $flag == 4 ) {    # Enclosure
      if ( $line =~ /^id${delim}status${delim}type.*$/ ) {    # Enclosure header
        @header = split( /$delim/, $line );
        debug_message( "Enclosure header: " . $line );
      }
      else {
        my %record;
        @record{@header} = split( /$delim/, $line );
        if ( defined $cfg_ref->{svc_enclosure}->{ $record{id} } ) {

          # Update values
          while ( my ( $key, $val ) = each(%record) ) {
            $cfg_ref->{svc_enclosure}->{ $record{id} }->{$key} = $val;
          }
        }
        else {
          $cfg_ref->{svc_enclosure}->{ $record{id} } = \%record;
        }
        $currcfg_ref->{svc_enclosure}->{ $record{id} } = 1;
      }
    }
    elsif ( $flag == 5 ) {    # Port
      if ( $line =~ /^id${delim}fc_io_port_id${delim}.*$/ ) {    # Port header
        @header = split( /$delim/, $line );
        debug_message( "Port header: " . $line );
      }
      elsif ( $line =~ /^id${delim}adapter_id${delim}.*$/ ) {    # Port header
        @header = split( /$delim/, $line );
      }
      else {
        my $id;
        my %record;
        @record{@header} = split( /$delim/, $line );
        if ( length( $record{node_id} ) == 0 ) { next; }
        if ( $cfg_ref->{info}->{is_fs840} and defined $record{adapter_id} ) {
          $id = $record{node_name} . "_p" . sprintf( "%d", $record{adapter_id} ) . sprintf( "%d", $record{port_id} );
          my $inerface_id = $record{node_name} . "_interface" . sprintf( "%d", $record{adapter_id} );
          if ( not defined $cfg_ref->{svc_interfacefc}->{$inerface_id} ) {
            my %h;
            $h{name}                                    = $inerface_id;
            $h{node_name}                               = $record{node_name};
            $h{canister_id}                             = $record{canister_id};
            $h{adapter_id}                              = $record{adapter_id};
            $cfg_ref->{svc_interfacefc}->{$inerface_id} = \%h;
          }
        }
        else {
          $id = $record{node_name} . "_p" . sprintf( "%02d", $record{port_id} );
        }
        if ( defined $cfg_ref->{svc_portfc}->{$id} ) {

          # Update values
          while ( my ( $key, $val ) = each(%record) ) {
            $cfg_ref->{svc_portfc}->{$id}->{$key} = $val;
          }
        }
        else {
          $cfg_ref->{svc_portfc}->{$id} = \%record;
        }
        $currcfg_ref->{svc_portfc}->{$id} = 1;
      }
    }
    elsif ( $flag == 6 ) {    # Drive
      if ( $line =~ /^id${delim}status${delim}.*$/ ) {    # Drive header
        @header = split( /$delim/, $line );
        debug_message( "Drive header: " . $line );
      }
      else {
        my %record;
        @record{@header} = split( /$delim/, $line );
        my $id = sprintf( "%04d", $record{id} );
        if ( defined $cfg_ref->{svc_drive}->{$id} ) {

          # Update values
          while ( my ( $key, $val ) = each(%record) ) {
            $cfg_ref->{svc_drive}->{$id}->{$key} = $val;
          }
        }
        else {
          $cfg_ref->{svc_drive}->{$id} = \%record;
        }
        $currcfg_ref->{svc_drive}->{$id} = 1;
      }
    }
    elsif ( $flag == 7 ) {    # MDisk
      if ( $line =~ /^id${delim}name${delim}.*$/ ) {    # MDisk header
        @header = split( /$delim/, $line );
        debug_message( "MDisk header: " . $line );
      }
      elsif ( $line =~ /^id${delim}status${delim}.*$/ ) {    # MDisk header
        @header = split( /$delim/, $line );
      }
      else {
        my %record;
        @record{@header} = split( /$delim/, $line );
        if ( $cfg_ref->{info}->{is_fs840} ) {
          $record{name}           = "array0";
          $record{tier}           = "ssd";
          $record{mdisk_grp_id}   = 0;
          $record{mdisk_grp_name} = "mdiskgrp0";
        }
        my $id = sprintf( "%04d", $record{id} );
        if ( defined $cfg_ref->{svc_mdsk}->{$id} ) {

          # Update values
          while ( my ( $key, $val ) = each(%record) ) {
            $cfg_ref->{svc_mdsk}->{$id}->{$key} = $val;
          }
        }
        else {
          $cfg_ref->{svc_mdsk}->{$id} = \%record;
        }
        $currcfg_ref->{svc_mdsk}->{$id} = 1;
      }
    }
    elsif ( $flag == 8 ) {    # Pool
      if ( $line eq "__POOL_END__" ) {    # Record last line
        if ( not defined $pool_record->{name} and defined $pool_record->{parent_mdisk_grp_name} ) {    # FS840
          $pool_record->{name} = $pool_record->{parent_mdisk_grp_name};
        }
        if ( $cfg_ref->{info}->{is_fs840} ) {
          $pool_record->{tier0_flash}               = "ssd";
          $pool_record->{tier0_flash_mdisk_count}   = 1;
          $pool_record->{tier0_flash_capacity}      = $pool_record->{capacity};
          $pool_record->{tier0_flash_free_capacity} = $pool_record->{free_capacity};
        }
        $cfg_ref->{svc_pool}->{ $pool_record->{name} }     = $pool_record;
        $currcfg_ref->{svc_pool}->{ $pool_record->{name} } = 1;
        next;
      }
      else {
        my @a = split( /$delim/, $line );
        if ( $a[0] eq "id" ) {    # Record first line ... init record
          my %rec;
          $pool_record = \%rec;
          &InitMdiskGrpRecord($pool_record);
          $pool_record->{id} = $a[1];
        }
        else {                    # Record other line
          MDiskGroupDataRecord( $pool_record, $pool_tier_ref, \@a );
        }
      }
    }
    elsif ( $flag == 9 ) {    # Volume
      if ( $line =~ /^id${delim}name${delim}.*$/ ) {    # Volume header
        @header = split( /$delim/, $line );
        debug_message( "Volume header: " . $line );
      }
      else {
        my %record;
        @record{@header} = split( /$delim/, $line );
        my $id = sprintf( "%04d", $record{id} );
        if ( defined $cfg_ref->{svc_vdsk}->{$id} ) {

          # Update values
          while ( my ( $key, $val ) = each(%record) ) {
            $cfg_ref->{svc_vdsk}->{$id}->{$key} = $val;
          }
        }
        else {
          $cfg_ref->{svc_vdsk}->{$id} = \%record;
        }
        $currcfg_ref->{svc_vdsk}->{$id} = 1;
      }
    }
    elsif ( $flag == 10 ) {    # RC Relationship
      if ( $line =~ /^id${delim}name${delim}master_cluster_id${delim}.*$/ ) {    # RC Relationship header - id,name,master_cluster_id,master_cluster_name
        @header = split( /$delim/, $line );
        debug_message( "RC Rel header: " . $line );
      }
      else {
        my %record;
        @record{@header} = split( /$delim/, $line );
        my $id = sprintf( "%04d", $record{id} );
        if ( defined $cfg_ref->{svc_rcrel}->{$id} ) {

          # Update values
          while ( my ( $key, $val ) = each(%record) ) {
            $cfg_ref->{svc_rcrel}->{$id}->{$key} = $val;
          }
        }
        else {
          $cfg_ref->{svc_rcrel}->{$id} = \%record;
        }
        $currcfg_ref->{svc_rcrel}->{$id} = 1;
      }
    }
    elsif ( $flag == 11 ) {    # FC Map
      if ( $line =~ /^id${delim}name${delim}source_vdisk_id${delim}.*$/ ) {    # FC Map header - id,name,source_vdisk_id,source_vdisk_name,target_vdisk_id,target_vdisk_name,
        @header = split( /$delim/, $line );
        debug_message( "FC Map header: " . $line );
      }
      else {
        my %record;
        @record{@header} = split( /$delim/, $line );
        my $id = sprintf( "%04d", $record{id} );
        if ( defined $cfg_ref->{svc_fcmap}->{$id} ) {

          # Update values
          while ( my ( $key, $val ) = each(%record) ) {
            $cfg_ref->{svc_fcmap}->{$id}->{$key} = $val;
          }
        }
        else {
          $cfg_ref->{svc_fcmap}->{$id} = \%record;
        }
        $currcfg_ref->{svc_fcmap}->{$id} = 1;
      }
    }
    elsif ( $flag == 12 ) {    # Event
      if ( $line =~ /^sequence_number${delim}last_timestamp${delim}.*$/ ) {    # Event header
        @header = split( /$delim/, $line );
        debug_message( "Event header: " . $line );
      }
      else {
        my %record;
        @record{@header} = split( /$delim/, $line );
        my $id = sprintf( "%06d", $record{sequence_number} );
        if ( defined $cfg_ref->{svc_event}->{$id} ) {

          # Update values
          while ( my ( $key, $val ) = each(%record) ) {
            $cfg_ref->{svc_event}->{$id}->{$key} = $val;
          }
        }
        else {
          $cfg_ref->{svc_event}->{$id} = \%record;
        }
        $currcfg_ref->{svc_event}->{$id} = 1;
      }
    }
    elsif ( $cfg_ref->{info}->{is_svc} && $flag == 13 ) {    # SVC G1 - system serial number
      if ( $line eq "__LSNODEVPD_END__" ) {                  # Record last line
        next;
      }
      else {
        my @a = split( $delim, $line );
        if ( $a[0] eq "node_name" ) {                        # Record ID
          $svcsn_node_name = $a[1];
        }
        if ( $a[0] eq "system_serial_number" ) {             # Save
          $cfg_ref->{svc_node}->{$svcsn_node_name}->{serial_number} = $a[1] if ( !defined $cfg_ref->{svc_node}->{$svcsn_node_name}->{serial_number} );
        }
        else {                                               # Record other line
          next;
        }
      }
    }
    elsif ( $flag == 14 ) {    # Drive with Compression
      if ( $line eq "__DRIVEALL_END__" ) {    # Record last line
        next;
      }
      else {
        my @a = split( /$delim/, $line );
        if ( $a[0] eq "id" ) {                # Record first line ... init record
          $drive_id = sprintf( "%04d", $a[1] );
          $cfg_ref->{svc_drive}->{$drive_id}->{ $a[0] } = $a[1];
        }
        else {                                # Record other line
          $cfg_ref->{svc_drive}->{$drive_id}->{ $a[0] } = $a[1];
        }
      }
    }
    elsif ( $flag == 15 ) {    # MDisks with Compression
      if ( $line eq "__MDISKALL_END__" ) {    # Record last line
        if ( $cfg_ref->{info}->{is_fs840} ) {
          $cfg_ref->{svc_mdsk}->{$mdisk_id}->{name}           = "array0";
          $cfg_ref->{svc_mdsk}->{$mdisk_id}->{tier}           = "ssd";
          $cfg_ref->{svc_mdsk}->{$mdisk_id}->{mdisk_grp_id}   = 0;
          $cfg_ref->{svc_mdsk}->{$mdisk_id}->{mdisk_grp_name} = "mdiskgrp0";
        }
        next;
      }
      else {
        my @a = split( /$delim/, $line );
        if ( $a[0] eq "id" ) {    # Record first line ... init record
          $mdisk_id = sprintf( "%04d", $a[1] );
          $cfg_ref->{svc_mdsk}->{$mdisk_id}->{ $a[0] } = $a[1];
        }
        else {                    # Record other line
          $cfg_ref->{svc_mdsk}->{$mdisk_id}->{ $a[0] } = $a[1];
        }
      }
    }
    elsif ( $flag == 17 ) {                                            # System
      if ( $line =~ /^(\d+)$delim(.*)$/ ) {
        $cfg_ref->{svc_system}->{time_zone} = "$1 $2";
      }
    }
    elsif ( $flag == 18 ) {    # Host
      if ( $line =~ /^id${delim}name${delim}port_count${delim}.*$/ ) {    # Host header
        @header = split( /$delim/, $line );
        $record_idx = 0;
        debug_message( "Host header: " . $line );
      }
      else {
        my %record;
        @record{@header} = split( /$delim/, $line );
        my $id = sprintf( "%04d", $record{id} );
        if ( defined $cfg_ref->{svc_host}->{ $id } ) {

          # Update values
          while ( my ( $key, $val ) = each(%record) ) {
            $cfg_ref->{svc_host}->{ $id }->{$key} = $val;
          }
        }
        else {
          $cfg_ref->{svc_host}->{ $id } = \%record;
        }
        $currcfg_ref->{svc_host}->{ $id } = 1;
      }
    }
    elsif ( $flag == 19 ) {                    # Volume Snapshot configuration update
      if ( $line =~ /^snapshot_id${delim}snapshot_name${delim}volume_id${delim}.*$/ ) {    # Volume Snapshots configuration header
        @header = split( /$delim/, $line );
        debug_message( "Volume Snapshots configuration header: " . $line );
        $debug_once = 1;
      }
      else {
        if ( $debug_once ) {
          debug_message( "Volume Snapshots configuration input : " . $line );
          $debug_once = 0;
        }
        my %record;
        @record{@header} = split( /$delim/, $line );
        my $id = sprintf( "%06d", $record{snapshot_id} ) . "_" . sprintf( "%06d", $record{volume_id} );
        if ( defined $cfg_ref->{svc_volsnap}->{$id} ) {

          # Update values
          while ( my ( $key, $val ) = each(%record) ) {
            $cfg_ref->{svc_volsnap}->{$id}->{$key} = $val;
          }
        }
        else {
          $cfg_ref->{svc_volsnap}->{$id} = \%record;
        }
        $currcfg_ref->{svc_volsnap}->{$id} = 1;
      }
    }
    elsif ( $flag == 20 ) {                    # Volume Group Snapshot configuration update
      if ( $line =~ /^id${delim}name${delim}volume_group_id${delim}volume_group_name${delim}time${delim}.*$/ ) {    # Volume Group Snapshots configuration header
        @header = split( /$delim/, $line );
        debug_message( "Volume Group Snapshots configuration header: " . $line );
        $debug_once = 1;
      }
      else {
        if ( $debug_once ) {
          debug_message( "Volume Group Snapshots configuration input : " . $line );
          $debug_once = 0;
        }
        my %record;
        @record{@header} = split( /$delim/, $line );
        my $id = sprintf( "%06d", $record{id} );
        if ( defined $cfg_ref->{svc_volgrpsnap}->{$id} ) {

          # Update values
          while ( my ( $key, $val ) = each(%record) ) {
            $cfg_ref->{svc_volgrpsnap}->{$id}->{$key} = $val;
          }
        }
        else {
          $cfg_ref->{svc_volgrpsnap}->{$id} = \%record;
        }
        $currcfg_ref->{svc_volgrpsnap}->{$id} = 1;
      }
    }
    elsif ( $flag == 21 ) {                    # Volume Group Replication configuration update
      if ( $line =~ /^id${delim}name${delim}replication_policy_id${delim}replication_policy_name${delim}.*$/ ) {    # Volume Group Replication configuration header
        @header = split( /$delim/, $line );
        debug_message( "Volume Group Replication configuration header: " . $line );
        $debug_once = 1;
      }
      else {
        if ( $debug_once ) {
          debug_message( "Volume Group Replication configuration input : " . $line );
          $debug_once = 0;
        }
        my %record;
        @record{@header} = split( /$delim/, $line );
        my $id = sprintf( "%06d", $record{id} );
        if ( defined $cfg_ref->{svc_volgrprep}->{$id} ) {

          # Update values
          while ( my ( $key, $val ) = each(%record) ) {
            $cfg_ref->{svc_volgrprep}->{$id}->{$key} = $val;
          }
        }
        else {
          $cfg_ref->{svc_volgrprep}->{$id} = \%record;
        }
        $currcfg_ref->{svc_volgrprep}->{$id} = 1;
      }
    }
    elsif ( $flag == 22 ) {                    # Storage Partition configuration update
      if ( $line =~ /^id${delim}name${delim}preferred_management_system_name${delim}active_management_system_name${delim}.*$/ ) {    # Storage Partition configuration header
        @header = split( /$delim/, $line );
        debug_message( "Storage Partition configuration header: " . $line );
        $debug_once = 1;
      }
      else {
        if ( $debug_once ) {
          debug_message( "Storage Partition configuration input : " . $line );
          $debug_once = 0;
        }
        my %record;
        @record{@header} = split( /$delim/, $line );
        my $id = sprintf( "%04d", $record{id} );
        if ( defined $cfg_ref->{svc_part}->{$id} ) {

          # Update values
          while ( my ( $key, $val ) = each(%record) ) {
            $cfg_ref->{svc_part}->{$id}->{$key} = $val;
    }
        }
        else {
          $cfg_ref->{svc_part}->{$id} = \%record;
        }
        $currcfg_ref->{svc_part}->{$id} = 1;
      }
    }
    elsif ( $flag == 23 ) {                    # Replication Policy configuration update
      if ( $line =~ /^id${delim}name${delim}rpo_alert${delim}topology${delim}.*$/ ) {    # Replication Policy configuration header
        @header = split( /$delim/, $line );
        debug_message( "Replication Policy configuration header: " . $line );
        $debug_once = 1;
      }
      else {
        if ( $debug_once ) {
          debug_message( "Replication Policy configuration input : " . $line );
          $debug_once = 0;
        }
        my %record;
        @record{@header} = split( /$delim/, $line );
        my $id = sprintf( "%04d", $record{id} );
        if ( defined $cfg_ref->{svc_reppol}->{$id} ) {

          # Update values
          while ( my ( $key, $val ) = each(%record) ) {
            $cfg_ref->{svc_reppol}->{$id}->{$key} = $val;
          }
        }
        else {
          $cfg_ref->{svc_reppol}->{$id} = \%record;
        }
        $currcfg_ref->{svc_reppol}->{$id} = 1;
      }
    }
    elsif ( $flag == 24 ) {                    # FC Consistency Group configuration update
      if ( $line =~ /^id${delim}name${delim}status${delim}start_time${delim}.*$/ ) {    # FC Consistency Group configuration header
        @header = split( /$delim/, $line );
        debug_message( "Replication Policy configuration header: " . $line );
        $debug_once = 1;
      }
      else {
        if ( $debug_once ) {
          debug_message( "FC Consistency Group configuration input : " . $line );
          $debug_once = 0;
        }
        my %record;
        @record{@header} = split( /$delim/, $line );
        my $id = sprintf( "%04d", $record{id} );
        if ( defined $cfg_ref->{svc_fccg}->{$id} ) {

          # Update values
          while ( my ( $key, $val ) = each(%record) ) {
            $cfg_ref->{svc_fccg}->{$id}->{$key} = $val;
          }
        }
        else {
          $cfg_ref->{svc_fccg}->{$id} = \%record;
        }
        $currcfg_ref->{svc_fccg}->{$id} = 1;
      }
    }
    elsif ( $flag == 25 ) {    # Audit
      # audit_seq_no,timestamp,cluster_user,challenge,source_panel,target_panel,ssh_ip_address,result,res_obj_id,action_cmd,origin,two_person_integrity_promoted,duration_ms
      if ( $line =~ /^audit_seq_no${delim}timestamp${delim}.*$/ ) {    # Audit header
        @header = split( /$delim/, $line );
        debug_message( "Audit header: " . $line );
        if ( not exists $currcfg_ref->{svc_audit} ) {
          my %h;
          $currcfg_ref->{svc_audit} = \%h;
        }
      }
      else {
        my %record;
        @record{@header} = split( /$delim/, $line );
        my $id = sprintf( "%s_%06d", $record{timestamp}, $record{audit_seq_no} );
        if ( not exists $cfg_ref->{svc_system}->{latest_audit_id} ) {
          # Start new history. Ignore existing entry.
          $cfg_ref->{svc_system}->{latest_audit_id_tmp} = $id;
          $currcfg_ref->{svc_audit}->{$id} = 1;
        }
        elsif ( $id gt $cfg_ref->{svc_system}->{latest_audit_id} ) {
          $cfg_ref->{svc_system}->{latest_audit_id_tmp} = $id;
          if ( defined $cfg_ref->{svc_audit}->{$id} ) {

            # Update values
            while ( my ( $key, $val ) = each(%record) ) {
              $cfg_ref->{svc_audit}->{$id}->{$key} = $val;
            }
          }
          else {
            $cfg_ref->{svc_audit}->{$id} = \%record;
          }
          $currcfg_ref->{svc_audit}->{$id} = 1;
        }
      }
    }
  }
  close($fh);

  if ( $debug_cliout ) {
    if ( -e $dbg_out_conf_base_file ) {
      unlink( $dbg_out_conf_base_file ) or warning("Deleting file $dbg_out_conf_base_file failed.");
    }
    close( CLIOUT );
    rename( "${dbg_out_conf_base_file}.tmp", $dbg_out_conf_base_file );
    &message( "Rename debug cli output file to $dbg_out_conf_base_file" );
  }

  # Remove deleted objects in configuration data
  foreach $key ( keys( %{$cfg_ref} ) ) {
    if ( exists( $currcfg{$key} ) ) {
      my @reclist = keys( %{ $cfg_ref->{$key} } );
      foreach my $rec ( sort(@reclist) ) {
        if ( defined $currcfg_ref->{$key}->{$rec} && $currcfg_ref->{$key}->{$rec} == 1 ) {
          next;
        }
        else {
          &debug_message( "Remove deleted objects - " . $key . " - " . $rec );
          delete( $cfg_ref->{$key}->{$rec} );
        }
      }
    }
  }
  $run_stats{insert_datacli_base_script_end_time} = time();
  $run_stats{num_mdisk} = scalar( keys( %{$cfg_ref->{svc_mdsk}} ) );
  $run_stats{num_volumes} = scalar( keys( %{$cfg_ref->{svc_vdsk}} ) );
  $run_stats{num_host} = scalar( keys( %{$cfg_ref->{svc_host}} ) );
  $run_stats{num_node} = scalar( keys( %{$cfg_ref->{svc_node}} ) );
}


sub InsertDataCliVolumeDetailsUpdate {

  # List volumes for capacity update
  # compressed_copy_count 0, se_copy_count 1, 'deduplicated_copy_count' => '0',
  my @reclist = keys( %{ $cfg_ref->{svc_vdsk} } );
  # svc_vdiskcap - download controll data structure
  # - idlist     - list ID's for data download
  # - max        - total number of vdisks
  # - stime      - epoch start time of interval
  if ( not defined $cfg_ref->{svc_vdiskcap}->{'idlist'}) { $cfg_ref->{svc_vdiskcap}->{'idlist'} = [] };
  if ( scalar( @{$cfg_ref->{svc_vdiskcap}->{'idlist'}} ) == 0 ) {
    # List is clear - create new list id's
    foreach my $rec ( sort(@reclist) ) {
      if ( defined $cfg_ref->{svc_vdsk}->{$rec}->{'se_copy_count'} && $cfg_ref->{svc_vdsk}->{$rec}->{'se_copy_count'} > 0 ) {
        push( @{$cfg_ref->{svc_vdiskcap}->{'idlist'}}, $cfg_ref->{svc_vdsk}->{$rec}->{'id'} );
      }
      elsif ( defined $cfg_ref->{svc_vdsk}->{$rec}->{'compressed_copy_count'} && $cfg_ref->{svc_vdsk}->{$rec}->{'compressed_copy_count'} > 0 ) {
        push( @{$cfg_ref->{svc_vdiskcap}->{'idlist'}}, $cfg_ref->{svc_vdsk}->{$rec}->{'id'} );
      }
      elsif ( defined $cfg_ref->{svc_vdsk}->{$rec}->{'deduplicated_copy_count'} && $cfg_ref->{svc_vdsk}->{$rec}->{'deduplicated_copy_count'} > 0 ) {
        push( @{$cfg_ref->{svc_vdiskcap}->{'idlist'}}, $cfg_ref->{svc_vdsk}->{$rec}->{'id'} );
      }
    }
    $cfg_ref->{svc_vdiskcap}->{'max'} = scalar( @{$cfg_ref->{svc_vdiskcap}->{'idlist'}} );
    &debug_message( "Create new List Volumes for capacity update: #" . scalar( @{$cfg_ref->{svc_vdiskcap}->{'idlist'}} ) . " of " . $cfg_ref->{svc_vdiskcap}->{'max'} . " - " . join( " ", @{$cfg_ref->{svc_vdiskcap}->{'idlist'}} ) );
  }
  else {
    &debug_message( "Current List Volumes for capacity update: #" . scalar( @{$cfg_ref->{svc_vdiskcap}->{'idlist'}} ) . " of " . $cfg_ref->{svc_vdiskcap}->{'max'}  . " - " . join( " ", @{$cfg_ref->{svc_vdiskcap}->{'idlist'}} ) );
  }
  &message( "List Volumes for capacity update: #" . scalar( @{$cfg_ref->{svc_vdiskcap}->{'idlist'}} ) . " of " . $cfg_ref->{svc_vdiskcap}->{'max'} );

  $run_stats{insert_datacli_voldet_script_start_time} = time();
  $run_stats{num_volumes_voldet_update} = scalar( @{$cfg_ref->{svc_vdiskcap}->{'idlist'}} );

  if ( $debug_cliout ) {
    if ( -e "${dbg_out_conf_voldet_file}.tmp" ) {
      unlink( "${dbg_out_conf_voldet_file}.tmp" );
    }
    open( CLIOUT, ">${dbg_out_conf_voldet_file}.tmp" ) or warning("Opening file ${dbg_out_conf_voldet_file}.tmp failed.");
    &message( "Creating debug cli output file ${dbg_out_conf_voldet_file}.tmp" );
  }

  while ( scalar( @{$cfg_ref->{svc_vdiskcap}->{'idlist'}} ) ) {
    my @volume_capupd;
    for ( my $idx = 0; scalar( @{$cfg_ref->{svc_vdiskcap}->{'idlist'}} ) && $idx < 500; $idx++ ) {
      push( @volume_capupd, shift( @{$cfg_ref->{svc_vdiskcap}->{'idlist'}} ) );
    }
    &message( "List group Volumes for capacity update: #" . scalar(@volume_capupd) . " - " . join( " ", @volume_capupd ) );

    my $line;
    my $delim = ",";
    my $cmd;
    if ($net_openssh) {
      $cmd = " ";
      if ( scalar(@volume_capupd) ) {
        $cmd .= " echo __VOLUMEALL__; for id in " . join( " ", @volume_capupd ) . "; do svcinfo lsvdisk -bytes -delim " . $delim . " \${id}; done; echo __VOLUMEALL_END__;";
      }
      $cmd .= " echo __END__;";
      $cmd .= " ";
    }
    else {
      $cmd = " \"";
      if ( scalar(@volume_capupd) ) {
        $cmd .= " echo __VOLUMEALL__; for id in " . join( " ", @volume_capupd ) . "; do svcinfo lsvdisk -bytes -delim " . $delim . " \\\${id}; done; echo __VOLUMEALL_END__;";
      }
      $cmd .= " echo __END__;";
      $cmd .= "\"";
    }

    # List of current konfiguration objects
    my %currcfg;
    my $currcfg_ref = \%currcfg;
    my @header;
    my $flag = 0;    # 0 ... End; 1 ... System; 2 ... Node;
    my $mdisk_id;
    my $drive_id;
    my $pool_record;
    my $pool_tier     = 1;
    my $pool_tier_ref = \$pool_tier;
    my $volume_args   = { 'volume_id' => undef, 'copy_id' => undef, 'tier_name' => undef,, 'count' => 0 };
    my $svcsn_node_name;
    my $out;
    my $fh;

    &message( "Remote Command: " . $cmd );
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

    while ( $line = <$fh> ) {
      chomp($line);
      printf CLIOUT ( "%s\n", $line ) if ( $debug_cliout );
      if    ( $line =~ /^__END__$/ )        { $flag = 0; debug_message( "End Of Data" );               next; }    # End of commands output
      elsif ( $line =~ /^__VOLUMEALL__$/ )  { $flag = 16; debug_message( "Get Volumes - Capacity Configuration" );   next; }    # Volume for capacity update
      elsif ( $line =~ /^\s*$/ )            { next; }
      #
      elsif ( $flag == 16 ) {    # Volumes for capacity update
        if ( $line eq "__VOLUMEALL_END__" ) {    # Record last line
          if ( $cfg_ref->{info}->{is_fs840} ) {
            my $record = $cfg_ref->{svc_vdsk}->{ $volume_args->{'volume_id'} };
            $record->{tier0_flash_mdisk_count}   = 1;
            $record->{tier0_flash_capacity}      = $record->{capacity};
            $record->{tier0_flash_free_capacity} = $record->{free_capacity};
          }
          next;
        }
        else {
          &GetVdiskAllDataCli( $volume_args, $line );
        }
      }
    }
    close($fh);

    &message( "Volumes for capacity update: Expected# " . scalar(@volume_capupd) . " - Found# " . $volume_args->{'count'} );

    if ( scalar(@volume_capupd) != $volume_args->{'count'} ) {
      &warning( "Volumes for capacity update: The number found volumes does not match the number of expected volumes")
    }
    # Checking the remaining time in the interval
    my $curr_time  = localtime(time);
    my $curr_epoch  = str2time($curr_time);
    if ( $cfg_ref->{svc_vdiskcap}->{'stime'} + ( $interval * 60 ) - $curr_epoch <= 60 ) {
      my $remain = $cfg_ref->{svc_vdiskcap}->{'stime'} + ( $interval * 60 ) - $curr_epoch;
      &message( "Volumes for capacity update: Remaining time in interval: " . $remain . " sec" );
      last;
    }
  }

  if ( $debug_cliout ) {
    if ( -e $dbg_out_conf_voldet_file ) {
      unlink( $dbg_out_conf_voldet_file ) or warning("Deleting file $dbg_out_conf_voldet_file failed.");
    }
    close( CLIOUT );
    rename( "${dbg_out_conf_voldet_file}.tmp", $dbg_out_conf_voldet_file );
    &message( "Rename debug cli output file to $dbg_out_conf_voldet_file" );
  }

  $run_stats{insert_datacli_capacity_script_end_time} = time();
}

sub InsertDataCliVolumeCopyUpdate {

  # List SE Volumes for capacity update
  #
  $run_stats{insert_datacli_volcopy_script_start_time} = time();
  $run_stats{num_volcopy} = 0;
  $run_stats{num_sevolcopy} = 0;
  $run_stats{num_voltier} = 0;
  $run_stats{num_voltiermdiskcount} = 0;

  my $line;
  my $delim = ",";
  my $cmd;
  if ($net_openssh) {
    $cmd = " ";
    if ( $codevrmn >= 8060000 ) {
      $cmd .= " echo __VOLCOPY__; svcinfo lsvdiskcopy -showhidden -bytes -delim " . $delim . "; echo __VOLCOPY_END__;";
      $cmd .= " echo __SEVOLCOPY__; svcinfo lssevdiskcopy -showhidden -bytes -delim " . $delim . "; echo __SEVOLCOPY_END__;";
      $cmd .= " echo __VOLTIERS__; svcinfo lsvdisktiers -showhidden -bytes -delim " . $delim . "; echo __VOLTIERS_END__;";
      $cmd .= " echo __MDISKMEMBR__; svcinfo lsmdisk -nohdr |while read id line; do echo MDISK_ID" . $delim . "\${id}; svcinfo lsmdiskmember -nohdr -bytes -delim " . $delim . " \${id};done;echo __MDISKMEMBR_END__;";
    }
    else {
      $cmd .= " echo __VOLCOPY__; svcinfo lsvdiskcopy -bytes -delim " . $delim . "; echo __VOLCOPY_END__;";
      $cmd .= " echo __SEVOLCOPY__; svcinfo lssevdiskcopy -bytes -delim " . $delim . "; echo __SEVOLCOPY_END__;";
    }
    $cmd .= " echo __END__;";
    $cmd .= " ";
  }
  else {
    $cmd = " \"";
    if ( $codevrmn >= 8060000 ) {
      $cmd .= " echo __VOLCOPY__; svcinfo lsvdiskcopy -showhidden -bytes -delim " . $delim . "; echo __VOLCOPY_END__;";
      $cmd .= " echo __SEVOLCOPY__; svcinfo lssevdiskcopy -showhidden -bytes -delim " . $delim . "; echo __SEVOLCOPY_END__;";
      $cmd .= " echo __VOLTIERS__; svcinfo lsvdisktiers -showhidden -bytes -delim " . $delim . "; echo __VOLTIERS_END__;";
      $cmd .= " echo __MDISKMEMBR__; svcinfo lsmdisk -nohdr |while read id line; do echo MDISK_ID" . $delim . "\\\${id}; svcinfo lsmdiskmember -nohdr -bytes -delim " . $delim . " \\\${id};done;echo __MDISKMEMBR_END__;";
    }
    else {
      $cmd .= " echo __VOLCOPY__; svcinfo lsvdiskcopy -bytes -delim " . $delim . "; echo __VOLCOPY_END__;";
      $cmd .= " echo __SEVOLCOPY__; svcinfo lssevdiskcopy -bytes -delim " . $delim . "; echo __SEVOLCOPY_END__;";
    }
    $cmd .= " echo __END__;";
    $cmd .= "\"";
  }

  # List of current konfiguration objects
  my @header;
  my $flag = 0;    # 0 ... End; 1 ... SE Volume;
  my $out;
  my $fh;
  my $debug_once = 0;
  my $mdisk_id;

  &message( "Remote Command: " . $cmd );
  if ( $debug_cliout ) {
    if ( -e "${dbg_out_conf_volcopy_file}.tmp" ) {
      unlink( "${dbg_out_conf_volcopy_file}.tmp" );
    }
    open( CLIOUT, ">${dbg_out_conf_volcopy_file}.tmp" ) or warning("Opening file ${dbg_out_conf_volcopy_file}.tmp failed.");
    &message( "Creating debug cli output file ${dbg_out_conf_volcopy_file}.tmp" );
  }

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

  while ( $line = <$fh> ) {
    chomp($line);
    printf CLIOUT ( "%s\n", $line ) if ( $debug_cliout );
    if    ( $line =~ /^__END__$/ )            { $flag = 0; debug_message( "End Of Data" );                      next; } # End of commands output
    elsif ( $line =~ /^__VOLCOPY_END__$/ )    {            debug_message( "Volume Copy End Of Data" );          next; } # End of Volume Copy commands output
    elsif ( $line =~ /^__VOLCOPY__$/ )        { $flag = 1; debug_message( "Get Volume Copy Configuration" );    next; } # Volume Copy Configuration
    elsif ( $line =~ /^__SEVOLCOPY_END__$/ )  {            debug_message( "SE Volume Copy End Of Data" );       next; } # End of SE Volume Copy commands output
    elsif ( $line =~ /^__SEVOLCOPY__$/ )      { $flag = 2; debug_message( "Get SE Volume Copy Configuration" ); next; } # SE Volume Copy Configuration
    elsif ( $line =~ /^__VOLTIERS_END__$/ )   {            debug_message( "Volume Tiers End Of Data" );         next; } # End of Volume Tiers commands output
    elsif ( $line =~ /^__VOLTIERS__$/ )       { $flag = 3; debug_message( "Get Volume Tiers Configuration" );   next; } # Volume Tiers Configuration
    elsif ( $line =~ /^__MDISKMEMBR_END__$/ ) {            debug_message( "Tier MDisk Count End Of Data" );     next; } # End of Tier MDisk Count commands output
    elsif ( $line =~ /^__MDISKMEMBR__$/ )     { $flag = 4; $debug_once = 1;
                                                           debug_message( "Set Tier MDisk Count for Volumes" ); next; } # Set Tier MDisk Count for Volumes
    elsif ( $line =~ /^CMMVC.*$/ )            { next; }
    elsif ( $line =~ /^\s*$/ )                { next; }
    #
    # lsvdiskcopy:   vdisk_id,vdisk_name,copy_id,status,sync,primary,mdisk_grp_id,mdisk_grp_name,capacity,type,se_copy,easy_tier,easy_tier_status,compressed_copy,parent_mdisk_grp_id,parent_mdisk_grp_name,encrypt,deduplicated_copy
    # lssevdiskcopy: vdisk_id,vdisk_name,copy_id,                    mdisk_grp_id,mdisk_grp_name,capacity,used_capacity,real_capacity,free_capacity,overallocation,autoexpand,warning,grainsize,se_copy,compressed_copy,uncompressed_used_capacity,parent_mdisk_grp_id,parent_mdisk_grp_name,encrypt,deduplicated_copy,used_capacity_before_reduction
    # lsvdisktiers:  vdisk_id,vdisk_name,copy_id,mdisk_grp_id,mdisk_grp_name,tier_scm_capacity,tier0_flash_capacity,tier1_flash_capacity,tier_enterprise_capacity,tier_nearline_capacity
    # lsmdiskmember <mdisk_id>: vdisk_id,copy_id
    elsif ( $flag == 1 ) {                    # Volumes Copy configuration update
      if ( $line =~ /^vdisk_id${delim}vdisk_name${delim}copy_id${delim}.*$/ ) {    # Volumes Copy configuration header
        @header = split( /$delim/, $line );
        debug_message( "Volumes Copy configuration header: " . $line );
        $debug_once = 1;
      }
      else {
        if ( $debug_once ) {
          debug_message( "Volumes Copy configuration input : " . $line );
          $debug_once = 0;
        }
        my %rec;
        @rec{@header} = split( /$delim/, $line );
        my $id = sprintf( "%04d", $rec{vdisk_id} );
        if ( not defined $cfg_ref->{svc_vdsk}->{ $id } ) {
          my %h;
          $cfg_ref->{svc_vdsk}->{ $id } = \%h;
        }
        SetVdiskCopyData( $cfg_ref->{svc_vdsk}->{ $id }, \%rec );
        $run_stats{num_sevolumes} += 1;
      }
    }
    elsif ( $flag == 2 ) {                    # SE Volumes Copy configuration update
      if ( $line =~ /^vdisk_id${delim}vdisk_name${delim}copy_id${delim}.*$/ ) {    # SE Volumes Copy configuration header
        @header = split( /$delim/, $line );
        debug_message( "SE Volumes Copy configuration header: " . $line );
        $debug_once = 1;
      }
      else {
        if ( $debug_once ) {
          debug_message( "SE Volumes Copy configuration input : " . $line );
          $debug_once = 0;
        }
        my %rec;
        @rec{@header} = split( /$delim/, $line );
        my $id = sprintf( "%04d", $rec{vdisk_id} );
        if ( not defined $cfg_ref->{svc_vdsk}->{ $id } ) {
          my %h;
          $cfg_ref->{svc_vdsk}->{ $id } = \%h;
        }
        SetSEVdiskCopyData( $cfg_ref->{svc_vdsk}->{ $id }, \%rec );
        $run_stats{num_volcopy} += 1;
      }
    }
    elsif ( $flag == 3 ) {                    # Volumes Tiers configuration update
      if ( $line =~ /^vdisk_id${delim}vdisk_name${delim}copy_id${delim}.*$/ ) {    # Volumes Tiers configuration header
        @header = split( /$delim/, $line );
        debug_message( "Volumes Tiers configuration header: " . $line );
        $debug_once = 1;
      }
      else {
        if ( $debug_once ) {
          debug_message( "Volumes Tiers configuration input : " . $line );
          $debug_once = 0;
        }
        my %rec;
        @rec{@header} = split( /$delim/, $line );
        my $id = sprintf( "%04d", $rec{vdisk_id} );
        if ( not defined $cfg_ref->{svc_vdsk}->{ $id } ) {
          my %h;
          $cfg_ref->{svc_vdsk}->{ $id } = \%h;
        }
        SetVdiskTierData( $cfg_ref->{svc_vdsk}->{ $id }, \%rec );
        $run_stats{num_voltier} += 1;
      }
    }
    elsif ( $flag == 4 ) {                    # Set Tier MDisk Count for Volumes
      if ( $line =~ /^MDISK_ID${delim}(\d+)$/ ) {    # MDisk ID
        $mdisk_id = sprintf( "%04d", $1 );
        debug_message( "MDisk ID: " . $mdisk_id ) if ( $debug_once );
      }
      else {
        if ( $debug_once ) {
          debug_message( "MDisk Member input : " . $line );
          $debug_once = 0;
        }
        my @a = split( /$delim/, $line );
        my $vdisk_id = sprintf( "%04d", $a[0] );
        my $copy_id = $a[1];
        if ( not defined $cfg_ref->{svc_vdsk}->{ $vdisk_id } ) {
          my %h;
          $cfg_ref->{svc_vdsk}->{ $vdisk_id } = \%h;
        }
        SetVdiskTierMdiskCount( $cfg_ref->{svc_mdsk}->{ $mdisk_id }, $cfg_ref->{svc_vdsk}->{ $vdisk_id }, $copy_id );
        $run_stats{num_voltiermdiskcount} += 1;
      }
    }
  }
  close($fh);

  if ( $debug_cliout ) {
    if ( -e $dbg_out_conf_volcopy_file ) {
      unlink( $dbg_out_conf_volcopy_file ) or warning("Deleting file $dbg_out_conf_volcopy_file failed.");
    }
    close( CLIOUT );
    rename( "${dbg_out_conf_volcopy_file}.tmp", $dbg_out_conf_volcopy_file );
    &message( "Rename debug cli output file to $dbg_out_conf_volcopy_file" );
  }

  $run_stats{insert_datacli_volcopy_script_end_time} = time();
}

sub SetVdiskCopyData {
  my $cfg = shift;
  my $rec = shift;

  my $copy = $rec->{copy_id};
  if ( not defined $copy ) {
    error("Copy ID is not defined. Vdisk copy record: \n" . Dumper( $rec ) . "\n", 1 );
    return 1;
  }

  # lsvdiskcopy:   vdisk_id,vdisk_name,copy_id,status,sync,primary,mdisk_grp_id,mdisk_grp_name,
  #                capacity,type,se_copy,easy_tier,easy_tier_status,compressed_copy,
  #                parent_mdisk_grp_id,parent_mdisk_grp_name,encrypt,deduplicated_copy
  foreach my $key ( keys( %{$rec} ) ) {
    if ( $key eq "vdisk_id" && not defined $cfg->{id} ) {
      $cfg->{id} = $rec->{vdisk_id};
    }
    elsif ( $key eq "vdisk_name" && not defined $cfg->{name} ) {
      $cfg->{name} = $rec->{vdisk_name};
    }
    else {
      $cfg->{ 'copy_' . $copy . '_' . $key } = $rec->{$key};
    }
  }
}

sub SetSEVdiskCopyData {
  my $cfg = shift;
  my $rec = shift;

  my $copy = $rec->{copy_id};
  if ( not defined $copy ) {
    error("Copy ID is not defined. SE Vdisk copy record: \n" . Dumper( $rec ) . "\n", 1 );
    return 1;
  }

  # lssevdiskcopy: vdisk_id,vdisk_name,copy_id,mdisk_grp_id,mdisk_grp_name,capacity,used_capacity,real_capacity,free_capacity,
  #                overallocation,autoexpand,warning,grainsize,se_copy,compressed_copy,uncompressed_used_capacity,
  #                parent_mdisk_grp_id,parent_mdisk_grp_name,encrypt,deduplicated_copy,used_capacity_before_reduction
  foreach my $key ( keys( %{$rec} ) ) {
    if ( $key eq "vdisk_id" ) {
      $cfg->{id} = $rec->{vdisk_id};
    }
    elsif ( $key eq "vdisk_name" ) {
      $cfg->{name} = $rec->{vdisk_name};
    }
    else {
      $cfg->{ 'copy_' . $copy . '_' . $key } = $rec->{$key};
    }
  }
}

sub SetVdiskTierData {
  my $cfg = shift;
  my $rec = shift;

  my $copy = $rec->{copy_id};
  if ( not defined $copy ) {
    error("Copy ID is not defined. Vdisk copy record: \n" . Dumper( $rec ) . "\n", 1 );
    return 1;
  }

  # lsvdisktiers:  vdisk_id,vdisk_name,copy_id,mdisk_grp_id,mdisk_grp_name,tier_scm_capacity,
  #                tier0_flash_capacity,tier1_flash_capacity,tier_enterprise_capacity,tier_nearline_capacity
  foreach my $key ( keys( %{$rec} ) ) {
    if ( $key eq "vdisk_id" && not defined $cfg->{id} ) {
      $cfg->{id} = $rec->{vdisk_id};
    }
    elsif ( $key eq "vdisk_name" && not defined $cfg->{name} ) {
      $cfg->{name} = $rec->{vdisk_name};
    }
    else {
      $cfg->{ 'copy_' . $copy . '_' . $key } = $rec->{$key};
    }
  }
}

sub SetVdiskTierMdiskCount {
  my $mdsk = shift;
  my $vdsk = shift;
  my $copy = shift;
  my $tier;

  if ( defined $mdsk->{tier} ) {
    $tier = TierName( $mdsk->{tier} );
    if ( not defined $vdsk->{ $tier . '_mdisk_count' } ) {
      $vdsk->{ $tier . '_mdisk_count' } = 0;
    }
    $vdsk->{ $tier . '_mdisk_count' } += 1;
  }
}

sub TierName {
  my $tier = shift;
  if ( $tier eq "tier_scm" ) {                                                               # set TIER scm
    return("tier_scm");
  }
  elsif ( $tier eq "generic_ssd" || $tier eq "ssd" || $tier eq "tier0_flash" ) {             # set TIER 0_flash
    return("tier0_flash");
  }
  elsif ( $tier eq "tier1_flash" ) {                                                         # set TIER 1_flash
    return("tier1_flash");
  }
  elsif ( $tier eq "generic_hdd" || $tier eq "enterprise" || $tier eq "tier_enterprise" ) {  # set TIER enterprise
    return("tier_enterprise");
  }
  elsif ( $tier eq "nearline" || $tier eq "tier_nearline" ) {                                # set TIER nearline
    return("tier_nearline");
  }
  else {                                                                                     # Unknown tier
    return("tier_UNKNOWN");
  }
}

sub InsertDataCliDetailsConfig {

  $run_stats{insert_datacli_details_script_start_time} = time();

  # Create micro script for storage CLI
  my $line;
  my $delim = ",";
  my $cmd;
  if ($net_openssh) {
    $cmd = " ";
    if ( $cfg_ref->{info}->{is_fs840} ) {
      $cmd .= " echo __FABRIC__; svcinfo lsfabric840 -delim " . $delim . ";";
    }
    else {
      $cmd .= " echo __FABRIC__; svcinfo lsfabric -delim " . $delim . ";";
    }
    $cmd .= " echo __HOST__; svcinfo lshost -nohdr |while read id line; do svcinfo lshost -delim " . $delim . " \${id};echo __HOST_END__;done;";
    $cmd .= " echo __DRIVEALL__; svcinfo lsdrive -nohdr |while read id line; do svcinfo lsdrive -bytes -delim " . $delim . " \${id}; echo __DRIVEALL_END__; done;";
    $cmd .= " echo __MDISK__; svcinfo lsmdisk -nohdr |while read id line; do svcinfo lsmdisk -bytes -delim " . $delim . " \${id};echo __MDISK_END__;done;";
    $cmd .= " echo __VDISKHOSTMAP__; svcinfo lshostvdiskmap -delim " . $delim . ";echo __VDISKHOSTMAP_END__;";
    if ( $codevrmn >= 8070000 ) {
      $cmd .= " echo __PARTALL__; svcinfo lspartition -nohdr |while read id line; do svcinfo lspartition -delim " . $delim . " \${id};echo __PARTALL_END__;done;";
    }
    if ( $codevrmn >= 8060000 ) {
      $cmd .= " echo __REPPOLALL__; svcinfo lsreplicationpolicy -nohdr |while read id line; do svcinfo lsreplicationpolicy -delim " . $delim . " \${id};echo __REPPOLALL_END__;done;";
      $cmd .= " echo __VOLGRPREPALL__; svcinfo lsvolumegroupreplication -nohdr |while read id line; do svcinfo lsvolumegroupreplication -delim " . $delim . " \${id}; echo __VOLGRPREPALL_END__;done;";
    }
    if ( $codevrmn >= 8050000 ) {
      $cmd .= " echo __VDISKANALYSIS__; svcinfo lsvdiskanalysis -bytes -delim " . $delim . ";";
    }
    $cmd .= " echo __END__;";
    $cmd .= " ";
  }
  else {
    $cmd = " \"";
    if ( $cfg_ref->{info}->{is_fs840} ) {
      $cmd .= " echo __FABRIC__; svcinfo lsfabric840 -delim " . $delim . ";";
    }
    else {
      $cmd .= " echo __FABRIC__; svcinfo lsfabric -delim " . $delim . ";";
    }
    $cmd .= " echo __HOST__; svcinfo lshost -nohdr |while read id line; do svcinfo lshost -nohdr -delim " . $delim . " \\\${id};echo __HOST_END__;done;";
    $cmd .= " echo __DRIVEALL__; svcinfo lsdrive -nohdr |while read id line; do svcinfo lsdrive -bytes -delim " . $delim . " \\\${id}; echo __DRIVEALL_END__; done;";
    $cmd .= " echo __MDISK__; svcinfo lsmdisk -nohdr |while read id line; do svcinfo lsmdisk -bytes -delim " . $delim . " \\\${id};echo __MDISK_END__;done;";
    $cmd .= " echo __VDISKHOSTMAP__; svcinfo lshostvdiskmap -delim " . $delim . ";echo __VDISKHOSTMAP_END__;";
    if ( $codevrmn >= 8070000 ) {
      $cmd .= " echo __PARTALL__; svcinfo lspartition -nohdr |while read id line; do svcinfo lspartition -delim " . $delim . " \\\${id};echo __PARTALL_END__;done;";
    }
    if ( $codevrmn >= 8060000 ) {
      $cmd .= " echo __REPPOLALL__; svcinfo lsreplicationpolicy -nohdr |while read id line; do svcinfo lsreplicationpolicy -delim " . $delim . " \\\${id};echo __REPPOLALL_END__;done;";
      $cmd .= " echo __VOLGRPREPALL__; svcinfo lsvolumegroupreplication -nohdr |while read id line; do svcinfo lsvolumegroupreplication -delim " . $delim . " \\\${id}; echo __VOLGRPREPALL_END__;done;";
    }
    if ( $codevrmn >= 8050000 ) {
      $cmd .= " echo __VDISKANALYSIS__; svcinfo lsvdiskanalysis -bytes -delim " . $delim . ";";
    }
    $cmd .= " echo __END__;";
    $cmd .= "\"";
  }

  # List of current konfiguration objects
  my %currcfg;
  my $currcfg_ref = \%currcfg;
  my @header;
  my $flag = 0;    # 0 ... End; 1 ... System; 2 ... Node;
  my $record;
  my $fh;

  message( "Remote Command: " . $cmd );
  if ( $debug_cliout ) {
    if ( -e "${dbg_out_conf_detcfg_file}.tmp" ) {
      unlink( "${dbg_out_conf_detcfg_file}.tmp" );
    }
    open( CLIOUT, ">${dbg_out_conf_detcfg_file}.tmp" ) or warning("Opening file ${dbg_out_conf_detcfg_file}.tmp failed.");
    &message( "Creating debug cli output file ${dbg_out_conf_detcfg_file}.tmp" );
  }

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

  while ( $line = <$fh> ) {
    chomp($line);
    printf CLIOUT ( "%s\n", $line ) if ( $debug_cliout );
    if    ( $line =~ /^__END__$/ )            { $flag = 0; debug_message( "End Of Data" );                      next; }    # End of commands output
    elsif ( $line =~ /^__HOST__$/ )           { $flag = 1; debug_message( "Get Host Detail Configuration" );    next; }    # Host details
    elsif ( $line =~ /^__VDISKHOSTMAP__$/ )   { $flag = 2; debug_message( "Get Vdisk to Host Mappings" );             }    # Host to VDisk Mappings
    elsif ( $line =~ /^__MDISK__$/ )          { $flag = 3; debug_message( "Get Mdisk Detail Configuration" );         }    # MDisk Details
    elsif ( $line =~ /^__FABRIC__$/ )         { $flag = 4; debug_message( "Get Fabric Configuration" );         next; }    # Fabric
    elsif ( $line =~ /^__DRIVEALL__$/ )       { $flag = 5; debug_message( "Get Drive Configuration" );          next; }    # Drive
    elsif ( $line =~ /^__PARTALL__$/ )        { $flag = 6; debug_message( "Get Partition Datails Configuration" );                 next; }    # Partition
    elsif ( $line =~ /^__REPPOLALL__$/ )      { $flag = 7; debug_message( "Get Replication Policy Details Configuration" );        next; }    # Replication Policy
    elsif ( $line =~ /^__VOLGRPREPALL__$/ )   { $flag = 8; debug_message( "Get Volume Group Replication Details Configuration" );  next; }    # Volume Group Replication
    elsif ( $line =~ /^__VDISKANALYSIS__$/ )  { $flag = 9; debug_message( "Get Vdisk thin provisioning and compression estimation analysis-report" );  next; }    # Volume thin provisioning and compression estimation analysis-report
    elsif ( $line =~ /^CMMVC.*$/ )            { next; }
    elsif ( $line =~ /^\s*$/ )                { next; }

    if ( $flag == 1 ) {                                             # Host
      if ( $line eq "__HOST_END__" ) {                                   # Record last line
        my $id = sprintf( "%04d", $record->{id} );
        $currcfg_ref->{svc_host}->{ $id } = 1;
        $cfg_ref->{svc_host}->{ $id }->{_sub_} = undef;
        $record = undef;
        next;
      }
      else {
        my @a = split( /$delim/, $line );
        if ( $a[0] eq "id" ) {                                            # Record first line ... init record
          my $id = sprintf( "%04d", $a[1] );
          if ( not defined $cfg_ref->{svc_host}->{ $id } ) {
            my %rec;
            $record = \%rec;
            $record->{id} = $a[1];
            $cfg_ref->{svc_host}->{ $id } = $record;
          }
          else {
            $record = $cfg_ref->{svc_host}->{ $id };
          }
        }
        else {                                                            # Record other line
          HostDataRecord( $record, \@a );
        }
      }
    }
    elsif ( $flag == 2 ) {                                            # Host to VDisk Mappings
      if ( $line eq "__VDISKHOSTMAP__" ) {                                # Record last line
        # Clear old data
        if ( defined $cfg_ref->{svc_vdiskhostmap} ) {
          $cfg_ref->{svc_vdiskhostmap} = undef;
        }
        next;
      }
      elsif ( $line eq "__VDISKHOSTMAP_END__" ) {                         # Record last line
        $record = undef;
        next;
      }
      elsif ( $line =~ /^id${delim}name${delim}SCSI_id${delim}.*$/ ) {    # Host to VDisk Mappings header
        @header = split( /$delim/, $line );
      }
      else {
        my %rec;
        @rec{@header} = split( /$delim/, $line );
        $rec{host_id} = $rec{id};
        delete( $rec{id} );
        $rec{vdisk_id} = sprintf( "%04d", $rec{vdisk_id} );
        $rec{vdisk_name} = $rec{name};
        delete( $rec{name} );
        push( @{$cfg_ref->{svc_vdiskhostmap}}, \%rec );
      }
    }
    elsif ( $flag == 3 ) {                                           # MDisk Details
      if ( $line eq "__MDISK_END__" ) {                                   # Record last line
        my $id = sprintf( "%04d", $record->{id} );
        $currcfg_ref->{svc_mdsk}->{ $id } = 1;
        $cfg_ref->{svc_mdsk}->{ $id }->{_sub_} = undef;
        $record = undef;
        next;
      }
      else {
        my @a = split( /$delim/, $line );
        if ( $a[0] eq "id" ) {                                            # Record first line ... init record
          my $id = sprintf( "%04d", $a[1] );
          if ( not defined $cfg_ref->{svc_mdsk}->{ $id } ) {
            my %rec;
            $record = \%rec;
            $record->{id} = $a[1];
            $cfg_ref->{svc_mdsk}->{ $id } = $record;
          }
          else {
            $record = $cfg_ref->{svc_mdsk}->{ $id };
          }
        }
        else {                                                            # Record other line
          $record->{ $a[0] } = $a[1];
        }
      }
    }
    elsif ( $flag == 4 ) {                                            # Fabric
      if ( $line =~ /^remote_wwpn${delim}remote_nportid${delim}.*$/ ) {    # header
        @header = split( /$delim/, $line );
        my @data;
        $cfg_ref->{svc_fabric} = \@data;
      }
      elsif ( $line =~ /^remote_uid${delim}local_uid${delim}.*$/ ) {       # header
        @header = split( /$delim/, $line );
        my @data;
        $cfg_ref->{svc_fabric} = \@data;
      }
      else {
        my %record;
        @record{@header} = split( /$delim/, $line );
        push( @{ $cfg_ref->{svc_fabric} }, \%record );
      }
    }
    elsif ( $flag == 5 ) {                                           # Drive
      if ( $line eq "__DRIVEALL_END__" ) {                                 # Record last line
        my $id = sprintf( "%04d", $record->{id} );
        $currcfg_ref->{svc_drive}->{ $id } = 1;
        $cfg_ref->{svc_drive}->{ $id }->{_sub_} = undef;
        $record = undef;
        next;
      }
      else {
        my @a = split( /$delim/, $line );
        if ( $a[0] eq "id" ) {                                             # Record first line ... init record
          my $id = sprintf( "%04d", $a[1] );
          if ( not defined $cfg_ref->{svc_drive}->{ $id } ) {
            my %rec;
            $record = \%rec;
            $record->{id} = $a[1];
            $cfg_ref->{svc_drive}->{ $id } = $record;
          }
          else {
            $record = $cfg_ref->{svc_drive}->{ $id };
          }
        }
        else {                                                             # Record other line
          $record->{ $a[0] } = $a[1];
        }
      }
    }
    elsif ( $flag == 6 ) {                                           # Storage Partition
      if ( $line eq "__PARTALL_END__" ) {                                 # Record last line
        my $id = sprintf( "%04d", $record->{id} );
        $currcfg_ref->{svc_part}->{ $id } = 1;
        $cfg_ref->{svc_part}->{ $id }->{_sub_} = undef;
        $record = undef;
        next;
      }
      else {
        my @a = split( /$delim/, $line );
        if ( $a[0] eq "id" ) {                                             # Record first line ... init record
          my $id = sprintf( "%04d", $a[1] );
          if ( not defined $cfg_ref->{svc_part}->{ $id } ) {
            my %rec;
            $record = \%rec;
            $record->{id} = $a[1];
            $cfg_ref->{svc_part}->{ $id } = $record;
          }
          else {
            $record = $cfg_ref->{svc_part}->{ $id };
          }
        }
        else {                                                             # Record other line
          $record->{ $a[0] } = $a[1];
        }
      }
    }
    elsif ( $flag == 7 ) {                                           # Replication Policy
      if ( $line eq "__REPPOLALL_END__" ) {                                 # Record last line
        my $id = sprintf( "%04d", $record->{id} );
        $currcfg_ref->{svc_reppol}->{ $id } = 1;
        $cfg_ref->{svc_reppol}->{ $id }->{_sub_} = undef;
        $record = undef;
        next;
      }
      else {
        my @a = split( /$delim/, $line );
        if ( $a[0] eq "id" ) {                                             # Record first line ... init record
          my $id = sprintf( "%04d", $a[1] );
          if ( not defined $cfg_ref->{svc_reppol}->{ $id } ) {
            my %rec;
            $record = \%rec;
            $record->{id} = $a[1];
            $cfg_ref->{svc_reppol}->{ $id } = $record;
          }
          else {
            $record = $cfg_ref->{svc_reppol}->{ $id };
          }
        }
        else {                                                             # Record other line
          $record->{ $a[0] } = $a[1];
        }
      }
    }
    elsif ( $flag == 8 ) {                                           # Volume Group Replication
      if ( $line eq "__VOLGRPREPALL_END__" ) {                                 # Record last line
        my $id = sprintf( "%04d", $record->{id} );
        $currcfg_ref->{svc_volgrprep}->{ $id } = 1;
        $cfg_ref->{svc_volgrprep}->{ $id }->{_sub_} = undef;
        $record = undef;
        next;
      }
      else {
        my @a = split( /$delim/, $line );
        if ( $a[0] eq "id" ) {                                             # Record first line ... init record
          my $id = sprintf( "%04d", $a[1] );
          if ( not defined $cfg_ref->{svc_volgrprep}->{ $id } ) {
            my %rec;
            $record = \%rec;
            $record->{id} = $a[1];
            $cfg_ref->{svc_volgrprep}->{ $id } = $record;
          }
          else {
            $record = $cfg_ref->{svc_volgrprep}->{ $id };
          }
        }
        else {                                                             # Record other line
          $record->{ $a[0] } = $a[1];
        }
      }
    }
    elsif ( $flag == 9 ) {                                           # Volume thin provisioning and compression estimation analysis-report
      # id name state analysis_time capacity thin_size thin_savings thin_savings_ratio compressed_size compression_savings compression_savings_ratio total_savings total_savings_ratio margin_of_error
      if ( $line =~ /^id${delim}name${delim}state${delim}analysis_time.*$/ ) {    # header
        @header = split( /$delim/, $line );
      }
      else {
        my %record;
        @record{@header} = split( /$delim/, $line );
        my $id = sprintf( "%04d", $record{id} );
        if ( defined $cfg_ref->{svc_vdskanalysis}->{$id} ) {
          # Update values
          while ( my ( $key, $val ) = each(%record) ) {
            $cfg_ref->{svc_vdskanalysis}->{$id}->{$key} = $val;
          }
        }
        else {
          $cfg_ref->{svc_vdskanalysis}->{$id} = \%record;
        }
        $currcfg_ref->{svc_vdskanalysis}->{$id} = 1;
      }
    }
  }

  close($fh);

  if ( $debug_cliout ) {
    if ( -e $dbg_out_conf_detcfg_file ) {
      unlink( $dbg_out_conf_detcfg_file ) or warning("Deleting file $dbg_out_conf_detcfg_file failed.");
    }
    close( CLIOUT );
    rename( "${dbg_out_conf_detcfg_file}.tmp", $dbg_out_conf_detcfg_file );
    &message( "Rename debug cli output file to $dbg_out_conf_detcfg_file" );
  }

  # Remove deleted objects in configuration data
  foreach $key ( keys( %{$cfg_ref} ) ) {
    if ( exists( $currcfg{$key} ) ) {
      my @reclist = keys( %{ $cfg_ref->{$key} } );
      foreach my $rec ( sort(@reclist) ) {
        if ( defined $currcfg_ref->{$key}->{$rec} && $currcfg_ref->{$key}->{$rec} == 1 ) {
          next;
        }
        else {
          &debug_message( "Remove deleted objects - " . $key . " - " . $rec );
          delete( $cfg_ref->{$key}->{$rec} );
        }
      }
    }
  }
  $run_stats{insert_datacli_details_script_end_time} = time();
}


sub HostDataRecord {
  my $record_ref = shift;
  my $row        = shift;

  if ( $row->[0] eq "WWPN" ) {
    if ( not defined $record_ref->{_sub_} ) {
      $record_ref->{_sub_} = "FC1";
    }
    else {
      if ( $record_ref->{_sub_} =~ /^FC(\d+)/ ) {
        my $i = $1 + 1;
        $record_ref->{_sub_} = "FC" . $i;
      }
    }
    $record_ref->{ $record_ref->{_sub_} . "_" . $row->[0] } = $row->[1];
  }
  elsif ( $row->[0] eq "iscsi_name" ) {
    if ( not defined $record_ref->{_sub_} ) {
      $record_ref->{_sub_} = "iscsi1";
    }
    else {
      if ( $record_ref->{_sub_} =~ /^iscsi(\d+)/ ) {
        my $i = $1 + 1;
        $record_ref->{_sub_} = "iscsi" . $i;
      }
    }
    $record_ref->{ $record_ref->{_sub_} . "_name" } = $row->[1];
  }
  elsif ( $row->[0] eq "node_logged_in_count" ) {
    $record_ref->{ $record_ref->{_sub_} . "_" . $row->[0] } = $row->[1];
  }
  elsif ( $row->[0] eq "state" ) {
    $record_ref->{ $record_ref->{_sub_} . "_" . $row->[0] } = $row->[1];
  }
  else {
    $record_ref->{ $row->[0] } = $row->[1];
  }
}


sub MDiskGroupDataRecord {
  my $record_ref = shift;
  my $tier       = shift;
  my $row        = shift;

  if ( $row->[0] eq "site_id" && !defined $row->[1] ) {
    $record_ref->{ $row->[0] } = "";
  }
  elsif ( $row->[0] eq "site_name" && !defined $row->[1] ) {
    $record_ref->{ $row->[0] } = "";
  }
  elsif ( defined $row->[0] && !defined $row->[1] ) {

    # Value is not set - suppress
    return;
  }
  elsif ( $row->[0] eq "tier" && $row->[1] eq "tier_scm" ) {                                                           # set TIER scm
    ${$tier} = "tier_scm";
    $record_ref->{tier_scm} = $row->[1];
  }
  elsif ( $row->[0] eq "tier" && $row->[1] eq "generic_ssd" || $row->[1] eq "ssd" || $row->[1] eq "tier0_flash" ) {    # set TIER 0_flash
    ${$tier} = "tier0_flash";
    $record_ref->{tier0_flash} = $row->[1];
  }
  elsif ( $row->[0] eq "tier" && $row->[1] eq "tier1_flash" ) {                                                        # set TIER 1_flash
    ${$tier} = "tier1_flash";
    $record_ref->{tier1_flash} = $row->[1];
  }
  elsif ( $row->[0] eq "tier" && $row->[1] eq "generic_hdd" || $row->[1] eq "enterprise" || $row->[1] eq "tier_enterprise" ) {    # set TIER enterprise
    ${$tier} = "tier_enterprise";
    $record_ref->{tier_enterprise} = $row->[1];
  }
  elsif ( $row->[0] eq "tier" && $row->[1] eq "nearline" || $row->[1] eq "tier_nearline" ) {                                      # set TIER nearline
    ${$tier} = "tier_nearline";
    $record_ref->{tier_nearline} = $row->[1];
  }
  elsif ( $row->[0] eq "tier_mdisk_count" ) {
    $record_ref->{ ${$tier} . "_mdisk_count" } = $row->[1];
  }
  elsif ( $row->[0] eq "tier_capacity" ) {
    $record_ref->{ ${$tier} . "_capacity" } = $row->[1];
  }
  elsif ( $row->[0] eq "tier_free_capacity" ) {
    $record_ref->{ ${$tier} . "_free_capacity" } = $row->[1];
  }
  else {
    $record_ref->{ $row->[0] } = $row->[1];
  }
}

sub GetVdiskAllDataCli {
  my $args = shift;    # volume_id, copy_id, tier_name
  my $line = shift;
  #
  my $delim = ",";
  my @a = split( /$delim/, $line );
  if ( $a[0] eq "id" ) {    # Record first line ... init record
    $args->{'volume_id'} = sprintf( "%04d", $a[1] );
    $args->{'copy_id'}   = undef;
    $args->{'tier_name'} = undef;
    $args->{'count'} += 1;
    debug_message( "Get Capacity Data of Volume: $args->{'volume_id'}".sprintf( "\t\t%5d", $args->{'count'}) );
  }
  else {
    my $record = $cfg_ref->{svc_vdsk}->{ $args->{'volume_id'} };
    if ( $a[0] eq "copy_id" ) {    # Record copy first line ... init record
      $args->{'copy_id'} = $a[1];
    }
    else {                         # Record other line
      if ( not defined $args->{'copy_id'} ) {
        $record->{ $a[0] } = $a[1];
      }
      else {
        # Volume Copy 0/1
        if ( $a[0] eq "tier" ) {

          # tier = tier0_flash	==>	copy_0_tier0_flash =	tier0_flash
          if ( $a[1] =~ /ssd/ || $a[1] =~ /tier0_flash/ ) {

            # SSD - TIER0-FLASH
            $args->{'tier_name'} = "tier0_flash";
            $record->{ 'copy_' . $args->{'copy_id'} . '_' . $args->{'tier_name'} } = $a[1];
          }
          elsif ( $a[1] =~ /tier1_flash/ ) {

            # HCF - TIER1-FLASH
            $args->{'tier_name'} = "tier1_flash";
            $record->{ 'copy_' . $args->{'copy_id'} . '_' . $args->{'tier_name'} } = $a[1];
          }
          elsif ( $a[1] =~ /tier_scm/ ) {

            # SCM
            $args->{'tier_name'} = "tier_scm";
            $record->{ 'copy_' . $args->{'copy_id'} . '_' . $args->{'tier_name'} } = $a[1];
          }
          elsif ( $a[1] =~ /enterprise/ || $a[1] =~ /hdd/ ) {

            # Enterprise
            $args->{'tier_name'} = "enterprise";
            $record->{ 'copy_' . $args->{'copy_id'} . '_' . $args->{'tier_name'} } = $a[1];
          }
          elsif ( $a[1] =~ /nearline/ || $a[1] =~ /Nearline/ ) {

            # Nearline
            $args->{'tier_name'} = "nearline";
            $record->{ 'copy_' . $args->{'copy_id'} . '_' . $args->{'tier_name'} } = $a[1];
          }
          else {
            &warning( "Unknown tiername " . $a[1] . "." );
            $args->{'tier_name'} = "tier_unknown";
          }
        }
        elsif ( $a[0] eq "tier_capacity" ) {
          $record->{ "copy_" . $args->{'copy_id'} . "_" . $args->{'tier_name'} . "_capacity" } = $a[1];
        }
        elsif ( $a[0] eq "mdisk_grp_id" ) {
          $record->{ "copy_" . $args->{'copy_id'} . "_" . $a[0] } = $a[1];
        }
        elsif ( $a[0] eq "mdisk_grp_name" ) {
          $record->{ "copy_" . $args->{'copy_id'} . "_" . $a[0] } = $a[1];
        }
        elsif ( $a[0] eq "used_capacity" ) {
          $record->{ "copy_" . $args->{'copy_id'} . "_" . $a[0] } = $a[1];
        }
        elsif ( $a[0] eq "real_capacity" ) {
          $record->{ "copy_" . $args->{'copy_id'} . "_" . $a[0] } = $a[1];
        }
        elsif ( $a[0] eq "free_capacity" ) {
          $record->{ "copy_" . $args->{'copy_id'} . "_" . $a[0] } = $a[1];
        }
        elsif ( $a[0] eq "se_copy" ) {
          $record->{ "copy_" . $args->{'copy_id'} . "_" . $a[0] } = $a[1];
        }
        elsif ( $a[0] eq "overallocation" ) {
          $record->{ "copy_" . $args->{'copy_id'} . "_" . $a[0] } = $a[1];
        }
        elsif ( $a[0] eq "compressed_copy" ) {
          $record->{ "copy_" . $args->{'copy_id'} . "_" . $a[0] } = $a[1];
        }
        elsif ( $a[0] eq "uncompressed_used_capacity" ) {
          $record->{ "copy_" . $args->{'copy_id'} . "_" . $a[0] } = $a[1];
        }
        elsif ( $a[0] eq "easy_tier" ) {
          $record->{ "copy_" . $args->{'copy_id'} . "_" . $a[0] } = $a[1];
        }
        elsif ( $a[0] eq "used_capacity_before_reduction" ) {
          $record->{ "copy_" . $args->{'copy_id'} . "_" . $a[0] } = $a[1];
        }
        else {
          $record->{ $a[0] } = $a[1];
        }
      }
    }
  }    ## if ( $a[0] eq "id" )
}

# -------------------------------------------------------------------------------------------------
# Insert XML

sub InsertDataXml {

  # Insert data from XML file
  &GetSystemDataXml();
  &GetNodeDataXml();
  &GetEnclosureDataXml();
  &GetPortfcDataXml();
  &GetDriveDataXml();
  &GetMdiskDataXml();
  &GetMdiskGrpDataXml();
  &GetVdiskDataXml();
  &GetVdiskHostMapDataXml();
  &GetHostDataXml();
  &GetRcrelDataXml();
  &GetFcmapDataXml();
  &GetFccgDataXml();

  # Get CLI Data
  my $line;
  my $delim = ",";
  my $cmd;
  if ($net_openssh) {
    $cmd = " ";
    $cmd .= " echo __EVENT__; svcinfo lseventlog -alert yes -fixed no -message no -monitoring no -expired no -order date -delim " . $delim . ";";
    $cmd .= " echo __AUDIT__; svcinfo catauditlog -delim " . $delim . ";";
    if ( $cfg_ref->{info}->{is_fs840} ) {
      $cmd .= " echo __FABRIC__; svcinfo lsfabric840 -delim " . $delim . ";";
    }
    else {
      $cmd .= " echo __FABRIC__; svcinfo lsfabric -delim " . $delim . ";";
    }
    if ( $codevrmn >= 8050000 ) {
      $cmd .= " echo __VDISKANALYSIS__; svcinfo lsvdiskanalysis -bytes -delim " . $delim . ";";
    }
    if ( $cfg_ref->{info}->{is_svc} ) {
      $cmd .= " echo __SVCSN__; svcinfo lsnode -nohdr | while read id name rest; do echo node_name:\$name;svcinfo lsnodevpd -delim " . $delim . " \$id|while read line;do [[ \$line = \*system_serial_number\* ]] && echo \$line;done;echo __LSNODEVPD_END__;done;";
    }
    $cmd .= " echo __END__;";
    $cmd .= " ";
  }
  else {
    $cmd = " \"";
    $cmd .= " echo __EVENT__; svcinfo lseventlog -alert yes -fixed no -message no -monitoring no -expired no -order date -delim " . $delim . ";";
    $cmd .= " echo __AUDIT__; svcinfo catauditlog -delim " . $delim . ";";
    if ( $cfg_ref->{info}->{is_fs840} ) {
      $cmd .= " echo __FABRIC__; svcinfo lsfabric840 -delim " . $delim . ";";
    }
    else {
      $cmd .= " echo __FABRIC__; svcinfo lsfabric -delim " . $delim . ";";
    }
    if ( $codevrmn >= 8050000 ) {
      $cmd .= " echo __VDISKANALYSIS__; svcinfo lsvdiskanalysis -bytes -delim " . $delim . ";";
    }
    if ( $cfg_ref->{info}->{is_svc} ) {
      $cmd .= " echo __SVCSN__; svcinfo lsnode -nohdr | while read id name rest; do echo node_name:\\\$name;svcinfo lsnodevpd -delim " . $delim . " \\\$id|while read line;do [[ \\\$line = \\\*system_serial_number\\\* ]] && echo \\\$line;done;echo __LSNODEVPD_END__;done;";
    }
    $cmd .= " echo __END__;";
    $cmd .= "\"";
  }

  # List of current konfiguration objects
  my %currcfg;
  my $currcfg_ref = \%currcfg;
  my @header;
  my $svcsn_node_name;
  my $flag = 0;    # 0 ... End; 1 ... Event; 2 ... Fabric;
  &message( "Remote Command: " . $cmd );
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

  while ( $line = <$fh> ) {
    chomp($line);
    if    ( $line =~ /^__END__$/ )    { $flag = 0; next; }    # End of commands output
    elsif ( $line =~ /^__EVENT__$/ )  { $flag = 1; next; }    # Event
    elsif ( $line =~ /^__FABRIC__$/ ) { $flag = 2; next; }    # Fabric
    elsif ( $line =~ /^__SVCSN__$/ )  { $flag = 3; next; }    # SVC G1 - system serial number
    elsif ( $line =~ /^__VDISKANALYSIS__$/ )  { $flag = 4; debug_message( "Get Vdisk thin provisioning and compression estimation analysis-report" );  next; }    # Volume thin provisioning and compression estimation analysis-report
    elsif ( $line =~ /^__AUDIT__$/ )          { $flag = 5; debug_message( "Get Auditlog List" );                                                       next; }    # Auditlog List
    elsif ( $line =~ /^CMMVC.*$/ )            { next; }
                                                              #
    if    ( $flag == 1 ) {                                    # Event
      if ( $line =~ /^sequence_number${delim}last_timestamp${delim}.*$/ ) {    # Event header
        @header = split( /$delim/, $line );
        debug_message( "Event header: " . $line );
      }
      else {
        my %record;
        @record{@header} = split( /$delim/, $line );
        my $id = sprintf( "%06d", $record{sequence_number} );
        if ( defined $cfg_ref->{svc_event}->{$id} ) {

          # Update values
          while ( my ( $key, $val ) = each(%record) ) {
            $cfg_ref->{svc_event}->{$id}->{$key} = $val;
          }
        }
        else {
        $cfg_ref->{svc_event}->{$id} = \%record;
        }
        $currcfg_ref->{svc_event}->{$id} = 1;
      }
    }
    elsif ( $flag == 2 ) {    # Fabric
      if ( $line =~ /^remote_wwpn${delim}remote_nportid${delim}.*$/ ) {    # header
        @header = split( /$delim/, $line );
        my @data;
        $cfg_ref->{svc_fabric} = \@data;
      }
      elsif ( $line =~ /^remote_uid${delim}local_uid${delim}.*$/ ) {       # header
        @header = split( /$delim/, $line );
        my @data;
        $cfg_ref->{svc_fabric} = \@data;
      }
      else {
        my %record;
        @record{@header} = split( /$delim/, $line );
        push( @{ $cfg_ref->{svc_fabric} }, \%record );
      }
    }
    elsif ( $flag == 3 ) {    # SVC G1 - system serial number
      if ( $line eq "__LSNODEVPD_END__" ) {    # Record last line
        next;
      }
      else {
        my @a = split( /$delim/, $line );
        if ( $a[0] eq "node_name" ) {          # Record ID
          $svcsn_node_name = $a[1];
        }
        if ( $a[0] eq "system_serial_number" ) {    # Save
          $cfg_ref->{svc_node}->{$svcsn_node_name}->{serial_number} = $a[1] if ( !defined $cfg_ref->{svc_node}->{$svcsn_node_name}->{serial_number} );
        }
        else {                                      # Record other line
          next;
        }
      }
    }
    elsif ( $flag == 4 ) {                                           # Volume thin provisioning and compression estimation analysis-report
      # id name state analysis_time capacity thin_size thin_savings thin_savings_ratio compressed_size compression_savings compression_savings_ratio total_savings total_savings_ratio margin_of_error
      if ( $line =~ /^id${delim}name${delim}state${delim}analysis_time.*$/ ) {    # header
        @header = split( /$delim/, $line );
      }
      else {
        my %record;
        @record{@header} = split( /$delim/, $line );
        my $id = sprintf( "%04d", $record{id} );
        if ( defined $cfg_ref->{svc_vdskanalysis}->{$id} ) {
          # Update values
          while ( my ( $key, $val ) = each(%record) ) {
            $cfg_ref->{svc_vdskanalysis}->{$id}->{$key} = $val;
          }
        }
        else {
          $cfg_ref->{svc_vdskanalysis}->{$id} = \%record;
        }
        $currcfg_ref->{svc_vdskanalysis}->{$id} = 1;
      }
    }
    elsif ( $flag == 5 ) {    # Audit
      # audit_seq_no,timestamp,cluster_user,challenge,source_panel,target_panel,ssh_ip_address,result,res_obj_id,action_cmd,origin,two_person_integrity_promoted,duration_ms
      if ( $line =~ /^audit_seq_no${delim}timestamp${delim}.*$/ ) {    # Audit header
        @header = split( /$delim/, $line );
        debug_message( "Audit header: " . $line );
      }
      else {
        my %record;
        @record{@header} = split( /$delim/, $line );
        my $id = sprintf( "%s_%06d", $record{timestamp}, $record{audit_seq_no} );
        if ( defined $cfg_ref->{svc_audit}->{$id} ) {

          # Update values
          while ( my ( $key, $val ) = each(%record) ) {
            $cfg_ref->{svc_audit}->{$id}->{$key} = $val;
          }
        }
        else {
          $cfg_ref->{svc_audit}->{$id} = \%record;
        }
        $currcfg_ref->{svc_audit}->{$id} = 1;
      }
    }
  }
  close($fh);
  # Remove deleted objects in configuration data
  foreach $key ( keys( %{$cfg_ref} ) ) {
    if ( exists( $currcfg{$key} ) ) {
      my @reclist = keys( %{ $cfg_ref->{$key} } );
      foreach my $rec ( sort(@reclist) ) {
        if ( defined $currcfg_ref->{$key}->{$rec} && $currcfg_ref->{$key}->{$rec} == 1 ) {
          next;
        }
        else {
          &debug_message( "Remove deleted objects - " . $key . " - " . $rec );
          delete( $cfg_ref->{$key}->{$rec} );
        }
      }
    }
  }
}

sub StoreData {
  #
  nstore( $cfg_ref, $tmp_conf_file ) or die("svcconfig.pl: Store data to file $tmp_conf_file failed.");
}

sub StoreDataXml {
  #
  nstore( $cfg_ref, $tmp_conf_full_file ) or die("svcconfig.pl: Store data to file $tmp_conf_full_file failed.");
}

sub RetriveData {
  if ( -r $dir . "/" . $tmp_conf_file ) {
    eval { $cfg_ref = retrieve( $dir . "/" . $tmp_conf_file ); };
    if ($@) {
      &message( $@ . __FILE__ . ":" . __LINE__ . " file:" . $dir . "/" . $tmp_conf_file );
      &message( "Retrieve data from file " . $dir . "/" . $tmp_conf_file . " failed." );
      system( "$cmd_rm -f " . $dir . "/" . $tmp_conf_file );
      $fullcfgflg = 1;
    }
    if ( !defined $cfg_ref ) {
      &message("Retrieve data from file $tmp_conf_file failed.");
      system( "$cmd_rm -f " . $dir . "/" . $tmp_conf_file );
      $fullcfgflg = 1;
    }
    elsif ( !scalar( %{$cfg_ref} ) ) {
      &message("Previous configuration data is not valid.");
      system( "$cmd_rm -f " . $dir . "/" . $tmp_conf_file );
      $fullcfgflg = 1;
    }
    elsif ( !defined $cfg_ref->{date}->{'fullcfg_epoch'} ) {
      &message("Full Config Epoch is not find in previous data.");
      $fullcfgflg = 1;
    }
    elsif ( $local_epoch - $cfg_ref->{date}->{'fullcfg_epoch'} >= $fullcfgint ) {
      $fullcfgflg = 1;
      &message( "Full Config Time = " . localtime( $cfg_ref->{date}->{'fullcfg_epoch'} ) . " - epoch = " . $cfg_ref->{date}->{'fullcfg_epoch'} );
      my $diff = $local_epoch - $cfg_ref->{date}->{'fullcfg_epoch'};
      &message( "Full Config Interval = " . $diff );
    }
    else {
      &message( "Full Config Time = " . localtime( $cfg_ref->{date}->{'fullcfg_epoch'} ) . " - epoch = " . $cfg_ref->{date}->{'fullcfg_epoch'} );
      my $diff = $local_epoch - $cfg_ref->{date}->{'fullcfg_epoch'};
      &message( "Full Config Interval = " . $diff );
    }
  }
  else {
    $fullcfgflg = 1;
    system( "$cmd_rm -f " . $dir . "/" . $tmp_conf_file );
  }
}

sub PrintData {
  #
  &message("Output file: ${out_conf_file}.tmp.");
  open( CONFOUT, ">${out_conf_file}.tmp" ) or die("Print data to file ${out_conf_file}.tmp failed.");
  &PrintSystemData();
  &PrintNodeData();
  &PrintEnclosureData();
  &PrintPortfcData();
  &PrintDriveData();
  &PrintMdiskData();
  &PrintMdiskGrpData();
  &PrintVdiskData();
  &PrintRcrelData();
  &PrintFcmapData();
  &PrintFccgData();
  &PrintVolSnapData();
  &PrintVolGrpSnapData();
  &PrintPartitionData;
  &PrintRepPolicyData();
  &PrintVolGrpRepData();

  #if ($fullcfgflg) {
    &PrintHostData() if ( $codevrmn < 6040000 || $codevrmn > 7010001 );
    &PrintFabricData();
    &PrintVdiskAnalysisData() if ( $codevrmn > 8050000 );
  #}
  # Capacity Statistics
  &PrintSystemCapacityStatistics();
  &PrintParentMDiskGroupCapacityStatistics();
  &PrintChildDiskGroupCapacityStatistics();
  &PrintVolumeCapacityStatistics();
  # Event Data
  &PrintEventData();
  &PrintAuditData();
  close(CONFOUT);
  &message("Rename output file to: ${out_conf_file}.");
  if ( not -f ${out_conf_file} . ".tmp" ) { return; }
  #my $ret = system( "$cmd_mv " . ${out_conf_file} . ".tmp " . ${out_conf_file} );
  my $ret = system( "$cmd_mv '${out_conf_file}.tmp' '${out_conf_file}'" );
  if ($ret) { error( "svcconfig.pl: Couldn't rename file " . ${tmp_conf_file} . ".tmp ." ); return; }
}

# -------------------------------------------------------------------------------------------------
# CLI

sub GetSystemDataCli {
  $cfg_ref->{info} = \%storage_info;
  if ( defined $cfg_ref->{svc_system}->{product_name} ) {
    my $isprod = &ProductName( $cfg_ref->{svc_system}->{product_name} );
    if ( defined $isprod ) {
      $cfg_ref->{info}->{$isprod} = 1;
      if ( $isprod eq "is_fs840" ) {

        # IBM FlashSystem 840/900
        $cfg_ref->{svc_system}->{ssd_tier_capacity}      = $cfg_ref->{svc_system}->{space_in_mdisk_grps};
        $cfg_ref->{svc_system}->{ssd_tier_free_capacity} = $cfg_ref->{svc_system}->{total_free_space};
        #
        $cfg_ref->{svc_system}->{enterprise_tier_capacity}      = "0.0GB";
        $cfg_ref->{svc_system}->{enterprise_tier_free_capacity} = "0.0GB";
        $cfg_ref->{svc_system}->{nearline_tier_capacity}        = "0.0GB";
        $cfg_ref->{svc_system}->{nearline_tier_free_capacity}   = "0.0GB";
        $cfg_ref->{svc_system}->{ssdnl_tier_capacity}           = "0.0GB";
        $cfg_ref->{svc_system}->{ssdnl_tier_free_capacity}      = "0.0GB";
      }
    }
  }
  if ($debug_full) {
    my $msg;
    my @a;
    foreach my $k ( sort( keys( %{ $cfg_ref->{'info'} } ) ) ) {
      push( @a, $k . "=" . $cfg_ref->{'info'}->{$k} );
    }
    message( "HW Type Info: " . join( ",", @a ) . "\n" );
  }
}

sub InitMdiskGrpRecord {
  my $c = shift;
  $c->{capacity}                          = 0;
  $c->{free_capacity}                     = 0;
  $c->{virtual_capacity}                  = 0;
  $c->{used_capacity}                     = 0;
  $c->{real_capacity}                     = 0;
  $c->{tier0_flash_mdisk_count}                = 0;
  $c->{tier0_flash_capacity}                   = 0;
  $c->{tier0_flash_free_capacity}              = 0;
  $c->{tier1_flash_mdisk_count}               = 0;
  $c->{tier1_flash_capacity}                  = 0;
  $c->{tier1_flash_free_capacity}             = 0;
  $c->{tier_scm_mdisk_count}              = 0;
  $c->{tier_scm_capacity}                 = 0;
  $c->{tier_scm_free_capacity}            = 0;
  $c->{tier_enterprise_mdisk_count}                = 0;
  $c->{tier_enterprise_capacity}                   = 0;
  $c->{tier_enterprise_free_capacity}              = 0;
  $c->{tier_nearline_mdisk_count}                = 0;
  $c->{tier_nearline_capacity}                   = 0;
  $c->{tier_nearline_free_capacity}              = 0;
  $c->{compression_active}                = "no";
  $c->{compression_virtual_capacity}      = 0;
  $c->{compression_compressed_capacity}   = 0;
  $c->{compression_uncompressed_capacity} = 0;
  $c->{extent_size}                       = 0;
  $c->{overallocation}                    = 0;
  $c->{warning}                           = 0;
  $c->{easy_tier}                         = "no";
  $c->{easy_tier_status}                  = "no";
  $c->{compression_active}                = "no";
  $c->{hw_compressed}                     = 'no';
  $c->{effective_used_capacity}           = 0;
  $c->{allocated_capacity}                = 0;
}

# -------------------------------------------------------------------------------------------------
# XML
sub GetSystemDataXml {
  my $p;
  foreach my $n ( @{$cfgdata} ) {
    if ( $n->{'type'} eq "cluster" ) {
      $p = $n->{'property'};
    }
  }
  my $tiername;
  my $tierunknown;
  foreach my $m ( @{$p} ) {
    if ( $m->{'name'} eq "tier" ) {
      if ( $m->{'value'} =~ /ssd/ || $m->{'value'} =~ /tier0_flash/ ) {
        $tiername = "tier0_flash";
      }
      elsif ( $m->{'value'} =~ /tier1_flash/ ) {
        $tiername = "tier1_flash";
      }
      elsif ( $m->{'value'} =~ /tier_scm/ ) {
        $tiername = "tier_scm";
      }
      elsif ( $m->{'value'} =~ /tier_enterprise/ || $m->{'value'} =~ /enterprise/ || $m->{'value'} =~ /hdd/ ) {
        $tiername = "tier_enterprise";
      }
      elsif ( $m->{'value'} =~ /tier_nearline/ || $m->{'value'} =~ /nearline/ || $m->{'value'} =~ /Nearline/ ) {
        $tiername = "tier_nearline";
      }
      else {
        $tierunknown = "Unknown tiername " . $m->{'value'} . ".";
        $tiername    = "tier_unknown";
      }
    }
    elsif ( $m->{'name'} eq "tier_capacity" ) {
      $cfg_ref->{svc_system}->{ $tiername . "_capacity" } = $m->{'value'};
    }
    elsif ( $m->{'name'} eq "tier_free_capacity" ) {
      $cfg_ref->{svc_system}->{ $tiername . "_free_capacity" } = $m->{'value'};
    }
    else {
      $cfg_ref->{svc_system}->{ $m->{'name'} } = $m->{'value'};
    }
  }
#
  if ( !defined $cfg_ref->{svc_system}->{tier_scm_capacity} )             { $cfg_ref->{svc_system}->{tier_scm_capacity}             = 0; }
  if ( !defined $cfg_ref->{svc_system}->{tier0_flash_capacity} )          { $cfg_ref->{svc_system}->{tier0_flash_capacity}          = 0; }
  if ( !defined $cfg_ref->{svc_system}->{tier1_flash_capacity} )          { $cfg_ref->{svc_system}->{tier1_flash_capacity}          = 0; }
  if ( !defined $cfg_ref->{svc_system}->{tier_enterprise_capacity} )      { $cfg_ref->{svc_system}->{tier_enterprise_capacity}      = 0; }
  if ( !defined $cfg_ref->{svc_system}->{tier_nearline_capacity} )        { $cfg_ref->{svc_system}->{tier_nearline_capacity}        = 0; }
#
  if ( !defined $cfg_ref->{svc_system}->{tier_scm_free_capacity} )        { $cfg_ref->{svc_system}->{tier_scm_free_capacity}        = 0; }
  if ( !defined $cfg_ref->{svc_system}->{tier0_flash_free_capacity} )     { $cfg_ref->{svc_system}->{tier0_flash_free_capacity}     = 0; }
  if ( !defined $cfg_ref->{svc_system}->{tier1_flash_free_capacity} )     { $cfg_ref->{svc_system}->{tier1_flash_free_capacity}     = 0; }
  if ( !defined $cfg_ref->{svc_system}->{tier_enterprise_free_capacity} ) { $cfg_ref->{svc_system}->{tier_enterprise_free_capacity} = 0; }
  if ( !defined $cfg_ref->{svc_system}->{tier_nearline_free_capacity} )   { $cfg_ref->{svc_system}->{tier_nearline_free_capacity}   = 0; }
  #
  if ( !defined $cfg_ref->{svc_system}->{tier_scm_compressed_data_used} )        { $cfg_ref->{svc_system}->{tier_scm_compressed_data_used}        = 0; }
  if ( !defined $cfg_ref->{svc_system}->{tier0_flash_compressed_data_used} )     { $cfg_ref->{svc_system}->{tier0_flash_compressed_data_used}     = 0; }
  if ( !defined $cfg_ref->{svc_system}->{tier1_flash_compressed_data_used} )     { $cfg_ref->{svc_system}->{tier1_flash_compressed_data_used}     = 0; }
  if ( !defined $cfg_ref->{svc_system}->{tier_enterprise_compressed_data_used} ) { $cfg_ref->{svc_system}->{tier_enterprise_compressed_data_used} = 0; }
  if ( !defined $cfg_ref->{svc_system}->{tier_nearline_compressed_data_used} )   { $cfg_ref->{svc_system}->{tier_nearline_compressed_data_used}   = 0; }
  #
  $cfg_ref->{info} = \%storage_info;
  if ( defined $cfg_ref->{svc_system}->{product_name} ) {
    my $isprod = &ProductName( $cfg_ref->{svc_system}->{product_name} );
    if ( defined $isprod ) {
      $cfg_ref->{info}->{$isprod} = 1;
      if ( $isprod eq "is_fs840" ) {
        # IBM FlashSystem 840/900
        $cfg_ref->{svc_system}->{tier0_flash_capacity}      = $cfg_ref->{svc_system}->{space_in_mdisk_grps};
        $cfg_ref->{svc_system}->{tier0_flash_free_capacity} = $cfg_ref->{svc_system}->{total_free_space};
      }
    }
  }
  else {
    if ($tierunknown) { &warning($tierunknown); }
  }
  if ($debug_full) {
    my $msg;
    my @a;
    foreach my $k ( sort( keys( %{ $cfg_ref->{'info'} } ) ) ) {
      push( @a, $k . "=" . $cfg_ref->{'info'}->{$k} );
    }
    message( "HW Type Info: " . join( ",", @a ) . "\n" );
  }
}

sub GetNodeDataXml {
  foreach my $n ( @{$cfgdata} ) {
    if ( $n->{'type'} eq "node" ) {
      my %record;
      foreach my $m ( @{ $n->{'property'} } ) {
        $record{ $m->{'name'} } = $m->{'value'};
      }
      $cfg_ref->{svc_node}->{ $record{name} } = \%record;
    }
  }
}

sub GetEnclosureDataXml {
  foreach my $n ( @{$cfgdata} ) {
    if ( $n->{'type'} eq "enclosure" ) {
      my %record;
      foreach my $m ( @{ $n->{'property'} } ) {
        $record{ $m->{'name'} } = $m->{'value'};
      }
      $cfg_ref->{svc_enclosure}->{ $record{id} } = \%record;
    }
  }
}

sub GetPortfcDataXml {
  foreach my $n ( @{$cfgdata} ) {
    if ( $n->{'type'} eq "portfc" ) {
      my %record;
      my $id;
      foreach my $m ( @{ $n->{'property'} } ) {
        $record{ $m->{'name'} } = $m->{'value'};
      }
      if ( length( $record{node_id} ) == 0 ) { next; }
      if ( $cfg_ref->{info}->{is_fs840} and defined $record{adapter_id} ) {
        $id = $record{node_name} . "_p" . sprintf( "%d", $record{adapter_id} ) . sprintf( "%d", $record{port_id} );
        my $interface_id = $record{node_name} . "_interface" . sprintf( "%d", $record{adapter_id} );
        if ( not defined $cfg_ref->{svc_interfacefc}->{$interface_id} ) {
          my %h;
          $h{name}                                     = $interface_id;
          $h{node_name}                                = $record{node_name};
          $h{canister_id}                              = $record{canister_id};
          $h{adapter_id}                               = $record{adapter_id};
          $cfg_ref->{svc_interfacefc}->{$interface_id} = \%h;
        }
      }
      else {
        $id = $record{node_name} . "_p" . sprintf( "%02d", $record{port_id} );
      }
      $cfg_ref->{svc_portfc}->{$id} = \%record;
    }
  }
}

sub GetDriveDataXml {
  foreach my $n ( @{$cfgdata} ) {
    if ( $n->{'type'} eq "drive" ) {
      my %record;
      foreach my $m ( @{ $n->{'property'} } ) {
        $record{ $m->{'name'} } = $m->{'value'};
      }
      my $id = sprintf( "%04d", $record{id} );
      $cfg_ref->{svc_drive}->{$id} = \%record;
    }
  }
}

sub GetMdiskDataXml {
  foreach my $n ( @{$cfgdata} ) {
    if ( $n->{'type'} eq "mdisk" ) {
      my %record;
      foreach my $m ( @{ $n->{'property'} } ) {
        $record{ $m->{'name'} } = $m->{'value'};
      }
      if ( $cfg_ref->{info}->{is_fs840} ) {
        $record{name}           = "array0";
        $record{tier}           = "ssd";
        $record{mdisk_grp_id}   = 0;
        $record{mdisk_grp_name} = "mdiskgrp0";
      }
      my $id = sprintf( "%04d", $record{id} );
      $cfg_ref->{svc_mdsk}->{$id} = \%record;
    }
  }
}

sub GetMdiskGrpDataXml {
  foreach my $n ( @{$cfgdata} ) {
    if ( $n->{'type'} eq "mdisk_grp" ) {
      my %record;
      my $tiername;
      foreach my $m ( @{ $n->{'property'} } ) {
        if ( $m->{'name'} eq "tier" ) {
          if ( $m->{'value'} =~ /ssd/ || $m->{'value'} =~ /tier0_flash/ ) {

            # SSD - TIER0-FLASH
            $tiername = "tier0_flash";
          }
          elsif ( $m->{'value'} =~ /tier1_flash/ ) {

            # HCF - TIER1-FLASH
            $tiername = "tier1_flash";
          }
          elsif ( $m->{'value'} =~ /tier_scm/ ) {

            # SCM
            $tiername = "tier_scm";
          }
          elsif ( $m->{'value'} =~ /enterprise/ || $m->{'value'} =~ /hdd/ ) {

            # Enterprise
            $tiername = "tier_enterprise";
          }
          elsif ( $m->{'value'} =~ /nearline/ || $m->{'value'} =~ /Nearline/ ) {

            # Nearline
            $tiername = "tier_nearline";
          }
          else {
            &warning( "Unknown tiername " . $m->{'value'} . "." );
            $tiername = "tier_unknown";
          }
          $record{$tiername} = $m->{'value'};
        }
        elsif ( $m->{'name'} eq "tier_mdisk_count" ) {
          $record{ $tiername . "_mdisk_count" } = $m->{'value'};
        }
        elsif ( $m->{'name'} eq "tier_capacity" ) {
          $record{ $tiername . "_capacity" } = $m->{'value'};
        }
        elsif ( $m->{'name'} eq "tier_free_capacity" ) {
          $record{ $tiername . "_free_capacity" } = $m->{'value'};
        }
        else {
          $record{ $m->{'name'} } = $m->{'value'};
        }
      }
      if ( not defined $record{easy_tier} )               { $record{easy_tier}               = "no"; }
      if ( not defined $record{easy_tier_status} )        { $record{easy_tier_status}        = "no"; }
      if ( not defined $record{compression_active} )      { $record{compression_active}      = "no"; }
      if ( not defined $record{extent_size} )             { $record{extent_size}             = 0; }
      if ( not defined $record{overallocation} )          { $record{overallocation}          = 0; }
      if ( not defined $record{warning} )                 { $record{warning}                 = 0; }
      if ( not defined $record{hw_compressed} )           { $record{hw_compressed}           = 'no'; }
      if ( not defined $record{effective_used_capacity} ) { $record{effective_used_capacity} = 0; }
      if ( not defined $record{allocated_capacity} )      { $record{allocated_capacity}      = 0; }

      if ( $cfg_ref->{info}->{is_fs840} ) {
        $record{tier0_flash_mdisk_count}   = 1;
        $record{tier0_flash_capacity}      = $record{capacity};
        $record{tier0_flash_free_capacity} = $record{free_capacity};
      }
      my $id = $record{name};
      $cfg_ref->{svc_pool}->{$id} = \%record;
    }
  }
}

sub GetVdiskDataXml {
  foreach my $n ( @{$cfgdata} ) {
    if ( $n->{'type'} eq "vdisk" ) {
      my %record;
      $record{'mdisk_grp_id'}   = "";
      $record{'mdisk_grp_name'} = "";

      #         foreach my $m ( @{$n->{'property'}} ) {
      #             $record{$m->{'name'}} = $m->{'value'};
      #         }
      #         my $id = sprintf("%04d",$record{id});
      #         $cfg_ref->{svc_vdsk}->{$id} = \%record;
      my $tiername;
      my $copyid = 0;
      my $copyflg = 0;
      foreach my $m ( @{ $n->{'property'} } ) {

        #$record{$m->{'name'}} = $m->{'value'};
        if ( $m->{'name'} eq "copy_id" ) {
          $copyid = $m->{'value'};
          $copyflg = 1;
        }
        elsif ( $copyflg ) {
          if ( $m->{'name'} eq "tier" ) {
            if ( $m->{'value'} =~ /ssd/ || $m->{'value'} =~ /tier0_flash/ ) {

              # SSD - TIER0-FLASH
              $tiername = "tier0_flash";
              $record{ "copy_" . $copyid . "_" . $tiername } = $m->{'value'};
            }
            elsif ( $m->{'value'} =~ /tier1_flash/ ) {

              # HCF - TIER1-FLASH
              $tiername = "tier1_flash";
              $record{ "copy_" . $copyid . "_" . $tiername } = $m->{'value'};
            }
            elsif ( $m->{'value'} =~ /tier_scm/ ) {

              # SCM
              $tiername = "tier_scm";
              $record{ "copy_" . $copyid . "_" . $tiername } = $m->{'value'};
            }
            elsif ( $m->{'value'} =~ /enterprise/ || $m->{'value'} =~ /hdd/ ) {

              # Enterprise
              $tiername = "tier_enterprise";
              $record{ "copy_" . $copyid . "_" . $tiername } = $m->{'value'};
            }
            elsif ( $m->{'value'} =~ /nearline/ || $m->{'value'} =~ /Nearline/ ) {

              # Nearline
              $tiername = "tier_nearline";
              $record{ "copy_" . $copyid . "_" . $tiername } = $m->{'value'};
            }
            else {
              &warning( "Unknown tiername " . $m->{'value'} . "." );
              $tiername = "tier_unknown";
            }
          }
          elsif ( $m->{'name'} eq "tier_capacity" ) {
            $record{ "copy_" . $copyid . "_" . $tiername . "_capacity" } = $m->{'value'};
          }
          elsif ( $m->{'name'} eq "mdisk_grp_id" ) {
            $record{ "copy_" . $copyid . "_" . $m->{'name'} } = $m->{'value'};
          }
          elsif ( $m->{'name'} eq "mdisk_grp_name" ) {
            $record{ "copy_" . $copyid . "_" . $m->{'name'} } = $m->{'value'};
          }
          elsif ( $m->{'name'} eq "used_capacity" ) {
            $record{ "copy_" . $copyid . "_" . $m->{'name'} } = $m->{'value'};
          }
          elsif ( $m->{'name'} eq "real_capacity" ) {
            $record{ "copy_" . $copyid . "_" . $m->{'name'} } = $m->{'value'};
          }
          elsif ( $m->{'name'} eq "free_capacity" ) {
            $record{ "copy_" . $copyid . "_" . $m->{'name'} } = $m->{'value'};
          }
          elsif ( $m->{'name'} eq "se_copy" ) {
            $record{ "copy_" . $copyid . "_" . $m->{'name'} } = $m->{'value'};
          }
          elsif ( $m->{'name'} eq "overallocation" ) {
            $record{ "copy_" . $copyid . "_" . $m->{'name'} } = $m->{'value'};
          }
          elsif ( $m->{'name'} eq "compressed_copy" ) {
            $record{ "copy_" . $copyid . "_" . $m->{'name'} } = $m->{'value'};
          }
          elsif ( $m->{'name'} eq "uncompressed_used_capacity" ) {
            $record{ "copy_" . $copyid . "_" . $m->{'name'} } = $m->{'value'};
          }
          elsif ( $m->{'name'} eq "easy_tier" ) {
            $record{ "copy_" . $copyid . "_" . $m->{'name'} } = $m->{'value'};
          }
          else {
            $record{ $m->{'name'} } = $m->{'value'};
          }
        }
        else {
          $record{ $m->{'name'} } = $m->{'value'};
        }
      }
      if ( $cfg_ref->{info}->{is_fs840} ) {
        $record{copy_0_tier0_flash_capacity} = $record{copy_0_real_capacity};
      }
      my $id = sprintf( "%04d", $record{id} );
      $cfg_ref->{svc_vdsk}->{$id} = \%record;

      #         $cfg{$id} = \%record;

    }
  }
}

sub GetFcmapDataXml {
  foreach my $n ( @{$cfgdata} ) {
    if ( $n->{'type'} eq "fcmap" ) {
      my %record;
      foreach my $m ( @{ $n->{'property'} } ) {
        $record{ $m->{'name'} } = $m->{'value'};
      }
      my $id = sprintf( "%04d", $record{id} );
      $cfg_ref->{svc_fcmap}->{$id} = \%record;
    }
  }
}

sub GetFccgDataXml {
  foreach my $n ( @{$cfgdata} ) {
    if ( $n->{'type'} eq "fcconsistgrp" ) {
      my %record;
      foreach my $m ( @{ $n->{'property'} } ) {
        $record{ $m->{'name'} } = $m->{'value'};
      }
      my $id = sprintf( "%04d", $record{id} );
      $cfg_ref->{svc_fccg}->{$id} = \%record;
    }
  }
}

sub GetRcrelDataXml {
  foreach my $n ( @{$cfgdata} ) {
    if ( $n->{'type'} eq "rcrelationship" ) {
      my %record;
      foreach my $m ( @{ $n->{'property'} } ) {
        $record{ $m->{'name'} } = $m->{'value'};
      }
      my $id = sprintf( "%04d", $record{id} );
      $cfg_ref->{svc_rcrel}->{$id} = \%record;
    }
  }
}

sub GetHostDataXml {
  foreach my $n ( @{$cfgdata} ) {
    if ( $n->{'type'} eq "host" ) {
      my %record;
      my $i = 0;
      foreach my $m ( @{ $n->{'property'} } ) {
        if ( $m->{'name'} eq "WWPN" ) {
          $i++;
          $record{ "FC" . $i . "_" . $m->{'name'} } = $m->{'value'};
        }
        elsif ( $m->{'name'} eq "node_logged_in_count" ) {
          $record{ "FC" . $i . "_" . $m->{'name'} } = $m->{'value'};
        }
        elsif ( $m->{'name'} eq "state" ) {
          $record{ "FC" . $i . "_" . $m->{'name'} } = $m->{'value'};
        }
        else {
          $record{ $m->{'name'} } = $m->{'value'};
        }
      }
      my $id = sprintf( "%04d", $record{id} );
      $cfg_ref->{svc_host}->{$id} = \%record;
    }
  }
}

sub GetVdiskHostMapDataXml {
  my @a;
  foreach my $n ( @{$cfgdata} ) {
    if ( $n->{'type'} eq "vdiskhostmap" ) {
      my %record;
      my $i = 0;
      foreach my $m ( @{ $n->{'property'} } ) {
        $record{ $m->{'name'} } = $m->{'value'};
      }
      my $id = sprintf( "%04d", $record{vdisk_id} );
      $record{vdisk_id} = $id;
      push( @a, \%record );
    }
  }
  $cfg_ref->{svc_vdiskhostmap} = \@a;
}

# -------------------------------------------------------------------------------------------------

sub PrintSystemData {
  print CONFOUT "\nConfiguration Data\n";
  print CONFOUT   "------------------\n";
  printf CONFOUT "\t%-40s\t%s\n", "Machine Name:                     ", $cfg_ref->{svc_system}->{name};
  printf CONFOUT "\t%-40s\t%s\n", "Machine Type-Model:               ", &MachineTypeModel;
  printf CONFOUT "\t%-40s\t%s\n", "Machine Serial:                   ", &MachineSerial;
  printf CONFOUT "\t%-40s\t%s\n", "Code Level:                       ", $cfg_ref->{svc_system}->{code_level};
  if ( defined $cfg_ref->{svc_system}->{'product_name'} ) {
    printf CONFOUT "\t%-40s\t%s\n", "Product Name:                   ", $cfg_ref->{svc_system}->{'product_name'};
  }
  printf CONFOUT "\t%-40s\t%s\n", "Topology:                         ", $cfg_ref->{svc_system}->{topology};
  printf CONFOUT "\t%-40s\t%s\n", "Topology Status:                  ", $cfg_ref->{svc_system}->{topology_status};
  printf CONFOUT "\t%-40s\t%s\n", "Layer:                            ", $cfg_ref->{svc_system}->{layer};


  print CONFOUT "\n";
  printf CONFOUT "\t%-40s\t%s\n", "Performance Statistic Status:     ", $cfg_ref->{svc_system}->{statistics_status};
  printf CONFOUT "\t%-40s\t%s\n", "Performance Statistic Frequency:  ", $cfg_ref->{svc_system}->{statistics_frequency};
  print CONFOUT "\n";
  printf CONFOUT "\t%-40s\t%s\n", "Date:                             ","";                                                        #, $cfg_ref->{date}->{'cfg_date'}, "\n";
  printf CONFOUT "\t%-40s\t%s\n", "Storage Timezone:                 ", $cfg_ref->{svc_system}->{'time_zone'};
  print CONFOUT "\n";
  printf CONFOUT "\t%-40s\t%s\n", "Total Drive Raw Capacity:         ", $cfg_ref->{svc_system}->{total_drive_raw_capacity};
  printf CONFOUT "\t%-40s\t%s\n", "Total Physical Capacity:          ", ( defined $cfg_ref->{svc_system}->{physical_capacity} )? $cfg_ref->{svc_system}->{physical_capacity} : "";
  printf CONFOUT "\t%-40s\t%s\n", "Total Physical Free Capacity:     ", ( defined $cfg_ref->{svc_system}->{physical_free_capacity} )? $cfg_ref->{svc_system}->{physical_free_capacity} : "";
  print CONFOUT "\n";
  printf CONFOUT "\t%-40s\t%s\n", "Total Mdisk Capacity:            ", $cfg_ref->{svc_system}->{total_mdisk_capacity};
  printf CONFOUT "\t%-40s\t%s\n", "Space in Pools:                  ", $cfg_ref->{svc_system}->{space_in_mdisk_grps};
  printf CONFOUT "\t%-40s\t%s\n", "Space Allocated to Volumes:      ", $cfg_ref->{svc_system}->{space_allocated_to_vdisks};
  print CONFOUT "\n";
  printf CONFOUT "\t%-40s\t%s\n", "Total Free_space:                ", $cfg_ref->{svc_system}->{total_free_space};
  printf CONFOUT "\t%-40s\t%s\n", "Total Used_capacity:             ", $cfg_ref->{svc_system}->{total_used_capacity};
  printf CONFOUT "\t%-40s\t%s\n", "Total Overallocation:            ", $cfg_ref->{svc_system}->{total_overallocation};
  printf CONFOUT "\t%-40s\t%s\n", "Total Volume Capacity:           ", $cfg_ref->{svc_system}->{total_vdisk_capacity};
  printf CONFOUT "\t%-40s\t%s\n", "Total Volumecopy Capacity:       ", $cfg_ref->{svc_system}->{total_vdiskcopy_capacity};
  printf CONFOUT "\t%-40s\t%s\n", "Total Allocated Extent Capacity: ", $cfg_ref->{svc_system}->{total_allocated_extent_capacity};
  print CONFOUT "\n";
  printf CONFOUT "\t%-40s\t%s\n", "Compression Active:              ", $cfg_ref->{svc_system}->{compression_active};
  printf CONFOUT "\t%-40s\t%s\n", "Compression Virtual Capacity:    ", $cfg_ref->{svc_system}->{compression_virtual_capacity};
  printf CONFOUT "\t%-40s\t%s\n", "Compression Uncompressed Capacity: ", $cfg_ref->{svc_system}->{compression_uncompressed_capacity};
  printf CONFOUT "\t%-40s\t%s\n", "Compression Compressed Capacity: ", $cfg_ref->{svc_system}->{compression_compressed_capacity};
  print CONFOUT "\n";
  printf CONFOUT "\t%-40s\t%s\n", "Used Capacity Before Reduction:  ", ( $cfg_ref->{svc_system}->{used_capacity_before_reduction} )? $cfg_ref->{svc_system}->{used_capacity_before_reduction} : "0.00MB";
  printf CONFOUT "\t%-40s\t%s\n", "Used Capacity After Reduction:   ", ( $cfg_ref->{svc_system}->{used_capacity_after_reduction} )? $cfg_ref->{svc_system}->{used_capacity_after_reduction} : "0.00MB";
  printf CONFOUT "\t%-40s\t%s\n", "Total Reclaimable Capacity:      ", ( $cfg_ref->{svc_system}->{total_reclaimable_capacity} )? $cfg_ref->{svc_system}->{total_reclaimable_capacity} : "0.00MB";
  printf CONFOUT "\t%-40s\t%s\n", "Total Overhead Capacity:         ", ( $cfg_ref->{svc_system}->{overhead_capacity} )? $cfg_ref->{svc_system}->{overhead_capacity} : "0.00MB";
  printf CONFOUT "\t%-40s\t%s\n", "Deduplication Capacity Saving:   ", ( $cfg_ref->{svc_system}->{deduplication_capacity_saving} )? $cfg_ref->{svc_system}->{deduplication_capacity_saving} : "0.00MB";
  print CONFOUT "\n";

  printf CONFOUT ( "\t%-30s\t%12s\t%12s\t%12s\t%12s\t%12s\n", "", "Storage     ", "Tier 0", "Tier 1", "Tier      ", "Tier    " );
  printf CONFOUT ( "\t%-30s\t%12s\t%12s\t%12s\t%12s\t%12s\n", "", "Class Memory", "Flash ", "Flash ", "Enterprise", "Nearline" );
  printf CONFOUT (
    "\t%-30s\t%12s\t%12s\t%12s\t%12s\t%12s\n",        "Tier Capacity:",
    $cfg_ref->{svc_system}->{tier_scm_capacity},    $cfg_ref->{svc_system}->{tier0_flash_capacity},
    $cfg_ref->{svc_system}->{tier1_flash_capacity}, $cfg_ref->{svc_system}->{tier_enterprise_capacity},
    $cfg_ref->{svc_system}->{tier_nearline_capacity}
    );
  printf CONFOUT (
    "\t%-30s\t%12s\t%12s\t%12s\t%12s\t%12s\n",             "Tier Free Capacity:",
    $cfg_ref->{svc_system}->{tier_scm_free_capacity},    $cfg_ref->{svc_system}->{tier0_flash_free_capacity},
    $cfg_ref->{svc_system}->{tier1_flash_free_capacity}, $cfg_ref->{svc_system}->{tier_enterprise_free_capacity},
    $cfg_ref->{svc_system}->{tier_nearline_free_capacity}
  );
  printf CONFOUT (
    "\t%-30s\t%12s\t%12s\t%12s\t%12s\t%12s\n",             "Compressed Used:",
    $cfg_ref->{svc_system}->{tier_scm_compressed_data_used},    $cfg_ref->{svc_system}->{tier0_flash_compressed_data_used},
    $cfg_ref->{svc_system}->{tier1_flash_compressed_data_used}, $cfg_ref->{svc_system}->{tier_enterprise_compressed_data_used},
    $cfg_ref->{svc_system}->{tier_nearline_compressed_data_used}
  );
  print CONFOUT "\n";
}

sub PrintNodeData {
  my $delim = ",";

  # Add product_mtm
  my @keylist = split( /,/, "id,name,UPS_serial_number,WWNN,status,IO_group_id,IO_group_name,config_node,UPS_unique_id,hardware,iscsi_name,iscsi_alias,panel_name,enclosure_id,canister_id,product_mtm,enclosure_serial_number" );
  my $hdrline = join( $delim, @keylist );

  print CONFOUT "\nNode Level Configuration\n";
  print CONFOUT   "------------------------\n";
  print CONFOUT $hdrline, "\n";

  my @reclist = keys( %{ $cfg_ref->{svc_node} } );
  foreach my $rec ( sort(@reclist) ) {
    my @a;
    foreach my $key (@keylist) {
      if ( defined $cfg_ref->{svc_node}->{$rec}->{$key} ) {
        push( @a, $cfg_ref->{svc_node}->{$rec}->{$key} );
      }
      else {
        push( @a, "" );
      }
    }
    print CONFOUT join( $delim, @a ), "\n";
  }
  print CONFOUT "\n";
}

sub MachineTypeModel {
  my @a;
  if ( defined $cfg_ref->{svc_enclosure} ) {
    my @reclist = keys( %{ $cfg_ref->{svc_enclosure} } );
    foreach my $rec ( sort(@reclist) ) {
      if ( $cfg_ref->{svc_enclosure}->{$rec}->{type} eq "control" ) {
        push( @a, $cfg_ref->{svc_enclosure}->{$rec}->{product_MTM} );
      }
    }
  }
  else {
    my @reclist = keys( %{ $cfg_ref->{svc_node} } );
    foreach my $rec ( sort(@reclist) ) {
      if ( defined $cfg_ref->{svc_node}->{$rec}->{product_mtm} ) {
        push( @a, $cfg_ref->{svc_node}->{$rec}->{product_mtm} );
      }
      else {
        push( @a, "2145-" . $cfg_ref->{svc_node}->{$rec}->{hardware} );
      }

    }
  }
  return ( join( ",", @a ) );
}

sub MachineSerial {
  my @a;
  if ( defined $cfg_ref->{svc_enclosure} ) {
    my @reclist = keys( %{ $cfg_ref->{svc_enclosure} } );
    foreach my $rec ( sort(@reclist) ) {
      if ( $cfg_ref->{svc_enclosure}->{$rec}->{type} eq "control" ) {
        push( @a, $cfg_ref->{svc_enclosure}->{$rec}->{serial_number} );
      }
    }
  }
  else {
    my @reclist = keys( %{ $cfg_ref->{svc_node} } );
    foreach my $rec ( sort(@reclist) ) {
      if ( defined $cfg_ref->{svc_node}->{$rec}->{serial_number} ) {
        push( @a, $cfg_ref->{svc_node}->{$rec}->{serial_number} );
      }
      elsif ( defined $cfg_ref->{svc_node}->{$rec}->{enclosure_serial_number} ) {
        push( @a, $cfg_ref->{svc_node}->{$rec}->{enclosure_serial_number} );
      }
    }
  }
  if (@a) {
    return ( join( ",", @a ) );
  }
  else {
    return;
  }
}

sub PrintEnclosureData {
  if ( not defined $cfg_ref->{svc_enclosure} ) { return; }
  my $delim   = ",";
  my @keylist = split( /,/, "id,status,type,managed,IO_group_id,IO_group_name,product_MTM,serial_number,total_canisters,online_canisters,total_PSUs,online_PSUs,drive_slots,machine_part_number" );
  my $hdrline = join( $delim, @keylist );

  print CONFOUT "\nEnclosure Level Configuration(V7000 Series)\n";
  print CONFOUT "-------------------------------------------\n";
  print CONFOUT $hdrline, "\n";

  my @reclist = keys( %{ $cfg_ref->{svc_enclosure} } );
  foreach my $rec ( sort(@reclist) ) {
    my @a;
    foreach my $key (@keylist) {
      if ( defined $cfg_ref->{svc_enclosure}->{$rec}->{$key} ) {
        push( @a, $cfg_ref->{svc_enclosure}->{$rec}->{$key} );
      }
      else {
        push( @a, "" );
      }
    }
    print CONFOUT join( $delim, @a ), "\n";
  }
  print CONFOUT "\n";
}

sub PrintPortfcData {
  my $delim = ",";
  my @keylist;
  if ( $cfg_ref->{'info'}->{'is_fs840'} ) {
    @keylist = split( /,/, "id,adapter_id,port_id,type,port_speed,node_id,node_name,WWPN,nportid,status,attachment" );
  }
  else {
    @keylist = split( /,/, "id,fc_io_port_id,port_id,type,port_speed,node_id,node_name,WWPN,nportid,status,attachment" );
  }
  my $hdrline = join( $delim, @keylist );

  print CONFOUT "\nPort Level Configuration - Fibre Channel Ports\n";
  print CONFOUT "-----------------------------------------------\n";
  print CONFOUT "port_name", $delim, $hdrline, "\n";

  my @reclist = keys( %{ $cfg_ref->{svc_portfc} } );
  foreach my $rec ( sort(@reclist) ) {
    my @a;
    push( @a, $rec );
    foreach my $key (@keylist) {
      if ( defined $cfg_ref->{svc_portfc}->{$rec}->{$key} ) {
        push( @a, $cfg_ref->{svc_portfc}->{$rec}->{$key} );
      }
      else {
        push( @a, "" );
      }
    }
    print CONFOUT join( $delim, @a ), "\n";
  }
  print CONFOUT "\n";
}

sub PrintDriveData {
  my $delim   = ",";
  my @keylist = split( /,/, "id,status,error_sequence_number,use,tech_type,capacity,mdisk_id,mdisk_name,member_id,enclosure_id,slot_id,node_id,node_name,transport_protocol,compressed,physical_capacity,physical_used_capacity,effective_used_capacity" );
  my $hdrline = join( $delim, @keylist );

  print CONFOUT "\nDrive Level Configuration\n";
  print CONFOUT "------------------------\n";
  print CONFOUT "drive_id", $delim, $hdrline, "\n";

  my @reclist = keys( %{ $cfg_ref->{svc_drive} } );
  foreach my $rec ( sort(@reclist) ) {
    my @a;
    push( @a, $rec );
    foreach my $key (@keylist) {
      if ( defined $cfg_ref->{svc_drive}->{$rec}->{$key} ) {
        push( @a, $cfg_ref->{svc_drive}->{$rec}->{$key} );
      }
      else {
        push( @a, "" );
      }
    }
    print CONFOUT join( $delim, @a ), "\n";
  }
  print CONFOUT "\n";
}

sub PrintMdiskData {
  my $delim   = ",";
  my @keylist = split( /,/, "id,name,status,mode,mdisk_grp_id,mdisk_grp_name,capacity,ctrl_LUN_#,controller_name,UID,tier,physical_capacity,physical_free_capacity,allocated_capacity,effective_used_capacity,dedupe,over_provisioned,hw_compressed," );
  my $hdrline = join( $delim, @keylist );

  print CONFOUT "\nManaged Disk Level Configuration\n";
  print CONFOUT "------------------------\n";
  print CONFOUT "mdisk_id", $delim, $hdrline, "\n";

  my @reclist = keys( %{ $cfg_ref->{svc_mdsk} } );
  foreach my $rec ( sort(@reclist) ) {
    my @a;
    push( @a, $rec );
    foreach my $key (@keylist) {
      if ( defined $cfg_ref->{svc_mdsk}->{$rec}->{$key} ) {
        push( @a, $cfg_ref->{svc_mdsk}->{$rec}->{$key} );
      }
      else {
        push( @a, "" );
      }
    }
    print CONFOUT join( $delim, @a ), "\n";
  }
  print CONFOUT "\n";
}

sub PrintMdiskGrpData {
  my $delim   = ",";
  my @keylist = split( /,/, "name,id,status,mdisk_count,vdisk_count,capacity,extent_size,free_capacity,virtual_capacity,used_capacity,real_capacity,overallocation,warning,easy_tier,easy_tier_status,compression_active,compression_virtual_capacity,compression_compressed_capacity,compression_uncompressed_capacity,parent_mdisk_grp_name,child_mdisk_grp_count,child_mdisk_grp_capacity,type,reclaimable_capacity,physical_capacity,physical_free_capacity,effective_used_capacity,hw_compressed" );
  my $hdrline = join( $delim, @keylist );

  print CONFOUT "\nPool Level Configuration\n";
  print CONFOUT "------------------------\n";
  print CONFOUT $hdrline, "\n";

  my @reclist = keys( %{ $cfg_ref->{svc_pool} } );
  foreach my $rec ( sort(@reclist) ) {
    my @a;
    foreach my $key (@keylist) {
      if ( defined $cfg_ref->{svc_pool}->{$rec}->{$key} ) {
        push( @a, $cfg_ref->{svc_pool}->{$rec}->{$key} );
      }
      else {
        push( @a, "" );
      }
    }
    print CONFOUT join( $delim, @a ), "\n";
  }
  print CONFOUT "\n";
}

sub PrintVdiskData {
  my $delim   = ",";
  my @keylist = split( /,/, "id,name,IO_group_id,IO_group_name,status,mdisk_grp_id,mdisk_grp_name,capacity,type,FC_id,FC_name,RC_id,RC_name,vdisk_UID,fc_map_count,copy_count,fast_write_state,se_copy_count,RC_change,compressed_copy_count,volume_group_id,volume_group_name,host_mappable,is_snapshot,snapshot_count,is_safeguarded_snapshot,safeguarded_snapshot_count,volume_type,replication_mode,fc_tgt_volume_type" );
  my $hdrline = join( $delim, @keylist );

  print CONFOUT "\nVolume Level Configuration\n";
  print CONFOUT "--------------------------\n";
  print CONFOUT "volume_id", $delim, $hdrline, "\n";

  my @reclist = keys( %{ $cfg_ref->{svc_vdsk} } );
  foreach my $rec ( sort(@reclist) ) {
    # Suppress Snapshot Volumes
    if ( defined $cfg_ref->{svc_vdsk}->{$rec}->{'is_snapshot'} && $cfg_ref->{svc_vdsk}->{$rec}->{'is_snapshot'} eq "yes" ) { next; }
    # Suppress FC target snapshot Volumes
    if ( $nofcsnapshot && defined $cfg_ref->{svc_vdsk}->{$rec}->{'fc_tgt_volume_type'} && $cfg_ref->{svc_vdsk}->{$rec}->{'fc_tgt_volume_type'} eq "snapshot" ) { next; }
    my @a;
    push( @a, $rec );
    foreach my $key (@keylist) {
      if ( $key eq "mdisk_grp_id" or $key eq "mdisk_grp_name" ) {
        my @b;
        if ( not defined $cfg_ref->{svc_vdsk}->{$rec}->{$key} ) {
          if ( defined $cfg_ref->{svc_vdsk}->{$rec}->{ "copy_0_" . $key } ) {
            push( @b, $cfg_ref->{svc_vdsk}->{$rec}->{ "copy_0_" . $key } );
          }
          if ( defined $cfg_ref->{svc_vdsk}->{$rec}->{ "copy_1_" . $key } ) {
            push( @b, $cfg_ref->{svc_vdsk}->{$rec}->{ "copy_1_" . $key } );
          }
          if ( scalar(@b) ) {
            push( @a, join( " ", @b ) );
          }
          else {
            push( @a, "" );
          }
        }
        elsif ( $cfg_ref->{svc_vdsk}->{$rec}->{$key} eq "many" ) {
          if ( defined $cfg_ref->{svc_vdsk}->{$rec}->{ "copy_0_" . $key } ) {
            push( @b, $cfg_ref->{svc_vdsk}->{$rec}->{ "copy_0_" . $key } );
          }
          if ( defined $cfg_ref->{svc_vdsk}->{$rec}->{ "copy_1_" . $key } ) {
            push( @b, $cfg_ref->{svc_vdsk}->{$rec}->{ "copy_1_" . $key } );
          }
          if ( scalar(@b) ) {
            push( @a, join( " ", @b ) );
          }
          else {
            push( @a, "" );
          }
        }
        else {
          push( @a, $cfg_ref->{svc_vdsk}->{$rec}->{$key} );
        }
      }
      elsif ( defined $cfg_ref->{svc_vdsk}->{$rec}->{$key} ) {
        push( @a, $cfg_ref->{svc_vdsk}->{$rec}->{$key} );
      }
      else {
        push( @a, "" );
      }
    }
    print CONFOUT join( $delim, @a ), "\n";
  }
  print CONFOUT "\n";
}

sub PrintHostData {
  my $delim   = ",";
  my @keylist = split( /,/, "id,name,port_count,iogrp_count,status" );
  my $hdrline = join( $delim, @keylist ) . $delim . "IQN WWPN" . $delim . "Volume IDs" . $delim . "Volume Names" . $delim . "host_cluster_id" . $delim . "host_cluster_name";

  print CONFOUT "\nHost Level Configuration\n";
  print CONFOUT   "------------------------\n";
  print CONFOUT "host_id", $delim, $hdrline, "\n";

  my @reclist = keys( %{ $cfg_ref->{svc_host} } );
  foreach my $rec ( sort(@reclist) ) {
    my @a;
    my @w;
    my @d;
    my @n;
    push( @a, $rec );
    foreach my $key (@keylist) {
      if ( defined $cfg_ref->{svc_host}->{$rec}->{$key} ) {
        push( @a, $cfg_ref->{svc_host}->{$rec}->{$key} );
      }
      else {
        push( @a, "" );
      }
    }

    # Add IQN and WWPNs
    my $i = 0;
    while ( $i < $cfg_ref->{svc_host}->{$rec}->{port_count} ) {
      $i++;
      if ( $cfg_ref->{svc_host}->{$rec}->{'iscsi_name'} ) {
        push( @w, $cfg_ref->{svc_host}->{$rec}->{'iscsi_name'} );
      }
      elsif ( $cfg_ref->{svc_host}->{$rec}->{ "FC" . $i . "_WWPN" } ) {
        push( @w, $cfg_ref->{svc_host}->{$rec}->{ "FC" . $i . "_WWPN" } );
      }
    }
    push( @a, join( " ", @w ) );

    # Add Vdisk IDs
    foreach my $map ( @{ $cfg_ref->{svc_vdiskhostmap} } ) {
      if ( $cfg_ref->{svc_host}->{$rec}->{'id'} eq $map->{'host_id'} ) {
        push( @d, $map->{'vdisk_id'} );
      }
    }
    @d = sort(@d);
    push( @a, join( " ", @d ) );

    # Add Vdisk Names
    foreach my $id (@d) {
      $id = sprintf( "%04d", $id );
      push( @n, $cfg_ref->{svc_vdsk}->{$id}->{'name'} );
    }
    push( @a, join( " ", @n ) );

    # Add Host Cluster
    if ( defined $cfg_ref->{svc_host}->{$rec}->{'host_cluster_id'} ) {
      push( @a, $cfg_ref->{svc_host}->{$rec}->{'host_cluster_id'}, $cfg_ref->{svc_host}->{$rec}->{'host_cluster_name'} );
    }
    else {
      push( @a, "", "" );
    }

    print CONFOUT join( $delim, @a ), "\n";
  }
  print CONFOUT "\n";
}

sub PrintRcrelData {
  my $delim   = ",";
  my @keylist = split( /,/, "id,name,master_cluster_id,master_cluster_name,master_vdisk_id,master_vdisk_name,aux_cluster_id,aux_cluster_name,aux_vdisk_id,aux_vdisk_name,primary,consistency_group_id,consistency_group_name,state,bg_copy_priority,progress,copy_type,cycling_mode,freeze_time" );
  my $hdrline = join( $delim, @keylist );

  print CONFOUT "\nRC Relationship Level Configuration\n";
  print CONFOUT "------------------------\n";
  print CONFOUT $hdrline, "\n";

  my @reclist = keys( %{ $cfg_ref->{svc_rcrel} } );
  foreach my $rec ( sort(@reclist) ) {
    my @a;
    foreach my $key (@keylist) {
      if ( defined $cfg_ref->{svc_rcrel}->{$rec}->{$key} ) {
        push( @a, $cfg_ref->{svc_rcrel}->{$rec}->{$key} );
      }
      else {
        push( @a, "" );
      }
    }
    print CONFOUT join( $delim, @a ), "\n";
  }
  print CONFOUT "\n";
}

sub PrintFccgData {
  my $delim   = ",";
  my @keylist = split( /,/, "id,name,fcmap_count,status,progress,start_time,size_mismatch,written_capacity" );
  my $hdrline = join( $delim, @keylist );

  print CONFOUT "\nFC Consistency Group Level Configuration\n";
  print CONFOUT "----------------------------------------\n";
  print CONFOUT $hdrline, "\n";

  my @reclist = keys( %{ $cfg_ref->{svc_fccg} } );
  foreach my $rec ( sort(@reclist) ) {
    my @a;

    foreach my $key (@keylist) {
      if ( defined $cfg_ref->{svc_fccg}->{$rec}->{$key} ) {
        push( @a, $cfg_ref->{svc_fccg}->{$rec}->{$key} );
      }
      else {
        push( @a, "" );
      }
    }
    print CONFOUT join( $delim, @a ), "\n";
  }
  print CONFOUT "\n";
}

sub PrintFcmapData {
  my $delim   = ",";
  my @keylist = split( /,/, "id,name,source_vdisk_id,source_vdisk_name,target_vdisk_id,target_vdisk_name,group_id,group_name,status,progress,copy_rate,clean_progress,incremental,partner_FC_id,partner_FC_name,restoring,start_time,rc_controlled,written_capacity" );
  my $hdrline = join( $delim, @keylist );

  print CONFOUT "\nFC Map Level Configuration\n";
  print CONFOUT "------------------------\n";
  print CONFOUT $hdrline, "\n";

  my @reclist = keys( %{ $cfg_ref->{svc_fcmap} } );
  foreach my $rec ( sort(@reclist) ) {
    my @a;

    # Suppress list of the FC Maps for GlobalMirror w/Change Volumes
    if ( $cfg_ref->{svc_fcmap}->{$rec}->{'rc_controlled'} eq "yes" ) { next; }
    foreach my $key (@keylist) {
      if ( defined $cfg_ref->{svc_fcmap}->{$rec}->{$key} ) {
        push( @a, $cfg_ref->{svc_fcmap}->{$rec}->{$key} );
      }
      else {
        push( @a, "" );
      }
    }
    print CONFOUT join( $delim, @a ), "\n";
  }
  print CONFOUT "\n";
}

sub PrintEventData {
  my $delim   = ",";
  my @keylist = split( /,/, "sequence_number,last_timestamp,object_type,object_id,object_name,copy_id,status,fixed,event_id,error_code,description" );
  my $hdrline = join( $delim, @keylist );

  print CONFOUT "\nEvent Log Level\n";
  print CONFOUT "------------------------\n";
  print CONFOUT "event_id", $delim, $hdrline, "\n";

  my @reclist = keys( %{ $cfg_ref->{svc_event} } );
  foreach my $rec ( sort(@reclist) ) {
    my @a;
    push( @a, $rec );
    foreach my $key (@keylist) {
      if ( defined $cfg_ref->{svc_event}->{$rec}->{$key} ) {
        push( @a, $cfg_ref->{svc_event}->{$rec}->{$key} );
      }
      else {
        push( @a, "" );
      }
    }
    print CONFOUT join( $delim, @a ), "\n";
  }
  print CONFOUT "\n";
}

sub PrintAuditData {
  my $delim   = ",";
  my @keylist = split( /,/, "audit_seq_no,timestamp,cluster_user,challenge,source_panel,target_panel,ssh_ip_address,result,res_obj_id,action_cmd,origin,two_person_integrity_promoted,duration_ms" );
  my $hdrline = join( $delim, @keylist );

  print CONFOUT "\nAudit Log Level\n";
  print CONFOUT   "---------------\n";
  print CONFOUT "audit_id", $delim, $hdrline, "\n";

  my @reclist = keys( %{ $cfg_ref->{svc_audit} } );
  foreach my $rec ( sort(@reclist) ) {
    my @a;
    push( @a, $rec );
    foreach my $key (@keylist) {
      if ( defined $cfg_ref->{svc_audit}->{$rec}->{$key} ) {
        push( @a, $cfg_ref->{svc_audit}->{$rec}->{$key} );
      }
      else {
        push( @a, "" );
      }
    }
    print CONFOUT join( $delim, @a ), "\n";
  }
  print CONFOUT "\n";
}

sub PrintFabricData {
  my $delim = ",";
  #
  my @keylist;
  if ( $cfg_ref->{info}->{is_fs840} ) {
    @keylist = split( /$delim/, "remote_uid,local_uid,canister_id,adapter_id,port_id,node_id,node_name,type" );
  }
  else {
    @keylist = split( /$delim/, "remote_wwpn,remote_nportid,id,node_name,local_wwpn,local_port,local_nportid,state,name,cluster_name,type" );
  }
  my $hdrline = join( $delim, @keylist );

  print CONFOUT "\nFabric Level Configuration\n";
  print CONFOUT "------------------------\n";
  print CONFOUT $hdrline, "\n";

  foreach my $rec ( @{ $cfg_ref->{svc_fabric} } ) {
    my @a;
    foreach my $key (@keylist) {
      if ( defined $rec->{$key} ) {
        push( @a, $rec->{$key} );
      }
      else {
        push( @a, "" );
      }
    }
    print CONFOUT join( $delim, @a ), "\n";
  }
  print CONFOUT "\n";
}

sub PrintVolSnapData {
  my $delim   = ",";
  my @keylist = split( /,/, "snapshot_id,snapshot_name,volume_id,volume_name,volume_group_id,volume_group_name,parent_uid,time,expiration_time,state,safeguarded,volume_size_mismatch,mirrored,written_capacity" );
  my $hdrline = join( $delim, @keylist );

  print CONFOUT "\nVolume Snapshot Level Configuration\n";
  print CONFOUT "-----------------------------------\n";
  print CONFOUT $hdrline, "\n";

  my @reclist = keys( %{ $cfg_ref->{svc_volsnap} } );
  foreach my $rec ( sort(@reclist) ) {
    my @a;

    foreach my $key (@keylist) {
      if ( defined $cfg_ref->{svc_volsnap}->{$rec}->{$key} ) {
        push( @a, $cfg_ref->{svc_volsnap}->{$rec}->{$key} );
      }
      else {
        push( @a, "" );
      }
    }
    print CONFOUT join( $delim, @a ), "\n";
  }
  print CONFOUT "\n";
}

sub PrintVolGrpSnapData {
  my $delim   = ",";
  my @keylist = split( /,/, "id,name,volume_group_id,volume_group_name,time,state,matches_group,parent_uid,expiration_time,protection_provisioned_capacity,protection_written_capacity,operation_start_time,operation_completion_estimate,owner_id,owner_name,auto_snapshot,safeguarded,last_restored_from" );
  my $hdrline = join( $delim, @keylist );

  print CONFOUT "\nVolume Group Snapshot Level Configuration\n";
  print CONFOUT "-----------------------------------------\n";
  print CONFOUT $hdrline, "\n";

  my @reclist = keys( %{ $cfg_ref->{svc_volgrpsnap} } );
  foreach my $rec ( sort(@reclist) ) {
    my @a;

    foreach my $key (@keylist) {
      if ( defined $cfg_ref->{svc_volgrpsnap}->{$rec}->{$key} ) {
        push( @a, $cfg_ref->{svc_volgrpsnap}->{$rec}->{$key} );
      }
      else {
        push( @a, "" );
      }
    }
    print CONFOUT join( $delim, @a ), "\n";
  }
  print CONFOUT "\n";
}

# Volume Group Replication
sub PrintVolGrpRepData {
  my $delim   = ",";
  my @keylist = split( /,/, "id,name,replication_policy_id,replication_policy_name,ha_replication_policy_id,ha_replication_policy_name,location1_system_name,location1_replication_mode,location1_within_rpo,location2_system_name,location2_replication_mode,location2_within_rpo,link1_status,partition_id,partition_name,recovery_test_active" );
  my $hdrline = join( $delim, @keylist );

  print CONFOUT "\nVolume Group Replication Level Configuration\n";
  print CONFOUT "--------------------------------------------\n";
  print CONFOUT $hdrline, "\n";

  my @reclist = keys( %{ $cfg_ref->{svc_volgrprep} } );
  foreach my $rec ( sort(@reclist) ) {
    my @a;

    foreach my $key (@keylist) {
      if ( defined $cfg_ref->{svc_volgrprep}->{$rec}->{$key} ) {
        push( @a, $cfg_ref->{svc_volgrprep}->{$rec}->{$key} );
      }
      else {
        push( @a, "" );
      }
    }
    print CONFOUT join( $delim, @a ), "\n";
  }
  print CONFOUT "\n";
}

# Storage Partition
sub PrintPartitionData {
  my $delim   = ",";
  my @keylist = split( /,/, "id,name,preferred_management_system_name,active_management_system_name,replication_policy_id,replication_policy_name,location1_system_name,location1_status,location2_system_name,location2_status,host_count,volume_group_count,ha_status,link_status,desired_location_system_name,migration_status,draft,draft_volume_group_count,draft_host_count,uuid" );
  my $hdrline = join( $delim, @keylist );

  print CONFOUT "\nStorage Partition Level Configuration\n";
  print CONFOUT "-------------------------------------\n";
  print CONFOUT $hdrline, "\n";

  my @reclist = keys( %{ $cfg_ref->{svc_part} } );
  foreach my $rec ( sort(@reclist) ) {
    my @a;

    foreach my $key (@keylist) {
      if ( defined $cfg_ref->{svc_part}->{$rec}->{$key} ) {
        push( @a, $cfg_ref->{svc_part}->{$rec}->{$key} );
      }
      else {
        push( @a, "" );
      }
    }
    print CONFOUT join( $delim, @a ), "\n";
  }
  print CONFOUT "\n";
}

# Replication Policy
sub PrintRepPolicyData {
  my $delim   = ",";
  my @keylist = split( /,/, "id,name,rpo_alert,topology,volume_group_count,location1_system_name,location1_iogrp_id,location2_system_name,location2_iogrp_id,partition_count" );
  my $hdrline = join( $delim, @keylist );

  print CONFOUT "\nReplication Policy Level Configuration\n";
  print CONFOUT "--------------------------------------\n";
  print CONFOUT $hdrline, "\n";

  my @reclist = keys( %{ $cfg_ref->{svc_reppol} } );
  foreach my $rec ( sort(@reclist) ) {
    my @a;

    foreach my $key (@keylist) {
      if ( defined $cfg_ref->{svc_reppol}->{$rec}->{$key} ) {
        push( @a, $cfg_ref->{svc_reppol}->{$rec}->{$key} );
      }
      else {
        push( @a, "" );
      }
    }
    print CONFOUT join( $delim, @a ), "\n";
  }
  print CONFOUT "\n";
}

# Volume thin provisioning and compression estimation analysis-report
sub PrintVdiskAnalysisData {
  my $delim   = ",";
  my @keylist = split( /,/, "id,name,state,analysis_time,capacity,thin_size,thin_savings,thin_savings_ratio,compressed_size,compression_savings,compression_savings_ratio,total_savings,total_savings_ratio,margin_of_error" );
  my $hdrline = join( $delim, @keylist );

  print CONFOUT "\nVolume Savings Analysis Report\n";
  print CONFOUT   "------------------------------\n";
  print CONFOUT "volume_id", $delim, $hdrline, "\n";

  my @reclist = keys( %{ $cfg_ref->{svc_vdskanalysis} } );
  foreach my $rec ( sort(@reclist) ) {
    my @a;
    push( @a, $rec );
    foreach my $key (@keylist) {
      if ( defined $cfg_ref->{svc_vdskanalysis}->{$rec}->{$key} ) {
        push( @a, $cfg_ref->{svc_vdskanalysis}->{$rec}->{$key} );
      }
      else {
        push( @a, "" );
      }
    }
    print CONFOUT join( $delim, @a ), "\n";
  }
  print CONFOUT "\n";
}

# -------------------------------------------------------------------------------------------------
# Healt Status

sub error_die {
  my $message  = shift;
  my $act_time = localtime();
  print STDERR "$act_time: $message : $!\n";
  exit(1);
}

sub remove_whitespace {
  my $value = shift;
  $value =~ s/^\s+|\s+$//g;
  return $value;

}

sub get_array_data {
  my $file = shift;
  open( FH, "< $file" ) || error_die( "Cannot read $file: $!" . __FILE__ . ":" . __LINE__ );
  my @file_all = <FH>;
  close(FH);
  return @file_all;
}

sub get_header_index {
  my $line   = shift;
  my @header = split( ",", $line );
  my $index  = -1;
  my %header_index;

  foreach my $element (@header) {
    chomp $element;
    $index++;
    if ( $element eq "" ) { next; }
    $element = remove_whitespace($element);
    if ( defined $header_index{$element} ) { next; }
    $header_index{$element} = $index;
  }
  return %header_index;

}

sub set_data_by_header_array {
  my ( $data_line_tmp, $header_index_tmp, $health_status_tmp, $section ) = @_;
  my @data_line     = @{$data_line_tmp};
  my %header_index  = %{$header_index_tmp};
  my %health_status = %{$health_status_tmp};
  my $id            = "";
  if ( defined $header_index{event_id} && $section eq "EVENT" ) {
    $id = $data_line[ $header_index{event_id} ];
  }
  else {
    if ( defined $data_line[0] && $data_line[0] ne "" ) {
      $id = $data_line[0];
    }
    else {
      return;
    }
  }
  foreach my $element ( keys %header_index ) {
    my $value = $data_line[ $header_index{$element} ];

    #$value =~ s/,/ /g;
    my $name_property = $element;
    $health_status{$section}{$id}{$name_property} = $value;
  }
  return %health_status;
}

sub get_event_log {
  my $conf_file = shift;
  my %health_status;
  my $active = 0;
  my %header_index;
  my $section = "";

  if ( !( -e $conf_file ) && -z $conf_file ) {
    return %health_status;
  }
  my @data = get_array_data($conf_file);

  foreach my $line (@data) {
    chomp $line;
    if ( $line eq "" ) {
      $active = 0;
    }
    if ( $line eq "" || $line =~ m/-----------|Fabric Level Configuration/ ) { next; }
    $line = remove_whitespace($line);
    if ( $line =~ m/^Event Log level/i ) {
      $active = 1;
      next;
    }
    if ( $line =~ m/Level Configuration/ && $line !~ m/RC Relationship|FC Map|FC Consistency Group|Volume Snapshot|Volume Group Snapshot|Storage Partition|Replication Policy|Volume Group Replication/ ) {
      $active  = 3;
      $section = $line;
      $section =~ s/Level Configuration.*//g;
      $section = remove_whitespace($section);
      next;
    }
    if ( $active == 3 ) {
      %header_index = get_header_index($line);
      $active       = 4;
      next;
    }
    if ( $active == 4 && $section ne "" ) {
      my @data_line = split( ",", $line );
      $section_check++;
      if ( !defined $health_status_component{$section} ) {
        $health_status_component{$section} = 0;
      }
      $health_status_component{$section} = $health_status_component{$section} + 1;
      %health_status = set_data_by_header_array( \@data_line, \%header_index, \%health_status, $section );
      next;
    }
    if ( $active == 1 ) {
      %header_index = get_header_index($line);
      $active       = 2;
      next;
    }
    if ( $active == 2 ) {
      my @data_line = split( ",", $line );
      $event_check++;
      $section       = "EVENT";
      %health_status = set_data_by_header_array( \@data_line, \%header_index, \%health_status, $section );
      $section       = "";
      next;
    }
  }

  return %health_status;

}

sub get_health_status_html {
  my $table = "<table class =\"tabcfgsum tablesorter tablesortercfgsum\">\n";
  my $thead = "<thead><tr><th class = \"sortable\" title=\"Date/Time\" nowrap=\"\">Date/Time</th>\n";
  $thead = $thead . "<th class = \"sortable\" title=\"event_id\" nowrap=\"\">event_id</th>\n";
  $thead = $thead . "<th class = \"sortable\" title=\"object_type\" nowrap=\"\">object_type</th>\n";
  $thead = $thead . "<th class = \"sortable\" title=\"object_name\" nowrap=\"\">object_name</th>\n";
  $thead = $thead . "<th class = \"sortable\" title=\"description\" nowrap=\"\">description</th>\n";
  $thead = $thead . "<th class = \"sortable\" title=\"status\" nowrap=\"\">status</th>\n";
  $thead = $thead . "<th class = \"sortable\" title=\"fixed\" nowrap=\"\">fixed</th>\n";
  $thead = $thead . "<th class = \"sortable\" title=\"seq_number\" nowrap=\"\">seq_number</th>\n";
  $thead = $thead . "<th class = \"sortable\" title=\"object_id\" nowrap=\"\">object_id</th>\n";
  $thead = $thead . "<th class = \"sortable\" title=\"copy_id\" nowrap=\"\">copy_id</th>\n";
  $thead = $thead . "<th class = \"sortable\" title=\"error_code\" nowrap=\"\">error_code</th>\n";
  $thead = $thead . "</tr>\n</thead>\n";
  my $tbody = "<tbody>\n";

  foreach my $id ( sort keys %{ $health_status{EVENT} } ) {
    my $tr = "<tr>";

    my $property = "last_timestamp";
    my $td       = "";
    $td = get_value_to_table( $id, $property, $td, "EVENT" );

    $property = "event_id";
    $td       = get_value_to_table( $id, $property, $td,, "EVENT" );

    $property = "object_type";
    $td       = get_value_to_table( $id, $property, $td, "EVENT" );

    $property = "object_name";
    $td       = get_value_to_table( $id, $property, $td, "EVENT" );

    $property = "description";
    $td       = get_value_to_table( $id, $property, $td, "EVENT" );

    $property = "status";
    $td       = get_value_to_table( $id, $property, $td, "EVENT" );

    $property = "fixed";
    $td       = get_value_to_table( $id, $property, $td, "EVENT" );

    $property = "sequence_number";
    $td       = get_value_to_table( $id, $property, $td, "EVENT" );

    $property = "object_id";
    $td       = get_value_to_table( $id, $property, $td, "EVENT" );

    $property = "copy_id";
    $td       = get_value_to_table( $id, $property, $td, "EVENT" );

    $property = "error_code";
    $td       = get_value_to_table( $id, $property, $td, "EVENT" );

    my $val   = $td;
    my $index = 0;
    my $line  = "";
    my @vals  = split( "\n", $val );
    my $size  = scalar @vals;
    foreach my $element (@vals) {
      $index++;
      $element = remove_whitespace($element);
      if ( $element eq "" && $index != $size ) {
        $line = $line . " : ";
        next;
      }
      $element =~ s/<.*">//g;
      $element =~ s/<\/td>//g;
      $element =~ s/<td>//g;
      $element = remove_whitespace($element);
      if ( $line eq "" ) {
        $line = $element;
      }
      else {
        $line = $line . " : " . $element;
      }
      if ( $index == $size && $element eq "" ) {
        $line = "";
        last;
      }
    }
    if ( $line ne "" ) {
      push( @error_message, "$line\n" );
    }

    $tr    = $tr . $td . "</tr>\n";
    $tbody = $tbody . "$tr\n";

  }
  $table = $table . $thead . "$tbody</tbody>\n" . "</table><br><br><br>\n";

  my $table_section = "<table class =\"tabcfgsum tablesorter tablesortercfgsum\">\n";
  $thead = "<thead><tr><th class = \"sortable\" title=\"section\" nowrap=\"\">section</th>\n";
  $thead = $thead . "<th class = \"sortable\" title=\"id\" nowrap=\"\">id</th>\n";
  $thead = $thead . "<th class = \"sortable\" title=\"name\" nowrap=\"\">name</th>\n";
  $thead = $thead . "<th class = \"sortable\" title=\"status\" nowrap=\"\">status</th>\n";
  $thead = $thead . "<th class = \"sortable\" title=\"description\" nowrap=\"\">description</th>\n";
  $thead = $thead . "</tr>\n</thead>\n";
  $tbody = "<tbody>\n";

  my $row_element = 0;
  #print Dumper \%health_status;
  foreach my $section ( keys %health_status ) {
    if ( $section eq "EVENT" || $section eq "Volume") { next; }
    foreach my $id ( keys %{ $health_status{$section} } ) {
      if ( defined $health_status{$section}{$id}{"status"} && $health_status{$section}{$id}{"status"} =~ m/online|degraded|active|inactive_unconfigured|degraded_paths|degraded_ports|spare|^$/i ) {
        next;    ### we show only rows with status error
      }
      $row_element++;
      my $td       = "";
      my $tr       = "<tr>";
      my $property = "section";
      $td = get_value_to_table( $id, $property, $td, $section );

      $property = "id";
      $td       = get_value_to_table( $id, $property, $td, $section );

      $property = "name";
      $td       = get_value_to_table( $id, $property, $td, $section );

      $property = "status";
      $td       = get_value_to_table( $id, $property, $td, $section );

      $property = "description";
      $td       = get_value_to_table( $id, $property, $td, $section );

      my $val   = $td;
      my $index = 0;
      my $line  = "";
      my @vals  = split( "\n", $val );
      my $size  = scalar @vals;

      my $type   = "";
      my $status = "";

      foreach my $element (@vals) {
        $index++;
        $element = remove_whitespace($element);
        if ( $element eq "" && $index != $size ) {
          $line = $line . " : ";
          next;
        }
        $element =~ s/<.*">//g;
        $element =~ s/<\/td>//g;
        $element =~ s/<td>//g;
        $element = remove_whitespace($element);
        if ( $line eq "" ) {
          $line = $element;
        }
        else {
          $line = $line . " : " . $element;
        }

        if ( $index == 1 ) { $type   = $element; }
        if ( $index == 4 ) { $status = $element; }
      }
      if ( $type eq "Host" && $status eq "offline" ) {
        warning("Host offline status skipped: $line");
      }
      elsif ( $line =~ m/Unable to send mail through the SMTP|The system has failed to send a required email|Number of device logins reduced|Unable to send to the cloud callhome servers/i ) {
        warning("Alert skipped: $line");
      }
      else {
        # KZ: some hosts regularly report offline status around 2 am, do not report it as an error
        $error_status++;
        push( @error_message, "$line\n" );
      }

      $tr    = $tr . $td . "</tr>\n";
      $tbody = $tbody . "$tr\n";
    }
  }
  $table_section = $table_section . $thead . "$tbody</tbody>\n" . "</table>\n";
  if ( $row_element == 0 ) { $table_section = ""; }

  my $report = "";
  my $time   = localtime();
  $time = $time . "<br>\n";
  if ( $error_status == 0 && $row_element == 0 ) {
    $report = "Storage $storage health status = Optimal\n";
  }
  else {
    $report = "Storage $storage health status = Error\n";
  }
  $table = $time . $report . $table . "$table_section\n";

  return $table;

}

sub get_value_to_table {
  my $id       = shift;
  my $property = shift;
  my $td       = shift;
  my $section  = shift;

  if ( $property eq "description" ) {
    $td = $td . "<td>";
  }
  else {
    $td = $td . "<td nowrap=\"\">";
  }
  if ( defined $health_status{$section}{$id}{$property} ) {
    my $value = $health_status{$section}{$id}{$property};
    if ( $value =~ m/undef/i ) { $value = ""; }
    if ( $property eq "last_timestamp" && $value ne "" ) {
      my @pom = split( "", $value );
      $value = "$pom[2]$pom[3]/$pom[4]$pom[5]/20$pom[0]$pom[1] $pom[6]$pom[7]:$pom[8]$pom[9]:$pom[10]$pom[11]";
    }
    if ( $property eq "error_code" && $value ne "" ) {
      my $description = "";
      if ( defined $health_status{$section}{$id}{description} ) {
        $description = $health_status{$section}{$id}{description};
      }
      if ( $description !~ m/Invalid LDAP configuration/i && $description !~ m/Unable to send mail through the SMTP|The system has failed to send a required email|Number of device logins reduced|Unable to send to the cloud callhome servers/i ) {
        $error_status++;
      }
    }
    if ( $property eq "status" ) {
      if ( $section eq "Node" && $value =~ m/online/i ) {
        $value = "OK";

      }
      if ( $section eq "Node" && $value =~ m/offline|service/i ) {
        $value = "Error";
      }
      if ( $section eq "Node" && $value =~ m/flushing|pending|adding/i ) {
        $value = "Warning";
      }
      if ( $section eq "Enclosure" && $value =~ m/online/i ) {
        $value = "OK";
        $health_status{$section}{$id}{description} = "the canister is present and working normally";

      }
      if ( $section eq "Enclosure" && $value =~ m/degraded/i ) {
        $value = "Warning";
        $health_status{$section}{$id}{description} = "the canister is present but not working normally";
      }
      if ( $section eq "Enclosure" && $value =~ m/offline/i ) {
        $value = "Error";
        $health_status{$section}{$id}{description} = "the canister could not be detected";
      }
      if ( $section eq "Port" && $value =~ m/active|inactive_unconfigured/i ) {
        $value = "OK";

      }
      if ( $section eq "Port" && $value =~ m/inactive_configured/i ) {
        $value = "Error";
      }
      if ( $section eq "Drive" && $value =~ m/online/i ) {
        $value = "OK";

      }
      if ( $section eq "Drive" && $value =~ m/degraded/i ) {
        $value = "Warning";
      }
      if ( $section eq "Drive" && $value =~ m/offline/i ) {
        $value = "Error";
      }
      if ( $section eq "Managed Disk" && $value =~ m/online/i ) {
        $value = "OK";
        $health_status{$section}{$id}{description} = "The MDisk is online and available";

      }
      if ( $section eq "Managed Disk" && $value =~ m/degraded_paths|degraded_ports|degraded/i ) {
        $value = "Warning";
        if ( $value =~ m/degraded_paths/i ) {
          $health_status{$section}{$id}{description} = "One or more paths to the MDisk have been lost; the MDisk is not online to every node in the system";
        }
      }
      if ( $value =~ m/degraded_ports/i ) {
        $health_status{$section}{$id}{description} = "MDisk port errors";
      }
      if ( $value =~ m/degraded/i ) {
        $health_status{$section}{$id}{description} = "The array has members that are degraded, or the raid_status is degraded. (applies only to internal MDisks)";
      }
    }
    if ( $section eq "Managed Disk" && $value =~ m/offline|excluded/i ) {
      $value = "Error";
      if ( $value =~ m/offline/i ) {
        $health_status{$section}{$id}{description} = "All paths to the MDisk are lost";
      }
      if ( $value =~ m/excluded/i ) {
        $health_status{$section}{$id}{description} = "The MDisk is excluded from use by the system; the MDisk port error count exceeded the threshold";
      }
    }
    if ( $section eq "Pool" && $value =~ m/online/i ) {
      $value = "OK";
      $health_status{$section}{$id}{description} = "Indicates that the storage pool is online and available";
    }
    if ( $section eq "Pool" && $value =~ m/offline/i ) {
      $value = "Error";
      $health_status{$section}{$id}{description} = "Indicates that all paths to the storage pool are lost";
    }
    if ( $section eq "Volume" && $value =~ m/online/i ) {
      $value = "OK";

    }
    if ( $section eq "Volume" && $value =~ m/degraded/i ) {
      $value = "Warning";
    }
    if ( $section eq "Volume" && $value =~ m/offline/i ) {
      $value = "Error";
    }
    if ( $section eq "Host" && $value =~ m/online/i ) {
      $value = "OK";

    }
    if ( $section eq "Host" && $value =~ m/degraded/i ) {
      $value = "Warning";
      if ( $section eq "Host" && $value =~ m/offline/i ) {
        $value = "Error";
      }

    }
    $td = $td . "$value</td>\n";
  }
  else {
    if ( $property eq "section" ) {
      $td = $td . "$section</td>\n";
    }
    else {
      if ( $property eq "name" && $section eq "Port" && $health_status{$section}{$id}{port_name} ) {
        my $value = $health_status{$section}{$id}{port_name};
        $td = $td . "$value</td>\n";
      }
      else {
        $td = $td . "</td>\n";
      }
    }
  }
  return $td;

}

sub summary_health_status {
  my $timestamp    = time();
  my $time         = localtime();
  my $alert_status = 0;

  ### test
  #Xorux_lib::health_status_alerting($storage);

  if ( !-d "$summary_dir" ) {
    mkdir( "$summary_dir", 0755 ) || error( "$time: Cannot mkdir $summary_dir: $!" . __FILE__ . ":" . __LINE__ );
  }

  if ( !-f "$summary_dir/$storage.ok" && !-f "$summary_dir/$storage.nok" ) {
    $alert_status = 1;
  }

  if ( -f "$summary_dir/$storage.ok" ) { unlink("$summary_dir/$storage.ok"); $alert_status = 1; }
  if ( -f "$summary_dir/$storage.nok" ) {
    unlink("$summary_dir/$storage.nok");
    if ( $error_status == 0 ) {
      if ( exists &Xorux_lib::run_cmd_OV ) {
        Xorux_lib::run_cmd_OV( "normal", $storage );
      }
    }
  }
  if ( $error_status == 0 ) {
    my $report = "STORAGE : $storage : OK : $timestamp";
    write_health_status_html( "$summary_dir/$storage.ok", $report );
    return;
  }
  else {
    my $report = "STORAGE : $storage : NOT_OK : $timestamp";
    write_health_status_html( "$summary_dir/$storage.nok", $report );
    if ( $alert_status == 1 ) {
      ### alert health status
      if ( exists &Xorux_lib::health_status_alerting ) {
        Xorux_lib::health_status_alerting( $storage, \@error_message );
      }
      if ( exists &Xorux_lib::run_cmd_OV ) {
        Xorux_lib::run_cmd_OV( "error", $storage );
      }
    }
    return;
  }

}

sub hs_xormon {
  my %hs_data;
  my %hs_data_subsystem;

  if ( $error_status == 0 ) {
    $hs_data{status} = "ok";
    $hs_data{reason} = "Storage $storage health status = Optimal";
  }
  else {
    $hs_data{status} = "error";
    $hs_data{reason} = "Storage $storage health status = Error";

    if ( scalar(@error_message) > 0 ) {
      foreach (@error_message) {
        chomp $_;

        my @values = split(" : ", $_, -1);

        if ( scalar(@values) == scalar(@event_header) ) {
          my %event_hash;
          my $idx = 0;
          foreach my $value (@values) {
            $event_hash{ $event_header[$idx] } = $value;
            $idx++;
          }
          push( @{ $hs_data{events} }, \%event_hash);
        }
        elsif (scalar(@values) == scalar(@subsystem_header)){
          my %event_hash;
          my $idx = 0;
          foreach my $value (@values) {
            $event_hash{ $subsystem_header[$idx] } = $value;
            $idx++;
          }
          push( @{ $hs_data_subsystem{hs_data} }, \%event_hash);
        }
        else {
          error( "There is not the same count of the items as in the header! $!" . __FILE__ . ":" . __LINE__ );
          error( "header: ".join(" : ", @event_header) );
          error( "items: $_" );
        }
      }
    }
  }
  $hs_data{timestamp} = time();
  $hs_data{time}      = localtime();

  Xormon::save_as_json( "$dir/health_status.json", \%hs_data );
  Xormon::save_as_json( "$dir/health_status_subsystem.json", \%hs_data_subsystem);

  return 1;
}

sub write_health_status_html {
  my $file  = shift;
  my $table = shift;
  open( DATA, ">$file" ) or error("Cannot open file: $file : $!") && return 0;
  print DATA $table;
  close(DATA);

}

# -------------------------------------------------------------------------------------------------
# Configuration Data
sub CalculateData {
  #
  if ( exists $cfg_ref->{svc_system}->{latest_audit_id_tmp} && $cfg_ref->{svc_system}->{latest_audit_id_tmp} ) {
    $cfg_ref->{svc_system}->{latest_audit_id} = $cfg_ref->{svc_system}->{latest_audit_id_tmp};
    delete $cfg_ref->{svc_system}->{latest_audit_id_tmp};
  }
  &CalculateMdiskData();
  &CalculateMdiskGrpData();
  &CalculateVolumeData();
  &CalculateReplicationData();
  &InitializeFccgData();
  &CalculateFcmapData();
  &CalculateFccgData();
  &CalculateSystemCapacityData();
}

sub CalculateMdiskData {

  # Add hw_compressed = <yes/no> to svc_mdsk entry
  my @reclist = keys( %{ $cfg_ref->{svc_drive} } );
  foreach my $rec ( sort(@reclist) ) {
    if ( defined $cfg_ref->{svc_drive}->{$rec}->{mdisk_id} && $cfg_ref->{svc_drive}->{$rec}->{mdisk_id} ne '' ) {
      my $mid = sprintf( "%04d", $cfg_ref->{svc_drive}->{$rec}->{mdisk_id} );
      if ( defined $cfg_ref->{svc_drive}->{$rec}->{compressed} && $cfg_ref->{svc_drive}->{$rec}->{compressed} eq 'yes' ) {
        $cfg_ref->{svc_mdsk}->{$mid}->{hw_compressed} = 'yes';
      }
      else {
        $cfg_ref->{svc_mdsk}->{$mid}->{hw_compressed} = 'no';
      }
    }
  }

}

sub CalculateMdiskGrpData {

  # Calculate effective_used_capacity for svc_pool
  my @reclist = keys( %{ $cfg_ref->{svc_mdsk} } );
  foreach my $rec ( sort(@reclist) ) {
    if ( defined $cfg_ref->{svc_mdsk}->{$rec}->{mdisk_grp_name} && $cfg_ref->{svc_mdsk}->{$rec}->{mdisk_grp_name} ne '' ) {
      my $pid = $cfg_ref->{svc_mdsk}->{$rec}->{mdisk_grp_name};
      $cfg_ref->{svc_pool}->{$pid}->{storage_connection} = 'internal';
      # HW Compressed MDisk - Managed volume - External Storage
      # hw_compressed variable contain array hardware capacity not only capacity of the managed disk
      if ( defined $cfg_ref->{svc_mdsk}->{$rec}->{mode} && $cfg_ref->{svc_mdsk}->{$rec}->{mode} eq 'managed' ) {
        $cfg_ref->{svc_pool}->{$pid}->{storage_connection} = 'external';
        if ( defined $cfg_ref->{svc_mdsk}->{$rec}->{physical_capacity} && $cfg_ref->{svc_mdsk}->{$rec}->{physical_capacity} > ( 1.5 * $cfg_ref->{svc_mdsk}->{$rec}->{capacity} ) ) {
          $cfg_ref->{svc_mdsk}->{$rec}->{hw_compressed} = 'yes';
          $cfg_ref->{svc_pool}->{$pid}->{hw_compressed} = 'yes';
        }
      }
      # HW Compressed MDisk - Local Array
      if ( defined $cfg_ref->{svc_mdsk}->{$rec}->{hw_compressed} && $cfg_ref->{svc_mdsk}->{$rec}->{hw_compressed} eq 'yes' ) {
        $cfg_ref->{svc_pool}->{$pid}->{hw_compressed} = 'yes';
        if ( defined $cfg_ref->{svc_pool}->{$pid}->{effective_used_capacity} ) {
          $cfg_ref->{svc_pool}->{$pid}->{effective_used_capacity} += $cfg_ref->{svc_mdsk}->{$rec}->{effective_used_capacity};
        }
        else {
          $cfg_ref->{svc_pool}->{$pid}->{effective_used_capacity} = $cfg_ref->{svc_mdsk}->{$rec}->{effective_used_capacity};
        }
        if ( defined $cfg_ref->{svc_pool}->{$pid}->{allocated_capacity} ) {
          $cfg_ref->{svc_pool}->{$pid}->{allocated_capacity} += $cfg_ref->{svc_mdsk}->{$rec}->{allocated_capacity};
        }
        else {
          $cfg_ref->{svc_pool}->{$pid}->{allocated_capacity} = $cfg_ref->{svc_mdsk}->{$rec}->{allocated_capacity};
        }
      }
    }
  }
  @reclist = keys( %{ $cfg_ref->{svc_pool} } );
  foreach my $pid ( @reclist ) {
    if ( not defined $cfg_ref->{svc_pool}->{$pid}->{physical_free_capacity} ) {
      $cfg_ref->{svc_pool}->{$pid}->{physical_free_capacity} = $cfg_ref->{svc_pool}->{$pid}->{free_capacity};
    }
    if ( not defined $cfg_ref->{svc_pool}->{$pid}->{physical_capacity} ) {
      $cfg_ref->{svc_pool}->{$pid}->{physical_capacity} = $cfg_ref->{svc_pool}->{$pid}->{capacity};
    }
    foreach my $tier ( qw( tier_scm tier0_flash tier1_flash tier_enterprise tier_nearline ) ) {
      if ( not defined $cfg_ref->{svc_pool}->{$pid}->{ $tier . "_mdisk_count" } ) {
        $cfg_ref->{svc_pool}->{$pid}->{ $tier . "_mdisk_count" } = 0;
        $cfg_ref->{svc_pool}->{$pid}->{ $tier . "_capacity" } = 0;
        $cfg_ref->{svc_pool}->{$pid}->{ $tier . "_free_capacity" } = 0;
      }
    }
    if ( not defined $cfg_ref->{svc_pool}->{$pid}->{storage_connection} ) {
      $cfg_ref->{svc_pool}->{$pid}->{storage_connection} = "";
    }
    # Set Child Pool
    if ( defined $cfg_ref->{svc_pool}->{$pid}->{type} && $cfg_ref->{svc_pool}->{$pid}->{type} =~ /child/ ) {
      my $parent_pool_name = $cfg_ref->{svc_pool}->{$pid}->{parent_mdisk_grp_name};
      $cfg_ref->{svc_pool}->{$pid}->{physical_capacity} = $cfg_ref->{svc_pool}->{$pid}->{capacity};
      if ( $cfg_ref->{svc_pool}->{$pid}->{free_capacity} < $cfg_ref->{svc_pool}->{$parent_pool_name}->{physical_free_capacity} ) {
        $cfg_ref->{svc_pool}->{$pid}->{physical_free_capacity} = $cfg_ref->{svc_pool}->{$pid}->{free_capacity};
      }
      else {
        $cfg_ref->{svc_pool}->{$pid}->{physical_free_capacity} = $cfg_ref->{svc_pool}->{$parent_pool_name}->{physical_free_capacity};
      }
    }
    # Set Parent Pool
    else {
      my $physical_used_capacity = $cfg_ref->{svc_pool}->{$pid}->{physical_capacity} - $cfg_ref->{svc_pool}->{$pid}->{physical_free_capacity};
      if ( $cfg_ref->{svc_pool}->{$pid}->{hw_compressed} eq "yes" ) {
        if ( $cfg_ref->{svc_pool}->{$pid}->{storage_connection} eq "external" ) {
          # Capacity connected from external storage
          # physical_used_capacity = The amount of physical data that is stored on the hardware-compressed MDisks on external storage.
          # effective_used_capacity is or is not transferred from external storage?
          # - full provisioned volume from external storage - contains local amount of logical data that is written to the MDisks ???.
          # - thin provisioned volume from external storage - contains ???.
          # allocated_capacity = The amount of logical used capacity that is allocated (by a pool) from MDisks for volume data and quorum.
          #
          # Calculation of hw_compression_savings and hw_compression_ratiofor external system is not reliable because we do not know how effective_used_capacity is calculated for external storage.

          #$cfg_ref->{svc_pool}->{$pid}->{hw_compression_savings} =  ( $cfg_ref->{svc_pool}->{$pid}->{allocated_capacity} > $physical_used_capacity ) ?
          #  $cfg_ref->{svc_pool}->{$pid}->{allocated_capacity} - $physical_used_capacity : 0 ;
          #$cfg_ref->{svc_pool}->{$pid}->{hw_compression_ratio} = ( $physical_used_capacity > 0 ) ?
          #  ( $physical_used_capacity + $cfg_ref->{svc_pool}->{$pid}->{hw_compression_savings} ) / $physical_used_capacity : 0 ;
          $cfg_ref->{svc_pool}->{$pid}->{hw_compression_savings} =  0;
          $cfg_ref->{svc_pool}->{$pid}->{hw_compression_ratio} = 0;
        }
        else {
          # Capacity from local array with hw_compressed MDisks
          # effective_used_capacity = The amount of logical data that is written to the MDisk. The amount of actual data (before physical compression) stored on a hardware-compressed MDisks.
          # effective_used_capacity variable contain already calculated capacity with hw_compressed MDisks, so we can use it to calculate hw_compression_savings and hw_compression_ratio for local array
          $cfg_ref->{svc_pool}->{$pid}->{hw_compression_savings} =  ( $cfg_ref->{svc_pool}->{$pid}->{effective_used_capacity} > $physical_used_capacity ) ?
            $cfg_ref->{svc_pool}->{$pid}->{effective_used_capacity} - $physical_used_capacity : 0 ;
          $cfg_ref->{svc_pool}->{$pid}->{hw_compression_ratio} = ( $physical_used_capacity > 0 ) ?
            ( $physical_used_capacity + $cfg_ref->{svc_pool}->{$pid}->{hw_compression_savings} ) / $physical_used_capacity : 0 ;
        }
      }
      else {
        $cfg_ref->{svc_pool}->{$pid}->{hw_compression_savings} = 0;
        $cfg_ref->{svc_pool}->{$pid}->{hw_compression_ratio} = 0;
      }
      $cfg_ref->{svc_pool}->{$pid}->{data_reduction} = "no" if ( not defined $cfg_ref->{svc_pool}->{$pid}->{data_reduction} );
      if ( $cfg_ref->{svc_pool}->{$pid}->{data_reduction} eq "yes" ) {
        $cfg_ref->{svc_pool}->{$pid}->{deduplication_capacity_ratio} = ( $cfg_ref->{svc_pool}->{$pid}->{used_capacity_after_reduction} > 0 ) ?
          $cfg_ref->{svc_pool}->{$pid}->{used_capacity_before_reduction} / $cfg_ref->{svc_pool}->{$pid}->{used_capacity_after_reduction} : 0 ;
      }
      else {
        $cfg_ref->{svc_pool}->{$pid}->{deduplication_capacity_ratio} = 0;
      }

      $cfg_ref->{svc_pool}->{$pid}->{total_savings} = ( $cfg_ref->{svc_pool}->{$pid}->{virtual_capacity} > $physical_used_capacity ) ? $cfg_ref->{svc_pool}->{$pid}->{virtual_capacity} - $physical_used_capacity : 0 ;
      $cfg_ref->{svc_pool}->{$pid}->{total_savings_ratio} = ( $physical_used_capacity > 0 ) ? $cfg_ref->{svc_pool}->{$pid}->{virtual_capacity} / $physical_used_capacity : 0 ;
    }
    # All Pools
    $cfg_ref->{svc_pool}->{$pid}->{overprovisioned_capacity} = ( $cfg_ref->{svc_pool}->{$pid}->{virtual_capacity} > $cfg_ref->{svc_pool}->{$pid}->{capacity} ) ?
      $cfg_ref->{svc_pool}->{$pid}->{virtual_capacity} - $cfg_ref->{svc_pool}->{$pid}->{capacity} : 0 ;
    $cfg_ref->{svc_pool}->{$pid}->{thin_savings} = $cfg_ref->{svc_pool}->{$pid}->{virtual_capacity} - $cfg_ref->{svc_pool}->{$pid}->{real_capacity};
    if ( $cfg_ref->{svc_pool}->{$pid}->{compression_active} eq "yes" ) {
      $cfg_ref->{svc_pool}->{$pid}->{sw_compression_savings} = $cfg_ref->{svc_pool}->{$pid}->{compression_uncompressed_capacity} - $cfg_ref->{svc_pool}->{$pid}->{compression_compressed_capacity};
      $cfg_ref->{svc_pool}->{$pid}->{sw_compression_ratio} = ( $cfg_ref->{svc_pool}->{$pid}->{compression_compressed_capacity} > 0 ) ?
        $cfg_ref->{svc_pool}->{$pid}->{compression_uncompressed_capacity} / $cfg_ref->{svc_pool}->{$pid}->{compression_compressed_capacity} : 0 ;
    }
    else {
      $cfg_ref->{svc_pool}->{$pid}->{sw_compression_savings} = 0;
      $cfg_ref->{svc_pool}->{$pid}->{sw_compression_ratio} = 0;
    }
    if ( not defined $cfg_ref->{svc_pool}->{$pid}->{deduplication_capacity_saving} ) {
      $cfg_ref->{svc_pool}->{$pid}->{deduplication_capacity_saving} = 0;
    }
  }
}

sub CalculateSystemCapacityData {
  # Initialize data
  my $var;
  my @a = qw(
    physical_capacity physical_free_capacity
    logical_capacity child_mdisk_grp_capacity hw_compression_savings hw_compression_ratio sw_compression_savings sw_compression_ratio
    mdisk_count vdisk_count logical_free_capacity logical_real_capacity logical_provisioned_capacity thin_savings overallocation
    tier_scm_mdisk_count tier_scm_capacity tier_scm_free_capacity
    tier0_flash_mdisk_count tier0_flash_capacity tier0_flash_free_capacity
    tier1_flash_mdisk_count tier1_flash_capacity tier1_flash_free_capacity
    tier_enterprise_mdisk_count tier_enterprise_capacity tier_enterprise_free_capacity
    tier_nearline_mdisk_count tier_nearline_capacity tier_nearline_free_capacity
    effective_used_capacity allocated_capacity compression_virtual_capacity compression_compressed_capacity compression_uncompressed_capacity
    used_capacity_before_reduction used_capacity_after_reduction
    overhead_capacity deduplication_capacity_saving deduplication_capacity_ratio reclaimable_capacity
  );
  foreach $var ( @a ) {
    $cfg_ref->{svc_capacity}->{$var} = 0;
  }
  $cfg_ref->{svc_capacity}->{hw_compressed} = "no";
  $cfg_ref->{svc_capacity}->{compression_active} = "no";
  $cfg_ref->{svc_capacity}->{data_reduction} = "no";
  # Set Child Pool
  my @reclist = keys( %{ $cfg_ref->{svc_pool} } );
  foreach my $pid ( @reclist ) {
    if ( defined $cfg_ref->{svc_pool}->{$pid}->{type} && $cfg_ref->{svc_pool}->{$pid}->{type} =~ /child/ ) {
      # Child pools only
      # my $parent_pool_name = $cfg_ref->{svc_pool}->{$pid}->{parent_mdisk_grp_name};
    }
    else {
      # Parent pool only
      $cfg_ref->{svc_capacity}->{logical_capacity} += $cfg_ref->{svc_pool}->{$pid}->{capacity};
      $cfg_ref->{svc_capacity}->{hw_compression_savings} += $cfg_ref->{svc_pool}->{$pid}->{hw_compression_savings};
      if ( defined $cfg_ref->{svc_pool}->{$pid}->{hw_compressed} && $cfg_ref->{svc_pool}->{$pid}->{hw_compressed} eq "yes" ) {
        $cfg_ref->{svc_capacity}->{hw_compressed} = "yes";
      }
      my @a = qw(
        mdisk_count physical_capacity physical_free_capacity child_mdisk_grp_capacity
        tier0_flash_mdisk_count tier0_flash_capacity tier0_flash_free_capacity
        tier1_flash_mdisk_count tier1_flash_capacity tier1_flash_free_capacity
        tier_enterprise_mdisk_count tier_enterprise_capacity tier_enterprise_free_capacity
        tier_nearline_mdisk_count tier_nearline_capacity tier_nearline_free_capacity
        effective_used_capacity allocated_capacity
      );
      foreach $var ( @a ) {
        if ( not defined $cfg_ref->{svc_pool}->{$pid}->{$var} ) { error("Pool: $pid Variable $var is not defined" ); }
        $cfg_ref->{svc_capacity}->{$var}  += $cfg_ref->{svc_pool}->{$pid}->{$var};
      }
    }
    # All pools
    $cfg_ref->{svc_capacity}->{logical_free_capacity} += $cfg_ref->{svc_pool}->{$pid}->{free_capacity};
    $cfg_ref->{svc_capacity}->{logical_real_capacity} += $cfg_ref->{svc_pool}->{$pid}->{real_capacity};
    $cfg_ref->{svc_capacity}->{logical_provisioned_capacity} += $cfg_ref->{svc_pool}->{$pid}->{virtual_capacity};
    $cfg_ref->{svc_capacity}->{thin_savings} += $cfg_ref->{svc_pool}->{$pid}->{thin_savings};
    $cfg_ref->{svc_capacity}->{sw_compression_savings} += $cfg_ref->{svc_pool}->{$pid}->{sw_compression_savings};
    $cfg_ref->{svc_capacity}->{deduplication_capacity_saving} += $cfg_ref->{svc_pool}->{$pid}->{deduplication_capacity_saving};
    $cfg_ref->{svc_capacity}->{overprovisioned_capacity} += ( $cfg_ref->{svc_pool}->{$pid}->{virtual_capacity} > $cfg_ref->{svc_pool}->{$pid}->{capacity} ) ? $cfg_ref->{svc_pool}->{$pid}->{virtual_capacity} - $cfg_ref->{svc_pool}->{$pid}->{capacity} : 0;

    my @a = qw(
      vdisk_count
      tier_scm_mdisk_count tier_scm_capacity tier_scm_free_capacity
      compression_virtual_capacity compression_compressed_capacity compression_uncompressed_capacity
      used_capacity_before_reduction used_capacity_after_reduction
      overhead_capacity deduplication_capacity_saving reclaimable_capacity
    );
    foreach $var ( @a ) {
      if ( not defined $cfg_ref->{svc_pool}->{$pid}->{$var} ) {
        #error("Pool: $pid Variable $var is not defined: $!" . __FILE__ . ":" . __LINE__ );
        $cfg_ref->{svc_capacity}->{$var}  += 0;
      }
      else {
      $cfg_ref->{svc_capacity}->{$var}  += $cfg_ref->{svc_pool}->{$pid}->{$var};
      }
    }
    #
    if ( defined $cfg_ref->{svc_pool}->{$pid}->{compression_active} && $cfg_ref->{svc_pool}->{$pid}->{compression_active} eq "yes" ) {
      $cfg_ref->{svc_capacity}->{compression_active} = "yes";
    }
    if ( defined $cfg_ref->{svc_pool}->{$pid}->{data_reduction} && $cfg_ref->{svc_pool}->{$pid}->{data_reduction} eq "yes" ) {
      $cfg_ref->{svc_capacity}->{data_reduction} = "yes";
    }
  }
  #
  my $physical_used_capacity = $cfg_ref->{svc_capacity}->{physical_capacity} - $cfg_ref->{svc_capacity}->{physical_free_capacity};
  if ( $cfg_ref->{svc_capacity}->{hw_compressed} eq "yes" ) {
    $cfg_ref->{svc_capacity}->{hw_compression_ratio} = ( $physical_used_capacity > 0 ) ?
          ( $physical_used_capacity + $cfg_ref->{svc_capacity}->{hw_compression_savings} ) / $physical_used_capacity : 0 ;
  }
  if ( $cfg_ref->{svc_capacity}->{compression_active} eq "yes" ) {
    $cfg_ref->{svc_capacity}->{sw_compression_ratio} = ( $cfg_ref->{svc_capacity}->{compression_compressed_capacity} > 0 ) ?
      $cfg_ref->{svc_capacity}->{compression_uncompressed_capacity} / $cfg_ref->{svc_capacity}->{compression_compressed_capacity} : 0 ;
  }
  if ( $cfg_ref->{svc_capacity}->{data_reduction} eq "yes" ) {
    $cfg_ref->{svc_capacity}->{deduplication_capacity_ratio} = ( $cfg_ref->{svc_capacity}->{used_capacity_after_reduction} > 0 ) ?
      $cfg_ref->{svc_capacity}->{used_capacity_before_reduction} / $cfg_ref->{svc_capacity}->{used_capacity_after_reduction} : 0 ;
  }
  #
  $cfg_ref->{svc_capacity}->{overallocation} =  ( $cfg_ref->{svc_capacity}->{logical_capacity} > 0 ) ? 100 * $cfg_ref->{svc_capacity}->{logical_provisioned_capacity} / $cfg_ref->{svc_capacity}->{logical_capacity} : 0;
  $cfg_ref->{svc_capacity}->{total_savings} = ( $cfg_ref->{svc_capacity}->{logical_provisioned_capacity} > $physical_used_capacity ) ? $cfg_ref->{svc_capacity}->{logical_provisioned_capacity} - $physical_used_capacity : 0 ;
  $cfg_ref->{svc_capacity}->{total_savings_ratio} = ( $physical_used_capacity > 0 ) ? $cfg_ref->{svc_capacity}->{logical_provisioned_capacity} / $physical_used_capacity : 0 ;
}

sub CalculateReplicationData {

  # Add location[12]_system_name from svc_reppol to svc_volgrprep entry
  my @reclist = keys( %{ $cfg_ref->{svc_volgrprep} } );
  foreach my $rec ( sort(@reclist) ) {
    if ( defined $cfg_ref->{svc_volgrprep}->{$rec}->{replication_policy_id} && $cfg_ref->{svc_volgrprep}->{$rec}->{replication_policy_id} ) {
      my $reppolid = sprintf( "%04d", $cfg_ref->{svc_volgrprep}->{$rec}->{replication_policy_id} );
      if ( ! defined $cfg_ref->{svc_volgrprep}->{$rec}->{location1_system_name} || ! $cfg_ref->{svc_volgrprep}->{$rec}->{location1_system_name} ) {
        $cfg_ref->{svc_volgrprep}->{$rec}->{location1_system_name} = $cfg_ref->{svc_reppol}->{$reppolid}->{location1_system_name};
        $cfg_ref->{svc_volgrprep}->{$rec}->{location2_system_name} = $cfg_ref->{svc_reppol}->{$reppolid}->{location2_system_name};
      }
    }
    if ( defined $cfg_ref->{svc_volgrprep}->{$rec}->{ha_replication_policy_id} && $cfg_ref->{svc_volgrprep}->{$rec}->{ha_replication_policy_id} ) {
      my $reppolid = sprintf( "%04d", $cfg_ref->{svc_volgrprep}->{$rec}->{ha_replication_policy_id} );
      if ( ! defined $cfg_ref->{svc_volgrprep}->{$rec}->{location1_system_name} || ! $cfg_ref->{svc_volgrprep}->{$rec}->{location1_system_name} ) {
        $cfg_ref->{svc_volgrprep}->{$rec}->{location1_system_name} = $cfg_ref->{svc_reppol}->{$reppolid}->{location1_system_name};
        $cfg_ref->{svc_volgrprep}->{$rec}->{location2_system_name} = $cfg_ref->{svc_reppol}->{$reppolid}->{location2_system_name};
      }
    }
  }

}

sub CalculateFcmapData {
  # Add written_capacity to svc_fcmap entry
  # FC target volume type:
  # - snapshot - Background copy rate = 0, Cleaning rate = 0, Incremental =  no, Delete after =  no
  # - clone    - Background copy rate > 0, Cleaning rate > 0, Incremental =  no, Delete after = yes
  # - backup   - Background copy rate > 0, Cleaning rate > 0, Incremental = yes, Delete after =  no
  # - rc_controlled
  my @reclist = keys( %{ $cfg_ref->{svc_fcmap} } );
  foreach my $rec ( sort(@reclist) ) {
    my $tgt_volume_id = sprintf( "%04d", $cfg_ref->{svc_fcmap}->{$rec}->{'target_vdisk_id'} );
    my $cap = 0;
    if ( defined $cfg_ref->{svc_vdsk}->{$tgt_volume_id}->{'copy_0_used_capacity'} && $cfg_ref->{svc_vdsk}->{$tgt_volume_id}->{'copy_0_used_capacity'} ) {
      $cap += $cfg_ref->{svc_vdsk}->{$tgt_volume_id}->{'copy_0_used_capacity'};
    }
    if ( defined $cfg_ref->{svc_vdsk}->{$tgt_volume_id}->{'copy_1_used_capacity'} && $cfg_ref->{svc_vdsk}->{$tgt_volume_id}->{'copy_1_used_capacity'} ) {
      $cap += $cfg_ref->{svc_vdsk}->{$tgt_volume_id}->{'copy_1_used_capacity'};
    }
    $cfg_ref->{svc_fcmap}->{$rec}->{'written_capacity'} = $cap;
    # Add written capacity to FC consistency group
    if ( defined $cfg_ref->{svc_fcmap}->{$rec}->{'group_id'} && $cfg_ref->{svc_fcmap}->{$rec}->{'group_id'} ne "" ) {
      my $fccg_id = sprintf( "%04d", $cfg_ref->{svc_fcmap}->{$rec}->{'group_id'} );
      $cfg_ref->{svc_fccg}->{$fccg_id}->{'written_capacity'} += $cap;
      $cfg_ref->{svc_fccg}->{$fccg_id}->{'fcmap_count'} += 1;
      $cfg_ref->{svc_fccg}->{$fccg_id}->{'fcmap_progress_sum'} += $cfg_ref->{svc_fcmap}->{$rec}->{'progress'};
    }
    # Add FC target volume type
    # - rc_controlled
    if ( $cfg_ref->{svc_fcmap}->{$rec}->{'rc_controlled'} eq "yes" ) {
      $cfg_ref->{svc_vdsk}->{$tgt_volume_id}->{'fc_tgt_volume_type'} = "rc_controlled";
    }
    # - snapshot
    elsif ( $cfg_ref->{svc_fcmap}->{$rec}->{'copy_rate'} == 0 && $cfg_ref->{svc_fcmap}->{$rec}->{'incremental'} eq "off" ) {
      $cfg_ref->{svc_vdsk}->{$tgt_volume_id}->{'fc_tgt_volume_type'} = "snapshot";
    }
    # - clone
    elsif ( $cfg_ref->{svc_fcmap}->{$rec}->{'copy_rate'} > 0 && $cfg_ref->{svc_fcmap}->{$rec}->{'incremental'} eq "off" ) {
      $cfg_ref->{svc_vdsk}->{$tgt_volume_id}->{'fc_tgt_volume_type'} = "clone";
    }
    # - backup
    elsif ( $cfg_ref->{svc_fcmap}->{$rec}->{'copy_rate'} > 0 && $cfg_ref->{svc_fcmap}->{$rec}->{'incremental'} eq "on" ) {
      $cfg_ref->{svc_vdsk}->{$tgt_volume_id}->{'fc_tgt_volume_type'} = "backup";
    }
  }
}

sub InitializeFccgData {
  # Set written_capacity to zero
  my @reclist = keys( %{ $cfg_ref->{svc_fccg} } );
  my @keys = qw(
    written_capacity
    fcmap_count
    fcmap_progress_sum
    progress
  );

  foreach my $rec ( @reclist ) {
    foreach my $key ( @keys ) {
      $cfg_ref->{svc_fccg}->{$rec}->{$key} = 0;
    }
  }
}

sub CalculateFccgData {
  # Add written_capacity to svc_fcmap entry
  my @reclist = keys( %{ $cfg_ref->{svc_fccg} } );
  foreach my $rec ( sort(@reclist) ) {
    if ( $cfg_ref->{svc_fccg}->{$rec}->{'fcmap_count'} > 0 ) {
      my $val = $cfg_ref->{svc_fccg}->{$rec}->{'fcmap_progress_sum'} / $cfg_ref->{svc_fccg}->{$rec}->{'fcmap_count'};
      $cfg_ref->{svc_fccg}->{$rec}->{'progress'} = sprintf( "%.3f", $val );
    }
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

    # IBM FlashSystem 5000 ('product_name' => 'IBM FlashSystem 5xxx')
    return ("is_fs9100") if ( $prod =~ m/^IBM\s+FlashSystem\s+[5]\d{3}$/ );
    return ("is_fs9100") if ( $prod =~ m/^IBM\s+Storage\s+FlashSystem\s+[5]\d{3}$/ );

    # IBM FlashSystem 9100 ('product_name' => 'IBM FlashSystem 9100')
    return ("is_fs9100") if ( $prod =~ m/^IBM\s+FlashSystem\s+[79]\d{3}$/ );
    return ("is_fs9100") if ( $prod =~ m/^IBM\s+Storage\s+FlashSystem\s+[79]\d{3}$/ );

    # Inspur AS5600/5500/2600/2200 ('product_name' => 'Inspur AS2600G2') --> it uses this xml file name: mcs.config.cron.xml_9793365-2
    return ("is_inspur") if ( $prod =~ m/^Inspur\s+AS/ );

    # IBM FlashSystem 840/900
    return ("is_fs840") if ( $prod =~ m/^IBM\s+FlashSystem\s+840$/
      || $prod =~ m/^IBM\s+FlashSystem\s+900$/ );
    return ("is_unknown");
  }
  return (undef);
}

# -------------------------------------------------------------------------------------------------

sub CalculateVolumeData {

  # Calulates Pools Snapshot and Replication Used Data Capacity
  my $volume  = $cfg_ref->{'svc_vdsk'};
  my @reclist = keys( %{$volume} );
  foreach my $rec ( sort(@reclist) ) {
    my $volume_copy_list = &VolumeCopyList( $volume->{$rec} );
    for my $volume_copy ( @{$volume_copy_list} ) {
      if ( $volume_copy eq "-" ) {
        $volume->{$rec}->{'deduplicated_copy_count'} = 0 if ( not defined $volume->{$rec}->{'deduplicated_copy_count'} );
        next;
      }
      if ( not defined $volume->{$rec}->{ "copy_" . $volume_copy . "_mdisk_grp_id" } ) {
        $volume->{$rec}->{ "copy_" . $volume_copy . "_mdisk_grp_id" } = $volume->{$rec}->{'mdisk_grp_id'};
        $volume->{$rec}->{ "copy_" . $volume_copy . "_mdisk_grp_name" } = $volume->{$rec}->{'mdisk_grp_name'};
      }
      #
      if ( not defined $volume->{$rec}->{ "copy_" . $volume_copy . "_se_copy" } ) {
        $volume->{$rec}->{ "copy_" . $volume_copy . "_se_copy" } = "no";
      }
      # Full provisioned volume
      if ( $volume->{$rec}->{ "copy_" . $volume_copy . "_se_copy" } eq "no" ) {
        if ( not defined $volume->{$rec}->{ "copy_" . $volume_copy . "_real_capacity" } ) {
        $volume->{$rec}->{ "copy_" . $volume_copy . "_real_capacity" } = $volume->{$rec}->{ "capacity" };
        $volume->{$rec}->{ "copy_" . $volume_copy . "_used_capacity" } = $volume->{$rec}->{ "capacity" };
        $volume->{$rec}->{ "copy_" . $volume_copy . "_free_capacity" } = 0;
        $volume->{$rec}->{ "copy_" . $volume_copy . "_overallocation" } = 0;
      }
        elsif ( $volume->{$rec}->{ "copy_" . $volume_copy . "_real_capacity" } =~ /^\D*$/ ) {
          $volume->{$rec}->{ "copy_" . $volume_copy . "_real_capacity" } = $volume->{$rec}->{ "capacity" };
          $volume->{$rec}->{ "copy_" . $volume_copy . "_used_capacity" } = $volume->{$rec}->{ "capacity" };
          $volume->{$rec}->{ "copy_" . $volume_copy . "_free_capacity" } = 0;
          $volume->{$rec}->{ "copy_" . $volume_copy . "_overallocation" } = 0;
        }
      }
      #
      $volume->{$rec}->{ "copy_" . $volume_copy . "_capacity" } = $volume->{$rec}->{ "capacity" }  if ( not defined $volume->{$rec}->{ "copy_" . $volume_copy . "_capacity" } );
      $volume->{$rec}->{ "copy_" . $volume_copy . "_used_capacity" } = 0              if ( not defined $volume->{$rec}->{ "copy_" . $volume_copy . "_used_capacity" } );
      $volume->{$rec}->{ "copy_" . $volume_copy . "_real_capacity" } = 0              if ( not defined $volume->{$rec}->{ "copy_" . $volume_copy . "_real_capacity" } );
      $volume->{$rec}->{ "copy_" . $volume_copy . "_free_capacity" } = 0              if ( not defined $volume->{$rec}->{ "copy_" . $volume_copy . "_free_capacity" } );
      $volume->{$rec}->{ "copy_" . $volume_copy . "_uncompressed_used_capacity" } = 0 if ( not defined $volume->{$rec}->{ "copy_" . $volume_copy . "_uncompressed_used_capacity" } );
      $volume->{$rec}->{ "copy_" . $volume_copy . "_overallocation" } = 0             if ( not defined $volume->{$rec}->{ "copy_" . $volume_copy . "_overallocation" } );
      #
      $volume->{$rec}->{ "copy_" . $volume_copy . "_capacity" } = $volume->{$rec}->{ "capacity" }  if ( $volume->{$rec}->{ "copy_" . $volume_copy . "_capacity" } =~ /^\D*$/ );
      $volume->{$rec}->{ "copy_" . $volume_copy . "_used_capacity" } = 0              if ( $volume->{$rec}->{ "copy_" . $volume_copy . "_used_capacity" } =~ /^\D*$/ );
      $volume->{$rec}->{ "copy_" . $volume_copy . "_real_capacity" } = 0              if ( $volume->{$rec}->{ "copy_" . $volume_copy . "_real_capacity" } =~ /^\D*$/ );
      $volume->{$rec}->{ "copy_" . $volume_copy . "_free_capacity" } = 0              if ( $volume->{$rec}->{ "copy_" . $volume_copy . "_free_capacity" } =~ /^\D*$/ );
      $volume->{$rec}->{ "copy_" . $volume_copy . "_uncompressed_used_capacity" } = 0 if ( $volume->{$rec}->{ "copy_" . $volume_copy . "_uncompressed_used_capacity" } =~ /^\D*$/ );
      $volume->{$rec}->{ "copy_" . $volume_copy . "_overallocation" } = 0             if ( $volume->{$rec}->{ "copy_" . $volume_copy . "_overallocation" } =~ /^\D*$/ );
      #
      $volume->{$rec}->{ "copy_" . $volume_copy . "_tier_scm_capacity" } = 0          if ( not defined $volume->{$rec}->{ "copy_" . $volume_copy . "_tier_scm_capacity" } );
      $volume->{$rec}->{ "copy_" . $volume_copy . "_tier1_flash_capacity" } = 0       if ( not defined $volume->{$rec}->{ "copy_" . $volume_copy . "_tier1_flash_capacity" } );
      # Volume with Compression
      if ( defined $volume->{$rec}->{ "copy_" . $volume_copy . "_compressed_copy" } &&
        $volume->{$rec}->{ "copy_" . $volume_copy . "_compressed_copy" } eq "yes" ) {
        my $pool_id = $volume->{$rec}->{ "copy_" . $volume_copy . "_mdisk_grp_name" };
        # Volume Capacity in Data Reduction Pool
        if ( $cfg_ref->{'svc_pool'}->{$pool_id}->{'data_reduction'} eq "yes" ) {
          $volume->{$rec}->{ "copy_" . $volume_copy . "_real_capacity" } = $volume->{$rec}->{ "used_capacity_before_reduction" };
        }
        # Volume Capacity in Compressed Pool
      }
      # Set real capacity = capacity for full provisioned volume
      elsif ( $volume->{$rec}->{ "copy_" . $volume_copy . "_se_copy" } eq "no" ) {
        $volume->{$rec}->{ "copy_" . $volume_copy . "_real_capacity" } = $volume->{$rec}->{ "copy_" . $volume_copy . "_capacity" } if ( defined $volume->{$rec}->{ "copy_" . $volume_copy . "_capacity" } );
      }
    }
  }

}

# -------------------------------------------------------------------------------------------------

sub ConvSizeUnits {
  my ( $unit, $size ) = @_;
  if ( !defined $size ) { $size = 0; }
  if ( $unit eq "B" )   { return ($size) }
  if ( $unit eq "KB" )  { return ( $size / 1024 ) }
  if ( $unit eq "MB" )  { return ( $size / 1048576 ) }
  if ( $unit eq "GB" )  { return ( $size / 1073741824 ) }
  if ( $unit eq "TB" )  { return ( $size / 1099511627776 ) }
}

# -------------------------------------------------------------------------------------------------

# -------------------------------------------------------------------------------------------------

# -------------------------------------------------------------------------------------------------

sub VolumeCopyList {
  my $data = shift;
  my @a;
  push( @a, 0 ) if ( defined $data->{copy_0_mdisk_grp_id} );
  push( @a, 1 ) if ( defined $data->{copy_1_mdisk_grp_id} );
  push( @a, "-" );
  return ( \@a );
}

sub VolumePoolIdName {

  # Return volume used capacity
  my $data          = shift;
  my $copy          = shift;

  if ( $copy eq "-" ) {
    my @a;
    my @b;
    if ( defined $data->{copy_0_mdisk_grp_id} ) {
      push( @a, $data->{copy_0_mdisk_grp_id} );
      push( @b, $data->{copy_0_mdisk_grp_name} );
    }
    if ( defined $data->{copy_1_mdisk_grp_id} ) {
      push( @a, $data->{copy_1_mdisk_grp_id} );
      push( @b, $data->{copy_1_mdisk_grp_name} );
    }
    return( join( ' ', @a ), join( ' ', @b ) );
  }
  else {
    if ( defined $data->{ "copy_" . $copy . "_mdisk_grp_id" } && $data->{ "copy_" . $copy . "_mdisk_grp_id" } ne "" ) {
      return( $data->{ "copy_" . $copy . "_mdisk_grp_id" }, $data->{ "copy_" . $copy . "_mdisk_grp_name" } );
    }
  }
  return( "","" );
}

sub VolumeLogicalProvisionedCapacity {

  # Return volume logical provisioned capacity
  my $data          = shift;
  my $copy          = shift;

  if ( $copy eq "-" ) {
    if ( defined $data->{'capacity'} && $data->{'capacity'} >= 0 ) {
      return ( $data->{"capacity"} );
    }
    else {
      return (0);
    }
  }
  else {
    return ( $data->{"copy_" . $copy . "_capacity"} );
  }
}

sub VolumeLogicalCapacity {

  # Return volume logical used, real and overallocation capacity
  my $data          = shift;
  my $copy          = shift;
  my $used = 0;
  my $real = 0;
  my $free = 0;
  my $over = 0;

  if ( $copy eq "-" ) {
    if ( defined $data->{copy_0_mdisk_grp_id} ) {
      $used += $data->{copy_0_used_capacity};
      $real += $data->{copy_0_real_capacity};
      $free += $data->{copy_0_free_capacity};
      $over += $data->{copy_0_overallocation};
      debug_message("Volume: " . $data->{id} . " Copy: 0 Error - value copy_0_free_capacity: [" .$data->{copy_0_free_capacity}. "]") if ( not defined $data->{ "copy_0_free_capacity" } );
    }
    if ( defined $data->{copy_1_mdisk_grp_id} ) {
      $used += $data->{copy_1_used_capacity};
      $real += $data->{copy_1_real_capacity};
      $free += $data->{copy_1_free_capacity};
      $over += $data->{copy_1_overallocation};
      #debug_message("Volume: " . $data->{id} . " Copy: 1 Overallocation is not defined") if ( not defined $data->{ "copy_1_overallocation" } );
    }
    return( $used, $real, $free, $over );
  }
  else {
    $used = $data->{ "copy_" . $copy . "_used_capacity" };
    $real = $data->{ "copy_" . $copy . "_real_capacity" };
    $free = $data->{ "copy_" . $copy . "_free_capacity" };
    $over = $data->{ "copy_" . $copy . "_overallocation" };
    return( $used, $real, $free, $over );
  }
}

sub VolumeTierUsedCapacity {

  # Return volume tier used capacity (copy_0_tier1_flash_capacity)
  my $data          = shift;
  my $copy          = shift;
  my $tier          = shift;  # tier_scm, tier0_flash, tier1_flash, tier_enterprise, tier_nearline

  my $used = 0;

  if ( $copy eq "-" ) {
    if ( defined $data->{copy_0_mdisk_grp_id} ) {
      $used += $data->{ "copy_0_" . $tier . "_capacity" } if ( defined $data->{ "copy_0_" . $tier . "_capacity" } );
      #debug_message("Volume: " . $data->{id} . " copy_0_" . $tier . "_capacity is not defined") if ( not defined $data->{ "copy_0_" . $tier . "_capacity" } );
    }
    if ( defined $data->{copy_1_mdisk_grp_id} ) {
      $used += $data->{ "copy_1_" . $tier . "_capacity" } if ( defined $data->{ "copy_1_" . $tier . "_capacity" } );
    }
    return( $used );
  }
  else {
    if ( defined $data->{ "copy_" . $copy . "_" . $tier . "_capacity" } ) {
      return( $data->{ "copy_" . $copy . "_" . $tier . "_capacity" } );
    }
    else {
      return( 0 );
    }
  }
}

sub VolumeThinSavingsCapacity {

  # Return volume space efficient copy active,volume thin savings capacity
  my $data          = shift;
  my $copy          = shift;
  my $active = "no";
  my $capacity = 0;

  if ( $copy eq "-" ) {
    if ( defined $data->{'copy_0_mdisk_grp_id'} && defined $data->{'copy_0_se_copy'} && $data->{'copy_0_se_copy'} eq "yes" ) {
      $active = "yes";
      $capacity += $data->{'capacity'} - $data->{'copy_0_real_capacity'};
    }
    if ( defined $data->{'copy_1_mdisk_grp_id'} && defined $data->{'copy_1_se_copy'} && $data->{'copy_1_se_copy'} eq "yes" ) {
      $active = "yes";
      $capacity += $data->{'capacity'} - $data->{'copy_1_real_capacity'};
    }
    return( $active, $capacity );
  }
  else {
    if ( defined $data->{ "copy_" . $copy . "_se_copy" } && $data->{ "copy_" . $copy . "_se_copy" } eq "yes" ) {
      $active = "yes";
      $capacity = $data->{ "capacity" } - $data->{ "copy_" . $copy . "_real_capacity" };
    }
    return( $active, $capacity );
  }
}

sub VolumeSwcompressionCapacity {

  # Return volume sw compression active,sw compression savings capacity
  my $data          = shift;
  my $copy          = shift;
  my $active = "no";
  my $capacity = 0;

  if ( $copy eq "-" ) {
    if ( defined $data->{'copy_0_mdisk_grp_id'} && defined $data->{'copy_0_compressed_copy'} && $data->{'copy_0_compressed_copy'} eq "yes" ) {
      $active = "yes";
      $capacity += $data->{'copy_0_uncompressed_used_capacity'} - $data->{'copy_0_used_capacity'};
    }
    if ( defined $data->{'copy_1_mdisk_grp_id'} && defined $data->{'copy_1_compressed_copy'} && $data->{'copy_1_compressed_copy'} eq "yes" ) {
      $active = "yes";
      $capacity += $data->{'copy_1_uncompressed_used_capacity'} - $data->{'copy_1_used_capacity'};
    }
    return( $active, $capacity );
  }
  else {
    if ( defined $data->{ "copy_" . $copy . "_compressed_copy" } && $data->{ "copy_" . $copy . "_compressed_copy" } eq "yes" ) {
      $active = "yes";
      $capacity = $data->{ "copy_" . $copy . "_uncompressed_used_capacity" } - $data->{ "copy_" . $copy . "_used_capacity" };
    }
    return( $active, $capacity );
  }
}

sub VolumeDeduplicationCapacity {

  # Return volume data reduction active,used_capacity_before_reduction
  my $data          = shift;
  my $copy          = shift;
  my $active = "no";
  my $capacity = 0;

  if ( $copy eq "-" ) {
    if ( defined $data->{'copy_0_mdisk_grp_id'} && defined $data->{'copy_0_deduplicated_copy'} && $data->{'copy_0_deduplicated_copy'} eq "yes" ) {
      $active = "yes";
      $capacity += $data->{'copy_0_uncompressed_used_capacity'} - $data->{'copy_0_used_capacity'};
    }
    if ( defined $data->{'copy_1_mdisk_grp_id'} && defined $data->{'copy_1_deduplicated_copy'} && $data->{'copy_1_deduplicated_copy'} eq "yes" ) {
      $active = "yes";
      $capacity += $data->{'copy_1_uncompressed_used_capacity'} - $data->{'copy_1_used_capacity'};
    }
    return( $active, $capacity );
  }
  else {
    if ( defined $data->{ "copy_" . $copy . "_deduplicated_copy" } && $data->{ "copy_" . $copy . "_deduplicated_copy" } eq "yes" ) {
      $active = "yes";
      $capacity = $data->{ "copy_" . $copy . "_used_capacity_before_reduction" } - $data->{ "copy_" . $copy . "_used_capacity" };
    }
    return( $active, $capacity );
  }
}

sub HwTypeList  {
  my $stor_info = shift;
  my @a;
  foreach my $k ( sort( keys( %{$stor_info} ) ) ) {
    push( @a, $k . "=" . $stor_info->{$k} );
  }
  return( join( ",", @a ) );
}

# -------------------------------------------------------------------------------------------------

sub PrintSystemCapacityStatistics {
  #
  print CONFOUT "\nSystem Capacity Statistics\n";
  print CONFOUT   "--------------------------\n";
  my $hdrline .= "mdisk count,volume count,physical capacity (TB),physical free capacity (TB),physical used capacity (TB),";
  $hdrline .= "logical capacity (TB),logical free capacity (TB),child pool capacity (TB),logical used capacity (TB),logical provisioned capacity (TB),logical overprovisioned capacity (TB),";
  $hdrline .= "thin savings,hw compression active,hw compression savings,hw compression ratio,sw compression active,sw compression savings,sw compression ratio,";
  $hdrline .= "data deduplication active,data deduplication capacity saving,data deduplication capacity ratio,total savings,total savings ratio,overallocation,";
  $hdrline .= "TIER-SCM mdisk count,TIER-SCM capacity (TB),TIER-SCM free capacity (TB),";
  $hdrline .= "TIER-0-Flash mdisk count,TIER-0-Flash capacity (TB),TIER-0-Flash free capacity (TB),";
  $hdrline .= "TIER-1-Flash mdisk count,TIER-1-Flash capacity (TB),TIER-1-Flash free capacity (TB),";
  $hdrline .= "TIER-Enterprise mdisk count,TIER-Enterprise capacity (TB),TIER-Enterprise free capacity (TB),";
  $hdrline .= "TIER-Nearline mdisk count,TIER-Nearline capacity (TB),TIER-Nearline free capacity (TB),";
  $hdrline .= "hw compression effective used capacity,hw compression allocated capacity,sw compression virtual capacity (TB),sw compression compressed capacity (TB),sw compression uncompressed capacity (TB),";
  $hdrline .= "used capacity before reduction (TB),used capacity after reduction (TB),overhead capacity (TB),reclaimable capacity (TB),";
  print CONFOUT $hdrline,"\n";

  my $c = $cfg_ref->{svc_capacity};

  # mdisk count,volume count,physical capacity (TB),physical free capacity (TB),physical used capacity (TB),
  printf CONFOUT ( "%d,%d,%.3f,%.3f,%.3f,", $c->{mdisk_count}, $c->{vdisk_count}, ConvSizeUnits( "TB", $c->{physical_capacity} ), ConvSizeUnits( "TB", $c->{physical_free_capacity} ), ConvSizeUnits( "TB", $c->{physical_capacity} - $c->{physical_free_capacity} ) );
  # logical capacity (TB),logical free capacity (TB),child pool capacity (TB),
  printf CONFOUT ( "%.3f,%.3f,%.3f,", ConvSizeUnits( "TB", $c->{logical_capacity} ), ConvSizeUnits( "TB", $c->{logical_free_capacity} ), ConvSizeUnits( "TB", $c->{child_mdisk_grp_capacity} ) );
  # logical used capacity (TB),logical provisioned capacity (TB),logical overprovisioned capacity (TB),
  printf CONFOUT ( "%.3f,%.3f,%.3f,", ConvSizeUnits( "TB", $c->{logical_capacity} - $c->{logical_free_capacity} ), ConvSizeUnits( "TB", $c->{logical_provisioned_capacity} ), ConvSizeUnits( "TB", $c->{overprovisioned_capacity} ) );
  # thin savings,hw compression active,hw compression savings,hw compression ratio,
  printf CONFOUT ( "%.3f,%s,%.3f,%.3f,", ConvSizeUnits( "TB", $c->{thin_savings} ), $c->{hw_compressed}, ConvSizeUnits( "TB", $c->{hw_compression_savings} ), $c->{hw_compression_ratio} );
  # sw compression active,sw compression savings,sw compression ratio,
  printf CONFOUT ( "%s,%.3f,%.3f,", $c->{compression_active}, ConvSizeUnits( "TB", $c->{sw_compression_savings} ), $c->{sw_compression_ratio} );
  # data deduplication active,data deduplication capacity saving,data deduplication capacity ratio,total savings,total savings ratio,overallocation,
  printf CONFOUT ( "%s,%.3f,%.3f,%.3f,%.3f,%.0f,", $c->{data_reduction}, ConvSizeUnits( "TB", $c->{deduplication_capacity_saving} ), $c->{deduplication_capacity_ratio}, ConvSizeUnits( "TB", $c->{total_savings} ), $c->{total_savings_ratio}, $c->{overallocation} );
  # TIER-SCM mdisk count,TIER-SCM capacity (TB),TIER-SCM free capacity (TB),
  printf CONFOUT ( "%d,%.3f,%.3f,", $c->{tier_scm_mdisk_count}, ConvSizeUnits( "TB", $c->{tier_scm_capacity} ), ConvSizeUnits( "TB", $c->{tier_scm_free_capacity} ) );
  # TIER-0-Flash mdisk count,TIER-0-Flash capacity (TB),TIER-0-Flash free capacity (TB),
  printf CONFOUT ( "%d,%.3f,%.3f,", $c->{tier0_flash_mdisk_count}, ConvSizeUnits( "TB", $c->{tier0_flash_capacity} ), ConvSizeUnits( "TB", $c->{tier0_flash_free_capacity} ) );
  # TIER-1-Flash mdisk count,TIER-1-Flash capacity (TB),TIER-1-Flash free capacity (TB),
  printf CONFOUT ( "%d,%.3f,%.3f,", $c->{tier1_flash_mdisk_count}, ConvSizeUnits( "TB", $c->{tier1_flash_capacity} ), ConvSizeUnits( "TB", $c->{tier1_flash_free_capacity} ) );
  # TIER-Enterprise mdisk count,TIER-Enterprise capacity (TB),TIER-Enterprise free capacity (TB),
  printf CONFOUT ( "%d,%.3f,%.3f,", $c->{tier_enterprise_mdisk_count}, ConvSizeUnits( "TB", $c->{tier_enterprise_capacity} ), ConvSizeUnits( "TB", $c->{tier_enterprise_free_capacity} ) );
  # TIER-Nearline mdisk count,TIER-Nearline capacity (TB),TIER-Nearline free capacity (TB),
  printf CONFOUT ( "%d,%.3f,%.3f,", $c->{tier_nearline_mdisk_count}, ConvSizeUnits( "TB", $c->{tier_nearline_capacity} ), ConvSizeUnits( "TB", $c->{tier_nearline_free_capacity} ) );
  # hw compression effective used capacity,hw compression allocated_capacity,
  printf CONFOUT ( "%.3f,%.3f,", ConvSizeUnits( "TB", $c->{effective_used_capacity} ), ConvSizeUnits( "TB", $c->{allocated_capacity} ) );
  # sw compression virtual capacity (TB),sw compression compressed capacity (TB),sw compression uncompressed capacity (TB),
  printf CONFOUT ( "%.3f,%.3f,%.3f,", ConvSizeUnits( "TB", $c->{compression_virtual_capacity} ), ConvSizeUnits( "TB", $c->{compression_compressed_capacity} ), ConvSizeUnits( "TB", $c->{compression_uncompressed_capacity} ) );
  # used capacity before reduction (TB),used capacity after reduction (TB),
  printf CONFOUT ( "%.3f,%.3f,", ConvSizeUnits( "TB", $c->{used_capacity_before_reduction} ), ConvSizeUnits( "TB", $c->{used_capacity_after_reduction} ) );
  # overhead capacity (TB),reclaimable capacity (TB),
  printf CONFOUT ( "%.3f,%.3f,", ConvSizeUnits( "TB", $c->{overhead_capacity} ), ConvSizeUnits( "TB", $c->{reclaimable_capacity} ) );
  printf CONFOUT ( "\n" );
}

sub PrintParentMDiskGroupCapacityStatistics {
  #
  print CONFOUT "\nParent Pool Capacity Statistics\n";
  print CONFOUT   "-------------------------------\n";
  my $hdrline = "id,name,status,storage connection,type,child pool count,mdisk count,volume count,";
  $hdrline .= "physical capacity (TB),physical free capacity (TB),physical used capacity (TB),";
  $hdrline .= "logical capacity (TB),logical free capacity (TB),child pool capacity (TB),logical used capacity (TB),logical provisioned capacity (TB),logical overprovisioned capacity (TB),";
  $hdrline .= "thin savings,hw compression active,hw compression savings,hw compression ratio,sw compression active,sw compression savings,sw compression ratio,";
  $hdrline .= "data deduplication active,data deduplication capacity saving,data deduplication capacity ratio,total savings,total savings ratio,overallocation,";
  $hdrline .= "TIER-SCM mdisk count,TIER-SCM capacity (TB),TIER-SCM free capacity (TB),";
  $hdrline .= "TIER-0-Flash mdisk count,TIER-0-Flash capacity (TB),TIER-0-Flash free capacity (TB),";
  $hdrline .= "TIER-1-Flash mdisk count,TIER-1-Flash capacity (TB),TIER-1-Flash free capacity (TB),";
  $hdrline .= "TIER-Enterprise mdisk count,TIER-Enterprise capacity (TB),TIER-Enterprise free capacity (TB),";
  $hdrline .= "TIER-Nearline mdisk count,TIER-Nearline capacity (TB),TIER-Nearline free capacity (TB),";
  $hdrline .= "hw compression effective used capacity,hw compression allocated capacity,sw compression virtual capacity (TB),sw compression compressed capacity (TB),sw compression uncompressed capacity (TB),";
  $hdrline .= "used capacity before reduction (TB),used capacity after reduction (TB),overhead capacity (TB),reclaimable capacity (TB),";
  $hdrline .= "site id,site name,owner type,owner id,owner name,";
  print CONFOUT $hdrline,"\n";

  my @rec = keys( %{ $cfg_ref->{svc_pool} } );
  foreach my $name ( sort (@rec) ) {
    my $c = $cfg_ref->{svc_pool}->{$name};

    # parent pool only
    if ( not $c->{type} eq "parent" ) { next; }

    my $tn;
    foreach $tn (qw(tier_scm tier0_flash tier1_flash tier_enterprise tier_nearline)) {
      if ( not defined( $c->{$tn} ) ) {
        $c->{ $tn . "_mdisk_count" }   = 0;
        $c->{ $tn . "_capacity" }      = 0;
        $c->{ $tn . "_free_capacity" } = 0;
      }
    }

    foreach $tn (qw(easy_tier easy_tier_status compression_active data_reduction)) {
      $c->{ $tn } = "no" if ( not defined( $c->{$tn} ) );
    }

    foreach $tn (qw(site_id site_name owner_type owner_id owner_name)) {
      $c->{ $tn } = "" if ( not defined( $c->{$tn} ) );
    }

    # name,id,status,storage connection,type,child pool count,mdisk count,volume count,
    printf CONFOUT ( "%s,%s,%s,%s,%s,%d,%d,%d,", $c->{id}, $c->{name}, $c->{status}, $c->{storage_connection}, $c->{type}, $c->{child_mdisk_grp_count}, $c->{mdisk_count}, $c->{vdisk_count} );
    # physical capacity (TB),physical free capacity (TB),physical used capacity (TB),
    printf CONFOUT ( "%.3f,%.3f,%.3f,", ConvSizeUnits( "TB", $c->{physical_capacity} ), ConvSizeUnits( "TB", $c->{physical_free_capacity} ), ConvSizeUnits( "TB", $c->{physical_capacity} - $c->{physical_free_capacity} ) );
    # logical capacity (TB),logical free capacity (TB),child pool capacity (TB),
    printf CONFOUT ( "%.3f,%.3f,%.3f,", ConvSizeUnits( "TB", $c->{capacity} ), ConvSizeUnits( "TB", $c->{free_capacity} ), ConvSizeUnits( "TB", $c->{child_mdisk_grp_capacity} ) );
    # logical used capacity (TB),logical provisioned capacity (TB),logical overprovisioned capacity (TB),
    printf CONFOUT ( "%.3f,%.3f,%.3f,", ConvSizeUnits( "TB", $c->{capacity} - $c->{child_mdisk_grp_capacity} - $c->{free_capacity} ), ConvSizeUnits( "TB", $c->{virtual_capacity} ), ConvSizeUnits( "TB", $c->{overprovisioned_capacity} ) );
    # thin savings,hw compression active,hw compression savings,hw compression ratio,
    printf CONFOUT ( "%.3f,%s,%.3f,%.3f,", ConvSizeUnits( "TB", $c->{thin_savings} ), $c->{hw_compressed}, ConvSizeUnits( "TB", $c->{hw_compression_savings} ), $c->{hw_compression_ratio} );
    # sw compression active,sw compression savings,sw compression ratio,
    printf CONFOUT ( "%s,%.3f,%.3f,", $c->{compression_active}, ConvSizeUnits( "TB", $c->{sw_compression_savings} ), $c->{sw_compression_ratio} );
    # data deduplication active,data deduplication capacity saving,data deduplication capacity ratio,total savings,total savings ratio,overallocation,
    printf CONFOUT ( "%s,%.3f,%.3f,%.3f,%.3f,%d,", $c->{data_reduction}, ConvSizeUnits( "TB", $c->{deduplication_capacity_saving} ), $c->{deduplication_capacity_ratio}, ConvSizeUnits( "TB", $c->{total_savings} ), $c->{total_savings_ratio}, $c->{overallocation} );
    # TIER-SCM mdisk count,TIER-SCM capacity (TB),TIER-SCM free capacity (TB),
    printf CONFOUT ( "%d,%.3f,%.3f,", $c->{tier_scm_mdisk_count}, ConvSizeUnits( "TB", $c->{tier_scm_capacity} ), ConvSizeUnits( "TB", $c->{tier_scm_free_capacity} ) );
    # TIER-0-Flash mdisk count,TIER-0-Flash capacity (TB),TIER-0-Flash free capacity (TB),
    printf CONFOUT ( "%d,%.3f,%.3f,", $c->{tier0_flash_mdisk_count}, ConvSizeUnits( "TB", $c->{tier0_flash_capacity} ), ConvSizeUnits( "TB", $c->{tier0_flash_free_capacity} ) );
    # TIER-1-Flash mdisk count,TIER-1-Flash capacity (TB),TIER-1-Flash free capacity (TB),
    printf CONFOUT ( "%d,%.3f,%.3f,", $c->{tier1_flash_mdisk_count}, ConvSizeUnits( "TB", $c->{tier1_flash_capacity} ), ConvSizeUnits( "TB", $c->{tier1_flash_free_capacity} ) );
    # TIER-Enterprise mdisk count,TIER-Enterprise capacity (TB),TIER-Enterprise free capacity (TB),
    printf CONFOUT ( "%d,%.3f,%.3f,", $c->{tier_enterprise_mdisk_count}, ConvSizeUnits( "TB", $c->{tier_enterprise_capacity} ), ConvSizeUnits( "TB", $c->{tier_enterprise_free_capacity} ) );
    # TIER-Nearline mdisk count,TIER-Nearline capacity (TB),TIER-Nearline free capacity (TB),
    printf CONFOUT ( "%d,%.3f,%.3f,", $c->{tier_nearline_mdisk_count}, ConvSizeUnits( "TB", $c->{tier_nearline_capacity} ), ConvSizeUnits( "TB", $c->{tier_nearline_free_capacity} ) );
    # hw compression effective used capacity,hw compression allocated_capacity,
    printf CONFOUT ( "%.3f,%.3f,", ConvSizeUnits( "TB", $c->{effective_used_capacity} ), ConvSizeUnits( "TB", $c->{allocated_capacity} ) );
    # sw compression virtual capacity (TB),sw compression compressed capacity (TB),sw compression uncompressed capacity (TB),
    printf CONFOUT ( "%.3f,%.3f,%.3f,", ConvSizeUnits( "TB", $c->{compression_virtual_capacity} ), ConvSizeUnits( "TB", $c->{compression_compressed_capacity} ), ConvSizeUnits( "TB", $c->{compression_uncompressed_capacity} ) );
    # used capacity before reduction (TB),used capacity after reduction (TB),
    printf CONFOUT ( "%.3f,%.3f,", ConvSizeUnits( "TB", $c->{used_capacity_before_reduction} ), ConvSizeUnits( "TB", $c->{used_capacity_after_reduction} ) );
    # overhead capacity (TB),deduplication capacity saving (TB),reclaimable capacity (TB),
    printf CONFOUT ( "%.3f,%.3f,", ConvSizeUnits( "TB", $c->{overhead_capacity} ), ConvSizeUnits( "TB", $c->{reclaimable_capacity} ) );
    # site id,site name,owner type,owner id,owner name,
    printf CONFOUT ( "%s,%s,%s,%s,%s,", $c->{site_id}, $c->{site_name}, $c->{owner_type}, $c->{owner_id}, $c->{owner_name} );
    printf CONFOUT ( "\n" );
  }
}

sub PrintChildDiskGroupCapacityStatistics {
  #
  print CONFOUT "\nChild Pool Capacity Statistics\n";
  print CONFOUT   "------------------------------\n";
  my $hdrline = "id,name,status,type,parent pool id,parent pool name,volume count,";
  $hdrline .= "logical capacity (TB),logical free capacity (TB),logical used capacity (TB),logical provisioned capacity (TB),logical overprovisioned capacity (TB),";
  $hdrline .= "thin savings,sw compression active,sw compression savings,data reduction active,deduplication capacity saving,total savings,overallocation,";
  $hdrline .= "TIER-SCM used capacity (TB),";
  $hdrline .= "TIER-0-Flash used capacity (TB),";
  $hdrline .= "TIER-1-Flash used capacity (TB),";
  $hdrline .= "TIER-Enterprise used capacity (TB),";
  $hdrline .= "TIER-Nearline used capacity (TB),";
  $hdrline .= "compression active,compression virtual capacity (TB),compression compressed capacity (TB),compression uncompressed capacity (TB),";
  $hdrline .= "used capacity before reduction (TB),used capacity after reduction (TB),overhead capacity (TB),reclaimable capacity (TB),";
  $hdrline .= "site id,site name,owner type,owner id,owner name,";
  print CONFOUT $hdrline,"\n";

  my @rec = keys( %{ $cfg_ref->{svc_pool} } );
  foreach my $name ( sort (@rec) ) {
    my $c = $cfg_ref->{svc_pool}->{$name};

    # parent pool only
    if ( $c->{type} eq "parent" ) { next; }

    my $tn;
    foreach $tn (qw(tier_scm tier0_flash tier1_flash tier_enterprise tier_nearline)) {
      if ( not defined( $c->{$tn} ) ) {
        $c->{ $tn . "_mdisk_count" }   = 0;
        $c->{ $tn . "_capacity" }      = 0;
        $c->{ $tn . "_free_capacity" } = 0;
      }
    }

    foreach $tn (qw(easy_tier easy_tier_status compression_active data_reduction)) {
      $c->{ $tn } = "no" if ( not defined( $c->{$tn} ) );
    }

    foreach $tn (qw(site_id site_name owner_type owner_id owner_name)) {
      $c->{ $tn } = "" if ( not defined( $c->{$tn} ) );
    }

    # id,name,status,type,parent pool id,parent pool name,volume count,
    printf CONFOUT ( "%s,%s,%s,%s,%d,%s,%d,", $c->{id}, $c->{name}, $c->{status}, $c->{type}, $c->{parent_mdisk_grp_id}, $c->{parent_mdisk_grp_name}, $c->{vdisk_count} );
    # logical capacity (TB),logical free capacity (TB),
    printf CONFOUT ( "%.3f,%.3f,", ConvSizeUnits( "TB", $c->{capacity} ), ConvSizeUnits( "TB", $c->{free_capacity} ) );
    # logical used capacity (TB),logical provisioned capacity (TB),logical overprovisioned capacity (TB),
    printf CONFOUT ( "%.3f,%.3f,%.3f,", ConvSizeUnits( "TB", $c->{capacity} - $c->{child_mdisk_grp_capacity} - $c->{free_capacity} ), ConvSizeUnits( "TB", $c->{virtual_capacity} ), ConvSizeUnits( "TB", $c->{overprovisioned_capacity} ) );
    # thin savings,sw compression active,sw compression savings
    printf CONFOUT ( "%.3f,%s,%.3f,", ConvSizeUnits( "TB", $c->{thin_savings} ), $c->{compression_active}, ConvSizeUnits( "TB", $c->{sw_compression_savings} ) );
    # data reduction active,deduplication capacity saving,total savings,overallocation,,
    printf CONFOUT ( "%s,%.3f,%.3f,%d,", $c->{data_reduction}, ConvSizeUnits( "TB", $c->{deduplication_capacity_saving} ), ConvSizeUnits( "TB", $c->{thin_savings} + $c->{sw_compression_savings} + $c->{deduplication_capacity_saving} ), $c->{overallocation} );
    # TIER-SCM used capacity (TB) - tier_scm_capacity is used capacity by volume in child pool
    printf CONFOUT ( "%.3f,", ConvSizeUnits( "TB", $c->{tier_scm_capacity} ) );
    # TIER-0-Flash used capacity (TB),
    printf CONFOUT ( "%.3f,", ConvSizeUnits( "TB", $c->{tier0_flash_capacity} ) );
    # TIER-1-Flash used capacity (TB),
    printf CONFOUT ( "%.3f,", ConvSizeUnits( "TB", $c->{tier1_flash_capacity} ) );
    # TIER-Enterprise used capacity (TB),
    printf CONFOUT ( "%.3f,", ConvSizeUnits( "TB", $c->{tier_enterprise_capacity} ) );
    # TIER-Nearline used capacity (TB),
    printf CONFOUT ( "%.3f,", ConvSizeUnits( "TB", $c->{tier_nearline_capacity} ) );
    # compression virtual capacity (TB),compression compressed capacity (TB),compression uncompressed capacity (TB),
    printf CONFOUT ( "%.3f,%.3f,%.3f,", ConvSizeUnits( "TB", $c->{compression_virtual_capacity} ), ConvSizeUnits( "TB", $c->{compression_compressed_capacity} ), ConvSizeUnits( "TB", $c->{compression_uncompressed_capacity} ) );
    # used capacity before reduction (TB),used capacity after reduction (TB),
    printf CONFOUT ( "%.3f,%.3f,", ConvSizeUnits( "TB", $c->{used_capacity_before_reduction} ), ConvSizeUnits( "TB", $c->{used_capacity_after_reduction} ) );
    # overhead capacity (TB),deduplication capacity saving (TB),reclaimable capacity (TB).
    printf CONFOUT ( "%.3f,%.3f,%.3f,", ConvSizeUnits( "TB", $c->{overhead_capacity} ), ConvSizeUnits( "TB", $c->{deduplication_capacity_saving} ), ConvSizeUnits( "TB", $c->{reclaimable_capacity} ) );
    # site id,site name,owner type,owner id,owner name,
    printf CONFOUT ( "%s,%s,%s,%s,%s,", $c->{site_id}, $c->{site_name}, $c->{owner_type}, $c->{owner_id}, $c->{owner_name} );
    printf CONFOUT ( "\n" );
  }
}

sub PrintVolumeCapacityStatistics {

  my $unit = "GB";
  my $hdrline = "volume id,volume name,volume copy id,pool id,pool name,";
  $hdrline .= "logical provisioned capacity ($unit),logical used capacity ($unit),logical real capacity ($unit),logical free capacity ($unit),overallocation ($unit),";
  $hdrline .= "TIER-SCM used capacity ($unit),TIER-0-Flash used capacity ($unit),TIER-1-Flash used capacity ($unit),TIER-Enterprise used capacity ($unit),TIER-Nearline used capacity ($unit),";
  $hdrline .= "space efficient copy active,thin savings ($unit),sw compression active,sw compression savings ($unit),data reduction active,used_capacity_before_reduction ($unit),total savings ($unit),";
  $hdrline .= "io group id,io group name,volume copy count,space efficient volume copy count,compressed volume copy count,deduplicated volume copy count";

  print CONFOUT "\nVolume Capacity Statistics\n";
  print CONFOUT   "--------------------------\n";
  print CONFOUT $hdrline, "\n";

  my $volume  = $cfg_ref->{'svc_vdsk'};
  my @reclist = keys( %{$volume} );
  foreach my $rec ( sort(@reclist) ) {
    # Suppress Snapshot Volumes
    if ( defined $volume->{$rec}->{'is_snapshot'} && $volume->{$rec}->{'is_snapshot'} eq "yes" ) { next; }
    # Suppress FC target snapshot Volumes
    if ( $nofcsnapshot && defined $cfg_ref->{svc_vdsk}->{$rec}->{'fc_tgt_volume_type'} && $cfg_ref->{svc_vdsk}->{$rec}->{'fc_tgt_volume_type'} eq "snapshot" ) { next; }
    #
    my $volume_copy_list = &VolumeCopyList( $volume->{$rec} );

    for my $volume_copy ( sort @{$volume_copy_list} ) {
      #
      my ( $pool_id, $pool_name ) = VolumePoolIdName( $volume->{$rec}, $volume_copy );

      my $logical_provisioned_capacity = &VolumeLogicalProvisionedCapacity( $volume->{$rec}, $volume_copy );
      my ( $logical_used_capacity, $logical_real_capacity, $logical_free_capacity, $overallocation )  = &VolumeLogicalCapacity( $volume->{$rec}, $volume_copy);
      my ( $thinprov_active, $thinprov_savings) = &VolumeThinSavingsCapacity( $volume->{$rec}, $volume_copy );
      my ( $compress_active, $compress_savings) = &VolumeSwcompressionCapacity( $volume->{$rec}, $volume_copy );
      my ( $dedup_active, $capacity_before_reduction) = &VolumeDeduplicationCapacity( $volume->{$rec}, $volume_copy );

      # volume id,volume name,volume copy id,pool id,pool name,
      printf CONFOUT ( "%d,%s,%s,%s,%s,", $volume->{$rec}->{'id'}, $volume->{$rec}->{'name'}, $volume_copy, $pool_id, $pool_name );
      # logical provisioned capacity (GB),logical used capacity (GB),logical real capacity (GB),logical free capacity (GB),overallocation (GB),
      printf CONFOUT ( "%.3f,%.3f,%.3f,%.3f,%.3f,", ConvSizeUnits( $unit, $logical_provisioned_capacity ), ConvSizeUnits( $unit, $logical_used_capacity ), ConvSizeUnits( $unit, $logical_real_capacity ), ConvSizeUnits( $unit, $logical_free_capacity ), $overallocation );
      # TIER-SCM used capacity ($unit),TIER-0-Flash used capacity ($unit),
      printf CONFOUT ( "%.3f,%.3f,", ConvSizeUnits( $unit, &VolumeTierUsedCapacity( $volume->{$rec}, $volume_copy, "tier_scm" ) ), ConvSizeUnits( $unit, &VolumeTierUsedCapacity( $volume->{$rec}, $volume_copy, "tier0_flash" ) ) );
      # TIER-1-Flash used capacity ($unit),TIER-Enterprise used capacity ($unit),
      printf CONFOUT ( "%.3f,%.3f,", ConvSizeUnits( $unit, &VolumeTierUsedCapacity( $volume->{$rec}, $volume_copy, "tier1_flash" ) ), ConvSizeUnits( $unit, &VolumeTierUsedCapacity( $volume->{$rec}, $volume_copy, "tier_enterprise" ) ) );
      # TIER-Nearline used capacity ($unit),
      printf CONFOUT ( "%.3f,", ConvSizeUnits( $unit, &VolumeTierUsedCapacity( $volume->{$rec}, $volume_copy, "tier_nearline" ) ) );
      # space efficient copy active,thin savings ($unit),sw compression active,sw compression savings ($unit),data reduction active,used_capacity_before_reduction ($unit),total savings ($unit),
      printf CONFOUT ( "%s,%.3f,%s,%.3f,%s,%.3f,", $thinprov_active, ConvSizeUnits( $unit, $thinprov_savings ), $compress_active, ConvSizeUnits( $unit, $compress_savings ), $dedup_active, ConvSizeUnits( $unit, $capacity_before_reduction ) );
      # io group id,io group name,volume copy count,space efficient volume copy count,compressed volume copy count, deduplicated volume copy count
      if ( $volume_copy eq "-" ) {
        printf CONFOUT ( "%d,%s,%d,%d,%d,%d,", $volume->{$rec}->{'IO_group_id'}, $volume->{$rec}->{'IO_group_name'}, $volume->{$rec}->{'copy_count'}, $volume->{$rec}->{'se_copy_count'},  $volume->{$rec}->{'compressed_copy_count'}, $volume->{$rec}->{'deduplicated_copy_count'} );
        }
        else {
        printf CONFOUT ( ",,,,,," );
      }
      printf CONFOUT ("\n");
    }
  }
  print CONFOUT "\n";
}

# -------------------------------------------------------------------------------------------------
