import { MigrationInterface, QueryRunner } from "typeorm";

export class StorageGroupFolder1750686531508 implements MigrationInterface {
  name = 'StorageGroupFolder1750686531508'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TABLE public.storage_group_folders (
      storage_group_folder_id uuid DEFAULT uuid_generate_v4() NOT NULL,
      "label" varchar NOT NULL,
      "parentStorageGroupFolderId" uuid NULL,
      mpath varchar DEFAULT ''::character varying NULL,
      user_id int4 NULL,
      group_id int4 NULL,
      CONSTRAINT "PK_sg_folder_id" PRIMARY KEY (storage_group_folder_id),
      CONSTRAINT "FK_sgf_on_sgf" FOREIGN KEY ("parentStorageGroupFolderId") REFERENCES public.storage_group_folders(storage_group_folder_id) ON DELETE CASCADE,
      CONSTRAINT "FK_sgf_on_user" FOREIGN KEY (user_id) REFERENCES public.users(user_id) ON DELETE CASCADE,
      CONSTRAINT "FK_sgf_on_group" FOREIGN KEY (group_id) REFERENCES public.groups(group_id) ON DELETE SET NULL
    );`);

    await queryRunner.query(`ALTER TABLE public.storage_groups ADD COLUMN storage_group_folder_id uuid NULL`);
    await queryRunner.query(`ALTER TABLE public.storage_groups ADD CONSTRAINT "FK_sgf_ref_key" FOREIGN KEY (storage_group_folder_id) REFERENCES public.storage_group_folders(storage_group_folder_id) ON DELETE SET NULL`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE public.storage_groups DROP CONSTRAINT "FK_sgf_ref_key"`);
    await queryRunner.query(`ALTER TABLE public.storage_groups DROP COLUMN storage_group_folder_id`);
    await queryRunner.query(`DROP TABLE public.storage_group_folders`);
  }

}