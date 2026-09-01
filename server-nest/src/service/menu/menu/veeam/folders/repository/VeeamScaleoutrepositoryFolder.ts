import { VeeamRepositoryTypeFolder } from './VeeamRepositoryTypeFolder';

/**
 * Folder for Veeam object storage repositories
 */
export class VeeamScaleoutrepositoryFolder extends VeeamRepositoryTypeFolder {
  /**
   * Creates a new instance of VeeamScaleoutFolder
   * @param itemId Optional item ID
   */
  constructor(itemId?: string) {
    super('scaleoutrepository', itemId);
  }
}