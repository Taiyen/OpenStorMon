/**
 * Byte Parser Utility for VeeamBR
 * Parses and converts byte values
 */

export class ByteParser {
  // Unit multipliers (base 1024)
  private static readonly UNITS: Record<string, number> = {
    'B': 1,
    'BYTE': 1,
    'BYTES': 1,
    'KB': 1024,
    'KILOBYTE': 1024,
    'KILOBYTES': 1024,
    'MB': 1024 * 1024,
    'MEGABYTE': 1024 * 1024,
    'MEGABYTES': 1024 * 1024,
    'GB': 1024 * 1024 * 1024,
    'GIGABYTE': 1024 * 1024 * 1024,
    'GIGABYTES': 1024 * 1024 * 1024,
    'TB': 1024 * 1024 * 1024 * 1024,
    'TERABYTE': 1024 * 1024 * 1024 * 1024,
    'TERABYTES': 1024 * 1024 * 1024 * 1024,
    'PB': 1024 * 1024 * 1024 * 1024 * 1024,
    'PETABYTE': 1024 * 1024 * 1024 * 1024 * 1024,
    'PETABYTES': 1024 * 1024 * 1024 * 1024 * 1024
  };

  /**
   * Convert GB to bytes
   */
  static gbToBytes(gb: number | null | undefined): number {
    if (gb === null || gb === undefined || isNaN(gb)) return 0;
    return gb * this.UNITS['GB'];
  }

  /**
   * Convert bytes to GB
   */
  static bytesToGb(bytes: number | null | undefined): number {
    if (bytes === null || bytes === undefined || isNaN(bytes)) return 0;
    return bytes / this.UNITS['GB'];
  }

  /**
   * Convert bytes to TB
   */
  static bytesToTb(bytes: number | null | undefined): number {
    if (bytes === null || bytes === undefined || isNaN(bytes)) return 0;
    return bytes / this.UNITS['TB'];
  }

  /**
   * Calculate percentage
   */
  static calculatePercentage(used: number, total: number): number {
    if (!total || total === 0) return 0;
    return Math.round((used / total) * 10000) / 100; // 2 decimal places
  }

  /**
   * Parse bytes from string with unit (e.g., "42.18 GB", "12.00 MB")
   * Returns bytes as number, or null if parsing fails
   */
  static parseBytes(input: string | null | undefined): number | null {
    if (!input) return null;

    try {
      const cleaned = input.replace(/\s+/g, ' ').trim();
      if (!cleaned) return null;

      const match = cleaned.match(/^([\d.]+)\s*([A-Z]+)/i);
      if (!match) return null;

      const value = parseFloat(match[1]);
      const unit = match[2].toUpperCase();

      if (isNaN(value)) return null;

      const multiplier = this.UNITS[unit];
      if (multiplier === undefined) {
        console.warn(`[ByteParser] Unknown unit: ${unit} in "${input}"`);
        return null;
      }

      return value * multiplier;
    } catch (error) {
      console.error(`[ByteParser] Error parsing "${input}":`, error);
      return null;
    }
  }

  /**
   * Format bytes to human-readable string
   */
  static formatBytes(bytes: number | null | undefined): string {
    if (bytes === null || bytes === undefined || isNaN(bytes)) return '0 B';

    const units = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'];
    let unitIndex = 0;
    let value = bytes;

    while (value >= 1024 && unitIndex < units.length - 1) {
      value /= 1024;
      unitIndex++;
    }

    return `${value.toFixed(2)} ${units[unitIndex]}`;
  }

  /**
   * Safe number parsing
   */
  static safeNumber(value: any, defaultValue: number = 0): number {
    if (value === null || value === undefined) return defaultValue;
    const num = Number(value);
    return isNaN(num) ? defaultValue : num;
  }

  /**
   * Parse Veeam duration string "HH:MM:SS" or "D.HH:MM:SS" to seconds
   * Examples: "00:26:04" -> 1564, "1.02:30:00" -> 95400
   */
  static parseDurationToSeconds(duration: string | null | undefined): number {
    if (!duration) return 0;

    try {
      // Handle "D.HH:MM:SS" format (days prefix)
      let days = 0;
      let timePart = duration;

      const dotIndex = duration.indexOf('.');
      if (dotIndex > 0 && duration.indexOf(':') > dotIndex) {
        days = parseInt(duration.substring(0, dotIndex), 10) || 0;
        timePart = duration.substring(dotIndex + 1);
      }

      const parts = timePart.split(':');
      if (parts.length < 2) return 0;

      const hours = parseInt(parts[0], 10) || 0;
      const minutes = parseInt(parts[1], 10) || 0;
      const seconds = parseInt(parts[2], 10) || 0;

      return (days * 86400) + (hours * 3600) + (minutes * 60) + seconds;
    } catch {
      return 0;
    }
  }

  /**
   * Parse Veeam processing rate string to bytes per second
   * Examples: "18.3 MB/s" -> 19189965, "1.2 GB/s" -> 1288490188
   */
  static parseProcessingRate(rate: string | null | undefined): number {
    if (!rate) return 0;

    try {
      // Match pattern like "18.3 MB/s" or "1.2 GB/s"
      const match = rate.match(/^([\d.]+)\s*([A-Z]+)\/s/i);
      if (!match) return 0;

      const value = parseFloat(match[1]);
      const unit = match[2].toUpperCase();

      if (isNaN(value)) return 0;

      const multiplier = this.UNITS[unit];
      if (multiplier === undefined) return 0;

      return Math.round(value * multiplier);
    } catch {
      return 0;
    }
  }

  /**
   * Map Veeam bottleneck type string to numeric code for metrics storage
   */
  static bottleneckToCode(bottleneck: string | null | undefined): number {
    if (!bottleneck) return 0;

    const map: Record<string, number> = {
      'NotDefined': 0,
      'None': 1,
      'Throttling': 2,
      'SourceProxy': 3,
      'SourceNetwork': 4,
      'SourceWan': 5,
      'TargetProxy': 6,
      'TargetNetwork': 7,
      'TargetWan': 8,
      'Source': 9,
      'Proxy': 10,
      'Network': 11,
      'Target': 12,
      'TargetDisk': 13
    };

    return map[bottleneck] ?? 0;
  }
}
