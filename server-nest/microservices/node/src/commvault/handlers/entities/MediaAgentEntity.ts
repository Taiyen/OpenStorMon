/**
 * MediaAgent Entity
 * Represents a Commvault MediaAgent from GET /v4/mediaagent endpoint
 */

import { Entity } from '../../base/ArchitectureInterfaces';

/**
 * MediaAgent status enum
 */
export enum MediaAgentStatus {
  ONLINE = 'ONLINE',
  OFFLINE = 'OFFLINE',
  MAINTENANCE = 'MAINTENANCE'
}

/**
 * MediaAgent Entity from v4 API
 */
export interface MediaAgentEntity extends Entity {
  id: number;                          // Unique MediaAgent ID
  name: string;                        // MediaAgent name
  displayName?: string;                // Display name
  netHostName?: string;                // Network hostname
  status: MediaAgentStatus | string;   // Current status
  isUnlicensedMA?: boolean;            // Is unlicensed MediaAgent
  offlineReason?: string;              // Human-readable offline reason
  offlineReasonValue?: number;         // Numeric offline reason code

  // Operating System
  operatingSystem?: {
    id?: number;
    name?: string;
    type?: string;
  };

  // Version
  version?: string;                    // Service pack version
  releaseId?: number;                  // Release version ID

  // Additional info
  description?: string;                // MediaAgent description

  // Company (multi-tenant)
  company?: {
    id?: number;
    name?: string;
  };
}

