/**
 * Tape Storage Entity Types
 */

import { Entity } from '../../base/ArchitectureInterfaces';

/**
 * Tape Storage entity extracted from GET /api/cv/OpenAPI3/return-list-of-tapes/ responses
 * Note: No detail endpoint available
 */
export interface TapeStorageEntity extends Entity {
  id: number;
  guid?: string;
  name: string;
  storageType?: string;           // TAPE, OPTICAL, MAGNETIC, STANDALONE_TAPE, etc.
  status?: string;
  manufacturer?: string;
  model?: string;
  company?: { id: number; name: string };
  commcell?: { id: number; name: string };
}

