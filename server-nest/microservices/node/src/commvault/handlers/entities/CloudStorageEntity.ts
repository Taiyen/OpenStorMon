/**
 * Cloud Storage Entity Types
 */

import { Entity } from '../../base/ArchitectureInterfaces';

/**
 * Cloud Storage entity extracted from GET /api/cv/OpenAPI3/get-cloud-storage-list/ responses
 */
export interface CloudStorageEntity extends Entity {
  id: number;
  guid?: string;
  name: string;
  storagePoolType?: string;
  status?: string;
  capacity?: number;
  freeSpace?: number;
  sizeOnDisk?: number;
  storageType?: string;           // CLOUD
  libraryVendorType?: number;
  cloudStorageClass?: { id: number; name: string };
  region?: { id: number; name: string; displayName: string };
  company?: { id: number; name: string };
  commcell?: { id: number; name: string };
}

