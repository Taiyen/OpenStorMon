import { MigrationInterface, QueryRunner } from "typeorm";

export class AlertingRunAtAndThresholdRename1781704759181 implements MigrationInterface {
  name = 'AlertingRunAtAndThresholdRename1781704759181';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE public.alerting ADD COLUMN "run_at" int4 NOT NULL DEFAULT 0;
      ALTER TABLE public.alerting RENAME COLUMN "days_to_treshold" TO "days_to_threshold";
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE public.alerting RENAME COLUMN "days_to_threshold" TO "days_to_treshold";
      ALTER TABLE public.alerting DROP COLUMN "run_at";
    `);
  }

}
