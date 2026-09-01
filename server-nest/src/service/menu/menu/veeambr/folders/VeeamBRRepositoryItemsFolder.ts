import { VeeamBRFolder } from '../base/VeeamBRFolder';
import { MenuLink, MenuItem } from '@xormon/common/menuResponse.dto';
import { repositoryCategories } from '../config/menu.config';

const HWTYPE = 'veeambr';

/**
 * Repository items folder - displays individual repository items.
 * Loads items by subsystem from object_items table.
 */
export class VeeamBRRepositoryItemsFolder extends VeeamBRFolder {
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

    // Load repositories by subsystem from object_items
    const repositories = await this.repository.findBySubsystem(
      config.subsystem,
      this.getDeviceId()
    );

    for (const repo of repositories) {
      menuItems.push(
        new MenuLink(
          repo.label || repo.item_id,
          `${HWTYPE}/${config.subsystem}?item_id=${repo.item_id}`,
          config.subsystem,
          repo.item_id
        )
      );
    }

    return menuItems;
  }
}
