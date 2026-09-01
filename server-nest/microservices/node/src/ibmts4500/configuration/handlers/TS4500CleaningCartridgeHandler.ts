/**
 * TS4500 Cleaning Cartridge Handler
 * Processes cleaning cartridge configuration with complete API information
 *
 * Official IBM LTO Cleaning Cartridge Standards:
 * - Standard capacity: 50 cleans (official IBM specification)
 * - Replacement threshold: 5 or fewer cleans remaining
 * - Volser naming: Must start with "CLNI" or "CLNU"
 * - Expired status: After 50 uses, cartridge is considered "expired"
 *
 * IBM Documentation Sources:
 * - "LTO Ultrium cleaning cartridges need to be replaced after 50 uses"
 * - "The cleaning cartridges are valid for 50 uses"
 * - Source: IBM TS3500/TS4500 Tape Library Documentation
 * - URL: https://www.ibm.com/docs/en/ts3500-tape-library?topic=media-lto-cleaning-cartridge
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
/**
 * Handler for TS4500 cleaning cartridges
 */
export class TS4500CleaningCartridgeHandler extends BaseComponentHandler {

  public readonly componentType: TapeComponentType = 'cleaning_cartridges';
  private additionalData: any;

  constructor(additionalData?: any) {
    super();
    this.additionalData = additionalData || {};
  }

  /**
   * Set additional data
   */
  public setAdditionalData(additionalData: any): void {
    this.additionalData = additionalData;
  }

  /**
   * Validate cleaning cartridge data
   */
  public validateData(data: TapeLibraryData): boolean {
    return super.validateData(data) &&
      this.additionalData.cleaningCartridges &&
      Array.isArray(this.additionalData.cleaningCartridges);
  }

  /**
   * Process cleaning cartridge configuration with complete API data
   */
  public processComponent(data: TapeLibraryData, hostcfgId: string, timestamp: number): Record<string, any> {
    const result: Record<string, any> = {};
    const cleaningCartridges = this.additionalData.cleaningCartridges || [];

    for (const cartridge of cleaningCartridges) {
      if (cartridge.volser) {
        const config = this.createCleaningCartridgeConfiguration(cartridge, timestamp);
        const cartridgeId = this.hashId(this.createCompositeId(cartridge.volser || `cleaning_${Date.now()}`, cartridge.internalAddress || Date.now().toString()));
        const finalId = `${hostcfgId}_${cartridgeId}`;
        result[finalId] = config;
      }
    }

    return result;
  }

  /**
   * Get architecture items for cleaning cartridges
   */
  public getArchitectureItems(
    data: TapeLibraryData,
    hostcfgId: string,
    hwType: string
  ): TapeArchitectureItem[] {
    const items: TapeArchitectureItem[] = [];
    const cleaningCartridges = this.additionalData.cleaningCartridges || [];
    const libraryGroupId = `library_${hostcfgId}_id`;

    if (cleaningCartridges.length === 0) {
      return items;
    }

    cleaningCartridges.forEach((cartridge, index) => {
      const cartridgeId = this.hashId(this.createCompositeId(cartridge.volser || `cleaning_${index}`, cartridge.internalAddress || index.toString()));
      const cleansRemaining = cartridge.cleansRemaining || 0;
      const operationalStatus = this.determineOperationalStatus(cartridge);

      items.push({
        hostcfg_id: hostcfgId,
        hw_type: hwType,
        item_id: `${hostcfgId}_${cartridgeId}`,
        label: `${cartridge.volser} [${operationalStatus}] - ${cleansRemaining} cleans left`,
        parents: [hostcfgId, libraryGroupId, `cleaning_cartridges_${hostcfgId}_id`],
        subsystem: 'cartridge_cleaning'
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
   * Create complete cleaning cartridge configuration from API data
   * Based on official IBM LTO cleaning cartridge standards
   */
  private createCleaningCartridgeConfiguration(cartridge: any, timestamp: number): any {
    return {
      timestamp,

      // Physical configuration - complete API data
      physicalConfig: {
        volser: cartridge.volser,
        location: cartridge.location,
        frameId: LocationUtils.extractFrameFromLocation(cartridge.location),
        locationInfo: LocationUtils.parseCartridgeLocation(cartridge.location),
        internalAddress: cartridge.internalAddress,
        mediaType: cartridge.mediaType,
        state: cartridge.state,
        accessible: cartridge.accessible
      },

      // Cleaning configuration - specific to cleaning cartridges
      // Based on official IBM standard: 50 total cleans per cartridge
      cleaningConfig: {
        cleansRemaining: cartridge.cleansRemaining,
        totalCleans: this.calculateTotalCleans(cartridge),
        usagePercentage: this.calculateUsagePercentage(cartridge)
      },

      // Usage configuration
      usageConfig: {
        mostRecentUsage: cartridge.mostRecentUsage
      },

      // Status configuration
      // Based on IBM recommendation: replace when <= 5 cleans remaining
      statusConfig: {
        operationalStatus: this.determineOperationalStatus(cartridge),
        replacementNeeded: this.isReplacementNeeded(cartridge),
        remainingCapacity: cartridge.cleansRemaining || 0
      }
    };
  }

  /**
   * Calculate total cleans based on official IBM LTO cleaning cartridge standard
   */
  private calculateTotalCleans(cartridge: any): number {
    // Only return data if we have actual information from API, no estimates
    return cartridge.totalCleans || 0;
  }

  /**
   * Calculate usage percentage based on IBM standard
   */
  private calculateUsagePercentage(cartridge: any): number {
    const totalCleans = this.calculateTotalCleans(cartridge);
    const remaining = cartridge.cleansRemaining || 0;

    if (totalCleans === 0) return 0;

    const used = totalCleans - remaining;
    return Math.round((used / totalCleans) * 100);
  }

  /**
   * Determine operational status based on IBM recommendations
   */
  private determineOperationalStatus(cartridge: any): string {
    const remaining = cartridge.cleansRemaining || 0;

    if (remaining === 0) return 'exhausted';
    if (remaining <= 5) return 'low';        // IBM: replace when <= 5 cleans
    if (remaining <= 10) return 'medium';    // Warning level
    return 'good';                           // Normal operation
  }

  /**
   * Check if replacement is needed based on IBM recommendations
   */
  private isReplacementNeeded(cartridge: any): boolean {
    const remaining = cartridge.cleansRemaining || 0;
    return remaining <= 5; // IBM recommendation: replace when <= 5 cleans
  }

  /**
   * Validate cleaning cartridge volser format
   */
  private isValidCleaningCartridgeVolser(volser: string): boolean {
    return volser && (volser.startsWith('CLNI') || volser.startsWith('CLNU'));
  }

 
  /**
   * Generate health status - cleaning cartridges weren't part of original health status
   */
  public generateHealthStatus(data: TapeLibraryData, hostcfgId: string): HealthStatusItem[] {
    return []; // Cleaning cartridges don't have health status in original collector
  }
}