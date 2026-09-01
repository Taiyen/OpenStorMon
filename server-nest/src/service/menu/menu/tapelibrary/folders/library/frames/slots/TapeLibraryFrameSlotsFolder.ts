import { MenuFolder, MenuLink, MenuItem } from '@xormon/common/menuResponse.dto';
import { TapeLibrarySubsystemFolder } from '../../../../base/TapeLibrarySubsystemFolder';
import { TapeLibraryRepository } from '../../../../repositories/TapeLibraryRepository';
import { Request } from 'express';

/**
 * Folder for frame slots configuration
 * Displays slots configuration for a specific frame
 */
export class TapeLibraryFrameSlotsFolder extends TapeLibrarySubsystemFolder {
  protected repository: TapeLibraryRepository;

  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
    this.subsystem = 'slots';
    this.repository = new TapeLibraryRepository(this.objectItemsRepository);
  }

  async getChildren(): Promise<MenuItem[]> {
    const menuItems: MenuItem[] = [
      new MenuLink('Configuration', `${this.hwType}/frame-slots-configuration?item_id=${this.itemId}${this.groupQuery()}`, 'configuration'),
    ];

    this.children = menuItems;
    return menuItems;
  }

  async getChildrenAcl(): Promise<MenuItem[]> {
    return this.getChildren();
  }
}