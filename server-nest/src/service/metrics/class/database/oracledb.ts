import { SHORTCUT, UNIT } from "@const/subsystemMetricsResponse.constants";
import { IDefaultSubsystem, ITechnologyHwType } from '../../Classes';
import { metricTypes } from "../../Definitions";
import { MenuLink } from "@xormon/common/menuResponse.dto";

export const oracledb: ITechnologyHwType<IDefaultSubsystem> = {
  label: 'Oracle Database',
  order: 4,
  status: {
    explicit: 'instance'
  },
  cmdbConf: {
    excludedSubsystems: ["instance"]
  },
  topology: {
    menuItem: new MenuLink('Oracle Database', 'oracledb' + '/topology', 'topology'),
    topologies: {
      'oracledb-instance-storage': {
        label: 'Instance - Diskgroup - Storage',
        subsystems: ['odbfolder', 'instance', 'asmdiskgroup', 'asmdisk']
      },
      'oracledb-asm': {
        label: 'Diskgroup - Storage',
        subsystems: ['odbfolder', 'asmdiskgroup', 'asmdisk']
      },
    },
  },
  //DB name
  //Unique name
  //Instance name
  //Version
  //Host name
  //Status
  //Open mode
  //Startup
  //Archive mode
  //Flashback activate
  //Logins
  //Force logging
  //Instance role
  //RAM_GB
  //CPUS
  //CDB
  //Edition
  //Platform
  //DBID
  subsystems: {
    menugroup: {
      excludedTools: {
        all: true
      },
      label: "Menu group",
    },
    submenugroup: {
      excludedTools: {
        all: true
      },
      label: "Sub group",
    },
    host: {
      excludedTools: {
        all: true
      },
      label: "Host",
    },
    datafile: {
      excludedTools: {
        all: true
      },
      label: "Datafile",
      metrics: {
        io_rate: {
          metric: 'io_rate',
          label: 'Total',
          ...metricTypes.iops,
        },
        read: {
          metric: 'read',
          label: 'Read',
          ...metricTypes.iops,
        },
        write: {
          metric: 'write',
          label: 'Write',
          ...metricTypes.iops,
        },
        latency_read: {
          metric: 'latency_read',
          label: 'Latency Read',
          ...metricTypes.latency,
        },
        latency_write: {
          metric: 'latency_write',
          label: 'Latency Write',
          ...metricTypes.latency,
        },
        capacity_used: {
          metric: 'capacity_used',
          label: 'Used',
          ...metricTypes.capacity_volume,
        },
        capacity_free: {
          metric: 'capacity_free',
          label: 'Free',
          ...metricTypes.capacity_volume,
        },
        capacity_percent: {
          metric: 'capacity_percent',
          label: 'Used',
          ...metricTypes.percent,
        },
        capacity_total: {
          metric: 'capacity_total',
          label: 'Total',
          ...metricTypes.capacity_volume,
        }
      }
    },
    tablespace: {
      label: "Tablespace",
      metrics: {
        io_rate: {
          metric: 'io_rate',
          label: 'Total',
          ...metricTypes.iops,
        },
        read: {
          metric: 'read',
          label: 'Read',
          ...metricTypes.iops,
        },
        write: {
          metric: 'write',
          label: 'Write',
          ...metricTypes.iops,
        },
        latency_read: {
          metric: 'latency_read',
          label: 'Latency Read',
          ...metricTypes.latency,
        },
        latency_write: {
          metric: 'latency_write',
          label: 'Latency Write',
          ...metricTypes.latency,
        },
        capacity_used: {
          metric: 'capacity_used',
          label: 'Used',
          ...metricTypes.capacity_volume,
        },
        capacity_free: {
          metric: 'capacity_free',
          label: 'Free',
          ...metricTypes.capacity_volume,
        },
        capacity_percent: {
          metric: 'capacity_percent',
          label: 'Used',
          ...metricTypes.percent,
        },
        capacity_total: {
          metric: 'capacity_total',
          label: 'Total',
          ...metricTypes.capacity_volume,
        }
      }
    },
    sqlstat: {
      label: "SQL Statement",
      configuration: {
        sql_id: {
          label: "ID",
        },
        sql_text: {
          label: "Full Text",
        },
        executions: {
          label: "Execution",
        },
        elapsed_seconds: {
          label: "Elapsed",
          ...metricTypes.duration
        },
        cpu_seconds: {
          label: "CPU",
          ...metricTypes.duration
        },
        elapsed_per_exec: {
          label: "Elapsed Per Execution",
        },
        buffer_gets: {
          label: "Buffer Get",
        },
        disk_reads: {
          label: "Disk Read",
        },
        rows_processed: {
          label: "Rows Processed",
        },
        last_active: {
          label: "Last Active",
        },
        sql_snippet: {
          label: "Snippet",
        },
      },
      metrics: {
        avg_elapsed_ms: {
          metric: 'avg_elapsed_ms',
          label: 'Avg elapsed per execution',
          ...metricTypes.latency,
          defaultPrecision: 0,
        },
        avg_cpu_ms: {
          metric: 'avg_cpu_ms',
          label: 'Avg CPU per execution',
          ...metricTypes.latency,
          defaultPrecision: 0,
        },
        avg_elapsed_s: {
          metric: 'avg_elapsed_s',
          label: 'Avg elapsed per execution',
          ...metricTypes.duration,
        },
        avg_cpu_s: {
          metric: 'avg_cpu_s',
          label: 'Avg CPU per execution',
          ...metricTypes.duration,
        },
        elapsed_time: {
          metric: 'elapsed_time',
          label: 'Elapsed (avg active sessions)',
          ...metricTypes.session,
          defaultPrecision: 2,
        },
        cpu_time: {
          metric: 'cpu_time',
          label: 'CPU (avg active sessions)',
          ...metricTypes.session,
          defaultPrecision: 2,
        },
        executions: {
          metric: 'executions',
          label: 'Executions',
          ...metricTypes.ops,
        },
        buffer_gets: {
          metric: 'buffer_gets',
          label: 'Buffer gets',
          ...metricTypes.ops,
        },
        disk_reads: {
          metric: 'disk_reads',
          label: 'Disk reads',
          ...metricTypes.iops,
        },
        rows_processed: {
          metric: 'rows_processed',
          label: 'Rows',
          ...metricTypes.ops,
        }
      }
    },
    asmdiskgroup: {
      label: "ASM diskgroup",
      configuration: {
        name: {
          label: 'Name',
        },
        state: {
          label: 'State',
        },
        type: {
          label: 'Redundancy',
        },
        offline_disks: {
          label: 'Offline disks',
          type: 'number',
          ...metricTypes.load,
          decimal: 0,
        },
        capacity_total: {
          label: 'Total',
          type: 'number',
          ...metricTypes.capacity,
        },
        capacity_used: {
          label: 'Used',
          type: 'number',
          ...metricTypes.capacity,
        },
        capacity_free: {
          label: 'Free',
          type: 'number',
          ...metricTypes.capacity,
        },
        capacity_percent: {
          label: 'Used %',
          type: 'number',
          ...metricTypes.percent,
        },
        usable_file: {
          label: 'Usable after a disk failure',
          type: 'number',
          ...metricTypes.capacity,
        },
        required_mirror_free: {
          label: 'Required mirror free',
          type: 'number',
          ...metricTypes.capacity,
        },
      },
      metrics: {
        capacity_total: {
          metric: 'capacity_total',
          label: 'Total',
          ...metricTypes.capacity_volume,
        },
        capacity_used: {
          metric: 'capacity_used',
          label: 'Used',
          ...metricTypes.capacity_volume,
        },
        capacity_free: {
          metric: 'capacity_free',
          label: 'Free',
          ...metricTypes.capacity_volume,
        },
        capacity_percent: {
          metric: 'capacity_percent',
          label: 'Used',
          ...metricTypes.percent,
        },
        usable_file: {
          metric: 'usable_file',
          label: 'Usable after a disk failure',
          ...metricTypes.capacity_volume,
        },
        required_mirror_free: {
          metric: 'required_mirror_free',
          label: 'Required mirror free',
          ...metricTypes.capacity_volume,
        },
        offline_disks: {
          metric: 'offline_disks',
          label: 'Offline disks',
          ...metricTypes.load,
          defaultPrecision: 0,
        }
      }
    },
    asmdisk: {
      label: "ASM disk",
      configuration: {
        name: {
          label: 'Name',
        },
        diskgroup: {
          label: 'Diskgroup',
        },
        path: {
          label: 'Path',
        },
        failgroup: {
          label: 'Failgroup',
        },
        mode_status: {
          label: 'Mode',
        },
        state: {
          label: 'State',
        },
        header_status: {
          label: 'Header',
        },
        redundancy: {
          label: 'Redundancy',
        },
        capacity_total: {
          label: 'Total',
          type: 'number',
          ...metricTypes.capacity_volume,
        },
        capacity_used: {
          label: 'Used',
          type: 'number',
          ...metricTypes.capacity_volume,
        },
        capacity_free: {
          label: 'Free',
          type: 'number',
          ...metricTypes.capacity_volume,
        },
        capacity_percent: {
          label: 'Used %',
          type: 'number',
          ...metricTypes.percent,
        },
        read_errs: {
          label: 'Read Error',
          type: 'number',
          ...metricTypes.load,
          decimal: 0,
        },
        write_errs: {
          label: 'Write Error',
          type: 'number',
          ...metricTypes.load,
          decimal: 0,
        },
      },
      metrics: {
        capacity_total: {
          metric: 'capacity_total',
          label: 'Total',
          ...metricTypes.capacity_volume,
        },
        capacity_used: {
          metric: 'capacity_used',
          label: 'Used',
          ...metricTypes.capacity_volume,
        },
        capacity_free: {
          metric: 'capacity_free',
          label: 'Free',
          ...metricTypes.capacity_volume,
        },
        capacity_percent: {
          metric: 'capacity_percent',
          label: 'Used',
          ...metricTypes.percent,
        },
        io_rate: {
          metric: 'io_rate',
          label: 'Total',
          ...metricTypes.iops,
        },
        read: {
          metric: 'read',
          label: 'Read',
          ...metricTypes.iops,
        },
        write: {
          metric: 'write',
          label: 'Write',
          ...metricTypes.iops,
        },
        rw_ratio: {
          metric: 'rw_ratio',
          label: 'Read share of IO',
          ...metricTypes.percent,
        },
        data_rate: {
          metric: 'data_rate',
          label: 'Total',
          ...metricTypes.throughput_total,
        },
        bytes_read: {
          metric: 'bytes_read',
          label: 'Read',
          ...metricTypes.throughput_total,
        },
        bytes_written: {
          metric: 'bytes_written',
          label: 'Write',
          ...metricTypes.throughput_total,
        },
        latency_read: {
          metric: 'latency_read',
          label: 'Latency Read',
          ...metricTypes.latency,
        },
        latency_write: {
          metric: 'latency_write',
          label: 'Latency Write',
          ...metricTypes.latency,
        },
        hot_read: {
          metric: 'hot_read',
          label: 'Read, hot region',
          ...metricTypes.iops,
        },
        hot_write: {
          metric: 'hot_write',
          label: 'Write, hot region',
          ...metricTypes.iops,
        },
        hot_bytes_read: {
          metric: 'hot_bytes_read',
          label: 'Read, hot region',
          ...metricTypes.throughput_total,
        },
        hot_bytes_written: {
          metric: 'hot_bytes_written',
          label: 'Write, hot region',
          ...metricTypes.throughput_total,
        },
        cold_read: {
          metric: 'cold_read',
          label: 'Read, cold region',
          ...metricTypes.iops,
        },
        cold_write: {
          metric: 'cold_write',
          label: 'Write, cold region',
          ...metricTypes.iops,
        },
        cold_bytes_read: {
          metric: 'cold_bytes_read',
          label: 'Read, cold region',
          ...metricTypes.throughput_total,
        },
        cold_bytes_written: {
          metric: 'cold_bytes_written',
          label: 'Write, cold region',
          ...metricTypes.throughput_total,
        },
        read_errs: {
          metric: 'read_errs',
          label: 'Read errors',
          ...metricTypes.load,
          defaultPrecision: 0,
        },
        write_errs: {
          metric: 'write_errs',
          label: 'Write errors',
          ...metricTypes.load,
          defaultPrecision: 0,
        }
      }
    },
    waitclass: {
      label: "Wait Class",
      metrics: {
        wait_time: {
          metric: 'wait_time',
          label: 'Wait time (avg active sessions)',
          ...metricTypes.session,
          defaultPrecision: 2,
        },
        wait_time_fg: {
          metric: 'wait_time_fg',
          label: 'Wait time, foreground (avg active sessions)',
          ...metricTypes.session,
          defaultPrecision: 2,
        },
        waits: {
          metric: 'waits',
          label: 'Waits',
          ...metricTypes.ops,
        },
        waits_fg: {
          metric: 'waits_fg',
          label: 'Waits (foreground)',
          ...metricTypes.ops,
        },
        avg_wait_ms: {
          metric: 'avg_wait_ms',
          label: 'Avg wait',
          ...metricTypes.latency,
        },
        avg_wait_ms_fg: {
          metric: 'avg_wait_ms_fg',
          label: 'Avg wait, foreground',
          ...metricTypes.latency,
        }
      }
    },
    dataguard: {
      label: "Data Guard",
      metrics: {
        apply_lag: {
          metric: 'apply_lag',
          label: 'Apply Lag',
          ...metricTypes.duration,
          defaultPrecision: 0, // the SQL already rounds to whole seconds
        },
        apply_gap: {
          metric: 'apply_gap',
          label: 'Apply Gap',
          ...metricTypes.load,
          defaultPrecision: 0,
        },
        transport_gap: {
          metric: 'transport_gap',
          label: 'Transport Gap',
          ...metricTypes.load,
          defaultPrecision: 0,
        }
      }
    },
    listener: {
      excludedTools: {
        all: true
      },
      label: "Listener",
    },
    service: {
      label: "Service",
      metrics: {
        sessions: {
          metric: 'sessions',
          label: 'Sessions',
          ...metricTypes.session,
        },
        sessions_active: {
          metric: 'sessions_active',
          label: 'Active',
          ...metricTypes.session,
        },
        sessions_blocked: {
          metric: 'sessions_blocked',
          label: 'Blocked',
          ...metricTypes.session,
        },
        calls: {
          metric: 'calls',
          label: 'User Call',
          ...metricTypes.ops,
        },
        commits: {
          metric: 'commits',
          label: 'Commit',
          ...metricTypes.transactions,
        },
        rollbacks: {
          metric: 'rollbacks',
          label: 'Rollback',
          ...metricTypes.transactions,
        },
        executions: {
          metric: 'executions',
          label: 'Execution',
          ...metricTypes.ops,
        },
        cursors: {
          metric: 'cursors',
          label: 'Opened Cursor',
          ...metricTypes.ops,
        },
        read: {
          metric: 'read',
          label: 'Physical Read',
          ...metricTypes.iops,
        },
        write: {
          metric: 'write',
          label: 'Physical Write',
          ...metricTypes.iops,
        },
        logical_reads: {
          metric: 'logical_reads',
          label: 'Logical Read',
          ...metricTypes.ops,
        },
        redo_size: {
          metric: 'redo_size',
          label: 'Redo',
          ...metricTypes.data_rate,
        },
        db_time: {
          metric: 'db_time',
          label: 'DB Time',
          ...metricTypes.session,
        },
        db_cpu: {
          metric: 'db_cpu',
          label: 'CPU',
          ...metricTypes.session,
        },
        wait_user_io: {
          metric: 'wait_user_io',
          label: 'User I/O',
          ...metricTypes.session,
        },
        wait_concurrency: {
          metric: 'wait_concurrency',
          label: 'Concurrency',
          ...metricTypes.session,
        },
        wait_cluster: {
          metric: 'wait_cluster',
          label: 'Cluster',
          ...metricTypes.session,
        },
        wait_application: {
          metric: 'wait_application',
          label: 'Application',
          ...metricTypes.session,
        }
      }
    },
    odbfolder: {
      pingable: true,
      template: {
        inheritFromSummary: true
      },
      overview: {
        sections: {
          configuration: {
            'Identification': { keys: ['db_name', 'unique_name', 'instance_name', 'dbid'] },
            'System': { keys: ['edition', 'version', 'platform', 'memory_total', 'cpus', 'startup'] },
            'Configuration': { keys: ['open_mode', 'status', 'archive_mode', 'archive_mode', 'flashback_activate', 'logins', 'flashback_activate', 'logins', 'force_logging', 'instance_role', 'cdb'] },
          },
        }, graphs: [
          {
            label: "CPU core",
            partialMetrics: [{
              metric: 'CPUUsagePerSec',
              type: 'line',
              stacked: false
            }],
            childSubsystem: 'instance'
          }, {
            label: "Sessions",
            partialMetrics: [{
              metric: 'CurrentLogonsCount',
              type: 'line',
              stacked: false
            },
            {
              metric: 'LogonsPerSec',
              type: 'line',
              stacked: false
            },
            {
              metric: 'ActiveSerialSessions',
              type: 'line',
              stacked: false
            },
            {
              metric: 'AverageActiveSessions',
              type: 'line',
              stacked: false
            },
            {
              metric: 'ActiveParallelSessions',
              type: 'line',
              stacked: false
            }],
            childSubsystem: 'instance'
          }, {
            label: "Disk latency",
            partialMetrics: [{
              metric: 'dbfilescatteredread',
              type: 'line',
              stacked: false
            },
            {
              metric: 'dbfilesequentialread',
              type: 'line',
              stacked: false
            }],
            childSubsystem: 'instance'
          }, {
            label: "Log latency",
            partialMetrics: [{
              metric: 'logfilesync',
              type: 'line',
              stacked: false
            },
            {
              metric: 'logfilesinglewrite',
              type: 'line',
              stacked: false
            }, {
              metric: 'logfileparallelwrite',
              type: 'line',
              stacked: false
            }],
            childSubsystem: 'instance'
          }, {
            label: "IO",
            partialMetrics: [{
              metric: 'IORequestsperSecond',
              type: 'line',
              stacked: false
            }],
            childSubsystem: 'instance'
          }, {
            label: "Data",
            partialMetrics: [{
              metric: 'IOMegabytesperSecond',
              type: 'line',
              stacked: false
            }],
            childSubsystem: 'instance'
          },
          {
            label: "Status",
            partialMetrics: [{
              metric: 'archivelog',
              type: 'line',
              stacked: false
            },
            {
              metric: 'open_read_write',
              type: 'line',
              stacked: false
            }],
            childSubsystem: 'instance'
          }
        ]
      },
      excludedTools: {
        all: true
      },
      label: "DB folder",
      aliases: true,
      configuration: {
        sql_id: {
          label: "ID",
        },
        sql_text: {
          label: "Full Text",
        },
        executions: {
          label: "Execution",
        },
        elapsed_seconds: {
          label: "Elapsed",
          ...metricTypes.duration
        },
        cpu_seconds: {
          label: "CPU",
          ...metricTypes.duration
        },
        elapsed_per_exec: {
          label: "Elapsed Per Execution",
        },
        buffer_gets: {
          label: "Buffer Get",
        },
        disk_reads: {
          label: "Disk Read",
        },
        rows_processed: {
          label: "Rows Processed",
        },
        last_active: {
          label: "Last Active",
        },
        sql_snippet: {
          label: "Snippet",
        },
        ip_address: {
          label: "IP Address",
          detection: true,
        },
        archive_mode: {
          label: "Archive Mode",
          detection: true,
        },
        flashback_activate: {
          label: "Flashback Activate",
          detection: true,
        },
        open_mode: {
          label: "Open Mode",
          detection: true,
        },
        logins: {
          label: "Login",
          detection: true,
        },
        status: {
          label: "Status",
          detection: true,
        },
        db_name: {
          label: 'Name',
        },
        unique_name: {
          label: 'Unique Name',
        },
        instance_name: {
          label: 'Instance Name',
        },
        version: {
          label: 'Version',
        },
        hostname: {
          label: 'Host Name',
        },
        startup: {
          label: 'Startup',
        },
        force_logging: {
          label: 'Force Logging',
        },
        instance_role: {
          label: 'Instance Role',
        },
        memory_total: {
          label: 'Memory Total',
        },
        cpus: {
          label: 'CPU',
        },
        cdb: {
          label: 'CDB',
        },
        edition: {
          label: 'Edition',
        },
        platform: {
          label: 'Platform',
        },
        dbid: {
          label: 'ID',
        },
        'Datafile': {
          label: 'Datafile',
          trim: false,
        },
        'Physical Reads': {
          label: 'Physical Read',
        },
        'Physical Writes': {
          label: 'Physical Write',
        },
        'Avg write wait ms': {
          label: 'Avg Write Wait',
          ...metricTypes.latency
        },
        'Avg read wait ms': {
          label: 'Avg Read Wait',
          ...metricTypes.latency
        },
        'Read/Write %': {
          label: 'Read/Write',
          ...metricTypes.percent,
        },
        name: {
          label: 'Name',
        },
        size: {
          label: 'Size',
          number: true,
          ...metricTypes.capacity,
        },
        allocated_size: {
          label: 'Allocated Size',
          number: true,
          ...metricTypes.capacity,
        },
        max_size: {
          label: 'Max Size',
          number: true,
          ...metricTypes.capacity,
        },
        used_percentage: {
          label: 'Used',
          number: true,
          ...metricTypes.percent,
        },
      },
    },
    instance: {
      healthStatus: true,
      customLinks: true,
      template: {
        inheritFromSummary: true
      },
      overview: {
        sections: {
          configuration: {
            'Identification': { keys: ['db_name', 'unique_name', 'hostname', 'instance_name', 'dbid'] },
            'System': { keys: ['edition', 'version', 'platform', 'memory_total', 'cpus', 'startup'] },
            'Configuration': { keys: ['open_mode', 'status', 'archive_mode', 'archive_mode', 'flashback_activate', 'logins', 'flashback_activate', 'logins', 'force_logging', 'instance_role', 'cdb'] },
            'Network': { keys: ['ip_address'] }
          },
        }, graphs: [
          {
            label: "CPU core",
            partialMetrics: [{
              metric: 'CPUUsagePerSec',
              type: 'line',
              stacked: false
            }],
          }, {
            label: "Sessions",
            partialMetrics: [{
              metric: 'CurrentLogonsCount',
              type: 'line',
              stacked: false
            },
            {
              metric: 'LogonsPerSec',
              type: 'line',
              stacked: false
            },
            {
              metric: 'ActiveSerialSessions',
              type: 'line',
              stacked: false
            },
            {
              metric: 'AverageActiveSessions',
              type: 'line',
              stacked: false
            },
            {
              metric: 'ActiveParallelSessions',
              type: 'line',
              stacked: false
            }],
          }, {
            label: "Disk latency",
            partialMetrics: [{
              metric: 'dbfilescatteredread',
              type: 'line',
              stacked: false
            },
            {
              metric: 'dbfilesequentialread',
              type: 'line',
              stacked: false
            }],
          }, {
            label: "Log latency",
            partialMetrics: [{
              metric: 'logfilesync',
              type: 'line',
              stacked: false
            },
            {
              metric: 'logfilesinglewrite',
              type: 'line',
              stacked: false
            }, {
              metric: 'logfileparallelwrite',
              type: 'line',
              stacked: false
            }],
          }, {
            label: "IO",
            partialMetrics: [{
              metric: 'IORequestsperSecond',
              type: 'line',
              stacked: false
            }],
          }, {
            label: "Data",
            partialMetrics: [{
              metric: 'IOMegabytesperSecond',
              type: 'line',
              stacked: false
            }],
          }
        ]
      },
      label: "Instance",
      aliases: true,
      configuration: {
        sql_id: {
          label: "ID",
        },
        sql_text: {
          label: "Full Text",
        },
        executions: {
          label: "Execution",
        },
        elapsed_seconds: {
          label: "Elapsed",
          ...metricTypes.duration
        },
        cpu_seconds: {
          label: "CPU",
          ...metricTypes.duration
        },
        elapsed_per_exec: {
          label: "Elapsed Per Execution",
        },
        buffer_gets: {
          label: "Buffer Get",
        },
        disk_reads: {
          label: "Disk Read",
        },
        rows_processed: {
          label: "Rows Processed",
        },
        last_active: {
          label: "Last Active",
        },
        sql_snippet: {
          label: "Snippet",
        },
        ip_address: {
          label: "IP Address",
          detection: true,
        },
        archive_mode: {
          label: "Archive Mode",
          detection: true,
        },
        flashback_activate: {
          label: "Flashback Activate",
          detection: true,
        },
        open_mode: {
          label: "Open Mode",
          detection: true,
        },
        logins: {
          label: "Login",
          detection: true,
        },
        status: {
          label: "Status",
          detection: true,
        },
        db_name: {
          label: 'Name',
        },
        unique_name: {
          label: 'Unique Name',
        },
        instance_name: {
          label: 'Instance Name',
        },
        version: {
          label: 'Version',
        },
        hostname: {
          label: 'Host Name',
        },
        startup: {
          label: 'Startup',
        },
        force_logging: {
          label: 'Force Logging',
        },
        instance_role: {
          label: 'Instance Role',
        },
        memory_total: {
          label: 'Memory Total',
        },
        cpus: {
          label: 'CPU',
        },
        cdb: {
          label: 'CDB',
        },
        edition: {
          label: 'Edition',
        },
        platform: {
          label: 'Platform',
        },
        dbid: {
          label: 'ID',
        },
        'Datafile': {
          label: 'Datafile',
          trim: false,
        },
        'Physical Reads': {
          label: 'Physical Read',
        },
        'Physical Writes': {
          label: 'Physical Write',
        },
        'Avg write wait ms': {
          label: 'Avg Write Wait',
          ...metricTypes.latency
        },
        'Avg read wait ms': {
          label: 'Avg Read Wait',
          ...metricTypes.latency
        },
        'Read/Write %': {
          label: 'Read/Write',
          ...metricTypes.percent,
        },
        name: {
          label: 'Name',
        },
        size: {
          label: 'Size',
          type: 'number',
          ...metricTypes.capacity,
        },
        allocated_size: {
          label: 'Allocated Size',
          type: 'number',
          ...metricTypes.capacity,
        },
        max_size: {
          label: 'Max Size',
          type: 'number',
          ...metricTypes.capacity,
        },
        used_percentage: {
          label: 'Used',
          type: 'number',
          ...metricTypes.percent,
        },
      },
      customTables: {
        'Tablespace info': {
          label: 'Tablespace info',
          properties: [
            {
              name: {
                label: 'Name',
              }
            },
            {
              size: {
                label: 'Size',
                type: 'number',
                ...metricTypes.capacity,
              }
            },
            {
              allocated_size: {
                label: 'Allocated size',
                type: 'number',
                ...metricTypes.capacity,
              }
            },
            {
              max_size: {
                label: 'Max size',
                type: 'number',
                ...metricTypes.capacity,
              }
            },
            {
              used_percentage: {
                label: 'Used',
                type: 'number',
                ...metricTypes.percent,
              }
            },
          ]
        },
      },
      excluded: {
        all: [
          //              "gccurrentgrant2way",
          "flashbacklogfilesync",
          "OpenCursorsPerSec",
          "CellPhysicalIOInterconnectBytes",
          "HardParseCountPerSec",
          //              "gcbufferbusyacquire",
          "ExecutionsPerSec",
          //              "GlobalCacheBlocksCorrupted",
          "PhysicalReadBytesPerSec",
          "MemorySortsRatio",
          "NetworkTrafficVolumePerSec",
          "RedoGeneratedPerSec",
          //              "DBBlockChangesPerSec",
          //              "GCAvgCURBlockreceivems",
          //              "GCAvgCRBlockreceivems",
          //              "gccrblockcongested",
          "LogicalReadsPerSec",
          //              "BufferCacheHitRatio",
          //              "gccrblockthreeway",
          "UserCommitsPerSec",
          //              "gcremaster",
          //              "gccrgrant2way",
          "CurrentOpenCursorsCount",
          "PhysicalReadsPerSec",
          "free",
          //              "gccurrentretry",
          //              "gccurrentblock2way",
          "used",
          "PhysicalWritesPerSec",
          //              "gccurrentblocklost",
          //              "gccrblock2way",
          "DatabaseWaitTimeRatio",
          "DatabaseCPUTimeRatio",
          //              "gccurrentmultiblockrequest",
          //              "gccurrentsplit",
          //              "gccrblockbusy",
          //              "gccurrentblockcongested",
          //              "GCCRBlockReceivedPerSecond",
          //              "gccrdiskread",
          //              "gccrgrantcongested",
          //              "gccurrentblockthreeway",
          "PhysicalWriteBytesPerSec",
          "GlobalCacheAverageCRGetTime",
          "gcbufferbusyrelease",
          "gccurrentblockbusy",
          //              "UserTransactionPerSec",
          "gccrmultiblockrequest",
          "gccrfailure",
          "GlobalCacheAverageCurrentGetTime",
          "gccurrentgrantcongested",
          "gccurrentgrantbusy",
          "GCCurrentBlockReceivedPerSecond",
          "gccrblocklost",
          //              "logcapacity",
          //              "GlobalCacheBlocksLost",
          //              "SoftParseRatio",
          //              "PGACacheHit"
        ],
      },
      top: {
        'DB': ["CPUUsagePerSec", "CurrentLogonsCount", "IORequestsperSecond", "IOMegabytesperSecond"]
      },
      metrics: {
        HostCPUUtilization: {
          label: 'CPU %',
          shortcut: SHORTCUT.percent,
          metric: 'HostCPUUtilization',
          unit: UNIT.percent,
          longLabel: 'CPU %'
        },
        CPUUsagePerSec: {
          label: 'CPU usage',
          longLabel: 'CPU Usage/sec',
          ...metricTypes.cpu_core,
          metric: 'CPUUsagePerSec',
        },
        CPUUsagePerTxn: {
          label: 'CPU usage',
          ...metricTypes.cpu_core,
          metric: 'CPUUsagePerTxn',
          longLabel: 'CPU Usage/txn'
        },
        IORequestsperSecond: {
          label: 'IO',
          unit: UNIT.IOPS,
          shortcut: SHORTCUT.IOPS,
          metric: 'IORequestsperSecond',
        },
        IOMegabytesperSecond: {
          ...metricTypes.throughput,
          metric: 'IOMegabytesperSecond',
          label: 'Data',
        },
        LogonsPerSec: {
          label: 'Logons Per Sec',
          metric: 'LogonsPerSec',
          ...metricTypes.session,
        },
        ActiveParallelSessions: {
          metric: 'ActiveParallelSessions',
          ...metricTypes.session,
          label: 'Active Parallel Sessions',
        },
        CurrentLogonsCount: {
          label: 'Current Logons Count',
          metric: 'CurrentLogonsCount',
          ...metricTypes.session
        },
        ActiveSerialSessions: {
          metric: 'ActiveSerialSessions',
          ...metricTypes.session,
          label: 'Active Serial Sessions',
        },
        AverageActiveSessions: {
          metric: 'AverageActiveSessions',
          ...metricTypes.session,
          label: 'Average Active Sessions',
        },
        sessions_blocked: {
          metric: 'sessions_blocked',
          ...metricTypes.session,
          label: 'Blocked sessions',
        },
        blocked_seconds_max: {
          metric: 'blocked_seconds_max',
          ...metricTypes.duration,
          defaultPrecision: 0,
          label: 'Longest block',
        },
        active_seconds_max: {
          metric: 'active_seconds_max',
          ...metricTypes.duration,
          defaultPrecision: 0,
          label: 'Longest active session',
        },
        transaction_seconds_max: {
          metric: 'transaction_seconds_max',
          ...metricTypes.duration,
          defaultPrecision: 0,
          label: 'Longest transaction',
        },
        archivelog: {
          metric: 'archivelog',
          label: 'Archive log mode (1 = ARCHIVELOG)',
          ...metricTypes.load,
          defaultPrecision: 0,
        },
        open_read_write: {
          metric: 'open_read_write',
          label: 'Open read write (1 = READ WRITE)',
          ...metricTypes.load,
          defaultPrecision: 0,
        },
        dbfilesequentialread: {
          label: 'DB file sequential read',
          metric: 'dbfilesequentialread',
          ...metricTypes.latency,
        },
        dbfileparallelwrite: {
          label: 'DB file parallel write',
          metric: 'dbfileparallelwrite',
          ...metricTypes.latency,
        },
        logfilesync: {
          metric: 'logfilesync',
          ...metricTypes.latency,
          label: 'Log file sync',
        },
        dbfilescatteredread: {
          metric: 'dbfilescatteredread',
          ...metricTypes.latency,
          label: 'DB file scattered read',
        },
        dbfilesinglewrite: {
          metric: 'dbfilesinglewrite',
          ...metricTypes.latency,
          label: 'DB file single write',
        },
        logfilesinglewrite: {
          metric: 'logfilesinglewrite',
          ...metricTypes.latency,
          label: 'Log file single write',
        },
        logfileparallelwrite: {
          label: 'Log file parallel write',
          ...metricTypes.latency,
          metric: 'logfileparallelwrite',
        },
        gccurrentgrant2way: {
          metric: 'gccurrentgrant2way',
          ...metricTypes.latency,
          label: 'Current grant 2way',
        },
        flashbacklogfilesync: {
          label: 'Flashback log file sync',
          metric: 'flashbacklogfilesync',
          ...metricTypes.latency,
        },
        OpenCursorsPerSec: {
          label: 'Open Cursors/s',
          metric: 'OpenCursorsPerSec',
          shortcut: SHORTCUT.quantity,
          unit: UNIT.quantity,
        },
        CellPhysicalIOInterconnectBytes: {
          label: 'Cell Physical IO Interconnect',
          unit: UNIT.bytes_per_second,
          shortcut: SHORTCUT.bytes_per_second,
          defaultPrecision: 2,
          metric: 'CellPhysicalIOInterconnectBytes',
        },
        HardParseCountPerSec: {
          label: 'Hard Parse',
          unit: UNIT.quantity,
          shortcut: SHORTCUT.quantity,
          metric: 'HardParseCountPerSec',
        },
        gcbufferbusyacquire: {
          label: 'Buffer busy acquire',
          ...metricTypes.latency,
          metric: 'gcbufferbusyacquire',
        },
        ExecutionsPerSec: {
          shortcut: SHORTCUT.quantity,
          metric: 'ExecutionsPerSec',
          unit: UNIT.quantity,
          label: 'Executions',
        },
        GlobalCacheBlocksCorrupted: {
          metric: 'GlobalCacheBlocksCorrupted',
          ...metricTypes.latency,
          label: 'Global Cache Blocks Corrupted',
        },
        PhysicalReadBytesPerSec: {
          label: 'Read Bytes',
          unit: UNIT.bytes_per_second,
          shortcut: SHORTCUT.bytes_per_second,
          defaultPrecision: 2,
          metric: 'PhysicalReadBytesPerSec',
        },
        MemorySortsRatio: {
          unit: UNIT.percent,
          metric: 'MemorySortsRatio',
          shortcut: SHORTCUT.percent,
          label: 'Memory Sorts',
        },
        NetworkTrafficVolumePerSec: {
          unit: UNIT.bytes_per_second,
          shortcut: SHORTCUT.bytes_per_second,
          defaultPrecision: 2,
          metric: 'NetworkTrafficVolumePerSec',
          label: 'Traffic Volume',
        },
        RedoGeneratedPerSec: {
          metric: 'RedoGeneratedPerSec',
          unit: UNIT.bytes_per_second,
          shortcut: SHORTCUT.bytes_per_second,
          defaultPrecision: 2,
          label: 'Redo',
        },
        DBBlockChangesPerSec: {
          unit: UNIT.quantity,
          metric: 'DBBlockChangesPerSec',
          shortcut: SHORTCUT.quantity,
          label: 'Block Changes',
        },
        GCAvgCURBlockreceivems: {
          label: 'Avg CUR Block receive ms',
          metric: 'GCAvgCURBlockreceivems',
          ...metricTypes.latency,
        },
        GCAvgCRBlockreceivems: {
          label: 'Avg CR Block receive ms',
          metric: 'GCAvgCRBlockreceivems',
          ...metricTypes.latency,
        },
        gccrblockcongested: {
          metric: 'gccrblockcongested',
          ...metricTypes.latency,
          label: 'Cr block congested',
        },
        LogicalReadsPerSec: {
          unit: UNIT.quantity,
          shortcut: SHORTCUT.quantity,
          metric: 'LogicalReadsPerSec',
          label: 'Logical Reads',
        },
        BufferCacheHitRatio: {
          metric: 'BufferCacheHitRatio',
          shortcut: SHORTCUT.percent,
          unit: UNIT.percent,
          label: 'Buffer Cache Hit',
        },
        gccrblockthreeway: {
          label: 'Cr block threeway',
          metric: 'gccrblockthreeway',
          ...metricTypes.latency,
        },
        UserCommitsPerSec: {
          shortcut: SHORTCUT.quantity,
          metric: 'UserCommitsPerSec',
          unit: UNIT.quantity,
          label: 'User Commits',
        },
        gcremaster: {
          label: 'Remaster',
          metric: 'gcremaster',
          ...metricTypes.latency,
        },
        gccrgrant2way: {
          metric: 'gccrgrant2way',
          ...metricTypes.latency,
          label: 'Cr grant 2way',
        },
        CurrentOpenCursorsCount: {
          metric: 'CurrentOpenCursorsCount',
          shortcut: SHORTCUT.quantity,
          unit: UNIT.quantity,
          label: 'Current Open Cursors',
        },
        PhysicalReadsPerSec: {
          label: 'Reads',
          metric: 'PhysicalReadsPerSec',
          shortcut: SHORTCUT.blocks_per_second,
          unit: UNIT.blocks_per_second,
        },
        free: {
          label: 'Free',
          shortcut: SHORTCUT.bytes,
          metric: 'free',
          unit: UNIT.bytes,
        },
        gccurrentretry: {
          ...metricTypes.latency,
          metric: 'gccurrentretry',
          label: 'Current retry',
        },
        gccurrentblock2way: {
          label: 'Current block 2way',
          ...metricTypes.latency,
          metric: 'gccurrentblock2way',
        },
        used: {
          label: 'Used',
          shortcut: SHORTCUT.bytes,
          metric: 'used',
          unit: UNIT.bytes,
        },
        PhysicalWritesPerSec: {
          unit: UNIT.blocks_per_second,
          metric: 'PhysicalWritesPerSec',
          shortcut: SHORTCUT.blocks_per_second,
          label: 'Writes',
        },
        gccurrentblocklost: {
          label: 'Current block lost',
          metric: 'gccurrentblocklost',
          ...metricTypes.latency,
        },
        gccrblock2way: {
          metric: 'gccrblock2way',
          ...metricTypes.latency,
          label: 'Cr block 2way',
        },
        DatabaseWaitTimeRatio: {
          unit: UNIT.percent,
          metric: 'DatabaseWaitTimeRatio',
          shortcut: SHORTCUT.percent,
          label: 'Wait Time',
        },
        DatabaseCPUTimeRatio: {
          metric: 'DatabaseCPUTimeRatio',
          shortcut: SHORTCUT.percent,
          unit: UNIT.percent,
          label: 'CPU Time',
        },
        gccurrentmultiblockrequest: {
          ...metricTypes.latency,
          metric: 'gccurrentmultiblockrequest',
          label: 'Current multi block request',
        },
        gccurrentsplit: {
          label: 'Current split',
          metric: 'gccurrentsplit',
          ...metricTypes.latency,
        },
        gccrblockbusy: {
          label: 'Cr block busy',
          ...metricTypes.latency,
          metric: 'gccrblockbusy',
        },
        gccurrentblockcongested: {
          label: 'Current block congested',
          ...metricTypes.latency,
          metric: 'gccurrentblockcongested',
        },
        GCCRBlockReceivedPerSecond: {
          metric: 'GCCRBlockReceivedPerSecond',
          ...metricTypes.latency,
          label: 'CR Block Received Per Second',
        },
        gccrdiskread: {
          metric: 'gccrdiskread',
          ...metricTypes.latency,
          label: 'Cr disk read',
        },
        gccrgrantcongested: {
          label: 'Cr grant congested',
          ...metricTypes.latency,
          metric: 'gccrgrantcongested',
        },
        gccurrentblockthreeway: {
          label: 'Current block threeway',
          metric: 'gccurrentblockthreeway',
          ...metricTypes.latency,
        },
        PhysicalWriteBytesPerSec: {
          unit: UNIT.quantity,
          metric: 'PhysicalWriteBytesPerSec',
          shortcut: SHORTCUT.quantity,
          label: 'Write Bytes',
        },
        GlobalCacheAverageCRGetTime: {
          metric: 'GlobalCacheAverageCRGetTime',
          ...metricTypes.latency,
          label: 'Global Cache Average CR Get Time',
        },
        gcbufferbusyrelease: {
          label: 'Buffer busy release',
          metric: 'gcbufferbusyrelease',
          ...metricTypes.latency,
        },
        gccurrentblockbusy: {
          label: 'Current block busy',
          metric: 'gccurrentblockbusy',
          ...metricTypes.latency,
        },
        UserTransactionPerSec: {
          label: 'User Transaction',
          metric: 'UserTransactionPerSec',
          shortcut: SHORTCUT.quantity,
          unit: UNIT.quantity,
        },
        gccrmultiblockrequest: {
          ...metricTypes.latency,
          metric: 'gccrmultiblockrequest',
          label: 'Cr multi block request',
        },
        gccrfailure: {
          label: 'Cr failure',
          metric: 'gccrfailure',
          ...metricTypes.latency,
        },
        GlobalCacheAverageCurrentGetTime: {
          label: 'Global Cache Average Current Get Time',
          metric: 'GlobalCacheAverageCurrentGetTime',
          ...metricTypes.latency,
        },
        gccurrentgrantcongested: {
          label: 'Current grant congested',
          ...metricTypes.latency,
          metric: 'gccurrentgrantcongested',
        },
        gccurrentgrantbusy: {
          label: 'Current grant busy',
          metric: 'gccurrentgrantbusy',
          ...metricTypes.latency,
        },
        GCCurrentBlockReceivedPerSecond: {
          label: 'Current Block Received Per Second',
          ...metricTypes.latency,
          metric: 'GCCurrentBlockReceivedPerSecond',
        },
        gccrblocklost: {
          metric: 'gccrblocklost',
          ...metricTypes.latency,
          label: 'Cr block lost',
        },
        log_capacity: {
          label: 'Log',
          ...metricTypes.capacity,
          metric: 'log_capacity',
        },
        GlobalCacheBlocksLost: {
          metric: 'GlobalCacheBlocksLost',
          ...metricTypes.latency,
          label: 'Global Cache Blocks Lost',
        },
        SoftParseRatio: {
          label: 'Soft Parse',
          metric: 'SoftParseRatio',
          shortcut: SHORTCUT.percent,
          unit: UNIT.percent,
        },
        PGACacheHit: {
          unit: UNIT.percent,
          shortcut: SHORTCUT.percent,
          metric: 'PGACacheHit',
          label: 'PGA Cache Hit',
        },
        control_files: {
          label: 'Control files',
          ...metricTypes.capacity,
          metric: 'control_files',
        },
        temp_files: {
          label: 'Temp files',
          ...metricTypes.capacity,
          metric: 'temp_files',
        },
        recoverysize: {
          label: 'Total',
          ...metricTypes.capacity,
          metric: 'recoverysize',
        },
        recoveryused: {
          label: 'Used',
          ...metricTypes.capacity,
          metric: 'recoveryused',
        },
      },
    },
  },
};
