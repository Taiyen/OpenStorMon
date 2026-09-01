// Model pro zálohy virtuálních strojů
export class VmBackup {
  backupUid: string | null = null;
  vmUidInVbr: string | null = null;
  jobUid: string | null = null;
  jobName: string | null = null;
  type: string | null = null;
  totalRestorePointSizeBytes: number | null = null;
  latestRestorePointSizeBytes: number | null = null;
  restorePoints: number | null = null;
  lastProtectionDate: string | null = null;
  backupServerId: number | null = null;
  backupServerName: string | null = null;
  repository: string | null = null;

  constructor(data: Partial<VmBackup> = {}) {
    if (data.lastProtectionDate && typeof data.lastProtectionDate === 'string') {
      data.lastProtectionDate = new Date(data.lastProtectionDate).toISOString();
    }
    Object.assign(this, data);
  }

  getUid(): string {
    if (!this.backupUid) {
      throw new Error(`Missing backupUid for VM backup: ${this.vmUidInVbr ?? "Unknown VM"}`);
    }
    return this.backupUid;
  }

  getLastProtectionTimestamp(): number | null {
    return this.lastProtectionDate ? new Date(this.lastProtectionDate).getTime() : null;
  }
}