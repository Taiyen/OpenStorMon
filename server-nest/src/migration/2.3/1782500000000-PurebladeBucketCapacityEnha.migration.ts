import { MigrationInterface, QueryRunner } from "typeorm";
import { DatabaseHelper } from "@xormon/config/DatabaseHelper";

export class PurebladeBucketCapacityEnha1782500000000 implements MigrationInterface {
  name = 'PurebladeBucketCapacityEnha1782500000000'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_pureblade_bucket', 'quota', 'capacity_total', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_pureblade_bucket', 'tmp0', 'physical_capacity_used', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_pureblade_bucket', 'tmp1', 'virtual_capacity_used', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_pureblade_bucket', 'tmp2', 'snapshot_capacity_used', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_pureblade_bucket', 'tmp3', 'data_reduction_ratio', queryRunner);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_pureblade_bucket', 'capacity_total', 'quota', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_pureblade_bucket', 'physical_capacity_used', 'tmp0', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_pureblade_bucket', 'virtual_capacity_used', 'tmp1', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_pureblade_bucket', 'snapshot_capacity_used', 'tmp2', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_pureblade_bucket', 'data_reduction_ratio', 'tmp3', queryRunner);
  }
}
