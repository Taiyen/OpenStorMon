import { MigrationInterface, QueryRunner } from "typeorm";

export class DashboardTable1760342627519 implements MigrationInterface {
  name = 'DashboardTable1760342627519'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "dashboard_graphs" RENAME TO "dashboard_items";`);
    await queryRunner.query(`ALTER TABLE "dashboard_items" RENAME COLUMN dashboard_graph_id TO dashboard_item_id;`);
    await queryRunner.query(`ALTER TABLE "dashboard_items" ADD COLUMN "type" varchar NOT NULL DEFAULT 'graph';`);
    await queryRunner.query(`ALTER TABLE "dashboard_items" ADD COLUMN IF NOT EXISTS "id" varchar NULL`);
    await queryRunner.query(`ALTER TABLE "dashboard_items" ALTER COLUMN "interval" DROP NOT NULL;`);

    await queryRunner.query(`ALTER TABLE "grafana_items" ADD COLUMN "tabId" varchar NULL`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "grafana_items" DROP COLUMN "tabId";`);

    await queryRunner.query(`ALTER TABLE "dashboard_items" ALTER COLUMN "interval" SET NOT NULL;`);
    await queryRunner.query(`ALTER TABLE "dashboard_items" DROP COLUMN "id";`);
    await queryRunner.query(`ALTER TABLE "dashboard_items" DROP COLUMN "type";`);
    await queryRunner.query(`ALTER TABLE "dashboard_items" RENAME COLUMN dashboard_item_id TO dashboard_graph_id;`);
    await queryRunner.query(`ALTER TABLE "dashboard_items" RENAME TO "dashboard_graphs";`);
  }

}