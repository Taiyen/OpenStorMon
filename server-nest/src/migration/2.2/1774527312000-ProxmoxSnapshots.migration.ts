import { MigrationInterface, QueryRunner } from "typeorm";
import { DatabaseHelper } from "@xormon/config/DatabaseHelper";

export class ProxmoxSnapshots1774527312000 implements MigrationInterface {
  name = 'ProxmoxSnapshots1774527312000'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn("metrics_proxmox_vm", "tmp6", "snapshot_count", queryRunner);
    await DatabaseHelper.renamePerfColumn("metrics_proxmox_lxc", "tmp6", "snapshot_count", queryRunner);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn("metrics_proxmox_vm", "snapshot_count", "tmp6", queryRunner);
    await DatabaseHelper.renamePerfColumn("metrics_proxmox_lxc", "snapshot_count", "tmp6", queryRunner);
  }

}
