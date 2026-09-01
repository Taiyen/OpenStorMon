/**
 * TS4500 Frame Handler
 * Processes frame configuration data with comprehensive IBM TS4500 fields
 */

import {
  BaseComponentHandler,
  TapeLibraryData,
  TapeComponentType,
  TapeArchitectureItem
} from '../../../tape-core';
import { HealthStatusItem } from '../../../tape-core/base/ComponentHandler';
import { LocationUtils } from '../../../tape-core/utils/LocationUtils';
import { TapeUtils } from '../../../tape-core/utils/TapeUtils';

/**
 * Handler for TS4500 frames with full feature set from original implementation
 */
export class TS4500FrameHandler extends BaseComponentHandler {
  public readonly componentType: TapeComponentType = 'frames';
  private additionalData: any;

  constructor(additionalData?: any) {
    super();
    this.additionalData = additionalData || {};
  }

  public setAdditionalData(additionalData: any): void {
    this.additionalData = additionalData;
  }

  /**
   * Validate frame data
   */
  public validateData(data: TapeLibraryData): boolean {
    return super.validateData(data) &&
      this.additionalData.frames &&
      Array.isArray(this.additionalData.frames);
  }

  /**
   * Process frame configuration with comprehensive analysis
   */
  public processComponent(data: TapeLibraryData, hostcfgId: string, timestamp: number): Record<string, any> {
    const frames = this.additionalData.frames || [];
    const result: Record<string, any> = {};

    if (frames.length === 0) {
      return result;
    }

    // Calculate frame-level byte capacities
    const frameByteCapacities = this.calculateFrameByteCapacities(data);

    for (const frame of frames) {
      if (frame.location) {
        const config = this.createEnhancedFrameConfiguration(frame, data, timestamp, frameByteCapacities);
        const frameId = `${hostcfgId}_${frame.location}`;
        result[frameId] = config;
      }
    }

    return result;
  }

  /**
   * Get architecture items for frames
   */
  public getArchitectureItems(
    data: TapeLibraryData,
    hostcfgId: string,
    hwType: string
  ): TapeArchitectureItem[] {
    const items: TapeArchitectureItem[] = [];
    const frames = this.additionalData.frames || [];

    if (frames.length === 0) {
      return items;
    }

    // Get related component data
    // const ioStations = this.additionalData?.ioStations || [];
    // const powerSupplies = this.additionalData?.powerSupplies || [];
    // const ethernetPorts = this.additionalData?.ethernetPorts || [];
    const libraryGroupId = `library_${hostcfgId}_id`;
    const frameGroupId = `frames_${hostcfgId}_id`;
    frames.forEach(frame => {
      const frameId = `${hostcfgId}_${frame.location}`; // eg: 12345-6xxxx-x7890_frame_F4

      // Add frame item
      items.push({
        hostcfg_id: hostcfgId,
        hw_type: hwType,
        item_id: frameId,
        label: `Frame ${frame.location}`,
        parents: [hostcfgId, libraryGroupId, frameGroupId],
        subsystem: 'frame'
      });

      // // Get frame identifier for component filtering
      // const frameIdentifier = this.extractFrameFromComponentLocation(frame.location);

      // // Add I/O Stations in this frame
      // const frameIoStations = ioStations.filter(io => this.extractFrameFromComponentLocation(io.location) === frameIdentifier);
      // frameIoStations.forEach(io => {
      //   const ioId = io.location;
      //   items.push({
      //     hostcfg_id: hostcfgId,
      //     hw_type: hwType,
      //     item_id: ioId,
      //     label: `I/O Station ${io.location}`,
      //     parents: [hostcfgId, libraryGroupId, frameGroupId, frameId, `iostations_${hostcfgId}_id`],
      //     subsystem: 'iostation'
      //   });
      // });

      // // Add Power Supplies in this frame
      // const framePowerSupplies = powerSupplies.filter(ps => this.extractFrameFromComponentLocation(ps.location) === frameIdentifier);
      // framePowerSupplies.forEach(ps => {
      //   const psId = ps.location;
      //   items.push({
      //     hostcfg_id: hostcfgId,
      //     hw_type: hwType,
      //     item_id: psId,
      //     label: `Power Supply ${ps.location}`,
      //     parents: [hostcfgId, libraryGroupId, frameGroupId, frameId, `powersupplies_${hostcfgId}_id`],
      //     subsystem: 'powersupply'
      //   });
      // });
    });

    return items;
  }

  /**
   * Create enhanced frame configuration with all original features
   */
  private createEnhancedFrameConfiguration(frame: any, data: TapeLibraryData, timestamp: number, frameByteCapacities: Record<string, any>): any {
    const frameIdentifier = this.extractFrameFromComponentLocation(frame.location);

    // Get detailed status information with IBM descriptions
    const statusInfo = this.getDetailedStatusInfo(frame.state, 'frame');
    const frameTypeInfo = this.getFrameTypeInfo(frame.type);

    // Calculate slot utilization
    const slotUtilization = this.calculateFrameSlotUtilization(frame);

    // Get drives for this frame
    const frameDrives = this.getFrameDrives(frame.location, data);
    const driveCount = frameDrives.length;

    // Create component summary
    const componentSummary = {
      drives: driveCount,
      powerSupplies: this.getFrameComponents('powerSupplies', frame.location).length,
      ethernetPorts: this.getFrameComponents('ethernetPorts', frame.location).length,
      ioStations: this.getFrameComponents('ioStations', frame.location).length
    };

    // Derived door status fields (flattened)
    const frontDoorState = frame.frontDoor || 'unknown';
    const rearDoorState = frame.rearDoor || 'not_available';
    const sideDoorState = frame.sideDoor || 'not_available';

    // Get byte capacity analysis for this frame
    const frameByteCapacity = frameByteCapacities[frame.location] || {
      totalNativeCapacityBytes: 0,
      totalCompressedCapacityBytes: 0,
      usedCapacityBytes: 0,
      freeCapacityBytes: 0,
      capacityUtilization: 0,
      cartridgeCount: 0,
      totalNativeCapacityTB: 0,
      usedCapacityTB: 0,
      freeCapacityTB: 0,
      averageCapacityPerSlot: 0
    };

    return {
      timestamp,
      type: 'frame',

      // Basic identification
      location: frame.location || 'Unknown',
      frameIdentifier: frameIdentifier || frame.location,
      frameId: LocationUtils.extractFrameFromLocation(frame.location || ''),
      serialNumber: frame.sn || 'Unknown',
      mtm: frame.mtm || 'Unknown',
      mediaType: frame.mediaType || 'Unknown',

      // Status information with IBM descriptions
      state: statusInfo.originalStatus,
      normalizedStatus: statusInfo.normalizedStatus,
      statusSeverity: statusInfo.severity,
      statusDescription: statusInfo.description,
      requiresAttention: statusInfo.requiresAttention,

      // Frame type information with description
      frameType: frameTypeInfo.type,
      frameTypeDescription: frameTypeInfo.description,

      // Capacity and utilization - preserve existing slot-based metrics
      slots: frame.slots || 0,
      cartridges: frame.cartridges || 0,
      slotUtilization,
      drives: frame.drives || driveCount,
      ioStations: frame.ioStations || componentSummary.ioStations,
      powerSupplies: componentSummary.powerSupplies,
      ethernetPorts: componentSummary.ethernetPorts,
      frontDoor: frontDoorState,
      frontDoorLastChanged: frame.frontDoorLastChanged || null,
      rearDoor: rearDoorState,
      rearDoorLastChanged: frame.rearDoorLastChanged || null,
      sideDoor: sideDoorState,
      sideDoorLastChanged: frame.sideDoorLastChanged || null,

      // Calculated fields
      driveCount,
      totalSlots: frame.slots || 0,
      usedSlots: frame.cartridges || 0,
      freeSlots: Math.max(0, (frame.slots || 0) - (frame.cartridges || 0)),
      utilizationPercentage: slotUtilization,

      totalNativeCapacityBytes: frameByteCapacity.totalNativeCapacityBytes,
      totalCompressedCapacityBytes: frameByteCapacity.totalCompressedCapacityBytes,
      usedCapacityBytes: frameByteCapacity.usedCapacityBytes,
      freeCapacityBytes: frameByteCapacity.freeCapacityBytes,
      capacityUtilization: this.roundTo(frameByteCapacity.capacityUtilization, 2),
      totalNativeCapacityTB: frameByteCapacity.totalNativeCapacityTB,
      usedCapacityTB: frameByteCapacity.usedCapacityTB,
      freeCapacityTB: frameByteCapacity.freeCapacityTB,
      cartridgeCount: frameByteCapacity.cartridgeCount,
      averageCapacityPerSlot: frameByteCapacity.averageCapacityPerSlot,
      averageCapacityPerSlotTB: TapeUtils.convertBytesToTB(frameByteCapacity.averageCapacityPerSlot || 0, 2),

      // Operational status
      operationalStatus: {
        cartridgeMovementAllowed: !['frontDoorOpen', 'rearDoorOpen', 'sideDoorOpen', 'inServiceMode', 'failed'].includes(frame.state?.toLowerCase()),
        serviceMode: frame.state?.toLowerCase() === 'inservicemode',
        calibrationNeeded: frame.state?.toLowerCase() === 'calibrationrequired',
        doorIssues: frame.frontDoor === 'open' || frame.rearDoor === 'open' || frame.sideDoor === 'open'
      }
    };
  }

  /**
   * Extract frame identifier from component location
   */
  private extractFrameFromComponentLocation(location: string): string {
    if (!location) return 'Unknown';

    // Handle various frame location formats
    const patterns = [
      /frame_F(\d+)/i,
      /F(\d+)/i,
      /frame(\d+)/i
    ];

    for (const pattern of patterns) {
      const match = location.match(pattern);
      if (match) {
        return `F${match[1]}`;
      }
    }

    return location;
  }

  /**
   * Get detailed status information with IBM descriptions
   */
  private getDetailedStatusInfo(status: string, type: 'library' | 'frame'): any {
    const frameStatusMappings: Record<string, any> = {
      'online': { normalized: 'ok', severity: 'ok', description: 'Frame is online and operational' },
      'offline': { normalized: 'error', severity: 'error', description: 'Frame is offline - not accessible' },
      'degraded': { normalized: 'warning', severity: 'warning', description: 'Frame operating in degraded mode' },
      'failed': { normalized: 'error', severity: 'error', description: 'Frame has failed - requires service' },
      'maintenance': { normalized: 'warning', severity: 'warning', description: 'Frame in maintenance mode' },
      'calibrating': { normalized: 'warning', severity: 'warning', description: 'Frame calibration in progress' },
      'calibrationrequired': { normalized: 'warning', severity: 'warning', description: 'Frame requires calibration' },
      'inservicemode': { normalized: 'warning', severity: 'warning', description: 'Frame in service mode - limited access' },
      'frontdooropen': { normalized: 'warning', severity: 'warning', description: 'Front door open - cartridge movement blocked' },
      'reardooropen': { normalized: 'warning', severity: 'warning', description: 'Rear door open - cartridge movement blocked' },
      'sidedooropen': { normalized: 'warning', severity: 'warning', description: 'Side door open - service access available' }
    };

    const statusInfo = frameStatusMappings[status?.toLowerCase()] || {
      normalized: 'unknown',
      severity: 'unknown',
      description: `Unknown frame status: ${status}`
    };

    return {
      originalStatus: status,
      normalizedStatus: statusInfo.normalized,
      severity: statusInfo.severity,
      description: statusInfo.description,
      requiresAttention: ['error', 'critical', 'warning'].includes(statusInfo.severity)
    };
  }

  /**
   * Get frame type information
   */
  private getFrameTypeInfo(frameType: string): any {
    const frameTypeMappings: Record<string, any> = {
      'base': { type: 'base', description: 'Base frame - contains library controller and basic components' },
      'expansion': { type: 'expansion', description: 'Expansion frame - provides additional storage capacity' },
      'high_density': { type: 'high_density', description: 'High density frame - maximum cartridge storage' },
      'drive_frame': { type: 'drive_frame', description: 'Drive frame - contains tape drives' },
      'mixed': { type: 'mixed', description: 'Mixed frame - contains both drives and cartridge slots' }
    };

    return frameTypeMappings[frameType?.toLowerCase()] || {
      type: frameType || 'unknown',
      description: `Frame type: ${frameType || 'unknown'}`
    };
  }

  /**
   * Calculate frame slot utilization
   */
  private calculateFrameSlotUtilization(frame: any): number {
    const totalSlots = frame.slots || 0;
    const usedSlots = frame.cartridges || 0;

    if (totalSlots === 0) return 0;
    return Math.round((usedSlots / totalSlots) * 100);
  }

  /**
   * Get drives for specific frame
   */
  private getFrameDrives(frameLocation: string, data: TapeLibraryData): any[] {
    if (!data.drives) return [];

    return data.drives.filter(drive => {
      if (!drive.location) return false;
      const driveFrame = this.extractFrameFromComponentLocation(drive.location);
      const targetFrame = this.extractFrameFromComponentLocation(frameLocation);
      return driveFrame === targetFrame;
    });
  }

  /**
   * Get frame components by type
   */
  private getFrameComponents(componentType: string, frameLocation: string): any[] {
    const components = this.additionalData[componentType] || [];
    const targetFrame = this.extractFrameFromComponentLocation(frameLocation);

    return components.filter((component: any) => {
      if (!component.location) return false;
      const componentFrame = this.extractFrameFromComponentLocation(component.location);
      return componentFrame === targetFrame;
    });
  }

  /**
   * Calculate frame byte capacities
   */
  private calculateFrameByteCapacities(data: TapeLibraryData): Record<string, any> {
    const frameCapacities: Record<string, any> = {};
    const frames = this.additionalData.frames || [];

    for (const frame of frames) {
      if (!frame.location) continue;

      // Get cartridges for this frame
      const frameCartridges = this.getFrameCartridges(frame.location, data);

      let totalNativeCapacityBytes = 0;
      let totalCompressedCapacityBytes = 0;
      let usedCapacityBytes = 0;

      for (const cartridge of frameCartridges) {
        const capacity = this.getLtoCapacity(cartridge.mediaType || 'LTO-7');
        totalNativeCapacityBytes += capacity.native;
        totalCompressedCapacityBytes += capacity.compressed;

        // Estimate used capacity based on lifetime metrics
        if (cartridge.lifetimeMetrics && cartridge.lifetimeMetrics.dataWritten) {
          usedCapacityBytes += cartridge.lifetimeMetrics.dataWritten;
        }
      }

      const freeCapacityBytes = totalNativeCapacityBytes - usedCapacityBytes;
      const capacityUtilization = totalNativeCapacityBytes > 0
        ? (usedCapacityBytes / totalNativeCapacityBytes) * 100
        : 0;

      frameCapacities[frame.location] = {
        totalNativeCapacityBytes,
        totalCompressedCapacityBytes,
        usedCapacityBytes,
        freeCapacityBytes,
        capacityUtilization,
        cartridgeCount: frameCartridges.length,
        totalNativeCapacityTB: this.roundTo(totalNativeCapacityBytes / (1000 ** 4), 2),
        usedCapacityTB: this.roundTo(usedCapacityBytes / (1000 ** 4), 2),
        freeCapacityTB: this.roundTo(freeCapacityBytes / (1000 ** 4), 2),
        averageCapacityPerSlot: frameCartridges.length > 0
          ? totalNativeCapacityBytes / frameCartridges.length
          : 0
      };
    }

    return frameCapacities;
  }

  /**
   * Get cartridges for specific frame
   */
  private getFrameCartridges(frameLocation: string, data: TapeLibraryData): any[] {
    if (!data.media) return [];

    return data.media.filter(cartridge => {
      if (!cartridge.location) return false;
      const cartridgeFrame = this.extractFrameFromComponentLocation(cartridge.location);
      const targetFrame = this.extractFrameFromComponentLocation(frameLocation);
      return cartridgeFrame === targetFrame;
    });
  }

  /**
   * Get LTO capacity information
   */
  private getLtoCapacity(mediaType: string): { native: number; compressed: number } {
    const ltoCapacities: Record<string, { native: number; compressed: number }> = {
      'LTO-5': { native: 1500000000000, compressed: 3000000000000 },
      'LTO-6': { native: 2500000000000, compressed: 6250000000000 },
      'LTO-7': { native: 6000000000000, compressed: 15000000000000 },
      'LTO-8': { native: 12000000000000, compressed: 30000000000000 },
      'LTO-9': { native: 18000000000000, compressed: 45000000000000 },
    };

    return ltoCapacities[mediaType] || ltoCapacities['LTO-7'];
  }

  /**
   * Round number to specified decimal places
   */
  private roundTo(num: number, decimals: number): number {
    return Math.round(num * Math.pow(10, decimals)) / Math.pow(10, decimals);
  }

  /**
   * Generate health status - frames weren't part of original health status
   */
  public generateHealthStatus(data: TapeLibraryData, hostcfgId: string): HealthStatusItem[] {
    return []; // Frames don't have health status in original collector
  }
}