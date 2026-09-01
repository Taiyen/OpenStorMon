import { Request } from 'express';
import { ObjectItem } from '@xormon/entity/objectItem.entity';
import { VeeamOverviewBase } from '../../base/VeeamOverviewBase';
import { VeeamJobRepository } from '../../repositories/VeeamJobRepository';
import { Box, MultiGraphBox, Tab, TextBox } from '@xormon/common/pageResponse.dto';
import { BOX_TYPE, GRAPH_INTERVAL, METRIC_AGGREGATE, TEXT_STYLE_CLASS } from '@xormon/common/constants/pageResponse.constants';
import { GraphBuilder } from '@xormon/service/menu/menu/GraphBuilder';
import { ClassKey } from '@xormon/common/constants/class.constants';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { URL } from '@xormon/service/menu/menu/URL';
import { Color } from '@const/color.constants';
import { Table } from '@xormon/service/menu/menu/Table';
import { Summary } from '@xormon/service/menu/menu/Summary';
import { DataType } from '../../constants/enums';
import { Status } from '@xormon/common/healthStatus.dto';
import { STATUS } from '@xormon/common/constants/healthStatus.constants';
import { VeeamDataResponse, JobData } from '../../repositories/VeeamProtectedDataRepository';
import { UNIT } from '@xormon/common/constants/subsystemMetricsResponse.constants';
import { FormatHelper } from '../../helpers/FormatHelper';

/**
 * Page for displaying overview of specific backup server
 * Shows server metrics, job activities, capacity and transferred data
 */
export class VeeamBackupserveroverviewPage extends VeeamOverviewBase {
  protected subsystem: string = 'device';
  private jobRepository: VeeamJobRepository;

  constructor(itemId?: string, request?: Request, groupId?: string) {
    super(itemId, request, groupId);
    this.jobRepository = new VeeamJobRepository(this.objectItemsRepository);
  }

  /**
   * Gets the page title
   * @returns Page title
   */
  protected async getPageTitle(): Promise<string> {
    // Get the server name if possible
    if (this.itemId) {
      const server = await this.backupRepository.findById(this.itemId);
      return server ? `${server.label} Summary` : 'Server Summary';
    }
    return 'Server Summary';
  }

  /**
   * Gets items for graphs based on server, jobs, and repositories
   * @returns Object with IDs for different types of graphs
   */
  protected async getGraphItems(): Promise<{ backup: string[], scaleout: string[], objectstorage: string[], tenant: string[], jobs: string[] }> {
    // Get jobs for this server
    const jobs = await this.jobRepository.findByParentId(this.itemId);
    const jobIds = jobs.map(job => job.item_id);

    // Get repositories for this server
    const standardRepos = await this.backupRepository.findBySubsystem('backuprepositoryinfo', this.itemId);
    const scaleoutRepos = await this.backupRepository.findBySubsystem('scaleoutrepositoryinfo', this.itemId);
    const objectStorageRepos = await this.backupRepository.findBySubsystem('objectstorageinfo', this.itemId);
    const allCloudRepos = [...scaleoutRepos, ...objectStorageRepos];

    return {
      backup: standardRepos.map(repo => repo.item_id),
      scaleout: scaleoutRepos.map(repo => repo.item_id),
      objectstorage: objectStorageRepos.map(repo => repo.item_id),
      tenant: allCloudRepos.map(repo => repo.item_id),
      jobs: jobIds
    };
  }

  /**
   * Gets server for info box - just the current server
   * @returns Array with the current server object
   */
  protected async getServers(): Promise<ObjectItem[]> {
    if (!this.itemId) return [];

    const server = await this.backupRepository.findById(this.itemId);
    return server ? [server] : [];
  }

  /**
   * Override the abstract renderContent method to show custom layout for backup server
   * @returns Promise with tabs array containing content boxes
   */
  protected async renderContent(): Promise<Tab<Box>[]> {
    // Get items for graphs - needed for job table regardless of which path we take
    const graphItems = await this.getGraphItems();

    // Try to use Summary component first for side panel information
    try {
      //console.log(`[VeeamBackupserveroverview] Trying to use Summary component for itemId: ${this.itemId}`);
      const summary = await (new Summary(this.itemId, this.request)).gen();
      //console.log(`[VeeamBackupserveroverview] Summary result:`, summary ? "Summary exists" : "Summary is null");

      if (summary) {
        // Create job summary table
        const jobSummaryTable = await this.createJobSummaryTable(graphItems.jobs);

        // Add job summary table to the summary tab's content
        summary.content.push(jobSummaryTable);

        return [summary];
      }
    } catch (error) {
      console.error(`[VeeamBackupserveroverview] Error in Summary.gen():`, error);
    }

    return [];
  }

  /**
   * Creates a table showing job summary
   * @param jobIds Array of job IDs to include in the table
   * @returns Table box with job summary
   */
  private async createJobSummaryTable(jobIds: string[]): Promise<Box> {
    const table = new Table();

    // Add table headers
    table.addHeader({ value: 'Job Name' });
    table.addHeader({ value: 'Type' });
    table.addHeader({ value: 'Last Status' });
    table.addHeader({ value: 'Last Run', number: true, unit: UNIT.timestamp });
    table.addHeader({ value: 'Last Duration' });
    table.addHeader({ value: 'Avg Duration' });
    table.addHeader({ value: 'Size' });

    // Get job data from server instead of individual jobs
    if (this.itemId) {
      try {
        // Get data from server item ID - this should return all jobs in a single call
        const data = await this.protectedDataRepository.getDataFromRepository<VeeamDataResponse<JobData>>(DataType.Jobs, this.itemId);

        if (data?.items && data.items.length > 0) {
          // Filter jobs to show only those that match our list of job IDs (if we have any)
          const jobsToShow = jobIds.length > 0
            ? data.items.filter(job => jobIds.includes(job.item_id))
            : data.items;

          for (const job of jobsToShow) {
            table.addRow([
              { order: 0, value: job.name || job.label, url: job.name ? URL.generate(HwTypeKey.VEEAM, job.subsystem.toLowerCase(), job.item_id) : undefined },
              { order: 1, value: job.platform || 'N/A' },
              { order: 2, value: job.status || 'N/A', bgStatus: this.getStatusColor(job.status || '') },
              { order: 3, value: job.lastRun ? new Date(job.lastRun).getTime() / 1000 : null },
              { order: 4, value: job.lastRunDurationSec ? FormatHelper.formatSecondsToHHMMSS(job.lastRunDurationSec) : 'N/A' },
              { order: 5, value: job.avgDurationSec ? FormatHelper.formatSecondsToHHMMSS(job.avgDurationSec) : 'N/A' },
              { order: 6, value: job.lastTransferredDataBytes ? FormatHelper.formatBytes(job.lastTransferredDataBytes) : 'N/A' }
            ]);
          }

        } else {
          await this.addIndividualJobsToTable(jobIds, table);
        }
      } catch (error) {
        console.error(`[VeeamBackupserveroverview] Error getting server jobs data:`, error);
        // Fallback to old method if there's an error
        await this.addIndividualJobsToTable(jobIds, table);
      }
    } else {
      // No server ID, try individual jobs
      await this.addIndividualJobsToTable(jobIds, table);
    }

    // Add a fallback row if no jobs were found
    if (table.isEmpty()) {
      table.addRow([
        { order: 0, value: 'No jobs found' },
        { order: 1, value: '-' },
        { order: 2, value: '-' },
        { order: 3, value: null },
        { order: 4, value: '-' },
        { order: 5, value: '-' },
        { order: 6, value: '-' }
      ]);
    }

    table.setLabel('Backup Jobs Summary');
    table.setStretch();
    table.sortByIndex(3, false, false);

    return table.generateBox();
  }

  /**
   * Add individual jobs to the table (fallback method)
   * @param jobIds Array of job IDs
   * @param table Table to add rows to
   */
  private async addIndividualJobsToTable(jobIds: string[], table: Table): Promise<void> {
    let jobsWithData = 0;
    let jobsWithoutData = 0;

    if (jobIds.length > 0) {
      for (const jobId of jobIds) {
        try {
          const job = await this.objectItemsRepository.findOneBy({ item_id: jobId });
          if (!job) {
            continue;
          }

          const jobData = await this.protectedDataRepository.getDataFromRepository<any>(DataType.Jobs, jobId);

          if (jobData) {
            jobsWithData++;
            table.addRow([
              { order: 0, value: job.label, url: URL.generate(HwTypeKey.VEEAM, job.subsystem.toLowerCase(), job.item_id) },
              { order: 1, value: jobData.type || 'N/A' },
              { order: 2, value: jobData.status || 'N/A', bgStatus: this.getStatusColor(jobData.status || '') },
              { order: 3, value: jobData.lastRun ? new Date(jobData.lastRun).getTime() / 1000 : null },
              { order: 4, value: jobData.duration ? FormatHelper.formatDurationValue(jobData.duration) : (jobData.lastRunDurationSec ? FormatHelper.formatSecondsToHHMMSS(jobData.lastRunDurationSec) : 'N/A') },
              { order: 5, value: jobData.avgDurationSec ? FormatHelper.formatSecondsToHHMMSS(jobData.avgDurationSec) : 'N/A' },
              { order: 6, value: jobData.size ? jobData.size : (jobData.lastTransferredDataBytes ? FormatHelper.formatBytes(jobData.lastTransferredDataBytes) : 'N/A') }
            ]);
          } else {
            jobsWithoutData++;
            // Add a row with basic info and "No data" for missing values
            table.addRow([
              { order: 0, value: job.label, url: URL.generate(HwTypeKey.VEEAM, job.subsystem.toLowerCase(), job.item_id) },
              { order: 1, value: 'N/A' },
              { order: 2, value: 'No data', bgStatus: STATUS.UNKNOWN },
              { order: 3, value: null },
              { order: 4, value: 'N/A' },
              { order: 5, value: 'N/A' },
              { order: 6, value: 'N/A' }
            ]);
          }
        } catch (error) {
          console.error(`[VeeamBackupserveroverview] Error getting job data for ${jobId}:`, error);
        }
      }
    }
  }

  /**
   * Maps job status to Status enum value
   * @param status Job status string
   * @returns Status enum value or undefined
   */
  private getStatusColor(status: string): Status | undefined {
    if (!status) return undefined;

    const statusLower = status.toLowerCase();
    if (statusLower.includes('success')) return STATUS.OK;
    if (statusLower.includes('fail') || statusLower.includes('error')) return STATUS.CRITICAL;
    if (statusLower.includes('warn')) return STATUS.WARNING;
    if (statusLower.includes('running')) return STATUS.UNKNOWN;

    return STATUS.UNDEFINED;
  }
}