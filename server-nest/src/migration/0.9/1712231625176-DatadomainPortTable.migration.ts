import { DatabaseHelper } from "@xormon/config/DatabaseHelper";
import { MigrationInterface, QueryRunner } from "typeorm";

export class DatadomainPortTable1712231625176 implements MigrationInterface {
  name = 'DatadomainPortTable1712231625176'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.deletePerfTable('metrics_datadomain_port_type', queryRunner);
    await DatabaseHelper.deletePerfTable('metrics_datadomain_port', queryRunner);
    await DatabaseHelper.deletePerfTable('metrics_datadomain_tier', queryRunner);

  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    
  }
  
}