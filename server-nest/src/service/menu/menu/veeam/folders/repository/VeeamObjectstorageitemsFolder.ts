import { VeeamRepositoryItemsFolder } from './VeeamRepositoryitemsFolder';

/**
 * Folder for Veeam Object Storage repository items
 */
export class VeeamObjectStorageItemsFolder extends VeeamRepositoryItemsFolder {
  /**
   * Creates a new instance of VeeamObjectStorageItemsFolder
   * @param itemId Optional item ID
   */
  constructor(itemId?: string) {
    // console.log("VeeamObjectStorageItemsFolder - constructor:", itemId);

    super('objectstorage', itemId);
  }
}