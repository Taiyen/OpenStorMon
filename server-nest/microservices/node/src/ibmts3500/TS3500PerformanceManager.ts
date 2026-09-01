/**
 * IBM TS3500 Performance Manager
 * Generates performance metrics output for TS3500 tape library
 * Performance is stored in metrics entities (drive only)
 * Uses same metric names as TS2900/TS4500 for consistency
 */

import { TS3500StatusMapper } from './TS3500StatusMapper';

export interface TS3500PerformanceConfig {
  hostcfg_id: string;
  hw_type: string;
}

/**
 * TS3500 Performance Manager
 * Generates nested performance data structure
 * Format: {hw_type: {drive: {item_id: {timestamp: {metrics}}}}}
 */
export class TS3500PerformanceManager {
  private config: TS3500PerformanceConfig;

  constructor(config: TS3500PerformanceConfig) {
    this.config = config;
  }

  /**
   * Generate performance metrics (device totals + individual drives)
   * Returns nested structure compatible with metrics entities
   */
  public generatePerformance(data: {
    library: any;
    drives: any[];
    fcPorts?: any[];
  }): Record<string, any> {
    const timestamp = Math.floor(Date.now() / 1000);
    const result: Record<string, any> = {
      [this.config.hw_type]: {}
    };

    // 1. Device Performance (totals)
    result[this.config.hw_type]['device'] = this.generateDevicePerformance(
      data.drives,
      timestamp
    );

    // 2. Drive Performance (individual drives)
    if (data.drives && data.drives.length > 0) {
      result[this.config.hw_type]['drive'] = this.generateDrivesPerformance(
        data.drives,
        timestamp
      );
    }

    return result;
  }

  /**
   * Generate device-level performance metrics (totals)
   * Maps to ibmts3500Device.entity.ts
   */
  private generateDevicePerformance(drives: any[], timestamp: number): Record<string, any> {
    const devicePerf: Record<string, any> = {};

    // Calculate aggregate drive metrics
    const totalDrives = drives.length;
    const drivesWithCartridge = drives.filter((d: any) => d.mediaLoaded).length;

    devicePerf[this.config.hostcfg_id] = {
      [timestamp]: {
        drives_total: totalDrives,
        drives_with_cartridge: drivesWithCartridge
      }
    };

    return devicePerf;
  }

  /**
   * Generate drive performance metrics
   * Maps to ibmts3500Drive.entity.ts
   * Uses same metric names as TS2900 for consistency:
   * - drive_cartridge_name: loaded cartridge barcode
   * - drive_operation: drive state/operation
   * - drive_has_cartridge: cartridge presence (0=empty, 1=loaded)
   *
   * TS3500 drive states (from SNMP):
   * - SNIA Drive Accessibility (.14851.3.1.6.2.1.5): 1=loaded (accessible), 3=empty (notAccessible)
   * - SNIA Operational Status (.14851.3.1.6.2.1.11): 2=ok, 3=degraded, 6=error
   * - IBM Drive Status (.182.3.6.2.1.4): 1=loaded, 2=unloaded, 3=offline
   *
   * drive_operation mapping (compatible with TS2900):
   * 1=unknown, 2=empty, 3=cartridgeIn (loaded), 4=writing, 5=reading, 6=rewinding, 7=locating, 8=cleaning
   */
  private generateDrivesPerformance(drives: any[], timestamp: number): Record<string, any> {
    const drivesPerf: Record<string, any> = {};

    for (const drive of drives) {
      const driveItemId = `${this.config.hostcfg_id}_drive_${drive.name}`;

      // Determine drive operation based on SNIA health status + media detection (GETBULK)
      // drive_operation: 1=unknown, 2=empty, 3=cartridgeIn, 4=writing, 5=reading, 6=rewinding, 7=locating, 8=cleaning
      let driveOperation = 1; // 1=unknown (default)

      if (drive.healthStatusRaw === 6 || drive.healthStatusRaw === 7) {
        // SNIA error or non-recoverable error
        driveOperation = 1; // unknown/error
      } else if (drive.statusRaw === 3) {
        // IBM status: offline
        driveOperation = 1; // unknown
      } else if (drive.mediaLoaded) {
        // Media detected via GETBULK - tape is loaded in drive
        driveOperation = 3; // cartridgeIn
      } else if (drive.mediaLoaded === false) {
        // Explicitly empty (GETBULK returned mediaPresent=2)
        driveOperation = 2; // empty
      } else {
        // mediaLoaded is undefined (GETBULK failed or not available)
        driveOperation = drive.healthStatusRaw === 2 ? 2 : 1;
      }

      drivesPerf[driveItemId] = {
        [timestamp]: {
          drive_cartridge_name: drive.loadedBarcode || '',
          drive_operation: driveOperation,
          drive_has_cartridge: drive.mediaLoaded ? 1 : 0
        }
      };
    }

    return drivesPerf;
  }

  /**
   * Check if performance data is valid
   */
  public validatePerformanceData(perfData: Record<string, any>): boolean {
    if (!perfData || typeof perfData !== 'object') {
      return false;
    }

    const hwTypeData = perfData[this.config.hw_type];
    if (!hwTypeData || typeof hwTypeData !== 'object') {
      return false;
    }

    // Check if drive data exists
    const hasDriveData = hwTypeData['drive'] && Object.keys(hwTypeData['drive']).length > 0;

    return hasDriveData;
  }
}

