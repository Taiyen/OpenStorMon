import { VeeamBaseRepositoryPage } from '../../base/VeeamBaseRepositoryPage';

/**
 * Page for displaying object storage repository info
 */
export class VeeamObjectstorageinfoPage extends VeeamBaseRepositoryPage {
  /**
   * Gets the subsystem type for this page
   * @returns Subsystem type string
   */
  protected getSubsystem(): string {
    return 'objectstorageinfo';
  }
}