import { MenuFolder, MenuLink, MenuItem } from '@xormon/common/menuResponse.dto';
import { TapeLibrarySubsystemFolder } from '../../../../base/TapeLibrarySubsystemFolder';
import { TapeLibraryRepository } from '../../../../repositories/TapeLibraryRepository';
import { Request } from 'express';

/**
 * Folder for frame ethernet ports configuration
 * Displays ethernet ports configuration for a specific frame
 */
export class TapeLibraryFrameEthernetPortsFolder extends TapeLibrarySubsystemFolder {
  protected repository: TapeLibraryRepository;

  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
    this.subsystem = 'ethernetPorts';
    this.repository = new TapeLibraryRepository(this.objectItemsRepository);
  }

  async getChildren(): Promise<MenuItem[]> {
    const menuItems: MenuItem[] = [
      // Frame ethernet ports configuration page
      new MenuLink('Configuration', `${this.hwType}/frame-ethernetports-configuration?item_id=${this.itemId}${this.groupQuery()}`, 'configuration'),
    ];

    this.children = menuItems;
    return menuItems;
  }

  async getChildrenAcl(): Promise<MenuItem[]> {
    return this.getChildren();
  }
}