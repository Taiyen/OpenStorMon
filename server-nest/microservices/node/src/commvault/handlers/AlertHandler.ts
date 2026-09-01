/**
 * Alert Handler
 * Handles Alerts from GET /v4/triggeredalerts endpoint
 */

import { BaseEntityHandler } from '../base/BaseEntityHandler';
import { Entity, ArchitectureMetadata } from '../base/ArchitectureInterfaces';
import { PathBuilder } from '../builders/PathBuilder';

/**
 * Alert Entity
 */
export interface AlertEntity extends Entity {
  id: number;                    // Alert ID
  severity: string;              // "CRITICAL", "MAJOR", "INFORMATION", "AUTO_PICK"
  detectedCriterion?: string;    // Detection criteria
  info: string;                  // Alert message
  notes?: string;                // Descriptive note
  type?: string;                 // Alert type
  detectedTime: number;          // Unix epoch time
  clientId?: number;             // Related client ID
  clientName?: string;           // Related client name
  jobId?: number;                // Related job ID
  readStatus?: boolean;          // Read status
  pinStatus?: boolean;           // Pin status
}

/**
 * Alert Handler
 */
export class AlertHandler extends BaseEntityHandler<AlertEntity> {
  readonly entityType = 'alert';

  /**
   * Extract alerts from GET /v4/triggeredalerts response
   * Only critical alerts (severity === 'CRITICAL') are included
   */
  extractEntities(apiData: any): AlertEntity[] {
    const alerts: AlertEntity[] = [];

    const alertsData = apiData?.alerts?.alertsTriggered || apiData?.alertsTriggered || [];

    let totalAlerts = 0;
    let filteredAlerts = 0;

    for (const alert of alertsData) {
      if (!alert.id) continue;

      totalAlerts++;

      // Filter: only critical alerts (case-insensitive check)
      const severity = alert.severity || 'INFORMATION';
      if (severity.toUpperCase() !== 'CRITICAL') {
        filteredAlerts++;
        continue;
      }

      const entity: AlertEntity = {
        id: alert.id,
        severity: severity,
        detectedCriterion: alert.detectedCriterion,
        info: alert.info || '',
        notes: alert.notes,
        type: alert.type,
        detectedTime: alert.detectedTime || 0,
        clientId: alert.client?.id,
        clientName: alert.client?.name,
        jobId: alert.jobId,
        readStatus: alert.readStatus,
        pinStatus: alert.pinStatus
      };

      alerts.push(entity);
    }

    // if (totalAlerts > 0) {
    //   console.log(`[AlertHandler] Filtered ${filteredAlerts} non-critical alerts out of ${totalAlerts} total alerts. Returning ${alerts.length} critical alerts.`);
    // }

    return alerts;
  }

  /**
   * Build parents - alerts appear directly under root only
   * (HealthStatus structure is handled in UI, not in architecture)
   */
  buildParents(alert: AlertEntity, pathBuilder: PathBuilder): string[] {
    // Alerts are only under root - no client references
    // Relationship to client is stored in configuration (alert.clientId)
    // and used for filtering/display in menu pages
    return pathBuilder.buildPath([]); // Returns just [hostcfgId]
  }

  /**
   * Build label for alert
   */
  buildLabel(alert: AlertEntity): string {
    const severity = alert.severity === 'AUTO_PICK' ? 'Alert' : alert.severity;
    const info = alert.info.length > 50
      ? alert.info.substring(0, 50) + '...'
      : alert.info;

    return `[${severity}] ${info}`;
  }

  /**
   * Build metadata
   * Simplified according to commvault-reference.md
   */
  buildMetadata(alert: AlertEntity): ArchitectureMetadata {
    return {
      role: 'primary',
      object_type: 'alert',
      status: this.getSeverityStatus(alert.severity),
      tabs: ['details'],
      relationships: {
        clientId: alert.clientId?.toString(),
        jobId: alert.jobId?.toString()
      }
    };
  }

  /**
   * Check if data contains alerts
   */
  canHandle(apiData: any): boolean {
    const alerts = apiData?.alerts?.alertsTriggered || apiData?.alertsTriggered;
    return !!(alerts && Array.isArray(alerts) && alerts.length > 0);
  }

  /**
   * Generate configuration from GET /v4/triggeredalerts
   * Note: Each alert gets its own configuration item
   * Only critical alerts (severity === 'CRITICAL') are included
   */
  generateConfiguration(apiData: any, hostcfgId: string, timestamp: number): Record<string, any> {
    const result: Record<string, any> = {};

    const alertsData = apiData?.alerts?.alertsTriggered || apiData?.alertsTriggered || [];

    let totalAlerts = 0;
    let filteredAlerts = 0;

    for (const alert of alertsData) {
      if (!alert.id) continue;

      totalAlerts++;

      // Filter: only critical alerts (case-insensitive check)
      const severity = alert.severity || 'INFORMATION';
      if (severity.toUpperCase() !== 'CRITICAL') {
        filteredAlerts++;
        continue;
      }

      // Build item_id using central method
      const entity: AlertEntity = {
        id: alert.id,
        severity: severity,
        info: alert.info || '',
        detectedTime: alert.detectedTime || 0
      };
      const itemId = this.buildItemId(entity, hostcfgId);

      result[itemId] = {
        // Alert identification
        alert_id: alert.id,
        severity: severity,
        detected_criterion: alert.detectedCriterion,
        alert_type: alert.type,

        // Alert message and details
        info: alert.info,
        notes: alert.notes,

        // Timing
        detected_time: alert.detectedTime || 0,

        // Associated entities
        client_id: alert.client?.id,
        client_name: alert.client?.name,
        job_id: alert.jobId,

        // Status fields
        read_status: alert.readStatus || false,
        pin_status: alert.pinStatus || false,

        // Company info (for multi-tenancy)
        company_id: alert.company?.id,
        company_name: alert.company?.name,

        // CommCell info
        commcell_name: alert.commcell?.name,
        commcell_display_name: alert.commcell?.displayName,

        timestamp: timestamp
      };
    }

    // if (totalAlerts > 0) {
    //   console.log(`[AlertHandler] Configuration: Filtered ${filteredAlerts} non-critical alerts out of ${totalAlerts} total alerts. Generated ${Object.keys(result).length} critical alert configurations.`);
    // }

    return result;
  }

  /**
   * Convert severity string to status
   */
  private getSeverityStatus(severity: string): string {
    const severityLower = severity.toLowerCase();
    if (severityLower.includes('critical')) return 'critical';
    if (severityLower.includes('major')) return 'major';
    if (severityLower.includes('information')) return 'info';
    return 'unknown';
  }
}

