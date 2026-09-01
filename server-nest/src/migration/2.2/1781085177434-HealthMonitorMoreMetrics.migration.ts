import { MigrationInterface, QueryRunner } from "typeorm";

export class HealthMonitorMoreMetrics1781085177434 implements MigrationInterface {
  name = 'HealthMonitorMoreMetrics1781085177434'

  public async up(queryRunner: QueryRunner): Promise<void> {
    const settings = `INSERT INTO public.settings (key, value) VALUES
      ('HEALTHMONITOR_CPU_THRESHOLD', '80'),
      ('HEALTHMONITOR_MEM_THRESHOLD', '80'),
      ('HEALTHMONITOR_PAGING_THRESHOLD', '10')
    `;
    await queryRunner.query(settings);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    const settings = `DELETE FROM public.settings WHERE key IN (
      'HEALTHMONITOR_CPU_THRESHOLD',
      'HEALTHMONITOR_MEM_THRESHOLD',
      'HEALTHMONITOR_PAGING_THRESHOLD'
    )`;
    await queryRunner.query(settings);
  }

}