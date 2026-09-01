/**
 * QuantumScalar Blade Handler
 * Processes blade configuration, architecture, and performance
 * Based on TS4500 component handler pattern for consistency
 */

import {
  BaseComponentHandler,
  TapeLibraryData,
  TapeComponentType,
  TapeArchitectureItem
} from '../../../tape-core';
import { HealthStatusItem } from '../../../tape-core/base/ComponentHandler';
import { TapeUtils } from '../../../tape-core/utils/TapeUtils';
import { ParentManager } from './QuantumScalarRobotHandler';

/**
 * Handler for QuantumScalar blades
 */
export class QuantumScalarBladeHandler extends BaseComponentHandler {
  public readonly componentType: TapeComponentType = 'blades';
  private additionalData: any = {};
  private parentManager?: ParentManager;

  constructor(additionalData?: any) {
    super();
    this.additionalData = additionalData || {};
  }

  public setAdditionalData(additionalData: any): void {
    this.additionalData = additionalData || {};
  }

  public setParentManager(parentManager: ParentManager): void {
    this.parentManager = parentManager;
  }

  /**
   * Validate blade data
   */
  public validateData(data: TapeLibraryData): boolean {
    return super.validateData(data) && Array.isArray(this.additionalData.processedBlades);
  }

  /**
   * Get architecture items for blades
   */
  public getArchitectureItems(
    data: TapeLibraryData,
    hostcfgId: string,
    hwType: string
  ): TapeArchitectureItem[] {
    const items: TapeArchitectureItem[] = [];
    const blades = this.additionalData.processedBlades || [];

    if (blades.length === 0) {
      return items;
    }

    blades.forEach(blade => {
      // Use generateComponentId for consistent ID generation
      const bladeId = this.generateComponentId(hostcfgId, 'blade', blade.serialNumber);

      const bladeLabel = this.formatBladeLabel(blade);

      // Use centralized parent management if available, fallback to I/O Blades structure
      const bladeParents = this.parentManager
        ? this.parentManager.getComponentParents('blade', hostcfgId, blade.coordinate)
        : [hostcfgId, `library_${hostcfgId}_id`, `io_blades_${hostcfgId}_id`]; // Fallback with new _id format

      items.push({
        hostcfg_id: hostcfgId,
        hw_type: hwType,
        item_id: bladeId,
        label: bladeLabel,
        parents: bladeParents,
        subsystem: 'blade'
      });
    });

    return items;
  }

  /**
   * Process blade configuration
   */
  public processComponent(data: TapeLibraryData, hostcfgId: string, timestamp: number): Record<string, any> {
    const result: Record<string, any> = {};

    if (!this.validateData(data)) {
      return result;
    }

    this.additionalData.processedBlades?.forEach(blade => {
      const bladeId = this.generateComponentId(hostcfgId, 'blade', blade.serialNumber);

      result[bladeId] = {
        timestamp,
        type: 'blade',

        // Basic identification from processed blade data (Figure 16: blade)
        serialNumber: blade.serialNumber,
        name: blade.name,
        bladeType: blade.type, // 1(FC IO Blade), 2(EEB), 3(MCB), 4(LTFS Blade), 5(Windows Blade), 6(EMB)
        firmwareVersion: blade.firmwareVersion,
        typeDescription: blade.typeDescription,

        // Coordinate information (flattened from coordinate object) - Figure 29: coordinate
        coordinate_frame: blade.coordinate_frame,
        coordinate_rack: blade.coordinate_rack,
        coordinate_section: blade.coordinate_section,
        coordinate_column: blade.coordinate_column,
        coordinate_row: blade.coordinate_row,
        coordinate_type: blade.coordinate_type, // 0(N/A), 1(Robot), 2(Storage), 3(IE), 4(Drive), 5(XIE), 6(Cleaning)
        locationFormatted: TapeUtils.formatCoordinate(blade.coordinate),

        // Operational status
        operational: blade.operational,

        // Available operations according to API
        operations: this.getBladeOperations(),

        // Customer-focused summary
        summary_status: blade.operational ? 'ok' : 'unknown',
        summary_operational: blade.operational,
        summary_type: blade.typeDescription,
        summary_firmwareVersion: blade.firmwareVersion,
        summary_location: blade.location,
        summary_message: this.generateRealisticMessage(blade, {
          componentType: 'Blade',
          identifier: blade.name || blade.serialNumber,
          location: blade.location,
          operational: blade.operational
        })
      };
    });

    return result;
  }

  /**
   * Generate performance metrics for blades
   */
  public generatePerformance(data: TapeLibraryData, hostcfgId: string, timestamp: string): Record<string, any> {
    // Performance metrics generation disabled - returning empty object
    return {};
  }

  /**
   * Format blade label for architecture - simple label without brackets
   */
  private formatBladeLabel(blade: any): string {
    const typeDescription = this.getBladeTypeDescription(blade.type);
    const bladeName = blade.name || blade.serialNumber || 'Unknown';

    // Simplify type description for label
    const simpleType = this.getSimpleBladeType(blade.type);

    return `${simpleType} ${bladeName}`;
  }

  /**
   * Get available operations for blades
   */
  private getBladeOperations(): string[] {
    return [
      'view',
      'identify',
      'reset',
      'firmware_update'
    ];
  }

  /**
   * Map blade status
   */
  private mapBladeStatus(state: string, status: string): string {
    if (state === '1' && status === '1') return 'ok';
    if (state === '2' || status === '2') return 'error';
    return 'unknown';
  }

  /**
   * Generate realistic message for blade
   */
  protected generateRealisticMessage(blade: any, context: any): string {
    const location = TapeUtils.formatCoordinate(blade.coordinate);
    const componentType = context.componentType || 'Blade';
    const identifier = context.identifier || blade.name || blade.serialNumber;
    const operational = context.operational;
    const additionalInfo = context.additionalInfo;

    if (!operational) {
      return `${componentType} ${identifier} at ${location} is not ready`;
    }

    if (blade.status !== '1') {
      return `${componentType} ${identifier} at ${location} has status issues`;
    }

    const message = `${componentType} ${identifier} at ${location} is operational`;
    if (additionalInfo) {
      return `${message} ${additionalInfo}`;
    }
    return message;
  }

  /**
   * Get blade type description
   */
  private getBladeTypeDescription(type: number): string {
    const types = {
      1: 'FC IO Blade',
      2: 'Ethernet Expansion Blade (EEB)',
      3: 'Management Control Blade (MCB)',
      4: 'LTFS Blade',
      5: 'Windows Blade',
      6: 'Ethernet Management Blade (EMB)'
    };
    return types[type] || 'Unknown Blade';
  }

  /**
   * Get simple blade type for labels
   */
  private getSimpleBladeType(type: number): string {
    const types = {
      1: 'FC Blade',
      2: 'Ethernet Blade',
      3: 'Management Blade',
      4: 'LTFS Blade',
      5: 'Windows Blade',
      6: 'Ethernet Blade'
    };
    return types[type] || 'Blade';
  }

  /**
   * Generate health status for blades based on processed data
   */
  public generateHealthStatus(data: TapeLibraryData, hostcfgId: string): HealthStatusItem[] {
    return [];
  }
}