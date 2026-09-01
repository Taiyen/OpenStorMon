import { MigrationInterface, QueryRunner } from "typeorm";

export class ChangeAuditEventText1739180925936 implements MigrationInterface {
  name = 'ChangeAuditEventText1739180925936'

  public async up(queryRunner: QueryRunner): Promise<void> {
    //update text of value in audit_event table with id 4
    await queryRunner.query(`UPDATE audit_events SET text = 'User edited hostcfg' WHERE audit_event_id = 4`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {

  }

}