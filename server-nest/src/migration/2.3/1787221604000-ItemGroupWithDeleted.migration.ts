import { MigrationInterface, QueryRunner, TableColumn } from "typeorm";

export class ItemGroupWithDeleted1787221604000 implements MigrationInterface {
  name = 'ItemGroupWithDeleted1787221604000'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.addColumn("public.item_groups", new TableColumn({
      name: "withDeleted",
      type: "bool",
      isNullable: false,
      default: false
    }))
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.dropColumn("public.item_groups", "withDeleted");
  }

}
