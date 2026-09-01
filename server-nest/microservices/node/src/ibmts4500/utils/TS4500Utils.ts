/**
 * TS4500 Shared Utilities
 * Common constants and utility methods for IBM TS4500 Tape Library
 */

import { TapeLibraryData, CapacityCalculator, CapacityCalculationOptions } from '../../tape-core';
import { TapeUtils } from '../../tape-core/utils/TapeUtils';

/**
 * Shared utility class for TS4500 operations
 * All capacity definitions are delegated to TapeUtils for DRY principle
 */
export class TS4500Utils {

  /**
   * Status mappings from TS4500Collector
   */
  public static readonly LIBRARY_STATUS_MAPPINGS = {
    'online': {
      normalized: 'ok',
      severity: 'info',
      description: 'Library is online and operational'
    },
    'offline': {
      normalized: 'error',
      severity: 'critical',
      description: 'Library is offline and not accessible'
    },
    'degraded': {
      normalized: 'warning',
      severity: 'warning',
      description: 'Library is operational but with reduced functionality'
    },
    'maintenance': {
      normalized: 'warning',
      severity: 'warning',
      description: 'Library is in maintenance mode'
    },
    'unknown': {
      normalized: 'unknown',
      severity: 'unknown',
      description: 'Library status cannot be determined'
    }
  };

  /**
   * Get LTO capacity for media type
   */
  public static getLtoCapacity(mediaType: string): { native: number; compressed: number } {
    // Delegate to shared TapeUtils for single source of truth
    return TapeUtils.getLTOCapacity(mediaType);
  }

  /**
   * Get IBM 3592 capacity for media type
   * Delegates to shared TapeUtils
   */
  public static get3592Capacity(mediaType: string): { native: number; compressed: number; } {
    return TapeUtils.get3592Capacity(mediaType);
  }

  /**
   * Detect IBM 3592 cartridge type from volser
   * Delegates to shared TapeUtils
   */
  public static detect3592TypeFromVolser(volser: string): string | null {
    return TapeUtils.detect3592TypeFromVolser(volser);
  }

  /**
   * Round to specified decimal places
   */
  public static roundTo(value: number, decimals: number): number {
    // Delegate to shared TapeUtils implementation
    return TapeUtils.roundTo(value, decimals);
  }

  /**
   * Compare firmware versions
   */
  public static compareFirmwareVersion(version1: string, version2: string): number {
    const v1Parts = version1.split('.').map(Number);
    const v2Parts = version2.split('.').map(Number);

    for (let i = 0; i < Math.max(v1Parts.length, v2Parts.length); i++) {
      const v1Part = v1Parts[i] || 0;
      const v2Part = v2Parts[i] || 0;

      if (v1Part > v2Part) return 1;
      if (v1Part < v2Part) return -1;
    }

    return 0;
  }

  /**
   * Check if drive firmware is compatible with M8
   */
  public static isDriveFirmwareCompatibleWithM8(driveFirmware: string): boolean {
    return TS4500Utils.compareFirmwareVersion(driveFirmware, '1.10.0.2') >= 0;
  }

  /**
   * Calculate slot usage percentage
   */
  public static calculateSlotUsage(usedSlots: number, totalSlots: number): number {
    // Delegate to shared TapeUtils implementation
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
    const monthsToFull = TS4500Utils.calculateMonthsToFull(usedBytes, totalBytes, TS4500Utils.calculateMonthlyGrowthBytes(usedBytes, totalBytes));
    if (monthsToFull >= 999) return 'Never (at current usage)';

    const projectedDate = new Date();
    projectedDate.setMonth(projectedDate.getMonth() + monthsToFull);
    return projectedDate.toISOString().split('T')[0];
  }

  /**
   * Generate capacity summary message
   */
  public static generateCapacitySummaryMessage(byteCapacityAnalysis: any): string {
    return CapacityCalculator.generateCapacitySummaryMessage(byteCapacityAnalysis);
  }

  /**
   * Calculate capacity and usage for a single cartridge (public wrapper)
   */
  public static calculateSingleCartridgeCapacity(cartridge: any, lifetimeMetrics: any[] = []): {
    capacity: { native: number; compressed: number; compressionRatio: number; typeDetected: string };
    usage: { usedBytes: number; method: string };
  } {
    const capacity = TS4500Utils.determineCartridgeCapacity(cartridge);
    const usage = TS4500Utils.determineCartridgeUsage(cartridge, lifetimeMetrics);

    return { capacity, usage };
  }

  /**
 * Calculate library byte capacity analysis - Enhanced TS4500 specific implementation
   */
  public static calculateLibraryByteCapacity(data: TapeLibraryData, additionalData: any, lifetimeMetrics?: any): any {
    const dataCartridges = additionalData.dataCartridges || [];
    const metrics = lifetimeMetrics?.data || [];

    //console.log(`[TS4500Utils] Enhanced TS4500 capacity calculation starting...`);
    //console.log(`[TS4500Utils] - Total cartridges: ${dataCartridges.length}`);
    //console.log(`[TS4500Utils] - Lifetime metrics available: ${metrics.length}`);

    return TS4500Utils.calculateTS4500EnhancedCapacity(dataCartridges, metrics);
  }

  /**
   * Enhanced TS4500-specific capacity calculation with intelligent fallbacks
   */
  private static calculateTS4500EnhancedCapacity(cartridges: any[], lifetimeMetrics: any[]): any {
    let totalNativeCapacityBytes = 0;
    let totalCompressedCapacityBytes = 0;
    let usedCapacityBytes = 0;
    let totalCompressionRatio = 0;
    let cartridgeCount = 0;

    // Quality tracking for transparency
    const qualityStats = {
      withLifetimeMetrics: 0,
      withLifetimeMetricsEstimated: 0,
      withFallback: 0,
      invalidCartridges: 0
    };

    //  console.log(`[TS4500Utils] Processing cartridges with enhanced TS4500 logic...`);

    for (const cartridge of cartridges) {
      // Skip non-data cartridges (cleaning, diagnostic)
      if (!TS4500Utils.isDataCartridge(cartridge)) {
        qualityStats.invalidCartridges++;
        continue;
      }

      // Skip cartridges in bad states
      if (!TS4500Utils.isCartridgeUsable(cartridge)) {
        qualityStats.invalidCartridges++;
        continue;
      }

      const capacityInfo = TS4500Utils.determineCartridgeCapacity(cartridge);
      const usageInfo = TS4500Utils.determineCartridgeUsage(cartridge, lifetimeMetrics);

      // Update quality statistics
      qualityStats[usageInfo.method]++;

      // Add to totals
      totalNativeCapacityBytes += capacityInfo.native;
      totalCompressedCapacityBytes += capacityInfo.compressed;
      usedCapacityBytes += usageInfo.usedBytes;
      totalCompressionRatio += capacityInfo.compressionRatio;
      cartridgeCount++;

      //      console.log(`[TS4500Utils] ${cartridge.volser}: ${capacityInfo.typeDetected}, ${TS4500Utils.roundTo(capacityInfo.native / (1024 ** 4), 1)}TB, ${TS4500Utils.roundTo(usageInfo.usedBytes / (1024 ** 4), 1)}TB used (${usageInfo.method})`);
    }

    // // Log quality statistics
    // console.log(`[TS4500Utils] Calculation quality summary:`);
    // console.log(`[TS4500Utils] - Precise (lifetime metrics): ${qualityStats.withLifetimeMetrics}`);
    // console.log(`[TS4500Utils] - Estimated (excessive writes): ${qualityStats.withLifetimeMetricsEstimated}`);
    // console.log(`[TS4500Utils] - Fallback (no data): ${qualityStats.withFallback}`);
    // console.log(`[TS4500Utils] - Skipped (invalid): ${qualityStats.invalidCartridges}`);

    // Calculate final metrics
    const freeCapacityBytes = Math.max(0, totalNativeCapacityBytes - usedCapacityBytes);
    const capacityUtilizationBytes = totalNativeCapacityBytes > 0
      ? Math.min(100, (usedCapacityBytes / totalNativeCapacityBytes) * 100)
      : 0;
    const averageCompressionRatio = cartridgeCount > 0 ? totalCompressionRatio / cartridgeCount : 2.5;

    // Convert bytes to TB (decimal TB using 1000^4 as per IBM specification)
    // IBM specifies tape capacities in decimal TB (1TB = 1,000,000,000,000 bytes)
    // NOT binary TiB (1TiB = 1,099,511,627,776 bytes)
    const result = {
      totalNativeCapacityBytes,
      totalCompressedCapacityBytes,
      usedCapacityBytes,
      freeCapacityBytes,
      capacityUtilizationBytes,
      averageCompressionRatio,
      projectedFullDate: TS4500Utils.calculateProjectedFullDate(usedCapacityBytes, totalNativeCapacityBytes),
      totalNativeCapacityTB: TS4500Utils.roundTo(totalNativeCapacityBytes / (1000 ** 4), 1),
      totalCompressedCapacityTB: TS4500Utils.roundTo(totalCompressedCapacityBytes / (1000 ** 4), 1),
      usedCapacityTB: TS4500Utils.roundTo(usedCapacityBytes / (1000 ** 4), 1),
      freeCapacityTB: TS4500Utils.roundTo(freeCapacityBytes / (1000 ** 4), 1),
      cartridgeCount,
      qualityStats // Include quality information for monitoring
    };

    //console.log(`[TS4500Utils] Final TS4500 capacity: ${result.totalNativeCapacityTB}TB total, ${result.usedCapacityTB}TB used (${TS4500Utils.roundTo(capacityUtilizationBytes, 1)}%)`);

    return result;
  }

  /**
   * Check if cartridge is a data cartridge (not cleaning/diagnostic)
   */
  private static isDataCartridge(cartridge: any): boolean {
    // Must be LTO or 3592 media type
    if (!cartridge.mediaType || (cartridge.mediaType !== 'LTO' && cartridge.mediaType !== '3592')) {
      return false;
    }

    // Must have a volser
    if (!cartridge.volser) {
      return false;
    }

    // Check if it's a cleaning cartridge (usually has 'CLN' in volser or specific patterns)
    const volser = cartridge.volser.toUpperCase();
    if (volser.includes('CLN') || volser.includes('CLEAN')) {
      return false;
    }

    return true;
  }

  /**
   * Check if cartridge is in usable state
   */
  private static isCartridgeUsable(cartridge: any): boolean {
    const badStates = ['atEndOfLife', 'failedVerification', 'unknown'];
    return !badStates.includes(cartridge.state);
  }

  /**
   * Determine cartridge capacity using intelligent fallbacks
   * Enhanced to support both LTO and IBM 3592 media types
   *
   * IMPORTANT: For IBM 3592 media, we ALWAYS use official IBM specifications from volser/type detection
   * and IGNORE nativeCapacity from API, as it may contain inaccurate or estimated values.
   */
  private static determineCartridgeCapacity(cartridge: any): {
    native: number;
    compressed: number;
    compressionRatio: number;
    typeDetected: string;
  } {
    let typeDetected = 'unknown';
    let capacity = { native: 0, compressed: 0 };

    // Determine if this is LTO or 3592 media
    const mediaFamily = cartridge.mediaType?.toUpperCase() || 'LTO';
    const is3592 = mediaFamily === '3592';

    // IBM 3592 Detection: ALWAYS use volser/type detection (ignore API nativeCapacity)
    // API may return inaccurate capacity values for 3592 media
    if (is3592) {
      // Method 1: Try to detect type from volser (most reliable for 3592)
      const detected3592Type = TS4500Utils.detect3592TypeFromVolser(cartridge.volser);

      if (detected3592Type) {
        capacity = TS4500Utils.get3592Capacity(detected3592Type);
        typeDetected = detected3592Type;
      }
      // Method 2: Try to use 'type' field if present
      else if (cartridge.type) {
        capacity = TS4500Utils.get3592Capacity(cartridge.type);
        typeDetected = cartridge.type;
      }
      // Method 3: Final fallback for 3592: JE (20TB)
      else {
        capacity = TS4500Utils.get3592Capacity('JE');
        typeDetected = 'JE-fallback';
      }
    }
    // LTO Detection: Use API nativeCapacity if available, otherwise detect from type/volser
    else {
      // Method 1: Use nativeCapacity from API (if valid and > 0)
      if (cartridge.nativeCapacity && cartridge.nativeCapacity > 0) {
        const nativeGB = parseFloat(cartridge.nativeCapacity.toString());
        capacity.native = nativeGB * 1024 * 1024 * 1024; // GB to bytes
        capacity.compressed = capacity.native * 2.5; // LTO default 2.5:1
        typeDetected = `API-${nativeGB}GB`;
      }
      // Method 2: Use type field (L6, L7, L8, etc.)
      else if (cartridge.type) {
        capacity = TS4500Utils.getLtoCapacity(cartridge.type);
        typeDetected = cartridge.type;
      }
      // Method 3: Use typeDescription (LTO-6, LTO-7, etc.)
      else if (cartridge.typeDescription) {
        const ltoMatch = cartridge.typeDescription.match(/LTO-(\d+)/i);
        if (ltoMatch) {
          const ltoType = `L${ltoMatch[1]}`;
          capacity = TS4500Utils.getLtoCapacity(ltoType);
          typeDetected = ltoType;
        }
      }
      // Method 4: Extract from volser (F00349L6 -> L6)
      else if (cartridge.volser) {
        const ltoMatch = cartridge.volser.match(/L(\d+)$/i);
        if (ltoMatch) {
          const ltoType = `L${ltoMatch[1]}`;
          capacity = TS4500Utils.getLtoCapacity(ltoType);
          typeDetected = `${ltoType}-volser`;
        }
      }
    }

    // Final fallback based on media family
    if (capacity.native === 0) {
      if (is3592) {
        capacity = TS4500Utils.get3592Capacity('JE');
        typeDetected = 'JE-final-fallback';
      } else {
        capacity = TS4500Utils.getLtoCapacity('L7');
        typeDetected = 'L7-fallback';
      }
    }

    return {
      native: capacity.native,
      compressed: capacity.compressed,
      compressionRatio: capacity.compressed / capacity.native,
      typeDetected
    };
  }

  /**
   * Determine cartridge usage
   */
  private static determineCartridgeUsage(cartridge: any, lifetimeMetrics: any[]): { usedBytes: number; method: string } {
    // Method 1: Lifetime metrics (dataWrittenToCartridge with intelligent estimation)
    const metrics = lifetimeMetrics.find(m => m.volser === cartridge.volser);
    if (metrics && metrics.dataWrittenToCartridge && metrics.dataWrittenToCartridge > 0) {
      const capacity = TS4500Utils.determineCartridgeCapacity(cartridge);
      const writtenBytes = metrics.dataWrittenToCartridge * 1024 * 1024; // MB to bytes
      const mounts = metrics.mounts || 1; // Avoid division by zero

      // Check if written data exceeds capacity (indicates rewrites/overwrites)
      if (writtenBytes > capacity.native) {
        // Use heuristic: percentage of total written data that likely remains
        // Base efficiency factor, adjusted by cartridge wear if available
        let efficiencyFactor = 0.4; // Default 40%

        // Adjust efficiency based on cartridge lifetime remaining (wear level)
        if (cartridge.lifetimeRemaining !== null && cartridge.lifetimeRemaining !== undefined) {
          const lifetimeUsed = 100 - cartridge.lifetimeRemaining; // % wear

          if (lifetimeUsed > 80) {
            efficiencyFactor = 0.2; // Heavily worn → less current data
          } else if (lifetimeUsed > 60) {
            efficiencyFactor = 0.3; // Moderately worn
          } else if (lifetimeUsed > 40) {
            efficiencyFactor = 0.35; // Lightly worn
          }
          // else: new cartridge → keep 40%
        }

        const estimatedCurrentUsage = Math.min(writtenBytes * efficiencyFactor, capacity.native);

        return {
          usedBytes: estimatedCurrentUsage,
          method: 'withLifetimeMetricsEstimated'
        };
      } else {
        // Normal case: written data fits within capacity
        return {
          usedBytes: writtenBytes,
          method: 'withLifetimeMetrics'
        };
      }
    }

    // Method 2: Fallback - no estimates, only precise data or 0
    const result = {
      usedBytes: 0,
      method: 'withFallback'
    };

    return result;
  }

  /**
   * Calculate weighted theoretical compression ratio
   * Enhanced to handle both LTO and IBM 3592 media
   */
  public static calculateWeightedTheoreticalCompressionRatio(data: TapeLibraryData, additionalData: any): number {
    const dataCartridges = additionalData.dataCartridges || [];
    if (dataCartridges.length === 0) return 2.5; // Default ratio

    let totalWeightedRatio = 0;
    let totalCartridges = 0;

    for (const cartridge of dataCartridges) {
      const mediaFamily = cartridge.mediaType?.toUpperCase() || 'LTO';
      let capacity;

      if (mediaFamily === '3592') {
        // For 3592, try to detect type from volser
        const detected3592Type = TS4500Utils.detect3592TypeFromVolser(cartridge.volser);
        capacity = detected3592Type
          ? TS4500Utils.get3592Capacity(detected3592Type)
          : TS4500Utils.get3592Capacity(cartridge.type || 'JE');
      } else {
        // For LTO
        capacity = TS4500Utils.getLtoCapacity(cartridge.type || 'L7');
      }

      const ratio = capacity.compressed / capacity.native;
      totalWeightedRatio += ratio;
      totalCartridges++;
    }

    return totalCartridges > 0 ? totalWeightedRatio / totalCartridges : 2.5;
  }

  /**
   * Check M8 media compatibility
   */
  public static checkM8MediaCompatibility(data: TapeLibraryData, additionalData: any): any {
    const dataCartridges = additionalData.dataCartridges || [];
    const lto8Cartridges = dataCartridges.filter(c => c.type === 'L8');

    if (lto8Cartridges.length === 0) {
      return { hasM8Media: false };
    }

    // Check library firmware compatibility
    const libraryFirmware = data.library.firmwareVersion || '';
    const libraryCompatible = TS4500Utils.compareFirmwareVersion(libraryFirmware, '1.10.0.2') >= 0;

    // Check drive firmware compatibility
    const incompatibleDrives = data.drives.filter(drive => {
      return !TS4500Utils.isDriveFirmwareCompatibleWithM8(drive.firmwareVersion || '');
    });

    return {
      hasM8Media: true,
      lto8CartridgeCount: lto8Cartridges.length,
      libraryFirmwareCompatible: libraryCompatible,
      incompatibleDriveCount: incompatibleDrives.length,
      totalDriveCount: data.drives.length,
      warnings: TS4500Utils.generateM8CompatibilityWarnings(
        libraryCompatible ? 0 : 1,
        incompatibleDrives.length,
        lto8Cartridges.length
      )
    };
  }

  /**
   * Generate M8 compatibility warnings
   */
  public static generateM8CompatibilityWarnings(libraryFirmwareCheck: number, driveFirmwareWarnings: number, totalLto8Drives: number): string[] {
    const warnings = [];

    if (libraryFirmwareCheck > 0) {
      warnings.push('Library firmware may not be compatible with LTO-8 media. Update recommended.');
    }

    if (driveFirmwareWarnings > 0) {
      warnings.push(`${driveFirmwareWarnings} drive(s) may have firmware incompatible with LTO-8 media.`);
    }

    return warnings;
  }

  /**
   * Get detailed status information with IBM descriptions
   */
  public static getDetailedStatusInfo(status: string, type: 'library' | 'frame'): any {
    const mappings = TS4500Utils.LIBRARY_STATUS_MAPPINGS;
    const statusInfo = mappings[status?.toLowerCase()] || {
      normalized: 'unknown',
      severity: 'unknown',
      description: `Unknown status: ${status}`
    };

    return {
      originalStatus: status,
      normalizedStatus: statusInfo.normalized,
      severity: statusInfo.severity,
      description: statusInfo.description,
      requiresAttention: ['error', 'critical', 'warning'].includes(statusInfo.severity)
    };
  }
}