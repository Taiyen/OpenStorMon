/**
 * Disk Storage Entity Types
 */

import { Entity } from '../../base/ArchitectureInterfaces';

/**
 * Disk Storage entity extracted from GET /api/cv/OpenAPI3/get-disk-storages/ responses
 */
export interface DiskStorageEntity extends Entity {
  id: number;                    // diskStorageId
  guid?: string;
  name: string;
  storagePoolType?: string;      // DEDUPLICATION, SECONDARY_COPY, NON_DEDUPLICATION, SCALE_OUT
  status?: string;
  capacity?: number;
  freeSpace?: number;
  sizeOnDisk?: number;
  storageType?: string;           // DISK
  libraryVendorType?: number;
  company?: { id: number; name: string };
  commcell?: { id: number; name: string };
}

