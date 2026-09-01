import { MigrationInterface, QueryRunner } from "typeorm";
import { DatabaseHelper } from "@xormon/config/DatabaseHelper";

export class LinuxPowerFramesIOPS_in_to_IOPS_write1719311482331 implements MigrationInterface {
  name = 'LinuxPowerFramesIOPS_in_to_IOPS_write1719311482331'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_linux_san', 'iops_in', 'iops_write', queryRunner);
	await DatabaseHelper.renamePerfColumn('metrics_linux_san', 'iops_out', 'iops_read', queryRunner);
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_linux_san', 'iops_write', 'iops_in', queryRunner);
	await DatabaseHelper.renamePerfColumn('metrics_linux_san', 'iops_read', 'iops_out', queryRunner);
  }
  
}

