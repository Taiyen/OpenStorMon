import { MenuFolder, MenuItem, MenuLink } from '@xormon/common/menuResponse.dto';
import { MorpheusFolder } from '../base/MorpheusFolder';
import { MorpheusCloudFolder } from './MorpheusCloudFolder';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';

const HWTYPE = HwTypeKey.MORPHEUS;

export class MorpheusDeviceFolder extends MorpheusFolder {
  async getChildren(): Promise<MenuItem[]> {
    const menuItems: MenuItem[] = [
      new MenuLink('Appliance', `${HWTYPE}/appliance?item_id=${this.itemId}`, 'appliance', this.itemId),
      new MenuLink('Configuration', `${HWTYPE}/device-configuration?item_id=${this.itemId}`, 'device-configuration', this.itemId),
      new MenuLink('Health Status', `${HWTYPE}/device-health?item_id=${this.itemId}`, 'device-health', this.itemId),
    ];
    const cloudItems = await this.repository.findBySubsystem('cloud', this.itemId);
    cloudItems.sort((a, b) => a.label.localeCompare(b.label));
    for (const cloud of cloudItems) {
      menuItems.push(
        new MenuFolder(
          cloud.label,
          `${HWTYPE}/cloud?ids=${cloud.item_id}`,
          HWTYPE,
          'cloud',
          cloud.item_id,
          MorpheusCloudFolder
        )
      );
    }
    this.children = menuItems;
    return menuItems;
  }

  async getChildrenAcl() {
    return this.getChildren();
  }
}
