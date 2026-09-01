import { MigrationInterface, QueryRunner, TableColumn } from "typeorm";

export class HsHistorySilentColumn1784000000000 implements MigrationInterface {
  name = 'HsHistorySilentColumn1784000000000'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.addColumn("public.health_status_history", new TableColumn({
      name: "silent",
      type: "boolean",
      isNullable: false,
      default: false
    }))
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.dropColumn("public.health_status_history", "silent");
  }

}
