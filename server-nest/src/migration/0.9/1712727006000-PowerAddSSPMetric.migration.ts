import { MigrationInterface, QueryRunner } from "typeorm";
import { DatabaseHelper } from "@xormon/config/DatabaseHelper";

export class PowerAddSSPMetric1712727006000 implements MigrationInterface {
  name = 'PowerAddSSPMetric1712727006000'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_power_sharedstoragepool', 'tmp0', 'usedSpace', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_power_sharedstoragepool', 'tmp1', 'totalSpace', queryRunner);
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_power_sharedstoragepool', 'usedSpace', 'tmp0', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_power_sharedstoragepool', 'totalSpace', 'tmp1', queryRunner);
  }
  
}