import { MigrationInterface, QueryRunner } from "typeorm";
import { DatabaseHelper } from "@xormon/config/DatabaseHelper";


export class AlertingIntegrations1728043832220 implements MigrationInterface {
  name = 'AlertingIntegrations1728043832220'

  public async up(queryRunner: QueryRunner): Promise<void> {
    if (!await DatabaseHelper.enumExists('alerting_integrations_method_enum', queryRunner)) {
      await queryRunner.query(`
        CREATE TYPE public."alerting_integrations_method_enum" AS ENUM (
          'GET',
          'POST',
          'PUT',
          'PATCH',
          'DELETE'
        );
      `);
    }

    // Then create tables
    await queryRunner.query(`
      CREATE TABLE public.alerting_integrations (
        alerting_integration_id uuid DEFAULT uuid_generate_v4() NOT NULL,
        "label" varchar NOT NULL,
        "method" public."alerting_integrations_method_enum" NOT NULL,
        url varchar NOT NULL,
        headers jsonb NOT NULL,
        body jsonb NOT NULL,
        body2 jsonb NOT NULL,
        CONSTRAINT "PK_767dc56da6770c662adb81646d4" PRIMARY KEY (alerting_integration_id)
      );

      CREATE TABLE public.alerting_integration_alerts (
        alerting_integration_id uuid NOT NULL,
        alerting_id uuid NOT NULL,
        CONSTRAINT "PK_ddfbba2793fbbf400c496592f64" PRIMARY KEY (alerting_integration_id, alerting_id)
      );

      ALTER TABLE public.alerting_integration_alerts ADD CONSTRAINT "FK_11e87d81f26d4a66c73cc9a1fa6" FOREIGN KEY (alerting_id) REFERENCES public.alerting(alerting_id) ON DELETE CASCADE;
      ALTER TABLE public.alerting_integration_alerts ADD CONSTRAINT "FK_9dc449503705bd88e231d9b13b4" FOREIGN KEY (alerting_integration_id) REFERENCES public.alerting_integrations(alerting_integration_id) ON DELETE CASCADE;

      CREATE TABLE public.device_group_hw_alerting_integrations (
        alerting_integration_id uuid NOT NULL,
        device_group_id uuid NOT NULL,
        CONSTRAINT "PK_77021abf9515c9164b0148db7da" PRIMARY KEY (alerting_integration_id, device_group_id)
      );

      ALTER TABLE public.device_group_hw_alerting_integrations ADD CONSTRAINT "FK_9af6d978eba0f8153d45e588761" FOREIGN KEY (device_group_id) REFERENCES public.device_group_hw_alerting(device_group_id) ON DELETE CASCADE;
      ALTER TABLE public.device_group_hw_alerting_integrations ADD CONSTRAINT "FK_bb783eeb3817a88ad7705e8e3ae" FOREIGN KEY (alerting_integration_id) REFERENCES public.alerting_integrations(alerting_integration_id) ON DELETE CASCADE;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP TABLE public.alerting_integration_alerts;
      DROP TABLE public.device_group_hw_alerting_integrations;
    `)
    await queryRunner.query(`
      DROP TABLE public.alerting_integrations;
    `)
  }

}