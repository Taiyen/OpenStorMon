import { MigrationInterface, QueryRunner } from 'typeorm';

export class DropItemInterfaceUniqueConstraint1772701625107 implements MigrationInterface {
  name = 'DropItemInterfaceUniqueConstraint1772701625107';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE public.item_interfaces DROP CONSTRAINT IF EXISTS "UQ_b3eccd4bc371f6ccfba51775226";
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE public.item_interfaces ADD CONSTRAINT "UQ_b3eccd4bc371f6ccfba51775226" UNIQUE (interface_item_id);
    `);
  }
}
