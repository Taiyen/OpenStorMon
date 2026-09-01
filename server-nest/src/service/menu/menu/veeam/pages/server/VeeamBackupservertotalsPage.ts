import { VeeamTotalsBase } from '../../base/VeeamTotalsBase';
import { Request } from 'express';
import { VeeamJobRepository } from '../../repositories/VeeamJobRepository';

/**
 * Page for displaying totals for all repositories and jobs of a Veeam backup server
 */
export class VeeamBackupservertotalsPage extends VeeamTotalsBase {
  protected subsystem: string = 'device';
  private jobRepository: VeeamJobRepository;

  constructor(itemId?: string, request?: Request, groupId?: string) {
    super(itemId, request, groupId);
    this.jobRepository = new VeeamJobRepository(this.objectItemsRepository);
  }

  /**
   * Gets the page title
   */
  protected async getPageTitle(): Promise<string> {
    const server = await this.backupRepository.findById(this.itemId);
    return `Veeam Backup Server Totals - ${server?.label || this.itemId}`;
  }

  /**
   * Gets all repositories and jobs from this backup server
   */
  protected async getGraphItems(): Promise<{ deviceIds?: string[], repositories?: string[], jobs?: string[] }> {
    if (!this.itemId) return { repositories: [], jobs: [] };

    // Get all types of repositories for this server
    const standardRepos = await this.backupRepository.findBySubsystem('backuprepositoryinfo', this.itemId);
    const scaleoutRepos = await this.backupRepository.findBySubsystem('scaleoutrepositoryinfo', this.itemId);
    const objectStorageRepos = await this.backupRepository.findBySubsystem('objectstorageinfo', this.itemId);

    // console.log(`Found repositories for server ${this.itemId}:
    //   - ${standardRepos.length} standard repositories
    //   - ${scaleoutRepos.length} scale-out repositories
    //   - ${objectStorageRepos.length} object storage repositories`);

    // Combine all repository IDs
    const repositoryIds = [
      ...standardRepos.map(repo => repo.item_id),
      ...scaleoutRepos.map(repo => repo.item_id),
      ...objectStorageRepos.map(repo => repo.item_id)
    ];

    // Get jobs for this server and child job activity items
    //const jobs = await this.jobRepository.findByParentId(this.itemId);
    const childJobActivityItems = await this.jobRepository.findBySubsystem("jobactivity", this.itemId);
    //console.log(`Found ${childJobActivityItems.length} jobs for backup server ${this.itemId}`);
    const jobIds = childJobActivityItems.map(job => job.item_id);

    return {
      repositories: repositoryIds,
      jobs: jobIds
    };
  }
}
