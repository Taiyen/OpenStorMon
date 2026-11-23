import { MigrationInterface, QueryRunner } from "typeorm";

export class ApplicationUpgradeAudit1785849218205 implements MigrationInterface {
  name = 'ApplicationUpgradeAudit1785849218205';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      INSERT INTO audit_events (audit_event_id, label, text, category) VALUES
      (30, 'Application upgrade', 'Application was upgraded', 'system'),
      (31, 'Application downgrade', 'Application was downgraded', 'system')
      ON CONFLICT (audit_event_id) DO NOTHING;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DELETE FROM audit_events
      WHERE audit_event_id IN (30, 31);
    `);
  }
}
