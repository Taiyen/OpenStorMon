/**
 * QuantumScalar Device/Library Handler
 * Processes main library/device configuration, architecture, and performance
 * Based on TS4500DeviceHandler pattern for consistency
 */

import {
  BaseComponentHandler,
  TapeLibraryData,
  TapeComponentType,
  TapeArchitectureItem,
  TapeLibraryConfig
} from '../../../tape-core';
import { HealthStatusItem } from '../../../tape-core/base/ComponentHandler';
import { QuantumScalarUtils, generateQuantumScalarItemId } from '../../utils/QuantumScalarUtils';
import { TapeUtils } from '../../../tape-core/utils/TapeUtils';

/**
 * Handler for QuantumScalar main library/device
 */
export class QuantumScalarDeviceHandler extends BaseComponentHandler {
  public readonly componentType: TapeComponentType = 'library';
  private additionalData: any = {};

  constructor(additionalData?: any) {
    super();
    this.additionalData = additionalData || {};
  }

  public setAdditionalData(additionalData: any): void {
    this.additionalData = additionalData || {};
  }

  /**
   * Validate library data
   */
  public validateData(data: TapeLibraryData): boolean {
    return super.validateData(data) && data.library && typeof data.library === 'object';
  }

  /**
   * Process library/device configuration based on processed data from QuantumScalarCollector
   */
  public processComponent(data: TapeLibraryData, hostcfgId: string, timestamp: number): Record<string, any> {
    const libraryId = hostcfgId;
    const config: Record<string, any> = {};

    // Use processed data from QuantumScalarCollector
    const processedPhysicalLibrary = this.additionalData.processedPhysicalLibrary;
    const processedElements = this.additionalData.processedElements || [];
    const processedSegments = this.additionalData.processedSegments || [];

    if (!processedPhysicalLibrary) {
      // No processed physical library data available
      return config;
    }

    config[libraryId] = {
      timestamp,
      type: 'library',

      // Use all processed physical library data with documentation comments
      ...processedPhysicalLibrary,

      // Additional computed metrics from TapeLibraryData
      totalDrives: Array.isArray(data.drives) ? data.drives.length : 0,
      onlineDrives: Array.isArray(data.drives) ? data.drives.filter(d => d.status === 1).length : 0,
      totalMedia: Array.isArray(data.media) ? data.media.length : 0,
      dataCartridges: Array.isArray(data.media) ? data.media.filter(m => m.subType === '0').length : 0,
      cleaningCartridges: Array.isArray(data.media) ? data.media.filter(m => m.subType === '1').length : 0,
      diagnosticCartridges: Array.isArray(data.media) ? data.media.filter(m => m.subType === '3').length : 0,

      // Utilization calculations
      slotUtilization: processedPhysicalLibrary.storageSlotCount > 0 ?
        Math.round((processedPhysicalLibrary.mediaInStorageCount / processedPhysicalLibrary.storageSlotCount) * 100 * 10) / 10 : 0,
      driveUtilization: Array.isArray(data.drives) && data.drives.length > 0 ?
        Math.round((data.drives.filter(d => d.status === 1).length / data.drives.length) * 100 * 10) / 10 : 0,

      // Elements data under key (not as separate components)
      elements: processedElements,
      elementsCount: processedElements.length,
      elementsAccessible: processedElements.filter(e => e.accessible).length,
      elementsNotAccessible: processedElements.filter(e => !e.accessible).length,

      // Segments data under key (not as separate components)
      segments: processedSegments,
      segmentsCount: processedSegments.length,
      segmentsByOwner: this.groupSegmentsByOwner(processedSegments),

      // License data under key (not as separate components) - from Figure 129: license
      licenses: processedPhysicalLibrary.licenses || [],
      licensesCount: processedPhysicalLibrary.licensesCount || 0,
      licensesInstalled: processedPhysicalLibrary.licensesInstalled || 0,
      licensesExpired: processedPhysicalLibrary.licensesExpired || 0,
      licensesActive: (processedPhysicalLibrary.licenses || []).filter(l => l.isActive).length,
      licensesByType: this.groupLicensesByType(processedPhysicalLibrary.licenses || []),
      licensesUtilization: this.calculateLicensesUtilization(processedPhysicalLibrary.licenses || []),

      // Summary data
      summary_name: processedPhysicalLibrary.name,
      summary_model: processedPhysicalLibrary.productId,
      summary_serialNumber: processedPhysicalLibrary.logicalSerialNumber || processedPhysicalLibrary.serialNumber,
      summary_status: processedPhysicalLibrary.stateText,
      summary_operational: processedPhysicalLibrary.operational,
      summary_message: this.generateRealisticMessage(processedPhysicalLibrary),
    };

    return config;
  }

  /**
   * Get architecture items for main library/device
   * NOTE: Device item is created in QuantumScalarArchitectureManager as root item
   * to avoid duplicate hostcfg_id items
   */
  public getArchitectureItems(
    data: TapeLibraryData,
    hostcfgId: string,
    hwType: string
  ): TapeArchitectureItem[] {
    // Return empty array - device item is created in ArchitectureBuilder as root
    return [];
  }

  /**
   * Generate performance metrics for library/device (similar to TS4500DeviceHandler)
   */
  public generatePerformance(data: TapeLibraryData, hostcfgId: string, timestamp: string): Record<string, any> {
    const libraryId = hostcfgId;
    const result: Record<string, any> = {};
    const processedPhysicalLibrary = this.additionalData.processedPhysicalLibrary;
    const processedDrives = this.additionalData.processedDrives || [];

    // Calculate byte capacity analysis using QuantumScalarUtils
    const byteCapacityAnalysis = QuantumScalarUtils.calculateLibraryByteCapacity(data, this.additionalData);

    // Count drives with actual cartridges loaded (have barcode)
    const drivesWithCartridge = processedDrives.filter(drive => drive.barcode).length;

    // Get library activity reports (24-hour data similar to TS4500 libraryReports)
    const libraryActivity = this.additionalData.libraryActivity || [];

    const performanceData: Record<string, any> = {
      capacity_total: byteCapacityAnalysis.totalNativeCapacityBytes,
      capacity_compressed_total: byteCapacityAnalysis.totalCompressedCapacityBytes,
      drives_total: processedPhysicalLibrary?.driveCount || 0,
      drives_with_cartridge: drivesWithCartridge
    };

    // Add activity-based performance metrics if available and new (similar to TS4500 logic)
    const hasNewLibraryActivity = this.additionalData.activityDataStatus?.hasNewLibraryActivity;

    if (libraryActivity.length > 0 && hasNewLibraryActivity) {
      // Get current hour data from device time (similar to TS4500 latestReport)
      const currentHourData = this.getCurrentHourActivityData(libraryActivity);

      if (currentHourData) {
        // QuantumScalar reports in MB
        const dataReadMB = currentHourData.mbRead || 0;
        const dataWrittenMB = currentHourData.mbWritten || 0;

        // Convert MB to TB using TapeUtils
        performanceData.read = TapeUtils.convertMBtoTB(dataReadMB, 3);
        performanceData.write = TapeUtils.convertMBtoTB(dataWrittenMB, 3);
        performanceData.data_rate = TapeUtils.convertMBtoTB(dataReadMB + dataWrittenMB, 3);

        // Counter metrics - safe to set to 0 if no activity
        performanceData.mounts = currentHourData.mountCount || 0;

        this.additionalData.logger?.debug(`[QuantumScalarDeviceHandler] Added activity metrics: read=${dataReadMB}MB, write=${dataWrittenMB}MB, mounts=${currentHourData.mountCount}`, 1);
      }
    } else if (!hasNewLibraryActivity) {
      // No new activity data - only set counter metrics to 0, skip throughput metrics (similar to TS4500)
      performanceData.mounts = 0;
      // Skip: read, write, data_rate - these will be null/undefined and won't be stored
    }

    result[libraryId] = {
      [timestamp]: performanceData
    };

    return result;
  }

  /**
   * Get current hour activity data from 24-hour library activity reports
   * Similar to TS4500's getLatestLibraryReport but uses hourOfDay logic
   */
  private getCurrentHourActivityData(libraryActivity: any[]): any | null {
    if (!Array.isArray(libraryActivity) || libraryActivity.length === 0) {
      return null;
    }

    // Get device current hour from system time
    const systemDateTime = this.additionalData.systemDateTime;
    let currentHour = new Date().getHours(); // fallback

    if (systemDateTime?.time) {
      // Parse time format "21:34:02"
      const timeParts = systemDateTime.time.split(':');
      currentHour = parseInt(timeParts[0], 10); // Hour 0-23
    }

    // Find activity data for current hour
    const currentHourData = libraryActivity.find(activity => activity.hourOfDay === currentHour);

    return currentHourData || null;
  }

  /**
   * Group segments by owner for easier analysis
   */
  private groupSegmentsByOwner(segments: any[]): Record<string, any[]> {
    return segments.reduce((groups, segment) => {
      const owner = segment.owner || 'Unknown';
      if (!groups[owner]) {
        groups[owner] = [];
      }
      groups[owner].push(segment);
      return groups;
    }, {} as Record<string, any[]>);
  }

  /**
   * Group licenses by type for easier analysis - from Figure 129: license
   */
  private groupLicensesByType(licenses: any[]): Record<string, any[]> {
    return licenses.reduce((groups, license) => {
      const typeText = license.typeText || 'Unknown';
      if (!groups[typeText]) {
        groups[typeText] = [];
      }
      groups[typeText].push(license);
      return groups;
    }, {} as Record<string, any[]>);
  }

  /**
   * Calculate licenses utilization summary - from Figure 129: license
   */
  private calculateLicensesUtilization(licenses: any[]): Record<string, any> {
    const utilizationData = {
      totalLicenses: licenses.length,
      installedLicenses: licenses.filter(l => l.installed).length,
      activeLicenses: licenses.filter(l => l.isActive).length,
      expiredLicenses: licenses.filter(l => l.isExpired).length,
      permanentLicenses: licenses.filter(l => l.isPermanent).length,
      quantityBasedLicenses: licenses.filter(l => l.quantity > 1).length,
      utilizationByType: {} as Record<string, any>
    };

    // Calculate utilization by license type
    licenses.forEach(license => {
      const typeText = license.typeText || 'Unknown';
      if (!utilizationData.utilizationByType[typeText]) {
        utilizationData.utilizationByType[typeText] = {
          count: 0,
          totalQuantity: 0,
          usedQuantity: 0,
          utilizationPercentage: 0,
          installed: 0,
          active: 0,
          expired: 0
        };
      }

      const typeData = utilizationData.utilizationByType[typeText];
      typeData.count++;
      typeData.totalQuantity += license.quantity || 0;
      typeData.usedQuantity += license.usedQuantity || 0;
      if (license.installed) typeData.installed++;
      if (license.isActive) typeData.active++;
      if (license.isExpired) typeData.expired++;

      // Calculate utilization percentage
      if (typeData.totalQuantity > 0) {
        typeData.utilizationPercentage = Math.round((typeData.usedQuantity / typeData.totalQuantity) * 100 * 10) / 10;
      }
    });

    return utilizationData;
  }

  /**
   * Generate realistic library summary message based on processed data
   */
  protected generateRealisticMessage(processedPhysicalLibrary: any): string {
    if (processedPhysicalLibrary.operational) {
      return `Library ${processedPhysicalLibrary.name} is operational and ready for backup operations`;
    } else if (processedPhysicalLibrary.mode === 2) {
      return `Library ${processedPhysicalLibrary.name} is offline`;
    } else if (processedPhysicalLibrary.state === 2) {
      return `Library ${processedPhysicalLibrary.name} is not ready - check device status`;
    } else {
      return `Library ${processedPhysicalLibrary.name} status: ${processedPhysicalLibrary.stateText}`;
    }
  }

  /**
   * Generate health status based on processed physical library data
   */
  public generateHealthStatus(data: TapeLibraryData, hostcfgId: string): HealthStatusItem[] {
    const processedPhysicalLibrary = this.additionalData.processedPhysicalLibrary;

    if (!processedPhysicalLibrary) {
      return [{
        name: 'QuantumScalar Library',
        item_id: hostcfgId,
        status: 'unknown',
        data: 'No physical library data available'
      }];
    }

    const status: 'ok' | 'warning' | 'error' | 'unknown' = processedPhysicalLibrary.operational ? 'ok' :
      (processedPhysicalLibrary.systemStatus === 2 ? 'warning' :
        (processedPhysicalLibrary.systemStatus === 3 ? 'error' : 'unknown'));

    const statusMessage = this.generateRealisticMessage(processedPhysicalLibrary);

    return [{
      name: processedPhysicalLibrary.name || 'QuantumScalar Library',
      item_id: hostcfgId,
      status,
      data: statusMessage
    }];
  }
}