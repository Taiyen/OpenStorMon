import { MenuLink } from '@dto/menuResponse.dto';
import { MorpheusFolder } from '../base/MorpheusFolder';
import { HwTypeKey } from '@const/hwTypeKey.constants';

const HWTYPE = HwTypeKey.MORPHEUS;

export class MorpheusHostFolder extends MorpheusFolder {
  async getChildren() {
    const hostItemId = this.itemId;
    const menuItems: MenuLink[] = [
      new MenuLink('Host detail', `${HWTYPE}/host-detail?item_id=${hostItemId}`, 'host-detail', hostItemId),
    ];
    this.children = menuItems;
    return menuItems;
  }

  async getChildrenAcl() {
    return this.getChildren();
  }
}
