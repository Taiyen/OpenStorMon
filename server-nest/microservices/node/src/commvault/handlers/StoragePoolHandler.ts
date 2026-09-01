/**
 * StoragePool Handler
 * Handles Storage Pools from GET /StoragePool endpoint
 * Uses detail endpoint for full configuration data
 */

import { BaseEntityHandler } from '../base/BaseEntityHandler';
import { Entity, ArchitectureMetadata, HealthStatusItem } from '../base/ArchitectureInterfaces';
import { PathBuilder } from '../builders/PathBuilder';
import { determineStorageStatus } from './utils/HealthStatusUtils';

export interface StoragePoolEntity extends Entity {
  id: number;                    // storagePoolId
  guid?: string;
  storagePoolName: string;
  status?: string;
  statusCode?: number;
  totalCapacity?: number;
  totalFreeSpace?: number;
  storagePoolType?: number;
  numberOfNodes?: number;
}

export class StoragePoolHandler extends BaseEntityHandler<StoragePoolEntity> {
  readonly entityType = 'storagepool';

  extractEntities(apiData: any): StoragePoolEntity[] {
    const entities: StoragePoolEntity[] = [];
    // Handle both storagePoolList (old format) and storagePools (direct array)
    const pools = apiData?.storagePools?.storagePoolList || apiData?.storagePools?.storagePools || apiData?.storagePools || [];

    for (const pool of pools) {
      // Handle both wrapped format (pool.storagePoolEntity) and direct format (pool.storagePoolId)
      const poolEntity = pool.storagePoolEntity || pool;
      if (!poolEntity.storagePoolId) continue;

      entities.push({
        id: poolEntity.storagePoolId,
        guid: poolEntity.storagePoolGUID,
        storagePoolName: poolEntity.storagePoolName || pool.storagePoolName || '',
        status: pool.status,
        statusCode: pool.statusCode,
        totalCapacity: pool.totalCapacity || poolEntity.totalCapacity,
        totalFreeSpace: pool.freeSpace || pool.totalFreeSpace || poolEntity.freeSpace,
        storagePoolType: pool.storagePoolType || pool.type
      });
    }

    return entities;
  }

  buildParents(pool: StoragePoolEntity, pathBuilder: PathBuilder): string[] {
    return pathBuilder.buildPath(['storage', 'storagepools']);
  }

  buildLabel(pool: StoragePoolEntity): string {
    return pool.storagePoolName || `StoragePool-${pool.id}`;
  }

  buildMetadata(pool: StoragePoolEntity): ArchitectureMetadata {
    return {
      role: 'primary',
      object_type: 'storagepool',
      status: pool.status || 'unknown',
      tabs: ['capacity', 'usage', 'performance', 'properties', 'configuration', 'details']
    };
  }

  canHandle(apiData: any): boolean {
    const pools = apiData?.storagePools?.storagePoolList || apiData?.storagePools?.storagePools || apiData?.storagePools;
    return !!(pools && Array.isArray(pools) && pools.length > 0);
  }

  generateConfiguration(apiData: any, hostcfgId: string, timestamp: number): Record<string, any> {
    const result: Record<string, any> = {};
    const pools = apiData?.storagePools?.storagePoolList || apiData?.storagePools?.storagePools || apiData?.storagePools || [];
    const details = apiData?.storagePoolDetails || [];

    // Create details map for quick lookup
    const detailsMap = new Map<number, any>();
    for (const detail of details) {
      // Extract storagePoolId from detail object
      const poolId = detail?.storagePoolDetails?.storagePoolEntity?.storagePoolId ||
        detail?.storagePoolEntity?.storagePoolId;
      if (poolId) {
        detailsMap.set(poolId, detail.storagePoolDetails || detail);
      }
    }

    for (const pool of pools) {
      // Handle both wrapped format (pool.storagePoolEntity) and direct format (pool.storagePoolId)
      const poolEntity = pool.storagePoolEntity || pool;
      if (!poolEntity.storagePoolId) continue;

      const poolId = poolEntity.storagePoolId;
      const detail = detailsMap.get(poolId);

      // Create entity object for buildItemId
      const entity: StoragePoolEntity = {
        id: poolId,
        guid: poolEntity.storagePoolGUID,
        storagePoolName: poolEntity.storagePoolName || pool.storagePoolName || '',
        status: pool.status,
        statusCode: pool.statusCode,
        totalCapacity: pool.totalCapacity || poolEntity.totalCapacity,
        totalFreeSpace: pool.freeSpace || pool.totalFreeSpace || poolEntity.freeSpace,
        storagePoolType: pool.storagePoolType || pool.type,
        numberOfNodes: pool.numberOfNodes
      };

      const itemId = this.buildItemId(entity, hostcfgId);

      // Primary data from list endpoint (basic info)
      result[itemId] = {
        // Basic identification
        storage_pool_name: entity.storagePoolName,
        storage_pool_id: entity.id,
        storage_pool_guid: poolEntity.storagePoolGUID,

        // Status
        status: entity.status,
        status_code: entity.statusCode,

        // Type and structure
        storage_pool_type: entity.storagePoolType,
        storage_type: detail?.storageType || 'Unknown',
        number_of_nodes: entity.numberOfNodes,

        // Capacity (from list endpoint)
        total_capacity: entity.totalCapacity,
        total_free_space: entity.totalFreeSpace,

        // Details from detail endpoint
        // Storage configuration
        device_path: detail?.devicePath,
        retention: detail?.retention,
        nodes_per_block: detail?.nodesPerBlock,
        redundancy_factor: detail?.redundancyFactor,
        disperse_factor: detail?.disperseFactor,

        // Media information
        num_of_media: detail?.numOfMedia,
        num_of_cleaning_media: detail?.numOfCleaningMedia,
        num_of_spare_media: detail?.numOfSpareMedia,

        // Capacity details
        size_on_disk: detail?.sizeOnDisk,
        application_size: detail?.applicationSize,

        // Performance
        last_day_throughput: detail?.lastDayThroughput,

        // DedupDB Details (if present) - flat structure, ignore libraryList
        store_name: detail?.dedupDBDetails?.storeName,
        store_name_alias: detail?.dedupDBDetails?.storeNameAlias,
        store_id: detail?.dedupDBDetails?.storeId,
        ddb_version: detail?.dedupDBDetails?.ddbVersion,
        no_of_partitions: detail?.dedupDBDetails?.noOfPartitions,
        dedup_flags: detail?.dedupDBDetails?.dedupeFlags,
        store_flags: detail?.dedupDBDetails?.storeFlags,
        max_allowed_connections: detail?.dedupDBDetails?.maxAllowedConnections,
        number_of_jobs: detail?.dedupDBDetails?.numberOfJobs,
        unique_blocks_of_store: detail?.dedupDBDetails?.uniqueBlocksOfStore,
        commcell_id: detail?.dedupDBDetails?.commcellId,
        baseline_size: detail?.dedupDBDetails?.baselineSize,
        total_data_size: detail?.dedupDBDetails?.totalDataSize,
        fragmented_space_size: detail?.dedupDBDetails?.fragmentedSpaceSize,
        baseline_application_size: detail?.dedupDBDetails?.baselineApplicationSize,
        total_app_size: detail?.dedupDBDetails?.totalAppSize,
        primary_records_percentage: detail?.dedupDBDetails?.primaryRecordsPercentage,
        prune_pending: detail?.dedupDBDetails?.prunePending,
        dedup_saving_percent: detail?.dedupDBDetails?.deDupSavingPercent,
        dedup_saving_size: detail?.dedupDBDetails?.deDupSavingSize,
        size_on_media: detail?.dedupDBDetails?.sizeOnMedia,
        sealed_time: detail?.dedupDBDetails?.sealedTime,
        creation_time: detail?.dedupDBDetails?.creationtime,
        max_avg_qi_time: detail?.dedupDBDetails?.maxAvgQITime,
        avg_qi_time_of_store: detail?.dedupDBDetails?.avgQITimeOfStore,
        retention_cycles_for_copy: detail?.dedupDBDetails?.retentionCyclesForCopy,
        retention_days_for_copy: detail?.dedupDBDetails?.retentionDaysForCopy,
        free_space_on_library: detail?.dedupDBDetails?.freeSpaceOnLibrary,

        timestamp: timestamp
      };
    }

    return result;
  }

  generateHealthStatus(apiData: any, hostcfgId: string): HealthStatusItem[] {
    const items: HealthStatusItem[] = [];
    const pools = apiData?.storagePools?.storagePoolList || apiData?.storagePools?.storagePools || apiData?.storagePools || [];

    for (const pool of pools) {
      // Handle both wrapped format (pool.storagePoolEntity) and direct format (pool.storagePoolId)
      const poolEntity = pool.storagePoolEntity || pool;
      if (!poolEntity.storagePoolId) continue;

      // Create entity object for buildItemId
      const entity: StoragePoolEntity = {
        id: poolEntity.storagePoolId,
        guid: poolEntity.storagePoolGUID,
        storagePoolName: poolEntity.storagePoolName || pool.storagePoolName || '',
        status: pool.status,
        statusCode: pool.statusCode,
        totalCapacity: pool.totalCapacity || poolEntity.totalCapacity,
        totalFreeSpace: pool.freeSpace || pool.totalFreeSpace || poolEntity.freeSpace,
        storagePoolType: pool.storagePoolType || pool.type,
        numberOfNodes: pool.numberOfNodes
      };

      const itemId = this.buildItemId(entity, hostcfgId);

      const status = determineStorageStatus(entity.status);

      items.push({
        name: entity.storagePoolName || `Pool-${entity.id}`,
        item_id: itemId,
        status: status,
        data: entity.status || 'Unknown'
      });
    }

    return items;
  }

  /**
   * Generate performance metrics for storage pools
   * Converts capacity from MB to BYTES
   */
  generatePerformance(
    apiData: any,
    hostcfgId: string,
    timestamp: number
  ): Record<string, any> {
    const result: Record<string, any> = {};
    const pools = apiData?.storagePools?.storagePoolList || apiData?.storagePools?.storagePools || apiData?.storagePools || [];
    const details = apiData?.storagePoolDetails || [];

    // Create details map for quick lookup
    const detailsMap = new Map<number, any>();
    for (const detail of details) {
      const poolId = detail?.storagePoolDetails?.storagePoolEntity?.storagePoolId ||
        detail?.storagePoolEntity?.storagePoolId;
      if (poolId) {
        detailsMap.set(poolId, detail.storagePoolDetails || detail);
      }
    }

    for (const pool of pools) {
      const poolEntity = pool.storagePoolEntity || pool;
      if (!poolEntity.storagePoolId) continue;

      const poolId = poolEntity.storagePoolId;
      const detail = detailsMap.get(poolId);

      // Create entity object for buildItemId
      const entity: StoragePoolEntity = {
        id: poolId,
        guid: poolEntity.storagePoolGUID,
        storagePoolName: poolEntity.storagePoolName || pool.storagePoolName || '',
        status: pool.status,
        statusCode: pool.statusCode,
        totalCapacity: pool.totalCapacity || poolEntity.totalCapacity,
        totalFreeSpace: pool.freeSpace || pool.totalFreeSpace || poolEntity.freeSpace,
        storagePoolType: pool.storagePoolType || pool.type,
        numberOfNodes: pool.numberOfNodes
      };

      const itemId = this.buildItemId(entity, hostcfgId);

      // Convert MB to BYTES
      const MB_TO_BYTES = 1024 * 1024;

      // Use detail data if available, fallback to list data
      const totalCapacityMB = detail?.totalCapacity || entity.totalCapacity || 0;
      const totalFreeSpaceMB = detail?.totalFreeSpace || entity.totalFreeSpace || 0;
      const sizeOnDiskMB = detail?.sizeOnDisk || 0;

      const capacityBytes = totalCapacityMB * MB_TO_BYTES;
      const freeSpaceBytes = totalFreeSpaceMB * MB_TO_BYTES;
      const usedBytes = capacityBytes - freeSpaceBytes;
      const sizeOnDiskBytes = sizeOnDiskMB * MB_TO_BYTES;

      // Dedupe savings from dedupDBDetails if available
      const dedupeSavingsPercent = detail?.dedupDBDetails?.deDupSavingPercent || 0;

      result[itemId] = {
        [timestamp.toString()]: {
          capacity_total: capacityBytes,
          capacity_free: freeSpaceBytes,
          capacity_used: usedBytes,
          capacity_used_percent: capacityBytes > 0 ? (usedBytes / capacityBytes) * 100 : 0,
          size_on_disk: sizeOnDiskBytes,
          dedupe_savings_percent: parseFloat(dedupeSavingsPercent) || 0
        }
      };
    }

    return result;
  }
}

