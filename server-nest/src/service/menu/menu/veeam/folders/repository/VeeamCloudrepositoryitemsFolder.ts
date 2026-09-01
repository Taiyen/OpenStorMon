import { VeeamRepositoryItemsFolder } from './VeeamRepositoryitemsFolder';

/**
 * Folder for cloud repository items
 */
export class VeeamCloudrepositoryitemsFolder extends VeeamRepositoryItemsFolder {
  constructor(itemId?: string) {
    // console.log("VeeamCloudrepositoryitemsFolder - constructor:", itemId);
    super('cloudrepository', itemId);
  }
}