// Model pro chranene virtualni stroje
export class ProtectedVirtualMachine {
  vmId: string | null = null;
  vmUidInVbr: string | null = null;
  // The vmUidInVbr is a unique identifier assigned to protected virtual
  // machines within Veeam Backup & Replication system, while vmIdInHypervisor
  // (or MoRef ID for VMware) is the corresponding identifier assigned by the
  // hypervisor platform. These IDs create a mapping between Veeam's internal
  // database and the actual VM objects in the virtualization environment,
  // enabling proper communication between the backup system and hypervisor
  // during backup and restore operations.
  vmIdInHypervisor: string | null = null;
  backupServerId: number | null = null;
  backupServerName: string | null = null;
  name: string | null = null;
  platform: string | null = null;
  parentHostName: string | null = null;
  ipAddresses: string[] | null = null;
  usedSourceSizeBytes: number | null = null;
  provisionedSourceSizeBytes: number | null = null;
  lastProtectedDate: Date | null = null;
  jobUid: string | null = null;
  jobName: string | null = null;

  constructor(data: Partial<ProtectedVirtualMachine> = {}) {
    if (data.lastProtectedDate && typeof data.lastProtectedDate === 'string') {
      data.lastProtectedDate = new Date(data.lastProtectedDate);
    }

    Object.assign(this, data);
  }

  getUid(): string {
    if (!this.vmUidInVbr) {
      throw new Error(`Missing vmUidInVbr for VM: ${this.name ?? "Unknown VM"}`);
    }
    return this.vmUidInVbr;
  }

  getLastProtectionTimestamp(): number | null {
    return this.lastProtectedDate ? this.lastProtectedDate.getTime() : null;
  }
}