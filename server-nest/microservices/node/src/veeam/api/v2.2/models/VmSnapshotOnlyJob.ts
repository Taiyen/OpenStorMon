import { BaseBackupJob } from "./BaseBackupJob";

export class VmSnapshotOnlyJob extends BaseBackupJob {
  vmSnapshotOnlyJobUid: string | null = null;

  constructor(data: Partial<VmSnapshotOnlyJob> = {}) {
    super(data);
    Object.assign(this, data);
  }

  getJobId(): string {
    return this.validateId(this.vmSnapshotOnlyJobUid, "vmSnapshotOnlyJobUid");
  }
}