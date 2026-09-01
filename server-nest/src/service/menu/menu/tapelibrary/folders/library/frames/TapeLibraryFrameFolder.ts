import { MenuFolder, MenuLink, MenuItem } from "@xormon/common/menuResponse.dto";
import { TapeLibrarySubsystemFolder } from '../../../base/TapeLibrarySubsystemFolder';
import { TapeLibraryRepository } from '../../../repositories/TapeLibraryRepository';
import { TapeLibraryFrameSlotsFolder } from './slots/TapeLibraryFrameSlotsFolder';
import { TapeLibraryFrameIOStationsFolder } from './iostations/TapeLibraryFrameIOStationsFolder';
import { TapeLibraryFramePowerSuppliesFolder } from './powersupplies/TapeLibraryFramePowerSuppliesFolder';
import { TapeLibraryFrameEthernetPortsFolder } from './ethernetports/TapeLibraryFrameEthernetPortsFolder';
import { Request } from 'express';

export class TapeLibraryFrameFolder extends TapeLibrarySubsystemFolder {
  protected repository: TapeLibraryRepository;

  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
    this.subsystem = 'frame';
    this.repository = new TapeLibraryRepository(this.objectItemsRepository);
  }

  async getChildren(): Promise<MenuItem[]> {
    const gq = this.groupQuery();
    const parentSuffix = this.parentId ? `&parent_id=${this.parentId}` : '';
    const menuItems: MenuItem[] = [
      new MenuLink('Configuration', `${this.hwType}/frame-configuration?item_id=${this.itemId}${parentSuffix}${gq}`, 'configuration'),
    ];

    try {
      menuItems.push(
        new MenuFolder(
          'Slots',
          `${this.hwType}/frame-slots?ids=${this.itemId}${parentSuffix}${gq}`,
          this.hwType,
          'slots',
          this.itemId,
          TapeLibraryFrameSlotsFolder
        ),
        new MenuFolder(
          'I/O Stations',
          `${this.hwType}/frame-iostations?ids=${this.itemId}${gq}`,
          this.hwType,
          'ioStations',
          this.itemId,
          TapeLibraryFrameIOStationsFolder
        ),
        new MenuFolder(
          'Power Supplies',
          `${this.hwType}/frame-powersupplies?ids=${this.itemId}${gq}`,
          this.hwType,
          'powerSupplies',
          this.itemId,
          TapeLibraryFramePowerSuppliesFolder
        ),
        new MenuFolder(
          'Ethernet Ports',
          `${this.hwType}/frame-ethernetports?ids=${this.itemId}${gq}`,
          this.hwType,
          'ethernetPorts',
          this.itemId,
          TapeLibraryFrameEthernetPortsFolder
        ),
      );

    } catch (error) {
      console.error(`[TapeLibraryFrameFolder.getChildren] Error loading frame ${this.itemId} structure:`, error);
    }

    this.children = menuItems;
    return menuItems;
  }

  async getChildrenAcl(): Promise<MenuItem[]> {
    return this.getChildren();
  }
}
