/**
 * VeeamBR API Types and Definitions
 * Veeam Backup & Replication v13 REST API
 * Updated to match Swagger specification
 */

// ============================================================================
// ENUM TYPES (Swagger-compliant)
// ============================================================================

// Job Status (EJobStatus) - represents current job state
export type JobStatus = 'Running' | 'Inactive' | 'Disabled' | 'Enabled' | 'Stopping' | 'Stopped' | 'Starting';

// Session Result Type - represents job execution result (used in lastResult)
export type SessionResultType = 'None' | 'Success' | 'Warning' | 'Failed';

// Job Workload Type
export type JobWorkload = 'Application' | 'CloudVm' | 'File' | 'Server' | 'Workstation' | 'Vm';

// Session Bottleneck Type (Swagger ESessionBottleneckType)
export type SessionBottleneckType =
  | 'NotDefined'
  | 'None'
  | 'Throttling'
  | 'SourceProxy'
  | 'SourceNetwork'
  | 'SourceWan'
  | 'TargetProxy'
  | 'TargetNetwork'
  | 'TargetWan'
  | 'Source'
  | 'Proxy'
  | 'Network'
  | 'Target'
  | 'TargetDisk';

// Session Progress (Swagger SessionProgress) - available in /jobs/states response
export interface SessionProgress {
  duration: string;                    // Time from session start, e.g. "00:26:04"
  processingRate: string | null;       // Average speed, e.g. "18.3 MB/s"
  bottleneck: SessionBottleneckType;   // Current bottleneck type
  processedSize: number | null;        // Total size of all disks processed (bytes)
  readSize: number | null;             // Data read from datastore before compression (bytes)
  transferredSize: number | null;      // Data transferred after compression/dedup (bytes)
  progressPercent: number | null;      // Operation progress 0-100
}

// Backup Copy Job Mode (Swagger EBackupCopyJobMode)
export type BackupCopyJobMode = 'Immediate' | 'Periodic';

// Run After Job reference (Swagger RunAfterJob)
export interface RunAfterJob {
  jobName?: string;
  jobId?: string;
}

// Job Type (EJobType)
export type JobType =
  | 'Unknown'
  | 'VSphereBackup'
  | 'HyperVBackup'
  | 'VSphereReplica'
  | 'CloudDirectorBackup'
  | 'EntraIDTenantBackup'
  | 'EntraIDAuditLogBackup'
  | 'FileBackupCopy'
  | 'LegacyBackupCopy'
  | 'BackupCopy'
  | 'WindowsAgentBackup'
  | 'LinuxAgentBackup'
  | 'FileBackup'
  | 'ObjectStorageBackup'
  | 'EntraIDTenantBackupCopy'
  | 'SureBackupContentScan'
  | 'CloudBackupAzure'
  | 'CloudBackupAWS'
  | 'CloudBackupGoogle'
  | 'WindowsAgentBackupWorkstationPolicy'
  | 'LinuxAgentBackupWorkstationPolicy'
  | 'WindowsAgentBackupServerPolicy'
  | 'LinuxAgentBackupServerPolicy';

// Managed Server Type (EManagedServerType)
export type ManagedServerType =
  | 'WindowsHost'
  | 'LinuxHost'
  | 'ViHost'
  | 'CloudDirectorHost'
  | 'HvServer'
  | 'HvCluster'
  | 'SCVMM'
  | 'SmbV3Cluster'
  | 'SmbV3StandaloneHost';

// Managed Server Status
export type ManagedServerStatus = 'Online' | 'Offline' | 'Maintenance' | 'Unknown';

// Repository Type (ERepositoryType)
export type RepositoryType =
  | 'WinLocal'
  | 'LinuxLocal'
  | 'Smb'
  | 'Nfs'
  | 'AzureBlob'
  | 'AzureDataBox'
  | 'AzureArchive'
  | 'AmazonS3'
  | 'AmazonSnowballEdge'
  | 'AmazonS3Glacier'
  | 'S3Compatible'
  | 'GoogleCloud'
  | 'IBMCloud'
  | 'WasabiCloud'
  | 'LinuxHardened'
  | 'VeeamDataCloudVault';

// Proxy Type (EProxyType)
export type ProxyType = 'ViProxy' | 'HvProxy' | 'GeneralPurposeProxy';

// Platform Type (EPlatformType) - used in Backup and BackupObject
export type PlatformType =
  | 'VMware'
  | 'HyperV'
  | 'CloudDirector'
  | 'WindowsPhysical'
  | 'LinuxPhysical'
  | 'Tape'
  | 'CustomPlatform'
  | 'EntraID'
  | 'UnstructuredData'
  | 'Test'
  | 'MongoDb'
  | 'AWSEC2'
  | 'AzureCompute'
  | 'GCE';

// ============================================================================
// CONFIGURATION TYPES
// ============================================================================

// Configuration properties for VeeamBR device
export interface VeeamBRProps {
  hostcfg_id: string;
  hostalias: string;
  host: string;
  apiPort?: number;           // Default: 9419
  apiUsername: string;
  apiPassword: string;
  microservice: string;
  hw_type?: string;
  debug: string;
  fetch: string;
  timeout?: number;           // Custom timeout in ms
}

// Task information passed to FetchTask/TestTask
export interface TaskInfo {
  jwt: string;
  task: string;
  data: VeeamBRProps;
}

// OAuth 2.0 Token Response
export interface OAuth2TokenResponse {
  access_token: string;
  token_type: string;         // "Bearer"
  expires_in: number;         // seconds
  refresh_token?: string;
}

// OAuth 2.0 Error Response
export interface OAuth2ErrorResponse {
  error: string;
  error_description?: string;
}

// Authentication headers
export interface AuthHeaders {
  headerName: string;
  headerValue: string;
}

// VM/object include entry from /jobs virtualMachines.includes
// v13 live responses often use flat fields (type, hostName, name, objectId); swagger may show nested inventoryObject
export interface VmInclude {
  inventoryObject?: {
    type: string;           // EVmwareInventoryType: VirtualMachine, Cluster, Host, Datacenter, ...
    hostName: string;       // vCenter/ESXi host name
    name: string;           // Object display name
    objectId: string;       // vCenter MoRef ID, e.g. "vm-45006"
  };
  /** Flat shape (v13 GET /jobs) when inventoryObject is omitted */
  type?: string;
  hostName?: string;
  name?: string;
  objectId?: string;
  size?: string;            // Estimated size, e.g. "43.5 GB"
}

// Job from /jobs endpoint (JobModel + BackupJobModel in Swagger)
// Note: example response has type="Backup" (v12 legacy) but v13 discriminator uses "VSphereBackup"
export interface VeeamBRJob {
  id: string;
  name: string;
  type: string;               // EJobType: VSphereBackup, HyperVBackup, WindowsAgentBackup, etc.
  description?: string;
  isDisabled?: boolean;
  isHighPriority?: boolean;
  virtualMachines?: {
    includes?: VmInclude[];
    excludes?: {
      vms: any[];
      disks: any[];
      templates?: {
        isEnabled?: boolean;
        excludeFromIncremental?: boolean;
      };
    };
  };
  storage?: {
    backupRepositoryId?: string;
    retentionPolicy?: {
      type: 'RestorePoints' | 'Days';
      quantity: number;
    };
    advancedSettings?: {
      backupModeType?: 'Full' | 'Incremental' | 'ReverseIncremental' | 'Transform' | 'TransformForeverIncremental';
      storageData?: {
        compressionLevel?: string;
        storageOptimization?: string;
        inlineDataDedupEnabled?: boolean;
        encryption?: {
          isEnabled: boolean;
        };
      };
    };
  };
  guestProcessing?: {
    appAwareProcessing?: {
      isEnabled: boolean;         // VSS/application-consistent backup
    };
    guestFSIndexing?: {
      isEnabled: boolean;         // File system indexing inside VM
      indexingSettings?: Array<{
        vmObject?: {
          type?: string;          // VirtualMachine, Host, etc.
          hostName?: string;
          name?: string;
          objectId?: string;
        };
        WindowsIndexing?: {
          guestFSIndexingMode: 'Disable' | 'IndexAll' | 'IndexAllExcept' | 'IndexOnly';
          indexingList?: string[]; // Paths included/excluded depending on mode
        };
        LinuxIndexing?: {
          guestFSIndexingMode: 'Disable' | 'IndexAll' | 'IndexAllExcept' | 'IndexOnly';
          indexingList?: string[]; // Paths included/excluded depending on mode
        };
      }>;
    };
  };
}

// Job State from /jobs/states endpoint (Swagger JobStateModel)
export interface VeeamBRJobState {
  id: string;
  name: string;
  type: string;               // JobType enum value
  description: string;        // Required in Swagger
  status: JobStatus;          // Running, Enabled, Disabled, etc. (NOT Success/Warning/Failed!)
  lastRun?: string;           // ISO datetime
  lastResult: SessionResultType; // None, Success, Warning, Failed
  nextRun?: string;           // ISO datetime
  nextRunPolicy?: string;     // Policy for next run
  workload: JobWorkload;      // Application, CloudVm, File, Server, Workstation, Vm
  repositoryId?: string;      // Target repository ID
  repositoryName?: string;    // Target repository name
  objectsCount: number;       // Number of objects in job (required)
  sessionId?: string;         // Current/last session ID
  highPriority: boolean;      // Job priority flag (required)
  progressPercent: number;    // 0-100, renamed from 'progress' (required)
  sessionProgress?: SessionProgress; // Progress details with duration, transfer, bottleneck
  runAfterJob?: RunAfterJob;  // Run-after-job reference
  backupCopyMode?: BackupCopyJobMode; // Backup copy mode (Immediate/Periodic)
  isStorageSnapshot?: boolean; // Whether job uses storage snapshots
}

// Session from /sessions endpoint
export interface VeeamBRSession {
  id: string;
  name?: string;
  sessionType?: string;
  state?: string;
  result?: {
    result?: string;
    message?: string;
  };
  progress?: number;
  creationTime?: string;
  endTime?: string;
  usn?: number;
  parentSessionId?: string;
  jobId?: string;
  // Statistics fields from session details
  transferredData?: number;
  statistics?: {
    transferredData?: number;
    processedObjects?: number;
    totalObjects?: number;
  };
}

// Repository from /backupInfrastructure/repositories endpoint (Swagger RepositoryModel)
export interface VeeamBRRepository {
  id: string;
  name: string;
  description: string;        // Required in Swagger
  type: RepositoryType;       // Required in Swagger (was optional string)
  hostId?: string;
  hostName?: string;
  path?: string;
  uniqueId?: string;          // Unique repository identifier
  repository?: {
    capacityGB?: number;
    freeGB?: number;
    usedSpaceGB?: number;
  };
  maxConcurrentTasks?: number;
  maxArchiveTasksCount?: number;
}

// Repository State from /backupInfrastructure/repositories/states endpoint (Swagger RepositoryStateModel)
export interface VeeamBRRepositoryState {
  id: string;
  name: string;
  description: string;                // Required in Swagger
  type: RepositoryType;               // Required in Swagger (was optional string)
  capacityGB: number;                 // Required (was optional)
  freeGB: number;                     // Required, RENAMED from freeSpaceGB
  usedSpaceGB: number;                // Required (was optional)
  isOnline: boolean;                  // Required, NEW
  isOutOfDate: boolean;               // Required, NEW
  hostId?: string;
  hostName?: string;
  path?: string;
  scaleOutRepositoryDetails?: any;    // Scale-out repo details if applicable
}

// Scale-Out Repository from /backupInfrastructure/scaleOutRepositories endpoint
export interface VeeamBRScaleOutRepository {
  id: string;
  name: string;
  description?: string;
  performanceExtents?: Array<{
    id?: string;
    name?: string;
    repositoryId?: string;
  }>;
  capacityExtent?: {
    enabled?: boolean;
    offloadType?: string;
  };
  archiveExtent?: {
    enabled?: boolean;
  };
}

// Proxy from /backupInfrastructure/proxies endpoint (Swagger ProxyModel)
export interface VeeamBRProxy {
  id: string;
  name: string;
  description: string;        // Required in Swagger (was optional)
  type: ProxyType;            // Required in Swagger (was optional string)
  server?: {
    id?: string;
    name?: string;
    type?: string;
  };
  maxTasksCount?: number;
  transportMode?: string;
  failoverToNetwork?: boolean;
  hostToProxyEncryption?: boolean;
  usedBy?: string[];
}

// Proxy State from /backupInfrastructure/proxies/states endpoint (Swagger ProxyStateModel)
// BREAKING: Completely restructured - status/maxTasksCount/currentTasksCount removed
export interface VeeamBRProxyState {
  id: string;
  name: string;
  description: string;        // Required, NEW
  type: ProxyType;            // Required (was optional string)
  hostId: string;             // Required, NEW
  hostName: string;           // Required, NEW
  isDisabled: boolean;        // Required, NEW
  isOnline: boolean;          // Required, NEW (replaces status)
  isOutOfDate: boolean;       // Required, NEW
}

// Managed Server from /backupInfrastructure/managedServers endpoint (Swagger ManagedServerModel)
export interface VeeamBRManagedServer {
  id: string;
  name: string;
  description: string;              // Required in Swagger
  type: ManagedServerType;          // WindowsHost, LinuxHost, ViHost, HvServer, etc.
  status?: ManagedServerStatus;     // Online, Offline, Maintenance, Unknown
  credentialsId?: string;           // Credentials used for connection
  // Type-specific fields for ViHost
  port?: number;                    // Port for ViHost
  viHostType?: string;              // 'VC' or 'ESXi' for ViHost type
  // Type-specific fields for LinuxHost
  sshSettings?: {
    sshTimeOutMs?: number;
    portRangeStart?: number;
    portRangeEnd?: number;
    serverSide?: boolean;
    managementPort?: number;
  };
  // Type-specific fields for WindowsHost
  networkSettings?: {
    components?: Array<{ componentName: string; port: number; }>;
    portRangeStart?: number;
    portRangeEnd?: number;
    serverSide?: boolean;
  };
}

// Backup from /backups endpoint (Swagger BackupModel)
// BREAKING: type and jobName removed, platformName is now required PlatformType enum
export interface VeeamBRBackup {
  id: string;
  name: string;
  platformName: PlatformType;   // Required, was optional string (now enum)
  platformId: string;           // Required, NEW
  creationTime: string;         // Required, NEW (ISO datetime)
  repositoryId: string;         // Required, NEW
  jobType: JobType;             // Required, NEW
  jobId?: string;
  vmCount?: number;
  pointsCount?: number;
  policyUniqueId?: string;
  repositoryName?: string;
}

// Backup Object from /backupObjects endpoint (Swagger BackupObjectModel)
export interface VeeamBRBackupObject {
  id: string;
  name: string;
  platformName: PlatformType;   // Required, was optional string (now enum)
  type?: string;
  viType?: string;
  objectId?: string;
  path?: string;
  restorePointsCount?: number;
  platformId?: string;
  lastRunFailed?: boolean;
}

// Collected data structure
export interface VeeamBRCollectedData {
  jobs?: VeeamBRJob[];
  jobStates?: VeeamBRJobState[];
  sessions?: VeeamBRSession[];
  repositories?: VeeamBRRepository[];
  repositoryStates?: VeeamBRRepositoryState[];
  scaleOutRepositories?: VeeamBRScaleOutRepository[];
  proxies?: VeeamBRProxy[];
  proxyStates?: VeeamBRProxyState[];
  managedServers?: VeeamBRManagedServer[];
  backups?: VeeamBRBackup[];
  backupObjects?: VeeamBRBackupObject[];
  collectionTimestamp: string;
}

// Architecture node structure
export interface ArchitectureNode {
  item_id: string;
  label: string;
  object_id?: string;
  hw_type: string;
  subsystem: string;
  parents: string[];
  hostcfg_id?: string;
  metadata?: Record<string, any>;
}

// Health status item
export interface HealthStatusItem {
  name: string;
  item_id: string;
  label?: string;
  status: 'ok' | 'warning' | 'error' | 'unknown';
  data: string;
  location?: string;
}

// Architecture configuration
export interface ArchitectureConfig {
  hostcfg_id: string;
  hostalias: string;
  microservice: string;
}

