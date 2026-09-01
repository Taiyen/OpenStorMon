import { MigrationInterface, QueryRunner } from "typeorm";
import { DatabaseHelper } from "@xormon/config/DatabaseHelper";


export class VspgPoolPhysicalCapacityUsedPercentMetric1770196109194 implements MigrationInterface {
  name = 'VspgPoolPhysicalCapacityUsedPercentMetric1770196109194';


  public async up(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_vspg_pool', 'tmp1', 'physical_capacity_used_percent', queryRunner);

  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_vspg_pool', 'physical_capacity_used_percent', 'tmp1', queryRunner);
  }

}