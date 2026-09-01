import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { MenuLink, MenuItem } from '@xormon/common/menuResponse.dto';
import { TapeLibrarySubsystemFolder } from '../../base/TapeLibrarySubsystemFolder';
import { Request } from 'express';
import { TapeLibraryCartridgeType } from '../../constants/types';

/**
 * Base class for all cartridge folders
 * Provides links to configuration pages that display cartridge data
 */
export abstract class TapeLibraryCartridgesBaseFolder extends TapeLibrarySubsystemFolder {
  protected isLogicalLibrary: boolean;

  constructor(itemId?: string, request?: Request, group_id?: string, isLogicalLibrary?: boolean) {
    super(itemId, request, group_id);
    this.subsystem = 'cartridges';
    this.isLogicalLibrary = isLogicalLibrary || false;
  }

  /**
   * Get cartridge type - must be implemented by subclasses
   */
  protected abstract getCartridgeType(): TapeLibraryCartridgeType;

  /**
   * Get configuration page URL - can be overridden by subclasses
   */
  protected getConfigurationPageUrl(): string {
    const cartridgeType = this.getCartridgeType();
    return `${this.hwType}/${cartridgeType}-cartridges-configuration?item_id=${this.itemId}&use_logical_library=${this.isLogicalLibrary}${this.groupQuery()}`;
  }

  /**
   * Create menu items for cartridges
   */
  async getChildren(): Promise<MenuItem[]> {
    const menuItems: MenuItem[] = [
      // Configuration page link - this page displays cartridge data in table format
      new MenuLink('Configuration', this.getConfigurationPageUrl(), 'configuration'),
    ];

    this.children = menuItems;
    return menuItems;
  }

  async getChildrenAcl(): Promise<MenuItem[]> {
    return this.getChildren();
  }
}