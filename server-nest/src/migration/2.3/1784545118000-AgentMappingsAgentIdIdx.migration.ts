import { MigrationInterface, QueryRunner } from "typeorm";

export class AgentMappingsAgentIdIdx1784545118000 implements MigrationInterface {
  name = 'AgentMappingsAgentIdIdx1784545118000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`create index if not exists "idx_agent_mappings_agent_id" on public.agent_mappings using btree(agent_id);`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`drop index if exists "idx_agent_mappings_agent_id"`);
  }
}
