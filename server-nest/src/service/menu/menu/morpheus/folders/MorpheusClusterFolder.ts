import { MenuFolder, MenuLink } from '@xormon/common/menuResponse.dto';
import { MorpheusFolder } from '../base/MorpheusFolder';
import { MorpheusSubsystemFolder } from './MorpheusSubsystemFolder';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';

const HWTYPE = HwTypeKey.MORPHEUS;

/**
 * Folder under a cluster: Cluster / Host / VM / Storage Totals + Hosts / VMs sub-folders.
 *
 * Instance Totals is intentionally NOT on cluster level - instances are organised by cloud,
 * not by cluster (a single instance can span multiple clusters).
 */
export class MorpheusClusterFolder extends MorpheusFolder {
  async getChildren() {
    const clusterItemId = this.itemId;
    const menuItems: (MenuFolder | MenuLink)[] = [
      new MenuLink('Cluster Totals', `${HWTYPE}/cluster-totals?item_id=${clusterItemId}`, 'cluster-totals', clusterItemId),
      new MenuLink('Host Totals', `${HWTYPE}/cluster-hosts-totals?item_id=${clusterItemId}`, 'cluster-hosts-totals', clusterItemId),
      new MenuLink('VM Totals', `${HWTYPE}/cluster-vms-totals?item_id=${clusterItemId}`, 'cluster-vms-totals', clusterItemId),
      new MenuLink('Storage Totals', `${HWTYPE}/cluster-storage-totals?item_id=${clusterItemId}`, 'cluster-storage-totals', clusterItemId),
    ];
    const suffixes: { folderSuffix: string; title: string; urlSeg: string; sub: string }[] = [
      { folderSuffix: '_hosts', title: 'Hosts', urlSeg: 'hosts', sub: 'hosts' },
      { folderSuffix: '_vms', title: 'VMs', urlSeg: 'vms', sub: 'vms' },
    ];
    for (const s of suffixes) {
      const folderId = `${clusterItemId}${s.folderSuffix}`;
      const rows = await this.repository.findByParentId(folderId);
      if (rows.length > 0) {
        menuItems.push(
          new MenuFolder(s.title, `${HWTYPE}/${s.urlSeg}?ids=${clusterItemId}`, HWTYPE, s.sub, folderId, MorpheusSubsystemFolder)
        );
      }
    }
    this.children = menuItems;
    return menuItems;
  }

  async getChildrenAcl() {
    return this.getChildren();
  }
}
