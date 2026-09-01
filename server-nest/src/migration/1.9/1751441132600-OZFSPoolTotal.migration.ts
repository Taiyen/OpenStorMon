import { MigrationInterface, QueryRunner } from "typeorm";
import { DatabaseHelper } from "@xormon/config/DatabaseHelper";

export class OZFSPoolTotal1751441132600 implements MigrationInterface {
  name = 'OZFSPoolTotal1751441132600'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
            await DatabaseHelper.renamePerfColumn('metrics_oraclezfs_pool', 'tmp0', 'capacity_total', queryRunner);
    
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
            await DatabaseHelper.renamePerfColumn('metrics_oraclezfs_pool', 'capacity_total', 'tmp0', queryRunner);
    
  }
  
}