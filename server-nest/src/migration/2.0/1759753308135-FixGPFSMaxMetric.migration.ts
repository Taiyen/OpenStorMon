import { MigrationInterface, QueryRunner } from "typeorm";
import { TableGenerator } from "@xormon/service/metrics/TableGenerator";

export class FixGPFSMaxMetric1759753308135 implements MigrationInterface {
  name = 'FixGPFSMaxMetric1759753308135'

  public async up(queryRunner: QueryRunner): Promise<void> {
    const tablesToFix = [
      'metrics_ceph_mds',
      'metrics_gpfs_filesystem',
      'metrics_gpfs_filesystemset',
      'metrics_ibmtsm_drive',
      'metrics_ibmtsm_pool',
    ];

    const tables:{table_name: string}[] = await queryRunner.query(`
      SELECT table_name FROM information_schema.tables WHERE table_schema='metrics' and table_name IN (${tablesToFix.map(t => `'${t}_20m'`).join(', ')})
    `);

    let queue: string[] = [];

    for (const table of tablesToFix) {
      if (tables.find(t => t.table_name === table + '_20m') === undefined) {
        continue;
      }

      const entity = queryRunner.manager.connection.entityMetadatas.find(e => e.tableName === table);
      if (!entity) {
        console.warn(`Entity for table ${table} not found, skipping...`);
        continue;
      }

      // drop old 20m table
      await queryRunner.query(`
        DROP MATERIALIZED VIEW IF EXISTS metrics.${table}_20m CASCADE;
      `);

      await TableGenerator.createContinuousAggregationTable(queryRunner.manager, entity, TableGenerator.separeteIntervals.find(i => "_" + i.label === "_20m"), undefined, false, undefined, undefined, TableGenerator.intervals.findIndex(i => i.label === '5m'), true);

      queue.push(`
        CALL refresh_continuous_aggregate('metrics.${table}_20m', NULL, NULL);
      `);
    }

    try {
      const pm2 = require('pm2');
      await new Promise((resolve, reject) => {
        pm2.stop('tasks-server', (err) => {
          if (err) {
            reject(err);
          } else {
            resolve(true);
          }
        });
      });

    } catch (error) {
      console.error('Failed to stop tasks-server via PM2:', error);
      console.error("This might fail if you are doing first app install or docker version upgrade.");
    }

    // add to queue
    await queryRunner.query(`
      INSERT INTO queue.task_queue (type, payload, status, number_of_items, priority)
      VALUES ('sql_commands', '${JSON.stringify({ "sqlCommands": queue }).replaceAll("'", "''")}', 'pending', 1, 16)
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {

  }

}