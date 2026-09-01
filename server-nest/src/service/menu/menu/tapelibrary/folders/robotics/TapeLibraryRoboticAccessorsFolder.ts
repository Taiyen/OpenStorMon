import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { MenuLink, MenuItem } from '@xormon/common/menuResponse.dto';
import { TapeLibrarySubsystemFolder } from '../../base/TapeLibrarySubsystemFolder';
import { TapeLibraryRepository } from '../../repositories/TapeLibraryRepository';
import { Request } from 'express';

const HWTYPE = HwTypeKey.IBMTS4300; // Will be overridden by specific implementations

export class TapeLibraryRoboticAccessorsFolder extends TapeLibrarySubsystemFolder {
  protected repository: TapeLibraryRepository;

  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
    this.subsystem = 'accessor';
    this.repository = new TapeLibraryRepository();
  }

  async getChildren(): Promise<MenuItem[]> {
    const menuItems: MenuItem[] = [
      // Robotic accessors level pages
      new MenuLink('Configuration', `${this.hwType}/robotic-accessors-configuration?item_id=${this.itemId}${this.groupQuery()}`, 'configuration'),
      // new MenuLink('Health Status', `${this.hwType}/robotic-accessors-health-status?item_id=${this.itemId}${this.groupQuery()}`, 'healthstatus')
    ];

    this.children = menuItems;
    return menuItems;
  }

  async getChildrenAcl(): Promise<MenuItem[]> {
    return this.getChildren();
  }
}