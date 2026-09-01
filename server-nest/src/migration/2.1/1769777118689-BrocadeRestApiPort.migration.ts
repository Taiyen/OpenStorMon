import { MigrationInterface, QueryRunner } from "typeorm";

export class BrocadeRestApiPort1769777118689 implements MigrationInterface {
  name = 'BrocadeRestApiPort1769777118689';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
UPDATE hostcfg SET "data" = "data" || '{"apiPort":443}' WHERE hw_type = 'sanbrcdrestapi' AND "data"->>'proto'='https' AND "data"->>'apiPort' IS NULL;
UPDATE hostcfg SET "data" = "data" || '{"apiPort":80}'  WHERE hw_type = 'sanbrcdrestapi' AND "data"->>'proto'='http'  AND "data"->>'apiPort' IS NULL;
      `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {

  }

}