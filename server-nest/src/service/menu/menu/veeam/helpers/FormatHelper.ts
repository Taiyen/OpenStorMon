/**
 * Helper class for formatting values - time, sizes, etc.
 */
export class FormatHelper {
  /**
   * Format seconds to HH:MM:SS time format
   * @param seconds Number of seconds
   * @returns Formatted time string in format 01:23:45
   */
  static formatSecondsToHHMMSS(seconds: number): string {
    if (!seconds || typeof seconds !== 'number') {
      return '00:00:00';
    }

    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const remainingSeconds = Math.floor(seconds % 60);

    const pad = (num: number): string => num.toString().padStart(2, '0');

    return `${pad(hours)}:${pad(minutes)}:${pad(remainingSeconds)}`;
  }

  /**
   * Format seconds to human readable format with units (e.g. 1h 23m 45s)
   * @param seconds Number of seconds
   * @returns Formatted time string with units
   */
  static formatDuration(seconds: number): string {
    if (!seconds || typeof seconds !== 'number') {
      return '0s';
    }

    const parts: string[] = [];
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const remainingSeconds = Math.floor(seconds % 60);

    if (hours > 0) {
      parts.push(`${hours}h`);
    }
    if (minutes > 0) {
      parts.push(`${minutes}m`);
    }
    if (remainingSeconds > 0) {
      parts.push(`${remainingSeconds}s`);
    }

    return parts.join(' ') || '0s';
  }

  /**
   * Format duration value which might be already formatted or might be in seconds
   * @param duration Duration value as string or number
   * @returns Formatted duration string
   */
  static formatDurationValue(duration: string | number): string {
    if (typeof duration === 'number') {
      return this.formatSecondsToHHMMSS(duration);
    }

    // Check if duration is already in HH:MM:SS format or similar
    if (typeof duration === 'string' && /^\d+:\d+:\d+$/.test(duration)) {
      return duration;
    }

    // Check if duration is in seconds (e.g. "1234s")
    if (typeof duration === 'string' && /^(\d+)s$/.test(duration)) {
      const seconds = parseInt(duration.replace('s', ''));
      return this.formatSecondsToHHMMSS(seconds);
    }

    return duration || 'N/A';
  }

  /**
   * Format bytes to human-readable string
   * @param bytes Number of bytes
   * @param decimals Number of decimal places
   * @returns Formatted string (e.g. "1.23 GB")
   */
  static formatBytes(bytes: number, decimals: number = 2): string {
    if (bytes === 0) return '0 Bytes';

    const k = 1024;
    const dm = decimals < 0 ? 0 : decimals;
    const sizes = ['Bytes', 'KB', 'MB', 'GB', 'TB', 'PB', 'EB', 'ZB', 'YB'];

    const i = Math.floor(Math.log(bytes) / Math.log(k));

    return parseFloat((bytes / Math.pow(k, i)).toFixed(dm)) + ' ' + sizes[i];
  }

  /**
   * Convert bytes to gigabytes with specified precision
   * @param bytes Number of bytes
   * @param precision Number of decimal places
   * @returns Number of GB
   */
  static bytesToGB(bytes: number, precision: number = 2): number {
    return parseFloat((bytes / (1024 * 1024 * 1024)).toFixed(precision));
  }

  /**
   * Convert date string to timestamp in seconds
   * @param date Date string
   * @returns Timestamp in seconds or null if date is invalid
   */
  static dateToTimestamp(date: string | undefined): number | null {
    if (!date) return null;
    return new Date(date).getTime() / 1000;
  }
}