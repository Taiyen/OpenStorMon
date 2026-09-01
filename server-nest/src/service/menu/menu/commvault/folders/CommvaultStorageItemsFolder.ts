import { CommvaultFolder } from '../base/CommvaultFolder';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { MenuLink, MenuItem } from '@xormon/common/menuResponse.dto';
import { storageCategories } from '../config/menu.config.v2';
import { CommvaultConfigurationHelper } from '../helpers/CommvaultConfigurationHelper';

const HWTYPE = HwTypeKey.COMMVAULT || 'commvault';

/**
 * Storage Items Folder
 * Lists individual storage items (MA01, MA02, Disk_Storage_Primary, etc.)
 * Each item links to a page with tabs defined in config (itemTabs)
 */
export class CommvaultStorageItemsFolder extends CommvaultFolder {
  private categoryKey: string; // e.g., 'mediaagents', 'diskstorages'

  constructor(itemId: string, request: any, groupId?: string, categoryKey?: string) {
    super(itemId, request, groupId);
    this.categoryKey = categoryKey || '';
  }

  protected async getLinks(): Promise<MenuItem[]> {
    const menuItems: MenuItem[] = [];

    if (!this.itemId || !this.categoryKey) {
      return menuItems;
    }

    // Get category config from new simplified config
    const categoryConfig = storageCategories[this.categoryKey];

    if (!categoryConfig) {
      return menuItems;
    }

    // Load all items for this category
    // Items are children of the category folder (e.g., storage_mediaagents), not the device
    const categoryFolderId = `${this.getDeviceId()}_storage_${this.categoryKey}`;
    let items = await this.repository.findBySubsystem(categoryConfig.subsystem, categoryFolderId);
    //console.log(`[CommvaultStorageItemsFolder] category=${this.categoryKey} categoryFolderId=${categoryFolderId} baseItems=${items.length} selected=${this.selectedItemId}`);

    if (this.selectedItemId) {
      const hasSelectedItem = items.some(item => item.item_id === this.selectedItemId);
      if (!hasSelectedItem) {
        const selectedItem = await this.repository.getItemWithProperties(this.selectedItemId);
        if (selectedItem && (selectedItem as any).subsystem === categoryConfig.subsystem) {
          items = items.concat(selectedItem as any);
          //console.log(`[CommvaultStorageItemsFolder] appended selected item ${this.selectedItemId} to list (new length ${items.length})`);
        } else {
          //console.warn(`[CommvaultStorageItemsFolder] selected item ${this.selectedItemId} missing or subsystem mismatch (${(selectedItem as any)?.subsystem})`);
        }
      } else {
        //console.log(`[CommvaultStorageItemsFolder] selected item ${this.selectedItemId} already present in base items`);
      }
    }

    // Create menu link for each item (MA01, Disk_Storage_Primary, etc.)
    // Each item links to a page with tabs
    for (const item of items) {
      menuItems.push(
        new MenuLink(
          item.label || item.item_id,
          `${HWTYPE}/${categoryConfig.subsystem}?item_id=${item.item_id}`,
          categoryConfig.subsystem, // Use singular subsystem (mediaagent, diskstorage)
          item.item_id
        )
      );
    }

    if (this.selectedItemId && !menuItems.some(menuItem => menuItem.itemId === this.selectedItemId)) {
      //console.warn(`[CommvaultStorageItemsFolder] fallback injection for ${this.selectedItemId}`);
      const fallbackLabel = this.selectedItemId.split('_').pop();
      menuItems.push(
        new MenuLink(
          fallbackLabel || this.selectedItemId,
          `${HWTYPE}/${categoryConfig.subsystem}?item_id=${this.selectedItemId}`,
          categoryConfig.subsystem,
          this.selectedItemId
        )
      );
    }

    return menuItems;
  }
}


