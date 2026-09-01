import { MigrationInterface, QueryRunner } from "typeorm";
import { DatabaseHelper } from "@xormon/config/DatabaseHelper";

export class WindowsVMperc1713784007040 implements MigrationInterface {
  name = 'WindowsVMperc1713784007040'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
   await DatabaseHelper.renamePerfColumn('metrics_windows_vm', 'tmp0', 'cpu_usage_perc', queryRunner);    
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_windows_vm', 'cpu_usage_perc', 'tmp0', queryRunner);    
  }
  
}
