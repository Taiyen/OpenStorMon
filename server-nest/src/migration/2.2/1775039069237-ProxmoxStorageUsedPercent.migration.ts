import { MigrationInterface, QueryRunner } from "typeorm";
import { DatabaseHelper } from "@xormon/config/DatabaseHelper";

export class ProxmoxStorageUsedPercent1775039069237 implements MigrationInterface {
  name = 'ProxmoxStorageUsedPercent1775039069237'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_proxmox_storage', 'tmp0', 'used_percent', queryRunner);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_proxmox_storage', 'used_percent', 'tmp0', queryRunner);
  }

}
