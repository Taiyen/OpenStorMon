import { MigrationInterface, QueryRunner } from "typeorm";

export class SsoUserGroup1757330182435 implements MigrationInterface {
  name = 'SsoUserGroup1757330182435'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE users ADD COLUMN IF NOT EXISTS sso_server VARCHAR;

      CREATE TABLE group_sso_role (
        group_id int4 NOT NULL,
        sso_role varchar NOT NULL,
        CONSTRAINT "PK_group_sso_role" PRIMARY KEY(group_id,sso_role),
        CONSTRAINT "FK_group_sso_role_groups" FOREIGN KEY(group_id) REFERENCES public.groups(group_id) ON DELETE CASCADE
      );
      `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP TABLE IF EXISTS group_sso_role;
      DELETE FROM users WHERE sso_server IS NOT NULL;
      ALTER TABLE users DROP COLUMN IF EXISTS sso_server;
      `);
  }

}