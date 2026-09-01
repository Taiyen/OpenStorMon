import { MigrationInterface, QueryRunner } from "typeorm";

export class MailGroupSendPerItem1774346460214 implements MigrationInterface {
  name = 'MailGroupSendPerItem1774346460214';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "mail_groups" ADD "send_per_item" boolean NOT NULL DEFAULT false`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "mail_groups" DROP COLUMN "send_per_item"`);
  }

}
