import { DatabaseHelper } from "@xormon/config/DatabaseHelper";
import { MigrationInterface, QueryRunner } from "typeorm";

export class DothillRemoveTable1712219695192 implements MigrationInterface {
  name = 'DothillRemoveTable1712219695192'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.deletePerfTable('metrics_dothill_port_type', queryRunner);
    await DatabaseHelper.deletePerfTable('metrics_dothill_port', queryRunner);
    await DatabaseHelper.deletePerfTable('metrics_dothill_fcport', queryRunner);
    await DatabaseHelper.deletePerfTable('metrics_dothill_iscsiport', queryRunner);
    await DatabaseHelper.deletePerfTable('metrics_dothill_sasport', queryRunner);
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    
  }
  
}