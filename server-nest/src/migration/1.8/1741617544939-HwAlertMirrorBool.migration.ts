import { MigrationInterface, QueryRunner } from "typeorm";

export class HwAlertMirrorBool1741617544939 implements MigrationInterface {
  name = 'HwAlertMirrorBool1741617544939'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "device_group_hw_alerting" ADD COLUMN "include_mirrors" boolean DEFAULT false NULL`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "device_group_hw_alerting" DROP COLUMN "include_mirrors"`);
  }

}