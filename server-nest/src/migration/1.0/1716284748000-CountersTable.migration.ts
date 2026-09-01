import { MigrationInterface, QueryRunner } from "typeorm";

export class CountersTable1716284748000 implements MigrationInterface {
  name = 'CountersTable1716284748000'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS public.counters (
        item_id varchar NOT NULL,
        counters jsonb NULL,
        updated_at timestamptz NULL,
        CONSTRAINT counters_pk PRIMARY KEY (item_id)
      );
  `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP TABLE IF EXISTS public.counters;
  `);
  }

}