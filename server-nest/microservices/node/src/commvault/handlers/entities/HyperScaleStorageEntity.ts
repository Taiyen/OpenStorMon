/**
 * HyperScale Storage Entity Types
 */

import { Entity } from '../../base/ArchitectureInterfaces';

/**
 * HyperScale Storage Node entity
 */
export interface HyperScaleStorageNode {
  id: number;
  name: string;
  status?: string;
  capacity?: number;
  freeSpace?: number;
}

/**
 * HyperScale Storage entity extracted from GET /api/cv/OpenAPI3/get-hyper-scale-storage-list/ responses
 */
export interface HyperScaleStorageEntity extends Entity {
  id: number;
  guid?: string;
  name: string;
  storagePoolType?: string;
  status?: string;
  capacity?: number;
  freeSpace?: number;
  sizeOnDisk?: number;
  storageType?: string;           // HYPERSCALE
  libraryVendorType?: number;
  libraryName?: string;
  company?: { id: number; name: string };
  commcell?: { id: number; name: string };
  nodes?: HyperScaleStorageNode[];
}

