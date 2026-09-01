/**
 * Cloud Storage Handler
 * Handles Cloud Storages from GET /api/cv/OpenAPI3/get-cloud-storage-list/ endpoint
 */

import { BaseEntityHandler } from '../base/BaseEntityHandler';
import { ArchitectureMetadata, HealthStatusItem } from '../base/ArchitectureInterfaces';
import { PathBuilder } from '../builders/PathBuilder';
import { CloudStorageEntity } from './entities/CloudStorageEntity';
import { determineStorageStatus } from './utils/HealthStatusUtils';

export class CloudStorageHandler extends BaseEntityHandler<CloudStorageEntity> {
  readonly entityType = 'cloudstorage';

  extractEntities(apiData: any): CloudStorageEntity[] {
    const entities: CloudStorageEntity[] = [];
    const storages = apiData?.cloudStorages?.cloudStorage || [];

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
        cloudStorageClass: storage.cloudStorageClass,
        region: storage.region,
        company: storage.company,
        commcell: storage.commcell
      });
    }

    return entities;
  }

  buildParents(storage: CloudStorageEntity, pathBuilder: PathBuilder): string[] {
    return pathBuilder.buildPath(['storage', 'cloudstorages']);
  }

  buildLabel(storage: CloudStorageEntity): string {
    return storage.name || `CloudStorage-${storage.id}`;
  }

  buildMetadata(storage: CloudStorageEntity): ArchitectureMetadata {
    return {
      role: 'primary',
      object_type: 'cloudstorage',
      status: storage.status || 'unknown',
      tabs: ['properties', 'configuration', 'details']
    };
  }

  canHandle(apiData: any): boolean {
    const storages = apiData?.cloudStorages?.cloudStorage;
    return !!(storages && Array.isArray(storages) && storages.length > 0);
  }

  generateConfiguration(apiData: any, hostcfgId: string, timestamp: number): Record<string, any> {
    const result: Record<string, any> = {};
    const storages = apiData?.cloudStorages?.cloudStorage || [];
    const details = apiData?.cloudStorageDetails || [];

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
        cloud_storage_name: storage.name,
        cloud_storage_id: storage.id,
        cloud_storage_guid: storage.guid,

        // Storage properties
        storage_type: storage.storageType || 'CLOUD',
        storage_pool_type: storage.storagePoolType,
        status: storage.status,

        // Capacity (from list endpoint)
        capacity: storage.capacity,
        free_space: storage.freeSpace,
        size_on_disk: storage.sizeOnDisk,

        // Cloud-specific fields
        cloud_storage_class_id: storage.cloudStorageClass?.id,
        cloud_storage_class_name: storage.cloudStorageClass?.name,
        region_id: storage.region?.id,
        region_name: storage.region?.name,
        region_display_name: storage.region?.displayName,

        // Library information
        library_vendor_type: storage.libraryVendorType,

        // Company & CommCell
        company_id: storage.company?.id,
        company_name: storage.company?.name,
        commcell_id: storage.commcell?.id,
        commcell_name: storage.commcell?.name,

        // Details from detail endpoint (uses same endpoint as Disk Storage)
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
    const storages = apiData?.cloudStorages?.cloudStorage || [];

    for (const storage of storages) {
      if (!storage.id) continue;

      const itemId = this.buildItemId(storage, hostcfgId);
      const status = determineStorageStatus(storage.status);

      items.push({
        name: storage.name || `CloudStorage-${storage.id}`,
        item_id: itemId,
        status: status,
        data: storage.status || 'Unknown'
      });
    }

    return items;
  }

  /**
   * Generate performance metrics for cloud storages
   * Converts capacity from MB to BYTES
   */
  generatePerformance(
    apiData: any,
    hostcfgId: string,
    timestamp: number
  ): Record<string, any> {
    const result: Record<string, any> = {};
    const storages = apiData?.cloudStorages?.cloudStorage || [];
    const details = apiData?.cloudStorageDetails || [];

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

