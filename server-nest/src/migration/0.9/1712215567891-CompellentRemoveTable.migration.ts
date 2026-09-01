import { DatabaseHelper } from "@xormon/config/DatabaseHelper";
import { MigrationInterface, QueryRunner } from "typeorm";

export class CompellentRemoveTable1712215567891 implements MigrationInterface {
  name = 'CompellentRemoveTable1712215567891'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.deletePerfTable('metrics_compellent_port_type', queryRunner);
    await DatabaseHelper.deletePerfTable('metrics_compellent_port', queryRunner);
    
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    
  }
  
}