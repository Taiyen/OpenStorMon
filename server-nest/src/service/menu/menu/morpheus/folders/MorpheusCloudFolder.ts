import { MenuFolder, MenuLink } from '@xormon/common/menuResponse.dto';
import { MorpheusFolder } from '../base/MorpheusFolder';
import { MorpheusSubsystemFolder } from './MorpheusSubsystemFolder';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';

const HWTYPE = HwTypeKey.MORPHEUS;

export class MorpheusCloudFolder extends MorpheusFolder {
  async getChildren() {
    const cloudItemId = this.itemId;
    // Cluster-wide Totals links use the synthetic `${cloudItemId}_clusters` parent id,
    // matching the item_id that MorpheusSubsystemFolder used to pass. The underlying pages
    // (MorpheusClusters*TotalsPage) strip the `_clusters` suffix when querying children.
    const clustersFolderId = `${cloudItemId}_clusters`;
    const menuItems: (MenuFolder | MenuLink)[] = [
      new MenuLink('Cluster Totals', `${HWTYPE}/clusters-totals?item_id=${clustersFolderId}`, 'clusters-totals', clustersFolderId, true),
      new MenuLink('Host Totals', `${HWTYPE}/clusters-hosts-totals?item_id=${clustersFolderId}`, 'clusters-hosts-totals', clustersFolderId, true),
      new MenuLink('VM Totals', `${HWTYPE}/clusters-vms-totals?item_id=${clustersFolderId}`, 'clusters-vms-totals', clustersFolderId, true),
      new MenuLink('Storage Totals', `${HWTYPE}/clusters-storage-totals?item_id=${clustersFolderId}`, 'clusters-storage-totals', clustersFolderId, true),
      new MenuLink('Instance Totals', `${HWTYPE}/clusters-instances-totals?item_id=${clustersFolderId}`, 'clusters-instances-totals', clustersFolderId, true),
      new MenuLink('VM TOP', `${HWTYPE}/cloud-top?item_id=${cloudItemId}`, 'cloud-top', cloudItemId, true),
      new MenuLink('HOST TOP', `${HWTYPE}/cloud-host-top?item_id=${cloudItemId}`, 'cloud-host-top', cloudItemId, true),
    ];

    const folders: Array<{ suffix: string; title: string; urlSeg: string; sub: string; expectedSubsystem: string }> = [
      { suffix: '_instances', title: 'Instances', urlSeg: 'instances', sub: 'instances', expectedSubsystem: 'instance' },
      { suffix: '_clusters', title: 'Clusters', urlSeg: 'clusters', sub: 'clusters', expectedSubsystem: 'cluster' },
      { suffix: '_storage', title: 'Storage', urlSeg: 'storage', sub: 'storage', expectedSubsystem: 'datastore' },
    ];

    for (const folder of folders) {
      const folderId = `${cloudItemId}${folder.suffix}`;
      const children = await this.repository.findByParentId(folderId);
      // Always show Storage folder (it is created by CloudProcessor for every zone);
      // for Instances/Clusters show only when they have child items.
      if (children.length > 0 || folder.suffix === '_storage') {
        menuItems.push(
          new MenuFolder(
            folder.title,
            `${HWTYPE}/${folder.urlSeg}?ids=${cloudItemId}`,
            HWTYPE,
            folder.sub,
            folderId,
            MorpheusSubsystemFolder
          )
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
