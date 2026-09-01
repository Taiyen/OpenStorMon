import { MigrationInterface, QueryRunner } from "typeorm";

export class AddDataUpdatedAtToHostcfg1770633750658 implements MigrationInterface {
  name = 'AddDataUpdatedAtToHostcfg1770633750658';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE hostcfg ADD COLUMN IF NOT EXISTS data_updated_at TIMESTAMP WITH TIME ZONE NULL;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE hostcfg DROP COLUMN IF EXISTS data_updated_at;
    `);
  }

}