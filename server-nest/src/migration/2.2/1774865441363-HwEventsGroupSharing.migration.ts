import { MigrationInterface, QueryRunner } from "typeorm";

export class HwEventsGroupSharing1774865441363 implements MigrationInterface {
  name = 'HwEventsGroupSharing1774865441363';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Add group_id to device_group_hw_alerting for sharing HW Events with groups
    await queryRunner.query(`
      ALTER TABLE public.device_group_hw_alerting ADD group_id int4;
      ALTER TABLE public.device_group_hw_alerting ADD CONSTRAINT "FK_hw_event_device_group_group_id"
        FOREIGN KEY (group_id) REFERENCES public."groups"(group_id) ON DELETE CASCADE;
    `);

    // Add user_id and group_id to alerting_integrations for sharing integrations
    await queryRunner.query(`
      ALTER TABLE public.alerting_integrations ADD user_id int4;
      ALTER TABLE public.alerting_integrations ADD group_id int4;
      ALTER TABLE public.alerting_integrations ADD CONSTRAINT "FK_alerting_integration_user_id"
        FOREIGN KEY (user_id) REFERENCES public."users"(user_id) ON DELETE CASCADE;
      ALTER TABLE public.alerting_integrations ADD CONSTRAINT "FK_alerting_integration_group_id"
        FOREIGN KEY (group_id) REFERENCES public."groups"(group_id) ON DELETE CASCADE;
    `);

    // Add user_id and group_id to zabbix_integrations for sharing integrations
    await queryRunner.query(`
      ALTER TABLE public.zabbix_integrations ADD user_id int4;
      ALTER TABLE public.zabbix_integrations ADD group_id int4;
      ALTER TABLE public.zabbix_integrations ADD CONSTRAINT "FK_zabbix_integration_user_id"
        FOREIGN KEY (user_id) REFERENCES public."users"(user_id) ON DELETE CASCADE;
      ALTER TABLE public.zabbix_integrations ADD CONSTRAINT "FK_zabbix_integration_group_id"
        FOREIGN KEY (group_id) REFERENCES public."groups"(group_id) ON DELETE CASCADE;
    `);

    // Assign all existing HW Events to Admin group
    await queryRunner.query(`
      UPDATE public.device_group_hw_alerting
      SET group_id = 1
      WHERE group_id IS NULL;
    `);

    // Assign all existing integrations to Admin group
    await queryRunner.query(`
      UPDATE public.alerting_integrations
      SET group_id = 1
      WHERE group_id IS NULL;
    `);

    await queryRunner.query(`
      UPDATE public.zabbix_integrations
      SET group_id = 1
      WHERE group_id IS NULL;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE public.device_group_hw_alerting DROP CONSTRAINT IF EXISTS "FK_hw_event_device_group_group_id";
      ALTER TABLE public.device_group_hw_alerting DROP COLUMN IF EXISTS group_id;
    `);

    await queryRunner.query(`
      ALTER TABLE public.alerting_integrations DROP CONSTRAINT IF EXISTS "FK_alerting_integration_group_id";
      ALTER TABLE public.alerting_integrations DROP CONSTRAINT IF EXISTS "FK_alerting_integration_user_id";
      ALTER TABLE public.alerting_integrations DROP COLUMN IF EXISTS group_id;
      ALTER TABLE public.alerting_integrations DROP COLUMN IF EXISTS user_id;
    `);

    await queryRunner.query(`
      ALTER TABLE public.zabbix_integrations DROP CONSTRAINT IF EXISTS "FK_zabbix_integration_group_id";
      ALTER TABLE public.zabbix_integrations DROP CONSTRAINT IF EXISTS "FK_zabbix_integration_user_id";
      ALTER TABLE public.zabbix_integrations DROP COLUMN IF EXISTS group_id;
      ALTER TABLE public.zabbix_integrations DROP COLUMN IF EXISTS user_id;
    `);
  }
}
