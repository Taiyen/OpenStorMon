/**
 * TS4300 Utilities
 *
 * Shared utility functions for IBM TS4300 Tape Library operations
 * Based on TS4300 API Schema and LTO specifications
 */

/**
 * LTO Capacity definitions based on IBM specifications
 * Native and compressed capacities in GB
 */
export interface LTOCapacity {
  native: number;
  compressed: number;
}

/**
 * LTO Generation information
 */
export interface LTOGenerationInfo {
  generation: number;
  capacity: LTOCapacity;
  transferRate: number; // MB/s native
  compressionRatio: number;
  encryptionSupported: boolean;
}

/**
 * TS4300Utils class with static utility methods
 */
import { TapeUtils } from '../../tape-core/utils/TapeUtils';

export class TS4300Utils {
  // All LTO capacity definitions are now in TapeUtils (DRY principle)

  /**
   * Official IBM LTO Hardware Encryption Support
   * Source: IBM LTO Ultrium Technology Documentation
   */
  private static readonly LTO_ENCRYPTION_SUPPORT: Record<string, boolean> = {
    'L9': true,      // LTO-9: Hardware encryption supported
    'LTO-9': true,
    'L8': true,      // LTO-8: Hardware encryption supported
    'LTO-8': true,
    'M8': true,      // LTO-M8: Hardware encryption supported
    'LTO-M8': true,
    'L7': true,      // LTO-7: Hardware encryption supported
    'LTO-7': true,
    'L6': true,      // LTO-6: Hardware encryption supported
    'LTO-6': true,
    'L5': true,      // LTO-5: Hardware encryption supported
    'LTO-5': true,
    'L4': true,      // LTO-4: Hardware encryption supported (first generation)
    'LTO-4': true,
    'L3': false,     // LTO-3: No hardware encryption support
    'LTO-3': false,
    'L2': false,     // LTO-2: No hardware encryption support
    'LTO-2': false,
    'L1': false,     // LTO-1: No hardware encryption support
    'LTO-1': false
  };

  /** NAA 5 + IEEE OUI 00-0E-11 that the library uses for drive names (see deriveDriveWwpn) */
  private static readonly LIBRARY_ASSIGNED_WWN_PREFIX = '5000E11';

  /** Largest 36-bit vendor value of an NAA 5 name */
  private static readonly MAX_VENDOR_VALUE = 0xFFFFFFFFF;

  /**
   * Get LTO capacity for a given media type
   */
  public static getLTOCapacity(mediaType: string): LTOCapacity {
    // Delegate to shared TapeUtils for single source of truth
    return TapeUtils.getLTOCapacity(mediaType);
  }

  /**
   * Check if LTO generation supports hardware encryption
   */
  public static supportsHardwareEncryption(mediaType: string): boolean {
    // Delegate using TapeUtils generation knowledge; LTO-4+ support encryption
    const gen = TapeUtils.extractLTOGeneration(mediaType);
    if (gen === -1) return true;
    return gen >= 4;
  }

  /**
   * Get LTO generation information
   * Uses TapeUtils for capacity data (single source of truth)
   */
  public static getLTOGenerationInfo(mediaType: string): LTOGenerationInfo | null {
    const genNum = TapeUtils.extractLTOGeneration(mediaType);
    if (genNum === -1) return null;

    const mediaKey = mediaType?.toUpperCase() || `L${genNum}`;
    const capacity = TapeUtils.getLTOCapacity(mediaKey);
    const compressionRatio = capacity.native > 0 ? capacity.compressed / capacity.native : (genNum >= 6 ? 2.5 : 2.0);

    return {
      generation: genNum,
      capacity,
      transferRate: genNum >= 9 ? 400 : genNum >= 8 ? 360 : genNum >= 7 ? 300 : genNum >= 6 ? 160 : 120,
      compressionRatio,
      encryptionSupported: genNum >= 4
    };
  }

  /**
   * Get media type from TS4300 API cartridge type
   */
  public static getMediaTypeFromCartridge(cartridge: any): string {
    if (!cartridge) return 'Unknown';

    // Check CartridgeType field first (from API schema)
    if (cartridge.CartridgeType) {
      const cartType = cartridge.CartridgeType.toLowerCase();
      if (cartType === 'data') return 'data';
      if (cartType === 'cleaning') return 'cleaning';
      if (cartType === 'diagnostic') return 'diagnostic';
    }

    // Check Generation field for LTO type
    if (cartridge.CartridgeGeneration || cartridge.Generation) {
      const generation = cartridge.CartridgeGeneration || cartridge.Generation;
      return `LTO-${generation}`;
    }

    // Fallback to barcode analysis if available
    if (cartridge.Barcode && typeof cartridge.Barcode === 'string') {
      const barcode = cartridge.Barcode.toUpperCase();

      // Common LTO barcode patterns
      if (barcode.includes('L9') || barcode.includes('LTO9')) return 'LTO-9';
      if (barcode.includes('L8') || barcode.includes('LTO8')) return 'LTO-8';
      if (barcode.includes('M8') || barcode.includes('LTOM8')) return 'LTO-M8';
      if (barcode.includes('L7') || barcode.includes('LTO7')) return 'LTO-7';
      if (barcode.includes('L6') || barcode.includes('LTO6')) return 'LTO-6';
      if (barcode.includes('L5') || barcode.includes('LTO5')) return 'LTO-5';
      if (barcode.includes('L4') || barcode.includes('LTO4')) return 'LTO-4';
      if (barcode.includes('L3') || barcode.includes('LTO3')) return 'LTO-3';

      // Cleaning cartridge patterns
      if (barcode.includes('CLN') || barcode.includes('CLEAN')) return 'cleaning';

      // Diagnostic cartridge patterns
      if (barcode.includes('DIAG') || barcode.includes('TEST')) return 'diagnostic';
    }

    return 'Unknown';
  }

  /**
   * Get media type from LTO generation number
   * Used for Dell ML3 drive information where only Generation is provided
   */
  public static getMediaTypeFromGeneration(generation: number | string | undefined): string {
    if (!generation) return 'Unknown';

    const gen = typeof generation === 'string' ? parseInt(generation, 10) : generation;
    if (isNaN(gen)) return 'Unknown';

    return `LTO-${gen}`;
  }

  /**
   * Normalize status string for consistent comparison
   */
  public static normalizeStatus(status: string): string {
    // Delegate to TapeUtils for consistent normalization across vendors
    return TapeUtils.normalizeStatus(status);
  }

  /**
   * Calculate slot utilization percentage
   */
  public static calculateSlotUsage(usedSlots: number, totalSlots: number): number {
    // Delegate to TapeUtils for shared implementation
    return TapeUtils.calculateSlotUsage(usedSlots, totalSlots);
  }

  /**
   * Parse TS4300 drive location format
   */
  public static parseDriveLocation(location: string): { module: string; row: string; position: string } {
    if (!location || typeof location !== 'string') {
      return { module: 'Unknown', row: 'Unknown', position: 'Unknown' };
    }

    // TS4300 drive location format: "drive_M1R1" (Module 1, Row 1)
    const match = location.match(/drive_M(\d+)R(\d+)/i);
    if (match) {
      return {
        module: `Module ${match[1]}`,
        row: `Row ${match[2]}`,
        position: `M${match[1]}R${match[2]}`
      };
    }

    // Fallback for other formats
    return { module: 'Unknown', row: 'Unknown', position: location };
  }

  /**
   * Parse TS4300 accessor location format
   */
  public static parseAccessorLocation(location: string): { accessor: string; position: string } {
    if (!location || typeof location !== 'string') {
      return { accessor: 'Unknown', position: 'Unknown' };
    }

    // TS4300 accessor location format: "accessor_Aa"
    const match = location.match(/accessor_([A-Za-z]+)/i);
    if (match) {
      return {
        accessor: `Accessor ${match[1].toUpperCase()}`,
        position: match[1].toUpperCase()
      };
    }

    return { accessor: 'Unknown', position: location };
  }

  /**
   * Format bytes to human readable format
   */
  public static formatBytes(bytes: number, decimals: number = 2): string {
    // Delegate to shared TapeUtils implementation
    return TapeUtils.formatBytes(bytes, decimals);
  }

  /**
   * Calculate theoretical compression ratio for LTO generation
   */
  public static getTheoreticalCompressionRatio(mediaType: string): number {
    const generationInfo = this.getLTOGenerationInfo(mediaType);
    return generationInfo?.compressionRatio || 2.5; // Default for modern LTO
  }

  /**
   * Generate unique ID for cartridge tracking
   */
  public static generateCartridgeId(barcode: string, elementAddress?: number): string {
    const cleanBarcode = (barcode || 'unknown').replace(/[^a-zA-Z0-9]/g, '');
    const address = elementAddress ? `_${elementAddress}` : '';
    return `${cleanBarcode}${address}`.toLowerCase();
  }

  /**
   * Check if two LTO generations are compatible (drive can read tape)
   */
  public static isLTOCompatible(driveGeneration: string, tapeGeneration: string): boolean {
    // Delegate to TapeUtils
    return TapeUtils.isLTOCompatible(driveGeneration, tapeGeneration);
  }

  /**
   * Extract numeric LTO generation from media type string
   */
  public static extractLTOGeneration(mediaType: string): number {
    // Delegate to TapeUtils
    return TapeUtils.extractLTOGeneration(mediaType);
  }

  /**
   * Validate TS4300 API response structure
   */
  public static validateApiResponse(response: any, expectedFields: string[]): boolean {
    if (!response || typeof response !== 'object') return false;

    return expectedFields.every(field => {
      const value = response[field];
      return value !== undefined && value !== null;
    });
  }

  /**
   * Get all supported LTO generations
   */
  public static getSupportedLTOGenerations(): string[] {
    return ['L3', 'L4', 'L5', 'L6', 'L7', 'M8', 'L8', 'L9'];
  }

  /**
   * Get total capacity for multiple cartridges
   */
  public static calculateTotalCapacity(cartridges: any[], useCompressed: boolean = false): number {
    let totalCapacity = 0;

    cartridges.forEach(cartridge => {
      const mediaType = this.getMediaTypeFromCartridge(cartridge);
      const capacity = this.getLTOCapacity(mediaType);
      totalCapacity += useCompressed ? capacity.compressed : capacity.native;
    });

    return totalCapacity;
  }

  /**
   * Check if the drive interface reported by the API is Fibre Channel
   * TS4300 returns 'fibreChannel', other values are normalized just in case (Dell ML3)
   */
  public static isFibreChannelInterface(driveInterface: string | undefined): boolean {
    const normalized = (driveInterface || '').toLowerCase().replace(/[\s_-]/g, '');
    return normalized === 'fc' || normalized.startsWith('fibre') || normalized.startsWith('fiber');
  }

  /**
   * Derive the FC port name (WWPN) of a drive from its node name (WWNN)
   *
   * The library assigns drive names per drive bay (PNUM) from the IEEE OUI 00-0E-11 in NAA 5 format:
   * 5 | 000E11 | 36-bit vendor value. The port that logs into the SAN switch uses the next value
   * after the node name (WWNN + 1), e.g. 5000E1116C88605B -> 5000E1116C88605C, 5000E11180A4706F -> 5000E11180A47070.
   * The API returns only the WWNN, while switches report the WWPN.
   *
   * @param wwnn - formatted WWNN (16 hex characters, uppercase, no colons)
   * @returns derived WWPN, or undefined for other WWN formats or when the vendor value would overflow into the OUI
   */
  public static deriveDriveWwpn(wwnn: string | undefined): string | undefined {
    if (!wwnn || !/^[0-9A-F]{16}$/.test(wwnn) || !wwnn.startsWith(this.LIBRARY_ASSIGNED_WWN_PREFIX)) {
      return undefined;
    }

    const prefix = wwnn.slice(0, this.LIBRARY_ASSIGNED_WWN_PREFIX.length);
    const vendorValue = parseInt(wwnn.slice(prefix.length), 16);
    if (vendorValue >= this.MAX_VENDOR_VALUE) {
      return undefined;
    }

    return prefix + (vendorValue + 1).toString(16).toUpperCase().padStart(16 - prefix.length, '0');
  }
}