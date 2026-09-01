import { MigrationInterface, QueryRunner } from "typeorm";

export class AlertingGroupDisable1714979383029 implements MigrationInterface {
  name = 'AlertingGroupDisable1714979383029'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE public.alerting_groups ADD COLUMN "disabled" BOOLEAN NOT NULL DEFAULT FALSE;
    `);
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE public.alerting_groups DROP COLUMN "disabled";
    `);
  }
  
}