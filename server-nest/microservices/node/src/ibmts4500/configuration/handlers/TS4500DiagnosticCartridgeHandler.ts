/**
 * TS4500 Diagnostic Cartridge Handler
 * Processes diagnostic cartridge configuration with complete API information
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
 * Handler for TS4500 diagnostic cartridges
 */
export class TS4500DiagnosticCartridgeHandler extends BaseComponentHandler {
  public readonly componentType: TapeComponentType = 'diagnostic_cartridges';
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
   * Validate diagnostic cartridge data
   */
  public validateData(data: TapeLibraryData): boolean {
    return super.validateData(data) &&
      this.additionalData.diagnosticCartridges &&
      Array.isArray(this.additionalData.diagnosticCartridges);
  }

  /**
   * Process diagnostic cartridge configuration with complete API data
   */
  public processComponent(data: TapeLibraryData, hostcfgId: string, timestamp: number): Record<string, any> {
    const result: Record<string, any> = {};
    const diagnosticCartridges = this.additionalData.diagnosticCartridges || [];

    //console.log(`[TS4500DiagnosticCartridgeHandler] Processing ${diagnosticCartridges.length} diagnostic cartridges for host ${hostcfgId}`);

    for (const cartridge of diagnosticCartridges) {
      if (cartridge.volser) {
        const config = this.createDiagnosticCartridgeConfiguration(cartridge, timestamp);
        const cartridgeId = `${hostcfgId}_${cartridge.volser}`;
        result[cartridgeId] = config;
      }
    }

    return result;
  }

  /**
   * Get architecture items for diagnostic cartridges
   */
  public getArchitectureItems(
    data: TapeLibraryData,
    hostcfgId: string,
    hwType: string
  ): TapeArchitectureItem[] {
    const items: TapeArchitectureItem[] = [];
    const diagnosticCartridges = data.media.filter(m => m.type === 'diagnostic');

    if (diagnosticCartridges.length === 0) {
      return items;
    }

    diagnosticCartridges.forEach((cartridge, index) => {
      const cartridgeId = `${hostcfgId}_${cartridge.volser}`;
      items.push({
        hostcfg_id: hostcfgId,
        hw_type: hwType,
        item_id: cartridgeId,
        label: `${cartridge.volser} [${cartridge.status}] - diagnostic`,
        parents: [hostcfgId, `library_${hostcfgId}_id`, `diagnostic_cartridges_${hostcfgId}_id`],
        subsystem: 'cartridge_diagnostic'
      });
    });

    return items;
  }

  /**
   * Create hash ID from identifier
   */
  protected hashId(identifier: string): string {
    let hash = 0;
    if (identifier.length === 0) return hash.toString();
    for (let i = 0; i < identifier.length; i++) {
      const char = identifier.charCodeAt(i);
      hash = ((hash << 5) - hash) + char;
      hash = hash & hash; // Convert to 32bit integer
    }
    return Math.abs(hash).toString();
  }

  /**
   * Create composite ID from volser and internal address
   */
  private createCompositeId(volser: string, internalAddress: string): string {
    return `${volser}_${internalAddress}`;
  }

  /**
   * Create complete diagnostic cartridge configuration from API data
   */
  private createDiagnosticCartridgeConfiguration(cartridge: any, timestamp: number): any {
    // Find lifetime metrics for this cartridge
    const lifetimeData = this.lifetimeMetrics.diagnostic?.find((lm: any) => lm.volser === cartridge.volser) || {};

    return {
      timestamp,

      // Physical configuration - complete API data
      physicalConfig: {
        volser: cartridge.volser,
        location: cartridge.location,
        frameId: LocationUtils.extractFrameFromLocation(cartridge.location),
        locationInfo: LocationUtils.parseCartridgeLocation(cartridge.location),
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

      // Diagnostic configuration - specific to diagnostic cartridges
      diagnosticConfig: {
        density: cartridge.density,
        densityCode: cartridge.densityCode,
        format: cartridge.format,
        nativeCapacity: cartridge.nativeCapacity,
        lifetimeRemaining: cartridge.lifetimeRemaining,
        // Enhanced capacity information using TS4500Utils
        ...this.calculateEnhancedCapacityInfo(cartridge, lifetimeData)
      },

      // Security configuration
      securityConfig: {
        worm: cartridge.worm
      },

      // Usage configuration
      usageConfig: {
        mostRecentUsage: cartridge.mostRecentUsage
      },

      // Status configuration
      statusConfig: {
        operationalStatus: this.determineOperationalStatus(cartridge),
        healthStatus: this.determineHealthStatus(cartridge),
        usageLevel: this.determineUsageLevel(cartridge)
      },

      // Lifetime metrics (if available)
      lifetimeMetrics: lifetimeData
    };
  }

  /**
   * Determine operational status based on cartridge state
   */
  private determineOperationalStatus(cartridge: any): string {
    if (cartridge.accessible === 'normal' && cartridge.state === 'normal') {
      return 'operational';
    }
    if (cartridge.accessible === 'offline' || cartridge.state === 'offline') {
      return 'offline';
    }
    return 'unknown';
  }

  /**
   * Determine health status based on lifetime remaining
   */
  private determineHealthStatus(cartridge: any): string {
    const lifetimeRemaining = cartridge.lifetimeRemaining || 0;

    if (lifetimeRemaining >= 90) return 'excellent';
    if (lifetimeRemaining >= 70) return 'good';
    if (lifetimeRemaining >= 50) return 'fair';
    if (lifetimeRemaining >= 30) return 'poor';
    return 'critical';
  }

  /**
   * Determine usage level based on lifetime remaining
   */
  private determineUsageLevel(cartridge: any): string {
    const lifetimeRemaining = cartridge.lifetimeRemaining || 0;

    if (lifetimeRemaining >= 80) return 'low';
    if (lifetimeRemaining >= 50) return 'medium';
    if (lifetimeRemaining >= 20) return 'high';
    return 'critical';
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
   * Generate health status - diagnostic cartridges weren't part of original health status
   */
  public generateHealthStatus(data: TapeLibraryData, hostcfgId: string): HealthStatusItem[] {
    return []; // Diagnostic cartridges don't have health status in original collector
  }
}