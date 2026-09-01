import { MigrationInterface, QueryRunner } from "typeorm";

export class LowerLdapUsername1768303675236 implements MigrationInterface {
  name = 'LowerLdapUsername1768303675236';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
DELETE FROM users u1
	USING (SELECT user_id, ROW_NUMBER() OVER (PARTITION BY ldap_id, LOWER(username) ORDER BY user_id ASC) rn FROM users) u2
	WHERE u1.ldap_id IS NOT NULL AND u1.user_id = u2.user_id AND u2.rn>1;

UPDATE users SET username = lower(username) WHERE ldap_id IS NOT NULL;

DROP INDEX IF EXISTS UNQ_USERS_LDAP;
CREATE UNIQUE INDEX UNQ_USERS_LDAP ON users (lower(username), ldap_id);
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP INDEX IF EXISTS UNQ_USERS_LDAP;
    `);
  }

};