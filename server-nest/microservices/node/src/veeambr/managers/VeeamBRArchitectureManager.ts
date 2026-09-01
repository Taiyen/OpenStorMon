/**
 * VeeamBR Architecture Manager
 * Builds hierarchical architecture structure
 */

import { VeeamBRCollectedData, ArchitectureNode, ArchitectureConfig } from '../Types';
import { JobHandler } from '../handlers/JobHandler';
import { RepositoryHandler } from '../handlers/RepositoryHandler';
import { ProxyHandler } from '../handlers/ProxyHandler';
import { ServerHandler } from '../handlers/ServerHandler';
import { BackupHandler } from '../handlers/BackupHandler';
import { ServiceLogger } from '../../ts-modules/ServiceLogger';

export class VeeamBRArchitectureManager {
  private config: ArchitectureConfig;
  private handlers: Map<string, any>;
  private logger?: ServiceLogger;

  constructor(config: ArchitectureConfig, logger?: ServiceLogger) {
    this.config = config;
    this.logger = logger;
    this.handlers = new Map();
    this.initializeHandlers();
  }

  /**
   * Initialize all handlers
   */
  private initializeHandlers(): void {
    this.handlers.set('job', new JobHandler());
    this.handlers.set('repository', new RepositoryHandler());
    this.handlers.set('proxy', new ProxyHandler());
    this.handlers.set('managedserver', new ServerHandler());
    this.handlers.set('backup', new BackupHandler());
  }

  /**
   * Build complete architecture
   */
  public buildArchitecture(data: VeeamBRCollectedData): ArchitectureNode[] {
    const allNodes: ArchitectureNode[] = [];
    const nodeRegistry = new Set<string>();

    this.logger?.debug('[Architecture] Starting architecture generation...', 2);
    this.logger?.debug(`[Architecture] Input data: jobs=${data.jobs?.length || 0}, repositories=${data.repositories?.length || 0}, proxies=${data.proxies?.length || 0}, managedServers=${data.managedServers?.length || 0}, backups=${data.backups?.length || 0}`, 2);

    // Phase 1: Build infrastructure (static structure)
    const infrastructureNodes = this.buildInfrastructurePhase();
    for (const node of infrastructureNodes) {
      nodeRegistry.add(node.item_id);
      allNodes.push(node);
    }
    this.logger?.debug(`[Architecture] Phase 1 complete: ${infrastructureNodes.length} infrastructure nodes (device, folders)`, 2);

    // Phase 2: Build entities (dynamic items)
    const entityNodes = this.buildEntitiesPhase(data, nodeRegistry);
    for (const node of entityNodes) {
      nodeRegistry.add(node.item_id);
      allNodes.push(node);
    }
    this.logger?.debug(`[Architecture] Phase 2 complete: ${entityNodes.length} entity nodes`, 2);
    this.logger?.debug(`[Architecture] Total architecture nodes: ${allNodes.length}`, 2);

    return allNodes;
  }

  private createNode(
    itemId: string,
    label: string,
    subsystem: string,
    objectId: string,
    parents: string[] = [],
  ): ArchitectureNode {
    return {
      item_id: itemId,
      label,
      object_id: objectId,
      hw_type: this.config.microservice,
      subsystem,
      parents,
      hostcfg_id: this.config.hostcfg_id,
    };
  }

  /**
   * Phase 1: Build infrastructure (categories, folders)
   */
  private buildInfrastructurePhase(): ArchitectureNode[] {
    const hostcfgId = this.config.hostcfg_id;

    return [
      this.createNode(hostcfgId, this.config.hostalias, 'device', hostcfgId),
      this.createNode(`${hostcfgId}_jobs_id`, 'Jobs', 'jobs_id', 'jobs', [hostcfgId]),
      this.createNode(`${hostcfgId}_repositories_id`, 'Repositories', 'repositories_id', 'repositories', [hostcfgId]),
      this.createNode(`${hostcfgId}_proxies_id`, 'Proxies', 'proxies_id', 'proxies', [hostcfgId]),
      this.createNode(`${hostcfgId}_infrastructure_id`, 'Infrastructure', 'infrastructure_id', 'infrastructure', [hostcfgId]),
      this.createNode(`${hostcfgId}_backups_id`, 'Backups', 'backups_id', 'backups', [hostcfgId]),
    ];
  }

  /**
   * Phase 2: Build entities from handlers
   */
  private buildEntitiesPhase(
    data: VeeamBRCollectedData,
    nodeRegistry: Set<string>
  ): ArchitectureNode[] {
    const nodes: ArchitectureNode[] = [];
    const hostcfgId = this.config.hostcfg_id;
    const hwType = this.config.microservice;

    // Process order: repositories, proxies, servers, jobs, backups
    const handlerOrder = [
      'repository',
      'proxy',
      'managedserver',
      'job',
      'backup'
    ];

    for (const handlerType of handlerOrder) {
      const handler = this.handlers.get(handlerType);
      if (!handler) continue;

      try {
        if (!handler.canHandle(data)) {
          this.logger?.debug(`[Architecture] Handler '${handlerType}' cannot handle current data, skipping`, 3);
          continue;
        }

        this.logger?.debug(`[Architecture] Processing handler '${handlerType}'...`, 2);
        const handlerNodes = handler.getArchitectureItems(data, hostcfgId, hwType);
        let addedCount = 0;
        let skippedCount = 0;

        for (const node of handlerNodes) {
          // Skip if already exists
          if (nodeRegistry.has(node.item_id)) {
            skippedCount++;
            continue;
          }

          node.parents = this.validateParents(node.parents, nodeRegistry, node.item_id);
          node.hostcfg_id = hostcfgId;

          nodeRegistry.add(node.item_id);
          nodes.push(node);
          addedCount++;
        }

        this.logger?.debug(`[Architecture] Handler '${handlerType}' added ${addedCount} nodes (${skippedCount} skipped as duplicates)`, 2);

      } catch (error: any) {
        this.logger?.error(`[Architecture] Error in handler '${handlerType}': ${error.message}`);
      }
    }

    return nodes;
  }

  /**
   * Validate parents - remove invalid references
   */
  private validateParents(
    parents: string[],
    nodeRegistry: Set<string>,
    itemId: string
  ): string[] {
    const unique = [...new Set(parents)];
    const validated: string[] = [];

    for (const parentId of unique) {
      if (nodeRegistry.has(parentId)) {
        validated.push(parentId);
      } else {
        this.logger?.debug(
          `[Architecture] Invalid parent reference: '${parentId}' does not exist (for item '${itemId}')`, 3
        );
      }
    }

    return validated;
  }

  /**
   * Get handler by type
   */
  public getHandler(handlerType: string): any {
    return this.handlers.get(handlerType);
  }
}
