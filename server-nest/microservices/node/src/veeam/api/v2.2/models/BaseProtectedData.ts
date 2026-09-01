export abstract class BaseProtectedData {
  id: string;
  name: string;
  backupServerId: number;
  jobId: string;
  jobName: string;
  repositoryId: string;
  repositoryName: string;
  lastBackupTime: string;
  lastBackupSize: number;
  totalBackupSize: number;
  status: string;

  constructor(data: any) {
    this.id = data.id;
    this.name = data.name;
    this.backupServerId = data.backupServerId;
    this.jobId = data.jobId;
    this.jobName = data.jobName;
    this.repositoryId = data.repositoryId;
    this.repositoryName = data.repositoryName;
    this.lastBackupTime = data.lastBackupTime;
    this.lastBackupSize = data.lastBackupSize;
    this.totalBackupSize = data.totalBackupSize;
    this.status = data.status;
  }
}
