export abstract class BaseBackupInfrastructureObject {

  name: string = "";
  version: string | null = null;
  state: string | null = null;
  upgradeRequired: boolean | null = null;
  backupServerId: number;

  protected constructor(data: Partial<BaseBackupInfrastructureObject> = {}) {
    Object.assign(this, data);
  }

  abstract getId(): number;

  abstract getUId(): string;
}