import { MigrationInterface, QueryRunner } from "typeorm";

export class StorageMappingTimestamps1781568000000 implements MigrationInterface {
  name = 'StorageMappingTimestamps1781568000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE public.storage_mappings
      ADD COLUMN created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
    `);
    await queryRunner.query(`
      ALTER TABLE public.storage_mappings
      ADD COLUMN updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE public.storage_mappings
      DROP COLUMN IF EXISTS updated_at;
    `);
    await queryRunner.query(`
      ALTER TABLE public.storage_mappings
      DROP COLUMN IF EXISTS created_at;
    `);
  }
}
