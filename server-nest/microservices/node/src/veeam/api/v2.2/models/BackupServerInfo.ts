// models/BackupServerInfo.ts

export class BackupServerInfo {
  backupServerId: number;
  enterpriseManagerId: number | null;
  name: string;
  version: string;
  connectionError: string | null;
  connectionState: string;
  isConfigurationBackupEnabled: boolean;
  isCloudConnect: boolean;
  intelligentDiagnosticsEnabled: boolean | null;
  remediationActionsEnabled: boolean | null;
  lastBestPracticeCheckDate: string | null;
  bestPracticeCheckStatus: string;

  constructor(data: Partial<BackupServerInfo> = {}) {
    Object.assign(this, data);
  }

  getObjectId(): number {
    return this.backupServerId;
  }
}
