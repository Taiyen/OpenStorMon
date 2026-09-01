import { MigrationInterface, QueryRunner } from "typeorm";

export class GroupAlerts1722940103007 implements MigrationInterface {
  name = 'GroupAlerts1722940103007'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE public.alerting_groups ADD group_id int4;
      ALTER TABLE public.alerting_groups ADD CONSTRAINT "FK_910fc75b17c1c446b4b012dda11" FOREIGN KEY (group_id) REFERENCES public."groups"(group_id) ON DELETE CASCADE;
    `);
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DELETE FROM public.alerting_groups WHERE group_id IS NOT NULL;
      ALTER TABLE public.alerting_groups DROP COLUMN group_id;
    `);
  }
  
}