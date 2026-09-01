import { MigrationInterface, QueryRunner, TableColumn } from "typeorm";

export class GroupFolderUnite1772797271801 implements MigrationInterface {
  name = 'GroupFolderUnite1772797271801';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.renameTable('storage_group_folders', 'group_folders');
    await queryRunner.renameColumn('group_folders', 'storage_group_folder_id', 'group_folder_id');
    await queryRunner.renameColumn('group_folders', 'parentStorageGroupFolderId', 'parentGroupFolderId');
    await queryRunner.query(`ALTER TABLE "group_folders" ADD COLUMN "class" varchar NULL`);
    await queryRunner.query(`ALTER TABLE "group_folders" ADD COLUMN "hw_type" varchar DEFAULT NULL`);
    await queryRunner.query(`ALTER TABLE "group_folders" ADD CONSTRAINT "FK_group_folders_class" FOREIGN KEY ("class") REFERENCES "classes"("class") ON DELETE CASCADE`);
    await queryRunner.query(`ALTER TABLE "group_folders" ADD CONSTRAINT "FK_group_folders_hw_type" FOREIGN KEY ("hw_type") REFERENCES "hw_types"("hw_type") ON DELETE SET NULL`);
    await queryRunner.renameColumn('storage_groups', 'storage_group_folder_id', 'group_folder_id');
    await queryRunner.query(`UPDATE "group_folders" SET "class" = 'storage' WHERE "class" IS NULL`);
    await queryRunner.addColumn("server_group", new TableColumn({
      name: "group_folder_id",
      type: "uuid",
      isNullable: true
    }));
    await queryRunner.addColumn("server_group", new TableColumn({
      name: "group_id",
      type: "int",
      isNullable: true
    }));
    await queryRunner.query(`ALTER TABLE "server_group" ADD CONSTRAINT "FK_server_groups_group_folder_id" FOREIGN KEY ("group_folder_id") REFERENCES "group_folders"("group_folder_id") ON DELETE SET NULL`);
    await queryRunner.query(`ALTER TABLE "server_group" ADD CONSTRAINT "FK_server_groups_group_id" FOREIGN KEY ("group_id") REFERENCES "groups"("group_id") ON DELETE SET NULL`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "server_group" DROP CONSTRAINT "FK_server_groups_group_id"`);
    await queryRunner.query(`ALTER TABLE "server_group" DROP CONSTRAINT "FK_server_groups_group_folder_id"`);
    await queryRunner.dropColumn("server_group", "group_id");
    await queryRunner.dropColumn("server_group", "group_folder_id");
    await queryRunner.renameColumn('storage_groups', 'group_folder_id', 'storage_group_folder_id');
    await queryRunner.query(`ALTER TABLE "group_folders" DROP CONSTRAINT "FK_group_folders_hw_type"`);
    await queryRunner.query(`ALTER TABLE "group_folders" DROP CONSTRAINT "FK_group_folders_class"`);
    await queryRunner.query(`ALTER TABLE "group_folders" DROP COLUMN "hw_type"`);
    await queryRunner.query(`ALTER TABLE "group_folders" DROP COLUMN "class"`);
    await queryRunner.renameColumn('group_folders', 'parentGroupFolderId', 'parentStorageGroupFolderId');
    await queryRunner.renameColumn('group_folders', 'group_folder_id', 'storage_group_folder_id');
    await queryRunner.renameTable('group_folders', 'storage_group_folders');
  }

}