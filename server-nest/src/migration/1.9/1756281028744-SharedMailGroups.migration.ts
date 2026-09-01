import { MigrationInterface, QueryRunner } from "typeorm";

export class SharedMailGroups1756281028744 implements MigrationInterface {
  name = 'SharedMailGroups1756281028744'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE public.mail_groups ADD COLUMN group_id int4 NULL;
      ALTER TABLE public.mail_groups ADD CONSTRAINT "FK_5cf55c9529687286808c8653636" FOREIGN KEY (group_id) REFERENCES public."groups"(group_id) ON DELETE CASCADE;
    `);
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE public.mail_groups DROP COLUMN group_id;
    `);
  }
}