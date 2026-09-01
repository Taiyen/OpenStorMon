/**
 * IBM TS2900 Status Mapper
 * Maps TS2900-specific status codes to normalized status levels
 */

import { BaseStatusMapper, StatusMappingConfig } from '../tape-core/base/BaseStatusMapper';

export class TS2900StatusMapper extends BaseStatusMapper {

  /**
   * Library/Device status mappings
   * Based on IBM 3572-TL (TS2900) controller status codes
   */
  protected getLibraryStatusMappings(): StatusMappingConfig {
    return {
      'ok': {
        normalizedStatus: 'ok',
        severity: 'ok',
        description: 'Library is operating normally',
        requiresAttention: false
      },
      'normal': {
        normalizedStatus: 'ok',
        severity: 'ok',
        description: 'Library is operating normally',
        requiresAttention: false
      },
      'warning': {
        normalizedStatus: 'warning',
        severity: 'warning',
        description: 'Library has warnings',
        requiresAttention: true
      },
      'degraded': {
        normalizedStatus: 'warning',
        severity: 'warning',
        description: 'Library is operating in degraded mode',
        requiresAttention: true
      },
      'error': {
        normalizedStatus: 'error',
        severity: 'error',
        description: 'Library has errors',
        requiresAttention: true
      },
      'failed': {
        normalizedStatus: 'critical',
        severity: 'critical',
        description: 'Library has failed',
        requiresAttention: true
      },
      'offline': {
        normalizedStatus: 'error',
        severity: 'error',
        description: 'Library is offline',
        requiresAttention: true
      },
      'unknown': {
        normalizedStatus: 'unknown',
        severity: 'unknown',
        description: 'Library status is unknown',
        requiresAttention: true
      }
    };
  }

  /**
   * Drive status mappings
   * Based on IBM 3572-TL (TS2900) drive state codes
   * State codes: 1=loaded, 2=empty, 3=loading, 4=unloading, 5=busy, 6=error
   */
  protected getDriveStatusMappings(): StatusMappingConfig {
    return {
      'ok': {
        normalizedStatus: 'ok',
        severity: 'ok',
        description: 'Drive is operating normally',
        requiresAttention: false
      },
      'ready': {
        normalizedStatus: 'ok',
        severity: 'ok',
        description: 'Drive is ready',
        requiresAttention: false
      },
      'empty': {
        normalizedStatus: 'ok',
        severity: 'ok',
        description: 'Drive is empty',
        requiresAttention: false
      },
      'loaded': {
        normalizedStatus: 'ok',
        severity: 'ok',
        description: 'Drive is loaded with media',
        requiresAttention: false
      },
      'loading': {
        normalizedStatus: 'ok',
        severity: 'info',
        description: 'Drive is loading media',
        requiresAttention: false
      },
      'unloading': {
        normalizedStatus: 'ok',
        severity: 'info',
        description: 'Drive is unloading media',
        requiresAttention: false
      },
      'busy': {
        normalizedStatus: 'ok',
        severity: 'info',
        description: 'Drive is busy',
        requiresAttention: false
      },
      'reading': {
        normalizedStatus: 'ok',
        severity: 'info',
        description: 'Drive is reading',
        requiresAttention: false
      },
      'writing': {
        normalizedStatus: 'ok',
        severity: 'info',
        description: 'Drive is writing',
        requiresAttention: false
      },
      'rewinding': {
        normalizedStatus: 'ok',
        severity: 'info',
        description: 'Drive is rewinding',
        requiresAttention: false
      },
      'locating': {
        normalizedStatus: 'ok',
        severity: 'info',
        description: 'Drive is locating',
        requiresAttention: false
      },
      'cleaning': {
        normalizedStatus: 'ok',
        severity: 'info',
        description: 'Drive is being cleaned',
        requiresAttention: false
      },
      'warning': {
        normalizedStatus: 'warning',
        severity: 'warning',
        description: 'Drive has warnings',
        requiresAttention: true
      },
      'error': {
        normalizedStatus: 'error',
        severity: 'error',
        description: 'Drive has error',
        requiresAttention: true
      },
      'offline': {
        normalizedStatus: 'error',
        severity: 'error',
        description: 'Drive is offline',
        requiresAttention: true
      },
      'failed': {
        normalizedStatus: 'critical',
        severity: 'critical',
        description: 'Drive has failed',
        requiresAttention: true
      },
      'unknown': {
        normalizedStatus: 'unknown',
        severity: 'unknown',
        description: 'Drive status is unknown',
        requiresAttention: true
      }
    };
  }

  /**
   * Frame status mappings (TS2900 doesn't have frames)
   */
  protected getFrameStatusMappings(): StatusMappingConfig {
    return {};
  }

  /**
   * Accessor status mappings (TS2900 doesn't have separate accessors)
   */
  protected getAccessorStatusMappings(): StatusMappingConfig {
    return {};
  }

  /**
   * Slot status mappings
   */
  getSlotStatusMappings(): StatusMappingConfig {
    return {
      'occupied': {
        normalizedStatus: 'ok',
        severity: 'ok',
        description: 'Slot is occupied',
        requiresAttention: false
      },
      'empty': {
        normalizedStatus: 'ok',
        severity: 'ok',
        description: 'Slot is empty',
        requiresAttention: false
      },
      'error': {
        normalizedStatus: 'error',
        severity: 'error',
        description: 'Slot has error',
        requiresAttention: true
      },
      'unknown': {
        normalizedStatus: 'unknown',
        severity: 'unknown',
        description: 'Slot status is unknown',
        requiresAttention: true
      }
    };
  }

  /**
   * Map slot status
   */
  public mapSlotStatus(status: string) {
    return this.mapStatus(status, this.getSlotStatusMappings(), 'unknown');
  }
}

