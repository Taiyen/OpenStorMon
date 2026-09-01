import { MigrationInterface, QueryRunner } from "typeorm";

export class ItemRelationsDeletedAtColumn1722324000000 implements MigrationInterface {
  name = 'ItemRelationsDeletedAtColumn1722324000000'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE public.item_relations 
      DROP COLUMN IF EXISTS deleted_at;
   `);

    await queryRunner.query(`
      ALTER TABLE public.item_relations 
      ADD COLUMN deleted_at TIMESTAMPTZ DEFAULT null;
    `);
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE public.item_relations 
      DROP COLUMN IF EXISTS deleted_at;
   `);
  }
}
