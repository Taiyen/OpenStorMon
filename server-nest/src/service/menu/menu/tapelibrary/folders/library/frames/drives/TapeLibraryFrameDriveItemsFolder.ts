import { MenuLink, MenuItem } from '@xormon/common/menuResponse.dto';
import { TapeLibrarySubsystemFolder } from '../../../../base/TapeLibrarySubsystemFolder';
import { TapeLibraryRepository } from '../../../../repositories/TapeLibraryRepository';
import { Request } from 'express';

/**
 * Folder for individual drives within a specific frame
 * Shows individual drive items that are physically located in this frame
 */
export class TapeLibraryFrameDriveItemsFolder extends TapeLibrarySubsystemFolder {
  protected repository: TapeLibraryRepository;

  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
    this.subsystem = 'drive';
    this.repository = new TapeLibraryRepository(this.objectItemsRepository);
  }

  async getChildren(): Promise<MenuItem[]> {
    const gq = this.groupQuery();
    const menuItems: MenuItem[] = [];

    try {
      // Get all drives for this frame
      const drives = await this.repository.getDrives(this.itemId || '', this.hwType);

      // Sort drives by position/name
      drives.sort((a, b) => a.driveName.localeCompare(b.driveName));

      for (const drive of drives) {
        menuItems.push(
          new MenuLink(
            drive.driveName,
            `${this.hwType}/frame-drive?item_id=${drive.driveId}${gq}`,
            'drive',
            drive.driveId
          )
        );
      }

    } catch (error) {
      console.error(`[TapeLibraryFrameDriveItemsFolder.getChildren] Error loading drives for frame ${this.itemId}:`, error);
    }

    this.children = menuItems;
    return menuItems;
  }

  async getChildrenAcl(): Promise<MenuItem[]> {
    return this.getChildren();
  }
}