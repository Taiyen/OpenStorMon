// API Types and Definitions
import { RequestMethod } from '@xormon/request/request.builder';
import { HealthState } from './processors/HealthCalculator';
/**
 * Represents the version of the API used for endpoint calls.
 */
export enum JobStatusEnum {
  Unknown = 0,
  None = 1,
  Success = 2,
  Warning = 3,
  Failed = 4,
  Running = 5
}

export enum AlarmStatus {
  Success = "Success",
  Resolved = "Resolved",
  Information = "Information",
  Warning = "Warning",
  Error = "Error",
  Acknowledged = "Acknowledged",
  Remediated = "Remediated",
  Unknown = "Unknown",
}

export interface AlarmAssignment {
  objectId?: string;
  objectName?: string;
  objectType?: string;
}

export interface Remediation {
  remediationId?: string;
  name?: string;
  description?: string;
  status?: string;
  executedTime?: Date;
}

export interface ITapeServerInfo {
  /** ID assigned to a tape server. */
  tapeServerId?: number;
  /** UID assigned to a tape server in Veeam Backup & Replication. */
  tapeServerUidInVbr?: string | undefined;
  /** ID assigned to a Veeam Backup & Replication server. */
  backupServerId?: number | undefined;
  /** Name of a tape server. */
  name?: string | undefined;
  /** Tape server version. */
  version?: string | undefined;
  /** Indicates whether a tape server must be updated. */
  upgradeRequired?: boolean | undefined;
}

export interface ITriggeredAlarmInfo {
  triggeredAlarmId?: number;
  name?: string;
  alarmTemplateId?: number;
  predefinedAlarmId?: number;
  triggeredTime?: Date;
  status?: AlarmStatus;
  description?: string;
  comment?: string;
  repeatCount?: number;
  alarmAssignment?: AlarmAssignment;
  childAlarmsCount?: number;
  remediation?: Remediation[];

  getAlarmId(): string;
}




export type ApiVersion = 'v2.2' | 'v2.3' | 'v3.0';

export type QueryParams = Record<string, string | number | undefined>;

export type EndpointDefinition = {
  url: string;
  method: RequestMethod;
  queryParameters?: QueryParams;
  apiVersion: ApiVersion;
  model: any;
};

export type SchemaMapping = Record<string, EndpointDefinition>;

export interface VeeamProps {
  hostcfg_id: string;
  hostalias: string;
  host: string;
  apiPort: number;
  apiPassword: string;
  apiUsername: string;
  apiVersion: string;
  microservice: string;
  debug: string;
  fetch: string;
}

export interface TaskInfo {
  jwt: string;
  task: string;
  data: VeeamProps;
}

// Models common ?
export interface IBackupJob {
  guid?: string; // Can be undefined per API response
  status: string;
  name: string | null;
  backupServerId: number | null;
  lastRun: Date | null;
  lastRunDurationSec: number | null;
  avgDurationSec: number | null;
  lastTransferredDataBytes: number | null;

  getJobId(): string;

  readonly jobStatusNumeric: number;
  readonly lastRunDurationMs: number;
  readonly avgDurationMs: number;
  readonly lastRunTimestamp: number | null;
}

export interface IInfrastructureObject {
  name: string;
  // getId(): number;
  // getUId(): string;
}


export interface IRepository {
  name: string;
  backupServerId: number;
  capacityBytes: number;
  freeSpaceBytes: number;
  state: string;
  type: string;
  getId(): number;
  getUId(): string;
}

export interface ComponentHealthStatus {
  items: any[];
  state: HealthState;
}

export interface BackupServerHealth {
  id: number | string;
  status: string;
  name: string;
  lastUpdate: string;
  state: HealthState;
}

export interface HealthStatusData {
  backupServers?: BackupServerHealth[];
  proxies?: ComponentHealthStatus;
  repositories?: ComponentHealthStatus;
  jobs?: ComponentHealthStatus;
}

export enum VbrObjectType {
  EnterpriseManager = "EnterpriseManager",
  BackupServer = "BackupServer",
  BackupRepository = "BackupRepository",
  BackupRepositoryFolder = "BackupRepositoryFolder",
  BackupProxy = "BackupProxy",
  BackupProxyFolder = "BackupProxyFolder",
  Job = "Job",
  Backup = "Backup",
  WanAccelerator = "WanAccelerator",
  WanAcceleratorFolder = "WanAcceleratorFolder",
  TapeServer = "TapeServer",
  TapeServerFolder = "TapeServerFolder",
  CloudRepository = "CloudRepository",
  CloudGateway = "CloudGateway",
  TenantBackupRepositoryFolder = "TenantBackupRepositoryFolder",
  CloudGatewayFolder = "CloudGatewayFolder",
  ArchiveRepository = "ArchiveRepository",
  ExternalRepository = "ExternalRepository",
  CloudGatewayPool = "CloudGatewayPool",
  VmProxyFolder = "VmProxyFolder",
  FileProxyFolder = "FileProxyFolder",
  CdpProxyFolder = "CdpProxyFolder",
  VbrInfrastructure = "VbrInfrastructure"
}


export enum BackupRepositoryType {
  Unknown = "Unknown",
  MicrosoftWindows = "MicrosoftWindows",
  Linux = "Linux",
  SMB = "SMB",
  DellEMCDataDomain = "DellEMCDataDomain",
  HPEStoreOnce = "HPEStoreOnce",
  ExaGrid = "ExaGrid",
  Cloud = "Cloud",
  Foreign = "Foreign",
  SnapshotOnly = "SnapshotOnly",
  ScaleOut = "ScaleOut",
  AmazonS3 = "AmazonS3",
  MicrosoftAzureBlobStorage = "MicrosoftAzureBlobStorage",
  S3Compatible = "S3Compatible",
  IBMCloudObjectStorage = "IBMCloudObjectStorage",
  QuantumDXi = "QuantumDXi",
  GoogleCloudStorage = "GoogleCloudStorage",
  AmazonS3Glacier = "AmazonS3Glacier",
  MicrosoftAzureArchiveStorage = "MicrosoftAzureArchiveStorage",
  NFS = "NFS",
  S3Integrated = "S3Integrated",
  GoogleCloudArchiveStorage = "GoogleCloudArchiveStorage",
  LinuxHardened = "LinuxHardened",
  WasabiCloudStorage = "WasabiCloudStorage",
  InfinidatInfiniGuard = "InfinidatInfiniGuard",
  FujitsuCS800 = "FujitsuCS800",
  VeeamDataCloudVault = "VeeamDataCloudVault",
}

export const FolderTypes = new Set<VbrObjectType>([
  VbrObjectType.BackupProxyFolder,
  VbrObjectType.BackupRepositoryFolder,
  VbrObjectType.TapeServerFolder,
  VbrObjectType.WanAcceleratorFolder,
  VbrObjectType.TenantBackupRepositoryFolder,
  VbrObjectType.CloudGatewayFolder,
  VbrObjectType.VmProxyFolder,
  VbrObjectType.FileProxyFolder,
  VbrObjectType.CdpProxyFolder
]);

export interface IObjectRelation {
  objectId: number;
  objectName: string;
  objectType: VbrObjectType;
  parentId: number;
  parentName: string;
  parentType: VbrObjectType;
}

export enum AgentBackupJobType {
  Unknown = "Unknown",
  Backup = "Backup",
  BackupCopy = "BackupCopy",
  AgentPolicy = "AgentPolicy",
}

export enum FileShareBackupJobType {
  Unknown = "Unknown",
  FileToTape = "FileToTape",
  FileCopy = "FileCopy",
  FileBackup = "FileBackup",
  BackupCopy = "BackupCopy",
}

export enum ObjectStorageBackupJobType {
  Unknown = "Unknown",
  ObjectStorageBackup = "ObjectStorageBackup",
  ObjectStorageToTape = "ObjectStorageToTape",
  BackupCopy = "BackupCopy",
}

export enum ProtectedApplicationPlatform {
  Unknown = "Unknown",
  Oracle = "Oracle",
  SapHana = "SapHana",
  SapOnOracle = "SapOnOracle",
  MsSqlPluginWindows = "MsSqlPluginWindows",
}

export interface IProtectedComputerBackupInfo {
  backupUid?: string;
  name?: string | undefined;
  computerUidInVbr?: string | undefined;
  jobUid?: string | undefined;
  jobName?: string | undefined;
  jobType?: AgentBackupJobType;
  usedSourceSizeBytes?: number | undefined;
  provisionedSourceSizeBytes?: number | undefined;
  totalRestorePointSizeBytes?: number | undefined;
  latestRestorePointSizeBytes?: number | undefined;
  restorePoints?: number;
  lastProtectedDate?: Date | undefined;
  repository?: ProtectedDataRepositoryInfo | undefined;
  backupServerId?: number | undefined;
  backupServerName?: string | undefined;
}

export interface ProtectedDataRepositoryInfo {
  /** ID assigned to a backup repository. */
  repositoryId?: number;
  /** UID assigned to a backup repository in Veeam Backup & Replication. */
  repositoryUidInVbr?: string | undefined;
  /** Type of a backup repository. */
  type?: BackupRepositoryType;
  /** Name of a backup repository. */
  name?: string | undefined;
}

export interface IProtectedApplicationDatabaseBackupInfo {
  /** UID assigned to an application database backup in Veeam Backup & Replication. */
  backupUid?: string | undefined;
  /** UID assigned to an application database in Veeam Backup & Replication. */
  databaseUidInVbr?: string | undefined;
  /** Name of an application database. */
  databaseName?: string | undefined;
  /** UID assigned to an application in Veeam Backup & Replication. */
  applicationUidInVbr?: string | undefined;
  /** Name of an application. */
  applicationName?: string | undefined;
  /** Type of an application platform. */
  applicationPlatform?: ProtectedApplicationPlatform;
  /** ID assigned to a Veeam Backup & Replication server. */
  backupServerId?: number | undefined;
  /** Name of a Veeam Backup & Replication server. */
  backupServerName?: string | undefined;
  /** UID assigned to a backup job in Veeam Backup & Replication. */
  jobUid?: string;
  /** Name of a backup job. */
  jobName?: string | undefined;
  /** Total number of backup sessions. */
  sessionTasks?: number | undefined;
  /** Number of successful backup sessions. */
  successSessionTasks?: number | undefined;
  /** Number of failed backup sessions. */
  failedSessionTasks?: number | undefined;
  /** Number of backup sessions that completed with warnings. */
  warningSessiontasks?: number | undefined;
  /** Date and time when the latest successful job session protecting application database started. */
  lastDatabaseProtectionDate?: Date | undefined;
  /** Date and time when the latest successful job session protecting application database logs started. */
  lastLogProtectionDate?: Date | undefined;
  /** Information on backup repository. */
  repository?: ProtectedDataRepositoryInfo | undefined;
}

export interface IProtectedFileShareBackupInfo {
  /** UID assigned to a backup chain. */
  backupUid?: string | undefined;
  /** UID assigned to a protected file share. */
  fileShareUidInVbr?: string | undefined;
  /** UID assigned to a backup job. */
  jobUid?: string | undefined;
  /** Name of a backup job. */
  jobName?: string | undefined;
  /** Type of a backup job. */
  jobType?: FileShareBackupJobType;
  /** Size of a file backup, in bytes. */
  backupSize?: number | undefined;
  /** Size of an archived file backup, in bytes. */
  archiveSize?: number | undefined;
  /** Number of restore points. */
  restorePoints?: number;
  /** Time and date of the latest restore point creation. */
  lastProtectedDate?: Date | undefined;
  /** Information on a target backup repository. */
  repository?: ProtectedDataRepositoryInfo | undefined;
  /** Information on an archive repository. */
  archiveRepository?: ProtectedDataRepositoryInfo | undefined;
  /** ID assigned to a Veeam Backup & Replication server. */
  backupServerId?: number | undefined;
  /** Name of a Veeam Backup & Replication server. */
  backupServerName?: string | undefined;
}

export interface IProtectedObjectStorageBackupInfo {
  /** UID assigned to a backup chain. */
  backupUid?: string | undefined;
  /** UID assigned to an object storage in Veeam Backup & Replication. */
  objectStorageUidInVbr?: string | undefined;
  /** UID assigned to a backup job. */
  jobUid?: string | undefined;
  /** Name of a backup job. */
  jobName?: string | undefined;
  /** Type of a backup job. */
  jobType?: ObjectStorageBackupJobType;
  /** Size of a backup, in bytes. */
  backupSize?: number | undefined;
  /** Size of an archived backup, in bytes. */
  archiveSize?: number | undefined;
  /** Number of restore points. */
  restorePoints?: number;
  /** Time and date of the latest restore point creation. */
  lastProtectedDate?: Date | undefined;
  /** Information on a target backup repository. */
  repository?: ProtectedDataRepositoryInfo | undefined;
  /** Information on an archive repository. */
  archiveRepository?: ProtectedDataRepositoryInfo | undefined;
  /** ID assigned to a Veeam Backup & Replication server. */
  backupServerId?: number | undefined;
  /** Name of a Veeam Backup & Replication server. */
  backupServerName?: string | undefined;
}