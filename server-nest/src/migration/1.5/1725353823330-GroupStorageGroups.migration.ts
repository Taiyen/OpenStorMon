import { MigrationInterface, QueryRunner } from "typeorm";

export class GroupStorageGroups1725353823330 implements MigrationInterface {
  name = 'GroupStorageGroups1725353823330'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE public.storage_groups ADD group_id int4;
      ALTER TABLE public.storage_groups ADD CONSTRAINT "FK_c2a6db0be45228267d6501595f4" FOREIGN KEY (group_id) REFERENCES public."groups"(group_id) ON DELETE CASCADE;
    `);
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DELETE FROM public.storage_groups WHERE group_id IS NOT NULL;
      ALTER TABLE public.storage_groups DROP COLUMN group_id;
    `);
  }
  
}