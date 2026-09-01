import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { InjectEntityManager, InjectRepository } from '@nestjs/typeorm';
import { HostCfg } from '@xormon/entity/hostcfg.entity';
import { EntityManager, Repository } from 'typeorm';
import { ColumnMetadata } from 'typeorm/metadata/ColumnMetadata';
import * as winston from 'winston';
import { PM2 } from '../configuration/PM2';
import { LoggerFactory } from '../log/WinstonLogger';
import { MetricsWrapper } from './MetricsWrapper';
import { Interval, TableGenerator } from './TableGenerator';

@Injectable()
export class MetricsTableService implements OnModuleInit {
  constructor(
    @InjectEntityManager() private dataSource: EntityManager,
    @InjectRepository(HostCfg) private hostcfgRepository: Repository<HostCfg>,
  ) {
    this.winstonLogger = LoggerFactory('metrics-table');
  }

  private logger = new Logger(MetricsTableService.name);

  private winstonLogger: winston.Logger;

  private intervals: Interval[] = TableGenerator.intervals;

  async onModuleInit() {
    if (PM2.isMasterBackend()) {
      this.logger.log("[MetricsTableService] Starting metrics table generation...");
      await this.generate();
    }
  }

  async generate(): Promise<void> {
    const entityManager = this.dataSource;
    const entities = entityManager.connection.entityMetadatas;

    const schema_check = await entityManager.query("SELECT schema_name FROM information_schema.schemata WHERE schema_name = 'metrics';");
    if (!schema_check) {
      await entityManager.query('CREATE SCHEMA IF NOT EXISTS metrics;');
    }

    const min5minutesInterval = MetricsWrapper.getMin5MinutesInterval();

    for (const entity of entities) {
      if (entity.schema === "metrics") {

        const tableNameSplit = entity.tableName.split("_");
        const hwType = tableNameSplit[1];
        const ownerHwType = TableGenerator.derivedHwTypes[hwType] ?? hwType;
        const hasHostCfg = await this.hostcfgRepository.findOneBy({ hw_type: ownerHwType });

        if (hasHostCfg || TableGenerator.allowedHwTypes.includes(hwType)) {
          try {
            await TableGenerator.createPerformanceTableFromEntity(entity);
          } catch (e) {
            console.error("Metrics table error [" + entity.tableName + "]: " + e);
          }
        }
      }
    }
  }

  //   async reGenerate(hwType: string, subsystem: string): Promise<void> {

  //     console.log("[reGenerate] start");

  //     const entityManager = this.dataSource;
  //     const entity = entityManager.connection.entityMetadatas.find(ent => ent.tableName === 'metrics_' + hwType + "_" + subsystem);

  //     const actualTableColumns = (await entityManager.query(`SELECT * FROM information_schema.columns WHERE table_schema = 'metrics' AND table_name = 'metrics_${hwType}_${subsystem}';`))
  //       .map(column => column.column_name);

  //     let newColumns: ColumnMetadata[] = [];
  //     let oldColumns: ColumnMetadata[] = [];

  //     entity.columns.forEach(col => {
  //       if (!actualTableColumns.includes(col.propertyName)) {
  //         newColumns.push(col);
  //       } else {
  //         oldColumns.push(col);
  //       }
  //     });

  //     if (newColumns.length >= 1) {
  //       // regenerate tables

  //       let insertColumns = 'bucket, item_id';
  //       for (const actualTableColumn of actualTableColumns) {
  //         if (['time', 'item_id'].includes(actualTableColumn)) {
  //           continue;
  //         }
  //         insertColumns += ', \"' + actualTableColumn + '\"';
  //       }
  //       insertColumns += "";

  //       try {


  //         const min5minutesInterval = MetricsWrapper.getMin5MinutesInterval();
  //         await entityManager.transaction(async (transactionalEntityManager) => {

  //           //new and old colums
  //           let sql = `ALTER TABLE metrics.metrics_${hwType}_${subsystem}`;
  //           for (const [index, col] of newColumns.entries()) {
  //             console.log(`"Add column ${col.propertyName}"`)
  //             if (index === 0) {
  //               sql += ` ADD COLUMN "${col.propertyName}" ${col.type}`;
  //             } else {
  //               sql += `, ADD COLUMN "${col.propertyName}" ${col.type}`;
  //             }
  //           }
  //           //modify the raw data table, simple alter table add column
  //           await transactionalEntityManager.query(sql);
  //           this.winstonLogger.log('info', '[' + entity.tableName + '] [tmp] Updated source table');

  //           // for continuous aggregate intervals, 1m, 5m, 1h, 6h, 1d
  //           for (const [index, interval] of this.intervals.entries()) {
  //             if (index === 0 && min5minutesInterval.includes(hwType)) {
  //               continue;
  //             }

  //             let idx = 0;
  //             let id = 0;
  //             // get the index 0,1,2,3,...,9,10... that is not created yet as idx
  //             while (1) {
  //               const exists = await entityManager.query(`SELECT to_regclass('metrics.${entity.tableName}_${interval.label}_${id}')`);
  //               if (exists[0]['to_regclass'] === null) {
  //                 idx = id;
  //                 break;
  //               }
  //               id++;
  //             }
  //             // ONLY THE FIRST MIGRATION WORKS LIKE THAT!!!
  //             //if the idx is 0 (only raw data plus simple continous aggregates)
  //             if (idx == 0) {

  //               // rename metrics_power_vm_1m => metrics_power_vm_1m_0
  //               sql = `ALTER MATERIALIZED VIEW metrics.${entity.tableName}_${interval.label} RENAME TO ${entity.tableName}_${interval.label}_${idx}`;
  //               await transactionalEntityManager.query(sql);
  //               this.winstonLogger.log('info', '[' + entity.tableName + '] [tmp] Rename origin table');

  //               // get hypertable name from the renamed metrics_power_vm_1m_0 as sourceTableNameOld
  //               let sourceTableNameOld: string;
  //               sql = `select materialization_hypertable_schema, materialization_hypertable_name from timescaledb_information.continuous_aggregates where view_schema = 'metrics' AND view_name = '${entity.tableName}_${interval.label}_${idx}'`;
  //               const oldTableChunks = await transactionalEntityManager.query(sql);
  //               if (oldTableChunks[0]['materialization_hypertable_schema'] && oldTableChunks[0]['materialization_hypertable_name']) {
  //                 sourceTableNameOld = `${oldTableChunks[0]['materialization_hypertable_name']}`;
  //               }
  //               //check if there is a max version of the metric in entitty
  //               const hasMax = index !== 0 && maxMetrics[hwType] && maxMetrics[hwType][subsystem] ? true : false;

  //               //create the first part of materialized view metrics_power_vm_1m_1 with new index (idx+1)
  //               sql = `
  //                 CREATE MATERIALIZED VIEW metrics.${entity.tableName}_${interval.label}_${idx + 1}
  //                 WITH (timescaledb.continuous) AS
  //                 SELECT time_bucket(INTERVAL '${interval.interval}', "${index === 0 || (index === 1 && min5minutesInterval.includes(hwType)) ? 'time' : 'bucket'}") AS bucket, item_id
  //               `;

  //               //create the second part of materialized view metrics_power_vm_1m_1
  //               //for every new metric in entity (new colums), add the column.propertyName to the SQL creating of materialized table
  //               for (const column of newColumns) {
  //                 if ((column.propertyName !== 'time' && column.propertyName !== 'bucket') && column.propertyName !== 'item_id') {
  //                   if (hasMax && maxMetrics[hwType][subsystem].includes(column.propertyName)) {
  //                     sql += ', MAX("' + column.propertyName + '") as "' + column.propertyName + '"';
  //                   } else {
  //                     sql += ', AVG("' + column.propertyName + '") as "' + column.propertyName + '"';
  //                   }
  //                 }
  //               }

  //               //create the last part of materialized view metrics_power_vm_1m_1
  //               if (index === 0 || (index === 1 && min5minutesInterval.includes(hwType))) {
  //                 sql += ' FROM metrics.' + entity.tableName + ' GROUP BY 1, item_id WITH NO DATA; ';
  //               } else {
  //                 sql += ' FROM metrics.' + entity.tableName + '_' + this.intervals[index - 1].label + '_' + (+idx + 1) + ' GROUP BY 1, item_id WITH NO DATA; ';
  //               }

  //               //create the metrics_power_vm_1m_1 continuous aggregate
  //               await transactionalEntityManager.query(sql);
  //               this.winstonLogger.log('info', '[' + entity.tableName + '] [tmp] Created continuous aggregate');

  //               // edit the chunk interval for metrics_power_vm_1m_1
  //               // get the new materialized view table name as sourceTableNameNew e.g. _materialized_hypertable_860 in timescaledb internal schema
  //               sql = `select materialization_hypertable_schema, materialization_hypertable_name from timescaledb_information.continuous_aggregates where view_schema = 'metrics' AND view_name = '${entity.tableName}_${interval.label}_${idx + 1}'`;
  //               const chunks = await transactionalEntityManager.query(sql);
  //               let sourceTableNameNew: string;
  //               if (chunks[0]['materialization_hypertable_schema'] && chunks[0]['materialization_hypertable_name']) {
  //                 sourceTableNameNew = `${chunks[0]['materialization_hypertable_name']}`;
  //                 sql = `SELECT set_chunk_time_interval('${chunks[0]['materialization_hypertable_schema']}.${chunks[0]['materialization_hypertable_name']}', ${interval.chunk_interval});`;
  //                 await transactionalEntityManager.query(sql);
  //                 this.winstonLogger.log('info', '[' + entity.tableName + '] [tmp] Edited chunk interval');
  //               }

  //               // policy to refresh the new materialized view metrics_power_vm_1m_1
  //               sql = `
  //                 SELECT add_continuous_aggregate_policy('metrics.${entity.tableName}_${interval.label}_${idx + 1}',
  //                   start_offset => INTERVAL '${interval.start_offset}',
  //                   end_offset => ${interval.end_offset},
  //                   schedule_interval => INTERVAL '${interval.schedule_interval}');
  //               `;
  //               await transactionalEntityManager.query(sql);

  //               // data retention for the new materialized view metrics_power_vm_1m_1
  //               sql = `SELECT add_retention_policy('metrics.${entity.tableName}_${interval.label}_${idx + 1}', INTERVAL '${interval.retention_policy}');`;
  //               await transactionalEntityManager.query(sql);
  //               this.winstonLogger.log('info', '[' + entity.tableName + '] [tmp] Created continuous aggregate retention policy');

  //               // compression for the new materialized view metrics_power_vm_1m_1
  //               if (interval.compress_after) {
  //                 sql = `ALTER MATERIALIZED VIEW metrics.${entity.tableName}_${interval.label}_${idx + 1} set (timescaledb.compress = true);`;
  //                 await transactionalEntityManager.query(sql);

  //                 sql = `SELECT add_compression_policy('metrics.${entity.tableName}_${interval.label}_${idx + 1}', compress_after=>'${interval.compress_after}'::interval);`;
  //                 await transactionalEntityManager.query(sql);
  //                 this.winstonLogger.log('info', '[' + entity.tableName + '] [tmp] Created compression');
  //               }

  //               // set materialized only to true for the new materialized view metrics_power_vm_1m_1
  //               if (interval.materialized) {
  //                 sql = `ALTER MATERIALIZED VIEW metrics.${entity.tableName}_${interval.label}_${idx + 1} set (timescaledb.materialized_only = true);`;
  //                 await transactionalEntityManager.query(sql);
  //                 this.winstonLogger.log('info', '[' + entity.tableName + '] [tmp] Created materialized option');
  //               }

  //               // join the previous metrics_power_vm_1m_0 and the new metrics_power_vm_1m_1 into one view
  //               if (sourceTableNameNew && sourceTableNameOld) {

  //                 const schema = "_timescaledb_internal";
  //                 // create (or replace) the first part of view metrics_power_vm_1m (the original name of metrics_power_vm_1m_0) and add bucket (time) and item_id
  //                 sql = `CREATE OR REPLACE VIEW metrics.${entity.tableName}_${interval.label}
  //                       AS SELECT ${sourceTableNameOld}.bucket ,
  //                       ${sourceTableNameOld}.item_id `;

  //                 // add the new colums to the sql for the new view metrics_power_vm_1m from the new materialized hypertable metrics_power_vm_1m_1
  //                 for (const column of newColumns) {
  //                   sql += `, ${sourceTableNameNew}."${column.propertyName}"`
  //                 }

  //                 // // add the old colums to the sql for the new view metrics_power_vm_1m from the old materialized hypertable metrics_power_vm_1m_0
  //                 for (const column of oldColumns) {
  //                   if ((column.propertyName !== 'time' && column.propertyName !== 'bucket') && column.propertyName !== 'item_id') {
  //                     sql += `, ${sourceTableNameOld}."${column.propertyName}"`
  //                   }
  //                 }

  //                 // create (or replace) the last part of create or replace view as select .. _teimescaledb.interlnal._materialized_hypertable_850 ... from metrics_power_vm_1m_1
  //                 sql += ` FROM ${schema}.${sourceTableNameNew}`;

  //                 // join old table metrics_power_vm_1m_0 and metrics_power_vm_1m_1 on item_id and bucket (time)
  //                 sql += ` LEFT JOIN ${schema}.${sourceTableNameOld}
  //                         ON ${schema}.${sourceTableNameNew}.item_id = ${schema}.${sourceTableNameOld}.item_id
  //                         AND ${schema}.${sourceTableNameNew}.bucket = ${schema}.${sourceTableNameOld}.bucket `;

  //                 await transactionalEntityManager.query(sql);
  //                 this.winstonLogger.log('info', '[' + entity.tableName + '] [split] Created splitted view');
  //               } else {
  //                 //err
  //               }
  //             } else {
  //               // get the index 0,1,2,3,...,9,10... that is not created yet as idx
  //               while (1) {
  //                 const exists = await entityManager.query(`SELECT to_regclass('metrics.${entity.tableName}_${interval.label}_${id}')`);
  //                 if (exists[0]['to_regclass'] === null) {
  //                   idx = id;
  //                   break;
  //                 }
  //                 id++;
  //               }

  //               //create the first part of materialized view metrics_power_vm_1m_2 with new index (idx)
  //               sql = `
  //                 CREATE MATERIALIZED VIEW metrics.${entity.tableName}_${interval.label}_${idx}
  //                 WITH (timescaledb.continuous) AS
  //                 SELECT time_bucket(INTERVAL '${interval.interval}', "${index === 0 || (index === 1 && min5minutesInterval.includes(hwType)) ? 'time' : 'bucket'}") AS bucket, item_id
  //               `;

  //               //create the second part of materialized view metrics_power_vm_1m_2
  //               //for every new metric in entity (new colums), add the column.propertyName to the SQL creating of materialized table
  //               const hasMax = index !== 0 && maxMetrics[hwType] && maxMetrics[hwType][subsystem] ? true : false;

  //               for (const column of newColumns) {
  //                 if ((column.propertyName !== 'time' && column.propertyName !== 'bucket') && column.propertyName !== 'item_id') {
  //                   if (hasMax && maxMetrics[hwType][subsystem].includes(column.propertyName)) {
  //                     sql += ', MAX("' + column.propertyName + '") as "' + column.propertyName + '"';
  //                   } else {
  //                     sql += ', AVG("' + column.propertyName + '") as "' + column.propertyName + '"';
  //                   }
  //                 }
  //               }

  //               //create the last part of materialized view metrics_power_vm_1m_2
  //               if (index === 0 || (index === 1 && min5minutesInterval.includes(hwType))) {
  //                 sql += ' FROM metrics.' + entity.tableName + ' GROUP BY 1, item_id WITH NO DATA; ';
  //               } else {
  //                 sql += ' FROM metrics.' + entity.tableName + '_' + this.intervals[index - 1].label + '_' + (+idx) + ' GROUP BY 1, item_id WITH NO DATA; ';
  //               }

  //               //create the metrics_power_vm_1m_2 continuous aggregate
  //               await transactionalEntityManager.query(sql);
  //               this.winstonLogger.log('info', '[' + entity.tableName + '] [tmp] Created continuous aggregate');

  //               // edit the chunk interval for metrics_power_vm_1m_1
  //               // get the new materialized view table name as sourceTableNameNew e.g. _materialized_hypertable_860 in timescaledb internal schema
  //               sql = `select materialization_hypertable_schema, materialization_hypertable_name from timescaledb_information.continuous_aggregates where view_schema = 'metrics' AND view_name = '${entity.tableName}_${interval.label}_${idx}'`;
  //               const chunks = await transactionalEntityManager.query(sql);
  //               let sourceTableNameNew: string;
  //               if (chunks[0]['materialization_hypertable_schema'] && chunks[0]['materialization_hypertable_name']) {
  //                 sourceTableNameNew = `${chunks[0]['materialization_hypertable_name']}`;
  //                 sql = `SELECT set_chunk_time_interval('${chunks[0]['materialization_hypertable_schema']}.${chunks[0]['materialization_hypertable_name']}', ${interval.chunk_interval});`;
  //                 await transactionalEntityManager.query(sql);
  //                 this.winstonLogger.log('info', '[' + entity.tableName + '] [tmp] Edited chunk interval');
  //               }

  //               // policy to refresh the new materialized view metrics_power_vm_1m_1
  //               sql = `
  //                 SELECT add_continuous_aggregate_policy('metrics.${entity.tableName}_${interval.label}_${idx}',
  //                   start_offset => INTERVAL '${interval.start_offset}',
  //                   end_offset => ${interval.end_offset},
  //                   schedule_interval => INTERVAL '${interval.schedule_interval}');
  //               `;
  //               await transactionalEntityManager.query(sql);

  //               // data retention for the new materialized view metrics_power_vm_1m_1
  //               sql = `SELECT add_retention_policy('metrics.${entity.tableName}_${interval.label}_${idx}', INTERVAL '${interval.retention_policy}');`;
  //               await transactionalEntityManager.query(sql);
  //               this.winstonLogger.log('info', '[' + entity.tableName + '] [tmp] Created continuous aggregate retention policy');

  //               // compression for the new materialized view metrics_power_vm_1m_1
  //               if (interval.compress_after) {
  //                 sql = `ALTER MATERIALIZED VIEW metrics.${entity.tableName}_${interval.label}_${idx} set (timescaledb.compress = true);`;
  //                 await transactionalEntityManager.query(sql);

  //                 sql = `SELECT add_compression_policy('metrics.${entity.tableName}_${interval.label}_${idx}', compress_after=>'${interval.compress_after}'::interval);`;
  //                 await transactionalEntityManager.query(sql);
  //                 this.winstonLogger.log('info', '[' + entity.tableName + '] [tmp] Created compression');
  //               }

  //               // set materialized only to true for the new materialized view metrics_power_vm_1m_1
  //               if (interval.materialized) {
  //                 sql = `ALTER MATERIALIZED VIEW metrics.${entity.tableName}_${interval.label}_${idx} set (timescaledb.materialized_only = true);`;
  //                 await transactionalEntityManager.query(sql);
  //                 this.winstonLogger.log('info', '[' + entity.tableName + '] [tmp] Created materialized option');
  //               }

  //               //ok, now exists metrics_power_vm_1m_0 and metrics_power_vm_1m_1, or even metrics_power_vm_1m_2, metrics_power_vm_1m_3, metrics_power_vm_1m_4....

  //               //so how many of these views are there

  //               //the final sql_view command for metrics.power_vm_metrics_1m, complete it in a cycle through all 1m_0, 1m_1 etc. below
  //               let sql_view = `create or replace view metrics.${entity.tableName}_${interval.label} as select `;

  //               let first_mat_table: string;
  //               //create the new view command from 1m_0, 1m_1....
  //               for (let index_i = 0; index_i <= idx; index_i++) {
  //                 sql = `select materialization_hypertable_schema, materialization_hypertable_name from timescaledb_information.continuous_aggregates where view_schema = 'metrics' AND view_name = '${entity.tableName}_${interval.label}_${index_i}'`;
  //                 let test = await transactionalEntityManager.query(sql);
  //                 /*[
  // 0|backend         |   {
  // 0|backend         |     materialization_hypertable_schema: '_timescaledb_internal',
  // 0|backend         |     materialization_hypertable_name: '_materialized_hypertable_1928'
  // 0|backend         |   }
  // 0|backend         | ]*/
  //                 let materialization_hypertable_name = test[0].materialization_hypertable_name; //_materialize_hypertable_1928
  //                 let materialization_hypertable_schema = test[0].materialization_hypertable_schema; //_timescaledb_internal

  //                 sql = `select table_name, table_schema, column_name from INFORMATION_SCHEMA.COLUMNS where table_name = '${materialization_hypertable_name}'`; //_materialize_hypertable_1928

  //                 let metrics_in_materialized_hypertable = await transactionalEntityManager.query(sql);
  //                 /*
  //                 [
  // 0|backend         |   {
  // 0|backend         |     table_name: '_materialized_hypertable_1928',
  // 0|backend         |     table_schema: '_timescaledb_internal',
  // 0|backend         |     column_name: 'bucket'
  // 0|backend         |   },
  // 0|backend         |   {
  // 0|backend         |     table_name: '_materialized_hypertable_1928',
  // 0|backend         |     table_schema: '_timescaledb_internal',
  // 0|backend         |     column_name: 'item_id'
  // 0|backend         |   }
  //                 ]
  // */
  //                 //add bucket, itemid to the view definition
  //                 if (index_i == 0) {
  //                   first_mat_table = materialization_hypertable_name;
  //                   sql_view += ` ${materialization_hypertable_name}.bucket,
  //                                 ${materialization_hypertable_name}.item_id `;
  //                 }
  //                 //add all metrics from the specific _materialized_hypertable_1928 to the view definition
  //                 metrics_in_materialized_hypertable.forEach(element => {
  //                   if (!(element.column_name == "bucket" || element.column_name == "item_id")) {
  //                     sql_view += `, ${materialization_hypertable_name}."${element.column_name}" `;
  //                   }
  //                 });
  //                 /*
  //                 [
  // 0|backend         |   {
  // 0|backend         |     table_name: '_materialized_hypertable_1930',
  // 0|backend         |     table_schema: '_timescaledb_internal',
  // 0|backend         |     column_name: 'bucket'
  // 0|backend         |   },
  // 0|backend         |   {
  // 0|backend         |     table_name: '_materialized_hypertable_1930',
  // 0|backend         |     table_schema: '_timescaledb_internal',
  // 0|backend         |     column_name: 'item_id'
  // 0|backend         |   },
  // 0|backend         |   {
  // 0|backend         |     table_name: '_materialized_hypertable_1930',
  // 0|backend         |     table_schema: '_timescaledb_internal',
  // 0|backend         |     column_name: 'currentVirtualProcessors'
  // 0|backend         |   }
  // 0|backend         |
  //                 ]*/
  //               }

  //               for (let index_i = 0; index_i <= idx; index_i++) {

  //                 sql = `select materialization_hypertable_schema, materialization_hypertable_name from timescaledb_information.continuous_aggregates where view_schema = 'metrics' AND view_name = '${entity.tableName}_${interval.label}_${index_i}'`;
  //                 let test = await transactionalEntityManager.query(sql);
  //                 /*[
  // 0|backend         |   {
  // 0|backend         |     materialization_hypertable_schema: '_timescaledb_internal',
  // 0|backend         |     materialization_hypertable_name: '_materialized_hypertable_1928'
  // 0|backend         |   }
  // 0|backend         | ]*/
  //                 let materialization_hypertable_name = test[0].materialization_hypertable_name; //_materialize_hypertable_1928
  //                 let materialization_hypertable_schema = test[0].materialization_hypertable_schema; //_timescaledb_internal
  //                 if (index_i == 0) {
  //                   sql_view += ` FROM ${materialization_hypertable_schema}.${materialization_hypertable_name} `;
  //                 } else {
  //                   sql_view += `LEFT JOIN ${materialization_hypertable_schema}.${materialization_hypertable_name} ON ${materialization_hypertable_name}.item_id = ${first_mat_table}.item_id AND ${materialization_hypertable_name}.bucket = ${first_mat_table}.bucket `;
  //                 }
  //               }

  //               //delete the previous view
  //               await transactionalEntityManager.query(`drop view metrics.${entity.tableName}_${interval.label}`);

  //               //execute command for the new view definition
  //               await transactionalEntityManager.query(sql_view);
  //               //console.log(sql_view);


  //             }
  //           }
  //         });

  //       } catch (e) {
  //         console.error(e);
  //       }
  //     }
  //     //console.log("[reGenerate] end");
  //   }
}
