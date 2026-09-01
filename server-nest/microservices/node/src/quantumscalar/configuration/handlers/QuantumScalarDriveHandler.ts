/**
 * QuantumScalar Drive Handler
 * Processes drive configuration, architecture, and performance
 * Based on TS4500DriveHandler pattern for consistency
 */

import {
  BaseComponentHandler,
  TapeLibraryData,
  TapeComponentType,
  TapeArchitectureItem,
  DriveInfo
} from '../../../tape-core';
import { HealthStatusItem } from '../../../tape-core/base/ComponentHandler';
import { UtilityFunctions } from '../../../ts-modules/UtilityFunctions';
import { ParentManager } from './QuantumScalarRobotHandler';
import { TapeUtils } from '../../../tape-core/utils/TapeUtils';

/**
 * Handler for QuantumScalar drives
 */
export class QuantumScalarDriveHandler extends BaseComponentHandler {
  public readonly componentType: TapeComponentType = 'drives';
  private additionalData: any = {};
  private parentManager?: ParentManager;

  constructor(additionalData?: any) {
    super();
    this.additionalData = additionalData || {};
  }

  /**
   * Set additional data for handler
   */
  public setAdditionalData(additionalData: any): void {
    this.additionalData = additionalData;
  }

  public setParentManager(parentManager: ParentManager): void {
    this.parentManager = parentManager;
  }

  /**
   * Validate drive data - now checks processed drives from collector
   */
  public validateData(data: TapeLibraryData): boolean {
    if (!super.validateData(data)) return false;

    // Check if we have processed drives from collector
    const processedDrives = this.additionalData?.processedDrives;
    if (!processedDrives || !Array.isArray(processedDrives)) {
      return false;
    }

    // Validate processed drives have required fields
    return processedDrives.every((drive: any) =>
      drive.logicalSerialNumber &&
      drive.mode !== undefined &&
      drive.state !== undefined &&
      drive.status !== undefined
    );
  }

  /**
   * Get architecture items for drives with WWN formatting support and logical library support
   */
  public getArchitectureItems(
    data: TapeLibraryData,
    hostcfgId: string,
    hwType: string
  ): TapeArchitectureItem[] {
    const items: TapeArchitectureItem[] = [];
    const processedDrives = this.additionalData?.processedDrives || [];

    if (processedDrives.length === 0) {
      return items;
    }

    // Get logical libraries (partitions) from additional data - use processedPartitions like other handlers
    const logicalLibraries = this.additionalData?.processedPartitions || [];
    const libraryGroupId = `library_${hostcfgId}_id`;

    // Create mapping for logical libraries (partitions)
    const logicalLibraryMapping = this.createLogicalLibraryMapping(logicalLibraries, data);

    processedDrives.forEach((drive: any) => {
      // Use logicalSerialNumber as unique identifier (C42B023008, C42B023000, etc.)
      const driveId = this.generateComponentId(hostcfgId, 'drive', drive.logicalSerialNumber);

      const driveLabel = this.formatDriveLabel(drive);

      // Determine parent logical library from drive.owner field
      let parentLL = null;

      if (drive.owner) {
        parentLL = this.findLogicalLibraryName(drive.owner, logicalLibraryMapping);
      }

      // Use centralized parent management if available, then add logical library support
      let driveParents: string[];
      if (this.parentManager) {
        // Get base parents from parent manager
        driveParents = this.parentManager.getComponentParents('drive', hostcfgId, {
          frame: drive.coordinate_frame,
          rack: drive.coordinate_rack,
          section: drive.coordinate_section,
          column: drive.coordinate_column,
          row: drive.coordinate_row,
          type: drive.coordinate_type
        });

        // Add logical library (partition) as additional parent if drive has owner
        if (parentLL) {
          driveParents.push(`${hostcfgId}_partition_${parentLL}`);
        }

      } else {
        // Fallback with logical library support (QuantumScalar structure without frames)
        driveParents = parentLL
          ? [hostcfgId, `drives_${hostcfgId}_id`, libraryGroupId, `${hostcfgId}_partition_${parentLL}`]
          : [hostcfgId, `drives_${hostcfgId}_id`, libraryGroupId];
      }

      // Format WWN from address field (WWN)
      const formattedWWN = drive.address ? UtilityFunctions.formatWWN(drive.address) : undefined;

      items.push({
        hostcfg_id: hostcfgId,
        hw_type: hwType,
        item_id: driveId,
        label: driveLabel,
        parents: driveParents,
        subsystem: 'drive',
        wwn: formattedWWN
      });
    });

    return items;
  }

  /**
   * Generate performance metrics for drives (similar to TS4500DriveHandler)
   */
  public generatePerformance(data: TapeLibraryData, hostcfgId: string, timestamp: string): Record<string, any> {
    const result: Record<string, any> = {};

    // Get drive activity details for performance metrics
    const driveActivityDetails = this.additionalData.driveActivityDetails || [];

    for (const drive of data.drives as DriveInfo[]) {
      const driveId = this.generateComponentId(hostcfgId, 'drive', drive.logicalSerialNumber);

      const performanceData: Record<string, any> = {
        drive_has_cartridge: drive.barcode ? 1 : 0,
        drive_cartridge_name: drive.barcode ? drive.barcode : "",
        // 2 - ready, 1 - empty, 0 - null
        drive_operation: drive.barcode ? (drive.barcode !== "" ? 2 : 1) : 0
      };

      // Add activity-based performance metrics if available (even if no new data, for debugging)
      const hasNewDriveActivity = this.additionalData.activityDataStatus?.hasNewDriveActivity;


      if (driveActivityDetails.length > 0) {
        // Find activity data for this specific drive
        const driveActivity = this.findDriveActivityData(drive, driveActivityDetails);

        if (driveActivity) {
          // Get current hour data for this drive
          const currentHourData = this.getCurrentHourDriveActivityData(driveActivity);

          if (currentHourData) {
            // Calculate metrics according to TS4500 pattern (QuantumScalar reports in MB)
            const dataReadMB = currentHourData.mbRead || 0;
            const dataWrittenMB = currentHourData.mbWritten || 0;

            // Convert MB to TB using TapeUtils
            performanceData.read = TapeUtils.convertMBtoTB(dataReadMB, 3);
            performanceData.write = TapeUtils.convertMBtoTB(dataWrittenMB, 3);
            performanceData.data_rate = TapeUtils.convertMBtoTB(dataReadMB + dataWrittenMB, 3);

            // Counter metrics - safe to set to 0 if no activity
            performanceData.mounts = currentHourData.mountCount || 0;

          }
        }
      }

      if (!hasNewDriveActivity) {
        // No new activity data - only set counter metrics to 0, skip throughput metrics (similar to TS4500)
        performanceData.mounts = 0;

        // Skip: read, write, data_rate - these will be null/undefined and won't be stored
      }

      result[driveId] = {
        [timestamp]: performanceData
      };
    }

    return result;
  }

  /**
   * Find drive activity data that matches the given drive
   */
  private findDriveActivityData(drive: DriveInfo, driveActivityDetails: any[]): any | null {
    if (!driveActivityDetails || driveActivityDetails.length === 0) {
      return null;
    }
    // Try to match by logical serial number, physical serial number, or element address
    const matchedActivity = driveActivityDetails.find(activityDetail => {
      // In the API response structure, drive info is directly in the activityDetail, not nested in "drive"
      const logicalSN = activityDetail.logicalSerialNumber;
      const physicalSN = activityDetail.physicalSerialNumber;


      return logicalSN === drive.logicalSerialNumber ||
        physicalSN === drive.serialNumber ||
        activityDetail.elementAddress === drive.elementAddress;
    });

    return matchedActivity || null;
  }

  /**
   * Get current hour activity data for specific drive from 24-hour drive activity details
   * Similar to TS4500's getLatestDriveReport but uses hourOfDay logic
   */
  private getCurrentHourDriveActivityData(driveActivity: any): any | null {
    // Check for correct structure based on API response
    if (!driveActivity || !driveActivity.driveActivityStatisticsList) {
      return null;
    }

    // Get device current hour from system time
    const systemDateTime = this.additionalData.systemDateTime;
    let currentHour = new Date().getHours(); // fallback

    // if (systemDateTime?.time) {
    //   // Parse time format "21:34:02"
    //   const timeParts = systemDateTime.time.split(':');
    //   currentHour = parseInt(timeParts[0], 10); // Hour 0-23
    // }

    // Access the correct nested structure: driveActivityStatisticsList.driveActivityStatistics
    const statisticsList = driveActivity.driveActivityStatisticsList;
    if (!statisticsList || !statisticsList.driveActivityStatistics) {
      return null;
    }

    // Find activity data for current hour in this drive's 24-hour statistics
    const driveStatistics = Array.isArray(statisticsList.driveActivityStatistics)
      ? statisticsList.driveActivityStatistics
      : [statisticsList.driveActivityStatistics];

    const currentHourData = driveStatistics.find(stat => stat.hourOfDay === currentHour);

    // console.log(`[QuantumScalarDriveHandler.getCurrentHourDriveActivityData] Current hour: ${currentHour}, found data:`, !!currentHourData);
    // if (currentHourData) {
    //   console.log(`[QuantumScalarDriveHandler.getCurrentHourDriveActivityData] Current hour data:`, currentHourData);
    // }

    return currentHourData || null;
  }

  /**
   * Process drive configuration using processed data from collector
   * Uses flat objects created by QuantumScalarCollector.processDrives()
   */
  public processComponent(data: TapeLibraryData, hostcfgId: string, timestamp: number): Record<string, any> {
    const result: Record<string, any> = {};

    if (!this.validateData(data)) {
      return result;
    }

    // Use processed drives from collector instead of raw drives data
    const processedDrives = this.additionalData?.processedDrives || [];

    // Get logical libraries (partitions) for drive assignment - use processedPartitions like other handlers
    const logicalLibraries = this.additionalData?.processedPartitions || [];
    const logicalLibraryMapping = this.createLogicalLibraryMapping(logicalLibraries, data);
    // console.log('[QuantumScalarDriveHandler.processComponent] processedDrives count:', processedDrives.length);

    processedDrives.forEach((drive: any) => {
      const driveId = this.generateComponentId(hostcfgId, 'drive', drive.logicalSerialNumber);

      // Find logical library name from owner field
      let logicalLibrary = null;
      let logicalLibraryId = null;
      if (drive.owner) {
        logicalLibrary = this.findLogicalLibraryName(drive.owner, logicalLibraryMapping);
        logicalLibraryId = drive.owner;
      }

      // Simply spread the processed drive data and add timestamp, type, and logical library info
      result[driveId] = {
        timestamp,
        type: 'drive',
        ...drive, // All properties are already flattened and processed by collector

        // Add logical library information (similar to TS4500)
        logicalLibrary: logicalLibrary,
        logicalLibraryId: logicalLibraryId
      };
    });

    return result;
  }

  /**
   * Format drive label for architecture - simple label without brackets
   */
  private formatDriveLabel(drive: any): string {
    // Use driveNumber if available, otherwise use logicalSerialNumber or elementAddress
    const driveNumber = drive.driveNumber ||
      (drive.logicalSerialNumber ? drive.logicalSerialNumber.replace(/[^0-9]/g, '') : '') ||
      drive.elementAddress ||
      'Unknown';

    return `Drive ${driveNumber}`;
  }

  /**
   * Safely extract drive settings with proper type checking
   */
  private extractDriveSettings(settings: any): any {
    if (!settings) return undefined;

    return {
      controlPath: this.extractControlPathSettings(settings.controlPath),
      dataPath: TapeUtils.mapDataPathType(settings.dataPath),
      dataPathCode: settings.dataPath,
      encryption: this.extractEncryptionSettings(settings.encryption),
      license: settings.license
    };
  }

  /**
   * Safely extract control path settings
   */
  private extractControlPathSettings(controlPath: any): any {
    if (!controlPath || typeof controlPath !== 'object') return undefined;

    return {
      primary: controlPath.primary,
      type: TapeUtils.mapControlPathType(controlPath.type),
      typeCode: controlPath.type
    };
  }

  /**
   * Safely extract encryption settings
   */
  private extractEncryptionSettings(encryption: any): any {
    if (!encryption || typeof encryption !== 'object') return undefined;

    return {
      method: TapeUtils.mapEncryptionMethod(encryption.method),
      methodCode: encryption.method,
      fips: encryption.fips
    };
  }

  /**
   * Get encryption method text with safe type checking
   */
  private getEncryptionMethodText(settings: any): string {
    if (!settings || typeof settings !== 'object') return 'None';
    if (!settings.encryption || typeof settings.encryption !== 'object') return 'None';

    return TapeUtils.mapEncryptionMethod(settings.encryption.method);
  }

  /**
   * Generate health status for drives based on processed data
   */
  public generateHealthStatus(data: TapeLibraryData, hostcfgId: string): HealthStatusItem[] {
    const processedDrives = this.additionalData?.processedDrives || [];

    return processedDrives.map((drive: any) => {
      let status: 'ok' | 'warning' | 'error' | 'unknown' = 'unknown';
      let statusMessage = 'Drive status is unknown';

      // Status logic based on Figure 36: drive
      if (drive.operational && drive.status === 1) { // Good/Operational
        status = 'ok';
        statusMessage = `Drive ${drive.logicalSerialNumber} is operational`;
      } else if (drive.status === 2) { // Failed
        status = 'error';
        statusMessage = `Drive ${drive.logicalSerialNumber} has failed`;
      } else if (drive.status === 3) { // Degraded
        status = 'warning';
        statusMessage = `Drive ${drive.logicalSerialNumber} is degraded`;
      } else if (drive.status === 6) { // Not Ready
        status = 'warning';
        statusMessage = `Drive ${drive.logicalSerialNumber} is not ready`;
      } else if (drive.status === 7) { // Firmware Updating
        status = 'warning';
        statusMessage = `Drive ${drive.logicalSerialNumber} is updating firmware`;
      }

      // Add cleaning status info if available
      if (drive.cleaningStatus > 0) {
        statusMessage += ` - Cleaning: ${drive.cleaningStatusText}`;
      }

      // Add loaded media info if available
      if (drive.barcode) {
        statusMessage += ` - Media: ${drive.barcode}`;
      }

      // Add mode and state info for context
      if (drive.modeText && drive.stateText) {
        statusMessage += ` (${drive.modeText}, ${drive.stateText})`;
      }

      return {
        name: this.formatDriveLabel(drive),
        item_id: this.generateComponentId(hostcfgId, 'drive', drive.logicalSerialNumber),
        status,
        data: statusMessage,
        location: drive.location || 'Unknown'
      };
    });
  }

  /**
   * Create logical library mapping for drive assignment (similar to TS4500)
   * Maps partition names to their display names
   */
  private createLogicalLibraryMapping(logicalLibraries: any[], data: TapeLibraryData): Map<string, string> {
    const mapping = new Map<string, string>();
    logicalLibraries.forEach(ll => {
      if (ll.name) {
        mapping.set(ll.name, ll.name);
      }
    });
    return mapping;
  }

  /**
   * Find logical library name for a given reference (similar to TS4500)
   * In QuantumScalar, this maps partition owner to partition name
   */
  private findLogicalLibraryName(reference: string | null | undefined, mapping: Map<string, string>): string | null {
    if (!reference) return null;
    return mapping.get(reference) || null;
  }
}