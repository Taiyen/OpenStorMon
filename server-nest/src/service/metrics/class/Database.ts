import { SHORTCUT, UNIT } from "@xormon/common/constants/subsystemMetricsResponse.constants";
import { IDefaultSubsystem, ITechnology } from '../Classes';
import { MetricGranularity } from "@xormon/common/constants/metricGranularity.constants";
import { metricTypes } from "../Definitions";
import { UNIT_PREFIX } from "../../../common/constants/pageResponse.constants";
import { connect } from "http2";
import { Color } from "@const/color.constants";

export class Database {
  static label: string = "Database";
  static order: number = 5;
  static defaultGranularity = MetricGranularity.FIVE_MINUTES;
  static technology: ITechnology<IDefaultSubsystem> = {
    postgres: {
      label: 'PostgreSQL',
      order: 5,
      status: {
        explicit: 'db'
      },
      //shared buffers
      //work mem
      //max connections
      //temp buffers
      //maintenance work_mem
      //autovacuum work_mem
      //wal buffers
      //effective cache_size
      //random page_cost
      //min wal_size
      //max wal_size
      //wal sync_method
      subsystems: {
        dbfolders: {
          overview: {
            sections: {
              configuration: {
                'Configuration': { keys: ['shared_buffers', 'work_mem', 'max_connections', 'temp_buffers', 'maintenance_work_mem', 'autovacuum_work_mem', 'wal_buffers', 'effective_cache_size', 'random_page_cost', 'min_wal_size', 'max_wal_size', 'wal_sync_method'] },
                'Network': { keys: ['ip_address'] }
              },
            }, graphs: [
              {
                label: "Sessions",
                partialMetrics: [{
                  metric: 'active',
                  type: 'line',
                  stacked: false
                }, {
                  metric: 'idle',
                  type: 'line',
                  stacked: false
                }],
                childSubsystem: 'db'
              }, {
                label: "Transactions",
                partialMetrics: [{
                  metric: 'xactcommit',
                  type: 'area',
                  stacked: true
                },
                {
                  metric: 'xactrollback',
                  type: 'area',
                  stacked: true
                }],
                childSubsystem: 'db'
              }, {
                label: "Tuples returned",
                partialMetrics: [{
                  metric: 'tupreturned',
                  type: 'line',
                  stacked: false
                }],
                childSubsystem: 'db'
              }, {
                label: "Read blocks",
                partialMetrics: [{
                  metric: 'blksread',
                  type: 'line',
                  stacked: false
                }],
                childSubsystem: 'db'
              }, {
                label: "Ratio",
                partialMetrics: [{
                  metric: 'cachehitratio',
                  type: 'line',
                  stacked: false
                },
                {
                  metric: 'commitratio',
                  type: 'line',
                  stacked: false
                }],
                childSubsystem: 'db'
              }, {
                label: "Buffers",
                partialMetrics: [{
                  metric: 'buffersbackend',
                  type: 'line',
                  stacked: false
                }, {
                  metric: 'buffersclean',
                  type: 'line',
                  stacked: false
                }],
              }, {
                label: "Checkpoints",
                partialMetrics: [{
                  metric: 'bufferscheckpoint',
                  type: 'line',
                  stacked: false
                }],
              },
            ],
            performanceTable: {
              subsystem: 'db',
              metrics: ['active', 'deadlocks', 'blksread', 'xactcommit', 'xactrollback']
            }
          },
          label: "Cluster",
          metrics: {
            buffersclean: {
              label: 'Clean',
              shortcut: SHORTCUT.bytes,
              unit: UNIT.quantity,
              metric: 'buffersclean',
            },
            checkpointsreq: {
              metric: 'checkpointsreq',
              unit: UNIT.quantity,
              shortcut: SHORTCUT.bytes,
              label: 'Requested',
            },
            bufferscheckpoint: {
              unit: UNIT.quantity,
              shortcut: SHORTCUT.bytes,
              label: 'Checkpoint',
              metric: 'bufferscheckpoint',
            },
            buffersbackend: {
              metric: 'buffersbackend',
              label: 'Backend',
              shortcut: SHORTCUT.bytes,
              unit: UNIT.quantity,
            },
            checkpointstimed: {
              label: 'Scheduled',
              unit: UNIT.quantity,
              shortcut: SHORTCUT.bytes,
              metric: 'checkpointstimed',
            },
          },
          configuration: {
            ip_address: {
              label: "IP Address",
              detection: true,
            },
            shared_buffers: {
              label: 'Shared buffers',
              wrappedLabel: 'Shared\nbuffers',
            },
            work_mem: {
              label: 'Work memory',
              wrappedLabel: 'Work\nmemory',
            },
            max_connections: {
              label: 'Max connections',
              wrappedLabel: 'Max\nconnections',
            },
            temp_buffers: {
              label: 'Temp buffers',
            },
            maintenance_work_mem: {
              label: 'Maintenance work mem',
              wrappedLabel: 'Maintenance\nwork mem',
            },
            autovacuum_work_mem: {
              label: 'Autovacuum work mem',
              wrappedLabel: 'Autovacuum\nwork mem',
            },
            wal_buffers: {
              label: 'WAL buffers',
              wrappedLabel: 'WAL\nbuffers',
            },
            effective_cache_size: {
              label: 'Effective cache size',
              wrappedLabel: 'Effective\ncache size',
            },
            random_page_cost: {
              label: 'Random page cost',
              wrappedLabel: 'Random\npage cost',
            },
            min_wal_size: {
              label: 'Min WAL size',
              wrappedLabel: 'Min\nWAL size',
            },
            max_wal_size: {
              label: 'Max WAL size',
              wrappedLabel: 'Max\nWAL size',
            },
            wal_sync_method: {
              label: 'WAL sync method',
              wrappedLabel: 'WAL sync\nmethod',
            },
          }
        },
        db: {
          label: "Instance",
          healthStatus: true,
          aliases: true,
          customLinks: true,
          excluded: {
            all: [
              "page",
              "LWLockTranche",
              "ProcArrayLock",
              "hpage",
              "transactionid",
              "tuple",
              "bufferio",
              "replicationslotio",
              "AddinShmemInitLock",
              "tempfiles",
              "aextend",
              "OldSnapshotTimeMapLock",
              "object",
              "CommitTsLock",
              "ControlFileLock",
              "multixactmember",
              "hrelation",
              "ReplicationSlotAllocationLock",
              "speculativetoken",
              "WALBufMappingLock",
              "ShmemIndexLock",
              "walinsert",
              "LWLockNamed",
              "async",
              "subtrans",
              "commitratio",
              "atuple",
              "htuple",
              "buffermapping",
              "virtualxid",
              "cursors",
              "deadlocks",
              "XidGenLock",
              "TablespaceCreateLock",
              "currenttransactions",
              "hobject",
              "RelCacheInitLock",
              "ReplicationOriginLock",
              "AutovacuumScheduleLock",
              "advisory",
              "RelationMappingLock",
              "fastpathfunctioncall",
              "blkshit",
              "OldSerXidLock",
              "CheckpointerCommLock",
              "SerializableFinishedListLock",
              "multixactoffset",
              "userlock",
              "auserlock",
              "cachehitratio",
              "disabled",
              "frozenid",
              "WrapLimitsVacuumLock",
              "WALWriteLock",
              "buffercontent",
              "relation",
              "aobject",
              "xactrollback",
              "committimestamp",
              "AutovacuumLock",
              "hextend",
              "SyncScanLock",
              "xactcommit",
              "proc",
              "CheckpointLock",
              "idleintransactionaborted",
              "huserlock",
              "SerializablePredicateLockListLock",
              "replicationorigin",
              "tempbytes",
              "arelation",
              "clog",
              "AsyncCtlLock",
              "apage",
              "extend",
              "BackgroundWorkerLock",
              "predicatelockmanager",
              "BufferPin",
              "lockmanager",
              "MultiXactTruncationLock",
              "oldserxid",
              "Lock",

            ]
          },
          parent: 'dbfolders',
          top: {
            'DB': ["tupreturned", "blksread", "active", "size"]
          },
          metrics: {
            size: {
              label: 'Size',
              ...metricTypes.capacity,
              metric: 'size',
            },
            tupreturned: {
              metric: 'tupreturned',
              unit: UNIT.rows,
              shortcut: SHORTCUT.rows,
              label: 'Returned',
            },
            tupinserted: {
              metric: 'tupinserted',
              label: 'Inserted',
              shortcut: SHORTCUT.rows,
              unit: UNIT.rows,
            },
            tupdeleted: {
              metric: 'tupdeleted',
              label: 'Deleted',
              unit: UNIT.rows,
              shortcut: SHORTCUT.rows,
            },
            blksread: {
              shortcut: SHORTCUT.blocks,
              unit: UNIT.blocks,
              label: 'Read',
              metric: 'blksread',
            },
            active: {
              label: 'Active',
              ...metricTypes.session,
              metric: 'active',
            },
            idle: {
              metric: 'idle',
              ...metricTypes.session,
              label: 'Idle',
            },
            tupupdated: {
              label: 'Updated',
              shortcut: SHORTCUT.rows,
              unit: UNIT.rows,
              metric: 'tupupdated',
            },
            tupfetched: {
              unit: UNIT.rows,
              shortcut: SHORTCUT.rows,
              label: 'Fetched',
              metric: 'tupfetched',
            },
            idleintransaction: {
              ...metricTypes.session,
              label: 'Idle in transaction',
              metric: 'idleintransaction',
            },
            page: {
              label: 'Page',
              unit: UNIT.quantity,
              shortcut: SHORTCUT.quantity,
              metric: 'page',
            },
            LWLockTranche: {
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
              label: 'LWLockTranche',
              metric: 'LWLockTranche',
            },
            ProcArrayLock: {
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
              label: 'ProcArrayLock',
              metric: 'ProcArrayLock',
            },
            hpage: {
              label: 'Page',
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
              metric: 'hpage',
            },
            transactionid: {
              unit: UNIT.quantity,
              shortcut: SHORTCUT.quantity,
              label: 'Transactionid',
              metric: 'transactionid',
            },
            tuple: {
              label: 'Tuple',
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
              metric: 'tuple',
            },
            bufferio: {
              metric: 'bufferio',
              unit: UNIT.quantity,
              shortcut: SHORTCUT.quantity,
              label: 'Bufferio',
            },
            replicationslotio: {
              unit: UNIT.quantity,
              shortcut: SHORTCUT.quantity,
              label: 'Replication slotio',
              metric: 'replicationslotio',
            },
            AddinShmemInitLock: {
              metric: 'AddinShmemInitLock',
              label: 'AddinShmemInitLock',
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
              defaultPrecision: 0,
            },
            tempfiles: {
              label: 'Files',
              unit: UNIT.quantity,
              shortcut: SHORTCUT.quantity,
              metric: 'tempfiles',
            },
            aextend: {
              label: 'Extend',
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
              metric: 'aextend',
              defaultPrecision: 0,
            },
            OldSnapshotTimeMapLock: {
              metric: 'OldSnapshotTimeMapLock',
              label: 'OldSnapshotTimeMapLock',
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
            },
            object: {
              metric: 'object',
              label: 'Object',
              unit: UNIT.quantity,
              shortcut: SHORTCUT.quantity,
            },
            CommitTsLock: {
              metric: 'CommitTsLock',
              label: 'CommitTsLock',
              unit: UNIT.quantity,
              shortcut: SHORTCUT.quantity,
            },
            ControlFileLock: {
              metric: 'ControlFileLock',
              label: 'ControlFileLock',
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
            },
            multixactmember: {
              label: 'Multixact member',
              unit: UNIT.quantity,
              shortcut: SHORTCUT.quantity,
              metric: 'multixactmember',
            },
            hrelation: {
              metric: 'hrelation',
              label: 'Relation',
              unit: UNIT.quantity,
              shortcut: SHORTCUT.quantity,
            },
            ReplicationSlotAllocationLock: {
              label: 'ReplicationSlotAllocationLock',
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
              metric: 'ReplicationSlotAllocationLock',
            },
            speculativetoken: {
              metric: 'speculativetoken',
              unit: UNIT.quantity,
              shortcut: SHORTCUT.quantity,
              label: 'Speculative token',
            },
            WALBufMappingLock: {
              metric: 'WALBufMappingLock',
              label: 'WALBufMappingLock',
              unit: UNIT.quantity,
              shortcut: SHORTCUT.quantity,
            },
            ShmemIndexLock: {
              metric: 'ShmemIndexLock',
              label: 'ShmemIndexLock',
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
            },
            walinsert: {
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
              label: 'Walinsert',
              metric: 'walinsert',
            },
            LWLockNamed: {
              metric: 'LWLockNamed',
              unit: UNIT.quantity,
              shortcut: SHORTCUT.quantity,
              label: 'LWLockNamed',
            },
            async: {
              label: 'Async',
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
              metric: 'async',
            },
            subtrans: {
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
              label: 'Subtrans',
              metric: 'subtrans',
            },
            commitratio: {
              metric: 'commitratio',
              shortcut: SHORTCUT.percent,
              unit: UNIT.percent,
              label: 'Commit ratio',
            },
            atuple: {
              label: 'Tuple',
              shortcut: SHORTCUT.rows,
              unit: UNIT.rows,
              metric: 'atuple',
              defaultPrecision: 0,
            },
            htuple: {
              unit: UNIT.quantity,
              shortcut: SHORTCUT.quantity,
              label: 'Tuple',
              metric: 'htuple',
            },
            buffermapping: {
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
              label: 'Buffermapping',
              metric: 'buffermapping',
            },
            virtualxid: {
              metric: 'virtualxid',
              unit: UNIT.quantity,
              shortcut: SHORTCUT.quantity,
              label: 'Virtualxid',
            },
            cursors: {
              label: 'Cursors',
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
              metric: 'cursors',
            },
            deadlocks: {
              label: 'Deadlocks',
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
              metric: 'deadlocks',
            },
            XidGenLock: {
              label: 'XidGenLock',
              unit: UNIT.quantity,
              shortcut: SHORTCUT.quantity,
              metric: 'XidGenLock',
            },
            TablespaceCreateLock: {
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
              label: 'TablespaceCreateLock',
              metric: 'TablespaceCreateLock',
            },
            currenttransactions: {
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
              label: 'Currenttransactions',
              metric: 'currenttransactions',
            },
            hobject: {
              metric: 'hobject',
              label: 'Object',
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
            },
            RelCacheInitLock: {
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
              label: 'RelCacheInitLock',
              metric: 'RelCacheInitLock',
            },
            ReplicationOriginLock: {
              label: 'ReplicationOriginLock',
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
              metric: 'ReplicationOriginLock',
            },
            AutovacuumScheduleLock: {
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
              label: 'AutovacuumScheduleLock',
              metric: 'AutovacuumScheduleLock',
              defaultPrecision: 0,
            },
            advisory: {
              unit: UNIT.quantity,
              shortcut: SHORTCUT.quantity,
              label: 'Advisory',
              metric: 'advisory',
            },
            RelationMappingLock: {
              metric: 'RelationMappingLock',
              unit: UNIT.quantity,
              shortcut: SHORTCUT.quantity,
              label: 'RelationMappingLock',
            },
            fastpathfunctioncall: {
              metric: 'fastpathfunctioncall',
              ...metricTypes.session,
              label: 'Fastpath function call',
            },
            blkshit: {
              metric: 'blkshit',
              unit: UNIT.quantity,
              shortcut: SHORTCUT.quantity,
              label: 'Hit',
            },
            OldSerXidLock: {
              metric: 'OldSerXidLock',
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
              label: 'OldSerXidLock',
            },
            CheckpointerCommLock: {
              unit: UNIT.quantity,
              shortcut: SHORTCUT.quantity,
              label: 'CheckpointerCommLock',
              metric: 'CheckpointerCommLock',
            },
            SerializableFinishedListLock: {
              unit: UNIT.quantity,
              shortcut: SHORTCUT.quantity,
              label: 'SerializableFinishedListLock',
              metric: 'SerializableFinishedListLock',
            },
            multixactoffset: {
              label: 'Multixact offset',
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
              metric: 'multixactoffset',
            },
            userlock: {
              metric: 'userlock',
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
              label: 'Userlock',
            },
            auserlock: {
              unit: UNIT.quantity,
              shortcut: SHORTCUT.quantity,
              label: 'Userlock',
              metric: 'auserlock',
              defaultPrecision: 0,
            },
            cachehitratio: {
              metric: 'cachehitratio',
              label: 'Cache hit ratio',
              shortcut: SHORTCUT.percent,
              unit: UNIT.percent,
            },
            disabled: {
              label: 'Disabled',
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
              metric: 'disabled',
            },
            frozenid: {
              label: 'Frozenid',
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
              metric: 'frozenid',
            },
            WrapLimitsVacuumLock: {
              label: 'WrapLimitsVacuumLock',
              unit: UNIT.quantity,
              shortcut: SHORTCUT.quantity,
              metric: 'WrapLimitsVacuumLock',
            },
            WALWriteLock: {
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
              label: 'WALWriteLock',
              metric: 'WALWriteLock',
            },
            buffercontent: {
              unit: UNIT.quantity,
              shortcut: SHORTCUT.quantity,
              label: 'Buffer content',
              metric: 'buffercontent',
            },
            relation: {
              metric: 'relation',
              label: 'Relation',
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
            },
            aobject: {
              metric: 'aobject',
              label: 'Object',
              unit: UNIT.quantity,
              shortcut: SHORTCUT.quantity,
              defaultPrecision: 0,
            },
            xactrollback: {
              metric: 'xactrollback',
              label: 'Rollbacks',
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
              defaultPrecision: 0,
            },
            committimestamp: {
              unit: UNIT.quantity,
              shortcut: SHORTCUT.quantity,
              label: 'Commit timestamp',
              metric: 'committimestamp',
            },
            AutovacuumLock: {
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
              label: 'AutovacuumLock',
              metric: 'AutovacuumLock',
            },
            hextend: {
              metric: 'hextend',
              label: 'Extend',
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
              defaultPrecision: 0,
            },
            SyncScanLock: {
              unit: UNIT.quantity,
              shortcut: SHORTCUT.quantity,
              label: 'SyncScanLock',
              metric: 'SyncScanLock',
            },
            xactcommit: {
              metric: 'xactcommit',
              unit: UNIT.quantity,
              shortcut: SHORTCUT.quantity,
              label: 'Commits',
              defaultPrecision: 0,
            },
            proc: {
              metric: 'proc',
              label: 'Proc',
              unit: UNIT.quantity,
              shortcut: SHORTCUT.quantity,
            },
            CheckpointLock: {
              metric: 'CheckpointLock',
              label: 'CheckpointLock',
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
            },
            idleintransactionaborted: {
              metric: 'idleintransactionaborted',
              ...metricTypes.session,
              label: 'Idle in transaction aborted',
            },
            huserlock: {
              label: 'Userlock',
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
              metric: 'huserlock',
              defaultPrecision: 0,
            },
            SerializablePredicateLockListLock: {
              metric: 'SerializablePredicateLockListLock',
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
              label: 'SerializablePredicateLockListLock',
            },
            replicationorigin: {
              metric: 'replicationorigin',
              label: 'Replication origin',
              unit: UNIT.quantity,
              shortcut: SHORTCUT.quantity,
            },
            tempbytes: {
              label: 'Bytes',
              unit: UNIT.bytes,
              shortcut: SHORTCUT.bytes,
              metric: 'tempbytes',
            },
            arelation: {
              label: 'Relation',
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
              metric: 'arelation',
              defaultPrecision: 0,
            },
            clog: {
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
              label: 'Clog',
              metric: 'clog',
              defaultPrecision: 0,
            },
            AsyncCtlLock: {
              label: 'AsyncCtlLock',
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
              metric: 'AsyncCtlLock',
              defaultPrecision: 0,
            },
            apage: {
              metric: 'apage',
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
              label: 'Page',
              defaultPrecision: 0,
            },
            extend: {
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
              label: 'Extend',
              metric: 'extend',
            },
            BackgroundWorkerLock: {
              label: 'BackgroundWorkerLock',
              unit: UNIT.quantity,
              shortcut: SHORTCUT.quantity,
              metric: 'BackgroundWorkerLock',
            },
            predicatelockmanager: {
              label: 'Predicate lock manager',
              unit: UNIT.quantity,
              shortcut: SHORTCUT.quantity,
              metric: 'predicatelockmanager',
            },
            BufferPin: {
              label: 'BufferPin',
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
              metric: 'BufferPin',
            },
            lockmanager: {
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
              label: 'Lock manager',
              metric: 'lockmanager',
            },
            MultiXactTruncationLock: {
              metric: 'MultiXactTruncationLock',
              label: 'MultiXactTruncationLock',
              unit: UNIT.quantity,
              shortcut: SHORTCUT.quantity,
            },
            oldserxid: {
              label: 'Oldserxid',
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
              metric: 'oldserxid',
            },
            Lock: {
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
              label: 'Lock',
              metric: 'Lock',
            },
          },
        },
      },
    },
    db2: {
      label: 'IBM Db2',
      order: 1,
      status: {
        explicit: 'dbfolder'
      },
      subsystems: {
        dbfolder: {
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
    },
    oracledb: {
      label: 'Oracle Database',
      order: 4,
      status: {
        explicit: 'instance'
      },
      cmdbConf: {
        excludedSubsystems: ["instance"]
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
              ...metricTypes.capacity,
            },
            capacity_free: {
              metric: 'capacity_free',
              label: 'Free',
              ...metricTypes.capacity,
            },
            capacity_percent: {
              metric: 'capacity_percent',
              label: 'Used',
              ...metricTypes.percent,
            },
            capacity_total: {
              metric: 'capacity_total',
              label: 'Total',
              ...metricTypes.capacity,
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
              ...metricTypes.capacity,
            },
            capacity_free: {
              metric: 'capacity_free',
              label: 'Free',
              ...metricTypes.capacity,
            },
            capacity_percent: {
              metric: 'capacity_percent',
              label: 'Used',
              ...metricTypes.percent,
            },
            capacity_total: {
              metric: 'capacity_total',
              label: 'Total',
              ...metricTypes.capacity,
            }
          }
        },
        odbfolder: {
          pingable: true,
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
              }
            ]
          },
          excludedTools: {
            all: true
          },
          label: "DB folder",
          aliases: true,
          configuration: {
            ip_address: {
              label: "IP Address",
              detection: true,
            },
            archive_mode: {
              label: "Archive mode",
              detection: true,
            },
            flashback_activate: {
              label: "Flashback activate",
              detection: true,
            },
            open_mode: {
              label: "Open mode",
              detection: true,
            },
            logins: {
              label: "Logins",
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
              label: 'Unique name',
            },
            instance_name: {
              label: 'Instance name',
            },
            version: {
              label: 'Version',
            },
            hostname: {
              label: 'Host name',
            },
            startup: {
              label: 'Startup',
            },
            force_logging: {
              label: 'Force logging',
            },
            instance_role: {
              label: 'Instance role',
            },
            memory_total: {
              label: 'Memory Total',
            },
            cpus: {
              label: 'CPUs',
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
              label: 'Physical Reads',
            },
            'Physical Writes': {
              label: 'Physical Writes',
            },
            'Avg write wait ms': {
              label: 'Avg write wait',
              ...metricTypes.latency
            },
            'Avg read wait ms': {
              label: 'Avg read wait',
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
              label: 'Allocated size',
              number: true,
              ...metricTypes.capacity,
            },
            max_size: {
              label: 'Max size',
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
            ip_address: {
              label: "IP Address",
              detection: true,
            },
            archive_mode: {
              label: "Archive mode",
              detection: true,
            },
            flashback_activate: {
              label: "Flashback activate",
              detection: true,
            },
            open_mode: {
              label: "Open mode",
              detection: true,
            },
            logins: {
              label: "Logins",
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
              label: 'Unique name',
            },
            instance_name: {
              label: 'Instance name',
            },
            version: {
              label: 'Version',
            },
            hostname: {
              label: 'Host name',
            },
            startup: {
              label: 'Startup',
            },
            force_logging: {
              label: 'Force logging',
            },
            instance_role: {
              label: 'Instance role',
            },
            memory_total: {
              label: 'Memory Total',
            },
            cpus: {
              label: 'CPUs',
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
              label: 'Physical Reads',
            },
            'Physical Writes': {
              label: 'Physical Writes',
            },
            'Avg write wait ms': {
              label: 'Avg write wait',
              ...metricTypes.latency
            },
            'Avg read wait ms': {
              label: 'Avg read wait',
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
              label: 'Allocated size',
              type: 'number',
              ...metricTypes.capacity,
            },
            max_size: {
              label: 'Max size',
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
              "gccurrentgrant2way",
              "flashbacklogfilesync",
              "OpenCursorsPerSec",
              "CellPhysicalIOInterconnectBytes",
              "HardParseCountPerSec",
              "gcbufferbusyacquire",
              "ExecutionsPerSec",
              "GlobalCacheBlocksCorrupted",
              "PhysicalReadBytesPerSec",
              "MemorySortsRatio",
              "NetworkTrafficVolumePerSec",
              "RedoGeneratedPerSec",
              "DBBlockChangesPerSec",
              "GCAvgCURBlockreceivems",
              "GCAvgCRBlockreceivems",
              "gccrblockcongested",
              "LogicalReadsPerSec",
              "BufferCacheHitRatio",
              "gccrblockthreeway",
              "UserCommitsPerSec",
              "gcremaster",
              "gccrgrant2way",
              "CurrentOpenCursorsCount",
              "PhysicalReadsPerSec",
              "free",
              "gccurrentretry",
              "gccurrentblock2way",
              "used",
              "PhysicalWritesPerSec",
              "gccurrentblocklost",
              "gccrblock2way",
              "DatabaseWaitTimeRatio",
              "DatabaseCPUTimeRatio",
              "gccurrentmultiblockrequest",
              "gccurrentsplit",
              "gccrblockbusy",
              "gccurrentblockcongested",
              "GCCRBlockReceivedPerSecond",
              "gccrdiskread",
              "gccrgrantcongested",
              "gccurrentblockthreeway",
              "PhysicalWriteBytesPerSec",
              "GlobalCacheAverageCRGetTime",
              "gcbufferbusyrelease",
              "gccurrentblockbusy",
              "UserTransactionPerSec",
              "gccrmultiblockrequest",
              "gccrfailure",
              "GlobalCacheAverageCurrentGetTime",
              "gccurrentgrantcongested",
              "gccurrentgrantbusy",
              "GCCurrentBlockReceivedPerSecond",
              "gccrblocklost",
              "logcapacity",
              "GlobalCacheBlocksLost",
              "SoftParseRatio",
              "PGACacheHit"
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
    },
    sqlserver: {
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
          excluded: {
            all: [
              "CacheHitRatio",
              "latency_wr",
              "Transactionssec",
              "data_wr",
              "LogCacheHitRatio",
              "io_rd",
              "LocksRequestssec",
              "latency_total",
              "Transactions",
              "LocksWaitssec",
              "log_space",
              "Trackedtransactionssec",
              "unused",
              "LockTimeoutssec",
              "NumberofDeadlockssec",
              "io_wr",
              "Buffercachehitratio",
              "latency_rd",
              "WriteTransactionssec",
              "ActiveTransactions",
              "data_rd",
              "CachedCursorsCounts",
              "Activecursors",
              "CursorRequestssec"
            ]
          },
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
              shortcut: SHORTCUT.bytes,
              metric: 'used',
              label: 'Used',
              unit: UNIT.bytes,
            },
            available: {
              unit: UNIT.bytes,
              label: 'Available',
              metric: 'available',
              shortcut: SHORTCUT.bytes,
            },
            CacheHitRatio: {
              unit: UNIT.percent,
              label: 'Cache Hit Ratio',
              metric: 'CacheHitRatio',
              shortcut: SHORTCUT.percent,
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
              shortcut: SHORTCUT.bytes,
              metric: 'log_space',
              label: 'LOG space',
              unit: UNIT.bytes,
            },
            Trackedtransactionssec: {
              shortcut: SHORTCUT.quantity,
              metric: 'Trackedtransactionssec',
              unit: UNIT.quantity,
              label: 'Tracked transactions/sec',
            },
            unused: {
              label: 'Unused',
              unit: UNIT.bytes,
              metric: 'unused',
              shortcut: SHORTCUT.bytes,
            },
            io_wr: {
              metric: 'io_wr',
              shortcut: SHORTCUT.IOPS,
              label: 'IO Write',
              unit: UNIT.IOPS,
            },
            Buffercachehitratio: {
              metric: 'Buffercachehitratio',
              shortcut: SHORTCUT.percent,
              label: 'Buffer cache hit',
              unit: UNIT.percent,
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
          overview: {
            sections: {
              //configuration: {
              //  'Configuration': ['shared_buffers', 'work_mem', 'max_connections', 'temp_buffers', 'maintenance_work_mem', 'autovacuum_work_mem', 'wal_buffers', 'effective_cache_size', 'random_page_cost', 'min_wal_size', 'max_wal_size', 'wal_sync_method'],
              //  'Network': ['ip_address']
              //},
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
              unit: UNIT.millisecond,
              label: 'ASYNC_NETWORK_IO',
              metric: 'ASYNC_NETWORK_IO',
              shortcut: SHORTCUT.millisecond,
            },
            LCK_M_BU: {
              label: 'LCK_M_BU',
              unit: UNIT.millisecond,
              shortcut: SHORTCUT.millisecond,
              metric: 'LCK_M_BU',
            },
            PAGEIOLATCH_SH: {
              unit: UNIT.millisecond,
              label: 'PAGEIOLATCH_SH',
              metric: 'PAGEIOLATCH_SH',
              shortcut: SHORTCUT.millisecond,
            },
            Readaheadtimesec: {
              metric: 'Readaheadtimesec',
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
              label: 'Readahead time/s',
            },
            LCK_M_RIn_U: {
              metric: 'LCK_M_RIn_U',
              shortcut: SHORTCUT.millisecond,
              label: 'LCK_M_RIn_U',
              unit: UNIT.millisecond,
            },
            LCK_M_RIn_X: {
              label: 'LCK_M_RIn_X',
              unit: UNIT.millisecond,
              metric: 'LCK_M_RIn_X',
              shortcut: SHORTCUT.millisecond,
            },
            MSQL_XP: {
              metric: 'MSQL_XP',
              shortcut: SHORTCUT.millisecond,
              unit: UNIT.millisecond,
              label: 'MSQL_XP',
            },
            LCK_M_RS_U: {
              unit: UNIT.millisecond,
              label: 'LCK_M_RS_U',
              metric: 'LCK_M_RS_U',
              shortcut: SHORTCUT.millisecond,
            },
            PAGELATCH_UP: {
              shortcut: SHORTCUT.millisecond,
              metric: 'PAGELATCH_UP',
              label: 'PAGELATCH_UP',
              unit: UNIT.millisecond,
            },
            LCK_M_U: {
              unit: UNIT.millisecond,
              label: 'LCK_M_U',
              metric: 'LCK_M_U',
              shortcut: SHORTCUT.millisecond,
            },
            Extensionallocatedpages: {
              metric: 'Extensionallocatedpages',
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
              label: 'Extensional located pages',
            },
            LCK_M_RX_S: {
              label: 'LCK_M_RX_S',
              unit: UNIT.millisecond,
              shortcut: SHORTCUT.millisecond,
              metric: 'LCK_M_RX_S',
            },
            Readaheadpagessec: {
              unit: UNIT.quantity,
              label: 'Readahead pages/sec',
              shortcut: SHORTCUT.quantity,
              metric: 'Readaheadpagessec',
            },
            LCK_M_SCH_M: {
              label: 'LCK_M_SCH_M',
              unit: UNIT.millisecond,
              metric: 'LCK_M_SCH_M',
              shortcut: SHORTCUT.millisecond,
            },
            PAGEIOLATCH_UP: {
              unit: UNIT.millisecond,
              label: 'PAGEIOLATCH_UP',
              metric: 'PAGEIOLATCH_UP',
              shortcut: SHORTCUT.millisecond,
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
              unit: UNIT.millisecond,
              shortcut: SHORTCUT.millisecond,
              metric: 'PAGELATCH_KP',
            },
            IO_COMPLETION: {
              shortcut: SHORTCUT.millisecond,
              metric: 'IO_COMPLETION',
              label: 'IO_COMPLETION',
              unit: UNIT.millisecond,
            },
            TotalServerMemory: {
              shortcut: SHORTCUT.bytes,
              metric: 'TotalServerMemory',
              label: 'Total Server',
              unit: UNIT.bytes,
            },
            ReservedServerMemory: {
              metric: 'ReservedServerMemory',
              shortcut: SHORTCUT.bytes,
              unit: UNIT.bytes,
              label: 'Reserved Server',
            },
            PAGELATCH_SH: {
              shortcut: SHORTCUT.millisecond,
              metric: 'PAGELATCH_SH',
              unit: UNIT.millisecond,
              label: 'PAGELATCH_SH',
            },
            WRITE_COMPLETION: {
              label: 'WRITE_COMPLETION',
              unit: UNIT.millisecond,
              shortcut: SHORTCUT.millisecond,
              metric: 'WRITE_COMPLETION',
            },
            Pagelifeexpectancy: {
              label: 'Life expectancy',
              unit: UNIT.quantity,
              metric: 'Pagelifeexpectancy',
              shortcut: SHORTCUT.quantity,
            },
            PAGELATCH_NL: {
              unit: UNIT.millisecond,
              label: 'PAGELATCH_NL',
              shortcut: SHORTCUT.millisecond,
              metric: 'PAGELATCH_NL',
            },
            LCK_M_UIX: {
              label: 'LCK_M_UIX',
              unit: UNIT.millisecond,
              shortcut: SHORTCUT.millisecond,
              metric: 'LCK_M_UIX',
            },
            PAGEIOLATCH_EX: {
              label: 'PAGEIOLATCH_EX',
              unit: UNIT.millisecond,
              metric: 'PAGEIOLATCH_EX',
              shortcut: SHORTCUT.millisecond,
            },
            LATCH_SH: {
              label: 'LATCH_SH',
              unit: UNIT.millisecond,
              shortcut: SHORTCUT.millisecond,
              metric: 'LATCH_SH',
            },
            LCK_M_RS_S: {
              shortcut: SHORTCUT.millisecond,
              metric: 'LCK_M_RS_S',
              label: 'LCK_M_RS_S',
              unit: UNIT.millisecond,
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
              shortcut: SHORTCUT.millisecond,
              label: 'LCK_M_IS',
              unit: UNIT.millisecond,
            },
            Checkpointpagessec: {
              shortcut: SHORTCUT.quantity,
              metric: 'Checkpointpagessec',
              label: 'Checkpoint pages/sec',
              unit: UNIT.quantity,
            },
            LCK_M_IX: {
              unit: UNIT.millisecond,
              label: 'LCK_M_IX',
              metric: 'LCK_M_IX',
              shortcut: SHORTCUT.millisecond,
            },
            Logoutssec: {
              label: 'Logouts/s',
              metric: 'Logoutssec',
              ...metricTypes.session,
            },
            PAGEIOLATCH_DT: {
              metric: 'PAGEIOLATCH_DT',
              shortcut: SHORTCUT.millisecond,
              unit: UNIT.millisecond,
              label: 'PAGEIOLATCH_DT',
            },
            PAGELATCH_EX: {
              label: 'PAGELATCH_EX',
              unit: UNIT.millisecond,
              metric: 'PAGELATCH_EX',
              shortcut: SHORTCUT.millisecond,
            },
            CachedCursorsCounts: {
              unit: UNIT.quantity,
              label: 'Cached Cursors',
              shortcut: SHORTCUT.quantity,
              metric: 'CachedCursorsCounts',
            },
            LCK_M_RIn_S: {
              metric: 'LCK_M_RIn_S',
              shortcut: SHORTCUT.millisecond,
              label: 'LCK_M_RIn_S',
              unit: UNIT.millisecond,
            },
            LCK_M_RX_X: {
              unit: UNIT.millisecond,
              label: 'LCK_M_RX_X',
              shortcut: SHORTCUT.millisecond,
              metric: 'LCK_M_RX_X',
            },
            LATCH_KP: {
              label: 'LATCH_KP',
              unit: UNIT.millisecond,
              metric: 'LATCH_KP',
              shortcut: SHORTCUT.millisecond,
            },
            LATCH_EX: {
              metric: 'LATCH_EX',
              shortcut: SHORTCUT.millisecond,
              unit: UNIT.millisecond,
              label: 'LATCH_EX',
            },
            FreeMemory: {
              unit: UNIT.bytes,
              label: 'Free Memory',
              shortcut: SHORTCUT.bytes,
              metric: 'FreeMemory',
            },
            EXECSYNC: {
              shortcut: SHORTCUT.millisecond,
              metric: 'EXECSYNC',
              unit: UNIT.millisecond,
              label: 'EXECSYNC',
            },
            TargetServerMemory: {
              unit: UNIT.bytes,
              label: 'Target Server',
              metric: 'TargetServerMemory',
              shortcut: SHORTCUT.bytes,
            },
            LATCH_NL: {
              label: 'LATCH_NL',
              unit: UNIT.millisecond,
              shortcut: SHORTCUT.millisecond,
              metric: 'LATCH_NL',
            },
            SOS_SCHEDULER_YIELD: {
              shortcut: SHORTCUT.millisecond,
              metric: 'SOS_SCHEDULER_YIELD',
              unit: UNIT.millisecond,
              label: 'SOS_SCHEDULER_YIELD',
            },
            THREADPOOL: {
              metric: 'THREADPOOL',
              shortcut: SHORTCUT.millisecond,
              label: 'THREADPOOL',
              unit: UNIT.millisecond,
            },
            PAGEIOLATCH_NL: {
              metric: 'PAGEIOLATCH_NL',
              shortcut: SHORTCUT.millisecond,
              label: 'PAGEIOLATCH_NL',
              unit: UNIT.millisecond,
            },
            LATCH_UP: {
              metric: 'LATCH_UP',
              shortcut: SHORTCUT.millisecond,
              label: 'LATCH_UP',
              unit: UNIT.millisecond,
            },
            Activecursors: {
              metric: 'Activecursors',
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
              label: 'Active cursors',
            },
            LATCH_DT: {
              shortcut: SHORTCUT.millisecond,
              metric: 'LATCH_DT',
              label: 'LATCH_DT',
              unit: UNIT.millisecond,
            },
            LCK_M_SCH_S: {
              metric: 'LCK_M_SCH_S',
              shortcut: SHORTCUT.millisecond,
              unit: UNIT.millisecond,
              label: 'LCK_M_SCH_S',
            },
            WRITELOG: {
              unit: UNIT.millisecond,
              label: 'WRITELOG',
              shortcut: SHORTCUT.millisecond,
              metric: 'WRITELOG',
            },
            LCK_M_SIX: {
              label: 'LCK_M_SIX',
              unit: UNIT.millisecond,
              metric: 'LCK_M_SIX',
              shortcut: SHORTCUT.millisecond,
            },
            LCK_M_X: {
              metric: 'LCK_M_X',
              shortcut: SHORTCUT.millisecond,
              unit: UNIT.millisecond,
              label: 'LCK_M_X',
            },
            LCK_M_RX_U: {
              metric: 'LCK_M_RX_U',
              shortcut: SHORTCUT.millisecond,
              label: 'LCK_M_RX_U',
              unit: UNIT.millisecond,
            },
            LCK_M_SIU: {
              shortcut: SHORTCUT.millisecond,
              metric: 'LCK_M_SIU',
              unit: UNIT.millisecond,
              label: 'LCK_M_SIU',
            },
            Lazywritessec: {
              metric: 'Lazywritessec',
              shortcut: SHORTCUT.quantity,
              label: 'Lazy writes/s',
              unit: UNIT.quantity,
            },
            LCK_M_S: {
              label: 'LCK_M_S',
              unit: UNIT.millisecond,
              shortcut: SHORTCUT.millisecond,
              metric: 'LCK_M_S',
            },
            CXPACKET: {
              shortcut: SHORTCUT.millisecond,
              metric: 'CXPACKET',
              label: 'CXPACKET',
              unit: UNIT.millisecond,
            },
            PAGEIOLATCH_KP: {
              shortcut: SHORTCUT.millisecond,
              metric: 'PAGEIOLATCH_KP',
              label: 'PAGEIOLATCH_KP',
              unit: UNIT.millisecond,
            },
            LCK_M_RIn_NL: {
              shortcut: SHORTCUT.millisecond,
              metric: 'LCK_M_RIn_NL',
              label: 'LCK_M_RIn_NL',
              unit: UNIT.millisecond,
            },
            LCK_M_IU: {
              shortcut: SHORTCUT.millisecond,
              metric: 'LCK_M_IU',
              label: 'LCK_M_IU',
              unit: UNIT.millisecond,
            },
            PAGELATCH_DT: {
              label: 'PAGELATCH_DT',
              unit: UNIT.millisecond,
              metric: 'PAGELATCH_DT',
              shortcut: SHORTCUT.millisecond,
            },
            RS_SM_QUERY_CMPL: {
              metric: 'RS_SM_QUERY_CMPL',
              shortcut: SHORTCUT.millisecond,
              label: 'RS_SM_QUERY_CMPL',
              unit: UNIT.millisecond,
            },
          },
        },
      },
    },
    timescaledb: {
      label: 'TimescaleDB',
      order: 6,
      subsystems: {
        db: {
          metrics: {
            buffersclean: {
              label: 'Clean',
              shortcut: SHORTCUT.bytes,
              unit: UNIT.quantity,
              metric: 'buffersclean',
            },
            checkpointsreq: {
              metric: 'checkpointsreq',
              unit: UNIT.quantity,
              shortcut: SHORTCUT.bytes,
              label: 'Requested',
            },
            bufferscheckpoint: {
              unit: UNIT.quantity,
              shortcut: SHORTCUT.bytes,
              label: 'Checkpoint',
              metric: 'bufferscheckpoint',
            },
            buffersbackend: {
              metric: 'buffersbackend',
              label: 'Backend',
              shortcut: SHORTCUT.bytes,
              unit: UNIT.quantity,
            },
            checkpointstimed: {
              label: 'Scheduled',
              unit: UNIT.quantity,
              shortcut: SHORTCUT.bytes,
              metric: 'checkpointstimed',
            },
            //perdb
            size: {
              label: 'Size',
              ...metricTypes.capacity,
              metric: 'size',
            },
            numbackends: {
              label: 'All connections',
              ...metricTypes.session,
              metric: 'numbackends',
            },
            active: {
              label: 'Active',
              ...metricTypes.session,
              metric: 'active',
            },
            idle: {
              metric: 'idle',
              ...metricTypes.session,
              label: 'Idle',
            },
            idleintransaction: {
              ...metricTypes.session,
              label: 'Idle in transaction',
              metric: 'idleintransaction',
            },

            hpage: {
              label: 'Page',
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
              metric: 'hpage',
              defaultPrecision: 0,
            },
            transactionid: {
              unit: UNIT.quantity,
              shortcut: SHORTCUT.quantity,
              label: 'Transactionid',
              metric: 'transactionid',
            },
            tuple: {
              label: 'Tuple',
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
              metric: 'tuple',
            },
            bufferio: {
              metric: 'bufferio',
              unit: UNIT.quantity,
              shortcut: SHORTCUT.quantity,
              label: 'Bufferio',
            },
            replicationslotio: {
              unit: UNIT.quantity,
              shortcut: SHORTCUT.quantity,
              label: 'Replication slotio',
              metric: 'replicationslotio',
            },
            tempfiles: {
              label: 'Files',
              unit: UNIT.quantity,
              shortcut: SHORTCUT.quantity,
              metric: 'tempfiles',
            },
            aextend: {
              label: 'Extend',
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
              metric: 'aextend',
            },
            object: {
              metric: 'object',
              label: 'Object',
              unit: UNIT.quantity,
              shortcut: SHORTCUT.quantity,
            },
            multixactmember: {
              label: 'Multixact member',
              unit: UNIT.quantity,
              shortcut: SHORTCUT.quantity,
              metric: 'multixactmember',
            },
            hrelation: {
              metric: 'hrelation',
              label: 'Relation',
              unit: UNIT.quantity,
              shortcut: SHORTCUT.quantity,
              defaultPrecision: 0,
            },
            speculativetoken: {
              metric: 'speculativetoken',
              unit: UNIT.quantity,
              shortcut: SHORTCUT.quantity,
              label: 'Speculative token',
            },
            walinsert: {
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
              label: 'Walinsert',
              metric: 'walinsert',
            },
            async: {
              label: 'Async',
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
              metric: 'async',
            },
            subtrans: {
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
              label: 'Subtrans',
              metric: 'subtrans',
            },
            commitratio: {
              metric: 'commitratio',
              shortcut: SHORTCUT.percent,
              unit: UNIT.percent,
              label: 'Commit ratio',
            },
            atuple: {
              label: 'Tuple',
              shortcut: SHORTCUT.rows,
              unit: UNIT.rows,
              metric: 'atuple',
            },
            htuple: {
              unit: UNIT.quantity,
              shortcut: SHORTCUT.quantity,
              label: 'Tuple',
              metric: 'htuple',
              defaultPrecision: 0,
            },
            buffermapping: {
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
              label: 'Buffermapping',
              metric: 'buffermapping',
            },
            virtualxid: {
              metric: 'virtualxid',
              unit: UNIT.quantity,
              shortcut: SHORTCUT.quantity,
              label: 'Virtualxid',
            },
            cursors: {
              label: 'Cursors',
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
              metric: 'cursors',
            },
            deadlocks: {
              label: 'Deadlocks',
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
              metric: 'deadlocks',
            },
            deadlocks_max: {
              label: 'Deadlocks',
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
              metric: 'deadlocks_max',
            },
            currenttransactions: {
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
              label: 'Currenttransactions',
              metric: 'currenttransactions',
            },
            hobject: {
              metric: 'hobject',
              label: 'Object',
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
              defaultPrecision: 0,
            },
            advisory: {
              unit: UNIT.quantity,
              shortcut: SHORTCUT.quantity,
              label: 'Advisory',
              metric: 'advisory',
            },
            RelationMappingLock: {
              metric: 'RelationMappingLock',
              unit: UNIT.quantity,
              shortcut: SHORTCUT.quantity,
              label: 'RelationMappingLock',
            },
            fastpathfunctioncall: {
              metric: 'fastpathfunctioncall',
              ...metricTypes.session,
              label: 'Fastpath function call',
            },
            blkshit: {
              metric: 'blkshit',
              unit: UNIT.quantity,
              shortcut: SHORTCUT.quantity,
              label: 'Hit',
            },
            multixactoffset: {
              label: 'Multixact offset',
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
              metric: 'multixactoffset',
            },
            userlock: {
              metric: 'userlock',
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
              label: 'Userlock',
            },
            auserlock: {
              unit: UNIT.quantity,
              shortcut: SHORTCUT.quantity,
              label: 'Userlock',
              metric: 'auserlock',
            },
            cachehitratio: {
              metric: 'cachehitratio',
              label: 'Cache hit ratio',
              shortcut: SHORTCUT.percent,
              unit: UNIT.percent,
            },
            disabled: {
              label: 'Disabled',
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
              metric: 'disabled',
            },
            frozenid: {
              label: 'Frozenid',
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
              metric: 'frozenid',
            },
            buffercontent: {
              unit: UNIT.quantity,
              shortcut: SHORTCUT.quantity,
              label: 'Buffer content',
              metric: 'buffercontent',
            },
            relation: {
              metric: 'relation',
              label: 'Relation',
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
            },
            aobject: {
              metric: 'aobject',
              label: 'Object',
              unit: UNIT.quantity,
              shortcut: SHORTCUT.quantity,
            },
            xactrollback: {
              metric: 'xactrollback',
              label: 'Rollbacks',
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
              defaultPrecision: 0,
            },
            committimestamp: {
              unit: UNIT.quantity,
              shortcut: SHORTCUT.quantity,
              label: 'Commit timestamp',
              metric: 'committimestamp',
            },
            hextend: {
              metric: 'hextend',
              label: 'Extend',
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
              defaultPrecision: 0,
            },
            xactcommit: {
              metric: 'xactcommit',
              unit: UNIT.quantity,
              shortcut: SHORTCUT.quantity,
              label: 'Commits',
              defaultPrecision: 0,
            },
            proc: {
              metric: 'proc',
              label: 'Proc',
              unit: UNIT.quantity,
              shortcut: SHORTCUT.quantity,
            },
            idleintransactionaborted: {
              metric: 'idleintransactionaborted',
              ...metricTypes.session,
              label: 'Idle in transaction aborted',
            },
            huserlock: {
              label: 'Userlock',
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
              metric: 'huserlock',
              defaultPrecision: 0,
            },
            replicationorigin: {
              metric: 'replicationorigin',
              label: 'Replication origin',
              unit: UNIT.quantity,
              shortcut: SHORTCUT.quantity,
            },
            tempbytes: {
              label: 'Bytes',
              unit: UNIT.bytes,
              shortcut: SHORTCUT.bytes,
              metric: 'tempbytes',
            },
            arelation: {
              label: 'Relation',
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
              metric: 'arelation',
              defaultPrecision: 0,
            },
            clog: {
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
              label: 'Clog',
              metric: 'clog',
            },
            apage: {
              metric: 'apage',
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
              label: 'Page',
              defaultPrecision: 0,
            },
            extend: {
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
              label: 'Extend',
              metric: 'extend',
            },
            predicatelockmanager: {
              label: 'Predicate lock manager',
              unit: UNIT.quantity,
              shortcut: SHORTCUT.quantity,
              metric: 'predicatelockmanager',
            },
            lockmanager: {
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
              label: 'Lock manager',
              metric: 'lockmanager',
            },
            oldserxid: {
              label: 'Oldserxid',
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
              metric: 'oldserxid',
            },
            Activity: {
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
              label: 'Activity',
              metric: 'Activity',
            },
            BufferPin: {
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
              label: 'BufferPin',
              metric: 'BufferPin',
            },
            Client: {
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
              label: 'Client',
              metric: 'Client',
            },
            Extension: {
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
              label: 'Extension',
              metric: 'Extension',
            },
            IO: {
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
              label: 'IO',
              metric: 'IO',
            },
            IPC: {
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
              label: 'IPC',
              metric: 'IPC',
            },
            Lock: {
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
              label: 'Lock',
              metric: 'Lock',
            },
            LWLock: {
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
              label: 'LWLock',
              metric: 'LWLock',
            },
            Timeout: {
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
              label: 'Timeout',
              metric: 'Timeout',
            },
          }
        },
        schema: {
          metrics: {
            size: {
              label: 'Size',
              shortcut: SHORTCUT.bytes,
              unit: UNIT.bytes,
              metric: 'size',
            },
          },
        },
        hw_type: {
          metrics: {
            size: {
              label: 'Size',
              metric: 'size',
              ...metricTypes.capacity_volume,
            },
          },
        },
        subsystem: {
          metrics: {
            size: {
              label: 'Size',
              metric: 'size',
              ...metricTypes.capacity_volume,
            },
          },
        },
        table: {
          metrics: {
            size: {
              label: 'Size',
              metric: 'size',
              ...metricTypes.capacity_volume,
            },
          },
        },
      },
    },
    mongodb: {
      label: 'MongoDB',
      order: 3,
      status: {
        explicit: 'cluster'
      },
      subsystems: {
        collection: {
          label: 'Collection',
          top: {
            "collection": ["scans", "index_capacity_used", "logical_capacity_data", "latency_read", "latency_write", "io_rate", "total_time", "index_capacity_total", "latency_read_time", "latency_write_time"],
          },
          metrics: {
            storage_capacity_total: {
              metric: "storage_capacity_total",
              label: "Total",
              longLabel: "Storage Total",
              ...metricTypes.capacity_volume,
            },
            storage_capacity_used: {
              metric: "storage_capacity_used",
              label: "Used",
              longLabel: "Storage Used",
              ...metricTypes.capacity_volume,
            },
            storage_capacity_free: {
              metric: "storage_capacity_free",
              label: "Free",
              longLabel: "Storage Free",
              ...metricTypes.capacity_volume,
            },
            index_capacity_used: {
              metric: "index_capacity_used",
              label: "Used",
              longLabel: "Index Used",
              ...metricTypes.capacity_volume,
            },
            logical_capacity_data: {
              metric: "logical_capacity_data",
              label: "Data",
              longLabel: "Logical Data",
              ...metricTypes.capacity_volume,
            },
            logical_capacity_total: {
              metric: "logical_capacity_total",
              label: "Total",
              longLabel: "Logical Total",
              ...metricTypes.capacity_volume,
            },
            logical_capacity_free: {
              metric: "logical_capacity_free",
              label: "Free",
              longLabel: "Logical Free",
              ...metricTypes.capacity_volume,
            },
            avg_obj_size: {
              metric: "avg_obj_size",
              label: "avg_obj_size",
              ...metricTypes.capacity_volume,
            },
            orphan_docs: {
              metric: "orphan_docs",
              label: "orphan_docs",
              ...metricTypes.capacity_volume,
            },
            scans: {
              metric: "scans",
              label: "Scans",
              unit: UNIT.quantity,
              shortcut: SHORTCUT.quantity,
            },
            latency_read_time: {
              metric: "latency_read_time",
              label: "Read",
              longLabel: "Latency Read Time spent",
              ...metricTypes.duration,
            },
            latency_write_time: {
              metric: "latency_write_time",
              label: "Write",
              longLabel: "Latency Write Time spent",
              ...metricTypes.duration,
            },
            total_time: {
              metric: "total_time",
              label: "Total",
              longLabel: "Total Time spent",
              ...metricTypes.duration,
            },
            readLock_time: {
              metric: "readLock_time",
              label: "ReadLock",
              longLabel: "ReadLock Time spent",
              ...metricTypes.duration,
            },
            writeLock_time: {
              metric: "writeLock_time",
              label: "WriteLock",
              longLabel: "WriteLock Time spent",
              ...metricTypes.duration,
            },
            queries_time: {
              metric: "queries_time",
              label: "Query",
              ...metricTypes.duration,
            },
            getmore_time: {
              metric: "getmore_time",
              label: "Getmore",
              ...metricTypes.duration,
            },
            insert_time: {
              metric: "insert_time",
              label: "Insert",
              ...metricTypes.duration,
            },
            update_time: {
              metric: "update_time",
              label: "Update",
              ...metricTypes.duration,
            },
            remove_time: {
              metric: "remove_time",
              label: "Remove",
              ...metricTypes.duration,
            },
            commands_time: {
              metric: "commands_time",
              label: "Command",
              ...metricTypes.duration,
            },
            logical_capacity_used: {
              metric: "logical_capacity_used",
              label: "Used",
              longLabel: "Logical Used",
              ...metricTypes.capacity,
            },
            index_capacity_total: {
              metric: "index_capacity_total",
              label: "Total",
              longLabel: "Index Total",
              ...metricTypes.capacity,
            },
            index_capacity_free: {
              metric: "index_capacity_free",
              label: "Free",
              longLabel: "Index Free",
              ...metricTypes.capacity,
            },
            capacity_used: {
              metric: "capacity_used",
              label: "Used",
              longLabel: "Capacity Used",
              ...metricTypes.capacity,
            },
            capacity_free: {
              metric: "capacity_free",
              label: "Free",
              longLabel: "Capacity Free",
              ...metricTypes.capacity,
            },
            capacity_total: {
              metric: "capacity_total",
              label: "Total",
              longLabel: "Capacity Total",
              ...metricTypes.capacity,
            },
            latency_read: {
              metric: "latency_read",
              label: "Read",
              longLabel: "Latency Read",
              ...metricTypes.latency,
            },
            latency_write: {
              metric: "latency_write",
              label: "Write",
              longLabel: "Latency Write",
              ...metricTypes.latency,
            },
            io_write: {
              metric: "io_write",
              label: "Write",
              longLabel: "IO Write",
              ...metricTypes.iops
            },
            io_read: {
              metric: "io_read",
              label: "Read",
              longLabel: "IO Read",
              ...metricTypes.iops
            },
            io_rate: {
              metric: "io_rate",
              label: "Total",
              longLabel: "IO Rate",
              ...metricTypes.iops
            },
            transaction_latency_total: {
              metric: "transaction_latency_total",
              label: "Total",
              ...metricTypes.latency,
            },
            transaction_total: {
              metric: "transaction_total",
              label: "Total",
              ...metricTypes.iops,
            },
          },
        },
        db: {
          label: 'Instance',
          customLinks: true,
          aliases: true,
          healthStatus: true,
          top: {
            "db": ["logical_capacity_used", "latency_read", "latency_write", "io_rate", "total_time", "index_capacity_total"],
          },
          metrics: {
            latency_read_time: {
              metric: "latency_read_time",
              label: "Read",
              longLabel: "Latency Read Time spent",
              ...metricTypes.duration,
            },
            latency_write_time: {
              metric: "latency_write_time",
              label: "Write",
              longLabel: "Latency Write Time spent",
              ...metricTypes.duration,
            },
            total_time: {
              metric: "total_time",
              label: "Total",
              longLabel: "Total Time spent",
              ...metricTypes.duration,
            },
            readLock_time: {
              metric: "readLock_time",
              label: "ReadLock",
              longLabel: "ReadLock Time spent",
              ...metricTypes.duration,
            },
            writeLock_time: {
              metric: "writeLock_time",
              label: "WriteLock",
              longLabel: "WriteLock Time spent",
              ...metricTypes.duration,
            },
            queries_time: {
              metric: "queries_time",
              label: "Queries",
              ...metricTypes.duration,
            },
            getmore_time: {
              metric: "getmore_time",
              label: "Getmore",
              ...metricTypes.duration,
            },
            insert_time: {
              metric: "insert_time",
              label: "Insert",
              ...metricTypes.duration,
            },
            update_time: {
              metric: "update_time",
              label: "Update",
              ...metricTypes.duration,
            },
            remove_time: {
              metric: "remove_time",
              label: "Remove",
              ...metricTypes.duration,
            },
            commands_time: {
              metric: "commands_time",
              label: "Command",
              ...metricTypes.duration,
            },
            logical_capacity_used: {
              metric: "logical_capacity_used",
              label: "Used",
              longLabel: "Logical Used",
              ...metricTypes.capacity,
            },
            logical_capacity_data: {
              metric: "logical_capacity_data",
              label: "Data",
              longLabel: "Logical Data",
              ...metricTypes.capacity,
            },
            index_capacity_total: {
              metric: "index_capacity_total",
              label: "Total",
              longLabel: "Index Total",
              ...metricTypes.capacity,
            },
            index_capacity_used: {
              metric: "index_capacity_used",
              label: "Used",
              longLabel: "Index Used",
              ...metricTypes.capacity,
            },
            index_capacity_free: {
              metric: "index_capacity_free",
              label: "Free",
              longLabel: "Index Free",
              ...metricTypes.capacity,
            },
            capacity_used: {
              metric: "capacity_used",
              label: "Used",
              longLabel: "Capacity Used",
              ...metricTypes.capacity,
            },
            capacity_free: {
              metric: "capacity_free",
              label: "Free",
              longLabel: "Capacity Free",
              ...metricTypes.capacity,
            },
            capacity_total: {
              metric: "capacity_total",
              label: "Total",
              longLabel: "Capacity Total",
              ...metricTypes.capacity,
            },
            latency_read: {
              metric: "latency_read",
              label: "Read",
              longLabel: "Latency Read",
              ...metricTypes.latency,
            },
            latency_write: {
              metric: "latency_write",
              label: "Write",
              longLabel: "Latency Write",
              ...metricTypes.latency,
            },
            io_write: {
              metric: "io_write",
              label: "Write",
              longLabel: "IO Write",
              ...metricTypes.iops
            },
            io_read: {
              metric: "io_read",
              label: "Read",
              longLabel: "IO Read",
              ...metricTypes.iops
            },
            io_rate: {
              metric: "io_rate",
              label: "Total",
              longLabel: "IO Rate",
              ...metricTypes.iops
            },
            transaction_latency_total: {
              metric: "transaction_latency_total",
              label: "Total",
              ...metricTypes.latency,
            },
            transaction_total: {
              metric: "transaction_total",
              label: "Total",
              ...metricTypes.iops,
            },
          },
        },
        cluster: {
          label: 'Cluster',
          top: {
            "Cluster": ["connections_current", "connections_active", "mem_resident", "latency_read", "latency_write", "io_rate"],
          },
          configuration: {
            ip_address: {
              label: "IP Address",
            },
            host: {
              label: "Host",
            },
            version: {
              label: "Version",
            },
            atlas_version: {
              label: "Atlas Version",
            },
            memory: {
              label: "Memory",
              ...metricTypes.memory,
            },
            cores: {
              label: "Cores",
            },
            cpu_arch: {
              label: "CPU Arch",
            },
            uptime: {
              label: "Up since",
            },
            cpuFrequencyMHz: {
              label: "CPU Frequency",
              unit: UNIT.megabytes_per_second,
              shortcut: UNIT.bytes,
              defaultPrefix: UNIT_PREFIX.mebi,
            },
          },
          overview: {
            sections: {
              configuration: {
                'Configuration': { keys: ['host', 'version', 'atlas_version', 'memory', 'cores', 'cpu_arch', 'uptime'] },
                'Network': { keys: ['ip_address'] }
              },
            }, graphs: [
              {
                label: "Sessions",
                partialMetrics: [{
                  metric: 'connections_current',
                  type: 'line',
                  stacked: false,
                  color: Color.metric.primary
                }, {
                  metric: 'connections_active',
                  type: 'line',
                  stacked: false,
                  color: Color.metric.secondary
                }]
              }, {
                label: "IO",
                partialMetrics: [{
                  metric: 'io_read',
                  type: 'line',
                  stacked: false,
                  color: Color.metric.iops.read
                }, {
                  metric: 'io_write',
                  type: 'line',
                  stacked: false,
                  color: Color.metric.iops.write
                }],
              }, {
                label: "Latency",
                partialMetrics: [{
                  metric: 'latency_read',
                  type: 'line',
                  stacked: false,
                  color: Color.metric.data.latency.read
                }, {
                  metric: 'latency_write',
                  type: 'line',
                  stacked: false,
                  color: Color.metric.data.latency.write
                }],
              }, {
                label: "Network",
                partialMetrics: [{
                  metric: 'network_in',
                  type: 'line',
                  stacked: false,
                  color: Color.metric.network.throughput.read
                },
                {
                  metric: 'network_out',
                  type: 'line',
                  stacked: false,
                  color: Color.metric.network.throughput.write
                }],
              }, {
                label: "Time Spent Lock",
                partialMetrics: [{
                  metric: 'total_time',
                  type: 'line',
                  stacked: false
                }],
                childSubsystem: 'db'
              }, {
                label: "Time Spent Lock",
                partialMetrics: [{
                  metric: 'total_time',
                  type: 'line',
                  stacked: false
                }],
                childSubsystem: 'collection'
              },
            ],
            performanceTable: {
              subsystem: 'db',
              metrics: ['io_rate', 'latency_read', 'latency_write', 'transactions_total']
            }
          },
          metrics: {
            connections_active: {
              metric: "connections_active",
              label: "Active",
              longLabel: "Active Connections",
              ...metricTypes.session,
            },
            connections_total: {
              metric: "connections_total",
              label: "Connections",
              ...metricTypes.session,
            },
            connections_current: {
              metric: "connections_current",
              label: "Current",
              longLabel: "Current Connections",
              ...metricTypes.session,
            },
            connections_per_second: {
              metric: "connections_per_second",
              label: "Connections/s",
              ...metricTypes.session,
            },
            cpu_cache_size_bytes: {
              metric: "cpu_cache_size_bytes",
              label: "Cache size",
              ...metricTypes.memory,
            },
            mem_resident: {
              metric: "mem_resident",
              label: "Resident",
              longLabel: "Resident Memory",
              ...metricTypes.memory,
            },
            mem_virtual: {
              metric: "mem_virtual",
              label: "Virtual",
              longLabel: "Virtual Memory",
              ...metricTypes.memory,
            },
            current_allocated_bytes: {
              metric: "current_allocated_bytes",
              label: "Allocated",
              longLabel: "Allocated Memory",
              ...metricTypes.memory,
            },
            heap_size: {
              metric: "heap_size",
              label: "Heap",
              longLabel: "Heap Memory",
              ...metricTypes.memory,
            },
            peak_memory_usage: {
              metric: "peak_memory_usage",
              label: "Peak",
              longLabel: "Peak Memory",
              ...metricTypes.memory,
            },
            cpu_free: {
              metric: "cpu_free",
              label: "Cache Free",
              ...metricTypes.memory,
            },
            max_cpu_cache_size_bytes: {
              metric: "max_cpu_cache_size_bytes",
              label: "Cache",
              ...metricTypes.memory,
            },
            central_cache_free: {
              metric: "central_cache_free",
              label: "Central Cache",
              ...metricTypes.memory,
            },
            network_in: {
              metric: "network_in",
              label: "In",
              longLabel: "Network In",
              ...metricTypes.throughput,
            },
            network_out: {
              metric: "network_out",
              label: "Out",
              longLabel: "Network Out",
              ...metricTypes.throughput,
            },
            phys_network_in: {
              metric: "phys_network_in",
              label: "In",
              longLabel: "Physical Network In",
              ...metricTypes.throughput,
            },
            phys_network_out: {
              metric: "phys_network_out",
              label: "Out",
              longLabel: "Physical Network Out",
              ...metricTypes.throughput,
            },
            egress_network_in: {
              metric: "egress_network_in",
              label: "In",
              longLabel: "Egress Network In",
              ...metricTypes.throughput,
            },
            egress_network_out: {
              metric: "egress_network_out",
              label: "Out",
              longLabel: "Egress Network Out",
              ...metricTypes.throughput,
            },
            egress_phys_network_in: {
              metric: "egress_phys_network_in",
              label: "In",
              longLabel: "Egress Physical Network In",
              ...metricTypes.throughput,
            },
            egress_phys_network_out: {
              metric: "egress_phys_network_out",
              label: "Out",
              longLabel: "Egress Physical Network Out",
              ...metricTypes.throughput,
            },
            network_requests: {
              metric: "network_requests",
              label: "Request",
              unit: UNIT.quantity,
              shortcut: SHORTCUT.quantity,
            },
            asserts_regular: {
              metric: "asserts_regular",
              label: "Regular",
              unit: UNIT.quantity,
              shortcut: SHORTCUT.quantity,
            },
            asserts_warning: {
              metric: "asserts_warning",
              label: "Warning",
              unit: UNIT.quantity,
              shortcut: SHORTCUT.quantity,
            },
            asserts_msg: {
              metric: "asserts_msg",
              label: "Msg",
              unit: UNIT.quantity,
              shortcut: SHORTCUT.quantity,
            },
            asserts_user: {
              metric: "asserts_user",
              label: "User",
              unit: UNIT.quantity,
              shortcut: SHORTCUT.quantity,
            },
            asserts_rollovers: {
              metric: "asserts_rollovers",
              label: "Rollover",
              unit: UNIT.quantity,
              shortcut: SHORTCUT.quantity,
            },
            opcounters_insert: {
              metric: "opcounters_insert",
              label: "Insert",
              ...metricTypes.ops
            },
            opcounters_query: {
              metric: "opcounters_query",
              label: "Query",
              ...metricTypes.ops
            },
            opcounters_update: {
              metric: "opcounters_update",
              label: "Update",
              ...metricTypes.ops
            },
            opcounters_delete: {
              metric: "opcounters_delete",
              label: "Delete",
              ...metricTypes.ops
            },
            opcounters_getmore: {
              metric: "opcounters_getmore",
              label: "Get more",
              ...metricTypes.ops
            },
            opcounters_command: {
              metric: "opcounters_command",
              label: "Command",
              ...metricTypes.ops
            },
            latency_read: {
              metric: "latency_read",
              label: "Read",
              longLabel: "Latency Read",
              ...metricTypes.latency
            },
            latency_write: {
              metric: "latency_write",
              label: "Write",
              longLabel: "Latency Write",
              ...metricTypes.latency
            },
            io_read: {
              metric: "io_read",
              label: "Read",
              longLabel: "IO Read",
              ...metricTypes.iops
            },
            io_write: {
              metric: "io_write",
              label: "Write",
              longLabel: "IO Write",
              ...metricTypes.iops
            },
            io_rate: {
              metric: "io_rate",
              label: "Total",
              longLabel: "IO Rate",
              ...metricTypes.iops
            },
            command_latency: {
              metric: "command_latency",
              label: "Total",
              longLabel: "Command Latency",
              ...metricTypes.latency
            },
            command_rate: {
              metric: "command_rate",
              label: "Commands/s",
              ...metricTypes.ops
            },
            operator_match_text: {
              metric: "operator_match_text",
              label: "Match Text",
              unit: UNIT.quantity,
              shortcut: SHORTCUT.quantity,
            },
            operator_match_regex: {
              metric: "operator_match_regex",
              label: "Match Regex",
              unit: UNIT.quantity,
              shortcut: SHORTCUT.quantity,
            },
            stage_search: {
              metric: "stage_search",
              label: "Search",
              unit: UNIT.quantity,
              shortcut: SHORTCUT.quantity,
            },
            stage_search_beta: {
              metric: "stage_search_beta",
              label: "Search Beta",
              unit: UNIT.quantity,
              shortcut: SHORTCUT.quantity,
            },
            stage_search_meta: {
              metric: "stage_search_meta",
              label: "Search Meta",
              unit: UNIT.quantity,
              shortcut: SHORTCUT.quantity,
            },
            stage_search_vector: {
              metric: "stage_search_vector",
              label: "Search Vector",
              unit: UNIT.quantity,
              shortcut: SHORTCUT.quantity,
            },
          },
        },
      }
    },
  };
}
