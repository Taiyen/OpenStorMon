import { MenuFolder, MenuLink, MenuItem } from '@xormon/common/menuResponse.dto';
import { TapeLibrarySubsystemFolder } from '../../../../base/TapeLibrarySubsystemFolder';
import { TapeLibraryRepository } from '../../../../repositories/TapeLibraryRepository';
import { TapeLibraryFrameDriveItemsFolder } from './TapeLibraryFrameDriveItemsFolder';
import { Request } from 'express';

/**
 * Folder for tape drives within a specific frame
 * Shows drives that are physically located in this frame
 */
export class TapeLibraryFrameDrivesFolder extends TapeLibrarySubsystemFolder {
  protected repository: TapeLibraryRepository;

  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
    this.subsystem = 'drive';
    this.repository = new TapeLibraryRepository(this.objectItemsRepository);
  }

  async getChildren(): Promise<MenuItem[]> {
    const gq = this.groupQuery();
    const menuItems: MenuItem[] = [
      new MenuLink('Configuration', `${this.hwType}/frame-drives-configuration?item_id=${this.itemId}${gq}`, 'configuration'),
      new MenuLink('Utilization', `${this.hwType}/frame-drives-utilization?item_id=${this.itemId}${gq}`, 'utilization'),
      //new MenuLink('Health Status', `${this.hwType}/frame-drives-health-status?item_id=${this.itemId}`, 'healthstatus'),
      //new MenuLink('Performance', `${this.hwType}/frame-drives-performance?item_id=${this.itemId}`, 'performance'),
    ];

    try {
      // Add Items folder for individual drives
      menuItems.push(
        new MenuFolder(
          'Items',
          `${this.hwType}/frame-drive-items?ids=${this.itemId}${gq}`,
          this.hwType,
          'drive-items',
          this.itemId,
          TapeLibraryFrameDriveItemsFolder
        )
      );

    } catch (error) {
      console.error(`[TapeLibraryFrameDrivesFolder.getChildren] Error loading drives folder structure:`, error);
    }

    this.children = menuItems;
    return menuItems;
  }

  async getChildrenAcl(): Promise<MenuItem[]> {
    return this.getChildren();
  }
}