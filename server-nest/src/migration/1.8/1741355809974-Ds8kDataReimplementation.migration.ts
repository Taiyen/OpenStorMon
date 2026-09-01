import { DatabaseHelper } from "@xormon/config/DatabaseHelper";
import { MigrationInterface, QueryRunner } from "typeorm";

export class Ds8kDataReimplementation1741355809974 implements MigrationInterface {
  name = 'Ds8kDataReimplementation1741355809974'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    const deleteitems = `DELETE FROM object_items WHERE hw_type = 'ds8k' AND subsystem IN ('volume', 'extent')`;
    await queryRunner.query(deleteitems);
    await DatabaseHelper.deletePerfTable('metrics_ds8k_volume', queryRunner);
    
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    
  }
  
}