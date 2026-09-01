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

        // Capacity (from detail endpoint)
        capacity: detail?.general?.capacity,
        free_space: detail?.general?.freeSpace,
        size_on_disk: detail?.general?.sizeOnDisk,
        dedupe_savings_percent: detail?.general?.dedupeSavingsPercent,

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
   * MUST use detail endpoint for capacity metrics.
   * Items without detail data are skipped.
   */
  generatePerformance(
    apiData: any,
    hostcfgId: string,
    timestamp: number
  ): Record<string, any> {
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

      const detail = detailsMap.get(storage.id);

      // LocalStorage REQUIRES detail data for capacity metrics
      if (!detail?.general) {
        console.warn(`[LocalStorage] Skipping ${storage.id}: detail data required for metrics`);
        continue;
      }

      const itemId = this.buildItemId(storage, hostcfgId);

      // Convert MB to BYTES
      const MB_TO_BYTES = 1024 * 1024;

      const capacityBytes = (detail.general.capacity || 0) * MB_TO_BYTES;
      const freeSpaceBytes = (detail.general.freeSpace || 0) * MB_TO_BYTES;
      const usedBytes = capacityBytes - freeSpaceBytes;
      const sizeOnDiskBytes = (detail.general.sizeOnDisk || 0) * MB_TO_BYTES;

      const dedupeSavings = detail.general.dedupeSavingsPercent || 0;

      result[itemId] = {
        [timestamp.toString()]: {
          capacity_total: capacityBytes,
          capacity_free: freeSpaceBytes,
          capacity_used: usedBytes,
          capacity_used_percent: capacityBytes > 0 ? (usedBytes / capacityBytes) * 100 : 0,
          size_on_disk: sizeOnDiskBytes,
          dedupe_savings_percent: dedupeSavings
        }
      };
    }

    return result;
  }
}

