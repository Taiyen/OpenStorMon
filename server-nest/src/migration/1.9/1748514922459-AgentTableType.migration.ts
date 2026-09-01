import { MigrationInterface, QueryRunner } from "typeorm";

export class AgentTableType1748514922459 implements MigrationInterface {
  name = 'AgentTableType1748514922459'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE public.agent_mappings
        ADD COLUMN type VARCHAR NULL,
        ADD COLUMN created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
      `)
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE public.agent_mappings
        DROP COLUMN type,
        DROP COLUMN created_at`
    );
  }

}