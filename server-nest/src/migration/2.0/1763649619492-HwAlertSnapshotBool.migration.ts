import { MigrationInterface, QueryRunner } from "typeorm";

export class HwAlertSnapshotBool1763649619492 implements MigrationInterface {
  name = 'HwAlertSnapshotBool1763649619492';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "device_group_hw_alerting" ADD COLUMN "include_snapshots" boolean DEFAULT false NULL`);
    await queryRunner.query(`ALTER TABLE "alerting_integrations" ADD COLUMN "body4" jsonb`);
    await queryRunner.query(`ALTER TABLE "snapshots" ADD COLUMN "state_before" character varying`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "device_group_hw_alerting" DROP COLUMN "include_snapshots"`);
    await queryRunner.query(`ALTER TABLE "alerting_integrations" DROP COLUMN "body4"`);
    await queryRunner.query(`ALTER TABLE "snapshots" DROP COLUMN "state_before"`);
  }

}