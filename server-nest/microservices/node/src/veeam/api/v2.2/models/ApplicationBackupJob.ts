import { BaseBackupJob } from "./BaseBackupJob";

export class ApplicationBackupJob extends BaseBackupJob {
  applicationBackupJobUid: string | null = null;

  constructor(data: Partial<ApplicationBackupJob> = {}) {
    super(data);
    Object.assign(this, data);
  }

  getJobId(): string {
    return this.validateId(this.applicationBackupJobUid, "applicationBackupJobUid");
  }
}