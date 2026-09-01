/**
 * QuantumScalar Event Data Loader
 * Loads and processes RAS Event configuration data for Quantum Scalar UI pages
 * Based on processed Events from QuantumScalarCollector.processEvents()
 * Handles RAS (Reliability, Availability, Serviceability) events according to Figure 183/184/185
 * Only processes critical (severity=1,2) and open (state=2) events
 */

import { TapeLibraryRepository } from '../../tapelibrary/repositories/TapeLibraryRepository';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { TapeLibraryConfigurationHelper as Helper } from '../../tapelibrary/helpers/TapeLibraryConfigurationHelper';

/**
 * Data loader for Quantum Scalar RAS Event configuration pages
 * Processes flat Event objects from collector into UI-friendly format
 */
export class QuantumScalarEventDataLoader {
  private repository: TapeLibraryRepository;
  private hwType = HwTypeKey.QUANTUMSCALAR;

  constructor(repository: TapeLibraryRepository) {
    this.repository = repository;
  }

  /**
   * Parse flat Event properties into normalized object
   * Based on processed Event structure from QuantumScalarCollector.processEvents()
   */
  private parse(itemId: string, props: Record<string, string>): any {
    const get = (k: string) => props[k];
    const toBool = (v?: string) => Helper.parseBoolean(v);
    const toNumber = (v?: string) => Helper.parseNumber(v);

    return {
      item_id: itemId,

      // Basic identification from Figure 184
      ticketId: toNumber(get('ticketId')),
      name: get('name'),
      description: get('description'),
      eventCode: toNumber(get('eventCode')),
      serialNumber: get('serialNumber'),

      // Timestamps
      opened: get('opened'),
      closed: get('closed'),
      lastUpdate: get('lastUpdate'),

      // RAS Group Status (Figure 179) - flattened
      groupStatus_group: toNumber(get('groupStatus_group')),
      groupStatus_groupText: get('groupStatus_groupText'),
      groupStatus_status: toNumber(get('groupStatus_status')),
      groupStatus_statusText: get('groupStatus_statusText'),

      // RAS Ticket State (Figure 185) - flattened
      state: toNumber(get('state')),
      stateText: get('stateText'),

      // Additional properties from Figure 184
      duplicates: toNumber(get('duplicates')),
      powerOnHours: toNumber(get('powerOnHours')), // i3/i6/i6H only
      moveCount: toNumber(get('moveCount')), // i3/i6/i6H only
      temperature: toNumber(get('temperature')), // i3/i6/i6H only, degrees Celsius
      humidity: toNumber(get('humidity')), // i3/i6/i6H only, percentage
      repairLink: get('repairLink'),
      keyReportId: toNumber(get('keyReportId')),
      serviceUser: toBool(get('serviceUser')),
      severity: toNumber(get('severity')), // 1(critical), 2(degraded), 3(warning), 4(attention), 5(informational)
      severityText: get('severityText'),
      fruLocation: get('fruLocation'), // i6000 only

      // RAS Ticket Details (array of strings)
      rasTicketDetails: get('rasTicketDetails'),

      // Computed fields for UI and compatibility
      isCritical: toBool(get('isCritical')), // severity = 1 (critical)
      isDegraded: toBool(get('isDegraded')), // severity = 2 (degraded)
      isOpen: toBool(get('isOpen')), // state = 2 (Open)
      isClosed: toBool(get('isClosed')), // state = 4 (Closed)
      isVerified: toBool(get('isVerified')), // state = 5 (Verified)
      needsAttention: toBool(get('needsAttention')), // All critical/open tickets need attention

      // Group type classification
      isConnectivityIssue: toBool(get('isConnectivityIssue')), // Connectivity
      isControlIssue: toBool(get('isControlIssue')), // Control
      isMediaIssue: toBool(get('isMediaIssue')), // Media
      isDriveIssue: toBool(get('isDriveIssue')), // Drives
      isPowerIssue: toBool(get('isPowerIssue')), // Power
      isRoboticsIssue: toBool(get('isRoboticsIssue')), // Robotics
      isLibraryIssue: toBool(get('isLibraryIssue')), // Library

      // Legacy compatibility fields
      id: get('id'),
      eventId: toNumber(get('eventId')),
      ticketNumber: toNumber(get('ticketNumber')),
      title: get('title'),

      // Summary and health
      summary: get('summary'),
      healthImpact: get('healthImpact'),

      // Timestamp
      timestamp: Helper.dateToTimestamp(get('timestamp'))
    };
  }

  /**
   * Load configuration data for Events from properties
   * Events are stored in properties with group name like "events_ras_0cd317ad-4284-449e-8db5-e128d5ce108c_id"
   */
  async loadConfigurationData(itemId: string): Promise<any> {
    try {
      // Load events from properties using the events group name
      const propertyName = `events_ras_${itemId}_id`;
      let properties = await this.repository.getPropertiesForItem(propertyName);

      if (typeof properties === 'string') {
        try {
          properties = JSON.parse(properties);
        } catch (error) {
          console.error(`[QuantumScalarEventDataLoader] Error parsing properties:`, error);
          return this.getEmptyResult();
        }
      }

      if (!properties || typeof properties !== 'object') {

        return this.getEmptyResult();
      }

      // Parse all Event items from properties
      const events = Object.entries(properties)
        .map(([key, eventData]: [string, any]) => {
          // Parse event data if it's a string
          let event;
          if (typeof eventData === 'string') {
            try {
              event = JSON.parse(eventData);
            } catch (error) {
              console.error(`[QuantumScalarEventDataLoader] Error parsing event data for key ${key}:`, error);
              return null;
            }
          } else {
            event = eventData;
          }

          const eventId = key.replace(`${itemId}_event_`, '');
          return this.parse(eventId, event);
        })
        .filter(event => event !== null);

      // Generate summary statistics
      const summary = this.generateSummary(events);



      return {
        events,
        summary
      };
    } catch (error) {
      console.error('[QuantumScalarEventDataLoader] Error loading configuration data:', error);
      return this.getEmptyResult();
    }
  }

  /**
   * Get empty result when no data is available
   */
  private getEmptyResult(): any {
    return {
      events: [],
      summary: {
        total: 0,
        critical: 0,
        degraded: 0,
        open: 0,
        closed: 0,
        verified: 0,
        needsAttention: 0,
        connectivityIssues: 0,
        controlIssues: 0,
        mediaIssues: 0,
        driveIssues: 0,
        powerIssues: 0,
        roboticsIssues: 0,
        libraryIssues: 0
      }
    };
  }

  /**
   * Generate summary statistics for Events
   */
  private generateSummary(events: any[]): any {
    const summary = {
      total: events.length,
      critical: 0,
      degraded: 0,
      open: 0,
      closed: 0,
      verified: 0,
      needsAttention: 0,
      connectivityIssues: 0,
      controlIssues: 0,
      mediaIssues: 0,
      driveIssues: 0,
      powerIssues: 0,
      roboticsIssues: 0,
      libraryIssues: 0
    };

    events.forEach(event => {
      // Severity counts
      if (event.isCritical) summary.critical++;
      if (event.isDegraded) summary.degraded++;

      // State counts
      if (event.isOpen) summary.open++;
      if (event.isClosed) summary.closed++;
      if (event.isVerified) summary.verified++;
      if (event.needsAttention) summary.needsAttention++;

      // Group type counts
      if (event.isConnectivityIssue) summary.connectivityIssues++;
      if (event.isControlIssue) summary.controlIssues++;
      if (event.isMediaIssue) summary.mediaIssues++;
      if (event.isDriveIssue) summary.driveIssues++;
      if (event.isPowerIssue) summary.powerIssues++;
      if (event.isRoboticsIssue) summary.roboticsIssues++;
      if (event.isLibraryIssue) summary.libraryIssues++;
    });

    return summary;
  }
}
