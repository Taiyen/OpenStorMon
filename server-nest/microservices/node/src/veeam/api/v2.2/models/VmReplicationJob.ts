import { BaseBackupJob } from "./BaseBackupJob";

export class VmReplicationJob extends BaseBackupJob {
  vmReplicationJobUid: string | null = null;
  constructor(data: Partial<VmReplicationJob> = {}) {
    super(data);
    Object.assign(this, data);
  }

  getJobId(): string {
    return this.validateId(this.vmReplicationJobUid, "vmReplicationJobUid");
  }
}