import { VeeamRepositoryItemsFolder } from './VeeamRepositoryitemsFolder';

/**
 * Folder for backup repository items
 */
export class VeeamBackuprepositoryitemsFolder extends VeeamRepositoryItemsFolder {
  /**
   * Creates a new instance of VeeamBackuprepositoryitemsFolder
   * @param itemId Optional item ID
   */
  constructor(itemId?: string) {
    // console.log("VeeamBackuprepositoryitemsFolder - constructor:", itemId);
    super('backuprepository', itemId);
  }
}