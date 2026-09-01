import { VeeamBaseRepositoryPage } from '../../base/VeeamBaseRepositoryPage';

/**
 * Page for displaying Veeam repository details
 */
export class VeeamRepositoryPage extends VeeamBaseRepositoryPage {
  /**
   * Gets the subsystem type for this page
   * @returns Subsystem type string
   */
  protected getSubsystem(): string {
    return 'repository';
  }

  /**
   * Gets the page title
   * @returns Page title
   */
  protected async getPageTitle(): Promise<string> {
    return 'Veeam Repository';
  }
}