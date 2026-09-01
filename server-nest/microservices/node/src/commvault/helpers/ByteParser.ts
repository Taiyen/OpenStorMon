/**
 * Byte Parser Utility
 * Parses byte values from various string formats with units
 *
 * Handles formats like:
 * - "42.18 GB/Hr"
 * - "                                 12.00 MB"
 * - "0.00 Bytes"
 * - "158.00 GB"
 * - "3.01 GB/H"
 * - "47.96 GB/Hr"
 *
 * Supports units (both short and full names):
 * - Bytes: B, BYTE, BYTES
 * - Kilobytes: KB, KILOBYTE, KILOBYTES
 * - Megabytes: MB, MEGABYTE, MEGABYTES
 * - Gigabytes: GB, GIGABYTE, GIGABYTES
 * - Terabytes: TB, TERABYTE, TERABYTES
 * - Petabytes: PB, PETABYTE, PETABYTES
 *
 * Handles whitespace, newlines, and various separators
 */

export class ByteParser {
  // Unit multipliers (base 1024 for consistency with system)
  // Supports both short (B, KB, MB...) and full names (BYTES, KILOBYTES, MEGABYTES...)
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
   * Parse bytes from string with unit (e.g., "42.18 GB", "12.00 MB")
   * Returns bytes as number, or null if parsing fails
   */
  static parseBytes(input: string | null | undefined): number | null {
    if (!input) return null;

    try {
      // Clean up the input: trim whitespace and newlines
      const cleaned = input.replace(/\s+/g, ' ').trim();
      if (!cleaned) return null;

      // Match pattern: number + optional space + unit
      // Examples: "42.18GB", "12.00 MB", "158 GB"
      const match = cleaned.match(/^([\d.]+)\s*([A-Z]+)/i);
      if (!match) return null;

      const value = parseFloat(match[1]);
      const unit = match[2].toUpperCase();

      if (isNaN(value)) return null;

      // Find unit multiplier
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
   * Parse throughput from string with unit per hour (e.g., "42.18 GB/Hr", "3.01 GB/H")
   * Returns bytes per second, or null if parsing fails
   */
  static parseThroughputPerHour(input: string | null | undefined): number | null {
    if (!input) return null;

    try {
      // Clean up the input: trim whitespace and newlines
      const cleaned = input.replace(/\s+/g, ' ').trim();
      if (!cleaned) return null;

      // Match pattern: number + optional space + unit + /Hr or /H
      // Examples: "42.18GB/Hr", "12.00 MB/H", "158 GB/Hr"
      const match = cleaned.match(/^([\d.]+)\s*([A-Z]+)\/H(?:r)?/i);
      if (!match) return null;

      const value = parseFloat(match[1]);
      const unit = match[2].toUpperCase();

      if (isNaN(value)) return null;

      // Find unit multiplier
      const multiplier = this.UNITS[unit];
      if (multiplier === undefined) {
        console.warn(`[ByteParser] Unknown unit: ${unit} in "${input}"`);
        return null;
      }

      // Convert from bytes/hour to bytes/second
      const bytesPerHour = value * multiplier;
      const bytesPerSecond = bytesPerHour / 3600;

      return bytesPerSecond;
    } catch (error) {
      console.error(`[ByteParser] Error parsing throughput "${input}":`, error);
      return null;
    }
  }

  /**
   * Parse throughput from string with unit per hour and return as TB/h
   * (e.g., "42.18 GB/Hr" → 0.0412 TB/h, "3.01 TB/H" → 3.01 TB/h)
   * Returns terabytes per hour, or null if parsing fails
   */
  static parseThroughputPerHourAsTB(input: string | null | undefined): number | null {
    if (!input) return null;

    try {
      // Clean up the input: trim whitespace and newlines
      const cleaned = input.replace(/\s+/g, ' ').trim();
      if (!cleaned) return null;

      // Match pattern: number + optional space + unit + /Hr or /H
      // Examples: "42.18GB/Hr", "12.00 MB/H", "158 GB/Hr"
      const match = cleaned.match(/^([\d.]+)\s*([A-Z]+)\/H(?:r)?/i);
      if (!match) return null;

      const value = parseFloat(match[1]);
      const unit = match[2].toUpperCase();

      if (isNaN(value)) return null;

      // Find unit multiplier
      const multiplier = this.UNITS[unit];
      if (multiplier === undefined) {
        console.warn(`[ByteParser] Unknown unit: ${unit} in "${input}"`);
        return null;
      }

      // Convert to bytes per hour
      const bytesPerHour = value * multiplier;

      // Convert to TB per hour (1 TB = 1024^4 bytes)
      const tbPerHour = bytesPerHour / this.UNITS['TB'];

      return tbPerHour;
    } catch (error) {
      console.error(`[ByteParser] Error parsing throughput as TB/h "${input}":`, error);
      return null;
    }
  }

  /**
   * Parse bytes from string with unit and return as TB
   * (e.g., "12.00 MB" → 0.0000114 TB, "1.5 TB" → 1.5 TB)
   * Returns terabytes, or null if parsing fails
   */
  static parseBytesAsTB(input: string | null | undefined): number | null {
    if (!input) return null;

    try {
      // Parse to bytes first
      const bytes = this.parseBytes(input);
      if (bytes === null) return null;

      // Convert to TB (1 TB = 1024^4 bytes)
      const tb = bytes / this.UNITS['TB'];

      return tb;
    } catch (error) {
      console.error(`[ByteParser] Error parsing as TB "${input}":`, error);
      return null;
    }
  }

  /**
   * Parse capacity value that can be in bytes or with unit
   * Handles both numeric values and string values with units
   */
  static parseCapacity(input: string | number | null | undefined): number | null {
    if (input === null || input === undefined) return null;

    // If already a number, return as is (assuming bytes)
    if (typeof input === 'number') {
      return input;
    }

    // If string, try to parse with unit
    return this.parseBytes(input);
  }
}

