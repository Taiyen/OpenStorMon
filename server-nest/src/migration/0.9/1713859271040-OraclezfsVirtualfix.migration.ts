import { MigrationInterface, QueryRunner } from "typeorm";
import { DatabaseHelper } from "@xormon/config/DatabaseHelper";

export class OraclezfsVirtualfix1713859271040 implements MigrationInterface {
  name = 'OraclezfsVirtualfix1713859271040'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
   await DatabaseHelper.renamePerfColumn('metrics_oraclezfs_pool', 'capacity_oversubs', 'virtual_capacity_total', queryRunner);    
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_oraclezfs_pool', 'virtual_capacity_total', 'capacity_oversubs', queryRunner);    
  }
  
}
