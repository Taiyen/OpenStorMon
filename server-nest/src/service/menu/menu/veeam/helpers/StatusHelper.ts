import { ServerWithDevice } from '../constants/types';
import { ObjectItem } from '@xormon/entity/objectItem.entity';

export enum JobStatusEnum {
  Unknown = 0,
  None = 1,
  Success = 2,
  Warning = 3,
  Failed = 4,
  Running = 5
}
/**
 * Helper class for handling status-related operations
 */
export class StatusHelper {
  /**
   * Converts a status string to its corresponding enum value
   * @param status Status string to convert
   * @returns JobStatusEnum value
   */
  static getStatusEnum(status: string): JobStatusEnum {
    if (!status) {
      return JobStatusEnum.Unknown;
    }

    // Convert to lowercase for case-insensitive comparison
    const lowerStatus = status.toLowerCase();

    if (lowerStatus.includes('success')) {
      return JobStatusEnum.Success;
    } else if (lowerStatus.includes('warning')) {
      return JobStatusEnum.Warning;
    } else if (lowerStatus.includes('failed') || lowerStatus.includes('error')) {
      return JobStatusEnum.Failed;
    } else if (lowerStatus.includes('running')) {
      return JobStatusEnum.Running;
    } else if (lowerStatus.includes('none')) {
      return JobStatusEnum.None;
    } else {
      return JobStatusEnum.Unknown;
    }
  }

  /**
  * Converts status string to a formatted status string
  * @param status Status string to convert
  * @returns Formatted status string
  */
  getStatus(status: string | undefined): string {
    if (!status) return 'unknown';

    switch (status.toLowerCase()) {
      case 'error':
      case 'critical':
      case 'notresponding': // server enum state
        return 'error';
      case 'warning':
        return 'warning';
      case 'success':
      case 'ok':
      case 'resolved':
      case 'remediated':
      case 'connected': // server enum state
      case 'healthy':
        return 'ok';
      case 'information':
      case 'acknowledged':
      case 'ignored':
        return 'ignored';
      case 'unknown': // server enum state
        return 'unknown';
      default:
        return 'undefined';
    }
  }
  /**
   * Gets the CSS class for a given status
   * @param status Status string or enum value
   * @returns CSS class name
   */
  static getStatusClass(status: string | JobStatusEnum): string {
    let statusEnum: JobStatusEnum;

    if (typeof status === 'string') {
      statusEnum = this.getStatusEnum(status);
    } else {
      statusEnum = status;
    }

    switch (statusEnum) {
      case JobStatusEnum.Success:
        return 'success';
      case JobStatusEnum.Warning:
        return 'warning';
      case JobStatusEnum.Failed:
        return 'error';
      case JobStatusEnum.Running:
        return 'running';
      case JobStatusEnum.None:
        return 'none';
      case JobStatusEnum.Unknown:
      default:
        return 'unknown';
    }
  }

  /**
  * Type guard to check if a server object has device information
  * @param server Server object to check
  * @returns True if the server has device information
  */
  isServerWithDevice(server: ObjectItem | ServerWithDevice): server is ServerWithDevice {
    return 'device' in server && 'device_item_id' in server;
  }
}