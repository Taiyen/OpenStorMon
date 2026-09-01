import { MigrationInterface, QueryRunner } from "typeorm";
import { DatabaseHelper } from "@xormon/config/DatabaseHelper";

export class NetappVolumeInodePercent1770976399991 implements MigrationInterface {
  name = 'NetappVolumeInodePercent1770976399991'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_netapp_volume', 'tmp7', 'inodes_allocated_percent', queryRunner);

  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_netapp_volume', 'inodes_allocated_percent', 'tmp7', queryRunner);

  }

}
