import { MigrationInterface, QueryRunner } from "typeorm";

export class SnapshotUpdatedAt1777283444841 implements MigrationInterface {
  name = 'SnapshotUpdatedAt1777283444841'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE public.snapshots
      ADD COLUMN updated_at TIMESTAMPTZ DEFAULT now();
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE public.snapshots
      DROP COLUMN IF EXISTS updated_at;
    `);
  }
}
