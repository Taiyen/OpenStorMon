import { MenuFolder, MenuItem, MenuLink } from "@xormon/common/menuResponse.dto";
import { VeeamSubsystemFolder } from '../../base/VeeamSubsystemFolder';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { VeeamJobItemsFolder } from './VeeamJobItemsFolder';
import { VeeamJobRepository } from '../../repositories/VeeamJobRepository';

const HWTYPE = HwTypeKey.VEEAM;

/**
 * Folder for Veeam job types
 */
export class VeeamJobTypeFolder extends VeeamSubsystemFolder {
  protected jobRepository: VeeamJobRepository;

  /**
   * Creates a new instance of VeeamJobTypeFolder
   * @param subsystem Subsystem type
   * @param itemId Optional item ID
   */
  constructor(subsystem: string, itemId?: string) {
    super(itemId);
    this.subsystem = subsystem;
    this.jobRepository = new VeeamJobRepository(this.objectItemsRepository);
  }

  private resolveServerId(): string {
    if (this.itemId?.endsWith('_jobsfolder')) {
      return this.itemId.replace(/_jobsfolder$/, '');
    }
    return this.itemId;
  }

  /**
   * Gets children menu items
   * @returns Promise with menu items
   */
  async getChildren(): Promise<MenuItem[]> {
    const serverId = this.resolveServerId();
    const jobs = await this.jobRepository.findBySubsystem(this.subsystem, serverId);

    // If no jobs found, return empty array
    if (!jobs || jobs.length === 0) {
      return [];
    }

    const menuItems: MenuItem[] = [
      // new MenuLink('Total',
      //   `${HWTYPE}/${this.subsystem}-data?item_id=${this.itemId}`,
      //   'data',
      //   this.itemId
      // ),
      new MenuFolder('Items',
        `${HWTYPE}/${this.subsystem}-items?ids=${this.itemId}`,
        HWTYPE,
        this.subsystem,
        this.itemId,
        this.getItemsFolderClass()
      )
    ];

    this.children = menuItems;
    return menuItems;
  }

  /**
   * Gets the items folder class
   * @returns Class extending VeeamJobItemsFolder
   */
  private getItemsFolderClass() {
    const subsystem = this.subsystem;
    return class extends VeeamJobItemsFolder {
      constructor(itemId?: string) {
        super(subsystem, itemId);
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