import { TapeLibraryFrameFolder } from './TapeLibraryFrameFolder';
import { MenuFolder, MenuLink, MenuItem } from '../../../../../../../common/menuResponse.dto';
import { TapeLibrarySubsystemFolder } from '../../../base/TapeLibrarySubsystemFolder';
import { TapeLibraryRepository } from '../../../repositories/TapeLibraryRepository';
import { Request } from 'express';

export class TapeLibraryFramesFolder extends TapeLibrarySubsystemFolder {
  protected repository: TapeLibraryRepository;

  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
    this.subsystem = 'frame';
    this.repository = new TapeLibraryRepository(this.objectItemsRepository);
  }

  async getChildren(): Promise<MenuItem[]> {
    const gq = this.groupQuery();
    const menuItems: MenuItem[] = [
      new MenuLink('Configuration', `${this.hwType}/frames-configuration?item_id=${this.itemId}${gq}`, 'configuration'),
    ];

    try {
      const frames = await this.repository.getFrames(this.itemId || '');
      frames.sort((a, b) => a.position.localeCompare(b.position));

      for (const frame of frames) {
        menuItems.push(
          new MenuFolder(
            `${frame.position}`,
            `${this.hwType}/frame?ids=${frame.frameId}&parent_id=${this.itemId}${gq}`,
            this.hwType,
            'frame',
            frame.frameId,
            TapeLibraryFrameFolder
          )
        );
      }

    } catch (error) {
      console.error(`[TapeLibraryFramesFolder.getChildren] Error loading frames for library ${this.parentId}:`, error);
    }

    this.children = menuItems;
    return menuItems;
  }

  async getChildrenAcl(): Promise<MenuItem[]> {
    return this.getChildren();
  }
}
