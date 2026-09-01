import { BaseBackupJob } from "./BaseBackupJob";

export class ObjectStorageBackupJob extends BaseBackupJob {
  // API can return null, undefined, or string (Swagger uses optional: string | undefined)
  objectStorageBackupJobUid?: string | null;

  constructor(data: Partial<ObjectStorageBackupJob> = {}) {
    // Fix Veeam API typo: "objectStoraBackupJobUid" (missing "ge" in "Storage")
    // Note: This is an OFFICIAL typo in Veeam API documentation, not our bug
    // API field can be NULL according to documentation: "string or null <uuid>"
    // Map the incorrectly named field from API to the correct property name before calling super
    if ('objectStoraBackupJobUid' in data && !(data as any).objectStorageBackupJobUid) {
      (data as any).objectStorageBackupJobUid = (data as any).objectStoraBackupJobUid;
    }

    super(data);
  }

  getJobId(): string {
    // Per Veeam API docs: objectStoraBackupJobUid can be "string or null"
    // If null/undefined, throw error - job will be skipped and logged
    return this.validateId(this.objectStorageBackupJobUid, "objectStorageBackupJobUid");
  }
}