import { VeeamBaseRepositoryPage } from '../../base/VeeamBaseRepositoryPage';

/**
 * Page for displaying scaleout repository info
 */
export class VeeamScaleoutrepositoryinfoPage extends VeeamBaseRepositoryPage {
  /**
   * Gets the subsystem type for this page
   * @returns Subsystem type string
   */
  protected getSubsystem(): string {
    return 'scaleoutrepositoryinfo';
  }
}