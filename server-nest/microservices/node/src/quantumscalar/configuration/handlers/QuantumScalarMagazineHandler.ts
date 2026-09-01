/**
 * QuantumScalar Magazine Handler
 * Processes magazine configuration and operations for i3/i6/i6H models
 * Based on TS4500 component handler pattern for consistency
 *
 * NOTE: Magazines are ONLY supported on Scalar i3/i6/i6H models (i6000 uses IE stations)
 */

import {
  BaseComponentHandler,
  TapeLibraryData,
  TapeComponentType,
  TapeArchitectureItem,
  TapeUtils
} from '../../../tape-core';
import { HealthStatusItem } from '../../../tape-core/base/ComponentHandler';
import { ParentManager } from './QuantumScalarRobotHandler';

/**
 * Handler for QuantumScalar magazines
 * Only available on Scalar i3/i6/i6H models
 */
export class QuantumScalarMagazineHandler extends BaseComponentHandler {
  public readonly componentType: TapeComponentType = 'magazines';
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
   * Validate magazine data
   */
  public validateData(data: TapeLibraryData): boolean {
    return super.validateData(data) && Array.isArray(this.additionalData.processedMagazines);
  }

  /**
   * Process magazine configuration
   * Only processes magazines for Scalar i3/i6/i6H models
   */
  public processComponent(data: TapeLibraryData, hostcfgId: string, timestamp: number): Record<string, any> {
    const result: Record<string, any> = {};

    if (!this.validateData(data)) {
      return result;
    }

    // Magazines are only supported on Scalar i3/i6/i6H models
    if (!this.isModelSupported(hostcfgId)) {
      return result; // No magazines on i6000 model
    }

    this.additionalData.processedMagazines?.forEach((magazine, index) => {
      // Use coordinate as unique identifier since no separate ID field exists
      const magazineId = this.generateComponentId(hostcfgId, 'magazine', magazine.id);

      result[magazineId] = {
        timestamp,
        type: 'magazine',

        // Basic identification from processed magazine data (Figure 136: magazine)
        id: magazine.id,
        name: magazine.name,
        magazineType: magazine.type,

        // Coordinate information (flattened from coordinate object) - Figure 29: coordinate
        coordinate_frame: magazine.coordinate_frame, // Frame: I3/i6/i6H – Always 1, I6000 – 0 through number of frames/modules
        coordinate_rack: magazine.coordinate_rack, // Rack: I3/i6/i6H - Always 1, i6000: 1 back side, 2 door side
        coordinate_section: magazine.coordinate_section, // Section: I3/i6/i6H - vertical location within library module stack, i6000 – row of magazines/drives (1-10/1-2)
        coordinate_column: magazine.coordinate_column, // Column: I3/i6/i6H - magazine/bay column location, i6000 – column of magazines/drives
        coordinate_row: magazine.coordinate_row, // Row: I3/i6/i6H - magazine slot/drive location within column, i6000 – magazine slots/drive location
        coordinate_type: magazine.coordinate_type, // Type: 0(N/A), 1(Robot), 2(Storage), 3(IE), 4(Drive), 5(XIE), 6(Cleaning)
        locationFormatted: TapeUtils.formatCoordinate(magazine.coordinate),

        // Magazine specific fields from Figure 136: magazine
        storageSlotCount: magazine.storageSlotCount, // The number of storage slots in the magazine
        ieSlotCount: magazine.ieSlotCount, // The number of IE slots in the magazine
        mediaInStorageCount: magazine.mediaInStorageCount, // Number of media in storage slots
        mediaInIECount: magazine.mediaInIECount, // Number of media in IE slots
        status: magazine.status, // Status: 1(Good/Operational), 2(Ejected), 3(Sequestered), 4(Pending Insert) - Added in version 275(i3/i6/i6H)
        state: magazine.state, // State: 1(Ready), 2(Not Ready)
        enabledRelease: magazine.enabledRelease, // Indicates if magazine may be released - Added in 220(i3/i6/i6H)
        removable: magazine.removable, // Magazine is capable of being ejected - Added in version 230(i3/i6/i6H)
        airgapEligible: magazine.airgapEligible, // Bit mask: 0(Not compatible), 1(Airgap compatible hardware), 2(Single partition) - Added in version 275(i3/i6/i6H)
        airgapEligibleText: this.formatAirgapEligible(magazine.airgapEligible),
        useType: magazine.useType, // Magazine type: 0(Unknown), 1(Standard), 2(Airgap) - Added in version 275(i3/i6/i6H)
        useTypeText: this.formatUseType(magazine.useType),

        // Computed fields
        emptySlots: magazine.emptySlots,
        utilization: magazine.utilization,
        operational: magazine.operational,
        statusText: magazine.statusText,
        stateText: magazine.stateText,

        // Customer-focused summary
        summary_status: magazine.operational ? 'ok' : 'warning',
        summary_operational: magazine.operational,
        summary_online: magazine.state === 1,
        summary_variedOn: magazine.state === 1,
        summary_cartridgeCount: magazine.mediaInStorageCount,
        summary_maxCartridges: magazine.storageSlotCount,
        summary_utilization: magazine.utilization,
        summary_message: this.generateRealisticMessage(magazine)
      };
    });

    return result;
  }

  /**
   * Get architecture items for magazines
   */
  public getArchitectureItems(
    data: TapeLibraryData,
    hostcfgId: string,
    hwType: string
  ): TapeArchitectureItem[] {
    const items: TapeArchitectureItem[] = [];

    if (!this.validateData(data) || !this.isModelSupported(hostcfgId)) {
      return items;
    }

    this.additionalData.processedMagazines?.forEach(magazine => {
      const magazineId = this.generateComponentId(hostcfgId, 'magazine', magazine.id);
      const label = magazine.name || 'Magazine';

      // Use centralized parent management if available, fallback to magazines structure
      const parents = this.parentManager
        ? this.parentManager.getComponentParents('magazine', hostcfgId, magazine)
        : [hostcfgId, `library_${hostcfgId}_id`, `magazines_${hostcfgId}_id`]; // Fallback

      items.push(this.createArchitectureItem(
        hostcfgId,
        hwType,
        magazineId,
        label,
        parents,
        'magazine'
      ));
    });

    return items;
  }

  /**
   * Generate performance metrics for magazines
   */
  public generatePerformance(data: TapeLibraryData, hostcfgId: string, timestamp: string): Record<string, any> {
    return {}; // Magazines don't have performance metrics in original QuantumScalar collector
  }

  /**
   * Generate health status for magazines based on processed data
   */
  public generateHealthStatus(data: TapeLibraryData, hostcfgId: string): HealthStatusItem[] {
    const processedMagazines = this.additionalData?.processedMagazines || [];

    return processedMagazines.map((magazine: any) => {
      let status: 'ok' | 'warning' | 'error' | 'unknown' = 'unknown';
      let statusMessage = 'Magazine status is unknown';

      // Status logic based on Figure 136: magazine
      if (magazine.operational && magazine.status === 1 && magazine.state === 1) { // Good/Operational & Ready
        status = 'ok';
        statusMessage = `Magazine ${magazine.name || magazine.id} is operational`;
      } else if (magazine.status === 2) { // Ejected
        status = 'warning';
        statusMessage = `Magazine ${magazine.name || magazine.id} is ejected`;
      } else if (magazine.status === 3) { // Sequestered
        status = 'error';
        statusMessage = `Magazine ${magazine.name || magazine.id} is sequestered`;
      } else if (magazine.status === 4) { // Pending Insert
        status = 'warning';
        statusMessage = `Magazine ${magazine.name || magazine.id} is pending insert`;
      } else if (magazine.state === 2) { // Not Ready
        status = 'warning';
        statusMessage = `Magazine ${magazine.name || magazine.id} is not ready`;
      }

      // Add utilization info
      const utilization = magazine.utilization || 0;
      const mediaCount = magazine.mediaInStorageCount || 0;
      const totalSlots = magazine.storageSlotCount || 0;

      if (utilization > 90) {
        status = status === 'ok' ? 'warning' : status;
        statusMessage += ` - High utilization: ${utilization}%`;
      }

      if (totalSlots > 0) {
        statusMessage += ` - ${mediaCount}/${totalSlots} slots used`;
      }

      // Add IE slot info if available
      const ieMediaCount = magazine.mediaInIECount || 0;
      const ieSlotCount = magazine.ieSlotCount || 0;
      if (ieSlotCount > 0) {
        statusMessage += `, ${ieMediaCount}/${ieSlotCount} IE slots`;
      }

      // Add status and state info for context
      if (magazine.statusText && magazine.stateText) {
        statusMessage += ` (${magazine.statusText}, ${magazine.stateText})`;
      }

      return {
        name: magazine.name || 'Magazine',
        item_id: this.generateComponentId(hostcfgId, 'magazine', magazine.id),
        status,
        data: statusMessage,
        location: magazine.location || 'Unknown'
      };
    });
  }

  /**
   * Format coordinate object
   */
  private formatCoordinate(coordinate: any): string {
    if (!coordinate) return 'Unknown';
    return `${coordinate.frame || '0'}-${coordinate.rack || '0'}-${coordinate.section || '0'}-${coordinate.column || '0'}-${coordinate.row || '0'}`;
  }

  /**
   * Map magazine status
   */
  private mapMagazineStatus(status: number): string {
    const statuses = {
      0: 'unknown',
      1: 'not_present',               // Not Present
      2: 'failed',                    // Failed
      3: 'not_ready',                 // Not Ready
      4: 'ready'                      // Ready
    };
    return statuses[status] || 'unknown';
  }

  /**
   * Check if magazine is operational
   */
  private isMagazineOperational(magazine: any): boolean {
    // Magazine is operational if status is '1' and state is '1'
    return magazine.status === '1' && magazine.state === '1';
  }


  /**
   * Generate realistic magazine summary message
   */
  protected generateRealisticMessage(magazine: any): string {
    const coordinateId = this.formatCoordinate(magazine.coordinate);
    if (this.isMagazineOperational(magazine)) {
      const cartridgeCount = parseInt(magazine.mediaInStorageCount) || 0;
      const maxCartridges = parseInt(magazine.storageSlotCount) || 0;
      return `Magazine ${coordinateId} is operational with ${cartridgeCount}/${maxCartridges} cartridges`;
    } else {
      return `Magazine ${coordinateId} is not operational (status: ${magazine.status}, state: ${magazine.state})`;
    }
  }

  /**
   * Check if model supports magazines (i3/i6/i6H only)
   */
  private isModelSupported(hostcfgId: string): boolean {
    // Magazines are only supported on Scalar i3/i6/i6H models
    // i6000 uses IE stations instead
    return !hostcfgId.includes('i6000');
  }

  /**
   * Format airgap eligibility bit mask to human readable text
   * Bit mask: 0(Not compatible), 1(Airgap compatible hardware), 2(Single partition)
   */
  private formatAirgapEligible(airgapEligible: number | string): string {
    const value = typeof airgapEligible === 'string' ? parseInt(airgapEligible) : airgapEligible;

    if (isNaN(value)) return 'Unknown';

    const capabilities: string[] = [];

    if (value === 0) {
      return 'Not compatible';
    }

    if (value & 1) { // Bit 0 set
      capabilities.push('Airgap compatible hardware');
    }

    if (value & 2) { // Bit 1 set
      capabilities.push('Single partition');
    }

    return capabilities.length > 0 ? capabilities.join(', ') : 'Not compatible';
  }

  /**
   * Format magazine use type to human readable text
   * Magazine type: 0(Unknown), 1(Standard), 2(Airgap)
   */
  private formatUseType(useType: number | string): string {
    const value = typeof useType === 'string' ? parseInt(useType) : useType;

    switch (value) {
      case 0:
        return 'Unknown';
      case 1:
        return 'Standard';
      case 2:
        return 'Airgap';
      default:
        return 'Unknown';
    }
  }
}