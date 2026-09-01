import { MigrationInterface, QueryRunner } from "typeorm";

export class AlertingLaunchLastProcessedAt1774425526842 implements MigrationInterface {
  name = 'AlertingLaunchLastProcessedAt1774425526842';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "alerting_launches" ADD "last_processed_at" TIMESTAMP WITH TIME ZONE`);
    await queryRunner.query(`ALTER TABLE "alerting_launches" ADD "last_checked_at" TIMESTAMP WITH TIME ZONE`);
    await queryRunner.query(`ALTER TABLE "alerting_launches" ALTER COLUMN last_triggered_at DROP NOT NULL;`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "alerting_launches" DROP COLUMN "last_processed_at"`);
    await queryRunner.query(`ALTER TABLE "alerting_launches" DROP COLUMN "last_checked_at"`);
  }
}
