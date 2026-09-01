import { AbstractFolder } from '../../AbstractMenu';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { VeeamBRRepository } from '../repositories/VeeamBRRepository';
import { Request } from 'express';
import { MenuItem } from '@xormon/common/menuResponse.dto';

const HWTYPE = 'veeambr';

/**
 * Base folder for all VeeamBR folders
 */
export abstract class VeeamBRFolder extends AbstractFolder {
  hwType: string = HWTYPE;
  protected repository: VeeamBRRepository;
  protected selectedItemId?: string;

  constructor(itemId?: string, request?: Request, groupId?: string) {
    super(itemId, request, groupId);
    this.repository = new VeeamBRRepository();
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
