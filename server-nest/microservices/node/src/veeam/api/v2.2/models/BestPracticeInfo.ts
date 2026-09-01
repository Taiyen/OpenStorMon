import { BaseBackupInfrastructureObject } from "./BaseBackupInfrastructureObject ";

export class BestPracticeInfo extends BaseBackupInfrastructureObject {

  bestPracticeUid: string;
  bestPracticeName: string;
  recommendation: string;
  status: string;
  group: string;

  constructor(data: Partial<BestPracticeInfo>) {
    super(data);
    Object.assign(this, data);
  }

  getUId(): string {
    return this.bestPracticeUid;
  }

  getId(): number {
    return null;
  }
}
