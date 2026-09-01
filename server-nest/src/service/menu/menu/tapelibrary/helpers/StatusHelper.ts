export class TapeLibraryStatusHelper {
  /**
   * Maps internal status codes to user-friendly status descriptions
   */
  static getStatusDescription(status: string): string {
    const statusMap: Record<string, string> = {
      'online': 'Online',
      'offline': 'Offline',
      'error': 'Error',
      'maintenance': 'Maintenance',
      'healthy': 'Healthy',
      'warning': 'Warning',
      'critical': 'Critical',
      'unknown': 'Unknown',
      'available': 'Available',
      'mounted': 'Mounted',
      'expired': 'Expired'
    };

    return statusMap[status] || 'Unknown';
  }

  /**
   * Maps status to CSS class for styling
   */
  static getStatusClass(status: string): string {
    const classMap: Record<string, string> = {
      'online': 'status-ok',
      'healthy': 'status-ok',
      'available': 'status-ok',
      'warning': 'status-warning',
      'maintenance': 'status-warning',
      'offline': 'status-error',
      'error': 'status-error',
      'critical': 'status-error',
      'expired': 'status-error',
      'unknown': 'status-unknown'
    };

    return classMap[status] || 'status-unknown';
  }

  /**
   * Calculates overall health status from multiple component statuses
   */
  static calculateOverallStatus(statuses: string[]): string {
    if (statuses.includes('critical') || statuses.includes('error')) {
      return 'critical';
    }
    if (statuses.includes('warning')) {
      return 'warning';
    }
    if (statuses.includes('offline')) {
      return 'offline';
    }
    if (statuses.every(status => status === 'online' || status === 'healthy')) {
      return 'healthy';
    }
    return 'unknown';
  }

  /**
   * Formats component position for display
   */
  static formatPosition(position: string, type: string): string {
    const typeMap: Record<string, string> = {
      'frame': 'Frame',
      'slot': 'Slot',
      'drive': 'Drive',
      'ioStation': 'I/O Station',
      'powerSupply': 'Power Supply',
      'ethernetPort': 'Ethernet Port'
    };

    const prefix = typeMap[type] || type;
    return `${prefix} ${position}`;
  }
}