import { MigrationInterface, QueryRunner } from "typeorm";

export class proxySendVersion1745841612533 implements MigrationInterface {
  name = 'proxySendVersion1745841612533'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "proxy_sync" ADD COLUMN "version" VARCHAR(255) NULL DEFAULT NULL
    `)
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "proxy_sync" DROP COLUMN "version"
    `)
  }

}