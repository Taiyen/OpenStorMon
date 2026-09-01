import { MigrationInterface, QueryRunner, Table } from "typeorm";

export class ServerGRoup1714977723529 implements MigrationInterface {
  name = 'ServerGRoup1714977723529'

  public async up(queryRunner: QueryRunner): Promise<void> {

    await queryRunner.createTable(new Table({
      name: "server_group",
      columns: [
        {
          name: "server_group_id",
          isPrimary: true,
          type: "Varchar",
          default: "uuid_generate_v4()"
        },
        {
          name: "label",
          type: "varchar",
          isNullable: false
        },
        {
          name: "description",
          type: "varchar",
          isNullable: true
        },
        {
          name: "user_id",
          type: "int4",
          isNullable: true
        },
      ]
    }));    
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.dropTable("server_group");
  }

}