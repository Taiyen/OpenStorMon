import { MigrationInterface, QueryRunner } from "typeorm";
import { DatabaseHelper } from "@xormon/config/DatabaseHelper";
import { TableGenerator } from "@xormon/service/metrics/TableGenerator";

export class AS400ServerEntityDrop1766406885104 implements MigrationInterface {
  name = 'AS400ServerEntityDrop1766406885104';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const result = await queryRunner.query(`
      SELECT column_name, udt_name, data_type
      FROM information_schema.columns
      WHERE table_schema = 'metrics'
        AND table_name   = 'metrics_as400_server';
      `);
    const rows = ["active_jobs_in_system", "active_threads_in_system", "jobs_in_system"];
    if (await queryRunner.hasTable(`metrics.metrics_as400_server`)) {
      let drop = false;
      for (const row of rows) {
        const r = result.find(r => r.column_name === row);
        if (r) {
          if (r.data_type !== 'real' && r.udt_name !== 'float4') {
            drop = true;
          }
        }
      }

      if (drop) {
        await DatabaseHelper.deletePerfTable(`metrics_as400_server`, queryRunner);
        const entity = queryRunner.connection.entityMetadatas.find(e => e.tableName === `metrics_as400_server`);
        if (entity) {
          await TableGenerator.createPerformanceTableFromEntity(entity);
        }
      }
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {

  }

}