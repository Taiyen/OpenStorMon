/**
 * Repository Handler for VeeamBR
 * Handles repositories from /backupInfrastructure/repositories and /repositories/states endpoints
 */

import { VeeamBRCollectedData, ArchitectureNode, HealthStatusItem, VeeamBRRepository, VeeamBRRepositoryState } from '../Types';
import { RepositoryEntity, ScaleOutRepositoryEntity, getRepositoryHealthStatus, calculateUsedPercent, getRepositoryTypeLabel } from './entities/RepositoryEntity';
import { buildRepositoryHealthMessage } from '../helpers/StatusMapper';
import { ByteParser } from '../helpers/ByteParser';
import { normalizeCapacityMetrics } from '../../shared/helpers/CapacityMetricsHelper';

export class RepositoryHandler {
  readonly entityType = 'repository';

  // Cloud/Object Storage repository types
  private readonly OBJECT_STORAGE_TYPES = [
    'AzureBlob', 'AzureDataBox', 'AzureArchive',
    'AmazonS3', 'AmazonSnowballEdge', 'AmazonS3Glacier',
    'S3Compatible', 'GoogleCloud', 'IBMCloud', 'WasabiCloud',
    'VeeamDataCloudVault'
  ];

  /**
   * Check if data contains repositories
   */
  canHandle(apiData: VeeamBRCollectedData): boolean {
    return !!(apiData?.repositories && Array.isArray(apiData.repositories)) ||
      !!(apiData?.repositoryStates && Array.isArray(apiData.repositoryStates)) ||
      !!(apiData?.scaleOutRepositories && Array.isArray(apiData.scaleOutRepositories));
  }

  /**
   * Determine subsystem based on repository type
   */
  private getSubsystemForType(type?: string): string {
    if (!type) return 'repository';
    return this.OBJECT_STORAGE_TYPES.includes(type) ? 'objectstorage' : 'repository';
  }

  /**
   * Build item ID for repository based on its type
   */
  private buildItemIdByType(entity: RepositoryEntity, hostcfgId: string): string {
    const subsystem = this.getSubsystemForType(entity.type);
    return `${hostcfgId}_${subsystem}_${entity.id}`;
  }

  /**
   * Extract repository entities from API response
   */
  extractEntities(apiData: VeeamBRCollectedData): RepositoryEntity[] {
    const entities: RepositoryEntity[] = [];
    const repositories = apiData?.repositories || [];
    const states = apiData?.repositoryStates || [];

    // Create state map for quick lookup
    const stateMap = new Map<string, VeeamBRRepositoryState>();
    for (const state of states) {
      if (state.id) {
        stateMap.set(state.id, state);
      }
    }

    // Process repositories
    for (const repo of repositories) {
      if (!repo.id) continue;

      const state = stateMap.get(repo.id);

      const capacityGB = state?.capacityGB ?? repo.repository?.capacityGB ?? 0;
      const freeGB = state?.freeGB ?? repo.repository?.freeGB ?? 0;
      const usedSpaceGB = state?.usedSpaceGB ?? repo.repository?.usedSpaceGB ?? (capacityGB - freeGB);
      const usedPercent = calculateUsedPercent(usedSpaceGB, capacityGB);

      const entity: RepositoryEntity = {
        id: repo.id,
        name: repo.name || `Repository ${repo.id}`,
        type: repo.type,
        description: repo.description,
        hostId: state?.hostId ?? repo.hostId,
        hostName: state?.hostName ?? repo.hostName,
        path: state?.path ?? repo.path,
        capacityGB,
        freeGB,
        usedSpaceGB,
        usedPercent,
        maxConcurrentTasks: repo.maxConcurrentTasks,
        maxArchiveTasksCount: repo.maxArchiveTasksCount,
        isOnline: state?.isOnline ?? true,
        isOutOfDate: state?.isOutOfDate,
        originalData: { repo, state }
      };

      entities.push(entity);
    }

    // Add any states that don't have corresponding repositories
    for (const state of states) {
      if (!state.id) continue;
      if (entities.find(e => e.id === state.id)) continue;

      const capacityGB = state.capacityGB ?? 0;
      const freeGB = state.freeGB ?? 0;
      const usedSpaceGB = state.usedSpaceGB ?? (capacityGB - freeGB);
      const usedPercent = calculateUsedPercent(usedSpaceGB, capacityGB);

      const entity: RepositoryEntity = {
        id: state.id,
        name: state.name || `Repository ${state.id}`,
        type: state.type,
        description: state.description,
        hostId: state.hostId,
        hostName: state.hostName,
        path: state.path,
        capacityGB,
        freeGB,
        usedSpaceGB,
        usedPercent,
        isOnline: state.isOnline,
        isOutOfDate: state.isOutOfDate,
        originalData: { state }
      };

      entities.push(entity);
    }

    return entities;
  }

  /**
   * Extract scale-out repository entities
   */
  extractScaleOutEntities(apiData: VeeamBRCollectedData): ScaleOutRepositoryEntity[] {
    const entities: ScaleOutRepositoryEntity[] = [];
    const scaleOutRepos = apiData?.scaleOutRepositories || [];

    for (const sobr of scaleOutRepos) {
      if (!sobr.id) continue;

      const entity: ScaleOutRepositoryEntity = {
        id: sobr.id,
        name: sobr.name || `Scale-Out Repository ${sobr.id}`,
        description: sobr.description,
        performanceExtents: sobr.performanceExtents,
        capacityExtentEnabled: sobr.capacityExtent?.enabled,
        capacityExtentOffloadType: sobr.capacityExtent?.offloadType,
        archiveExtentEnabled: sobr.archiveExtent?.enabled,
        originalData: sobr
      };

      entities.push(entity);
    }

    return entities;
  }

  /**
   * Build item ID for repository
   */
  buildItemId(entity: RepositoryEntity, hostcfgId: string): string {
    return `${hostcfgId}_repository_${entity.id}`;
  }

  /**
   * Build item ID for scale-out repository
   */
  buildScaleOutItemId(entity: ScaleOutRepositoryEntity, hostcfgId: string): string {
    return `${hostcfgId}_scaleoutrepository_${entity.id}`;
  }

  /**
   * Build parents array for architecture
   */
  buildParents(entity: RepositoryEntity, hostcfgId: string): string[] {
    return [`${hostcfgId}`, `${hostcfgId}_repositories_id`];
  }

  /**
   * Build display label
   */
  buildLabel(entity: RepositoryEntity): string {
    return entity.name;
  }

  /**
   * Get architecture items for repositories
   */
  getArchitectureItems(
    apiData: VeeamBRCollectedData,
    hostcfgId: string,
    hwType: string
  ): ArchitectureNode[] {
    const items: ArchitectureNode[] = [];

    // Regular repositories - separate by type into repository or objectstorage
    const entities = this.extractEntities(apiData);
    for (const entity of entities) {
      const subsystem = this.getSubsystemForType(entity.type);

      items.push({
        item_id: this.buildItemIdByType(entity, hostcfgId),
        label: this.buildLabel(entity),
        object_id: entity.id,
        hw_type: hwType,
        subsystem: subsystem,  // 'repository' or 'objectstorage'
        parents: this.buildParents(entity, hostcfgId),
        metadata: {
          type: entity.type,
          capacityGB: entity.capacityGB,
          usedPercent: entity.usedPercent
        }
      });
    }

    // Scale-out repositories (same parent chain as regular repos for menu/findBySubsystem)
    const scaleOutEntities = this.extractScaleOutEntities(apiData);
    for (const entity of scaleOutEntities) {
      items.push({
        item_id: this.buildScaleOutItemId(entity, hostcfgId),
        label: entity.name,
        object_id: entity.id,
        hw_type: hwType,
        subsystem: 'scaleoutrepository',
        parents: [`${hostcfgId}`, `${hostcfgId}_repositories_id`],
        metadata: {
          capacityExtentEnabled: entity.capacityExtentEnabled,
          archiveExtentEnabled: entity.archiveExtentEnabled
        }
      });
    }

    return items;
  }

  /**
   * Generate performance metrics for repositories
   */
  generatePerformance(
    apiData: VeeamBRCollectedData,
    hostcfgId: string,
    timestamp: number
  ): Record<string, any> {
    const result: Record<string, any> = {
      repository: {},
      objectstorage: {},
      scaleoutrepository: {}
    };

    // Regular repositories - separate by type into repository or objectstorage
    const entities = this.extractEntities(apiData);
    for (const entity of entities) {
      const subsystem = this.getSubsystemForType(entity.type);
      const itemId = this.buildItemIdByType(entity, hostcfgId);

      // Clamp inconsistent API values (negative free, used > total) before storing
      const capacity = normalizeCapacityMetrics({
        total: ByteParser.gbToBytes(entity.capacityGB),
        used: ByteParser.gbToBytes(entity.usedSpaceGB),
        free: ByteParser.gbToBytes(entity.freeGB)
      });

      const metricsData = {
        [timestamp.toString()]: {
          capacity_total: capacity.capacity_total,
          capacity_used: capacity.capacity_used,
          capacity_free: capacity.capacity_free,
          capacity_used_percent: capacity.capacity_used_percent
        }
      };

      result[subsystem][itemId] = metricsData;
    }

    // Scale-out repositories
    // Note: Capacity metrics for scale-out repos need to be aggregated from performance extents
    // For now, we store them with capacity metrics from repository states if available
    const scaleOutEntities = this.extractScaleOutEntities(apiData);
    const states = apiData?.repositoryStates || [];

    for (const entity of scaleOutEntities) {
      const itemId = this.buildScaleOutItemId(entity, hostcfgId);

      // Try to find capacity info from repository states (some scale-out repos might be there)
      const state = states.find(s => s.id === entity.id);

      const capacityGB = state?.capacityGB ?? 0;
      const freeGB = state?.freeGB ?? 0;
      const usedSpaceGB = state?.usedSpaceGB ?? (capacityGB - freeGB);

      // Clamp inconsistent API values (negative free, used > total) before storing
      const capacity = normalizeCapacityMetrics({
        total: ByteParser.gbToBytes(capacityGB),
        used: ByteParser.gbToBytes(usedSpaceGB),
        free: ByteParser.gbToBytes(freeGB)
      });

      result.scaleoutrepository[itemId] = {
        [timestamp.toString()]: {
          capacity_total: capacity.capacity_total,
          capacity_used: capacity.capacity_used,
          capacity_free: capacity.capacity_free,
          capacity_used_percent: capacity.capacity_used_percent
        }
      };
    }

    return result;
  }

  /**
   * Generate configuration for repositories
   */
  generateConfiguration(
    apiData: VeeamBRCollectedData,
    hostcfgId: string,
    timestamp: number
  ): Record<string, any> {
    const result: Record<string, any> = {};

    // Regular repositories
    const entities = this.extractEntities(apiData);
    for (const entity of entities) {
      const itemId = this.buildItemIdByType(entity, hostcfgId);

      result[itemId] = {
        repository_id: entity.id,
        name: entity.name,
        type: entity.type,
        type_label: getRepositoryTypeLabel(entity.type || ''),
        description: entity.description,
        host_id: entity.hostId,
        host_name: entity.hostName,
        path: entity.path,
        capacity_gb: entity.capacityGB,
        used_space_gb: entity.usedSpaceGB,
        free_space_gb: entity.freeGB,
        used_percent: entity.usedPercent,
        max_concurrent_tasks: entity.maxConcurrentTasks,
        max_archive_tasks_count: entity.maxArchiveTasksCount,
        timestamp
      };
    }

    // Scale-out repositories
    const scaleOutEntities = this.extractScaleOutEntities(apiData);
    for (const entity of scaleOutEntities) {
      const itemId = this.buildScaleOutItemId(entity, hostcfgId);

      result[itemId] = {
        repository_id: entity.id,
        name: entity.name,
        description: entity.description,
        performance_extents_count: entity.performanceExtents?.length || 0,
        capacity_extent_enabled: entity.capacityExtentEnabled,
        capacity_extent_offload_type: entity.capacityExtentOffloadType,
        archive_extent_enabled: entity.archiveExtentEnabled,
        timestamp
      };
    }

    return result;
  }

  /**
   * Generate health status for repositories
   */
  generateHealthStatus(
    apiData: VeeamBRCollectedData,
    hostcfgId: string
  ): HealthStatusItem[] {
    const items: HealthStatusItem[] = [];

    const entities = this.extractEntities(apiData);
    for (const entity of entities) {
      const itemId = this.buildItemIdByType(entity, hostcfgId);
      const healthStatus = getRepositoryHealthStatus(entity.isOnline);
      const message = buildRepositoryHealthMessage(entity.name, entity.isOnline);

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
