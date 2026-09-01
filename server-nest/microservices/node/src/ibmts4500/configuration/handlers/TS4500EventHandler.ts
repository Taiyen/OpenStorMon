import { BaseComponentHandler, TapeLibraryData, TapeComponentType, TapeArchitectureItem } from '../../../tape-core';
import { HealthStatusItem } from '../../../tape-core/base/ComponentHandler';

export class TS4500EventHandler extends BaseComponentHandler {
  public readonly componentType: TapeComponentType = 'events';
  private additionalData: any;

  // Event status mappings from TS4500Collector
  private readonly EVENT_STATUS_MAPPINGS = {
    'critical': {
      normalized: 'critical',
      severityLevel: 5,
      description: 'Critical system error requiring immediate attention',
      requiresAttention: true
    },
    'error': {
      normalized: 'error',
      severityLevel: 4,
      description: 'Error condition that may affect system operation',
      requiresAttention: true
    },
    'warning': {
      normalized: 'warning',
      severityLevel: 3,
      description: 'Warning condition that should be monitored',
      requiresAttention: true
    },
    'info': {
      normalized: 'info',
      severityLevel: 2,
      description: 'Informational message',
      requiresAttention: false
    },
    'debug': {
      normalized: 'debug',
      severityLevel: 1,
      description: 'Debug information',
      requiresAttention: false
    }
  };

  // Error code mappings (subset from TS4500Collector)
  private readonly ERROR_CODE_MAPPINGS: Record<string, any> = {
    '0001': {
      description: 'General system error',
      category: 'System',
      severity: 'error',
      action: 'Check system logs and contact support if persistent'
    },
    '0002': {
      description: 'Communication error',
      category: 'Communication',
      severity: 'error',
      action: 'Verify network connectivity and retry operation'
    },
    '0003': {
      description: 'Hardware failure detected',
      category: 'Hardware',
      severity: 'critical',
      action: 'Replace faulty hardware component immediately'
    },
    '0004': {
      description: 'Drive error',
      category: 'Drive',
      severity: 'error',
      action: 'Check drive status and perform cleaning if necessary'
    },
    '0005': {
      description: 'Media error',
      category: 'Media',
      severity: 'error',
      action: 'Check cartridge condition and replace if damaged'
    }
  };

  constructor(additionalData?: any) {
    super();
    this.additionalData = additionalData || {};
  }

  public setAdditionalData(additionalData: any): void {
    this.additionalData = additionalData;
  }

  public validateData(data: TapeLibraryData): boolean {
    // Check if we have events from additionalData or data.events
    const events = this.additionalData.events || data.events || [];
    return super.validateData(data) && Array.isArray(events);
  }

  public processComponent(data: TapeLibraryData, hostcfgId: string, timestamp: number): Record<string, any> {
    const result: Record<string, any> = {};

    // Try to get events from multiple sources for backward compatibility
    const events = this.additionalData.events || data.events || [];

    // Filter only error severity events as requested by user
    const errorEvents = events.filter(event =>
      event.severity && event.severity.toLowerCase() === 'error'
    );

    if (errorEvents.length === 0) {
      //console.log('No error severity events found for configuration');
      return result;
    }

    //console.log(`Processing ${errorEvents.length} error events for enhanced configuration`);

    errorEvents.forEach(event => {
      const eventId = this.createEventId(event);
      const config = this.createEnhancedEventConfiguration(event, timestamp);
      const finalEventId = `${hostcfgId}_${eventId}`;
      result[finalEventId] = config;
    });

    //console.log(`Added ${errorEvents.length} error events to configuration`);
    return result;
  }

  private createEventId(event: any): string {
    return `event_${event.ID || event.id || Math.random().toString(36).substr(2, 9)}`;
  }

  private createEnhancedEventConfiguration(event: any, timestamp: number): any {
    const statusInfo = this.getEventStatusInfo(event.severity);
    const locationInfo = this.parseEventLocation(event.location);
    const errorCodeInfo = this.getErrorCodeDescription(event.errorCode);

    return {
      timestamp,
      type: 'event',

      // Basic identification from API response
      eventId: event.ID || event.id || null,
      errorCode: event.errorCode || 'Unknown',
      errorCodeDescription: errorCodeInfo.description,
      errorCodeCategory: errorCodeInfo.category,
      errorCodeSeverity: errorCodeInfo.severity,
      isKnownErrorCode: errorCodeInfo.isKnownCode,
      description: event.description || 'No description available',
      time: event.time || timestamp,
      user: event.user || 'System',

      // Location information
      location: event.location || null,
      locationInfo,
      displayName: this.formatLocationDisplayName(event.location),

      // Status information with mapping
      severity: statusInfo.originalSeverity,
      normalizedSeverity: statusInfo.normalizedSeverity,
      severityLevel: statusInfo.severityLevel,
      severityDescription: statusInfo.description,
      requiresAttention: statusInfo.requiresAttention,

      // State information
      state: event.state || null,
      stateDescription: this.getEventStateDescription(event.state),

      // Analysis and categorization
      category: this.categorizeEvent(event),
      priority: this.calculateEventPriority(event),
      impact: this.assessEventImpact(event),

      // Additional contextual information
      relatedComponent: this.identifyRelatedComponent(event),
      recommendedAction: this.getRecommendedAction(event),

      // Metadata
      processed: true,
      processingTimestamp: timestamp,
      source: 'IBM TS4500 Event Log'
    };
  }

  /**
   * Get event status information
   */
  private getEventStatusInfo(severity: string): any {
    const statusInfo = this.EVENT_STATUS_MAPPINGS[severity?.toLowerCase()] || {
      normalized: 'unknown',
      severityLevel: 0,
      description: `Unknown severity: ${severity}`,
      requiresAttention: false
    };

    return {
      originalSeverity: severity,
      normalizedSeverity: statusInfo.normalized,
      severityLevel: statusInfo.severityLevel,
      description: statusInfo.description,
      requiresAttention: statusInfo.requiresAttention
    };
  }

  /**
   * Get error code description
   */
  private getErrorCodeDescription(errorCode: string): any {
    const codeInfo = this.ERROR_CODE_MAPPINGS[errorCode] || {
      description: `Unknown error code: ${errorCode}`,
      category: 'Unknown',
      severity: 'unknown',
      action: 'Consult system documentation for error code details'
    };

    return {
      description: codeInfo.description,
      category: codeInfo.category,
      severity: codeInfo.severity,
      action: codeInfo.action,
      isKnownCode: !!this.ERROR_CODE_MAPPINGS[errorCode]
    };
  }

  /**
   * Parse event location information
   */
  private parseEventLocation(location: string): any {
    if (!location) {
      return {
        frame: null,
        position: null,
        component: null,
        isValidLocation: false
      };
    }

    // Parse location format like "Frame 1, Position 2" or "Drive 1.2.3"
    const frameMatch = location.match(/frame\s*(\d+)/i);
    const positionMatch = location.match(/position\s*(\d+)/i);
    const driveMatch = location.match(/drive\s*(\d+\.\d+\.\d+)/i);

    return {
      frame: frameMatch ? frameMatch[1] : null,
      position: positionMatch ? positionMatch[1] : null,
      component: driveMatch ? driveMatch[1] : null,
      isValidLocation: !!(frameMatch || positionMatch || driveMatch),
      originalLocation: location
    };
  }

  /**
   * Format location display name
   */
  private formatLocationDisplayName(location: string): string {
    if (!location) return 'Unknown Location';

    // Clean up location string for display
    return location
      .replace(/frame\s*(\d+)/gi, 'Frame $1')
      .replace(/position\s*(\d+)/gi, 'Position $1')
      .replace(/drive\s*(\d+\.\d+\.\d+)/gi, 'Drive $1')
      .trim();
  }

  /**
   * Get event state description
   */
  private getEventStateDescription(state: string): string {
    const stateDescriptions = {
      'active': 'Event is currently active and requires attention',
      'acknowledged': 'Event has been acknowledged by an operator',
      'resolved': 'Event has been resolved and is no longer active',
      'pending': 'Event is pending further investigation',
      'cleared': 'Event has been automatically cleared by the system'
    };

    return stateDescriptions[state?.toLowerCase()] || `Unknown state: ${state}`;
  }

  /**
   * Categorize event based on content
   */
  private categorizeEvent(event: any): string {
    const description = (event.description || '').toLowerCase();
    const location = (event.location || '').toLowerCase();
    const errorCode = event.errorCode || '';

    if (description.includes('drive') || location.includes('drive')) {
      return 'Drive';
    } else if (description.includes('cartridge') || description.includes('media')) {
      return 'Media';
    } else if (description.includes('accessor') || description.includes('robot')) {
      return 'Robotics';
    } else if (description.includes('frame') || location.includes('frame')) {
      return 'Frame';
    } else if (description.includes('network') || description.includes('communication')) {
      return 'Communication';
    } else if (description.includes('power') || description.includes('cooling')) {
      return 'Environmental';
    } else if (this.ERROR_CODE_MAPPINGS[errorCode]) {
      return this.ERROR_CODE_MAPPINGS[errorCode].category;
    }

    return 'General';
  }

  /**
   * Calculate event priority
   */
  private calculateEventPriority(event: any): number {
    let priority = 0;

    // Base priority from severity
    const severity = event.severity?.toLowerCase();
    if (severity === 'critical') priority += 100;
    else if (severity === 'error') priority += 80;
    else if (severity === 'warning') priority += 60;
    else if (severity === 'info') priority += 40;

    // Increase priority for critical components
    const location = (event.location || '').toLowerCase();
    if (location.includes('drive')) priority += 20;
    if (location.includes('accessor')) priority += 15;
    if (location.includes('power')) priority += 25;

    // Recent events get higher priority
    const eventTime = new Date(event.time || Date.now());
    const now = new Date();
    const hoursDiff = (now.getTime() - eventTime.getTime()) / (1000 * 60 * 60);
    if (hoursDiff < 1) priority += 10;
    else if (hoursDiff < 24) priority += 5;

    return Math.min(priority, 150); // Cap at 150
  }

  /**
   * Assess event impact
   */
  private assessEventImpact(event: any): string {
    const severity = event.severity?.toLowerCase();
    const category = this.categorizeEvent(event);

    if (severity === 'critical') {
      return 'High - System operation may be severely impacted';
    } else if (severity === 'error') {
      if (category === 'Drive') {
        return 'Medium - Data transfer operations may be affected';
      } else if (category === 'Robotics') {
        return 'Medium - Cartridge handling operations may be affected';
      } else if (category === 'Media') {
        return 'Low - Individual cartridge may be affected';
      } else {
        return 'Medium - System component may be affected';
      }
    }

    return 'Low - Minimal operational impact expected';
  }

  /**
   * Identify related component
   */
  private identifyRelatedComponent(event: any): string | null {
    const location = event.location || '';
    const description = (event.description || '').toLowerCase();

    // Extract drive information
    const driveMatch = location.match(/drive\s*(\d+\.\d+\.\d+)/i);
    if (driveMatch) return `Drive ${driveMatch[1]}`;

    // Extract frame information
    const frameMatch = location.match(/frame\s*(\d+)/i);
    if (frameMatch) return `Frame ${frameMatch[1]}`;

    // Extract accessor information
    if (description.includes('accessor') || description.includes('robot')) {
      const accessorMatch = location.match(/accessor\s*(\d+)/i);
      if (accessorMatch) return `Accessor ${accessorMatch[1]}`;
      return 'Robotics System';
    }

    return null;
  }

  /**
   * Get recommended action
   */
  private getRecommendedAction(event: any): string {
    const errorCode = event.errorCode || '';
    const category = this.categorizeEvent(event);
    const severity = event.severity?.toLowerCase();

    // Use error code specific action if available
    if (this.ERROR_CODE_MAPPINGS[errorCode]) {
      return this.ERROR_CODE_MAPPINGS[errorCode].action;
    }

    // Category-based recommendations
    if (category === 'Drive') {
      return 'Check drive status, perform cleaning if necessary, and verify cartridge compatibility';
    } else if (category === 'Media') {
      return 'Inspect cartridge condition, verify barcode readability, and replace if damaged';
    } else if (category === 'Robotics') {
      return 'Check accessor movement, verify no obstructions, and run diagnostic tests';
    } else if (category === 'Communication') {
      return 'Verify network connectivity, check cable connections, and restart communication services';
    } else if (category === 'Environmental') {
      return 'Check power supply status, verify cooling systems, and monitor environmental conditions';
    }

    // Severity-based fallback
    if (severity === 'critical') {
      return 'Immediate attention required - Contact technical support';
    } else if (severity === 'error') {
      return 'Investigate error condition and take corrective action';
    }

    return 'Monitor situation and consult system documentation';
  }

  public getArchitectureItems(data: TapeLibraryData, hostcfgId: string, hwType: string): TapeArchitectureItem[] {
    const items: TapeArchitectureItem[] = [];

    // Use events from additionalData if available, otherwise from data.events
    const events = this.additionalData.events || data.events || [];
    // Filter only error/critical severity events (case-insensitive)
    const errorEvents = events.filter(event => {
      const sev = (event.severity || '').toLowerCase();
      return sev === 'error' || sev === 'critical';
    });

    if (errorEvents.length === 0) {
      //console.log('TS4500EventHandler: No error events found for architecture');
      return items;
    }

    //console.log(`TS4500EventHandler: Processing ${errorEvents.length} error events for architecture`);

    errorEvents.forEach(event => {
      const eventId = this.createEventId(event);
      const locationInfo = this.parseEventLocation(event.location);
      const displayName = this.formatLocationDisplayName(event.location);

      items.push({
        hostcfg_id: hostcfgId,
        hw_type: hwType,
        item_id: `${hostcfgId}_${eventId}`,
        label: `${event.message || 'Unknown Event'} - ${displayName}`,
        parents: [hostcfgId, `library_${hostcfgId}_id`, `events_${hostcfgId}_id`],
        subsystem: 'event'
      });
    });

    //console.log(`TS4500EventHandler: Created ${items.length} event architecture items`);
    return items;
  }

  /**
   * Generate health status - events weren't part of original health status
   */
  public generateHealthStatus(data: TapeLibraryData, hostcfgId: string): HealthStatusItem[] {
    return []; // Events don't have health status in original collector
  }
}