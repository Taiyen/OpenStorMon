import { MigrationInterface, QueryRunner } from "typeorm";

export class SessionTimeout1715665517101 implements MigrationInterface {
  name = 'SessionTimeout1715665517101'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      UPDATE settings SET value = 0 WHERE "key" = 'GLOB_TOKEN_EXPIRATION' AND value='30';
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      UPDATE settings SET value = 30 WHERE "key" = 'GLOB_TOKEN_EXPIRATION';
    `);
  }

}