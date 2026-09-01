// schemaMapping.ts

import { RequestMethod } from '@xormon/request/request.builder';
import { ApiVersion } from '../../Types';
// Jobs
import {
  VmBackupJob,
  CloudDirectorBackupJob,
  VmReplicationJob,
  VmCopyJob,
  VmSnapshotOnlyJob,
  BackupToTapeJob,
  FileToTapeJob,
  SureBackupJob,
  AgentBackupJob,
  ApplicationBackupJob,
  TransactionLogBackupJob,
  ObjectStorageBackupJob
} from './index';

// Infrastructure
import {
  BackupAgentInfo,
  BackupProxyInfo,
  BackupRepositoryInfo,
  BackupServerInfo,
  ExternalRepositoryInfo,
  TapeServerInfo,
  ObjectStorageInfo,
  ScaleoutRepositoryInfo,
  VbrObjectRelationsInfo,
  PerformanceTierExtentInfo,
  ArchiveTierExtentInfo,
  CapacityTierExtentInfo,
  BestPracticeInfo,
  ApplicationInfo
} from './index';

// Alarms
import {
  TriggeredAlarms
} from './index';

// ProtectedData
import {
  ProtectedVirtualMachine,
  VmBackup,
  ProtectedVmBackupRestorePoint,
  ProtectedVmReplicaRestorePoint,
  ProtectedComputerBackupInfo,
  ProtectedFileShareBackupInfo,
  ProtectedObjectStorageBackupInfo,
  ProtectedDatabaseBackupInfo
} from './index';

// This is the schema mapping for Veeam ONE API version 2.2. Jobs, Repositories, Alarms, Infrastructure
export const schemaMappingV22 = {
  // GET /vbrJobs/vmBackupJobs
  VbrJobs_GetVmBackupJobs: {
    url: `/vbrJobs/vmBackupJobs`,
    method: RequestMethod.GET,
    queryParameters: { Limit: 100, Offset: 0 },
    apiVersion: 'v2.2' as ApiVersion,
    model: VmBackupJob
  },

  // GET /vbrJobs/cloudDirectorBackupJobs
  VbrJobs_GetCloudDirectorBackupJobs: {
    url: `/vbrJobs/cloudDirectorBackupJobs`,
    method: RequestMethod.GET,
    queryParameters: { Limit: 100, Offset: 0 },
    apiVersion: 'v2.2' as ApiVersion,
    model: CloudDirectorBackupJob
  },

  // GET /vbrJobs/vmReplicationJobs
  VbrJobs_GetVmReplicationJobs: {
    url: `/vbrJobs/vmReplicationJobs`,
    method: RequestMethod.GET,
    queryParameters: { Limit: 100, Offset: 0 },
    apiVersion: 'v2.2' as ApiVersion,
    model: VmReplicationJob
  },

  // GET /vbrJobs/vmCopyJobs
  VbrJobs_GetVmCopyJobs: {
    url: `/vbrJobs/vmCopyJobs`,
    method: RequestMethod.GET,
    queryParameters: { Limit: 100, Offset: 0 },
    apiVersion: 'v2.2' as ApiVersion,
    model: VmCopyJob
  },

  // GET /vbrJobs/vmSnapshotOnlyJobs
  VbrJobs_GetVmSnapshotOnlyJobs: {
    url: `/vbrJobs/vmSnapshotOnlyJobs`,
    method: RequestMethod.GET,
    queryParameters: { Limit: 100, Offset: 0 },
    apiVersion: 'v2.2' as ApiVersion,
    model: VmSnapshotOnlyJob
  },

  // GET /vbrJobs/backupToTapeJobs
  VbrJobs_GetBackupToTapeJobs: {
    url: `/vbrJobs/backupToTapeJobs`,
    method: RequestMethod.GET,
    queryParameters: { Limit: 100, Offset: 0 },
    apiVersion: 'v2.2' as ApiVersion,
    model: BackupToTapeJob
  },

  // GET /vbrJobs/fileToTapeJobs
  VbrJobs_GetFileToTapeJobs: {
    url: `/vbrJobs/fileToTapeJobs`,
    method: RequestMethod.GET,
    queryParameters: { Limit: 100, Offset: 0 },
    apiVersion: 'v2.2' as ApiVersion,
    model: FileToTapeJob
  },

  // GET /vbrJobs/sureBackupJobs
  VbrJobs_GetSureBackupJobs: {
    url: `/vbrJobs/sureBackupJobs`,
    method: RequestMethod.GET,
    queryParameters: { Limit: 100, Offset: 0 },
    apiVersion: 'v2.2' as ApiVersion,
    model: SureBackupJob
  },

  // GET /vbrJobs/agentBackupJobs
  VbrJobs_GetAgentBackupJobs: {
    url: `/vbrJobs/agentBackupJobs`,
    method: RequestMethod.GET,
    queryParameters: { Limit: 100, Offset: 0 },
    apiVersion: 'v2.2' as ApiVersion,
    model: AgentBackupJob
  },

  // GET /vbrJobs/applicationBackupJobs
  VbrJobs_GetApplicationBackupJobs: {
    url: `/vbrJobs/applicationBackupJobs`,
    method: RequestMethod.GET,
    queryParameters: { Limit: 100, Offset: 0 },
    apiVersion: 'v2.2' as ApiVersion,
    model: ApplicationBackupJob
  },

  // GET /vbrJobs/transactionLogBackupJobs
  VbrJobs_GetTransactionLogBackupJobs: {
    url: `/vbrJobs/transactionLogBackupJobs`,
    method: RequestMethod.GET,
    queryParameters: { Limit: 100, Offset: 0 },
    apiVersion: 'v2.2' as ApiVersion,
    model: TransactionLogBackupJob
  },

  // GET /vbrJobs/objectStorageBackupJobs
  VbrJobs_GetObjectStorageBackupJobs: {
    url: `/vbrJobs/objectStorageBackupJobs`,
    method: RequestMethod.GET,
    queryParameters: { Limit: 100, Offset: 0 },
    apiVersion: 'v2.2' as ApiVersion,
    model: ObjectStorageBackupJob
  },

  // === INFRASTRUCTURE ===
  Vbr_GetBackupServers: {
    url: `/vbr/backupServers`,
    method: RequestMethod.GET,
    queryParameters: { Limit: 100, Offset: 0 },
    apiVersion: 'v2.2' as ApiVersion,
    model: BackupServerInfo
  },

  Vbr_GetBackupAgents: {
    url: `/vbr/backupAgents`,
    method: RequestMethod.GET,
    queryParameters: { Limit: 100, Offset: 0 },
    apiVersion: 'v2.2' as ApiVersion,
    model: BackupAgentInfo
  },
  Vbr_GetBackupProxies: {
    url: `/vbr/backupProxies`,
    method: RequestMethod.GET,
    queryParameters: { Limit: 100, Offset: 0 },
    apiVersion: 'v2.2' as ApiVersion,
    model: BackupProxyInfo
  },
  Vbr_GetBackupRepositories: {
    url: `/vbr/repositories`,
    method: RequestMethod.GET,
    queryParameters: { Limit: 100, Offset: 0 },
    apiVersion: 'v2.2' as ApiVersion,
    model: BackupRepositoryInfo
  },
  // Vbr_GetBackupExternalRepositories: {
  //   url: `/vbr/repositories/external`,
  //   method: RequestMethod.GET,
  //   queryParameters: { Limit: 100, Offset: 0 },
  //   apiVersion: 'v2.2' as ApiVersion,
  //   model: ExternalRepositoryInfo
  // },
  Vbr_GetBackupTapeServers: {
    url: `/vbr/tapeServers`,
    method: RequestMethod.GET,
    queryParameters: { Limit: 100, Offset: 0 },
    apiVersion: 'v2.2' as ApiVersion,
    model: TapeServerInfo
  },
  Vbr_GetObjectStorages: {
    url: `/vbr/repositories/objectStorages`,
    method: RequestMethod.GET,
    queryParameters: { Limit: 100, Offset: 0 },
    apiVersion: 'v2.2' as ApiVersion,
    model: ObjectStorageInfo
  },
  Vbr_GetScaleOutRepositories: {
    url: `/vbr/scaleoutRepositories`,
    method: RequestMethod.GET,
    queryParameters: { Limit: 100, Offset: 0 },
    apiVersion: 'v2.2' as ApiVersion,
    model: ScaleoutRepositoryInfo
  },
  // Vbr_GetPerformanceTiers: {
  //   url: `/vbr/scaleoutRepositories/performanceTiers`,
  //   method: RequestMethod.GET,
  //   queryParameters: { Limit: 100, Offset: 0 },
  //   apiVersion: 'v2.2' as ApiVersion,
  //   model: PerformanceTierExtentInfo
  // },
  // Vbr_GetArchiveTiers: {
  //   url: `/vbr/scaleoutRepositories/archiveTiers`,
  //   method: RequestMethod.GET,
  //   queryParameters: { Limit: 100, Offset: 0 },
  //   apiVersion: 'v2.2' as ApiVersion,
  //   model: ArchiveTierExtentInfo
  // },
  // Vbr_GetCapacityTiers: {
  //   url: `/vbr/scaleoutRepositories/capacityTiers`,
  //   method: RequestMethod.GET,
  //   queryParameters: { Limit: 100, Offset: 0 },
  //   apiVersion: 'v2.2' as ApiVersion,
  //   model: CapacityTierExtentInfo
  // },
  // Vbr_GetAllBestPractices: {
  //   url: `/vbr/backupServers/bestPractices`,
  //   method: RequestMethod.GET,
  //   queryParameters: { Limit: 100, Offset: 0 },
  //   apiVersion: 'v2.2' as ApiVersion,
  //   model: BestPracticeInfo
  // },
  // Vbr_GetObjectRelations: {
  //   url: `/vbr/objectRelations`,
  //   method: RequestMethod.GET,
  //   queryParameters: { Limit: 100, Offset: 0 },
  //   apiVersion: 'v2.2' as ApiVersion,
  //   model: VbrObjectRelationsInfo
  // },
  // Vbr_GetApplications: {
  //   url: `/vbr/applications`,
  //   method: RequestMethod.GET,
  //   queryParameters: { Limit: 100, Offset: 0 },
  //   apiVersion: 'v2.2' as ApiVersion,
  //   model: ApplicationInfo
  // }
  VbrAlarms_GetTriggeredAlarms: {
    url: `/alarms/triggeredAlarms`,
    method: RequestMethod.GET,
    // More about filters here: https://helpcenter.veeam.com/docs/one/rest/filter.html?ver=120
    queryParameters: {
      Limit: 100,
      Offset: 0,
      Filter: '{"property":"Status","operation":"equals","collation":"ignorecase","value":"Error"}'
    },
    apiVersion: 'v2.2' as ApiVersion,
    model: TriggeredAlarms
  },

  // =============================================
  // VIRTUAL MACHINES
  // =============================================

  "ProtectedDataVbr_GetVirtualMachinesBackups": {
    url: "/protectedData/virtualMachines/backups",
    method: RequestMethod.GET,
    queryParameters: { Limit: 100, Offset: 0 },
    apiVersion: 'v2.2' as ApiVersion,
    model: VmBackup
  },

  "ProtectedDataVbr_GetVirtualMachines": {
    url: "/protectedData/virtualMachines",
    method: RequestMethod.GET,
    queryParameters: { Limit: 100, Offset: 0 },
    apiVersion: 'v2.2' as ApiVersion,
    model: ProtectedVirtualMachine
  },

  // New protected data endpoints
  "ProtectedDataVbr_GetComputerBackups": {
    url: "/protectedData/computers/backups",
    method: RequestMethod.GET,
    queryParameters: { Limit: 100, Offset: 0 },
    apiVersion: 'v2.2' as ApiVersion,
    model: ProtectedComputerBackupInfo
  },

  "ProtectedDataVbr_GetFileShareBackups": {
    url: "/protectedData/unstructuredData/fileShares/backups",
    method: RequestMethod.GET,
    queryParameters: { Limit: 100, Offset: 0 },
    apiVersion: 'v2.2' as ApiVersion,
    model: ProtectedFileShareBackupInfo
  },

  "ProtectedDataVbr_GetObjectStorageBackups": {
    url: "/protectedData/unstructuredData/objectStorages/backups",
    method: RequestMethod.GET,
    queryParameters: { Limit: 100, Offset: 0 },
    apiVersion: 'v2.2' as ApiVersion,
    model: ProtectedObjectStorageBackupInfo
  },

  "ProtectedDataVbr_GetDatabaseBackups": {
    url: "/protectedData/applications/databases/backups",
    method: RequestMethod.GET,
    queryParameters: { Limit: 100, Offset: 0 },
    apiVersion: 'v2.2' as ApiVersion,
    model: ProtectedDatabaseBackupInfo
  }
};