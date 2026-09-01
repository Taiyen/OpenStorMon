import { Request } from 'express';
import { VeeamBRPage } from '../../base/VeeamBRPage';
import { Box, Tab, TextBox } from '@xormon/common/pageResponse.dto';
import { Summary } from '@xormon/service/menu/menu/Summary';
import { Table } from '@xormon/service/menu/menu/Table';
import { UNIT } from '@xormon/common/constants/subsystemMetricsResponse.constants';
import { URL } from '@xormon/service/menu/menu/URL';
import { UNIT_PREFIX, CHART_TYPE } from "@xormon/common/constants/pageResponse.constants";
import { FormatHelper } from '../../../veeam/helpers/FormatHelper';
import { StatusHelper } from '../../helpers/StatusHelper';
import { Status } from '@xormon/common/healthStatus.dto';

/**
 * Device Summary page for VeeamBR - shows overview of Veeam B&R server
 * Similar to VeeamONE's VeeamBackupserveroverviewPage but adapted for single server
 */
export class VeeamBRDeviceSummaryPage extends VeeamBRPage {

  /**
   * Gets the page title
   * @returns Page title with server name
   */
  protected async getPageTitle(): Promise<string> {
    const deviceId = this.getDeviceId();
    const deviceInfo = await this.repository.getDeviceInfo(deviceId);
    return deviceInfo?.label || 'Veeam B&R Server Summary';
  }

  /**
   * Renders the content using Summary component (like VeeamONE)
   * @returns Promise with tabs array containing content boxes
   */
  protected async renderContent(): Promise<Tab<Box>[]> {
    const deviceId = this.getDeviceId();

    // Try to use Summary component first (like VeeamONE does)
    try {
      const summary = await (new Summary(deviceId, this.request)).gen();

      if (summary) {
        // Add job summary table to the summary content (like VeeamONE)
        const jobSummaryTable = await this.createJobSummaryTable(deviceId);
        if (jobSummaryTable) {
          summary.content.push(jobSummaryTable);
        }

        return [summary];
      }
    } catch (error) {
      console.error(`[VeeamBRDeviceSummary] Error in Summary.gen():`, error);
    }

    // Fallback to simple display if Summary component fails
    return await this.createFallbackContent(deviceId);
  }

  /**
   * Creates a table showing job summary (similar to VeeamONE)
   * @param deviceId Device ID
   * @returns Table box with job summary or null if no data
   */
  private async createJobSummaryTable(deviceId: string): Promise<Box | null> {
    try {
      // Get jobs data from repository
      const jobsData = await this.repository.getJobs(deviceId);
      const repositoryUrlMap = await this.buildRepositoryUrlMap(deviceId);

      if (!jobsData || jobsData.length === 0) {
        return null;
      }

      const table = new Table();

      // Add table headers (same as VeeamONE)
      table.addHeader({ value: 'Job Name' });
      table.addHeader({ value: 'Type' });
      table.addHeader({ value: 'Last Status' });
      table.addHeader({ value: 'Last Run', number: true, unit: UNIT.timestamp });
      table.addHeader({ value: 'Duration' });
      table.addHeader({ value: 'Throughput' });
      table.addHeader({ value: 'Bottleneck' });
      table.addHeader({ value: 'Processed Data', number: true, unit: UNIT.bytes, prefix: UNIT_PREFIX.tera, decimal: 2, multiplier: 1024 });
      table.addHeader({ value: 'Read Data', number: true, unit: UNIT.bytes, prefix: UNIT_PREFIX.tera, decimal: 2, multiplier: 1024 });
      table.addHeader({ value: 'Transferred Data', number: true, unit: UNIT.bytes, prefix: UNIT_PREFIX.tera, decimal: 2, multiplier: 1024 });
      table.addHeader({ value: 'Repository' });

      // Add rows from jobs data
      for (const job of jobsData) {
        const lastRunTimestamp = job.last_run ? FormatHelper.dateToTimestamp(job.last_run) : null;
        const jobStatus = job.status || job.last_status || job.last_result || '';

        table.addRow([
          {
            order: 0,
            value: job.name || job.label || 'N/A',
            url: job.item_id ? URL.generate(this.hwType, job.subsystem?.toLowerCase() || 'job', job.item_id) : undefined
          },
          { order: 1, value: job.platform || job.type || job.job_type || 'N/A' },
          {
            order: 2,
            value: jobStatus || 'N/A',
            bgStatus: this.getStatusColor(jobStatus)
          },
          {
            order: 3,
            value: lastRunTimestamp
          },
          {
            order: 4,
            value: job.last_session_duration || (
              job.last_run_duration_sec
                ? FormatHelper.formatSecondsToHHMMSS(Number(job.last_run_duration_sec))
                : 'N/A'
            )
          },
          {
            order: 5,
            value: job.last_session_processing_rate || 'N/A'
          },
          {
            order: 6,
            value: job.last_session_bottleneck || 'N/A'
          },
          {
            order: 7,
            value: job.last_session_processed_bytes ?? null
          },
          {
            order: 8,
            value: job.last_session_read_bytes ?? null
          },
          {
            order: 9,
            value: job.last_session_transferred_bytes ?? null
          },
          {
            order: 10,
            value: job.repository_name || 'N/A',
            url: job.repository_id && repositoryUrlMap[job.repository_id]
              ? [repositoryUrlMap[job.repository_id]]
              : undefined
          }
        ]);
      }

      // Add fallback row if no jobs were added
      if (table.isEmpty()) {
        table.addRow([
          { order: 0, value: 'No jobs found' },
          { order: 1, value: '-' },
          { order: 2, value: '-' },
          { order: 3, value: null },
          { order: 4, value: '-' },
          { order: 5, value: '-' },
          { order: 6, value: '-' },
          { order: 7, value: null },
          { order: 8, value: null },
          { order: 9, value: null },
          { order: 10, value: '-' }
        ]);
      }

      table.setLabel('Backup Jobs Summary');
      table.setStretch();
      table.sortByIndex(3, false, false); // Sort by last run time

      return table.generateBox();

    } catch (error) {
      console.error(`[VeeamBRDeviceSummary] Error creating job summary table:`, error);
      return null;
    }
  }


  /**
   * Creates fallback content if Summary component is not available
   * @param deviceId Device ID
   * @returns Tabs with basic information
   */
  private async createFallbackContent(deviceId: string): Promise<Tab<Box>[]> {
    const deviceInfo = await this.repository.getDeviceInfo(deviceId);

    if (!deviceInfo) {
      const textBox = new TextBox();
      textBox.text = 'Device not found';
      return [{
        title: 'Summary',
        content: [textBox]
      }];
    }

    const tabs: Tab<Box>[] = [];

    // Overview tab with basic info
    const overviewHeaders = [
      { label: 'Property', key: 'property' },
      { label: 'Value', key: 'value' }
    ];

    // Server metadata (version, database, build) comes from the Admin-only
    // /api/v1/serverInfo endpoint, which is not collected. Only the configured
    // device name is shown here.
    const overviewData = [
      { property: 'Server Name', value: deviceInfo.label || 'N/A' }
    ];

    tabs.push({
      title: 'Overview',
      content: [this.createTable(overviewHeaders, overviewData)]
    });

    // Try to add job summary even in fallback mode
    const jobSummaryTable = await this.createJobSummaryTable(deviceId);
    if (jobSummaryTable) {
      tabs[0].content.push(jobSummaryTable);
    }

    return tabs;
  }

  /**
   * Maps job status to Status type using StatusHelper
   * @param status Job status string
   * @returns Status value or undefined
   */
  private getStatusColor(status: string): Status | undefined {
    if (!status) return undefined;

    // Use StatusHelper to get normalized status string
    const normalizedStatus = StatusHelper.getStatus(status);

    // Map to Status type (cast as any since Status type accepts these string values)
    return normalizedStatus as any;
  }

  /**
   * Build repository_id -> repository item URL map.
   */
  private async buildRepositoryUrlMap(deviceId: string): Promise<Record<string, string>> {
    const map: Record<string, string> = {};
    const repoSubsystems = ['repository', 'objectstorage', 'scaleoutrepository'];

    for (const subsystem of repoSubsystems) {
      const items = await this.repository.findBySubsystem(subsystem, deviceId);
      if (!items.length) continue;

      const itemIds = items.map(item => item.item_id);
      const propertiesMap = await this.repository.getPropertiesForItems(itemIds);

      for (const item of items) {
        const repositoryId = propertiesMap[item.item_id]?.repository_id;
        if (!repositoryId) continue;
        map[repositoryId] = URL.generate(this.hwType, subsystem, item.item_id);
      }
    }

    return map;
  }
}
