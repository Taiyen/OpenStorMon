import { DatabaseHelper } from "@xormon/config/DatabaseHelper";
import { MigrationInterface, QueryRunner } from "typeorm";

export class NutanixVolumeGroupMetrics1775117136974 implements MigrationInterface {
  name = "NutanixVolumeGroupMetrics1775117136974";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn("metrics_nutanix_volume_group", "tmp3", "total_io_bandwidth", queryRunner);
    await DatabaseHelper.renamePerfColumn("metrics_nutanix_volume_group", "tmp4", "read_io_latency", queryRunner);
    await DatabaseHelper.renamePerfColumn("metrics_nutanix_volume_group", "tmp5", "write_io_latency", queryRunner);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn("metrics_nutanix_volume_group", "total_io_bandwidth", "tmp3", queryRunner);
    await DatabaseHelper.renamePerfColumn("metrics_nutanix_volume_group", "read_io_latency", "tmp4", queryRunner);
    await DatabaseHelper.renamePerfColumn("metrics_nutanix_volume_group", "write_io_latency", "tmp5", queryRunner);
  }
}
