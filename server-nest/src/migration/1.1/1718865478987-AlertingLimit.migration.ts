import { MigrationInterface, QueryRunner } from "typeorm";

export class AlertingLimit1718865478987 implements MigrationInterface {
  name = 'AlertingLimit1718865478987'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE alerting ALTER COLUMN "limit" TYPE float8;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {

  }

}