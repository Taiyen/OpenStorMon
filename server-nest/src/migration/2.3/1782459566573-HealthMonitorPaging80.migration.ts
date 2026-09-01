import { MigrationInterface, QueryRunner } from "typeorm";

export class HealthMonitorPaging801782459566573 implements MigrationInterface {
  name = 'HealthMonitorPaging801782459566573'

  public async up(queryRunner: QueryRunner): Promise<void> {
    const settings = `
      UPDATE public.settings
      SET value = '80'
      WHERE key = 'HEALTHMONITOR_PAGING_THRESHOLD'
    `;
    await queryRunner.query(settings);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    const settings = `
      UPDATE public.settings
      SET value = '10'
      WHERE key = 'HEALTHMONITOR_PAGING_THRESHOLD'
    `;
    await queryRunner.query(settings);
  }

}