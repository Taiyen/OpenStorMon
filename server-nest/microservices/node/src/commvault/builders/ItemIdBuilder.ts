/**
 * ItemIdBuilder - Generates unique item_ids for entities
 *
 * Priority:
 * 1. Use GUID from API if available (preferred)
 * 2. Use natural ID (jobId, clientId, etc.)
 * 3. Generate for infrastructure nodes
 */

import { Entity } from '../base/ArchitectureInterfaces';

export class ItemIdBuilderImpl implements ItemIdBuilder {
  /**
   * Build item_id for an entity
   * Tries to use GUID from API, falls back to generated ID
   */
  buildItemId(entity: Entity, entityType: string, hostcfgId: string): string {
    // Priority 1: Use GUID if exists (best option - globally unique)
    if (entity.guid) {
      return `${hostcfgId}_${entityType}_${this.sanitizeGuid(entity.guid)}`;
    }

    // Check for type-specific GUID fields
    const guidFields = [
      'jobGuid',
      'clientGUID',
      'instanceGUID',
      'mediaAgentGUID',
      'libraryGUID',
      'storagePoolGUID'
    ];

    for (const field of guidFields) {
      if (entity[field]) {
        return `${hostcfgId}_${entityType}_${this.sanitizeGuid(entity[field])}`;
      }
    }

    // Priority 2: Use natural ID from API
    if (entity.id) {
      return `${hostcfgId}_${entityType}_${entity.id}`;
    }

    // Check for type-specific ID fields
    const idFields = [
      'jobId',
      'clientId',
      'instanceId',
      'mediaAgentId',
      'libraryId',
      'storagePoolId',
      'alertId',
      'eventId'
    ];

    for (const field of idFields) {
      if (entity[field] !== undefined && entity[field] !== null) {
        return `${hostcfgId}_${entityType}_${entity[field]}`;
      }
    }

    // Priority 3: Generate unique ID (fallback)
    const timestamp = Date.now();
    const random = Math.random().toString(36).substring(2, 9);
    return `${hostcfgId}_${entityType}_${timestamp}_${random}`;
  }

  /**
   * Build item_id for infrastructure nodes (categories, folders, etc.)
   */
  buildInfrastructureId(segments: string[], hostcfgId: string): string {
    if (segments.length === 0) {
      return hostcfgId; // Root node
    }

    // Join segments with underscore
    const path = segments.filter(s => s !== 'root').join('_');
    return `${hostcfgId}_${path}`;
  }

  /**
   * Sanitize GUID (remove invalid characters, ensure consistency)
   */
  private sanitizeGuid(guid: string): string {
    // GUIDs from API should be clean, but ensure no special chars
    return guid.replace(/[^a-zA-Z0-9\-_]/g, '');
  }
}

/**
 * Type export for interface
 */
export interface ItemIdBuilder {
  buildItemId(entity: Entity, entityType: string, hostcfgId: string): string;
  buildInfrastructureId(segments: string[], hostcfgId: string): string;
}

