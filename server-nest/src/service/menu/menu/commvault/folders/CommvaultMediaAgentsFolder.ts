import { CommvaultFolder } from '../base/CommvaultFolder';
import { HwTypeKey } from '@const/hwTypeKey.constants';
import { MenuLink, MenuItem } from '@dto/menuResponse.dto';

const HWTYPE = HwTypeKey.COMMVAULT || 'commvault';

/**
 * Media Agents folder - displays Configuration page
 * Structure: Media Agents → Configuration
 */
export class CommvaultMediaAgentsFolder extends CommvaultFolder {
  protected async getLinks(): Promise<MenuItem[]> {
    const menuItems: MenuItem[] = [];

    if (!this.itemId) {
      return menuItems;
    }

    // Create Configuration page
    menuItems.push(
      new MenuLink(
        'Configuration',
        `${HWTYPE}/mediaagents-configuration?item_id=${this.itemId}`,
        'configuration'
      )
    );

    return menuItems;
  }
}

