import { MenuFolder, MenuLink, MenuItem } from "@xormon/common/menuResponse.dto";
import { VeeamSubsystemFolder } from '../../base/VeeamSubsystemFolder';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { VeeamRepositoriesFolder } from '../repository/VeeamRepositoriesFolder';
import { VeeamJobsFolder } from '../jobs/VeeamJobsFolder';

const HWTYPE = HwTypeKey.VEEAM;

/** Menu-only id; not in object_items. Keeps Jobs/Repositories itemIds unique for search. */
function jobsMenuFolderId(serverItemId: string): string {
  return `${serverItemId}_jobsfolder`;
}

export class VeeamBackupserverFolder extends VeeamSubsystemFolder {
  subsystem: string = 'device';

  constructor(itemId?: string) {
    super(itemId);
  }

  async getChildren(): Promise<MenuItem[]> {
    const jobsFolderId = this.itemId ? jobsMenuFolderId(this.itemId) : this.itemId;

    const menuItems: MenuItem[] = [
      new MenuLink('Summary', `${HWTYPE}/backupserver-overview?item_id=${this.itemId}`, 'summary', this.itemId),
      new MenuLink('Configuration', `${HWTYPE}/backupserver-config?item_id=${this.itemId}`, 'configuration', this.itemId),
      new MenuLink('Health Status', `${HWTYPE}/backupserver-health?item_id=${this.itemId}`, 'health', this.itemId),
      new MenuLink('Totals', `${HWTYPE}/backupserver-totals?item_id=${this.itemId}`, 'totals', this.itemId),
      new MenuFolder(
        'Repositories',
        `${HWTYPE}/repositories?ids=${this.itemId}`,
        HWTYPE,
        'repositories',
        this.itemId,
        VeeamRepositoriesFolder
      ),
      new MenuFolder(
        'Jobs',
        `${HWTYPE}/jobs?ids=${jobsFolderId}`,
        HWTYPE,
        'jobs',
        jobsFolderId,
        VeeamJobsFolder
      ),
    ];

    this.children = menuItems;
    return menuItems;
  }

  /** Jobs itemId is menu-only (_jobsfolder); match on serverId so deep-links expand. */
  async getPath(parentIds: string[], group_id?: string, subsystem?: string): Promise<MenuItem[]> {
    const children = await this.getChildren();

    for (const child of children) {
      if (!child._new) {
        continue;
      }

      const resolvedId = child.itemId?.endsWith('_jobsfolder')
        ? child.itemId.replace(/_jobsfolder$/, '')
        : child.itemId;
      const childId = parentIds.find(v => v === resolvedId);

      if (childId || child.itemId === 'true') {
        child.children = await new child._new(childId).getPath(parentIds, group_id, subsystem);
      }
    }

    return children;
  }

  async getChildrenAcl(): Promise<MenuItem[]> {
    return this.getChildren();
  }
}
