import { BaseRepository } from "./BaseRepository";

export class BackupRepositoryInfo extends BaseRepository {

  repositoryId: number;
  repositoryUidInVbr: string;
  backupServerId: number;
  path: string;
  maxConcurrentTasks: number;
  isImmutable: boolean;

  constructor(data: Partial<BackupRepositoryInfo>) {
    super(data);
    Object.assign(this, data);
  }

  getId(): number {
    return this.repositoryId;
  }
  getUId(): string {
    return this.repositoryUidInVbr;
  }


}
