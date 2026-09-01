import { MigrationInterface, QueryRunner } from "typeorm";
import { DatabaseHelper } from "@xormon/config/DatabaseHelper";

export class _3parEfficiencyMetrics1732873496971 implements MigrationInterface {
  name = '_3parEfficiencyMetrics1732873496971'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_3par_device', 'tmp0', 'data_reduction_ratio', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_3par_device', 'tmp1', 'compaction_ratio', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_3par_device', 'tmp2', 'compression_ratio', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_3par_device', 'tmp3', 'dedupe_ratio', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_3par_tier', 'tmp0', 'data_reduction_ratio', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_3par_tier', 'tmp1', 'compaction_ratio', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_3par_tier', 'tmp2', 'compression_ratio', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_3par_tier', 'tmp3', 'dedupe_ratio', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_3par_pool', 'tmp0', 'data_reduction_ratio', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_3par_pool', 'tmp1', 'compaction_ratio', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_3par_pool', 'tmp2', 'compression_ratio', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_3par_pool', 'tmp3', 'dedupe_ratio', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_3par_volume', 'tmp0', 'compaction_ratio', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_3par_volume', 'tmp1', 'compression_ratio', queryRunner);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_3par_device', 'data_reduction_ratio', 'tmp0', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_3par_device', 'compaction_ratio', 'tmp1', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_3par_device', 'compression_ratio', 'tmp2', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_3par_device', 'dedupe_ratio', 'tmp3', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_3par_tier', 'data_reduction_ratio', 'tmp0', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_3par_tier', 'compaction_ratio', 'tmp1', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_3par_tier', 'compression_ratio', 'tmp2', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_3par_tier', 'dedupe_ratio', 'tmp3', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_3par_pool', 'data_reduction_ratio', 'tmp0', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_3par_pool', 'compaction_ratio', 'tmp1', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_3par_pool', 'compression_ratio', 'tmp2', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_3par_pool', 'dedupe_ratio', 'tmp3', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_3par_volume', 'compaction_ratio', 'tmp0', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_3par_volume', 'compression_ratio', 'tmp1', queryRunner);
  }

}