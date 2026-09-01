import { MigrationInterface, QueryRunner } from "typeorm";

export class LdapPrimaryGroup1773321518428 implements MigrationInterface {
  name = 'LdapPrimaryGroup1773321518428';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE ldaps
	      ADD COLUMN IF NOT EXISTS primary_group_user_attr VARCHAR NULL,
	      ADD COLUMN IF NOT EXISTS primary_group_group_attr VARCHAR NULL;
      `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {

  }

}