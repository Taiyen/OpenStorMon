import { MigrationInterface, QueryRunner } from "typeorm";

export class PredictiveAlerting1779973323000 implements MigrationInterface {
  name = 'PredictiveAlerting1779973323000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE public.alerting ADD COLUMN "predictive_model" varchar NULL;
      ALTER TABLE public.alerting ADD COLUMN "days_to_treshold" int4 NULL;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE public.alerting DROP COLUMN "predictive_model";
      ALTER TABLE public.alerting DROP COLUMN "days_to_treshold";
    `);
  }

}