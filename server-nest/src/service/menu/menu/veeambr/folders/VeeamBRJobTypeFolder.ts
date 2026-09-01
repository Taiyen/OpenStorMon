import { VeeamBRFolder } from '../base/VeeamBRFolder';
import { MenuFolder, MenuLink, MenuItem } from '@xormon/common/menuResponse.dto';
import { jobCategories } from '../config/menu.config';

const HWTYPE = 'veeambr';

/**
 * Job type folder - displays aggregate pages and Items folder for a specific job type
 * Job type label is resolved from menu.config.ts
 */
export class VeeamBRJobTypeFolder extends VeeamBRFolder {
  private jobType: string;
  private jobTypeLabel: string;

  constructor(
    itemId?: string,
    request?: any,
    groupId?: string,
    jobType?: string,
    jobTypeLabel?: string
  ) {
    super(itemId, request, groupId);
    this.jobType = jobType || 'backupjob';
    // Resolve label from config if not explicitly provided
    this.jobTypeLabel = jobTypeLabel || jobCategories[this.jobType]?.label || 'Backup Job';
  }

  protected async getLinks(): Promise<MenuItem[]> {
    const menuItems: MenuItem[] = [];

    if (!this.itemId) {
      return menuItems;
    }

    // 1. Add aggregate pages from config (typically 'totals')
    const config = jobCategories[this.jobType];
    if (config) {
      for (const pageKey of config.aggregatePages) {
        const label = pageKey.charAt(0).toUpperCase() + pageKey.slice(1);
        menuItems.push(
          new MenuLink(
            label,
            `${HWTYPE}/jobs-${this.jobType}-${pageKey}?item_id=${this.itemId}`,
            pageKey
          )
        );
      }
    }

    // 2. Add Items folder for individual job items
    const { VeeamBRMenuFactory } = await import('../VeeamBRMenuFactory');
    menuItems.push(
      new MenuFolder(
        'Items',
        `${HWTYPE}/jobs-${this.jobType}-items?ids=${this.itemId}`,
        HWTYPE,
        this.jobType,
        this.itemId,
        VeeamBRMenuFactory.routableFolder(`jobs-${this.jobType}-items`)
      )
    );

    return menuItems;
  }
}
