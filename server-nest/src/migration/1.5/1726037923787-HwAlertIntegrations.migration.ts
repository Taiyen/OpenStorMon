import { MigrationInterface, QueryRunner } from "typeorm";

export class HwAlertIntegrations1726037923787 implements MigrationInterface {
  name = 'HwAlertIntegrations1726037923787'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE public.device_group_hw_alerting ADD COLUMN "integrations" jsonb NOT NULL DEFAULT '{}'::jsonb;
    `);
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE public.device_group_hw_alerting DROP COLUMN "integrations";
    `);
  }
}