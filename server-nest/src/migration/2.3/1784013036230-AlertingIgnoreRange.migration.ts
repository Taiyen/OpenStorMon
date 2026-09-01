import { MigrationInterface, QueryRunner } from "typeorm";

export class AlertingIgnoreRange1784013036230 implements MigrationInterface {
  name = 'AlertingIgnoreRange1784013036230'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE public.alerting
      ADD COLUMN IF NOT EXISTS ignore_start int4 NULL,
      ADD COLUMN IF NOT EXISTS ignore_end int4 NULL
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE public.alerting
      DROP COLUMN ignore_start,
      DROP COLUMN ignore_end
    `);
  }

}
