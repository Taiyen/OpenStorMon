import { MigrationInterface, QueryRunner } from "typeorm";

export class LdapSettings1720597531281 implements MigrationInterface {
  name = 'LdapSettings1720597531281'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      INSERT INTO settings VALUES ('LDAP_PAGE_SIZE', 500), ('LDAP_TIMEOUT_SEC', 3600) ON CONFLICT DO NOTHING;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {

  }

}