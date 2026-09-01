import { MigrationInterface, QueryRunner } from "typeorm";

export class CfgTrackerFilters1737970552147 implements MigrationInterface {
  name = 'CfgTrackerFilters1737970552147'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE public.item_property_change_filters (
        filter_id uuid NOT NULL DEFAULT uuid_generate_v4(),
        "label" varchar NOT NULL,
        user_id int4 NULL,
        group_id int4 NULL,
        CONSTRAINT "PK_7189aeb369f99796c31d5e84759" PRIMARY KEY (filter_id)
      );

      ALTER TABLE public.item_property_change_filters ADD CONSTRAINT "FK_525c0007b12211ad715fb070858" FOREIGN KEY (user_id) REFERENCES public.users(user_id) ON DELETE CASCADE;
      ALTER TABLE public.item_property_change_filters ADD CONSTRAINT "FK_fbdebf1f201e6d4ff07ffd00a2b" FOREIGN KEY (group_id) REFERENCES public."groups"(group_id) ON DELETE CASCADE;
    `);

    await queryRunner.query(`
      CREATE TABLE public.item_property_change_filter_rules (
        filter_rule_id uuid NOT NULL DEFAULT uuid_generate_v4(),
        filter_id uuid NOT NULL,
        "class" varchar NULL,
        hw_type varchar NULL,
        subsystem varchar NULL,
        item_group_id uuid NULL,
        properties _text NOT NULL,
        CONSTRAINT "PK_ae8f99f02f903323a952eed00c7" PRIMARY KEY (filter_rule_id),
        CONSTRAINT "REL_c821b1a242683f8935ae628fd1" UNIQUE (item_group_id)
      );

      ALTER TABLE public.item_property_change_filter_rules ADD CONSTRAINT "FK_0a82d6ff4c18fe65c3d06b4bd74" FOREIGN KEY (filter_id) REFERENCES public.item_property_change_filters(filter_id) ON DELETE CASCADE;
      ALTER TABLE public.item_property_change_filter_rules ADD CONSTRAINT "FK_9b134b20d818e3fceece240d624" FOREIGN KEY ("class") REFERENCES public.classes("class") ON DELETE CASCADE;
      ALTER TABLE public.item_property_change_filter_rules ADD CONSTRAINT "FK_c821b1a242683f8935ae628fd11" FOREIGN KEY (item_group_id) REFERENCES public.item_groups(item_group_id);
      ALTER TABLE public.item_property_change_filter_rules ADD CONSTRAINT "FK_f210e5e3b79fc2c24d701525778" FOREIGN KEY (hw_type) REFERENCES public.hw_types(hw_type) ON DELETE CASCADE;
    `);
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP TABLE public.item_property_change_filter_rules;
      DROP TABLE public.item_property_change_filters;
    `);
  }
  
}