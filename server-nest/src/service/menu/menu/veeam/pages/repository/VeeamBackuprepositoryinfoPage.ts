import { VeeamBaseRepositoryPage } from '../../base/VeeamBaseRepositoryPage';

/**
 * Page for displaying Veeam Backup repository info
 */
export class VeeamBackuprepositoryinfoPage extends VeeamBaseRepositoryPage {
  /**
   * Gets the subsystem type for this page
   * @returns Subsystem type string
   */
  protected getSubsystem(): string {
    return 'backuprepositoryinfo';
  }
}