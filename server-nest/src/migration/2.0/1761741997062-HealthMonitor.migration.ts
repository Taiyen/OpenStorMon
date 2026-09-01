import { MigrationInterface, QueryRunner } from "typeorm";

export class HealthMonitor1761741997062 implements MigrationInterface {
  name = 'HealthMonitor1761741997062'

  public async up(queryRunner: QueryRunner): Promise<void> {
    const mails = `
      CREATE TABLE public.health_monitor_emails (
        mail_group_id int4 NOT NULL,
        CONSTRAINT "PK_4c7d66a6c33dbb3c60adf08ee4b_1" PRIMARY KEY (mail_group_id),
        CONSTRAINT "FK_4c7d66a6c33dbb3c60adf08ee4b_1" FOREIGN KEY (mail_group_id)
          REFERENCES public.mail_groups(mail_group_id)
          ON DELETE CASCADE
      );
    `;
    const settings = `INSERT INTO public.settings (key, value) VALUES
      ('HEALTHMONITOR_ENABLED', 'true'),
      ('HEALTHMONITOR_ADMIN_GROUP', 'true'),
      ('HEALTHMONITOR_EMAIL_GROUPS', 'true'),
      ('HEALTHMONITOR_FS_THRESHOLD', '85')
    `;
    await queryRunner.query(mails);
    await queryRunner.query(settings);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    const mails = `DROP TABLE public.health_monitor_emails`;
    const settings = `DELETE FROM public.settings WHERE key IN (
      'HEALTHMONITOR_ENABLED',
      'HEALTHMONITOR_ADMIN_GROUP',
      'HEALTHMONITOR_EMAIL_GROUPS',
      'HEALTHMONITOR_FS_THRESHOLD'
    )`;
    await queryRunner.query(mails);
    await queryRunner.query(settings);
  }

}