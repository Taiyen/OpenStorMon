/**
 * CommCell Handler
 * Handles CommCell/CommServe from GET /Commcell endpoint
 */

import { BaseEntityHandler } from '../base/BaseEntityHandler';
import { Entity, ArchitectureMetadata, HealthStatusItem } from '../base/ArchitectureInterfaces';
import { PathBuilder } from '../builders/PathBuilder';

/**
 * CommCell Entity
 */
export interface CommCellEntity extends Entity {
  id: number;                    // commCellId
  guid?: string;                 // csGUID
  commCellName: string;
  hostName?: string;
  version?: string;
  osType?: string;
}

/**
 * CommCell Handler
 * Processes CommCell/CommServe configuration and status
 */
export class CommCellHandler extends BaseEntityHandler<CommCellEntity> {
  readonly entityType = 'commcell';

  /**
   * Extract CommCell from GET /Commcell response
   */
  extractEntities(apiData: any): CommCellEntity[] {
    const entities: CommCellEntity[] = [];

    const commServ = apiData?.commServ;
    if (!commServ || !commServ.commcell) return entities;

    entities.push({
      id: commServ.commcell.commCellId || 0,
      guid: commServ.commcell.csGUID,
      commCellName: commServ.commcell.commCellName || '',
      hostName: commServ.hostName,
      version: commServ.csVersionInfo || commServ.releaseName,
      osType: commServ.osType
    });

    return entities;
  }

  /**
   * Build parents - CommCell is the root device node
   */
  buildParents(commCell: CommCellEntity, pathBuilder: PathBuilder): string[] {
    // CommCell appears directly under root (hostcfg_id)
    return pathBuilder.buildPath([]);
  }

  /**
   * Build label for CommCell
   */
  buildLabel(commCell: CommCellEntity): string {
    return commCell.commCellName || `CommCell-${commCell.id}`;
  }

  /**
   * Build metadata
   */
  buildMetadata(commCell: CommCellEntity): ArchitectureMetadata {
    return {
      role: 'primary',
      object_type: 'commcell',
      tabs: ['overview', 'configuration', 'details']
    };
  }

  /**
   * Override buildItemId - CommCell is the root device
   * Return hostcfgId directly instead of composite ID
   */
  buildItemId(entity: CommCellEntity, hostcfgId: string): string {
    return hostcfgId;
  }

  /**
   * Check if data contains CommCell
   */
  canHandle(apiData: any): boolean {
    return !!(apiData?.commServ?.commcell);
  }

  /**
   * Generate configuration for CommCell
   */
  generateConfiguration(
    apiData: any,
    hostcfgId: string,
    timestamp: number
  ): Record<string, any> {
    const result: Record<string, any> = {};

    const commServ = apiData?.commServ;
    if (!commServ || !commServ.commcell) return result;

    const entity: CommCellEntity = {
      id: commServ.commcell.commCellId || 0,
      guid: commServ.commcell.csGUID,
      commCellName: commServ.commcell.commCellName || ''
    };

    const itemId = this.buildItemId(entity, hostcfgId);

    result[itemId] = {
      // Basic info
      commcell_name: commServ.commcell.commCellName,
      commcell_id: commServ.commcell.commCellId,
      cs_guid: commServ.commcell.csGUID,
      hostname: commServ.hostName,

      // Version info
      version: commServ.csVersionInfo || commServ.releaseName,
      cs_version_info: commServ.csVersionInfo,
      release_name: commServ.releaseName,
      release_id: commServ.releaseId,

      // OS info
      os_type: commServ.osType,

      // Timezone info
      timezone: commServ.timeZone,
      timezone_id: commServ.csTimeZone?.TimeZoneID,
      timezone_name: commServ.csTimeZone?.TimeZoneName,

      // SP versions
      current_sp_version: commServ.currentSPVersion,
      installed_sp_version: commServ.installedSPVersion,

      timestamp: timestamp
    };

    return result;
  }

  /**
   * Generate health status
   * If API responds, CommServ is online
   * @deprecated - CommCell is no longer supported
   */
  generateHealthStatus(
    apiData: any,
    hostcfgId: string
  ): HealthStatusItem[] {
    const items: HealthStatusItem[] = [];

    const commServ = apiData?.commServ;
    if (!commServ || !commServ.commcell) return items;

    const entity: CommCellEntity = {
      id: commServ.commcell.commCellId || 0,
      guid: commServ.commcell.csGUID,
      commCellName: commServ.commcell.commCellName || ''
    };

    const itemId = this.buildItemId(entity, hostcfgId);

    items.push({
      name: commServ.commcell.commCellName || 'CommCell',
      item_id: itemId,
      status: 'ok', // If API responds, CommServ is online
      data: 'CommServe is online and operational'
    });

    return items;
  }

  /**
   * Generate performance metrics for device (CommCell level)
   * Aggregates metrics from jobs and storage
   * Returns structure: { item_id: { timestamp: { metrics } } }
   *
   * IMPORTANT: Storage aggregation logic differs by deployment type:
   * - On-Premises: Aggregate ONLY storage pools (they contain disk/cloud/local)
   * - SaaS: Aggregate ONLY individual storages (disk/cloud/local/hyperscale)
   */
  generatePerformance(
    apiData: any,
    hostcfgId: string,
    timestamp: number
  ): Record<string, any> {
    const result: Record<string, any> = {};

    // Get deployment type to determine storage aggregation logic
    const deploymentType = apiData?.deploymentType || 'on_premises';
    const isOnPremises = deploymentType === 'on_premises';

    // Job aggregation counters
    let jobs_running = 0;
    let jobs_completed = 0;
    let jobs_failed = 0;
    let jobs_pending = 0;
    let jobs_killed = 0;
    let jobs_total = 0;

    // Aggregate job counts
    const jobs = apiData?.jobs?.jobs || [];
    for (const jobWrapper of jobs) {
      const jobSummary = jobWrapper.jobSummary;
      if (!jobSummary || !jobSummary.jobId) continue;

      jobs_total++;

      const status = (jobSummary.status || '').toLowerCase();
      if (status.includes('running')) {
        jobs_running++;
      } else if (status.includes('completed')) {
        jobs_completed++;
      } else if (status.includes('failed')) {
        jobs_failed++;
      } else if (status.includes('pending') || status.includes('waiting')) {
        jobs_pending++;
      } else if (status.includes('killed')) {
        jobs_killed++;
      }
    }

    // Storage aggregation counters
    let capacity_total = 0;
    let capacity_free = 0;
    let capacity_used = 0;
    let size_on_disk = 0;
    let dedupe_savings_sum = 0;
    let dedupe_savings_count = 0;

    const MB_TO_BYTES = 1024 * 1024;

    // DEPLOYMENT TYPE LOGIC:
    // On-Premises: Use ONLY storage pools (they aggregate disk/cloud/local)
    // SaaS: Use ONLY individual storage types (disk/cloud/local/hyperscale)

    if (isOnPremises) {
      // ============================================================================
      // ON-PREMISES: Aggregate storage pools only
      // ============================================================================
      const storagePools = apiData?.storagePools?.storagePoolList || apiData?.storagePools?.storagePools || apiData?.storagePools || [];
      const storagePoolDetails = apiData?.storagePoolDetails || [];

      // Create details map for storage pools
      const storagePoolDetailsMap = new Map<number, any>();
      for (const detail of storagePoolDetails) {
        const poolId = detail?.storagePoolDetails?.storagePoolEntity?.storagePoolId ||
          detail?.storagePoolEntity?.storagePoolId;
        if (poolId) {
          storagePoolDetailsMap.set(poolId, detail.storagePoolDetails || detail);
        }
      }

      for (const pool of storagePools) {
        const poolEntity = pool.storagePoolEntity || pool;
        if (!poolEntity.storagePoolId) continue;

        const poolId = poolEntity.storagePoolId;
        const detail = storagePoolDetailsMap.get(poolId);

        // Use detail data if available, fallback to list data
        const totalCapacityMB = detail?.totalCapacity || pool.totalCapacity || poolEntity.totalCapacity || 0;
        const totalFreeSpaceMB = detail?.totalFreeSpace || pool.freeSpace || pool.totalFreeSpace || poolEntity.freeSpace || 0;
        const sizeOnDiskMB = detail?.sizeOnDisk || 0;

        const capacityBytes = totalCapacityMB * MB_TO_BYTES;
        const freeSpaceBytes = totalFreeSpaceMB * MB_TO_BYTES;
        const sizeOnDiskBytes = sizeOnDiskMB * MB_TO_BYTES;

        capacity_total += capacityBytes;
        capacity_free += freeSpaceBytes;
        capacity_used += (capacityBytes - freeSpaceBytes);
        size_on_disk += sizeOnDiskBytes;

        // Dedupe savings from dedupDBDetails if available
        if (detail?.dedupDBDetails?.deDupSavingPercent) {
          const dedupPercent = parseFloat(detail.dedupDBDetails.deDupSavingPercent) || 0;
          if (dedupPercent > 0) {
            dedupe_savings_sum += dedupPercent;
            dedupe_savings_count++;
          }
        }
      }
    } else {
      // ============================================================================
      // SAAS: Aggregate individual storage types
      // ============================================================================

      // Aggregate disk storage
      const diskStorages = apiData?.diskStorages?.diskStorage || [];
      for (const storage of diskStorages) {
        const capacityBytes = (storage.capacity || 0) * MB_TO_BYTES;
        const freeSpaceBytes = (storage.freeSpace || 0) * MB_TO_BYTES;
        const sizeOnDiskBytes = (storage.sizeOnDisk || 0) * MB_TO_BYTES;

        capacity_total += capacityBytes;
        capacity_free += freeSpaceBytes;
        capacity_used += (capacityBytes - freeSpaceBytes);
        size_on_disk += sizeOnDiskBytes;
      }

      // Aggregate disk storage details (for dedupe savings)
      const diskStorageDetails = apiData?.diskStorageDetails || [];
      for (const detail of diskStorageDetails) {
        if (detail?.general?.dedupeSavingsPercent) {
          dedupe_savings_sum += detail.general.dedupeSavingsPercent;
          dedupe_savings_count++;
        }
      }

      // Aggregate cloud storage
      const cloudStorages = apiData?.cloudStorages?.cloudStorage || [];
      for (const storage of cloudStorages) {
        const capacityBytes = (storage.capacity || 0) * MB_TO_BYTES;
        const freeSpaceBytes = (storage.freeSpace || 0) * MB_TO_BYTES;
        const sizeOnDiskBytes = (storage.sizeOnDisk || 0) * MB_TO_BYTES;

        capacity_total += capacityBytes;
        capacity_free += freeSpaceBytes;
        capacity_used += (capacityBytes - freeSpaceBytes);
        size_on_disk += sizeOnDiskBytes;
      }

      // Aggregate hyperscale storage
      const hyperScaleStorages = apiData?.hyperScaleStorages?.hyperScaleStorage || [];
      for (const storage of hyperScaleStorages) {
        const capacityBytes = (storage.capacity || 0) * MB_TO_BYTES;
        const freeSpaceBytes = (storage.freeSpace || 0) * MB_TO_BYTES;
        const sizeOnDiskBytes = (storage.sizeOnDisk || 0) * MB_TO_BYTES;

        capacity_total += capacityBytes;
        capacity_free += freeSpaceBytes;
        capacity_used += (capacityBytes - freeSpaceBytes);
        size_on_disk += sizeOnDiskBytes;
      }

      // Aggregate local storage details
      const localStorageDetails = apiData?.localStorageDetails || [];
      for (const detail of localStorageDetails) {
        if (detail?.general) {
          const capacityBytes = (detail.general.capacity || 0) * MB_TO_BYTES;
          const freeSpaceBytes = (detail.general.freeSpace || 0) * MB_TO_BYTES;
          const sizeOnDiskBytes = (detail.general.sizeOnDisk || 0) * MB_TO_BYTES;

          capacity_total += capacityBytes;
          capacity_free += freeSpaceBytes;
          capacity_used += (capacityBytes - freeSpaceBytes);
          size_on_disk += sizeOnDiskBytes;

          if (detail.general.dedupeSavingsPercent) {
            dedupe_savings_sum += detail.general.dedupeSavingsPercent;
            dedupe_savings_count++;
          }
        }
      }

      // Note: Tape storages don't have capacity metrics in SaaS
    }

    // Calculate averages and percentages
    const capacity_used_percent = capacity_total > 0
      ? (capacity_used / capacity_total) * 100
      : 0;

    const dedupe_savings_percent = dedupe_savings_count > 0
      ? dedupe_savings_sum / dedupe_savings_count
      : 0;

    // Create device metrics (only if we have some data)
    if (jobs_total > 0 || capacity_total > 0) {
      result[hostcfgId] = {
        [timestamp.toString()]: {
          // Job metrics
          jobs_running,
          jobs_completed,
          jobs_failed,
          jobs_pending,
          jobs_killed,
          jobs_total,
          // Storage metrics
          capacity_total,
          capacity_free,
          capacity_used,
          capacity_used_percent,
          size_on_disk,
          dedupe_savings_percent
        }
      };
    }

    return result;
  }
}

