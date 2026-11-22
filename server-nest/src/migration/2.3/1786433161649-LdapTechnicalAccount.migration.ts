import { MigrationInterface, QueryRunner } from "typeorm";

export class LdapTechnicalAccount1786433161649 implements MigrationInterface {
  name = 'LdapTechnicalAccount1786433161649';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE ldaps
        ADD COLUMN IF NOT EXISTS technical_dn VARCHAR NULL,
        ADD COLUMN IF NOT EXISTS technical_password VARCHAR NULL;
      `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {

  }

}
