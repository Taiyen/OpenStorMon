import { SHORTCUT, UNIT } from "@const/subsystemMetricsResponse.constants";
import { IDefaultSubsystem, ITechnologyHwType } from '../../Classes';
import { metricTypes } from "../../Definitions";

export const sqlserver: ITechnologyHwType<IDefaultSubsystem> = {
  //host platform
  //host release
  //host distribution
  //physical memory
  //virtual memory
  //max workers_count
  //softnuma configuration
  //socket count
  //cpu count
  //numa node_count
  //cores per_socket
  //hyperthread ratio
  //max degree of parallelism
  //remote access
  //remote data archive
  label: 'Microsoft SQL Server',
  order: 2,
  status: {
    explicit: 'db'
  },
  subsystems: {
    db: {
      label: "Instance",
      healthStatus: true,
      aliases: true,
      customLinks: true,
      parent: 'sqlsfolder',
      top: {
        'IO': ["io_total"],
        'Data': ["data_total"]
      },
      metrics: {
        io_total: {
          unit: UNIT.IOPS,
          label: 'IO',
          shortcut: SHORTCUT.IOPS,
          metric: 'io_total',
        },
        data_total: {
          metric: 'data_total',
          ...metricTypes.throughput,
          label: 'Data',
        },
        latency_total: {
          metric: 'latency_total',
          label: 'Latency',
          ...metricTypes.latency,
        },
        used: {
          metric: 'used',
          label: 'Used',
          ...metricTypes.capacity_volume
        },
        available: {
          label: 'Available',
          metric: 'available',
          ...metricTypes.capacity_volume
        },
        CacheHitRatio: {
          label: 'Cache Hit Ratio',
          metric: 'CacheHitRatio',
          ...metricTypes.percent
        },
        latency_wr: {
          label: 'Latency Write',
          ...metricTypes.latency,
          metric: 'latency_wr',
        },
        Transactionssec: {
          shortcut: SHORTCUT.quantity,
          metric: 'Transactionssec',
          unit: UNIT.quantity,
          label: 'Transactions/sec',
        },
        data_wr: {
          metric: 'data_wr',
          label: 'Data Write',
          ...metricTypes.throughput,
        },
        LogCacheHitRatio: {
          shortcut: SHORTCUT.percent,
          metric: 'LogCacheHitRatio',
          label: 'Log Cache Hit Ratio',
          unit: UNIT.percent,
        },
        io_rd: {
          label: 'IO Read',
          unit: UNIT.IOPS,
          shortcut: SHORTCUT.IOPS,
          metric: 'io_rd',
        },
        Transactions: {
          shortcut: SHORTCUT.quantity,
          metric: 'Transactions',
          label: 'Transactions',
          unit: UNIT.quantity,
        },
        log_space: {
          metric: 'log_space',
          label: 'LOG space',
          ...metricTypes.capacity_volume
        },
        Trackedtransactionssec: {
          shortcut: SHORTCUT.quantity,
          metric: 'Trackedtransactionssec',
          unit: UNIT.quantity,
          label: 'Tracked transactions/sec',
        },
        unused: {
          label: 'Unused',
          metric: 'unused',
          ...metricTypes.capacity_volume
        },
        io_wr: {
          metric: 'io_wr',
          shortcut: SHORTCUT.IOPS,
          label: 'IO Write',
          unit: UNIT.IOPS,
        },
        Buffercachehitratio: {
          metric: 'Buffercachehitratio',
          label: 'Buffer cache hit',
          ...metricTypes.percent
        },
        latency_rd: {
          metric: 'latency_rd',
          ...metricTypes.latency,
          label: 'Latency Read',
        },
        WriteTransactionssec: {
          unit: UNIT.quantity,
          label: 'Write Transactions/sec',
          metric: 'WriteTransactionssec',
          shortcut: SHORTCUT.quantity,
        },
        ActiveTransactions: {
          metric: 'ActiveTransactions',
          shortcut: SHORTCUT.quantity,
          label: 'Active Transactions',
          unit: UNIT.quantity,
        },
        data_rd: {
          metric: 'data_rd',
          ...metricTypes.throughput,
          label: 'Data Read',
        },
        CachedCursorsCounts: {
          unit: UNIT.quantity,
          label: 'CachedCursorsCounts',
          shortcut: SHORTCUT.quantity,
          metric: 'CachedCursorsCounts',
        },
        Activecursors: {
          metric: 'Activecursors',
          shortcut: SHORTCUT.quantity,
          unit: UNIT.quantity,
          label: 'Active cursors',
        },
        CursorRequestssec: {
          metric: 'CursorRequestssec',
          shortcut: SHORTCUT.quantity,
          unit: UNIT.quantity,
          label: 'Cursor Requests/sec',
        },
      },
    },
    sqlsfolder: {
      label: "Cluster",
      template: {
        inheritFromSummary: true
      },
      overview: {
        // Summary.gen() drops the whole tab, graphs included, when no section is filled
        sections: {
          configuration: {
            'Configuration': { keys: ['remote_access', 'remote_data_archive'] },
            'Network': { keys: ['ip_address', 'hostname'] },
          },
          healthStatus: true,
        }, graphs: [
          {
            label: "IO",
            partialMetrics: [{
              metric: 'io_total',
              type: 'line',
              stacked: false
            }],
            childSubsystem: 'db'
          }, {
            label: "Data",
            partialMetrics: [{
              metric: 'data_total',
              type: 'area',
              stacked: true
            }],
            childSubsystem: 'db'
          }, {
            label: "Used",
            partialMetrics: [{
              metric: 'used',
              type: 'line',
              stacked: false
            }],
            childSubsystem: 'db'
          }, {
            label: "Transactions",
            partialMetrics: [{
              metric: 'Transactionssec',
              type: 'line',
              stacked: false
            }],
            childSubsystem: 'db'
          }, {
            label: "Ratio",
            partialMetrics: [{
              metric: 'CacheHitRatio',
              type: 'line',
              stacked: false
            }, {
              metric: 'Buffercachehitratio',
              type: 'line',
              stacked: false
            }, {
              metric: 'LogCacheHitRatio',
              type: 'line',
              stacked: false
            }],
            childSubsystem: 'db'
          }, {
            label: "Buffers",
            partialMetrics: [{
              metric: 'UserConnections',
              type: 'line',
              stacked: false
            }],
          }, {
            label: "Deadlocks",
            partialMetrics: [{
              metric: 'NumberofDeadlockssec',
              type: 'line',
              stacked: false
            }],
          },
        ],
        performanceTable: {
          subsystem: 'db',
          metrics: ['io_total', 'data_total', 'used', 'Transactionssec', 'CacheHitRatio', 'Buffercachehitratio', 'LogCacheHitRatio']
        }
      },
      configuration: {
        hostname: {
          label: "Host Name",
        },
        ip_address: {
          label: "IP Address",
          detection: true,
        },
        remote_access: {
          label: "Remote access",
          detection: true,
        },
        remote_data_archive: {
          label: "Remote data archive",
          detection: true,
        },
      },
      excluded: {
        all: [
          "ASYNC_NETWORK_IO",
          "LCK_M_BU",
          "PAGEIOLATCH_SH",
          "Readaheadtimesec",
          "LCK_M_RIn_U",
          "LCK_M_RIn_X",
          "MSQL_XP",
          "LCK_M_RS_U",
          "PAGELATCH_UP",
          "LCK_M_U",
          "Extensionallocatedpages",
          "LCK_M_RX_S",
          "Readaheadpagessec",
          "LCK_M_SCH_M",
          "IOLATCH_UP",
          "Extensionfreepages",
          "ConnectionResetsec",
          "PAGELATCH_KP",
          "IO_COMPLETION",
          "TotalServerMemory",
          "ReservedServerMemory",
          "PAGELATCH_SH",
          "WRITE_COMPLETION",
          "Pagelifeexpectancy",
          "PAGELATCH_NL",
          "LCK_M_UIX",
          "PAGEIOLATCH_EX",
          "LATCH_SH",
          "LCK_M_RS_S",
          "Databasepages",
          "Targetpages",
          "LCK_M_IS",
          "Checkpointpagessec",
          "LCK_M_IX",
          "Logoutssec",
          "PAGEIOLATCH_DT",
          "PAGELATCH_EX",
          "CachedCursorsCounts",
          "LCK_M_RIn_S",
          "LCK_M_RX_X",
          "LATCH_KP",
          "LATCH_EX",
          "FreeMemory",
          "EXECSYNC",
          "TargetServerMemory",
          "LATCH_NL",
          "SOS_SCHEDULER_YIELD",
          "THREADPOOL",
          "PAGEIOLATCH_NL",
          "LATCH_UP",
          "Activecursors",
          "LATCH_DT",
          "LCK_M_SCH_S",
          "WRITELOG",
          "LCK_M_SIX",
          "LCK_M_X",
          "LCK_M_RX_U",
          "LCK_M_SIU",
          "Lazywritessec",
          "LCK_M_S",
          "CXPACKET",
          "PAGEIOLATCH_KP",
          "LCK_M_RIn_NL",
          "LCK_M_IU",
          "PAGELATCH_DT",
          "RS_SM_QUERY_CMPL",
        ]
      },
      top: {
        'Connections': ["UserConnections"]
      },
      metrics: {
        LocksWaitssec: {
          shortcut: SHORTCUT.quantity,
          metric: 'LocksWaitssec',
          label: 'LocksWaitssec',
          unit: UNIT.quantity,
        },
        LocksRequestssec: {
          label: 'Locks rqst/sec',
          unit: UNIT.quantity,
          metric: 'LocksRequestssec',
          shortcut: SHORTCUT.quantity,
        },
        LockTimeoutssec: {
          unit: UNIT.quantity,
          label: 'Lock Timeouts/sec',
          shortcut: SHORTCUT.quantity,
          metric: 'LockTimeoutssec',
        },
        NumberofDeadlockssec: {
          shortcut: SHORTCUT.quantity,
          metric: 'NumberofDeadlockssec',
          unit: UNIT.quantity,
          label: 'Number of Deadlocks/sec',
        },
        UserConnections: {
          label: 'User Connections',
          metric: 'UserConnections',
          ...metricTypes.session,
        },
        Loginssec: {
          unit: UNIT.quantity,
          label: 'Logins/s',
          shortcut: SHORTCUT.quantity,
          metric: 'Loginssec',
        },
        Pagereadssec: {
          unit: UNIT.quantity,
          label: 'Page reads/s',
          shortcut: SHORTCUT.quantity,
          metric: 'Pagereadssec',
        },
        Pagewritessec: {
          unit: UNIT.quantity,
          label: 'Page writes/s',
          metric: 'Pagewritessec',
          shortcut: SHORTCUT.quantity,
        },
        Backgroundwriterpagessec: {
          shortcut: SHORTCUT.quantity,
          metric: 'Backgroundwriterpagessec',
          label: 'Background writer pages/s',
          unit: UNIT.quantity,
        },
        ASYNC_NETWORK_IO: {
          label: 'ASYNC_NETWORK_IO',
          metric: 'ASYNC_NETWORK_IO',
          ...metricTypes.latency
        },
        LCK_M_BU: {
          label: 'LCK_M_BU',
          metric: 'LCK_M_BU',
          ...metricTypes.latency
        },
        PAGEIOLATCH_SH: {
          label: 'PAGEIOLATCH_SH',
          metric: 'PAGEIOLATCH_SH',
          ...metricTypes.latency
        },
        Readaheadtimesec: {
          metric: 'Readaheadtimesec',
          shortcut: SHORTCUT.quantity,
          unit: UNIT.quantity,
          label: 'Readahead time/s',
        },
        LCK_M_RIn_U: {
          metric: 'LCK_M_RIn_U',
          label: 'LCK_M_RIn_U',
          ...metricTypes.latency
        },
        LCK_M_RIn_X: {
          label: 'LCK_M_RIn_X',
          metric: 'LCK_M_RIn_X',
          ...metricTypes.latency
        },
        MSQL_XP: {
          metric: 'MSQL_XP',
          label: 'MSQL_XP',
          ...metricTypes.latency
        },
        LCK_M_RS_U: {
          label: 'LCK_M_RS_U',
          metric: 'LCK_M_RS_U',
          ...metricTypes.latency
        },
        PAGELATCH_UP: {
          metric: 'PAGELATCH_UP',
          label: 'PAGELATCH_UP',
          ...metricTypes.latency
        },
        LCK_M_U: {
          label: 'LCK_M_U',
          metric: 'LCK_M_U',
          ...metricTypes.latency
        },
        Extensionallocatedpages: {
          metric: 'Extensionallocatedpages',
          shortcut: SHORTCUT.quantity,
          unit: UNIT.quantity,
          label: 'Extensional located pages',
        },
        LCK_M_RX_S: {
          label: 'LCK_M_RX_S',
          metric: 'LCK_M_RX_S',
          ...metricTypes.latency
        },
        Readaheadpagessec: {
          unit: UNIT.quantity,
          label: 'Readahead pages/sec',
          shortcut: SHORTCUT.quantity,
          metric: 'Readaheadpagessec',
        },
        LCK_M_SCH_M: {
          label: 'LCK_M_SCH_M',
          metric: 'LCK_M_SCH_M',
          ...metricTypes.latency
        },
        PAGEIOLATCH_UP: {
          metric: 'PAGEIOLATCH_UP',
          label: 'PAGEIOLATCH_UP',
          ...metricTypes.latency
        },
        Extensionfreepages: {
          shortcut: SHORTCUT.quantity,
          metric: 'Extensionfreepages',
          unit: UNIT.quantity,
          label: 'Extension free pages',
        },
        ConnectionResetsec: {
          metric: 'ConnectionResetsec',
          label: 'Connection Reset/sec',
          ...metricTypes.session,
        },
        PAGELATCH_KP: {
          label: 'PAGELATCH_KP',
          metric: 'PAGELATCH_KP',
          ...metricTypes.latency
        },
        IO_COMPLETION: {
          metric: 'IO_COMPLETION',
          label: 'IO_COMPLETION',
          ...metricTypes.latency
        },
        TotalServerMemory: {
          metric: 'TotalServerMemory',
          label: 'Total Server',
          ...metricTypes.memory
        },
        ReservedServerMemory: {
          metric: 'ReservedServerMemory',
          label: 'Reserved Server',
          ...metricTypes.memory
        },
        PAGELATCH_SH: {
          metric: 'PAGELATCH_SH',
          label: 'PAGELATCH_SH',
          ...metricTypes.latency
        },
        WRITE_COMPLETION: {
          label: 'WRITE_COMPLETION',
          metric: 'WRITE_COMPLETION',
          ...metricTypes.latency
        },
        Pagelifeexpectancy: {
          label: 'Life expectancy',
          unit: UNIT.quantity,
          metric: 'Pagelifeexpectancy',
          shortcut: SHORTCUT.quantity,
        },
        PAGELATCH_NL: {
          metric: 'PAGELATCH_NL',
          label: 'PAGELATCH_NL',
          ...metricTypes.latency
        },
        LCK_M_UIX: {
          label: 'LCK_M_UIX',
          metric: 'LCK_M_UIX',
          ...metricTypes.latency
        },
        PAGEIOLATCH_EX: {
          label: 'PAGEIOLATCH_EX',
          metric: 'PAGEIOLATCH_EX',
          ...metricTypes.latency
        },
        LATCH_SH: {
          label: 'LATCH_SH',
          metric: 'LATCH_SH',
          ...metricTypes.latency
        },
        LCK_M_RS_S: {
          metric: 'LCK_M_RS_S',
          label: 'LCK_M_RS_S',
          ...metricTypes.latency
        },
        Databasepages: {
          metric: 'Databasepages',
          shortcut: SHORTCUT.quantity,
          unit: UNIT.quantity,
          label: 'Database pages',
        },
        Targetpages: {
          unit: UNIT.quantity,
          label: 'Target pages',
          shortcut: SHORTCUT.quantity,
          metric: 'Targetpages',
        },
        LCK_M_IS: {
          metric: 'LCK_M_IS',
          label: 'LCK_M_IS',
          ...metricTypes.latency
        },
        Checkpointpagessec: {
          shortcut: SHORTCUT.quantity,
          metric: 'Checkpointpagessec',
          label: 'Checkpoint pages/sec',
          unit: UNIT.quantity,
        },
        LCK_M_IX: {
          label: 'LCK_M_IX',
          metric: 'LCK_M_IX',
          ...metricTypes.latency
        },
        Logoutssec: {
          label: 'Logouts/s',
          metric: 'Logoutssec',
          ...metricTypes.session,
        },
        PAGEIOLATCH_DT: {
          metric: 'PAGEIOLATCH_DT',
          label: 'PAGEIOLATCH_DT',
          ...metricTypes.latency
        },
        PAGELATCH_EX: {
          label: 'PAGELATCH_EX',
          metric: 'PAGELATCH_EX',
          ...metricTypes.latency
        },
        CachedCursorsCounts: {
          unit: UNIT.quantity,
          label: 'Cached Cursors',
          shortcut: SHORTCUT.quantity,
          metric: 'CachedCursorsCounts',
        },
        LCK_M_RIn_S: {
          metric: 'LCK_M_RIn_S',
          label: 'LCK_M_RIn_S',
          ...metricTypes.latency
        },
        LCK_M_RX_X: {
          label: 'LCK_M_RX_X',
          metric: 'LCK_M_RX_X',
          ...metricTypes.latency
        },
        LATCH_KP: {
          label: 'LATCH_KP',
          metric: 'LATCH_KP',
          ...metricTypes.latency
        },
        LATCH_EX: {
          metric: 'LATCH_EX',
          label: 'LATCH_EX',
          ...metricTypes.latency
        },
        FreeMemory: {
          label: 'Free Memory',
          metric: 'FreeMemory',
          ...metricTypes.memory
        },
        EXECSYNC: {
          metric: 'EXECSYNC',
          label: 'EXECSYNC',
          ...metricTypes.latency
        },
        TargetServerMemory: {
          label: 'Target Server',
          metric: 'TargetServerMemory',
          ...metricTypes.memory
        },
        LATCH_NL: {
          label: 'LATCH_NL',
          metric: 'LATCH_NL',
          ...metricTypes.latency
        },
        SOS_SCHEDULER_YIELD: {
          metric: 'SOS_SCHEDULER_YIELD',
          label: 'SOS_SCHEDULER_YIELD',
          ...metricTypes.latency
        },
        THREADPOOL: {
          metric: 'THREADPOOL',
          label: 'THREADPOOL',
          ...metricTypes.latency
        },
        PAGEIOLATCH_NL: {
          metric: 'PAGEIOLATCH_NL',
          label: 'PAGEIOLATCH_NL',
          ...metricTypes.latency
        },
        LATCH_UP: {
          metric: 'LATCH_UP',
          label: 'LATCH_UP',
          ...metricTypes.latency
        },
        Activecursors: {
          metric: 'Activecursors',
          shortcut: SHORTCUT.quantity,
          unit: UNIT.quantity,
          label: 'Active cursors',
        },
        LATCH_DT: {
          metric: 'LATCH_DT',
          label: 'LATCH_DT',
          ...metricTypes.latency
        },
        LCK_M_SCH_S: {
          metric: 'LCK_M_SCH_S',
          label: 'LCK_M_SCH_S',
          ...metricTypes.latency
        },
        WRITELOG: {
          label: 'WRITELOG',
          metric: 'WRITELOG',
          ...metricTypes.latency
        },
        LCK_M_SIX: {
          label: 'LCK_M_SIX',
          metric: 'LCK_M_SIX',
          ...metricTypes.latency
        },
        LCK_M_X: {
          metric: 'LCK_M_X',
          label: 'LCK_M_X',
          ...metricTypes.latency
        },
        LCK_M_RX_U: {
          metric: 'LCK_M_RX_U',
          label: 'LCK_M_RX_U',
          ...metricTypes.latency
        },
        LCK_M_SIU: {
          label: 'LCK_M_SIU',
          metric: 'LCK_M_SIU',
          ...metricTypes.latency
        },
        Lazywritessec: {
          metric: 'Lazywritessec',
          shortcut: SHORTCUT.quantity,
          label: 'Lazy writes/s',
          unit: UNIT.quantity,
        },
        LCK_M_S: {
          label: 'LCK_M_S',
          metric: 'LCK_M_S',
          ...metricTypes.latency
        },
        CXPACKET: {
          metric: 'CXPACKET',
          label: 'CXPACKET',
          ...metricTypes.latency
        },
        PAGEIOLATCH_KP: {
          metric: 'PAGEIOLATCH_KP',
          label: 'PAGEIOLATCH_KP',
          ...metricTypes.latency
        },
        LCK_M_RIn_NL: {
          metric: 'LCK_M_RIn_NL',
          label: 'LCK_M_RIn_NL',
          ...metricTypes.latency
        },
        LCK_M_IU: {
          metric: 'LCK_M_IU',
          label: 'LCK_M_IU',
          ...metricTypes.latency
        },
        PAGELATCH_DT: {
          label: 'PAGELATCH_DT',
          metric: 'PAGELATCH_DT',
          ...metricTypes.latency
        },
        RS_SM_QUERY_CMPL: {
          metric: 'RS_SM_QUERY_CMPL',
          label: 'RS_SM_QUERY_CMPL',
          ...metricTypes.latency
        },
      },
    },
  },
};
