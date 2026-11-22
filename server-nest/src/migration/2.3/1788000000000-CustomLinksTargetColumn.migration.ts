import { MigrationInterface, QueryRunner } from "typeorm";

export class CustomLinksTargetColumn1788000000000 implements MigrationInterface {
  name = 'CustomLinksTargetColumn1788000000000'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE public.custom_links
      ADD COLUMN IF NOT EXISTS target boolean DEFAULT false NOT NULL
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE public.custom_links
      DROP COLUMN target
    `);
  }
}
