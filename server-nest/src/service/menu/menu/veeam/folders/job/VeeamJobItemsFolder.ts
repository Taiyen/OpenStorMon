import { MenuLink, MenuItem } from "@xormon/common/menuResponse.dto";
import { VeeamSubsystemFolder } from '../../base/VeeamSubsystemFolder';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { VeeamJobRepository } from '../../repositories/VeeamJobRepository';

const HWTYPE = HwTypeKey.VEEAM;

/**
 * Folder for Veeam job items
 */
export class VeeamJobItemsFolder extends VeeamSubsystemFolder {
  protected jobRepository: VeeamJobRepository;

  /**
   * Creates a new instance of VeeamJobItemsFolder
   * @param subsystemType Type of subsystem
   * @param itemId Optional item ID
   */
  constructor(protected subsystemType: string, itemId?: string) {
    super(itemId);
    this.subsystem = subsystemType;
    this.jobRepository = new VeeamJobRepository(this.objectItemsRepository);
  }

  /**
   * Gets children menu items
   * @returns Promise with menu items
   */
  async getChildren(): Promise<MenuItem[]> {
    const serverId = this.itemId?.endsWith('_jobsfolder')
      ? this.itemId.replace(/_jobsfolder$/, '')
      : this.itemId;
    const jobs = await this.jobRepository.findBySubsystem(this.subsystem, serverId);

    const menuItems: MenuItem[] = jobs.map(job =>
      new MenuLink(job.label, `${HWTYPE}/${this.subsystem}?item_id=${job.item_id}`,
        this.subsystem, job.item_id)
    );

    this.children = menuItems;
    return menuItems;
  }

  /**
   * Gets children menu items with ACL
   * @returns Promise with menu items
   */
  async getChildrenAcl(): Promise<MenuItem[]> {
    return this.getChildren();
  }
}