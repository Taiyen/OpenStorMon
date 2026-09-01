import { MenuFolder, MenuLink, MenuItem } from '@xormon/common/menuResponse.dto';
import { TapeLibrarySubsystemFolder } from '../../../../base/TapeLibrarySubsystemFolder';
import { TapeLibraryRepository } from '../../../../repositories/TapeLibraryRepository';
import { Request } from 'express';

/**
 * Folder for frame I/O stations configuration
 * Displays I/O stations configuration for a specific frame
 */
export class TapeLibraryFrameIOStationsFolder extends TapeLibrarySubsystemFolder {
  protected repository: TapeLibraryRepository;

  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
    this.subsystem = 'ioStations';
    this.repository = new TapeLibraryRepository(this.objectItemsRepository);
  }

  async getChildren(): Promise<MenuItem[]> {
    const menuItems: MenuItem[] = [
      // Frame I/O stations configuration page
      new MenuLink('Configuration', `${this.hwType}/frame-iostations-configuration?item_id=${this.itemId}${this.groupQuery()}`, 'configuration'),
    ];

    this.children = menuItems;
    return menuItems;
  }

  async getChildrenAcl(): Promise<MenuItem[]> {
    return this.getChildren();
  }
}