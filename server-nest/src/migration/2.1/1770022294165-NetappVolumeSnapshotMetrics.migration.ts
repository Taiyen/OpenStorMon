import { MigrationInterface, QueryRunner } from "typeorm";
import { DatabaseHelper } from "@xormon/config/DatabaseHelper";

export class NetappVolumeSnapshotMetrics1770022294165 implements MigrationInterface {
  name = 'NetappVolumeSnapshotMetrics1770022294165'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_netapp_volume', 'tmp3', 'snapshot_capacity_used', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_netapp_volume', 'tmp4', 'snapshot_capacity_used_percent', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_netapp_volume', 'tmp5', 'snapshot_reserve_used_percent', queryRunner);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_netapp_volume', 'snapshot_capacity_used', 'tmp3', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_netapp_volume', 'snapshot_capacity_used_percent', 'tmp4', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_netapp_volume', 'snapshot_reserve_used_percent', 'tmp5', queryRunner);

  }

}
