import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { MenuLink, MenuItem } from '@xormon/common/menuResponse.dto';
import { TapeLibrarySubsystemFolder } from '../../base/TapeLibrarySubsystemFolder';
import { TapeLibraryRepository } from '../../repositories/TapeLibraryRepository';
import { Request } from 'express';


export class TapeLibraryEventsFolder extends TapeLibrarySubsystemFolder {
  protected repository: TapeLibraryRepository;

  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
    this.subsystem = 'events';
    this.repository = new TapeLibraryRepository();
  }

  async getChildren(): Promise<MenuItem[]> {
    //console.log(`[TapeLibraryEventsFolder.getChildren] itemId: ${this.itemId}`);
    const menuItems: MenuItem[] = [
      // Events level pages
      new MenuLink('All Events', `${this.hwType}/events-all?item_id=${this.itemId}${this.groupQuery()}`, 'events'),
    ];

    this.children = menuItems;
    return menuItems;
  }

  async getChildrenAcl(): Promise<MenuItem[]> {
    return this.getChildren();
  }
}