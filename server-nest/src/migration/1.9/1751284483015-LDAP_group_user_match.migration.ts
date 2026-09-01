import { MigrationInterface, QueryRunner } from "typeorm";

export class LDAP_group_user_match1751284483015 implements MigrationInterface {
  name = 'LDAP_group_user_match1751284483015'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE public.ldaps ADD COLUMN IF NOT EXISTS "group_filter_match" VARCHAR NOT NULL DEFAULT 'dn';
      `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {

  }

}