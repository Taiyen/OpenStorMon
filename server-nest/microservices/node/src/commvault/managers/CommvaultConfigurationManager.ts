/**
 * Commvault Configuration Manager
 */

import { ArchitectureConfig } from '../base/ArchitectureInterfaces';
import { CommvaultData } from './CommvaultArchitectureManager';

// Import new handlers that have generateConfiguration method
import { ClientHandler } from '../handlers/ClientHandler';
// import { MediaAgentHandlerNew } from '../handlers/MediaAgentHandlerNew'; // DEPRECATED - Its endpoint only for standalone version - using V4 instead
import { MediaAgentHandlerV4 } from '../handlers/MediaAgentHandlerV4';
import { StoragePoolHandler } from '../handlers/StoragePoolHandler';
import { LibraryHandler } from '../handlers/LibraryHandler';
import { AgentHandler } from '../handlers/AgentHandler';
import { InstanceHandler } from '../handlers/InstanceHandler';
import { AlertHandler } from '../handlers/AlertHandler';
import { EventHandler } from '../handlers/EventHandler';
import { JobHandler } from '../handlers/JobHandler';
import { DiskStorageHandler } from '../handlers/DiskStorageHandler';
import { CloudStorageHandler } from '../handlers/CloudStorageHandler';
import { HyperScaleStorageHandler } from '../handlers/HyperScaleStorageHandler';
import { TapeStorageHandler } from '../handlers/TapeStorageHandler';
import { LocalStorageHandler } from '../handlers/LocalStorageHandler';
import { CommCellHandler } from '../handlers/CommCellHandler';

/**
 * Interface for handlers that can generate configuration
 */
interface IConfigurationHandler {
  readonly entityType: string;
  canHandle(apiData: any): boolean;
  generateConfiguration(apiData: any, hostcfgId: string, timestamp: number): Record<string, any>;
}

/**
 * Configuration Manager for new handlers
 */
export class CommvaultConfigurationManager {
  private config: ArchitectureConfig;
  private handlers: Map<string, IConfigurationHandler>;

  constructor(config: ArchitectureConfig) {
    this.config = config;
    this.handlers = new Map();
    this.initializeHandlers();
  }

  /**
   * Initialize all configuration handlers
   */
  private initializeHandlers(): void {
    const handlers: IConfigurationHandler[] = [
      //new ClientHandler() as IConfigurationHandler,
      new MediaAgentHandlerV4() as IConfigurationHandler,
      //new StoragePoolHandler() as IConfigurationHandler,
      new LibraryHandler() as IConfigurationHandler,
      //new AgentHandler() as IConfigurationHandler,
      //new InstanceHandler() as IConfigurationHandler,
      new AlertHandler() as IConfigurationHandler,
      new EventHandler() as IConfigurationHandler,
      new JobHandler() as IConfigurationHandler,
      new CommCellHandler() as IConfigurationHandler,
      new DiskStorageHandler() as IConfigurationHandler,
      new CloudStorageHandler() as IConfigurationHandler,
      new HyperScaleStorageHandler() as IConfigurationHandler,
      new TapeStorageHandler() as IConfigurationHandler,
      new LocalStorageHandler() as IConfigurationHandler
    ];

    for (const handler of handlers) {
      this.handlers.set(handler.entityType, handler);
    }

    //  console.log(`[Configuration] Registered ${handlers.length} configuration handlers`);
  }

  /**
   * Generate complete configuration
   */
  public generateConfiguration(data: CommvaultData): Record<string, any> {
    const timestamp = Math.floor(Date.now() / 1000);
    const hostcfgId = this.config.hostcfg_id;
    const configuration: Record<string, any> = {};

    // console.log('[Configuration] Starting configuration generation...');

    // Process each handler
    for (const [handlerType, handler] of this.handlers.entries()) {
      try {
        // Check if handler can process this data
        if (!handler.canHandle(data)) {
          // console.log(`[Configuration] Handler '${handlerType}' - no data to process`);
          continue;
        }

        // console.log(`[Configuration] Processing handler '${handlerType}'...`);

        // Generate configuration
        const handlerConfig = handler.generateConfiguration(data, hostcfgId, timestamp);
        const itemCount = Object.keys(handlerConfig).length;

        // console.log(`[Configuration] Handler '${handlerType}' generated ${itemCount} configuration items`);

        // Merge into main configuration
        Object.assign(configuration, handlerConfig);

      } catch (error) {
        // console.error(`[Configuration] Error in handler '${handlerType}':`, error);
      }
    }

    const totalItems = Object.keys(configuration).length;
    //console.log(`[Configuration] Configuration generation complete: ${totalItems} total items`);

    return configuration;
  }

  /**
   * Get handler by type
   */
  public getHandler(handlerType: string): IConfigurationHandler | undefined {
    return this.handlers.get(handlerType);
  }

  /**
   * Get all registered handlers
   */
  public getHandlers(): Map<string, IConfigurationHandler> {
    return this.handlers;
  }
}

