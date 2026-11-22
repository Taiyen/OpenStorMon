import { Injectable, OnApplicationShutdown, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron, CronExpression } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { getDataSource } from '@xormon/config/dataSource';
import { HwType } from '@entity/hwType.entity';
import { ItemRelation } from '@entity/itemRelation.entity';
import { ObjectItem } from '@entity/objectItem.entity';
import { Subsystem } from '@entity/subsystem.entity';
import { App } from '@xormon/service/configuration/App';
import { LoggerFactory } from '@xormon/service/log/WinstonLogger';
import { Repository } from 'typeorm';
import { v5 as uuidv5 } from 'uuid';
import * as winston from 'winston';
import { TaskMonitor } from './TaskMonitor';
import { getCurrentProcessId, getMasterProcessId } from './task-queue/masterProcess';


interface Tables {
  total: number;
  hw_types: {
    [key: string]: {
      total: number;
      subsystems: {
        [key: string]: {
          total: number;
          tables: {
            [key: string]: number;
          };
        };
      };
    };
  };
}

@Injectable()
export class MonitoringTask implements OnModuleInit, OnApplicationShutdown {
  private namespace = App.DEFAULT_NAMESPACE;
  private enabled = this.configService.get<boolean>('APP_MONITORING');
  private isMaster: boolean = null;
  private winstonLogger: winston.Logger;
  private fs = require('fs');
  private pgVersionNum: number = null;


  constructor(
    private configService: ConfigService,
    @InjectRepository(ObjectItem) private objectItemsRepository: Repository<ObjectItem>,
    @InjectRepository(ItemRelation) private itemRelationsRepository: Repository<ItemRelation>,
  ) {
    this.winstonLogger = LoggerFactory('monitoring');
  }

  onApplicationShutdown(signal?: string) {
    this.winstonLogger.close();
  }

  setIsMaster(isMaster: boolean) {
    this.isMaster = isMaster;
  }

  async onModuleInit(): Promise<void> {
    await TaskMonitor.checkInternalMonitoringTable();
  }

  //@Cron("33 */2 * * *")
  async monitoring() {

    if (!App.isProduction() && !(await App.isMaster())) {
      return;
    }

    //if (!this.enabled) {
    //  return;
    //}

    const entityManager = getDataSource();

    let tables: Tables = {
      total: 0,
      hw_types: {},
    };

    try {
      this.winstonLogger.log("info", "Job started");
      const exclude_list = ['metrics', 'metrics_5m', 'metrics_20m', 'metrics_1h', 'metrics_6h', 'metrics_1d'];
      const hypertables = await entityManager.query(
        "SELECT hypertable_name, hypertable_size(format('%I.%I', hypertable_schema, hypertable_name)::regclass) FROM timescaledb_information.hypertables;"
      );
      for (const hypertable of hypertables) {
        if (exclude_list.includes(hypertable['hypertable_name'])) {
          continue;
        }
        const splitted = hypertable['hypertable_name'].split('_', 2);
        tables['total'] += +hypertable['hypertable_size'];
        if( splitted.length < 2){
          continue;
        }
        if (tables['hw_types'][splitted[1]]) {
          if (!tables['hw_types'][splitted[1]]['subsystems'][hypertable['hypertable_name'].split(splitted[1] + '_')[1]]) {
            tables['hw_types'][splitted[1]]['subsystems'][hypertable['hypertable_name'].split(splitted[1] + '_')[1]] = {
              total: 0,
              tables: {},
            };
          }
          tables['hw_types'][splitted[1]]['subsystems'][hypertable['hypertable_name'].split(splitted[1] + '_')[1]]['total'] +=
            +hypertable['hypertable_size'];

          // skip table
          //tables['hw_types'][splitted[1]]['subsystems'][hypertable['hypertable_name'].split(splitted[1] + '_')[1]]['tables'][
          //  hypertable['hypertable_name']
          //] = +hypertable['hypertable_size'];

          tables['hw_types'][splitted[1]]['total'] += +hypertable['hypertable_size'];
        } else {
          tables['hw_types'][splitted[1]] = {
            total: +hypertable['hypertable_size'],
            subsystems: {},
          };
          tables['hw_types'][splitted[1]]['subsystems'][hypertable['hypertable_name'].split(splitted[1] + '_')[1]] = {
            total: +hypertable['hypertable_size'],
            tables: {},
          };

          // skip table
          //tables['hw_types'][splitted[1]]['subsystems'][hypertable['hypertable_name'].split(splitted[1] + '_')[1]]['tables'][
          //  hypertable['hypertable_name']
          //] = +hypertable['hypertable_size'];
          tables['hw_types'][splitted[1]]['total'] += +hypertable['hypertable_size'];
        }
      }

      const views = await entityManager.query(
        "SELECT view_name, hypertable_size(format('%I.%I', materialization_hypertable_schema , materialization_hypertable_name )::regclass) FROM timescaledb_information.continuous_aggregates;"
      );
      for (const view of views) {
        const splitted = view['view_name'].split('_');

        if (splitted[2]) {
          tables['total'] += +view['hypertable_size'];
          const subsystem = view['view_name'].split(splitted[1] + '_')[1].replace(/_1m|_5m|_20m|_1h|_6h|_1d/g, '');
          if (tables['hw_types'][splitted[1]]) {
            if (!tables['hw_types'][splitted[1]]['subsystems'][subsystem]) {
              tables['hw_types'][splitted[1]]['subsystems'][subsystem] = {
                total: 0,
                tables: {},
              };
            }
            // skip table
            //tables['hw_types'][splitted[1]]['subsystems'][subsystem]['tables'][view['view_name']] = +view['hypertable_size'];

            tables['hw_types'][splitted[1]]['subsystems'][subsystem]['total'] += +view['hypertable_size'];
            tables['hw_types'][splitted[1]]['total'] += +view['hypertable_size'];
          }
        }
      }

      const now = new Date().toISOString();

      const hwTypeEntities = await getDataSource().getRepository(HwType).find();
      const subsystemEntities = await getDataSource().getRepository(Subsystem).find();

      let objectItems = [];
      let itemRelations = [];
      let metrics = {};
      objectItems.push({
        item_id: uuidv5('schema-metrics', this.namespace),
        label: 'Metrics',
        object_id: 'timescaledb',
        hw_type: 'timescaledb',
        subsystem: 'schema',
      });
      metrics['schema'] = [
        {
          item_id: uuidv5('schema-metrics', this.namespace),
          time: now,
          size: tables['total'],
        },
      ];
      for (const hwType in tables['hw_types']) {
        const entity = hwTypeEntities.find(entity => entity.hw_type === hwType);
        objectItems.push({
          item_id: uuidv5('hw_type-' + hwType, this.namespace),
          label: entity ? entity.label : hwType,
          object_id: 'timescaledb',
          hw_type: 'timescaledb',
          subsystem: 'hw_type',
        });
        if (!metrics['hw_type']) {
          metrics['hw_type'] = [];
        }
        metrics['hw_type'].push({
          item_id: uuidv5('hw_type-' + hwType, this.namespace),
          time: now,
          size: tables['hw_types'][hwType]['total'],
        });

        for (const subsystem in tables['hw_types'][hwType]['subsystems']) {
          const subsysEntity = subsystemEntities.find(entity => entity.hw_type === hwType && entity.subsystem === subsystem);
          objectItems.push({
            item_id: uuidv5(hwType + '-subsystem-' + subsystem, this.namespace),
            label: subsysEntity ? subsysEntity.label : subsystem,
            object_id: 'timescaledb',
            hw_type: 'timescaledb',
            subsystem: 'subsystem',
          });
          itemRelations.push({
            parent: uuidv5('hw_type-' + hwType, this.namespace),
            child: uuidv5(hwType + '-subsystem-' + subsystem, this.namespace),
          });
          if (!metrics['subsystem']) {
            metrics['subsystem'] = [];
          }
          metrics['subsystem'].push({
            item_id: uuidv5(hwType + '-subsystem-' + subsystem, this.namespace),
            time: now,
            size: tables['hw_types'][hwType]['subsystems'][subsystem]['total'],
          });

          // skip tables
          // for (const table in tables['hw_types'][hwType]['subsystems'][subsystem]['tables']) {
          //   objectItems.push({
          //     item_id: uuidv5('table-' + table, this.namespace),
          //     label: table,
          //     object_id: 'database',
          //     hw_type: 'database',
          //     subsystem: 'table',
          //   });
          //   itemRelations.push({
          //     parent: uuidv5(hwType + '-subsystem-' + subsystem, this.namespace),
          //     child: uuidv5('table-' + table, this.namespace),
          //   });
          //   if (!metrics['table']) {
          //     metrics['table'] = [];
          //   }
          //   metrics['table'].push({
          //     item_id: uuidv5('table-' + table, this.namespace),
          //     time: now,
          //     size: tables['hw_types'][hwType]['subsystems'][subsystem]['tables'][table],
          //   });
          // }
        }
      }
      await this.objectItemsRepository.upsert(objectItems, ['item_id']);
      await this.itemRelationsRepository.upsert(itemRelations, ['parent', 'child']);

      for (const metric in metrics) {
        this.winstonLogger.log("info", "Saving " + metric);
        const repository = getDataSource().getRepository('metrics.metrics_timescaledb_' + metric);
        const saved = await repository.createQueryBuilder().insert().values(metrics[metric]).orIgnore().execute();
      }
      this.winstonLogger.log("info", "Job ended: success");
    } catch (e) {
      this.winstonLogger.log("error", e);
      this.winstonLogger.log("info", "Job ended: error");
    }
  }

  //@Cron(CronExpression.EVERY_5_MINUTES)
  //@Cron(CronExpression.EVERY_30_MINUTES)
  async handlePerf() {

    const manager = getDataSource();

    if (this.pgVersionNum === null) {
      try {
        this.pgVersionNum = +(await manager.query("SELECT current_setting('server_version_num') AS v"))[0]['v'];
      } catch (error) {
        console.warn(`server_version_num error: ${error.message}`);
        this.pgVersionNum = 0;
      }
    }

    let queries = this.getQueries('perf', manager.options.database);
    let responses = {};
    for (const key in queries) {
      if (Object.prototype.hasOwnProperty.call(queries, key)) {
        try {
          responses[key] = await manager.query(queries[key]);
        } catch (error) {
          console.warn(`query ${key}  error: ${error.message}`);
        }
      }
    }
    let cleanResponses = {};
    //console.dir(responses, { depth: null });

    for (const key in responses) {
      let newObject = {};
      if (Object.prototype.hasOwnProperty.call(responses, key)) {
        const element = responses[key];
        for (const metric in element[0]) {
          let newMetric = metric.replaceAll('_', '');
          newObject[newMetric] = responses[key][0][metric];
        }
        responses[key][0] = newObject;
      }
    }

    for (const dataType of ['sessions', 'locks', 'wait_event', 'locks_waiting']) {
      if (dataType in responses) {
        for (const type of responses[dataType]) {
          if (!type || !type.type) {
            continue;
          }
          // 'idle in transaction (aborted)' -> idleintransactionaborted
          let key = String(type.type).replace(/[^a-zA-Z]/g, '');
          if (dataType !== 'wait_event') {
            // wait_event_type values match case-sensitive columns (IO, LWLock, ...), the rest are lowercase
            key = key.toLowerCase();
          }
          if (dataType === 'locks_waiting') {
            key = 'a' + key;
          }
          cleanResponses[key] = +type.count;
        }
      }
    }

    const dbs = responses['dbs'] ? responses['dbs'][0] : {};
    const bgwriter = responses['bgwriter'] ? responses['bgwriter'][0] : {};
    const ages = responses['ages'] ? responses['ages'][0] : {};
    const vacuum = responses['vacuum'] ? responses['vacuum'][0] : {};
    const tsjobs = responses['tsjobs'] ? responses['tsjobs'][0] : {};
    const health = responses['health'] ? responses['health'][0] : {};
    const wal = responses['wal'] ? responses['wal'][0] : {};
    const ckpt = responses['ckpt'] ? responses['ckpt'][0] : {};
    const marker = responses['marker'] ? responses['marker'][0] : {};

    let disk: any = null;
    try {
      if (health['datadirectory'] && typeof this.fs.statfsSync === 'function') {
        const st = this.fs.statfsSync(String(health['datadirectory']));
        disk = {
          freeBytes: st.bavail * st.bsize,
          usedBytes: (st.blocks - st.bfree) * st.bsize,
          totalBytes: st.blocks * st.bsize,
        };
      }
    } catch (e) {
      // DB on another host or data_directory not accessible to this process
    }

    const perSecondCounters = { ...dbs, ...bgwriter, ...ckpt };
    delete perSecondCounters['size'];
    delete perSecondCounters['numbackends'];

    let currentData = {
      perSecond: perSecondCounters,
      counters: {
        deadlocks: dbs['deadlocks'] ? dbs['deadlocks'] : 0,
        totalfailures: tsjobs['totalfailures'] ? +tsjobs['totalfailures'] : 0,
        archiverfailedcount: health['archiverfailedcount'] ? +health['archiverfailedcount'] : 0,
        checksumfailures: health['checksumfailures'] ? +health['checksumfailures'] : 0,
      },
      marker: {
        postmasterstart: marker['postmasterstart'] !== undefined ? String(marker['postmasterstart']) : null,
        statsreset: marker['statsreset'] !== undefined ? String(marker['statsreset']) : null,
      },
      clean: {
        size: dbs['size'] ? dbs['size'] : 0,
        numbackends: dbs['numbackends'] ? dbs['numbackends'] : 0,
        currenttransactions: ages['currenttransactions'] ? +ages['currenttransactions'] : 0,
        maxqueryage: ages['maxqueryage'] ? +ages['maxqueryage'] : 0,
        maxtxnage: ages['maxtxnage'] ? +ages['maxtxnage'] : 0,
        maxidletxnage: ages['maxidletxnage'] ? +ages['maxidletxnage'] : 0,
        oldestxminage: ages['oldestxminage'] ? +ages['oldestxminage'] : 0,
        lockwaiters: ages['lockwaiters'] ? +ages['lockwaiters'] : 0,
        deadtuples: vacuum['deadtuples'] ? +vacuum['deadtuples'] : 0,
        vacuumsrunning: vacuum['vacuumsrunning'] ? +vacuum['vacuumsrunning'] : 0,
        failedjobs: tsjobs['failedjobs'] ? +tsjobs['failedjobs'] : 0,
        runningjobs: tsjobs['runningjobs'] ? +tsjobs['runningjobs'] : 0,
        frozenxidage: health['frozenxidage'] !== undefined ? +health['frozenxidage'] : null,
        preparedxacts: health['preparedxacts'] !== undefined ? +health['preparedxacts'] : null,
        inactiveslots: health['inactiveslots'] !== undefined ? +health['inactiveslots'] : null,
        slotretainedbytes: health['slotretainedbytes'] !== undefined ? +health['slotretainedbytes'] : null,
        walbytes: wal['walbytes'] !== undefined ? +wal['walbytes'] : null,
        tempbytes: wal['tempbytes'] !== undefined ? +wal['tempbytes'] : null,
        diskfree: disk ? disk.freeBytes : null,
        diskused: disk ? disk.usedBytes : null,
        disktotal: disk ? disk.totalBytes : null,
        ...cleanResponses,
      }
    };

    let objectItems: ObjectItem[] = [];
    objectItems.push({
      item_id: 'selfmonitdb',//uuidv5(hwType + '-subsystem-' + subsystem, this.namespace),
      label: 'selfmonitdb',
      object_id: 'database',
      hw_type: 'timescaledb',
      subsystem: 'db',
      updatedAt: new Date()
    });

    await this.objectItemsRepository.upsert(objectItems, ['item_id']);

    const repository = getDataSource().getRepository('metrics.metrics_timescaledb_db');
    const counters = getDataSource().getRepository('counters');

    //returns array, and we only need the firts value as there should never be more than one that is why
    let lastData = (await counters.createQueryBuilder().select('*').where({ item_id: "selfmonitdb" }).execute())[0];

    const leCounters = await counters.createQueryBuilder().insert()
      .values({ item_id: "selfmonitdb", counters: currentData, updatedAt: new Date() })
      .orUpdate(['counters', 'updated_at'], ['item_id']).execute();

    if (!lastData) {
      this.winstonLogger.log("info", "[end] Postgres performance selfmoniroring: no counters found");
      return;
    }

    let timeDifference = (Math.ceil(new Date().valueOf() - lastData.updated_at.valueOf()) / 1000);
    // after a postgres restart or pg_stat_reset() the cumulative counters go backwards; drop the interval instead of storing negative rates
    const lastMarker = lastData.counters['marker'];
    const resetDetected = !!(lastMarker && currentData.marker.postmasterstart !== null && (
      String(lastMarker['postmasterstart']) !== currentData.marker.postmasterstart ||
      String(lastMarker['statsreset']) !== currentData.marker.statsreset));
    if (resetDetected) {
      this.winstonLogger.log("info", "Postgres restart or stats reset detected, skipping rates for this interval");
    }
    const lastCounters = !resetDetected && lastData.counters['counters'] ? lastData.counters['counters'] : {};
    const lastPerSecond = !resetDetected && lastData.counters['perSecond'] ? lastData.counters['perSecond'] : {};
    currentData.clean['resetdetected'] = resetDetected ? 1 : 0;
    for (const key in currentData.counters) {
      currentData.counters[key] = lastCounters[key] === undefined || lastCounters[key] === null
        ? null
        : currentData.counters[key] - lastCounters[key];
    }
    for (const key in currentData.perSecond) {
      currentData.perSecond[key] = lastPerSecond[key] === undefined || lastPerSecond[key] === null
        ? null
        : (currentData.perSecond[key] - lastPerSecond[key]) / timeDifference;
    }

    const blksHit = +currentData.perSecond['blkshit'] || 0;
    const blksRead = +currentData.perSecond['blksread'] || 0;
    if (blksHit + blksRead > 0) {
      currentData.clean['cachehitratio'] = (blksHit / (blksHit + blksRead)) * 100;
    }
    const commits = +currentData.perSecond['xactcommit'] || 0;
    const rollbacks = +currentData.perSecond['xactrollback'] || 0;
    if (commits + rollbacks > 0) {
      currentData.clean['commitratio'] = (commits / (commits + rollbacks)) * 100;
    }
    const maxConnections = +health['maxconnections'] || 0;
    if (maxConnections > 0) {
      currentData.clean['connectionratio'] = ((+currentData.clean['numbackends'] || 0) / maxConnections) * 100;
    }
    // Block IO latency (ms per block), disabled: requires track_io_timing=on, otherwise blk_read_time/blk_write_time
    // are always 0 and these stay null. To enable on the DB (no restart needed):
    //   ALTER SYSTEM SET track_io_timing = on; SELECT pg_reload_conf();
    // then uncomment here + entity timescaledbDb.entity.ts + definitions Database.ts + IO graph box in menu/Timescaledb.ts.
    // buffers_backend is the closest write-op counter (gone in PG17 -> write/total stay null there until we read pg_stat_io)
    // const readTimeMs = +currentData.perSecond['blkreadtime'] || 0;
    // const readBlks = +currentData.perSecond['blksread'] || 0;
    // const writeTimeMs = +currentData.perSecond['blkwritetime'] || 0;
    // const writeBlks = +currentData.perSecond['buffersbackend'] || 0;
    // if (readBlks > 0 && readTimeMs > 0) {
    //   currentData.clean['readlatency'] = readTimeMs / readBlks;
    // }
    // if (writeBlks > 0 && writeTimeMs > 0) {
    //   currentData.clean['writelatency'] = writeTimeMs / writeBlks;
    // }
    // if (readBlks + writeBlks > 0 && readTimeMs + writeTimeMs > 0) {
    //   currentData.clean['totallatency'] = (readTimeMs + writeTimeMs) / (readBlks + writeBlks);
    // }

    let cleanData = {
      "item_id": "selfmonitdb",
      "time": new Date(),
    };
    // counters first: perSecond must win for keys in both (deadlocks stays a per-second rate)
    cleanData = { ...cleanData, ...currentData.counters, ...currentData.perSecond, ...currentData.clean };

    const saved = await repository.createQueryBuilder().insert().values(cleanData).orIgnore().execute();

    let diag: any = {
      intervalSeconds: Math.round(timeDifference),
      perSecond: currentData.perSecond,
      current: currentData.clean,
      ages: ages,
      vacuum: vacuum,
      tsjobs: tsjobs,
      health: health,
      walbytes: wal['walbytes'] !== undefined ? +wal['walbytes'] : null,
      disk: disk,
      resetDetected: resetDetected,
      hints: [],
    };
    for (const key in diag.perSecond) {
      if (typeof diag.perSecond[key] === 'number') {
        diag.perSecond[key] = Math.round(diag.perSecond[key] * 1000) / 1000;
      }
    }
    diag.hints = await this.pressureType(diag);

    if (diag.hints.length > 0) {
      this.winstonLogger.log("info", "dbdiag " + JSON.stringify(diag.hints));
    }

    this.winstonLogger.log("info", "[end] Postgres performance selfmoniroring");
  }

  private async pressureType(diag: any): Promise<string[]> {
    const n = (value) => {
      const num = +value;
      return isNaN(num) ? 0 : num;
    };
    let hints: string[] = [];
    const rates = diag.perSecond || {};
    const current = diag.current || {};
    const ages = diag.ages || {};

    const active = n(current['active']);
    const waitIo = n(current['IO']);
    const waitLock = n(current['Lock']);
    const waitLwlock = n(current['LWLock']);
    const ioTimeMsPerSec = n(rates['blkreadtime']) + n(rates['blkwritetime']);

    if (waitLock > 0 || n(ages['lockwaiters']) > 0) {
      hints.push(`lock: ${Math.max(waitLock, n(ages['lockwaiters']))} sessions waiting on locks, longest txn ${Math.round(n(ages['maxtxnage']))}s`);
      try {
        const blocks = await getDataSource().query(
          `SELECT w.pid AS waiter_pid,
                  round(extract(epoch FROM now() - w.query_start)) AS waiter_s,
                  left(w.query, 120) AS waiter_query,
                  b.pid AS blocker_pid, b.state AS blocker_state,
                  round(extract(epoch FROM now() - b.xact_start)) AS blocker_txn_s,
                  left(b.query, 120) AS blocker_query
           FROM pg_stat_activity w
           JOIN LATERAL unnest(pg_blocking_pids(w.pid)) AS bp(pid) ON true
           JOIN pg_stat_activity b ON b.pid = bp.pid
           WHERE w.wait_event_type = 'Lock'
           ORDER BY w.query_start`);
        for (const s of blocks) {
          hints.push(`lock: pid ${s.waiter_pid} waiting ${s.waiter_s}s query=${s.waiter_query} <- blocked by pid ${s.blocker_pid} (${s.blocker_state}, txn ${s.blocker_txn_s}s) query=${s.blocker_query}`);
        }
      } catch (e) {
        this.winstonLogger.log("warn", "pressureType pg_blocking_pids query failed: " + e.message);
      }
    }
    if (n(ages['maxidletxnage']) > 300) {
      hints.push(`lock/bloat: idle-in-transaction session open for ${Math.round(n(ages['maxidletxnage']))}s, holds locks and blocks vacuum`);
      try {
        const idlers = await getDataSource().query(
          `SELECT pid, round(extract(epoch FROM now() - xact_start)) AS txn_s, left(query, 120) AS last_query
           FROM pg_stat_activity
           WHERE state = 'idle in transaction' AND now() - xact_start > interval '300 seconds'
           ORDER BY xact_start`);
        for (const s of idlers) {
          hints.push(`lock/bloat: pid ${s.pid} idle in transaction ${s.txn_s}s, last query=${s.last_query}`);
        }
      } catch (e) {
        this.winstonLogger.log("warn", "pressureType idle-in-transaction query failed: " + e.message);
      }
    }
    if (ioTimeMsPerSec > 100 || (active >= 2 && waitIo >= active / 2)) {
      hints.push(`io: ${Math.round(ioTimeMsPerSec)}ms/s spent in block IO, ${waitIo} sessions in IO wait`);
    }
    if (n(rates['tempbytes']) > 1024 * 1024) {
      hints.push(`io: temp file spill at ${Math.round(n(rates['tempbytes']) / 1024 / 1024)}MiB/s`);
      try {
        // temp file names encode the owning backend pid: pgsql_tmp<PID>.<n>
        const spills = await getDataSource().query(
          `SELECT a.pid, sum(t.size) AS temp_bytes,
                  round(extract(epoch FROM now() - min(a.query_start))) AS runtime_s,
                  left(min(a.query), 120) AS query
           FROM pg_ls_tmpdir() t
           JOIN pg_stat_activity a ON a.pid = substring(t.name FROM 'pgsql_tmp(\\d+)')::int
           GROUP BY a.pid
           ORDER BY sum(t.size) DESC`);
        for (const s of spills) {
          hints.push(`io: pid ${s.pid} spilling ${Math.round(s.temp_bytes / 1024 / 1024)}MiB to temp, ${s.runtime_s}s query=${s.query}`);
        }
      } catch (e) {
        this.winstonLogger.log("warn", "pressureType pg_ls_tmpdir query failed: " + e.message);
      }
    }
    if (n(rates['checkpointsreq']) > 0 && n(rates['checkpointsreq']) > n(rates['checkpointstimed'])) {
      hints.push(`io: checkpoints triggered by WAL volume instead of timeout, consider raising max_wal_size`);
    }
    const onCpu = Math.max(0, active - waitIo - waitLock - waitLwlock);
    if (onCpu >= 4 && ioTimeMsPerSec < 100 && waitLock === 0) {
      hints.push(`cpu: ~${onCpu} active sessions not waiting on IO or locks`);
      try {
        const sessions = await getDataSource().query(
          `SELECT pid, round(extract(epoch FROM now() - query_start)) AS runtime_s, state, wait_event_type, left(query, 120) AS query
           FROM pg_stat_activity
           WHERE state = 'active' AND pid <> pg_backend_pid()
           ORDER BY query_start`);
        for (const s of sessions) {
          hints.push(`cpu: pid ${s.pid} ${s.runtime_s}s wait=${s.wait_event_type || 'none'} query=${s.query}`);
        }
      } catch (e) {
        this.winstonLogger.log("warn", "pressureType pg_stat_activity query failed: " + e.message);
      }
    }

    if (n(rates['sessions']) > 5) {
      hints.push(`connections: ${Math.round(n(rates['sessions']))} new sessions/s`);
    }
    if (n(diag.vacuum ? diag.vacuum['deadtuples'] : 0) > 1000000) {
      hints.push(`bloat: ${Math.round(n(diag.vacuum['deadtuples']) / 100000) / 10}M dead tuples, ${n(diag.vacuum['vacuumsrunning'])} vacuum workers running`);
    }
    if (n(diag.tsjobs ? diag.tsjobs['failedjobs'] : 0) > 0) {
      hints.push(`timescale: ${n(diag.tsjobs['failedjobs'])} background jobs in Failed state`);
    }

    const health = diag.health || {};


    const frozenXidAge = n(health['frozenxidage']);
    const freezeMaxAge = n(health['freezemaxage']);
    if (frozenXidAge > 1000000000) {
      hints.push(`wraparound: oldest database xid age ${frozenXidAge} past 1B, forced shutdown at ~2.1B — find what blocks vacuum freeze now`);
    } else if (freezeMaxAge > 0 && frozenXidAge > freezeMaxAge * 0.5) {
      hints.push(`wraparound: oldest database xid age ${frozenXidAge} at ${Math.round((frozenXidAge / freezeMaxAge) * 100)}% of autovacuum_freeze_max_age, check idle txns/prepared xacts/replication slots`);
    }

    const walBytes = n(diag.walbytes);
    const maxWalBytes = n(health['maxwalsizebytes']);
    if (maxWalBytes > 0 && walBytes > maxWalBytes * 2) {
      hints.push(`wal: pg_wal at ${Math.round(walBytes / 1024 / 1024)}MiB, over 2x max_wal_size — WAL is being retained (archiver, slots or long checkpoint)`);
    }
    if (n(health['slotretainedbytes']) > 1024 * 1024 * 1024) {
      hints.push(`wal: replication slot retaining ${Math.round(n(health['slotretainedbytes']) / 1024 / 1024)}MiB of WAL (${n(health['inactiveslots'])} inactive slots), drop unused slots before the disk fills`);
    }
    if (n(health['archiverfailedcount']) > 0 && n(health['archiverlastfailage']) >= 0 && n(health['archiverlastfailage']) < 3600) {
      hints.push(`wal: WAL archiver failing, last failure ${Math.round(n(health['archiverlastfailage']))}s ago — pg_wal grows until fixed`);
    }
    const maxQueryAge = n(current['maxqueryage']);
    if (maxQueryAge > 600) {
      hints.push(`slow: longest active query running ${Math.round(maxQueryAge)}s`);
      try {
        const longest = await getDataSource().query(
          `SELECT pid, round(extract(epoch FROM now() - query_start)) AS runtime_s, wait_event_type, left(query, 120) AS query
           FROM pg_stat_activity
           WHERE state = 'active' AND pid <> pg_backend_pid() AND now() - query_start > interval '600 seconds'
           ORDER BY query_start LIMIT 5`);
        for (const s of longest) {
          hints.push(`slow: pid ${s.pid} running ${s.runtime_s}s wait=${s.wait_event_type || 'none'} query=${s.query}`);
        }
      } catch (e) {
        this.winstonLogger.log("warn", "pressureType long query snapshot failed: " + e.message);
      }
    }

    const autovacuumMaxWorkers = n(health['autovacuummaxworkers']);
    if (autovacuumMaxWorkers > 0 && n(current['vacuumsrunning']) >= autovacuumMaxWorkers) {
      hints.push(`vacuum: all ${autovacuumMaxWorkers} autovacuum workers busy, autovacuum may not keep up`);
    }

    if (n(health['preparedxacts']) > 0) {
      hints.push(`lock/bloat: ${n(health['preparedxacts'])} prepared transactions, oldest ${Math.round(n(health['oldestpreparedage']))}s — orphaned 2PC blocks vacuum, resolve with ROLLBACK/COMMIT PREPARED '<gid>'`);
      try {
        const prepared = await getDataSource().query(
          `SELECT gid, owner, database,
                  round(extract(epoch FROM now() - prepared)) AS age_s,
                  age(transaction) AS xid_age
           FROM pg_prepared_xacts
           ORDER BY prepared`);
        for (const s of prepared) {
          hints.push(`lock/bloat: prepared xact gid=${s.gid} owner=${s.owner} db=${s.database} age=${s.age_s}s xid_age=${s.xid_age}`);
        }
      } catch (e) {
        this.winstonLogger.log("warn", "pressureType pg_prepared_xacts query failed: " + e.message);
      }
    }

    if (n(rates['checkpointsynctime']) > 100) {
      hints.push(`io: checkpoint fsync at ${Math.round(n(rates['checkpointsynctime']))}ms/s — storage sync stalls, expect latency spikes`);
    }

    return hints;
  }

  //@Cron("51 */2 * * *")
  //@Cron(CronExpression.EVERY_3_HOURS)
  async handleConf() {

    let rel_types = {
      "r": "ordinary table",
      "i": "index",
      "S": "sequence",
      "v": "view",
      "m": "materialized view",
      "c": "composite type",
      "t": "TOAST table",
      "f": "foreign table",
    };

    let conf_sa = [
      "shared_buffers",
      "work_mem",
      "max_connections",
      "temp_buffers",
      "autovacuum_work_mem",
      "maintenance_work_mem",
      "wal_buffers",
      "effective_cache_size",
      "random_page_cost",
      "min_wal_size",
      "max_wal_size",
      "wal_sync_method",
      "deadlock_timeout",
      "max_worker_processes",
      "checkpoint_completion_target",
      "checkpoint_timeout",
      "effective_io_concurrency",
      "max_parallel_workers_per_gather",
      "max_parallel_workers",
      "max_parallel_maintenance_workers",
      "synchronous_commit",
    ];

    //export class MetricsBodyDTO {
    //  time: string;
    //  item_id: string;
    //  data: {};
    //}

    const manager = getDataSource();
    let responses = {};

    let queriesConf = this.getQueries('conf', manager.options.database);
    for (const key in queriesConf) {
      if (Object.prototype.hasOwnProperty.call(queriesConf, key)) {
        try {
          responses[key] = await manager.query(queriesConf[key]);
        } catch (error) {
          console.warn(error.message);
        }
      }
    }
    let tempObject = {};

    for (const element of responses['main']) {
      if ('name' in element && 'setting' in element && conf_sa.includes(element['name'])) {
        tempObject[element['name']] = element['setting'];
      }
    }
    responses['main'] = [tempObject];


    const properties = getDataSource().getRepository('item_properties');


    //const leCounters = await counters.createQueryBuilder().insert().values({ item_id: "selfmonitdb", counters: cleanData, updatedAt: new Date() }).orUpdate(['item_id'], ['counters', 'updated_at']).execute();
    const propertyRows = ['main', 'relations', 'deadtuples']
      .filter(name => responses[name])
      .map(name => ({ item_id: 'selfmonitdb', property_name: name, property_value: JSON.stringify([...responses[name]]) }));
    if (propertyRows.length > 0) {
      await properties.createQueryBuilder().insert()
        .values(propertyRows)
        .orUpdate(['property_value'], ['item_id', 'property_name']).execute();
    }

    // full pg_index scan sampled at conf cadence; stored as a sparse metrics row so the Health graph keeps working
    const invalid = responses['invalidindexes'] ? responses['invalidindexes'][0] : {};
    const invalidIndexes = invalid['invalid_indexes'] !== undefined ? +invalid['invalid_indexes'] : null;

    const repository = getDataSource().getRepository('metrics.metrics_timescaledb_db');
    await repository.createQueryBuilder().insert().values({
      item_id: 'selfmonitdb',
      time: new Date(),
      invalidindexes: invalidIndexes,
    }).orIgnore().execute();

    let hints: string[] = [];
    if (invalidIndexes > 0) {
      hints.push(`index: ${invalidIndexes} invalid indexes (aborted CREATE INDEX CONCURRENTLY) — cost writes but serve no reads, rebuild or drop`);
    }
    if (hints.length > 0) {
      this.winstonLogger.log("info", "dbdiag " + JSON.stringify(hints));
    }

    this.winstonLogger.log("info", "[end] Postgres configuration selfmoniroring");
  }


  //locks = mode / locktype
  getQueries(type: 'perf' | 'conf', database: string | Uint8Array = '') {
    if (type === 'perf') {
      const version = this.pgVersionNum ? this.pgVersionNum : 0;
      let dbsColumns = `blks_read, blks_hit, tup_returned, tup_fetched, tup_inserted, tup_updated, tup_deleted, xact_commit, xact_rollback, deadlocks, temp_files, temp_bytes, blk_read_time, blk_write_time, pg_database_size(datname) as \"size\", numbackends`;
      if (version >= 140000) {
        dbsColumns += `, sessions, sessions_abandoned, sessions_fatal, sessions_killed, active_time, idle_in_transaction_time`;
      }
      let queries = {
        "dbs": `SELECT ${dbsColumns} FROM pg_stat_database
                         WHERE datname = '${database}';`,
        "bgwriter": version >= 170000
          ? `SELECT c.num_timed AS checkpoints_timed, c.num_requested AS checkpoints_req, c.buffers_written AS buffers_checkpoint, b.buffers_clean
                         FROM pg_stat_checkpointer c CROSS JOIN pg_stat_bgwriter b;`
          : `SELECT checkpoints_timed, checkpoints_req, buffers_checkpoint, buffers_clean, buffers_backend FROM pg_stat_bgwriter;`,
        "locks": `SELECT locktype as type, count(locktype) FROM pg_locks where granted = 'true' AND
                         database is not null group by locktype;`,
        "locks_waiting": `SELECT locktype as type, count(locktype) FROM pg_locks where granted = 'false' AND
                         database is not null group by locktype;`,
        "sessions": `SELECT state as type, count(state) FROM pg_stat_activity
                         WHERE state != 'undefined' AND datname = '${database}' group by state;`,
        "wait_event": `SELECT wait_event_type as type, count(wait_event_type) FROM pg_stat_activity
                         WHERE wait_event_type != 'undefined' AND wait_event != 'undefined' AND datname = '${database}' group by wait_event_type;`,
        "ages": `SELECT coalesce(max(extract(epoch FROM now() - query_start)) FILTER (WHERE state = 'active'), 0) AS maxqueryage,
                         coalesce(max(extract(epoch FROM now() - xact_start)), 0) AS maxtxnage,
                         coalesce(max(extract(epoch FROM now() - state_change)) FILTER (WHERE state LIKE 'idle in transaction%'), 0) AS maxidletxnage,
                         coalesce(max(age(backend_xmin)), 0) AS oldestxminage,
                         count(*) FILTER (WHERE wait_event_type = 'Lock') AS lockwaiters,
                         count(*) FILTER (WHERE xact_start IS NOT NULL) AS currenttransactions
                         FROM pg_stat_activity WHERE datname = '${database}';`,
        "vacuum": `SELECT (SELECT count(*) FROM pg_stat_progress_vacuum) AS vacuumsrunning,
                         (SELECT coalesce(sum(n_dead_tup), 0) FROM pg_stat_user_tables) AS deadtuples;`,
        "tsjobs": `SELECT count(*) FILTER (WHERE last_run_status = 'Failed') AS failedjobs,
                         count(*) FILTER (WHERE job_status = 'Running') AS runningjobs,
                         coalesce(sum(total_failures), 0) AS totalfailures FROM timescaledb_information.job_stats;`,
        "ckpt": version >= 170000
          ? `SELECT write_time AS checkpoint_write_time, sync_time AS checkpoint_sync_time FROM pg_stat_checkpointer;`
          : `SELECT checkpoint_write_time, checkpoint_sync_time FROM pg_stat_bgwriter;`,
        "marker": `SELECT extract(epoch FROM pg_postmaster_start_time()) AS postmaster_start,
                         coalesce(extract(epoch FROM stats_reset), 0) AS stats_reset
                         FROM pg_stat_database WHERE datname = '${database}';`,
        "health": `SELECT (SELECT max(age(datfrozenxid)) FROM pg_database) AS frozen_xid_age,
                         current_setting('autovacuum_freeze_max_age')::bigint AS freeze_max_age,
                         current_setting('max_connections')::int AS max_connections,
                         current_setting('autovacuum_max_workers')::int AS autovacuum_max_workers,
                         pg_size_bytes(current_setting('max_wal_size')) AS max_wal_size_bytes,
                         (SELECT setting FROM pg_settings WHERE name = 'data_directory') AS data_directory,
                         (SELECT count(*) FROM pg_prepared_xacts) AS prepared_xacts,
                         (SELECT coalesce(round(extract(epoch FROM now() - min(prepared))), 0) FROM pg_prepared_xacts) AS oldest_prepared_age,
                         (SELECT count(*) FROM pg_replication_slots WHERE NOT active) AS inactive_slots,
                         (SELECT coalesce(max(pg_wal_lsn_diff(pg_current_wal_lsn(), restart_lsn)), 0) FROM pg_replication_slots) AS slot_retained_bytes,
                         (SELECT failed_count FROM pg_stat_archiver) AS archiver_failed_count,
                         (SELECT coalesce(round(extract(epoch FROM now() - last_failed_time)), -1) FROM pg_stat_archiver) AS archiver_last_fail_age,
                         (SELECT coalesce(checksum_failures, 0) FROM pg_stat_database WHERE datname = '${database}') AS checksum_failures;`,
        "wal": `SELECT coalesce(sum(size), 0) AS wal_bytes FROM pg_ls_waldir();`,
      };

      return queries;
    } else if (type === 'conf') {
      let queries = {
        "main": `show all;`,
        // full pg_index scan, sampled at conf cadence instead of every perf run
        "invalidindexes": `SELECT count(*) AS invalid_indexes FROM pg_index WHERE NOT indisvalid;`,
        "relations": `SELECT N.nspname AS \"Namespace\", C.relname AS \"Name\", C.relkind AS \"Type\",
                                 pg_relation_size(C.oid) AS \"Size\", C.relpages AS \"Pages\", C.reltuples AS \"Rows\",
                                 coalesce(S.n_dead_tup, 0) AS \"Dead tuples\"
                          FROM pg_class C
                          LEFT JOIN pg_namespace N ON (N.oid = C.relnamespace)
                          LEFT JOIN pg_stat_all_tables S ON (S.relid = C.oid)
                          WHERE N.nspname IN ('metrics', 'public')
                          AND C.relkind != 'i'
                          ORDER BY pg_relation_size(C.oid) DESC
                          LIMIT 50;`,
        // top bloat offenders across all schemas incl. timescaledb chunks
        "deadtuples": `SELECT schemaname AS \"Namespace\", relname AS \"Name\",
                                 n_dead_tup AS \"Dead tuples\", n_live_tup AS \"Live tuples\",
                                 coalesce(to_char(greatest(last_autovacuum, last_vacuum), 'YYYY-MM-DD HH24:MI'), 'never') AS \"Last vacuum\"
                          FROM pg_stat_user_tables
                          ORDER BY n_dead_tup DESC
                          LIMIT 20;`
      };

      return queries;
    }
  }

  async handleAdvisor() {
    if (this.isMaster === null) {
      this.setIsMaster(await getMasterProcessId() === getCurrentProcessId());
    }
    if (!this.isMaster) {
      return;
    }
    try {
      if (await this.fs.existsSync(App.ROOT_PATH + "/server-nest/scripts/dbtools/xmtune.pl")) {
        let output: string;

        output = await new Promise<string>((resolve, reject) => {
          const { execFile } = require('child_process') as typeof import('child_process');

          let cmd = [App.ROOT_PATH + '/server-nest/scripts/dbtools/xmtune.pl', '--JSON'];
          execFile(
            'perl',
            [...cmd],
            { timeout: 30000 },
            (err, stdout) => {
              if (err) reject(err);
              else resolve(stdout);
            }
          );
        });

        let json: { parameters: { parameter: string; old: string | null; recommended: string; new: string; changed: boolean, unit: string; }[]; } | undefined;
        try {
          json = JSON.parse(output);
        } catch (e) {
          this.winstonLogger.error("Failed to parse xmtune.pl output " + e);
          return;
        }

        if (!json?.parameters) {
          this.winstonLogger.error("xmtune.pl output missing 'parameters'");
          return;
        }


        try {
          const properties = getDataSource().getRepository('item_properties');
          const savedMain = await properties.createQueryBuilder().insert()
            .values({ item_id: 'selfmonitdb', property_name: 'advisor', property_value: JSON.stringify(json) })
            .orUpdate(['property_value'], ['item_id', 'property_name']).execute();
        } catch (e) {
          this.winstonLogger.error("Error saving selfmonitoring data: " + e);
        }
      } else {
        this.winstonLogger.warn("DB advisor skipped: " + App.ROOT_PATH + "/server-nest/scripts/dbtools/xmtune.pl not found");
      }
    } catch (e) {
      this.winstonLogger.error("Error running xmtune.pl: " + e);
    }

  }

}
