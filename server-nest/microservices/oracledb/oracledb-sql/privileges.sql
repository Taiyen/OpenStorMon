-- doc: ../README.md#privileges-test
SET FEEDBACK OFF
SET HEADING OFF
SET PAGESIZE 0
SET LIN 999
WHENEVER SQLERROR CONTINUE

prompt ##CHECK required sys.v_$instance_ping
select 1 from sys.v_$instance_ping where rownum = 1;
prompt ##CHECK required sys.v_$resource_limit
select 1 from sys.v_$resource_limit where rownum = 1;
prompt ##CHECK required sys.gv_$resource_limit
select 1 from sys.gv_$resource_limit where rownum = 1;
prompt ##CHECK required sys.v_$sysmetric_summary
select 1 from sys.v_$sysmetric_summary where rownum = 1;
prompt ##CHECK required sys.gv_$sysmetric_summary
select 1 from sys.gv_$sysmetric_summary where rownum = 1;
prompt ##CHECK required sys.v_$sysmetric_history
select 1 from sys.v_$sysmetric_history where rownum = 1;
prompt ##CHECK required sys.gv_$sysmetric_history
select 1 from sys.gv_$sysmetric_history where rownum = 1;
prompt ##CHECK required sys.v_$datafile
select 1 from sys.v_$datafile where rownum = 1;
prompt ##CHECK required sys.gv_$datafile
select 1 from sys.gv_$datafile where rownum = 1;
prompt ##CHECK required sys.v_$filestat
select 1 from sys.v_$filestat where rownum = 1;
prompt ##CHECK required sys.gv_$filestat
select 1 from sys.gv_$filestat where rownum = 1;
prompt ##CHECK required sys.v_$instance
select 1 from sys.v_$instance where rownum = 1;
prompt ##CHECK required sys.gv_$instance
select 1 from sys.gv_$instance where rownum = 1;
prompt ##CHECK required sys.v_$database
select 1 from sys.v_$database where rownum = 1;
prompt ##CHECK required sys.gv_$database
select 1 from sys.gv_$database where rownum = 1;
prompt ##CHECK required sys.v_$osstat
select 1 from sys.v_$osstat where rownum = 1;
prompt ##CHECK required sys.gv_$osstat
select 1 from sys.gv_$osstat where rownum = 1;
prompt ##CHECK required sys.v_$session
select 1 from sys.v_$session where rownum = 1;
prompt ##CHECK required sys.gv_$session
select 1 from sys.gv_$session where rownum = 1;
prompt ##CHECK required sys.v_$sgainfo
select 1 from sys.v_$sgainfo where rownum = 1;
prompt ##CHECK required sys.gv_$sgainfo
select 1 from sys.gv_$sgainfo where rownum = 1;
prompt ##CHECK required sys.v_$pgastat
select 1 from sys.v_$pgastat where rownum = 1;
prompt ##CHECK required sys.gv_$pgastat
select 1 from sys.gv_$pgastat where rownum = 1;
prompt ##CHECK required sys.v_$system_wait_class
select 1 from sys.v_$system_wait_class where rownum = 1;
prompt ##CHECK required sys.gv_$system_wait_class
select 1 from sys.gv_$system_wait_class where rownum = 1;
prompt ##CHECK required sys.v_$system_event
select 1 from sys.v_$system_event where rownum = 1;
prompt ##CHECK required sys.gv_$system_event
select 1 from sys.gv_$system_event where rownum = 1;
prompt ##CHECK required sys.v_$cluster_interconnects
select 1 from sys.v_$cluster_interconnects where rownum = 1;
prompt ##CHECK required sys.gv_$cluster_interconnects
select 1 from sys.gv_$cluster_interconnects where rownum = 1;
prompt ##CHECK required sys.v_$sysstat
select 1 from sys.v_$sysstat where rownum = 1;
prompt ##CHECK required sys.gv_$sysstat
select 1 from sys.gv_$sysstat where rownum = 1;
prompt ##CHECK required sys.v_$service_stats
select 1 from sys.v_$service_stats where rownum = 1;
prompt ##CHECK required sys.gv_$service_stats
select 1 from sys.gv_$service_stats where rownum = 1;
prompt ##CHECK required sys.v_$event_histogram
select 1 from sys.v_$event_histogram where rownum = 1;
prompt ##CHECK required sys.gv_$event_histogram
select 1 from sys.gv_$event_histogram where rownum = 1;
prompt ##CHECK required dba_free_space
select 1 from dba_free_space where rownum = 1;
prompt ##CHECK required dba_temp_free_space
select 1 from dba_temp_free_space where rownum = 1;
prompt ##CHECK required dba_data_files
select 1 from dba_data_files where rownum = 1;
prompt ##CHECK required dba_registry
select 1 from dba_registry where rownum = 1;
prompt ##CHECK required dba_temp_files
select 1 from dba_temp_files where rownum = 1;
prompt ##CHECK required sys.registry$history
select 1 from sys.registry$history where rownum = 1;
prompt ##CHECK required sys.registry$sqlpatch
select 1 from sys.registry$sqlpatch where rownum = 1;
prompt ##CHECK required sys.v_$recovery_file_dest
select 1 from sys.v_$recovery_file_dest where rownum = 1;
prompt ##CHECK required sys.v_$log
select 1 from sys.v_$log where rownum = 1;
prompt ##CHECK required sys.v_$controlfile
select 1 from sys.v_$controlfile where rownum = 1;
prompt ##CHECK required dba_alert_history_detail
select 1 from dba_alert_history_detail where rownum = 1;
prompt ##CHECK required sys.v_$logfile
select 1 from sys.v_$logfile where rownum = 1;

prompt ##CHECK optional sys.v_$containers
select 1 from sys.v_$containers where rownum = 1;
prompt ##CHECK optional sys.gv_$containers
select 1 from sys.gv_$containers where rownum = 1;
prompt ##CHECK optional sys.gv_$active_services
select 1 from sys.gv_$active_services where rownum = 1;
prompt ##CHECK optional sys.gv_$transaction
select 1 from sys.gv_$transaction where rownum = 1;
prompt ##CHECK optional sys.v_$sqlarea
select 1 from sys.v_$sqlarea where rownum = 1;
prompt ##CHECK optional sys.gv_$sqlarea
select 1 from sys.gv_$sqlarea where rownum = 1;
prompt ##CHECK optional sys.gv_$sqlstats
select 1 from sys.gv_$sqlstats where rownum = 1;
prompt ##CHECK optional sys.v_$asm_diskgroup_stat
select 1 from sys.v_$asm_diskgroup_stat where rownum = 1;
prompt ##CHECK optional sys.gv_$asm_diskgroup_stat
select 1 from sys.gv_$asm_diskgroup_stat where rownum = 1;
prompt ##CHECK optional sys.gv_$asm_disk_stat
select 1 from sys.gv_$asm_disk_stat where rownum = 1;

exit;
