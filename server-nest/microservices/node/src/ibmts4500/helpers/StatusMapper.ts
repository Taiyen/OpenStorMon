/**
 * Status Mapper Helper
 *
 * Centralized status mapping with type safety and fallback handling
 */

import { TS4500StatusMapper } from './TS4500StatusMapper';
import { TapeStatusMappingResult, NormalizedStatus, SeverityLevel } from '../../tape-core';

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
 * StatusMapper class for handling all IBM TS4500 status mappings
 */
export class StatusMapper {
  private static mapper = new TS4500StatusMapper();

  /**
   * IBM TS4500 Library Status Mappings with descriptions from official documentation
   * Source: https://www.ibm.com/docs/en/ts4500-tape-library/1.11.2?topic=library-get
   */
  private static readonly LIBRARY_STATUS_MAPPINGS: Record<string, Omit<StatusMappingResult, 'originalStatus'>> = {
    'unknown': {
      normalizedStatus: 'unknown',
      severity: 'critical',
      description: 'The state recorded by firmware for this resource is unknown. Reset the LCC node card and contact IBM for support if issue persists.',
      requiresAttention: true
    },
    'dooropenwhilenotallowed': {
      normalizedStatus: 'warning',
      severity: 'warning',
      description: 'TS4500 only with AC unit installed. A library door is open while the cooling light indicated that this is dangerous. This might cause condensation on cartridges or drives. Close all library doors.',
      requiresAttention: true
    },
    'notconfigured': {
      normalizedStatus: 'error',
      severity: 'error',
      description: 'The library is not configured. The initial setup wizard on the IMC should be run.',
      requiresAttention: true
    },
    'dooropen': {
      normalizedStatus: 'warning',
      severity: 'warning',
      description: 'A library front door is open. No cartridge movement is allowed, and all accessors are powered down.',
      requiresAttention: true
    },
    'initializing': {
      normalizedStatus: 'warning',
      severity: 'info',
      description: 'Initialization is in progress. This does not affect drive read or write activity, but no cartridge movement will be processed.',
      requiresAttention: false
    },
    'inservicemode': {
      normalizedStatus: 'warning',
      severity: 'warning',
      description: 'The library is offline for service. This does not affect drive read/write activity, but no cartridge movement will be processed.',
      requiresAttention: true
    },
    'accessorsunavailable': {
      normalizedStatus: 'error',
      severity: 'error',
      description: 'All accessors within the library are unavailable to move cartridges. This includes accessor states inServiceMode, noMovementAllowed, failedToInitialize, and bothGrippersFailed.',
      requiresAttention: true
    },
    'calibrationrequired': {
      normalizedStatus: 'warning',
      severity: 'warning',
      description: 'One or more frames is in the calibrationRequired state.',
      requiresAttention: true
    },
    'accessordegraded': {
      normalizedStatus: 'warning',
      severity: 'warning',
      description: 'TS4500 dual accessor only. One or more accessors are degraded and cartridge movement within the library will be slower as a result.',
      requiresAttention: true
    },
    'nodecarddegraded': {
      normalizedStatus: 'warning',
      severity: 'warning',
      description: 'One or more node cards are having issues communicating with other node cards or managing the library.',
      requiresAttention: true
    },
    'drivedegraded': {
      normalizedStatus: 'warning',
      severity: 'warning',
      description: 'One or more drives are detecting errors, causing issues with communication or cartridge read/write operations.',
      requiresAttention: true
    },
    'cartridgedegraded': {
      normalizedStatus: 'warning',
      severity: 'warning',
      description: 'One or more cartridges have been shown to have issues which might affect its ability to store data.',
      requiresAttention: true
    },
    'updating': {
      normalizedStatus: 'warning',
      severity: 'info',
      description: 'Firmware update is in progress.',
      requiresAttention: false
    },
    'pausing': {
      normalizedStatus: 'warning',
      severity: 'info',
      description: 'TS4500 only. The Pause button was pressed so the library can be gracefully shut down before opening doors or powering off the library.',
      requiresAttention: false
    },
    'paused': {
      normalizedStatus: 'warning',
      severity: 'info',
      description: 'TS4500 only. The library is paused for 60 seconds or until a door is opened, or the library is powered down.',
      requiresAttention: false
    },
    'scanninginventory': {
      normalizedStatus: 'ok',
      severity: 'info',
      description: 'A user-initiated inventory is in progress. Cartridge movement can be processed normally.',
      requiresAttention: false
    },
    'online': {
      normalizedStatus: 'ok',
      severity: 'ok',
      description: 'The library status is normal.',
      requiresAttention: false
    }
  };

  /**
   * IBM TS4500 Frame Status Mappings with descriptions from official documentation
   * Source: https://www.ibm.com/docs/en/ts4500-tape-library/1.11.2?topic=frames-get
   */
  private static readonly FRAME_STATUS_MAPPINGS: Record<string, Omit<StatusMappingResult, 'originalStatus'>> = {
    'unknown': {
      normalizedStatus: 'unknown',
      severity: 'critical',
      description: 'The state recorded by firmware for this resource is unknown.',
      requiresAttention: true
    },
    'normal': {
      normalizedStatus: 'ok',
      severity: 'ok',
      description: 'The frame status is normal and operational.',
      requiresAttention: false
    },
    'frontdooropenwhilenotallowed': {
      normalizedStatus: 'warning',
      severity: 'warning',
      description: 'TS4500 only with AC unit installed. Front door is open while cooling light indicates this is dangerous.',
      requiresAttention: true
    },
    'frontdooropen': {
      normalizedStatus: 'warning',
      severity: 'warning',
      description: 'The front door of the frame is open. No cartridge movement is allowed through this frame.',
      requiresAttention: true
    },
    'reardooropen': {
      normalizedStatus: 'warning',
      severity: 'warning',
      description: 'The rear door of the frame is open. No cartridge movement is allowed through this frame.',
      requiresAttention: true
    },
    'sidedooropen': {
      normalizedStatus: 'warning',
      severity: 'warning',
      description: 'The side door of the frame is open for service mode access.',
      requiresAttention: true
    },
    'calibrationrequired': {
      normalizedStatus: 'warning',
      severity: 'warning',
      description: 'The frame requires calibration before normal operation can continue.',
      requiresAttention: true
    },
    'inservicemode': {
      normalizedStatus: 'warning',
      severity: 'warning',
      description: 'The frame is offline for service. Cartridge movement through this frame is disabled.',
      requiresAttention: true
    },
    'failed': {
      normalizedStatus: 'error',
      severity: 'error',
      description: 'The frame has failed and requires service attention.',
      requiresAttention: true
    }
  };

  /**
   * Health Status Mappings for component health analysis
   */
  private static readonly HEALTH_STATUS_MAPPINGS: Record<string, Omit<StatusMappingResult, 'originalStatus'>> = {
    'normal': {
      normalizedStatus: 'ok',
      severity: 'ok',
      description: 'Component is operating normally',
      requiresAttention: false
    },
    'limited': {
      normalizedStatus: 'warning',
      severity: 'warning',
      description: 'Component has limited functionality',
      requiresAttention: true
    },
    'blocked': {
      normalizedStatus: 'error',
      severity: 'critical',
      description: 'Component is blocked and unavailable',
      requiresAttention: true
    },
    'degraded': {
      normalizedStatus: 'warning',
      severity: 'warning',
      description: 'Component is operating with reduced performance',
      requiresAttention: true
    },
    'failed': {
      normalizedStatus: 'error',
      severity: 'critical',
      description: 'Component has failed and requires attention',
      requiresAttention: true
    }
  };
  //Indicates which accessors are currently active. Values include dualActive, accessorAOnly, and accessorBOnly.

  private static readonly LIBRARY_ROBOTICS_STATUS_MAPPINGS: Record<string, Omit<StatusMappingResult, 'originalStatus'>> = {
    'dualactive': {
      normalizedStatus: 'ok',
      severity: 'ok',
      description: 'Both robotic arms are active and operational - optimal performance',
      requiresAttention: false
    },
    'accessoraonly': {
      normalizedStatus: 'ok',
      severity: 'ok',
      description: 'Only one robotic arm is active - reduced performance and redundancy',
      requiresAttention: false
    },
    'accessorbonly': {
      normalizedStatus: 'ok',
      severity: 'ok',
      description: 'Only one robotic arm is active - reduced performance and redundancy',
      requiresAttention: false
    }
  }
  /**
   * Robotics Status Mappings for accessor functionality
   */
  private static readonly ROBOTICS_STATUS_MAPPINGS: Record<string, Omit<StatusMappingResult, 'originalStatus'>> = {
    'inservicemode': {
      normalizedStatus: 'warning',
      severity: 'warning',
      description: 'The accessor is in service mode and cannot move cartridges.',
      requiresAttention: true
    },
    'nomovementallowed': {
      normalizedStatus: 'warning',
      severity: 'warning',
      description: 'The accessor is in a state where movement is not allowed due to some failure or internal process that is not related to library/accessor initialization. If dual accessors are configured, the other accessor might still be operational in this state. Access to certain drives and cartridges might be restricted if the accessor is not in the Service Bay.',
      requiresAttention: true
    },
    'bothgrippersfailed': {
      normalizedStatus: 'error',
      severity: 'error',
      description: 'Both grippers within this accessor have failed, and the accessor is no longer usable. It may or might not have a cartridge in it.',
      requiresAttention: true
    },
    'gripper1failed': {
      normalizedStatus: 'warning',
      severity: 'warning',
      description: 'A gripper within this accessor has failed, but the accessor is still usable. It may or might not have a cartridge in it.',
      requiresAttention: true
    },
    'gripper2failed': {
      normalizedStatus: 'warning',
      severity: 'warning',
      description: 'A gripper within this accessor has failed, but the accessor is still usable. It may or might not have a cartridge in it.',
      requiresAttention: true
    },
    'scannerfailed': {
      normalizedStatus: 'warning',
      severity: 'warning',
      description: 'One or more scanners are either not communicating with the library or require service.',
      requiresAttention: true
    },
    'nomotorpower': {
      normalizedStatus: 'warning',
      severity: 'warning',
      description: 'Power is removed from the accessor by the library. This is normally done in response to a user opening a door of the library.',
      requiresAttention: true
    },
    'calibrating': {
      normalizedStatus: 'warning',
      severity: 'warning',
      description: 'Accessor is in the process of initializing and orienting itself within the library and is not able to move cartridges.',
      requiresAttention: true
    },
    'onlinestandby': {
      normalizedStatus: 'ok',
      severity: 'ok',
      description: 'The accessor is parked in the Service Bay. If the other accessor goes down, then this accessor becomes active. In this option, the preferred zone for the other accessor includes the entire library except for the area for the Service Bay for this accessor.',
      requiresAttention: false
    },
    'onlineactive': {
      normalizedStatus: 'ok',
      severity: 'ok',
      description: 'The accessor is operational and can fulfill requests for media.',
      requiresAttention: false
    }
  };

  /**
   * Map library status to standardized result using detailed IBM mappings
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
      description: `Unknown status: ${status}`,
      requiresAttention: true
    };
  }

  /**
   * Map frame status to standardized result
   */
  public static mapFrameStatus(status: string): StatusMappingResult {
    const result = this.mapper.mapFrameStatus(status);
    return {
      originalStatus: result.originalStatus,
      normalizedStatus: result.normalizedStatus,
      severity: result.severity,
      description: result.description,
      requiresAttention: result.requiresAttention
    };
  }

  /**
   * Map health status to standardized result
   */
  public static mapHealthStatus(status: string): StatusMappingResult {
    const normalizedKey = status?.toLowerCase().replace(/[^a-z]/g, '') || 'unknown';
    const mapping = this.HEALTH_STATUS_MAPPINGS[normalizedKey];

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
      description: `Unknown health status: ${status}`,
      requiresAttention: true
    };
  }

  /**
   * Map library robotics status to standardized result
   */
  public static mapLibraryRoboticsStatus(status: string): StatusMappingResult {
    const normalizedKey = status?.toLowerCase().replace(/[^a-z]/g, '') || 'unknown';
    const mapping = this.LIBRARY_ROBOTICS_STATUS_MAPPINGS[normalizedKey];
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
      description: `Unknown robotics status: ${status}`,
      requiresAttention: true
    };
  }

  /**
   * Map robotics status to standardized result
   */
  public static mapRoboticsStatus(status: string): StatusMappingResult {
    const normalizedKey = status?.toLowerCase().replace(/[^a-z]/g, '') || 'unknown';
    const mapping = this.ROBOTICS_STATUS_MAPPINGS[normalizedKey];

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
      description: `Unknown robotics status: ${status}`,
      requiresAttention: true
    };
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
   * Get all available library statuses for reference
   */
  public static getLibraryStatuses(): Record<string, any> {
    return { ...this.LIBRARY_STATUS_MAPPINGS };
  }

  /**
   * Get all available frame statuses for reference
   */
  public static getFrameStatuses(): Record<string, any> {
    return { ...this.FRAME_STATUS_MAPPINGS };
  }
}