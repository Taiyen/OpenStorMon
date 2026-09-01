import { MigrationInterface, QueryRunner } from "typeorm";

export class IntegrationsBody31741247859546 implements MigrationInterface {
  name = 'IntegrationsBody31741247859546'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "alerting_integrations" ADD COLUMN "body3" jsonb`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "alerting_integrations" DROP COLUMN "body3"`);
  }

}