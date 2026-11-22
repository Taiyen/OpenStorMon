-- doc: ../README.md#sqlplus-session-settings
SET FEEDBACK OFF
ALTER SESSION SET NLS_NUMERIC_CHARACTERS = '.,';
SET NUMWIDTH 40
SET LIN 999
SET MARKUP CSV ON DELIMITER |

-- doc: ../README.md#dataguard-gating, ../README.md#dataguard-metrics

prompt ##
prompt DG destinations

-- error text is sanitised: a newline or a pipe in it would break the CSV parse
select  d.db_unique_name                       "Destination",
        d.db_unique_name                       "db_unique_name",
        d.dest_id                              "dest_id",
        d.status                               "status",
        nvl(d.gap_status,'NO GAP')             "gap_status",
        nvl(d.recovery_mode,'UNKNOWN')         "recovery_mode",
        nvl(translate(d.error, chr(10)||chr(13)||chr(124), '   '), ' ') "error",
        nvl(d.archived_seq#,0)                 "archived_seq",
        nvl(d.applied_seq#,0)                  "applied_seq",
        -- how many sequences the standby has not applied yet. Clamped: a negative gap is
        -- meaningless, and these counters can cross transiently.
        greatest(nvl(d.archived_seq#,0) - nvl(d.applied_seq#,0), 0) "apply_gap",
        -- how many the primary has archived locally but the standby has not received
        greatest(nvl((select max(nvl(l2.archived_seq#,0))
                        from v$archive_dest_status l2
                       where l2.type = 'LOCAL'
                         and l2.status = 'VALID'), 0)
                 - nvl(d.archived_seq#,0), 0)  "transport_gap",
        -- seconds since the newest redo the standby confirmed applying. sysdate when
        -- nothing has been applied yet, which yields 0 rather than a false huge lag.
        round((sysdate - nvl((select max(l.next_time)
                                from v$archived_log l
                               where l.dest_id = d.dest_id
                                 and l.applied = 'YES'), sysdate)) * 86400) "apply_lag"
  from  v$archive_dest_status d
where   d.target = 'STANDBY'
  and   d.status <> 'INACTIVE'
  and   d.db_unique_name is not null
  and   d.db_unique_name <> 'NONE'
order by 1;

prompt ##
prompt DG database

select  d.db_unique_name    "Database",
        d.database_role     "Role",
        d.protection_mode   "Protection mode",
        d.protection_level  "Protection level",
        d.switchover_status "Switchover status",
        d.open_mode         "Open mode",
        d.force_logging     "Force logging",
        d.flashback_on      "Flashback"
  from  v$database d;

exit;
