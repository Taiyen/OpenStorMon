/**
 * TS4500 Device/Library Handler
 * Processes main library/device configuration, architecture, and performance
 */

import {
  BaseComponentHandler,
  TapeLibraryData,
  TapeComponentType,
  TapeArchitectureItem,
  TapeLibraryConfig
} from '../../../tape-core';
import { HealthStatusItem } from '../../../tape-core/base/ComponentHandler';
import { TS4500Utils } from '../../utils/TS4500Utils';
import { StatusMapper } from '../../helpers/StatusMapper';
import { TapeUtils } from '../../../tape-core/utils/TapeUtils';

/**
 * Handler for TS4500 main library/device
 */
export class TS4500DeviceHandler extends BaseComponentHandler {
  public readonly componentType: TapeComponentType = 'library';
  private additionalData: any;
  private lifetimeMetrics: any;

  // Using shared constants and methods from TS4500Utils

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

  /**
   * Validate library data
   */
  public validateData(data: TapeLibraryData): boolean {
    return super.validateData(data) && data.library && typeof data.library === 'object';
  }

  /**
   * Process library/device configuration
   */
  public processComponent(data: TapeLibraryData, hostcfgId: string, timestamp: number): Record<string, any> {
    const libraryId = hostcfgId;
    const statusInfo = TS4500Utils.getDetailedStatusInfo(data.library.status, 'library');

    // Get additional library data from collected API response
    const libraryApiData = this.additionalData.libraryData || {};

    // Process library reports - use raw API data directly
    const libraryReports = this.additionalData.libraryReports || [];
    const latestReport = this.getLatestLibraryReport(libraryReports);

    // Calculate byte capacity analysis
    //console.log(`[TS4500DeviceHandler] Starting byte capacity analysis for library ${libraryId}`);
    const byteCapacityAnalysis = TS4500Utils.calculateLibraryByteCapacity(data, this.additionalData, this.lifetimeMetrics);
    const monthlyGrowthBytes = TS4500Utils.calculateMonthlyGrowthBytes(byteCapacityAnalysis.usedCapacityBytes, byteCapacityAnalysis.totalNativeCapacityBytes);
    //console.log(`[TS4500DeviceHandler] Byte capacity analysis completed for library ${libraryId}`);

    // Check M8 media compatibility
    const m8Compatibility = TS4500Utils.checkM8MediaCompatibility(data, this.additionalData);

    // Calculate weighted theoretical compression ratio based on actual cartridge mix
    const theoreticalCompressionRatio = TS4500Utils.calculateWeightedTheoreticalCompressionRatio(data, this.additionalData);

    const config: Record<string, any> = {};

    config[libraryId] = {
      timestamp,
      type: 'library',

      // Basic identification
      name: data.library.model || libraryApiData.name || 'Unknown',

      serialNumber: data.library.serialNumber,
      firmwareVersion: data.library.firmwareVersion,
      model: 'TS4500',
      mtm: libraryApiData.mtm || 'Unknown',

      // Status information with IBM descriptions
      status: statusInfo.originalStatus,
      normalizedStatus: statusInfo.normalizedStatus,
      statusSeverity: statusInfo.severity,
      statusDescription: statusInfo.description,
      requiresAttention: statusInfo.requiresAttention,

      // Capacity information
      totalSlots: data.library.totalSlots,
      usedSlots: data.library.usedSlots,
      totalDrives: data.library.totalDrives,
      assignedDrives: data.library.assignedDrives,
      totalCapacity: libraryApiData.totalCapacity || data.library.totalSlots,
      licensedCapacity: libraryApiData.licensedCapacity || data.library.totalSlots,
      totalCartridges: libraryApiData.totalCartridges || data.library.usedSlots,
      assignedCartridges: libraryApiData.assignedCartridges || data.library.usedSlots,

      // Utilization metrics
      slotUtilization: TS4500Utils.calculateSlotUsage(data.library.usedSlots, data.library.totalSlots),
      capacityUtilization: libraryApiData.totalCapacity ?
        Math.round((libraryApiData.totalCartridges / libraryApiData.totalCapacity) * 100 * 10) / 10 : 0,

      // Basic byte capacity metrics
      totalNativeCapacityBytes: byteCapacityAnalysis.totalNativeCapacityBytes,
      totalCompressedCapacityBytes: byteCapacityAnalysis.totalCompressedCapacityBytes,
      usedCapacityBytes: byteCapacityAnalysis.usedCapacityBytes,
      freeCapacityBytes: byteCapacityAnalysis.freeCapacityBytes,
      capacityUtilizationBytes: byteCapacityAnalysis.capacityUtilizationBytes,

      // Compression analysis
      averageCompressionRatio: byteCapacityAnalysis.averageCompressionRatio,
      theoreticalCompressionRatio: theoreticalCompressionRatio,
      compressionEfficiency: TS4500Utils.roundTo((byteCapacityAnalysis.averageCompressionRatio / theoreticalCompressionRatio) * 100, 1),

      // Growth projections
      projectedFullDate: byteCapacityAnalysis.projectedFullDate,
      monthlyGrowthBytes,
      estimatedMonthsToFull: TS4500Utils.calculateMonthsToFull(byteCapacityAnalysis.usedCapacityBytes, byteCapacityAnalysis.totalNativeCapacityBytes, monthlyGrowthBytes),

      // Readable formats for UI
      totalNativeCapacityTB: byteCapacityAnalysis.totalNativeCapacityTB,
      totalCompressedCapacityTB: byteCapacityAnalysis.totalCompressedCapacityTB,
      usedCapacityTB: byteCapacityAnalysis.usedCapacityTB,
      freeCapacityTB: byteCapacityAnalysis.freeCapacityTB,
      monthlyGrowthTB: TapeUtils.convertBytesToTB(monthlyGrowthBytes, 1),

      // Capacity status summary
      capacitySummaryStatus: byteCapacityAnalysis.capacityUtilizationBytes > 95 ? 'error' :
        byteCapacityAnalysis.capacityUtilizationBytes > 85 ? 'warning' : 'ok',
      capacitySummaryMessage: TS4500Utils.generateCapacitySummaryMessage(byteCapacityAnalysis),
      capacityRecommendsExpansion: byteCapacityAnalysis.capacityUtilizationBytes > 85,
      capacityCompressionOptimal: byteCapacityAnalysis.averageCompressionRatio >= (theoreticalCompressionRatio * 0.8), // 80% of theoretical

      // M8 Media Compatibility Check
      ...(m8Compatibility.hasM8Media && {
        m8MediaCompatibility: m8Compatibility
      }),

      // Access and operational settings
      cartridgeAccess: libraryApiData.cartridgeAccess || 'unknown',
      activeAccessors: libraryApiData.activeAccessors || null,
      elasticCapacity: libraryApiData.elasticCapacity || 'unknown',

      // Security and communications
      secureCommunications: libraryApiData.secureCommunications || 'unknown',
      autoEjectCleaningCartridges: libraryApiData.autoEjectCleaningCartridges || 'unknown',

      // Monitoring and detection
      vioStatus: libraryApiData.vioStatus || 'unknown',
      nmaDetection: libraryApiData.nmaDetection || 'unknown',

      // Threshold settings
      capacityUtilThresh: libraryApiData.capacityUtilThresh || 99.0,
      dualAccessorUtilThresh: libraryApiData.dualAccessorUtilThresh || null,

      // Time and NTP configuration
      time: libraryApiData.time ? new Date(libraryApiData.time).toISOString() : new Date(timestamp).toISOString(),
      timezone: libraryApiData.timezone || 'Unknown',
      ntpMode: libraryApiData.ntpMode || 'unknown',
      primaryNtpAddress: libraryApiData.primaryNtpAddress || null,
      secondaryNtpAddress: libraryApiData.secondaryNtpAddress || null,

      // Physical location information
      location: libraryApiData.location || null,
      address: libraryApiData.address || null,
      city: libraryApiData.city || null,
      state: libraryApiData.state || null,
      country: libraryApiData.country || null,

      // Contact information
      contact: libraryApiData.contact || null,
      telephone: libraryApiData.telephone || null,
      secondaryTelephone: libraryApiData.secondaryTelephone || null,

      // Performance Report (raw API data) - flattened
      ...(latestReport && {
        reportTime: latestReport.time,
        reportDuration: latestReport.duration || 3600,
        mounts: latestReport.mounts || 0,
        imports: latestReport.imports || 0,
        exports: latestReport.exports || 0,
        moves: latestReport.moves || 0,
        dataReadByHostsBytes: (latestReport.dataReadByHosts || latestReport.dataReadByHost || 0) * 1024 * 1024,
        dataWrittenByHostsBytes: (latestReport.dataWrittenByHosts || latestReport.dataWritenByHost || 0) * 1024 * 1024,
        dataWrittenToCartridgesBytes: (latestReport.dataWrittenToCartridges || 0) * 1024 * 1024,
        compressionRatio: (latestReport.dataWrittenByHosts > 0 && latestReport.dataWrittenToCartridges > 0) ?
          TS4500Utils.roundTo(latestReport.dataWrittenByHosts / latestReport.dataWrittenToCartridges, 2) : null,
        temperatureAverage: latestReport.temperatureAverage,
        temperatureMin: latestReport.temperatureMin,
        temperatureMax: latestReport.temperatureMax,
        humidityAverage: latestReport.humidityAverage,
        humidityMin: latestReport.humidityMin,
        humidityMax: latestReport.humidityMax
      })
    };

    return config;
  }

  /**
   * Get architecture items for main library/device
   * NOTE: Device item is created in TS4500ArchitectureManager as root item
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
   * Generate performance metrics for library/device
   * Returns multiple performance records (one per new report), sorted chronologically
   * If no reports available, stores base metrics with current timestamp
   */
  public generatePerformance(data: TapeLibraryData, hostcfgId: string, timestamp: string): Record<string, any> {
    const libraryId = hostcfgId;
    const result: Record<string, any> = {};

    // Reuse existing capacity calculation from TS4500Utils
    const byteCapacityAnalysis = TS4500Utils.calculateLibraryByteCapacity(data, this.additionalData, this.lifetimeMetrics);

    // Calculate aggregate drive metrics - handle null/undefined drives
    const drives = data.drives || [];
    const totalDrives = drives.length;
    const drivesWithCartridge = drives.filter(drive => drive && drive.volser).length;

    // Base metrics that are always collected (capacity, drive counts)
    const baseMetrics = {
      capacity_total: byteCapacityAnalysis.totalNativeCapacityBytes,
      capacity_compressed_total: byteCapacityAnalysis.totalCompressedCapacityBytes,
      drives_total: totalDrives,
      drives_with_cartridge: drivesWithCartridge
    };

    // Get NEW library reports (contains only LATEST report if any)
    const newLibraryReports = this.additionalData.newLibraryReports || [];
    const latestReport = newLibraryReports.length > 0 ? newLibraryReports[0] : null;

    if (latestReport) {
      // We have report data - store BOTH:
      // 1. BaseMetrics under current timestamp (current state)
      // 2. Report metrics under report timestamp (historical data)
      const reportTimestamp = Math.floor(new Date(latestReport.time).getTime() / 1000).toString();

      const dataReadByHostMB = (latestReport.dataReadByHosts || latestReport.dataReadByHost || 0);
      const dataWrittenByHostMB = (latestReport.dataWrittenByHosts || latestReport.dataWritenByHost || 0);
      const dataWrittenToCartridgesMB = (latestReport.dataWrittenToCartridges || 0);

      // Report metrics (historical data from report)
      const reportMetrics: Record<string, any> = {
        // Convert MB to TB using TapeUtils
        read: TapeUtils.convertMBtoTB(dataReadByHostMB, 3),
        write: TapeUtils.convertMBtoTB(dataWrittenByHostMB, 3),
        data_rate: TapeUtils.convertMBtoTB(dataReadByHostMB + dataWrittenByHostMB, 3),
        compressed_data_write: TapeUtils.convertMBtoTB(dataWrittenToCartridgesMB, 3),

        // Counter metrics
        mounts: latestReport.mounts || 0,
        imports: latestReport.imports || 0,
        exports: latestReport.exports || 0,
        moves: latestReport.moves || 0
      };

      // Calculate compression ratio (avoid division by zero)
      if (dataWrittenByHostMB > 0 && dataWrittenToCartridgesMB > 0) {
        reportMetrics.compression_ratio = TS4500Utils.roundTo(dataWrittenByHostMB / dataWrittenToCartridgesMB, 2);
      } else {
        reportMetrics.compression_ratio = null;
      }

      // Store BOTH: baseMetrics under current timestamp AND report metrics under report timestamp
      result[libraryId] = {
        [timestamp]: baseMetrics,           // Current state under current time
        [reportTimestamp]: reportMetrics    // Report data under report time
      };
    } else {
      // No report data - store only base metrics with current timestamp (current state of library)
      result[libraryId] = {
        [timestamp]: baseMetrics
      };
    }

    return result;
  }

  /**
 * Generate library health status using StatusMapper for detailed IBM documentation
 */
  public generateHealthStatus(data: TapeLibraryData, hostcfgId: string): HealthStatusItem[] {
    const libraryStatus = data.library.status;

    // Use StatusMapper directly for detailed IBM status descriptions
    const statusInfo = StatusMapper.mapLibraryStatus(libraryStatus);
    //console.log('statusInfo', statusInfo);
    // Map severity to health status levels
    let healthStatus: 'ok' | 'warning' | 'error' | 'unknown';

    switch (statusInfo.severity) {
      case 'ok':
        healthStatus = 'ok';
        break;
      case 'info':
        // Info severity maps to ok for health status
        healthStatus = 'ok';
        break;
      case 'warning':
        healthStatus = 'warning';
        break;
      case 'error':
      case 'critical':
        healthStatus = 'error';
        break;
      case 'unknown':
      default:
        healthStatus = 'unknown';
        break;
    }

    // Use the detailed IBM description from StatusMapper
    const statusMessage = statusInfo.description || `Library status: ${libraryStatus}`;

    return [{
      name: data.library.name || "TS4500 Library",
      item_id: hostcfgId,
      status: healthStatus,
      data: statusMessage
    }];
  }

  /**
   * Get the latest library report from reports array
   */
  private getLatestLibraryReport(libraryReports: any[]): any | null {
    if (!Array.isArray(libraryReports) || libraryReports.length === 0) {
      return null;
    }

    // Simply return the first report from the array (API returns them in order)
    // No time filtering - just take first valid report
    const validReports = libraryReports.filter(report => report && typeof report === 'object');
    return validReports.length > 0 ? validReports[0] : null;
  }



}