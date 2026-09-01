/**
 * Proxy Handler for VeeamBR
 * Handles proxies from /backupInfrastructure/proxies and /proxies/states endpoints
 */

import { VeeamBRCollectedData, ArchitectureNode, HealthStatusItem, VeeamBRProxy, VeeamBRProxyState } from '../Types';
import { ProxyEntity, getProxyHealthStatus, getProxyTypeLabel } from './entities/ProxyEntity';

export class ProxyHandler {
  readonly entityType = 'proxy';

  /**
   * Check if data contains proxies
   */
  canHandle(apiData: VeeamBRCollectedData): boolean {
    return !!(apiData?.proxies && Array.isArray(apiData.proxies)) ||
      !!(apiData?.proxyStates && Array.isArray(apiData.proxyStates));
  }

  /**
   * Extract proxy entities from API response
   */
  extractEntities(apiData: VeeamBRCollectedData): ProxyEntity[] {
    const entities: ProxyEntity[] = [];
    const proxies = apiData?.proxies || [];
    const states = apiData?.proxyStates || [];

    // Create state map for quick lookup
    const stateMap = new Map<string, VeeamBRProxyState>();
    for (const state of states) {
      if (state.id) {
        stateMap.set(state.id, state);
      }
    }

    // Process proxies - merge with state data from /proxies/states
    for (const proxy of proxies) {
      if (!proxy.id) continue;

      const state = stateMap.get(proxy.id);

      const entity: ProxyEntity = {
        id: proxy.id,
        name: proxy.name || `Proxy ${proxy.id}`,
        type: state?.type || proxy.type,
        description: state?.description || proxy.description,
        serverId: proxy.server?.id,
        serverName: proxy.server?.name,
        serverType: proxy.server?.type,
        hostId: state?.hostId,
        hostName: state?.hostName,
        maxTasksCount: proxy.maxTasksCount,
        transportMode: proxy.transportMode,
        failoverToNetwork: proxy.failoverToNetwork,
        hostToProxyEncryption: proxy.hostToProxyEncryption,
        isOnline: state?.isOnline ?? true,
        isDisabled: state?.isDisabled ?? false,
        isOutOfDate: state?.isOutOfDate,
        originalData: { proxy, state }
      };

      entities.push(entity);
    }

    // Add any states that don't have corresponding proxies
    for (const state of states) {
      if (!state.id) continue;
      if (entities.find(e => e.id === state.id)) continue;

      const entity: ProxyEntity = {
        id: state.id,
        name: state.name || `Proxy ${state.id}`,
        type: state.type,
        description: state.description,
        hostId: state.hostId,
        hostName: state.hostName,
        isOnline: state.isOnline,
        isDisabled: state.isDisabled,
        isOutOfDate: state.isOutOfDate,
        originalData: { state }
      };

      entities.push(entity);
    }

    return entities;
  }

  /**
   * Build item ID for proxy
   */
  buildItemId(entity: ProxyEntity, hostcfgId: string): string {
    return `${hostcfgId}_proxy_${entity.id}`;
  }

  /**
   * Build parents array for architecture
   */
  buildParents(entity: ProxyEntity, hostcfgId: string): string[] {
    return [`${hostcfgId}_proxies_id`];
  }

  /**
   * Build display label
   */
  buildLabel(entity: ProxyEntity): string {
    return entity.name;
  }

  /**
   * Get architecture items for proxies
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
        subsystem: 'proxy',
        parents: this.buildParents(entity, hostcfgId),
        metadata: {
          type: entity.type,
          isOnline: entity.isOnline
        }
      });
    }

    return items;
  }

  // Note: Proxy does not have performance metrics - status is handled by health status

  /**
   * Generate configuration for proxies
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
        proxy_id: entity.id,
        name: entity.name,
        type: entity.type,
        type_label: getProxyTypeLabel(entity.type || ''),
        description: entity.description,
        server_id: entity.serverId,
        server_name: entity.serverName,
        server_type: entity.serverType,
        host_id: entity.hostId,
        host_name: entity.hostName,
        max_tasks_count: entity.maxTasksCount,
        transport_mode: entity.transportMode,
        failover_to_network: entity.failoverToNetwork,
        host_to_proxy_encryption: entity.hostToProxyEncryption,
        is_online: entity.isOnline,
        is_disabled: entity.isDisabled,
        is_out_of_date: entity.isOutOfDate,
        timestamp
      };
    }

    return result;
  }

  /**
   * Generate health status for proxies
   */
  generateHealthStatus(
    apiData: VeeamBRCollectedData,
    hostcfgId: string
  ): HealthStatusItem[] {
    const items: HealthStatusItem[] = [];
    const entities = this.extractEntities(apiData);

    for (const entity of entities) {
      const itemId = this.buildItemId(entity, hostcfgId);
      const healthStatus = getProxyHealthStatus(entity.isOnline);
      const statusLabel = entity.isOnline ? 'Online' : (entity.isDisabled ? 'Disabled' : 'Offline');
      const message = `${entity.name}: ${statusLabel}`;

      items.push({
        name: entity.name,
        item_id: itemId,
        status: healthStatus,
        data: message
      });
    }

    return items;
  }
}
