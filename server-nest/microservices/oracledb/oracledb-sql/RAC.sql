-- doc: ../README.md#sqlplus-session-settings
SET FEEDBACK OFF
ALTER SESSION SET NLS_NUMERIC_CHARACTERS = '.,';
SET NUMWIDTH 40
SET LIN 999
SET MARKUP CSV ON DELIMITER |

prompt ##
prompt Interconnect info

-- doc: ../README.md#interconnect-info, ../README.md#first-column-fcnames
select  b.instance_name "Instance",
        b.host_name "Host name",
        b.status "Status",
        a.name "Interface",
        a.ip_address "IP address",
        a.is_public "Is public"
from    gv$cluster_interconnects a,
        gv$instance b
where   a.inst_id = b.inst_id
order by b.instance_name, a.name;

prompt ##
prompt Main info

select  a.host_name "Host",
        a.host_name "Host name",
        b.dbid "DBID",
        b.db_unique_name "Unique name",
        b.name "DB name",
        a.instance_name "Instance name",
        a.version "Version",
        a.edition "Edition",
        b.cdb "CDB",
        a.status "Status",
        b.open_mode "Open mode",
        a.logins "Logins",
        b.log_mode "Archive mode",
        b.force_logging "Force logging",
        b.flashback_on "Flashback activate",
        to_char(a.startup_time,'YYYY-MM-DD HH24:MI:SS') "Startup",
        b.platform_name "Platform",
       a.instance_role "Instance role",
       c.CPUS,
       c.CORES,
       c.SOCKETS,
       c.VCPUS,
       c.LCPUS,
       c.RAM_GB
  from  gv$instance a,
        gv$database b,(select b.inst_id,
      sum(case when b.stat_name = 'NUM_CPUS' then value end) "CPUS",
      sum(case when b.stat_name = 'NUM_CPU_CORES' then value end) "CORES",
      sum(case when b.stat_name = 'NUM_CPU_SOCKETS' then value end) "SOCKETS",
      sum(case when b.stat_name = 'NUM_VCPUS' then value end) "VCPUS",
      sum(case when b.stat_name = 'NUM_LCPUS' then value end) "LCPUS",
      round(sum(case when b.stat_name = 'PHYSICAL_MEMORY_BYTES'then value end)/1024/1024/1024) "RAM_GB"
  from gv$osstat b
  where B.STAT_NAME in ('NUM_CPUS','NUM_CPU_CORES','NUM_CPU_SOCKETS','PHYSICAL_MEMORY_BYTES','NUM_VCPUS','NUM_LCPUS') group by b.inst_id) c
  where a.inst_id = b.inst_id
  and a.inst_id = c.inst_id
  order by a.inst_id;


prompt ##
prompt SGA info

select  b.instance_name "Instance name",
        a.name "Pool name",
        round(a.bytes/1024/1024) "Pool size MB"
from  gv$sgainfo a,
      gv$instance b
where a.inst_id = b.inst_id
and a.name in ('Buffer Cache Size','Shared Pool Size','Large Pool Size','Java Pool Size','Redo Buffers')
order by a.inst_id,a.name;

prompt ##
prompt Tablespace info

-- doc: ../README.md#capacity-metrics

SELECT
  ts.ts_name "name",
  ts.ts_name "name",
  ts.file_id "file_id",
  ts.file_name "file_name",
  ts.allocated_size "allocated_size",
  ts.file_size "size",
  ts.max_size "max_size",
  ts.file_type "file_type"
FROM (
  SELECT
    b.tablespace_name AS ts_name,
    b.file_id,
    b.file_name,
    round(b.bytes) - round(NVL(a.bytes, 0)) AS allocated_size,
    round(b.bytes) AS file_size,
    CASE WHEN b.autoextensible = 'YES' THEN round(b.maxbytes)
         ELSE round(b.bytes) END AS max_size,
    'DATA' AS file_type
  FROM (SELECT file_id, SUM(bytes) bytes FROM dba_free_space GROUP BY file_id) a
  RIGHT JOIN dba_data_files b ON a.file_id = b.file_id
  UNION ALL
  SELECT
    b.tablespace_name,
    b.file_id,
    b.file_name,
    round(b.bytes) - round(NVL(a.bytes, 0)),
    round(b.bytes),
    CASE WHEN b.autoextensible = 'YES' THEN round(b.maxbytes)
         ELSE round(b.bytes) END,
    'TEMP'
  FROM (SELECT tablespace_name, SUM(free_space) bytes FROM dba_temp_free_space GROUP BY tablespace_name) a
  RIGHT JOIN dba_temp_files b ON a.tablespace_name = b.tablespace_name
) ts;



prompt ##
prompt Wait class Main

select  b.instance_name "Instance name",
  a.wait_class "Wait class",
        (case
    when a.time_waited = 0 then 0
    else round((a.time_waited*10)/a.total_waits,2)
  end)  "Average wait ms",
        (case
    when a.time_waited_fg = 0 then 0
    else round((a.time_waited_fg*10)/a.total_waits_fg,2)
  end) as "Average wait FG ms"
from gv$system_wait_class a,
     gv$instance b
where  a.inst_id = b.inst_id
      and a.wait_class in ('Idle','Scheduler','Application','Administrative','Concurrency','User I/O','System I/O','Configuration','Commit','Network','Other')
order by a.inst_id,a.wait_class;


prompt ##
prompt Installed DB components

select  comp_name,
        version,
        status,
        to_char(to_date(modified,'DD-MON-YYYY HH24:MI:SS'), 'YYYY-MM-DD hh24:mi:ss' ) "DATE"
  from dba_registry;

prompt ##
prompt Upgrade, Downgrade info

select  to_char(action_time,'YYYY-MM-DD HH24:MI:SS') "DATE",
        action,
        namespace,
        version,id,
        comments
  from  sys.registry$history
  order by action_time;

prompt ##
prompt PSU, patches info

select  to_char(action_time,'YYYY-MM-DD HH24:MI:SS') "DATE", sys.registry$sqlpatch.* from sys.registry$sqlpatch order by action_time;

prompt ##
prompt Capacity

-- doc: ../README.md#capacity-metrics, ../README.md#capacity-stack

SELECT 'Capacity' "Capacity",
       (SELECT NVL(SUM(bytes), 0) FROM v$log) "log_capacity",
       (SELECT NVL(SUM(bytes), 0) FROM dba_temp_files) "temp_files",
       (SELECT NVL(SUM(block_size * file_size_blks), 0) FROM v$controlfile) "control_files",
       (SELECT NVL(SUM(space_limit), 0) FROM v$recovery_file_dest) "recoverysize",
       (SELECT NVL(SUM(space_used), 0) FROM v$recovery_file_dest) "recoveryused"
  FROM dual;


prompt ##
prompt Alert History

SELECT instance_name,to_char((creation_time),'YYYY-MM-DD HH24:MI:SS') as "CREATION_TIME",reason,message_type,resolution, message_level FROM dba_alert_history_detail WHERE resolution NOT LIKE 'cleared';

prompt ##
prompt Online Redo Logs

SELECT lf.GROUP#,
       l.thread# "Thread",
       lf.group# "Group number",
       lf.member "Member",
       TRUNC(l.bytes/1024/1024) "Size in MiB",
       l.status "Status",
       l.archived "Archived",
       lf.type "Type",
       lf.is_recovery_dest_file "RDF",
       l.sequence# "Sequence"
FROM   v$logfile lf
       JOIN v$log l ON l.group# = lf.group#
ORDER BY l.thread#,lf.group#, lf.member;

prompt ##
prompt ASM diskgroups

-- doc: ../README.md#asm-diskgroup-metrics, ../README.md#asm-diskgroup-status
select  g.name                                   "Diskgroup",
        g.name                                   "name",
        nvl(g.state, 'UNKNOWN')                  "state",
        nvl(g.type, 'UNKNOWN')                   "type",
        nvl(g.offline_disks, 0)                  "offline_disks",
        nvl(g.total_mb, 0) * 1048576             "capacity_total",
        nvl(g.free_mb, 0) * 1048576              "capacity_free",
        (nvl(g.total_mb, 0) - nvl(g.free_mb, 0)) * 1048576 "capacity_used",
        case when nvl(g.total_mb, 0) > 0
             then round((g.total_mb - nvl(g.free_mb, 0)) / g.total_mb * 100, 2)
             else 0 end                          "capacity_percent",
        nvl(g.usable_file_mb, 0) * 1048576       "usable_file",
        nvl(g.required_mirror_free_mb, 0) * 1048576 "required_mirror_free"
  from  v$asm_diskgroup_stat g
order by 1;

prompt ##
prompt ASM disks

-- doc: ../README.md#asm-disk-metrics, ../README.md#asm-disk-status, ../README.md#asm-gv-aggregate
select  g.name || '/' || d.name                  "Disk",
        d.name                                   "name",
        g.name                                   "diskgroup",
        nvl(min(d.path), 'UNKNOWN')              "path",
        listagg(i.instance_name || '=' || nvl(d.path, 'UNKNOWN'), ';')
          within group (order by i.instance_name) "paths",
        nvl(max(d.failgroup), 'UNKNOWN')         "failgroup",
        nvl(max(d.mode_status), 'UNKNOWN')       "mode_status",
        nvl(max(d.state), 'UNKNOWN')             "state",
        nvl(max(d.header_status), 'UNKNOWN')     "header_status",
        nvl(max(d.redundancy), 'UNKNOWN')        "redundancy",
        nvl(max(d.total_mb), 0) * 1048576        "capacity_total",
        nvl(max(d.free_mb), 0) * 1048576         "capacity_free",
        (nvl(max(d.total_mb), 0) - nvl(max(d.free_mb), 0)) * 1048576 "capacity_used",
        case when nvl(max(d.total_mb), 0) > 0
             then round((max(d.total_mb) - nvl(max(d.free_mb), 0)) / max(d.total_mb) * 100, 2)
             else 0 end                          "capacity_percent",
        nvl(sum(d.reads), 0)                     "read",
        nvl(sum(d.writes), 0)                    "write",
        nvl(sum(d.bytes_read), 0)                "bytes_read",
        nvl(sum(d.bytes_written), 0)             "bytes_written",
        round(nvl(sum(d.read_time), 0) / 100, 6) "read_time",
        round(nvl(sum(d.write_time), 0) / 100, 6) "write_time",
        nvl(sum(d.hot_reads), 0)                 "hot_read",
        nvl(sum(d.hot_writes), 0)                "hot_write",
        nvl(sum(d.hot_bytes_read), 0)            "hot_bytes_read",
        nvl(sum(d.hot_bytes_written), 0)         "hot_bytes_written",
        nvl(sum(d.cold_reads), 0)                "cold_read",
        nvl(sum(d.cold_writes), 0)               "cold_write",
        nvl(sum(d.cold_bytes_read), 0)           "cold_bytes_read",
        nvl(sum(d.cold_bytes_written), 0)        "cold_bytes_written",
        nvl(sum(d.read_errs), 0)                 "read_errs",
        nvl(sum(d.write_errs), 0)                "write_errs"
  from  gv$asm_disk_stat d
        join gv$asm_diskgroup_stat g on g.inst_id = d.inst_id and g.group_number = d.group_number
        join gv$instance i on i.inst_id = d.inst_id
 group by g.name, d.name
order by 1;

exit;
