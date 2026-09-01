import { BaseBackupJob } from "./BaseBackupJob";

export class TransactionLogBackupJob extends BaseBackupJob {
  transactionJobUid: string | null = null;

  constructor(data: Partial<TransactionLogBackupJob> = {}) {
    super(data);
    Object.assign(this, data);
  }

  getJobId(): string {
    return this.validateId(this.transactionJobUid, "transactionJobUid");
  }
}