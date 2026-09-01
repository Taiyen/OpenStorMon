import { MigrationInterface, QueryRunner } from "typeorm";

export class LDAPlowerCase1727346201949 implements MigrationInterface {
  name = 'LDAPlowerCase1727346201949'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE group_ldap_groups
	      DROP CONSTRAINT "FK_1cb2e3a2472aa39a45b97c9d350",
	      ADD CONSTRAINT "FK_1cb2e3a2472aa39a45b97c9d350" FOREIGN KEY (ldap_id,ldap_group) REFERENCES public.ldap_groups(ldap_id,ldap_group) ON DELETE CASCADE ON UPDATE CASCADE;

      UPDATE ldap_groups SET ldap_group = lower(ldap_group);
      `);

  }

  public async down(queryRunner: QueryRunner): Promise<void> {

  }

}