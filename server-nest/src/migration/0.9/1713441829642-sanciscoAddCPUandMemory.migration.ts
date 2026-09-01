import { MigrationInterface, QueryRunner } from "typeorm";
import { DatabaseHelper } from "@xormon/config/DatabaseHelper";

export class sanciscoAddCPUandMemory1713441829642 implements MigrationInterface {
  name = 'sanciscoAddCPUandMemory1713441829642'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_sancisco_device', 'tmp0', 'cpu_system', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_sancisco_device', 'tmp1', 'memory_used_percent', queryRunner);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_sancisco_device', 'cpu_system', 'tmp0', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_sancisco_device', 'memory_used_percent', 'tmp1', queryRunner);
  }
  
}
