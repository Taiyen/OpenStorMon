import { CommvaultFolder } from './CommvaultFolder';
import { MenuLink, MenuItem } from '@xormon/common/menuResponse.dto';
import { Request } from 'express';

/**
 * @deprecated Legacy Virtual Folder - no longer used
 * All folders now use specific folder classes (DeviceFolder, StorageFolder, etc.)
 * Kept for backward compatibility only
 */
export class CommvaultVirtualFolder extends CommvaultFolder {
  private menuPath: string[];

  constructor(
    menuPath: string[],      // e.g., ['storage', 'mediaagent']
    itemId?: string,
    request?: Request,
    groupId?: string
  ) {
    super(itemId, request, groupId);
    this.menuPath = menuPath;
  }

  protected async getLinks(): Promise<MenuItem[]> {
    // This folder is deprecated and should not be used
    console.warn('[CommvaultVirtualFolder] This class is deprecated. Use specific folder classes instead.');
    return [];
  }

  private buildUrlPath(pageKey: string): string {
    // ['storage', 'mediaagent'] + 'overview' => 'storage-mediaagent-overview'
    return [...this.menuPath, pageKey].join('-');
  }
}

