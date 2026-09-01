/**
 * Local Storage Entity Types
 */

import { Entity } from '../../base/ArchitectureInterfaces';

/**
 * Local Storage entity extracted from GET /api/cv/OpenAPI3/get-local-storages/ responses
 */
export interface LocalStorageEntity extends Entity {
  id: number;
  guid?: string;
  name: string;
  storageType?: string;
  status?: string;
  manufacturer?: string;
  model?: string;
  company?: { id: number; name: string };
  commcell?: { id: number; name: string };
}

