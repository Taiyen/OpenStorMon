import { MigrationInterface, QueryRunner } from "typeorm";

export class AgentMappingCandidates1784714000000 implements MigrationInterface {
  name = 'AgentMappingCandidates1784714000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE public.agent_mapping_candidates (
        item_id varchar NOT NULL,
        value varchar NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_agent_mapping_candidates" PRIMARY KEY (item_id),
        CONSTRAINT "FK_agent_mapping_candidates_item_id" FOREIGN KEY (item_id) REFERENCES public.object_items(item_id) ON DELETE CASCADE ON UPDATE CASCADE
      );
    `);

    await queryRunner.query(`
      CREATE INDEX "idx_agent_mapping_candidates_value" ON public.agent_mapping_candidates USING btree (value);
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE public.agent_mapping_candidates;`);
  }
}
