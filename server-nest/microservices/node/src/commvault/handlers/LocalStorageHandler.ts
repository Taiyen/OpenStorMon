/**
 * Local Storage Handler
 * Handles Local Storages from GET /api/cv/OpenAPI3/get-local-storages/ endpoint
 */

import { BaseEntityHandler } from '../base/BaseEntityHandler';
import { ArchitectureMetadata, HealthStatusItem } from '../base/ArchitectureInterfaces';
import { PathBuilder } from '../builders/PathBuilder';
import { LocalStorageEntity } from './entities/LocalStorageEntity';
import { determineStorageStatus } from './utils/HealthStatusUtils';

export class LocalStorageHandler extends BaseEntityHandler<LocalStorageEntity> {
  readonly entityType = 'localstorage';

  extractEntities(apiData: any): LocalStorageEntity[] {
    const entities: LocalStorageEntity[] = [];
    const storages = apiData?.localStorages?.localStorage || [];

    for (const storage of storages) {
      if (!storage.id) continue;

      entities.push({
        id: storage.id,
        guid: storage.guid,
        name: storage.name || '',
        storageType: storage.storageType,
        status: storage.status,
        manufacturer: storage.manufacturer,
        model: storage.model,
        company: storage.company,
        commcell: storage.commcell
      });
    }

    return entities;
  }

  buildParents(storage: LocalStorageEntity, pathBuilder: PathBuilder): string[] {
    return pathBuilder.buildPath(['storage', 'localstorages']);
  }

  buildLabel(storage: LocalStorageEntity): string {
    return storage.name || `LocalStorage-${storage.id}`;
  }

  buildMetadata(storage: LocalStorageEntity): ArchitectureMetadata {
    return {
      role: 'primary',
      object_type: 'localstorage',
      status: storage.status || 'unknown',
      tabs: ['properties', 'configuration', 'details']
    };
  }

  canHandle(apiData: any): boolean {
    const storages = apiData?.localStorages?.localStorage;
    return !!(storages && Array.isArray(storages) && storages.length > 0);
  }

  generateConfiguration(apiData: any, hostcfgId: string, timestamp: number): Record<string, any> {
    const result: Record<string, any> = {};
    const storages = apiData?.localStorages?.localStorage || [];
    const details = apiData?.localStorageDetails || [];

    // Create details map for quick lookup
    const detailsMap = new Map<number, any>();
    for (const detail of details) {
      if (detail?.id) {
        detailsMap.set(detail.id, detail);
      }
    }

    for (const storage of storages) {
      if (!storage.id) continue;

      const itemId = this.buildItemId(storage, hostcfgId);
      const detail = detailsMap.get(storage.id);
      const capacity = this.resolveCapacity(apiData, storage.id, detail);

      result[itemId] = {
        // Basic identification
        local_storage_name: storage.name,
        local_storage_id: storage.id,
        local_storage_guid: storage.guid,

        // Storage properties
        storage_type: storage.storageType,
        status: storage.status,

        // Hardware information
        manufacturer: storage.manufacturer,
        model: storage.model,

        // Capacity: local detail, or the matching disk storage list (same id)
        capacity: capacity?.capacity,
        free_space: capacity?.freeSpace,
        size_on_disk: capacity?.sizeOnDisk,
        dedupe_savings_percent: capacity?.dedupeSavingsPercent,

        // Company & CommCell
        company_id: storage.company?.id,
        company_name: storage.company?.name,
        commcell_id: storage.commcell?.id,
        commcell_name: storage.commcell?.name,

        // Encryption (from detail endpoint)
        encryption_enabled: detail?.encryption?.encrypt ? 'yes' : 'no',
        encryption_key_length: detail?.encryption?.keyLength,
        encryption_cipher: detail?.encryption?.cipher,
        encryption_key_provider_id: detail?.encryption?.keyProvider?.id,
        encryption_key_provider_name: detail?.encryption?.keyProvider?.name,

        // Backup Locations (from detail endpoint)
        backup_locations: detail?.backupLocations ? JSON.stringify(detail.backupLocations) : null,

        // Associated Plans (from detail endpoint)
        associated_plans: detail?.associatedPlanList ? JSON.stringify(detail.associatedPlanList) : null,

        timestamp: timestamp
      };
    }

    return result;
  }

  generateHealthStatus(apiData: any, hostcfgId: string): HealthStatusItem[] {
    const items: HealthStatusItem[] = [];
    const storages = apiData?.localStorages?.localStorage || [];

    for (const storage of storages) {
      if (!storage.id) continue;

      const itemId = this.buildItemId(storage, hostcfgId);
      const status = determineStorageStatus(storage.status);

      items.push({
        name: storage.name || `LocalStorage-${storage.id}`,
        item_id: itemId,
        status: status,
        data: storage.status || 'Unknown'
      });
    }

    return items;
  }

  /**
   * Generate performance metrics for local storages
   * Converts capacity from MB to BYTES
   *
   * NOTE: LocalStorage list endpoint doesn't have capacity data.
   * Prefer the local detail endpoint. When that response has no `general`
   * block (seen on customer CommCells), reuse the matching Disk Storage
   * list entry — Commvault returns the same storage id on both APIs.
   */
  generatePerformance(
    apiData: any,
    hostcfgId: string,
    timestamp: number
  ): Record<string, any> {
    const result: Record<string, any> = {};
    const storages = apiData?.localStorages?.localStorage || [];
    const details = apiData?.localStorageDetails || [];

    const detailsMap = new Map<number, any>();
    for (const detail of details) {
      if (detail?.id != null) {
        detailsMap.set(Number(detail.id), detail);
      }
    }

    for (const storage of storages) {
      if (!storage.id) continue;

      const detail = detailsMap.get(Number(storage.id));
      const capacity = this.resolveCapacity(apiData, storage.id, detail);

      if (!capacity) {
        console.warn(`[LocalStorage] Skipping ${storage.id}: no capacity in local detail or disk storage`);
        continue;
      }

      const itemId = this.buildItemId(storage, hostcfgId);
      const MB_TO_BYTES = 1024 * 1024;

      const capacityBytes = capacity.capacity * MB_TO_BYTES;
      const freeSpaceBytes = capacity.freeSpace * MB_TO_BYTES;
      const usedBytes = capacityBytes - freeSpaceBytes;
      const sizeOnDiskBytes = capacity.sizeOnDisk * MB_TO_BYTES;

      result[itemId] = {
        [timestamp.toString()]: {
          capacity_total: capacityBytes,
          capacity_free: freeSpaceBytes,
          capacity_used: usedBytes,
          capacity_used_percent: capacityBytes > 0 ? (usedBytes / capacityBytes) * 100 : 0,
          size_on_disk: sizeOnDiskBytes,
          dedupe_savings_percent: capacity.dedupeSavingsPercent
        }
      };
    }

    return result;
  }

  /**
   * Capacity in MB. Local detail wins; otherwise the disk storage with the same id.
   */
  private resolveCapacity(
    apiData: any,
    storageId: number | string,
    localDetail: any
  ): { capacity: number; freeSpace: number; sizeOnDisk: number; dedupeSavingsPercent: number } | null {
    const general = localDetail?.general;
    if (general && (general.capacity != null || general.freeSpace != null || general.sizeOnDisk != null)) {
      return {
        capacity: general.capacity || 0,
        freeSpace: general.freeSpace || 0,
        sizeOnDisk: general.sizeOnDisk || 0,
        dedupeSavingsPercent: general.dedupeSavingsPercent || 0
      };
    }

    const disk = (apiData?.diskStorages?.diskStorage || []).find(
      (item: any) => item?.id != null && Number(item.id) === Number(storageId)
    );
    const diskDetail = (apiData?.diskStorageDetails || []).find(
      (item: any) => item?.id != null && Number(item.id) === Number(storageId)
    );

    if (disk && (disk.capacity != null || disk.freeSpace != null || disk.sizeOnDisk != null)) {
      return {
        capacity: disk.capacity || 0,
        freeSpace: disk.freeSpace || 0,
        sizeOnDisk: disk.sizeOnDisk || diskDetail?.general?.sizeOnDisk || 0,
        dedupeSavingsPercent: diskDetail?.general?.dedupeSavingsPercent || 0
      };
    }

    const diskGeneral = diskDetail?.general;
    if (diskGeneral && (diskGeneral.capacity != null || diskGeneral.freeSpace != null || diskGeneral.sizeOnDisk != null)) {
      return {
        capacity: diskGeneral.capacity || 0,
        freeSpace: diskGeneral.freeSpace || 0,
        sizeOnDisk: diskGeneral.sizeOnDisk || 0,
        dedupeSavingsPercent: diskGeneral.dedupeSavingsPercent || 0
      };
    }

    return null;
  }
}

