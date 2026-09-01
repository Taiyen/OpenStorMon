import { MigrationInterface, QueryRunner } from "typeorm";

export class ItemPropertyChanges1730295189340 implements MigrationInterface {
  name = 'ItemPropertyChanges1730295189340'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE public.item_property_changes (
        item_id varchar NOT NULL,
        property_name varchar NOT NULL,
        old_value varchar NULL,
        new_value varchar NULL,
        "timestamp" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_52b39d2694dbfbb51e8aa600b08" PRIMARY KEY (item_id, property_name, timestamp)
      );
      ALTER TABLE public.item_property_changes ADD CONSTRAINT "FK_01b24ee67af22999968e768cf00" FOREIGN KEY (item_id) REFERENCES public.object_items(item_id) ON DELETE CASCADE;
    `);
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP TABLE IF EXISTS public.item_property_changes;
    `);
  }
  
}