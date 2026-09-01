import { MigrationInterface, QueryRunner } from "typeorm";

export class AlertingPropertyKeysChangeDefault1771326651729 implements MigrationInterface {
  name = 'AlertingPropertyKeysChangeDefault1771326651729';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      alter table alerting
      alter column property_keys set default '[]'::jsonb;
      `
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      alter table alerting
      alter column property_keys set default '{}'::jsonb;
      `
    );
  }

}
