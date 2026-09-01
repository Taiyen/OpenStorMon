import { MigrationInterface, QueryRunner } from "typeorm";

export class AuditLogsLoginFailed1765200000000 implements MigrationInterface {
  name = 'AuditLogsLoginFailed1765200000000'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      INSERT INTO audit_events (audit_event_id, label, text, category) VALUES
      (29, 'Login failed', 'Failed login attempt', 'system');
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DELETE FROM audit_events
      WHERE audit_event_id = 29;
    `);
  }
}
