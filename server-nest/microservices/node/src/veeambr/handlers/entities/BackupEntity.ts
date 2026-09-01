/**
 * Backup Entity for VeeamBR
 * Represents backups and backup objects from Veeam B&R API
 * Updated to match Swagger BackupModel / BackupObjectModel (v13)
 */

export interface BackupEntity {
  id: string;
  name: string;
  platformName?: string;        // PlatformType enum value
  platformId?: string;
  creationTime?: string;        // ISO datetime
  repositoryId?: string;
  repositoryName?: string;
  jobType?: string;             // JobType enum value
  jobId?: string;
  vmCount?: number;
  pointsCount?: number;
  policyUniqueId?: string;
  originalData?: any;
}

export interface BackupObjectEntity {
  id: string;
  name: string;
  platformName?: string;        // PlatformType enum value
  type?: string;
  viType?: string;
  objectId?: string;
  path?: string;
  restorePointsCount?: number;
  platformId?: string;
  lastRunFailed?: boolean;
  originalData?: any;
}

/**
 * Build item ID for backup
 */
export function buildBackupItemId(entity: BackupEntity, hostcfgId: string): string {
  return `${hostcfgId}_backup_${entity.id}`;
}

/**
 * Build item ID for backup object
 */
export function buildBackupObjectItemId(entity: BackupObjectEntity, hostcfgId: string): string {
  return `${hostcfgId}_backupobject_${entity.id}`;
}

/**
 * Get health status from backup restore points
 */
export function getBackupHealthStatus(pointsCount: number): 'ok' | 'warning' | 'error' | 'unknown' {
  if (pointsCount > 0) {
    return 'ok';
  }
  return 'warning';
}
