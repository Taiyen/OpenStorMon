import { CommvaultFolder } from '../base/CommvaultFolder';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { MenuFolder, MenuLink, MenuItem } from '@xormon/common/menuResponse.dto';
import { storageCategories } from '../config/menu.config.v2';

const HWTYPE = HwTypeKey.COMMVAULT || 'commvault';

/**
 * Storage Category Folder (e.g., MediaAgents, Disk Storages)
 * Uses simplified config from menu.config.v2.ts
 *
 * Creates:
 * - HealthStatus (page) - if in aggregatePages
 * - Totals (page) - if in aggregatePages
 * - Items (folder) - auto-generated from database
 */
export class CommvaultStorageCategoryFolder extends CommvaultFolder {
  private categoryKey: string; // e.g., 'mediaagents', 'diskstorages'

  constructor(itemId: string, request: any, groupId?: string, categoryKey?: string) {
    super(itemId, request, groupId);
    this.categoryKey = categoryKey || '';
  }

  protected async getLinks(): Promise<MenuItem[]> {
    const menuItems: MenuItem[] = [];

    if (!this.itemId || !this.categoryKey) {
      return menuItems;
    }

    // Get category config from new simplified config
    const categoryConfig = storageCategories[this.categoryKey];

    if (!categoryConfig) {
      return menuItems;
    }

    // 1. Add aggregate pages (HealthStatus, Totals, Capacity, Configuration) if configured
    if (categoryConfig.aggregatePages) {
      for (const pageType of categoryConfig.aggregatePages) {
        const pageLabels: Record<string, string> = {
          healthstatus: 'HealthStatus',
          totals: 'Totals',
          capacity: 'Capacity',
          configuration: 'Configuration'
        };

        menuItems.push(
          new MenuLink(
            pageLabels[pageType] || pageType,
            `${HWTYPE}/storage-${this.categoryKey}-${pageType}?item_id=${this.itemId}`,
            pageType
          )
        );
      }
    }

    // 2. Add "Configuration" page (shows all views as tabs) - only if not already in aggregatePages
    const hasConfigurationPage = categoryConfig.aggregatePages?.includes('configuration');
    if (!hasConfigurationPage) {
      menuItems.push(
        new MenuLink(
          'Configuration',
          `${HWTYPE}/storage-${this.categoryKey}-configuration?item_id=${this.itemId}`,
          'configuration'
        )
      );
    }

    // 3. Add "Items" folder (lists individual items)
    // Items are children of the category folder (e.g., storage_mediaagents), not the device
    const categoryFolderId = `${this.getDeviceId()}_storage_${this.categoryKey}`;
    const items = await this.repository.findBySubsystem(categoryConfig.subsystem, categoryFolderId);

    if (items.length > 0) {
      const { CommvaultMenuFactory } = await import('../CommvaultMenuFactory');
      menuItems.push(
        new MenuFolder(
          'Items',
          `${HWTYPE}/storage-${this.categoryKey}-items?ids=${this.itemId}`,
          HWTYPE,
          `${this.categoryKey}_items`, // Unique subsystem for routing
          this.itemId,
          CommvaultMenuFactory.routableFolder(`storage-${this.categoryKey}-items`)
        )
      );
    }

    return menuItems;
  }
}


