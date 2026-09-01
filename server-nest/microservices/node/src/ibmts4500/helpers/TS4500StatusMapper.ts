/**
 * Status Mapper for IBM TS4500 Tape Library
 */

import { BaseStatusMapper, StatusMappingConfig } from '../../tape-core';

export class TS4500StatusMapper extends BaseStatusMapper {

  protected getLibraryStatusMappings(): StatusMappingConfig {
    return {
      'online': {
        normalizedStatus: 'ok',
        severity: 'info',
        description: 'Library is online and operational',
        requiresAttention: false
      },
      'offline': {
        normalizedStatus: 'error',
        severity: 'critical',
        description: 'Library is offline and not accessible',
        requiresAttention: true
      },
      'degraded': {
        normalizedStatus: 'warning',
        severity: 'warning',
        description: 'Library is operational but with reduced functionality',
        requiresAttention: true
      },
      'maintenance': {
        normalizedStatus: 'warning',
        severity: 'warning',
        description: 'Library is in maintenance mode',
        requiresAttention: true
      },
      'unknown': {
        normalizedStatus: 'unknown',
        severity: 'unknown',
        description: 'Library status cannot be determined',
        requiresAttention: true
      }
    };
  }

  protected getDriveStatusMappings(): StatusMappingConfig {
    return {
      'online': {
        normalizedStatus: 'ok',
        severity: 'info',
        description: 'Drive is online and operational',
        requiresAttention: false
      },
      'offline': {
        normalizedStatus: 'error',
        severity: 'critical',
        description: 'Drive is offline and not operational',
        requiresAttention: true
      },
      'ready': {
        normalizedStatus: 'ok',
        severity: 'info',
        description: 'Drive is ready for use',
        requiresAttention: false
      },
      'busy': {
        normalizedStatus: 'warning',
        severity: 'info',
        description: 'Drive is currently busy performing an operation',
        requiresAttention: false
      },
      'error': {
        normalizedStatus: 'error',
        severity: 'error',
        description: 'Drive has encountered an error',
        requiresAttention: true
      },
      'maintenance': {
        normalizedStatus: 'warning',
        severity: 'warning',
        description: 'Drive is in maintenance mode',
        requiresAttention: true
      }
    };
  }

  protected getFrameStatusMappings(): StatusMappingConfig {
    return {
      'online': {
        normalizedStatus: 'ok',
        severity: 'info',
        description: 'Frame is online and operational',
        requiresAttention: false
      },
      'offline': {
        normalizedStatus: 'error',
        severity: 'critical',
        description: 'Frame is offline',
        requiresAttention: true
      },
      'maintenance': {
        normalizedStatus: 'warning',
        severity: 'warning',
        description: 'Frame is in maintenance mode',
        requiresAttention: true
      }
    };
  }

  protected getAccessorStatusMappings(): StatusMappingConfig {
    return {
      'online': {
        normalizedStatus: 'ok',
        severity: 'info',
        description: 'Accessor is online and operational',
        requiresAttention: false
      },
      'offline': {
        normalizedStatus: 'error',
        severity: 'critical',
        description: 'Accessor is offline',
        requiresAttention: true
      },
      'nomotorpower': {
        normalizedStatus: 'warning',
        severity: 'warning',
        description: 'Power is removed from the accessor by the library',
        requiresAttention: true
      },
      'calibrating': {
        normalizedStatus: 'warning',
        severity: 'warning',
        description: 'Accessor is in the process of initializing and orienting itself',
        requiresAttention: true
      },
      'onlinestandby': {
        normalizedStatus: 'ok',
        severity: 'ok',
        description: 'The accessor is parked in the Service Bay',
        requiresAttention: false
      },
      'onlineactive': {
        normalizedStatus: 'ok',
        severity: 'ok',
        description: 'The accessor is operational and can fulfill requests for media',
        requiresAttention: false
      }
    };
  }
}
