import { MigrationInterface, QueryRunner } from "typeorm";

export class AuditLogsDefaultDashboard1764576907649 implements MigrationInterface {
  name = 'AuditLogsDefaultDashboard1764576907649'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      INSERT INTO audit_events (audit_event_id, label, text, category) VALUES
      (158, 'Default dashboard', 'User set default dashboard', 'user'),
      (159, 'Table to dashboard add', 'User added table to dashboard', 'user'),
      (160, 'Table to dashboard delete', 'User deleted table from dashboard', 'user');
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DELETE FROM audit_events
      WHERE audit_event_id BETWEEN 158 AND 160;
    `);
  }
}