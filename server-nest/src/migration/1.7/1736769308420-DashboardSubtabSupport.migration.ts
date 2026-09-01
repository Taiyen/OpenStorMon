import { MigrationInterface, QueryRunner } from "typeorm";

export class DashboardSubtabSupport1736769308420 implements MigrationInterface {
  name = 'DashboardSubtabSupport1736769308420'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE public.dashboard_graphs ADD subtab varchar NULL;
    `);
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE public.dashboard_graphs DROP COLUMN subtab;
    `);
  }
  
}