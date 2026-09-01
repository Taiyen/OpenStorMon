import { MigrationInterface, QueryRunner } from "typeorm";

export class AlertingLaunchValue1764321204702 implements MigrationInterface {
  name = 'AlertingLaunchValue1764321204702';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      alter table alerting_launches
      add column if not exists value text NULL;
      `
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      alter table alerting_launches
      drop column value;
      `
    );
  }

}