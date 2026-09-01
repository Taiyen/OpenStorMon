import { CommvaultFolder } from '../base/CommvaultFolder';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { MenuFolder, MenuLink, MenuItem } from '@xormon/common/menuResponse.dto';
import { jobsCategories } from '../config/menu.config.v2';

const HWTYPE = HwTypeKey.COMMVAULT || 'commvault';

/**
 * Job Type Category Folder (e.g., VM Backup, SQL Backup)
 * Uses simplified config from menu.config.v2.ts
 *
 * Creates:
 * - Totals (page) - if in aggregatePages
 * - Items (folder) - auto-generated from database
 */
export class CommvaultJobTypeCategoryFolder extends CommvaultFolder {
  private categoryKey: string; // e.g., 'vmbackup', 'sqlbackup'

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
    const categoryConfig = jobsCategories[this.categoryKey];

    if (!categoryConfig) {
      return menuItems;
    }

    // 1. Add aggregate pages (Totals) if configured
    if (categoryConfig.aggregatePages) {
      for (const pageType of categoryConfig.aggregatePages) {
        const pageLabels: Record<string, string> = {
          totals: 'Totals'
        };

        menuItems.push(
          new MenuLink(
            pageLabels[pageType] || pageType,
            `${HWTYPE}/jobs-${this.categoryKey}-${pageType}?item_id=${this.itemId}`,
            pageType
          )
        );
      }
    }

    // 2. Add "Items" folder (lists individual jobs)
    // Jobs in DB have subsystem matching job type (e.g., 'sqlbackup', 'vmbackup')
    // Parent is category item (e.g., '..._jobs_sqlbackup')
    const items = await this.repository.findBySubsystem(categoryConfig.subsystem, this.itemId);

    if (items.length > 0) {
      const { CommvaultMenuFactory } = await import('../CommvaultMenuFactory');
      menuItems.push(
        new MenuFolder(
          'Items',
          `${HWTYPE}/jobs-${this.categoryKey}-items?ids=${this.itemId}`,
          HWTYPE,
          `${this.categoryKey}_items`, // Unique subsystem for routing
          this.itemId,
          CommvaultMenuFactory.routableFolder(`jobs-${this.categoryKey}-items`)
        )
      );
    }

    return menuItems;
  }
}


