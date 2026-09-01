import { MigrationInterface, QueryRunner } from "typeorm";

export class ChangeHWEventInterval1761811591618 implements MigrationInterface {
  name = 'ChangeHWEventInterval1761811591618'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`UPDATE settings SET value = '60' WHERE key = 'GLOB_EVENT_INTERVAL'`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`UPDATE settings SET value = '180' WHERE key = 'GLOB_EVENT_INTERVAL'`);
  }

}