/**
 * TS4500 Logical Library Handler
 * Processes logical library configuration data
 */

import {
  BaseComponentHandler,
  TapeLibraryData,
  TapeComponentType,
  TapeArchitectureItem
} from '../../../tape-core';
import { HealthStatusItem } from '../../../tape-core/base/ComponentHandler';
import { TS4500Utils } from '../../utils/TS4500Utils';

export class TS4500LogicalLibraryHandler extends BaseComponentHandler {
  public readonly componentType: TapeComponentType = 'logicallibraries';
  private additionalData: any;
  private lifetimeMetrics: any;

  constructor(additionalData?: any, lifetimeMetrics?: any) {
    super();
    this.additionalData = additionalData || {};
    this.lifetimeMetrics = lifetimeMetrics || {};
  }

  public setAdditionalData(additionalData: any): void {
    this.additionalData = additionalData;
  }

  public setLifetimeMetrics(lifetimeMetrics: any): void {
    this.lifetimeMetrics = lifetimeMetrics;
  }

  public validateData(data: TapeLibraryData): boolean {
    return super.validateData(data) &&
      this.additionalData.logicalLibraries &&
      Array.isArray(this.additionalData.logicalLibraries);
  }

  public processComponent(data: TapeLibraryData, hostcfgId: string, timestamp: number): Record<string, any> {
    const result: Record<string, any> = {};
    const logicalLibraries = this.additionalData.logicalLibraries || [];

    //console.log(`[TS4500LogicalLibraryHandler] Processing ${logicalLibraries.length} logical libraries for host ${hostcfgId}`);

    for (const library of logicalLibraries) {
      if (library.name) {
        const config = this.createLogicalLibraryConfiguration(library, timestamp);
        const libraryId = `${hostcfgId}_${library.name}`;
        result[libraryId] = config;
        // console.log(`[TS4500LogicalLibraryHandler] Created configuration for logical library: ${library.name}`);
      }
    }

    return result;
  }

  private createLogicalLibraryConfiguration(library: any, timestamp: number): any {
    const totalDrives = library.drives || 0;
    const virtualSlots = library.virtualSlots || 0;
    const virtualIOSlots = library.virtualIOSlots || 255;
    const cartridges = library.cartridges || 0;
    const encryptionMethod = library.encryptionMethod || 'none';


    return {
      timestamp,
      type: 'logicallibrary',
      name: library.name,
      mediaType: library.mediaType || 'LTO',

      // Drives
      drives: totalDrives,

      // Slots
      virtualSlots,
      virtualIOSlots,
      assignedCartridges: cartridges,
      encryptionMethod,
      encryptionTypeDescription: this.getEncryptionTypeDescription(encryptionMethod)
    };
  }

  /**
   * Get encryption type description
   */
  private getEncryptionTypeDescription(encryptionMethod: string): string {
    const descriptions = {
      'none': 'No encryption enabled',
      'systemManaged': 'System-managed encryption with automatic key management',
      'applicationManaged': 'Application-managed encryption with external key management',
      'libraryManagedBarcode': 'Library-managed encryption using barcode-based keys',
      'libraryManagedInternalLabelSelective': 'Library-managed selective encryption using internal labels (TS4500 only)',
      'libraryManagedInternalLabelAll': 'Library-managed full encryption using internal labels (TS4500 only)'
    };
    return descriptions[encryptionMethod] || `Unknown encryption method: ${encryptionMethod}`;
  }

  /**
   * Get architecture items for logical libraries
   */
  public getArchitectureItems(
    data: TapeLibraryData,
    hostcfgId: string,
    hwType: string
  ): TapeArchitectureItem[] {
    const items: TapeArchitectureItem[] = [];
    const logicalLibraries = this.additionalData?.logicalLibraries || [];
    const libraryGroupId = `library_${hostcfgId}_id`;

    if (logicalLibraries.length === 0) {
      return items;
    }

    logicalLibraries.forEach(ll => {
      const llId = `${hostcfgId}_${ll.name}`; // eg: 12345-6xxxx-x7890_logicallibrary_LL1
      items.push({
        hostcfg_id: hostcfgId,
        hw_type: hwType,
        item_id: llId,
        label: `${ll.name}`,
        parents: [hostcfgId, libraryGroupId, `logicallibraries_${hostcfgId}_id`],
        subsystem: 'logicallibrary'
      });
    });

    return items;
  }

  /**
   * Generate performance metrics for logical libraries
   */
  public generatePerformance(data: TapeLibraryData, hostcfgId: string, timestamp: string): Record<string, any> {
    const result: Record<string, any> = {};
    const logicalLibraries = this.additionalData?.logicalLibraries || [];
    const dataCartridges = this.additionalData?.dataCartridges || [];
    const lifetimeMetrics = this.lifetimeMetrics?.data || [];

    //console.log(`[TS4500LogicalLibraryHandler] Generating performance metrics for ${logicalLibraries.length} logical libraries`);

    for (const ll of logicalLibraries) {
      if (ll.name) {
        const itemId = `${hostcfgId}_${ll.name}`; // eg: 12345-6xxxx-x7890_logicallibrary_LL1
        const capacityMetrics = this.calculateLogicalLibraryCapacityMetrics(ll.name, dataCartridges, lifetimeMetrics);
        const driveMetrics = this.calculateLogicalLibraryDriveMetrics(ll.name, data.drives || []);

        result[itemId] = {
          [timestamp]: {
            capacity_total: capacityMetrics.capacity_total,
            capacity_compressed_total: capacityMetrics.capacity_compressed_total,
            drives_total: driveMetrics.drives_total,
            drives_with_cartridge: driveMetrics.drives_with_cartridge
          }
        };
      }
    }

    return result;
  }

  /**
   * Calculate drive metrics for specific logical library
   */
  private calculateLogicalLibraryDriveMetrics(logicalLibraryName: string, drives: any[]): any {
    // Filter drives that belong to this logical library
    const llDrives = drives.filter(drive =>
      drive.logicalLibrary === logicalLibraryName
    );

    // Count drives with cartridges (have volser)
    const drivesWithCartridge = llDrives.filter(drive =>
      drive.volser && drive.volser !== null && drive.volser !== ''
    ).length;

    return {
      drives_total: llDrives.length,
      drives_with_cartridge: drivesWithCartridge
    };
  }

  /**
   * Calculate capacity metrics for specific logical library
   */
  private calculateLogicalLibraryCapacityMetrics(logicalLibraryName: string, dataCartridges: any[], lifetimeMetrics: any[]): any {
    // Filter cartridges that belong to this logical library
    const llCartridges = dataCartridges.filter(cartridge =>
      cartridge.logicalLibrary === logicalLibraryName
    );

    //  console.log(`[TS4500LogicalLibraryHandler] Calculating capacity for logical library '${logicalLibraryName}': ${llCartridges.length} cartridges`);

    // Create temporary additionalData for this logical library
    const llAdditionalData = { dataCartridges: llCartridges };
    const llLifetimeMetrics = { data: lifetimeMetrics };

    // Reuse the centralized calculation from TS4500Utils
    const byteCapacityAnalysis = TS4500Utils.calculateLibraryByteCapacity(
      {
        library: { serialNumber: '', model: '', firmwareVersion: '', status: '', totalSlots: 0, usedSlots: 0, totalDrives: 0 },
        drives: [],
        media: [],
        events: [],
        collectionTimestamp: ''
      },
      llAdditionalData,
      llLifetimeMetrics
    );

    return {
      capacity_total: byteCapacityAnalysis.totalNativeCapacityBytes,
      capacity_compressed_total: byteCapacityAnalysis.totalCompressedCapacityBytes,
    };
  }
  /**
   * Generate health status - logical libraries weren't part of original health status
   */
  public generateHealthStatus(data: TapeLibraryData, hostcfgId: string): HealthStatusItem[] {
    return []; // Logical libraries don't have health status in original collector
  }
}