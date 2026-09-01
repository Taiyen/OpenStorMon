/**
 * Transform Helper for VeeamBR data transformations
 * Contains static methods for transforming raw data to display-friendly formats
 */
export class VeeamBRTransformHelper {
  /**
   * Convert boolean to Yes/No
   * @param value - Boolean value
   * @returns "Yes" or "No"
   */
  static booleanToYesNo(value: any): string {
    if (value === null || value === undefined) return 'N/A';
    if (typeof value === 'boolean') return value ? 'Yes' : 'No';
    if (typeof value === 'string') {
      const lower = value.toLowerCase();
      if (lower === 'true' || lower === '1' || lower === 'yes') return 'Yes';
      if (lower === 'false' || lower === '0' || lower === 'no') return 'No';
    }
    if (typeof value === 'number') return value === 1 ? 'Yes' : 'No';
    return 'N/A';
  }

  /**
   * Convert timestamp to date string
   * @param value - Unix timestamp (seconds or milliseconds)
   * @returns Formatted date string
   */
  static timestampToDate(value: any): string {
    if (!value) return 'N/A';
    const timestamp = typeof value === 'string' ? parseInt(value, 10) : value;
    if (isNaN(timestamp)) return 'N/A';
    
    // If timestamp is in seconds, convert to milliseconds
    const ms = timestamp < 10000000000 ? timestamp * 1000 : timestamp;
    const date = new Date(ms);
    
    return date.toLocaleString('en-GB', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit'
    });
  }

  /**
   * Convert bytes to human-readable format
   * @param value - Bytes
   * @returns Formatted size string (e.g., "1.5 GB")
   */
  static bytesToSize(value: any): string {
    if (!value || value === 0) return '0 B';
    const bytes = typeof value === 'string' ? parseFloat(value) : value;
    if (isNaN(bytes)) return 'N/A';

    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    
    return `${parseFloat((bytes / Math.pow(k, i)).toFixed(2))} ${sizes[i]}`;
  }

  /**
   * Convert seconds to duration (HH:MM:SS)
   * @param value - Seconds
   * @returns Formatted duration string
   */
  static secondsToDuration(value: any): string {
    if (!value || value === 0) return '00:00:00';
    const seconds = typeof value === 'string' ? parseInt(value, 10) : value;
    if (isNaN(seconds)) return 'N/A';

    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const secs = seconds % 60;

    return `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  }
}
