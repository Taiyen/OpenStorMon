import { BaseBackupJob } from "./BaseBackupJob";

export class BackupToTapeJob extends BaseBackupJob {
  backupToTapeJobUid: string | null = null;

  constructor(data: Partial<BackupToTapeJob> = {}) {
    super(data);
    Object.assign(this, data);
  }

  getJobId(): string {
    return this.validateId(this.backupToTapeJobUid, "backupToTapeJobUid");
  }
}