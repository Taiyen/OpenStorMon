import { MigrationInterface, QueryRunner } from "typeorm";

export class LdapCertificate1712223241600 implements MigrationInterface {
  name = 'LdapCertificate1712223241600'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE public.ldap_certificates (
        ldap_certificate_id uuid NOT NULL DEFAULT uuid_generate_v4(),
        "path" varchar NOT NULL,
        CONSTRAINT "PK_6f2bbb61770f77a22c654612155" PRIMARY KEY (ldap_certificate_id)
      );
    `);
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS public.ldap_certificates`);
  }
  
}