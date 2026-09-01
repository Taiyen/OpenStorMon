import { MigrationInterface, QueryRunner } from "typeorm";
import { DatabaseHelper } from "@xormon/config/DatabaseHelper";

export class VmwareVmCpuCostop1743150776905 implements MigrationInterface {
  name = 'VmwareVmCpuCostop1743150776905'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
	await DatabaseHelper.renamePerfColumn('metrics_vmware_vm', 'tmp0', 'cpu_costop_sec', queryRunner);
	await DatabaseHelper.renamePerfColumn('metrics_vmware_vm', 'tmp1', 'cpu_costop_percent', queryRunner);
    
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_vmware_vm', 'cpu_costop_sec', 'tmp0', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_vmware_vm', 'cpu_costop_percent', 'tmp1', queryRunner);

  }
  
}
