/**
 * TS4500 Power Supply Handler
 * Processes power supply configuration data
 */

import {
  BaseComponentHandler,
  TapeLibraryData,
  TapeComponentType,
  TapeArchitectureItem
} from '../../../tape-core';
import { HealthStatusItem } from '../../../tape-core/base/ComponentHandler';
import { LocationUtils } from '../../../tape-core/utils/LocationUtils';

/**
 * Handler for TS4500 power supplies
 */
export class TS4500PowerSupplyHandler extends BaseComponentHandler {
  public readonly componentType: TapeComponentType = 'powersupplies';
  private additionalData: any;

  constructor(additionalData?: any) {
    super();
    this.additionalData = additionalData || {};
  }

  /**
   * Validate power supply data
   */
  public validateData(data: TapeLibraryData): boolean {
    return super.validateData(data) &&
      this.additionalData.powerSupplies &&
      Array.isArray(this.additionalData.powerSupplies);
  }

  /**
   * Process power supply configuration
   */
  public processComponent(data: TapeLibraryData, hostcfgId: string, timestamp: number): Record<string, any> {
    const result: Record<string, any> = {};
    const powerSupplies = this.additionalData.powerSupplies || [];

    for (const psu of powerSupplies) {
      if (psu.location) {
        const config = this.createPowerSupplyConfiguration(psu, timestamp);
        const psuId = `${hostcfgId}_${psu.location}`;
        result[psuId] = config;
      }
    }

    return result;
  }

  /**
   * Get architecture items for power supplies
   */
  public getArchitectureItems(
    data: TapeLibraryData,
    hostcfgId: string,
    hwType: string
  ): TapeArchitectureItem[] {
    const items: TapeArchitectureItem[] = [];
    const powerSupplies = this.additionalData.powerSupplies || [];
    const frameGroupId = `frames_${hostcfgId}_id`;

    // Create architecture items for power supplies
    powerSupplies.forEach(psu => {
      if (psu.location) {
        const psuId = `${hostcfgId}_${psu.location}`; // eg: 12345-6xxxx-x7890_powersupply_F4_PSa
        const frameNumber = LocationUtils.extractFrameFromLocation(psu.location);
        const frameId = frameNumber ? `${hostcfgId}_frame_${frameNumber}` : null;

        items.push({
          hostcfg_id: hostcfgId,
          hw_type: hwType,
          item_id: psuId,
          label: this.formatPowerSupplyDisplayName(psu.location),
          parents: frameId ? [hostcfgId, `powersupplies_${hostcfgId}_id`, frameGroupId, frameId] : [hostcfgId, `powersupplies_${hostcfgId}_id`],
          subsystem: 'powersupply'
        });
      }
    });

    return items;
  }

  /**
   * Create power supply configuration
   */
  private createPowerSupplyConfiguration(psu: any, timestamp: number): any {
    return {
      timestamp,
      type: 'power_supply',

      location: psu.location,
      frameId: LocationUtils.extractFrameFromLocation(psu.location),
      locationInfo: LocationUtils.parsePowerSupplyLocation(psu.location),
      state: psu.state,
    };
  }

  /**
   * Format power supply display name
   */
  private formatPowerSupplyDisplayName(location: string): string {
    // Convert "powerSupply_F1PSa" to "F1 Power Supply A"
    const match = location.match(/powerSupply_F(\d+)PS(.+)/);
    if (match) {
      return `F${match[1]} Power Supply ${match[2].toUpperCase()}`;
    }
    return this.formatDisplayName(location);
  }

  public setAdditionalData(additionalData: any): void {
    this.additionalData = additionalData;
  }

  /**
   * Generate power supplies health status based on IBM TS4500 documentation
   */
  public generateHealthStatus(data: TapeLibraryData, hostcfgId: string): HealthStatusItem[] {
    const powerSupplies = this.additionalData?.powerSupplies || [];

    return powerSupplies.map((supply, index) => {
      let status: 'ok' | 'warning' | 'error' | 'unknown' = 'unknown';
      let statusMessage = 'Power supply status is unknown';

      // Map IBM TS4500 states to internal status according to documentation
      switch (supply.state) {
        case 'online':
          status = 'ok';
          statusMessage = 'Power supply is plugged in and supplying power to the library';
          break;
        case 'failed':
          status = 'error';
          statusMessage = 'Power supply is unreachable or failed - verify power connections';
          break;
        case 'unknown':
          status = 'unknown';
          statusMessage = 'LCC Node Card might be unreachable or state is unknown - reset LCC node card';
          break;
        default:
          status = 'unknown';
          statusMessage = `Unknown power supply state: ${supply.state}`;
          break;
      }

      // Generate item_id using location from IBM data
      const supplyId = `${hostcfgId}_${supply.location}`;

      return {
        name: `Power Supply ${supply.location}`,
        item_id: supplyId,
        status,
        data: statusMessage,
        location: LocationUtils.getLocationDescription(supply.location, 'powersupplies') || undefined,
      };
    });
  }
}