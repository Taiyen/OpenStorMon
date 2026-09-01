import { MigrationInterface, QueryRunner } from "typeorm";
import { DatabaseHelper } from "@xormon/config/DatabaseHelper";

export class WindowsVmMemPercMetric1767603712313 implements MigrationInterface {
  name = 'WindowsVmMemPercMetric1767603712313'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_windows_vm', 'tmp1', 'memory_usage_perc', queryRunner);    
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_windows_vm', 'memory_usage_perc', 'tmp1', queryRunner);    
  }
  
}

