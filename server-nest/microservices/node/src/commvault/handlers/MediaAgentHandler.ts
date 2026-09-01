/**
 * MediaAgent Handler
 * Handles MediaAgents from GET /V2/MediaAgents endpoint
 */

import { BaseEntityHandler } from '../base/BaseEntityHandler';
import { Entity, ArchitectureMetadata, HealthStatusItem } from '../base/ArchitectureInterfaces';
import { PathBuilder } from '../builders/PathBuilder';

/**
 * MediaAgent Entity
 */
export interface MediaAgentEntity extends Entity {
  id: number;                    // mediaAgentId
  guid?: string;                 // mediaAgentGUID
  mediaAgentName: string;
  displayName?: string;
  description?: string;
  status: number;                // 0=Offline, 1=Ready
  offlineReason?: number;
  statusDescription?: string;
  osName?: string;
  platform?: string;
}

/**
 * MediaAgent Handler
 */
export class MediaAgentHandler extends BaseEntityHandler<MediaAgentEntity> {
  readonly entityType = 'mediaagent';

  /**
   * Extract MediaAgents from GET /V2/MediaAgents response
   */
  extractEntities(apiData: any): MediaAgentEntity[] {
    const entities: MediaAgentEntity[] = [];

    // Handle both mediaAgentList (old format) and mediaAgents (direct array)
    const mediaAgents = apiData?.mediaAgents?.mediaAgentList || apiData?.mediaAgents?.mediaAgents || apiData?.mediaAgents || [];

    for (const ma of mediaAgents) {
      // Handle both wrapped format (ma.mediaAgent) and direct format (ma.mediaAgentId)
      const mediaAgent = ma.mediaAgent || ma;
      if (!mediaAgent.mediaAgentId) continue;

      const entity: MediaAgentEntity = {
        id: mediaAgent.mediaAgentId,
        guid: mediaAgent.mediaAgentGUID,
        mediaAgentName: mediaAgent.mediaAgentName || '',
        displayName: mediaAgent.displayName,
        description: ma.description || mediaAgent.description,
        status: ma.status === 'Online' ? 1 : (ma.status === 'Offline' ? 0 : (ma.status || 0)),
        offlineReason: ma.offlineReason,
        statusDescription: ma.statusDescription || ma.status,
        osName: ma.osType || ma.osInfo?.OsDisplayInfo?.OSName || mediaAgent.osName,
        platform: mediaAgent.platform || ma.platform
      };

      entities.push(entity);
    }

    return entities;
  }

  /**
   * Build parents - MediaAgents appear in Storage → MediaAgents
   * According to commvault-reference.md structure
   */
  buildParents(ma: MediaAgentEntity, pathBuilder: PathBuilder): string[] {
    return pathBuilder.buildPath(['storage', 'mediaagents']);
  }

  /**
   * Build label for MediaAgent
   */
  buildLabel(ma: MediaAgentEntity): string {
    return ma.displayName || ma.mediaAgentName || `MediaAgent-${ma.id}`;
  }

  /**
   * Build metadata
   * Simplified according to commvault-reference.md
   */
  buildMetadata(ma: MediaAgentEntity): ArchitectureMetadata {
    return {
      role: 'primary',
      object_type: 'mediaagent',
      status: ma.status === 1 ? 'online' : 'offline',
      tabs: ['performance', 'currentjobs', 'capacity', 'details', 'libraries']
    };
  }

  /**
   * Check if data contains MediaAgents
   */
  canHandle(apiData: any): boolean {
    const mas = apiData?.mediaAgents?.mediaAgentList || apiData?.mediaAgents?.mediaAgents || apiData?.mediaAgents;
    return !!(mas && Array.isArray(mas) && mas.length > 0);
  }

  /**
   * Create supporting nodes - DISABLED to test if currentjobs overwrites mediaagent hierarchy
   * Commented out to verify if this is causing the item_relations corruption
   */
  createSupportingNodes(
    mediaAgents: MediaAgentEntity[],
    pathBuilder: PathBuilder,
    hostcfgId: string,
    hwType: string
  ): import('../base/ArchitectureInterfaces').ArchitectureNode[] {
    // const nodes: import('../base/ArchitectureInterfaces').ArchitectureNode[] = [];

    // for (const ma of mediaAgents) {
    //   // Use central buildItemId method for consistency
    //   const maItemId = this.buildItemId(ma, hostcfgId);
    //   const maParents = pathBuilder.buildPath(['storage', 'mediaagents']);

    //   // Create Current Jobs folder under MediaAgent
    //   nodes.push({
    //     item_id: `${maItemId}_currentjobs`,
    //     label: 'Current Jobs',
    //     hw_type: hwType,
    //     subsystem: 'currentjobs', // Container for running jobs on this MediaAgent
    //     parents: [...maParents, maItemId]
    //   });
    // }

    return [];
  }

  /**
   * Generate configuration data from GET /V2/MediaAgents
   * All necessary data is in the list endpoint
   */
  generateConfiguration(
    apiData: any,
    hostcfgId: string,
    timestamp: number
  ): Record<string, any> {
    const result: Record<string, any> = {};

    const mediaAgents = apiData?.mediaAgents?.mediaAgentList || apiData?.mediaAgents?.mediaAgents || apiData?.mediaAgents || [];
    for (const ma of mediaAgents) {
      // Handle both wrapped format (ma.mediaAgent) and direct format (ma.mediaAgentId)
      const mediaAgent = ma.mediaAgent || ma;
      if (!mediaAgent.mediaAgentId) continue;

      // Build item_id using central method
      const entity: MediaAgentEntity = {
        id: mediaAgent.mediaAgentId,
        guid: mediaAgent.mediaAgentGUID,
        mediaAgentName: mediaAgent.mediaAgentName || '',
        status: ma.status === 'Online' ? 1 : (ma.status === 'Offline' ? 0 : (ma.status || 0))
      };
      const itemId = this.buildItemId(entity, hostcfgId);

      result[itemId] = {
        // Basic identification
        media_agent_name: mediaAgent.mediaAgentName,
        media_agent_id: mediaAgent.mediaAgentId,
        media_agent_guid: mediaAgent.mediaAgentGUID,
        display_name: mediaAgent.displayName,
        description: ma.description || mediaAgent.description,

        // OS information
        os_name: ma.osType || ma.osInfo?.OsDisplayInfo?.OSName || mediaAgent.osName,
        os_id: ma.osInfo?.osId,
        platform: mediaAgent.platform || ma.platform,

        // Status (CRITICAL for health monitoring)
        status: ma.status === 'Online' ? 1 : (ma.status === 'Offline' ? 0 : (ma.status || 0)),
        offline_reason: ma.offlineReason,
        status_description: ma.statusDescription || ma.status,

        // Power management
        is_power_mgmt_allowed_check: ma.powerManagementInfo?.isPowerMgmtAllowedCheck,
        is_power_mgmt_supported: ma.powerManagementInfo?.isPowerMgmtSupported,

        // Version information (IMPORTANT for compatibility)
        update_status: ma.versionInfo?.UpdateStatus,
        galaxy_build_number: ma.versionInfo?.GalaxyBuildNumber,
        galaxy_release_string: ma.versionInfo?.GalaxyRelease?.ReleaseString,
        galaxy_release_id: ma.versionInfo?.GalaxyRelease?.ReleaseID,

        // MediaAgent properties
        is_push_ma: ma.mediaAgentProps?.pushMA,
        is_pre_configured: ma.mediaAgentProps?.isPreConfigured,
        is_unlicensed_ma: ma.mediaAgentProps?.isUnlicensedMA,
        is_virtuals_client: ma.mediaAgentProps?.isVirtualsClient,

        timestamp: timestamp
      };
    }

    return result;
  }

  /**
   * Generate health status
   * Status IS available from API
   */
  generateHealthStatus(
    apiData: any,
    hostcfgId: string
  ): HealthStatusItem[] {
    const items: HealthStatusItem[] = [];

    const mediaAgents = apiData?.mediaAgents?.mediaAgentList || apiData?.mediaAgents?.mediaAgents || apiData?.mediaAgents || [];
    for (const ma of mediaAgents) {
      // Handle both wrapped format (ma.mediaAgent) and direct format (ma.mediaAgentId)
      const mediaAgent = ma.mediaAgent || ma;
      if (!mediaAgent.mediaAgentId) continue;

      // Build item_id using central method
      const entity: MediaAgentEntity = {
        id: mediaAgent.mediaAgentId,
        guid: mediaAgent.mediaAgentGUID,
        mediaAgentName: mediaAgent.mediaAgentName || '',
        status: ma.status === 'Online' ? 1 : (ma.status === 'Offline' ? 0 : (ma.status || 0))
      };
      const itemId = this.buildItemId(entity, hostcfgId);
      const maName = mediaAgent.mediaAgentName || `MediaAgent ${mediaAgent.mediaAgentId}`;

      // Status: 'Online'=ok, 'Offline'=error, or numeric 0=Offline, 1=Ready (case-insensitive)
      const statusLower = typeof ma.status === 'string' ? ma.status.toLowerCase() : '';
      const statusValue = statusLower === 'online' || ma.status === 1 ? 'ok' :
        (statusLower === 'offline' || ma.status === 0 ? 'error' : 'unknown');
      const status: 'ok' | 'warning' | 'error' | 'unknown' = statusValue as 'ok' | 'warning' | 'error' | 'unknown';

      items.push({
        name: maName,
        item_id: itemId,
        status: status,
        data: ma.statusDescription || ma.status || (status === 'ok' ? 'Ready' : 'Offline')
      });
    }

    return items;
  }
}

