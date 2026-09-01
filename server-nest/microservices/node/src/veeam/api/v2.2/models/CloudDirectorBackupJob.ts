import { BaseBackupJob } from "./BaseBackupJob";
export class CloudDirectorBackupJob extends BaseBackupJob {
  cloudDirectorBackupJobUid: string | null = null;

  constructor(data: Partial<CloudDirectorBackupJob> = {}) {
    super(data);
    Object.assign(this, data);
  }

  getJobId(): string {
    return this.validateId(this.cloudDirectorBackupJobUid, "cloudDirectorBackupJobUid");
  }
}