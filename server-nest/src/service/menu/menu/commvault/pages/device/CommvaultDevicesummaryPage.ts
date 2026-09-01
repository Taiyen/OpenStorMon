import { CommvaultPage } from '../../base/CommvaultPage';
import { Tab, Box, TextBox } from '@xormon/common/pageResponse.dto';
import { Summary } from '@xormon/service/menu/menu/Summary';
import { Table } from '@xormon/service/menu/menu/Table';
import { URL } from '@xormon/service/menu/menu/URL';
import { UNIT } from '@xormon/common/constants/subsystemMetricsResponse.constants';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { STATUS } from '@xormon/common/constants/healthStatus.constants';
import { Status } from '@xormon/common/healthStatus.dto';
import { jobsCategories } from '../../config/menu.config.v2';
import { JobGanttTable, JobGanttGroup } from '@xormon/service/menu/menu/JobGanttTable';
import { BOX_TYPE, TEXT_STYLE_CLASS } from '@xormon/common/constants/pageResponse.constants';
import { User } from '@xormon/service/users/User';
import { Settings } from '@xormon/service/configuration/Settings';

/**
 * Device Summary Page - displays CommCell overview information
 * Uses withOverview() configuration from Backup.ts
 */
export class CommvaultDevicesummaryPage extends CommvaultPage {
  protected async getPageTitle(): Promise<string> {
    const deviceInfo = await this.repository.getDeviceInfo(this.getDeviceId());
    return `${deviceInfo?.commcell_name || 'CommCell'} - Summary`;
  }

  protected async renderContent(): Promise<Tab<Box>[]> {
    // Use Summary component to automatically render:
    // - Configuration sections from subsystems.ts
    // - Health status
    // - Graphs (Job Activities, Active Jobs, Throughput, Data Volume, Files, Efficiency, Storage)
    try {
      const tabs: Tab<Box>[] = [];

      // Lightweight response for date range refresh - only return Job Timeline
      if (this.customStartEnd) {
        const jobTimelineTab = await this.createJobTimelineTab();
        if (jobTimelineTab) {
          tabs.push(jobTimelineTab);
        }
        return tabs;
      }

      // Full page load - all tabs
      // Tab 1: Summary with job summary table
      const summary = await (new Summary(this.itemId, this.request)).gen();
      if (summary) {
        // Add job summary table
        const jobSummaryTable = await this.createJobSummaryTable();
        summary.content.push(jobSummaryTable);
        tabs.push(summary);
      }

      // Tab 2: Job Timeline (Gantt diagram)
      const jobTimelineTab = await this.createJobTimelineTab();
      if (jobTimelineTab) {
        tabs.push(jobTimelineTab);
      }

      return tabs.length > 0 ? tabs : [{
        title: 'Summary',
        content: []
      }];
    } catch (error) {
      //console.error(`[CommvaultDevicesummaryPage] Error generating content:`, error);
    }

    // Fallback if Summary fails
    return [{
      title: 'Summary',
      content: []
    }];
  }

  /**
   * Create Job Timeline tab with Gantt diagram
   */
  private async createJobTimelineTab(): Promise<Tab<Box> | null> {
    try {
      const jobTimelineTab: Tab<Box> = {
        title: 'Job Timeline',
        content: []
      };

      // Add section header
      jobTimelineTab.content.push({
        type: BOX_TYPE.TextBox,
        text: 'Job Activity Timeline',
        styleClass: TEXT_STYLE_CLASS.h2
      } as TextBox);

      // Add Gantt diagram
      const ganttDiagram = await this.createJobGanttDiagram();
      if (ganttDiagram) {
        jobTimelineTab.content.push(ganttDiagram);
      } else {
        jobTimelineTab.content.push({
          type: BOX_TYPE.TextBox,
          text: 'No job timeline data available'
        } as TextBox);
      }

      return jobTimelineTab;

    } catch (error) {
      //console.error(`[CommvaultDevicesummaryPage] Error creating job timeline tab:`, error);
      return null;
    }
  }

  /**
   * Get timezone for Gantt display
   * Priority: User timezone > GLOB_DEFAULT_TIMEZONE > Etc/UTC
   */
  private async getUserTimezone(): Promise<string> {
    try {
      // Try to get user-specific timezone
      if (this.request) {
        const user = await User.getUserByRequest(this.request);
        if (user?.timezone && user.timezone !== 'Etc/UTC') {
          return user.timezone;
        }
      }

      // Fallback to global default timezone
      const settings = await Settings.get({ keys: ['GLOB_DEFAULT_TIMEZONE'] });
      const defaultTimezone = settings['GLOB_DEFAULT_TIMEZONE'];

      if (defaultTimezone) {
        return defaultTimezone;
      }

      return 'Etc/UTC';
    } catch (error) {
      return 'Etc/UTC';
    }
  }

  /**
   * Create job Gantt diagram for timeline visualization
   */
  private async createJobGanttDiagram(): Promise<any> {
    try {
      // Get all jobs for this device
      const jobs = await this.getJobsForTimeline();
      const jobIds = jobs.map(job => job.item_id);

      if (jobIds.length === 0) {
        //console.warn(`[CommvaultDevicesummaryPage] No jobs found for Gantt diagram`);
        return null;
      }

      // Get user timezone (user setting > GLOB_DEFAULT_TIMEZONE > Etc/UTC)
      // If customStartEnd has timezone (from frontend refresh request), use it; otherwise get from user settings
      const userTimezone = this.customStartEnd?.timezone || await this.getUserTimezone();

      // Define time range - use customStartEnd if provided (from date picker), otherwise last 2 days
      const startEnd = this.customStartEnd || JobGanttTable.generateLastHoursRange();

      // Define metrics to load
      const groups: JobGanttGroup[] = [
        {
          metric: 'job_status',
          label: 'Job Status'
        }
      ];

      // Generate API URL for refresh/date change
      const apiUrl = URL.generate(HwTypeKey.COMMVAULT, 'device-summary', this.itemId);

      // Create Gantt table with 5-minute intervals
      const ganttTable = new JobGanttTable(groups, startEnd, 'Job', 5);
      ganttTable.setStretch();
      ganttTable.addItemIds(jobIds);
      ganttTable.setTimezone(userTimezone);
      ganttTable.setApiUrl(apiUrl);

      return await ganttTable.genStateTimelineBox();

    } catch (error) {
      //console.error(`[CommvaultDevicesummaryPage] Error creating job Gantt diagram:`, error);
      return null;
    }
  }

  /**
   * Get jobs for timeline display
   */
  private async getJobsForTimeline(): Promise<any[]> {
    try {
      const deviceId = this.getDeviceId();
      const jobsFolderId = `${deviceId}_jobs`;

      // Load all jobs across all types
      const allJobTypes = Object.values(jobsCategories).map(cat => cat.subsystem);
      const allJobs: any[] = [];

      for (const jobType of allJobTypes) {
        const jobsOfType = await this.repository.findBySubsystem(jobType, jobsFolderId);
        allJobs.push(...jobsOfType);
      }

      //console.log(`[CommvaultDevicesummaryPage] Found ${allJobs.length} total jobs for timeline`);

      return allJobs;

    } catch (error) {
      //console.error(`[CommvaultDevicesummaryPage] Error getting jobs for timeline:`, error);
      return [];
    }
  }

  /**
   * Creates a table showing job summary for all jobs
   * Similar to Veeam but with Commvault-specific attributes
   */
  private async createJobSummaryTable(): Promise<Box> {
    const table = new Table();

    // Add table headers
    table.addHeader({ value: 'Job Name' });
    table.addHeader({ value: 'Type' });
    table.addHeader({ value: 'Status' });
    table.addHeader({ value: 'Client' });
    table.addHeader({ value: 'Level' });
    table.addHeader({ value: 'Last Run', number: true, unit: UNIT.timestamp });
    table.addHeader({ value: 'Duration' });
    table.addHeader({ value: 'Data Size' });
    table.addHeader({ value: 'Savings', number: true, unit: UNIT.percent });

    const deviceId = this.getDeviceId();
    const jobsFolderId = `${deviceId}_jobs`;

    try {
      // Load all jobs across all types
      const allJobTypes = Object.values(jobsCategories).map(cat => cat.subsystem);
      const allJobs: any[] = [];

      for (const jobType of allJobTypes) {
        const jobsOfType = await this.repository.findBySubsystem(jobType, jobsFolderId);
        allJobs.push(...jobsOfType);
      }

      //console.log(`[CommvaultDevicesummaryPage] Found ${allJobs.length} total jobs for summary table`);

      if (allJobs.length > 0) {
        // Load configuration data for all jobs (batch operation)
        const itemIds = allJobs.map(j => j.item_id);
        const propertiesMap = await this.repository.getPropertiesForItems(itemIds);

        for (const job of allJobs) {
          try {
            const jobConfig = propertiesMap[job.item_id];

            if (jobConfig && Object.keys(jobConfig).length > 0) {
              // Parse numeric fields
              const job_elapsed_time = jobConfig.job_elapsed_time ? parseFloat(jobConfig.job_elapsed_time) : null;
              const size_of_application = jobConfig.size_of_application ? parseFloat(jobConfig.size_of_application) : null;
              const percent_savings = jobConfig.percent_savings ? parseFloat(jobConfig.percent_savings) : null;
              const job_end_time = jobConfig.job_end_time ? parseFloat(jobConfig.job_end_time) : null;
              const job_start_time = jobConfig.job_start_time ? parseFloat(jobConfig.job_start_time) : null;
              // Format duration (job_elapsed_time is in seconds)
              const duration = job_elapsed_time
                ? this.formatDuration(job_elapsed_time)
                : 'N/A';

              // Determine job type label
              const typeLabel = this.getJobTypeLabel(job.subsystem);

              table.addRow([
                {
                  order: 0,
                  value: job.label || `Job-${jobConfig.job_id || 'Unknown'}`,
                  url: URL.generate(HwTypeKey.COMMVAULT, job.subsystem, job.item_id)
                },
                { order: 1, value: typeLabel },
                {
                  order: 2,
                  value: jobConfig.localized_status || jobConfig.status || 'Unknown',
                  bgStatus: this.getStatusColor(jobConfig.status || '')
                },
                { order: 3, value: jobConfig.client_name || 'N/A' },
                { order: 4, value: jobConfig.backup_level_name || 'N/A' },
                {
                  order: 5,
                  value: job_end_time || job_start_time || null
                },
                { order: 6, value: duration },
                {
                  order: 7,
                  value: size_of_application
                    ? this.formatBytes(size_of_application)
                    : 'N/A'
                },
                {
                  order: 8,
                  value: percent_savings
                }
              ]);
            } else {
              // Job without config data - add basic info
              table.addRow([
                { order: 0, value: job.label, url: URL.generate(HwTypeKey.COMMVAULT, job.subsystem, job.item_id) },
                { order: 1, value: this.getJobTypeLabel(job.subsystem) },
                { order: 2, value: 'No data', bgStatus: STATUS.UNKNOWN },
                { order: 3, value: 'N/A' },
                { order: 4, value: 'N/A' },
                { order: 5, value: null },
                { order: 6, value: 'N/A' },
                { order: 7, value: 'N/A' },
                { order: 8, value: null }
              ]);
            }
          } catch (error) {
            //console.error(`[CommvaultDevicesummaryPage] Error loading job config for ${job.item_id}:`, error);
          }
        }
      }
    } catch (error) {
      //  console.error(`[CommvaultDevicesummaryPage] Error creating job summary table:`, error);
    }

    // Add fallback row if no jobs
    if (table.isEmpty()) {
      table.addRow([
        { order: 0, value: 'No jobs found' },
        { order: 1, value: '-' },
        { order: 2, value: '-' },
        { order: 3, value: '-' },
        { order: 4, value: '-' },
        { order: 5, value: null },
        { order: 6, value: '-' },
        { order: 7, value: '-' },
        { order: 8, value: null }
      ]);
    }

    table.setLabel('Backup Jobs Summary');
    table.setStretch();
    table.sortByIndex(5, false, false); // Sort by Last Run descending

    return table.generateBox();
  }

  /**
   * Get job type label from subsystem
   */
  private getJobTypeLabel(subsystem: string): string {
    const category = Object.values(jobsCategories).find(cat => cat.subsystem === subsystem);
    return category?.label || subsystem;
  }

  /**
   * Maps job status to Status enum value
   */
  private getStatusColor(status: string): Status | undefined {
    if (!status) return undefined;

    const statusLower = status.toLowerCase();
    if (statusLower.includes('completed') && !statusLower.includes('error')) return STATUS.OK;
    if (statusLower.includes('fail')) return STATUS.CRITICAL;
    if (statusLower.includes('error')) return STATUS.CRITICAL;
    if (statusLower.includes('warning')) return STATUS.WARNING;
    if (statusLower.includes('running')) return STATUS.UNKNOWN;
    if (statusLower.includes('pending') || statusLower.includes('waiting')) return STATUS.WARNING;

    return STATUS.UNDEFINED;
  }

  /**
   * Format duration in seconds to HH:MM:SS
   */
  private formatDuration(seconds: number): string {
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const secs = Math.floor(seconds % 60);

    return `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  }

  /**
   * Format bytes to human readable format
   */
  private formatBytes(bytes: number): string {
    if (bytes === 0) return '0 B';

    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));

    return `${(bytes / Math.pow(k, i)).toFixed(2)} ${sizes[i]}`;
  }
}

