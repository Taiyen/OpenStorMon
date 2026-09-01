import { MenuFolder, MenuLink } from '@xormon/common/menuResponse.dto';
import { MorpheusFolder } from '../base/MorpheusFolder';
import { MorpheusSubsystemFolder } from './MorpheusSubsystemFolder';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';

const HWTYPE = HwTypeKey.MORPHEUS;

/**
 * Folder under an Instance item.
 *
 * Exposes:
 *   - Summary link (opens Instance page with aggregated VM metrics)
 *   - VMs sub-folder (appears only when the instance has at least one VM child)
 *
 * The `${instanceItemId}_vms` folder node is already created in the architecture by
 * VmProcessor; here we only render it in the menu tree so users can drill into
 * individual VMs of a multi-node instance.
 */
export class MorpheusInstanceFolder extends MorpheusFolder {
  async getChildren() {
    const instanceItemId = this.itemId;
    const vmsFolderId = `${instanceItemId}_vms`;
    const menuItems: (MenuLink | MenuFolder)[] = [
      new MenuLink('Summary', `${HWTYPE}/item?item_id=${instanceItemId}`, 'item', instanceItemId, true),
    ];
    const vmChildren = await this.repository.findByParentId(vmsFolderId);
    if (vmChildren.length > 0) {
      menuItems.push(
        new MenuFolder('VMs', `${HWTYPE}/vms?ids=${instanceItemId}`, HWTYPE, 'vms', vmsFolderId, MorpheusSubsystemFolder)
      );
    }
    this.children = menuItems;
    return menuItems;
  }

  async getChildrenAcl() {
    return this.getChildren();
  }
}
