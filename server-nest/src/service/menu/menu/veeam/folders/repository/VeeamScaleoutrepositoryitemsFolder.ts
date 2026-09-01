import { VeeamRepositoryItemsFolder } from './VeeamRepositoryitemsFolder';

/**
 * Folder for Veeam Scaleout repository items
 */
export class VeeamScaleoutrepositoryitemsFolder extends VeeamRepositoryItemsFolder {
  /**
   * Creates a new instance of VeeamScaleoutrepositoryitemsFolder
   * @param itemId Optional item ID
   */
  constructor(itemId?: string) {
    super('scaleoutrepository', itemId);
  }
}