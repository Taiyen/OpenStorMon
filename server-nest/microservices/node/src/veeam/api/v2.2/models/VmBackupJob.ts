import { BaseBackupJob } from "./BaseBackupJob";

export class VmBackupJob extends BaseBackupJob {
  vmBackupJobUid: string | null = null;

  constructor(data: Partial<VmBackupJob> = {}) {
    super(data);
    Object.assign(this, data);
  }

  getJobId(): string {
    return this.validateId(this.vmBackupJobUid, "vmBackupJobUid");
  }
}