/**
 * Job Entity for VeeamBR
 * Represents a backup job from Veeam B&R API
 * Updated to match Swagger JobStateModel
 */

import { JobStatus, SessionResultType, JobWorkload, SessionProgress, VmInclude } from '../../Types';
import { 
  mapJobOperationalStatusToHealth, 
  mapSessionResultToHealth, 
  isJobActive as checkJobActive 
} from '../../helpers/StatusMapper';

export interface JobEntity {
  id: string;
  name: string;
  type: string;               // JobType enum: VSphereBackup, HyperVBackup, etc.
  description?: string;
  isDisabled?: boolean;

  // State info (from /jobs/states - Swagger JobStateModel)
  status?: JobStatus;         // Running, Enabled, Disabled, etc. (NOT Success/Warning/Failed!)
  lastResult?: SessionResultType; // None, Success, Warning, Failed
  lastRun?: string;           // ISO datetime
  nextRun?: string;           // ISO datetime
  nextRunPolicy?: string;     // Policy for next run
  progressPercent?: number;   // 0-100 (renamed from 'progress')
  workload?: JobWorkload;     // Application, CloudVm, File, Server, Workstation, Vm
  objectsCount?: number;      // Number of objects in job
  highPriority?: boolean;     // Job priority flag
  repositoryId?: string;      // Target repository ID
  repositoryName?: string;    // Target repository name
  sessionId?: string;         // Current/last session ID

  // Session progress data (from /jobs/states - SessionProgress)
  sessionProgress?: SessionProgress;

  // Virtual machines included in this job (from /jobs - VSphere/HyperV backup jobs only)
  virtualMachines?: VmInclude[];

  // Storage configuration (from /jobs)
  storageId?: string;
  retentionType?: string;           // "Days" = keep backups for N days | "RestorePoints" = keep last N restore points
  retentionQuantity?: number;       // Value for retentionType, e.g. type=Days quantity=7 means keep 7 days
  backupModeType?: string;          // Incremental, ReverseIncremental, Full, ...
  encryptionEnabled?: boolean;

  // Guest processing (from /jobs - VSphere/HyperV backup jobs only)
  appAwareProcessingEnabled?: boolean;  // VSS/application-consistent backup
  guestFsIndexingEnabled?: boolean;     // File system indexing inside VM
  fsIndexingSettings?: Array<{          // Per-VM indexing configuration
    vmName?: string;
    vmObjectId?: string;
    windowsMode?: string;               // Disable|IndexAll|IndexAllExcept|IndexOnly
    windowsPaths?: string[];            // Paths for windows mode (excluded or included)
    linuxMode?: string;                 // Disable|IndexAll|IndexAllExcept|IndexOnly
    linuxPaths?: string[];              // Paths for linux mode (excluded or included)
  }>;

  // Original API data
  originalData?: any;
}

/**
 * Map job type to subsystem (Swagger EJobType)
 * Each subsystem corresponds to a metrics table: metrics_veeambr_{subsystem}
 */
export function getJobSubsystemFromType(jobType: string): string {
  const typeMap: Record<string, string> = {
    // VM Backups -> metrics_veeambr_vmbackup
    'VSphereBackup': 'vmbackup',
    'HyperVBackup': 'vmbackup',
    'CloudDirectorBackup': 'vmbackup',

    // VM Replicas -> metrics_veeambr_vmreplica
    'VSphereReplica': 'vmreplica',

    // Agent Backups -> metrics_veeambr_agentbackup
    'WindowsAgentBackup': 'agentbackup',
    'LinuxAgentBackup': 'agentbackup',
    'WindowsAgentBackupWorkstationPolicy': 'agentbackup',
    'LinuxAgentBackupWorkstationPolicy': 'agentbackup',
    'WindowsAgentBackupServerPolicy': 'agentbackup',
    'LinuxAgentBackupServerPolicy': 'agentbackup',

    // File/Object Backups -> metrics_veeambr_filebackup
    'FileBackup': 'filebackup',
    'ObjectStorageBackup': 'filebackup',

    // Backup Copy -> metrics_veeambr_backupcopy
    'BackupCopy': 'backupcopy',
    'FileBackupCopy': 'backupcopy',
    'LegacyBackupCopy': 'backupcopy',

    // Cloud Backups -> metrics_veeambr_cloudbackup
    'CloudBackupAzure': 'cloudbackup',
    'CloudBackupAWS': 'cloudbackup',
    'CloudBackupGoogle': 'cloudbackup',

    // Entra ID -> metrics_veeambr_entraidbackup
    'EntraIDTenantBackup': 'entraidbackup',
    'EntraIDAuditLogBackup': 'entraidbackup',
    'EntraIDTenantBackupCopy': 'entraidbackup',

    // SureBackup -> metrics_veeambr_surebackup
    'SureBackupContentScan': 'surebackup',

    // Unknown -> metrics_veeambr_vmbackup (default)
    'Unknown': 'vmbackup'
  };

  return typeMap[jobType] || 'vmbackup';
}

/**
 * Get human-readable job type label (Swagger EJobType)
 */
export function getJobTypeLabel(jobType: string): string {
  const labelMap: Record<string, string> = {
    'Unknown': 'Unknown',
    'VSphereBackup': 'VM Backup (vSphere)',
    'HyperVBackup': 'VM Backup (Hyper-V)',
    'CloudDirectorBackup': 'Cloud Director Backup',
    'VSphereReplica': 'Replication (vSphere)',
    'WindowsAgentBackup': 'Agent Backup (Windows)',
    'LinuxAgentBackup': 'Agent Backup (Linux)',
    'WindowsAgentBackupWorkstationPolicy': 'Agent Backup (Windows Workstation)',
    'LinuxAgentBackupWorkstationPolicy': 'Agent Backup (Linux Workstation)',
    'WindowsAgentBackupServerPolicy': 'Agent Backup (Windows Server)',
    'LinuxAgentBackupServerPolicy': 'Agent Backup (Linux Server)',
    'FileBackup': 'File Backup',
    'ObjectStorageBackup': 'Object Storage Backup',
    'EntraIDTenantBackup': 'Entra ID Backup',
    'EntraIDAuditLogBackup': 'Entra ID Audit Log Backup',
    'EntraIDTenantBackupCopy': 'Entra ID Backup Copy',
    'BackupCopy': 'Backup Copy',
    'FileBackupCopy': 'File Backup Copy',
    'LegacyBackupCopy': 'Legacy Backup Copy',
    'CloudBackupAzure': 'Cloud Backup (Azure)',
    'CloudBackupAWS': 'Cloud Backup (AWS)',
    'CloudBackupGoogle': 'Cloud Backup (Google)',
    'SureBackupContentScan': 'SureBackup Content Scan'
  };

  return labelMap[jobType] || jobType;
}

/**
 * Check if job is active (running, starting or stopping)
 * Uses Swagger EJobStatus values
 */
export function isJobActive(status: string): boolean {
  return checkJobActive(status);
}

/**
 * Get health status from job's lastResult (SessionResultType)
 * Note: This should be called with lastResult, NOT status!
 * Status (EJobStatus) indicates operational state: Running, Enabled, Disabled, etc.
 * LastResult (SessionResultType) indicates job execution result: None, Success, Warning, Failed
 */
export function getJobHealthStatus(lastResult: string): 'ok' | 'warning' | 'error' | 'unknown' {
  return mapSessionResultToHealth(lastResult);
}

/**
 * Get health status from job's operational status (JobStatus)
 * Note: This checks if job is running/enabled, NOT the result!
 */
export function getJobOperationalStatus(status: string): 'ok' | 'warning' | 'error' | 'unknown' {
  return mapJobOperationalStatusToHealth(status);
}
