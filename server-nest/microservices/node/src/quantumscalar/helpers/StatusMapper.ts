/**
 * Status Mapper for Quantum Scalar
 * Maps Quantum Scalar status codes to normalized status values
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
 * Status Mapper for Quantum Scalar components
 */
export class StatusMapper {
  /**
   * Library status mappings
   */
  private static readonly LIBRARY_STATUS_MAPPINGS: Record<string, Omit<StatusMappingResult, 'originalStatus'>> = {
    '0': {
      normalizedStatus: 'unknown',
      severity: 'unknown',
      description: 'Library status is unknown',
      requiresAttention: false
    },
    '1': {
      normalizedStatus: 'ok',
      severity: 'info',
      description: 'Library is ready and operational',
      requiresAttention: false
    },
    '2': {
      normalizedStatus: 'error',
      severity: 'critical',
      description: 'Library is not ready',
      requiresAttention: true
    },
    '3': {
      normalizedStatus: 'warning',
      severity: 'warning',
      description: 'Library is becoming ready',
      requiresAttention: true
    }
  };

  /**
   * Drive status mappings
   */
  private static readonly DRIVE_STATUS_MAPPINGS: Record<string, Omit<StatusMappingResult, 'originalStatus'>> = {
    '0': {
      normalizedStatus: 'unknown',
      severity: 'unknown',
      description: 'Drive status is unknown',
      requiresAttention: false
    },
    '1': {
      normalizedStatus: 'ok',
      severity: 'info',
      description: 'Drive is good/operational',
      requiresAttention: false
    },
    '2': {
      normalizedStatus: 'error',
      severity: 'critical',
      description: 'Drive has failed',
      requiresAttention: true
    },
    '3': {
      normalizedStatus: 'warning',
      severity: 'warning',
      description: 'Drive is degraded',
      requiresAttention: true
    },
    '4': {
      normalizedStatus: 'unknown',
      severity: 'unknown',
      description: 'Drive is not installed',
      requiresAttention: false
    },
    '5': {
      normalizedStatus: 'warning',
      severity: 'warning',
      description: 'Drive is initializing',
      requiresAttention: true
    },
    '6': {
      normalizedStatus: 'warning',
      severity: 'warning',
      description: 'Drive is not ready',
      requiresAttention: true
    },
    '7': {
      normalizedStatus: 'warning',
      severity: 'warning',
      description: 'Drive firmware is updating',
      requiresAttention: true
    }
  };

  /**
   * Media access status mappings
   */
  private static readonly MEDIA_ACCESS_STATUS_MAPPINGS: Record<string, Omit<StatusMappingResult, 'originalStatus'>> = {
    '0': {
      normalizedStatus: 'ok',
      severity: 'info',
      description: 'Media is accessible',
      requiresAttention: false
    },
    '1': {
      normalizedStatus: 'warning',
      severity: 'warning',
      description: 'Media is loaded in unavailable drive',
      requiresAttention: true
    },
    '2': {
      normalizedStatus: 'warning',
      severity: 'warning',
      description: 'Media is loaded in unavailable robot',
      requiresAttention: true
    },
    '3': {
      normalizedStatus: 'warning',
      severity: 'warning',
      description: 'Media is ejected/open IE',
      requiresAttention: true
    },
    '4': {
      normalizedStatus: 'error',
      severity: 'critical',
      description: 'Media is sequestered',
      requiresAttention: true
    },
    '5': {
      normalizedStatus: 'error',
      severity: 'critical',
      description: 'Media is logically blocked',
      requiresAttention: true
    },
    '6': {
      normalizedStatus: 'warning',
      severity: 'warning',
      description: 'Media is varied off',
      requiresAttention: true
    },
    '7': {
      normalizedStatus: 'error',
      severity: 'critical',
      description: 'Media is in defective element',
      requiresAttention: true
    }
  };

  /**
   * Robot status mappings
   */
  private static readonly ROBOT_STATUS_MAPPINGS: Record<string, Omit<StatusMappingResult, 'originalStatus'>> = {
    '0': {
      normalizedStatus: 'unknown',
      severity: 'unknown',
      description: 'Robot status is unknown',
      requiresAttention: false
    },
    '1': {
      normalizedStatus: 'ok',
      severity: 'info',
      description: 'Robot is good/operational',
      requiresAttention: false
    },
    '2': {
      normalizedStatus: 'unknown',
      severity: 'unknown',
      description: 'Robot is not installed',
      requiresAttention: false
    },
    '3': {
      normalizedStatus: 'warning',
      severity: 'warning',
      description: 'Robot is initializing',
      requiresAttention: true
    },
    '4': {
      normalizedStatus: 'error',
      severity: 'critical',
      description: 'Robot has failed',
      requiresAttention: true
    },
    '5': {
      normalizedStatus: 'unknown',
      severity: 'unknown',
      description: 'Robot status is N/A',
      requiresAttention: false
    },
    '6': {
      normalizedStatus: 'warning',
      severity: 'warning',
      description: 'Robot has active media present',
      requiresAttention: true
    },
    '7': {
      normalizedStatus: 'error',
      severity: 'critical',
      description: 'Robot has failed media present',
      requiresAttention: true
    },
    '8': {
      normalizedStatus: 'error',
      severity: 'critical',
      description: 'Robot is inoperable',
      requiresAttention: true
    }
  };

  /**
   * Tower status mappings
   */
  private static readonly TOWER_STATUS_MAPPINGS: Record<string, Omit<StatusMappingResult, 'originalStatus'>> = {
    '0': {
      normalizedStatus: 'unknown',
      severity: 'unknown',
      description: 'Tower status is unknown',
      requiresAttention: false
    },
    '1': {
      normalizedStatus: 'unknown',
      severity: 'unknown',
      description: 'Tower is not present',
      requiresAttention: false
    },
    '2': {
      normalizedStatus: 'error',
      severity: 'critical',
      description: 'Tower has failed',
      requiresAttention: true
    },
    '3': {
      normalizedStatus: 'warning',
      severity: 'warning',
      description: 'Tower is not ready',
      requiresAttention: true
    },
    '4': {
      normalizedStatus: 'warning',
      severity: 'warning',
      description: 'Tower is initializing',
      requiresAttention: true
    },
    '5': {
      normalizedStatus: 'ok',
      severity: 'info',
      description: 'Tower is ready/operational',
      requiresAttention: false
    }
  };

  /**
   * Map library status
   */
  public static mapLibraryStatus(status: string): StatusMappingResult {
    return StatusMapper.mapStatus(status, StatusMapper.LIBRARY_STATUS_MAPPINGS, 'unknown');
  }

  /**
   * Map drive status
   */
  public static mapDriveStatus(status: string): StatusMappingResult {
    return StatusMapper.mapStatus(status, StatusMapper.DRIVE_STATUS_MAPPINGS, 'unknown');
  }

  /**
   * Map media access status
   */
  public static mapMediaAccessStatus(status: string): StatusMappingResult {
    return StatusMapper.mapStatus(status, StatusMapper.MEDIA_ACCESS_STATUS_MAPPINGS, 'unknown');
  }

  /**
   * Map robot status
   */
  public static mapRobotStatus(status: string): StatusMappingResult {
    return StatusMapper.mapStatus(status, StatusMapper.ROBOT_STATUS_MAPPINGS, 'unknown');
  }

  /**
   * Map tower status
   */
  public static mapTowerStatus(status: string): StatusMappingResult {
    return StatusMapper.mapStatus(status, StatusMapper.TOWER_STATUS_MAPPINGS, 'unknown');
  }

  /**
   * Generic status mapping method
   */
  private static mapStatus(
    status: string,
    statusMappings: Record<string, Omit<StatusMappingResult, 'originalStatus'>>,
    fallbackSeverity: SeverityLevel = 'unknown'
  ): StatusMappingResult {
    const mapping = statusMappings[status];

    if (mapping) {
      return {
        originalStatus: status,
        ...mapping
      };
    }

    // Fallback for unknown status
    return {
      originalStatus: status,
      normalizedStatus: 'unknown',
      severity: fallbackSeverity,
      description: `Unknown status: ${status}`,
      requiresAttention: false
    };
  }

  /**
   * Convert normalized status to number for sorting
   */
  public static statusToNumber(normalizedStatus: NormalizedStatus): number {
    switch (normalizedStatus) {
      case 'ok': return 0;
      case 'warning': return 1;
      case 'error': return 2;
      case 'critical': return 3;
      case 'unknown': return 4;
      default: return 4;
    }
  }

  /**
   * Check if status requires attention
   */
  public static requiresAttention(status: string, type: 'library' | 'drive' | 'media' | 'robot' | 'tower'): boolean {
    let mapping: StatusMappingResult;

    switch (type) {
      case 'library':
        mapping = StatusMapper.mapLibraryStatus(status);
        break;
      case 'drive':
        mapping = StatusMapper.mapDriveStatus(status);
        break;
      case 'media':
        mapping = StatusMapper.mapMediaAccessStatus(status);
        break;
      case 'robot':
        mapping = StatusMapper.mapRobotStatus(status);
        break;
      case 'tower':
        mapping = StatusMapper.mapTowerStatus(status);
        break;
      default:
        return false;
    }

    return mapping.requiresAttention;
  }

  /**
   * Get status severity level
   */
  public static getSeverityLevel(status: string, type: 'library' | 'drive' | 'media' | 'robot' | 'tower'): SeverityLevel {
    let mapping: StatusMappingResult;

    switch (type) {
      case 'library':
        mapping = StatusMapper.mapLibraryStatus(status);
        break;
      case 'drive':
        mapping = StatusMapper.mapDriveStatus(status);
        break;
      case 'media':
        mapping = StatusMapper.mapMediaAccessStatus(status);
        break;
      case 'robot':
        mapping = StatusMapper.mapRobotStatus(status);
        break;
      case 'tower':
        mapping = StatusMapper.mapTowerStatus(status);
        break;
      default:
        return 'unknown';
    }

    return mapping.severity;
  }
}