import { MigrationInterface, QueryRunner } from "typeorm";
import { DatabaseHelper } from "@xormon/config/DatabaseHelper";

export class VmwareVmMemoryTotal1747398692781 implements MigrationInterface {
  name = 'VmwareVmMemoryTotal1747398692781'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_vmware_vm', 'tmp1', 'memory_total', queryRunner);    
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_vmware_vm', 'memory_total', 'tmp1', queryRunner);
  }
  
}
