import { CommvaultFolder } from '../base/CommvaultFolder';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { MenuFolder, MenuLink, MenuItem } from '@xormon/common/menuResponse.dto';
import { jobsCategories } from '../config/menu.config.v2';

const HWTYPE = HwTypeKey.COMMVAULT || 'commvault';

/**
 * Jobs folder - displays Totals + job type categories
 * Uses new config system (menu.config.v2.ts)
 * Structure: Jobs → [Totals, VM Backup, SQL Backup, ...]
 */
export class CommvaultJobsFolder extends CommvaultFolder {
  protected async getLinks(): Promise<MenuItem[]> {
    const menuItems: MenuItem[] = [];

    if (!this.itemId) {
      return menuItems;
    } 

    // 1. Add "Totals" page (aggregated for all job types)
    menuItems.push(
      new MenuLink(
        'Totals',
        `${HWTYPE}/jobs-totals?item_id=${this.itemId}`,
        'totals'
      )
    );

    // 2. Create menu folders for each job type category (VM Backup, SQL Backup, ...)
    // Categories are virtual - displayed only if jobs of that type exist
    // Jobs have subsystem matching job type (e.g., 'sqlbackup', 'vmbackup')
    const { CommvaultMenuFactory } = await import('../CommvaultMenuFactory');
    for (const [key, categoryConfig] of Object.entries(jobsCategories)) {
      // Check if jobs exist for this category type
      // Jobs have parent = this.itemId (_jobs folder) and subsystem = job type
      const jobs = await this.repository.findBySubsystem(categoryConfig.subsystem, this.itemId);

      if (jobs.length > 0) {
        // Category folder uses this.itemId as parent (jobs are children of _jobs folder)
        menuItems.push(
          new MenuFolder(
            categoryConfig.label,
            `${HWTYPE}/jobs-${key}?ids=${this.itemId}`,
            HWTYPE,
            key, // Use config key (vmbackup, sqlbackup, etc.) as subsystem
            this.itemId, // Jobs folder is parent
            CommvaultMenuFactory.routableFolder(`jobs-${key}`)
          )
        );
      }
    }

    return menuItems;
  }
}


