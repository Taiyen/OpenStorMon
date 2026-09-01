/**
 * Quantum Scalar Shared Utilities
 * Quantum Scalar specific constants and utility methods
 * Generic utilities are in TapeUtils for DRY compliance
 */

import { TapeLibraryData } from '../../tape-core';
import { TapeUtils } from '../../tape-core/utils/TapeUtils';

/**
 * Shared utility class for Quantum Scalar specific operations
 */
export class QuantumScalarUtils {

  /**
   * Status mappings for Quantum Scalar components - Library specific values
   */
  public static readonly LIBRARY_STATUS_MAPPINGS = {
    '0': {
      normalized: 'unknown',
      severity: 'unknown',
      description: 'Library status is unknown'
    },
    '1': {
      normalized: 'ok',
      severity: 'info',
      description: 'Library is ready and operational'
    },
    '2': {
      normalized: 'error',
      severity: 'error',
      description: 'Library is not ready'
    },
    '3': {
      normalized: 'warning',
      severity: 'warning',
      description: 'Library is becoming ready'
    }
  };

  public static readonly DRIVE_STATUS_MAPPINGS = {
    '0': {
      normalized: 'unknown',
      severity: 'unknown',
      description: 'Drive status is unknown'
    },
    '1': {
      normalized: 'ok',
      severity: 'info',
      description: 'Drive is good/operational'
    },
    '2': {
      normalized: 'error',
      severity: 'error',
      description: 'Drive has failed'
    },
    '3': {
      normalized: 'warning',
      severity: 'warning',
      description: 'Drive is degraded'
    },
    '4': {
      normalized: 'unknown',
      severity: 'unknown',
      description: 'Drive is not installed'
    },
    '5': {
      normalized: 'warning',
      severity: 'warning',
      description: 'Drive is initializing'
    },
    '6': {
      normalized: 'warning',
      severity: 'warning',
      description: 'Drive is not ready'
    },
    '7': {
      normalized: 'warning',
      severity: 'warning',
      description: 'Drive firmware is updating'
    }
  };

  public static readonly MEDIA_ACCESS_STATUS_MAPPINGS = {
    '0': {
      normalized: 'ok',
      severity: 'info',
      description: 'Media is accessible'
    },
    '1': {
      normalized: 'warning',
      severity: 'warning',
      description: 'Media is loaded in unavailable drive'
    },
    '2': {
      normalized: 'warning',
      severity: 'warning',
      description: 'Media is loaded in unavailable robot'
    },
    '3': {
      normalized: 'warning',
      severity: 'warning',
      description: 'Media is ejected/open IE'
    },
    '4': {
      normalized: 'error',
      severity: 'error',
      description: 'Media is sequestered'
    },
    '5': {
      normalized: 'error',
      severity: 'error',
      description: 'Media is logically blocked'
    },
    '6': {
      normalized: 'warning',
      severity: 'warning',
      description: 'Media is varied off'
    },
    '7': {
      normalized: 'error',
      severity: 'error',
      description: 'Media is in defective element'
    }
  };

  public static readonly ROBOT_STATUS_MAPPINGS = {
    '0': {
      normalized: 'unknown',
      severity: 'unknown',
      description: 'Robot status is unknown'
    },
    '1': {
      normalized: 'ok',
      severity: 'info',
      description: 'Robot is good/operational'
    },
    '2': {
      normalized: 'unknown',
      severity: 'unknown',
      description: 'Robot is not installed'
    },
    '3': {
      normalized: 'warning',
      severity: 'warning',
      description: 'Robot is initializing'
    },
    '4': {
      normalized: 'error',
      severity: 'error',
      description: 'Robot has failed'
    },
    '5': {
      normalized: 'unknown',
      severity: 'unknown',
      description: 'Robot status is N/A'
    },
    '6': {
      normalized: 'warning',
      severity: 'warning',
      description: 'Robot has active media present'
    },
    '7': {
      normalized: 'error',
      severity: 'error',
      description: 'Robot has failed media present'
    },
    '8': {
      normalized: 'error',
      severity: 'error',
      description: 'Robot is inoperable'
    }
  };

  public static readonly TOWER_STATUS_MAPPINGS = {
    '0': {
      normalized: 'unknown',
      severity: 'unknown',
      description: 'Tower status is unknown'
    },
    '1': {
      normalized: 'unknown',
      severity: 'unknown',
      description: 'Tower is not present'
    },
    '2': {
      normalized: 'error',
      severity: 'error',
      description: 'Tower has failed'
    },
    '3': {
      normalized: 'warning',
      severity: 'warning',
      description: 'Tower is not ready'
    },
    '4': {
      normalized: 'warning',
      severity: 'warning',
      description: 'Tower is initializing'
    },
    '5': {
      normalized: 'ok',
      severity: 'info',
      description: 'Tower is ready/operational'
    }
  };

  /**
   * Get LTO capacity for media type - uses TapeUtils for DRY compliance
   */
  public static getLtoCapacity(mediaType: string): { native: number; compressed: number } {
    return TapeUtils.getLTOCapacity(mediaType);
  }

  /**
   * Round to specified decimal places - uses TapeUtils for DRY compliance
   */
  public static roundTo(value: number, decimals: number): number {
    return TapeUtils.roundTo(value, decimals);
  }

  /**
   * Calculate slot usage percentage - uses TapeUtils for DRY compliance
   */
  public static calculateSlotUsage(usedSlots: number, totalSlots: number): number {
    return TapeUtils.calculateSlotUsage(usedSlots, totalSlots);
  }

  /**
   * Calculate monthly growth in bytes
   */
  public static calculateMonthlyGrowthBytes(usedBytes: number, totalBytes: number): number {
    if (totalBytes === 0) return 0;
    // Estimate 2% monthly growth
    return totalBytes * 0.02;
  }

  /**
   * Calculate months until full
   */
  public static calculateMonthsToFull(usedBytes: number, totalBytes: number, monthlyGrowthBytes: number): number {
    if (monthlyGrowthBytes <= 0) return 999;
    const remainingBytes = totalBytes - usedBytes;
    return Math.ceil(remainingBytes / monthlyGrowthBytes);
  }

  /**
   * Calculate projected full date
   */
  public static calculateProjectedFullDate(usedBytes: number, totalBytes: number): string {
    const monthsToFull = QuantumScalarUtils.calculateMonthsToFull(usedBytes, totalBytes, QuantumScalarUtils.calculateMonthlyGrowthBytes(usedBytes, totalBytes));
    if (monthsToFull >= 999) return 'Never (at current usage)';

    const projectedDate = new Date();
    projectedDate.setMonth(projectedDate.getMonth() + monthsToFull);
    return projectedDate.toISOString().split('T')[0];
  }

  /**
   * Generate capacity summary message
   */
  public static generateCapacitySummaryMessage(byteCapacityAnalysis: any): string {
    const utilization = byteCapacityAnalysis.capacityUtilizationBytes;
    if (utilization > 95) {
      return 'Critical: Library capacity is nearly full. Immediate expansion recommended.';
    } else if (utilization > 85) {
      return 'Warning: Library capacity is approaching full. Consider expansion planning.';
    } else if (utilization > 70) {
      return 'Good: Library has adequate capacity with room for growth.';
    } else {
      return 'Excellent: Library has plenty of available capacity.';
    }
  }

  /**
   * Calculate library byte capacity from media data
   * Simple calculation for performance metrics - only total capacities needed
   */
  public static calculateLibraryByteCapacity(
    data: TapeLibraryData,
    additionalData: any,
    lifetimeMetrics?: any
  ): {
    totalNativeCapacityBytes: number;
    totalCompressedCapacityBytes: number;
  } {
    let totalNativeCapacityBytes = 0;
    let totalCompressedCapacityBytes = 0;

    // Get processed media from additional data
    const processedMedia = additionalData.processedMedia || [];

    // Process each media cartridge
    for (const media of processedMedia) {
      // Skip non-data cartridges (cleaning, diagnostic)
      if (!QuantumScalarUtils.isDataCartridge(media)) {
        continue;
      }

      // Skip cartridges in bad states
      if (!QuantumScalarUtils.isCartridgeUsable(media)) {
        continue;
      }

      const capacityInfo = QuantumScalarUtils.determineCartridgeCapacity(media);

      // Add to totals
      totalNativeCapacityBytes += capacityInfo.native;
      totalCompressedCapacityBytes += capacityInfo.compressed;
    }

    return {
      totalNativeCapacityBytes,
      totalCompressedCapacityBytes
    };
  }

  /**
   * Check if cartridge is a data cartridge (not cleaning/diagnostic)
   */
  private static isDataCartridge(media: any): boolean {
    // Must be data cartridge type (0 = Data, 1 = Cleaning, 2 = FUP, 3 = Diagnostic)
    if (media.cartridgeType !== 0) {
      return false;
    }

    // Must have a barcode
    if (!media.barcode) {
      return false;
    }

    // Check if it's a cleaning cartridge (usually has 'CLN' in barcode or specific patterns)
    const barcode = media.barcode.toUpperCase();
    if (barcode.includes('CLN') || barcode.includes('CLEAN')) {
      return false;
    }

    // Skip cleaning media type (20 = Cleaning)
    if (media.mediaType === 20) {
      return false;
    }

    return true;
  }

  /**
   * Check if cartridge is in usable state
   */
  private static isCartridgeUsable(media: any): boolean {
    // Media is usable if accessible and not blocked
    return media.accessible && media.accessStatus === 0;
  }

  /**
   * Determine cartridge capacity using media type
   */
  private static determineCartridgeCapacity(media: any): { native: number; compressed: number } {
    let capacity = { native: 0, compressed: 0 };

    // Use mediaType to determine LTO generation
    if (media.mediaType) {
      const mediaType = media.mediaType.toString();

      // Map Quantum Scalar mediaType to LTO format based on Figure 138: media
      let ltoType = 'L7'; // Default fallback

      switch (mediaType) {
        case '2': ltoType = 'L1'; break; // LTO1
        case '3': ltoType = 'L2'; break; // LTO2
        case '4': ltoType = 'L3'; break; // LTO3
        case '5': ltoType = 'L4'; break; // LTO4
        case '6': ltoType = 'L5'; break; // LTO5
        case '7': ltoType = 'L6'; break; // LTO6
        case '8': ltoType = 'L7'; break; // LTO7
        case '9': ltoType = 'L8'; break; // LTO8
        case '10': ltoType = 'L9'; break; // LTO9
        case '20': ltoType = 'L7'; break; // Cleaning - use LTO7 capacity as fallback
        default: ltoType = 'L7'; break; // Default to LTO-7
      }

      capacity = TapeUtils.getLTOCapacity(ltoType);
    }

    // Fallback to LTO-7 if nothing worked
    if (capacity.native === 0) {
      capacity = TapeUtils.getLTOCapacity('L7');
    }

    return capacity;
  }

  /**
   * Calculate weighted theoretical compression ratio based on actual cartridge mix
   */
  public static calculateWeightedTheoreticalCompressionRatio(data: TapeLibraryData, additionalData: any): number {
    const dataCartridges = additionalData.dataCartridges || [];
    if (dataCartridges.length === 0) return 2.5;

    let totalWeight = 0;
    let weightedRatio = 0;

    for (const cartridge of dataCartridges) {
      const mediaType = cartridge.mediaType || cartridge.type || 'L7';
      const capacity = TapeUtils.getLTOCapacity(mediaType);

      // Weight by cartridge capacity
      const weight = capacity.native;
      totalWeight += weight;

      // Determine theoretical compression ratio based on LTO generation
      let theoreticalRatio = 2.5; // Default for LTO-6+
      if (mediaType.includes('L3') || mediaType.includes('L4') || mediaType.includes('L5')) {
        theoreticalRatio = 2.0; // LTO-3, LTO-4, LTO-5
      }

      weightedRatio += weight * theoreticalRatio;
    }

    return totalWeight > 0 ? TapeUtils.roundTo(weightedRatio / totalWeight, 2) : 2.5;
  }

  /**
   * Get detailed status information - Quantum Scalar specific mappings
   */
  public static getDetailedStatusInfo(status: string, type: 'library' | 'drive' | 'media' | 'robot' | 'tower'): any {
    let mappings: Record<string, any>;

    switch (type) {
      case 'library':
        mappings = QuantumScalarUtils.LIBRARY_STATUS_MAPPINGS;
        break;
      case 'drive':
        mappings = QuantumScalarUtils.DRIVE_STATUS_MAPPINGS;
        break;
      case 'media':
        mappings = QuantumScalarUtils.MEDIA_ACCESS_STATUS_MAPPINGS;
        break;
      case 'robot':
        mappings = QuantumScalarUtils.ROBOT_STATUS_MAPPINGS;
        break;
      case 'tower':
        mappings = QuantumScalarUtils.TOWER_STATUS_MAPPINGS;
        break;
      default:
        mappings = QuantumScalarUtils.LIBRARY_STATUS_MAPPINGS;
    }

    const statusInfo = mappings[status] || mappings['0'];
    return {
      originalStatus: status,
      normalizedStatus: statusInfo.normalized,
      severity: statusInfo.severity,
      description: statusInfo.description,
      requiresAttention: statusInfo.severity === 'error' || statusInfo.severity === 'warning'
    };
  }

  /**
   * Format coordinate object - uses TapeUtils for consistency
   */
  public static formatCoordinate(coordinate: any): string {
    return TapeUtils.formatCoordinate(coordinate);
  }

  /**
   * Extract LTO generation from media type - uses TapeUtils for consistency
   */
  public static extractLTOGeneration(mediaType: string): number {
    return TapeUtils.extractLTOGeneration(mediaType);
  }

  /**
   * Group media by type - uses TapeUtils for consistency
   */
  public static groupMediaByType(media: any[]): Record<string, any[]> {
    return TapeUtils.groupMediaByType(media);
  }

  /**
   * Count media by status - uses TapeUtils for consistency
   */
  public static countMediaByStatus(media: any[]): Record<string, number> {
    return TapeUtils.countMediaByStatus(media);
  }

  /**
   * Calculate drive utilization - uses TapeUtils for consistency
   */
  public static calculateDriveUtilization(drives: any[]): number {
    return TapeUtils.calculateDriveUtilization(drives);
  }

  /**
   * Get recent events (last 24 hours) - uses TapeUtils for consistency
   */
  public static getRecentEvents(events: any[], hours: number = 24): any[] {
    return TapeUtils.getRecentEvents(events, hours);
  }

  /**
   * Get critical events - uses TapeUtils for consistency
   */
  public static getCriticalEvents(events: any[]): any[] {
    return TapeUtils.getCriticalEvents(events);
  }

  /**
   * Filter events by severity - uses TapeUtils for consistency
   */
  public static filterEventsBySeverity(events: any[], severity: string): any[] {
    return TapeUtils.filterEventsBySeverity(events, severity);
  }
}

/**
 * Generate unique item_id for QuantumScalar components with hostcfg prefix
 * @param hostcfgId - unique host configuration ID
 * @param componentType - type of the component (e.g. 'magazine', 'drive')
 * @param identifier - unique value for the component (e.g. serial, barcode, coordinate)
 */
export function generateQuantumScalarItemId(hostcfgId: string, componentType: string, identifier: string): string {
  return `${hostcfgId}_${componentType}_${identifier}`;
}