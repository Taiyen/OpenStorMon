import { DatabaseHelper } from "@xormon/config/DatabaseHelper";
import { MigrationInterface, QueryRunner } from "typeorm";

export class NutanixV4PerfMetrics1773836444000 implements MigrationInterface {
  name = "NutanixV4PerfMetrics1773836444000";

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Cluster
    await DatabaseHelper.renamePerfColumn("metrics_nutanix_cluster", "tmp0", "cpu_utilization_percent", queryRunner);
    await DatabaseHelper.renamePerfColumn("metrics_nutanix_cluster", "tmp1", "memory_usage", queryRunner);
    await DatabaseHelper.renamePerfColumn("metrics_nutanix_cluster", "tmp2", "memory_used", queryRunner);

    // Host
    await DatabaseHelper.renamePerfColumn("metrics_nutanix_host", "tmp3", "total_io", queryRunner);
    await DatabaseHelper.renamePerfColumn("metrics_nutanix_host", "tmp4", "read_io", queryRunner);
    await DatabaseHelper.renamePerfColumn("metrics_nutanix_host", "tmp5", "write_io", queryRunner);
    await DatabaseHelper.renamePerfColumn("metrics_nutanix_host", "tmp6", "total_io_bandwidth", queryRunner);
    await DatabaseHelper.renamePerfColumn("metrics_nutanix_host", "tmp7", "total_io_latency", queryRunner);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // Cluster
    await DatabaseHelper.renamePerfColumn("metrics_nutanix_cluster", "cpu_utilization_percent", "tmp0", queryRunner);
    await DatabaseHelper.renamePerfColumn("metrics_nutanix_cluster", "memory_usage", "tmp1", queryRunner);
    await DatabaseHelper.renamePerfColumn("metrics_nutanix_cluster", "memory_used", "tmp2", queryRunner);

    // Host
    await DatabaseHelper.renamePerfColumn("metrics_nutanix_host", "total_io", "tmp3", queryRunner);
    await DatabaseHelper.renamePerfColumn("metrics_nutanix_host", "read_io", "tmp4", queryRunner);
    await DatabaseHelper.renamePerfColumn("metrics_nutanix_host", "write_io", "tmp5", queryRunner);
    await DatabaseHelper.renamePerfColumn("metrics_nutanix_host", "total_io_bandwidth", "tmp6", queryRunner);
    await DatabaseHelper.renamePerfColumn("metrics_nutanix_host", "total_io_latency", "tmp7", queryRunner);
  }
}
