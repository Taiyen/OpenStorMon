-- doc: ../README.md#sqlplus-session-settings
SET FEEDBACK OFF
ALTER SESSION SET NLS_NUMERIC_CHARACTERS = '.,';
SET NUMWIDTH 40
SET LIN 32767
SET LONG 16000
SET LONGCHUNKSIZE 16000
SET MARKUP CSV ON DELIMITER |

-- doc: ../README.md#sqlstat-watchlist, ../README.md#sqlstat-two-rankings, ../README.md#aas-time-per-second

prompt ##
prompt SQL stats

-- doc: ../README.md#sqlstat-varying-row-set
select  g.sql_id "Statement",
        g.sql_id "sql_id",
        g.executions     "executions",
        g.elapsed_time   "elapsed_time",
        g.cpu_time       "cpu_time",
        g.buffer_gets    "buffer_gets",
        g.disk_reads     "disk_reads",
        g.rows_processed "rows_processed",
        g.last_active    "last_active",
        g.sample_rows    "sample_rows",
        g.sql_snippet    "sql_snippet"
  from  ( select  q.sql_id,
                  sum(q.executions)                       executions,
                  round(sum(q.elapsed_time) / 1000000, 3) elapsed_time,
                  round(sum(q.cpu_time) / 1000000, 3)     cpu_time,
                  sum(q.buffer_gets)                      buffer_gets,
                  sum(q.disk_reads)                       disk_reads,
                  sum(q.rows_processed)                   rows_processed,
                  to_char(max(q.last_active_time), 'YYYY-MM-DD HH24:MI:SS') last_active,
                  count(*)                                sample_rows,
                  nvl(translate(substr(max(q.sql_text), 1, 200), chr(10)||chr(13)||chr(124), '   '), ' ') sql_snippet,
                  row_number() over (order by sum(q.elapsed_time) / sum(q.executions) desc) rn_exec,
                  row_number() over (order by sum(q.elapsed_time) desc)                     rn_load
            from  gv$sqlstats q
           group by q.sql_id
          having  max(q.last_active_time) > sysdate - 1/24
             and  sum(q.executions) > 0 ) g
 where  g.rn_exec <= 50
    or  g.rn_load <= 20
 order by g.rn_exec;

-- doc: ../README.md#sqlstat-statement-text

prompt ##
prompt SQL text

select  s."Statement", s."sql_id", s."sql_text"
  from  ( select  t.sql_id "Statement",
                  t.sql_id "sql_id",
                  replace(replace(replace(substr(t.sql_fulltext, 1, 8000), chr(10), ' '), chr(13), ' '), chr(124), ' ') "sql_text",
                  row_number() over (order by t.el / t.ex desc) rn_exec,
                  row_number() over (order by t.el desc)        rn_load
            from  ( select  q.sql_id,
                            q.sql_fulltext,
                            sum(q.elapsed_time) over (partition by q.sql_id) el,
                            sum(q.executions)   over (partition by q.sql_id) ex,
                            row_number()        over (partition by q.sql_id
                                                      order by q.last_active_time desc, q.plan_hash_value) rn
                      from  gv$sqlstats q
                     where  q.last_active_time > sysdate - 1/24
                       and  q.executions > 0 ) t
           where  t.rn = 1 ) s
 where  s.rn_exec <= 50
    or  s.rn_load <= 20
 order by s.rn_exec;

exit;
