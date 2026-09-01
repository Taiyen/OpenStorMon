import { DatabaseHelper } from "@xormon/config/DatabaseHelper";
import { MigrationInterface, QueryRunner } from "typeorm";

export class NutanixCapacity1728385413078 implements MigrationInterface {
  name = 'NutanixCapacity1728385413078'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_nutanix_host', 'tmp0', 'capacity_used', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_nutanix_host', 'tmp1', 'capacity_free', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_nutanix_host', 'tmp2', 'capacity_total', queryRunner);

    await DatabaseHelper.renamePerfColumn('metrics_nutanix_disk', 'tmp0', 'capacity_used', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_nutanix_disk', 'tmp1', 'capacity_free', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_nutanix_disk', 'tmp2', 'capacity_total', queryRunner);
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_nutanix_host', 'capacity_used', 'tmp0', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_nutanix_host', 'capacity_free', 'tmp1', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_nutanix_host', 'capacity_total', 'tmp2', queryRunner);

    await DatabaseHelper.renamePerfColumn('metrics_nutanix_disk', 'capacity_used', 'tmp0', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_nutanix_disk', 'capacity_free', 'tmp1', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_nutanix_disk', 'capacity_total', 'tmp2', queryRunner);
  }
  
}