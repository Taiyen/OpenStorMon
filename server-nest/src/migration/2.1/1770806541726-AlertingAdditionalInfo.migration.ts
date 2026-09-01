import { MigrationInterface, QueryRunner } from "typeorm";

export class AlertingAdditionalInfo1770806541726 implements MigrationInterface {
  name = 'AlertingAdditionalInfo1770806541726';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      alter table alerting
      add column if not exists property_keys jsonb not null default '{}'::jsonb;
      `
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      alter table alerting
      drop column property_keys;
      `
    );
  }

}
