import { BaseRepository } from "./BaseRepository";

export class ExternalRepositoryInfo extends BaseRepository {
  externalRepositoryId: number;
  externalRepositoryUidInVbr: string;
  isDecryptionEnabled: boolean;
  region: string;
  bucket: string;
  type: string;
  description: string;

  constructor(data: Partial<ExternalRepositoryInfo>) {
    super(data);
    Object.assign(this, data);
  }

  getId(): number {
    return this.externalRepositoryId;
  }

  getUId(): string {
    return this.externalRepositoryUidInVbr;
  }

}
