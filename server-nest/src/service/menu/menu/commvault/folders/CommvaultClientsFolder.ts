import { CommvaultFolder } from '../base/CommvaultFolder';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { MenuFolder, MenuItem } from '@xormon/common/menuResponse.dto';
import { CommvaultClientsItemsFolder } from './CommvaultClientsItemsFolder';

const HWTYPE = HwTypeKey.COMMVAULT || 'commvault';

/**
 * Clients folder - displays "Items" folder
 * Structure: Clients → Items → [individual clients]
 */
export class CommvaultClientsFolder extends CommvaultFolder {
  protected async getLinks(): Promise<MenuItem[]> {
    const menuItems: MenuItem[] = [];

    if (!this.itemId) {
      return menuItems;
    }

    // Create "Items" folder (similar to jobs folder pattern)
    menuItems.push(
      new MenuFolder(
        'Items',
        `${HWTYPE}/clients-items?ids=${this.itemId}`,
        HWTYPE,
        'clients-items',
        this.itemId,
        CommvaultClientsItemsFolder
      )
    );

    return menuItems;
  }
}


