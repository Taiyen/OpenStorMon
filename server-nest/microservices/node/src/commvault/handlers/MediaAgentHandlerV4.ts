/**
 * MediaAgent Handler V4
 * Handles MediaAgents from GET /v4/mediaagent endpoint (OpenAPI3)
 */

import { BaseEntityHandler } from '../base/BaseEntityHandler';
import { ArchitectureMetadata, HealthStatusItem } from '../base/ArchitectureInterfaces';
import { PathBuilder } from '../builders/PathBuilder';
import { MediaAgentEntity, MediaAgentStatus } from './entities/MediaAgentEntity';

/**
 * MediaAgent Handler V4
 */
export class MediaAgentHandlerV4 extends BaseEntityHandler<MediaAgentEntity> {
  readonly entityType = 'mediaagent';

  /**
   * Extract MediaAgents from GET /v4/mediaagent response
   */
  extractEntities(apiData: any): MediaAgentEntity[] {
    const entities: MediaAgentEntity[] = [];

    // V4 API returns mediaAgents array directly
    const mediaAgents = apiData?.mediaAgentsV4?.mediaAgents || apiData?.mediaAgents || [];

    for (const ma of mediaAgents) {
      if (!ma || !ma.id) continue;

      const entity: MediaAgentEntity = {
        id: ma.id,
        name: ma.name || '',
        displayName: ma.displayName,
        netHostName: ma.netHostName,
        status: ma.status || MediaAgentStatus.OFFLINE,
        isUnlicensedMA: ma.isUnlicensedMA,
        offlineReason: ma.offlineReason,
        offlineReasonValue: ma.offlineReasonValue,
        operatingSystem: ma.operatingSystem ? {
          id: ma.operatingSystem.id,
          name: ma.operatingSystem.name,
          type: ma.operatingSystem.type
        } : undefined,
        version: ma.version,
        releaseId: ma.releaseId,
        description: ma.description,
        company: ma.company ? {
          id: ma.company.id,
          name: ma.company.name
        } : undefined
      };

      entities.push(entity);
    }

    return entities;
  }

  /**
   * Build parents - MediaAgents appear in Storage → MediaAgents
   */
  buildParents(ma: MediaAgentEntity, pathBuilder: PathBuilder): string[] {
    return pathBuilder.buildPath(['storage', 'mediaagents']);
  }

  /**
   * Build label for MediaAgent
   */
  buildLabel(ma: MediaAgentEntity): string {
    return ma.displayName || ma.name || `MediaAgent-${ma.id}`;
  }

  /**
   * Build metadata
   */
  buildMetadata(ma: MediaAgentEntity): ArchitectureMetadata {
    // Map status to architecture status
    let architectureStatus = 'offline';
    if (ma.status === MediaAgentStatus.ONLINE) {
      architectureStatus = 'online';
    } else if (ma.status === MediaAgentStatus.MAINTENANCE) {
      architectureStatus = 'maintenance';
    }

    return {
      role: 'primary',
      object_type: 'mediaagent',
      status: architectureStatus,
      tabs: ['performance', 'currentjobs', 'capacity', 'details', 'libraries']
    };
  }

  /**
   * Check if data contains MediaAgents
   */
  canHandle(apiData: any): boolean {
    const mas = apiData?.mediaAgentsV4?.mediaAgents || apiData?.mediaAgents;
    return !!(mas && Array.isArray(mas) && mas.length > 0);
  }

  /**
   * Create supporting nodes (disabled for now to prevent hierarchy issues)
   */
  createSupportingNodes(
    mediaAgents: MediaAgentEntity[],
    pathBuilder: PathBuilder,
    hostcfgId: string,
    hwType: string
  ): import('../base/ArchitectureInterfaces').ArchitectureNode[] {
    // Disabled to prevent item_relations corruption
    return [];
  }

  /**
   * Generate configuration data from GET /v4/mediaagent
   */
  generateConfiguration(
    apiData: any,
    hostcfgId: string,
    timestamp: number
  ): Record<string, any> {
    const result: Record<string, any> = {};

    const mediaAgents = apiData?.mediaAgentsV4?.mediaAgents || apiData?.mediaAgents || [];
    for (const ma of mediaAgents) {
      if (!ma || !ma.id) continue;

      // Build entity for item_id generation
      const entity: MediaAgentEntity = {
        id: ma.id,
        name: ma.name || '',
        status: ma.status || MediaAgentStatus.OFFLINE
      };
      const itemId = this.buildItemId(entity, hostcfgId);

      result[itemId] = {
        // Basic identification
        media_agent_id: ma.id,
        media_agent_name: ma.name,
        display_name: ma.displayName || null,
        description: ma.description || null,

        // Network
        net_host_name: ma.netHostName || null,

        // Status (CRITICAL for health monitoring)
        status: ma.status || 'OFFLINE',
        offline_reason: ma.offlineReason || null,
        offline_reason_value: ma.offlineReasonValue || null,

        // Operating System
        os_id: ma.operatingSystem?.id || null,
        os_name: ma.operatingSystem?.name || null,
        os_type: ma.operatingSystem?.type || null,

        // Version information
        version: ma.version || null,
        release_id: ma.releaseId || null,

        // Licensing
        is_unlicensed_ma: ma.isUnlicensedMA || false,

        // Company (multi-tenant)
        company_id: ma.company?.id || null,
        company_name: ma.company?.name || null,

        timestamp: timestamp
      };
    }

    return result;
  }

  /**
   * Generate health status
   * Status IS available from v4 API
   */
  generateHealthStatus(
    apiData: any,
    hostcfgId: string
  ): HealthStatusItem[] {
    const items: HealthStatusItem[] = [];

    const mediaAgents = apiData?.mediaAgentsV4?.mediaAgents || apiData?.mediaAgents || [];
    for (const ma of mediaAgents) {
      if (!ma || !ma.id) continue;

      // Build entity for item_id generation
      const entity: MediaAgentEntity = {
        id: ma.id,
        name: ma.name || '',
        status: ma.status || MediaAgentStatus.OFFLINE
      };
      const itemId = this.buildItemId(entity, hostcfgId);
      const maName = ma.name || `MediaAgent ${ma.id}`;

      // Map status to health status
      let healthStatus: 'ok' | 'warning' | 'error' | 'unknown' = 'unknown';
      let statusData = '';

      const status = ma.status?.toUpperCase();

      if (status === MediaAgentStatus.ONLINE) {
        healthStatus = 'ok';
        statusData = 'MediaAgent is online and ready';
      } else if (status === MediaAgentStatus.OFFLINE) {
        healthStatus = 'error';
        statusData = ma.offlineReason || 'MediaAgent is offline';
      } else if (status === MediaAgentStatus.MAINTENANCE) {
        healthStatus = 'warning';
        statusData = 'MediaAgent is in maintenance mode';
      } else {
        healthStatus = 'unknown';
        statusData = `Unknown status: ${ma.status}`;
      }

      items.push({
        name: maName,
        item_id: itemId,
        status: healthStatus,
        data: statusData
      });
    }

    return items;
  }
}

