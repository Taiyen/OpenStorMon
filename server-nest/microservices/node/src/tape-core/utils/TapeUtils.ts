/**
 * Tape Utilities - Enhanced with shared helper methods for all tape library types
 */

import { TapeLibraryData, TapeArchitectureItem, TapeStatusMappingResult, NormalizedStatus, SeverityLevel } from '../interfaces/TapeTypes';
import { TapeArchitecture } from '../models/TapeModels';

export class TapeUtils {

  /**
   * DEFAULT PRECISION for mathematical calculations
   */
  private static readonly DEFAULT_PRECISION = 2;

  /**
   * LTO Capacity definitions based on IBM specifications
   * Native and compressed capacities in bytes
   * Source: IBM LTO Ultrium Technology Documentation
   */
  private static readonly LTO_CAPACITIES: Record<string, { native: number; compressed: number }> = {
    // LTO-9 (native: 18TB, compressed: 45TB)
    'L9': { native: 18000000000000, compressed: 45000000000000 },
    'LTO-9': { native: 18000000000000, compressed: 45000000000000 },
    'LTO9': { native: 18000000000000, compressed: 45000000000000 },

    // LTO-8 (native: 12TB, compressed: 30TB)
    'L8': { native: 12000000000000, compressed: 30000000000000 },
    'LTO-8': { native: 12000000000000, compressed: 30000000000000 },
    'LTO8': { native: 12000000000000, compressed: 30000000000000 },

    // LTO-M8 (native: 9TB, compressed: 22.5TB) - requires LTO-8 drive firmware HB82+ and library firmware 1.4.1.2+
    'M8': { native: 9000000000000, compressed: 22500000000000 },
    'LTO-M8': { native: 9000000000000, compressed: 22500000000000 },
    'LTOM8': { native: 9000000000000, compressed: 22500000000000 },

    // LTO-7 (native: 6TB, compressed: 15TB)
    'L7': { native: 6000000000000, compressed: 15000000000000 },
    'LTO-7': { native: 6000000000000, compressed: 15000000000000 },
    'LTO7': { native: 6000000000000, compressed: 15000000000000 },

    // LTO-M7 (native: 9TB, compressed: 22.5TB) - requires LTO-7 drive firmware support
    'M7': { native: 9000000000000, compressed: 22500000000000 },
    'LTO-M7': { native: 9000000000000, compressed: 22500000000000 },
    'LTOM7': { native: 9000000000000, compressed: 22500000000000 },

    // LTO-6 (native: 2.5TB, compressed: 6.25TB)
    'L6': { native: 2500000000000, compressed: 6250000000000 },
    'LTO-6': { native: 2500000000000, compressed: 6250000000000 },
    'LTO6': { native: 2500000000000, compressed: 6250000000000 },

    // LTO-5 (native: 1.5TB, compressed: 3TB)
    'L5': { native: 1500000000000, compressed: 3000000000000 },
    'LTO-5': { native: 1500000000000, compressed: 3000000000000 },
    'LTO5': { native: 1500000000000, compressed: 3000000000000 },

    // LTO-4 (native: 800GB, compressed: 1.6TB)
    'L4': { native: 800000000000, compressed: 1600000000000 },
    'LTO-4': { native: 800000000000, compressed: 1600000000000 },
    'LTO4': { native: 800000000000, compressed: 1600000000000 },

    // LTO-3 (native: 400GB, compressed: 800GB)
    'L3': { native: 400000000000, compressed: 800000000000 },
    'LTO-3': { native: 400000000000, compressed: 800000000000 },
    'LTO3': { native: 400000000000, compressed: 800000000000 },
  };

  /**
   * Default capacity for unknown media types (assume LTO-7 as safe default)
   */
  private static readonly DEFAULT_LTO_CAPACITY = { native: 6000000000000, compressed: 15000000000000 };

  /**
   * Official IBM 3592 Enterprise Tape Capacities in bytes
   * Source: IBM 3592 Technical Documentation
   *
   * All values are in DECIMAL TB (1 TB = 1,000,000,000,000 bytes)
   * IBM tape specifications use decimal TB, not binary TiB
   *
   * Compression ratios per IBM specification:
   * - 3592: 2:1 compression ratio (conservative, open systems) or 3:1 (mainframe)
   * - Using 2:1 as default for capacity calculations
   */
  private static readonly IBM_3592_CAPACITIES: Record<string, { native: number; compressed: number; }> = {
    // Generation 6 (TS1170) - Latest: 50 TB / 100 TB
    'JF': { native: 50000000000000, compressed: 100000000000000 },
    '3592-JF': { native: 50000000000000, compressed: 100000000000000 },

    // Generation 5+ (TS1160) - Type E: 20 TB / 40 TB
    'JE': { native: 20000000000000, compressed: 40000000000000 },
    '3592-JE': { native: 20000000000000, compressed: 40000000000000 },
    'JM': { native: 5000000000000, compressed: 10000000000000 }, // Economy: 5 TB / 10 TB
    '3592-JM': { native: 5000000000000, compressed: 10000000000000 },
    'JV': { native: 20000000000000, compressed: 40000000000000 }, // WORM: 20 TB / 40 TB
    '3592-JV': { native: 20000000000000, compressed: 40000000000000 },

    // Generation 5 (TS1155/TS1150) - Type D: 15 TB / 30 TB
    'JD': { native: 15000000000000, compressed: 30000000000000 },
    '3592-JD': { native: 15000000000000, compressed: 30000000000000 },
    'JL': { native: 3000000000000, compressed: 6000000000000 }, // Economy: 3 TB / 6 TB
    '3592-JL': { native: 3000000000000, compressed: 6000000000000 },
    'JZ': { native: 15000000000000, compressed: 30000000000000 }, // WORM: 15 TB / 30 TB
    '3592-JZ': { native: 15000000000000, compressed: 30000000000000 },

    // Generation 4 (TS1140/TS1150) - Type C: 7 TB / 14 TB
    'JC': { native: 7000000000000, compressed: 14000000000000 },
    '3592-JC': { native: 7000000000000, compressed: 14000000000000 },
    'JK': { native: 500000000000, compressed: 1000000000000 }, // Economy: 0.5 TB / 1 TB
    '3592-JK': { native: 500000000000, compressed: 1000000000000 },
    'JY': { native: 7000000000000, compressed: 14000000000000 }, // WORM: 7 TB / 14 TB
    '3592-JY': { native: 7000000000000, compressed: 14000000000000 },

    // Generation 3 (TS1130/TS1140) - Type B: 1.6 TB / 3.2 TB
    'JB': { native: 1600000000000, compressed: 3200000000000 },
    '3592-JB': { native: 1600000000000, compressed: 3200000000000 },
    'JX': { native: 1600000000000, compressed: 3200000000000 }, // WORM
    '3592-JX': { native: 1600000000000, compressed: 3200000000000 },

    // Generation 2 (TS1120/TS1130) - Type A: 640 GB / 1.28 TB
    'JA': { native: 640000000000, compressed: 1280000000000 },
    '3592-JA': { native: 640000000000, compressed: 1280000000000 },
    'JW': { native: 640000000000, compressed: 1280000000000 }, // WORM
    '3592-JW': { native: 640000000000, compressed: 1280000000000 },

    // Generation 1 (J1A) - Legacy: 128 GB / 256 GB
    'JJ': { native: 128000000000, compressed: 256000000000 }, // Economy
    '3592-JJ': { native: 128000000000, compressed: 256000000000 },
    'JR': { native: 128000000000, compressed: 256000000000 }, // WORM
    '3592-JR': { native: 128000000000, compressed: 256000000000 }
  };

  /**
   * Default capacity for unknown 3592 media types (assume JE as safe default: 20 TB / 40 TB)
   */
  private static readonly DEFAULT_3592_CAPACITY = { native: 20000000000000, compressed: 40000000000000 };

  /**
   * Get LTO capacity for a given media type
   */
  static getLTOCapacity(mediaType: string): { native: number; compressed: number } {
    if (!mediaType || typeof mediaType !== 'string') {
      return TapeUtils.DEFAULT_LTO_CAPACITY;
    }

    // Normalize media type
    const normalizedType = mediaType.toUpperCase().trim();

    // Try direct lookup first
    if (TapeUtils.LTO_CAPACITIES.hasOwnProperty(normalizedType)) {
      return TapeUtils.LTO_CAPACITIES[normalizedType];
    }

    // Try with common prefixes/suffixes removed
    const cleanType = normalizedType.replace(/[-_\s]/g, '');
    if (TapeUtils.LTO_CAPACITIES.hasOwnProperty(cleanType)) {
      return TapeUtils.LTO_CAPACITIES[cleanType];
    }

    // Extract LTO generation number
    const match = normalizedType.match(/(?:LTO[-_]?)?([LM]?\d+)/);
    if (match) {
      const generation = match[1];
      if (TapeUtils.LTO_CAPACITIES.hasOwnProperty(generation)) {
        return TapeUtils.LTO_CAPACITIES[generation];
      }
      if (TapeUtils.LTO_CAPACITIES.hasOwnProperty(`L${generation}`)) {
        return TapeUtils.LTO_CAPACITIES[`L${generation}`];
      }
    }

    // Default for unknown types
    return TapeUtils.DEFAULT_LTO_CAPACITY;
  }

  /**
   * Get IBM 3592 capacity for a given media type
   *
   * @param mediaType Media type (JE, JF, JD, 3592-JE, etc.)
   * @returns Capacity object with native and compressed bytes
   */
  static get3592Capacity(mediaType: string): { native: number; compressed: number; } {
    if (!mediaType || typeof mediaType !== 'string') {
      return TapeUtils.DEFAULT_3592_CAPACITY;
    }

    // Normalize media type
    const normalizedType = mediaType.toUpperCase().trim();

    // Try direct lookup first
    if (TapeUtils.IBM_3592_CAPACITIES.hasOwnProperty(normalizedType)) {
      return TapeUtils.IBM_3592_CAPACITIES[normalizedType];
    }

    // Try with 3592- prefix
    const with3592Prefix = `3592-${normalizedType}`;
    if (TapeUtils.IBM_3592_CAPACITIES.hasOwnProperty(with3592Prefix)) {
      return TapeUtils.IBM_3592_CAPACITIES[with3592Prefix];
    }

    // Try without 3592- prefix
    const without3592Prefix = normalizedType.replace(/^3592[-_]?/i, '');
    if (TapeUtils.IBM_3592_CAPACITIES.hasOwnProperty(without3592Prefix)) {
      return TapeUtils.IBM_3592_CAPACITIES[without3592Prefix];
    }

    // Default for unknown 3592 types
    return TapeUtils.DEFAULT_3592_CAPACITY;
  }

  /**
   * Detect IBM 3592 cartridge type from volser/barcode
   *
   * Common patterns:
   * - BB0569JD -> Type: JD (suffix)
   * - JE0001 -> Type: JE (prefix)
   * - B-JE-0001 -> Type: JE (embedded)
   *
   * @param volser The volume serial number (barcode)
   * @returns Detected type (JE, JF, JM, etc.) or null if not detected
   */
  static detect3592TypeFromVolser(volser: string): string | null {
    if (!volser || typeof volser !== 'string') return null;

    const upperVolser = volser.toUpperCase();

    // List of all valid 3592 types (order matters - check longer patterns first)
    const validTypes = [
      'JF', 'JE', 'JM', 'JV', 'JD', 'JL', 'JZ',
      'JC', 'JK', 'JY', 'JB', 'JX', 'JA', 'JW', 'JJ', 'JR'
    ];

    // Pattern 1: Suffix pattern (e.g., BB0569JD)
    for (const type of validTypes) {
      if (upperVolser.endsWith(type)) {
        return type;
      }
    }

    // Pattern 2: Prefix pattern (e.g., JD0001)
    for (const type of validTypes) {
      if (upperVolser.startsWith(type)) {
        return type;
      }
    }

    // Pattern 3: Embedded with delimiter (e.g., B-JE-0001, B_JE_0001)
    for (const type of validTypes) {
      const patterns = [
        new RegExp(`[-_]${type}[-_]`),  // -JE- or _JE_
        new RegExp(`[-_]${type}\\d`),   // -JE0 or _JE0
        new RegExp(`\\d${type}[-_]`)    // 0JE- or 0JE_
      ];

      for (const pattern of patterns) {
        if (pattern.test(upperVolser)) {
          return type;
        }
      }
    }

    // Pattern 4: Check for 3592- prefix followed by type (e.g., 3592-JE0001)
    const prefixMatch = upperVolser.match(/3592[-_]?([A-Z]{2})/);
    if (prefixMatch && validTypes.includes(prefixMatch[1])) {
      return prefixMatch[1];
    }

    return null;
  }

  /**
   * Extract numeric LTO generation from media type string
   */
  static extractLTOGeneration(mediaType: string): number {
    if (!mediaType || typeof mediaType !== 'string') return -1;

    const match = mediaType.match(/(?:LTO[-_]?)?([LM]?)(\d+)/i);
    if (match) {
      return parseInt(match[2]);
    }

    return -1;
  }

  /**
   * Check if two LTO generations are compatible (drive can read tape)
   */
  static isLTOCompatible(driveGeneration: string, tapeGeneration: string): boolean {
    const driveGen = TapeUtils.extractLTOGeneration(driveGeneration);
    const tapeGen = TapeUtils.extractLTOGeneration(tapeGeneration);

    if (driveGen === -1 || tapeGen === -1) return false;

    // LTO drives can typically read previous 2 generations and write to previous 1 generation
    return driveGen >= tapeGen && (driveGen - tapeGen) <= 2;
  }

  /**
   * Get theoretical compression ratio for LTO generation
   */
  static getTheoreticalCompressionRatio(mediaType: string): number {
    const capacity = TapeUtils.getLTOCapacity(mediaType);
    return capacity.native > 0 ? capacity.compressed / capacity.native : 2.5;
  }

  /**
   * Calculate total capacity for multiple cartridges
   */
  static calculateTotalCapacity(cartridges: any[], useCompressed: boolean = false): number {
    let totalCapacity = 0;

    cartridges.forEach(cartridge => {
      const mediaType = cartridge.mediaType || cartridge.type || cartridge.generation || 'L7';
      const capacity = TapeUtils.getLTOCapacity(mediaType);
      totalCapacity += useCompressed ? capacity.compressed : capacity.native;
    });

    return totalCapacity;
  }

  /**
   * Generate architecture for tape library
   */
  static generateArchitecture(data: TapeLibraryData, config: { hostcfg_id: string; libraryType: string }): TapeArchitecture {
    const architecture: TapeArchitectureItem[] = [];

    // Add root library node
    architecture.push({
      hostcfg_id: config.hostcfg_id,
      hw_type: config.libraryType,
      item_id: config.hostcfg_id,
      label: `${data.library.model} (${data.library.serialNumber})`,
      parents: [],
      subsystem: 'library'
    });

    // Add hardware section
    const hardwareId = `${config.hostcfg_id}_hardware`;
    architecture.push({
      hostcfg_id: config.hostcfg_id,
      hw_type: config.libraryType,
      item_id: hardwareId,
      label: 'Hardware Overview',
      parents: [config.hostcfg_id],
      subsystem: 'section'
    });

    // Add drives section
    if (data.drives.length > 0) {
      architecture.push({
        hostcfg_id: config.hostcfg_id,
        hw_type: config.libraryType,
        item_id: `${config.hostcfg_id}_drives`,
        label: `Drives (${data.drives.length})`,
        parents: [hardwareId],
        subsystem: 'drives'
      });
    }

    // Add media section
    if (data.media.length > 0) {
      architecture.push({
        hostcfg_id: config.hostcfg_id,
        hw_type: config.libraryType,
        item_id: `${config.hostcfg_id}_media`,
        label: `Media (${data.media.length})`,
        parents: [hardwareId],
        subsystem: 'media'
      });
    }

    return architecture;
  }

  /**
   * SHARED STATUS MAPPING METHODS
   */

  /**
   * Map status to standardized result with fallback handling
   */
  static mapStatus(
    status: string,
    statusMappings: Record<string, Omit<TapeStatusMappingResult, 'originalStatus'>>,
    fallbackSeverity: SeverityLevel = 'unknown'
  ): TapeStatusMappingResult {
    const normalizedKey = status?.toLowerCase().replace(/[^a-z]/g, '') || 'unknown';
    const mapping = statusMappings[normalizedKey];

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
      severity: fallbackSeverity,
      description: `Unknown status: ${status}`,
      requiresAttention: true
    };
  }

  /**
   * Convert status to numeric value for monitoring
   */
  static statusToNumber(normalizedStatus: NormalizedStatus): number {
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
   * SHARED MATHEMATICAL HELPER METHODS
   */

  /**
   * Calculate percentage with safe division by zero handling
   */
  static calculatePercentage(
    numerator: number,
    denominator: number,
    precision: number = TapeUtils.DEFAULT_PRECISION
  ): number {
    if (denominator === 0 || !TapeUtils.isValidNumber(denominator)) {
      return 0;
    }

    if (!TapeUtils.isValidNumber(numerator)) {
      return 0;
    }

    const percentage = (numerator / denominator) * 100;
    return TapeUtils.roundTo(percentage, precision);
  }

  /**
   * Calculate utilization level based on percentage
   */
  static calculateUtilizationLevel(percentage: number): 'low' | 'medium' | 'high' {
    if (percentage >= 90) return 'high';
    if (percentage >= 70) return 'medium';
    return 'low';
  }

  /**
   * Calculate capacity utilization with bounds checking
   */
  static calculateCapacityUtilization(
    used: number,
    total: number,
    precision: number = 1
  ): number {
    const percentage = TapeUtils.calculatePercentage(used, total, precision);
    // Ensure percentage is within 0-100 range
    return Math.min(100, Math.max(0, percentage));
  }

  /**
   * Calculate average from array of numbers with null/undefined handling
   */
  static calculateAverage(
    values: readonly (number | null | undefined)[],
    precision: number = TapeUtils.DEFAULT_PRECISION
  ): number {
    const validValues = values.filter(TapeUtils.isValidNumber);

    if (validValues.length === 0) {
      return 0;
    }

    const sum = validValues.reduce((acc, val) => acc + val, 0);
    const average = sum / validValues.length;

    return TapeUtils.roundTo(average, precision);
  }

  /**
   * Calculate sum from array of numbers with null/undefined handling
   */
  static calculateSum(values: readonly (number | null | undefined)[]): number {
    const validValues = values.filter(TapeUtils.isValidNumber);
    return validValues.reduce((acc, val) => acc + val, 0);
  }

  /**
   * Calculate throughput (MB/s) with safe division
   */
  static calculateThroughput(
    dataInMB: number,
    timeInSeconds: number,
    precision: number = TapeUtils.DEFAULT_PRECISION
  ): number {
    if (timeInSeconds === 0 || !TapeUtils.isValidNumber(timeInSeconds)) {
      return 0;
    }

    if (!TapeUtils.isValidNumber(dataInMB)) {
      return 0;
    }

    const throughput = dataInMB / timeInSeconds;
    return TapeUtils.roundTo(throughput, precision);
  }

  /**
   * UNIT CONVERSION METHODS FOR TAPE SYSTEMS
   */

  /**
   * Convert MB to TB with precision handling
   * Used across all tape library systems (TS4500, QuantumScalar, TS4300)
   */
  static convertMBtoTB(valueInMB: number, precision: number = 2): number {
    if (!TapeUtils.isValidNumber(valueInMB)) {
      return 0;
    }

    // 1 TB = 1024 * 1024 MB (binary conversion)
    const valueInTB = valueInMB / (1024 * 1024);
    return TapeUtils.roundTo(valueInTB, precision);
  }

  /**
   * Convert bytes to TB with precision handling
   * Used for capacity calculations across tape systems
   */
  static convertBytesToTB(valueInBytes: number, precision: number = 2): number {
    if (!TapeUtils.isValidNumber(valueInBytes)) {
      return 0;
    }

    // 1 TB = 1024^4 bytes (binary conversion)
    const valueInTB = valueInBytes / (1024 * 1024 * 1024 * 1024);
    return TapeUtils.roundTo(valueInTB, precision);
  }

  /**
   * Convert TB to bytes (reverse conversion)
   * Used for internal calculations
   */
  static convertTBtoBytes(valueInTB: number): number {
    if (!TapeUtils.isValidNumber(valueInTB)) {
      return 0;
    }

    return valueInTB * 1024 * 1024 * 1024 * 1024;
  }

  /**
   * Convert MB to bytes
   * Used for performance metrics consistency
   */
  static convertMBtoBytes(valueInMB: number): number {
    if (!TapeUtils.isValidNumber(valueInMB)) {
      return 0;
    }

    return valueInMB * 1024 * 1024;
  }

  /**
   * Convert performance data object from MB to TB for display
   * Handles read, write, data_rate fields automatically
   */
  static convertPerformanceDataToTB(performanceData: Record<string, any>, precision: number = 3): Record<string, any> {
    const result = { ...performanceData };

    // Performance fields that should be converted from MB to TB
    const fieldsToConvert = ['read', 'write', 'data_rate', 'compressed_data_write'];

    fieldsToConvert.forEach(field => {
      if (result[field] !== undefined && result[field] !== null && TapeUtils.isValidNumber(result[field])) {
        result[`${field}_tb`] = TapeUtils.convertMBtoTB(result[field], precision);
      }
    });

    return result;
  }

  /**
   * Format bytes to human-readable string (e.g., 1.23 GB)
   */
  static formatBytes(bytes: number, decimals: number = 2): string {
    if (bytes === 0) return '0 B';

    const k = 1024;
    const dm = decimals < 0 ? 0 : decimals;
    const sizes = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'];

    const i = Math.floor(Math.log(bytes) / Math.log(k));
    const value = bytes / Math.pow(k, i);
    return `${parseFloat(value.toFixed(dm))} ${sizes[i]}`;
  }

  /**
   * Round number to specified decimal places
   */
  static roundTo(value: number, precision: number): number {
    if (!TapeUtils.isValidNumber(value)) {
      return 0;
    }

    const multiplier = Math.pow(10, precision);
    return Math.round(value * multiplier) / multiplier;
  }

  /**
   * Check if value is a valid number (not null, undefined, NaN, or Infinity)
   */
  static isValidNumber(value: any): value is number {
    return typeof value === 'number' &&
      !isNaN(value) &&
      isFinite(value);
  }

  /**
   * Clamp value between min and max bounds
   */
  static clamp(value: number, min: number, max: number): number {
    if (!TapeUtils.isValidNumber(value)) {
      return min;
    }

    return Math.min(max, Math.max(min, value));
  }

  /**
   * SHARED DATA VALIDATION METHODS
   */

  /**
   * Sanitize string input with fallback
   */
  static sanitizeString(value: any, fallback: string = 'Unknown'): string {
    if (typeof value === 'string' && value.trim().length > 0) {
      return value.trim();
    }
    return fallback;
  }

  /**
   * Sanitize name for use in item_id (remove/replace problematic characters)
   * Removes spaces, special characters, and normalizes to safe string
   * Used for generating safe item_id values in architecture and configuration
   */
  static sanitizeItemId(name: string, fallback: string = 'Unknown'): string {
    if (!name || typeof name !== 'string') return fallback;
    
    const sanitized = name
      .replace(/\s+/g, '_')          // Replace spaces with underscores
      .replace(/[^\w.-]/g, '')       // Remove special chars except word chars, dot, dash
      .replace(/_{2,}/g, '_')        // Collapse multiple underscores
      .replace(/^_|_$/g, '');        // Trim leading/trailing underscores
    
    return sanitized || fallback;
  }

  /**
   * Sanitize numeric input with fallback
   */
  static sanitizeNumber(value: any, fallback: number = 0): number {
    if (typeof value === 'number' && !isNaN(value) && isFinite(value)) {
      return value;
    }

    if (typeof value === 'string') {
      const parsed = parseFloat(value);
      if (!isNaN(parsed) && isFinite(parsed)) {
        return parsed;
      }
    }

    return fallback;
  }

  /**
   * Sanitize boolean input with fallback
   */
  static sanitizeBoolean(value: any, fallback: boolean = false): boolean {
    if (typeof value === 'boolean') {
      return value;
    }

    if (typeof value === 'string') {
      const lowerValue = value.toLowerCase();
      if (lowerValue === 'true' || lowerValue === 'yes' || lowerValue === 'enabled') {
        return true;
      }
      if (lowerValue === 'false' || lowerValue === 'no' || lowerValue === 'disabled') {
        return false;
      }
    }

    return fallback;
  }

  /**
   * Sanitize array input with fallback
   */
  static sanitizeArray<T>(value: any, fallback: T[] = []): T[] {
    if (Array.isArray(value)) {
      return value;
    }
    return fallback;
  }

  /**
   * Validate and normalize status string
   */
  static normalizeStatus(status: any): string {
    const statusStr = TapeUtils.sanitizeString(status, 'unknown').toLowerCase();

    // Common status normalization
    const statusMap: Record<string, string> = {
      'online': 'online',
      'normal': 'normal',
      'ok': 'ok',
      'ready': 'ready',
      'offline': 'offline',
      'failed': 'failed',
      'error': 'error',
      'warning': 'warning',
      'unknown': 'unknown'
    };

    return statusMap[statusStr] || statusStr;
  }

  /**
   * Check if object has required properties
   */
  static hasRequiredProperties(obj: any, requiredProps: readonly string[]): boolean {
    if (!obj || typeof obj !== 'object') {
      return false;
    }

    return requiredProps.every(prop => obj.hasOwnProperty(prop) && obj[prop] !== null && obj[prop] !== undefined);
  }

  /**
   * Safe property access with fallback
   */
  static safeGet<T>(obj: any, path: string, fallback: T): T {
    try {
      const keys = path.split('.');
      let current = obj;

      for (const key of keys) {
        if (current && typeof current === 'object' && key in current) {
          current = current[key];
        } else {
          return fallback;
        }
      }

      return current !== null && current !== undefined ? current : fallback;
    } catch {
      return fallback;
    }
  }

  /**
   * SHARED HEALTH SCORING METHODS
   */

  /**
   * Calculate simple health score based on multiple factors
   */
  static calculateHealthScore(
    operationalScore: number,
    securityScore: number,
    capacityScore: number,
    performanceScore: number,
    weights: { operational: number; security: number; capacity: number; performance: number } =
      { operational: 0.4, security: 0.3, capacity: 0.2, performance: 0.1 }
  ): number {
    const weightedScore =
      (operationalScore * weights.operational) +
      (securityScore * weights.security) +
      (capacityScore * weights.capacity) +
      (performanceScore * weights.performance);

    return TapeUtils.clamp(TapeUtils.roundTo(weightedScore, 0), 0, 100);
  }

  /**
   * Determine overall health level from score
   */
  static getHealthLevel(score: number): 'excellent' | 'good' | 'fair' | 'poor' {
    if (score >= 90) return 'excellent';
    if (score >= 75) return 'good';
    if (score >= 50) return 'fair';
    return 'poor';
  }

  /**
   * Extract unique identifier from location string
   */
  static extractIdentifier(location: string, prefix: string = 'F'): string {
    if (!location || typeof location !== 'string') {
      return 'Unknown';
    }

    // Extract identifier from location pattern
    // Examples: "slot_F1C3R4" -> "F1", "frame_F2" -> "F2", "drive_L1" -> "L1"
    const match = location.match(new RegExp(`${prefix}(\\d+)`, 'i'));
    return match ? `${prefix}${match[1]}` : location;
  }

  /**
   * Calculate slot usage percentage (alias for calculateCapacityUtilization for backward compatibility)
   */
  static calculateSlotUsage(usedSlots: number, totalSlots: number): number {
    return TapeUtils.calculateCapacityUtilization(usedSlots, totalSlots, 1);
  }

  /**
   * Determine overall health based on drives and events
   */
  static determineOverallHealth(drives: any[], events: any[]): 'excellent' | 'good' | 'fair' | 'poor' {
    if (!Array.isArray(drives) || !Array.isArray(events)) {
      return 'poor';
    }

    // Calculate health factors
    const totalDrives = drives.length;
    const onlineDrives = drives.filter(d => {
      const normalizedStatus = TapeUtils.normalizeStatus(d.status);
      return ['online', 'normal', 'ok', 'ready'].includes(normalizedStatus);
    }).length;

    const criticalEvents = events.filter(e =>
      e.severity === 'critical' || e.severity === 'error'
    ).length;

    // Calculate health score
    let healthScore = 100;

    // Deduct for offline drives
    if (totalDrives > 0) {
      const offlineDrives = totalDrives - onlineDrives;
      healthScore -= (offlineDrives / totalDrives) * 50;
    }

    // Deduct for critical events
    healthScore -= Math.min(criticalEvents * 10, 30);

    // Determine health level
    if (healthScore >= 90) return 'excellent';
    if (healthScore >= 75) return 'good';
    if (healthScore >= 50) return 'fair';
    return 'poor';
  }

  /**
   * MISSING METHODS FOR DATA ANALYSIS
   */

  /**
   * Group media by type
   */
  static groupMediaByType(media: any[]): Record<string, any[]> {
    if (!Array.isArray(media)) {
      return {};
    }

    return media.reduce((acc, item) => {
      const type = item.type || 'unknown';
      if (!acc[type]) {
        acc[type] = [];
      }
      acc[type].push(item);
      return acc;
    }, {} as Record<string, any[]>);
  }

  /**
   * Count media by status
   */
  static countMediaByStatus(media: any[]): Record<string, number> {
    if (!Array.isArray(media)) {
      return {};
    }

    return media.reduce((acc, item) => {
      const status = TapeUtils.normalizeStatus(item.status);
      acc[status] = (acc[status] || 0) + 1;
      return acc;
    }, {} as Record<string, number>);
  }

  /**
   * Group media by logical library
   */
  static groupMediaByLogicalLibrary(media: any[]): Record<string, any[]> {
    if (!Array.isArray(media)) {
      return {};
    }

    return media.reduce((acc, item) => {
      const ll = item.logicalLibrary || 'unassigned';
      if (!acc[ll]) {
        acc[ll] = [];
      }
      acc[ll].push(item);
      return acc;
    }, {} as Record<string, any[]>);
  }

  /**
   * Group drives by logical library
   */
  static groupDrivesByLogicalLibrary(drives: any[]): Record<string, any[]> {
    if (!Array.isArray(drives)) {
      return {};
    }

    return drives.reduce((acc, drive) => {
      const ll = drive.logicalLibrary || 'unassigned';
      if (!acc[ll]) {
        acc[ll] = [];
      }
      acc[ll].push(drive);
      return acc;
    }, {} as Record<string, any[]>);
  }

  /**
   * Calculate cleaning efficiency
   */
  static calculateCleaningEfficiency(cleaningMedia: any[]): {
    totalCartridges: number;
    averageRemaining: number;
    needReplacement: any[];
  } {
    if (!Array.isArray(cleaningMedia)) {
      return {
        totalCartridges: 0,
        averageRemaining: 0,
        needReplacement: []
      };
    }

    const totalCartridges = cleaningMedia.length;

    if (totalCartridges === 0) {
      return {
        totalCartridges: 0,
        averageRemaining: 0,
        needReplacement: []
      };
    }

    const validCleanings = cleaningMedia.filter(m =>
      m.remainingCleans !== undefined && m.remainingCleans !== null
    );

    const averageRemaining = validCleanings.length > 0
      ? TapeUtils.calculateAverage(validCleanings.map(m => m.remainingCleans))
      : 0;

    const needReplacement = cleaningMedia.filter(m =>
      (m.remainingCleans !== undefined && m.remainingCleans < 5) ||
      TapeUtils.normalizeStatus(m.status) === 'error'
    );

    return {
      totalCartridges,
      averageRemaining,
      needReplacement
    };
  }

  /**
   * Calculate media lifetime statistics
   */
  static calculateMediaLifetimeStats(media: any[]): {
    totalWithLifetime: number;
    averageLifetime: number;
    criticalLifetime: any[];
  } {
    if (!Array.isArray(media)) {
      return {
        totalWithLifetime: 0,
        averageLifetime: 0,
        criticalLifetime: []
      };
    }

    const mediaWithLifetime = media.filter(m =>
      m.lifetimeRemaining !== undefined && m.lifetimeRemaining !== null
    );

    const totalWithLifetime = mediaWithLifetime.length;

    if (totalWithLifetime === 0) {
      return {
        totalWithLifetime: 0,
        averageLifetime: 0,
        criticalLifetime: []
      };
    }

    const averageLifetime = TapeUtils.calculateAverage(
      mediaWithLifetime.map(m => m.lifetimeRemaining)
    );

    const criticalLifetime = mediaWithLifetime.filter(m =>
      m.lifetimeRemaining < 10 // Less than 10% lifetime remaining
    );

    return {
      totalWithLifetime,
      averageLifetime,
      criticalLifetime
    };
  }

  /**
   * Detect aged media (older than 5 years)
   */
  static detectAgedMedia(media: any[]): any[] {
    if (!Array.isArray(media)) {
      return [];
    }

    const currentYear = new Date().getFullYear();

    return media.filter(m => {
      if (!m.manufactureDate) {
        return false;
      }

      try {
        const manufactureYear = new Date(m.manufactureDate).getFullYear();
        return (currentYear - manufactureYear) > 5;
      } catch {
        return false;
      }
    });
  }

  /**
   * Detect duplicate barcodes
   */
  static detectDuplicateBarcodes(media: any[]): Record<string, any[]> {
    if (!Array.isArray(media)) {
      return {};
    }

    const barcodeGroups = media.reduce((acc, item) => {
      const barcode = item.barcode || 'unknown';
      if (!acc[barcode]) {
        acc[barcode] = [];
      }
      acc[barcode].push(item);
      return acc;
    }, {} as Record<string, any[]>);

    // Return only duplicates (more than 1 item per barcode)
    const duplicates: Record<string, any[]> = {};
    for (const [barcode, items] of Object.entries(barcodeGroups) as [string, any[]][]) {
      if (items.length > 1) {
        duplicates[barcode] = items;
      }
    }

    return duplicates;
  }

  /**
   * Calculate drive utilization
   */
  static calculateDriveUtilization(drives: any[]): number {
    if (!Array.isArray(drives) || drives.length === 0) {
      return 0;
    }

    const activeDrives = drives.filter(d => {
      const normalizedStatus = TapeUtils.normalizeStatus(d.status);
      return ['ok', 'ready', 'online', 'normal'].includes(normalizedStatus);
    }).length;

    return TapeUtils.calculatePercentage(activeDrives, drives.length, 1);
  }

  /**
   * Get recent events within specified hours
   */
  static getRecentEvents(events: any[], hours: number = 24): any[] {
    if (!Array.isArray(events)) {
      return [];
    }

    const cutoffTime = new Date();
    cutoffTime.setHours(cutoffTime.getHours() - hours);

    return events.filter(event => {
      try {
        const eventTime = new Date(event.timestamp);
        return eventTime > cutoffTime;
      } catch {
        return false;
      }
    });
  }

  /**
   * Get critical events
   */
  static getCriticalEvents(events: any[]): any[] {
    if (!Array.isArray(events)) {
      return [];
    }

    return events.filter(event =>
      event.severity === 'critical' || event.severity === 'error'
    );
  }

  /**
   * Filter events by severity
   */
  static filterEventsBySeverity(events: any[], severity: string): any[] {
    if (!Array.isArray(events)) {
      return [];
    }

    return events.filter(event => event.severity === severity);
  }

  /**
   * Generate slot efficiency report
   */
  static generateSlotEfficiencyReport(totalSlots: number, usedSlots: number): {
    utilization: number;
    available: number;
    status: 'optimal' | 'warning' | 'critical';
    recommendation: string;
  } {
    const utilization = TapeUtils.calculateCapacityUtilization(usedSlots, totalSlots);
    const available = Math.max(0, totalSlots - usedSlots);

    let status: 'optimal' | 'warning' | 'critical';
    let recommendation: string;

    if (utilization >= 95) {
      status = 'critical';
      recommendation = 'Immediate capacity expansion required';
    } else if (utilization >= 85) {
      status = 'warning';
      recommendation = 'Plan for capacity expansion';
    } else {
      status = 'optimal';
      recommendation = utilization >= 50 ? 'Monitor capacity trends' : 'Sufficient capacity available';
    }

    return {
      utilization,
      available,
      status,
      recommendation
    };
  }

  /**
   * SHARED DRIVE MAPPING METHODS - Figure 36 Compliant
   * Reusable across all tape library handlers to follow DRY principle
   */

  /**
   * Map LTO domain type according to Figure 36
   * 0(Unknown), 3(LTO2), 4(LTO3), 5(LTO4), 6(LTO5), 7(LTO6), 8(LTO7), 9(LTO8), 10(LTO9), 554(Mixed Types)
   */
  static mapLTODomainType(domainType: string | number | undefined): string {
    const domainMap: Record<string, string> = {
      '0': 'Unknown',
      '3': 'LTO2',
      '4': 'LTO3',
      '5': 'LTO4',
      '6': 'LTO5',
      '7': 'LTO6',
      '8': 'LTO7',
      '9': 'LTO8',
      '10': 'LTO9',
      '554': 'Mixed Types'
    };
    return domainMap[String(domainType || '0')] || 'Unknown';
  }

  /**
   * Map drive sled type according to Figure 36
   * 0(Unknown), 1(Standard), 2(EDLM)
   */
  static mapDriveSledType(sledType: string | number | undefined): string {
    const sledMap: Record<string, string> = {
      '0': 'Unknown',
      '1': 'Standard',
      '2': 'EDLM'
    };
    return sledMap[String(sledType || '0')] || 'Unknown';
  }

  /**
   * Map drive interface type according to Figure 36
   * 0(Unknown), 1(SCSI), 2(Fibre), 3(SAS), 4(SMF)
   */
  static mapDriveInterfaceType(interfaceType: string | number | undefined): string {
    const interfaceMap: Record<string, string> = {
      '0': 'Unknown',
      '1': 'SCSI',
      '2': 'Fibre',
      '3': 'SAS',
      '4': 'SMF'
    };
    return interfaceMap[String(interfaceType || '0')] || 'Unknown';
  }

  /**
   * Map drive mode according to Figure 36
   * 1(Online), 2(Offline)
   */
  static mapDriveMode(mode: string | number | undefined): string {
    const modeMap: Record<string, string> = {
      '1': 'Online',
      '2': 'Offline'
    };
    return modeMap[String(mode || '0')] || 'Unknown';
  }

  /**
   * Map drive state according to Figure 36
   * 1(Varied On), 2(Varied Off), 3(Pending Status Change)
   */
  static mapDriveState(state: string | number | undefined): string {
    const stateMap: Record<string, string> = {
      '1': 'Varied On',
      '2': 'Varied Off',
      '3': 'Pending Status Change'
    };
    return stateMap[String(state || '0')] || 'Unknown';
  }

  /**
   * Map drive status according to Figure 36
   * 0(Unknown), 1(Good/Operational), 2(Failed), 3(Degraded), 4(Not Installed), 5(Initializing), 6(Not Ready), 7(Firmware Updating)
   */
  static mapDriveStatus(status: string | number | undefined): string {
    const statusMap: Record<string, string> = {
      '0': 'Unknown',
      '1': 'Good/Operational',
      '2': 'Failed',
      '3': 'Degraded',
      '4': 'Not Installed',
      '5': 'Initializing',
      '6': 'Not Ready',
      '7': 'Firmware Updating'
    };
    return statusMap[String(status || '0')] || 'Unknown';
  }

  /**
   * Map encryption method according to Figure 36
   * 0(None), 1(AME - Application-Managed), 2(LME - Library-Managed), 4(SME - System-Managed)
   */
  static mapEncryptionMethod(method: string | number | undefined): string {
    const methodMap: Record<string, string> = {
      '0': 'None',
      '1': 'AME (Application-Managed)',
      '2': 'LME (Library-Managed)',
      '4': 'SME (System-Managed)'
    };
    return methodMap[String(method || '0')] || 'None';
  }

  /**
   * Map control path type according to Figure 36
   * 1(None), 2(Standard/CP), 3(Basic/CPF), 4(Advanced/ACPF), 5(Multi Control Path), 6(Advanced Control Path IBM)
   */
  static mapControlPathType(type: string | number | undefined): string {
    const typeMap: Record<string, string> = {
      '1': 'None',
      '2': 'Standard/CP',
      '3': 'Basic/CPF',
      '4': 'Advanced/ACPF',
      '5': 'Multi Control Path',
      '6': 'Advanced Control Path IBM'
    };
    return typeMap[String(type || '1')] || 'None';
  }

  /**
   * Map data path type according to Figure 36
   * 1(Standard), 2(Basic failover - NPIV), 3(Advanced failover), 4(MultiPath)
   */
  static mapDataPathType(dataPath: string | number | undefined): string {
    const dataPathMap: Record<string, string> = {
      '1': 'Standard',
      '2': 'Basic failover (NPIV)',
      '3': 'Advanced failover',
      '4': 'MultiPath'
    };
    return dataPathMap[String(dataPath || '1')] || 'Standard';
  }

  /**
   * Check if drive is operational according to Figure 36
   * mode=1 (Online) && state=1 (Varied On) && status=1 (Good/Operational)
   */
  static isDriveOperational(drive: any): boolean {
    return String(drive.mode) === '1' &&
      String(drive.state) === '1' &&
      String(drive.status) === '1';
  }

  /**
   * Map overall drive status for summary
   */
  static mapOverallDriveStatus(drive: any): string {
    if (TapeUtils.isDriveOperational(drive)) return 'ok';
    if (String(drive.mode) === '2') return 'offline';
    if (String(drive.state) === '2') return 'varied_off';
    if (String(drive.status) === '2') return 'failed';
    if (String(drive.status) === '3') return 'degraded';
    if (String(drive.status) === '4') return 'not_installed';
    if (String(drive.status) === '5') return 'initializing';
    if (String(drive.status) === '6') return 'not_ready';
    if (String(drive.status) === '7') return 'updating';
    return 'unknown';
  }

  /**
   * Check if drive encryption is enabled
   */
  static isDriveEncrypted(drive: any): boolean {
    if (typeof drive.settings?.encryption === 'object' && drive.settings.encryption?.method) {
      return String(drive.settings.encryption.method) !== '0';
    }
    return false;
  }

  /**
   * Format coordinate according to Figure 29 specification
   * Supports both simple (F1R1C11R2) and detailed (F1R1S2C11R2) formats
   */
  static formatCoordinate(coordinate: any): string {
    if (!coordinate) return 'Unknown';

    const { section, column, row } = coordinate;

    // Magazine side for i6 system
    let side = '';
    if (column >= 1 && column <= 6) {
      side = `Left Magazine Col ${column}`;
    } else if (column >= 7 && column <= 12) {
      side = `Right Magazine Col ${column - 6}`;
    } else if (column === 13) {
      side = 'Center Drive Bay';
    } else {
      side = `Column ${column}`;
    }

    // Height description
    let level = '';
    if (section === 0) {
      level = 'Main Level';
    } else if (section > 0) {
      level = `Level +${section}`;
    } else {
      level = `Level ${section}`;
    }

    return `${side}, Row ${row}, ${level}`;
  }

  /**
   * Map coordinate type according to Figure 29
   * 0(N/A), 1(Robot), 2(Storage), 3(IE), 4(Drive), 5(XIE), 6(Cleaning)
   */
  static mapCoordinateType(type: string | number): string {
    const typeMap: Record<string, string> = {
      '0': 'N/A',
      '1': 'Robot',
      '2': 'Storage',
      '3': 'IE',
      '4': 'Drive',
      '5': 'XIE',
      '6': 'Cleaning'
    };
    return typeMap[String(type)] || 'Unknown';
  }
}