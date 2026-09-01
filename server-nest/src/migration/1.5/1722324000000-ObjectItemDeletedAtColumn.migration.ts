import { MigrationInterface, QueryRunner } from "typeorm";

export class ObjectItemDeletedAtColumn1722324000000 implements MigrationInterface {
  name = 'ObjectItemDeletedAtColumn1722324000000'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE public.object_items 
      ADD COLUMN deleted_at TIMESTAMPTZ DEFAULT null;
    `);
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE public.object_items 
      DROP COLUMN IF EXISTS deleted_at;
   `);
  }
}
