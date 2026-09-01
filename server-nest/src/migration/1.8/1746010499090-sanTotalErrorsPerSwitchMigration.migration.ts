import { MigrationInterface, QueryRunner } from "typeorm";
import { DatabaseHelper } from "@xormon/config/DatabaseHelper";

export class sanTotalErrorsPerSwitchMigration1746010499090 implements MigrationInterface {
  name = 'sanTotalErrorsPerSwitchMigration1746010499090'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_sanbrcd_device', 'tmp0', 'total_errors', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_sannav_device', 'tmp0', 'total_errors', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_sancisco_device', 'tmp2', 'total_errors', queryRunner);
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_sanbrcd_device', 'total_errors', 'tmp0', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_sannav_device', 'total_errors', 'tmp0', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_sancisco_device', 'total_errors', 'tmp2', queryRunner);
  }
  
}
