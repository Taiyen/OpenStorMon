import { MigrationInterface, QueryRunner, TableColumn } from "typeorm";

export class ItemGroupExclude1737979792906 implements MigrationInterface {
  name = 'ItemGroupExclude1737979792906'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.addColumn("public.item_groups", new TableColumn({
      name: "exclude_regex",
      type: "_text",
      isNullable: true
    }))
    await queryRunner.addColumn("public.item_group_items", new TableColumn({
      name: "exclude",
      type: "bool",
      default: false
    }))
    await queryRunner.addColumn("public.item_group_tags", new TableColumn({
      name: "exclude",
      type: "bool",
      default: false
    }))
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.dropColumn("public.item_groups", "exclude_regex");
    await queryRunner.dropColumn("public.item_group_items", "exclude");
    await queryRunner.dropColumn("public.item_group_tags", "exclude");
  }
  
}