import { MigrationInterface, QueryRunner } from "typeorm";

export class AgentMappingUpdatedAt1783495144000 implements MigrationInterface {
  name = 'AgentMappingUpdatedAt1783495144000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE public.agent_mappings
      ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE public.agent_mappings
      DROP COLUMN IF EXISTS updated_at
    `);
  }
}
