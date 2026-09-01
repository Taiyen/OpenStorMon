import { BaseBackupJob } from "./BaseBackupJob";

export class SureBackupJob extends BaseBackupJob {
  sureBackupJobUid: string | null = null;

  constructor(data: Partial<SureBackupJob> = {}) {
    super(data);
    Object.assign(this, data);
  }

  getJobId(): string {
    return this.validateId(this.sureBackupJobUid, "sureBackupJobUid");
  }
}