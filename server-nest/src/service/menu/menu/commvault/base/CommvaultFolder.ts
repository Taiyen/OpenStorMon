import { AbstractFolder } from '../../AbstractMenu';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { CommvaultRepository } from '../repositories/CommvaultRepository';
import { Request } from 'express';
import { MenuLink, MenuItem } from '@xormon/common/menuResponse.dto';

const HWTYPE = HwTypeKey.COMMVAULT || 'commvault';

/**
 * Base folder for all Commvault folders
 */
export abstract class CommvaultFolder extends AbstractFolder {
  hwType: string = HWTYPE;
  protected repository: CommvaultRepository;
  protected selectedItemId?: string;

  constructor(itemId?: string, request?: Request, groupId?: string) {
    super(itemId, request, groupId);
    this.repository = new CommvaultRepository();
  }

  setSelectedItemId(itemId?: string) {
    this.selectedItemId = itemId;
  }

  /**
   * Get device ID (hostcfgId) from itemId
   * @returns Device ID
   */
  protected getDeviceId(): string {
    if (!this.itemId) throw new Error('No itemId provided');

    const parts = this.itemId.split('_');
    return parts[0]; // First part is always hostcfgId
  }

  /**
   * Get links for folder (to be implemented by subclasses)
   * @returns Array of MenuItem (MenuLink or MenuFolder)
   */
  protected abstract getLinks(): Promise<MenuItem[]>;

  /**
   * Get children menu items
   * @returns Array of MenuItem
   */
  async getChildren(): Promise<any[]> {
    return await this.getLinks();
  }
}

