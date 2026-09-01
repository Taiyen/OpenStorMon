import { MigrationInterface, QueryRunner } from "typeorm";

export class AlertingPropertyKeysFixEmptyObject1773748787841 implements MigrationInterface {
  name = 'AlertingPropertyKeysFixEmptyObject1773748787841';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      UPDATE alerting
      SET property_keys = '[]'::jsonb
      WHERE property_keys = '{}'::jsonb;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
  }

}
