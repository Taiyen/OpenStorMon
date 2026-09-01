import { MigrationInterface, QueryRunner } from "typeorm";

export class AlertingOverUnder1740730329478 implements MigrationInterface {
  name = 'AlertingOverUnder1740730329478'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE public.alerting ADD COLUMN "limit_greater_than" BOOLEAN NOT NULL DEFAULT TRUE;
    `);
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE public.alerting DROP COLUMN "limit_greater_than";
    `);
  }
  
}