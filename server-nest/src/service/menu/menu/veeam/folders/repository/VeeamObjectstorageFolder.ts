import { VeeamRepositoryTypeFolder } from './VeeamRepositoryTypeFolder';

/**
 * Folder for Veeam object storage repositories
 */
export class VeeamObjectstorageFolder extends VeeamRepositoryTypeFolder {
  /**
   * Creates a new instance of VeeamObjectstorageFolder
   * @param itemId Optional item ID
   */
  constructor(itemId?: string) {
    super('objectstorage', itemId);
    // console.log(`[VeeamObjectstorageFolder] Initialized with itemId: ${itemId}`);
  }
}