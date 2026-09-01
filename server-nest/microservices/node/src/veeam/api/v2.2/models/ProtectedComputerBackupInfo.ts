import { IProtectedComputerBackupInfo, AgentBackupJobType, ProtectedDataRepositoryInfo } from '../../../Types';

export class ProtectedComputerBackupInfo implements IProtectedComputerBackupInfo {
  /** UID assigned to a backup chain. */
  backupUid?: string;
  /** Host name of a protected computer. */
  name?: string | undefined;
  /** UID assigned to a protected computer. */
  computerUidInVbr?: string | undefined;
  /** UID assigned to a backup job. */
  jobUid?: string | undefined;
  /** Name of a backup job. */
  jobName?: string | undefined;
  /** Type of a backup job. */
  jobType?: AgentBackupJobType;
  /** Used space on protected computer disks, in bytes. */
  usedSourceSizeBytes?: number | undefined;
  /** Total space on protected computer disks, in bytes. */
  provisionedSourceSizeBytes?: number | undefined;
  /** Total size of all restore points, in bytes. */
  totalRestorePointSizeBytes?: number | undefined;
  /** Size of the latest restore point, in bytes. */
  latestRestorePointSizeBytes?: number | undefined;
  /** Number of restore points. */
  restorePoints?: number;
  /** Time and date of the latest restore point creation. */
  lastProtectedDate?: Date | undefined;
  /** Information on a target backup repository. */
  repository?: ProtectedDataRepositoryInfo | undefined;
  /** ID assigned to a Veeam Backup & Replication server. */
  backupServerId?: number | undefined;
  /** Name of a Veeam Backup & Replication server. */
  backupServerName?: string | undefined;

  constructor(data: any) {
    this.backupUid = data.backupUid;
    this.name = data.name;
    this.computerUidInVbr = data.computerUidInVbr;
    this.jobUid = data.jobUid;
    this.jobName = data.jobName;
    this.jobType = data.jobType;
    this.usedSourceSizeBytes = data.usedSourceSizeBytes;
    this.provisionedSourceSizeBytes = data.provisionedSourceSizeBytes;
    this.totalRestorePointSizeBytes = data.totalRestorePointSizeBytes;
    this.latestRestorePointSizeBytes = data.latestRestorePointSizeBytes;
    this.restorePoints = data.restorePoints;
    this.lastProtectedDate = data.lastProtectedDate;
    this.repository = data.repository;
    this.backupServerId = data.backupServerId;
    this.backupServerName = data.backupServerName;
  }
}