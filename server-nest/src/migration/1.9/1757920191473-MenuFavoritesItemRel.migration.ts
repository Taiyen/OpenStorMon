import { MigrationInterface, QueryRunner } from "typeorm";

export class MenuFavoritesItemRel1757920191473 implements MigrationInterface {
  name = 'MenuFavoritesItemRel1757920191473'

  public async up(queryRunner: QueryRunner): Promise<void> {

    await queryRunner.query(`ALTER TABLE "menu_favorites" ADD "item_id" character varying references public."object_items"("item_id") ON DELETE CASCADE ON UPDATE CASCADE`);
    //set item_id from url, cos it has item_id=XXXX-XXXX-XXXX
    await queryRunner.query(`UPDATE "menu_favorites" SET "item_id" = (SELECT split_part(split_part(url, 'item_id=', 2), '&', 1) FROM public."menu_favorites" as m2 WHERE m2.url = "menu_favorites"."url" LIMIT 1)`);

  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "menu_favorites" DROP COLUMN "item_id"`);
  }

}