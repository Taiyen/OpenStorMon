/**
 * Tape Storage Handler
 * Handles Tape Storages from GET /api/cv/OpenAPI3/return-list-of-tapes/ endpoint
 * Note: No detail endpoint available
 */

import { BaseEntityHandler } from '../base/BaseEntityHandler';
import { ArchitectureMetadata, HealthStatusItem } from '../base/ArchitectureInterfaces';
import { PathBuilder } from '../builders/PathBuilder';
import { TapeStorageEntity } from './entities/TapeStorageEntity';
import { determineStorageStatus } from './utils/HealthStatusUtils';

export class TapeStorageHandler extends BaseEntityHandler<TapeStorageEntity> {
  readonly entityType = 'tapestorage';

  extractEntities(apiData: any): TapeStorageEntity[] {
    const entities: TapeStorageEntity[] = [];
    const storages = apiData?.tapeStorages?.tapeStorage || [];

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

  buildParents(storage: TapeStorageEntity, pathBuilder: PathBuilder): string[] {
    return pathBuilder.buildPath(['storage', 'tapestorages']);
  }

  buildLabel(storage: TapeStorageEntity): string {
    return storage.name || `TapeStorage-${storage.id}`;
  }

  buildMetadata(storage: TapeStorageEntity): ArchitectureMetadata {
    return {
      role: 'primary',
      object_type: 'tapestorage',
      status: storage.status || 'unknown',
      tabs: ['properties', 'details']
    };
  }

  canHandle(apiData: any): boolean {
    const storages = apiData?.tapeStorages?.tapeStorage;
    return !!(storages && Array.isArray(storages) && storages.length > 0);
  }

  generateConfiguration(apiData: any, hostcfgId: string, timestamp: number): Record<string, any> {
    const result: Record<string, any> = {};
    const storages = apiData?.tapeStorages?.tapeStorage || [];

    for (const storage of storages) {
      if (!storage.id) continue;

      const itemId = this.buildItemId(storage, hostcfgId);

      result[itemId] = {
        // Basic identification
        tape_storage_name: storage.name,
        tape_storage_id: storage.id,
        tape_storage_guid: storage.guid,

        // Storage properties
        storage_type: storage.storageType,
        status: storage.status,

        // Hardware information
        manufacturer: storage.manufacturer,
        model: storage.model,

        // Company & CommCell
        company_id: storage.company?.id,
        company_name: storage.company?.name,
        commcell_id: storage.commcell?.id,
        commcell_name: storage.commcell?.name,

        timestamp: timestamp
      };
    }

    return result;
  }

  generateHealthStatus(apiData: any, hostcfgId: string): HealthStatusItem[] {
    const items: HealthStatusItem[] = [];
    const storages = apiData?.tapeStorages?.tapeStorage || [];

    for (const storage of storages) {
      if (!storage.id) continue;

      const itemId = this.buildItemId(storage, hostcfgId);
      const status = determineStorageStatus(storage.status);

      items.push({
        name: storage.name || `TapeStorage-${storage.id}`,
        item_id: itemId,
        status: status,
        data: storage.status || 'Unknown'
      });
    }

    return items;
  }
}

