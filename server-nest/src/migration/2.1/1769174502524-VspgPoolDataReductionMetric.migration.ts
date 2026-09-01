import { MigrationInterface, QueryRunner } from "typeorm";
import { DatabaseHelper } from "@xormon/config/DatabaseHelper";

export class VspgPoolDataReductionMetric1769174502524 implements MigrationInterface {
  name = 'VspgPoolDataReductionMetric1769174502524';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_vspg_pool', 'tmp0', 'data_reduction_percent', queryRunner);

  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_vspg_pool', 'data_reduction_percent', 'tmp0', queryRunner);
  }

}