import { MigrationInterface, QueryRunner } from "typeorm";

export class AlertingAnomalyDetectionAPI1744280709598 implements MigrationInterface {
  name = 'AlertingAnomalyDetectionAPI1744280709598'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE public.alerting_groups ADD exclude_subnet jsonb NULL;
      ALTER TABLE public.alerting_groups ADD alert_type varchar default 'performance';
      ALTER TABLE public.alerting ADD COLUMN "detection_mode" varchar NULL;
      ALTER TABLE public.alerting ADD COLUMN "anomaly_last_alert" varchar NULL;
      ALTER TABLE public.alerting ADD COLUMN "sensitivity" int4 NULL;
      ALTER TABLE public.alerting ADD status varchar NULL default 'error';
      ALTER TABLE public.alerting ALTER COLUMN "limit" DROP NOT NULL;
      ALTER TYPE public.status_type_enum ADD VALUE IF NOT EXISTS 'ping';
    `);
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE public.alerting_groups COLUMN DROP exclude_subnet;
      ALTER TABLE public.alerting_groups COLUMN DROP alert_type;
      ALTER TABLE public.alerting DROP COLUMN "detection_mode";
      ALTER TABLE public.alerting DROP COLUMN "anomaly_last_alert";
      ALTER TABLE public.alerting DROP COLUMN "sensitivity";
      ALTER TABLE public.alerting DROP COLUMN status;
      ALTER TABLE public.alerting ALTER COLUMN "limit" SET NOT NULL;
    `);
  }
  
}