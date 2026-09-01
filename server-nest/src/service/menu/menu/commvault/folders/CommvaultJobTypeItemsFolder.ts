import { CommvaultFolder } from '../base/CommvaultFolder';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { MenuLink, MenuItem } from '@xormon/common/menuResponse.dto';
import { jobsCategories } from '../config/menu.config.v2';

const HWTYPE = HwTypeKey.COMMVAULT || 'commvault';

/**
 * Job Type Items Folder
 * Lists individual jobs of a specific type (Job-123, Job-456, etc.)
 * Each item links to a page with tabs defined in config (itemTabs)
 * Inherits selectedItemId propagation from CommvaultFolder base class
 */
export class CommvaultJobTypeItemsFolder extends CommvaultFolder {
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

    // Load all jobs for this category
    // Jobs in DB have subsystem matching job type (e.g., 'sqlbackup', 'vmbackup')
    // Parent is category item (e.g., '..._jobs_sqlbackup')
    const items = await this.repository.findBySubsystem(categoryConfig.subsystem, this.itemId);

    // Create menu link for each job (Job-123, Job-456, etc.)
    // Each item links to a page with tabs
    for (const item of items) {
      menuItems.push(
        new MenuLink(
          item.label || item.item_id,
          `${HWTYPE}/${categoryConfig.subsystem}?item_id=${item.item_id}`,
          categoryConfig.subsystem // Use category subsystem for routing (vmbackup, sqlbackup)
        )
      );
    }

    return menuItems;
  }
}


