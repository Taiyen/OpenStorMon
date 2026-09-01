import { MenuFolder, MenuItem } from '@xormon/common/menuResponse.dto';
import { AbstractCartridgesFolder, CartridgeTypeConfig } from './AbstractCartridgesFolder';

/**
 * Generic cartridges folder implementation
 * Can be used for both TS4300 and TS4500 with different configurations
 */
export class CartridgesFolder extends AbstractCartridgesFolder {
  public hwType: string;
  private cartridgeTypes: CartridgeTypeConfig[];
  private configurationPageClass: any;
  private folderUrlPath: string;

  constructor(
    itemId: string,
    hwType: string,
    cartridgeTypes: CartridgeTypeConfig[],
    configurationPageClass: any,
    folderUrlPath: string,
    parentId?: string
  ) {
    super(itemId);
    this.hwType = hwType;
    this.parentId = parentId;
    this.cartridgeTypes = cartridgeTypes;
    this.configurationPageClass = configurationPageClass;
    this.folderUrlPath = folderUrlPath;
  }

  getCartridgeTypes(): CartridgeTypeConfig[] {
    return this.cartridgeTypes;
  }

  getConfigurationPageClass(): any {
    return this.configurationPageClass;
  }

  getFolderUrlPath(): string {
    return this.folderUrlPath;
  }

  /**
   * Create menu items for cartridges
   */
  async getChildren(): Promise<MenuItem[]> {
    const menuItems: MenuItem[] = [];

    // Add configuration page link
    menuItems.push(
      new MenuFolder(
        'Configuration',
        `${this.hwType}/${this.folderUrlPath}-configuration?item_id=${this.itemId}${this.parentId ? `&parent_id=${this.parentId}` : ''}`,
        this.hwType,
        'configuration',
        this.itemId,
        this.configurationPageClass
      )
    );

    this.children = menuItems;
    return menuItems;
  }

  async getChildrenAcl(): Promise<MenuItem[]> {
    return this.getChildren();
  }
}