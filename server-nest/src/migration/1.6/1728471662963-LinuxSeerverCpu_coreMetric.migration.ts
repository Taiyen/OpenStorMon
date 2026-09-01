import { MigrationInterface, QueryRunner } from "typeorm";
import { DatabaseHelper } from "@xormon/config/DatabaseHelper";

export class LinuxSeerverCpu_coreMetric1728471662963 implements MigrationInterface {
  name = 'LinuxSeerverCpu_coreMetric1728471662963'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
	await DatabaseHelper.renamePerfColumn('metrics_linux_server', 'tmp5', 'cpu_core', queryRunner);    
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_linux_server', 'cpu_core', 'tmp5', queryRunner);
  }
  
}
