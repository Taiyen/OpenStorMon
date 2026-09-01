/**
 * Commvault Architecture Manager
 * Two-phase architecture building:
 * 1. Build infrastructure (categories, folders) first
 * 2. Build entities (jobs, clients, etc.) with validated parents
 */

import { ArchitectureNode, ArchitectureConfig, IEntityHandler } from '../base/ArchitectureInterfaces';
import { PathBuilderImpl } from '../builders/PathBuilder';
import { ItemIdBuilderImpl } from '../builders/ItemIdBuilder';
import { InfrastructureBuilder } from '../builders/InfrastructureBuilder';

// Import handlers
import { JobHandler } from '../handlers/JobHandler';
import { ClientHandler } from '../handlers/ClientHandler';
import { EventHandler } from '../handlers/EventHandler';
import { AlertHandler } from '../handlers/AlertHandler';
// import { MediaAgentHandlerNew } from '../handlers/MediaAgentHandlerNew'; // DEPRECATED - using V4
import { MediaAgentHandlerV4 } from '../handlers/MediaAgentHandlerV4';
import { StoragePoolHandler } from '../handlers/StoragePoolHandler';
import { LibraryHandler } from '../handlers/LibraryHandler';
import { InstanceHandler } from '../handlers/InstanceHandler';
import { AgentHandler } from '../handlers/AgentHandler';
// New OpenAPI3 storage handlers
import { DiskStorageHandler } from '../handlers/DiskStorageHandler';
import { CloudStorageHandler } from '../handlers/CloudStorageHandler';
import { HyperScaleStorageHandler } from '../handlers/HyperScaleStorageHandler';
import { TapeStorageHandler } from '../handlers/TapeStorageHandler';
import { LocalStorageHandler } from '../handlers/LocalStorageHandler';

export interface CommvaultData {
  commServ?: any;
  storagePools?: any;
  storagePoolDetails?: any[];
  mediaAgents?: any;          // v2 API (deprecated)
  mediaAgentsV4?: any;         // v4 OpenAPI3 (active)
  libraries?: any;
  libraryDetails?: any[];
  clients?: any;
  clientDetails?: any[];
  jobs?: any;
  alerts?: any;
  events?: any;
  instances?: any[];
  // New OpenAPI3 storage types
  diskStorages?: any;
  diskStorageDetails?: any[];
  cloudStorages?: any;
  cloudStorageDetails?: any[];
  hyperScaleStorages?: any;
  hyperScaleStorageDetails?: any[];
  tapeStorages?: any;
  localStorages?: any;
  localStorageDetails?: any[];
}

/**
 * Main Architecture Manager
 */
export class CommvaultArchitectureManager {
  private config: ArchitectureConfig;
  private handlers: Map<string, IEntityHandler>;

  constructor(config: ArchitectureConfig) {
    this.config = config;
    this.handlers = new Map();
    this.initializeHandlers();
  }

  /**
   * Initialize all entity handlers
   */
  private initializeHandlers(): void {
    // Register all handlers
    const handlers: IEntityHandler[] = [
      // Core entities
      new JobHandler(),
      //new ClientHandler(),
      new EventHandler(),
      new AlertHandler(),

      // Storage entities
      new MediaAgentHandlerV4(), // Using v4 OpenAPI3 handler
      new StoragePoolHandler(),
      new LibraryHandler(),

      // Client sub-entities
      //new InstanceHandler(),
      //new AgentHandler(),

      // New OpenAPI3 storage handlers
      new DiskStorageHandler(),
      new CloudStorageHandler(),
      new HyperScaleStorageHandler(),
      new TapeStorageHandler(),
      new LocalStorageHandler()
    ];

    for (const handler of handlers) {
      this.handlers.set(handler.entityType, handler);
    }

  }

  /**
   * Build complete architecture
   * Two-phase process with validation
   */
  public buildArchitecture(data: CommvaultData): ArchitectureNode[] {

    const allNodes: ArchitectureNode[] = [];
    const nodeRegistry = new Set<string>(); // Track all item_ids for validation

    // PHASE 1: Build infrastructure (static structure)
    const infrastructureNodes = this.buildInfrastructurePhase();

    for (const node of infrastructureNodes) {
      nodeRegistry.add(node.item_id);
      allNodes.push(node);
    }

    // PHASE 2: Build entities (dynamic items)
    const entityNodes = this.buildEntitiesPhase(data, nodeRegistry);

    for (const node of entityNodes) {
      nodeRegistry.add(node.item_id);
      allNodes.push(node);
    }

    return allNodes;
  }

  /**
   * PHASE 1: Build infrastructure
   * Creates all categories, folders, aggregations
   */
  private buildInfrastructurePhase(): ArchitectureNode[] {
    const builder = new InfrastructureBuilder(
      this.config.hostcfg_id,
      this.config.hostalias,
      this.config.microservice
    );

    return builder.buildInfrastructure();
  }

  /**
   * PHASE 2: Build entities
   * Creates all dynamic items (jobs, clients, etc.)
   * Also creates supporting nodes (client folders, etc.)
   */
  private buildEntitiesPhase(
    data: CommvaultData,
    nodeRegistry: Set<string>
  ): ArchitectureNode[] {
    const nodes: ArchitectureNode[] = [];

    // Create utility builders
    const pathBuilder = new PathBuilderImpl(this.config.hostcfg_id);
    const itemIdBuilder = new ItemIdBuilderImpl();

    // FIRST PASS: Create supporting nodes
    // Some handlers (like ClientHandler) need to create folders that other handlers will reference
    for (const [handlerType, handler] of this.handlers.entries()) {
      if (!handler.canHandle(data)) continue;

      if (handler.createSupportingNodes) {

        const entities = handler.extractEntities(data);
        const supportingNodes = handler.createSupportingNodes(
          entities,
          pathBuilder,
          this.config.hostcfg_id,
          this.config.microservice
        );

        // Add to registry and nodes
        for (const node of supportingNodes) {
          nodeRegistry.add(node.item_id);
          nodes.push(node);
        }
      }
    }

    // SECOND PASS: Process each handler for main entities
    // IMPORTANT: Process in dependency order - parents first, then children
    // Order: Client, MediaAgent, StoragePool, Library (parents) -> Storage types -> Job, Agent, Instance, Alert, Event (children)
    const handlerProcessingOrder = [
      'client',      // Creates client nodes (parent for jobs, agents, instances, alerts)
      'mediaagent',  // Creates mediaagent nodes (parent for jobs)
      'storagepool', // Creates storagepool nodes
      'library',     // Creates library nodes
      // New OpenAPI3 storage types (after Library, so they can reference Library if needed)
      'diskstorage',
      'cloudstorage',
      'hyperscalestorage',
      'tapestorage',
      'localstorage',
      'job',         // References clients and mediaagents
      'agent',       // References clients
      'instance',    // References clients
      'alert',       // References clients
      'event'        // No specific parent dependencies
    ];

    for (const handlerType of handlerProcessingOrder) {
      const handler = this.handlers.get(handlerType);
      if (!handler) continue;

      try {
        // Check if handler can process this data
        if (!handler.canHandle(data)) {
          continue;
        }


        // Extract entities
        const entities = handler.extractEntities(data);

        // Track statistics for job handler
        let jobsWithCurrentJobsParent = 0;
        if (handlerType === 'job') {
          for (const entity of entities) {
            const job = entity as any;
            if (job.status?.toLowerCase() === 'running' && job.mediaAgentId) {
              jobsWithCurrentJobsParent++;
            }
          }
        }

        // Build nodes for each entity
        for (const entity of entities) {
          try {
            // Build item_id using handler's buildItemId method (allows overrides like AgentHandlerNew)
            const itemId = handler.buildItemId(entity, this.config.hostcfg_id);

            // Skip if node already exists (deduplication)
            if (nodeRegistry.has(itemId)) {
              // console.log(`[Architecture] Node '${itemId}' already exists, skipping duplicate`);
              continue;
            }

            // Build parents array
            let parents = handler.buildParents(entity, pathBuilder);

            // Validate and deduplicate parents
            parents = this.validateParents(parents, nodeRegistry, itemId);

            // Build metadata
            // const metadata = handler.buildMetadata(entity);

            // Determine subsystem - use getSubsystem() if available (for dynamic subsystems like jobs)
            const subsystem = handler.getSubsystem
              ? handler.getSubsystem(entity)
              : handler.entityType;

            // Create node
            const node: ArchitectureNode = {
              item_id: itemId,
              label: handler.buildLabel(entity),
              object_id: entity.id?.toString() || itemId,
              hw_type: this.config.microservice,
              subsystem: subsystem,
              parents: parents,
              // metadata: metadata
            };

            // Add to registry BEFORE pushing to nodes (to prevent duplicates)
            nodeRegistry.add(itemId);
            nodes.push(node);

          } catch (error) {
            console.error(`[Architecture] Error processing entity ${entity.id} in handler '${handlerType}':`, error);
          }
        }

        // console.log(`[Architecture] Handler '${handlerType}' created ${entities.length} nodes`);

      } catch (error) {
        console.error(`[Architecture] Error in handler '${handlerType}':`, error);
      }
    }

    return nodes;
  }

  /**
   * Validate parents array
   * - Remove duplicates
   * - Check that all parent item_ids exist in registry
   * - Log warnings for invalid parents
   */
  private validateParents(
    parents: string[],
    nodeRegistry: Set<string>,
    itemId: string
  ): string[] {
    // Remove duplicates
    const unique = [...new Set(parents)];

    // Validate existence
    const validated: string[] = [];

    for (const parentId of unique) {
      if (nodeRegistry.has(parentId)) {
        validated.push(parentId);
      } else {
        console.warn(
          `[Architecture] Invalid parent reference: '${parentId}' ` +
          `does not exist in registry (for item '${itemId}')`
        );
      }
    }

    return validated;
  }

  /**
   * Get handler by type
   */
  public getHandler(handlerType: string): IEntityHandler | undefined {
    return this.handlers.get(handlerType);
  }

  /**
   * Get all registered handlers
   */
  public getHandlers(): Map<string, IEntityHandler> {
    return this.handlers;
  }
}

