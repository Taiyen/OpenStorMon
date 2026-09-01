import { MigrationInterface, QueryRunner } from "typeorm";

export class ChangeUserCascades1738242125895 implements MigrationInterface {
  name = 'ChangeUserCascades1738242125895'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "dashboard_folders" ALTER COLUMN user_id DROP NOT NULL`);
    await queryRunner.query(`ALTER TABLE "reports" ALTER COLUMN user_id DROP NOT NULL`);
    await queryRunner.query(`ALTER TABLE "dashboards" ALTER COLUMN user_id DROP NOT NULL`);
    await queryRunner.query(`ALTER TABLE "storage_groups" ALTER COLUMN user_id DROP NOT NULL`);
    await queryRunner.query(`ALTER TABLE "custom_group_folders" ALTER COLUMN user_id DROP NOT NULL`);
    await queryRunner.query(`ALTER TABLE "custom_groups" ALTER COLUMN user_id DROP NOT NULL`);
    await queryRunner.query(`ALTER TABLE "alerting_groups" ALTER COLUMN user_id DROP NOT NULL`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "alerting_groups" ALTER COLUMN user_id SET NOT NULL`);
    await queryRunner.query(`ALTER TABLE "custom_groups" ALTER COLUMN user_id SET NOT NULL`);
    await queryRunner.query(`ALTER TABLE "custom_group_folders" ALTER COLUMN user_id SET NOT NULL`);
    await queryRunner.query(`ALTER TABLE "storage_groups" ALTER COLUMN user_id SET NOT NULL`);
    await queryRunner.query(`ALTER TABLE "dashboards" ALTER COLUMN user_id SET NOT NULL`);
    await queryRunner.query(`ALTER TABLE "reports" ALTER COLUMN user_id SET NOT NULL`);
    await queryRunner.query(`ALTER TABLE "dashboard_folders" ALTER COLUMN user_id SET NOT NULL`);
  }

}