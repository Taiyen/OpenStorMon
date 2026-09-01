import { MenuItem, MenuLink } from "@xormon/common/menuResponse.dto";
import { VeeamSubsystemFolder } from '../../base/VeeamSubsystemFolder';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { VeeamBackupRepository } from '../../repositories/VeeamBackupRepository';

const HWTYPE = HwTypeKey.VEEAM;

// Define repository type mappings for info subsystems
const REPOSITORY_INFO_MAPPINGS = {
  'backuprepository': ['backuprepositoryinfo'],
  'cloudrepository': ['objectstorageinfo', 'scaleoutrepositoryinfo']
};

/**
 * Base class for repository items folders
 */
export class VeeamRepositoryItemsFolder extends VeeamSubsystemFolder {
  protected backupRepository: VeeamBackupRepository;

  /**
   * Creates a new instance of VeeamRepositoryItemsFolder
   * @param subsystem Subsystem type
   * @param itemId Optional item ID
   */
  constructor(subsystem: string, itemId?: string) {
    super(itemId);
    this.subsystem = subsystem;
    this.backupRepository = new VeeamBackupRepository(this.objectItemsRepository);
  }

  /**
   * Gets children menu items
   * @returns Promise with menu items
   */
  async getChildren(): Promise<MenuItem[]> {
    try {
      // Find repositories under folder
      const repositories = await this.backupRepository.findBySubsystem(this.subsystem, this.itemId);

      const menuItems: MenuItem[] = [];

      // Process each repository
      for (const repo of repositories) {
        // Get info subsystems based on repository type
        const infoSubsystems = REPOSITORY_INFO_MAPPINGS[this.subsystem] || [];

        // Get info items for each info subsystem
        for (const infoSubsystem of infoSubsystems) {
          const infoItems = await this.backupRepository.findBySubsystem(infoSubsystem, repo.item_id);

          // Create menu items for each info item
          const items = infoItems.map(info => new MenuLink(
            info.label,
            `${HWTYPE}/${infoSubsystem}?item_id=${info.item_id}`,
            infoSubsystem,
            info.item_id
          ));

          menuItems.push(...items);
        }
      }

      this.children = menuItems;
      return menuItems;

    } catch (error) {
      console.error(`[VeeamRepositoryItemsFolder.getChildren] Error: ${error.message}`);
      return [];
    }
  }

  /**
   * Gets children menu items with ACL
   * @returns Promise with menu items
   */
  async getChildrenAcl(): Promise<MenuItem[]> {
    return this.getChildren();
  }
}