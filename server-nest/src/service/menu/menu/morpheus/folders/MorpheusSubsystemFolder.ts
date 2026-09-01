import { MenuFolder, MenuLink } from '@xormon/common/menuResponse.dto';
import { morpheusItemLabel } from '../helpers/itemLabel';
import { MorpheusFolder } from '../base/MorpheusFolder';
import { MorpheusCloudFolder } from './MorpheusCloudFolder';
import { MorpheusClusterFolder } from './MorpheusClusterFolder';
import { MorpheusInstanceFolder } from './MorpheusInstanceFolder';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { Request } from 'express';

const HWTYPE = HwTypeKey.MORPHEUS;

export class MorpheusSubsystemFolder extends MorpheusFolder {
  private expectedSubsystem?: string;

  constructor(itemId?: string, request?: Request, groupId?: string, expectedSubsystem?: string) {
    super(itemId, request, groupId);
    this.expectedSubsystem = expectedSubsystem || this.detectExpectedSubsystem(itemId);
  }

  private detectExpectedSubsystem(itemId?: string): string | undefined {
    if (!itemId) {
      return undefined;
    }

    const suffixToSubsystem: Array<{ suffix: string; subsystem: string }> = [
      { suffix: '_instances', subsystem: 'instance' },
      { suffix: '_storage', subsystem: 'datastore' },
      { suffix: '_clusters', subsystem: 'cluster' },
      { suffix: '_hosts', subsystem: 'host' },
      { suffix: '_vms', subsystem: 'vm' },
      { suffix: '_volumes', subsystem: 'volume' },
      { suffix: '_datastores', subsystem: 'datastore' },
      { suffix: '_networks', subsystem: 'network' },
    ];

    const match = suffixToSubsystem.find(entry => itemId.endsWith(entry.suffix));
    return match?.subsystem;
  }

  async getChildren() {
    const menuItems: (MenuFolder | MenuLink)[] = [];

    // NOTE: cluster-wide Totals links (Cluster/Host/VM/Storage/Instance Totals) used to be
    // injected here for the `_clusters` folder. They were moved up one level to the Cloud menu
    // (see MorpheusCloudFolder) so users reach them directly without expanding "Clusters".
    if (this.itemId?.endsWith('_storage')) {
      const rawChildren = await this.repository.findByParentId(this.itemId);
      const datastores = rawChildren
        .filter(child => child.subsystem === 'datastore')
        .sort((a, b) => morpheusItemLabel(a).localeCompare(morpheusItemLabel(b)));

      for (const datastore of datastores) {
        menuItems.push(
          new MenuLink(
            morpheusItemLabel(datastore),
            `${HWTYPE}/datastore?item_id=${datastore.item_id}`,
            'datastore',
            datastore.item_id,
          )
        );
      }
      this.children = menuItems;
      return menuItems;
    }

    const rawChildren = await this.repository.findByParentId(this.itemId);
    const isClusterVolumesFolder = this.itemId?.includes('_cluster_') && this.itemId?.endsWith('_volumes');
    const cleanedChildren = isClusterVolumesFolder
      ? rawChildren.filter(child =>
        !(child.parents ?? []).some(parentRel =>
          parentRel.parent.includes('_host_') && parentRel.parent.endsWith('_volumes')
        )
      )
      : rawChildren;
    const children = this.expectedSubsystem
      ? cleanedChildren.filter(child => child.subsystem === this.expectedSubsystem)
      : cleanedChildren;
    children.sort((a, b) => morpheusItemLabel(a).localeCompare(morpheusItemLabel(b)));
    for (const child of children) {
      const sub = child.subsystem;
      if (sub === 'cluster') {
        menuItems.push(
          new MenuFolder(morpheusItemLabel(child), `${HWTYPE}/cluster?ids=${child.item_id}`, HWTYPE, 'cluster', child.item_id, MorpheusClusterFolder)
        );
      } else if (sub === 'host') {
        menuItems.push(new MenuLink(morpheusItemLabel(child), `${HWTYPE}/host-detail?item_id=${child.item_id}`, 'host-detail', child.item_id));
      } else if (sub === 'cloud') {
        menuItems.push(
          new MenuFolder(morpheusItemLabel(child), `${HWTYPE}/cloud?ids=${child.item_id}`, HWTYPE, 'cloud', child.item_id, MorpheusCloudFolder)
        );
      } else if (sub === 'instance') {
        // Render instance as a folder so MorpheusInstanceFolder can expose the VMs sub-folder.
        menuItems.push(
          new MenuFolder(morpheusItemLabel(child), `${HWTYPE}/instance?ids=${child.item_id}`, HWTYPE, 'instance', child.item_id, MorpheusInstanceFolder)
        );
      } else {
        // Disambiguate leaf items that can appear under multiple menu branches
        // (e.g. the same VM listed under an Instance and under a Cluster).
        // Without a unique URL the client's findDeepNode matches the first occurrence,
        // so clicking one branch selects the wrong node. The page reads only item_id,
        // parent_id is a harmless hint ignored by the backend.
        const isClusterChild = this.itemId?.includes('_cluster_');
        const url = isClusterChild
          ? `${HWTYPE}/item?item_id=${child.item_id}&parent_id=${this.itemId}`
          : `${HWTYPE}/item?item_id=${child.item_id}`;
        menuItems.push(new MenuLink(morpheusItemLabel(child), url, 'item', child.item_id));
      }
    }
    this.children = menuItems;
    return menuItems;
  }

  async getChildrenAcl() {
    return this.getChildren();
  }
}
