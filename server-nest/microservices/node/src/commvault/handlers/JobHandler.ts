/**
  * Job Handler
 * Handles Jobs from POST /Jobs endpoint
 */

import { BaseEntityHandler } from '../base/BaseEntityHandler';
import { ArchitectureMetadata } from '../base/ArchitectureInterfaces';
import { PathBuilder } from '../builders/PathBuilder';
import { JobEntity, getJobTypeFromApplicationId, getJobTypeLabel } from './entities/JobEntity';
import { isActiveJob, getTimelineStateNumber, getHealthStatus } from './JobStatusEnum';

/**
 * Job Handler
 * Processes jobs and places them in appropriate locations in the menu
 */
export class JobHandler extends BaseEntityHandler<JobEntity> {
  readonly entityType = 'job';

  /**
   * Extract job entities from API response (POST /Jobs)
   */
  extractEntities(apiData: any): JobEntity[] {
    const jobs: JobEntity[] = [];
    let runningJobsCount = 0;
    let runningJobsWithMediaAgent = 0;

    // Check if jobs data exists
    const jobsData = apiData?.jobs?.jobs || [];

    for (const jobWrapper of jobsData) {
      const jobSummary = jobWrapper.jobSummary;
      if (!jobSummary || !jobSummary.jobId) {
        continue;
      }

      const status = jobSummary.status || 'Unknown';
      const isRunning = status.toLowerCase() === 'running';

      if (isRunning) {
        runningJobsCount++;
      }

      // Try to extract mediaAgentId from various possible locations
      let mediaAgentId: number | undefined;
      if (jobSummary.mediaAgentId) {
        mediaAgentId = jobSummary.mediaAgentId;
      } else if (jobSummary.mediaAgent?.mediaAgentId) {
        mediaAgentId = jobSummary.mediaAgent.mediaAgentId;
      } else if (jobSummary.storageInfo?.mediaAgentId) {
        mediaAgentId = jobSummary.storageInfo.mediaAgentId;
      } else if (jobSummary.destMediaAgentId) {
        mediaAgentId = jobSummary.destMediaAgentId;
      }

      if (isRunning && mediaAgentId) {
        runningJobsWithMediaAgent++;
      }

      const entity: JobEntity = {
        id: jobSummary.jobId,
        guid: jobSummary.jobGuid, // If available

        // Basic info
        jobType: jobSummary.jobType || 'Unknown',
        status: status,

        // Application info
        applicationId: jobSummary.subclient?.applicationId || 0,
        appName: jobSummary.subclient?.appName || 'Unknown',
        appTypeName: jobSummary.appTypeName,

        // Relationships
        clientId: jobSummary.subclient?.clientId,
        clientName: jobSummary.subclient?.clientName,
        instanceId: jobSummary.subclient?.instanceId,
        instanceName: jobSummary.subclient?.instanceName,
        mediaAgentId: mediaAgentId,

        // Progress
        percentComplete: jobSummary.percentComplete || 0,
        jobStartTime: jobSummary.jobStartTime || 0,
        jobEndTime: jobSummary.jobEndTime,
        jobElapsedTime: jobSummary.jobElapsedTime || 0,

        // Size
        sizeOfApplication: jobSummary.sizeOfApplication,
        sizeOfMediaOnDisk: jobSummary.sizeOfMediaOnDisk,

        // Display
        subclientName: jobSummary.subclientName,
        backupLevelName: jobSummary.backupLevelName,

        // Keep original data for metadata
        originalData: jobSummary
      };

      jobs.push(entity);
    }

    // Log statistics about running jobs
    // console.log(`[JobHandler] Extracted ${jobs.length} total jobs`);
    // console.log(`[JobHandler] Running jobs: ${runningJobsCount}, with mediaAgentId: ${runningJobsWithMediaAgent}`);

    return jobs;
  }

  /**
   * Build parents array - where should this job appear in menu?
   * According to commvault-reference.md structure
   */
  buildParents(job: JobEntity, pathBuilder: PathBuilder): string[] {
    const parents: string[] = [];
    const hostcfgId = pathBuilder.getHostcfgId();

    // PRIMARY LOCATION: Jobs folder only
    // Job type categories are virtual (detected by menu based on job subsystem)
    // Job has subsystem='sqlbackup', 'vmbackup', etc. which is used for filtering
    parents.push(...pathBuilder.buildPath(['jobs']));

    // Note: Jobs are NOT children of clients or instances in architecture
    // Relationship is stored in configuration (job.clientId, job.instanceId)
    // and used for filtering/display in menu pages (e.g., client page shows related jobs via query)

    return this.deduplicate(parents);
  }

  /**
   * Build display label for job
   * Format: "VM Backup - ClientName" (without Job-ID prefix)
   */
  buildLabel(job: JobEntity): string {
    return this.formatJobLabel(job.applicationId, job.clientName);
  }

  /**
   * Format job label from application ID and client name
   * Shared helper for consistent labeling across architecture and timeline
   */
  private formatJobLabel(applicationId: number, clientName?: string): string {
    const jobTypeLabel = getJobTypeLabel(applicationId);
    const clientInfo = clientName ? ` - ${clientName}` : '';
    return `${jobTypeLabel}${clientInfo}`;
  }

  /**
   * Build metadata for job
   * Simplified according to commvault-reference.md
   */
  buildMetadata(job: JobEntity): ArchitectureMetadata {
    const jobType = getJobTypeFromApplicationId(job.applicationId);

    return {
      role: 'primary',
      object_type: jobType,
      application_id: job.applicationId,
      status: job.status,
      tabs: ['progress', 'performance', 'details'],
      relationships: {
        clientId: job.clientId?.toString(),
        instanceId: job.instanceId?.toString(),
        mediaAgentId: job.mediaAgentId?.toString()
      }
    };
  }

  /**
   * Check if data contains jobs
   */
  canHandle(apiData: any): boolean {
    return !!(apiData?.jobs?.jobs && Array.isArray(apiData.jobs.jobs));
  }

  /**
   * Get subsystem for job based on applicationId
   * Returns job type (sqlbackup, vmbackup, etc.) instead of generic 'job'
   */
  getSubsystem(job: JobEntity): string {
    return getJobTypeFromApplicationId(job.applicationId);
  }

  /**
   * Generate performance metrics for jobs
   * Returns structure: { jobType: { item_id: { timestamp: { metrics } } } }
   * Jobs are split by type for separate database tables
   * Note: Job aggregation is now handled by CommCellHandlerNew in 'device' subsystem
   */
  generatePerformance(
    apiData: any,
    hostcfgId: string,
    timestamp: number
  ): Record<string, any> {
    const result: Record<string, any> = {};

    const jobs = apiData?.jobs?.jobs || [];
    for (const jobWrapper of jobs) {
      const jobSummary = jobWrapper.jobSummary;
      if (!jobSummary || !jobSummary.jobId) continue;

      const itemId = jobSummary.jobGuid || `${hostcfgId}_job_${jobSummary.jobId}`;
      const status = jobSummary.status || 'Unknown';
      const statusLower = status.toLowerCase();

      // Check if job is active using centralized enum logic
      const isJobActive = isActiveJob(status);

      // job_elapsed_time: Always provided by API (even for completed/failed jobs)
      // Shows how long the job ran (or is running)
      const elapsedTime = jobSummary.jobElapsedTime || 0;

      // Extract progress values - only meaningful for ACTIVE jobs
      const sizeApp = isJobActive ? (jobSummary.sizeOfApplication || 0) : 0; // bytes
      const numFilesTransferred = isJobActive ? (jobSummary.numOfFilesTransferred || jobSummary.totalNumOfFiles || 0) : 0;
      const percentComplete = isJobActive ? (jobSummary.percentComplete || 0) : 0;

      // Throughput metrics - only for active jobs (in GB/hour, convert to bytes/second)
      let currentThroughputBps = 0;
      let averageThroughputBps = 0;
      let files_per_second = 0;

      if (isJobActive) {
        const currentThroughputGBperHour = jobSummary.currentThroughput || jobSummary.currentAttemptThroughput || 0;
        const averageThroughputGBperHour = jobSummary.averageThroughput || 0;

        currentThroughputBps = currentThroughputGBperHour * (1000000000 / 3600); // bytes/second
        averageThroughputBps = averageThroughputGBperHour * (1000000000 / 3600); // bytes/second

        files_per_second = elapsedTime > 0 ? numFilesTransferred / elapsedTime : 0;
      }

      // Determine job type based on applicationId
      const applicationId = jobSummary.subclient?.applicationId || 0;
      const jobType = getJobTypeFromApplicationId(applicationId);

      // Initialize job type if not exists
      if (!result[jobType]) {
        result[jobType] = {};
      }

      // Build metrics object with BOTH new optimized AND legacy metrics
      // Progress metrics (percent_complete, throughput, files) = 0 for non-active jobs
      // Status metrics (jobs_running, jobs_completed, etc.) = always stored for all jobs
      result[jobType][itemId] = {
        [timestamp.toString()]: {
          // === PROGRESS METRICS ===
          percent_complete: percentComplete, // 0 for completed/failed/killed (only running)
          job_elapsed_time: elapsedTime, // Always provided (shows total duration)
          size_of_application: sizeApp, // 0 for completed/failed/killed
          files_per_second: files_per_second, // 0 for completed/failed/killed
          num_of_files_transferred: numFilesTransferred, // 0 for completed/failed/killed
          current_throughput_bps: currentThroughputBps, // 0 for completed/failed/killed
          average_throughput_bps: averageThroughputBps, // 0 for completed/failed/killed

          // === STATUS METRICS (always stored for ALL jobs) ===
          jobs_running: statusLower === 'running' || statusLower.includes('cannot be verified') ? 1 : 0,
          jobs_completed: statusLower === 'completed' || statusLower === 'committed' || statusLower.includes('completed w/') ? 1 : 0,
          jobs_failed: statusLower.includes('failed') ? 1 : 0,
          jobs_pending: statusLower === 'pending' || statusLower === 'waiting' || statusLower === 'queued' ? 1 : 0,
          jobs_killed: statusLower === 'killed' ? 1 : 0
        }
      };
    }

    // Generate timeline data for Gantt diagram (separate subsystem)
    // This goes into metrics_commvault_jobtimeline table
    // Only active states (running, pending) are tracked to avoid timeline clutter
    // Terminal states (completed, failed, killed) are not written - they show as empty/gray in gantt
    result['jobtimeline'] = {};
    for (const jobWrapper of jobs) {
      const jobSummary = jobWrapper.jobSummary;
      if (!jobSummary || !jobSummary.jobId) continue;

      const itemId = jobSummary.jobGuid || `${hostcfgId}_job_${jobSummary.jobId}`;
      const status = jobSummary.status || 'Unknown';
      const jobName = this.buildJobName(jobSummary);

      // Only write timeline for active jobs (running, pending, suspended, etc.)
      // Terminal states (completed, failed, killed) are not tracked
      if (isActiveJob(status)) {
        result['jobtimeline'][itemId] = {
          [timestamp.toString()]: {
            job_status: getTimelineStateNumber(status),
            job_name: jobName
          }
        };
      }
    }

    return result;
  }

  /**
   * Build job name for timeline display
   * Format: "VM Backup - ClientName" (without Job-ID prefix)
   */
  private buildJobName(jobSummary: any): string {
    const applicationId = jobSummary.subclient?.applicationId || 0;
    const clientName = jobSummary.subclient?.clientName;
    return this.formatJobLabel(applicationId, clientName);
  }


  /**
   * Generate configuration data for jobs
   * FLAT structure - all nested objects expanded to flat keys
   * All units in base SI: bytes, bytes/second, seconds
   */
  generateConfiguration(
    apiData: any,
    hostcfgId: string,
    timestamp: number
  ): Record<string, any> {
    const result: Record<string, any> = {};

    const jobs = apiData?.jobs?.jobs || [];
    for (const jobWrapper of jobs) {
      const jobSummary = jobWrapper.jobSummary;
      if (!jobSummary || !jobSummary.jobId) continue;

      const itemId = jobSummary.jobGuid || `${hostcfgId}_job_${jobSummary.jobId}`;

      // Build flat configuration object
      result[itemId] = {
        // === Job Identification ===
        job_id: jobSummary.jobId,
        job_type: jobSummary.jobType,
        localized_operation_name: jobSummary.localizedOperationName,
        op_type: jobSummary.opType,
        app_type_name: jobSummary.appTypeName,

        // === Status & Alerts ===
        status: jobSummary.status,
        localized_status: jobSummary.localizedStatus,
        status_color: jobSummary.statusColor,
        alert_color_level: jobSummary.alertColorLevel,
        error_type: jobSummary.errorType,
        pending_reason: jobSummary.pendingReason,
        pending_reason_error_code: jobSummary.pendingReasonErrorCode,

        // === Backup Level ===
        backup_level: jobSummary.backupLevel,
        backup_level_name: jobSummary.backupLevelName,
        localized_backup_level_name: jobSummary.localizedBackupLevelName,
        backup_set_name: jobSummary.backupSetName,

        // === Timing (already in seconds - Commvault API returns UNIX epoch timestamps in seconds, not milliseconds) ===
        // https://documentation.commvault.com/v11/software/rest_api_post_job_details.html
        job_start_time: jobSummary.jobStartTime || null,
        job_end_time: jobSummary.jobEndTime || null,
        job_elapsed_time: jobSummary.jobElapsedTime, // Already in seconds (duration, not timestamp)
        attempt_start_time: jobSummary.attemptStartTime || null,
        last_update_time: jobSummary.lastUpdateTime || null,

        // === Progress & Phase ===
        percent_complete: jobSummary.percentComplete,
        current_phase: jobSummary.currentPhase,
        current_phase_name: jobSummary.currentPhaseName,
        current_phase_type: jobSummary.currentPhaseType,
        phase_percentages_list: jobSummary.phasePercentagesList,
        phase_timings_list: jobSummary.phaseTimingsList,

        // === Size & Data (bytes) ===
        size_of_application: jobSummary.sizeOfApplication,
        size_of_media_on_disk: jobSummary.sizeOfMediaOnDisk,
        est_media_size: jobSummary.estMediaSize,
        percent_savings: jobSummary.percentSavings,

        // === Throughput (bytes/second - converted from API GB/hour) ===
        current_throughput_bps: (jobSummary.currentThroughput || 0) * (1000000000 / 3600),
        average_throughput_bps: (jobSummary.averageThroughput || 0) * (1000000000 / 3600),

        // === Files & Folders ===
        total_num_of_files: jobSummary.totalNumOfFiles,
        total_failed_files: jobSummary.totalFailedFiles,
        total_failed_folders: jobSummary.totalFailedFolders,
        num_of_files_transferred: jobSummary.numOfFilesTransferred,

        // === Job Attributes & Flags ===
        is_visible: jobSummary.isVisible,
        is_aged: jobSummary.isAged,
        is_preemptable: jobSummary.isPreemptable,
        job_attributes: jobSummary.jobAttributes,
        job_attributes_ex: jobSummary.jobAttributesEx,
        job_submit_error_code: jobSummary.jobSubmitErrorCode,
        distributed_apps_cluster_type: jobSummary.distributedAppsClusterType,
        vsa_parent_job_id: jobSummary.vsaParentJobID,

        // === Subclient (flat from nested object) ===
        client_id: jobSummary.subclient?.clientId,
        client_name: jobSummary.subclient?.clientName,
        instance_id: jobSummary.subclient?.instanceId,
        instance_name: jobSummary.subclient?.instanceName,
        backupset_id: jobSummary.subclient?.backupsetId,
        backupset_name: jobSummary.subclient?.backupsetName,
        subclient_id: jobSummary.subclient?.subclientId,
        subclient_name: jobSummary.subclientName || jobSummary.subclient?.subclientName,
        application_id: jobSummary.subclient?.applicationId,
        app_name: jobSummary.subclient?.appName,
        workload_id: jobSummary.subclient?.workloadId,
        commcell_name: jobSummary.subclient?.commCellName,

        // === Destination Client (flat) ===
        dest_client_id: jobSummary.destinationClient?.clientId,
        dest_client_name: jobSummary.destClientName || jobSummary.destinationClient?.clientName,
        dest_client_display_name: jobSummary.destinationClient?.displayName,
        dest_display_client_id: jobSummary.destinationDisplayClient?.clientId,

        // === Storage Policy (flat) ===
        storage_policy_id: jobSummary.storagePolicy?.storagePolicyId,
        storage_policy_name: jobSummary.storagePolicy?.storagePolicyName,

        // === Plan (flat) ===
        plan_id: jobSummary.plan?.planId,
        plan_name: jobSummary.plan?.planName,

        // === Data Source (flat) ===
        data_source_id: jobSummary.dataSource?.dataSourceId,

        // === Company (flat) ===
        company_id: jobSummary.company?.companyId,
        company_name: jobSummary.company?.companyName,
        commcell_id: jobSummary.commcellId,

        // === User (flat) ===
        user_id: jobSummary.userName?.userId,
        user_name: jobSummary.userName?.userName,

        // === Client Groups (JSON string, because it's an array) ===
        client_groups: jobSummary.clientGroups ? JSON.stringify(jobSummary.clientGroups) : null,

        // === Metadata ===
        timestamp: timestamp
      };
    }

    return result;
  }

  /**
   * Generate health status items for jobs
   */
  generateHealthStatus(
    apiData: any,
    hostcfgId: string
  ): import('../base/ArchitectureInterfaces').HealthStatusItem[] {
    const items: import('../base/ArchitectureInterfaces').HealthStatusItem[] = [];

    const jobs = apiData?.jobs?.jobs || [];
    for (const jobWrapper of jobs) {
      const jobSummary = jobWrapper.jobSummary;
      if (!jobSummary || !jobSummary.jobId) continue;

      const itemId = jobSummary.jobGuid || `${hostcfgId}_job_${jobSummary.jobId}`;
      const jobName = `Job ${jobSummary.jobId} - ${jobSummary.jobType || 'Unknown'}`;
      const jobStatusStr = jobSummary.status || 'Unknown';

      // Use centralized health status logic
      const healthStatus = getHealthStatus(jobStatusStr);

      items.push({
        name: jobName,
        item_id: itemId,
        status: healthStatus,
        data: `${jobStatusStr} ${jobSummary.subclient?.clientName ? `(${jobSummary.subclient.clientName})` : ''}`
      });
    }

    return items;
  }
}

