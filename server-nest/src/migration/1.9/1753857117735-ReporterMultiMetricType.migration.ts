import { MigrationInterface, QueryRunner } from "typeorm";

export class ReporterMultiMetricType1753857117735 implements MigrationInterface {
  name = 'ReporterMultiMetricType1753857117735'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TYPE public.report_item_type_enum ADD VALUE IF NOT EXISTS 'custom_table'`); 
    await queryRunner.query(`ALTER TYPE public.report_item_type_enum ADD VALUE IF NOT EXISTS 'multi_metric'`);
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    
  }
  
}