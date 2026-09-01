import { IProtectedFileShareBackupInfo, FileShareBackupJobType, ProtectedDataRepositoryInfo } from '../../../Types';

export class ProtectedFileShareBackupInfo implements IProtectedFileShareBackupInfo {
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

  constructor(data: any) {
    this.backupUid = data.backupUid;
    this.fileShareUidInVbr = data.fileShareUidInVbr;
    this.jobUid = data.jobUid;
    this.jobName = data.jobName;
    this.jobType = data.jobType;
    this.backupSize = data.backupSize;
    this.archiveSize = data.archiveSize;
    this.restorePoints = data.restorePoints;
    this.lastProtectedDate = data.lastProtectedDate;
    this.repository = data.repository;
    this.archiveRepository = data.archiveRepository;
    this.backupServerId = data.backupServerId;
    this.backupServerName = data.backupServerName;
  }
}