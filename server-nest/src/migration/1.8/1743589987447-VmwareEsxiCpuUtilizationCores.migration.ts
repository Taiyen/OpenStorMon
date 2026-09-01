import { MigrationInterface, QueryRunner } from "typeorm";
import { DatabaseHelper } from "@xormon/config/DatabaseHelper";

export class VmwareEsxiCpuUtilizationCores1743589987447 implements MigrationInterface {
  name = 'VmwareEsxiCpuUtilizationCores1743589987447'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_vmware_esxi', 'tmp0', 'cpu_utilization_cores', queryRunner);
	  await DatabaseHelper.renamePerfColumn('metrics_vmware_esxi', 'tmp1', 'cpu_total_cores', queryRunner);
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_vmware_esxi', 'cpu_utilization_cores', 'tmp0', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_vmware_esxi', 'cpu_total_cores', 'tmp1', queryRunner);
  }
}
