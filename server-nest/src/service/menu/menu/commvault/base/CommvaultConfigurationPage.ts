import { CommvaultPage } from './CommvaultPage';
import { Tab, Box } from '@xormon/common/pageResponse.dto';
import { CommvaultConfigurationHelper } from '../helpers/CommvaultConfigurationHelper';
import { Request } from 'express';

/**
 * Configuration Page for Storage categories
 * Displays all items in category with all views as tabs
 * Each table includes item_id reference in first column linking to item page
 *
 * URL format: commvault/storage-{category}-configuration?item_id={deviceId}
 * Example: commvault/storage-mediaagents-configuration?item_id=xxx
 */
export class CommvaultConfigurationPage extends CommvaultPage {
  private subsystem: string;
  private categoryKey: string; // e.g., 'mediaagents', 'diskstorages'

  constructor(
    subsystem: string,
    itemId?: string,
    request?: Request,
    groupId?: string,
    categoryKey?: string
  ) {
    super(itemId, request, groupId);
    this.subsystem = subsystem;
    this.categoryKey = categoryKey || '';
  }

  protected async getPageTitle(): Promise<string> {
    return 'Configuration';
  }

  protected async renderContent(): Promise<Tab<Box>[]> {
    if (!this.itemId) {
      console.error(`[CommvaultConfigurationPage] No itemId (deviceId) provided for subsystem ${this.subsystem}`);
      return [{
        title: 'Configuration',
        content: []
      }];
    }

    try {
      // Load ALL items for this category (not just one item)
      const items = await this.repository.findBySubsystem(this.subsystem, this.getDeviceId());

      if (items.length === 0) {
        // console.log(`[CommvaultConfigurationPage] No items found for subsystem ${this.subsystem}`);
        return [{
          title: 'Configuration',
          content: []
        }];
      }

      // console.log(`[CommvaultConfigurationPage] Found ${items.length} items for subsystem ${this.subsystem}`);

      // Load data for all items
      const loader = this.loaderFactory.getLoader(this.subsystem);
      const allItemsData: any[] = [];

      for (const item of items) {
        try {
          const itemData = await loader.loadOne(item.item_id);
          if (itemData) {
            const dataArray = Array.isArray(itemData) ? itemData : [itemData];
            // Add item_id to each data row for URL generation
            dataArray.forEach(row => {
              row._item_id = item.item_id;
              row._item_label = item.label;
            });
            allItemsData.push(...dataArray);
          }
        } catch (error) {
          console.error(`[CommvaultConfigurationPage] Error loading data for item ${item.item_id}:`, error);
        }
      }

      if (allItemsData.length === 0) {
        console.error(`[CommvaultConfigurationPage] No data loaded for any items`);
        return [{
          title: 'Configuration',
          content: []
        }];
      }

      // Get all views for this subsystem
      const views = CommvaultConfigurationHelper.getViewsForSubsystem(this.subsystem);

      // Create tabs from all views
      const tabs: Tab<Box>[] = [];

      for (const [viewName, viewConfig] of Object.entries(views)) {
        try {
          // Create table with URL references in first column
          // Use standard method - duplicate name columns are already removed from overview views
          const table = this.createTableFromViewWithUrls(this.subsystem, viewName, allItemsData);
          tabs.push({
            title: viewConfig.title,
            content: [table]
          });
        } catch (error) {
          console.error(`[CommvaultConfigurationPage] Error creating tab for view '${viewName}':`, error);
          // Skip invalid views but continue with others
        }
      }

      if (tabs.length === 0) {
        console.error(`[CommvaultConfigurationPage] No tabs created for subsystem: ${this.subsystem}`);
        return [{
          title: 'Configuration',
          content: []
        }];
      }

      return tabs;
    } catch (error) {
      console.error(`[CommvaultConfigurationPage] Error loading configuration:`, error);
      return [{
        title: 'Error',
        content: []
      }];
    }
  }

}

