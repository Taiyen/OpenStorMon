import { DatabaseHelper } from "@xormon/config/DatabaseHelper";
import { MigrationInterface, QueryRunner } from "typeorm";

export class DothillPortTable1712148006998 implements MigrationInterface {
  name = 'DothillPortTable1712148006998'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.deletePerfTable('metrics_dothill_port_type', queryRunner);
    await DatabaseHelper.deletePerfTable('metrics_dothill_port', queryRunner);

  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    
  }
  
}