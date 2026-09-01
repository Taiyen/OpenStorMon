import { MenuFolder, MenuItem, MenuLink } from "@xormon/common/menuResponse.dto";
import { VeeamSubsystemFolder } from '../../base/VeeamSubsystemFolder';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { VeeamBackupRepository } from '../../repositories/VeeamBackupRepository';
import { VeeamRepositoryItemsFolder } from './VeeamRepositoryitemsFolder';

const HWTYPE = HwTypeKey.VEEAM;

// Define repository type mappings
const REPOSITORY_TYPE_MAPPINGS = {
  'tenantbackuprepositoryfolder': {
    capacityPath: 'repository-capacity',
    itemsPath: 'cloudrepository-items',
    itemsSubsystem: 'cloudrepository'
  },
  'backuprepositoryfolder': {
    capacityPath: 'repository-capacity',
    itemsPath: 'backuprepository-items',
    itemsSubsystem: 'backuprepository'
  }
};

/**
 * Folder for Veeam repository types
 */
export class VeeamRepositoryTypeFolder extends VeeamSubsystemFolder {
  protected backupRepository: VeeamBackupRepository;

  /**
   * Creates a new instance of VeeamRepositoryTypeFolder
   * @param subsystem Subsystem type
   * @param itemId Optional item ID
   */
  constructor(subsystem: string, itemId?: string) {
    super(itemId);
    this.subsystem = subsystem;
    this.backupRepository = new VeeamBackupRepository(this.objectItemsRepository);
  }

  /**
   * Gets the repository type configuration based on subsystem
   * @returns Repository type configuration
   */
  private getRepositoryTypeConfig() {
    return REPOSITORY_TYPE_MAPPINGS[this.subsystem + 'folder'] || REPOSITORY_TYPE_MAPPINGS['backuprepositoryfolder'];
  }

  /**
   * Gets children menu items
   * @returns Promise with menu items
   */
  async getChildren(): Promise<MenuItem[]> {
    const repoFolderId = String(this.itemId);
    const config = this.getRepositoryTypeConfig();

    const menuItems: MenuItem[] = [
      new MenuLink('Capacity',
        `${HWTYPE}/${config.capacityPath}?item_id=${repoFolderId}`,
        'capacity',
        repoFolderId
      ),
      new MenuFolder('Items',
        `${HWTYPE}/${config.itemsPath}?ids=${repoFolderId}`,
        HWTYPE,
        config.itemsSubsystem,
        repoFolderId,
        this.getItemsFolderClass(config.itemsSubsystem)
      )
    ];

    this.children = menuItems;
    return menuItems;
  }

  /**
   * Gets the items folder class
   * @returns Class extending VeeamRepositoryItemsFolder
   */
  private getItemsFolderClass(itemsSubsystem: string) {
    return class extends VeeamRepositoryItemsFolder {
      constructor(itemId?: string) {
        super(itemsSubsystem, itemId);
      }
    };
  }

  /**
   * Gets children menu items with ACL
   * @returns Promise with menu items
   */
  async getChildrenAcl(): Promise<MenuItem[]> {
    return this.getChildren();
  }
}