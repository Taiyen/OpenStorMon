import { MigrationInterface, QueryRunner } from "typeorm";


export class ZabbixIntegrations1769501690470 implements MigrationInterface {
  name = 'ZabbixIntegrations1769501690470'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE public.zabbix_integrations (
        zabbix_integration_id uuid DEFAULT uuid_generate_v4() NOT NULL,
        label varchar NOT NULL,
        zabbix_server varchar NOT NULL,
        zabbix_port integer DEFAULT 10051 NOT NULL,
        zabbix_host varchar NOT NULL,
        zabbix_key varchar NOT NULL,
        send_ok_integrations boolean DEFAULT true NOT NULL,
        send_per_item_integrations boolean DEFAULT false NOT NULL,
        CONSTRAINT "PK_zabbix_integrations" PRIMARY KEY (zabbix_integration_id)
      );
    `);

    await queryRunner.query(`
      CREATE TABLE public.zabbix_integrations_alerts (
        zabbix_integration_id uuid NOT NULL,
        alerting_id uuid NOT NULL,
        CONSTRAINT "PK_zabbix_integrations_alerts" PRIMARY KEY (zabbix_integration_id, alerting_id)
      );
    `);

    await queryRunner.query(`
      CREATE TABLE public.device_group_hw_alerting_zabbix_integrations (
        zabbix_integration_id uuid NOT NULL,
        device_group_id uuid NOT NULL,
        CONSTRAINT "PK_device_group_hw_zabbix" PRIMARY KEY (zabbix_integration_id, device_group_id)
      );
    `);

    await queryRunner.query(`
      ALTER TABLE public.zabbix_integrations_alerts
      ADD CONSTRAINT "FK_zabbix_integration_alert_integration"
      FOREIGN KEY (zabbix_integration_id)
      REFERENCES public.zabbix_integrations(zabbix_integration_id)
      ON DELETE CASCADE;
    `);


    await queryRunner.query(`
      ALTER TABLE public.zabbix_integrations_alerts
      ADD CONSTRAINT "FK_zabbix_integration_alert_alerting"
      FOREIGN KEY (alerting_id)
      REFERENCES public.alerting(alerting_id)
      ON DELETE CASCADE;
    `);

    await queryRunner.query(`
      ALTER TABLE public.device_group_hw_alerting_zabbix_integrations
      ADD CONSTRAINT "FK_device_group_zabbix_integration"
      FOREIGN KEY (zabbix_integration_id)
      REFERENCES public.zabbix_integrations(zabbix_integration_id)
      ON DELETE CASCADE;
    `);

    await queryRunner.query(`
      ALTER TABLE public.device_group_hw_alerting_zabbix_integrations
      ADD CONSTRAINT "FK_device_group_zabbix_device_group"
      FOREIGN KEY (device_group_id)
      REFERENCES public.device_group_hw_alerting(device_group_id)
      ON DELETE CASCADE;
    `);
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE public.zabbix_integrations_alerts;`);
    await queryRunner.query(`DROP TABLE public.device_group_hw_alerting_zabbix_integrations;`);
    await queryRunner.query(`DROP TABLE public.zabbix_integrations;`);
  }
  
}