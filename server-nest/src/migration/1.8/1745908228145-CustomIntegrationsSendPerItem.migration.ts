import { MigrationInterface, QueryRunner } from "typeorm";

export class CustomIntegrationsSendPerItem1745908228145 implements MigrationInterface {
  name = 'CustomIntegrationsSendPerItem1745908228145'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "alerting_integrations" ADD COLUMN "send_per_item_integrations" boolean DEFAULT false NOT NULL`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "alerting_integrations" DROP COLUMN "send_per_item_integrations"`);
  }

}