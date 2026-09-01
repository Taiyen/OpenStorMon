import { IProtectedObjectStorageBackupInfo, ObjectStorageBackupJobType, ProtectedDataRepositoryInfo } from '../../../Types';

export class ProtectedObjectStorageBackupInfo implements IProtectedObjectStorageBackupInfo {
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

  constructor(data: any) {
    this.backupUid = data.backupUid;
    this.objectStorageUidInVbr = data.objectStorageUidInVbr;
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