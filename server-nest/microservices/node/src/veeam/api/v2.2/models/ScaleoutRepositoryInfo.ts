import { BaseRepository } from "./BaseRepository";

export class ScaleoutRepositoryInfo extends BaseRepository {
  scaleoutRepositoryId: number;
  scaleoutRepositoryUidInVbr: string;
  outOfSpaceInDays: number;
  scaleoutRepositoryPolicy: string;
  copyPolicy: boolean;
  movePolicyInDays: number;
  archivingPolicyInDays: number;
  encryptArchivedData: boolean;

  constructor(data: Partial<ScaleoutRepositoryInfo>) {
    super(data);
    Object.assign(this, data);
  }

  getId(): number {
    return this.scaleoutRepositoryId;
  }

  getUId(): string {
    return this.scaleoutRepositoryUidInVbr;
  }
}
