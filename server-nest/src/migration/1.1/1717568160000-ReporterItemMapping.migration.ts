import { MigrationInterface, QueryRunner } from "typeorm";

export class ReporterItemMapping1717568160000 implements MigrationInterface {
  name = 'ReporterItemMapping1717568160000'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      alter type report_item_type_enum add value 'mapping';
    `);

  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    
  }
  
}