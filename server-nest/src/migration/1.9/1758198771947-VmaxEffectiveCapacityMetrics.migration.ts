import { MigrationInterface, QueryRunner } from "typeorm";
import { DatabaseHelper } from "@xormon/config/DatabaseHelper";

export class VmaxEffectiveCapacityMetrics1758198771947 implements MigrationInterface {
  name = 'VmaxEffectiveCapacityMetrics1758198771947'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_vmax_pool', 'tmp0', 'effective_capacity_total',         queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_vmax_pool', 'tmp1', 'effective_capacity_free',          queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_vmax_pool', 'tmp2', 'effective_capacity_used',          queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_vmax_pool', 'tmp3', 'effective_capacity_used_percent',  queryRunner);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_vmax_pool', 'effective_capacity_total',        'tmp0',  queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_vmax_pool', 'effective_capacity_free',         'tmp1',  queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_vmax_pool', 'effective_capacity_used',         'tmp2',  queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_vmax_pool', 'effective_capacity_used_percent', 'tmp3',  queryRunner);
  }

}
