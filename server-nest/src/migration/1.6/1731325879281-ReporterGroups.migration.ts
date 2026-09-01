import { MigrationInterface, QueryRunner } from "typeorm";

export class ReporterGroups1731325879281 implements MigrationInterface {
  name = 'ReporterGroups1731325879281'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE public.reports ADD group_id int4;
      ALTER TABLE public.reports ADD CONSTRAINT "fk_report_groups" FOREIGN KEY (group_id) REFERENCES public."groups"(group_id) ON DELETE CASCADE;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DELETE FROM public.reports WHERE group_id IS NOT NULL;
      ALTER TABLE public.reports DROP COLUMN group_id;
    `);
  }

}