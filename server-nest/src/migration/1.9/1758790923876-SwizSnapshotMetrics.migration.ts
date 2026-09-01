import { MigrationInterface, QueryRunner } from "typeorm";
import { DatabaseHelper } from "@xormon/config/DatabaseHelper";

export class SwizSnapshotMetrics1758790923876 implements MigrationInterface {
  name = 'SwizSnapshotMetrics1758790923876'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_swiz_volume',       'tmp0', 'snapshot_capacity_used',         queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_swiz_volume_group', 'tmp0', 'snapshot_capacity_used',         queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_swiz_volume_group', 'tmp1', 'snapshot_capacity_allocated',        queryRunner);

  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_swiz_volume',       'snapshot_capacity_used',  'tmp0',         queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_swiz_volume_group', 'snapshot_capacity_used',  'tmp0',         queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_swiz_volume_group', 'snapshot_capacity_allocated', 'tmp1',         queryRunner);

  }
  
}
