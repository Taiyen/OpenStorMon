/**
 * TS4500 Drive Handler
 * Processes drive configuration data
 */

import { UtilityFunctions } from '../../../ts-modules/UtilityFunctions';
import {
  BaseComponentHandler,
  TapeLibraryData,
  TapeComponentType,
  TapeArchitectureItem,
  DriveInfo
} from '../../../tape-core';
import { HealthStatusItem } from '../../../tape-core/base/ComponentHandler';
import { LocationUtils } from '../../../tape-core/utils/LocationUtils';
import { TapeUtils } from '../../../tape-core/utils/TapeUtils';

/**
 * Handler for TS4500 drives
 */
export class TS4500DriveHandler extends BaseComponentHandler {
  public readonly componentType: TapeComponentType = 'drives';
  private additionalData: any;

  constructor(additionalData?: any) {
    super();
    this.additionalData = additionalData || {};
  }

  public setAdditionalData(additionalData: any): void {
    this.additionalData = additionalData;
  }

  /**
   * Validate drive data
   */
  public validateData(data: TapeLibraryData): boolean {
    return super.validateData(data) && data.drives && Array.isArray(data.drives);
  }

  /**
   * Process drive configuration
   */
  public processComponent(data: TapeLibraryData, hostcfgId: string, timestamp: number): Record<string, any> {
    const result: Record<string, any> = {};

    for (const drive of data.drives) {
      if (drive.id) {
        const config = this.createDriveConfiguration(drive, timestamp);
        const driveId = `${hostcfgId}_${drive.id}`;
        result[driveId] = config;
      }
    }

    return result;
  }

  /**
   * Get architecture items for drives and their related ports
   */
  public getArchitectureItems(
    data: TapeLibraryData,
    hostcfgId: string,
    hwType: string
  ): TapeArchitectureItem[] {
    const items: TapeArchitectureItem[] = [];

    if (!data.drives || data.drives.length === 0) {
      return items;
    }

    // Get port data from additional data
    const fcPorts = this.additionalData?.fcPorts || [];
    const sasPorts = this.additionalData?.sasPorts || [];
    const logicalLibraries = this.additionalData?.logicalLibraries || [];
    const libraryGroupId = `library_${hostcfgId}_id`;
    const frameGroupId = `frames_${hostcfgId}_id`;
    // Create mapping for logical libraries
    const logicalLibraryMapping = this.createLogicalLibraryMapping(logicalLibraries, data);

    data.drives.forEach(drive => {
      const driveId = `${hostcfgId}_${drive.id}`; // eg: 12345-6xxxx-x7890_drive_F1C4R1
      const driveLabel = `${drive.location.replace('drive_', '')}`;
      // Determine parent logical library
      let parentLL = null;
      if (drive.logicalLibrary) {
        parentLL = this.findLogicalLibraryName(drive.logicalLibrary, logicalLibraryMapping);
      }
      // Determine parent frame
      let parentFrame = null;
      if (drive.location) {
        parentFrame = LocationUtils.extractFrameFromLocation(drive.location);
      }

      const parents = parentLL
        ? [hostcfgId, `drives_${hostcfgId}_id`, libraryGroupId, frameGroupId, `${hostcfgId}_${parentLL}`]
        : [hostcfgId, `drives_${hostcfgId}_id`, libraryGroupId, frameGroupId];

      if (parentFrame) {
        parents.push(`${hostcfgId}_frame_${parentFrame}`);
      }

      // Add drive item
      items.push({
        hostcfg_id: hostcfgId,
        hw_type: hwType,
        item_id: driveId,
        label: driveLabel,
        parents: parents,
        subsystem: 'drive',
        wwn: drive.wwnn ? UtilityFunctions.formatWWN(drive.wwnn) : undefined
      });

      // // Add FC Ports for this drive
      // const driveFcPorts = fcPorts.filter(port => port.driveLocation === drive.location);
      // driveFcPorts.forEach(port => {
      //   const portId = port.location;
      //   items.push({
      //     hostcfg_id: hostcfgId,
      //     hw_type: hwType,
      //     item_id: `${hostcfgId}_${portId}`,
      //     label: `FC Port ${port.location}`,
      //     parents: [...parents, `${hostcfgId}_${driveId}`],
      //     subsystem: 'fcport'
      //   });
      // });

      // // Add SAS Ports for this drive
      // const driveSasPorts = sasPorts.filter(port => port.driveLocation === drive.location);
      // driveSasPorts.forEach(port => {
      //   const portId = port.location;
      //   items.push({
      //     hostcfg_id: hostcfgId,
      //     hw_type: hwType,
      //     item_id: `${hostcfgId}_${portId}`,
      //     label: `SAS Port ${port.location}`,
      //     parents: [...parents, `${hostcfgId}_${driveId}`],
      //     subsystem: 'sasport'
      //   });
      // });
    });

    return items;
  }

  /**
   * Create logical library mapping for drive assignment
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
   * Find logical library name for a given reference
   */
  private findLogicalLibraryName(reference: string | null | undefined, mapping: Map<string, string>): string | null {
    if (!reference) return null;
    return mapping.get(reference) || null;
  }

  /**
   * Find drive report that matches the given drive
   */
  private findDriveReport(drive: DriveInfo, driveReports: any[]): any | null {
    if (!driveReports || driveReports.length === 0) {
      return null;
    }

    // Try to match by location first, then by serial number
    return driveReports.find(report =>
      report.location === drive.location ||
      report.sn === drive.serialNumber
    ) || null;
  }

  /**
   * Round number to specified decimal places
   */
  private roundTo(value: number, decimals: number): number {
    const factor = Math.pow(10, decimals);
    return Math.round(value * factor) / factor;
  }

  /**
   * Get the latest drive report for a specific drive
   */
  private getLatestDriveReport(driveReport: any): any | null {
    // Since we're already filtering by specific drive, just return the report if it exists
    return driveReport || null;
  }

  /**
   * Generate performance metrics for drives
   * Processes all drives - those with new reports get report data, others get base metrics
   * All reports in newDriveReports have the SAME time (filtered by collector)
   */
  public generatePerformance(data: TapeLibraryData, hostcfgId: string, timestamp: string): Record<string, any> {
    const result: Record<string, any> = {};

    // Get NEW drive reports (all have same time - filtered by TS4500Collector)
    const newDriveReports = this.additionalData.newDriveReports || [];

    for (const drive of data.drives as DriveInfo[]) {
      if (!drive.id) continue;

      const driveId = `${hostcfgId}_${drive.id}`; // eg: 12345-6xxxx-x7890_drive_F1C4R1

      // Find matching report for this drive (newDriveReports contains all drives from LATEST time)
      const driveReport = this.findDriveReport(drive, newDriveReports);

      // Calculate base metrics (current state of drive)
      const baseMetrics = {
        drive_operation: this.normalizeOperationToNumber(drive.operation),
        drive_has_cartridge: drive.volser ? 1 : 0,
        utilization_percent: this.calculateDriveUtilization(drive),
        drive_cartridge_name: drive.volser ? drive.volser : ""
      };

      if (driveReport) {
        // We have report data - store BOTH:
        // 1. BaseMetrics under current timestamp (current state)
        // 2. Report metrics under report timestamp (historical data)
        const reportTimestamp = Math.floor(new Date(driveReport.time).getTime() / 1000).toString();
        const dataReadByHostMB = (driveReport.dataReadByHosts || driveReport.dataReadByHost || 0);
        const dataWrittenByHostMB = (driveReport.dataWrittenByHosts || driveReport.dataWritenByHost || 0);
        const dataWrittenToCartridgesMB = (driveReport.dataWrittenToCartridges || 0);

        // Report metrics (historical data from report)
        const reportMetrics: Record<string, any> = {
          // Convert MB to TB using TapeUtils
          read: TapeUtils.convertMBtoTB(dataReadByHostMB, 3),
          write: TapeUtils.convertMBtoTB(dataWrittenByHostMB, 3),
          data_rate: TapeUtils.convertMBtoTB(dataReadByHostMB + dataWrittenByHostMB, 3),
          compressed_data_write: TapeUtils.convertMBtoTB(dataWrittenToCartridgesMB, 3),

          // Counter metrics
          mounts: driveReport.mounts || 0,
          cleans: driveReport.cleans || 0,
          read_error: driveReport.errorsCorrectedRead || 0,
          write_error: driveReport.errorsCorrectedWrite || 0,
          uncorected_error: driveReport.errorsUncorrected || 0
        };

        // Calculate compression ratio (avoid division by zero)
        if (dataWrittenByHostMB > 0 && dataWrittenToCartridgesMB > 0) {
          reportMetrics.compression_ratio = this.roundTo(dataWrittenByHostMB / dataWrittenToCartridgesMB, 2);
        } else {
          reportMetrics.compression_ratio = null;
        }

        // Store BOTH: baseMetrics under current timestamp AND report metrics under report timestamp
        result[driveId] = {
          [timestamp]: baseMetrics,           // Current state under current time
          [reportTimestamp]: reportMetrics    // Report data under report time
        };
      } else {
        // No report data - store only base metrics with current timestamp (current state of drive)
        result[driveId] = {
          [timestamp]: baseMetrics
        };
      }
    }

    return result;
  }

  /**
 * Calculate drive utilization percentage based on TS4500 operation states
 * Uses actual TS4500 states: null, empty, loading, ready, unloading, unloaded
 */
  private calculateDriveUtilization(drive: any): number {
    const operation = (drive.operation || '').toLowerCase().trim();

    // Map TS4500 operation states to utilization percentages
    switch (operation) {
      case 'null':
        return 0;    // Drive is not online

      case 'empty':
        return 0;    // No cartridge present

      case 'loading':
        return 90;   // Cartridge loading and optimizing - high activity

      case 'ready':
        return 70;   // Cartridge loaded and ready for operations - medium utilization

      case 'unloading':
        return 80;   // Cartridge unloading - high activity

      case 'unloaded':
        return 10;   // Cartridge ejected but still present - minimal utilization

      default:
        // Unknown operation state - return 0 (no estimates)
        return 0;
    }
  }

  /**
   * Create drive configuration
   */
  private createDriveConfiguration(drive: any, timestamp: number): any {
    // Find matching drive report for this drive
    const driveReports = this.additionalData.driveReports || [];
    const driveReport = this.findDriveReport(drive, driveReports);
    const latestReport = this.getLatestDriveReport(driveReport);

    const config: any = {
      timestamp,
      type: 'drive',
      // Physical (flattened)
      location: drive.location,
      frameId: LocationUtils.extractFrameFromLocation(drive.location),
      serialNumber: drive.serialNumber,
      model: drive.model,
      mtm: drive.mtm,
      firmware: drive.firmware,
      column: LocationUtils.parseLocationByType(drive.location, 'drives').column,
      row: LocationUtils.parseLocationByType(drive.location, 'drives').row,

      // Interface (flattened)
      interfaceType: drive.interface,
      interfaceMode: drive.interfaceMode,
      wwnn: drive.wwnn,

      // Capability (flattened)
      mediaType: drive.mediaType,
      encryptionCapable: drive.encryption === 'enabled',
      compressionCapable: true,

      // Operational (flattened)
      operation: drive.operation || 'unknown',
      powerStatus: this.mapOperationToPowerStatus(drive.operation),
      presenceStatus: this.mapStatusToPresenceStatus(drive.status),
      cartridgeLoaded: !!drive.volser,
      currentVolser: drive.volser || null,
      status: drive.status || 'unknown',

      // Logical library
      logicalLibrary: drive.logicalLibrary || null,
      logicalLibraryId: drive.logicalLibrary || null
    };

    // Add drive report data if available (for configuration display)
    if (latestReport) {
      config.reportTime = latestReport.time;
      config.reportDuration = latestReport.duration || 3600;
      config.reportMounts = latestReport.mounts || 0;
      config.reportCleans = latestReport.cleans || 0;
      config.reportDataReadByHostBytes = (latestReport.dataReadByHosts || latestReport.dataReadByHost || 0) * 1024 * 1024;
      config.reportDataWrittenByHostBytes = (latestReport.dataWrittenByHosts || latestReport.dataWritenByHost || 0) * 1024 * 1024;
      config.reportDataWrittenToCartridgesBytes = (latestReport.dataWrittenToCartridges || 0) * 1024 * 1024;
      config.reportErrorsCorrectedRead = latestReport.errorsCorrectedRead || 0;
      config.reportErrorsCorrectedWrite = latestReport.errorsCorrectedWrite || 0;
      config.reportErrorsUncorrected = latestReport.errorsUncorrected || 0;
      config.reportCompressionRatio = (latestReport.dataWrittenByHosts > 0 && latestReport.dataWrittenToCartridges > 0) ?
        this.roundTo(latestReport.dataWrittenByHosts / latestReport.dataWrittenToCartridges, 2) : null;
      config.reportTemperatureAverage = latestReport.temperatureAverage;
      config.reportTemperatureMin = latestReport.temperatureMin;
      config.reportTemperatureMax = latestReport.temperatureMax;
      config.reportHumidityAverage = latestReport.humidityAverage;
      config.reportHumidityMin = latestReport.humidityMin;
      config.reportHumidityMax = latestReport.humidityMax;
    }

    return config;
  }

  /**
   * Map TS4500 operation state to power status
   */
  private mapOperationToPowerStatus(operation: string): string {
    if (!operation) return 'Unknown';

    const operationLower = operation.toLowerCase().trim();
    switch (operationLower) {
      case 'null':
        return 'Offline';
      case 'empty':
      case 'ready':
      case 'loading':
      case 'unloading':
      case 'unloaded':
        return 'Online';
      default:
        return 'Unknown';
    }
  }

  /**
   * Map drive status to presence status
   */
  private mapStatusToPresenceStatus(status: string): string {
    if (!status) return 'Unknown';

    const statusLower = status.toLowerCase().trim();
    switch (statusLower) {
      case 'ok':
      case 'online':
      case 'ready':
        return 'Present';
      case 'offline':
      case 'error':
        return 'Not Present';
      default:
        return 'Unknown';
    }
  }

  /**
   * Normalize operation to numeric value
   */
  private normalizeOperationToNumber(operation: string): number {
    if (!operation) return 0;
    /*
    null	The drive is not online.
    empty	No cartridge is present.
    loading	Cartridge is loading and doing initial optimization after first mount.
    ready	Cartridge is loaded and ready for host operations.
    unloading	Cartridge is unloading after eject.
    unloaded	Cartridge is ejected but still present.
    */
    const operationMap: Record<string, number> = {
      'null': 0,
      'empty': 1,
      'loading': 2,
      'ready': 3,
      'unloading': 4,
      'unloaded': 5,
    };

    const normalized = operation.toLowerCase().trim();
    return operationMap[normalized] || 0;
  }

  /**
   * Generate drives health status based on IBM TS4500 documentation
   */
  public generateHealthStatus(data: TapeLibraryData, hostcfgId: string): HealthStatusItem[] {
    return data.drives.map(drive => {
      let status: 'ok' | 'warning' | 'error' | 'unknown' = 'unknown';
      let statusMessage = 'Drive status is unknown';

      // Map IBM TS4500 drive states to internal status according to documentation
      const driveState = (drive as any).state || drive.status; // Use raw state from API

      switch (driveState) {
        case 'online':
          status = 'ok';
          statusMessage = 'Drive is communicating with library and responding to SCSI commands';

          // Check operation for more detail
          const operation = (drive as any).operation;
          if (operation === 'ready') {
            statusMessage = 'Drive is loaded with cartridge and ready for host operations';
          } else if (operation === 'empty') {
            statusMessage = 'Drive is online but no cartridge is present';
          } else if (operation === 'loading') {
            statusMessage = 'Cartridge is loading and doing initial optimization';
          } else if (operation === 'unloading') {
            statusMessage = 'Cartridge is unloading after eject';
          }
          break;

        case 'cleaning':
          status = 'warning';
          statusMessage = 'Drive cleaning is in progress';
          break;

        case 'updating':
          status = 'warning';
          statusMessage = 'Drive firmware is being updated';
          break;

        case 'resetRequired':
          status = 'warning';
          statusMessage = 'Drive reset required to activate new firmware level';
          break;

        case 'unreachable':
          status = 'warning';
          statusMessage = 'Drive not responding to library ping - may need power cycle reset';
          break;

        case 'initializing':
          status = 'warning';
          statusMessage = 'Drive is logging in to library - initialization in progress';
          break;

        case 'restarting':
          status = 'warning';
          statusMessage = 'Library-controlled reset in progress (firmware update or manual reset)';
          break;

        case 'inServiceMode':
          status = 'error';
          statusMessage = 'Drive is offline for service - not available for data operations';
          break;

        case 'unknown':
          status = 'unknown';
          statusMessage = 'LCC Node Card may be unreachable - reset LCC node card if issue persists';
          break;

        default:
          status = 'unknown';
          statusMessage = `Unknown drive state: ${driveState} - verify drive status`;
          break;
      }

      // Generate the same item_id as in architecture
      const driveId = `${hostcfgId}_${drive.id}`;

      return {
        name: drive.location || `Drive ${drive.serialNumber}`,
        item_id: driveId,
        status: status,
        data: statusMessage,
        location: LocationUtils.getLocationDescription(drive.location, 'drives') || undefined,
      };
    });
  }
}