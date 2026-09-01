import { MigrationInterface, QueryRunner } from "typeorm";

export class AlertHistoryRetention1730285751483 implements MigrationInterface {
  name = 'AlertHistoryRetention1730285751483'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DELETE FROM public.settings WHERE key in ('ALERTING_HISTORY_RETENTION')`);
    await queryRunner.query(`INSERT INTO public.settings (key, value) VALUES ('ALERTING_HISTORY_RETENTION', 14)`);
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DELETE FROM public.settings WHERE key in ('ALERTING_HISTORY_RETENTION')`);
  }
  
}