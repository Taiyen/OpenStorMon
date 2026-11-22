-- doc: ../README.md#one-l-file, ../README.md#l-row-format
-- doc: ../README.md#age-field-validation, ../README.md#sqlplus-session-settings
SET FEEDBACK OFF
ALTER SESSION SET NLS_NUMERIC_CHARACTERS = '.,';
SET NUMWIDTH 40
SET HEADING OFF
SET LIN 999

-- doc: ../README.md#sysmetric-scale, ../README.md#rownum-no-order-by
SELECT round((sysdate - end_time) * 86400)||';'||metric_name||';'||round(value, 6) "Result"
  FROM v$sysmetric_history
 WHERE intsize_csec > 2400
   AND end_time > sysdate - interval '10' minute
   AND metric_name IN (
          'Active Parallel Sessions',
          'Active Serial Sessions',
          'Average Active Sessions',
          'Buffer Cache Hit Ratio',
          'Cell Physical IO Interconnect Bytes',
          'CPU Usage Per Sec',
          'CPU Usage Per Txn',
          'Current Logons Count',
          'Current Open Cursors Count',
          'Database CPU Time Ratio',
          'Database Wait Time Ratio',
          'DB Block Changes Per Sec',
          'Executions Per Sec',
          'GC CR Block Received Per Second',
          'GC Current Block Received Per Second',
          'Global Cache Average CR Get Time',
          'Global Cache Average Current Get Time',
          'Global Cache Blocks Corrupted',
          'Global Cache Blocks Lost',
          'Hard Parse Count Per Sec',
          'Host CPU Utilization (%)',
          'I/O Megabytes per Second',
          'I/O Requests per Second',
          'Logical Reads Per Sec',
          'Logons Per Sec',
          'Memory Sorts Ratio',
          'Network Traffic Volume Per Sec',
          'Open Cursors Per Sec',
          'PGA Cache Hit %',
          'Physical Read Bytes Per Sec',
          'Physical Reads Per Sec',
          'Physical Write Bytes Per Sec',
          'Physical Writes Per Sec',
          'Redo Generated Per Sec',
          'Soft Parse Ratio',
          'User Commits Per Sec',
          'User Transaction Per Sec'
       )
 ORDER BY end_time, metric_name;

-- doc: ../README.md#sysmetric-labels
SELECT '0;Instance name;'||instance_name "Result" FROM v$instance;

SELECT '0;Host name;'||host_name "Result" FROM v$instance;

exit;
