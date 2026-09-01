/**
 * Disk Storage Handler
 * Handles Disk Storages from GET /api/cv/OpenAPI3/get-disk-storages/ endpoint
 */

import { BaseEntityHandler } from '../base/BaseEntityHandler';
import { ArchitectureMetadata, HealthStatusItem } from '../base/ArchitectureInterfaces';
import { PathBuilder } from '../builders/PathBuilder';
import { DiskStorageEntity } from './entities/DiskStorageEntity';
import { determineStorageStatus } from './utils/HealthStatusUtils';

export class DiskStorageHandler extends BaseEntityHandler<DiskStorageEntity> {
  readonly entityType = 'diskstorage';

  extractEntities(apiData: any): DiskStorageEntity[] {
    const entities: DiskStorageEntity[] = [];
    const storages = apiData?.diskStorages?.diskStorage || [];

    for (const storage of storages) {
      if (!storage.id) continue;

      entities.push({
        id: storage.id,
        guid: storage.guid,
        name: storage.name || '',
        storagePoolType: storage.storagePoolType,
        status: storage.status,
        capacity: storage.capacity,
        freeSpace: storage.freeSpace,
        sizeOnDisk: storage.sizeOnDisk,
        storageType: storage.storageType,
        libraryVendorType: storage.libraryVendorType,
        company: storage.company,
        commcell: storage.commcell
      });
    }

    return entities;
  }

  buildParents(storage: DiskStorageEntity, pathBuilder: PathBuilder): string[] {
    const parents: string[] = [];
    const hostcfgId = pathBuilder.getHostcfgId();

    // PRIMARY LOCATION: Storage → Disk Storages
    parents.push(...pathBuilder.buildPath(['storage', 'diskstorages']));

    // REFERENCE LOCATION: Storage → Libraries → {LibraryId} → Disk Storages
    // If storage has libraryVendorType, try to find matching Library
    // Note: libraryVendorType is vendor type ID, not Library ID, so we need to match by vendor
    // For now, we'll skip this reference as we need Library data to map properly
    // TODO: Implement Library → Disk Storage reference when Library data is available in context

    return parents;
  }

  buildLabel(storage: DiskStorageEntity): string {
    return storage.name || `DiskStorage-${storage.id}`;
  }

  buildMetadata(storage: DiskStorageEntity): ArchitectureMetadata {
    return {
      role: 'primary',
      object_type: 'diskstorage',
      status: storage.status || 'unknown',
      tabs: ['properties', 'configuration', 'details']
    };
  }

  canHandle(apiData: any): boolean {
    const storages = apiData?.diskStorages?.diskStorage;
    return !!(storages && Array.isArray(storages) && storages.length > 0);
  }

  generateConfiguration(apiData: any, hostcfgId: string, timestamp: number): Record<string, any> {
    const result: Record<string, any> = {};
    const storages = apiData?.diskStorages?.diskStorage || [];
    const details = apiData?.diskStorageDetails || [];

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
        disk_storage_name: storage.name,
        disk_storage_id: storage.id,
        disk_storage_guid: storage.guid,

        // Storage properties
        storage_type: storage.storageType || 'DISK',
        storage_pool_type: storage.storagePoolType,
        status: storage.status,

        // Capacity (from list endpoint)
        capacity: storage.capacity,
        free_space: storage.freeSpace,
        size_on_disk: storage.sizeOnDisk,

        // Library information
        library_vendor_type: storage.libraryVendorType,

        // Company & CommCell
        company_id: storage.company?.id,
        company_name: storage.company?.name,
        commcell_id: storage.commcell?.id,
        commcell_name: storage.commcell?.name,

        // Details from detail endpoint
        dedupe_savings_percent: detail?.general?.dedupeSavingsPercent,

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
    const storages = apiData?.diskStorages?.diskStorage || [];

    for (const storage of storages) {
      if (!storage.id) continue;

      const itemId = this.buildItemId(storage, hostcfgId);
      const status = determineStorageStatus(storage.status);

      items.push({
        name: storage.name || `DiskStorage-${storage.id}`,
        item_id: itemId,
        status: status,
        data: storage.status || 'Unknown'
      });
    }

    return items;
  }

  /**
   * Generate performance metrics for disk storages
   * Converts capacity from MB to BYTES
   */
  generatePerformance(
    apiData: any,
    hostcfgId: string,
    timestamp: number
  ): Record<string, any> {
    const result: Record<string, any> = {};
    const storages = apiData?.diskStorages?.diskStorage || [];
    const details = apiData?.diskStorageDetails || [];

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

      // Convert MB to BYTES
      const MB_TO_BYTES = 1024 * 1024;

      const capacityBytes = (storage.capacity || 0) * MB_TO_BYTES;
      const freeSpaceBytes = (storage.freeSpace || 0) * MB_TO_BYTES;
      const usedBytes = capacityBytes - freeSpaceBytes;
      const sizeOnDiskBytes = (detail?.general?.sizeOnDisk || storage.sizeOnDisk || 0) * MB_TO_BYTES;

      // Dedupe savings from detail endpoint if available
      const dedupeSavings = detail?.general?.dedupeSavingsPercent || 0;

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

