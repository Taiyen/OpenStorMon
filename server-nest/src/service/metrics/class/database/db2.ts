import { SHORTCUT, UNIT } from "@const/subsystemMetricsResponse.constants";
import { IDefaultSubsystem, ITechnologyHwType } from '../../Classes';
import { metricTypes } from "../../Definitions";

export const db2: ITechnologyHwType<IDefaultSubsystem> = {
  label: 'IBM Db2',
  order: 1,
  status: {
    explicit: 'dbfolder'
  },
  subsystems: {
    dbfolder: {
      template: {
        inheritFromSummary: true
      },
      overview: {
        sections: {
          configuration: {
            'Configuration': { keys: ["service_level", "server platform", "status", "member", "product_name", "timezone", "start_time"] },
            'Network': { keys: ['ip_address'] }
          },
        }, graphs: [
          {
            label: "Sessions",
            partialMetrics: [{
              metric: 'CONNECTIONSTOP',
              type: 'line',
              stacked: false
            }, {
              metric: 'TOTALCONS',
              type: 'line',
              stacked: false
            }, {
              metric: 'APPLSCURCONS',
              type: 'line',
              stacked: false
            }],
            childSubsystem: 'member'
          },
          {
            label: "Agents",
            partialMetrics: [{
              metric: 'AGENTSTOP',
              type: 'line',
              stacked: false
            }, {
              metric: 'NUMASSOCAGENTS',
              type: 'line',
              stacked: false
            }, {
              metric: 'NUMPOOLEDAGENTS',
              type: 'line',
              stacked: false
            }],
            childSubsystem: 'member'
          },
          {
            label: "IO",
            partialMetrics: [{
              metric: 'DIRECTREADS',
              type: 'line',
              stacked: false
            }, {
              metric: 'LOGICALREADS',
              type: 'line',
              stacked: false
            }, {
              metric: 'PHYSICALREADS',
              type: 'line',
              stacked: false
            }],
            childSubsystem: 'member'
          },
          {
            label: "Latency",
            partialMetrics: [{
              metric: 'DIRECTWRITES',
              type: 'line',
              stacked: false
            }, {
              metric: 'WRITES',
              type: 'line',
              stacked: false
            }],
            childSubsystem: 'member'
          },
          {
            label: "Network",
            partialMetrics: [{
              metric: 'TCPIPSENDVOLUME',
              type: 'line',
              stacked: false
            }, {
              metric: 'TCPIPRECVVOLUME',
              type: 'line',
              stacked: false
            },],
            childSubsystem: 'member'
          },
        ]
      },
      label: "DB Folder",
      configuration: {
        member: {
          label: "Member",
        },
        timezone: {
          label: "Timezone",
        },
        product_name: {
          label: "Product name",
        },
        server_platform: {
          label: "Server platform",
        },
        service_level: {
          label: "Service level",
        },
        start_time: {
          label: "Start time",
        },
        status: {
          label: "Status",
          detection: true,
        },
        ip_address: {
          label: "IP Address",
          detection: true,
        },
      },
    },
    bufferpool: {
      label: "Buffer pool",
      excluded: {
        all: [
          "POOLDATAWRITES",
          "POOLTEMPDATAPREADS",
          "POOLDATALREADS",
          "POOLTEMPINDEXPREADS",
          "POOLXDAPREADS",
          "POOLINDEXPREADS",
          "POOLTEMPXDALREADS",
          "POOLTEMPXDAPREADS",
          "POOLXDAWRITES",
          "POOLINDEXWRITES",
          "POOLINDEXLREADS",
          "POOLDATAPREADS",
          "POOLTEMPINDEXLREADS",
          "POOLXDALREADS",
          "POOLTEMPDATALREADS",
          "DIRECTREADTIME",
          "DIRECTWRITETIME",
          "RATIOCACHE",
          "RATIOBUFFER",
          "RATIOCPUT"
        ]
      },
      metrics: {
        LOGICALREADS: {
          metric: 'LOGICALREADS',
          label: 'Logical',
          unit: UNIT.quantity,
          shortcut: SHORTCUT.quantity,
        },
        PHYSICALREADS: {
          metric: 'PHYSICALREADS',
          label: 'Physical',
          unit: UNIT.quantity,
          shortcut: SHORTCUT.quantity,
        },
        DIRECTREADS: {
          metric: 'DIRECTREADS',
          label: 'Direct',
          unit: UNIT.quantity,
          shortcut: SHORTCUT.quantity,
        },
        WRITES: {
          metric: 'WRITES',
          label: 'Writes',
          unit: UNIT.quantity,
          shortcut: SHORTCUT.quantity,
        },
        DIRECTWRITES: {
          metric: 'DIRECTWRITES',
          label: 'Direct writes',
          unit: UNIT.quantity,
          shortcut: SHORTCUT.quantity,
        },
        RATINLOG: {
          metric: 'RATINLOG',
          label: 'Hit ratio',
          unit: UNIT.percent,
          shortcut: SHORTCUT.percent,
        },
        POOLWRITES: {
          metric: 'POOLWRITES',
          label: 'Pool writes',
          unit: UNIT.quantity,
          shortcut: SHORTCUT.quantity,
        },
        POOLREADS: {
          metric: 'POOLREADS',
          label: 'Pool reads',
          unit: UNIT.quantity,
          shortcut: SHORTCUT.quantity,
        },
        POOLREADTIME: {
          metric: 'POOLREADTIME',
          label: 'Pool read time',
          ...metricTypes.latency,
        },
        POOLWRITETIME: {
          metric: 'POOLWRITETIME',
          label: 'Pool write time',
          ...metricTypes.latency,
        },
        POOLDATAWRITES: {
          metric: 'POOLDATAWRITES',
          label: 'Pool Data writes',
          ...metricTypes.throughput,
        },
        POOLTEMPDATAPREADS: {
          metric: 'POOLTEMPDATAPREADS',
          label: 'Pool temp data reads',
          ...metricTypes.throughput,
        },
        POOLDATALREADS: {
          metric: 'POOLDATALREADS',
          label: 'Pool data l reads',
          ...metricTypes.throughput,
        },
        POOLTEMPINDEXPREADS: {
          metric: 'POOLTEMPINDEXPREADS',
          label: 'Pool temp index p reads',
          unit: UNIT.quantity,
          shortcut: SHORTCUT.quantity,
        },
        POOLXDAPREADS: {
          metric: 'POOLXDAPREADS',
          label: 'Pool xda p reads',
          unit: UNIT.quantity,
          shortcut: SHORTCUT.quantity,
        },
        POOLINDEXPREADS: {
          metric: 'POOLINDEXPREADS',
          label: 'Pool index p reads',
          unit: UNIT.quantity,
          shortcut: SHORTCUT.quantity,
        },
        POOLTEMPXDALREADS: {
          metric: 'POOLTEMPXDALREADS',
          label: 'Pool temp xda l reads',
          unit: UNIT.quantity,
          shortcut: SHORTCUT.quantity,
        },
        POOLTEMPXDAPREADS: {
          metric: 'POOLTEMPXDAPREADS',
          label: 'Pool temp xda p reads',
          unit: UNIT.quantity,
          shortcut: SHORTCUT.quantity,
        },
        POOLXDAWRITES: {
          metric: 'POOLXDAWRITES',
          label: 'Pool xda writes',
          unit: UNIT.quantity,
          shortcut: SHORTCUT.quantity,
        },
        POOLINDEXWRITES: {
          metric: 'POOLINDEXWRITES',
          label: 'Pool index writes',
          unit: UNIT.quantity,
          shortcut: SHORTCUT.quantity,
        },
        POOLINDEXLREADS: {
          metric: 'POOLINDEXLREADS',
          label: 'Pool index l reads',
          unit: UNIT.quantity,
          shortcut: SHORTCUT.quantity,
        },
        POOLDATAPREADS: {
          metric: 'POOLDATAPREADS',
          label: 'Pool data p reads',
          ...metricTypes.throughput,
        },
        POOLTEMPINDEXLREADS: {
          metric: 'POOLTEMPINDEXLREADS',
          label: 'Pool temp index l reads',
          unit: UNIT.quantity,
          shortcut: SHORTCUT.quantity,
        },
        POOLXDALREADS: {
          metric: 'POOLXDALREADS',
          label: 'Pool XDALREADS',
          unit: UNIT.quantity,
          shortcut: SHORTCUT.quantity,
        },
        POOLTEMPDATALREADS: {
          metric: 'POOLTEMPDATALREADS',
          label: 'Pool temp data l reads',
          ...metricTypes.throughput,
        },
        DIRECTREADTIME: {
          metric: 'DIRECTREADTIME',
          label: 'Direct read time',
          ...metricTypes.latency,
        },
        DIRECTWRITETIME: {
          metric: 'DIRECTWRITETIME',
          label: 'Direct write time',
          unit: UNIT.quantity,
          shortcut: SHORTCUT.quantity,
        },
        RATIOCACHE: {
          metric: 'RATIOCACHE',
          label: 'Cache hit',
          unit: UNIT.percent,
          shortcut: SHORTCUT.percent,
        },
        RATIOBUFFER: {
          metric: 'RATIOBUFFER',
          label: 'Buffer hit',
          unit: UNIT.percent,
          shortcut: SHORTCUT.percent,
        },
        RATIOCPUT: {
          metric: 'RATIOCPUT',
          label: 'CPU time',
          unit: UNIT.percent,
          shortcut: SHORTCUT.percent,
        },
      },
    },
    member: {
      label: "Member",
      excluded: {
        all: [
          "AGENTSTOP",
          "NUMPOOLEDAGENTS",
          "NUMASSOCAGENTS",
          "NUMCOORDAGENTS",
          "NUMLOCKSHELD",
          "NUMLOCKSWAITING",
          "LOCKESCALS",
          "LOCKTIMEOUTS",
          "DEADLOCKS",
          "PHYSICALREADS",
          "DIRECTREADTIME",
          "DIRECTWRITETIME",
          "POOLREADTIME",
          "POOLWRITETIME",
          "ROWSMODIFIED",
          "INTROWSDELETED",
          "INTROWSINSERTED",
          "INTROWSUPDATED",
          "FEDROWSRETURNED",
          "FEDROWSREAD",
          "FEDROWSUPDATED",
          "FEDROWSDELETED",
          "FEDROWSINSERTED",
          "IPCSENDVOLUME",
          "IPCRECVVOLUME",
          "FCMSENDVOLUME",
          "FCMRECVVOLUME",
          "PKGCACHEINSERTS",
          "PKGCACHELOOKUPS",
          "TOTALAPPCOMMITS",
          "TOTALAPPROLLBACKS",
          "LOGDISKWAITTIME",
          "TCPIPSENDWAITTIME",
          "TCPIPRECVWAITTIME",
          "IPCSENDWAITTIME",
          "IPCRECVWAITTIME",
          "FCMSENDWAITTIME",
          "FCMRECVWAITTIME",
          "CFWAITTIME",
          "LOCKWAITTIME",
          "AGENTWAITTIME",
          "WLMQUEUETIMETOTAL",
          "RATIOCACHE",
          "RATIOBUFFER",
          "RATIOCPUT",
          "AGENTSREGISTERED",
          "IDLEAGENTS",
          "AGENTSSTOLEN",
        ]
      },
      top: {
        'DB': [
          "LOGICALREADS",
          "PHYSICALREADS",
          "DIRECTREADS",
          "WRITES",
          "DIRECTWRITES",
          "TOTALCONS",
        ]
      },
      metrics: {
        LOGICALREADS: {
          metric: 'LOGICALREADS',
          label: 'Logical',
          unit: UNIT.quantity,
          shortcut: SHORTCUT.quantity,
        },
        PHYSICALREADS: {
          metric: 'PHYSICALREADS',
          label: 'Physical',
          unit: UNIT.quantity,
          shortcut: SHORTCUT.quantity,
        },
        DIRECTREADS: {
          metric: 'DIRECTREADS',
          label: 'Direct',
          unit: UNIT.quantity,
          shortcut: SHORTCUT.quantity,
        },
        WRITES: {
          metric: 'WRITES',
          label: 'Writes',
          unit: UNIT.quantity,
          shortcut: SHORTCUT.quantity,
        },
        DIRECTWRITES: {
          metric: 'DIRECTWRITES',
          label: 'Direct writes',
          unit: UNIT.quantity,
          shortcut: SHORTCUT.quantity,
        },
        ROWSREAD: {
          metric: 'ROWSREAD',
          label: 'Read',
          unit: UNIT.rows,
          shortcut: SHORTCUT.rows,
        },
        ROWSRETURNED: {
          metric: 'ROWSRETURNED',
          label: 'Returned',
          unit: UNIT.rows,
          shortcut: SHORTCUT.rows,
        },
        ROWSDELETED: {
          metric: 'ROWSDELETED',
          label: 'Deleted',
          unit: UNIT.rows,
          shortcut: SHORTCUT.rows,
        },
        TCPIPSENDVOLUME: {
          metric: 'TCPIPSENDVOLUME',
          label: 'TCPIP out',
          ...metricTypes.throughput,
        },
        TCPIPRECVVOLUME: {
          metric: 'TCPIPRECVVOLUME',
          label: 'TCPIP in',
          ...metricTypes.throughput,
        },
        ROWSUPDATED: {
          metric: 'ROWSUPDATED',
          label: 'Updated',
          unit: UNIT.rows,
          shortcut: SHORTCUT.rows,
        },
        CONNECTIONSTOP: {
          metric: 'CONNECTIONSTOP',
          label: 'Max conns',
          ...metricTypes.session
        },
        TOTALCONS: {
          metric: 'TOTALCONS',
          label: 'Conns/s',
          ...metricTypes.session
        },
        TOTALSECCONS: {
          metric: 'TOTALSECCONS',
          label: 'Second conns/s',
          ...metricTypes.session
        },
        APPLSCURCONS: {
          metric: 'APPLSCURCONS',
          label: 'Current conns',
          ...metricTypes.session
        },
        ROWSINSERTED: {
          metric: 'ROWSINSERTED',
          label: 'Inserted',
          unit: UNIT.rows,
          shortcut: SHORTCUT.rows,
        },
        RATINLOG: {
          metric: 'RATINLOG',
          label: 'Hit ratio',
          unit: UNIT.percent,
          shortcut: SHORTCUT.percent,
        },
        AGENTSTOP: {
          metric: 'AGENTSTOP',
          label: 'Agents top',
          unit: UNIT.quantity,
          shortcut: SHORTCUT.quantity,
        },
        NUMPOOLEDAGENTS: {
          metric: 'NUMPOOLEDAGENTS',
          label: 'Pooled',
          unit: UNIT.quantity,
          shortcut: SHORTCUT.quantity,
        },
        NUMASSOCAGENTS: {
          metric: 'NUMASSOCAGENTS',
          label: 'Associated',
          unit: UNIT.quantity,
          shortcut: SHORTCUT.quantity,
        },
        NUMCOORDAGENTS: {
          metric: 'NUMCOORDAGENTS',
          label: 'Coordinated',
          unit: UNIT.quantity,
          shortcut: SHORTCUT.quantity,
        },
        NUMLOCKSHELD: {
          metric: 'NUMLOCKSHELD',
          label: 'Held',
          unit: UNIT.quantity,
          shortcut: SHORTCUT.quantity,
        },
        NUMLOCKSWAITING: {
          metric: 'NUMLOCKSWAITING',
          label: 'Waiting',
          unit: UNIT.quantity,
          shortcut: SHORTCUT.quantity,
        },
        LOCKESCALS: {
          metric: 'LOCKESCALS',
          label: 'Escals',
          unit: UNIT.quantity,
          shortcut: SHORTCUT.quantity,
        },
        LOCKTIMEOUTS: {
          metric: 'LOCKTIMEOUTS',
          label: 'Timeouts',
          unit: UNIT.quantity,
          shortcut: SHORTCUT.quantity,
        },
        DEADLOCKS: {
          metric: 'DEADLOCKS',
          label: 'Deadlocks',
          unit: UNIT.quantity,
          shortcut: SHORTCUT.quantity,
        },
        DIRECTREADTIME: {
          metric: 'DIRECTREADTIME',
          label: 'Direct read time',
          ...metricTypes.latency,
        },
        DIRECTWRITETIME: {
          metric: 'DIRECTWRITETIME',
          label: 'Direct write time',
          ...metricTypes.latency,
        },
        POOLREADTIME: {
          metric: 'POOLREADTIME',
          label: 'Pool read time',
          ...metricTypes.latency,
        },
        POOLWRITETIME: {
          metric: 'POOLWRITETIME',
          label: 'Pool write time',
          ...metricTypes.latency,
        },
        ROWSMODIFIED: {
          metric: 'ROWSMODIFIED',
          label: 'Modified',
          unit: UNIT.rows,
          shortcut: SHORTCUT.rows,
        },
        INTROWSDELETED: {
          metric: 'INTROWSDELETED',
          label: 'Deleted',
          unit: UNIT.rows,
          shortcut: SHORTCUT.rows,
        },
        INTROWSINSERTED: {
          metric: 'INTROWSINSERTED',
          label: 'Inserted',
          unit: UNIT.rows,
          shortcut: SHORTCUT.rows,
        },
        INTROWSUPDATED: {
          metric: 'INTROWSUPDATED',
          label: 'Updated',
          unit: UNIT.rows,
          shortcut: SHORTCUT.rows,
        },
        FEDROWSRETURNED: {
          metric: 'FEDROWSRETURNED',
          label: 'Returned',
          unit: UNIT.rows,
          shortcut: SHORTCUT.rows,
        },
        FEDROWSREAD: {
          metric: 'FEDROWSREAD',
          label: 'Read',
          unit: UNIT.rows,
          shortcut: SHORTCUT.rows,
        },
        FEDROWSUPDATED: {
          metric: 'FEDROWSUPDATED',
          label: 'Updated',
          unit: UNIT.rows,
          shortcut: SHORTCUT.rows,
        },
        FEDROWSDELETED: {
          metric: 'FEDROWSDELETED',
          label: 'Deleted',
          unit: UNIT.rows,
          shortcut: SHORTCUT.rows,
        },
        FEDROWSINSERTED: {
          metric: 'FEDROWSINSERTED',
          label: 'Inserted',
          unit: UNIT.rows,
          shortcut: SHORTCUT.rows,
        },
        IPCSENDVOLUME: {
          metric: 'IPCSENDVOLUME',
          label: 'IPC out',
          ...metricTypes.throughput,
        },
        IPCRECVVOLUME: {
          metric: 'IPCRECVVOLUME',
          label: 'FCM in',
          ...metricTypes.throughput,
        },
        FCMSENDVOLUME: {
          metric: 'FCMSENDVOLUME',
          label: 'FCM out',
          ...metricTypes.throughput,
        },
        FCMRECVVOLUME: {
          metric: 'FCMRECVVOLUME',
          label: 'FCM in',
          ...metricTypes.throughput,
        },
        PKGCACHEINSERTS: {
          metric: 'PKGCACHEINSERTS',
          label: 'Cache inserts',
          unit: UNIT.quantity,
          shortcut: SHORTCUT.quantity,
        },
        PKGCACHELOOKUPS: {
          metric: 'PKGCACHELOOKUPS',
          label: 'Cache lookups',
          unit: UNIT.quantity,
          shortcut: SHORTCUT.quantity,
        },
        TOTALAPPCOMMITS: {
          metric: 'TOTALAPPCOMMITS',
          label: 'Commits',
          unit: UNIT.quantity,
          shortcut: SHORTCUT.quantity,
        },
        TOTALAPPROLLBACKS: {
          metric: 'TOTALAPPROLLBACKS',
          label: 'Rollbacks ',
          unit: UNIT.quantity,
          shortcut: SHORTCUT.quantity,
        },
        LOGDISKWAITTIME: {
          metric: 'LOGDISKWAITTIME',
          label: 'Log disk',
          ...metricTypes.latency,
        },
        TCPIPSENDWAITTIME: {
          metric: 'TCPIPSENDWAITTIME',
          label: 'TCPIP out',
          ...metricTypes.latency,
        },
        TCPIPRECVWAITTIME: {
          metric: 'TCPIPRECVWAITTIME',
          label: 'TCPIP in',
          ...metricTypes.latency,
        },
        IPCSENDWAITTIME: {
          metric: 'IPCSENDWAITTIME',
          label: 'IPC out',
          ...metricTypes.latency,
        },
        IPCRECVWAITTIME: {
          metric: 'IPCRECVWAITTIME',
          label: 'IPC in',
          ...metricTypes.latency,
        },
        FCMSENDWAITTIME: {
          metric: 'FCMSENDWAITTIME',
          label: 'FCM out',
          ...metricTypes.latency,
        },
        FCMRECVWAITTIME: {
          metric: 'FCMRECVWAITTIME',
          label: 'FCM in',
          ...metricTypes.latency,
        },
        CFWAITTIME: {
          metric: 'CFWAITTIME',
          label: 'CF',
          ...metricTypes.latency,
        },
        LOCKWAITTIME: {
          metric: 'LOCKWAITTIME',
          label: 'Lock',
          ...metricTypes.latency,
        },
        AGENTWAITTIME: {
          metric: 'AGENTWAITTIME',
          label: 'Agent',
          ...metricTypes.latency,
        },
        WLMQUEUETIMETOTAL: {
          metric: 'WLMQUEUETIMETOTAL',
          label: 'Wlm queue total',
          ...metricTypes.latency,
        },
        RATIOCACHE: {
          metric: 'RATIOCACHE',
          label: 'Cache hit',
          unit: UNIT.percent,
          shortcut: SHORTCUT.percent,
        },
        RATIOBUFFER: {
          metric: 'RATIOBUFFER',
          label: 'Buffer hit',
          unit: UNIT.percent,
          shortcut: SHORTCUT.percent,
        },
        RATIOCPUT: {
          metric: 'RATIOCPUT',
          label: 'CPU time',
          unit: UNIT.percent,
          shortcut: SHORTCUT.percent,
        },
        AGENTSREGISTERED: {
          metric: 'AGENTSREGISTERED',
          label: 'Registered',
          unit: UNIT.quantity,
          shortcut: SHORTCUT.quantity,
        },
        IDLEAGENTS: {
          metric: 'IDLEAGENTS',
          label: 'Idle',
          unit: UNIT.quantity,
          shortcut: SHORTCUT.quantity,
        },
        AGENTSSTOLEN: {
          metric: 'AGENTSSTOLEN',
          label: 'Stolen',
          unit: UNIT.quantity,
          shortcut: SHORTCUT.quantity,
        },
      },
    },
  },
};
