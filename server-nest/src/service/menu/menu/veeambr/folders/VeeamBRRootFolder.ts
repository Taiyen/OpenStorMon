import { VeeamBRFolder } from '../base/VeeamBRFolder';
import { MenuFolder, MenuLink, MenuItem } from '@xormon/common/menuResponse.dto';
import { VeeamBRDeviceFolder } from './VeeamBRDeviceFolder';

const HWTYPE = 'veeambr';

/**
 * Root folder for VeeamBR menu
 * Displays top-level menu items (Device, Health Status)
 */
export class VeeamBRRootFolder extends VeeamBRFolder {

  constructor(itemId?: string, request?: any) {
    super(itemId, request);
  }

  protected async getLinks(): Promise<MenuItem[]> {
    const menuItems: MenuItem[] = [];

    // Get all devices (Veeam servers)
    const devices = await this.repository.findBySubsystem('device', '');

    if (devices.length === 0) {
      return menuItems;
    }

    // 1. Health Status (top-level link, shows HS for ALL devices)
    menuItems.push(
      new MenuLink('Health Status', `${HWTYPE}/health-status`, 'healthstatus')
    );

    // 2. Device folders (one for each Veeam server)
    for (const device of devices) {
      menuItems.push(
        new MenuFolder(
          device.label || device.item_id,
          `${HWTYPE}/device?ids=${device.item_id}`,
          HWTYPE,
          'device',
          device.item_id,
          VeeamBRDeviceFolder
        )
      );
    }

    return menuItems;
  }

  /**
   * Override getPath to handle device folders with sub-folders
   */
  async getPath(parentIds: string[], group_id?: string, subsystem?: string): Promise<MenuItem[]> {
    const children = await this.getChildren();
    const { VeeamBRMenuFactory } = await import('../VeeamBRMenuFactory');

    for (const child of children) {
      // Skip links (they don't have sub-paths)
      if (child.isLeaf) continue;

      // Check if this child matches any of the parent IDs
      const child_id = parentIds.find((v) => v === child.itemId);

      if (child_id) {
        try {
          // Device folders have their own structure
          if (child.subsystem === 'device') {
            const deviceFolder = VeeamBRMenuFactory.createFolder('device', child_id, this.request, group_id);
            child.children = await deviceFolder.getChildren();

            // Recursively build children paths
            for (const deviceChild of child.children) {
              if (!deviceChild.isLeaf && deviceChild.itemId) {
                const urlMatch = deviceChild.url?.match(/veeambr\/([^?]+)/);

                if (urlMatch) {
                  const urlPath = urlMatch[1];
                  try {
                    const subFolder = VeeamBRMenuFactory.createFolder(urlPath, deviceChild.itemId, this.request, group_id);
                    subFolder.setSelectedItemId(this.itemId);
                    deviceChild.children = await subFolder.getChildren();

                    if (deviceChild.subsystem === 'jobs') {
                      await this.expandSelectedJobBranch(deviceChild, VeeamBRMenuFactory, group_id);
                    }
                    if (deviceChild.subsystem === 'repositories') {
                      await this.expandSelectedRepositoryBranch(deviceChild, VeeamBRMenuFactory, group_id);
                    }
                  } catch (e) {
                    // Folder not implemented yet
                    deviceChild.children = [];
                  }
                }
              }
            }
          }
        } catch (error) {
          console.error(`[VeeamBRRootFolder.getPath] Error creating folder for ${child.subsystem}:`, error);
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

  private async expandSelectedJobBranch(deviceJobsFolder: MenuItem, menuFactory: any, group_id?: string): Promise<void> {
    if (!this.itemId || !deviceJobsFolder.children?.length) {
      return;
    }

    const selectedItem = await this.repository.getItemWithProperties(this.itemId);
    const selectedSubsystem = selectedItem?.subsystem;

    if (!selectedSubsystem) {
      return;
    }

    const jobTypeFolder = deviceJobsFolder.children.find(
      child => !child.isLeaf && child.subsystem === selectedSubsystem
    );

    if (!jobTypeFolder?.itemId || !jobTypeFolder.url) {
      return;
    }

    const jobTypeUrlPath = this.extractUrlPath(jobTypeFolder.url);
    if (!jobTypeUrlPath) {
      return;
    }

    const jobTypeFolderInstance = menuFactory.createFolder(
      jobTypeUrlPath,
      jobTypeFolder.itemId,
      this.request,
      group_id
    );
    jobTypeFolderInstance.setSelectedItemId(this.itemId);
    jobTypeFolder.children = await jobTypeFolderInstance.getChildren();

    const itemsFolder = (jobTypeFolder.children || []).find(
      child => !child.isLeaf && child.url?.includes('-items')
    );

    if (!itemsFolder?.itemId || !itemsFolder.url) {
      return;
    }

    const itemsUrlPath = this.extractUrlPath(itemsFolder.url);
    if (!itemsUrlPath) {
      return;
    }

    const itemsFolderInstance = menuFactory.createFolder(
      itemsUrlPath,
      itemsFolder.itemId,
      this.request,
      group_id
    );
    itemsFolderInstance.setSelectedItemId(this.itemId);
    itemsFolder.children = await itemsFolderInstance.getChildren();

    await this.ensureSelectedJobItem(itemsFolder, selectedSubsystem);
  }

  private async ensureSelectedJobItem(itemsFolder: MenuItem, selectedSubsystem: string): Promise<void> {
    if (!this.itemId) {
      return;
    }
    if (!itemsFolder.children) {
      itemsFolder.children = [];
    }
    if (itemsFolder.children.some(child => child.itemId === this.itemId)) {
      return;
    }

    const selectedItem = await this.repository.getItemWithProperties(this.itemId);
    if (!selectedItem || selectedItem.subsystem !== selectedSubsystem) {
      return;
    }

    const label = selectedItem.label || this.itemId.split('_').pop() || this.itemId;
    itemsFolder.children.push(
      new MenuLink(
        label,
        `${HWTYPE}/${selectedSubsystem}?item_id=${this.itemId}`,
        selectedSubsystem,
        this.itemId
      )
    );
  }

  private async expandSelectedRepositoryBranch(deviceRepositoriesFolder: MenuItem, menuFactory: any, group_id?: string): Promise<void> {
    if (!this.itemId || !deviceRepositoriesFolder.children?.length) {
      return;
    }

    const selectedItem = await this.repository.getItemWithProperties(this.itemId);
    const selectedSubsystem = selectedItem?.subsystem;

    if (!selectedSubsystem || !['repository', 'objectstorage', 'scaleoutrepository'].includes(selectedSubsystem)) {
      return;
    }

    const categoryFolder = deviceRepositoriesFolder.children.find(
      child => !child.isLeaf && child.subsystem === selectedSubsystem
    );

    if (!categoryFolder?.itemId || !categoryFolder.url) {
      return;
    }

    const categoryUrlPath = this.extractUrlPath(categoryFolder.url);
    if (!categoryUrlPath) {
      return;
    }

    const categoryFolderInstance = menuFactory.createFolder(
      categoryUrlPath,
      categoryFolder.itemId,
      this.request,
      group_id
    );
    categoryFolderInstance.setSelectedItemId(this.itemId);
    categoryFolder.children = await categoryFolderInstance.getChildren();

    const itemsFolder = (categoryFolder.children || []).find(
      child => !child.isLeaf && child.url?.includes('-items')
    );

    if (!itemsFolder?.itemId || !itemsFolder.url) {
      return;
    }

    const itemsUrlPath = this.extractUrlPath(itemsFolder.url);
    if (!itemsUrlPath) {
      return;
    }

    const itemsFolderInstance = menuFactory.createFolder(
      itemsUrlPath,
      itemsFolder.itemId,
      this.request,
      group_id
    );
    itemsFolderInstance.setSelectedItemId(this.itemId);
    itemsFolder.children = await itemsFolderInstance.getChildren();

    await this.ensureSelectedRepositoryItem(itemsFolder, selectedSubsystem);
  }

  private async ensureSelectedRepositoryItem(itemsFolder: MenuItem, selectedSubsystem: string): Promise<void> {
    if (!this.itemId) {
      return;
    }
    if (!itemsFolder.children) {
      itemsFolder.children = [];
    }
    if (itemsFolder.children.some(child => child.itemId === this.itemId)) {
      return;
    }

    const selectedItem = await this.repository.getItemWithProperties(this.itemId);
    if (!selectedItem || selectedItem.subsystem !== selectedSubsystem) {
      return;
    }

    const label = selectedItem.label || this.itemId.split('_').pop() || this.itemId;
    itemsFolder.children.push(
      new MenuLink(
        label,
        `${HWTYPE}/${selectedSubsystem}?item_id=${this.itemId}`,
        selectedSubsystem,
        this.itemId
      )
    );
  }

  private extractUrlPath(url?: string): string | undefined {
    const urlMatch = url?.match(/veeambr\/([^?]+)/);
    return urlMatch?.[1];
  }
}
