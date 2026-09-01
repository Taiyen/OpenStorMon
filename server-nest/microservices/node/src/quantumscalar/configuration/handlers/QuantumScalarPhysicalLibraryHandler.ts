/**
 * @deprecated - this handler is no longer used
 * QuantumScalar Physical Library Handler
 * Processes physical library metadata, segments, and status
 * Based on Figure 170: physicalLibrary schema
 * Uses /aml/physicalLibrary endpoints
 */

import {
  BaseComponentHandler,
  TapeLibraryData,
  TapeComponentType,
  TapeArchitectureItem
} from '../../../tape-core';
import { HealthStatusItem } from '../../../tape-core/base/ComponentHandler';
import { ParentManager } from './QuantumScalarRobotHandler';
import { generateQuantumScalarItemId } from '../../utils/QuantumScalarUtils';

/**
 * Handler for QuantumScalar physical library information
 */
export class QuantumScalarPhysicalLibraryHandler extends BaseComponentHandler {
  public readonly componentType: TapeComponentType = 'library';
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
   * Validate physical library data - only use processed data
   */
  public validateData(data: TapeLibraryData): boolean {
    return super.validateData(data) && this.additionalData.processedPhysicalLibrary;
  }

  /**
   * Process physical library configuration based on Figure 170
   */
  public processComponent(data: TapeLibraryData, hostcfgId: string, timestamp: number): Record<string, any> {
    const result: Record<string, any> = {};

    if (!this.validateData(data)) {
      return result;
    }

    const processedLibrary = this.additionalData.processedPhysicalLibrary;
    const processedElements = this.additionalData.processedElements || [];
    const processedSegments = this.additionalData.processedSegments || [];

    const libraryId = generateQuantumScalarItemId(hostcfgId, 'physical_library', 'main');

    // Use processed flat data with all documentation comments
    result[libraryId] = {
      timestamp,
      type: 'physical_library',

      // All processed fields with documentation comments are already included
      ...processedLibrary,

      // Additional computed fields (counts only, actual processing in separate handlers)
      elementCount: processedElements.length,
      segmentCount: processedSegments.length,

      // Available operations
      operations: this.getPhysicalLibraryOperations(),

      // Customer-focused summary
      summary_name: processedLibrary.name,
      summary_model: processedLibrary.productId,
      summary_serialNumber: processedLibrary.logicalSerialNumber || processedLibrary.serialNumber,
      summary_status: processedLibrary.stateText,
      summary_operational: processedLibrary.operational,
      summary_message: this.generateRealisticMessage(processedLibrary),
    };

    return result;
  }

  /**
   * Get architecture items for physical library
   */
  public getArchitectureItems(
    data: TapeLibraryData,
    hostcfgId: string,
    hwType: string
  ): TapeArchitectureItem[] {
    const items: TapeArchitectureItem[] = [];

    if (!this.validateData(data)) {
      return items;
    }

    const processedLibrary = this.additionalData.processedPhysicalLibrary;
    const libraryId = generateQuantumScalarItemId(hostcfgId, 'physical_library', 'main');
    const label = `Physical Library (${processedLibrary.logicalSerialNumber || processedLibrary.serialNumber})`;

    // Use centralized parent management if available
    const parents = this.parentManager
      ? this.parentManager.getComponentParents('physical_library', hostcfgId, processedLibrary)
      : [hostcfgId, `library_${hostcfgId}_id`, `physical_library_${hostcfgId}_id`];

    items.push(this.createArchitectureItem(
      hostcfgId,
      hwType,
      libraryId,
      label,
      parents,
      'physical_library'
    ));

    return items;
  }

  /**
   * Generate performance metrics for physical library
   */
  public generatePerformance(data: TapeLibraryData, hostcfgId: string, timestamp: string): Record<string, any> {
    // Performance metrics generation disabled - returning empty object
    return {};
  }

  /**
   * Map library mode according to API
   */
  private mapLibraryMode(mode: any): string {
    const modeValue = parseInt(mode);
    switch (modeValue) {
      case 1: return 'Online';
      case 2: return 'Offline';
      default: return 'Unknown';
    }
  }

  /**
   * Map library state according to API
   */
  private mapLibraryState(state: any): string {
    const stateValue = parseInt(state);
    switch (stateValue) {
      case 1: return 'Varied On';
      case 2: return 'Varied Off';
      default: return 'Unknown';
    }
  }

  /**
   * Check if library is operational
   */
  private isLibraryOperational(physicalLibrary: any, libraryStatus: any): boolean {
    return physicalLibrary.mode === '1' && physicalLibrary.state === '1';
  }

  /**
   * Get available physical library operations
   */
  private getPhysicalLibraryOperations(): Record<string, boolean> {
    return {
      status: true,           // GET /aml/physicalLibrary/status
      elements: true,         // GET /aml/physicalLibrary/elements
      segments: true,         // GET /aml/physicalLibrary/segments
      modeControl: true,      // Mode control operations
      stateControl: true,     // State control operations
    };
  }

  /**
   * Generate realistic library message based on processed data
   */
  protected generateRealisticMessage(processedLibrary: any): string {
    if (processedLibrary.operational) {
      return `Physical library ${processedLibrary.name} is operational`;
    }
    if (processedLibrary.mode === 2) {
      return `Physical library ${processedLibrary.name} is offline`;
    }
    if (processedLibrary.state === 2) {
      return `Physical library ${processedLibrary.name} is not ready`;
    }
    return `Physical library ${processedLibrary.name} status: ${processedLibrary.stateText}`;
  }

  /**
   * Generate health status - basic library health
   */
  public generateHealthStatus(data: TapeLibraryData, hostcfgId: string): HealthStatusItem[] {
    const items: HealthStatusItem[] = [];

    if (!this.validateData(data)) {
      return items;
    }

    const processedLibrary = this.additionalData.processedPhysicalLibrary;
    const libraryId = generateQuantumScalarItemId(hostcfgId, 'physical_library', 'main');

    items.push({
      item_id: libraryId,
      status: processedLibrary.operational ? 'ok' : 'warning',
      data: this.generateRealisticMessage(processedLibrary),
      name: 'Physical Library'
    });

    return items;
  }
}