import { MigrationInterface, QueryRunner } from "typeorm";

export class TagValueRules1785152163702 implements MigrationInterface {
  name = 'TagValueRules1785152163702';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS public.tag_value_rules (
        tag_value_rule_id uuid NOT NULL DEFAULT uuid_generate_v4(),
        tag_value_id uuid NOT NULL,
        item_group_id uuid NOT NULL,
        "class" varchar NOT NULL,
        hw_type varchar NULL,
        subsystem varchar NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_tag_value_rules" PRIMARY KEY (tag_value_rule_id),
        CONSTRAINT "FK_tag_value_rules_tag_value_id"
          FOREIGN KEY (tag_value_id) REFERENCES public.tag_values(tag_value_id) ON DELETE CASCADE,
        CONSTRAINT "FK_tag_value_rules_item_group_id"
          FOREIGN KEY (item_group_id) REFERENCES public.item_groups(item_group_id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS "IDX_tag_value_rules_tag_value_id"
        ON public.tag_value_rules USING btree (tag_value_id);
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS public.tag_value_rules;`);
  }
}