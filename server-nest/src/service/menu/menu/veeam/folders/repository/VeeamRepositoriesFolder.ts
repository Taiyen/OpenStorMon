import { MenuFolder, MenuItem } from "@xormon/common/menuResponse.dto";
import { VeeamSubsystemFolder } from '../../base/VeeamSubsystemFolder';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { VeeamBackupRepository } from '../../repositories/VeeamBackupRepository';
import { VeeamBackuprepositoryFolder } from './VeeamBackuprepositoryFolder';
import { VeeamTenantbackuprepositoryFolder } from './VeeamTenantbackuprepositoryFolder';

const HWTYPE = HwTypeKey.VEEAM;

interface BaseRepositoryConfig {
  subsystem: string;
  displayName: string;
  urlPath: string;
  infoSubsystems: string[];
}

interface BackupRepositoryConfig extends BaseRepositoryConfig {
  folderClass: typeof VeeamBackuprepositoryFolder;
}

interface CloudRepositoryConfig extends BaseRepositoryConfig {
  folderClass: typeof VeeamTenantbackuprepositoryFolder;
  childSubsystems: string[];
}

type RepositoryConfig = BackupRepositoryConfig | CloudRepositoryConfig;

const REPOSITORY_TYPES: Record<string, RepositoryConfig> = {
  backuprepository: {
    subsystem: 'backuprepositoryfolder',
    displayName: 'Backup Repository',
    urlPath: 'backuprepository',
    folderClass: VeeamBackuprepositoryFolder,
    infoSubsystems: ['backuprepositoryinfo']
  },
  tenantbackuprepository: {
    subsystem: 'tenantbackuprepositoryfolder',
    displayName: 'Tenant Backup Repository',
    urlPath: 'cloudrepository',
    folderClass: VeeamTenantbackuprepositoryFolder,
    childSubsystems: ['objectstorage', 'scaleoutrepository'],
    infoSubsystems: ['objectstorageinfo', 'scaleoutrepositoryinfo']
  }
};

/**
 * Main folder for Veeam repositories
 */
export class VeeamRepositoriesFolder extends VeeamSubsystemFolder {
  protected backupRepository: VeeamBackupRepository;

  constructor(itemId?: string) {
    super(itemId);
    this.backupRepository = new VeeamBackupRepository(this.objectItemsRepository);
  }

  async getChildren(): Promise<MenuItem[]> {
    try {
      const menuItems: MenuItem[] = [];

      if (!this.itemId) {
        return menuItems;
      }

      const archChildren = await this.backupRepository.findArchitectureChildren(this.itemId);

      for (const config of Object.values(REPOSITORY_TYPES)) {
        const archNode = archChildren.find(c => c.subsystem === config.subsystem);
        if (!archNode) {
          continue;
        }

        let repositories = await this.backupRepository.findByParentId(archNode.item_id);

        if ('childSubsystems' in config) {
          const childRepositories = await Promise.all(
            config.childSubsystems.map(subsystem =>
              this.backupRepository.findBySubsystem(subsystem, this.itemId)
            )
          );
          repositories = repositories.concat(childRepositories.flat());
        }

        const hasItems = await Promise.all(
          repositories.map(async (repo) => {
            const subsystemResults = await Promise.all(
              config.infoSubsystems.map(async (subsystem) => {
                const items = await this.backupRepository.findBySubsystem(subsystem, repo.item_id);
                return items.length > 0;
              })
            );
            return subsystemResults.some(hasData => hasData);
          })
        );

        const hasAnyItems = repositories.some((repo, index) => repo !== null && hasItems[index]);
        if (!hasAnyItems) {
          continue;
        }

        menuItems.push(
          new MenuFolder(
            config.displayName,
            `${HWTYPE}/${config.urlPath}?ids=${archNode.item_id}`,
            HWTYPE,
            config.subsystem,
            archNode.item_id,
            config.folderClass
          )
        );
      }

      this.children = menuItems;
      return menuItems;
    } catch (error) {
      console.error(`[VeeamRepositoriesFolder.getChildren] Error: ${error.message}`);
      return [];
    }
  }

  async getChildrenAcl(): Promise<MenuItem[]> {
    return this.getChildren();
  }
}
