/**
 * TS4500 Data Cartridge Handler
 * Processes data cartridge configuration with complete API information
 */

import {
  BaseComponentHandler,
  TapeLibraryData,
  TapeComponentType,
  TapeArchitectureItem
} from '../../../tape-core';
import { HealthStatusItem } from '../../../tape-core/base/ComponentHandler';
import { TapeUtils } from '../../../tape-core/utils/TapeUtils';
import { LocationUtils } from '../../../tape-core/utils/LocationUtils';
import { TS4500Utils } from '../../utils/TS4500Utils';

/**
 * Handler for TS4500 data cartridges
 */
export class TS4500DataCartridgeHandler extends BaseComponentHandler {
  public readonly componentType: TapeComponentType = 'data_cartridges';
  private additionalData: any;
  private lifetimeMetrics: any;

  constructor(additionalData?: any, lifetimeMetrics?: any) {
    super();
    this.additionalData = additionalData || {};
    this.lifetimeMetrics = lifetimeMetrics || {};
  }

  /**
   * Set additional data
   */
  public setAdditionalData(additionalData: any): void {
    this.additionalData = additionalData;
  }

  /**
   * Set lifetime metrics
   */
  public setLifetimeMetrics(lifetimeMetrics: any): void {
    this.lifetimeMetrics = lifetimeMetrics;
  }

  /**
   * Validate data cartridge data
   */
  public validateData(data: TapeLibraryData): boolean {
    return super.validateData(data) &&
      this.additionalData.dataCartridges &&
      Array.isArray(this.additionalData.dataCartridges);
  }

  /**
   * Process data cartridge configuration with complete API data
   */
  public processComponent(data: TapeLibraryData, hostcfgId: string, timestamp: number): Record<string, any> {
    const result: Record<string, any> = {};
    const dataCartridges = this.additionalData.dataCartridges || [];

    //console.log(`[TS4500DataCartridgeHandler] Processing ${dataCartridges.length} data cartridges for host ${hostcfgId}`);

    for (const cartridge of dataCartridges) {
      if (cartridge.volser) {
        const config = this.createDataCartridgeConfiguration(cartridge, timestamp);
        const cartridgeId = `${hostcfgId}_${cartridge.volser}`;
        result[cartridgeId] = config;
      }
    }

    return result;
  }

  /**
   * Get architecture items for data cartridges
   */
  public getArchitectureItems(
    data: TapeLibraryData,
    hostcfgId: string,
    hwType: string
  ): TapeArchitectureItem[] {
    const items: TapeArchitectureItem[] = [];
    const dataCartridges = this.additionalData.dataCartridges || [];
    const libraryGroupId = `library_${hostcfgId}_id`;

    for (const cartridge of dataCartridges) {
      if (cartridge.volser) {
        items.push({
          hostcfg_id: hostcfgId,
          hw_type: hwType,
          item_id: `${hostcfgId}_${cartridge.volser}`,
          label: `${cartridge.volser}`,
          parents: [hostcfgId, libraryGroupId, `data_cartridges_${hostcfgId}_id`],
          subsystem: 'cartridge_data'
        });
      }
    }

    return items;
  }

  /**
   * Create complete data cartridge configuration from API data
   */
  private createDataCartridgeConfiguration(cartridge: any, timestamp: number): any {
    // Find lifetime metrics for this cartridge
    const lifetimeData = this.lifetimeMetrics.data?.find((lm: any) => lm.volser === cartridge.volser) || {};

    return {
      timestamp,

      // Physical configuration - complete API data
      physicalConfig: {
        volser: cartridge.volser,
        location: cartridge.location,
        frameId: LocationUtils.extractFrameFromLocation(cartridge.location),
        locationInfo: LocationUtils.parseCartridgeLocation(cartridge.location),
        elementAddress: cartridge.elementAddress,
        internalAddress: cartridge.internalAddress,
        serialNumber: cartridge.sn,
        mediaType: cartridge.mediaType,
        type: cartridge.type,
        typeDescription: cartridge.typeDescription,
        vendor: cartridge.vendor,
        manufactureDate: cartridge.manufactureDate,
        state: cartridge.state,
        accessible: cartridge.accessible
      },

      // Capacity configuration
      capacityConfig: {
        density: cartridge.density,
        densityCode: cartridge.densityCode,
        nativeCapacity: cartridge.nativeCapacity,
        format: cartridge.format,
        lifetimeRemaining: cartridge.lifetimeRemaining,
        // Enhanced capacity information using TS4500Utils
        ...this.calculateEnhancedCapacityInfo(cartridge, lifetimeData)
      },

      // Security configuration
      securityConfig: {
        encrypted: cartridge.encrypted,
        worm: cartridge.worm
      },

      // Assignment configuration
      assignmentConfig: {
        logicalLibrary: cartridge.logicalLibrary,
        assignmentType: cartridge.logicalLibrary ? 'assigned' : 'unassigned',
        logicalLibraryHashId: cartridge.logicalLibrary,
      },

      // Usage configuration
      usageConfig: {
        mostRecentUsage: cartridge.mostRecentUsage,
        mostRecentVerification: cartridge.mostRecentVerification,
        nextVerification: cartridge.nextVerification
      },

      // Lifetime metrics (if available)
      lifetimeMetrics: lifetimeData
    };
  }

  /**
   * Calculate enhanced capacity information using TS4500Utils
   */
  private calculateEnhancedCapacityInfo(cartridge: any, lifetimeData: any): any {
    // Use TS4500Utils for consistent capacity calculation
    const lifetimeMetrics = lifetimeData ? [lifetimeData] : [];
    const result = TS4500Utils.calculateSingleCartridgeCapacity(cartridge, lifetimeMetrics);

    const { capacity: capacityInfo, usage: usageInfo } = result;

    // Convert to TB for display (decimal TB as per IBM specification)
    const nativeCapacityTB = TS4500Utils.roundTo(capacityInfo.native / (1000 ** 4), 2);
    const compressedCapacityTB = TS4500Utils.roundTo(capacityInfo.compressed / (1000 ** 4), 2);
    const usedCapacityTB = TS4500Utils.roundTo(usageInfo.usedBytes / (1000 ** 4), 2);
    const freeCapacityTB = Math.max(0, nativeCapacityTB - usedCapacityTB);
    const usedCapacityPercent = nativeCapacityTB > 0 ?
      TS4500Utils.roundTo((usedCapacityTB / nativeCapacityTB) * 100, 1) : 0;

    return {
      nativeCapacityTB,
      compressedCapacityTB,
      usedCapacityTB,
      usedCapacityPercent,
      freeCapacityTB,
      capacityMethod: usageInfo.method,
      typeDetected: capacityInfo.typeDetected
    };
  }

  /**
   * Generate health status - data cartridges weren't part of original health status
   */
  public generateHealthStatus(data: TapeLibraryData, hostcfgId: string): HealthStatusItem[] {
    return []; // Data cartridges don't have health status in original collector
  }
}