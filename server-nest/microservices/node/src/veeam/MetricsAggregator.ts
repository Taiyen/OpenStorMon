import { JobsProcessor } from "./processors/JobsProcessor";
import { UtilityFunctions } from "../ts-modules/UtilityFunctions";
import { BaseProcessor } from "./processors/BaseProcessor";
import { DeviceProcessor } from "./processors/DeviceProcessor";
import { IBackupJob, IRepository, JobStatusEnum, SchemaMapping, VbrObjectType } from "./Types";
import { HealthCalculator, HealthState } from "./processors/HealthCalculator";
import { HealthStatusItem } from "@dto/healthStatus.dto";
import { ObjectHierarchyHelper } from "./helpers/ObjectHierarchyHelper";
import { ProtectedDataProcessor } from "./processors/ProtectedDataProcessor";
import { ServiceLogger } from "../ts-modules/ServiceLogger";
import { RepositoriesProcessor } from "./processors/RepositoriesProcessor";
import { normalizeCapacityMetrics } from "../shared/helpers/CapacityMetricsHelper";

import { VmBackupJob } from "./api/v2.2";

/**
 * MetricsAggregator dynamically loads the correct processors based on the API version.
 */
export class MetricsAggregator {

  private hostcfgId: string;
  private processors: BaseProcessor[];
  private deviceProcessor: DeviceProcessor;
  private schemaMapping: SchemaMapping;
  private previousJobs: Map<string, number>;
  private previousJobStatus: Map<string, number>;
  private logger: ServiceLogger;

  constructor(
    hostcfgId: string,
    alias: string,
    processors: BaseProcessor[],
    schemaMapping: SchemaMapping,
    logger: ServiceLogger
  ) {
    this.hostcfgId = hostcfgId;
    this.processors = processors;
    this.logger = logger;
    ObjectHierarchyHelper.setLogger(logger);
    this.deviceProcessor = new DeviceProcessor(hostcfgId, logger, alias);

    this.schemaMapping = schemaMapping;
    this.previousJobs = new Map();
    this.previousJobStatus = new Map();
  }


  public setPreviousJobHistory(jobHistory: Record<string, number>, jobStatusHistory?: Record<string, number>): void {
    this.previousJobs = new Map(Object.entries(jobHistory));
    if (jobStatusHistory) {
      this.previousJobStatus = new Map(Object.entries(jobStatusHistory));
    }
  }

  public getPreviousJobHistory(): { timestamps: Record<string, number>, statuses: Record<string, number> } {
    return {
      timestamps: Object.fromEntries(this.previousJobs),
      statuses: Object.fromEntries(this.previousJobStatus)
    };
  }

  private getModelNameFromOperationId(operationId: string): string {
    const mappingEntry = this.schemaMapping[operationId];

    if (!mappingEntry || !mappingEntry.model) {
      throw new Error(`Model not found for operationId: ${operationId}`);
    }

    return mappingEntry.model.name;
  }


  // Groups data by the processor that processes it
  // @param results Results from the API
  // @returns Object with data grouped by processor
  private groupDataByProcessor(results: { operationId: string; data: any[] }[]): Record<string, any[]> {
    this.logger.debug(`MetricsAggregator.groupDataByProcessor: Processing ${results.length} API results`, 1);

    // Print operationId for debugging
    results.forEach(({ operationId, data }) => {
      this.logger.debug(`MetricsAggregator.groupDataByProcessor: Operation ${operationId} contains ${data ? data.length : 0} items`, 1);
      this.logger.debug(`MetricsAggregator.groupDataByProcessor: Data: ${JSON.stringify(data, null, 2)}`, 2);
    });

    const groupedData: Record<string, any[]> = {};

    // First, group data by processor
    results.forEach(({ operationId, data }) => {
      this.processors.forEach(processor => {
        if (processor.supportsOperation(operationId)) {
          const key = processor.getProcessorKey();

          if (!groupedData[key]) {
            groupedData[key] = [];
          }
          groupedData[key].push({ operationId, data });
        }
      });
    });

    // Now share data between processors that need it
    this.shareDataBetweenProcessors(groupedData, results);

    return groupedData;
  }

  /**
   * Shares data between processors that need it
   * @param groupedData Data grouped by processor
   * @param results Results from API operations
   */
  private shareDataBetweenProcessors(groupedData: Record<string, any[]>, results: { operationId: string; data: any[] }[]): void {
    this.logger.debug(`MetricsAggregator.shareDataBetweenProcessors: Sharing data between processors`, 1);

    // Get processors by type
    const jobsProcessor = this.processors.find(p => p.getProcessorKey() === 'jobs');
    const repositoriesProcessor = this.processors.find(p => p.getProcessorKey() === 'repository');
    const protectedDataProcessor = this.processors.find(p => p.getProcessorKey() === 'protectedData');

    // Share data between jobs and protected data processors
    if (jobsProcessor && repositoriesProcessor && protectedDataProcessor) {
      const allJobs = this.getAllJobsFromData(groupedData);
      const allRepositories = this.getAllRepositoriesFromData(groupedData);

      if (allJobs.length > 0) {
        (protectedDataProcessor as any).setJobsCache(allJobs);
        this.logger.debug(`Shared ${allJobs.length} jobs with protected data processor`, 1);
      }

      if (allRepositories.length > 0) {
        (protectedDataProcessor as any).setRepositoriesCache(allRepositories);
        this.logger.debug(`Shared ${allRepositories.length} repositories with protected data processor`, 1);
      }
    }
  }

  private getAllJobsFromData(groupedData: Record<string, any[]>): any[] {
    const jobsData = groupedData['jobs'] || [];
    return jobsData.reduce((allJobs: any[], item) => {
      if (item.data && Array.isArray(item.data)) {
        allJobs.push(...item.data);
      }
      return allJobs;
    }, []);
  }

  private getAllRepositoriesFromData(groupedData: Record<string, any[]>): any[] {
    const repoData = groupedData['repository'] || [];
    return repoData.reduce((allRepositories: any[], item) => {
      if (item.data && Array.isArray(item.data)) {
        allRepositories.push(...item.data);
      }
      return allRepositories;
    }, []);
  }

  /**
   * Extracts unique job names from jobs data.
   * By default returns only failed/error jobs to match jobs_fail alert context.
   */
  private getJobNames(jobs: any[], failedOnly: boolean = true): string[] {
    const names = new Set<string>();

    jobs.forEach(job => {
      const status = typeof job.status === 'string' ? job.status.toLowerCase() : '';
      const isFailed = status === 'failed'
        || status === 'error'
        || job.jobStatusNumeric === JobStatusEnum.Failed;

      if (failedOnly && !isFailed) {
        return;
      }

      const jobName = typeof job.name === 'string'
        ? job.name
        : (typeof job.jobName === 'string' ? job.jobName : '');

      if (jobName) {
        names.add(jobName);
      }
    });

    return Array.from(names);
  }

  public generateConf(results: { operationId: string; data: any[] }[]): Record<string, any> {
    this.logger.debug(`MetricsAggregator.generateConf: Processing ${results.length} results from API`, 1);

    // Check if we have ProtectedDataProcessor in the list of processors
    const protectedDataProcessor = this.processors.find(p => p instanceof ProtectedDataProcessor);
    if (!protectedDataProcessor) {
      this.logger.error(`MetricsAggregator.generateConf: ProtectedDataProcessor is not in the list of processors!`);

      // List all processes for debuging
      this.processors.forEach(processor => {
        this.logger.debug(`MetricsAggregator.generateConf: Processor type ${processor.constructor.name}, key ${processor.getProcessorKey()}`, 1);
      });
    } else {
      this.logger.debug(`MetricsAggregator.generateConf: ProtectedDataProcessor found in the list of processors`, 1);
    }

    // Initialize result object
    const processorConf: Record<string, any> = {};

    // Processes each processor
    // Filter data for this processor directly from results
    this.processors.forEach(processor => {
      // Filter data for this processor directly from results
      const processorData = results.filter(result =>
        processor.supportsOperation(result.operationId)
      );

      if (processorData.length === 0) {
        this.logger.debug(`No data for processor: ${processor.getProcessorKey()}`, 1);
        return;
      }

      this.logger.debug(`MetricsAggregator.generateConf: Processor ${processor.getProcessorKey()} has ${processorData.length} operations`, 1);

      // Process data for each operation
      processorData.forEach(({ operationId, data }) => {
        if (data.length === 0) {
          this.logger.debug(`No data for operation: ${operationId}`, 1);
          return;
        }

        this.logger.debug(`MetricsAggregator.generateConf: Operation ${operationId} has ${data.length} items`, 1);

        // Get model name for operation
        const modelName = this.getModelNameFromOperationId(operationId);

        try {
          // Pass data and operationId to generateConf
          const processorResult = processor.generateConf(data, operationId);

          // Add processor results to overall result
          Object.entries(processorResult).forEach(([itemId, itemData]) => {
            if (!processorConf[itemId]) {
              processorConf[itemId] = { conf: {} };
            }
            processorConf[itemId].conf = {
              ...processorConf[itemId].conf,
              ...(itemData as any).conf
            };
          });
        } catch (error) {
          this.logger.error(`Error generating conf for ${modelName}: ${error}`);
          this.logger.error(`Skipping ${modelName} data due to error, continuing with other operations...`);
          // Don't re-throw - continue processing other operations
        }
      });
    });

    // Add server and infrastructure information under hostcfgId
    const backupServers = this.getDataForOperation(results, "Vbr_GetBackupServers");

    // Fetch all triggered alarms once, as they are not server-specific anymore
    const allTriggeredAlarms = this.getAlarmsForServer(results);

    // Initialize main configuration object
    if (!processorConf[this.hostcfgId]) {
      processorConf[this.hostcfgId] = { conf: {} };
    }

    // For storing all jobs to calculate totals across all servers
    const allJobs = [];

    // For summing up total capacities for all servers
    let totalCapacity = 0;
    let usedCapacity = 0;
    let freeCapacity = 0;

    backupServers.forEach(server => {
      const serverHash = `${this.hostcfgId}_${server.backupServerId}`;
      const activityItemId = `${this.hostcfgId}_${server.backupServerId}_job_activity`;

      // Get repository and job data first
      const reposData = this.getRepositoriesForServer(results, server.backupServerId);
      const jobsData = this.getJobsForServer(results, server.backupServerId);
      const failedJobNames = this.getJobNames(jobsData, true);
      // Use the pre-fetched allTriggeredAlarms
      const alarmsData = allTriggeredAlarms;

      // Get proxy and tape server data
      const proxiesData = this.getDataForOperation(results, "Vbr_GetBackupProxies")
        .filter(proxy => proxy.backupServerId === server.backupServerId);

      const tapeServersData = this.getDataForOperation(results, "Vbr_GetBackupTapeServers")
        .filter(tape => tape.backupServerId === server.backupServerId);

      // Create server configuration
      const backupServer = {
        id: server.backupServerId,
        status: server.connectionState || "Unknown",
        name: server.name || "Unknown",
        lastUpdate: new Date().toISOString(),
        state: HealthCalculator.calculateServerHealth(server),
        version: server.version || "Unknown",
        isCloudConnect: server.isCloudConnect || false,
        intelligentDiagnosticsEnabled: server.intelligentDiagnosticsEnabled || false,
        remediationActionsEnabled: server.remediationActionsEnabled || false,
        ...this.calculateCapacityStats(reposData),
        ...this.calculateJobStats(jobsData)
      };

      // Add proxy and tape server versions if available
      // Extract proxy version
      const proxyVersion = this.extractVersionInfo(proxiesData);
      if (proxyVersion) {
        (backupServer as any).version_proxy = proxyVersion;
      }

      // Extract tape server version
      const tapeServersVersion = this.extractVersionInfo(tapeServersData);
      if (tapeServersVersion) {
        (backupServer as any).version_tape_servers = tapeServersVersion;
      }

      // Link jobs, repositories, alarms, and protectedData to server-specific configuration
      const jobStats = this.calculateJobStats(jobsData);
      Object.assign(backupServer, jobStats);

      // Collect all jobs for global statistics
      allJobs.push(...jobsData);

      // Add server directly to main configuration
      processorConf[this.hostcfgId][serverHash] = backupServer;

      // Create individual server configuration
      if (!processorConf[serverHash]) {
        processorConf[serverHash] = { conf: {} };
      }

      // Save additional config property directly on jobactivity items for alerting emails.
      if (!processorConf[activityItemId]) {
        processorConf[activityItemId] = { conf: {} };
      }
      processorConf[activityItemId].conf = {
        ...processorConf[activityItemId].conf,
        jobs_names: failedJobNames.join(', ')
      };

      // Add server info to individual configuration
      processorConf[serverHash].conf.backupServer = backupServer;

      processorConf[serverHash].conf.jobs = jobsData;
      processorConf[serverHash].conf.repositories = reposData;
      processorConf[serverHash].conf.alarms = alarmsData;
      processorConf[serverHash].conf.protectedData = processorConf[serverHash].conf.protectedData || {};

      Object.assign(processorConf[serverHash], backupServer);

      // Update total capacities
      const capacityStats = this.calculateCapacityStats(reposData);
      totalCapacity += capacityStats.capacity_total;
      usedCapacity += capacityStats.capacity_used;
      freeCapacity += capacityStats.capacity_free;
    });

    // Add global job statistics across all servers to the main configuration
    const globalJobStats = this.calculateJobStats(allJobs);
    Object.assign(processorConf[this.hostcfgId], globalJobStats);

    // Save summary list of failed jobs on total jobactivity item.
    const summaryActivityItemId = `${this.hostcfgId}_job_activity`;
    const summaryFailedJobNames = this.getJobNames(allJobs, true);
    if (!processorConf[summaryActivityItemId]) {
      processorConf[summaryActivityItemId] = { conf: {} };
    }
    processorConf[summaryActivityItemId].conf = {
      ...processorConf[summaryActivityItemId].conf,
      jobs_names: summaryFailedJobNames.join(', ')
    };

    // Add total capacities to the main configuration
    processorConf[this.hostcfgId].conf.capacity_total = totalCapacity;
    processorConf[this.hostcfgId].conf.capacity_used = usedCapacity;
    processorConf[this.hostcfgId].conf.capacity_free = freeCapacity;
    processorConf[this.hostcfgId].conf.capacity_used_percent = totalCapacity > 0 ? Math.round((usedCapacity / totalCapacity) * 100 * 100) / 100 : 0;

    // Also add capacities directly to the root object
    processorConf[this.hostcfgId].capacity_total = totalCapacity;
    processorConf[this.hostcfgId].capacity_used = usedCapacity;
    processorConf[this.hostcfgId].capacity_free = freeCapacity;
    processorConf[this.hostcfgId].capacity_used_percent = totalCapacity > 0 ? Math.round((usedCapacity / totalCapacity) * 100 * 100) / 100 : 0;

    // Return the processor configuration directly
    return processorConf;
  }

  public generateArchitecture(results: { operationId: string; data: any[] }[]): any[] {
    const architecture: any[] = [];
    architecture.push(...this.deviceProcessor.generateArchitecture([]));

    // Reset server activities in the JobsProcessor before processing
    this.processors.forEach(processor => {
      if (processor.getProcessorKey() === 'jobs') {
        (processor as JobsProcessor).resetServerActivities();
        this.logger.debug(`Reset server activities for Jobs processor`, 1);
      }
    });

    const groupedData = this.groupDataByProcessor(results);

    const globallyCreatedFolders = new Set<string>(); // Global set for folders

    this.processors.forEach(processor => {
      const processorDataForArch = results.filter(result =>
        processor.supportsOperation(result.operationId)
      );

      if (processorDataForArch.length === 0) {
        this.logger.debug(`No data for architecture generation in processor: ${processor.getProcessorKey()}`, 1);
        return;
      }

      processorDataForArch.forEach(({ operationId, data }) => {
        if (data.length === 0) {
          this.logger.debug(`No data for operation: ${operationId} in processor ${processor.getProcessorKey()} for architecture`, 1);
          return;
        }

        const modelName = this.getModelNameFromOperationId(operationId);
        try {
          let newArchitectureEntries: any[];
          if (processor.getProcessorKey() === 'repository') {
            // Pass the global set to RepositoriesProcessor
            newArchitectureEntries = (processor as RepositoriesProcessor).generateArchitecture(data, modelName, globallyCreatedFolders);
          } else {
            newArchitectureEntries = processor.generateArchitecture(data, modelName, globallyCreatedFolders);
          }
          architecture.push(...newArchitectureEntries);
        } catch (error) {
          this.logger.error(`Error generating architecture for ${modelName} in processor ${processor.getProcessorKey()}: ${error}`);
          this.logger.error(`Skipping ${modelName} architecture due to error, continuing with other operations...`);
          // Don't re-throw - continue processing other operations
        }
      });
    });

    // Deduplicate at the very end, just in case other processors also create items
    // However, the primary source of duplicates (folders from RepositoriesProcessor) should now be handled.
    const finalArchitecture = [];
    const seenItemIds = new Set<string>();
    for (const item of architecture) {
      if (item && item.item_id) { // Ensure item and item_id exist
        if (!seenItemIds.has(item.item_id)) {
          finalArchitecture.push(item);
          seenItemIds.add(item.item_id);
        }
      } else {
        // Handle or log items without item_id if necessary, or push them if they are valid in other contexts
        this.logger.debug(`Item without item_id found in final architecture assembly: ${JSON.stringify(item)}`, 1);
      }
    }

    this.logger.debug(`Final architecture contains ${finalArchitecture.length} unique items after deduplication.`, 1);
    return finalArchitecture; // Return the deduplicated list
  }

  /**
   * Helper method to process a job with server ID from job object
   * @param jobId - Unique identifier of the job
   * @param jobData - Job data containing status and server information
   * @param serverJobStats - Statistics object for each server
   * @param serverId - ID of the server this job belongs to
   */
  private processJobForJobPerf(
    jobId: string,
    jobData: any,
    serverJobStats: Record<string, {
      unknown: number,
      none: number,
      success: number,
      warning: number,
      failed: number,
      running: number,
      total: number,
      total_transferred_bytes: number
    }>,
    serverId: string
  ): void {
    // Get the timestamp key, which is the first (and should be only) key
    const timestampKey = Object.keys(jobData)[0];
    if (!timestampKey) {
      this.logger.debug(`Job ${jobId} has no timestamp key`, 1);
      return;
    }

    // Get the actual job metrics under that timestamp
    const jobMetrics = jobData[timestampKey];

    // Only process entries with jobs_status field (actual jobs)
    if (!jobMetrics || typeof jobMetrics.jobs_status !== 'number') {
      this.logger.debug(`Job ${jobId} has no status or status is not a number`, 1);
      return;
    }

    this.logger.debug(`Processing job ${jobId} for server ${serverId} with status ${jobMetrics.jobs_status}`, 1);

    // Initialize server summary if doesn't exist
    if (!serverJobStats[serverId]) {
      serverJobStats[serverId] = {
        unknown: 0,
        none: 0,
        success: 0,
        warning: 0,
        failed: 0,
        running: 0,
        total: 0,
        total_transferred_bytes: 0
      };
    }

    // Update summary
    const stats = serverJobStats[serverId];
    stats.total++;
    const status = jobMetrics.jobs_status;

    if (status === 0) stats.unknown++;
    else if (status === 1) stats.none++;
    else if (status === 2) stats.success++;
    else if (status === 3) stats.warning++;
    else if (status === 4) stats.failed++;
    else if (status === 5) stats.running++;

    // Add transferred bytes to total
    if (jobMetrics.jobs_transferred) {
      stats.total_transferred_bytes += jobMetrics.jobs_transferred;
    }
  }

  /**
   * Creates job activity metrics for a given server
   * @param serverId - ID of the server
   * @param stats - Statistics for the server
   * @param timestamp - Current timestamp
   * @param perf - Performance data object
   */
  private createJobActivityMetrics(
    serverId: string,
    stats: {
      unknown: number,
      none: number,
      success: number,
      warning: number,
      failed: number,
      running: number,
      total: number,
      total_transferred_bytes: number
    },
    timestamp: number,
    perf: Record<string, any>
  ): void {
    if (stats.running === 0 && stats.none === 0 && stats.success === 0 && stats.warning === 0 && stats.failed === 0 && stats.unknown === 0) {
      this.logger.debug(`No jobs for server ${serverId}, skipping activity metrics`, 1);
      return;
    }

    const activityItemId = serverId === 'summary' ? `${this.hostcfgId}_job_activity` : `${this.hostcfgId}_${serverId}_job_activity`;
    this.logger.debug(`Creating job activity metrics for ${serverId === 'summary' ? 'summary' : `server ${serverId}`}: ${JSON.stringify(stats)}`, 2);

    if (!perf['jobactivity']) {
      perf['jobactivity'] = {};
      this.logger.debug(`Initialized jobactivity object in perf`, 1);
    }

    perf['jobactivity'][activityItemId] = {
      [timestamp]: {
        jobs_unknown: stats.unknown,
        jobs_none: stats.none,
        jobs_success: stats.success,
        jobs_warning: stats.warning,
        jobs_fail: stats.failed,
        jobs_active: stats.running,
        jobs_transferred: stats.total_transferred_bytes
      }
    };

    this.logger.debug(`Added job activity metrics for ${serverId === 'summary' ? 'summary' : `server ${serverId}`} with ID ${activityItemId}: ${JSON.stringify(perf['jobactivity'][activityItemId])}`, 1);
  }

  /**
   * Calculates total capacity statistics for repositories
   * @param repositories List of repositories
   * @returns Object with capacity statistics
   */
  private calculateCapacityStats(repositories: any[]): { capacity_total: number, capacity_used: number, capacity_free: number, capacity_used_percent: number } {
    let totalCapacity = 0;
    let usedCapacity = 0;

    repositories.forEach(repo => {
      // Add capacities if available. Normalize each repo first so a single
      // repo with inconsistent API data (used > total, negative free) cannot
      // push the aggregate negative.
      if (repo.capacityBytes && typeof repo.capacityBytes === 'number') {
        const repoCapacity = normalizeCapacityMetrics({
          total: repo.capacityBytes,
          used: typeof repo.usedSpaceBytes === 'number' ? repo.usedSpaceBytes : undefined,
          free: typeof repo.freeSpaceBytes === 'number' ? repo.freeSpaceBytes : undefined
        });
        totalCapacity += repoCapacity.capacity_total;
        usedCapacity += repoCapacity.capacity_used;
      }
    });

    // Reconcile the aggregate (clamps free to >= 0 and percent to 0-100)
    const aggregate = normalizeCapacityMetrics({
      total: totalCapacity,
      used: usedCapacity
    });

    return {
      capacity_total: aggregate.capacity_total,
      capacity_used: aggregate.capacity_used,
      capacity_free: aggregate.capacity_free,
      capacity_used_percent: aggregate.capacity_used_percent
    };
  }

  /**
   * Calculates job statistics for a server or all servers
   * @param jobs List of jobs from which to extract statistics
   * @returns Object with job statistics (success, warning, failed, running counts)
   */
  private calculateJobStats(jobs: any[]): {
    jobs_unknown: number,
    jobs_none: number,
    jobs_success: number,
    jobs_warning: number,
    jobs_fail: number,
    jobs_active: number,
    jobs_total: number,
    jobs_transferred: number
  } {
    const stats = {
      jobs_unknown: 0,
      jobs_none: 0,
      jobs_success: 0,
      jobs_warning: 0,
      jobs_fail: 0,
      jobs_active: 0,
      jobs_total: 0,
      jobs_transferred: 0
    };

    jobs.forEach(job => {
      stats.jobs_total++;

      // Map the job status to our counter
      const status = job.status?.toLowerCase();
      if (status === 'unknown') stats.jobs_unknown++;
      else if (status === 'none') stats.jobs_none++;
      else if (status === 'success') stats.jobs_success++;
      else if (status === 'warning') stats.jobs_warning++;
      else if (status === 'failed' || status === 'error') stats.jobs_fail++;
      else if (status === 'running') stats.jobs_active++;

      // Add transferred bytes if available
      if (typeof job.lastTransferredDataBytes === 'number') {
        stats.jobs_transferred += job.lastTransferredDataBytes;
      }
    });

    return stats;
  }

  /**
   * Creates device metrics for a given server (or summary)
   * @param serverId - ID of the server or 'summary' for aggregate data
   * @param stats - Job statistics for the server
   * @param capacityStats - Capacity statistics for the server
   * @param timestamp - Current timestamp
   * @param perf - Performance data object
   */
  private createDeviceMetrics(
    serverId: string,
    stats: {
      jobs_unknown: number,
      jobs_none: number,
      jobs_success: number,
      jobs_warning: number,
      jobs_fail: number,
      jobs_active: number,
      jobs_total: number,
      jobs_transferred: number
    },
    capacityStats: {
      capacity_total: number,
      capacity_used: number,
      capacity_free: number,
      capacity_used_percent: number
    },
    timestamp: number,
    perf: Record<string, any>
  ): void {
    // Create device ID based on whether this is summary or per-server
    const deviceItemId = serverId === 'summary' ? `${this.hostcfgId}` : `${this.hostcfgId}_${serverId}`;
    this.logger.debug(`Creating device metrics for ${serverId === 'summary' ? 'summary' : `server ${serverId}`}: Jobs: ${JSON.stringify(stats)}, Capacity: ${JSON.stringify(capacityStats)}`, 2);

    // Initialize device object if it doesn't exist
    if (!perf['device']) {
      perf['device'] = {};
      this.logger.debug(`Initialized device object in perf`, 1);
    }

    // Create metrics object
    perf['device'][deviceItemId] = {
      [timestamp]: {
        ...capacityStats,
        jobs_unknown: stats.jobs_unknown,
        jobs_none: stats.jobs_none,
        jobs_success: stats.jobs_success,
        jobs_warning: stats.jobs_warning,
        jobs_fail: stats.jobs_fail,
        jobs_active: stats.jobs_active,
        // jobs_total: stats.jobs_total,
        jobs_transferred: stats.jobs_transferred
      }
    };

    this.logger.debug(`Added device metrics for ${serverId === 'summary' ? 'summary' : `server ${serverId}`} with ID ${deviceItemId}`, 1);
  }

  public generatePerf(results: { operationId: string; data: any[] }[]): Record<string, any> {
    this.logger.debug(`MetricsAggregator.generatePerf: Processing ${results.length} API results`, 1);

    const timestamp = Math.floor(Date.now() / 1000);
    const perf: Record<string, any> = {};
    const groupedData = this.groupDataByProcessor(results);

    this.logger.debug(`MetricsAggregator.generatePerf: Data grouped by processor`, 1);

    // First, let's extract all server IDs from backup servers
    const backupServers = this.getDataForOperation(results, "Vbr_GetBackupServers");
    const serverIds = backupServers.map(server => String(server.backupServerId));
    this.logger.debug(`Found server IDs: ${serverIds.join(', ')}`, 1);

    // Initialize capacity statistics for each server and for total
    const serverCapacityStats: Record<string, {
      capacity_total: number,
      capacity_used: number,
      capacity_free: number,
      capacity_used_percent: number
    }> = {};

    // Pre-initialize capacity stats for all known servers
    serverIds.forEach(serverId => {
      serverCapacityStats[serverId] = {
        capacity_total: 0,
        capacity_used: 0,
        capacity_free: 0,
        capacity_used_percent: 0
      };
    });

    // Initialize total capacity stats
    const totalCapacityStats = {
      capacity_total: 0,
      capacity_used: 0,
      capacity_free: 0,
      capacity_used_percent: 0
    };

    // Calculate capacity stats for each server
    serverIds.forEach(serverId => {
      const serverRepos = this.getRepositoriesForServer(results, parseInt(serverId));
      const stats = this.calculateCapacityStats(serverRepos);

      // Update server-specific stats
      serverCapacityStats[serverId] = stats;

      // Update total stats
      totalCapacityStats.capacity_total += stats.capacity_total;
      totalCapacityStats.capacity_used += stats.capacity_used;
      totalCapacityStats.capacity_free += stats.capacity_free;
    });

    // Calculate the percentage of total capacity used
    totalCapacityStats.capacity_used_percent = totalCapacityStats.capacity_total > 0 ?
      Math.round((totalCapacityStats.capacity_used / totalCapacityStats.capacity_total) * 100 * 100) / 100 : 0;

    this.logger.debug(`Calculated capacity stats for servers: ${JSON.stringify(serverCapacityStats)}`, 1);
    this.logger.debug(`Total capacity stats: ${JSON.stringify(totalCapacityStats)}`, 1);

    this.processors.forEach(processor => {
      const processorData = groupedData[processor.getProcessorKey()] || [];
      this.logger.debug(`MetricsAggregator.generatePerf: Processor ${processor.getProcessorKey()} has ${processorData.length} operations`, 1);

      // Extract data from { operationId, data } object
      const extractedData = processorData.map(item => ({
        operationId: item.operationId,
        data: item.data
      }));

      if (processor.getProcessorKey() === 'jobs') {
        // Process jobs
        this.logger.debug(`Processing jobs data with ${extractedData.length} operations`, 1);

        // Initialize summaries for each server
        const serverSummaries: Record<string, {
          unknown: number,
          none: number,
          success: number,
          warning: number,
          failed: number,
          running: number,
          total: number,
          total_transferred_bytes: number
        }> = {};

        // Pre-initialize summaries for all known servers (even if they have no jobs)
        serverIds.forEach(serverId => {
          serverSummaries[serverId] = {
            unknown: 0,
            none: 0,
            success: 0,
            warning: 0,
            failed: 0,
            running: 0,
            total: 0,
            total_transferred_bytes: 0
          };
        });

        // Process all jobs
        extractedData.forEach(({ operationId, data }) => {
          if (!processor.supportsOperation(operationId) || data.length === 0) return;

          const modelName = this.getModelNameFromOperationId(operationId).toLowerCase();
          this.logger.debug(`Processing ${data.length} jobs for ${modelName} from ${operationId}`, 1);

          const filteredJobs = data; // Using data directly without filtering for testing purposes
          this.logger.debug(`TEST MODE: Using all ${filteredJobs.length} jobs directly without filtering`, 1);

          // TEMPORARY TEST: Update previousJobs and previousJobStatus maps manually
          filteredJobs.forEach(job => {
            try {
              const jobId = job.getJobId();
              const lastRun = job.lastRunTimestamp || 0;
              if (job.jobStatusNumeric !== undefined) {
                this.previousJobStatus.set(jobId, job.jobStatusNumeric);
                this.previousJobs.set(jobId, lastRun);
                this.logger.debug(`TEST MODE: Updated job ${jobId} with status ${job.jobStatusNumeric} and lastRun ${lastRun}`, 1);
              }
            } catch (error) {
              this.logger.debug(`Skipping job ${job.name || 'Unknown'} in previousJobs update: ${error.message}`, 1);
            }
          });

          if (filteredJobs.length === 0) {
            this.logger.debug(`No new jobs for ${modelName}, skipping perf data.`, 1);
            return;
          }

          // Process individual jobs
          const jobPerf = processor.generatePerf(filteredJobs, timestamp, modelName);

          if (!perf[modelName]) {
            perf[modelName] = {};
          }

          // Get all server IDs from jobs
          filteredJobs.forEach(job => {
            if (job.backupServerId) {
              const serverId = String(job.backupServerId);
              if (!serverSummaries[serverId]) {
                serverSummaries[serverId] = {
                  unknown: 0,
                  none: 0,
                  success: 0,
                  warning: 0,
                  failed: 0,
                  running: 0,
                  total: 0,
                  total_transferred_bytes: 0
                };
              }
            }
          });

          // Merge new data with existing
          Object.entries(jobPerf).forEach(([jobId, jobData]) => {
            perf[modelName][jobId] = jobData;

            // Find the corresponding job from filteredJobs to get the server ID
            try {
              const job = filteredJobs.find(j => {
                try {
                  return j.getJobId() === jobId;
                } catch (e) {
                  return false;
                }
              });
              if (job && job.backupServerId) {
                // Process job with server ID from the job object
                this.processJobForJobPerf(jobId, jobData, serverSummaries, String(job.backupServerId));
              }
            } catch (error) {
              this.logger.debug(`Error finding job for perf data: ${error.message}`, 1);
            }
          });
        });

        this.logger.debug(`Server summaries: ${JSON.stringify(serverSummaries)}`, 1);

        // Create final metrics for jobactivity
        if (!perf['jobactivity']) {
          perf['jobactivity'] = {};
          this.logger.debug(`Initialized jobactivity object in perf`, 1);
        }

        // Calculate summary statistics across all servers
        const summaryStats = {
          unknown: 0,
          none: 0,
          success: 0,
          warning: 0,
          failed: 0,
          running: 0,
          total: 0,
          total_transferred_bytes: 0
        };

        Object.entries(serverSummaries).forEach(([serverId, stats]) => {
          // Update summary statistics
          summaryStats.unknown += stats.unknown;
          summaryStats.none += stats.none;
          summaryStats.success += stats.success;
          summaryStats.warning += stats.warning;
          summaryStats.failed += stats.failed;
          summaryStats.running += stats.running;
          summaryStats.total += stats.total;
          summaryStats.total_transferred_bytes += stats.total_transferred_bytes;

          // Create individual server metrics
          this.createJobActivityMetrics(serverId, stats, timestamp, perf);

          // Create device metrics for each server
          this.createDeviceMetrics(serverId, {
            jobs_unknown: stats.unknown,
            jobs_none: stats.none,
            jobs_success: stats.success,
            jobs_warning: stats.warning,
            jobs_fail: stats.failed,
            jobs_active: stats.running,
            jobs_total: stats.total,
            jobs_transferred: stats.total_transferred_bytes
          }, serverCapacityStats[serverId], timestamp, perf);
        });

        // Create summary metrics for all servers
        if (summaryStats.total > 0) {
          this.createJobActivityMetrics('summary', summaryStats, timestamp, perf);

          // Create device metrics for total (summary)
          this.createDeviceMetrics('summary', {
            jobs_unknown: summaryStats.unknown,
            jobs_none: summaryStats.none,
            jobs_success: summaryStats.success,
            jobs_warning: summaryStats.warning,
            jobs_fail: summaryStats.failed,
            jobs_active: summaryStats.running,
            jobs_total: summaryStats.total,
            jobs_transferred: summaryStats.total_transferred_bytes
          }, totalCapacityStats, timestamp, perf);
        }

        this.logger.debug(`Final job activity metrics in perf: ${JSON.stringify(perf['jobactivity'], null, 2)}`, 1);
      } else {
        // Process other processors
        const flatData = extractedData.map(item => item.data).flat();
        this.logger.debug(`MetricsAggregator.generatePerf: Processor ${processor.getProcessorKey()} has ${flatData.length} records after extraction`, 1);

        extractedData.forEach(({ operationId, data }) => {
          const modelName = this.getModelNameFromOperationId(operationId).toLowerCase();
          const processorPerf = processor.generatePerf(data, timestamp, modelName);
          Object.assign(perf, processorPerf);
        });
      }
    });

    // Check if perf is not an empty object
    if (Object.keys(perf).length === 0) {
      this.logger.error(`MetricsAggregator.generatePerf: Final result is an empty object!`);
      return {};
    }

    // Check if jobactivity exists and has data
    if (perf['jobactivity'] && Object.keys(perf['jobactivity']).length > 0) {
      this.logger.debug(`jobactivity exists and has ${Object.keys(perf['jobactivity']).length} entries before creating final result`);
    } else {
      this.logger.error(`jobactivity is empty or missing before creating final result`);
    }

    // Create final result with veeam wrapper
    const result = { veeam: { ...perf } };

    // Check if jobactivity was properly copied to the result
    if (result.veeam.jobactivity && Object.keys(result.veeam.jobactivity).length > 0) {
      this.logger.debug(`jobactivity exists in final result and has ${Object.keys(result.veeam.jobactivity).length} entries`, 1);
      this.logger.debug(`Final result with job activity: ${JSON.stringify(result.veeam.jobactivity, null, 2)}`, 2);
    } else {
      this.logger.error(`jobactivity is empty or missing in final result`);
    }

    return result;
  }


  public getHealthStatus(results: { operationId: string; data: any[] }[]): Record<string, any> {
    const backupServers = this.getDataForOperation(results, "Vbr_GetBackupServers");

    // Get all triggered alarms first (we'll filter them per server later)
    const allTriggeredAlarms = this.getAlarmsForServer(results);

    // Pre-load all server data
    const serverDataCache = new Map<number, {
      jobs: any[],
      repositories: any[],
      proxies: any[],
      tapeServers: any[]
    }>();

    // Build object-to-server mapping
    const objectToServerMap = new Map<number, number>();

    backupServers.forEach(server => {
      const jobsData = this.getJobsForServer(results, server.backupServerId);
      const reposData = this.getRepositoriesForServer(results, server.backupServerId);
      const proxiesData = this.getDataForOperation(results, "Vbr_GetBackupProxies")
        .filter(proxy => proxy.backupServerId === server.backupServerId);
      const tapeServersData = this.getDataForOperation(results, "Vbr_GetBackupTapeServers")
        .filter(tape => tape.backupServerId === server.backupServerId);

      // Cache the data for later use
      serverDataCache.set(server.backupServerId, {
        jobs: jobsData,
        repositories: reposData,
        proxies: proxiesData,
        tapeServers: tapeServersData
      });

      jobsData.forEach(job => {
        if (job.getId) {
          objectToServerMap.set(job.getId(), server.backupServerId);
        }
      });

      reposData.forEach(repo => {
        if (repo.getId) {
          objectToServerMap.set(repo.getId(), server.backupServerId);
        }
      });

      proxiesData.forEach(proxy => {
        if (proxy.getId) {
          objectToServerMap.set(proxy.getId(), server.backupServerId);
        }
      });
    });

    const serversData: Record<string, any> = {};
    const allStatuses: any[] = [];

    // For storing all jobs to calculate totals across all servers
    const allJobs = [];

    // For summing up total capacities for all servers
    let totalCapacity = 0;
    let usedCapacity = 0;
    let freeCapacity = 0;

    // Count server health states for global status logic
    let healthyServers = 0;
    let errorServers = 0;
    let warningServers = 0;
    const globalErrors: string[] = [];

    backupServers.forEach(server => {
      const backupServerId = server.backupServerId;
      const serverHash = `${this.hostcfgId}_${backupServerId}`;

      // Get cached data instead of loading again
      const cachedData = serverDataCache.get(backupServerId);
      if (!cachedData) {
        this.logger.error(`No cached data found for server ${backupServerId}`);
        return;
      }

      const tapeServersData = cachedData.tapeServers;
      const proxiesData = cachedData.proxies;
      const reposData = cachedData.repositories;
      const jobsData = cachedData.jobs;

      // Filter alarms for this specific server using ObjectHierarchyHelper
      const alarmsData = ObjectHierarchyHelper.filterAlarmsForServer(
        allTriggeredAlarms,
        backupServerId,
        objectToServerMap
      );

      const serverHealth = HealthCalculator.calculateServerHealth(server);
      const proxiesHealth = this.processors
        .find(p => p.getProcessorKey() === "proxy")
        ?.generateHealthStatus(proxiesData)?.state ?? HealthState.UNKNOWN;
      const reposHealth = this.processors
        .find(p => p.getProcessorKey() === "repository")
        ?.generateHealthStatus(reposData)?.state ?? HealthState.UNKNOWN;
      const jobsHealth = this.processors
        .find(p => p.getProcessorKey() === "jobs")
        ?.generateHealthStatus(jobsData)?.state ?? HealthState.UNKNOWN;
      const alarmsHealth = this.processors
        .find(p => p.getProcessorKey() === "alarms")
        ?.generateHealthStatus(alarmsData)?.state ?? HealthState.UNKNOWN;
      const tapeServerHealth = this.processors
        .find(p => p.getProcessorKey() === "tapeservers")
        ?.generateHealthStatus(tapeServersData)?.state ?? HealthState.UNKNOWN;

      const overallHealth = HealthCalculator.calculateOverallHealth({
        server: serverHealth,
        proxies: proxiesHealth,
        repositories: reposHealth,
        jobs: jobsHealth,
        alarms: alarmsHealth
      });

      // Get detailed alarm information for error messages (using server-specific alarms)
      const alarmDetails = HealthCalculator.getCriticalAlarmsDetails(alarmsData);

      // Compose detailed error messages for each server with specific issues
      const errorMessages = [];
      const warningMessages = [];

      // Check for ERROR states first
      if (serverHealth === HealthState.ERROR) errorMessages.push("Backup server is not healthy");
      if (proxiesHealth === HealthState.ERROR) errorMessages.push("One or more proxies in error state");
      if (reposHealth === HealthState.ERROR) errorMessages.push("Repository health issues detected");
      if (jobsHealth === HealthState.ERROR) errorMessages.push("Backup jobs failing");

      // Check for WARNING states
      if (proxiesHealth === HealthState.WARNING) warningMessages.push("Some proxies have warnings");
      if (reposHealth === HealthState.WARNING) warningMessages.push("Repository warnings detected");
      if (jobsHealth === HealthState.WARNING) warningMessages.push("Some backup jobs have warnings");
      if (tapeServerHealth === HealthState.WARNING) warningMessages.push("Tape server upgrade required");

      this.logger.debug(`Server ${server.name} alarmDetails: ${JSON.stringify(alarmDetails.errorDetails, null, 2)}`, 1);

      // Enhanced alarm error messages with details
      if (alarmDetails.hasError) {
        if (alarmDetails.errorDetails.length <= 3) {
          // Show individual alarm details if there are 3 or fewer
          errorMessages.push(`Critical alarms: ${alarmDetails.errorDetails.join(', ')}`);
        } else {
          // Show count and first few examples if there are many alarms
          const firstThree = alarmDetails.errorDetails.slice(0, 3).join(', ');
          errorMessages.push(`Critical alarms (${alarmDetails.errorDetails.length}): ${firstThree} and ${alarmDetails.errorDetails.length - 3} more`);
        }
      }

      // Determine data based on overall health status
      let data = "Optimal";
      if (overallHealth.state === HealthState.ERROR) {
        // Show only error messages for ERROR status
        data = errorMessages.length > 0 ? errorMessages.join(', ') : "System has critical issues";
      } else if (overallHealth.state === HealthState.WARNING) {
        // Show all issues (error + warning) for WARNING status
        const allIssues = [...errorMessages, ...warningMessages];
        data = allIssues.length > 0 ? allIssues.join(', ') : "System has warnings";
      }
      // For HEALTHY status, data remains "Optimal"

      // Count server health states for global logic
      if (overallHealth.state === HealthState.HEALTHY) {
        healthyServers++;
      } else if (overallHealth.state === HealthState.ERROR) {
        errorServers++;
        // Add server error messages to global errors
        if (errorMessages.length > 0) {
          globalErrors.push(`${server.name}: ${errorMessages.join(', ')}`);
        }
      } else if (overallHealth.state === HealthState.WARNING) {
        warningServers++;
        // Add server warning messages to global errors
        const allIssues = [...errorMessages, ...warningMessages];
        if (allIssues.length > 0) {
          globalErrors.push(`${server.name}: ${allIssues.join(', ')}`);
        }
      }

      this.logger.debug(`Server ${server.name} health: ${overallHealth.state}, errors: ${JSON.stringify(errorMessages)}`, 1);

      // Create server status object and add to allStatuses array
      const serverStatus = {
        label: server.name || "Unknown",
        item_id: serverHash,
        status: overallHealth.state,
        lastUpdate: new Date().toISOString(),
        data
      };

      // Add server status to the array
      allStatuses.push(serverStatus);

      // Collect all jobs for global statistics
      allJobs.push(...jobsData);

      // **Inserting the server into the output structure**
      const backupServerObj = {
        id: backupServerId,
        status: server.connectionState || "Unknown",
        name: server.name || "Unknown",
        lastUpdate: new Date().toISOString(),
        state: overallHealth.state,
        version: server.version || "Unknown",
        isCloudConnect: server.isCloudConnect || false,
        intelligentDiagnosticsEnabled: server.intelligentDiagnosticsEnabled || false,
        remediationActionsEnabled: server.remediationActionsEnabled || false,
        ...this.calculateCapacityStats(reposData),
        ...this.calculateJobStats(jobsData)
      };

      // Extract proxy version
      const proxyVersion = this.extractVersionInfo(proxiesData);
      if (proxyVersion) {
        (backupServerObj as any).version_proxy = proxyVersion;
      }

      // Extract tape server version
      const tapeServersVersion = this.extractVersionInfo(tapeServersData);
      if (tapeServersVersion) {
        (backupServerObj as any).version_tape_servers = tapeServersVersion;
      }

      serversData[serverHash] = {
        backupServer: backupServerObj,
        tapeServers: {
          items: tapeServersData,
          state: tapeServerHealth
        },
        proxies: {
          items: proxiesData,
          state: proxiesHealth
        },
        repositories: {
          items: reposData,
          state: reposHealth
        },
        jobs: {
          items: jobsData,
          state: jobsHealth
        },
        alarms: {
          items: alarmsData,
          state: alarmsHealth
        },
        overall: serverStatus
      };

      // Update total capacities
      const capacityStats = this.calculateCapacityStats(reposData);
      totalCapacity += capacityStats.capacity_total;
      usedCapacity += capacityStats.capacity_used;
      freeCapacity += capacityStats.capacity_free;
    });

    // **Global overall status logic according to requirements:**
    // - WARNING if some servers have ERROR
    // - ERROR only if ALL servers are ERROR
    let globalStatus = HealthState.HEALTHY;
    let globalData = "Optimal";

    if (errorServers === backupServers.length && backupServers.length > 0) {
      // ALL servers are in error state
      globalStatus = HealthState.ERROR;
      globalData = globalErrors.length > 0 ? globalErrors.join(', ') : "All backup servers have critical issues";
    } else if (errorServers > 0) {
      // SOME servers have error → global WARNING
      globalStatus = HealthState.WARNING;
      globalData = globalErrors.length > 0 ? globalErrors.join(', ') : "Some backup servers have critical issues";
    }
    // If only warning servers exist → global remains HEALTHY
    // else remains HEALTHY with "Optimal"

    this.logger.debug(`Global status calculation: healthy=${healthyServers}, warning=${warningServers}, error=${errorServers}, total=${backupServers.length}`, 1);
    this.logger.debug(`Global status: ${globalStatus}, data: ${globalData}`, 1);

    // **Global overall status**
    const globalOverall = {
      label: '',
      item_id: this.hostcfgId,
      status: globalStatus,
      data: globalData
    } as unknown as HealthStatusItem;

    // Add global status to the beginning of the array
    allStatuses.unshift(globalOverall);

    const healthStatus = {
      statuses: allStatuses,
      status: globalOverall,
      data: serversData
    };

    // Add global job statistics across all servers
    const globalJobStats = this.calculateJobStats(allJobs);
    Object.assign(healthStatus, globalJobStats);

    // Add total capacities to the result object
    (healthStatus as any).capacity_total = totalCapacity;
    (healthStatus as any).capacity_used = usedCapacity;
    (healthStatus as any).capacity_free = freeCapacity;
    // Add percentage calculation for total values
    (healthStatus as any).capacity_used_percent = totalCapacity > 0 ? Math.round((usedCapacity / totalCapacity) * 100 * 100) / 100 : 0;

    // Protected data health is not needed
    // this.addProtectedDataHealth(healthStatus);

    return healthStatus;
  }

  /**
   * Adds protected data health - not used
   * @param healthStatus Existing health status
   */
  private async addProtectedDataHealth(healthStatus: Record<string, any>): Promise<void> {
    // Method is not used, protected data health is not needed
    return;
  }

  private getDataForOperation(results: { operationId: string; data: any[] }[], operationId: string): any[] {
    // console.log(`Fetching data for operationId: ${operationId}`);
    return results.find(r => r.operationId === operationId)?.data || [];
  }

  /**
   * Extracts version information from proxy or tape servers data
   * @param serversData Array of server data objects
   * @returns Version string or null if no valid versions found
   */
  private extractVersionInfo(serversData: any[]): string | null {
    if (!serversData || serversData.length === 0) {
      return null;
    }

    // Filter servers with valid versions
    const serversWithVersion = serversData.filter(server =>
      server.version && server.version !== "Unknown" && server.version.trim() !== ""
    );

    if (serversWithVersion.length === 0) {
      return null;
    }

    // If all servers have the same version, return just one version
    const uniqueVersions = new Set(serversWithVersion.map(server => server.version));
    if (uniqueVersions.size === 1) {
      return serversWithVersion[0].version;
    }

    // Otherwise, return a comma-separated list of versions
    return Array.from(uniqueVersions).join(", ");
  }

  // Retrieves and processes repository data for a given server
  // @param results Results from the API
  // @param backupServerId Server ID
  // @returns Processed repository data

  /**
   * Retrieves and processes repository data for a given server
   * @param results Results from the API
   * @param backupServerId Server ID
   * @returns Processed repository data
   */
  private getRepositoriesForServer(results: { operationId: string; data: any[] }[], backupServerId: number): any[] {
    // List of operations for repositories
    const repoOperations = [
      "Vbr_GetBackupRepositories",
      "Vbr_GetScaleOutRepositories",
      "Vbr_GetObjectStorages"
    ];

    return repoOperations
      .flatMap(operationId => {
        const data = this.getDataForOperation(results, operationId);
        if (!data || data.length === 0) {
          this.logger.debug(`No data for operation: ${operationId}`, 1);
          return [];
        }

        // Getting the subsystem name from operationId
        const modelName = this.getModelNameFromOperationId(operationId).toLowerCase(); //"backuprepositoryinfo";

        // Adding the subsystem to each item
        return data
          .filter(repo => repo.backupServerId === backupServerId)
          .map((repo: IRepository) => {
            // Creating a new instance with the added subsystem and item_id
            return {
              ...repo,
              subsystem: modelName,
              item_id: `${this.hostcfgId}_${repo.backupServerId}_${repo.getUId()}`
            };
          });
      });
  }

  /**
   * Retrieves all triggered alarms (filtered by status 'Error' at API level).
   */
  private getAlarmsForServer(results: { operationId: string; data: any[] }[]): any[] {
    // Getting all alarms
    const alarmsData = this.getDataForOperation(results, "VbrAlarms_GetTriggeredAlarms");

    if (!alarmsData || alarmsData.length === 0) {
      return [];
    }

    // Iterate over alarms to assign objectName and objectType from alarmAssignment
    alarmsData.forEach(alarm => {
      if (alarm.alarmAssignment?.objectName && alarm.alarmAssignment?.objectType) {
        alarm.objectName = `${alarm.alarmAssignment.objectName} (${alarm.alarmAssignment.objectType})`;
      } else if (alarm.alarmAssignment?.objectName) { // Fallback if only objectName is present
        alarm.objectName = alarm.alarmAssignment.objectName;
      }
    });

    // Alarms are already filtered by status 'Error' at API level via schemaMapping.
    return alarmsData;
  }

  // Retrieves and processes job data for a given server
  // @param results Results from the API
  // @param backupServerId Server ID
  // @returns Processed job data

  /**
   * Retrieves and processes job data for a given server
   * @param results Results from the API
   * @param backupServerId Server ID
   * @returns Processed job data
   */
  private getJobsForServer(results: { operationId: string; data: any[] }[], backupServerId: number): any[] {
    return results
      .filter(r => r.operationId.startsWith("VbrJobs_"))
      .flatMap(r => {
        const modelName = this.getModelNameFromOperationId(r.operationId).toLowerCase();
        return r.data.map((job: IBackupJob) => {
          try {
            return {
              ...job,
              subsystem: modelName,
              item_id: job.getJobId()
            };
          } catch (error) {
            this.logger.error(`Error getting job ID in getJobsForServer for job ${job.name || 'Unknown'}: ${error.message}`);
            // Return job without item_id (will be filtered out later if needed)
            return null;
          }
        }).filter(job => job !== null);
      })
      .filter(job => job.backupServerId === backupServerId);
  }

}

