import { MigrationInterface, QueryRunner } from "typeorm";
import { DatabaseHelper } from "@xormon/config/DatabaseHelper";

export class RevertVmwareVmCostop1744800801033 implements MigrationInterface {
  name = 'RevertVmwareVmCostop1744800801033'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_vmware_vm', 'cpu_costop_sec', 'tmp1', queryRunner);
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_vmware_vm', 'tmp1', 'cpu_costop_sec', queryRunner);
  }
}