/**
 * Base Status Mapper for Tape Libraries
 * Abstract base class for handling status mapping across different tape library types
 */

import { TapeStatusMappingResult, NormalizedStatus, SeverityLevel } from '../interfaces/TapeTypes';

export interface StatusMappingConfig {
  [key: string]: Omit<TapeStatusMappingResult, 'originalStatus'>;
}

export abstract class BaseStatusMapper {

  protected abstract getLibraryStatusMappings(): StatusMappingConfig;
  protected abstract getDriveStatusMappings(): StatusMappingConfig;
  protected abstract getFrameStatusMappings?(): StatusMappingConfig;
  protected abstract getAccessorStatusMappings?(): StatusMappingConfig;

  public mapLibraryStatus(status: string): TapeStatusMappingResult {
    return this.mapStatus(status, this.getLibraryStatusMappings(), 'critical');
  }

  public mapDriveStatus(status: string): TapeStatusMappingResult {
    return this.mapStatus(status, this.getDriveStatusMappings(), 'unknown');
  }

  public mapFrameStatus(status: string): TapeStatusMappingResult {
    const frameMappings = this.getFrameStatusMappings?.();
    if (!frameMappings) {
      return this.mapLibraryStatus(status);
    }
    return this.mapStatus(status, frameMappings, 'unknown');
  }

  public mapAccessorStatus(status: string): TapeStatusMappingResult {
    const accessorMappings = this.getAccessorStatusMappings?.();
    if (!accessorMappings) {
      return this.mapLibraryStatus(status);
    }
    return this.mapStatus(status, accessorMappings, 'unknown');
  }

  protected mapStatus(
    status: string,
    statusMappings: StatusMappingConfig,
    fallbackSeverity: SeverityLevel = 'unknown'
  ): TapeStatusMappingResult {
    const normalizedKey = status?.toLowerCase().replace(/[^a-z0-9]/g, '') || 'unknown';
    const mapping = statusMappings[normalizedKey];

    if (mapping) {
      return {
        originalStatus: status,
        ...mapping
      };
    }

    return {
      originalStatus: status,
      normalizedStatus: 'unknown' as NormalizedStatus,
      severity: fallbackSeverity,
      description: `Unknown status: ${status}`,
      requiresAttention: true
    };
  }

  public statusToNumber(normalizedStatus: NormalizedStatus): number {
    const statusMap: Record<NormalizedStatus, number> = {
      'ok': 1,
      'warning': 2,
      'error': 3,
      'critical': 4,
      'unknown': 0
    };
    return statusMap[normalizedStatus] || 0;
  }
}
