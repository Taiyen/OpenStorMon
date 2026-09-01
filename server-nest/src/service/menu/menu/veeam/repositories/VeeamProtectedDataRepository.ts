import { ObjectItem } from '@xormon/entity/objectItem.entity';
import { VeeamRepository } from './VeeamRepository';
import { Repository } from 'typeorm';
import { ItemProperty } from '@xormon/entity/itemProperty.entity';
import { getDataSource } from '@xormon/config/dataSource';
import { DataType } from '../constants/enums';

export interface VeeamRepositoryInfo {
  name: string;
  repositoryUidInVbr: string;
  subsystem?: string;
  item_id?: string;
  repositoryType?: 'standard' | 'scaleout' | 'objectstorage';
}

export interface VirtualMachine {
  id: string;
  name: string;
  platform: string;
  parentHostName: string;
  usedSourceSizeBytes: number;
  provisionedSourceSizeBytes: number;
  lastProtectedDate: string;
  ipAddresses: string[];
  jobUid: string;
  jobName: string;
}

export interface Backup {
  vmId: string;
  jobUid: string;
  type: string;
  totalRestorePointSizeBytes: number;
  latestRestorePointSizeBytes: number;
  restorePoints: number;
  lastProtectedDate: string;
  repository: VeeamRepositoryInfo;
}

export interface Computer {
  name: string;
  jobUid: string;
  jobType: string;
  usedSourceSizeBytes: number;
  provisionedSourceSizeBytes: number;
  lastProtectedDate: string;
  restorePoints: number;
  repository: VeeamRepositoryInfo;
}

export interface FileShare {
  jobUid: string;
  jobType: string;
  lastProtectedDate: string;
  archiveSize: number;
  backupSize: number;
  restorePoints: number;
  repository: VeeamRepositoryInfo;
}

export interface ObjectStorage {
  jobUid: string;
  lastBackupTime: string;
  lastBackupSize: number;
  totalBackupSize: number;
}

export interface Database {
  name: string;
  jobUid: string;
  applicationName: string;
  applicationPlatform: string;
  lastDatabaseProtectionDate: string;
  lastLogProtectionDate: string;
  sessionTasks: number;
  successSessionTasks: number;
  failedSessionTasks: number;
  warningSessiontasks: number;
}

export interface VeeamDataResponse<T> {
  items: T[];
  state: string;
}

export interface ProxyData {
  name: string;
  state: string;
  version?: string;
  upgradeRequired?: boolean;
  type?: string;
  runningTasks?: number;
  maxConcurrentTasks?: number;
  transportMode?: string;
  item_id: string;
  subsystem: string;
  label: string;
}

export interface JobData {
  name: string;
  status: string;
  lastRun?: string;
  description?: string;
  platform?: string;
  item_id: string;
  subsystem: string;
  label: string;
  backupServerId: number;
  lastRunDurationSec: number;
  avgDurationSec: number;
  lastTransferredDataBytes: number;
}

export interface RepositoryData {
  name: string;
  state: string;
  type?: string;
  runningTasks?: number;
  maxConcurrentTasks?: number;
  upgradeRequired?: boolean;
  outOfSpaceInDays?: number;
  path?: string;
  item_id: string;
  subsystem: string;
  label?: string;

  // Standard repository properties
  repositoryId?: number;
  repositoryUidInVbr?: string;

  // Scale-out repository properties
  scaleoutRepositoryId?: number;
  scaleoutRepositoryUidInVbr?: string;

  // Object storage properties
  objectStorageId?: number;
  objectStorageUidInVbr?: string;

  backupServerId?: number;
}

export interface AlarmData {
  name: string;
  status: string;
  triggeredTime?: string;
  objectName?: string;
  description?: string;
  repeatCount: number;
  childAlarmsCount: number;
  triggeredAlarmId: number;
  alarmTemplateId: number;
  predefinedAlarmId: number;
}

export interface TapeServerData {
  name: string;
  version?: string;
  upgradeRequired?: boolean;
  item_id: string;
  subsystem: string;
  label: string;
  tapeServerId: number;
  tapeServerUidInVbr: string;
  state: string | null;
}

export interface ProtectedData {
  virtualMachines?: VirtualMachine[];
  backups?: Backup[];
  computers?: Computer[];
  fileShares?: FileShare[];
  objectStorages?: ObjectStorage[];
  databases?: Database[];
  [key: string]: any;
}

export interface OverallData {
  status: string;
  lastUpdate: string;
  data: string;
}

export interface BackupServerData {
  status?: string;
  lastUpdate?: string;
  state?: string;
  name?: string;
  version?: string;
  isCloudConnect?: boolean;
  intelligentDiagnosticsEnabled?: boolean;
  remediationActionsEnabled?: boolean;
}

export class VeeamProtectedDataRepository extends VeeamRepository {
  constructor(objectItemsRepository: Repository<ObjectItem>) {
    super(objectItemsRepository);
  }

  /**
   * Gets job data for a server
   * @param serverId Server ID
   * @returns Promise with job data
   */
  async getJobData(serverId: string): Promise<VeeamDataResponse<JobData> | null> {
    return this.getDataFromRepository<VeeamDataResponse<JobData>>(DataType.Jobs, serverId);
  }

  /**
   * Gets protected data for a server
   * @param serverId Server ID
   * @returns Promise with protected data
   */
  async getProtectedData(serverId: string): Promise<ProtectedData | null> {
    //console.log(`Getting protected data for server: ${serverId}`);
    const confData = await this.getDataFromRepository<{ protectedData: ProtectedData }>(DataType.Conf, serverId);

    // if (confData?.protectedData) {
    //   console.log('Protected data found:', {
    //     backupsCount: confData.protectedData.backups?.length || 0,
    //     computersCount: confData.protectedData.computers?.length || 0,
    //     fileSharesCount: confData.protectedData.fileShares?.length || 0
    //   });

    //   //Log sample repository info from protected data
    //   if (confData.protectedData.backups?.length) {
    //     const sampleBackup = confData.protectedData.backups[0];
    //     console.log('Sample backup repository:', {
    //       vmId: sampleBackup.vmId,
    //       repositoryName: sampleBackup.repository?.name,
    //       repositoryUidInVbr: sampleBackup.repository?.repositoryUidInVbr
    //     });
    //   }
    // } else {
    //   console.log('No protected data found');
    // }

    // Get repositories data to enrich repository information
    const repositoriesData = await this.getRepositoriesData(serverId);

    // If we have both protected data and repositories data, enrich repository information
    if (confData?.protectedData && repositoriesData?.items) {
      //console.log('Repositories data found:', repositoriesData.items.length);

      // Create maps for different repository types by their UIDs
      const repositoriesMap = new Map<string, any>();
      const scaleoutRepositoriesMap = new Map<string, any>();
      const objectStoragesMap = new Map<string, any>();

      // Populate maps with repositories
      repositoriesData.items.forEach(repo => {
        // Standard repositories
        if (repo.repositoryUidInVbr) {
          //console.log(`Mapping standard repository: ${repo.name} (${repo.repositoryUidInVbr}) -> subsystem: ${repo.subsystem}, item_id: ${repo.item_id}`);
          repositoriesMap.set(repo.repositoryUidInVbr.toLowerCase(), repo);
        }

        // Scale-out repositories
        if (repo.scaleoutRepositoryUidInVbr) {
          //console.log(`Mapping scale-out repository: ${repo.name} (${repo.scaleoutRepositoryUidInVbr}) -> subsystem: ${repo.subsystem}, item_id: ${repo.item_id}`);
          scaleoutRepositoriesMap.set(repo.scaleoutRepositoryUidInVbr.toLowerCase(), repo);
        }

        // Object storages
        if (repo.objectStorageUidInVbr) {
          //console.log(`Mapping object storage: ${repo.name} (${repo.objectStorageUidInVbr}) -> subsystem: ${repo.subsystem}, item_id: ${repo.item_id}`);
          objectStoragesMap.set(repo.objectStorageUidInVbr.toLowerCase(), repo);
        }
      });

      // Helper function to find repository by any UID
      const findRepositoryByUid = (uid: string): any => {
        if (!uid) return null;

        const normalizedUid = uid.toLowerCase();

        // Try to find in standard repositories
        let repo = repositoriesMap.get(normalizedUid);
        if (repo) return repo;

        // Try to find in scale-out repositories
        repo = scaleoutRepositoriesMap.get(normalizedUid);
        if (repo) return repo;

        // Try to find in object storages
        repo = objectStoragesMap.get(normalizedUid);
        if (repo) return repo;

        // Try to find without dashes
        const normalizedUidNoDashes = normalizedUid.replace(/-/g, '');

        for (const [key, value] of repositoriesMap.entries()) {
          if (key.replace(/-/g, '') === normalizedUidNoDashes) return value;
        }

        for (const [key, value] of scaleoutRepositoriesMap.entries()) {
          if (key.replace(/-/g, '') === normalizedUidNoDashes) return value;
        }

        for (const [key, value] of objectStoragesMap.entries()) {
          if (key.replace(/-/g, '') === normalizedUidNoDashes) return value;
        }

        return null;
      };

      // Enrich backups repositories
      if (confData.protectedData.backups) {
        confData.protectedData.backups.forEach(backup => {
          if (backup.repository && backup.repository.repositoryUidInVbr) {
            const repo = findRepositoryByUid(backup.repository.repositoryUidInVbr);

            if (repo) {
              //console.log(`Found repository match for backup: ${backup.repository.repositoryUidInVbr} -> ${repo.subsystem}, ${repo.item_id}`);
              backup.repository.subsystem = repo.subsystem;
              backup.repository.item_id = repo.item_id;

              // Set repository type
              if (repo.repositoryUidInVbr) {
                backup.repository.repositoryType = 'standard';
              } else if (repo.scaleoutRepositoryUidInVbr) {
                backup.repository.repositoryType = 'scaleout';
              } else if (repo.objectStorageUidInVbr) {
                backup.repository.repositoryType = 'objectstorage';
              }
            } else {
              //console.log(`No repository match found for backup: ${backup.repository.repositoryUidInVbr}`);
            }
          }
        });
      }

      // Enrich computers repositories
      if (confData.protectedData.computers) {
        confData.protectedData.computers.forEach(computer => {
          if (computer.repository && computer.repository.repositoryUidInVbr) {
            const repo = findRepositoryByUid(computer.repository.repositoryUidInVbr);

            if (repo) {
              //console.log(`Found repository match for computer: ${computer.repository.repositoryUidInVbr} -> ${repo.subsystem}, ${repo.item_id}`);
              computer.repository.subsystem = repo.subsystem;
              computer.repository.item_id = repo.item_id;

              // Set repository type
              if (repo.repositoryUidInVbr) {
                computer.repository.repositoryType = 'standard';
              } else if (repo.scaleoutRepositoryUidInVbr) {
                computer.repository.repositoryType = 'scaleout';
              } else if (repo.objectStorageUidInVbr) {
                computer.repository.repositoryType = 'objectstorage';
              }
            } else {
              //console.log(`No repository match found for computer: ${computer.repository.repositoryUidInVbr}`);
            }
          }
        });
      }

      // Enrich file shares repositories
      if (confData.protectedData.fileShares) {
        confData.protectedData.fileShares.forEach(share => {
          if (share.repository && share.repository.repositoryUidInVbr) {
            const repo = findRepositoryByUid(share.repository.repositoryUidInVbr);

            if (repo) {
              //console.log(`Found repository match for file share: ${share.repository.repositoryUidInVbr} -> ${repo.subsystem}, ${repo.item_id}`);
              share.repository.subsystem = repo.subsystem;
              share.repository.item_id = repo.item_id;

              // Set repository type
              if (repo.repositoryUidInVbr) {
                share.repository.repositoryType = 'standard';
              } else if (repo.scaleoutRepositoryUidInVbr) {
                share.repository.repositoryType = 'scaleout';
              } else if (repo.objectStorageUidInVbr) {
                share.repository.repositoryType = 'objectstorage';
              }
            } else {
              //console.log(`No repository match found for file share: ${share.repository.repositoryUidInVbr}`);
            }
          }
        });
      }
    } else {
      //console.log('Missing data for enrichment:', {
      //  hasProtectedData: !!confData?.protectedData,
      //  hasRepositoriesData: !!repositoriesData,
      //  repositoriesItemsCount: repositoriesData?.items?.length
      //});
    }

    return confData?.protectedData || null;
  }

  /**
   * Gets data from repository based on data type and server ID
   * @param dataType Type of data to retrieve
   * @param serverId Server ID to get data for
   * @returns Promise with retrieved data
   */
  public async getDataFromRepository<T>(dataType: DataType, serverId: string): Promise<T | null> {
    //console.log(`Getting data from repository: ${dataType} for server: ${serverId}`);

    if (!this.itemPropertiesRepository) {
      //console.warn('ItemPropertiesRepository not initialized');
      return null;
    }

    try {
      const property = await this.itemPropertiesRepository.findOne({
        where: {
          item_id: serverId,
          property_name: dataType
        }
      });

      if (!property?.property_value) {
        //console.log(`No property value found for ${dataType} and server ${serverId}`);
        return null;
      }

      return JSON.parse(property.property_value) as T;
    } catch (error) {
      console.error(`Error retrieving ${dataType} data for server ${serverId}:`, error);
      return null;
    }
  }

  /**
   * Finds protected computers for a parent
   * @param parentId Parent ID
   * @returns Promise with protected computers
   */
  async findProtectedComputers(parentId: string): Promise<ObjectItem[]> {
    return this.findBySubsystem('protectedcomputer', parentId);
  }

  /**
   * Finds protected file shares for a parent
   * @param parentId Parent ID
   * @returns Promise with protected file shares
   */
  async findProtectedFileShares(parentId: string): Promise<ObjectItem[]> {
    return this.findBySubsystem('protectedfileshare', parentId);
  }

  /**
   * Finds protected object storages for a parent
   * @param parentId Parent ID
   * @returns Promise with protected object storages
   */
  async findProtectedObjectStorages(parentId: string): Promise<ObjectItem[]> {
    return this.findBySubsystem('protectedobjectstorage', parentId);
  }

  /**
   * Finds all protected data for a parent
   * @param parentId Parent ID
   * @returns Promise with all protected data
   */
  async findAllProtectedData(parentId: string): Promise<ObjectItem[]> {
    return this.findBySubsystems([
      'protectedcomputer',
      'protectedfileshare',
      'protectedobjectstorage'
    ], parentId);
  }

  /**
   * Gets repositories data for a server
   * @param serverId Server ID
   * @returns Promise with repositories data
   */
  async getRepositoriesData(serverId: string): Promise<VeeamDataResponse<RepositoryData> | null> {
    //console.log(`Getting repositories data for server: ${serverId}`);
    const data = await this.getDataFromRepository<VeeamDataResponse<RepositoryData>>(DataType.Repositories, serverId);
    //console.log(`Repositories data found: ${data?.items?.length || 0} items`);
    // if (data?.items?.length) {
    //   //console.log('First repository sample:', {
    //   //  name: data.items[0].name,
    //   //  repositoryUidInVbr: data.items[0].repositoryUidInVbr,
    //   //  subsystem: data.items[0].subsystem,
    //   //  item_id: data.items[0].item_id
    //   //});
    // }
    return data;
  }
}