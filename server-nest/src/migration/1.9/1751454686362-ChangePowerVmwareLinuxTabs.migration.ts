import { MigrationInterface, QueryRunner } from "typeorm";
import { DatabaseHelper, IChangeDashboardTab } from "@xormon/config/DatabaseHelper";
import { DashboardWrapper } from "@xormon/service/dashboard/DashboardWrapper";
import { Request } from 'express';
import { DashboardItem } from "@xormon/entity/dashboardItem.entity";
import { createDataSource, getDataSource } from "@xormon/config/dataSource";
import { initializeTransactionalContext, StorageDriver } from "typeorm-transactional";
import { MenuHandler } from "@xormon/service/menu/MenuHandler";
import { Page } from "@dto/pageResponse.dto";

export class ChangePowerVmwareLinuxTabs1751454686362 implements MigrationInterface {
  name = 'ChangePowerVmwareLinuxTabs1751454686362'

  public async up(queryRunner: QueryRunner): Promise<void> {

    await queryRunner.query(`
      ALTER TABLE public.dashboard_graphs ADD COLUMN IF NOT EXISTS "tabId" VARCHAR NULL;
    `);

    const definitions = DashboardWrapper.TAB_MIGRATED;
    for (const hwType in definitions) {
      for (const subsystem in definitions[hwType]) {
        for (const definition of definitions[hwType][subsystem]) {
          await DatabaseHelper.changeDashboardTab(hwType, subsystem, true, definition, true, queryRunner.manager);
        }
      }
    }

    const request: Request = {
      session: {
        userId: 1,
      },
    } as unknown as Request; // Fake request object to identify user by id

    // need for DashboardWrapper.getGraph
    // to be able to use getDataSource() in DashboardWrapper.getGraph
    if (getDataSource() === undefined) {
      await createDataSource();
      initializeTransactionalContext({ storageDriver: StorageDriver.AUTO });
    }

    const dashboardItems: any[] = await queryRunner.query(`SELECT * FROM public.dashboard_graphs`);
    for (const dashboardItem of dashboardItems) {
      if (!dashboardItem.tabId && (dashboardItem.url.includes("/api/menu/") || dashboardItem.url.includes("/api/custom_group/"))) {
        if (dashboardItem.url.includes("/api/menu/")) {
          const { type, itemId, hwType } = DashboardWrapper.parsePageUrl(dashboardItem.url);
          const menuHandler = new MenuHandler(hwType, request);
          let page: Page;
          try {
            page = await menuHandler.getPage(type, itemId);
          } catch (e) {
            continue;
          }
          if (!page || !page.tabs) {
            continue;
          }

          let tab = page.tabs.find(t => t.title === dashboardItem.tab);
          if (dashboardItem.subtab) {
            tab = tab?.subTabs?.find(st => st.title === dashboardItem.subtab);
          }

          if (tab && tab.tabId) {
            await queryRunner.query(`UPDATE public.dashboard_graphs SET "tabId" = $1 WHERE "dashboard_graph_id" = $2`, [tab.tabId, dashboardItem.dashboard_graph_id]);
          }
        }
      }
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE public.dashboard_graphs DROP COLUMN IF EXISTS "tabId";
    `);
  }

}