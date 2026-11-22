-- doc: ../README.md#sqlplus-session-settings
SET FEEDBACK OFF
ALTER SESSION SET NLS_NUMERIC_CHARACTERS = '.,';
SET NUMWIDTH 40
SET LIN 999
SET MARKUP CSV ON DELIMITER |



prompt ##
prompt datafile

-- doc: ../README.md#datafile-latency
select  DF.NAME,
  FS.PHYRDS "read",
  FS.PHYWRTS "write",
  round(FS.READTIM  / 100, 6) "readtim",
  round(FS.WRITETIM / 100, 6) "writetim"
from  v$datafile df,
  v$filestat fs
where  DF.FILE# = FS.FILE#;


prompt ##
prompt Wait class Main

-- doc: ../README.md#waitclass-metrics, ../README.md#pdb-instance-scoped-views
select  a.wait_class || '@' || b.instance_name "Wait class",
        a.wait_class    "wait_class",
        b.instance_name "instance_name",
        round(sum(a.time_waited) / 100, 3)    "wait_time",
        round(sum(a.time_waited_fg) / 100, 3) "wait_time_fg",
        sum(a.total_waits)    "waits",
        sum(a.total_waits_fg) "waits_fg"
  from  gv$system_wait_class a, gv$instance b
where   a.inst_id = b.inst_id
  and   a.wait_class <> 'Idle'
group by a.wait_class, b.instance_name
order by 1;

prompt ##
prompt Service stats

-- doc: ../README.md#con-id-filter
select  s.service_name || '@' || i.instance_name "Service",
        s.service_name  "service_name",
        i.instance_name "instance_name",
        nvl(sum(case when s.stat_name = 'user calls'                then s.value end),0) "calls",
        nvl(sum(case when s.stat_name = 'user commits'              then s.value end),0) "commits",
        nvl(sum(case when s.stat_name = 'user rollbacks'            then s.value end),0) "rollbacks",
        nvl(sum(case when s.stat_name = 'execute count'             then s.value end),0) "executions",
        nvl(sum(case when s.stat_name = 'opened cursors cumulative' then s.value end),0) "cursors",
        nvl(sum(case when s.stat_name = 'physical reads'            then s.value end),0) "read",
        nvl(sum(case when s.stat_name = 'physical writes'           then s.value end),0) "write",
        nvl(sum(case when s.stat_name = 'session logical reads'     then s.value end),0) "logical_reads",
        nvl(sum(case when s.stat_name = 'redo size'                 then s.value end),0) "redo_size",
        -- microseconds in v$service_stats; scaled to seconds so a per-second rate reads as
        -- average active sessions. See README.
        round(nvl(sum(case when s.stat_name = 'DB time'               then s.value end),0)/1000000,3) "db_time",
        round(nvl(sum(case when s.stat_name = 'DB CPU'                then s.value end),0)/1000000,3) "db_cpu",
        round(nvl(sum(case when s.stat_name = 'user I/O wait time'    then s.value end),0)/1000000,3) "wait_user_io",
        round(nvl(sum(case when s.stat_name = 'concurrency wait time' then s.value end),0)/1000000,3) "wait_concurrency",
        round(nvl(sum(case when s.stat_name = 'cluster wait time'     then s.value end),0)/1000000,3) "wait_cluster",
        round(nvl(sum(case when s.stat_name = 'application wait time' then s.value end),0)/1000000,3) "wait_application"
  from  gv$service_stats s, gv$instance i
where   s.inst_id = i.inst_id
  and   s.con_id = sys_context('USERENV','CON_ID')
  and   s.service_name <> 'SYS$BACKGROUND'
  and   s.service_name not like '%UNKNOW%'
group by s.service_name, i.instance_name
order by 1;

prompt ##
prompt Blocking sessions

-- doc: ../README.md#blocking-snapshot
select * from (
select  i.instance_name || ':' || w.sid "Waiter",
        i.instance_name "instance_name",
        w.sid "waiter_sid",
        nvl(w.username, ' ') "waiter_user",
        nvl(w.sql_id, ' ') "waiter_sql_id",
        nvl(translate(w.event, chr(10)||chr(13)||chr(124), '   '), ' ') "event",
        w.seconds_in_wait "seconds_blocked",
        w.blocking_instance || ':' || w.blocking_session "blocker",
        nvl(b.username, ' ') "blocker_user",
        nvl(b.sql_id, ' ') "blocker_sql_id",
        nvl(b.status, ' ') "blocker_status"
  from  gv$session w, gv$session b, gv$instance i
where   w.blocking_session is not null
  and   w.type = 'USER'
  and   w.inst_id = i.inst_id
  and   b.inst_id = w.blocking_instance
  and   b.sid = w.blocking_session
order by w.seconds_in_wait desc
) where rownum <= 50;

prompt ##
prompt Session state

-- doc: ../README.md#session-metrics, ../README.md#con-id-filter
select  i.instance_name "Instance",
        count(case when s.blocking_session is not null then 1 end) "sessions_blocked",
        nvl(max(case when s.blocking_session is not null then s.seconds_in_wait end),0) "blocked_seconds_max",
        nvl(max(case when s.status = 'ACTIVE' then s.last_call_et end),0) "active_seconds_max",
        nvl((select round(max((sysdate - t.start_date) * 86400))
               from gv$transaction t
              where t.inst_id = i.inst_id), 0) "transaction_seconds_max"
  from  gv$session s, gv$instance i
where   s.inst_id = i.inst_id
  and   s.type = 'USER'
group by i.instance_name, i.inst_id
order by 1;

prompt ##
prompt Active services

-- doc: ../README.md#active-service-map, ../README.md#con-id-filter
select  s.name || '@' || i.instance_name "Service",
        nvl(s.blocked,'NO') "blocked"
  from  gv$active_services s, gv$instance i
where   s.inst_id = i.inst_id
  and   s.con_id = sys_context('USERENV','CON_ID')
  and   s.name <> 'SYS$BACKGROUND'
  and   s.name not like '%UNKNOW%'
order by 1;

prompt ##
prompt Service sessions

select  se.service_name || '@' || i.instance_name "Service",
        count(*) "sessions",
        count(case when se.status = 'ACTIVE' then 1 end) "sessions_active",
        count(case when se.blocking_session is not null then 1 end) "sessions_blocked"
  from  gv$session se, gv$instance i
where   se.inst_id = i.inst_id
  and   se.con_id = sys_context('USERENV','CON_ID')
  and   se.type = 'USER'
  and   se.service_name is not null
  and   se.service_name not like '%UNKNOW%'
group by se.service_name, i.instance_name
order by 1;


prompt ##
prompt Wait events

-- doc: ../README.md#event-metric-map, ../README.md#pdb-instance-scoped-views
select  a.event || '@' || b.instance_name "Event",
        a.event         "event",
        b.instance_name "instance_name",
        round(sum(a.time_waited_micro) / 1e6, 6) "wait_time",
        sum(a.total_waits) "waits"
  from  gv$system_event a, gv$instance b
where   a.inst_id = b.inst_id
  and   a.event in (
          'db file scattered read', 'db file sequential read',
          'db file single write', 'db file parallel write',
          'log file sync', 'log file single write', 'log file parallel write',
          'flashback log file sync'
        )
group by a.event, b.instance_name
order by 1;

exit;
