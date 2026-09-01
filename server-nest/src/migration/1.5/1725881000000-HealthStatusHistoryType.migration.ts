import { MigrationInterface, QueryRunner } from "typeorm";

export class HealthStatusHistoryType1725881000000 implements MigrationInterface {
  name = 'HealthStatusHistoryType1725881000000'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      alter table public.health_status_history add column "type" public.status_type_enum DEFAULT 'health'::status_type_enum NOT null;
    `);
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      alter table public.health_status_history drop column "type";
      `);
  }
  
}