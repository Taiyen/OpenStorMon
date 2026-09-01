import { BaseBackupJob } from "./BaseBackupJob";

export class FileToTapeJob extends BaseBackupJob {
  fileToTapeJobUid: string | null = null;

  constructor(data: Partial<FileToTapeJob> = {}) {
    super(data);

    Object.assign(this, data);
  }

  getJobId(): string {
    return this.validateId(this.fileToTapeJobUid, "fileToTapeJobUid");
  }
}
