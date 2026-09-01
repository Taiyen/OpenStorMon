/**
 * VeeamBR Performance Manager
 * Generates performance metrics for all components
 */

import { VeeamBRCollectedData, ArchitectureConfig } from '../Types';
import { JobHandler } from '../handlers/JobHandler';
import { RepositoryHandler } from '../handlers/RepositoryHandler';
import { BackupHandler } from '../handlers/BackupHandler';
import { ByteParser } from '../helpers/ByteParser';
import { ServiceLogger } from '../../ts-modules/ServiceLogger';
import { JobStatus, SessionResult, isJobActive } from '../helpers/StatusMapper';
import { normalizeCapacityMetrics } from '../../shared/helpers/CapacityMetricsHelper';

// Note: ProxyHandler and ServerHandler do not have performance metrics
// Proxy/Server status is handled by health status only

export class VeeamBRPerformanceManager {
  private config: ArchitectureConfig;
  private handlers: Map<string, any>;
  private logger?: ServiceLogger;

  constructor(config: ArchitectureConfig, logger?: ServiceLogger) {
    this.config = config;
    this.logger = logger;
    this.handlers = new Map();
    this.initializeHandlers();
  }

  /**
   * Initialize handlers that have performance metrics
   * Note: Proxy and ManagedServer do not have performance metrics (status only via health)
   */
  private initializeHandlers(): void {
    this.handlers.set('job', new JobHandler());
    this.handlers.set('repository', new RepositoryHandler());
    this.handlers.set('backup', new BackupHandler());
  }

  /**
   * Generate performance metrics for all components
   * Returns structure: { veeambr: { subsystem: { item_id: { timestamp: { metrics } } } } }
   */
  public generatePerformance(data: VeeamBRCollectedData): Record<string, any> {
    const timestamp = Math.floor(Date.now() / 1000);
    const hostcfgId = this.config.hostcfg_id;
    const performance: Record<string, any> = { veeambr: {} };

    this.logger?.debug('[Performance] Starting performance metrics generation...', 2);
    this.logger?.debug(`[Performance] Input data: jobs=${data.jobs?.length || 0}, jobStates=${data.jobStates?.length || 0}, repositories=${data.repositories?.length || 0}, repoStates=${data.repositoryStates?.length || 0}, proxies=${data.proxies?.length || 0}, sessions=${data.sessions?.length || 0}`, 2);

    // Add device-level metrics
    const deviceMetrics = this.generateDeviceMetrics(data, timestamp);
    performance.veeambr['device'] = {
      [hostcfgId]: {
        [timestamp.toString()]: deviceMetrics
      }
    };
    this.logger?.debug(`[Performance] Device metrics: jobs_total=${deviceMetrics.jobs_total}, jobs_running=${deviceMetrics.jobs_running}, jobs_active=${deviceMetrics.jobs_active}, jobs_success=${deviceMetrics.jobs_success}, jobs_fail=${deviceMetrics.jobs_fail}, repos=${deviceMetrics.repositories_total}, capacity_used=${deviceMetrics.capacity_used_percent}%`, 2);

    // Process each handler
    for (const [handlerType, handler] of this.handlers.entries()) {
      try {
        if (!handler.generatePerformance) {
          this.logger?.debug(`[Performance] Handler '${handlerType}' has no generatePerformance method, skipping`, 3);
          continue;
        }

        if (!handler.canHandle(data)) {
          this.logger?.debug(`[Performance] Handler '${handlerType}' cannot handle current data, skipping`, 3);
          continue;
        }

        this.logger?.debug(`[Performance] Processing handler '${handlerType}'...`, 2);
        const metrics = handler.generatePerformance(data, hostcfgId, timestamp);

        if (metrics && Object.keys(metrics).length > 0) {
          // Job handler returns { jobType: { item_id: {...} } }
          // We need to flatten it
          if (handlerType === 'job') {
            let jobMetricsCount = 0;
            for (const [jobType, jobMetrics] of Object.entries(metrics)) {
              performance.veeambr[jobType] = jobMetrics;
              jobMetricsCount += Object.keys(jobMetrics as object).length;
            }
            this.logger?.debug(`[Performance] Handler '${handlerType}' generated ${Object.keys(metrics).length} job types with ${jobMetricsCount} total metrics`, 2);
          } else {
            // Normal handling for other subsystems
            let subsystemMetricsCount = 0;
            for (const [subsystem, subsystemMetrics] of Object.entries(metrics)) {
              performance.veeambr[subsystem] = subsystemMetrics;
              subsystemMetricsCount += Object.keys(subsystemMetrics as object).length;
            }
            this.logger?.debug(`[Performance] Handler '${handlerType}' generated ${Object.keys(metrics).length} subsystems with ${subsystemMetricsCount} total metrics`, 2);
          }
        } else {
          this.logger?.debug(`[Performance] Handler '${handlerType}' returned no metrics`, 2);
        }

      } catch (error: any) {
        this.logger?.error(`[Performance] Error in handler '${handlerType}': ${error.message}`);
      }
    }

    // Log summary
    const subsystems = Object.keys(performance.veeambr);
    this.logger?.debug(`[Performance] Total subsystems: ${subsystems.length} (${subsystems.join(', ')})`, 2);
    return performance;
  }

  /**
   * Generate device-level aggregated metrics
   *
   * Important distinction (from Swagger):
   * - EJobStatus (status field): Running, Starting, Stopping, Stopped, Enabled, Disabled, Inactive
   * - ESessionResult (lastResult field): None, Success, Warning, Failed
   */
  private generateDeviceMetrics(data: VeeamBRCollectedData, timestamp: number): Record<string, any> {
    // Count totals
    const jobsTotal = data.jobs?.length || data.jobStates?.length || 0;
    //const repositoriesTotal = data.repositories?.length || data.repositoryStates?.length || 0;

    // Calculate capacity totals from repositories. Normalize each state first
    // so a single repo with inconsistent API data cannot push totals negative.
    let totalCapacityBytes = 0;
    let totalUsedBytes = 0;

    const repoStates = data.repositoryStates || [];
    for (const state of repoStates) {
      const stateCapacity = normalizeCapacityMetrics({
        total: ByteParser.gbToBytes(state.capacityGB),
        used: ByteParser.gbToBytes(state.usedSpaceGB),
        free: ByteParser.gbToBytes(state.freeGB)
      });
      totalCapacityBytes += stateCapacity.capacity_total;
      totalUsedBytes += stateCapacity.capacity_used;
    }

    const deviceCapacity = normalizeCapacityMetrics({
      total: totalCapacityBytes,
      used: totalUsedBytes
    });

    // Count job operational status (EJobStatus)
    let jobsRunning = 0;
    let jobsActive = 0;

    // Count job results (ESessionResult - from lastResult field)
    let jobsSuccess = 0;
    let jobsWarning = 0;
    let jobsFailed = 0;
    let jobsNone = 0;

    const jobStates = data.jobStates || [];
    for (const state of jobStates) {
      // Operational status (EJobStatus)
      const status = state.status || '';
      if (isJobActive(status)) {
        jobsActive++;
        if (status.toLowerCase() === JobStatus.RUNNING) jobsRunning++;
      }

      // Last run result (ESessionResult)
      const lastResult = (state.lastResult || '').toLowerCase();
      if (lastResult === SessionResult.SUCCESS) jobsSuccess++;
      else if (lastResult === SessionResult.WARNING) jobsWarning++;
      else if (lastResult === SessionResult.FAILED) jobsFailed++;
      else if (lastResult === SessionResult.NONE || lastResult === '') jobsNone++;
    }

    // Aggregate transferred data from jobStates sessionProgress
    // sessionProgress.transferredSize contains data transferred after compression/dedup
    let jobsTransferred = 0;
    for (const state of jobStates) {
      jobsTransferred += state.sessionProgress?.transferredSize || 0;
    }

    return {
      // Job operational status metrics (EJobStatus)
      jobs_total: jobsTotal,
      jobs_running: jobsRunning,
      jobs_active: jobsActive,

      // Job result metrics (ESessionResult)
      jobs_unknown: 0,  // Would need to track unknown results
      jobs_none: jobsNone,
      jobs_success: jobsSuccess,
      jobs_warning: jobsWarning,
      jobs_fail: jobsFailed,

      // Repository/Capacity metrics
      //repositories_total: repositoriesTotal,
      capacity_total: deviceCapacity.capacity_total,
      capacity_used: deviceCapacity.capacity_used,
      capacity_free: deviceCapacity.capacity_free,
      capacity_used_percent: deviceCapacity.capacity_used_percent,

      // Transferred data from job sessions
      jobs_transferred: jobsTransferred
    };
  }
}
