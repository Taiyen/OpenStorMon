import { MigrationInterface, QueryRunner, TableColumn } from "typeorm";

export class HsHistoryAlertedColumn1727679153975 implements MigrationInterface {
  name = 'HsHistoryAlertedColumn1727679153975'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.addColumn("public.health_status_history", new TableColumn({
      name: "alerted",
      type: "boolean",
      isNullable: true,
      default: null
    }))
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.dropColumn("public.health_status_history", "alerted");
  }
  
}