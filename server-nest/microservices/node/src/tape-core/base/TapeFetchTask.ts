/**
 * Fetch task for tape library data collection
 */

import { Task } from "../../ts-modules/MicroServiceCore/tasks/Task";
import { ServiceLogger } from "../../ts-modules/ServiceLogger";
import { ServiceClient, DataAvailability, FileType } from "../../ts-modules/ServiceClient";
import { TapeTaskInfo, TapeLibraryConfig, createTapeLibraryConfig } from "../interfaces/TapeTypes";
import { CollectorFactory } from "./CollectorFactory";
import { UtilityFunctions } from "../../ts-modules/UtilityFunctions";
import { JOB_STATUS } from "@dto/constants/microserviceJob.constants";

export class TapeFetchTask extends Task {
  private serviceClient: ServiceClient;

  constructor(data: any, client: any) {
    super(data, client);
  }

  public async execute(): Promise<void> {
    const taskInfo: TapeTaskInfo = {
      jwt: this.data.jwt,
      task: this.data.task,
      data: createTapeLibraryConfig(this.data.data as TapeLibraryConfig),
    };

    let status: keyof typeof JOB_STATUS = JOB_STATUS.error;
    let collector: any = null; // Declare collector in outer scope for cleanup

    const logger = new ServiceLogger(
      taskInfo.data.microservice,
      taskInfo.data.hostcfg_id,  // This is already string
      taskInfo.data.hostalias,
      true, // colored output
      taskInfo.data.debug ? taskInfo.data.debug.toString() : undefined // debug level as string
    );

    this.serviceClient = new ServiceClient(this.client.getClientAddress(), taskInfo, logger);
    this.serviceClient.startJob();
    this.log(`Task '${taskInfo.task}' for ${taskInfo.data.hostalias} started.`);

    try {
      // Create appropriate collector
      collector = await CollectorFactory.createCollector(taskInfo, this.serviceClient, logger);

      // Test connection
      const isConnected = await collector.testConnection();
      if (!isConnected) {
        this.serviceClient.isConnected(false, `Failed to connect to ${taskInfo.data.hostalias} at ${taskInfo.data.host}:${taskInfo.data.apiPort}`);
        this.serviceClient.hasData(DataAvailability.Unknown, 'No data available due to connection issues');
        throw new Error('Connection test failed');
      }

      this.serviceClient.isConnected(true, `Connected to ${taskInfo.data.hostalias}`);

      // Authenticate
      await collector.authenticate();
      logger.info('Authentication successful');

      // Collect data
      const data = await collector.collectData();

      if (!data || (!data.library && !data.drives && !data.media)) {
        this.serviceClient.hasData(false, 'No data received from tape library');
        throw new Error('No data collected');
      }

      // Check data quality and set appropriate hasData status
      const hasLibrary = data.library && Object.keys(data.library).length > 0;
      const hasDrives = data.drives && data.drives.length > 0;
      const hasMedia = data.media && data.media.length > 0;

      if (!hasLibrary) {
        // Library data is critical - mark as no data available due to timeout
        this.serviceClient.hasData(DataAvailability.No, 'Library information missing due to timeout - architecture may be incomplete');
        logger.debug('Library data missing - this will affect architecture generation', 1);
      } else if (hasLibrary && (hasDrives || hasMedia)) {
        this.serviceClient.hasData(true, 'Successfully collected tape library data');
      } else {
        this.serviceClient.hasData(DataAvailability.Unknown, 'Minimal data collected - some components missing');
      }

      // Generate outputs
      const architecture = collector.generateArchitecture(data);
      const configuration = collector.generateConfiguration(data);
      const performance = collector.generatePerformance(data);
      const healthStatus = collector.generateHealthStatus(data);

      // Sanitize architecture - remove invalid parent references before sorting
      const sanitizedArchitecture = this.sanitizeArchitectureParents(architecture, logger);

      // Sort architecture to ensure parent-child order for batch processing
      const sortedArchitecture = this.sortArchitectureByHierarchy(sanitizedArchitecture, logger);

      // DEBUG: Show what's being passed to each save method
      logger.debug(`=== SAVE DATA DEBUG ===`, 1);
      logger.debug(`Architecture type: ${Array.isArray(sortedArchitecture) ? 'Array' : 'Object'}`, 1);
      logger.debug(`Architecture length/keys: ${Array.isArray(sortedArchitecture) ? sortedArchitecture.length : Object.keys(sortedArchitecture).length}`, 1);
      if (Array.isArray(sortedArchitecture) && sortedArchitecture.length > 0) {
        logger.debug(`First architecture item: ${JSON.stringify(sortedArchitecture[0], null, 2)}`, 2);
      } else if (!Array.isArray(sortedArchitecture)) {
        logger.debug(`Architecture keys: ${Object.keys(sortedArchitecture).join(', ')}`, 1);
      }

      logger.debug(`Performance type: ${Array.isArray(performance) ? 'Array' : 'Object'}`, 1);
      logger.debug(`Performance keys: ${typeof performance === 'object' ? Object.keys(performance).join(', ') : 'N/A'}`, 1);

      // Save data with retry mechanism for timeout errors
      // Architecture is critical - if it fails, everything fails
      const archSaveResult = await this.executeWithRetry(
        () => this.serviceClient.saveArchitecture(sortedArchitecture),
        'Architecture',
        logger,
        2 // Only 1 retry (total 2 attempts)
      );
      logger.debug(`Architecture saved with status: ${archSaveResult.statusCode}`, 1);

      // Other saves are independent - continue even if some fail (sequential for file safety)
      const saveOperations = [
        { name: 'Performance', fn: () => this.serviceClient.saveJSON2(performance) },
        { name: 'Health Status', fn: () => this.serviceClient.saveStatus(healthStatus.statuses) },
        { name: 'Health Data', fn: () => this.serviceClient.saveConfJSON(healthStatus.data, FileType.HS) },
        { name: 'Configuration', fn: () => this.serviceClient.saveConfJSON(configuration) }
      ];

      let successful = 0;
      let performanceSaved = false;
      for (const op of saveOperations) {
        try {
          await this.saveWithRetry(op.fn, op.name, logger, 2); // Only 1 retry (total 2 attempts)
          successful++;
          if (op.name === 'Performance') {
            performanceSaved = true;
          }
        } catch (error) {
          // Error already logged, continue with next operation
        }
      }

      logger.debug(`Save summary: Architecture (Ok), ${successful}/4 other operations successful`, 1);

      // PHASE 2: Save processed report timestamps ONLY if performance data was saved successfully
      // This ensures we don't lose report data if performance save fails
      // If performance save fails, the next collection cycle will retry the same reports
      if (performanceSaved && collector && typeof collector.saveProcessedReportTimestamps === 'function') {
        try {
          logger.debug('[TapeFetchTask] Performance saved successfully, saving processed report timestamps (Phase 2)', 1);
          await collector.saveProcessedReportTimestamps();
          logger.debug('[TapeFetchTask] Phase 2 completed - report timestamps saved', 1);
        } catch (error) {
          logger.error(`[TapeFetchTask] Phase 2 failed - could not save report timestamps: ${error.message}`);
          logger.error('[TapeFetchTask] Reports will be reprocessed in next collection cycle');
          // Don't fail the entire task, but log the issue
        }
      } else if (!performanceSaved) {
        logger.debug('[TapeFetchTask] Performance save failed - skipping Phase 2 (report timestamps NOT saved)', 1);
        logger.debug('[TapeFetchTask] Reports will be reprocessed in next collection cycle', 1);
      }

      // Queue aggregate refreshes for new reports (prepared during collection)
      // Refreshes are queued ONLY if:
      // 1. Performance data was saved successfully (performanceSaved = true)
      // 2. Phase 2 completed (report timestamps saved)
      // This ensures refresh happens only when:
      // - New report data is in DB (performance save succeeded)
      // - Report timestamps are marked as processed (won't be reprocessed)
      // - Aggregates can safely recalculate using the new data
      if (performanceSaved && collector && collector.config && collector.config['pendingAggregateRefreshes']) {
        const pendingRefreshes = collector.config['pendingAggregateRefreshes'];
        if (Array.isArray(pendingRefreshes) && pendingRefreshes.length > 0) {
          logger.debug(`[TapeFetchTask] Queuing ${pendingRefreshes.length} aggregate refresh(es) for new reports`, 1);
          for (const refresh of pendingRefreshes) {
            try {
              logger.debug(`[TapeFetchTask] Queuing aggregate refresh for ${refresh.hwType}_${refresh.subsystem}, time: ${refresh.reportTime}`, 1);
              const response = await this.serviceClient.queueAggregateRefresh(
                refresh.hwType,
                refresh.subsystem,
                refresh.reportTime
              );
              logger.debug(`[TapeFetchTask] queueAggregateRefresh response: ${JSON.stringify(response)}`, 2);
            } catch (error) {
              logger.error(`[TapeFetchTask] Failed to queue aggregate refresh for ${refresh.hwType}_${refresh.subsystem}: ${error.message}`);
            }
          }
          // Clear pending refreshes after processing
          collector.config['pendingAggregateRefreshes'] = [];
        }
      }

      // Determine final status
      if (archSaveResult.statusCode === 401) {
        status = JOB_STATUS.unauthorized;
      } else if (UtilityFunctions.isSuccessStatusCode(archSaveResult.statusCode)) {
        status = JOB_STATUS.successful;
      } else {
        status = JOB_STATUS.error;
      }
    } catch (error) {
      logger.error(`Error: ${error.message}`);

      // Set hasData based on the type of error
      if (error.message.includes('Connection test failed')) {
        // Connection already handled above with hasData(DataAvailability.Unknown)
      } else if (error.message.includes('No data collected')) {
        // Data validation already handled above with hasData(false)
      } else {
        // All other errors (including timeout during data collection)
        this.serviceClient.hasData(false, `Data collection failed: ${error.message}`);
      }

    } finally {
      // Always cleanup collector session/resources with timeout protection
      if (collector) {
        try {
          // Add timeout protection for cleanup (max 10 seconds)
          const cleanupPromise = collector.cleanup();
          const timeoutPromise = new Promise((_, reject) =>
            setTimeout(() => reject(new Error('Cleanup timeout after 10 seconds')), 10000)
          );

          await Promise.race([cleanupPromise, timeoutPromise]);
          logger.debug('Collector cleanup completed successfully', 1);
        } catch (cleanupError) {
          logger.debug(`Collector cleanup failed: ${cleanupError.message}`, 1);
          // Don't fail the task due to cleanup errors
        }
      } else {
        // Collector was never created - log this for debugging
        logger.debug('No collector to cleanup - collector creation may have failed', 1);
      }

      this.serviceClient.endJob(status);
      this.log(`Task '${taskInfo.task}' for ${taskInfo.data.hostalias} completed with status: ${status}`);
      this.client.shutdown();
    }
  }

  /**
   * Sanitize architecture by removing invalid parent references
   *
   * When API endpoints timeout (frames, drives, etc.), their items are not included in the architecture,
   * but other items (like FC ports, robots) may still reference them as parents.
   * This causes "Circular dependency detected" warnings and invalid database relations.
   *
   * This method ensures all parent references point to items that actually exist in the architecture.
   *
   * @param architecture - Array of architecture items to sanitize
   * @param logger - Logger for debug output
   * @returns Sanitized architecture with valid parent references only
   */
  private sanitizeArchitectureParents(architecture: any[], logger: ServiceLogger): any[] {
    if (!Array.isArray(architecture) || architecture.length === 0) {
      return architecture;
    }

    // Build set of all valid item IDs that exist in this architecture
    const validIds = new Set<string>(architecture.map(item => item.item_id));

    let totalParentsRemoved = 0;
    let itemsAffected = 0;

    // Filter out invalid parent references
    const sanitized = architecture.map(item => {
      if (!item.parents || !Array.isArray(item.parents) || item.parents.length === 0) {
        return item;
      }

      const originalParentCount = item.parents.length;
      const validParents = item.parents.filter(parentId => {
        // Always keep hostcfg_id reference (device) - it's always valid even if not in batch
        if (parentId === item.hostcfg_id) {
          return true;
        }
        // Keep only parents that exist in the architecture
        return validIds.has(parentId);
      });

      const removedCount = originalParentCount - validParents.length;
      if (removedCount > 0) {
        totalParentsRemoved += removedCount;
        itemsAffected++;
        logger.debug(`[sanitize] ${item.item_id} (${item.subsystem}): removed ${removedCount} invalid parent(s)`, 2);
      }

      return {
        ...item,
        parents: validParents
      };
    });

    if (totalParentsRemoved > 0) {
      logger.debug(`[sanitize] Removed ${totalParentsRemoved} invalid parent reference(s) from ${itemsAffected} item(s)`, 1);
    } else {
      logger.debug(`[sanitize] All parent references are valid`, 2);
    }

    return sanitized;
  }

  /**
   * Sort architecture items to ensure parent-child hierarchy order
   * Parents must appear before children to avoid foreign key constraint errors in batch processing
   *
   * The sorting strategy ensures proper dependency resolution:
   * 1. Device (hostcfg_id) - always first
   * 2. Group items (ending with _id) - second priority
   * 3. Frame items - third priority
   * 4. Individual items - in strict dependency order (parents before children)
   */
  private sortArchitectureByHierarchy(architecture: any[], logger: ServiceLogger): any[] {
    if (!Array.isArray(architecture) || architecture.length === 0) {
      return architecture;
    }

    const result: any[] = [];
    const remaining = [...architecture];
    const processed = new Set<string>();
    const itemMap = new Map<string, any>();

    // Create a map for quick lookup
    remaining.forEach(item => {
      itemMap.set(item.item_id, item);
    });

    // First pass: Add device (hostcfg_id) - this should always be first
    const deviceItems = remaining.filter(item =>
      item.subsystem === 'device' && item.item_id === item.hostcfg_id
    );
    deviceItems.forEach(item => {
      result.push(item);
      processed.add(item.item_id);
      remaining.splice(remaining.indexOf(item), 1);
    });

    // Second pass: Add all group items (subsystems that end with _id)
    const groupItems = remaining.filter(item =>
      item.item_id.endsWith('_id') && item.subsystem !== 'device'
    );
    groupItems.forEach(item => {
      result.push(item);
      processed.add(item.item_id);
      remaining.splice(remaining.indexOf(item), 1);
    });

    // Third pass: Add frame items - they are parents for many components
    const frameItems = remaining.filter(item =>
      item.subsystem === 'frame'
    );
    frameItems.forEach(item => {
      result.push(item);
      processed.add(item.item_id);
      remaining.splice(remaining.indexOf(item), 1);
    });

    // Fourth pass: Add remaining items in strict dependency order
    // Only add items whose ALL parents are already processed
    let maxIterations = remaining.length * 2; // Prevent infinite loops
    let iteration = 0;

    while (remaining.length > 0 && iteration < maxIterations) {
      iteration++;
      let addedInThisIteration = 0;

      for (let i = remaining.length - 1; i >= 0; i--) {
        const item = remaining[i];
        const parents = item.parents || [];

        // Check if ALL parents are already processed
        const allParentsProcessed = parents.every(parentId => {
          // Handle external parents (like hostcfg_id) that might not be in the same batch
          if (parentId === item.hostcfg_id) {
            return true; // hostcfg_id is always considered processed
          }
          // Only consider parents that are actually processed (in result array)
          return processed.has(parentId);
        });

        if (allParentsProcessed) {
          result.push(item);
          processed.add(item.item_id);
          remaining.splice(i, 1);
          addedInThisIteration++;
        }
      }

      // If no items were added in this iteration, we have a circular dependency
      if (addedInThisIteration === 0) {
        logger.debug('Circular dependency detected in architecture hierarchy, adding remaining items', 1);
        logger.debug(`Remaining items with unprocessed parents: ${JSON.stringify(remaining.map(item => ({
          item_id: item.item_id,
          subsystem: item.subsystem,
          parents: item.parents,
          unprocessed_parents: (item.parents || []).filter(parentId =>
            parentId !== item.hostcfg_id && !processed.has(parentId)
          )
        })), null, 2)}`, 2);

        remaining.forEach(item => {
          result.push(item);
          processed.add(item.item_id);
        });
        break;
      }
    }

    // Log sorting results for debugging
    logger.debug('=== ARCHITECTURE SORTING DEBUG ===', 1);
    logger.debug(`Total items: ${architecture.length}`, 1);
    logger.debug(`Device items: ${deviceItems.length}`, 1);
    logger.debug(`Group items: ${groupItems.length}`, 1);
    logger.debug(`Frame items: ${frameItems.length}`, 1);
    logger.debug(`Individual items: ${architecture.length - deviceItems.length - groupItems.length - frameItems.length}`, 1);
    logger.debug(`Sorted result: ${result.length}`, 1);
    logger.debug(`First 5 items: ${result.slice(0, 5).map(item => `${item.item_id} (${item.subsystem})`).join(', ')}`, 1);

    return result;
  }

  /**
 * Execute operation with retry mechanism for timeout errors (408, 504)
 * Retries only for tape library services and only for timeout errors
 *
 * @param operation - The operation to execute
 * @param operationName - Name of the operation for logging
 * @param logger - Logger instance
 * @param maxRetries - Maximum number of retries (default: 2 = 1 retry)
 * @param initialDelay - Initial delay in milliseconds (default: 5000)
 * @returns Promise with the operation result
 */
  private async executeWithRetry<T>(
    operation: () => Promise<T>,
    operationName: string,
    logger: ServiceLogger,
    maxRetries: number = 2,
    initialDelay: number = 5000
  ): Promise<T> {
    let lastError: any;

    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        const result = await operation();

        // If we got a result but it has a timeout status code, treat it as an error
        if (result && typeof result === 'object' && 'statusCode' in result) {
          const statusCode = (result as any).statusCode;
          if (this.isTimeoutError(statusCode) && attempt < maxRetries) {
            const delay = initialDelay * Math.pow(2, attempt - 1);
            logger.debug(`${operationName}: Timeout error (${statusCode}), retrying in ${delay}ms (attempt ${attempt}/${maxRetries})`, 1);
            await new Promise(resolve => setTimeout(resolve, delay));
            continue;
          }
        }

        if (attempt > 1) {
          logger.debug(`${operationName}: Operation succeeded on attempt ${attempt}`, 1);
        }

        return result;

      } catch (error) {
        lastError = error;

        // Only retry for timeout errors and if we have retries left
        if (this.isTimeoutError(error.statusCode) && attempt < maxRetries) {
          const delay = initialDelay * Math.pow(2, attempt - 1);
          logger.debug(`${operationName}: Timeout error (${error.statusCode}), retrying in ${delay}ms (attempt ${attempt}/${maxRetries})`, 1);
          await new Promise(resolve => setTimeout(resolve, delay));
          continue;
        }

        // For non-timeout errors or if we've exhausted retries, throw immediately
        if (!this.isTimeoutError(error.statusCode)) {
          logger.error(`${operationName}: Non-timeout error (${error.statusCode}), not retrying: ${error.message}`);
        } else {
          logger.error(`${operationName}: Timeout error (${error.statusCode}), exhausted all ${maxRetries} retries`);
        }

        throw error;
      }
    }

    throw lastError;
  }

  /**
   * Check if the given status code represents a timeout error
   * @param statusCode - HTTP status code to check
   * @returns true if the status code represents a timeout error
   */
  private isTimeoutError(statusCode: number): boolean {
    const timeoutCodes = [
      408, // Request Timeout - client didn't send request in time
      504, // Gateway Timeout - upstream server didn't respond in time
      //524, // Timeout (Cloudflare specific)
    ];
    return timeoutCodes.includes(statusCode);
  }

  /**
   * Helper method for non-critical saves - doesn't throw on failure
   */
  private async saveWithRetry(
    operation: () => Promise<any>,
    operationName: string,
    logger: ServiceLogger,
    maxRetries: number = 2
  ): Promise<any> {
    try {
      const result = await this.executeWithRetry(operation, operationName, logger, maxRetries);
      logger.debug(`${operationName} saved with status: ${result.statusCode}`, 1);
      return result;
    } catch (error) {
      logger.error(`${operationName} save failed: ${error.message}`);
      throw error; // Let caller handle it
    }
  }
}