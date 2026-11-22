-- doc: ../README.md#one-l-file, ../README.md#l-row-format
-- doc: ../README.md#pdb-single-sample, ../README.md#sqlplus-session-settings
SET FEEDBACK OFF
ALTER SESSION SET NLS_NUMERIC_CHARACTERS = '.,';
SET NUMWIDTH 40
SET HEADING OFF
SET LIN 999

-- doc: ../README.md#pdb-not-a-counter
SELECT '0;Redo Generated Per Sec;'||value "Result"
  FROM v$sysstat
  WHERE name = 'redo size';

SELECT '0;Physical Read Bytes Per Sec;'||value "Result"
  FROM v$sysstat
  WHERE name = 'physical read total bytes';

SELECT '0;Physical Write Bytes Per Sec;'||value "Result"
  FROM v$sysstat
  WHERE name = 'physical write total bytes';

SELECT '0;Physical Reads Per Sec;'||value "Result"
  FROM v$sysstat
  WHERE name = 'physical read total IO requests';

SELECT '0;Physical Writes Per Sec;'||value "Result"
  FROM v$sysstat
  WHERE name = 'physical write total IO requests';

SELECT '0;DB Block Changes Per Sec;'||value "Result"
  FROM v$sysstat
  WHERE name = 'db block changes';

SELECT '0;Logical Reads Per Sec;'||value "Result"
  FROM v$sysstat
  WHERE name = 'session logical reads';

SELECT '0;Current Logons Count;'||value "Result"
  FROM v$sysstat
  WHERE name = 'logons current';

SELECT '0;Logons Per Sec;'||value "Result"
  FROM v$sysstat
  WHERE name = 'user logons cumulative';

SELECT '0;User Commits Per Sec;'||value "Result"
  FROM v$sysstat
  WHERE name = 'user commits';

SELECT '0;Current Open Cursors Count;'||value "Result"
  FROM v$sysstat
  WHERE name = 'opened cursors current';

SELECT '0;Open Cursors Per Sec;'||value "Result"
  FROM v$sysstat
  WHERE name = 'opened cursors cumulative';

SELECT '0;Hard Parse Count Per Sec;'||value "Result"
  FROM v$sysstat
  WHERE name = 'parse count (hard)';

SELECT '0;Executions Per Sec;'||value "Result"
  FROM v$sysstat
  WHERE name = 'execute count';

-- Container-scoped, so this one stays on v$con_sysmetric_history: it is the PDB's own network
-- traffic, not the instance's. Newest sample only -- see the file header.
SELECT '0;'||metric_name||';'||round(value, 6) "Result"
  FROM ( SELECT metric_name, value,
                row_number() over ( partition by metric_name order by end_time desc ) rn
           FROM v$con_sysmetric_history
          WHERE intsize_csec > 2400
            AND metric_name = 'Network Traffic Volume Per Sec' )
 WHERE rn = 1;

-- doc: ../README.md#pdb-instance-scoped-views
SELECT '0;'||metric_name||';'||round(value, 6) "Result"
  FROM ( SELECT metric_name, value,
                row_number() over ( partition by metric_name order by end_time desc ) rn
           FROM v$sysmetric_history
          WHERE intsize_csec > 2400
            AND metric_name IN ( 'Database Wait Time Ratio',
                                 'Database CPU Time Ratio',
                                 'PGA Cache Hit %' ) )
 WHERE rn = 1
 ORDER BY metric_name;

-- Derived ratios, rounded to two decimals here rather than in Perl: scale_sysmetrics() deliberately
-- has no blanket rounding rule, precisely so these keep their own precision.
SELECT '0;Buffer Cache Ratio;'||round(sum((c.log_read-c.phys_read)/c.log_read)*100,2) "Result"
  FROM (select a.value as log_read,b.value as phys_read
  FROM v$sysstat a,
       v$sysstat b
       WHERE a.name = 'logical read bytes from cache'
       AND b.name = 'physical read total bytes') c;

SELECT '0;Memory Sorts Ratio;'||round(sum(c.mem_sort/(c.mem_sort + c.disk_sort))*100,2) "Result"
  FROM (select a.value as mem_sort,b.value as disk_sort
  FROM v$sysstat a,
       v$sysstat b
       WHERE a.name = 'sorts (memory)'
       AND b.name = 'sorts (disk)') c;

SELECT '0;Soft Parse Ratio;'||round(sum(c.soft_parse/c.total_parse)*100,2) "Result"
  FROM (select a.value as total_parse,(a.value-b.value) as soft_parse
  FROM v$sysstat a,
       v$sysstat b
       WHERE a.name = 'parse count (total)'
       AND b.name = 'parse count (hard)') c;

-- Read by prepare_data() for the PDB's architecture label and never stored as a metric --
-- work_result() hoists it out of the sample. From inside a PDB v$containers returns just this one.
SELECT '0;PDB name;'||name "Result"
FROM v$containers;

exit;
