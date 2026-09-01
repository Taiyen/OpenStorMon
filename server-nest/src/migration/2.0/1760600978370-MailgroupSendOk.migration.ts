import { MigrationInterface, QueryRunner } from "typeorm";

export class MailgroupSendOk1760600978370 implements MigrationInterface {
  name = 'MailgroupSendOk1760600978370'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "mail_groups" ADD "send_ok" boolean NOT NULL DEFAULT true`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "mail_groups" DROP COLUMN "send_ok"`);
  }

}