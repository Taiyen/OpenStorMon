import { BaseBackupInfrastructureObject } from "./BaseBackupInfrastructureObject ";

export class BackupProxyInfo extends BaseBackupInfrastructureObject {
  backupProxyId: number;
  proxyUidInVbr: string;
  enabled: boolean;
  version: string;
  type: string;
  state: string;
  runningTasks: number;
  maxConcurrentTasks: number;
  transportMode: string;
  throttlingEnabled: boolean;

  constructor(data: Partial<BackupProxyInfo>) {
    super(data);
    Object.assign(this, data);
  }

  getId(): number {
    return this.backupProxyId;
  }

  getUId(): string {
    return this.proxyUidInVbr;
  }
}
