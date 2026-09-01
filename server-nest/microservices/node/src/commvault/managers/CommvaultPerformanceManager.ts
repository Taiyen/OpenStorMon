/**
 * Performance Manager for Commvault
 * Orchestrates performance metrics generation using NEW handlers
 */

import { CommvaultData } from './CommvaultArchitectureManager';
// Import NEW storage handlers
import { DiskStorageHandler } from '../handlers/DiskStorageHandler';
import { CloudStorageHandler } from '../handlers/CloudStorageHandler';
import { HyperScaleStorageHandler } from '../handlers/HyperScaleStorageHandler';
import { LocalStorageHandler } from '../handlers/LocalStorageHandler';
import { StoragePoolHandler } from '../handlers/StoragePoolHandler';
import { MediaAgentHandler } from '../handlers/MediaAgentHandler';
import { LibraryHandler } from '../handlers/LibraryHandler';
import { JobHandler } from '../handlers/JobHandler';
import { CommCellHandler } from '../handlers/CommCellHandler';

export interface CommvaultConfig {
  hostcfg_id: string;
  hostalias: string;
  microservice: string;
}

/**
 * CommvaultPerformanceManager
 * Generates performance metrics for all components using NEW handlers
 */
export class CommvaultPerformanceManager {
  private config: CommvaultConfig;
  private handlers: Map<string, any>;

  constructor(config: CommvaultConfig) {
    this.config = config;
    this.handlers = new Map();
    this.initializeHandlers();
  }

  /**
   * Initialize all component handlers
   */
  private initializeHandlers(): void {
    // Device handler (CommCell level aggregation)
    this.handlers.set('device', new CommCellHandler());

    // Storage handlers (NEW OpenAPI3)
    this.handlers.set('diskstorage', new DiskStorageHandler());
    this.handlers.set('cloudstorage', new CloudStorageHandler());
    this.handlers.set('hyperscalestorage', new HyperScaleStorageHandler());
    this.handlers.set('localstorage', new LocalStorageHandler());
    //this.handlers.set('storagepool', new StoragePoolHandler());
    this.handlers.set('mediaagent', new MediaAgentHandler());
    this.handlers.set('library', new LibraryHandler());

    // Job handler
    this.handlers.set('job', new JobHandler());
  }

  /**
   * Generate complete performance metrics
   * Returns structure: { commvault: { subsystem: { item_id: { timestamp: { metrics } } } } }
   */
  public generatePerformance(data: CommvaultData): Record<string, any> {
    const timestamp = Math.floor(Date.now() / 1000);
    const performance: Record<string, any> = { commvault: {} };

    // Process each handler
    for (const [subsystem, handler] of this.handlers.entries()) {
      try {
        // Check if handler can process data and has generatePerformance method
        if (!handler.generatePerformance) {
          continue;
        }

        if (!handler.canHandle(data)) {
          continue;
        }

        const metrics = handler.generatePerformance(data, this.config.hostcfg_id, timestamp);

        if (metrics && Object.keys(metrics).length > 0) {
          // Special handling for job handler - it returns { jobType: { item_id: {...} } }
          // We need to flatten it so each job type becomes a top-level subsystem
          if (subsystem === 'job') {
            let totalJobs = 0;
            for (const [jobType, jobMetrics] of Object.entries(metrics)) {
              performance.commvault[jobType] = jobMetrics;
              totalJobs += Object.keys(jobMetrics as Record<string, any>).length;
            }
          } else {
            // Normal handling for other subsystems (device, storage, etc.)
            performance.commvault[subsystem] = metrics;
          }
        } else {
        }

      } catch (error) {
        // Continue with other handlers even if one fails
      }
    }

    const subsystemCount = Object.keys(performance.commvault).length;

    return performance;
  }
}
