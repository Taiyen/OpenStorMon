/**
 * Server Handler for VeeamBR
 * Handles server info and managed servers
 * Updated to match Swagger ManagedServerModel
 */

import { VeeamBRCollectedData, ArchitectureNode, HealthStatusItem } from '../Types';
import { ServerEntity, getServerTypeLabel, getServerHealthStatus } from './entities/ServerEntity';

export class ServerHandler {
  readonly entityType = 'managedserver';

  /**
   * Check if data contains managed servers
   */
  canHandle(apiData: VeeamBRCollectedData): boolean {
    return !!(apiData?.managedServers && Array.isArray(apiData.managedServers));
  }

  /**
   * Extract server entities from API response (Swagger ManagedServerModel)
   */
  extractEntities(apiData: VeeamBRCollectedData): ServerEntity[] {
    const entities: ServerEntity[] = [];
    const servers = apiData?.managedServers || [];

    for (const server of servers) {
      if (!server.id) continue;

      const entity: ServerEntity = {
        id: server.id,
        name: server.name || `Server ${server.id}`,
        type: server.type,
        description: server.description,
        status: server.status,
        credentialsId: server.credentialsId,
        port: server.port,
        viHostType: server.viHostType,
        originalData: server
      };

      entities.push(entity);
    }

    return entities;
  }

  /**
   * Build item ID for managed server
   */
  buildItemId(entity: ServerEntity, hostcfgId: string): string {
    return `${hostcfgId}_managedserver_${entity.id}`;
  }

  /**
   * Build parents array for architecture
   */
  buildParents(entity: ServerEntity, hostcfgId: string): string[] {
    return [`${hostcfgId}_infrastructure_id`];
  }

  /**
   * Build display label
   */
  buildLabel(entity: ServerEntity): string {
    return entity.name;
  }


  /**
   * Get architecture items for managed servers
   */
  getArchitectureItems(
    apiData: VeeamBRCollectedData,
    hostcfgId: string,
    hwType: string
  ): ArchitectureNode[] {
    const items: ArchitectureNode[] = [];
    const entities = this.extractEntities(apiData);

    for (const entity of entities) {
      items.push({
        item_id: this.buildItemId(entity, hostcfgId),
        label: this.buildLabel(entity),
        object_id: entity.id,
        hw_type: hwType,
        subsystem: 'managedserver',
        parents: this.buildParents(entity, hostcfgId),
        metadata: {
          type: entity.type
        }
      });
    }

    return items;
  }

  // Note: ManagedServer does not have performance metrics - status is handled by health status

  /**
   * Generate configuration for managed servers (Swagger ManagedServerModel)
   */
  generateConfiguration(
    apiData: VeeamBRCollectedData,
    hostcfgId: string,
    timestamp: number
  ): Record<string, any> {
    const result: Record<string, any> = {};
    const entities = this.extractEntities(apiData);

    for (const entity of entities) {
      const itemId = this.buildItemId(entity, hostcfgId);

      result[itemId] = {
        server_id: entity.id,
        name: entity.name,
        type: entity.type,
        type_label: getServerTypeLabel(entity.type || '', entity.viHostType),
        description: entity.description,
        status: entity.status,
        credentials_id: entity.credentialsId,
        port: entity.port,
        vi_host_type: entity.viHostType,
        timestamp
      };
    }

    return result;
  }

  /**
   * Generate health status for managed servers (Swagger ManagedServerModel)
   * @deprecated - Managed servers are not supported
   */
  generateHealthStatus(
    apiData: VeeamBRCollectedData,
    hostcfgId: string
  ): HealthStatusItem[] {
    const items: HealthStatusItem[] = [];
    const entities = this.extractEntities(apiData);

    for (const entity of entities) {
      const itemId = this.buildItemId(entity, hostcfgId);
      const healthStatus = getServerHealthStatus(entity.status || '');

      items.push({
        name: entity.name,
        item_id: itemId,
        status: healthStatus,
        data: `${entity.name}: ${entity.status || 'Unknown'} (${getServerTypeLabel(entity.type || '', entity.viHostType)})`
      });
    }

    return items;
  }
}
