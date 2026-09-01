import { MigrationInterface, QueryRunner } from "typeorm";
import { DatabaseHelper } from "@xormon/config/DatabaseHelper";

export class VmwareCluster_CPU_total1712755689410 implements MigrationInterface {
  name = 'VmwareCluster_CPU_total1712755689410'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
   await DatabaseHelper.renamePerfColumn('metrics_vmware_cluster', 'tmp1', 'total_cluster_cores', queryRunner); 
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_vmware_cluster', 'total_cluster_cores', 'tmp1', queryRunner);
  }
  
}
