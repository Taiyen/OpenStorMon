/**
 * Health Manager for Commvault - Refactored Version
 * Orchestrates health status generation using modern handlers (New)
 */

import { HealthStatusItem } from '../base/ArchitectureInterfaces';

// Import new handlers that have generateHealthStatus method
import { CommCellHandler } from '../handlers/CommCellHandler';
import { ClientHandler } from '../handlers/ClientHandler';
// import { MediaAgentHandlerNew } from '../handlers/MediaAgentHandlerNew'; // DEPRECATED - using V4
import { MediaAgentHandlerV4 } from '../handlers/MediaAgentHandlerV4';
import { StoragePoolHandler } from '../handlers/StoragePoolHandler';
import { LibraryHandler } from '../handlers/LibraryHandler';
import { InstanceHandler } from '../handlers/InstanceHandler';
import { JobHandler } from '../handlers/JobHandler';
// New OpenAPI3 storage handlers
import { DiskStorageHandler } from '../handlers/DiskStorageHandler';
import { CloudStorageHandler } from '../handlers/CloudStorageHandler';
import { HyperScaleStorageHandler } from '../handlers/HyperScaleStorageHandler';
import { TapeStorageHandler } from '../handlers/TapeStorageHandler';
import { LocalStorageHandler } from '../handlers/LocalStorageHandler';

export interface CommvaultConfig {
  hostcfg_id: string;
  hostalias: string;
  microservice: string;
}

/**
 * Interface for handlers that can generate health status
 */
interface IHealthHandler {
  readonly entityType: string;
  canHandle(apiData: any): boolean;
  generateHealthStatus(apiData: any, hostcfgId: string): HealthStatusItem[];
}

/**
 * CommvaultHealthManager
 * Generates health status for all components using new handlers
 */
export class CommvaultHealthManager {
  private config: CommvaultConfig;
  private handlers: Map<string, IHealthHandler>;

  constructor(config: CommvaultConfig) {
    this.config = config;
    this.handlers = new Map();
    this.initializeHandlers();
  }

  /**
   * Initialize all health status handlers (New handlers)
   */
  private initializeHandlers(): void {
    const handlers: IHealthHandler[] = [
      //new CommCellHandler() as IHealthHandler,
      //new ClientHandler() as IHealthHandler,
      new MediaAgentHandlerV4() as IHealthHandler, // Using v4 OpenAPI3 handler
      new StoragePoolHandler() as IHealthHandler,
      new LibraryHandler() as IHealthHandler,
      //new AgentHandlerNew() as IHealthHandler,
      //new InstanceHandler() as IHealthHandler,
      new JobHandler() as IHealthHandler,
      // New OpenAPI3 storage handlers
      new DiskStorageHandler() as IHealthHandler,
      new CloudStorageHandler() as IHealthHandler,
      new HyperScaleStorageHandler() as IHealthHandler,
      new TapeStorageHandler() as IHealthHandler,
      new LocalStorageHandler() as IHealthHandler
    ];

    for (const handler of handlers) {
      this.handlers.set(handler.entityType, handler);
    }
  }

  /**
   * Generate health status for all components
   */
  public generateHealthStatus(data: any): any {
    const hostcfgId = this.config.hostcfg_id;
    const healthStatuses: Record<string, HealthStatusItem[]> = {};

    // Collect health status from each handler
    for (const [handlerType, handler] of this.handlers.entries()) {
      try {
        // Check if handler can process this data
        if (!handler.canHandle(data)) {
          continue;
        }

        // Generate health status
        const handlerHealth = handler.generateHealthStatus(data, hostcfgId);
        const itemCount = handlerHealth.length;

        if (itemCount > 0) {
          healthStatuses[handlerType] = handlerHealth;
        }
      } catch (error) {
      }
    }

    // Process Alerts (Critical only) - directly in manager
    // Note: AlertHandlerNew doesn't have generateHealthStatus() method
    if (data.alerts?.alerts) {
      healthStatuses['alert'] = [];
      for (const alert of data.alerts.alerts) {
        if (alert.severity?.toLowerCase() === 'critical') {
          const alertId = `${hostcfgId}_alert_${alert.id}`;
          healthStatuses['alert'].push({
            name: `Alert: ${alert.info || 'Unknown'}`,
            item_id: alertId,
            status: 'error',
            data: `Critical alert detected: ${alert.info || 'No description'}`
          });
        }
      }
      if (healthStatuses['alert'].length > 0) {
      }
    }

    // Process Events (Critical/Major) - directly in manager
    // Note: EventHandlerNew doesn't have generateHealthStatus() method
    if (data.events?.events) {
      healthStatuses['event'] = [];
      for (const event of data.events.events) {
        if (event.severity === 9 || event.severity === 6) { // Critical or Major
          const eventId = `${hostcfgId}_event_${event.id}`;
          const status = event.severity === 9 ? 'error' : 'warning';
          healthStatuses['event'].push({
            name: `Event: ${event.eventCodeString || event.id}`,
            item_id: eventId,
            status: status as 'ok' | 'warning' | 'error' | 'unknown',
            data: event.description || 'Event detected'
          });
        }
      }
      if (healthStatuses['event'].length > 0) {
      }
    }

    // Calculate device-level health status
    const deviceHealthStatus = this.generateDeviceHealthStatus(healthStatuses);

    const totalItems = Object.values(healthStatuses).reduce((sum, items) => sum + items.length, 0);

    return {
      childHealth: healthStatuses,
      deviceHealth: deviceHealthStatus
    };
  }

  /**
   * Generate device-level health status by aggregating child statuses
   *
   * Device status logic:
   * - Component errors -> Device WARNING (not ERROR)
   * - Device ERROR should indicate complete backup system failure
   *
   */
  private generateDeviceHealthStatus(childHealth: Record<string, HealthStatusItem[]>): any {
    let overallStatus: 'ok' | 'warning' | 'error' | 'unknown' = 'ok';
    const statusCounts = {
      ok: 0,
      warning: 0,
      error: 0,
      unknown: 0
    };

    // Collect all child statuses
    for (const items of Object.values(childHealth)) {
      for (const item of items) {
        if (item.status in statusCounts) {
          statusCounts[item.status]++;
        }
      }
    }

    // Determine overall status
    // Component errors result in device warning only (not error)
    // Device error would mean complete backup system failure (TODO: define criteria)
    if (statusCounts.error > 0 || statusCounts.warning > 0) {
      overallStatus = 'warning';
    } else if (statusCounts.unknown > 0) {
      overallStatus = 'unknown';
    }

    // Generate status message
    const messages: string[] = [];
    if (statusCounts.error > 0) {
      messages.push(`${statusCounts.error} component(s) in error state`);
    }
    if (statusCounts.warning > 0) {
      messages.push(`${statusCounts.warning} component(s) with warnings`);
    }
    if (statusCounts.unknown > 0) {
      messages.push(`${statusCounts.unknown} component(s) with unknown status`);
    }

    const statusMessage = messages.length > 0
      ? messages.join(', ')
      : 'All components are healthy';

    return {
      status: overallStatus,
      message: statusMessage,
      timestamp: new Date().toISOString()
    };
  }

  /**
   * Get handler by type
   */
  public getHandler(handlerType: string): IHealthHandler | undefined {
    return this.handlers.get(handlerType);
  }

  /**
   * Get all registered handlers
   */
  public getHandlers(): Map<string, IHealthHandler> {
    return this.handlers;
  }
}

