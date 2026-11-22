package IBMTSM;

use strict;
use warnings;

use JSON qw(encode_json decode_json);
use Data::Dumper;
use Xormon;
use XormonLogger;
use Time::Local;
use FindBin;

use Time::Local;
use POSIX qw(ceil);

my $start_time;
my $ssh_connect;
my @architecture;
my $logger;
my %nodes;

my $MAIN_DIR = $FindBin::Bin;

my %HEADER = (
  pool => {
    cmd    => "select stgpool_name as label,maxscratch,numscratchused,pct_utilized,est_capacity_mb*1024*1024 as capacity,dedup_space_saved_mb*1024*1024 as dedup_space_saved,comp_space_saved_mb*1024*1024 as comp_space_saved from stgpools",
    header => [ "label", "maxscratch", "numscratchused", "utilization_percent", "capacity", "dedup_space_saved", "comp_space_saved" ],
    file   => "pool.csv",
  },
  libs => {
    cmd    => "select library_name,drive_name,online from drives",
    header => [ "library_name", "drive_name", "online" ],
    file   => "libs.csv",
  },
  library => {
    cmd    => "select library_name as label, status ,count(*) scratch_vols from libvolumes group by status, library_name order by library_name",
    header => [ "label", "status", "scratch_vols" ],
    file   => "library.csv",
  },
  volume => {
    cmd    => "select volume_name,stgpool_name,devclass_name,est_capacity_mb*1024*1024 as capacity,scaledcap_applied,pct_utilized,status,access,pct_reclaim,scratch,error_state,num_sides,times_mounted,write_pass,last_write_date,last_read_date,pending_date,write_errors,read_errors,location,mvslf_capable,chg_time,chg_admin,begin_rclm_date,end_rclm_date,vol_encr_keymgr,block_protect,null as encrypted,null as compressed,null as compressed_capacity from volumes",
    header => [ "volume_name", "stgpool_name", "devclass_name", "capacity", "scaledcap_applied", "utilization_percent", "status", "access", "pct_reclaim", "scratch", "error_state", "num_sides", "times_mounted", "write_pass", "last_write_date", "last_read_date", "pending_date", "write_errors", "read_errors", "location", "mvslf_capable", "chg_time", "chg_admin", "begin_rclm_date", "end_rclm_date", "vol_encr_keymgr", "block_protect", "encrypted", "compressed", "compressed_capacity" ],
    file   => "volume.csv",
  },
  activity => {
    cmd    => qq(select activity as label,sum(examined) as sum_examined,sum(affected) as sum_affected,sum(failed) as sum_failed,sum(bytes) as sum,sum(bytes_protected) as sum_protected,sum(bytes_written) as sum_written,sum(comp_savings) as sum_compress_savings from summary where start_time \\> current_timestamp - 1 hour group by activity),
    header => [ "label", "examined", "affected", "failed", "used", "protected", "written", "compress_savings" ],
    file   => "activity.csv",
  },
  node => {
    cmd    => "select node_name,node_id,platform_name,domain_name,compression,archdelete,backdelete,locked,lastacc_time,lastsess_duration,lastsess_mediawait,client_version,client_release,client_level,client_sublevel,client_os_level,option_set,nodetype,tcp_name,tcp_address,guid,collocgroup_name,macaddr from nodes",
    header => [ "node_name", "node_id", "platform", "domain_name", "compression", "archdelete", "backdelete", "locked", "lastacc_time", "lastsess_duration", "lastsess_mediawait", "client_version", "client_release", "client_level", "client_sublevel", "client_os_level", "option_set", "nodetype", "tcp_name", "tcp_address", "guid", "collocgroup_name", "macaddr" ],
    file   => "node.csv",
  },
  occupancy => {
    cmd    => "select node_name,type,filespace_name,stgpool_name,num_files,physical_mb*1024*1024 as physical,logical_mb*1024*1024 as logical,reporting_mb*1024*1024 as reporting,filespace_id from occupancy",
    header => [ "node_name", "type", "filespace_name", "stgpool_name", "num_files", "physical", "logical", "reporting", "filespace_id" ],
    file   => "occupancy.csv",
  },
  associations => {
    cmd    => "SELECT associations.node_name, associations.schedule_name, substr(client_schedules.description,1,40) as DESCRIPTION, substr(client_schedules.objects,1,40) as OBJECTS, client_schedules.starttime, client_schedules.perunits, substr(client_schedules.dayofweek,1,20) as DAYOFWEEK FROM associations,client_schedules WHERE associations.domain_name=client_schedules.domain_name AND associations.schedule_name=client_schedules.schedule_name ORDER BY associations.domain_name,associations.node_name, associations.schedule_name",
    header => [ "node_name", "schedule_name", "description", "objects", "starttime", "perunits", "dayofweek" ],
    file   => "associations.csv",
  },
  path => {
    cmd    => "select source_name,source_type,destination_name,destination_type,library_name,node_name,device,lun,initiator_id,directory,online,last_update from paths",
    header => [ "source_name", "source_type", "destination_name", "destination_type", "library_name", "node_name", "device", "lun", "initiator_id", "directory", "online", "last_update" ],
    file   => "path.csv",
  },
  drives => {
    cmd    => "select library_name,drive_name,device_type,online,acs_drive_id,drive_state,allocated_to,last_update,drive_serial,volume_name,wwn from drives",
    header => [ "library_name", "drive_name", "device_type", "online", "acs_drive_id", "drive_state", "allocated_to", "last_update", "drive_serial", "volume_name", "wwn" ],
    file   => "drives.csv",
  },
  fullpath => {
    cmd    => "SELECT b.source_name as source_name, a.library_name as library, a.drive_name as drive,a.drive_serial as serial, b.device as device,a.drive_state as drive_state, volume_name as volume,a.online as drive_online, b.online as path_online FROM drives a, paths b WHERE a.drive_name=b.destination_name and a.library_name=b.library_name",
    header => [ "source_name", "library", "drive", "serial", "device", "drive_state", "volume", "drive_online", "path_online" ],
    file   => "fullpath.csv",
  },
  filespaces => {
    cmd    => "select filespace_name,node_name,filespace_id,filespace_type,capacity*1024*1024 as capacity,pct_util as pct_utilized,backup_start,backup_end,filespace_hexname,last_backup_complete,last_archive_complete,null as last_snapshot_complete,macaddr from filespaces",
    header => [ "filespace_name", "node_name", "filespace_id", "filespace_type", "capacity", "utilization_percent", "backup_start", "backup_end", "filespace_hexname", "last_backup_complete", "last_archive_complete", "last_snapshot_complete", "macaddr" ],
    file   => "filespaces.csv",
  },
  db => {
    cmd    => "select database_name,tot_file_system_mb*1024*1024 as tot_file_system,used_db_space_mb*1024*1024 as used_db_space,free_space_mb*1024*1024 as free_space,total_pages,usable_pages,used_pages,free_pages,buff_hit_ratio,total_buff_req,sort_overflow,pkg_hit_ratio,last_reorg,full_dev_class,num_backup_incr,last_backup_date,physical_volumes,num_backup_streams,compress_db_backups,null as encrypt_db_backups,srvmon_used_space_mb*1024*1024 as srvmon_used_space from db",
    header => [ "database_name", "tot_file_system", "used_db_space", "free_space", "total_pages", "usable_pages", "used_pages", "free_pages", "buff_hit_ratio", "total_buff_req", "sort_overflow", "pkg_hit_ratio", "last_reorg", "full_dev_class", "num_backup_incr", "last_backup_date", "physical_volumes", "num_backup_streams", "compress_db_backups", "encrypt_db_backups", "srvmon_used_space" ],
    file   => "db.csv",
  },
  log => {
    cmd    => "select active_log_dir,total_space_mb*1024*1024 as total_space,used_space_mb*1024*1024 as used_space,free_space_mb*1024*1024 as free_space,activelog_tol_fs_mb*1024*1024 as activelog_tol_fs,activelog_used_fs_mb*1024*1024 as activelog_used,activelog_free_fs_mb*1024*1024 as activelog_free,arch_log_dir,archlog_tol_fs_mb*1024*1024 as archlog_tol_fs,archlog_used_fs_mb*1024*1024 as archlog_used_fs,archlog_free_fs_mb*1024*1024 as archlog_free_fs,arch_log_compressed,mirror_log_dir,mirlog_tol_fs_mb*1024*1024 as mirlog_tol_fs,mirlog_used_fs_mb*1024*1024 as mirlog_used_fs,mirlog_free_fs_mb*1024*1024 as mirlog_free_fs,afailover_log_dir,afailover_tol_fs_mb*1024*1024 as afailover_tol_fs,afailover_used_fs_mb*1024*1024 as afailover_used_fs,afailover_free_fs_mb*1024*1024 as afailover_free_fs from log",
    header => [ "active_log_dir", "total_space", "used_space", "free_space", "activelog_tol_fs", "activelog_used_fs", "activelog_free_fs", "arch_log_dir", "archlog_tol_fs", "archlog_used_fs", "archlog_free_fs", "arch_log_compressed", "mirror_log_dir", "mirlog_tol_fs", "mirlog_used_fs", "mirlog_free_fs", "afailover_log_dir", "afailover_tol_fs", "afailover_used_fs", "afailover_free_fs" ],
    file   => "log.csv",
  },
  version => {
    cmd    => "SELECT server_name, platform,TRIM(CHAR(version))||'.'||TRIM(CHAR(release))||'.'||TRIM(CHAR(level))||'-'||TRIM(CHAR(sublevel)) as Version,server_hla, server_lla, crossdefine, licensecompliance FROM status",
    header => [ "SERVER_NAME", "PLATFORM", "VERSION", "SERVER_HLA", "SERVER_LLA", "CROSSDEFINE", "LICENSECOMPLIANCE" ],
    file   => "version.csv",
  },
  nodeactivity => {
    cmd    => qq(select entity, activity, sum(bytes) as sum from summary where activity in ('BACKUP', 'ARCHIVE') and start_time \\> current_timestamp - 1 hour group by entity,activity),
    header => [ "entity", "activity", "sum" ],
    file   => "nodeactivity.csv",
  },
  monstatus => {
    cmd    => "query monitorstatus ST=e",
    header => [ "server_name", "activity_date", "activity_name", "element_name", "element", "element string", "element_state" ],
    file   => "monstatus.csv",
  },
  nodeevent => {
    cmd    => qq(SELECT schedule_name,TO_CHAR(CHAR(scheduled_start),'YYYY-MM-DD HH24:MI:SS') as scheduled_start,TRANSLATE('a bc:de:fg', DIGITS(completed - actual_start), '_______abcdefgh_____',' ') as elaptime,node_name, status FROM events WHERE status != 'Future' AND trim(domain_name) is not Null and scheduled_start \\> current_timestamp - 1 day),
    header => [ "schedule_name", "scheduled_start", "elaptime", "node_name", "status" ],
    file   => "nodeevent.csv",
  },
  adminevent => {
    cmd    => qq(SELECT schedule_name,TO_CHAR(CHAR(scheduled_start),'YYYY-MM-DD HH24:MI:SS') as scheduled_start,TRANSLATE('a bc:de:fg', DIGITS(completed - actual_start), '_______abcdefgh_____',' ') as elaptime,node_name,status FROM events WHERE status != 'Future' AND trim(domain_name) is Null and SCHEDULE_NAME not like 'UNLOCK_OPERATOR' and scheduled_start \\> current_timestamp - 1 days),
    header => [ "schedule_name", "scheduled_start", "elaptime", "node_name", "status" ],
    file   => "adminevent.csv",
  },
  activlog => {
    cmd    => qq(SELECT * FROM actlog WHERE date_time \>\= current_timestamp-24 hours and severity = 'E'),
    header => [ "date_time", "msgno", "severity", "message", "originator", "nodename", "ownername", "schedname", "servername" ],
    file   => "activlog.csv",
  },
  sur_cap => {
    cmd    => qq(select TOTALSUROCC_TB*1024*1024*1024*1024, TOTALSURRETOCC_TB*1024*1024*1024*1024, FRONTEND_CAP*1024*1024 from status),
    header => [ "totalsurocc", "totalsurretocc", "frontend_cap" ],
    file   => "sur_cap.csv",
  },
  winvirtual => {
    cmd    => qq(SELECT AS_ENTITY as DOMAIN, SUB_ENTITY as node_name, TO_CHAR(START_TIME, 'YYYY-MM-DD HH24:MI:SS') AS START_TIME, TO_CHAR(END_TIME, 'YYYY-MM-DD HH24:MI:SS') AS END_TIME,SUCCESSFUL,FAILED,COMPLETION_CODE FROM SUMMARY_EXTENDED WHERE ACTIVITY_DETAILS in('VMware', 'Hyper-V'  ) and START_TIME \\> current_timestamp-24 hours AND ACTIVITY_TYPE NOT LIKE '%Data mover backup%' and  SUCCESSFUL != 'YES' order by AS_ENTITY , SUB_ENTITY),
    header => [ "domain", "node_name", "start_time", "end_time", "successful", "failed", "completion_code" ],
    file   => "winvirtual.csv",
  },
  driveusage => {
    cmd    => qq(SELECT drive_name, SUBSTR(TO_CHAR(CHAR(start_time),'YYYY-MM-DD-HH24-MI-SS'),1,25) AS START_TIME,SUBSTR(TO_CHAR(CHAR(end_time),'YYYY-MM-DD HH24:MI:SS'),1,25) AS END_TIME,(SUM(TIMESTAMPDIFF(4,CHAR(end_time-start_time)))) AS "MINUTES" FROM summary WHERE activity='TAPE MOUNT' AND end_time \\> current_timestamp - 1 hour GROUP BY start_time,end_time,drive_name),
    header => [ "drive_name", "start_time", "end_time", "minutes" ],
    file   => "driveusage.csv",
    }

    #SELECT entity, urrent_timestamp-24 hours AND start_time <current_timestamp GROUP BY entity ORDER BY "GB"
);

my %CONF_HEADER = (
  nodeeventhour => {
    cmd    => qq(SELECT schedule_name,TO_CHAR(CHAR(scheduled_start),'YYYY-MM-DD HH24:MI:SS') as scheduled_start,TRANSLATE('a bc:de:fg', DIGITS(completed - actual_start), '_______abcdefgh_____',' ') as elaptime,node_name, status FROM events WHERE status != 'Future' AND trim(domain_name) is not Null and scheduled_start \\> current_timestamp - 1 day),
    header => [ "schedule_name", "scheduled_start", "elaptime", "node_name", "status" ],
    file   => "nodeeventhour.csv",
  },
  nodeeventday => {
    cmd    => qq(SELECT schedule_name,TO_CHAR(CHAR(scheduled_start),'YYYY-MM-DD HH24:MI:SS') as scheduled_start,TRANSLATE('a bc:de:fg', DIGITS(completed - actual_start), '_______abcdefgh_____',' ') as elaptime,node_name, status FROM events WHERE status != 'Future' AND trim(domain_name) is not Null and scheduled_start \\> current_timestamp - 7 day),
    header => [ "schedule_name", "scheduled_start", "elaptime", "node_name", "status" ],
    file   => "nodeeventday.csv",
  },
  nodeeventweek => {
    cmd    => qq(SELECT schedule_name,TO_CHAR(CHAR(scheduled_start),'YYYY-MM-DD HH24:MI:SS') as scheduled_start,TRANSLATE('a bc:de:fg', DIGITS(completed - actual_start), '_______abcdefgh_____',' ') as elaptime,node_name, status FROM events WHERE status != 'Future' AND trim(domain_name) is not Null and scheduled_start \\> current_timestamp - 30 day),
    header => [ "schedule_name", "scheduled_start", "elaptime", "node_name", "status" ],
    file   => "nodeeventweek.csv",
  },
  admineventhour => {
    cmd    => qq(SELECT schedule_name,TO_CHAR(CHAR(scheduled_start),'YYYY-MM-DD HH24:MI:SS') as scheduled_start,TRANSLATE('a bc:de:fg', DIGITS(completed - actual_start), '_______abcdefgh_____',' ') as elaptime,node_name,status FROM events WHERE status != 'Future' AND trim(domain_name) is Null and SCHEDULE_NAME not like 'UNLOCK_OPERATOR' and scheduled_start \\> current_timestamp - 1 days),
    header => [ "schedule_name", "scheduled_start", "elaptime", "node_name", "status" ],
    file   => "admineventhour.csv",
  },
  admineventday => {
    cmd    => qq(SELECT schedule_name,TO_CHAR(CHAR(scheduled_start),'YYYY-MM-DD HH24:MI:SS') as scheduled_start,TRANSLATE('a bc:de:fg', DIGITS(completed - actual_start), '_______abcdefgh_____',' ') as elaptime,node_name,status FROM events WHERE status != 'Future' AND trim(domain_name) is Null and SCHEDULE_NAME not like 'UNLOCK_OPERATOR' and scheduled_start \\> current_timestamp - 7 days),
    header => [ "schedule_name", "scheduled_start", "elaptime", "node_name", "status" ],
    file   => "admineventday.csv",
  },
  admineventweek => {
    cmd    => qq(SELECT schedule_name,TO_CHAR(CHAR(scheduled_start),'YYYY-MM-DD HH24:MI:SS') as scheduled_start,TRANSLATE('a bc:de:fg', DIGITS(completed - actual_start), '_______abcdefgh_____',' ') as elaptime,node_name,status FROM events WHERE status != 'Future' AND trim(domain_name) is Null and SCHEDULE_NAME not like 'UNLOCK_OPERATOR' and scheduled_start \\> current_timestamp - 30 days),
    header => [ "schedule_name", "scheduled_start", "elaptime", "node_name", "status" ],
    file   => "admineventweek.csv",
  },
  winvirtualhour => {
    cmd    => qq(SELECT AS_ENTITY as DOMAIN, SUB_ENTITY as node_name, TO_CHAR(START_TIME, 'YYYY-MM-DD HH24:MI:SS') AS START_TIME, TO_CHAR(END_TIME, 'YYYY-MM-DD HH24:MI:SS') AS END_TIME,SUCCESSFUL,FAILED,COMPLETION_CODE FROM SUMMARY_EXTENDED WHERE ACTIVITY_DETAILS in('VMware', 'Hyper-V'  ) and START_TIME \\> current_timestamp-24 hours AND ACTIVITY_TYPE NOT LIKE '%Data mover backup%'order by AS_ENTITY , SUB_ENTITY),
    header => [ "domain", "node_name", "start_time", "end_time", "successful", "failed", "completion_code" ],
    file   => "winvirtualhour.csv",
  },
  winvirtualday => {
    cmd    => qq(SELECT AS_ENTITY as DOMAIN, SUB_ENTITY as node_name, TO_CHAR(START_TIME, 'YYYY-MM-DD HH24:MI:SS') AS START_TIME, TO_CHAR(END_TIME, 'YYYY-MM-DD HH24:MI:SS') AS END_TIME,SUCCESSFUL,FAILED,COMPLETION_CODE FROM SUMMARY_EXTENDED WHERE ACTIVITY_DETAILS in('VMware', 'Hyper-V'  ) and START_TIME \\> current_timestamp-7 days AND ACTIVITY_TYPE NOT LIKE '%Data mover backup%' order by AS_ENTITY , SUB_ENTITY),
    header => [ "domain", "node_name", "start_time", "end_time", "successful", "failed", "completion_code" ],
    file   => "winvirtualday.csv",
  },
  winvirtualweek => {
    cmd    => qq(SELECT AS_ENTITY as DOMAIN, SUB_ENTITY as node_name, TO_CHAR(START_TIME, 'YYYY-MM-DD HH24:MI:SS') AS START_TIME, TO_CHAR(END_TIME, 'YYYY-MM-DD HH24:MI:SS') AS END_TIME,SUCCESSFUL,FAILED,COMPLETION_CODE FROM SUMMARY_EXTENDED WHERE ACTIVITY_DETAILS in('VMware', 'Hyper-V'  ) and START_TIME \\> current_timestamp- 30 days AND ACTIVITY_TYPE NOT LIKE '%Data mover backup%' order by AS_ENTITY , SUB_ENTITY),
    header => [ "domain", "node_name", "start_time", "end_time", "successful", "failed", "completion_code" ],
    file   => "winvirtualweek.csv",
  },
  driveusagehour => {
    cmd    => qq(SELECT drive_name, SUBSTR(TO_CHAR(CHAR(start_time),'YYYY-MM-DD-HH24-MI-SS'),1,25) AS START_TIME,SUBSTR(TO_CHAR(CHAR(end_time),'YYYY-MM-DD HH24:MI:SS'),1,25) AS END_TIME,(SUM(TIMESTAMPDIFF(4,CHAR(end_time-start_time)))) AS "MINUTES" FROM summary WHERE activity='TAPE MOUNT' AND start_time \\> current_timestamp - 24 hours GROUP BY start_time,end_time,drive_name),
    header => [ "drive_name", "start_time", "end_time", "minutes" ],
    file   => "driveusagehour.csv",
  },
);

my %severities = (
  "I" => "Informational",    #	General information, normal operation status.
  "W" => "Warning",          #	A non-critical issue occurred; attention may be required.
  "E" => "Error",            #	A problem occurred that did not stop the operation, but may have affected it.
  "S" => "Severe Error",     # 	A significant problem occurred, potentially impacting TSM functionality.
  "U" => "Unknown",          #  Unspecified	Used when severity is unknown or not set. May appear in custom messages.
  "D" => "Diagnostic",       #  Debug	Messages used for diagnostic/debugging purposes (rare in production).
);

##my $filetime = filetime($start_time);
##my $filename_perf = "$tsmdir/$alias" . "_ibmtsmperf_" . "$filetime" . ".out.tmp";
#my $filename_conf = "$tsmdir/$alias" . "_ibmtsmconf.out.tmp";

sub translate_metrics {
  my $metric = shift;

  my %metrics = (
    total                 => "capacity_total",
    free                  => "capacity_free",
    used                  => "capacity_used",
    protected             => "capacity_protected",
    written               => "capacity_written",
    examined              => "files_examined",
    affected              => "files_affected",
    failed                => "files_failed",
    compress_savings      => "compression_saving",
    db_total              => "capacity_total",
    db_used               => "capacity_used",
    db_free               => "capacity_free",
    db_pkg_hit_ratio      => "cache_hit_ration",
    db_buff_hit_ratio     => "buffer_hit_ratio",
    log_total             => "log_capacity_total",
    log_used              => "log_capacity_used",
    log_free              => "log_capacity_free",
    log_active_tolal      => "active_capacity_total",
    log_active_used       => "active_capacity_used",
    log_active_free       => "active_capacity_free",
    log_afailover_tolal   => "failover_capacity_total",
    log_afailover_used    => "failover_capacity_used",
    log_afailover_free    => "failover_capacity_free",
    log_mirror_tolal      => "mirror_capacity_total",
    log_mirror_used       => "mirror_capacity_used",
    log_mirror_free       => "mirror_capacity_free",
    log_archive_tolal     => "archive_capacity_total",
    log_archive_used      => "archive_capacity_used",
    log_archive_free      => "archive_capacity_free",
    volume_sum            => "volumes_count",
    volume_error_state    => "volumes_count_error",
    volume_access         => "volumes_access",
    volume_nonaccess      => "volumes_nonaccess",
    node_sum              => "nodes_count",
    node_locked           => "nodes_count_locked",
    library_sum           => "library_count",
    library_scratch       => "scratch",
    library_private       => "private",
    library_scratch_ratio => "scratch_ratio",
    admin_schedule_errored  => "schedule_missed",
    node_schedule_failed  => "schedule_errored",
    pct_utilized          => "utilization_percent",
    files                 => "files_count",
    backup                => "backup_capacity_total",
    archive               => "archive_capacity_total",
    maxscratch            => "scratch_max",
    numscratchused        => "scratch_used",
  );

  return defined $metrics{$metric} ? $metrics{$metric} : $metric;
}

sub collect_conf {
  my $xormon = shift;
  my $cfg    = shift;

  my $hostcfg_id  = $cfg->{hostcfg_id};
  my $host_alias  = $cfg->{hostalias};
  my $ip          = $cfg->{sshHost};
  my $port        = $cfg->{sshPort};
  my $user        = $cfg->{sshUsername};
  my $password    = defined $cfg->{sshPassword} ? $cfg->{sshPassword} : "";
  my $dsmadmcuser = $cfg->{dsmadmcUsername};
  my $dsmadmcpass = $cfg->{dsmadmcPassword};
  my $stanza      = $cfg->{stanza};
  my $ms_data     = $xormon->getMicroserviceVariables();
  my $variables   = $ms_data->{microserviceVariables};
  my $reset_hour  = 8;
  $cfg->{microservice_data} = $xormon->getData();

  if ( ref($variables) eq "ARRAY" and scalar( @{$variables} ) > 0 ) {
    foreach my $variable ( @{$variables} ) {
      if ( $variable->{key} eq "CONF_RESET_HOUR" ) {
        $reset_hour = $variable->{value};
      }
    }
  }
  my %conf_intervals = (
    hour => 3600,
    day  => 86400,
    week => 604800,
  );

  my %microservice_data = defined $cfg->{microservice_data} ? %{$cfg->{microservice_data}} : ();
  my $current_hour = (localtime(time))[2];
  for my $type (keys %conf_intervals) {
    next if($current_hour != $reset_hour);
    if (defined $microservice_data{confchecks}{$type}) {
      next if (time - $microservice_data{confchecks}{$type}) < $conf_intervals{$type};
    }
    $microservice_data{confchecks}{$type} = time;
    $xormon->saveData(\%microservice_data);

    my $data_type   = "nodeevent$type";
    my %perf;
    my %conf;
    my $time = time;

    my $remote_folder = "/tmp/TSMDATA";
    my $local_folder  = "$MAIN_DIR/iostats";
    $logger = XormonLogger->new( 'ibmtsm', $hostcfg_id, $host_alias );

    my $device_health_check = 0;
    my @health_status;

    unless ( -e $local_folder ) {
      mkdir( "$local_folder", 0777 ) || $logger->error( "Cannot mkdir $local_folder: $!" . __FILE__ . ":" . __LINE__ ) && return;
    }

    $logger->info("Establishing ssh connection $ip:$port - $user");
    my $ssh_connect;
    if ($cfg->{'isKeyFile'} == 1 && defined $cfg->{'sshKeyFile'} && $cfg->{'sshKeyFile'} ne "") {
      $ssh_connect = Xormon::openssh_new_keyfile( $ip, $port, $user, 30, $cfg->{'sshKeyFile'} );
    } elsif ($password ne "") {
      $ssh_connect = Xormon::openssh_new( $ip, $port, $user, 30, $password );
    }

    if (!defined $ssh_connect || $ssh_connect =~ m/^Error|^ERROR/ ) {
      $logger->error("Connection failed: $ssh_connect - closing session for $ip:$port - $user");
      close_session($ssh_connect);
      return 1;
    }

    #print "contents of a connection";
    #warn Dumper $ssh_connect;
    my $collect_data = 1;

    my %result = %{ run_ssh( $ssh_connect, "mkdir -p $remote_folder" ) };
    if ( defined $result{errors} and defined $result{errors}[0] ) {
      for my $error ( @{ $result{errors} } ) {

        #$error =~ s/-se=$stanza -id=$dsmciuser -pass=$dsmcipass//g;
        $logger->error("command for dir creation had an error $error  ($ip:$port - $user)");
      }
      push( @health_status, { "item_id" => $hostcfg_id, "type" => "connection", "status" => "error", "data" => join( " ", @{ $result{errors} } ) } );

      $collect_data = 0;
      $logger->error("Cannot create a folder for collected data $remote_folder ($ip:$port - $user)");
      return 666;
    }
    else {
      push( @health_status, { "item_id" => $hostcfg_id, "type" => "connection", "status" => "ok" } );
    }

    my %hash = ();
    unless ( $ip eq "10.22.111.138" and $user eq "lpar2rrd" ) {
      $logger->info("START Data collection $ip:$port - $user");

      for my $name ( keys %CONF_HEADER ) {

        #next if ($name ne "path");
        my $cmd;
        $cmd = qq(dsmadmc -errorlogname=/tmp/xormon-dsmerror.log -se=$stanza -id=$dsmadmcuser -pass=$dsmadmcpass -noconfirm -dataonly=yes -COMMAdelimited -OUTfile="$remote_folder/$host_alias-$CONF_HEADER{$name}{file}" "$CONF_HEADER{$name}{cmd}");
        my %result = %{ run_ssh( $ssh_connect, $cmd ) };
        if ( defined $result{errors} and defined $result{errors}[0] ) {
          for my $error ( @{ $result{errors} } ) {

            #$error =~ s/-se=$stanza -id=$dsmciuser -pass=$dsmcipass//g;
            $logger->error("command for $name had an error $error  ($ip:$port - $user)");
          }
          if ( $name eq "pool" ) {
            push( @health_status, { "item_id" => $hostcfg_id, "type" => "data", "status" => "error", "data" => join( " ", @{ $result{errors} } ) } );
          }
          next;
        }
        else {
          if ( $name eq "pool" ) {
            push( @health_status, { "item_id" => $hostcfg_id, "type" => "data", "status" => "ok" } );
          }
        }
        $logger->info("END Data collection FOR $name ($ip:$port - $user)");

      }
      $logger->info("END Data collection ($ip:$port - $user)");
    }

    my @collected_data_for = ();
    $logger->info("START Data downloading ($ip:$port - $user)");
    for my $data_type ( keys %CONF_HEADER ) {
      my @files = ("$remote_folder/$host_alias-$CONF_HEADER{$data_type}{file}");
      my %SCP_result;
      eval { %SCP_result = %{ Xormon::openssh_getfile( $ssh_connect, \@files, $local_folder, 300 ) }; };

      #if (%SCP_result and (defined $SCP_result{$files[0]} and $SCP_result{$files[0]} eq "success") and
      if ( -e "$local_folder/$host_alias-$CONF_HEADER{$data_type}{file}" ) {
        push( @collected_data_for, $data_type );
      }
      else {
        $logger->error("Downloading file $files[0] failed with an error: $SCP_result{$files[0]}");
      }

      $logger->info("END Data downloading FOR $data_type ($ip:$port - $user)");
    }

    $logger->info("END Data downloading ($ip:$port - $user)");

    $logger->info("Closing connection for ($ip:$port - $user)");
    close_session($ssh_connect);

    my %end_data;

    my @parents = ();
    push( @architecture, create_arch( $hostcfg_id, $host_alias, "device", \@parents, $hostcfg_id ) );
    @parents = ($hostcfg_id);

    my %nodes;

    foreach my $data_type (@collected_data_for) {
      my $header_ref = $CONF_HEADER{$data_type}{header};
      my $file       = "$local_folder/$host_alias-$CONF_HEADER{$data_type}{file}";

      open( my $FILE, "< $file" ) || $logger->error( "Can't open $file : $!" . __FILE__ . ":" . __LINE__ ) && next;
      my @lines = <$FILE>;
      close($FILE);
      chomp(@lines);

      my %converted_csv = %{ csv_to_hash( $data_type, \@lines, $header_ref ) };

      if ( scalar @lines <= 3 and grep( /Return code|No match found using this criteria./, @lines ) ) {
        $logger->info("Skipping data for $data_type ($ip:$port - $user)");
        print Dumper \@lines;
        next;
      }

      #ANS8023E_Unable_to_establish_session_with_server
      #ANS1017E_Session_rejected:_TCP/IP_connection_failure.

      for my $row ( @{ $converted_csv{$data_type} } ) {
        my %hashed_row = %{$row};
        my $id_base    = get_id_base($data_type);
        my $id_name    = $hashed_row{ defined $id_base ? $id_base : "" };
        my $fine_n     = $id_name ? $id_name : "";
        my $id         = Xormon::create_hash_key_long( $hostcfg_id . $fine_n );

        if ( $data_type ne "library" and $data_type ne "nodeactivity" ) {
          if ( !defined $end_data{conf}{$data_type} ) {
            $end_data{conf}{$data_type} = [];
          }
          push( @{ $end_data{conf}{$data_type} }, \%hashed_row );
        }
      }

      for my $subsystem ( keys %{ $end_data{conf} } ) {

        #$conf{$id}{$key} = encode_json($converted_csv{conf}{$id}{$key});
        #print Dumper $end_data{conf}{$subsystem};
        $conf{$hostcfg_id}{$subsystem} = encode_json( $end_data{conf}{$subsystem} );
      }
    }

    #print Dumper \%conf;
    #print Dumper $end_data{conf};

    #my %additional_perf_info   = % { calculate_perf_from_conf(\%end_data, $hostcfg_id) };

    #print Dumper \%hash;
    #print Dumper $perf{ibmtsm}{library};
    #print Dumper \%perf;
    my $rc;

    #print Dumper \@architecture;
    my $arc_resp = $xormon->saveArchitecture( \@architecture );
    for my $key ( keys %conf ) {
      my %new;
      $new{$key} = $conf{$key};
      $rc = $xormon->saveCustomTable( \%new );
    }

    my $err = "";
    my $status;
    if ( $rc eq "201" ) {
      $status = "successful";
    }
    elsif ( $rc eq "401" ) {
      $status = "unauthorized";
    }
    else {
      $status = "error";
    }

    return $status;
  }

}

sub collect_data {
  my $xormon = shift;
  my $cfg    = shift;

  my $hostcfg_id  = $cfg->{hostcfg_id};
  my $host_alias  = $cfg->{hostalias};
  my $ip          = $cfg->{sshHost};
  my $port        = $cfg->{sshPort};
  my $user        = $cfg->{sshUsername};
  my $password    = defined $cfg->{sshPassword} ? $cfg->{sshPassword} : "";
  my $dsmadmcuser = $cfg->{dsmadmcUsername};
  my $dsmadmcpass = $cfg->{dsmadmcPassword};
  my $stanza      = $cfg->{stanza};

  my %perf;
  my %conf;
  my $time = time;

  my $remote_folder = "/tmp/TSMDATA";
  my $local_folder  = "$MAIN_DIR/iostats";

  my $device_health_check = 0;
  my @health_status;
  $logger = XormonLogger->new( 'ibmtsm', $hostcfg_id, $host_alias );

  unless ( -e $local_folder ) {
    mkdir( "$local_folder", 0777 ) || $logger->error( "Cannot mkdir $local_folder: $!" . __FILE__ . ":" . __LINE__ ) && return;
  }

  $conf{$hostcfg_id}{ip_address} = $ip;

  $logger->info("Establishing ssh connection $ip:$port - $user");
  my $ssh_connect;
  if ($cfg->{'isKeyFile'} == 1 && defined $cfg->{'sshKeyFile'} && $cfg->{'sshKeyFile'} ne "") {
    $ssh_connect = Xormon::openssh_new_keyfile( $ip, $port, $user, 30, $cfg->{'sshKeyFile'} );
  } elsif ($password ne "") {
    $ssh_connect = Xormon::openssh_new( $ip, $port, $user, 30, $password );
  }

  if (!defined $ssh_connect || $ssh_connect =~ m/^Error|^ERROR/ ) {
    $logger->error("Connection failed: $ssh_connect - closing session for $ip:$port - $user");
    close_session($ssh_connect);
    return 1;
  }

  #print "contents of a connection";
  #warn Dumper $ssh_connect;
  my $collect_data = 1;

  my %result = %{ run_ssh( $ssh_connect, "mkdir -p $remote_folder" ) };
  if ( defined $result{errors} and defined $result{errors}[0] ) {
    for my $error ( @{ $result{errors} } ) {

      #$error =~ s/-se=$stanza -id=$dsmciuser -pass=$dsmcipass//g;
      $logger->error("command for dir creation had an error $error  ($ip:$port - $user)");
    }
    push( @health_status, { "item_id" => $hostcfg_id, "type" => "connection", "status" => "error", "data" => join( " ", @{ $result{errors} } ) } );

    $collect_data = 0;
    $logger->error("Cannot create a folder for collected data $remote_folder ($ip:$port - $user)");
    return 666;
  }
  else {
    push( @health_status, { "item_id" => $hostcfg_id, "type" => "connection", "status" => "ok" } );
  }

  my %errored_types = ();

  my %hash = ();
  unless ( $ip eq "10.22.111.138" and $user eq "lpar2rrd" ) {
    $logger->info("START Data collection $ip:$port - $user");

    for my $name ( keys %HEADER ) {

      #next if ($name ne "path");
      my $cmd;
      $cmd = qq(dsmadmc -errorlogname=/tmp/xormon-dsmerror.log -se=$stanza -id=$dsmadmcuser -pass=$dsmadmcpass -noconfirm -dataonly=yes -COMMAdelimited -OUTfile="$remote_folder/$host_alias-$HEADER{$name}{file}" "$HEADER{$name}{cmd}");
      my %result = %{ run_ssh( $ssh_connect, $cmd ) };
      if ( defined $result{errors} and defined $result{errors}[0] ) {
        for my $error ( @{ $result{errors} } ) {

          #$error =~ s/-se=$stanza -id=$dsmciuser -pass=$dsmcipass//g;
          $errored_types{$name} = 1;
          $logger->error("command for $name had an error $error  ($ip:$port - $user)");
        }
        if ( $name eq "pool" ) {
          push( @health_status, { "item_id" => $hostcfg_id, "type" => "data", "status" => "error", "data" => join( " ", @{ $result{errors} } ) } );
        }
        next;
      }
      else {
        if ( $name eq "pool" ) {
          push( @health_status, { "item_id" => $hostcfg_id, "type" => "data", "status" => "ok" } );
        }
      }
      $logger->info("END Data collection FOR $name ($ip:$port - $user)");

    }
    $logger->info("END Data collection ($ip:$port - $user)");
  }

  my @collected_data_for = ();
  $logger->info("START Data downloading ($ip:$port - $user)");
  for my $data_type ( keys %HEADER ) {
    my @files = ("$remote_folder/$host_alias-$HEADER{$data_type}{file}");

    my %SCP_result;
    eval { %SCP_result = %{ Xormon::openssh_getfile( $ssh_connect, \@files, $local_folder, 60 ) }; };

    #if (%SCP_result and (defined $SCP_result{$files[0]} and $SCP_result{$files[0]} eq "success") and
    if ( -e "$local_folder/$host_alias-$HEADER{$data_type}{file}" ) {
      push( @collected_data_for, $data_type );
    }
    else {
      $logger->error("Downloading file $files[0] failed with an error: $SCP_result{$files[0]}");
    }

    $logger->info("END Data downloading FOR $data_type ($ip:$port - $user)");
  }

  $logger->info("END Data downloading ($ip:$port - $user)");

  $logger->info("Closing connection for ($ip:$port - $user)");
  close_session($ssh_connect);

  my %end_data;

  my @parents = ();
  push( @architecture, create_arch( $hostcfg_id, $host_alias, "device", \@parents, $hostcfg_id ) );
  @parents = ($hostcfg_id);

  foreach my $data_type (@collected_data_for) {
    my $header_ref = $HEADER{$data_type}{header};
    my $file       = "$local_folder/$host_alias-$HEADER{$data_type}{file}";

    open( my $FILE, "< $file" ) || $logger->error( "Can't open $file : $!" . __FILE__ . ":" . __LINE__ ) && next;
    my @lines = <$FILE>;
    close($FILE);
    chomp(@lines);

    my %converted_csv = %{ csv_to_hash( $data_type, \@lines, $header_ref ) };

    if ( $errored_types{$data_type} or scalar @lines <= 3 and grep( /Return code|No match found using this criteria./, @lines ) ) {
      $logger->info("Skipping data for $data_type ($ip:$port - $user)");
      print ("Skipping data for $data_type ($ip:$port - $user)");
      print Dumper \@lines;
      next;
    }

    #ANS8023E_Unable_to_establish_session_with_server
    #ANS1017E_Session_rejected:_TCP/IP_connection_failure.
    if ( !$device_health_check and ( scalar @lines <= 3 and grep( /ANS8023E|ANS1017E/, @lines ) ) ) {
      push( @health_status, { "item_id" => $hostcfg_id, "type" => "health", "status" => "error", "data" => "Unable to establish session with server(ANS8023E|ANS1017E)" } );
      $device_health_check = 1;
    }
    elsif ( !$device_health_check ) {
      push( @health_status, { "item_id" => $hostcfg_id, "type" => "health", "status" => "ok" } );
      $device_health_check = 1;
    }

    for my $row ( @{ $converted_csv{$data_type} } ) {
      my %hashed_row = %{$row};
      my $id_base    = get_id_base($data_type);
      my $id_name    = $hashed_row{ defined $id_base ? $id_base : "" };
      my $fine_n     = $id_name ? $id_name : "";
      my $id         = Xormon::create_hash_key_long( $hostcfg_id . $fine_n );

      if ( $data_type eq "library" ) {
        for my $key ( keys %hashed_row ) {
          next if ( !defined $hashed_row{$key} or $hashed_row{$key} eq '' );
          $end_data{perf}{$data_type}{$id}{ translate_metrics($key) } = $hashed_row{$key};
        }
      }

      if ( $data_type eq "nodeactivity" ) {
        unless ( $fine_n eq "" ) {
          $end_data{perf}{node}{$id}{$start_time}{ translate_metrics( lc( $hashed_row{activity} ) ) } = $hashed_row{sum};
          $nodes{$fine_n} = $id;
        }
      }

      if ( $data_type ne "library" and $data_type ne "nodeactivity" ) {
        if ( !defined $end_data{conf}{$data_type} ) {
          $end_data{conf}{$data_type} = [];
        }
        push( @{ $end_data{conf}{$data_type} }, \%hashed_row );
      }
    }

    if ( $data_type eq "library" ) {
      my %scratch;

      for my $id ( keys %{ $end_data{perf}{library} } ) {
        if ( defined $end_data{perf}{library}{$id} ) {
          my $divider = $end_data{perf}{library}{$id}{ translate_metrics("scratch") } + ( !defined $end_data{perf}{library}{$id}{ translate_metrics("private") } ? 1 : $end_data{perf}{library}{$id}{ translate_metrics("private") } );
          $end_data{perf}{library}{$id}{scratch_ratio} = ( $end_data{perf}{library}{$id}{scratch} / $divider ) * 100;
          my %calcualted_metrics;
          $calcualted_metrics{scratch_ratio}                  = $end_data{perf}{library}{$id}{scratch_ratio};
          $calcualted_metrics{ translate_metrics("scratch") } = $end_data{perf}{library}{$id}{ translate_metrics("scratch") };
          $calcualted_metrics{ translate_metrics("private") } = $end_data{perf}{library}{$id}{ translate_metrics("private") };
          $calcualted_metrics{ translate_metrics("total") }   = $end_data{perf}{library}{$id}{ translate_metrics("private") } + $end_data{perf}{library}{$id}{ translate_metrics("scratch") };
          $calcualted_metrics{label}                          = $end_data{perf}{library}{$id}{label};

          $scratch{$id}{$start_time} = \%calcualted_metrics;

          push( @architecture, create_arch( $id, $calcualted_metrics{label}, "library", \@parents, $hostcfg_id ) );
          push( @{ $end_data{conf}{$data_type} }, \%calcualted_metrics );
        }
      }
      undef $end_data{perf}{library};
      $end_data{perf}{library} = \%scratch;
    }

    if ( $data_type eq "pool" or $data_type eq "activity" or $data_type eq "library" ) {
      $perf{ibmtsm}{$data_type} = $end_data{perf}{$data_type};
    }
    else {
      for my $subsystem ( keys %{ $end_data{conf} } ) {

        #$conf{$id}{$key} = encode_json($converted_csv{conf}{$id}{$key});
        #print Dumper $end_data{conf}{$subsystem};
        $conf{$hostcfg_id}{$subsystem} = encode_json( $end_data{conf}{$subsystem} );
      }
    }
  }

  #print Dumper \%conf;
  #print Dumper $end_data{conf};
  #print Dumper \%end_data;

  my %additional_perf_info = %{ calculate_perf_from_conf( \%end_data, $hostcfg_id ) };
  $perf{ibmtsm}{device}   = $additional_perf_info{perf}{device};
  $perf{ibmtsm}{volume}   = $additional_perf_info{perf}{volume};
  $perf{ibmtsm}{node}     = $additional_perf_info{perf}{node};
  $perf{ibmtsm}{volume}   = $additional_perf_info{perf}{volume};
  $perf{ibmtsm}{pool}     = $additional_perf_info{perf}{pool};
  $perf{ibmtsm}{activity} = $additional_perf_info{perf}{activity};
  $perf{ibmtsm}{drive}    = $additional_perf_info{perf}{drive};

  #print Dumper \%hash;
  #print Dumper $perf{ibmtsm}{library};
  #print Dumper \%perf;
  my $rc = $xormon->saveJSON2( \%perf );

  #print Dumper \@architecture;
  my @separate_metrics = ( "version", "db" );
  my $arc_resp = $xormon->saveArchitecture( \@architecture );

  my %new;
  my %separately;

  for my $key ( keys %conf ) {
    $new{$key} = $conf{$key};
    if ( $key eq $hostcfg_id ) {
      $new{$key}{'device_configuration'} = $conf{$key}{'version'};

      foreach my $separate_metric (@separate_metrics) {
        for my $property ( keys %{ $end_data{conf}{$separate_metric}[0] } ) {

          #temp fix for presentation
          if ( $property eq "version" ) {
            $separately{$key}{version} = $end_data{conf}{$separate_metric}[0]{$property};
            delete $new{$key}{version};
          }
          else {
            $separately{$key}{$property} = $end_data{conf}{$separate_metric}[0]{$property};
          }
        }
      }
    }
  }

  my $conf_respose = $xormon->saveConfJSON( \%separately );
  $conf_respose = $xormon->saveCustomTable( \%new );

  $xormon->saveConfJSON( $additional_perf_info{conf}{node} );
  $xormon->saveConfJSON( $additional_perf_info{conf}{device} );

  my $err = "";

  #print Dumper \@health_status;
  $xormon->saveStatus( \@health_status );
  $logger->info("Save Health Status for host  to DB. RC : $rc\n");
  my $status;
  if ( $rc eq "201" ) {
    $status = "successful";
  }
  elsif ( $rc eq "401" ) {
    $status = "unauthorized";
  }
  else {
    $status = "error";
  }

  return $status;
}

sub create_arch {
  my $id         = shift;
  my $label      = shift;
  my $subsystem  = shift;
  my $parents    = shift;
  my $hostcfg_id = shift;

  #my @parents    = @$parents;
  $start_time = time;

  #if (! defined $parents or scalar @parents == 0) {
  #  @parents = ();
  #}

  #architecture
  my %arch = (
    "item_id"    => $id,
    "label"      => $label,
    "hw_type"    => "IBMTSM",
    "subsystem"  => $subsystem,
    "parents"    => $parents,
    "hostcfg_id" => $hostcfg_id
  );

  if ( $subsystem eq "device" ) {
    $arch{parents} = [];
  }

  return \%arch;
}

sub merge_rows {
  my $row        = shift;
  my %hashed_row = %{$row};

  my %merged_rows = {};

  for my $key ( keys %hashed_row ) {
    next if ( !defined $hashed_row{$key} or $hashed_row{$key} eq '' );
    $merged_rows{$key} = $hashed_row{$key};
  }

  return %merged_rows;
}
#
#warn "Closing connection";
#close_session($ssh_connect);

sub run_ssh {
  my $ssh_object = shift;
  my $cmd        = shift;

  my @errors = ();
  my @output = ();

  @output = Xormon::openssh_runcmd( $ssh_object, "$cmd", 60, "ARRAY" );

  if ( $? != 0 ) {

    #push(@errors, "ssh command failed: $cmd\n @output\n return code ($?) ");
    push( @errors, "ssh command failed: \n @output\n return code ($?) " );
    return { errors => \@errors, output => \@output };
  }

  my @errs         = ();
  my $errors_found = 0;
  if (@output) {
    foreach my $line (@output) {
      chomp($line);
      if ( $line =~ m/^ERROR:|^Error command:/ ) {
        push( @errors, "$line" );
        $errors_found = 0;
      }
    }
  }
  else {
    return { errors => \@errors, output => \@output };
  }

  if ( $errors_found == 1 ) {

    #push(@errors, "ERROR: CMD: '$cmd'");
    foreach my $err (@errs) {
      push( @errors, $err );
    }
    @output = ();
  }

  return { errors => \@errors, output => \@output };
}

sub close_session {
  my $ssh_object = shift;

  my @errors = ();
  my @output = ();

  if ( defined $ssh_connect && $ssh_connect ne "" && $ssh_connect !~ m/^Error|^ERROR/ ) {
    my $out = Xormon::openssh_disconnect( $ssh_object, 30 );
    if ( $out == 0 ) {
      push( @errors, "Unable to disconnect from remote machine" );
    }
  }
  return { errors => \@errors, output => \@output };
}

sub csv_to_hash {
  my $name       = shift;
  my $rows_ref   = shift;
  my $header_ref = shift;

  my @rows   = @{$rows_ref};
  my @header = @{$header_ref};

  my %end_data;

  foreach my $row (@rows) {
    $row =~ s/\n//g;
    $row =~ s/\r//g;
    $row =~ s/, /. /;
    next if ( !defined $row or $row eq "" );
    my @row_atoms = split( /,/, $row );
    my %hashed_row;
    if ( $name eq "library" ) {
      next if ( !defined $row_atoms[0] or !defined $row_atoms[1] or !defined $row_atoms[2] );
      $hashed_row{"label"}   = $row_atoms[0];
      $hashed_row{"private"} = ( $row_atoms[1] eq "Private" ) ? $row_atoms[2] : "";
      $hashed_row{"scratch"} = ( $row_atoms[1] eq "Scratch" ) ? $row_atoms[2] : "";
    }
    else {
      for my $header_index ( 0 ... $#header ) {
        my $value = defined $row_atoms[$header_index] ? $row_atoms[$header_index] : "";
        my $header_atom = $header[$header_index];
        $value =~ s/sum_//g;
        $header_atom =~ s/sum_//g;
        if ( $name ne "driveusage" ) {
          $value =~ s/ /_/g;
        }
        $header_atom =~ s/ /_/g;
        $header_atom = lc($header_atom);
        $hashed_row{$header_atom} = $value;
      }
    }
    push( @{ $end_data{$name} }, clean_data( \%hashed_row ) );
  }

  return \%end_data;
}

sub time_to_unix {
  my $date = shift;
  my ( $year, $mon, $mday, $hour, $min, $sec ) = split( "-", $date );
  my $time = timelocal( $sec, $min, $hour, $mday, $mon - 1, $year );

  #my $utc = gmtime($time);
  return $time;
}

sub clean_data {
  my $row = shift;

  my %new_row = %{$row};
  delete $new_row{id};

  if ( defined $new_row{"severity"} ) {
    $new_row{"severity"} = $severities{ $new_row{"severity"} };
  }

  #ANR2034E_SELECT:_No_match_found_using_this_criteria._
  my @exponential_times = (
    "lastsess_duration",
    "lastsess_mediawait",
  );

  foreach my $exp_times (@exponential_times) {
    if ( defined $new_row{$exp_times} and $new_row{$exp_times} ne "" ) {
      next unless ( $new_row{$exp_times} =~ m/E/ );
      $new_row{$exp_times} = $new_row{$exp_times} * 100;
    }
  }

  #"11/12/24___00:10:00"
  my @strange_times = (
    "actual_start",
    "activity_date",
    "activity_name",
    "scheduled_start",
  );

  foreach my $st_type (@strange_times) {
    if ( defined $new_row{$st_type} and $new_row{$st_type} ne "" ) {
      next unless ( $new_row{$st_type} =~ m/___/ );
      my @lol  = split( "___", $new_row{$st_type} );
      my @date = split( "\/",  $lol[0] );
      my @time = split( "\:",  $lol[1] );

      #timelocal_posix(            $sec,    $min,    $hour,   $mday,    $mon,   $year );
      #$new_row{$st_type} = timegm($time[2],$time[1],$time[0],$date[1],$date[0],$date[2]);
      $new_row{$st_type} = "20" . $date[2] . "-" . $date[0] . "-" . $date[1] . " " . $time[0] . ":" . $time[1] . ":" . $time[2];
    }
  }

  #"2024-11-12_11:06:58.000000"
  my @strange_times_two = (
    "last_reorg",
    "last_backup_date",
    "lastacc_time",
    "date_time",
  );

  foreach my $st_type_two (@strange_times_two) {
    if ( defined $new_row{$st_type_two} and $new_row{$st_type_two} ne "" ) {
      next unless ( $new_row{$st_type_two} =~ m/_/ );
      $new_row{$st_type_two} =~ s/_/ /g;

      #my @lol = split("_",$new_row{$st_type_two});
      #my @date = split("\-",$lol[0]);
      #my @time = split("\:",$lol[1]);
      #timelocal_posix(                       $sec,         $min,    $hour,   $mday,   $mon,    $year );
      #$new_row{$st_type_two} = timegm(substr($time[2], -7),$time[1],$time[0],$date[2],$date[1],$date[0]);
      $new_row{$st_type_two} = substr( $new_row{$st_type_two}, 0, -7 );
    }
  }

  return \%new_row;
}

sub get_id_base {
  my $name = shift;

  my %base = (
    pool         => "label",
    libs         => "library_name",
    library      => "label",
    volume       => "volume_name",
    activity     => "label",
    node         => "node_name",
    occupancy    => "node_name",
    associations => "domain_name",
    path         => "source_name",
    drives       => "library_name",
    filespaces   => "filespace_name",
    db           => "database_name",
    log          => "active_log_dir",
    version      => "servername",
    nodeactivity => "entity",
    winvirtual   => "node_name",
    sur_cap      => "",
    fullpath     => "",
    monstatus    => "",
    nodeevent    => "",
    adminevent   => "",
    activlog     => "",
    driveusage   => "drive_name",
  );

  return $base{$name};
}

sub calculate_perf_from_conf {
  my $data       = shift;
  my $hostcfg_id = shift;
  my %data       = %{$data};

  my @parents = ($hostcfg_id);
  my %new_perf_data;

  my %db_data = (
    'tot_file_system' => 'db_capacity_total',
    'used_db_space'   => 'db_capacity_used',
    'free_space'      => 'db_capacity_free',
    'pkg_hit_ratio'   => 'cache_hit_ration',
    'buff_hit_ratio'  => 'buffer_hit_ratio',
  );
  my %log_data = (
    'total_space'       => 'log_capacity_total',
    'used_space'        => 'log_capacity_used',
    'free_space'        => 'log_capacity_free',
    'activelog_tol_fs'  => 'active_capacity_total',
    'activelog_used_fs' => 'active_capacity_used',
    'activelog_free_fs' => 'active_capacity_free',
    'afailover_tol_fs'  => 'failover_capacity_total',
    'afailover_used_fs' => 'failover_capacity_used',
    'afailover_free_fs' => 'failover_capacity_free',
    'mirlog_tol_fs'     => 'mirror_capacity_total',
    'mirlog_used_fs'    => 'mirror_capacity_used',
    'mirlog_free_fs'    => 'mirror_capacity_free',
    'archlog_tol_fs'    => 'archive_capacity_total',
    'archlog_used_fs'   => 'archive_capacity_used',
    'archlog_free_fs'   => 'archive_capacity_free',
  );

  ## FIX CAPACITY AND ADD USED/FREE
  my @calc_capacity = ( "volume", "pool", "filespaces" );

  for my $subsystem (@calc_capacity) {
    next unless ( defined $data{conf}{$subsystem} );
    for ( my $i = 0; $i < scalar @{ $data{conf}{$subsystem} }; $i++ ) {
      my $row     = $data{conf}{$subsystem}[$i];
      my $id_base = get_id_base($subsystem);
      my $id      = Xormon::create_hash_key_long( $hostcfg_id . $row->{$id_base} );
      if ( defined $row->{capacity} and defined $row->{utilization_percent} ) {
        $data{conf}{$subsystem}[$i]{ translate_metrics("utilization_percent") } = $row->{utilization_percent};
        $data{conf}{$subsystem}[$i]{ translate_metrics("total") }               = $row->{capacity};
        $data{conf}{$subsystem}[$i]{ translate_metrics("used") }                = $row->{capacity} * $row->{utilization_percent} / 100;
        $data{conf}{$subsystem}[$i]{ translate_metrics("free") }                = $row->{capacity} * ( 100 - $row->{utilization_percent} ) / 100;
      }
    }
  }


  my %device_sum = (
    node => {
      metrics => {
        locked => { method => "count", value => "YES" },
      },
      array => $data{conf}{node}
    },
    volume => {
      metrics => {
        error_state => { method => "count", value => "yes" },
        access      => { method => "count", value => "readwrite" },
      },
      array => $data{conf}{volume}
    },
    library => {
      metrics => {
        total   => { method => "sumvalue" },
        scratch => { method => "sumvalue" },
        private => { method => "sumvalue" },
      },
      array => $data{conf}{library}
    },
    filespaces => {
      metrics => {
        capacity_used  => { method => "sumvalueGroup", group_by => "node_name" },
        capacity_free  => { method => "sumvalueGroup", group_by => "node_name" },
        capacity_total => { method => "sumvalueGroup", group_by => "node_name" },
      },
      array => $data{conf}{filespaces}
    },
    occupancy => {
      metrics => {
        num_files => { method => "sumvalueGroup", group_by => "node_name" },
      },
      array => $data{conf}{occupancy}
    },
    nodeevent => {
      metrics => {
        status => { method => "countValues", group_by => "node_name" },
      },
      array => $data{conf}{nodeevent}
    },
    adminevent => {
      metrics => {
        status => { method => "countValues", group_by => "node_name" },
      },
      array => $data{conf}{adminevent}
    },
    nodes_schedules => {
      metrics => {
        schedule_name => { method => "countValuesWhere", group_by => "node_name", where => { property => "status", regex => "ailed|evered|issed" } },
      },
      array => $data{conf}{nodeevent}
    },
    node_domains => {
      metrics => {
        node_name => { method => "countValuesWhere", group_by => "domain", where => { property => "node_name", regex => "." } },
      },
      array => $data{conf}{winvirtual}
    },
    admin_schedules => {
      metrics => {
        schedule_name => { method => "countValuesWhere", group_by => "node_name", where => { property => "status", regex => "ailed|evered|issed" } },
      },
      array => $data{conf}{adminevent}
    },
  );

  #warn Dumper $data{conf}{nodeevent};
  #warn Dumper $data{conf}{adminevent};

  my %sum = ();
  for my $subsystem ( keys %device_sum ) {
    for my $row ( @{ $device_sum{$subsystem}{array} } ) {

      $sum{simple}{ $subsystem . "_sum" } = defined $sum{simple}{ $subsystem . "_sum" } ? $sum{simple}{ $subsystem . "_sum" } + 1 : 1;

      for my $metric ( keys %{ $device_sum{$subsystem}{metrics} } ) {
        if ( $device_sum{$subsystem}{metrics}{$metric}{method} eq "sumvalue" ) {
          $sum{simple}{ $subsystem . "_" . $metric } = defined $sum{simple}{ $subsystem . "_" . $metric } ? $sum{simple}{ $subsystem . "_" . $metric } + $row->{$metric} : $row->{$metric};
        }
        elsif ( $device_sum{$subsystem}{metrics}{$metric}{method} eq "count" and ( $row->{$metric} eq $device_sum{$subsystem}{metrics}{$metric}{value} ) ) {
          $sum{simple}{ $subsystem . "_" . $metric } = defined $sum{simple}{ $subsystem . "_" . $metric } ? $sum{simple}{ $subsystem . "_" . $metric } + 1 : 1;
        }
        elsif ( $device_sum{$subsystem}{metrics}{$metric}{method} eq "countValues" ) {
          my $gp          = $row->{ $device_sum{$subsystem}{metrics}{$metric}{group_by} };
          my @type        = split( /_/, lc( $row->{$metric} ) );
          my $status_type = $type[0];
          next if ( !defined $status_type or $status_type eq "" );
          chomp($status_type);
          $sum{grouped}{$subsystem}{$gp}{$status_type} = defined $sum{grouped}{$subsystem}{$gp}{$status_type} ? $sum{grouped}{$subsystem}{$gp}{$status_type} + 1 : 1;
        }
        elsif ( $device_sum{$subsystem}{metrics}{$metric}{method} eq "countValuesWhere" ) {
          my $gp          = $row->{ $device_sum{$subsystem}{metrics}{$metric}{group_by} };
          my $status_type = $row->{$metric};
          next if ( !defined $status_type or $status_type eq "" );
          chomp($status_type);
          my $regex = $device_sum{$subsystem}{metrics}{$metric}{where}{regex};
          if ( $row->{ $device_sum{$subsystem}{metrics}{$metric}{where}{property} } =~ m/$regex/ ) {
            $sum{grouped}{$subsystem}{$gp}{$status_type} = defined $sum{grouped}{$subsystem}{$gp}{$status_type} ? $sum{grouped}{$subsystem}{$gp}{$status_type} + 1 : 1;
          }
        }
        elsif ( $device_sum{$subsystem}{metrics}{$metric}{method} eq "sumvalueGroup" ) {
          next unless ( defined $row->{ $device_sum{$subsystem}{metrics}{$metric}{group_by} } );
          my $gp = $row->{ $device_sum{$subsystem}{metrics}{$metric}{group_by} };
          $sum{grouped}{$subsystem}{$gp}{$metric} = defined $sum{grouped}{$subsystem}{$gp}{$metric} ? $sum{grouped}{$subsystem}{$gp}{$metric} + $row->{$metric} : $row->{$metric};
        }
      }
    }
  }

  if ( defined $sum{simple}{library_scratch} and defined $sum{simple}{library_private} ) {
    my $div = $sum{simple}{library_scratch} + $sum{simple}{library_private};
    if ( $div == 0 ) {
      $div = 1;
    }

    $sum{simple}{library_scratch_ratio} = $sum{simple}{library_scratch} / $div * 100;
  }

  #print Dumper \%sum;

  ##DEVICE
  for my $metric_to_add ( keys %{ $sum{simple} } ) {
    $new_perf_data{perf}{device}{$hostcfg_id}{$start_time}{ translate_metrics($metric_to_add) } = $sum{simple}{$metric_to_add};
  }

  for my $key ( keys %db_data ) {
    $new_perf_data{perf}{device}{$hostcfg_id}{$start_time}{ translate_metrics( $db_data{$key} ) } = $data{conf}{db}[0]{$key};
  }

  for my $key ( keys %log_data ) {
    $new_perf_data{perf}{device}{$hostcfg_id}{$start_time}{ translate_metrics( $log_data{$key} ) } = $data{conf}{log}[0]{$key};
  }
  $new_perf_data{perf}{device}{$hostcfg_id}{$start_time}{volumes_nonaccess} = $sum{simple}{volume_sum} - $sum{simple}{volume_access};

  for my $key ( keys %{ $data{conf}{sur_cap}[0] } ) {
    my $exp_value = $data{conf}{sur_cap}[0]{$key};
    $exp_value =~ s/E/e/g;
    $new_perf_data{perf}{device}{$hostcfg_id}{$start_time}{$key} = $exp_value;
  }
  ####DEVICE

  my $subsystem = "node";
  $new_perf_data{perf}{node} = $data{perf}{node};
  if ( defined $data{conf}{node} ) {
    for ( my $i = 0; $i < scalar @{ $data{conf}{node} }; $i++ ) {
      my $row       = $data{conf}{$subsystem}[$i];
      my $id_base   = get_id_base($subsystem);
      my $node_name = $row->{$id_base};

      next if ( !defined $node_name || $node_name eq "" );

      my $id = Xormon::create_hash_key_long( $hostcfg_id . $node_name );

      next unless ( $sum{grouped}{filespaces}{ $row->{node_name} }{capacity_total}
        and $sum{grouped}{filespaces}{ $row->{node_name} }{capacity_total} ne "0"
        and $sum{grouped}{filespaces}{ $row->{node_name} }{capacity_total} != 0 );

      $new_perf_data{perf}{node}{$id}{$start_time}{ translate_metrics("utilization_percent") } = $sum{grouped}{filespaces}{ $row->{node_name} }{capacity_used} / $sum{grouped}{filespaces}{ $row->{node_name} }{capacity_total} * 100;
      $new_perf_data{perf}{node}{$id}{$start_time}{ translate_metrics("total") }               = $sum{grouped}{filespaces}{ $row->{node_name} }{capacity_total};
      $new_perf_data{perf}{node}{$id}{$start_time}{ translate_metrics("used") }                = $sum{grouped}{filespaces}{ $row->{node_name} }{capacity_used};
      $new_perf_data{perf}{node}{$id}{$start_time}{ translate_metrics("free") }                = $sum{grouped}{filespaces}{ $row->{node_name} }{capacity_free};
      $new_perf_data{perf}{node}{$id}{$start_time}{ translate_metrics("files") }               = $sum{grouped}{occupancy}{ $row->{node_name} }{num_files};
      $nodes{$node_name}                                                                       = $id;
    }
  }

  # }

  # failed VM backups (winvirtual) grouped by target/data center node (AS_ENTITY)
  my $device_vms_errored = 0;
  for my $domain ( keys %{ $sum{grouped}{node_domains} // {} } ) {
    next if ( !defined $domain or $domain eq "" );
    my $id  = Xormon::create_hash_key_long( $hostcfg_id . $domain );
    my @vms = sort keys %{ $sum{grouped}{node_domains}{$domain} };

    $new_perf_data{perf}{node}{$id}{$start_time}{vms_errored} = scalar @vms;
    $new_perf_data{conf}{node}{$id}{node_domains}             = join( ', ', @vms );
    $nodes{$domain}                                           = $id;
    $device_vms_errored += scalar @vms;
  }
  $new_perf_data{perf}{device}{$hostcfg_id}{$start_time}{vms_errored} = $device_vms_errored;

  #print Dumper $sum{grouped}{nodeevent};
  #print Dumper $sum{grouped}{adminevent};

  for my $sum_node ( keys %{ $sum{grouped}{nodeevent} } ) {
    my $id = Xormon::create_hash_key_long( $hostcfg_id . $sum_node );

    if ( defined $sum{grouped}{nodes_schedules} and defined $sum{grouped}{nodes_schedules}{$sum_node} ) {
      my @schedule_names = keys %{ $sum{grouped}{nodes_schedules}{$sum_node} };
      $new_perf_data{conf}{node}{$id}{nodes_schedules} = join( ', ', @schedule_names );
    }

    my @event_lists = ( 'nodeevent' );
    for my $event_type (@event_lists) {
      for my $status_key ( keys %{ $sum{grouped}{$event_type}{$sum_node} } ) {
        if ( $status_key eq "failed" or $status_key eq "severed" or $status_key =~ m/issed/ ) {
          if ( $event_type eq "nodeevent" ) {
            if ( !defined $new_perf_data{perf}{node}{$id}{$start_time}{ translate_metrics("schedule_errored") } ) {
              $new_perf_data{perf}{node}{$id}{$start_time}{ translate_metrics("schedule_errored") } = 0;
            }

            $nodes{$sum_node} = $id;
            $new_perf_data{perf}{node}{$id}{$start_time}{ translate_metrics("schedule_errored") } += $sum{grouped}{$event_type}{$sum_node}{$status_key};
          }
        }
      }
    }
  }

  if ( defined $sum{grouped}{"adminevent"} and defined $sum{grouped}{"adminevent"}{''} ) {
    my $sum_node = '';
    if ( defined $sum{grouped}{admin_schedules} and defined $sum{grouped}{admin_schedules}{$sum_node} ) {
      my @schedule_names = keys %{ $sum{grouped}{admin_schedules}{$sum_node} };
      $new_perf_data{conf}{device}{$hostcfg_id}{admin_schedules} = join( ', ', @schedule_names );
    }
    my $event_type = "adminevent";
    for my $status_key ( keys %{ $sum{grouped}{$event_type}{$sum_node} } ) {
      if( $status_key eq "failed" or $status_key eq "severed" or $status_key =~ m/issed/ ) {
        if ( !defined $new_perf_data{perf}{device}{$hostcfg_id}{$start_time}{ translate_metrics("admin_schedule_errored") } ) {
          $new_perf_data{perf}{device}{$hostcfg_id}{$start_time}{ translate_metrics("admin_schedule_errored") } = 0;
        }
        $new_perf_data{perf}{device}{$hostcfg_id}{$start_time}{ translate_metrics("admin_schedule_errored") } += $sum{grouped}{$event_type}{''}{$status_key};
      }
    }
  }

  #print Dumper $new_perf_data{perf}{device};

  for my $node ( keys %nodes ) {
    push( @architecture, create_arch( $nodes{$node}, $node, $subsystem, \@parents, $hostcfg_id ) );
  }

  my @perf_from_conf = ( "pool", "activity", "volume" );

  for my $subsystem (@perf_from_conf) {
    next unless ( defined $data{conf}{$subsystem} );
    for ( my $i = 0; $i < scalar @{ $data{conf}{$subsystem} }; $i++ ) {
      my $row     = $data{conf}{$subsystem}[$i];
      my $id_base = get_id_base($subsystem);
      my $id      = Xormon::create_hash_key_long( $hostcfg_id . $row->{$id_base} );

      for my $metric ( keys %{$row} ) {
        $new_perf_data{perf}{$subsystem}{$id}{$start_time}{ translate_metrics($metric) } = $row->{$metric};
      }

      push( @architecture, create_arch( $id, $row->{$id_base}, $subsystem, \@parents, $hostcfg_id ) );
    }
  }
  #print "$hostcfg_id DRIVE USAGE\n";
  #print Dumper $data{conf}{driveusage};
  if ( defined $data{conf}{driveusage} ) {
    my %drives = ();
    for ( my $i = 0; $i < scalar @{ $data{conf}{driveusage} }; $i++ ) {
      my %hashed_row  = %{ $data{conf}{driveusage}[$i] };
      my $id_base     = get_id_base("driveusage");
      my $id          = Xormon::create_hash_key_long( $hostcfg_id . $hashed_row{$id_base} );
      my $start_time  = time_to_unix( $hashed_row{"start_time"} );
      my $end_time    = time_to_unix( $hashed_row{"end_time"} );
      my $repetitions = ceil( $hashed_row{"minutes"} / 5 );

      for ( my $i = 0; $i < $repetitions; $i++ ) {
        $new_perf_data{perf}{drive}{$id}{$start_time}{usage_max} = 1;
        $start_time += 5 * 60;
      }
      if ( !defined $drives{ $hashed_row{$id_base} } ) {
        $drives{ $hashed_row{$id_base} } = $id;
        push( @architecture, create_arch( $id, $hashed_row{$id_base}, "drive", \@parents, $hostcfg_id ) );
      }
    }
  }

  #print Dumper $new_perf_data{perf}{drive};
  #print "$hostcfg_id DRIVE USAGE........................................\n";

  return \%new_perf_data;
}

#		if ($returnCode == 137)
#			{
#				print "\n\nServerMon is unable to access the Spectrum Protect server using the supplied username/password. " .
#					  "Further information can be found in the log file \"$fileName\, which is located in the ServerMon folder. Please rerun Servermon in prompt mode and supply new credentials or rerun " .
#					  "Servermon with 'perl servermon.pl buildcredentials' and supply new credentials.\n\n" ;

#				last;
#			}

#		if ( $returnCode == -53 )
#			{
#				print "\n\nServerMon is unable to access the Spectrum Protect server using the dsm.opt/sys stanza specified in the 'servermon.ini' file. Further information can be found in the log file \"$fileName\"" .
#			  ", which is located in the ServerMon folder. Please verify the setting and rerun ServerMon\n\nServerMon will now exit\n\n" ;
#				last;
#			}

#		if ($returnCode != 0)
#			{
#				print "\n\nServerMon is unable to access the Spectrum Protect server. Thie most likely reasons are \n\t1) Incorrect definitions in the servermon.ini [TSM] stanza.\n\t2) The supplied username or password is incorrect.\n " ;
#				print "\n\nServerMon will now exit\n" ;
#				last;
#			}
#}

