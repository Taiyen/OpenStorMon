import { MigrationInterface, QueryRunner } from "typeorm";

export class CfgTrackerRename1784788298617 implements MigrationInterface {
  name = 'CfgTrackerRename1784788298617'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      UPDATE audit_events SET label = 'Change tracker filter add', text = 'User added Change tracker filter' WHERE audit_event_id = 142
    `);
    await queryRunner.query(`
      UPDATE audit_events SET label = 'Change tracker filter edit', text = 'User edited Change tracker filter' WHERE audit_event_id = 143
    `);
    await queryRunner.query(`
      UPDATE audit_events SET label = 'Change tracker filter delete', text = 'User deleted Change tracker filter' WHERE audit_event_id = 144
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      UPDATE audit_events SET label = 'CFG tracker filter add', text = 'User added CFG tracker filter' WHERE audit_event_id = 142
    `);
    await queryRunner.query(`
      UPDATE audit_events SET label = 'CFG tracker filter edit', text = 'User edited CFG tracker filter' WHERE audit_event_id = 143
    `);
    await queryRunner.query(`
      UPDATE audit_events SET label = 'CFG tracker filter  delete', text = 'User deleted CFG tracker filter' WHERE audit_event_id = 144
    `);
  }

}
