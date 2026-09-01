import { CommvaultFolder } from '../base/CommvaultFolder';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { MenuFolder, MenuLink, MenuItem, Newable } from '@xormon/common/menuResponse.dto';
import { ObjectItem } from '@xormon/entity/objectItem.entity';
import { deviceConfig, mediaAgentsConfig } from '../config/menu.config.v2';
import { CommvaultMediaAgentsFolder } from './CommvaultMediaAgentsFolder';
import { CommvaultStorageFolder } from './CommvaultStorageFolder';
import { CommvaultClientsFolder } from './CommvaultClientsFolder';
import { CommvaultJobsFolder } from './CommvaultJobsFolder';

const HWTYPE = HwTypeKey.COMMVAULT || 'commvault';

const DEVICE_SUBFOLDER_CLASS: Record<string, Newable<CommvaultFolder>> = {
  storage: CommvaultStorageFolder,
  clients: CommvaultClientsFolder,
  jobs: CommvaultJobsFolder,
};

/**
 * Device folder - displays device pages and sub-folders (Storage, Clients, Jobs)
 */
export class CommvaultDeviceFolder extends CommvaultFolder {
  protected async getLinks(): Promise<MenuItem[]> {
    const menuItems: MenuItem[] = [];

    if (!this.itemId) {
      return menuItems;
    }

    const deviceId = this.getDeviceId();
    const archChildren = await this.repository.findArchitectureChildren(this.itemId);

    // 1. Device pages (Summary, Configuration, Health Status)
    for (const pageConfig of deviceConfig.pages) {
      menuItems.push(
        new MenuLink(
          pageConfig.label,
          `${HWTYPE}/device-${pageConfig.key}?item_id=${this.itemId}`,
          pageConfig.key
        )
      );
    }

    // 2. Media Agents (device menu shortcut; arch node lives under storage in DB)
    const mediaAgentItems = await this.repository.findBySubsystem(mediaAgentsConfig.subsystem, deviceId);
    if (mediaAgentItems.length > 0) {
      const storageArch = archChildren.find(c => c.subsystem === 'storage');
      let mediaAgentsFolderId = this.itemId;
      if (storageArch) {
        const storageChildren = await this.repository.findArchitectureChildren(storageArch.item_id);
        const mediaAgentsArch = storageChildren.find(c => c.subsystem === 'mediaagents');
        if (mediaAgentsArch) {
          mediaAgentsFolderId = mediaAgentsArch.item_id;
        }
      }
      menuItems.push(
        new MenuFolder(
          mediaAgentsConfig.label,
          `${HWTYPE}/mediaagents?ids=${mediaAgentsFolderId}`,
          HWTYPE,
          'mediaagents',
          mediaAgentsFolderId,
          CommvaultMediaAgentsFolder
        )
      );
    }

    // 3. Storage, Clients, Jobs – itemId from architecture nodes
    const diskStorageItems = await this.repository.findBySubsystem('diskstorage', deviceId);
    const cloudStorageItems = await this.repository.findBySubsystem('cloudstorage', deviceId);
    if (diskStorageItems.length > 0 || cloudStorageItems.length > 0) {
      this.pushArchFolder(menuItems, archChildren, 'storage', 'Storage');
    }

    const clientItems = await this.repository.findBySubsystem('client', deviceId);
    if (clientItems.length > 0) {
      this.pushArchFolder(menuItems, archChildren, 'clients', 'Clients');
    }

    const jobsArch = archChildren.find(c => c.subsystem === 'jobs');
    if (jobsArch) {
      this.pushArchFolder(menuItems, archChildren, 'jobs', 'Jobs');
    }

    return menuItems;
  }

  private pushArchFolder(
    menuItems: MenuItem[],
    archChildren: ObjectItem[],
    subsystem: string,
    label: string
  ): void {
    const archNode = archChildren.find(c => c.subsystem === subsystem);
    if (!archNode) {
      return;
    }
    menuItems.push(
      new MenuFolder(
        label,
        `${HWTYPE}/${subsystem}?ids=${archNode.item_id}`,
        HWTYPE,
        archNode.subsystem,
        archNode.item_id,
        DEVICE_SUBFOLDER_CLASS[subsystem]
      )
    );
  }
}
