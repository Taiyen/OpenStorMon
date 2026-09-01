/**
 * Backup Handler for VeeamBR
 * Handles backups and backup objects from /backups and /backupObjects endpoints
 */

import { VeeamBRCollectedData, ArchitectureNode, HealthStatusItem } from '../Types';
import { 
  BackupEntity, 
  BackupObjectEntity, 
  buildBackupItemId, 
  buildBackupObjectItemId, 
  getBackupHealthStatus 
} from './entities/BackupEntity';

export class BackupHandler {
  readonly entityType = 'backup';

  /**
   * Check if data contains backups
   */
  canHandle(apiData: VeeamBRCollectedData): boolean {
    return !!(apiData?.backups && Array.isArray(apiData.backups)) ||
      !!(apiData?.backupObjects && Array.isArray(apiData.backupObjects));
  }

  /**
   * Extract backup entities from API response
   */
  extractBackupEntities(apiData: VeeamBRCollectedData): BackupEntity[] {
    const entities: BackupEntity[] = [];
    const backups = apiData?.backups || [];

    for (const backup of backups) {
      if (!backup.id) continue;

      const entity: BackupEntity = {
        id: backup.id,
        name: backup.name || `Backup ${backup.id}`,
        platformName: backup.platformName,
        platformId: backup.platformId,
        creationTime: backup.creationTime,
        repositoryId: backup.repositoryId,
        repositoryName: backup.repositoryName,
        jobType: backup.jobType,
        jobId: backup.jobId,
        vmCount: backup.vmCount,
        pointsCount: backup.pointsCount,
        policyUniqueId: backup.policyUniqueId,
        originalData: backup
      };

      entities.push(entity);
    }

    return entities;
  }

  /**
   * Extract backup object entities from API response
   */
  extractBackupObjectEntities(apiData: VeeamBRCollectedData): BackupObjectEntity[] {
    const entities: BackupObjectEntity[] = [];
    const objects = apiData?.backupObjects || [];

    for (const obj of objects) {
      if (!obj.id) continue;

      const entity: BackupObjectEntity = {
        id: obj.id,
        name: obj.name || `Object ${obj.id}`,
        platformName: obj.platformName,
        type: obj.type,
        viType: obj.viType,
        objectId: obj.objectId,
        path: obj.path,
        restorePointsCount: obj.restorePointsCount,
        platformId: obj.platformId,
        lastRunFailed: obj.lastRunFailed,
        originalData: obj
      };

      entities.push(entity);
    }

    return entities;
  }

  /**
   * Get architecture items for backups
   */
  getArchitectureItems(
    apiData: VeeamBRCollectedData,
    hostcfgId: string,
    hwType: string
  ): ArchitectureNode[] {
    const items: ArchitectureNode[] = [];

    // Backup entities
    const backupEntities = this.extractBackupEntities(apiData);
    for (const entity of backupEntities) {
      items.push({
        item_id: buildBackupItemId(entity, hostcfgId),
        label: entity.name,
        object_id: entity.id,
        hw_type: hwType,
        subsystem: 'backup',
        parents: [`${hostcfgId}_backups_id`],
        metadata: {
          jobType: entity.jobType,
          platformName: entity.platformName,
          jobId: entity.jobId,
          vmCount: entity.vmCount,
          pointsCount: entity.pointsCount
        }
      });
    }

    return items;
  }

  /**
   * Generate performance metrics for backups
   */
  generatePerformance(
    apiData: VeeamBRCollectedData,
    hostcfgId: string,
    timestamp: number
  ): Record<string, any> {
    const result: Record<string, any> = {
      backup: {}
    };

    const entities = this.extractBackupEntities(apiData);
    for (const entity of entities) {
      const itemId = buildBackupItemId(entity, hostcfgId);

      result.backup[itemId] = {
        [timestamp.toString()]: {
          vm_count: entity.vmCount || 0,
          restore_points_count: entity.pointsCount || 0
        }
      };
    }

    return result;
  }

  /**
   * Generate configuration for backups
   * Note: Backup objects are not included - they are detail data stored elsewhere
   */
  generateConfiguration(
    apiData: VeeamBRCollectedData,
    hostcfgId: string,
    timestamp: number
  ): Record<string, any> {
    const result: Record<string, any> = {};

    // Backup configuration only (backup objects are not in architecture)
    const backupEntities = this.extractBackupEntities(apiData);
    for (const entity of backupEntities) {
      const itemId = buildBackupItemId(entity, hostcfgId);

      result[itemId] = {
        backup_id: entity.id,
        name: entity.name,
        platform_name: entity.platformName,
        platform_id: entity.platformId,
        creation_time: entity.creationTime,
        repository_id: entity.repositoryId,
        repository_name: entity.repositoryName,
        job_type: entity.jobType,
        job_id: entity.jobId,
        vm_count: entity.vmCount,
        restore_points_count: entity.pointsCount,
        timestamp
      };
    }

    return result;
  }

  /**
   * Generate health status for backups
   * @deprecated - Backups are not supported
   */
  generateHealthStatus(
    apiData: VeeamBRCollectedData,
    hostcfgId: string
  ): HealthStatusItem[] {
    const items: HealthStatusItem[] = [];

    const entities = this.extractBackupEntities(apiData);
    for (const entity of entities) {
      const itemId = buildBackupItemId(entity, hostcfgId);
      const status = getBackupHealthStatus(entity.pointsCount || 0);
      const message = `${entity.name}: ${entity.pointsCount || 0} restore points, ${entity.vmCount || 0} VMs`;

      items.push({
        name: entity.name,
        item_id: itemId,
        status,
        data: message
      });
    }

    return items;
  }
}
