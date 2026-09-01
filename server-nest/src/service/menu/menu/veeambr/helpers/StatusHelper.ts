/**
 * Helper class for handling VeeamBR status-related operations
 * Converts status strings to normalized values and CSS classes for colored display
 */
export class StatusHelper {
  /**
   * Converts status string to normalized status value
   * Used for bgStatus in table cells to show colored indicators
   * @param status Status string from API/JSON data
   * @returns Normalized status string (ok, warning, error, unknown, ignored)
   */
  static getStatus(status: string | undefined): string {
    if (!status) return 'unknown';

    const lowerStatus = status.toLowerCase();

    switch (lowerStatus) {
      // Success states -> green
      case 'ok':
      case 'success':
      case 'healthy':
      case 'connected':
      case 'online':
      case 'resolved':
      case 'remediated':
        return 'ok';

      // Warning states -> orange
      case 'warning':
        return 'warning';

      // Error states -> red
      case 'error':
      case 'critical':
      case 'failed':
      case 'notresponding':
      case 'offline':
        return 'error';

      // Information states -> blue/gray
      case 'information':
      case 'acknowledged':
      case 'ignored':
      case 'info':
        return 'ignored';

      // Unknown states
      case 'unknown':
      default:
        return 'unknown';
    }
  }

  /**
   * Get display label for status
   * @param status Status string
   * @returns Human readable status label
   */
  static getStatusLabel(status: string | undefined): string {
    if (!status) return 'Unknown';

    const lowerStatus = status.toLowerCase();

    switch (lowerStatus) {
      case 'ok':
      case 'success':
      case 'healthy':
        return 'OK';
      case 'warning':
        return 'Warning';
      case 'error':
      case 'critical':
      case 'failed':
        return 'Error';
      case 'information':
      case 'info':
        return 'Information';
      default:
        return status.charAt(0).toUpperCase() + status.slice(1);
    }
  }

  /**
   * Parse component type from item_id
   * item_id format: deviceId_type_uuid (e.g. "094ecd3b..._job_77fcfb5d...")
   * @param itemId Full item ID
   * @returns Component type (job, repository, proxy, managedserver, backup, device)
   */
  static getComponentType(itemId: string): string {
    if (!itemId) return 'unknown';

    // Check for specific component types in item_id
    if (itemId.includes('_job_')) return 'job';
    if (itemId.includes('_objectstorage_')) return 'objectstorage';
    if (itemId.includes('_scaleoutrepository_')) return 'scaleoutrepository';
    if (itemId.includes('_repository_')) return 'repository';
    if (itemId.includes('_proxy_')) return 'proxy';
    if (itemId.includes('_managedserver_')) return 'managedserver';
    if (itemId.includes('_backup_')) return 'backup';

    // If no underscore with type, it's device-level health
    if (!itemId.includes('_')) return 'device';

    // Check if it's just deviceId (UUID format without type suffix)
    const parts = itemId.split('_');
    if (parts.length === 1) return 'device';

    return 'unknown';
  }

  /**
   * Extract device ID from item_id
   * @param itemId Full item ID (e.g. "094ecd3b..._job_77fcfb5d...")
   * @returns Device ID (first part before first underscore with type)
   */
  static getDeviceId(itemId: string): string {
    if (!itemId) return '';

    // Device ID is the first UUID part
    const parts = itemId.split('_');
    return parts[0];
  }

  /**
   * Check if health status item represents overall device health
   * @param item Health status item from JSON
   * @returns True if this is device-level health summary
   */
  static isDeviceHealth(item: { item_id: string; name?: string; label?: string }): boolean {
    if (!item.item_id) return false;

    // Device health has item_id equal to just the device UUID
    // or name/label indicates it's device health
    const hasTypeMarker = item.item_id.includes('_job_') ||
      item.item_id.includes('_repository_') ||
      item.item_id.includes('_proxy_') ||
      item.item_id.includes('_managedserver_') ||
      item.item_id.includes('_backup_');

    if (!hasTypeMarker) {
      // Additional check - device health typically has "Device Health" name
      if (item.name === 'Device Health' || item.label === 'VeeamBR') {
        return true;
      }
      // If item_id is just UUID without type markers, it's device health
      return !item.item_id.includes('_');
    }

    return false;
  }
}
