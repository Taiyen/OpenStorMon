/**
 * TS4300 Status Mapper Helper
 *
 * Centralized status mapping for IBM TS4300 Tape Library with type safety and fallback handling
 * Based on TS4300 API Schema and IBM Documentation
 */

/**
 * Normalized status levels
 */
export type NormalizedStatus = 'ok' | 'warning' | 'error' | 'critical' | 'unknown';

/**
 * Severity levels for UI display
 */
export type SeverityLevel = 'ok' | 'warning' | 'error' | 'critical' | 'info' | 'unknown';

/**
 * Status mapping result
 */
export interface StatusMappingResult {
  readonly originalStatus: string;
  readonly normalizedStatus: NormalizedStatus;
  readonly severity: SeverityLevel;
  readonly description: string;
  readonly requiresAttention: boolean;
}

/**
 * TS4300StatusMapper class for handling all IBM TS4300 status mappings
 */
export class TS4300StatusMapper {

  /**
   * IBM TS4300 Library Status Mappings based on API schema
   * Source: TS4300 API Documentation and Schema
   */
  private static readonly LIBRARY_STATUS_MAPPINGS: Record<string, Omit<StatusMappingResult, 'originalStatus'>> = {
    'ok': {
      normalizedStatus: 'ok',
      severity: 'ok',
      description: 'The library status is normal and operational.',
      requiresAttention: false
    },
    'normal': {
      normalizedStatus: 'ok',
      severity: 'ok',
      description: 'The library status is normal and operational.',
      requiresAttention: false
    },
    'online': {
      normalizedStatus: 'ok',
      severity: 'ok',
      description: 'The library is online and operational.',
      requiresAttention: false
    },
    'offline': {
      normalizedStatus: 'error',
      severity: 'error',
      description: 'The library is offline and not operational.',
      requiresAttention: true
    },
    'error': {
      normalizedStatus: 'error',
      severity: 'error',
      description: 'The library has encountered an error condition.',
      requiresAttention: true
    },
    'warning': {
      normalizedStatus: 'warning',
      severity: 'warning',
      description: 'The library has a warning condition that requires attention.',
      requiresAttention: true
    },
    'initializing': {
      normalizedStatus: 'warning',
      severity: 'info',
      description: 'Library initialization is in progress.',
      requiresAttention: false
    },
    'maintenance': {
      normalizedStatus: 'warning',
      severity: 'warning',
      description: 'The library is in maintenance mode.',
      requiresAttention: true
    },
    'unknown': {
      normalizedStatus: 'unknown',
      severity: 'critical',
      description: 'The library status is unknown.',
      requiresAttention: true
    }
  };

  /**
   * IBM TS4300 Drive Status Mappings based on API schema
   */
  private static readonly DRIVE_STATUS_MAPPINGS: Record<string, Omit<StatusMappingResult, 'originalStatus'>> = {
    'loaded': {
      normalizedStatus: 'ok',
      severity: 'ok',
      description: 'Drive has a cartridge loaded and is operational.',
      requiresAttention: false
    },
    'unloaded': {
      normalizedStatus: 'ok',
      severity: 'ok',
      description: 'Drive is empty and ready for operation.',
      requiresAttention: false
    },
    'online': {
      normalizedStatus: 'ok',
      severity: 'ok',
      description: 'Drive is online and operational.',
      requiresAttention: false
    },
    'offline': {
      normalizedStatus: 'error',
      severity: 'error',
      description: 'Drive is offline and not operational.',
      requiresAttention: true
    },
    'error': {
      normalizedStatus: 'error',
      severity: 'error',
      description: 'Drive has an error condition.',
      requiresAttention: true
    },
    'cleaning': {
      normalizedStatus: 'warning',
      severity: 'info',
      description: 'Drive is performing cleaning operation.',
      requiresAttention: false
    },
    'maintenance': {
      normalizedStatus: 'warning',
      severity: 'warning',
      description: 'Drive is in maintenance mode.',
      requiresAttention: true
    },
    'unknown': {
      normalizedStatus: 'unknown',
      severity: 'critical',
      description: 'Drive status is unknown.',
      requiresAttention: true
    }
  };

  /**
   * IBM TS4300 Accessor Status Mappings
   */
  private static readonly ACCESSOR_STATUS_MAPPINGS: Record<string, Omit<StatusMappingResult, 'originalStatus'>> = {
    'online': {
      normalizedStatus: 'ok',
      severity: 'ok',
      description: 'Robotic accessor is online and operational.',
      requiresAttention: false
    },
    'offline': {
      normalizedStatus: 'error',
      severity: 'error',
      description: 'Robotic accessor is offline.',
      requiresAttention: true
    },
    'active': {
      normalizedStatus: 'ok',
      severity: 'ok',
      description: 'Robotic accessor is actively moving cartridges.',
      requiresAttention: false
    },
    'idle': {
      normalizedStatus: 'ok',
      severity: 'ok',
      description: 'Robotic accessor is idle and ready for operation.',
      requiresAttention: false
    },
    'error': {
      normalizedStatus: 'error',
      severity: 'error',
      description: 'Robotic accessor has an error condition.',
      requiresAttention: true
    },
    'maintenance': {
      normalizedStatus: 'warning',
      severity: 'warning',
      description: 'Robotic accessor is in maintenance mode.',
      requiresAttention: true
    },
    'calibrating': {
      normalizedStatus: 'warning',
      severity: 'info',
      description: 'Robotic accessor is calibrating.',
      requiresAttention: false
    },
    'unknown': {
      normalizedStatus: 'unknown',
      severity: 'critical',
      description: 'Robotic accessor status is unknown.',
      requiresAttention: true
    }
  };

  /**
   * IBM TS4300 Event Severity Mappings
   */
  private static readonly EVENT_SEVERITY_MAPPINGS: Record<string, Omit<StatusMappingResult, 'originalStatus'>> = {
    'information': {
      normalizedStatus: 'ok',
      severity: 'info',
      description: 'Informational event - no action required.',
      requiresAttention: false
    },
    'warning': {
      normalizedStatus: 'warning',
      severity: 'warning',
      description: 'Warning event - attention may be required.',
      requiresAttention: true
    },
    'error': {
      normalizedStatus: 'error',
      severity: 'error',
      description: 'Error event - action required.',
      requiresAttention: true
    },
    'critical': {
      normalizedStatus: 'critical',
      severity: 'critical',
      description: 'Critical event - immediate action required.',
      requiresAttention: true
    },
    'configuration': {
      normalizedStatus: 'ok',
      severity: 'info',
      description: 'Configuration change event.',
      requiresAttention: false
    },
    'unknown': {
      normalizedStatus: 'unknown',
      severity: 'critical',
      description: 'Unknown event severity.',
      requiresAttention: true
    }
  };

  /**
   * IBM TS4300 Cartridge Type Mappings
   */
  private static readonly CARTRIDGE_TYPE_MAPPINGS: Record<string, string> = {
    'Data': 'data',
    'Cleaning': 'cleaning',
    'Diagnostic': 'diagnostic',
    'WORM': 'worm',
    'Unknown': 'unknown'
  };

  /**
   * IBM TS4300 Secure Communications Status Mappings
   */
  private static readonly SECURE_COMM_MAPPINGS: Record<string, Omit<StatusMappingResult, 'originalStatus'>> = {
    'enabled': {
      normalizedStatus: 'ok',
      severity: 'ok',
      description: 'Secure communications are enabled.',
      requiresAttention: false
    },
    'disabled': {
      normalizedStatus: 'warning',
      severity: 'warning',
      description: 'Secure communications are disabled.',
      requiresAttention: true
    },
    'unknown': {
      normalizedStatus: 'unknown',
      severity: 'critical',
      description: 'Secure communications status is unknown.',
      requiresAttention: true
    }
  };

  /**
   * Map library status to standardized result
   */
  public static mapLibraryStatus(status: string): StatusMappingResult {
    const normalizedKey = status?.toLowerCase().replace(/[^a-z]/g, '') || 'unknown';
    const mapping = this.LIBRARY_STATUS_MAPPINGS[normalizedKey];

    if (mapping) {
      return {
        originalStatus: status,
        ...mapping
      };
    }

    // Fallback for unknown statuses
    return {
      originalStatus: status,
      normalizedStatus: 'unknown',
      severity: 'unknown',
      description: `Unknown library status: ${status}`,
      requiresAttention: true
    };
  }

  /**
   * Map drive status to standardized result
   * @deprecated Use mapDriveErrorState() for TS4300 drives - it's more accurate
   */
  public static mapDriveStatus(status: string): StatusMappingResult {
    const normalizedKey = status?.toLowerCase().replace(/[^a-z]/g, '') || 'unknown';
    const mapping = this.DRIVE_STATUS_MAPPINGS[normalizedKey];

    if (mapping) {
      return {
        originalStatus: status,
        ...mapping
      };
    }

    // Fallback for unknown statuses
    return {
      originalStatus: status,
      normalizedStatus: 'unknown',
      severity: 'unknown',
      description: `Unknown drive status: ${status}`,
      requiresAttention: true
    };
  }

  /**
   * Map drive ErrorState boolean to standardized result
   * This is the preferred method for TS4300 drives as ErrorState is more reliable
   */
  public static mapDriveErrorState(errorState: boolean | undefined): StatusMappingResult {
    if (errorState === true) {
      return {
        originalStatus: 'errorState=true',
        normalizedStatus: 'error',
        severity: 'error',
        description: 'Drive has error state - requires attention.',
        requiresAttention: true
      };
    } else if (errorState === false) {
      return {
        originalStatus: 'errorState=false',
        normalizedStatus: 'ok',
        severity: 'ok',
        description: 'Drive is operational and ready for use.',
        requiresAttention: false
      };
    } else {
      return {
        originalStatus: 'errorState=undefined',
        normalizedStatus: 'unknown',
        severity: 'unknown',
        description: 'Drive error state is unknown - check device connectivity.',
        requiresAttention: true
      };
    }
  }

  /**
   * Map accessor status to standardized result
   */
  public static mapAccessorStatus(status: string): StatusMappingResult {
    const normalizedKey = status?.toLowerCase().replace(/[^a-z]/g, '') || 'unknown';
    const mapping = this.ACCESSOR_STATUS_MAPPINGS[normalizedKey];

    if (mapping) {
      return {
        originalStatus: status,
        ...mapping
      };
    }

    // Fallback for unknown statuses
    return {
      originalStatus: status,
      normalizedStatus: 'unknown',
      severity: 'unknown',
      description: `Unknown accessor status: ${status}`,
      requiresAttention: true
    };
  }

  /**
   * Map event severity to standardized result
   */
  public static mapEventSeverity(severity: string): StatusMappingResult {
    const normalizedKey = severity?.toLowerCase().replace(/[^a-z]/g, '') || 'unknown';
    const mapping = this.EVENT_SEVERITY_MAPPINGS[normalizedKey];

    if (mapping) {
      return {
        originalStatus: severity,
        ...mapping
      };
    }

    // Fallback for unknown severities
    return {
      originalStatus: severity,
      normalizedStatus: 'unknown',
      severity: 'unknown',
      description: `Unknown event severity: ${severity}`,
      requiresAttention: true
    };
  }

  /**
   * Map secure communications status to standardized result
   */
  public static mapSecureCommunicationsStatus(status: string): StatusMappingResult {
    const normalizedKey = status?.toLowerCase().replace(/[^a-z]/g, '') || 'unknown';
    const mapping = this.SECURE_COMM_MAPPINGS[normalizedKey];

    if (mapping) {
      return {
        originalStatus: status,
        ...mapping
      };
    }

    // Fallback for unknown statuses
    return {
      originalStatus: status,
      normalizedStatus: 'unknown',
      severity: 'unknown',
      description: `Unknown secure communications status: ${status}`,
      requiresAttention: true
    };
  }

  /**
   * Normalize cartridge type from TS4300 API
   */
  public static normalizeCartridgeType(cartridgeType: string): string {
    if (!cartridgeType || typeof cartridgeType !== 'string') {
      return 'unknown';
    }

    return this.CARTRIDGE_TYPE_MAPPINGS[cartridgeType] || cartridgeType.toLowerCase();
  }

  /**
   * Convert status to numeric value for monitoring
   */
  public static statusToNumber(normalizedStatus: NormalizedStatus): number {
    const statusMap: Record<NormalizedStatus, number> = {
      'ok': 1,
      'warning': 2,
      'error': 3,
      'critical': 4,
      'unknown': 0
    };

    return statusMap[normalizedStatus] || 0;
  }

  /**
   * Determine overall health from multiple component statuses
   */
  public static determineOverallHealth(statuses: NormalizedStatus[]): NormalizedStatus {
    if (statuses.length === 0) return 'unknown';

    // Return worst status found
    if (statuses.includes('critical')) return 'critical';
    if (statuses.includes('error')) return 'error';
    if (statuses.includes('warning')) return 'warning';
    if (statuses.includes('unknown')) return 'unknown';

    return 'ok';
  }

  /**
   * Get all available library statuses for reference
   */
  public static getLibraryStatuses(): Record<string, any> {
    return { ...this.LIBRARY_STATUS_MAPPINGS };
  }

  /**
   * Get all available drive statuses for reference
   */
  public static getDriveStatuses(): Record<string, any> {
    return { ...this.DRIVE_STATUS_MAPPINGS };
  }

  /**
   * Get all available accessor statuses for reference
   */
  public static getAccessorStatuses(): Record<string, any> {
    return { ...this.ACCESSOR_STATUS_MAPPINGS };
  }
}