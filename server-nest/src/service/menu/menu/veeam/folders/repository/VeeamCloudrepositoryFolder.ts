import { VeeamRepositoryTypeFolder } from './VeeamRepositoryTypeFolder';

/**
 * Folder for individual cloud repositories
 */
export class VeeamCloudrepositoryFolder extends VeeamRepositoryTypeFolder {
  /**
   * Creates a new instance of VeeamCloudrepositoryFolder
   * @param itemId Optional item ID
   */
  constructor(itemId?: string) {
    super('tenantbackuprepository', itemId);
    // console.log(`[VeeamCloudrepositoryFolder] Initialized with itemId: ${itemId}`);
  }
}