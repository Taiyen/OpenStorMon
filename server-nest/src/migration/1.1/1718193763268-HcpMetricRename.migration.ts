import { DatabaseHelper } from "@xormon/config/DatabaseHelper";
import { MigrationInterface, QueryRunner } from "typeorm";

export class HcpMetricRename1718193763268 implements MigrationInterface {
  name = 'HcpMetricRename1718193763268'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_hcp_device', 'lun_util', 'lun_utilization', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_hcp_device', 'ingested', 'capacity_ingested', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_hcp_tenant', 'ingested', 'capacity_ingested', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_hcp_namespace', 'ingested', 'capacity_ingested', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_hcp_node', 'lun_util', 'lun_utilization', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_hcp_volume', 'lun_util', 'lun_utilization', queryRunner);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_hcp_device', 'lun_utilization', 'lun_util', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_hcp_device', 'capacity_ingested', 'ingested', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_hcp_tenant', 'capacity_ingested', 'ingested', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_hcp_namespace', 'capacity_ingested', 'ingested', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_hcp_node', 'lun_utilization', 'lun_util', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_hcp_volume', 'lun_utilization', 'lun_util', queryRunner);
  }
}