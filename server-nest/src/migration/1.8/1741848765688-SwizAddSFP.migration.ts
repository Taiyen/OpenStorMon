import { MigrationInterface, QueryRunner } from "typeorm";
import { DatabaseHelper } from "@xormon/config/DatabaseHelper";

export class SwizAddSFP1741848765688 implements MigrationInterface {
  name = 'SwizAddSFP1741848765688'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_swiz_port', 'tmp0', 'sfp_power_tx', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_swiz_port', 'tmp1', 'sfp_power_rx', queryRunner);
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_swiz_port', 'sfp_power_tx', 'tmp0', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_swiz_port', 'sfp_power_rx', 'tmp1', queryRunner);
  }
  
}
