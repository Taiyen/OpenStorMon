import { IProtectedApplicationDatabaseBackupInfo, ProtectedApplicationPlatform, ProtectedDataRepositoryInfo } from '../../../Types';

export class ProtectedDatabaseBackupInfo implements IProtectedApplicationDatabaseBackupInfo {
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

  constructor(data: any) {
    this.backupUid = data.backupUid;
    this.databaseUidInVbr = data.databaseUidInVbr;
    this.databaseName = data.databaseName;
    this.applicationUidInVbr = data.applicationUidInVbr;
    this.applicationName = data.applicationName;
    this.applicationPlatform = data.applicationPlatform;
    this.backupServerId = data.backupServerId;
    this.backupServerName = data.backupServerName;
    this.jobUid = data.jobUid;
    this.jobName = data.jobName;
    this.sessionTasks = data.sessionTasks;
    this.successSessionTasks = data.successSessionTasks;
    this.failedSessionTasks = data.failedSessionTasks;
    this.warningSessiontasks = data.warningSessiontasks;
    this.lastDatabaseProtectionDate = data.lastDatabaseProtectionDate;
    this.lastLogProtectionDate = data.lastLogProtectionDate;
    this.repository = data.repository; 
  }
}