import { BaseRepository } from "./BaseRepository";


export class ObjectStorageInfo extends BaseRepository {
  // Base properties from API definition
  objectStorageId: number;
  objectStorageUidInVbr: string;
  backupServerId: number;
  name: string;
  description: string;
  region: string;
  bucket: string;

  // Additional properties from API definition
  runningTasks: number;
  usedSpaceBytes: number;
  consuptionLimitGb: number;
  isImmutable: boolean;
  immutabilityIntervalDays: number;
  concurrentJobsMax: number;
  concurrentJobsNow: number;

  constructor(data: Partial<ObjectStorageInfo>) {
    super(data);
    Object.assign(this, data);
  }

  getId(): number {
    return this.objectStorageId;
  }

  getUId(): string {
    return this.objectStorageUidInVbr;
  }
}
