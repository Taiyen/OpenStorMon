import { MigrationInterface, QueryRunner } from "typeorm";

export class AlertingPerItemOverlimit1753170134952 implements MigrationInterface {
  name = 'AlertingPerItemOverlimit1753170134952'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "alerting_history_items" ADD "overlimit" varchar(255) NOT NULL DEFAULT ''`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "alerting_history_items" DROP COLUMN "overlimit"`);
  }

}