import { MigrationInterface, QueryRunner } from "typeorm";
import { DatabaseHelper } from "@xormon/config/DatabaseHelper";

export class OvirtDiskCapacityMetrics1776166158089 implements MigrationInterface {
  name = 'OvirtDiskCapacityMetrics1776166158089'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_ovirt_disk', 'tmp1', 'capacity_total', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_ovirt_disk', 'tmp2', 'capacity_free', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_ovirt_disk', 'tmp3', 'capacity_used_percent', queryRunner);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_ovirt_disk', 'capacity_total', 'tmp1', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_ovirt_disk', 'capacity_free', 'tmp2', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_ovirt_disk', 'capacity_used_percent', 'tmp3', queryRunner);
  }

}
