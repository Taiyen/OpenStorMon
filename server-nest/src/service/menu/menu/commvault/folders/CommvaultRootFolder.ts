import { CommvaultFolder } from '../base/CommvaultFolder';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { MenuFolder, MenuLink, MenuItem } from '@xormon/common/menuResponse.dto';
import { storageCategories } from '../config/menu.config.v2';
import { CommvaultDeviceFolder } from './CommvaultDeviceFolder';

const HWTYPE = HwTypeKey.COMMVAULT;

/**
 * Root folder for Commvault menu
 * Displays top-level menu items (Device, Health Status, Storage, etc.)
 */
export class CommvaultRootFolder extends CommvaultFolder {
  hwType: string = HWTYPE;

  constructor(itemId?: string, request?: any) {
    super(itemId, request);
  }

  protected async getLinks(): Promise<MenuItem[]> {
    const menuItems: MenuItem[] = [];

    // Get all devices (CommCells)
    const devices = await this.repository.findBySubsystem('device', '');

    if (devices.length === 0) {
      return menuItems;
    }

    // 1. Health Status (top-level link, shows HS for ALL devices)
    menuItems.push(
      new MenuLink('Health Status', `${HWTYPE}/health-status`, 'healthstatus')
    );

    // 2. Device folders (one for each CommCell)
    // Each device will have sub-folders: Storage, Clients, Jobs
    for (const device of devices) {
      menuItems.push(
        new MenuFolder(
          device.label || device.item_id,
          `${HWTYPE}/device?ids=${device.item_id}`,
          HWTYPE,
          'device',
          device.item_id,
          CommvaultDeviceFolder
        )
      );
    }

    return menuItems;
  }

  /**
   * Override getPath to handle device folders with sub-folders
   * Uses CommvaultMenuFactory for virtualization
   */
  async getPath(parentIds: string[], group_id?: string, subsystem?: string): Promise<MenuItem[]> {
    const children = await this.getChildren();
    const { CommvaultMenuFactory } = await import('../CommvaultMenuFactory');
    //console.log(`[CommvaultRootFolder] getPath itemId=${this.itemId} parentIds=${parentIds.join('>')}`);

    for (const child of children) {
      // Skip links (they don't have sub-paths)
      if (child.isLeaf) continue;

      // Check if this child matches any of the parent IDs
      const child_id = parentIds.find((v) => v === child.itemId);
      if (child_id) {
        try {
          // Device folders have their own structure
          if (child.subsystem === 'device') {
            const deviceFolder = CommvaultMenuFactory.createFolder('device', child_id, this.request, group_id);
            child.children = await deviceFolder.getChildren();

            // Recursively build children paths (Storage, Clients, Jobs, Storage categories, etc.)
            for (const deviceChild of child.children) {
              if (!deviceChild.isLeaf && deviceChild.itemId) {
                // Extract URL path from deviceChild to determine folder type
                const urlMatch = deviceChild.url?.match(/commvault\/([^?]+)/);
                if (urlMatch) {
                  const urlPath = urlMatch[1];
                  const subFolder = CommvaultMenuFactory.createFolder(urlPath, deviceChild.itemId, this.request, group_id);
                  // Propagate selectedItemId BEFORE getChildren so it's available for all child folders
                  subFolder.setSelectedItemId(this.itemId);
                  deviceChild.children = await subFolder.getChildren();

                  // Recursively build paths for category folders (Storage categories, Job categories) and their Items
                  if (deviceChild.children) {
                    for (const categoryChild of deviceChild.children) {
                      if (!categoryChild.isLeaf && categoryChild.itemId) {
                        const categoryUrlMatch = categoryChild.url?.match(/commvault\/([^?]+)/);
                        if (categoryUrlMatch) {
                          const categoryUrlPath = categoryUrlMatch[1];
                          const categoryFolder = CommvaultMenuFactory.createFolder(categoryUrlPath, categoryChild.itemId, this.request, group_id);
                          categoryFolder.setSelectedItemId(this.itemId);
                          categoryChild.children = await categoryFolder.getChildren();
                          await this.ensureSelectedItem(categoryChild, categoryUrlPath);

                          // Traverse into Items sub-folders (e.g., storage-mediaagents-items, jobs-sqlbackup-items)
                          if (categoryChild.children) {
                            for (const itemsChild of categoryChild.children) {
                              if (!itemsChild.isLeaf && itemsChild.itemId && itemsChild.url?.includes('-items')) {
                                const itemsUrlMatch = itemsChild.url?.match(/commvault\/([^?]+)/);
                                if (itemsUrlMatch) {
                                  const itemsUrlPath = itemsUrlMatch[1];
                                  const itemsFolder = CommvaultMenuFactory.createFolder(itemsUrlPath, itemsChild.itemId, this.request, group_id);
                                  itemsFolder.setSelectedItemId(this.itemId);
                                  itemsChild.children = await itemsFolder.getChildren();
                                }
                              }
                            }
                          }
                        }
                      }
                    }
                  }
                }
              }
            }
          }
        } catch (error) {
          console.error(`[CommvaultRootFolder.getPath] Error creating folder for ${child.subsystem}:`, error);
          child.children = [];
        }
      }
    }

    return children;
  }

  async getChildren(): Promise<MenuItem[]> {
    const menuItems = await this.getLinks();
    this.children = menuItems;
    return menuItems;
  }

  async getChildrenAcl(): Promise<MenuItem[]> {
    return this.getChildren();
  }

  private async ensureSelectedItem(itemsFolder: MenuItem, urlPath: string) {
    if (!this.itemId) {
      return;
    }
    const hasItemAlready = itemsFolder.children?.some(child => child.itemId === this.itemId);
    if (hasItemAlready) {
      return;
    }

    const match = urlPath.match(/^storage-([a-z0-9]+)-items$/);
    if (!match) {
      return;
    }
    const categoryKey = match[1];
    const categoryConfig = storageCategories[categoryKey];
    if (!categoryConfig) {
      return;
    }

    const selectedItem = await this.repository.getItemWithProperties(this.itemId);
    const label = selectedItem?.label || this.itemId.split('_').pop() || this.itemId;
    const subsystem = categoryConfig.subsystem;

    if (!itemsFolder.children) {
      itemsFolder.children = [];
    }

    console.warn(`[CommvaultRootFolder] injecting missing selected item ${this.itemId} into ${urlPath}`);
    itemsFolder.children.push(
      new MenuLink(
        label,
        `${HWTYPE}/${subsystem}?item_id=${this.itemId}`,
        subsystem,
        this.itemId
      )
    );
  }
}

