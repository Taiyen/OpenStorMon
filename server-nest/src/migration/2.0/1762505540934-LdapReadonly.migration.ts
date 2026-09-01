import { MigrationInterface, QueryRunner } from "typeorm";

export class LdapReadonly1762505540934 implements MigrationInterface {
  name = 'LdapReadonly1762505540934';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE public.ldaps ADD IF NOT EXISTS readonly_user_group VARCHAR NULL`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE public.ldaps DROP IF EXISTS readonly_user_group`);
  }

}