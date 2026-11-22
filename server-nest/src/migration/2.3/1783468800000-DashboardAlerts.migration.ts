import { MigrationInterface, QueryRunner } from "typeorm";

export class DashboardAlerts1783468800000 implements MigrationInterface {
  name = 'DashboardAlerts1783468800000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      UPDATE public.dashboard_items SET type = 'capacity_table' WHERE type = 'table';
    `);
    await queryRunner.query(`
      UPDATE public.grafana_items SET type = 'capacity_table' WHERE type = 'table';
    `);
    await queryRunner.query(`
      CREATE TABLE public.dashboard_alerts (
        dashboard_alert_id uuid DEFAULT uuid_generate_v4() NOT NULL,
        dashboard_item_id uuid NOT NULL,
        alerting_group_id uuid NOT NULL,
        CONSTRAINT "PK_dashboard_alerts" PRIMARY KEY (dashboard_alert_id)
      );

      ALTER TABLE public.dashboard_alerts ADD CONSTRAINT "FK_dashboard_alerts_dashboard_item_id" FOREIGN KEY (dashboard_item_id) REFERENCES public.dashboard_items(dashboard_item_id) ON DELETE CASCADE;
      ALTER TABLE public.dashboard_alerts ADD CONSTRAINT "FK_dashboard_alerts_alerting_group_id" FOREIGN KEY (alerting_group_id) REFERENCES public.alerting_groups(alerting_group_id) ON DELETE CASCADE;
    `);
    await queryRunner.query(`
      ALTER TABLE public.grafana_items ALTER COLUMN url DROP NOT NULL;
      ALTER TABLE public.grafana_items ALTER COLUMN tab DROP NOT NULL;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DELETE FROM public.grafana_items WHERE url IS NULL OR tab IS NULL;
    `);
    await queryRunner.query(`
      ALTER TABLE public.grafana_items ALTER COLUMN tab SET NOT NULL;
      ALTER TABLE public.grafana_items ALTER COLUMN url SET NOT NULL;
    `);
    await queryRunner.query(`
      DROP TABLE public.dashboard_alerts;
    `);
    await queryRunner.query(`
      UPDATE public.dashboard_items SET type = 'table' WHERE type = 'capacity_table';
    `);
    await queryRunner.query(`
      UPDATE public.grafana_items SET type = 'table' WHERE type = 'capacity_table';
    `);
  }
}
