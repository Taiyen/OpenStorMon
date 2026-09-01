import { MigrationInterface, QueryRunner } from "typeorm";

export class GrafanaIntegration1736843516020 implements MigrationInterface {
  name = 'GrafanaIntegration1736843516020'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE public.grafana_graphs (
        grafana_graph_uid uuid NOT NULL DEFAULT uuid_generate_v4(),
        grafana_dashboard_uid varchar NOT NULL,
        url varchar NOT NULL,
        tab varchar NOT NULL,
        subtab varchar NULL,
        "interval" public.dashboard_interval_v1 NOT NULL DEFAULT 'year'::dashboard_interval_v1,
        CONSTRAINT "PK_7d9e599ef83ebcd03f3907ec397" PRIMARY KEY (grafana_graph_uid)
      );
    `);
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP TABLE public.grafana_graphs;
    `);
  }
  
}