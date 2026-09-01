/**
 * VeeamBR Collector - Orchestrator for data collection
 * Veeam Backup & Replication v13 REST API
 */

import { ServiceLogger } from "../ts-modules/ServiceLogger";
import { ServiceClient, FileType } from "../ts-modules/ServiceClient";
import { UtilityFunctions } from "../ts-modules/UtilityFunctions";
import {
  TaskInfo,
  VeeamBRCollectedData,
  AuthHeaders
} from './Types';
import { VeeamBREndpoints } from './VeeamBREndpoints';
import { VeeamBRHttpClient } from './helpers/VeeamBRHttpClient';

// Import managers
import { VeeamBRArchitectureManager } from './managers/VeeamBRArchitectureManager';
import { VeeamBRConfigurationManager } from './managers/VeeamBRConfigurationManager';
import { VeeamBRPerformanceManager } from './managers/VeeamBRPerformanceManager';
import { VeeamBRHealthManager } from './managers/VeeamBRHealthManager';

/**
 * VeeamBRCollector
 * Orchestrates data collection from Veeam B&R REST API
 */
export class VeeamBRCollector {
  protected config: TaskInfo['data'];
  protected logger: ServiceLogger;
  protected serviceClient: ServiceClient;
  protected taskInfo: TaskInfo;
  protected hostcfgId: string;
  protected httpClient: VeeamBRHttpClient;

  // Managers
  protected architectureManager: VeeamBRArchitectureManager;
  protected configurationManager: VeeamBRConfigurationManager;
  protected performanceManager: VeeamBRPerformanceManager;
  protected healthManager: VeeamBRHealthManager;

  constructor(taskInfo: TaskInfo, serviceClient: ServiceClient, logger: ServiceLogger) {
    this.taskInfo = taskInfo;
    this.config = taskInfo.data;
    this.serviceClient = serviceClient;
    this.logger = logger;
    this.hostcfgId = taskInfo.data.hostcfg_id;

    // Initialize shared HTTP client
    this.httpClient = new VeeamBRHttpClient({
      hostname: this.config.host,
      port: this.config.apiPort || VeeamBREndpoints.DEFAULT_PORT,
      username: this.config.apiUsername,
      password: this.config.apiPassword,
      timeout: this.config.timeout
    }, logger);

    // Initialize managers with logger for detailed debugging
    const managerConfig = {
      hostcfg_id: this.config.hostcfg_id,
      hostalias: this.config.hostalias,
      microservice: this.config.microservice
    };

    this.architectureManager = new VeeamBRArchitectureManager(managerConfig, logger);
    this.configurationManager = new VeeamBRConfigurationManager(managerConfig, logger);
    this.performanceManager = new VeeamBRPerformanceManager(managerConfig, logger);
    this.healthManager = new VeeamBRHealthManager(managerConfig, logger);

    this.logger.debug(`Initialized VeeamBRCollector with baseUrl: ${this.httpClient.baseUrl}`, 2);
  }

  /**
   * Get API URL (for compatibility)
   */
  protected get apiUrl(): string {
    return this.httpClient.baseUrl;
  }

  /**
   * Get access token (for compatibility)
   */
  protected get accessToken(): string | undefined {
    return this.httpClient.token;
  }

  /**
   * Get auth headers (for compatibility)
   */
  protected get authHeaders(): AuthHeaders | undefined {
    return this.httpClient.authHeaders;
  }

  /**
   * Authenticate with OAuth 2.0
   */
  async authenticate(): Promise<void> {
    await this.httpClient.authenticate();
  }

  /**
   * Logout from API
   */
  async logout(): Promise<void> {
    await this.httpClient.logout();
  }

  /**
   * Make authenticated API request
   */
  protected async makeRequest(endpoint: string, method: string = 'GET', body?: any): Promise<any> {
    return this.httpClient.apiRequest(endpoint, method, body);
  }

  /**
   * Fetch data from endpoint with pagination
   */
  protected async fetchPaginated(endpoint: string, limit: number = 500): Promise<any[]> {
    const allItems: any[] = [];
    let skip = 0;
    let hasMore = true;

    while (hasMore) {
      try {
        const paginatedEndpoint = VeeamBREndpoints.buildUrl(endpoint, { skip, limit });
        const response = await this.makeRequest(paginatedEndpoint);

        // Handle different response structures
        let items: any[] = [];
        if (response.data && Array.isArray(response.data)) {
          items = response.data;
        } else if (Array.isArray(response)) {
          items = response;
        } else if (response.pagination && response.data) {
          items = response.data;
        }

        allItems.push(...items);

        // Check if there are more items
        if (items.length < limit) {
          hasMore = false;
        } else {
          skip += limit;
        }

        // Safety limit to prevent infinite loops
        if (allItems.length > 10000) {
          this.logger.debug(`Reached safety limit of 10000 items for ${endpoint}`, 1);
          hasMore = false;
        }

      } catch (error: any) {
        this.logger.error(`Failed to fetch ${endpoint}: ${error.message}`);
        hasMore = false;
      }
    }

    return allItems;
  }

  /**
   * Collect all data from Veeam B&R API
   */
  async collectData(): Promise<VeeamBRCollectedData> {
    this.logger.debug('Starting data collection...', 1);

    const data: VeeamBRCollectedData = {
      collectionTimestamp: new Date().toISOString()
    };

    // Note: /api/v1/serverInfo is intentionally NOT fetched. It requires the
    // Veeam Backup Administrator role; XorMon monitors using the Backup Viewer
    // role and only calls Viewer-safe endpoints.

    // 1. Get Jobs (parallel fetch of jobs and job states)
    this.logger.debug('Fetching jobs...', 1);
    try {
      const [jobs, jobStates] = await Promise.all([
        this.fetchPaginated(VeeamBREndpoints.jobs()),
        this.fetchPaginated(VeeamBREndpoints.jobStates())
      ]);
      data.jobs = jobs;
      data.jobStates = jobStates;
      this.logger.debug(`[Jobs] Found ${jobs.length} jobs, ${jobStates.length} job states`, 2);
      this.logger.debug(`[Jobs] Jobs: ${JSON.stringify(jobs)}`);
      this.logger.debug(`[Jobs] Jobs: ${JSON.stringify(jobStates)}`);

      // Log job types distribution
      if (jobs.length > 0) {
        const jobTypes: Record<string, number> = {};
        for (const job of jobs) {
          const type = job.type || 'unknown';
          jobTypes[type] = (jobTypes[type] || 0) + 1;
        }
        this.logger.debug(`[Jobs] Types distribution: ${Object.entries(jobTypes).map(([k, v]) => `${k}=${v}`).join(', ')}`, 2);
      }

      // Log job states distribution
      if (jobStates.length > 0) {
        const statuses: Record<string, number> = {};
        for (const state of jobStates) {
          const status = state.status || 'unknown';
          statuses[status] = (statuses[status] || 0) + 1;
        }
        this.logger.debug(`[Jobs] Status distribution: ${Object.entries(statuses).map(([k, v]) => `${k}=${v}`).join(', ')}`, 2);
      }
    } catch (error: any) {
      this.logger.error(`Failed to fetch jobs: ${error.message}`);
      data.jobs = [];
      data.jobStates = [];
    }

    // 3. Get Sessions (last 100)
    this.logger.debug('Fetching sessions...', 1);
    try {
      data.sessions = await this.fetchPaginated(VeeamBREndpoints.sessions(), 100);
      this.logger.debug(`[Sessions] Found ${data.sessions.length} sessions`, 2);

      // Log session results distribution
      if (data.sessions.length > 0) {
        const results: Record<string, number> = {};
        for (const session of data.sessions) {
          const resultObj = session.result;
          const result = String(typeof resultObj === 'object' && resultObj?.result ? resultObj.result : (resultObj || 'unknown'));
          results[result] = (results[result] || 0) + 1;
        }
        this.logger.debug(`[Sessions] Results distribution: ${Object.entries(results).map(([k, v]) => `${k}=${v}`).join(', ')}`, 2);
      }
    } catch (error: any) {
      this.logger.debug(`Failed to fetch sessions: ${error.message}`, 1);
      data.sessions = [];
    }

    // 4. Get Repositories (parallel fetch)
    this.logger.debug('Fetching repositories...', 1);
    try {
      const [repositories, repositoryStates, scaleOutRepositories] = await Promise.all([
        this.fetchPaginated(VeeamBREndpoints.repositories()),
        this.fetchPaginated(VeeamBREndpoints.repositoryStates()),
        this.fetchPaginated(VeeamBREndpoints.scaleOutRepositories())
      ]);
      data.repositories = repositories;
      data.repositoryStates = repositoryStates;
      data.scaleOutRepositories = scaleOutRepositories;
      this.logger.debug(`[Repositories] Found ${repositories.length} repositories, ${repositoryStates.length} states, ${scaleOutRepositories.length} scale-out repos`, 2);

      // Log capacity summary
      if (repositoryStates.length > 0) {
        let totalCapacity = 0, totalUsed = 0, totalFree = 0;
        for (const state of repositoryStates) {
          totalCapacity += state.capacityGB || 0;
          totalUsed += state.usedSpaceGB || 0;
          totalFree += state.freeGB || 0;
        }
        const usedPercent = totalCapacity > 0 ? Math.round((totalUsed / totalCapacity) * 100) : 0;
        this.logger.debug(`[Repositories] Total capacity: ${totalCapacity.toFixed(1)} GB, used: ${totalUsed.toFixed(1)} GB (${usedPercent}%), free: ${totalFree.toFixed(1)} GB`, 2);
      }
    } catch (error: any) {
      this.logger.error(`Failed to fetch repositories: ${error.message}`);
      data.repositories = [];
      data.repositoryStates = [];
      data.scaleOutRepositories = [];
    }

    // 5. Get Infrastructure (parallel fetch)
    this.logger.debug('Fetching infrastructure...', 1);
    try {
      const [proxies, proxyStates, managedServers] = await Promise.all([
        this.fetchPaginated(VeeamBREndpoints.proxies()),
        this.fetchPaginated(VeeamBREndpoints.proxyStates()),
        this.fetchPaginated(VeeamBREndpoints.managedServers())
      ]);
      data.proxies = proxies;
      data.proxyStates = proxyStates;
      data.managedServers = managedServers;
      this.logger.debug(`[Infrastructure] Found ${proxies.length} proxies, ${proxyStates.length} proxy states, ${managedServers.length} managed servers`, 2);

      // Log proxy status distribution
      if (proxyStates.length > 0) {
        const statuses: Record<string, number> = {};
        for (const state of proxyStates) {
          const status = state.status || 'unknown';
          statuses[status] = (statuses[status] || 0) + 1;
        }
        this.logger.debug(`[Infrastructure] Proxy status: ${Object.entries(statuses).map(([k, v]) => `${k}=${v}`).join(', ')}`, 2);
      }

      // Log managed server types
      if (managedServers.length > 0) {
        const types: Record<string, number> = {};
        for (const server of managedServers) {
          const type = server.type || 'unknown';
          types[type] = (types[type] || 0) + 1;
        }
        this.logger.debug(`[Infrastructure] Server types: ${Object.entries(types).map(([k, v]) => `${k}=${v}`).join(', ')}`, 2);
      }
    } catch (error: any) {
      this.logger.error(`Failed to fetch infrastructure: ${error.message}`);
      data.proxies = [];
      data.proxyStates = [];
      data.managedServers = [];
    }

    // 6. Get Backups (parallel fetch)
    this.logger.debug('Fetching backups...', 1);
    try {
      const [backups, backupObjects] = await Promise.all([
        this.fetchPaginated(VeeamBREndpoints.backups()),
        this.fetchPaginated(VeeamBREndpoints.backupObjects())
      ]);
      data.backups = backups;
      data.backupObjects = backupObjects;
      this.logger.debug(`[Backups] Found ${backups.length} backups, ${backupObjects.length} backup objects`, 2);

      // Log backup types distribution
      if (backups.length > 0) {
        const types: Record<string, number> = {};
        for (const backup of backups) {
          const type = backup.jobType || backup.platformName || 'unknown';
          types[type] = (types[type] || 0) + 1;
        }
        this.logger.debug(`[Backups] Types: ${Object.entries(types).map(([k, v]) => `${k}=${v}`).join(', ')}`, 2);
      }
    } catch (error: any) {
      this.logger.debug(`Failed to fetch backups: ${error.message}`, 1);
      data.backups = [];
      data.backupObjects = [];
    }

    // Summary
    this.logger.debug('=== Data Collection Summary ===', 1);
    this.logger.debug(`Jobs: ${data.jobs?.length || 0}, States: ${data.jobStates?.length || 0}`, 1);
    this.logger.debug(`Sessions: ${data.sessions?.length || 0}`, 1);
    this.logger.debug(`Repositories: ${data.repositories?.length || 0}, States: ${data.repositoryStates?.length || 0}, ScaleOut: ${data.scaleOutRepositories?.length || 0}`, 1);
    this.logger.debug(`Proxies: ${data.proxies?.length || 0}, States: ${data.proxyStates?.length || 0}`, 1);
    this.logger.debug(`Managed Servers: ${data.managedServers?.length || 0}`, 1);
    this.logger.debug(`Backups: ${data.backups?.length || 0}, Objects: ${data.backupObjects?.length || 0}`, 1);
    this.logger.debug('Data collection completed', 1);
    return data;
  }

  /**
   * Generate architecture using ArchitectureManager
   */
  generateArchitecture(data: VeeamBRCollectedData): any[] {
    this.logger.debug('Generating architecture...', 1);
    return this.architectureManager.buildArchitecture(data);
  }

  /**
   * Save architecture to database
   */
  async saveArchitecture(architecture: any[]): Promise<any> {
    if (!architecture || architecture.length === 0) {
      this.logger.debug('No architecture data to save', 1);
      return { statusCode: 200 };
    }

    this.logger.debug(`Saving architecture: ${architecture.length} items`, 1);

    const result = await this.serviceClient.saveArchitecture(architecture);
    if (UtilityFunctions.isSuccessStatusCode(result.statusCode)) {
      this.logger.debug(`Architecture saved successfully: ${architecture.length} items`, 1);
    } else {
      this.logger.error(`Failed to save architecture: ${result.message || result.error}`);
    }
    return result;
  }

  /**
   * Generate configuration using ConfigurationManager
   */
  generateConfiguration(data: VeeamBRCollectedData): Record<string, any> {
    this.logger.debug('Generating configuration...', 1);
    return this.configurationManager.generateConfiguration(data);
  }

  /**
   * Save configuration to database
   * @returns Result with statusCode indicating success/failure
   */
  async saveConfiguration(configuration: Record<string, any>): Promise<any> {
    if (!configuration || Object.keys(configuration).length === 0) {
      this.logger.debug('No configuration data to save', 1);
      return { statusCode: 200 };
    }

    this.logger.debug(`Saving configuration: ${Object.keys(configuration).length} items`, 1);

    const result = await this.serviceClient.saveConfJSON(configuration, FileType.CONF);
    if (UtilityFunctions.isSuccessStatusCode(result.statusCode)) {
      this.logger.debug(`Configuration saved to database`, 1);
    } else {
      this.logger.error(`Failed to save configuration: ${result.message || result.error}`);
    }
    return result;
  }

  /**
   * Generate performance metrics using PerformanceManager
   */
  generatePerformance(data: VeeamBRCollectedData): Record<string, any> {
    this.logger.debug('Generating performance metrics...', 1);
    return this.performanceManager.generatePerformance(data);
  }

  /**
   * Save performance to database
   * @returns Result with statusCode indicating success/failure
   */
  async savePerformance(performance: Record<string, any>): Promise<any> {
    if (!performance || Object.keys(performance).length === 0) {
      this.logger.debug('No performance data to save', 1);
      return { statusCode: 200 };
    }

    this.logger.debug(`Saving performance metrics: ${Object.keys(performance).length} items`, 1);

    const result = await this.serviceClient.saveJSON2(performance);
    if (UtilityFunctions.isSuccessStatusCode(result.statusCode)) {
      this.logger.debug('Performance saved to database', 1);
    } else {
      this.logger.error(`Failed to save performance: ${result.message || result.error}`);
    }
    return result;
  }

  /**
   * Generate health status using HealthManager
   */
  generateHealthStatus(data: VeeamBRCollectedData): any {
    this.logger.debug('Generating health status...', 1);
    return this.healthManager.generateHealthStatus(data);
  }

  /**
   * Save health status to database
   */
  async saveHealthStatus(healthStatus: any): Promise<void> {
    if (!healthStatus) {
      this.logger.debug('No health status data to save', 1);
      return;
    }

    this.logger.debug('Saving health status...', 1);

    // Collect child health items for saveStatus
    const statusItems: any[] = [];
    const flatChildHealth: Record<string, any> = {};

    // Save child-level health status (configuration table)
    if (healthStatus.childHealth && Object.keys(healthStatus.childHealth).length > 0) {
      for (const [subsystem, items] of Object.entries(healthStatus.childHealth)) {
        if (Array.isArray(items)) {
          for (const item of items as any[]) {
            flatChildHealth[item.item_id] = {
              item_id: item.item_id,
              status: item.status,
              status_message: item.data,
              last_check: new Date().toISOString()
            };

            statusItems.push({
              name: item.name,
              item_id: item.item_id,
              label: item.label || item.name,
              status: item.status,
              data: item.data
            });
          }
        }
      }

      if (Object.keys(flatChildHealth).length > 0) {
        const childResult = await this.serviceClient.saveConfJSON(flatChildHealth, FileType.HS);
        if (UtilityFunctions.isSuccessStatusCode(childResult.statusCode)) {
          this.logger.debug(`Child health status saved: ${Object.keys(flatChildHealth).length} items`, 1);
        } else {
          this.logger.error(`Failed to save child health status: ${childResult.message || childResult.error}`);
        }
      }
    }

    // Add device-level health status
    if (healthStatus.deviceHealth) {
      const deviceHealthItem = {
        name: 'Device Health',
        item_id: this.hostcfgId,
        label: this.config.hostalias,
        status: healthStatus.deviceHealth.status,
        data: healthStatus.deviceHealth.message
      };

      statusItems.push(deviceHealthItem);
    }

    // Save all status items
    if (statusItems.length > 0) {
      const deviceResult = await this.serviceClient.saveStatus(statusItems);

      if (UtilityFunctions.isSuccessStatusCode(deviceResult.statusCode)) {
        this.logger.debug(`Status saved successfully: ${statusItems.length} items`, 1);
      } else {
        this.logger.error(`Failed to save status: ${deviceResult.message || deviceResult.error}`);
      }
    }
  }
}
