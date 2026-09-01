import { VeeamRepositoryTypeFolder } from './VeeamRepositoryTypeFolder';

/**
 * Folder for Veeam Tenant Backup Repositories
 */
export class VeeamTenantbackuprepositoryFolder extends VeeamRepositoryTypeFolder {
  /**
   * Creates a new instance of VeeamTenantbackuprepositoryFolder
   * @param itemId Optional item ID
   */
  constructor(itemId?: string) {
    super('tenantbackuprepository', itemId);
    // console.log(`[VeeamTenantbackuprepositoryFolder] Initialized with itemId: ${itemId}`);
  }
}