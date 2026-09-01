import { BaseBackupInfrastructureObject } from "./BaseBackupInfrastructureObject ";

export class TapeServerInfo extends BaseBackupInfrastructureObject {
  tapeServerId: number;
  tapeServerUidInVbr: string;
  version: string;
  upgradeRequired: boolean;

  constructor(data: Partial<TapeServerInfo>) {
    super(data);
    Object.assign(this, data);
  }

  getId(): number {
    return this.tapeServerId;
  }

  getUId(): string {
    return this.tapeServerUidInVbr;
  }
}
