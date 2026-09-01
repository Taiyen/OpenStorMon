import { TableGenerator } from "@xormon/service/metrics/TableGenerator";
import { MigrationInterface, QueryRunner } from "typeorm";

export class SeparateInterval1754383326011 implements MigrationInterface {
  name = 'SeparateInterval1754383326011'

  public async up(queryRunner: QueryRunner): Promise<void> {

    const newInterval = '_20m';

    const tables = await queryRunner.query(`
      SELECT table_name FROM information_schema.tables WHERE table_schema='metrics' and table_name like '%_1h'
    `);
    const finishedTables = await queryRunner.query(`
      SELECT table_name FROM information_schema.tables WHERE table_schema='metrics' and table_name like '%_20m'
    `);

    let queue: string[] = [];

    for (const table of tables) {

      if (finishedTables.find(t => t.table_name === table.table_name.replace('_1h', newInterval))) {
        continue; // Skip if the 20m table already exists
      }

      const tableName = table.table_name.replace('_1h', '');
      const entity = queryRunner.manager.connection.entityMetadatas.find(e => e.tableName === tableName);
      if (!entity) {
        console.warn(`Entity for table ${tableName} not found, skipping...`);
        continue;
      }
      await TableGenerator.createContinuousAggregationTable(queryRunner.manager, entity, TableGenerator.separeteIntervals.find(i => "_" + i.label === newInterval), undefined, false, undefined, undefined, TableGenerator.intervals.findIndex(i => i.label === '5m'), true);

      queue.push(`
        CALL refresh_continuous_aggregate('metrics.${tableName}${newInterval}', NULL, NULL);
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
    `)
  }

  public async down(queryRunner: QueryRunner): Promise<void> { }

}