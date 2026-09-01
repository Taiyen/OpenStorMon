import { VeeamBRFolder } from '../base/VeeamBRFolder';
import { MenuFolder, MenuLink, MenuItem, Newable } from '@xormon/common/menuResponse.dto';
import { deviceConfig, deviceFolders, deviceFolderLabels } from '../config/menu.config';
import { VeeamBRJobsFolder } from './VeeamBRJobsFolder';
import { VeeamBRRepositoriesFolder } from './VeeamBRRepositoriesFolder';

const HWTYPE = 'veeambr';

const DEVICE_SUBFOLDER_CLASS: Record<string, Newable<VeeamBRFolder>> = {
  jobs: VeeamBRJobsFolder,
  repositories: VeeamBRRepositoriesFolder,
};

/**
 * Device folder - displays device pages and sub-folders (Jobs, Repositories, Proxies, etc.)
 * Pages and sub-folders are driven by menu.config.ts
 */
export class VeeamBRDeviceFolder extends VeeamBRFolder {
  protected async getLinks(): Promise<MenuItem[]> {
    const menuItems: MenuItem[] = [];

    if (!this.itemId) {
      return menuItems;
    }

    // 1. Add device pages from config
    for (const page of deviceConfig.pages) {
      menuItems.push(
        new MenuLink(
          page.label,
          `${HWTYPE}/device-${page.key}?item_id=${this.itemId}`,
          page.key
        )
      );
    }

    // 2. Sub-folders – itemId from microservice architecture in object_items
    // Note: saveArchitecture stores object_id as hw_type (veeambr), not arch object_id – match by item_id/subsystem
    const archChildren = await this.repository.findArchitectureChildren(this.itemId);
    for (const folderKey of deviceFolders) {
      const archNode = archChildren.find(
        c => c.item_id === `${this.itemId}_${folderKey}_id` || c.subsystem === `${folderKey}_id`
      );
      if (!archNode) {
        continue;
      }
      const label = deviceFolderLabels[folderKey] || folderKey;
      menuItems.push(
        new MenuFolder(
          label,
          `${HWTYPE}/${folderKey}?ids=${archNode.item_id}`,
          HWTYPE,
          folderKey,
          archNode.item_id,
          DEVICE_SUBFOLDER_CLASS[folderKey]
        )
      );
    }

    return menuItems;
  }
}
