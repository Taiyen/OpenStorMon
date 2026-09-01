import { MigrationInterface, QueryRunner } from "typeorm";

export class DashboardCustomGraphs1778744699298 implements MigrationInterface {
  name = 'DashboardCustomGraphs1778744699298';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE public.dashboard_custom_graphs (
        dashboard_custom_graph_id uuid DEFAULT uuid_generate_v4() NOT NULL,
        label varchar NOT NULL,
        "class" varchar NULL,
        hw_type varchar NULL,
        subsystem varchar NULL,
        item_group_id uuid NULL,
        dashboard_item_id uuid NULL,
        user_id int4 NULL,
        per_item bool NOT NULL DEFAULT false,
        "interval" public.dashboard_interval_v1 NULL DEFAULT 'day',
        CONSTRAINT "PK_401a9b0cbc9d30f441b3ce0f949" PRIMARY KEY (dashboard_custom_graph_id),
        CONSTRAINT "REL_ef75bdcb68f66fd0110661a048" UNIQUE (item_group_id),
        CONSTRAINT "REL_fde9d5c54015f57b3ae8242e92" UNIQUE (dashboard_item_id)
      );

      ALTER TABLE public.dashboard_custom_graphs ADD CONSTRAINT "FK_0cd3140b5edd5ffd88944514461" FOREIGN KEY (user_id) REFERENCES public.users(user_id) ON DELETE CASCADE;
      ALTER TABLE public.dashboard_custom_graphs ADD CONSTRAINT "FK_c9381c0e9f623e282df275e4dcf" FOREIGN KEY ("class") REFERENCES public.classes("class") ON DELETE CASCADE;
      ALTER TABLE public.dashboard_custom_graphs ADD CONSTRAINT "FK_eb58742805408dbfe1783bff943" FOREIGN KEY (hw_type) REFERENCES public.hw_types(hw_type) ON DELETE CASCADE;
      ALTER TABLE public.dashboard_custom_graphs ADD CONSTRAINT "FK_ef75bdcb68f66fd0110661a0481" FOREIGN KEY (item_group_id) REFERENCES public.item_groups(item_group_id);
      ALTER TABLE public.dashboard_custom_graphs ADD CONSTRAINT "FK_fde9d5c54015f57b3ae8242e921" FOREIGN KEY (dashboard_item_id) REFERENCES public.dashboard_items(dashboard_item_id) ON DELETE CASCADE;
    `);
    await queryRunner.query(`
      CREATE TABLE public.dashboard_custom_graph_metrics (
        dashboard_custom_graph_metric_id uuid DEFAULT uuid_generate_v4() NOT NULL,
        dashboard_custom_graph_id uuid NOT NULL,
        metric varchar NOT NULL,
        "type" varchar NOT NULL,
        stacked bool NOT NULL,
        "order" int4 NOT NULL,
        "aggregation" varchar NULL,
        "color" varchar NULL,
        CONSTRAINT "PK_bf7172ed92c695e7b6fd56554cc" PRIMARY KEY (dashboard_custom_graph_metric_id)
      );

      ALTER TABLE public.dashboard_custom_graph_metrics ADD CONSTRAINT "FK_593e00b35626025ab79c2d89864" FOREIGN KEY (dashboard_custom_graph_id) REFERENCES public.dashboard_custom_graphs(dashboard_custom_graph_id) ON DELETE CASCADE;
    `);
    await queryRunner.query(`
      CREATE TABLE public.dashboard_page_items (
      dashboard_page_item_id uuid DEFAULT uuid_generate_v4() NOT NULL,
      url varchar NOT NULL,
      tab varchar NOT NULL,
      subtab varchar NULL,
      "tabId" varchar NULL,
      id varchar NULL,
      "interval" public.dashboard_interval_v1 NULL,
      dashboard_item_id uuid NULL,
      CONSTRAINT "PK_030ca5cd4b0ba361131c686e22f" PRIMARY KEY (dashboard_page_item_id),
      CONSTRAINT "REL_c64e6ca4f52a44c6a90eaf497c" UNIQUE (dashboard_item_id)
    );

    ALTER TABLE public.dashboard_page_items ADD CONSTRAINT "FK_c64e6ca4f52a44c6a90eaf497c7" FOREIGN KEY (dashboard_item_id) REFERENCES public.dashboard_items(dashboard_item_id) ON DELETE CASCADE;
    `);
    await queryRunner.query(`
      INSERT INTO public.dashboard_page_items (url, tab, subtab, "tabId", id, "interval", dashboard_item_id)
      SELECT url, tab, subtab, "tabId", id, interval, dashboard_item_id
      FROM public.dashboard_items
      WHERE url IS NOT NULL AND tab IS NOT NULL;
    `);
    await queryRunner.query(`
      ALTER TABLE public.dashboard_items DROP COLUMN url;
      ALTER TABLE public.dashboard_items DROP COLUMN tab;
      ALTER TABLE public.dashboard_items DROP COLUMN subtab;
      ALTER TABLE public.dashboard_items DROP COLUMN "tabId";
      ALTER TABLE public.dashboard_items DROP COLUMN id;
      ALTER TABLE public.dashboard_items DROP COLUMN interval;
      ALTER TABLE public.dashboard_items ADD COLUMN options jsonb NULL;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE public.dashboard_items ADD COLUMN url varchar NULL;
      ALTER TABLE public.dashboard_items ADD COLUMN tab varchar NULL;
      ALTER TABLE public.dashboard_items ADD COLUMN subtab varchar NULL;
      ALTER TABLE public.dashboard_items ADD COLUMN "tabId" varchar NULL;
      ALTER TABLE public.dashboard_items ADD COLUMN id varchar NULL;
      ALTER TABLE public.dashboard_items ADD COLUMN interval public.dashboard_interval_v1 NULL;
      ALTER TABLE public.dashboard_items DROP COLUMN options;
    `);
    await queryRunner.query(`
      UPDATE public.dashboard_items di
      SET
        url = dpi.url,
        tab = dpi.tab,
        subtab = dpi.subtab,
        "tabId" = dpi."tabId",
        id = dpi.id,
        interval = dpi.interval
      FROM public.dashboard_page_items dpi
      WHERE dpi.dashboard_item_id = di.dashboard_item_id;
    `);
    await queryRunner.query(`
      DROP TABLE public.dashboard_custom_graph_metrics;
      DROP TABLE public.dashboard_custom_graphs;
      DROP TABLE public.dashboard_page_items;
    `);
  }
}