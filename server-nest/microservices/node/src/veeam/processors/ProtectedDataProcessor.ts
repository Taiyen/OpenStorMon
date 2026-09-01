import { ServiceLogger } from '../../ts-modules/ServiceLogger';
import { ApiServiceHandler } from '../ApiServiceHandler';
import { ProtectedVirtualMachine } from '../api/v2.2/models/ProtectedVirtualMachine';
import { VmBackup } from '../api/v2.2/models/VmBackup';
import { BaseProcessor } from './BaseProcessor';
import { HealthState } from './HealthCalculator';
import { IBackupJob, IRepository } from '../Types';

/**
 * Processor for handling protected data in Veeam Backup & Replication
 * Provides methods for retrieving and processing protected virtual machines and their backups
 */
export class ProtectedDataProcessor extends BaseProcessor {
  private apiHandler: ApiServiceHandler;
  // Cache for jobs and repositories
  private jobsCache: Map<string, IBackupJob> = new Map();
  private repositoriesCache: Map<string, IRepository> = new Map();
  // Cache for API data
  private virtualMachinesCache: ProtectedVirtualMachine[] = [];
  private backupsCache: VmBackup[] = [];
  private computersCache: ProtectedVirtualMachine[] = [];
  private fileSharesCache: ProtectedVirtualMachine[] = [];
  private objectStoragesCache: ProtectedVirtualMachine[] = [];
  private databasesCache: ProtectedVirtualMachine[] = [];

  /**
   * Creates a new instance of ProtectedDataProcessor
   * @param hostcfgId Host configuration ID
   * @param apiHandler ApiServiceHandler instance for API communication
   * @param logger ServiceLogger instance for logging
   */
  constructor(hostcfgId: string, apiHandler: ApiServiceHandler, logger: ServiceLogger) {
    super(hostcfgId, logger);
    this.apiHandler = apiHandler;
  }

  /**
   * Returns processor key for identification in MetricsAggregator
   */
  getProcessorKey(): string {
    return "protectedData";
  }

  /**
   * Checks if this processor supports the given API operation
   * @param operationId API operation ID
   */
  supportsOperation(operationId: string): boolean {
    if (!operationId) return false;

    // We support operations for getting protected VMs and their backups
    // Check various possible operation names
    const isSupported =
      operationId === 'ProtectedDataVbr_GetVirtualMachines' ||
      operationId === 'ProtectedDataVbr_GetVirtualMachinesBackups' ||
      operationId === 'ProtectedDataVbr_GetComputerBackups' ||
      operationId === 'ProtectedDataVbr_GetFileShareBackups' ||
      operationId === 'ProtectedDataVbr_GetObjectStorageBackups' ||
      operationId === 'ProtectedDataVbr_GetDatabaseBackups';

    if (isSupported) {
      this.logger.debug(`ProtectedDataProcessor.supportsOperation: Supporting operation ${operationId}`, 1);
    }

    return isSupported;
  }

  /**
   * Generates configuration data for protected data
   * @param data API data
   * @param operationId API operation ID
   */
  generateConf(data: any[], operationId?: string): Record<string, any> {
    try {
      this.logger.debug(`ProtectedDataProcessor.generateConf: Processing ${data.length} records with operationId: ${operationId}`, 1);

      // Update cache from data
      this.updateCacheFromData(data, operationId);

      // Get statistics from data
      const stats = this.calculateStatistics();
      this.logger.debug(`ProtectedDataProcessor.generateConf: Statistics - VM: ${stats.totalVms}, Backups: ${stats.totalBackups}, Size: ${stats.totalProtectedSizeBytes}`, 1);

      // Group data by backupServerId
      const serversData: Record<string, any> = {};

      // Process virtual machines
      this.virtualMachinesCache.forEach(vm => {
        const serverId = vm.backupServerId ? vm.backupServerId.toString() : 'unknown';
        if (!serversData[serverId]) {
          this.initializeServerData(serversData, serverId);
        }
        serversData[serverId].virtualMachines.push(vm);
        serversData[serverId].statistics.totalVms++;
      });

      // Process backups
      this.backupsCache.forEach(backup => {
        const serverId = backup.backupServerId ? backup.backupServerId.toString() : 'unknown';
        if (!serversData[serverId]) {
          this.initializeServerData(serversData, serverId);
        }
        serversData[serverId].backups.push(backup);
        serversData[serverId].statistics.totalBackups++;
        serversData[serverId].statistics.totalProtectedSizeBytes += backup.totalRestorePointSizeBytes || 0;
      });

      // Add computers
      this.computersCache.forEach(computer => {
        const serverId = computer.backupServerId ? computer.backupServerId.toString() : 'unknown';
        if (!serversData[serverId]) {
          this.initializeServerData(serversData, serverId);
        }
        serversData[serverId].computers.push(computer);
      });

      // Add file shares
      this.fileSharesCache.forEach(share => {
        const serverId = share.backupServerId ? share.backupServerId.toString() : 'unknown';
        if (!serversData[serverId]) {
          this.initializeServerData(serversData, serverId);
        }
        serversData[serverId].fileShares.push(share);
      });

      // Add object storages
      this.objectStoragesCache.forEach(storage => {
        const serverId = storage.backupServerId ? storage.backupServerId.toString() : 'unknown';
        if (!serversData[serverId]) {
          this.initializeServerData(serversData, serverId);
        }
        serversData[serverId].objectStorages.push(storage);
      });

      // Add databases
      this.databasesCache.forEach(database => {
        const serverId = database.backupServerId ? database.backupServerId.toString() : 'unknown';
        if (!serversData[serverId]) {
          this.initializeServerData(serversData, serverId);
        }
        serversData[serverId].databases.push(database);
      });

      // Create final configuration
      const result: Record<string, any> = {};
      Object.keys(serversData).forEach(serverId => {
        const itemId = `${this.hostcfgId}_${serverId}`;
        result[itemId] = {
          conf: {
            protectedData: {
              statistics: serversData[serverId].statistics,
              virtualMachines: serversData[serverId].virtualMachines.map(vm => ({
                id: vm.vmUidInVbr,
                name: vm.name,
                platform: vm.platform,
                parentHostName: vm.parentHostName,
                ipAddresses: vm.ipAddresses,
                usedSourceSizeBytes: vm.usedSourceSizeBytes,
                provisionedSourceSizeBytes: vm.provisionedSourceSizeBytes,
                lastProtectedDate: vm.lastProtectedDate,
                jobUid: vm.jobUid,
                jobName: vm.jobName,
                backupServerId: vm.backupServerId ? vm.backupServerId.toString() : 'unknown',
                backupServerName: vm.backupServerName,
                vmIdInHypervisor: vm.vmIdInHypervisor
              })),
              backups: serversData[serverId].backups.map(backup => ({
                id: backup.backupUid,
                vmId: backup.vmUidInVbr,
                jobUid: backup.jobUid,
                jobName: backup.jobName,
                type: backup.type,
                totalRestorePointSizeBytes: backup.totalRestorePointSizeBytes || backup.backupSize || 0,
                latestRestorePointSizeBytes: backup.latestRestorePointSizeBytes || backup.archiveSize || 0,
                restorePoints: backup.restorePoints,
                lastProtectedDate: backup.lastProtectionDate || backup.lastProtectedDate,
                backupServerId: backup.backupServerId ? backup.backupServerId.toString() : 'unknown',
                backupServerName: backup.backupServerName,
                repository: backup.repository
              })),
              computers: serversData[serverId].computers.map(computer => ({
                id: computer.backupUid,
                name: computer.name,
                computerUidInVbr: computer.computerUidInVbr,
                jobUid: computer.jobUid,
                jobName: computer.jobName,
                jobType: computer.jobType,
                usedSourceSizeBytes: computer.usedSourceSizeBytes,
                provisionedSourceSizeBytes: computer.provisionedSourceSizeBytes,
                totalRestorePointSizeBytes: computer.totalRestorePointSizeBytes,
                latestRestorePointSizeBytes: computer.latestRestorePointSizeBytes,
                restorePoints: computer.restorePoints,
                lastProtectedDate: computer.lastProtectedDate,
                repository: computer.repository,
                backupServerId: computer.backupServerId,
                backupServerName: computer.backupServerName
              })),
              fileShares: serversData[serverId].fileShares.map(share => ({
                id: share.backupUid,
                backupUid: share.backupUid,
                fileShareUidInVbr: share.fileShareUidInVbr,
                jobUid: share.jobUid,
                jobName: share.jobName,
                jobType: share.jobType,
                backupSize: share.backupSize,
                archiveSize: share.archiveSize,
                restorePoints: share.restorePoints,
                lastProtectedDate: share.lastProtectedDate,
                repository: share.repository,
                archiveRepository: share.archiveRepository,
                backupServerId: share.backupServerId ? share.backupServerId.toString() : 'unknown',
                backupServerName: share.backupServerName
              })),
              objectStorages: serversData[serverId].objectStorages.map(storage => ({
                id: storage.backupUid,
                name: storage.storageName || storage.name,
                storageType: storage.storageType || storage.type,
                bucketName: storage.bucketName || storage.bucket,
                lastBackupTime: storage.lastProtectionDate || storage.lastProtectedDate,
                lastBackupSize: storage.latestRestorePointSizeBytes || storage.archiveSize || 0,
                totalBackupSize: storage.totalRestorePointSizeBytes || storage.backupSize || 0,
                status: storage.status || 'Unknown',
                jobUid: storage.jobUid,
                jobName: storage.jobName,
                backupServerId: storage.backupServerId,
                backupServerName: storage.backupServerName,
                repository: storage.repository
              })),
              databases: serversData[serverId].databases.map(database => ({
                id: database.backupUid,
                name: database.databaseName,
                databaseUidInVbr: database.databaseUidInVbr,
                applicationName: database.applicationName,
                applicationPlatform: database.applicationPlatform,
                sessionTasks: database.sessionTasks,
                successSessionTasks: database.successSessionTasks,
                failedSessionTasks: database.failedSessionTasks,
                warningSessiontasks: database.warningSessiontasks,
                lastDatabaseProtectionDate: database.lastDatabaseProtectionDate,
                lastLogProtectionDate: database.lastLogProtectionDate,
                jobUid: database.jobUid,
                jobName: database.jobName,
                backupServerId: database.backupServerId,
                backupServerName: database.backupServerName,
                repository: database.repository
              }))
            }
          }
        };
      });

      this.logger.debug(`ProtectedDataProcessor.generateConf: Result - ${Object.keys(result).length} servers`, 1);
      return result;
    } catch (error) {
      this.logger.error(`Error generating protected data configuration: ${error}`);
      return {};
    }
  }

  /**
   * Initializes data structure for server
   */
  private initializeServerData(serversData: Record<string, any>, serverId: string): void {
    serversData[serverId] = {
      virtualMachines: [],
      backups: [],
      computers: [],
      fileShares: [],
      objectStorages: [],
      databases: [],
      statistics: {
        totalVms: 0,
        totalBackups: 0,
        totalProtectedSizeBytes: 0
      }
    };
  }

  /**
   * Generates architecture for protected data - empty implementation as we don't need architecture
   */
  generateArchitecture(data: any[], modelName: string): any[] {
    // We don't need to generate architecture
    return [];
  }

  /**
   * Generates performance metrics for protected data
   * @param data API data
   * @param timestamp Timestamp
   */
  generatePerf(data: any[], timestamp: number): Record<string, any> {
    return {};
  }

  /**
   * Generates health status for protected data
   * @param data API data
   */
  generateHealthStatus(data: any[]): { state: HealthState } {
    // For protected data we don't need health status, return empty object with HEALTHY state
    return {
      state: HealthState.HEALTHY
    };
  }

  /**
   * Updates cache from API data
   * @param data API data
   * @param operationId API operation ID
   */
  private updateCacheFromData(data: any[], operationId: string): void {
    this.logger.debug(`ProtectedDataProcessor.updateCacheFromData: Processing data for operation ${operationId}`, 1);

    try {
      // Extract actual data from API response
      let itemsToProcess: any[] = [];

      // Process different data formats
      if (data && data.length > 0) {
        const firstItem = data[0];

        // Check if data contains 'items' field
        if (firstItem && firstItem.items && Array.isArray(firstItem.items)) {
          this.logger.debug(`Found structure with 'items', count: ${firstItem.items.length}`, 1);
          itemsToProcess = firstItem.items;
        }
        // Check if data contains 'data' field
        else if (firstItem && firstItem.data && Array.isArray(firstItem.data)) {
          this.logger.debug(`Found structure with 'data', count: ${firstItem.data.length}`, 1);
          itemsToProcess = firstItem.data;
        }
        // If data is directly an array of objects
        else if (Array.isArray(data)) {
          this.logger.debug(`Data is directly an array of objects, count: ${data.length}`, 1);
          itemsToProcess = data;
        }
      }

      if (itemsToProcess.length === 0) {
        this.logger.debug(`No data to process for operation ${operationId}`, 1);
        return;
      }

      this.logger.debug(`Processing ${itemsToProcess.length} items for operation ${operationId}`, 1);

      // Update appropriate cache based on operation type
      switch (operationId) {
        case 'ProtectedDataVbr_GetVirtualMachines':
          this.virtualMachinesCache = this.processVirtualMachineData(itemsToProcess);
          this.logger.debug(`Updated virtualMachines cache: ${this.virtualMachinesCache.length} items`, 1);
          break;
        case 'ProtectedDataVbr_GetVirtualMachinesBackups':
          this.backupsCache = this.processBackupData(itemsToProcess);
          this.logger.debug(`Updated backups cache: ${this.backupsCache.length} items`, 1);
          break;
        case 'ProtectedDataVbr_GetComputerBackups':
          this.computersCache = this.processComputerData(itemsToProcess);
          this.logger.debug(`Updated computers cache: ${this.computersCache.length} items`, 1);
          break;
        case 'ProtectedDataVbr_GetFileShareBackups':
          this.fileSharesCache = this.processFileShareData(itemsToProcess);
          this.logger.debug(`Updated fileShares cache: ${this.fileSharesCache.length} items`, 1);
          break;
        case 'ProtectedDataVbr_GetObjectStorageBackups':
          this.objectStoragesCache = this.processObjectStorageData(itemsToProcess);
          this.logger.debug(`Updated objectStorages cache: ${this.objectStoragesCache.length} items`, 1);
          break;
        case 'ProtectedDataVbr_GetDatabaseBackups':
          this.databasesCache = this.processDatabaseData(itemsToProcess);
          this.logger.debug(`Updated databases cache: ${this.databasesCache.length} items`, 1);
          break;
        default:
          this.logger.debug(`Unknown operation: ${operationId}`, 1);
      }

      this.logger.debug(`Final cache state - VM: ${this.virtualMachinesCache.length}, Backups: ${this.backupsCache.length}, Computers: ${this.computersCache.length}, FileShares: ${this.fileSharesCache.length}, ObjectStorages: ${this.objectStoragesCache.length}, Databases: ${this.databasesCache.length}`, 2);
    } catch (error) {
      this.logger.error(`Error updating cache: ${error}`);
    }
  }

  /**
   * Processes virtual machine data and ensures correct format
   */
  private processVirtualMachineData(data: any[]): any[] {
    this.logger.debug(`ProtectedDataProcessor.processVirtualMachineData: Processing ${data.length} items`, 1);

    if (data.length > 0) {
      this.logger.debug(`VM record structure: ${JSON.stringify(data[0], null, 2)}`, 2);
    }

    return data;
  }

  /**
   * Processes backup data and ensures correct format
   */
  private processBackupData(data: any[]): any[] {
    this.logger.debug(`ProtectedDataProcessor.processBackupData: Processing ${data.length} items`, 1);

    if (data.length > 0) {
      this.logger.debug(`Backup record structure: ${JSON.stringify(data[0], null, 2)}`, 2);
    }

    return data.map(item => ({
      ...item,
      totalRestorePointSizeBytes: item.totalRestorePointSizeBytes || item.backupSize || 0,
      latestRestorePointSizeBytes: item.latestRestorePointSizeBytes || item.archiveSize || 0,
      lastProtectionDate: item.lastProtectionDate || item.lastProtectedDate
    }));
  }

  /**
   * Processes computer data and ensures correct format
   */
  private processComputerData(data: any[]): any[] {
    this.logger.debug(`ProtectedDataProcessor.processComputerData: Processing ${data.length} items`, 1);

    if (data.length > 0) {
      this.logger.debug(`Computer record structure: ${JSON.stringify(data[0], null, 2)}`, 2);
    }

    return data.map(item => ({
      ...item,
      backupUid: item.backupUid,
      name: item.name,
      computerUidInVbr: item.computerUidInVbr,
      jobUid: item.jobUid,
      jobName: item.jobName,
      jobType: item.jobType,
      usedSourceSizeBytes: item.usedSourceSizeBytes,
      provisionedSourceSizeBytes: item.provisionedSourceSizeBytes,
      totalRestorePointSizeBytes: item.totalRestorePointSizeBytes || item.backupSize || 0,
      latestRestorePointSizeBytes: item.latestRestorePointSizeBytes || item.archiveSize || 0,
      restorePoints: item.restorePoints,
      lastProtectedDate: item.lastProtectedDate || item.lastProtectionDate,
      repository: item.repository,
      backupServerId: item.backupServerId,
      backupServerName: item.backupServerName
    }));
  }

  /**
   * Processes file share data and ensures correct format
   */
  private processFileShareData(data: any[]): any[] {
    this.logger.debug(`ProtectedDataProcessor.processFileShareData: Processing ${data.length} items`, 1);

    if (data.length > 0) {
      this.logger.debug(`FileShare record structure: ${JSON.stringify(data[0], null, 2)}`, 2);
    }

    return data.map(item => ({
      ...item,
      backupUid: item.backupUid,
      fileShareUidInVbr: item.fileShareUidInVbr,
      jobUid: item.jobUid,
      jobName: item.jobName,
      jobType: item.jobType,
      backupSize: item.backupSize,
      archiveSize: item.archiveSize,
      restorePoints: item.restorePoints,
      lastProtectedDate: item.lastProtectedDate,
      repository: item.repository,
      archiveRepository: item.archiveRepository,
      backupServerId: item.backupServerId,
      backupServerName: item.backupServerName
    }));
  }

  /**
   * Processes object storage data and ensures correct format
   */
  private processObjectStorageData(data: any[]): any[] {
    this.logger.debug(`ProtectedDataProcessor.processObjectStorageData: Processing ${data.length} items`, 1);

    if (data.length > 0) {
      this.logger.debug(`ObjectStorage record structure: ${JSON.stringify(data[0], null, 2)}`, 2);
    }

    return data.map(item => ({
      ...item,
      name: item.storageName || item.name,
      storageType: item.storageType || item.type,
      bucketName: item.bucketName || item.bucket,
      totalRestorePointSizeBytes: item.totalRestorePointSizeBytes || item.backupSize || 0,
      latestRestorePointSizeBytes: item.latestRestorePointSizeBytes || item.archiveSize || 0,
      lastProtectionDate: item.lastProtectionDate || item.lastProtectedDate
    }));
  }

  /**
   * Processes database data and ensures correct format
   */
  private processDatabaseData(data: any[]): any[] {
    this.logger.debug(`ProtectedDataProcessor.processDatabaseData: Processing ${data.length} items`, 1);

    if (data.length > 0) {
      this.logger.debug(`Database record structure: ${JSON.stringify(data[0], null, 2)}`, 2);
    }

    return data.map(item => ({
      ...item,
      backupUid: item.backupUid,
      databaseUidInVbr: item.databaseUidInVbr,
      databaseName: item.databaseName || item.name,
      applicationUidInVbr: item.applicationUidInVbr,
      applicationName: item.applicationName,
      applicationPlatform: item.applicationPlatform,
      backupServerId: item.backupServerId,
      backupServerName: item.backupServerName,
      jobUid: item.jobUid,
      jobName: item.jobName,
      sessionTasks: item.sessionTasks,
      successSessionTasks: item.successSessionTasks,
      failedSessionTasks: item.failedSessionTasks,
      warningSessiontasks: item.warningSessiontasks,
      lastDatabaseProtectionDate: item.lastDatabaseProtectionDate || item.lastProtectionDate || item.lastProtectedDate,
      lastLogProtectionDate: item.lastLogProtectionDate,
      repository: item.repository
    }));
  }

  /**
   * Calculates statistics from cache data
   */
  private calculateStatistics(): {
    totalVms: number;
    totalBackups: number;
    totalProtectedSizeBytes: number;
  } {
    const totalVms = this.virtualMachinesCache.length;
    const totalBackups = this.backupsCache.length;

    // Calculate total size of protected data from restore point sizes
    const totalProtectedSizeBytes = this.backupsCache.reduce((total, backup: any) => {
      return total + (backup.totalRestorePointSizeBytes || 0);
    }, 0);

    this.logger.debug(`ProtectedDataProcessor.calculateStatistics: VM: ${totalVms}, Backups: ${totalBackups}, Size: ${totalProtectedSizeBytes}`, 1);

    return {
      totalVms,
      totalBackups,
      totalProtectedSizeBytes
    };
  }

  /**
   * Sets jobs cache for use in binding relationships
   * @param jobs Array of jobs
   */
  setJobsCache(jobs: IBackupJob[]): void {
    this.jobsCache.clear();
    jobs.forEach(job => {
      try {
        const jobId = job.getJobId();
        this.jobsCache.set(jobId, job);
      } catch (error) {
        this.logger.error(`Error adding job to cache: ${error}`);
      }
    });
    this.logger.debug(`Set ${this.jobsCache.size} jobs in cache`, 1);
  }

  /**
   * Sets repositories cache for use in binding relationships
   * @param repositories Array of repositories
   */
  setRepositoriesCache(repositories: IRepository[]): void {
    this.repositoriesCache.clear();
    repositories.forEach(repo => {
      try {
        const repoId = repo.getUId();
        this.repositoriesCache.set(repoId, repo);
      } catch (error) {
        this.logger.error(`Error adding repository to cache: ${error}`);
      }
    });
    this.logger.debug(`Set ${this.repositoriesCache.size} repositories in cache`, 1);
  }
}
