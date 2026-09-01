/**
 * TS4500 Unassigned Data Cartridge Handler
 * Processes unassigned data cartridge configuration and architecture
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
 * Handler for TS4500 unassigned data cartridges
 */
export class TS4500UnassignedDataCartridgeHandler extends BaseComponentHandler {
  public readonly componentType: TapeComponentType = 'data_cartridges_unassigned';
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
   * Validate unassigned data cartridge data
   */
  public validateData(data: TapeLibraryData): boolean {
    return super.validateData(data) && this.hasUnassignedDataCartridges(data);
  }

  /**
   * Check if there are unassigned data cartridges
   */
  private hasUnassignedDataCartridges(data: TapeLibraryData): boolean {
    const allDataCartridges = [
      ...(this.additionalData?.dataCartridges || []),
      ...(data.media?.filter(m => m.type === 'data') || [])
    ];

    return allDataCartridges.some(cartridge => this.isUnassignedDataCartridge(cartridge));
  }

  /**
   * Determine if a data cartridge is unassigned
   */
  private isUnassignedDataCartridge(cartridge: any): boolean {
    // Check if cartridge has no logical library assignment
    const hasNoLogicalLibrary = !cartridge.logicalLibrary ||
      cartridge.logicalLibrary === '' ||
      cartridge.logicalLibrary === null ||
      cartridge.logicalLibrary === undefined;

    // Check if cartridge is in storage slot (not in drive)
    const isInStorageSlot = cartridge.location &&
      cartridge.location.includes('slot_') &&
      !cartridge.location.includes('drive_');

    return hasNoLogicalLibrary && isInStorageSlot;
  }

  /**
   * Process unassigned data cartridge configuration
   */
  public processComponent(data: TapeLibraryData, hostcfgId: string, timestamp: number): Record<string, any> {
    const result: Record<string, any> = {};

    // Get all data cartridges from multiple sources
    const allDataCartridges = [
      ...(this.additionalData?.dataCartridges || []),
      ...(data.media?.filter(m => m.type === 'data') || [])
    ];

    // Filter for unassigned cartridges only
    const unassignedDataCartridges = allDataCartridges.filter(cartridge =>
      this.isUnassignedDataCartridge(cartridge)
    );

    unassignedDataCartridges.forEach((cartridge, index) => {
      const cartridgeId = this.hashId(this.createCompositeId(cartridge.volser || `unassigned_data_${index}`, cartridge.internalAddress || index.toString()));

      // Get lifetime metrics for this cartridge
      const lifetimeMetrics = this.lifetimeMetrics?.data?.find(lm => lm.volser === cartridge.volser) || {};

      const cartridgeConfiguration = {
        type: 'unassigned_data_cartridge',
        timestamp,

        // Basic identification
        cartridgeId,
        volser: cartridge.volser,
        internalAddress: cartridge.internalAddress,
        elementAddress: cartridge.elementAddress,

        // Location information
        location: cartridge.location,
        frameId: LocationUtils.extractFrameFromLocation(cartridge.location),
        locationInfo: LocationUtils.parseCartridgeLocation(cartridge.location),
        displayName: this.formatLocationDisplayName(cartridge.location),

        // Status and state
        status: this.normalizeStatus(cartridge.state || cartridge.status || 'unknown'),
        accessible: cartridge.accessible,

        // Unassigned status
        assignmentStatus: {
          isUnassigned: true,
          reason: this.getUnassignedReason(cartridge),
          availableForAssignment: cartridge.accessible === 'normal' && cartridge.state === 'normal'
        },

        // Data cartridge specific properties
        mediaType: cartridge.mediaType,
        mostRecentUsage: cartridge.mostRecentUsage,
        mostRecentVerification: cartridge.mostRecentVerification,
        nextVerification: cartridge.nextVerification,
        logicalLibrary: cartridge.logicalLibrary, // Will be null/empty for unassigned
        density: cartridge.density,
        densityCode: cartridge.densityCode,
        format: cartridge.format,
        lifetimeRemaining: cartridge.lifetimeRemaining,
        manufactureDate: cartridge.manufactureDate,
        nativeCapacity: cartridge.nativeCapacity,
        serialNumber: cartridge.sn,
        cartridgeType: cartridge.type,
        typeDescription: cartridge.typeDescription,
        vendor: cartridge.vendor,
        worm: cartridge.worm,
        encrypted: cartridge.encrypted,

        // Lifetime metrics if available
        ...(Object.keys(lifetimeMetrics).length > 0 && {
          lifetimeMetrics: {
            mounts: lifetimeMetrics.mounts || 0,
            dataWrittenToCartridge: lifetimeMetrics.dataWrittenToCartridge || 0,
            errorsCorrectedRead: lifetimeMetrics.errorsCorrectedRead || 0,
            errorsCorrectedWrite: lifetimeMetrics.errorsCorrectedWrite || 0,
            errorsUncorrectedRead: lifetimeMetrics.errorsUncorrectedRead || 0,
            errorsUncorrectedWrite: lifetimeMetrics.errorsUncorrectedWrite || 0,
            motionMeters: lifetimeMetrics.motionMeters || 0
          }
        })
      };

      const finalId = `${hostcfgId}_${cartridgeId}`;
      result[finalId] = cartridgeConfiguration;
    });

    return result;
  }

  /**
   * Get architecture items for unassigned data cartridges
   */
  public getArchitectureItems(
    data: TapeLibraryData,
    hostcfgId: string,
    hwType: string
  ): TapeArchitectureItem[] {
    const items: TapeArchitectureItem[] = [];

    // Get all data cartridges from multiple sources
    const allDataCartridges = [
      ...(this.additionalData?.dataCartridges || []),
      ...(data.media?.filter(m => m.type === 'data') || [])
    ];

    // Filter for unassigned cartridges only
    const unassignedDataCartridges = allDataCartridges.filter(cartridge =>
      this.isUnassignedDataCartridge(cartridge)
    );

    const libraryGroupId = `library_${hostcfgId}_id`;

    unassignedDataCartridges.forEach((cartridge, index) => {
      const cartridgeId = this.hashId(this.createCompositeId(cartridge.volser || `unassigned_data_${index}`, cartridge.internalAddress || index.toString()));

      items.push({
        hostcfg_id: hostcfgId,
        hw_type: hwType,
        item_id: `${hostcfgId}_${cartridgeId}`,
        label: `${cartridge.volser || `Unassigned_${index}`} [${cartridge.state || 'unknown'}] - unassigned`,
        parents: [hostcfgId, libraryGroupId, `data_cartridges_unassigned_${hostcfgId}_id`],
        subsystem: 'cartridge_data_unassigned'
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
   * Normalize status to standard format
   */
  private normalizeStatus(status: string): string {
    // Normalize via shared TapeUtils first, then keep domain-specific labels if needed
    const { TapeUtils } = require('../../../tape-core/utils/TapeUtils');
    const normalized = TapeUtils.normalizeStatus(status);
    if (normalized === 'unknown') return 'unknown';
    if (normalized === 'offline') return 'offline';
    if (normalized === 'error') return 'error';
    // Preserve custom states when present
    const lower = (status || '').toLowerCase();
    if (['assigned', 'unassigned', 'normal'].includes(lower)) return lower;
    return normalized;
  }

  /**
   * Format location display name
   */
  private formatLocationDisplayName(location: string): string {
    if (!location) return 'Unknown Location';

    // Parse location using LocationUtils
    const locationInfo = LocationUtils.parseCartridgeLocation(location);
    const parts: string[] = [];

    if (locationInfo.frame !== 'Unknown') parts.push(locationInfo.frame);
    if (locationInfo.column !== null) parts.push(`Column ${locationInfo.column}`);
    if (locationInfo.row !== null) parts.push(`Row ${locationInfo.row}`);
    if (locationInfo.tier !== null) parts.push(`Tier ${locationInfo.tier}`);

    return parts.length > 0 ? parts.join(', ') : location;
  }

  /**
   * Get reason for unassigned status
   */
  private getUnassignedReason(cartridge: any): string {
    if (!cartridge.logicalLibrary) {
      return 'No logical library assignment';
    }
    if (cartridge.accessible !== 'normal') {
      return 'Cartridge not accessible';
    }
    if (cartridge.state !== 'normal') {
      return `Cartridge state: ${cartridge.state}`;
    }
    return 'Unknown reason';
  }

  /**
   * Generate health status - unassigned data cartridges weren't part of original health status
   */
  public generateHealthStatus(data: TapeLibraryData, hostcfgId: string): HealthStatusItem[] {
    return []; // Unassigned data cartridges don't have health status in original collector
  }
}