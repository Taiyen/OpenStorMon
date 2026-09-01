import { MigrationInterface, QueryRunner } from "typeorm";

export class DeleteDuplicateExternalUsers1765452211711 implements MigrationInterface {
  name = 'DeleteDuplicateExternalUsers1765452211711';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
DELETE FROM users u1
	USING (SELECT user_id, ROW_NUMBER() OVER (PARTITION BY ldap_id, LOWER(username) ORDER BY user_id ASC) rn FROM users) u2
	WHERE u1.ldap_id IS NOT NULL AND u1.user_id = u2.user_id AND u2.rn>1;
CREATE UNIQUE INDEX UNQ_USERS_LDAP ON users (username, ldap_id);

DELETE FROM users u1
	USING (SELECT user_id, ROW_NUMBER() OVER (PARTITION BY sso_server, username ORDER BY user_id ASC) rn FROM users) u2
	WHERE u1.sso_server IS NOT NULL AND u1.user_id = u2.user_id AND u2.rn>1;
CREATE UNIQUE INDEX UNQ_USERS_SSO ON users (username, sso_server);
      `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
DROP INDEX IF EXISTS UNQ_USERS_LDAP;
DROP INDEX IF EXISTS UNQ_USERS_SSO;
      `);
  }

}