import { VeeamBRFolder } from '../base/VeeamBRFolder';
import { MenuLink, MenuItem } from '@xormon/common/menuResponse.dto';
import { jobCategories } from '../config/menu.config';

const HWTYPE = 'veeambr';

/**
 * Job items folder - displays individual job items for a specific job type
 * Similar to VeeamBRRepositoryItemsFolder but for jobs
 */
export class VeeamBRJobItemsFolder extends VeeamBRFolder {
  private jobType: string;

  constructor(itemId?: string, request?: any, groupId?: string, jobType?: string) {
    super(itemId, request, groupId);
    this.jobType = jobType || 'backupjob';
  }

  protected async getLinks(): Promise<MenuItem[]> {
    const menuItems: MenuItem[] = [];

    if (!this.itemId) {
      return menuItems;
    }

    const config = jobCategories[this.jobType];
    if (!config) {
      return menuItems;
    }

    // Get all job items for this job type
    const jobs = await this.repository.findBySubsystem(config.subsystem, this.getDeviceId());

    for (const job of jobs) {
      menuItems.push(
        new MenuLink(
          job.label || job.item_id,
          `${HWTYPE}/${this.jobType}?item_id=${job.item_id}`,
          this.jobType,
          job.item_id
        )
      );
    }

    return menuItems;
  }
}
