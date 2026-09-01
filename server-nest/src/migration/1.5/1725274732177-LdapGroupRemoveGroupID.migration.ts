import { MigrationInterface, QueryRunner } from "typeorm";

export class LdapGroupRemoveGroupID1725274732177 implements MigrationInterface {
  name = 'LdapGroupRemoveGroupID1725274732177'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
    ALTER TABLE public.ldap_groups DROP COLUMN IF EXISTS "group_id";
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {

  }

}