import { CommvaultFolder } from '../base/CommvaultFolder';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { MenuLink, MenuItem } from '@xormon/common/menuResponse.dto';

const HWTYPE = HwTypeKey.COMMVAULT || 'commvault';

/**
 * Clients Items folder - displays list of individual clients
 * Similar to CommvaultStorageItemsFolder but for clients
 */
export class CommvaultClientsItemsFolder extends CommvaultFolder {
  protected async getLinks(): Promise<MenuItem[]> {
    const menuItems: MenuItem[] = [];

    if (!this.itemId) {
      return menuItems;
    }

    // Load all clients for this device
    const clients = await this.repository.findBySubsystem('client', this.getDeviceId());

    // Create menu link for each client (links to item page with client subsystem)
    for (const client of clients) {
      menuItems.push(
        new MenuLink(
          client.label || client.item_id,
          `${HWTYPE}/client?item_id=${client.item_id}`,
          'client'
        )
      );
    }

    return menuItems;
  }
}


