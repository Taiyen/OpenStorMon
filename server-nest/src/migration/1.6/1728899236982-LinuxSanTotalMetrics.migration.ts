import { MigrationInterface, QueryRunner } from "typeorm";
import { DatabaseHelper } from "@xormon/config/DatabaseHelper";

export class LinuxSanTotalMetrics1728899236982 implements MigrationInterface {
  name = 'LinuxSanTotalMetrics1728899236982'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_linux_server', 'tmp6', 'san_received_bytes', queryRunner);
	await DatabaseHelper.renamePerfColumn('metrics_linux_server', 'tmp7', 'san_send_bytes', queryRunner);    
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_linux_server', 'san_received_bytes', 'tmp6', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_linux_server', 'san_send_bytes', 'tmp7', queryRunner);
  }
  
}
