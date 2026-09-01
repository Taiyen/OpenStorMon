import { MigrationInterface, QueryRunner } from "typeorm";

export class GrafanaImportedItem1744114317892 implements MigrationInterface {
  name = 'GrafanaImportedItem1744114317892'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "grafana_graphs" RENAME TO "grafana_items";`);
    await queryRunner.query(`ALTER TABLE "grafana_items" RENAME COLUMN grafana_graph_uid TO grafana_item_uid;`);
    await queryRunner.query(`ALTER TABLE "grafana_items" ALTER COLUMN interval DROP NOT NULL;`);
    await queryRunner.query(`ALTER TABLE "grafana_items" ALTER COLUMN interval DROP DEFAULT`);
    await queryRunner.query(`ALTER TABLE "grafana_items" ADD COLUMN "type" varchar NOT NULL DEFAULT 'graph';`);
    await queryRunner.query(`ALTER TABLE "grafana_items" ADD COLUMN "id" varchar NULL`);
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "grafana_items" DROP COLUMN "id";`);
    await queryRunner.query(`ALTER TABLE "grafana_items" DROP COLUMN "type";`);
    await queryRunner.query(`ALTER TABLE "grafana_items" ALTER COLUMN interval SET DEFAULT 'year'::dashboard_interval_v1`);
    await queryRunner.query(`ALTER TABLE "grafana_items" ALTER COLUMN interval SET NOT NULL;`);
    await queryRunner.query(`ALTER TABLE "grafana_items" RENAME COLUMN grafana_item_uid TO grafana_graph_uid;`);
    await queryRunner.query(`ALTER TABLE "grafana_items" RENAME TO "grafana_graphs";`);
  }
}