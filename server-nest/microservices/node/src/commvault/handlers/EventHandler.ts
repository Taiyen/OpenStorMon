/**
 * Event Handler
 * Handles Events from GET /Events endpoint
 */

import { BaseEntityHandler } from '../base/BaseEntityHandler';
import { Entity, ArchitectureMetadata } from '../base/ArchitectureInterfaces';
import { PathBuilder } from '../builders/PathBuilder';

/**
 * Event Entity
 */
export interface EventEntity extends Entity {
  id: number;                    // Event instance ID
  severity: number;              // 0=Info, 3=Minor, 6=Major, 9=Critical
  eventCode: string;             // System-generated event ID
  eventCodeString?: string;      // Event code string
  description: string;           // Event description
  timeSource: number;            // UNIX timestamp
  subsystem?: string;            // Subsystem (e.g., JobManager)
  acknowledge?: number;          // Acknowledgement status (0=No, 1=Yes)
  jobId?: number;                // Related job ID
  clientId?: number;             // Related client ID
  clientName?: string;           // Related client name
}

/**
 * Event Handler
 */
export class EventHandler extends BaseEntityHandler<EventEntity> {
  readonly entityType = 'event';

  /**
   * Extract events from GET /Events response
   * Only critical events (severity >= 9) are included
   */
  extractEntities(apiData: any): EventEntity[] {
    const events: EventEntity[] = [];

    const eventsData = apiData?.events?.commservEvents || apiData?.commservEvents || [];

    let totalEvents = 0;
    let filteredEvents = 0;

    for (const event of eventsData) {
      if (!event.id) continue;

      totalEvents++;

      // Filter: only critical events (severity >= 9)
      const severity = event.severity || 0;
      if (severity < 9) {
        filteredEvents++;
        continue;
      }

      const entity: EventEntity = {
        id: event.id,
        severity: severity,
        eventCode: event.eventCode || '',
        eventCodeString: event.eventCodeString,
        description: event.description || '',
        timeSource: event.timeSource || 0,
        subsystem: event.subsystem,
        acknowledge: event.acknowledge,
        jobId: event.jobId,
        clientId: event.clientEntity?.clientId,
        clientName: event.clientEntity?.clientName
      };

      events.push(entity);
    }

    // if (totalEvents > 0) {
    //   console.log(`[EventHandler] Filtered ${filteredEvents} non-critical events out of ${totalEvents} total events. Returning ${events.length} critical events.`);
    // }

    return events;
  }

  /**
   * Build parents - events appear directly under root
   * (HealthStatus structure is handled in UI, not in architecture)
   */
  buildParents(event: EventEntity, pathBuilder: PathBuilder): string[] {
    // Events are directly under root - UI handles HealthStatus grouping
    return pathBuilder.buildPath([]); // Returns just [hostcfgId]
  }

  /**
   * Build label for event
   */
  buildLabel(event: EventEntity): string {
    const severityLabels: Record<number, string> = {
      0: 'Info',
      3: 'Minor',
      6: 'Major',
      9: 'Critical'
    };

    const severity = severityLabels[event.severity] || 'Unknown';
    const desc = event.description.length > 60
      ? event.description.substring(0, 60) + '...'
      : event.description;

    return `[${severity}] ${desc}`;
  }

  /**
   * Build metadata
   * Simplified according to commvault-reference.md
   */
  buildMetadata(event: EventEntity): ArchitectureMetadata {
    return {
      role: 'primary',
      object_type: 'event',
      status: this.getSeverityStatus(event.severity),
      tabs: ['details'],
      relationships: {
        jobId: event.jobId?.toString(),
        clientId: event.clientId?.toString()
      }
    };
  }

  /**
   * Generate configuration for events
   * Only critical events (severity >= 9) are included
   */
  generateConfiguration(
    apiData: any,
    hostcfgId: string,
    timestamp: number
  ): Record<string, any> {
    const result: Record<string, any> = {};

    const eventsData = apiData?.events?.commservEvents || apiData?.commservEvents || [];

    let totalEvents = 0;
    let filteredEvents = 0;

    for (const event of eventsData) {
      if (!event.id) continue;

      totalEvents++;

      // Filter: only critical events (severity >= 9)
      const severity = event.severity || 0;
      if (severity < 9) {
        filteredEvents++;
        continue;
      }

      const entity: EventEntity = {
        id: event.id,
        severity: severity,
        eventCode: event.eventCode || '',
        eventCodeString: event.eventCodeString,
        description: event.description || '',
        timeSource: event.timeSource || 0,
        subsystem: event.subsystem,
        acknowledge: event.acknowledge,
        jobId: event.jobId,
        clientId: event.clientEntity?.clientId,
        clientName: event.clientEntity?.clientName
      };

      const itemId = this.buildItemId(entity, hostcfgId);

      result[itemId] = {
        event_id: entity.id,
        severity: entity.severity,
        description: entity.description,
        time_source: entity.timeSource,
        subsystem: entity.subsystem || null,
        event_code: entity.eventCode,
        acknowledge: entity.acknowledge !== undefined ? entity.acknowledge : null,
        client_id: entity.clientId || null,
        client_name: entity.clientName || null,
        job_id: entity.jobId || null,
        timestamp: timestamp
      };
    }

    // if (totalEvents > 0) {
    //   console.log(`[EventHandler] Configuration: Filtered ${filteredEvents} non-critical events out of ${totalEvents} total events. Generated ${Object.keys(result).length} critical event configurations.`);
    // }

    return result;
  }

  /**
   * Check if data contains events
   */
  canHandle(apiData: any): boolean {
    const events = apiData?.events?.commservEvents || apiData?.commservEvents;
    return !!(events && Array.isArray(events) && events.length > 0);
  }

  /**
   * Convert severity number to status
   */
  private getSeverityStatus(severity: number): string {
    if (severity >= 9) return 'critical';
    if (severity >= 6) return 'major';
    if (severity >= 3) return 'minor';
    return 'info';
  }
}

