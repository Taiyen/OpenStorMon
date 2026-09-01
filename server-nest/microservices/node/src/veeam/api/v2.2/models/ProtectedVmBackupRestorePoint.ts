// Model for restore points of virtual machines
export class ProtectedVmBackupRestorePoint {
  restorePointUid: string | null = null;
  backupUid: string | null = null;
  vmUidInVbr: string | null = null;
  jobUid: string | null = null;
  jobName: string | null = null;
  repositoryUid: string | null = null;
  sizeBytes: number | null = null;
  usedSourceSizeBytes: number | null = null;
  fileCreationDate: Date | null = null;
  isIncremental: boolean = false;
  immutableTill: Date | null = null;

  constructor(data: Partial<ProtectedVmBackupRestorePoint> = {}) {
    if (data.fileCreationDate && typeof data.fileCreationDate === 'string') {
      data.fileCreationDate = new Date(data.fileCreationDate);
    }

    if (data.immutableTill && typeof data.immutableTill === 'string') {
      data.immutableTill = new Date(data.immutableTill);
    }

    Object.assign(this, data);
  }

  getUid(): string {
    if (!this.restorePointUid) {
      throw new Error(`Missing restorePointUid for restore point of VM: ${this.vmUidInVbr ?? "Unknown VM"}`);
    }
    return this.restorePointUid;
  }

  getCreationTimestamp(): number | null {
    return this.fileCreationDate ? this.fileCreationDate.getTime() : null;
  }

  getImmutableTimestamp(): number | null {
    return this.immutableTill ? this.immutableTill.getTime() : null;
  }
}