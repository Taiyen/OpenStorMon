import { DatabaseHelper } from "@xormon/config/DatabaseHelper";
import { MigrationInterface, QueryRunner } from "typeorm";

export class NutanixNetworkMetrics1788700000000 implements MigrationInterface {
  name = 'NutanixNetworkMetrics1788700000000'

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Host network throughput (bytes/s), derived from the legacy
    // hypervisor_num_{received,transmitted}_bytes counters. The primary
    // metrics_nutanix_host table has no spare tmp slots, so these live in the
    // metrics_nutanix_host_1 overflow table.
    await DatabaseHelper.renamePerfColumn('metrics_nutanix_host_1', 'tmp0', 'received', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_nutanix_host_1', 'tmp1', 'transmitted', queryRunner);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_nutanix_host_1', 'received', 'tmp0', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_nutanix_host_1', 'transmitted', 'tmp1', queryRunner);
  }

}
