import { MenuFolder, MenuLink, MenuItem } from "@xormon/common/menuResponse.dto";
import { VeeamSubsystemFolder } from '../../base/VeeamSubsystemFolder';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { VeeamJobTypeFolder } from '../job/VeeamJobTypeFolder';
import { VeeamJobItemsFolder } from '../job/VeeamJobItemsFolder';
import { VeeamJobPage } from '../../base/VeeamJobPage';
import { VeeamJobDataPage } from '../../base/VeeamJobDataPage';
import { Request } from 'express';

import { JobConfig } from '../../constants/types';

const HWTYPE = HwTypeKey.VEEAM;


// Specific implementations
export class VeeamVmbackupjobsFolder extends VeeamJobTypeFolder {
  constructor(itemId?: string) {
    super('vmbackupjob', itemId);
  }
}
export class VeeamVmbackupjobitemsFolder extends VeeamJobItemsFolder {
  constructor(itemId?: string) {
    super('vmbackupjob', itemId);
  }
}
export class VeeamVmbackupjobdataPage extends VeeamJobDataPage { }
export class VeeamVmbackupjobPage extends VeeamJobPage {
  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
    // console.log('VeeamVmbackupjobPage constructor called with:', { itemId, group_id });
  }
}

export class VeeamClouddirectorbackupjobsFolder extends VeeamJobTypeFolder {
  constructor(itemId?: string) {
    super('clouddirectorbackupjob', itemId);
  }
}
export class VeeamClouddirectorbackupjobitemsFolder extends VeeamJobItemsFolder {
  constructor(itemId?: string) {
    super('clouddirectorbackupjob', itemId);
  }
}
export class VeeamClouddirectorbackupjobdataPage extends VeeamJobDataPage { }
export class VeeamClouddirectorbackupjobPage extends VeeamJobPage { }

export class VeeamVmreplicationjobsFolder extends VeeamJobTypeFolder {
  constructor(itemId?: string) {
    super('vmreplicationjob', itemId);
  }
}
export class VeeamVmreplicationjobitemsFolder extends VeeamJobItemsFolder {
  constructor(itemId?: string) {
    super('vmreplicationjob', itemId);
  }
}
export class VeeamVmreplicationjobdataPage extends VeeamJobDataPage { }
export class VeeamVmreplicationjobPage extends VeeamJobPage { }

export class VeeamVmcopyjobsFolder extends VeeamJobTypeFolder {
  constructor(itemId?: string) {
    super('vmcopyjob', itemId);
  }
}
export class VeeamVmcopyjobitemsFolder extends VeeamJobItemsFolder {
  constructor(itemId?: string) {
    super('vmcopyjob', itemId);
  }
}
export class VeeamVmcopyjobdataPage extends VeeamJobDataPage { }
export class VeeamVmcopyjobPage extends VeeamJobPage { }

export class VeeamVmsnapshotonlyjobsFolder extends VeeamJobTypeFolder {
  constructor(itemId?: string) {
    super('vmsnapshotonlyjob', itemId);
  }
}
export class VeeamVmsnapshotonlyjobitemsFolder extends VeeamJobItemsFolder {
  constructor(itemId?: string) {
    super('vmsnapshotonlyjob', itemId);
  }
}
export class VeeamVmsnapshotonlyjobdataPage extends VeeamJobDataPage { }
export class VeeamVmsnapshotonlyjobPage extends VeeamJobPage { }

export class VeeamBackuptotapejobsFolder extends VeeamJobTypeFolder {
  constructor(itemId?: string) {
    super('backuptotapejob', itemId);
  }
}
export class VeeamBackuptotapejobitemsFolder extends VeeamJobItemsFolder {
  constructor(itemId?: string) {
    super('backuptotapejob', itemId);
  }
}
export class VeeamBackuptotapejobdataPage extends VeeamJobDataPage { }
export class VeeamBackuptotapejobPage extends VeeamJobPage { }

export class VeeamFiletotapejobsFolder extends VeeamJobTypeFolder {
  constructor(itemId?: string) {
    super('filetotapejob', itemId);
  }
}
export class VeeamFiletotapejobitemsFolder extends VeeamJobItemsFolder {
  constructor(itemId?: string) {
    super('filetotapejob', itemId);
  }
}
export class VeeamFiletotapejobdataPage extends VeeamJobDataPage { }
export class VeeamFiletotapejobPage extends VeeamJobPage { }

export class VeeamSurebackupjobsFolder extends VeeamJobTypeFolder {
  constructor(itemId?: string) {
    super('surebackupjob', itemId);
  }
}
export class VeeamSurebackupjobitemsFolder extends VeeamJobItemsFolder {
  constructor(itemId?: string) {
    super('surebackupjob', itemId);
  }
}
export class VeeamSurebackupjobdataPage extends VeeamJobDataPage { }
export class VeeamSurebackupjobPage extends VeeamJobPage { }

export class VeeamAgentbackupjobsFolder extends VeeamJobTypeFolder {
  constructor(itemId?: string) {
    super('agentbackupjob', itemId);
  }
}
export class VeeamAgentbackupjobitemsFolder extends VeeamJobItemsFolder {
  constructor(itemId?: string) {
    super('agentbackupjob', itemId);
  }
}
export class VeeamAgentbackupjobdataPage extends VeeamJobDataPage { }
export class VeeamAgentbackupjobPage extends VeeamJobPage { }

export class VeeamApplicationbackupjobsFolder extends VeeamJobTypeFolder {
  constructor(itemId?: string) {
    super('applicationbackupjob', itemId);
  }
}
export class VeeamApplicationbackupjobitemsFolder extends VeeamJobItemsFolder {
  constructor(itemId?: string) {
    super('applicationbackupjob', itemId);
  }
}
export class VeeamApplicationbackupjobdataPage extends VeeamJobDataPage { }
export class VeeamApplicationbackupjobPage extends VeeamJobPage { }

export class VeeamTransactionlogbackupjobsFolder extends VeeamJobTypeFolder {
  constructor(itemId?: string) {
    super('transactionlogbackupjob', itemId);
  }
}
export class VeeamTransactionlogbackupjobitemsFolder extends VeeamJobItemsFolder {
  constructor(itemId?: string) {
    super('transactionlogbackupjob', itemId);
  }
}
export class VeeamTransactionlogbackupjobdataPage extends VeeamJobDataPage { }
export class VeeamTransactionlogbackupjobPage extends VeeamJobPage { }

export class VeeamObjectstoragebackupjobsFolder extends VeeamJobTypeFolder {
  constructor(itemId?: string) {
    super('objectstoragebackupjob', itemId);
  }
}
export class VeeamObjectstoragebackupjobitemsFolder extends VeeamJobItemsFolder {
  constructor(itemId?: string) {
    super('objectstoragebackupjob', itemId);
  }
}
export class VeeamObjectstoragebackupjobdataPage extends VeeamJobDataPage { }
export class VeeamObjectstoragebackupjobPage extends VeeamJobPage { }


export const JOB_TYPES: Record<string, JobConfig> = {
  vmbackupjob: {
    subsystem: 'vmbackupjob',
    displayName: 'VM Backup',
    urlPath: 'vmbackupjob',
    folderClass: VeeamVmbackupjobsFolder,
  },
  clouddirectorbackupjob: {
    subsystem: 'clouddirectorbackupjob',
    displayName: 'Cloud Director Backup',
    urlPath: 'clouddirectorbackupjob',
    folderClass: VeeamClouddirectorbackupjobsFolder,
  },
  vmreplicationjob: {
    subsystem: 'vmreplicationjob',
    displayName: 'VM Replication',
    urlPath: 'vmreplicationjob',
    folderClass: VeeamVmreplicationjobsFolder,
  },
  vmcopyjob: {
    subsystem: 'vmcopyjob',
    displayName: 'VM Copy',
    urlPath: 'vmcopyjob',
    folderClass: VeeamVmcopyjobsFolder,
  },
  vmsnapshotonlyjob: {
    subsystem: 'vmsnapshotonlyjob',
    displayName: 'VM Snapshot Only',
    urlPath: 'vmsnapshotonlyjob',
    folderClass: VeeamVmsnapshotonlyjobsFolder,
  },
  backuptotapejob: {
    subsystem: 'backuptotapejob',
    displayName: 'Backup to Tape',
    urlPath: 'backuptotapejob',
    folderClass: VeeamBackuptotapejobsFolder,
  },
  filetotapejob: {
    subsystem: 'filetotapejob',
    displayName: 'File to Tape',
    urlPath: 'filetotapejob',
    folderClass: VeeamFiletotapejobsFolder,
  },
  surebackupjob: {
    subsystem: 'surebackupjob',
    displayName: 'Sure Backup',
    urlPath: 'surebackupjob',
    folderClass: VeeamSurebackupjobsFolder,
  },
  agentbackupjob: {
    subsystem: 'agentbackupjob',
    displayName: 'Agent Backup',
    urlPath: 'agentbackupjob',
    folderClass: VeeamAgentbackupjobsFolder,
  },
  applicationbackupjob: {
    subsystem: 'applicationbackupjob',
    displayName: 'Application Backup',
    urlPath: 'applicationbackupjob',
    folderClass: VeeamApplicationbackupjobsFolder,
  },
  transactionlogbackupjob: {
    subsystem: 'transactionlogbackupjob',
    displayName: 'Transaction Log Backup',
    urlPath: 'transactionlogbackupjob',
    folderClass: VeeamTransactionlogbackupjobsFolder,
  },
  objectstoragebackupjob: {
    subsystem: 'objectstoragebackupjob',
    displayName: 'Object Storage Backup',
    urlPath: 'objectstoragebackupjob',
    folderClass: VeeamObjectstoragebackupjobsFolder,
  }
};

export class VeeamJobsFolder extends VeeamSubsystemFolder {
  /** _jobsfolder suffix is menu-only; jobs are keyed by backup server id. */
  private resolveServerId(): string {
    if (this.itemId?.endsWith('_jobsfolder')) {
      return this.itemId.replace(/_jobsfolder$/, '');
    }
    return this.itemId;
  }

  async getChildren(): Promise<MenuItem[]> {
    const serverId = this.resolveServerId();
    const menuItems: MenuItem[] = [
      new MenuLink('Totals', `${this.hwType}/job-server-totals?item_id=${serverId}`, 'job-totals', serverId)
    ];

    const jobTypeFolders = await Promise.all(
      Object.values(JOB_TYPES).map(async config => {
        const folderInstance = new config.folderClass(this.itemId);
        const children = await folderInstance.getChildren();

        if (children.length > 0) {
          return new MenuFolder(
            config.displayName,
            `${HWTYPE}/${config.urlPath}s?ids=${this.itemId}`,
            HWTYPE,
            config.subsystem,
            this.itemId,
            config.folderClass
          );
        }
        return null;
      })
    );

    // Filter out null values and add valid folders to menuItems
    menuItems.push(...jobTypeFolders.filter((folder): folder is MenuFolder => folder !== null));

    this.children = menuItems;
    return menuItems;
  }

  async getChildrenAcl(): Promise<MenuItem[]> {
    return this.getChildren();
  }
}