/**
 * VeeamBR Configuration Manager
 * Generates configuration data for all components
 */

import { VeeamBRCollectedData, ArchitectureConfig } from '../Types';
import { JobHandler } from '../handlers/JobHandler';
import { RepositoryHandler } from '../handlers/RepositoryHandler';
import { ProxyHandler } from '../handlers/ProxyHandler';
import { ServerHandler } from '../handlers/ServerHandler';
import { BackupHandler } from '../handlers/BackupHandler';
import { ServiceLogger } from '../../ts-modules/ServiceLogger';
import { JobStatus, SessionResult } from '../helpers/StatusMapper';
import { normalizeCapacityMetrics } from '../../shared/helpers/CapacityMetricsHelper';

export class VeeamBRConfigurationManager {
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
   * Initialize all handlers
   */
  private initializeHandlers(): void {
    this.handlers.set('job', new JobHandler());
    this.handlers.set('repository', new RepositoryHandler());
    this.handlers.set('proxy', new ProxyHandler());
    this.handlers.set('managedserver', new ServerHandler());
    this.handlers.set('backup', new BackupHandler());
  }

  /**
   * Generate configuration for all components
   */
  public generateConfiguration(data: VeeamBRCollectedData): Record<string, any> {
    const result: Record<string, any> = {};
    const hostcfgId = this.config.hostcfg_id;
    const timestamp = Math.floor(Date.now() / 1000);

    this.logger?.debug('[Configuration] Starting configuration generation...', 2);
    this.logger?.debug(`[Configuration] Input data: jobs=${data.jobs?.length || 0}, jobStates=${data.jobStates?.length || 0}, repositories=${data.repositories?.length || 0}, repoStates=${data.repositoryStates?.length || 0}, proxies=${data.proxies?.length || 0}, backups=${data.backups?.length || 0}`, 2);

    // Add device-level configuration
    result[hostcfgId] = this.generateDeviceConfiguration(data, timestamp);
    this.logger?.debug(`[Configuration] Device configuration generated with ${Object.keys(result[hostcfgId]).length} properties`, 2);

    // Process each handler
    for (const [handlerType, handler] of this.handlers.entries()) {
      try {
        if (!handler.generateConfiguration) {
          this.logger?.debug(`[Configuration] Handler '${handlerType}' has no generateConfiguration method, skipping`, 3);
          continue;
        }

        if (!handler.canHandle(data)) {
          this.logger?.debug(`[Configuration] Handler '${handlerType}' cannot handle current data, skipping`, 3);
          continue;
        }

        this.logger?.debug(`[Configuration] Processing handler '${handlerType}'...`, 2);
        const config = handler.generateConfiguration(data, hostcfgId, timestamp);

        if (config && Object.keys(config).length > 0) {
          const itemCount = Object.keys(config).length;
          Object.assign(result, this.normalizeConfigurationValues(config));
          this.logger?.debug(`[Configuration] Handler '${handlerType}' generated ${itemCount} configuration items`, 2);
        } else {
          this.logger?.debug(`[Configuration] Handler '${handlerType}' returned no configuration items`, 2);
        }

      } catch (error: any) {
        this.logger?.error(`[Configuration] Error in handler '${handlerType}': ${error.message}`);
      }
    }

    this.logger?.debug(`[Configuration] Total configuration items: ${Object.keys(result).length}`, 2);
    return result;
  }

  /**
   * Ensure complex property values are serialized before sending to metrics-server.
   * item_properties.property_value is varchar, so objects/arrays must be valid JSON strings.
   */
  private normalizeConfigurationValues(config: Record<string, any>): Record<string, any> {
    const normalized: Record<string, any> = {};

    for (const [itemId, properties] of Object.entries(config)) {
      if (!properties || typeof properties !== 'object' || Array.isArray(properties)) {
        normalized[itemId] = properties;
        continue;
      }

      const normalizedProperties: Record<string, any> = {};
      for (const [propertyName, propertyValue] of Object.entries(properties)) {
        if (propertyValue === null || propertyValue === undefined) {
          normalizedProperties[propertyName] = propertyValue;
          continue;
        }

        if (typeof propertyValue === 'object') {
          try {
            normalizedProperties[propertyName] = JSON.stringify(propertyValue);
          } catch {
            normalizedProperties[propertyName] = String(propertyValue);
          }
          continue;
        }

        normalizedProperties[propertyName] = propertyValue;
      }

      normalized[itemId] = normalizedProperties;
    }

    return normalized;
  }

  /**
   * Generate device-level configuration
   */
  private generateDeviceConfiguration(data: VeeamBRCollectedData, timestamp: number): Record<string, any> {
    // Server metadata (name, version, platform, database, VBR id, registration)
    // comes from /api/v1/serverInfo, which is Admin-only and intentionally not
    // collected. Only operational counts available to the Backup Viewer role
    // are reported here.

    // Count totals
    const jobsTotal = data.jobs?.length || data.jobStates?.length || 0;
    const repositoriesTotal = data.repositories?.length || data.repositoryStates?.length || 0;
    const proxiesTotal = data.proxies?.length || data.proxyStates?.length || 0;
    const managedServersTotal = data.managedServers?.length || 0;
    const backupsTotal = data.backups?.length || 0;

    // Calculate capacity totals from repositories (convert GB to bytes).
    // Normalize each state first so inconsistent API data cannot push totals negative.
    const GB_IN_BYTES = 1024 * 1024 * 1024;
    let totalCapacityBytes = 0;
    let totalUsedBytes = 0;

    const repoStates = data.repositoryStates || [];
    for (const state of repoStates) {
      const stateCapacity = normalizeCapacityMetrics({
        total: (state.capacityGB || 0) * GB_IN_BYTES,
        used: (state.usedSpaceGB || 0) * GB_IN_BYTES,
        free: (state.freeGB || 0) * GB_IN_BYTES
      });
      totalCapacityBytes += stateCapacity.capacity_total;
      totalUsedBytes += stateCapacity.capacity_used;
    }

    const deviceCapacity = normalizeCapacityMetrics({
      total: totalCapacityBytes,
      used: totalUsedBytes
    });

    // Count job statuses
    let jobsRunning = 0;
    let jobsSuccess = 0;
    let jobsWarning = 0;
    let jobsFailed = 0;

    const jobStates = data.jobStates || [];
    for (const state of jobStates) {
      const status = (state.status || '').toLowerCase();
      const lastResult = (state.lastResult || '').toLowerCase();
      
      // Count by operational status
      if (status === JobStatus.RUNNING) jobsRunning++;
      
      // Count by last result
      if (lastResult === SessionResult.SUCCESS || lastResult === SessionResult.NONE) jobsSuccess++;
      else if (lastResult === SessionResult.WARNING) jobsWarning++;
      else if (lastResult === SessionResult.FAILED) jobsFailed++;
    }

    // Count proxy statuses (using isOnline boolean from ProxyStateModel)
    let proxiesOnline = 0;
    const proxyStates = data.proxyStates || [];
    for (const state of proxyStates) {
      if (state.isOnline) {
        proxiesOnline++;
      }
    }

    return {
      // Counts
      jobs_total: jobsTotal,
      jobs_running: jobsRunning,
      jobs_success: jobsSuccess,
      jobs_warning: jobsWarning,
      jobs_failed: jobsFailed,

      repositories_total: repositoriesTotal,
      capacity_total_bytes: deviceCapacity.capacity_total,
      capacity_used_bytes: deviceCapacity.capacity_used,
      capacity_free_bytes: deviceCapacity.capacity_free,
      capacity_used_percent: deviceCapacity.capacity_used_percent,

      proxies_total: proxiesTotal,
      proxies_online: proxiesOnline,

      managed_servers_total: managedServersTotal,
      backups_total: backupsTotal,

      timestamp
    };
  }
}
