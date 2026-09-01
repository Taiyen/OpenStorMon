import { VeeamRepositoryTypeFolder } from './VeeamRepositoryTypeFolder';

/**
 * Folder for Veeam backup repositories
 */
export class VeeamBackuprepositoryFolder extends VeeamRepositoryTypeFolder {
  /**
   * Creates a new instance of VeeamBackuprepositoryFolder
   * @param itemId Optional item ID
   */
  constructor(itemId?: string) {
    super('backuprepository', itemId);
    // console.log(`[VeeamBackuprepositoryFolder] Initialized with itemId: ${itemId}`);
  }
}