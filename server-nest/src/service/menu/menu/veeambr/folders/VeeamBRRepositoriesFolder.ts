import { VeeamBRFolder } from '../base/VeeamBRFolder';
import { MenuFolder, MenuLink, MenuItem } from '@xormon/common/menuResponse.dto';
import { repositoryCategories, RepositoryCategoryConfig } from '../config/menu.config';

const HWTYPE = 'veeambr';

/**
 * Repositories folder - displays repository category sub-folders.
 * Categories are driven by menu.config.ts.
 * Only shows categories that have items in object_items.
 *
 * Structure:
 *   - Backup Repository (subsystem: repository)
 *     - Capacity (aggregated capacity graphs)
 *     - Items (individual local/network repos)
 *   - Object Storage Repository (subsystem: objectstorage)
 *     - Capacity (aggregated capacity graphs)
 *     - Items (individual cloud repos)
 *   - Scale-Out Repository (subsystem: scaleoutrepository)
 *     - Items (individual scale-out repos)
 */
export class VeeamBRRepositoriesFolder extends VeeamBRFolder {
  protected async getLinks(): Promise<MenuItem[]> {
    const menuItems: MenuItem[] = [];

    if (!this.itemId) {
      return menuItems;
    }

    const deviceId = this.getDeviceId();

    // Show repository categories that have items by subsystem
    const { VeeamBRMenuFactory } = await import('../VeeamBRMenuFactory');
    for (const [key, config] of Object.entries(repositoryCategories)) {
      const items = await this.repository.findBySubsystem(config.subsystem, deviceId);

      if (items.length > 0) {
        menuItems.push(
          new MenuFolder(
            config.label,
            `${HWTYPE}/repositories-${key}?ids=${this.itemId}`,
            HWTYPE,
            config.subsystem,
            this.itemId,
            VeeamBRMenuFactory.routableFolder(`repositories-${key}`)
          )
        );
      }
    }

    return menuItems;
  }
}

/**
 * Generic repository category folder - shows aggregate pages + Items folder.
 * Replaces VeeamBRBackupRepositoryFolder, VeeamBRObjectStorageFolder,
 * VeeamBRScaleOutRepositoryFolder with a single config-driven class.
 */
export class VeeamBRRepositoryCategoryFolder extends VeeamBRFolder {
  private categoryKey: string;

  constructor(itemId?: string, request?: any, groupId?: string, categoryKey?: string) {
    super(itemId, request, groupId);
    this.categoryKey = categoryKey || 'backup';
  }

  protected async getLinks(): Promise<MenuItem[]> {
    const menuItems: MenuItem[] = [];

    if (!this.itemId) {
      return menuItems;
    }

    const config = repositoryCategories[this.categoryKey];
    if (!config) {
      return menuItems;
    }

    // 1. Add aggregate pages from config (e.g., 'capacity')
    for (const pageKey of config.aggregatePages) {
      const label = pageKey.charAt(0).toUpperCase() + pageKey.slice(1);
      menuItems.push(
        new MenuLink(
          label,
          `${HWTYPE}/repositories-${this.categoryKey}-${pageKey}?item_id=${this.itemId}`,
          pageKey
        )
      );
    }

    // 2. Add Items folder
    const { VeeamBRMenuFactory } = await import('../VeeamBRMenuFactory');
    menuItems.push(
      new MenuFolder(
        'Items',
        `${HWTYPE}/repositories-${this.categoryKey}-items?ids=${this.itemId}`,
        HWTYPE,
        config.subsystem,
        this.itemId,
        VeeamBRMenuFactory.routableFolder(`repositories-${this.categoryKey}-items`)
      )
    );

    return menuItems;
  }
}

// Keep legacy class names as aliases for backward compatibility
export const VeeamBRBackupRepositoryFolder = VeeamBRRepositoryCategoryFolder;
export const VeeamBRObjectStorageFolder = VeeamBRRepositoryCategoryFolder;
export const VeeamBRScaleOutRepositoryFolder = VeeamBRRepositoryCategoryFolder;
