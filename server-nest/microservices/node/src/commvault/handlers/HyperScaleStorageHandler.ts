/**
 * HyperScale Storage Handler
 * Handles HyperScale Storages from GET /api/cv/OpenAPI3/get-hyper-scale-storage-list/ endpoint
 */

import { BaseEntityHandler } from '../base/BaseEntityHandler';
import { ArchitectureMetadata, HealthStatusItem } from '../base/ArchitectureInterfaces';
import { PathBuilder } from '../builders/PathBuilder';
import { HyperScaleStorageEntity } from './entities/HyperScaleStorageEntity';
import { determineStatusFromString } from './utils/HealthStatusUtils';

export class HyperScaleStorageHandler extends BaseEntityHandler<HyperScaleStorageEntity> {
  readonly entityType = 'hyperscalestorage';

  extractEntities(apiData: any): HyperScaleStorageEntity[] {
    const entities: HyperScaleStorageEntity[] = [];
    const storages = apiData?.hyperScaleStorages?.hyperScaleStorage || [];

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

  buildParents(storage: HyperScaleStorageEntity, pathBuilder: PathBuilder): string[] {
    const parents: string[] = [];
    const hostcfgId = pathBuilder.getHostcfgId();

    // PRIMARY LOCATION: Storage → HyperScale Storages
    parents.push(...pathBuilder.buildPath(['storage', 'hyperscalestorages']));

    // REFERENCE LOCATION: Storage → Libraries → {LibraryId} → HyperScale Storages
    // If storage has libraryName (from detail endpoint), try to find matching Library
    // Note: libraryName is string, not ID, so we need to match by name
    // For now, we'll skip this reference as we need Library data to map properly
    // TODO: Implement Library → HyperScale Storage reference when Library data is available in context

    return parents;
  }

  buildLabel(storage: HyperScaleStorageEntity): string {
    return storage.name || `HyperScaleStorage-${storage.id}`;
  }

  buildMetadata(storage: HyperScaleStorageEntity): ArchitectureMetadata {
    return {
      role: 'primary',
      object_type: 'hyperscalestorage',
      status: storage.status || 'unknown',
      tabs: ['nodes', 'properties', 'configuration', 'details']
    };
  }

  canHandle(apiData: any): boolean {
    const storages = apiData?.hyperScaleStorages?.hyperScaleStorage;
    return !!(storages && Array.isArray(storages) && storages.length > 0);
  }

  generateConfiguration(apiData: any, hostcfgId: string, timestamp: number): Record<string, any> {
    const result: Record<string, any> = {};
    const storages = apiData?.hyperScaleStorages?.hyperScaleStorage || [];
    const details = apiData?.hyperScaleStorageDetails || [];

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
        hyper_scale_storage_name: storage.name,
        hyper_scale_storage_id: storage.id,
        hyper_scale_storage_guid: storage.guid,

        // Storage properties
        storage_type: storage.storageType || 'HYPERSCALE',
        storage_pool_type: storage.storagePoolType,
        status: storage.status,

        // Capacity (from list endpoint)
        capacity: storage.capacity,
        free_space: storage.freeSpace,
        size_on_disk: storage.sizeOnDisk,

        // HyperScale-specific fields (from detail endpoint)
        library_name: detail?.general?.libraryName,
        device_path: detail?.general?.devicePath,
        total_capacity: detail?.general?.totalCapacity,
        total_free_space: detail?.general?.totalFreeSpace,
        resiliency: detail?.general?.resiliency,
        deduplication_savings: detail?.general?.deduplicationSavings,

        // Nodes (from detail endpoint) - important for health monitoring
        nodes: detail?.nodes ? JSON.stringify(detail.nodes) : null,
        nodes_count: detail?.nodes ? detail.nodes.length : 0,

        // Library information
        library_vendor_type: storage.libraryVendorType,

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

        // Associated Plans (from detail endpoint)
        associated_plans: detail?.associatedPlans ? JSON.stringify(detail.associatedPlans) : null,

        timestamp: timestamp
      };
    }

    return result;
  }

  generateHealthStatus(apiData: any, hostcfgId: string): HealthStatusItem[] {
    const items: HealthStatusItem[] = [];
    const storages = apiData?.hyperScaleStorages?.hyperScaleStorage || [];
    const details = apiData?.hyperScaleStorageDetails || [];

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

      // Check nodes status if available
      let status = determineStatusFromString(storage.status);

      // Check nodes status if storage is OK
      if (status === 'ok' && detail?.nodes && Array.isArray(detail.nodes)) {
        const nodesWithIssues = detail.nodes.filter((node: any) => {
          const nodeStatus = determineStatusFromString(node.status);
          return nodeStatus !== 'ok';
        });
        if (nodesWithIssues.length > 0) {
          status = 'warning';
        }
      }

      items.push({
        name: storage.name || `HyperScaleStorage-${storage.id}`,
        item_id: itemId,
        status: status,
        data: storage.status || 'Unknown'
      });
    }

    return items;
  }

  /**
   * Generate performance metrics for HyperScale storages
   * Converts capacity from MB to BYTES
   *
   * TODO: HyperScale Node Metrics
   * HyperScale has nodes (array of nodes) in detail endpoint.
   * Question: Should node-level metrics be stored?
   * Options:
   * 1. Create separate "hyperscalenode" subsystem with own schema
   * 2. Aggregate node data (nodes_total, nodes_online, nodes_offline)
   *    and store in tmp0-tmp2 in DB schema
   * 3. Skip nodes (only show in health status)
   *
   * Current decision: SKIP nodes for Phase 1 (add TODO comment)
   */
  generatePerformance(
    apiData: any,
    hostcfgId: string,
    timestamp: number
  ): Record<string, any> {
    const result: Record<string, any> = {};
    const storages = apiData?.hyperScaleStorages?.hyperScaleStorage || [];
    const details = apiData?.hyperScaleStorageDetails || [];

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

