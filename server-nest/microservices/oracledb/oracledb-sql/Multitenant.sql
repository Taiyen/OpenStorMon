SET LIN 999
SET MARKUP CSV ON DELIMITER |

prompt ##Main info


select  a.host_name "Host name",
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
prompt Alert History

SELECT instance_name,to_char((creation_time),'YYYY-MM-DD HH24:MI:SS') as "CREATION_TIME",reason,message_type,resolution, message_level FROM dba_alert_history_detail WHERE resolution NOT LIKE 'cleared';

prompt ##
prompt IO Read Write per datafile

select  DF.NAME,
     FS.PHYRDS "Physical Reads",
     FS.PHYWRTS "Physical Writes",
       (case
              when (FS.PHYRDS+FS.PHYWRTS) = 0 then 0
              else round((FS.PHYRDS/(FS.PHYRDS+FS.PHYWRTS))*100)
       end) "Read/Write %",
       (case
              when (FS.PHYRDS+FS.PHYWRTS) = 0 then 0
              else round((FS.PHYWRTS/(FS.PHYRDS+FS.PHYWRTS))*100)
        end) "Write/Read %",
        (case
              when FS.PHYRDS = 0 then 0
              else round((FS.READTIM/FS.PHYRDS)*10,2)
        end) "Avg read wait ms",
        (case
              when FS.PHYWRTS = 0 then 0
              else round((FS.WRITETIM/FS.PHYWRTS)*10,2)
        end) "Avg write wait ms"
from (
     select
		     sum(PHYRDS) PHYS_READS,
         sum(PHYWRTS) PHYS_WRTS
     from      v$filestat
     ) pd,
     v$datafile df,
     v$filestat fs
where     DF.FILE# = FS.FILE#
order     by FS.PHYBLKRD+FS.PHYBLKWRT desc;


prompt ##SGA info

select  b.instance_name "Instance name",
        a.name "Pool name",
        round(a.bytes/1024/1024) "Pool size MB"
from  gv$sgainfo a,
      gv$instance b
where a.inst_id = b.inst_id
and a.name in ('Buffer Cache Size','Shared Pool Size','Large Pool Size','Java Pool Size','Redo Buffers')
order by a.inst_id,a.name;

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
prompt db_used

SELECT 'filler',
		sum(bytes) "db_used"
 FROM  dba_data_files;


prompt ##
prompt db_free

SELECT 'filler',
        sum(bytes) "db_free"
  FROM  dba_free_space;


prompt ##
prompt db_log_used

SELECT 'filler',
        SUM(BYTES) "db_log",
  FROM  V$LOG;

prompt ##
prompt Tablespace info

SELECT
  ts.ts_name "name",
  ts.ts_name "name",
  ts.file_id "file_id",
  ts.file_name "file_name",
  ts.allocated_size "allocated_size",
  ts.file_size "size",
  ts.max_size "max_size"
FROM (
  SELECT
    b.tablespace_name AS ts_name,
    b.file_id,
    b.file_name,
    round(b.bytes) - round(NVL(a.bytes, 0)) AS allocated_size,
    round(b.bytes) AS file_size,
    CASE WHEN b.autoextensible = 'YES' THEN round(b.maxbytes)
         ELSE round(b.bytes) END AS max_size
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
         ELSE round(b.bytes) END
  FROM (SELECT tablespace_name, SUM(free_space) bytes FROM dba_temp_free_space GROUP BY tablespace_name) a
  RIGHT JOIN dba_temp_files b ON a.tablespace_name = b.tablespace_name
) ts;



/*
prompt ##Registry info, Update RDBMS info

select  comp_name,
        version,
        status,
        modified "DATE"
  from dba_registry;

select  to_char(action_time,'yyyy-mm-dd') "DATE",
        action,
        namespace,
        version,id,
        comments
  from  sys.registry$history
  order by action_time;

select  to_char(action_time,'yyyy-mm-dd') "DATE",
        patch_id,
        version,
        action,
        status,
        description
  from  sys.REGISTRY$SQLPATCH
  order by action_time;
*/
exit;
