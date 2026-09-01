import { MigrationInterface, QueryRunner } from "typeorm";

export class MailGroupIncludeTags1769502433000 implements MigrationInterface {
  name = 'MailGroupIncludeTags1769502433000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "mail_groups" ADD "include_tags" boolean NOT NULL DEFAULT false`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "mail_groups" DROP COLUMN "include_tags"`);
  }

}