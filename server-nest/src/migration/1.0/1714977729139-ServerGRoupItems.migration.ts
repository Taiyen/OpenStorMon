import { MigrationInterface, QueryRunner, Table, TableForeignKey } from "typeorm";

export class ServerGRoupItems1714977729139 implements MigrationInterface {
  name = 'ServerGRoupItems1714977729139'

  public async up(queryRunner: QueryRunner): Promise<void> {

    await queryRunner.createTable(new Table({
      name: "server_group_items",
      columns: [
        {
          name: "server_group_id",
          type: "varchar",
          isPrimary: true
        },
        {
          name: "item_id",
          type: "varchar",
          isPrimary: true
        },
        {
          name: "created_at",
          type: "timestamptz",
          isNullable: false,
          default: "now()"
        }
      ]
    }));

    await queryRunner.createForeignKeys("server_group_items", [
      new TableForeignKey({
        columnNames: ["server_group_id"],
        referencedColumnNames: ["server_group_id"],
        referencedTableName: "server_group",
        onDelete: "CASCADE",
      }),
      new TableForeignKey({
        columnNames: ["item_id"],
        referencedColumnNames: ["item_id"],
        referencedTableName: "object_items",
        onDelete: "CASCADE",
      }),
    ]);

  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.dropTable("server_group_items");
  }

}