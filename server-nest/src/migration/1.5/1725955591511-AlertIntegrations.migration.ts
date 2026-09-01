import { MigrationInterface, QueryRunner } from "typeorm";

export class AlertIntegrations1725955591511 implements MigrationInterface {
  name = 'AlertIntegrations1725955591511'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE public.alerting ADD COLUMN "integrations" jsonb NOT NULL DEFAULT '{}'::jsonb;
    `);
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE public.alerting DROP COLUMN "integrations";
    `);
  }
  
}