import { CommvaultPage } from './CommvaultPage';
import { Tab, Box } from '@xormon/common/pageResponse.dto';
import { CommvaultConfigurationHelper } from '../helpers/CommvaultConfigurationHelper';
import { DevicePageConfig } from '../config/menu.config.v2';
import { Request } from 'express';

// Legacy interface for compatibility
interface PageConfig {
  key: string;
  label: string;
  view?: string;
  views?: string[];
  tables?: TableConfig[];
}

interface TableConfig {
  subsystem?: string;
  view: string;
  title?: string;
}

/**
 * Universal Virtual Page for Commvault
 * Dynamically renders content based on subsystem and view
 */
export class CommvaultVirtualPage extends CommvaultPage {
  private subsystem: string;
  private pageConfig: PageConfig;
  private menuPath: string[];

  constructor(
    subsystem: string,       // e.g., 'mediaagent'
    pageConfig: PageConfig,  // Page configuration
    menuPath: string[],      // Menu path (for config lookup)
    itemId?: string,
    request?: Request,
    groupId?: string
  ) {
    super(itemId, request, groupId);
    this.subsystem = subsystem;
    this.pageConfig = pageConfig;
    this.menuPath = menuPath;
  }

  protected async getPageTitle(): Promise<string> {
    // If single view, use its title
    if (this.pageConfig.view) {
      return CommvaultConfigurationHelper.getViewTitle(this.subsystem, this.pageConfig.view);
    }
    // Otherwise use page label
    return this.pageConfig.label;
  }

  protected async renderContent(): Promise<Tab<Box>[]> {
    const tabs: Tab<Box>[] = [];

    // Case 1: Single view (most common)
    if (this.pageConfig.view) {
      const loader = this.loaderFactory.getLoader(this.subsystem);
      const data = await loader.loadOne(this.itemId);
      return this.createTabsFromViews(this.subsystem, data);
    }

    // Case 2: Multiple views from same subsystem
    if (this.pageConfig.views && this.pageConfig.views.length > 0) {
      const loader = this.loaderFactory.getLoader(this.subsystem);
      const data = await loader.loadOne(this.itemId);
      const dataArray = Array.isArray(data) ? data : [data];

      const boxes: Box[] = [];
      for (const viewName of this.pageConfig.views) {
        const table = this.createTableFromView(this.subsystem, viewName, dataArray);
        boxes.push(table);
      }

      tabs.push({
        title: this.pageConfig.label,
        content: boxes
      });

      return tabs;
    }

    // Case 3: Multiple tables (can mix subsystems)
    if (this.pageConfig.tables && this.pageConfig.tables.length > 0) {
      const boxes: Box[] = [];

      for (const tableConfig of this.pageConfig.tables) {
        const targetSubsystem = tableConfig.subsystem || this.subsystem;
        const loader = this.loaderFactory.getLoader(targetSubsystem);
        const data = await loader.loadOne(this.itemId);
        const dataArray = Array.isArray(data) ? data : [data];

        const table = this.createTableFromView(targetSubsystem, tableConfig.view, dataArray);

        // Override label (title) if specified
        if (tableConfig.title) {
          table.label = tableConfig.title;
        }

        boxes.push(table);
      }

      tabs.push({
        title: this.pageConfig.label,
        content: boxes
      });

      return tabs;
    }

    // Fallback: empty tab
    return [{
      title: this.pageConfig.label,
      content: []
    }];
  }
}

