import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { MenuLink, MenuItem } from '@xormon/common/menuResponse.dto';
import { TapeLibrarySubsystemFolder } from '../../base/TapeLibrarySubsystemFolder';
import { Request } from 'express';

/**
 * Base class for all slot folders
 * Provides links to configuration pages that display slot data
 */
export abstract class TapeLibrarySlotsBaseFolder extends TapeLibrarySubsystemFolder {

  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
    this.subsystem = 'slots';
  }

  /**
   * Get slot type - must be implemented by subclasses
   */
  protected abstract getSlotType(): string;

  /**
   * Get configuration page URL - can be overridden by subclasses
   */
  protected getConfigurationPageUrl(): string {
    const slotType = this.getSlotType();
    if (slotType === 'logical_library') {
      return `${this.hwType}/logicallibrary-slots?item_id=${this.itemId}${this.groupQuery()}`;
    }
    return `${this.hwType}/slots-configuration?item_id=${this.itemId}${this.groupQuery()}`;
  }

  /**
   * Create menu items for slots
   */
  async getChildren(): Promise<MenuItem[]> {
    const menuItems: MenuItem[] = [
      // Configuration page link - this page displays slot data in table format
      new MenuLink('Configuration', this.getConfigurationPageUrl(), 'configuration'),
    ];

    this.children = menuItems;
    return menuItems;
  }

  async getChildrenAcl(): Promise<MenuItem[]> {
    return this.getChildren();
  }
}