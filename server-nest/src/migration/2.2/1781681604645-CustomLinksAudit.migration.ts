import { MigrationInterface, QueryRunner } from "typeorm";

export class CustomLinksAudit1781681604645 implements MigrationInterface {
  name = 'CustomLinksAudit1781681604645';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      INSERT INTO audit_events (audit_event_id, label, text, category) VALUES
      (162, 'Custom link add', 'User added custom link', 'user'),
      (163, 'Custom link edit', 'User edited custom link', 'user'),
      (164, 'Custom link delete', 'User deleted custom link', 'user')
      ON CONFLICT (audit_event_id) DO NOTHING;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
          DELETE FROM audit_events
          WHERE audit_event_id IN (162, 163, 164);
        `);
  }
}