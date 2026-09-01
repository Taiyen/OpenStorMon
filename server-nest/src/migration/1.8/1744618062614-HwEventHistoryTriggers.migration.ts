import { MigrationInterface, QueryRunner } from "typeorm";

export class HwEventHistoryTriggers1744618062614 implements MigrationInterface {
  name = 'HwEventHistoryTriggers1744618062614'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "health_status_history"
      ADD COLUMN "start_triggers" text[] DEFAULT null,
      ADD COLUMN "end_triggers" text[] DEFAULT null;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "health_status_history"
      DROP COLUMN "start_triggers",
      DROP COLUMN "end_triggers";
    `);
  }

}