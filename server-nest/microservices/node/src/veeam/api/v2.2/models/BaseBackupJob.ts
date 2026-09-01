import { IBackupJob, JobStatusEnum } from "../../../Types";

export abstract class BaseBackupJob implements IBackupJob {
  // Common job properties
  guid?: string | undefined; // Can be undefined per API response
  status: string = 'Unknown'; // "Unknown" "None" "Success" "Warning" "Failed" "Running"
  name: string | null = null;
  backupServerId: number | null = null;
  // Timestamp of the last run
  lastRun: Date | null = null;
  // Duration of the last run in seconds
  lastRunDurationSec: number | null = null;
  // Average duration in seconds
  avgDurationSec: number | null = null;
  // Amount of transferred data for the last run in bytes
  lastTransferredDataBytes: number | null = null;

  // The constructor takes partial data so we can do flexible object assignment
  protected constructor(data: Partial<BaseBackupJob> = {}) {
    // Convert string to Date if needed
    if (data.lastRun && typeof data.lastRun === 'string') {
      data.lastRun = new Date(data.lastRun);
    }
    Object.assign(this, data);
  }

  // Getters
  get jobStatusNumeric(): number {

    const normalizedStatus = this.status.trim().toLowerCase();

    switch (normalizedStatus) {
      case "unknown": return JobStatusEnum.Unknown;
      case "none": return JobStatusEnum.None;
      case "success": return JobStatusEnum.Success;
      case "warning": return JobStatusEnum.Warning;
      case "failed": return JobStatusEnum.Failed;
      case "running": return JobStatusEnum.Running;
      default:
        // console.log(`Unknown status: "${this.status}"`);
        return JobStatusEnum.Unknown;
    }
  }

  get lastRunDurationMs(): number {
    return (this.lastRunDurationSec ?? 0) * 1000;
  }

  // Setter pro lastRunDurationMs - uloží hodnotu jako sekundy
  set lastRunDurationMs(value: number) {
    this.lastRunDurationSec = value / 1000;
  }

  get avgDurationMs(): number {
    return (this.avgDurationSec ?? 0) * 1000;
  }

  get lastRunTimestamp(): number | null {
    return this.lastRun ? this.lastRun.getTime() : null;
  }

  protected validateId(id: string | null | undefined, idName: string): string {
    if (!id) {
      throw new Error(`Missing ${idName} for job: ${this.name ?? "Unknown Job"}`);
    }
    return id;
  }

  abstract getJobId(): string;
}
