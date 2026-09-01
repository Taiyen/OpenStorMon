// Model pro body obnoveni replikace virtualnich stroju
export class ProtectedVmReplicaRestorePoint {
  replicaRestorePointUid: string | null = null;
  vmUidInVbr: string | null = null;
  backupUid: string | null = null;
  jobUid: string | null = null;
  jobName: string | null = null;
  hardwarePlan: string | null = null;
  creationDate: Date | null = null;

  constructor(data: Partial<ProtectedVmReplicaRestorePoint> = {}) {
    if (data.creationDate && typeof data.creationDate === 'string') {
      data.creationDate = new Date(data.creationDate);
    }

    Object.assign(this, data);
  }

  getUid(): string {
    if (!this.replicaRestorePointUid) {
      throw new Error(`Missing replicaRestorePointUid for replica restore point of VM: ${this.vmUidInVbr ?? "Unknown VM"}`);
    }
    return this.replicaRestorePointUid;
  }

  getCreationTimestamp(): number | null {
    return this.creationDate ? this.creationDate.getTime() : null;
  }
}