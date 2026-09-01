import { VeeamBRFolder } from '../base/VeeamBRFolder';
import { MenuFolder, MenuLink, MenuItem } from '@xormon/common/menuResponse.dto';
import { jobCategories } from '../config/menu.config';

const HWTYPE = 'veeambr';

/**
 * Jobs folder - displays job categories and totals.
 * Job types are driven by jobCategories in menu.config.ts
 */
export class VeeamBRJobsFolder extends VeeamBRFolder {

  protected async getLinks(): Promise<MenuItem[]> {
    const menuItems: MenuItem[] = [];

    if (!this.itemId) {
      return menuItems;
    }

    // 1. Add Totals page (aggregated metrics for all jobs)
    menuItems.push(
      new MenuLink(
        'Totals',
        `${HWTYPE}/jobs-totals?item_id=${this.itemId}`,
        'totals'
      )
    );

    // 2. Add job type folders based on available data (from config)
    const { VeeamBRMenuFactory } = await import('../VeeamBRMenuFactory');
    for (const [key, config] of Object.entries(jobCategories)) {
      const jobs = await this.repository.findBySubsystem(config.subsystem, this.getDeviceId());
      if (jobs.length > 0) {
        menuItems.push(
          new MenuFolder(
            config.label,
            `${HWTYPE}/jobs-${key}?ids=${this.itemId}`,
            HWTYPE,
            config.subsystem,
            this.itemId,
            VeeamBRMenuFactory.routableFolder(`jobs-${key}`)
          )
        );
      }
    }

    return menuItems;
  }
}
