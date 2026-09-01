import { MigrationInterface, QueryRunner } from "typeorm";

export class LdapDisabledColumn1715066360886 implements MigrationInterface {
  name = 'LdapDisabledColumn1715066360886'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE public.ldaps ADD COLUMN "disabled" BOOLEAN NOT NULL DEFAULT FALSE;
    `);
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE public.ldaps DROP COLUMN "disabled";
    `);
  }
  
}