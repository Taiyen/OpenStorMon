export abstract class BaseTierExtent {
  extentUid: string;
  scaleoutRepositoryId: number;
  underlyingRepositoryId: number;
  isImmutable: boolean;

  protected constructor(data: Partial<BaseTierExtent>) {
    Object.assign(this, data);
  }

  getUId(): string {
    return this.extentUid;
  }
  getId(): number {
    return this.scaleoutRepositoryId;
  }
}
