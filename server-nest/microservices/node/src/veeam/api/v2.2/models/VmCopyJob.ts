import { BaseBackupJob } from "./BaseBackupJob";

export class VmCopyJob extends BaseBackupJob {
  vmCopyJobUid: string | null = null;

  constructor(data: Partial<VmCopyJob> = {}) {
    super(data);
    Object.assign(this, data);
  }

  getJobId(): string {
    return this.validateId(this.vmCopyJobUid, "vmCopyJobUid");
  }
}