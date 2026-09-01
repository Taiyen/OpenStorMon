import { DatabaseHelper } from "@xormon/config/DatabaseHelper";
import { TableGenerator } from "@xormon/service/metrics/TableGenerator";
import { MigrationInterface, QueryRunner } from "typeorm";

export class WindowsPerfTableFix1714719333725 implements MigrationInterface {
  name = 'WindowsPerfTableFix1714719333725'

  public async up(queryRunner: QueryRunner): Promise<void> {

    const tables = [
      'metrics_windows_vm',
      'metrics_windows_server',
      'metrics_windows_cluster',
      'metrics_windows_job',
      'metrics_windows_fixed_disk'
    ];
    for (const table of tables) {
      if (queryRunner.hasTable(`metrics.${table}`)) {
        await DatabaseHelper.deletePerfTable(table, queryRunner)
        const entity = queryRunner.connection.entityMetadatas.find(e => e.tableName === table);
        if (entity) {
          await TableGenerator.createPerformanceTableFromEntity(entity);
        }
      }
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> { }

}