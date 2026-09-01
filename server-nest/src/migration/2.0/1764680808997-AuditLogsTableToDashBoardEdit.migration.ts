import { MigrationInterface, QueryRunner } from "typeorm";

export class AuditLogsTableToDashBoardEdit1764680808997 implements MigrationInterface {
  name = 'AuditLogsTableToDashBoardEdit1764680808997'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      INSERT INTO audit_events (audit_event_id, label, text, category) VALUES
      (161, 'Table to dashboard edit', 'User edited table in dashboard', 'user');
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DELETE FROM audit_events
      WHERE audit_event_id = 161;
    `);
  }
}