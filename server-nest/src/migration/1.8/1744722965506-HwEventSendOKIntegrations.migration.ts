import { MigrationInterface, QueryRunner } from "typeorm";

export class HwEventSendOKIntegrations1744722965506 implements MigrationInterface {
  name = 'HwEventSendOKIntegrations1744722965506'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "alerting_integrations" ADD COLUMN "send_ok_integrations" boolean DEFAULT true NOT NULL`);
    await queryRunner.query('INSERT INTO "settings" ("key", "value") VALUES (\'SERVICENOW_SEND_OK\', \'true\') ON CONFLICT DO NOTHING');
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "alerting_integrations" DROP COLUMN "send_ok_integrations"`);
  }

}