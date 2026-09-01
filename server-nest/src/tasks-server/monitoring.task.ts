import { Injectable, OnApplicationShutdown, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron, CronExpression } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { getDataSource } from '@xormon/config/dataSource';
import { HwType } from '@xormon/entity/hwType.entity';
import { ItemRelation } from '@xormon/entity/itemRelation.entity';
import { ObjectItem } from '@xormon/entity/objectItem.entity';
import { Subsystem } from '@xormon/entity/subsystem.entity';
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

    responses['clean'] = [{}];
    for (const dataType of ['sessions', 'locks', 'wait_event']) {
      if (dataType in responses) {
        for (const type of responses[dataType]) {
          cleanResponses[(type.type).toLowerCase()] = type.count;
        }
      }
    }

    let currentData = {
      perSecond: { ...responses['dbs'][0] },
      counters: {
        deadlocks: responses['dbs'][0]['deadlocks'] ? responses['dbs'][0]['deadlocks'] : 0,
      },
      clean: {
        size: responses['dbs'][0]['size'] ? responses['dbs'][0]['size'] : 0,
        numbackends: responses['dbs'][0]['numbackends'] ? responses['dbs'][0]['numbackends'] : 0,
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

    if (lastData) {
      let timeDifference = (Math.ceil(new Date().valueOf() - lastData.updated_at.valueOf()) / 1000);
      for (const key in currentData.counters) {
        currentData.counters[key] = currentData.counters[key] - lastData.counters['counters'][key];
      }
      for (const key in currentData.perSecond) {
        currentData.perSecond[key] = (currentData.perSecond[key] - lastData.counters['perSecond'][key]) / timeDifference;
      }
    }

    let cleanData = {
      "item_id": "selfmonitdb",
      "time": new Date(),
    };
    cleanData = { ...cleanData, ...currentData.perSecond, ...currentData.clean };

    const saved = await repository.createQueryBuilder().insert().values(cleanData).orIgnore().execute();

    this.winstonLogger.log("info", "[end] Postgres performance selfmoniroring");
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
    const savedMain = await properties.createQueryBuilder().insert()
      .values({ item_id: 'selfmonitdb', property_name: 'main', property_value: JSON.stringify([...responses['main']]) })
      .orUpdate(['property_value'], ['item_id', 'property_name']).execute();
    const savedRelations = await properties.createQueryBuilder().insert()
      .values({ item_id: 'selfmonitdb', property_name: 'relations', property_value: JSON.stringify([...responses['relations']]) })
      .orUpdate(['property_value'], ['item_id', 'property_name']).execute();

    this.winstonLogger.log("info", "[end] Postgres configuration selfmoniroring");
  }


  //locks = mode / locktype
  getQueries(type: 'perf' | 'conf', database: string | Uint8Array = '') {
    if (type === 'perf') {
      let queries = {
        "dbs": `SELECT blks_read, blks_hit, tup_returned, tup_fetched, tup_inserted, tup_updated, tup_deleted, xact_commit, xact_rollback, deadlocks, temp_files,temp_bytes, pg_database_size(datname) as \"size\", numbackends FROM pg_stat_database
                         WHERE datname = '${database}';`,
        "locks": `SELECT locktype as type, count(locktype) FROM pg_locks where granted = 'true' AND
                         database is not null group by locktype;`,
        "sessions": `SELECT state as type, count(state) FROM pg_stat_activity
                         WHERE state != 'undefined' AND datname = '${database}' group by state;`,
        "wait_event": `SELECT wait_event_type as type, count(wait_event_type) FROM pg_stat_activity
                         WHERE wait_event_type != 'undefined' AND wait_event != 'undefined' AND datname = '${database}' group by wait_event_type;`,

      };

      return queries;
    } else if (type === 'conf') {
      let queries = {
        "main": `show all;`,
        "relations": `SELECT nspname AS \"Namespace\", relname AS \"Name\", relkind AS \"Type\",
                                 pg_relation_size(C.oid) AS \"Size\", relpages AS \"Pages\",reltuples AS \"Rows\"
                          FROM pg_class C
                          LEFT JOIN pg_namespace N ON (N.oid = C.relnamespace)
                          WHERE nspname IN ('metrics', 'public')
                          AND relkind != 'i'
                          ORDER BY pg_relation_size(C.oid) DESC
                          LIMIT 50;`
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
      }
    } catch (e) {
      this.winstonLogger.error("Error running xmtune.pl: " + e);
    }

  }

}
