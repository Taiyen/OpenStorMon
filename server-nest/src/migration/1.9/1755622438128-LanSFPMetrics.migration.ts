import { MigrationInterface, QueryRunner } from "typeorm";
import { DatabaseHelper } from "@xormon/config/DatabaseHelper";

export class LanSFPMetrics1755622438128 implements MigrationInterface {
  name = 'LanSFPMetrics1755622438128'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_lancisco_physical', 'tmp4', 'sfp_power_out', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_lancisco_physical', 'tmp5', 'sfp_power_in',  queryRunner);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_lancisco_physical', 'sfp_power_out', 'tmp4', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_lancisco_physical', 'sfp_power_in',  'tmp5', queryRunner);
  }

}
