import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Stores the LDAP groups a user belonged to at their last LDAP login.
 * Rows are replaced on every LDAP login, removed together with the user.
 */
export class UserLdapGroups1791900000000 implements MigrationInterface {
  name = 'UserLdapGroups1791900000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS public.user_ldap_groups (
        user_id integer NOT NULL,
        ldap_group character varying NOT NULL,
        CONSTRAINT "PK_user_ldap_groups" PRIMARY KEY (user_id, ldap_group),
        CONSTRAINT "FK_user_ldap_groups_user" FOREIGN KEY (user_id) REFERENCES public.users (user_id) ON DELETE CASCADE ON UPDATE NO ACTION
      )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS public.user_ldap_groups`);
  }
}
