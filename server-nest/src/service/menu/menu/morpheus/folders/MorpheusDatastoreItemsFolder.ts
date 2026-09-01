import { MenuLink } from '@xormon/common/menuResponse.dto';
import { morpheusItemLabel } from '../helpers/itemLabel';
import { MorpheusFolder } from '../base/MorpheusFolder';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';

const HWTYPE = HwTypeKey.MORPHEUS;

/**
 * Lists individual datastore items under the Storage folder.
 * Uses the same parent ID (_storage) to find children filtered by subsystem.
 */
export class MorpheusDatastoreItemsFolder extends MorpheusFolder {
  async getChildren() {
    const rawChildren = await this.repository.findByParentId(this.itemId);
    const datastores = rawChildren.filter(child => child.subsystem === 'datastore');
    datastores.sort((a, b) => morpheusItemLabel(a).localeCompare(morpheusItemLabel(b)));

    const menuItems: MenuLink[] = datastores.map(ds =>
      new MenuLink(morpheusItemLabel(ds), `${HWTYPE}/datastore?item_id=${ds.item_id}`, 'datastore', ds.item_id),
    );

    this.children = menuItems;
    return menuItems;
  }

  async getChildrenAcl() {
    return this.getChildren();
  }
}
