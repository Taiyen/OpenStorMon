import { DatabaseHelper } from "@xormon/config/DatabaseHelper";
import { MigrationInterface, QueryRunner } from "typeorm";

export class NutanixCapacityPercent1779000000000 implements MigrationInterface {
  name = 'NutanixCapacityPercent1779000000000'

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Storage pool / storage container: promote tmp slots to capacity metrics
    for (const table of ['metrics_nutanix_storage_pool', 'metrics_nutanix_storage_container']) {
      await DatabaseHelper.renamePerfColumn(table, 'tmp0', 'capacity_used', queryRunner);
      await DatabaseHelper.renamePerfColumn(table, 'tmp1', 'capacity_free', queryRunner);
      await DatabaseHelper.renamePerfColumn(table, 'tmp2', 'capacity_total', queryRunner);
      await DatabaseHelper.renamePerfColumn(table, 'tmp3', 'capacity_used_percent', queryRunner);
    }

    // Cluster: capacity + SSD capacity usage percent
    await DatabaseHelper.renamePerfColumn('metrics_nutanix_cluster', 'tmp3', 'capacity_used_percent', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_nutanix_cluster', 'tmp4', 'ssd_capacity_used_percent', queryRunner);

    // Disk: capacity usage percent
    await DatabaseHelper.renamePerfColumn('metrics_nutanix_disk', 'tmp3', 'capacity_used_percent', queryRunner);

    // Volume group: capacity usage percent
    await DatabaseHelper.renamePerfColumn('metrics_nutanix_volume_group', 'tmp6', 'capacity_used_percent', queryRunner);

    // Host has no spare tmp slots — capacity_used_percent lives in the new
    // metrics_nutanix_host_1 overflow table, auto-created by the table generator.
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const table of ['metrics_nutanix_storage_pool', 'metrics_nutanix_storage_container']) {
      await DatabaseHelper.renamePerfColumn(table, 'capacity_used', 'tmp0', queryRunner);
      await DatabaseHelper.renamePerfColumn(table, 'capacity_free', 'tmp1', queryRunner);
      await DatabaseHelper.renamePerfColumn(table, 'capacity_total', 'tmp2', queryRunner);
      await DatabaseHelper.renamePerfColumn(table, 'capacity_used_percent', 'tmp3', queryRunner);
    }

    await DatabaseHelper.renamePerfColumn('metrics_nutanix_cluster', 'capacity_used_percent', 'tmp3', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_nutanix_cluster', 'ssd_capacity_used_percent', 'tmp4', queryRunner);

    await DatabaseHelper.renamePerfColumn('metrics_nutanix_disk', 'capacity_used_percent', 'tmp3', queryRunner);

    await DatabaseHelper.renamePerfColumn('metrics_nutanix_volume_group', 'capacity_used_percent', 'tmp6', queryRunner);
  }

}
