import { SHORTCUT, UNIT } from "@const/subsystemMetricsResponse.constants";
import { IDefaultSubsystem, ITechnologyHwType } from '../../Classes';
import { metricTypes } from "../../Definitions";
import { UNIT_PREFIX } from "@const/pageResponse.constants";

export const postgres: ITechnologyHwType<IDefaultSubsystem> = {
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
      template: {
        inheritFromSummary: true
      },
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
        checkpointwritetime: {
          metric: 'checkpointwritetime',
          unit: UNIT.millisecond,
          shortcut: SHORTCUT.millisecond,
          label: 'Checkpoint write time',
        },
        checkpointsynctime: {
          metric: 'checkpointsynctime',
          unit: UNIT.millisecond,
          shortcut: SHORTCUT.millisecond,
          label: 'Checkpoint sync time',
        },
        frozenxidage: {
          metric: 'frozenxidage',
          unit: UNIT.quantity,
          shortcut: SHORTCUT.quantity,
          label: 'Frozen XID age',
          defaultPrecision: 0,
        },
        oldestpreparedage: {
          metric: 'oldestpreparedage',
          unit: UNIT.second,
          shortcut: SHORTCUT.second,
          label: 'Oldest prepared age',
          defaultPrecision: 0,
        },
        inactiveslots: {
          metric: 'inactiveslots',
          unit: UNIT.quantity,
          shortcut: SHORTCUT.quantity,
          label: 'Inactive replication slots',
          defaultPrecision: 0,
        },
        slotretainedbytes: {
          metric: 'slotretainedbytes',
          unit: UNIT.bytes,
          shortcut: SHORTCUT.bytes,
          label: 'Slot retained WAL',
          defaultPrefix: UNIT_PREFIX.mebi,
          defaultPrecision: 1,
        },
        archiverfailedcount: {
          metric: 'archiverfailedcount',
          unit: UNIT.quantity,
          shortcut: SHORTCUT.quantity,
          label: 'Archiver failures',
          defaultPrecision: 0,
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
        checksumfailures: {
          metric: 'checksumfailures',
          unit: UNIT.quantity,
          shortcut: SHORTCUT.quantity,
          label: 'Checksum failures',
          defaultPrecision: 0,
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
          ...metricTypes.throughput,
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
};
