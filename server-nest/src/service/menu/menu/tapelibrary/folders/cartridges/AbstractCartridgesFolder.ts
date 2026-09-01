import { MenuFolder, MenuItem } from '@xormon/common/menuResponse.dto';
import { AbstractTapeLibraryFolder } from '../../base/AbstractTapeLibraryFolder';

/**
 * Cartridge types supported by tape libraries
 */
export enum CartridgeType {
  DATA = 'data',
  CLEANING = 'cleaning',
  DIAGNOSTIC = 'diagnostic',
  UNASSIGNED = 'unassigned'
}

/**
 * Configuration for cartridge type
 */
export interface CartridgeTypeConfig {
  type: CartridgeType;
  label: string;
  icon: string;
  urlPath: string;
}

/**
 * Abstract base class for cartridges folder
 * Provides common functionality for both TS4300 and TS4500
 */
export abstract class AbstractCartridgesFolder extends AbstractTapeLibraryFolder {
  public parentId?: string;

  /**
   * Get cartridge types supported by this device
   */
  abstract getCartridgeTypes(): CartridgeTypeConfig[];

  /**
   * Get the configuration page class for this device
   */
  abstract getConfigurationPageClass(): any;

  /**
   * Get folder URL path
   */
  abstract getFolderUrlPath(): string;

  /**
   * Create menu items for cartridges
   */
  async getChildren(): Promise<MenuItem[]> {
    const menuItems: MenuItem[] = [];

    // Add configuration page link
    menuItems.push(
      new MenuFolder(
        'Configuration',
        `${this.hwType}/${this.getFolderUrlPath()}-configuration?item_id=${this.itemId}${this.parentId ? `&parent_id=${this.parentId}` : ''}${this.groupQuery()}`,
        this.hwType,
        'configuration',
        this.itemId,
        this.getConfigurationPageClass()
      )
    );

    this.children = menuItems;
    return menuItems;
  }

  async getChildrenAcl(): Promise<MenuItem[]> {
    return this.getChildren();
  }
}