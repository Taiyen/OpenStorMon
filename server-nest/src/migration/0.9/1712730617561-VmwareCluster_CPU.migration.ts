import { MigrationInterface, QueryRunner } from "typeorm";
import { DatabaseHelper } from "@xormon/config/DatabaseHelper";

export class VmwareCluster_CPU1712730617561 implements MigrationInterface {
  name = 'VmwareCluster_CPU1712730617561'

  public async up(queryRunner: QueryRunner): Promise<void> {
	await DatabaseHelper.renamePerfColumn('metrics_vmware_cluster', 'tmp0', 'cpu_utilization_cores', queryRunner);
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_vmware_cluster', 'cpu_utilization_cores', 'tmp0', queryRunner);   
  }
}
