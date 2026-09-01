import { VeeamBaseRepositoryPage } from '../../base/VeeamBaseRepositoryPage';

/**
 * Page for displaying Veeam Object Storage repository details
 */
export class VeeamObjectstoragePage extends VeeamBaseRepositoryPage {
  /**
   * Gets the subsystem type for this page
   * @returns Subsystem type string
   */
  protected getSubsystem(): string {
    return 'objectstorage';
  }
}