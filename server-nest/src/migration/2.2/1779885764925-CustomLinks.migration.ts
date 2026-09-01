import { MigrationInterface, QueryRunner } from 'typeorm';

export class CustomLinks1779885764925 implements MigrationInterface {
  name = 'CustomLinks1779885764925'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS public.custom_links (
        id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        item_id varchar,
        hostcfg_id varchar,
        label varchar NOT NULL,
        url text NOT NULL,
        color varchar NOT NULL,
        new_tab boolean DEFAULT false NOT NULL,
        CONSTRAINT fk_custom_links_item
          FOREIGN KEY (item_id)
          REFERENCES public.object_items (item_id)
          ON DELETE CASCADE
          ON UPDATE CASCADE,
        CONSTRAINT fk_custom_links_hostcfg
          FOREIGN KEY (hostcfg_id)
          REFERENCES public.hostcfg (hostcfg_id)
          ON DELETE CASCADE
          ON UPDATE CASCADE
      );
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS public.colors (
        id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        color varchar NOT NULL,
        description varchar
      );
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS public.colors`);
    await queryRunner.query(`DROP TABLE IF EXISTS public.custom_links`);
  }
}