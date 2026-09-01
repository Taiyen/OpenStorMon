import { BaseBackupInfrastructureObject } from "./BaseBackupInfrastructureObject ";

export class BackupAgentInfo extends BaseBackupInfrastructureObject {

  backupAgentId: number;
  backupAgentUidInVbr: string;
  protectionGroups: { groupUid: string; groupName: string }[];
  platform: string;
  operationMode: string;
  status: string;
  version: string;
  ipAddresses: string[];
  lastProtectedDate: string | null;
  businessViewGroupIds: number[];

  constructor(data: Partial<BackupAgentInfo>) {
    super(data);
    Object.assign(this, data);
  }

  getId(): number {
    return this.backupAgentId;
  }

  getUId(): string {
    return this.backupAgentUidInVbr;
  }
}
