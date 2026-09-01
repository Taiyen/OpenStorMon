import { MigrationInterface, QueryRunner } from "typeorm";

export class ReporterItemOverview1718281940000 implements MigrationInterface {
  name =    'ReporterItemOverview1718281940000'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      alter type report_item_format_enum add value 'predefined';
      alter type report_item_type_enum add value 'overview';
    `);

  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    
  }
  
}