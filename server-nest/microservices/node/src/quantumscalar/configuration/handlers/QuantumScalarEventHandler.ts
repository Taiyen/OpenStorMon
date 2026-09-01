/**
 * QuantumScalar Event Handler
 * Processes RAS (Reliability, Availability, Serviceability) events and tickets
 * Focus on critical and error events only per user requirements
 * Based on TS4500EventHandler pattern for consistency
 */

import {
  BaseComponentHandler,
  TapeLibraryData,
  TapeComponentType,
  TapeArchitectureItem
} from '../../../tape-core';
import { HealthStatusItem } from '../../../tape-core/base/ComponentHandler';
import { ParentManager } from './QuantumScalarRobotHandler';
import { generateQuantumScalarItemId } from '../../utils/QuantumScalarUtils';

/**
 * Handler for QuantumScalar RAS tickets
 */
export class QuantumScalarEventHandler extends BaseComponentHandler {
  public readonly componentType: TapeComponentType = 'events';
  private additionalData: any = {};
  private parentManager?: ParentManager;

  constructor(additionalData?: any) {
    super();
    this.additionalData = additionalData || {};
  }

  public setAdditionalData(additionalData: any): void {
    this.additionalData = additionalData || {};
  }

  public setParentManager(parentManager: ParentManager): void {
    this.parentManager = parentManager;
  }

  /**
   * Validate RAS event/ticket data from processed events
   */
  public validateData(data: TapeLibraryData): boolean {
    if (!super.validateData(data)) return false;

    const processedEvents = this.additionalData?.processedEvents;
    if (!processedEvents || !Array.isArray(processedEvents)) {
      //console.log('[QuantumScalarEventHandler.validateData] No processed events available');
      return false;
    }

    //console.log(`[QuantumScalarEventHandler.validateData] Found ${processedEvents.length} processed events`);
    return processedEvents.every((event: any) =>
      event.ticketId !== undefined &&
      event.description !== undefined &&
      event.severity !== undefined
    );
  }

  /**
   * Process RAS events from processed events data
   */
  public processComponent(data: TapeLibraryData, hostcfgId: string, timestamp: number): Record<string, any> {
    const result: Record<string, any> = {};

    if (!this.validateData(data)) {
      return result;
    }

    const processedEvents = this.additionalData?.processedEvents || [];
    //console.log('[QuantumScalarEventHandler.processComponent] processedEvents count:', processedEvents.length);

    const eventsGroup = `events_ras_${hostcfgId}_id`;

    if (!result[eventsGroup]) {
      result[eventsGroup] = {};
    }

    processedEvents.forEach((event: any) => {
      const eventId = generateQuantumScalarItemId(hostcfgId, 'event', event.ticketId.toString());
      result[eventsGroup][eventId] = {
        timestamp,
        type: 'ras_event',
        ...event // All properties are already flattened and processed by collector
      };
    });

    return result;
  }

  /**
   * Get architecture items for RAS events with proper parent relationships
   */
  public getArchitectureItems(
    data: TapeLibraryData,
    hostcfgId: string,
    hwType: string
  ): TapeArchitectureItem[] {
    const items: TapeArchitectureItem[] = [];
    const processedEvents = this.additionalData?.processedEvents || [];
    const libraryGroupId = `library_${hostcfgId}_id`;

    if (processedEvents.length === 0) {
      return items;
    }

    processedEvents.forEach((event: any) => {
      const eventId = generateQuantumScalarItemId(hostcfgId, 'event', event.ticketId.toString());

      // Events are grouped under events container
      const eventsGroupId = `events_${hostcfgId}_id`;
      const parents = [hostcfgId, libraryGroupId, eventsGroupId];

      const eventLabel = this.formatEventLabel(event);

      items.push({
        hostcfg_id: hostcfgId,
        hw_type: hwType,
        item_id: eventId,
        label: eventLabel,
        parents: parents,
        subsystem: 'ras_event'
      });
    });

    return items;
  }

  /**
   * Format Event label
   */
  private formatEventLabel(event: any): string {
    const ticketId = event.ticketId || 'Unknown';
    const severity = event.severityText || 'Unknown';
    const group = event.groupStatus_groupText || 'Unknown';
    const description = event.description || 'No description';

    return `${severity} ${group} Event #${ticketId}: ${description}`;
  }

  /**
   * Generate performance metrics for RAS tickets (not supported, return empty)
   */
  public generatePerformance(data: TapeLibraryData, hostcfgId: string, timestamp: string): Record<string, any> {
    // No advanced analytics for RAS tickets
    return {};
  }



  /**
   * Generate RAS Event health status according to Figure 184
   */
  public generateHealthStatus(data: TapeLibraryData, hostcfgId: string): HealthStatusItem[] {
    const processedEvents = this.additionalData?.processedEvents || [];

    return processedEvents.map((event: any) => {
      let status: 'ok' | 'warning' | 'error' | 'unknown' = 'unknown';
      let statusMessage = 'RAS Event status is unknown';

      // Determine health based on severity and state
      if (event.isCritical) {
        status = 'error';
        statusMessage = `Critical RAS Event #${event.ticketId}: ${event.description} (${event.stateText})`;
      } else if (event.isDegraded) {
        status = 'warning';
        statusMessage = `Degraded RAS Event #${event.ticketId}: ${event.description} (${event.stateText})`;
      } else if (event.isOpen) {
        status = 'warning';
        statusMessage = `Open RAS Event #${event.ticketId}: ${event.description}`;
      } else if (event.isClosed) {
        status = 'ok';
        statusMessage = `Closed RAS Event #${event.ticketId}: ${event.description}`;
      }

      // Add group context
      if (event.groupStatus_groupText) {
        statusMessage += ` (${event.groupStatus_groupText})`;
      }

      // Generate item_id using same logic as in architecture
      const eventId = this.hashId(generateQuantumScalarItemId(hostcfgId, 'event', event.ticketId.toString()));

      return {
        name: `RAS Event ${event.ticketId}`,
        item_id: eventId,
        status,
        data: statusMessage
      };
    });
  }
}