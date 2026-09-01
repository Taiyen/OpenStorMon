import { MigrationInterface, QueryRunner } from "typeorm";
import { DatabaseHelper } from "@xormon/config/DatabaseHelper";

export class NetappCloudTierMetrics1770196152229 implements MigrationInterface {
  name = 'NetappCloudTierMetrics1770196152229'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_netapp_volume', 'tmp6', 'cloud_tier_used', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_netapp_pool', 'tmp3', 'cloud_storage_used', queryRunner);

  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_netapp_volume', 'cloud_tier_used', 'tmp6', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_netapp_pool', 'cloud_storage_used', 'tmp3', queryRunner);

  }

}
