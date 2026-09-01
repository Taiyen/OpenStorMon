import { BaseRepository } from "./BaseRepository";

export class ApplicationInfo extends BaseRepository {

  applicationId: number;
  applicationUidInVbr: string;
  platform: string;
  protectionGroups: { groupUid: string; groupName: string }[];
  ipAddress: string;
  businessViewGroupIds: number[];

  constructor(data: Partial<ApplicationInfo>) {
    super(data);
    Object.assign(this, data);
  }

  getId(): number {
    return this.applicationId;
  }

  getUId(): string {
    return this.applicationUidInVbr;
  }
}
