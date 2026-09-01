import { MigrationInterface, QueryRunner } from "typeorm";

export class LdapUserEmail1765964715042 implements MigrationInterface {
  name = 'LdapUserEmail1765964715042';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE ldaps ADD COLUMN IF NOT EXISTS user_email_attribute VARCHAR NULL;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {

  }

}