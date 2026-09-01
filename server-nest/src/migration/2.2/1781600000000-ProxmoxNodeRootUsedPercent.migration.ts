import { MigrationInterface, QueryRunner } from "typeorm";
import { DatabaseHelper } from "@xormon/config/DatabaseHelper";

export class ProxmoxNodeRootUsedPercent1781600000000 implements MigrationInterface {
  name = 'ProxmoxNodeRootUsedPercent1781600000000'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_proxmox_node_1', 'tmp0', 'rootused_percent', queryRunner);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_proxmox_node_1', 'rootused_percent', 'tmp0', queryRunner);
  }

}
