import { MigrationInterface, QueryRunner } from "typeorm";

export class ItemRelationObjectItemIndexes1768984305541 implements MigrationInterface {
  name = 'ItemRelationObjectItemIndexes1768984305541'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`create index if not exists "idx_item_relations_updatedat" on public.item_relations using btree(updated_at);`);
    await queryRunner.query(`create index if not exists "idx_object_items_updatedat" on public.object_items using btree(updated_at);`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`drop index if exists "idx_item_relations_updatedat"`);
    await queryRunner.query(`drop index if exists "idx_object_items_updatedat"`);
  }
}