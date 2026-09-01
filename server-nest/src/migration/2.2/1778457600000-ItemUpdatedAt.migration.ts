import { MigrationInterface, QueryRunner } from "typeorm";

export class ItemUpdatedAt1778457600000 implements MigrationInterface {
  name = 'ItemUpdatedAt1778457600000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE public.item_ips ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();
    `);
    await queryRunner.query(`
      ALTER TABLE public.item_interfaces ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE public.item_interfaces DROP COLUMN updated_at;`);
    await queryRunner.query(`ALTER TABLE public.item_ips DROP COLUMN updated_at;`);
  }
}
