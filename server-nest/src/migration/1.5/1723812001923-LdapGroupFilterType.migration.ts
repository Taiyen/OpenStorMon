import { MigrationInterface, QueryRunner } from "typeorm";

export class LdapGroupFilterType1723812001923 implements MigrationInterface {
  name = 'LdapGroupFilterType1723812001923'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TYPE ldapFilterType AS ENUM ('group', 'user');
      ALTER TABLE public.ldaps ADD COLUMN "group_filter_type" ldapFilterType NOT NULL DEFAULT 'group';
      `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE public.ldaps DROP COLUMN "group_filter_type";
      DROP TYPE ldapFilterType;
      `);
  }

}