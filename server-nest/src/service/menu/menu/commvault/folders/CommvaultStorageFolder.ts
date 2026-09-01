import { CommvaultFolder } from '../base/CommvaultFolder';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { MenuFolder, MenuItem } from '@xormon/common/menuResponse.dto';
import { storageCategories } from '../config/menu.config.v2';

const HWTYPE = HwTypeKey.COMMVAULT || 'commvault';

/**
 * Storage folder - displays storage categories (MediaAgents, Disk Storages, etc.)
 */
export class CommvaultStorageFolder extends CommvaultFolder {
  protected async getLinks(): Promise<MenuItem[]> {
    const menuItems: MenuItem[] = [];

    if (!this.itemId) {
      return menuItems;
    }

    const deviceId = this.getDeviceId();
    const archCategories = await this.repository.findArchitectureChildren(this.itemId);
    const { CommvaultMenuFactory } = await import('../CommvaultMenuFactory');

    for (const [key, categoryConfig] of Object.entries(storageCategories)) {
      const archNode = archCategories.find(c => c.subsystem === key);
      if (!archNode) {
        continue;
      }

      const items = await this.repository.findBySubsystem(categoryConfig.subsystem, deviceId);
      if (items.length > 0) {
        menuItems.push(
          new MenuFolder(
            categoryConfig.label,
            `${HWTYPE}/storage-${key}?ids=${archNode.item_id}`,
            HWTYPE,
            archNode.subsystem,
            archNode.item_id,
            CommvaultMenuFactory.routableFolder(`storage-${key}`)
          )
        );
      }
    }

    return menuItems;
  }
}
