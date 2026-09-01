export class PerformanceTierExtentInfo {
  extentUid: string;
  scaleoutRepositoryId: number;
  repositoryType: string;
  underlyingRepositoryId: number;
  isImmutable: boolean;
  immutabilityIntervalDays: number | null;

  constructor(data: Partial<PerformanceTierExtentInfo>) {
    Object.assign(this, data);
  }

  getId(): number {
    return this.scaleoutRepositoryId;
  }

  getUId(): string {
    return this.extentUid;
  }
}
