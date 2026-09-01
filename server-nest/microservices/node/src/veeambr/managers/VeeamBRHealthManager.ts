/**
 * VeeamBR Health Manager
 * Generates health status for all components
 */

import { VeeamBRCollectedData, ArchitectureConfig, HealthStatusItem } from '../Types';
import { JobHandler } from '../handlers/JobHandler';
import { RepositoryHandler } from '../handlers/RepositoryHandler';
import { ProxyHandler } from '../handlers/ProxyHandler';
import { ServerHandler } from '../handlers/ServerHandler';
import { BackupHandler } from '../handlers/BackupHandler';
import { aggregateDeviceHealth } from '../helpers/StatusMapper';
import { ServiceLogger } from '../../ts-modules/ServiceLogger';

export class VeeamBRHealthManager {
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
    // this.handlers.set('job', new JobHandler());
    this.handlers.set('repository', new RepositoryHandler());
    this.handlers.set('proxy', new ProxyHandler());
    this.handlers.set('managedserver', new ServerHandler());
    //this.handlers.set('backup', new BackupHandler());
  }

  /**
   * Generate health status for all components
   */
  public generateHealthStatus(data: VeeamBRCollectedData): {
    childHealth: Record<string, HealthStatusItem[]>;
    deviceHealth: {
      status: 'ok' | 'warning' | 'error' | 'unknown';
      message: string;
      timestamp: string;
    };
  } {
    const hostcfgId = this.config.hostcfg_id;
    const healthStatuses: Record<string, HealthStatusItem[]> = {};

    this.logger?.debug('[Health] Starting health status generation...', 2);
    this.logger?.debug(`[Health] Input data: jobStates=${data.jobStates?.length || 0}, repoStates=${data.repositoryStates?.length || 0}, proxyStates=${data.proxyStates?.length || 0}`, 2);

    // Collect health status from each handler
    for (const [handlerType, handler] of this.handlers.entries()) {
      try {
        if (!handler.generateHealthStatus) {
          this.logger?.debug(`[Health] Handler '${handlerType}' has no generateHealthStatus method, skipping`, 3);
          continue;
        }

        if (!handler.canHandle(data)) {
          this.logger?.debug(`[Health] Handler '${handlerType}' cannot handle current data, skipping`, 3);
          continue;
        }

        this.logger?.debug(`[Health] Processing handler '${handlerType}'...`, 2);
        const handlerHealth = handler.generateHealthStatus(data, hostcfgId);

        if (handlerHealth && handlerHealth.length > 0) {
          healthStatuses[handlerType] = handlerHealth;

          // Count statuses
          const statusCounts = { ok: 0, warning: 0, error: 0, unknown: 0 };
          for (const item of handlerHealth) {
            statusCounts[item.status as keyof typeof statusCounts]++;
          }
          this.logger?.debug(`[Health] Handler '${handlerType}' generated ${handlerHealth.length} health items (ok=${statusCounts.ok}, warning=${statusCounts.warning}, error=${statusCounts.error})`, 2);
        } else {
          this.logger?.debug(`[Health] Handler '${handlerType}' returned no health items`, 2);
        }

      } catch (error: any) {
        this.logger?.error(`[Health] Error in handler '${handlerType}': ${error.message}`);
      }
    }

    // Calculate device-level health status
    const deviceHealthStatus = aggregateDeviceHealth(healthStatuses);
    this.logger?.debug(`[Health] Device health status: ${deviceHealthStatus.status} - ${deviceHealthStatus.message}`, 2);

    // Log summary
    const totalItems = Object.values(healthStatuses).reduce((sum, items) => sum + items.length, 0);
    this.logger?.debug(`[Health] Total health items: ${totalItems} across ${Object.keys(healthStatuses).length} handlers`, 2);

    return {
      childHealth: healthStatuses,
      deviceHealth: deviceHealthStatus
    };
  }
}
