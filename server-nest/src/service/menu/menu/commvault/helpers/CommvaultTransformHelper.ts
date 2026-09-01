import { UNIT } from '@xormon/common/constants/subsystemMetricsResponse.constants';

/**
 * Helper for transforming raw string properties to typed objects
 */
export class CommvaultTransformHelper {
  /**
   * Transform raw properties to typed object based on configSchema
   * @param itemId - Item ID
   * @param props - Raw properties (all strings)
   * @param configSchema - Configuration schema from Backup.ts
   * @returns Typed object
   */
  static transform<T = any>(
    itemId: string,
    props: Record<string, string>,
    configSchema: Record<string, any>
  ): T {
    const result: any = { item_id: itemId };

    // Iterate over config schema to determine types
    for (const [key, config] of Object.entries(configSchema)) {
      const rawValue = props[key];

      if (rawValue === undefined || rawValue === null || rawValue === '') {
        result[key] = null;
        continue;
      }

      // Determine type and transform
      if (config.number === true || config.unit === UNIT.bytes || config.unit === UNIT.timestamp) {
        result[key] = this.parseNumber(rawValue);
      } else if (config.trim === true || config.trim === undefined) {
        result[key] = this.trimString(rawValue);
      } else {
        result[key] = rawValue;
      }
    }

    return result as T;
  }

  /**
   * Parse string to number
   * @param value - String value
   * @returns Number or null
   */
  static parseNumber(value: string | number | null | undefined): number | null {
    if (value === null || value === undefined || value === '') return null;
    const num = typeof value === 'number' ? value : parseFloat(value);
    return isNaN(num) ? null : num;
  }

  /**
   * Parse string to boolean
   * @param value - String value (e.g., 'true', 'false', '1', '0', 'yes', 'no')
   * @returns Boolean or null
   */
  static parseBoolean(value: string | boolean | null | undefined): boolean | null {
    if (value === null || value === undefined || value === '') return null;
    if (typeof value === 'boolean') return value;

    const lower = String(value).toLowerCase();
    if (lower === 'true' || lower === '1' || lower === 'yes') return true;
    if (lower === 'false' || lower === '0' || lower === 'no') return false;

    return null;
  }

  /**
   * Trim string
   * @param value - String value
   * @returns Trimmed string or null
   */
  static trimString(value: string | null | undefined): string | null {
    if (value === null || value === undefined) return null;
    return String(value).trim();
  }

  /**
   * Format compression ratio (e.g., 2.5 -> "2.5:1")
   * @param ratio - Compression ratio
   * @returns Formatted string
   */
  static formatCompressionRatio(ratio: number | null): string {
    if (ratio === null || ratio === undefined) return 'N/A';
    return `${ratio.toFixed(2)}:1`;
  }

  /**
   * Format deduplication savings percentage
   * @param percent - Percentage value
   * @returns Formatted string
   */
  static formatDeduplicationSavings(percent: number | string | null): string {
    if (percent === null || percent === undefined) return 'N/A';
    const num = typeof percent === 'number' ? percent : parseFloat(percent);
    if (isNaN(num)) return 'N/A';
    return `${num.toFixed(2)}%`;
  }

  /**
   * Format boolean to Yes/No string
   * @param value - Boolean or string value ('true', 'false', '1', '0', etc.)
   * @returns 'Yes' or 'No'
   */
  static booleanToYesNo(value: boolean | string | null | undefined): string {
    const bool = this.parseBoolean(value);
    if (bool === null || bool === undefined) return 'N/A';
    return bool ? 'Yes' : 'No';
  }

  /**
   * Format read status boolean to Read/Unread string
   * @param value - Boolean or string value
   * @returns 'Read' or 'Unread'
   */
  static formatReadStatus(value: boolean | string | null | undefined): string {
    const bool = this.parseBoolean(value);
    if (bool === null || bool === undefined) return 'N/A';
    return bool ? 'Read' : 'Unread';
  }

  /**
   * Format pin status boolean to Pinned/Unpinned string
   * @param value - Boolean or string value
   * @returns 'Pinned' or 'Unpinned'
   */
  static formatPinStatus(value: boolean | string | null | undefined): string {
    const bool = this.parseBoolean(value);
    if (bool === null || bool === undefined) return 'N/A';
    return bool ? 'Pinned' : 'Unpinned';
  }

  /**
   * Format library type number to descriptive string
   * @param value - Library type number (1, 3, 4, 9, etc.)
   * @returns Library type description
   */
  static formatLibraryType(value: number | string | null | undefined): string {
    const num = this.parseNumber(value);
    if (num === null || num === undefined) return 'Unknown';

    switch (num) {
      case 1:
        return 'Tape';
      case 3:
        return 'Disk/Cloud';
      case 4:
        return 'Stand Alone Library';
      case 9:
        return 'Unknown'; // 9 is also mentioned in the requirement
      default:
        return 'Unknown';
    }
  }
}

