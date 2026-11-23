import { MigrationInterface, QueryRunner } from 'typeorm';


export class StorageGroupFolderCascade1791900000000 implements MigrationInterface {
  name = 'StorageGroupFolderCascade1791900000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE public.storage_groups DROP CONSTRAINT IF EXISTS "FK_sgf_ref_key";
      ALTER TABLE public.storage_groups ADD CONSTRAINT "FK_sgf_ref_key" FOREIGN KEY (group_folder_id) REFERENCES public.group_folders(group_folder_id) ON DELETE CASCADE;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE public.storage_groups DROP CONSTRAINT IF EXISTS "FK_sgf_ref_key";
      ALTER TABLE public.storage_groups ADD CONSTRAINT "FK_sgf_ref_key" FOREIGN KEY (group_folder_id) REFERENCES public.group_folders(group_folder_id) ON DELETE SET NULL;
    `);
  }
}
