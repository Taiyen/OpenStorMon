/**
 * QuantumScalar Diagnostic Cartridge Handler
 * Processes diagnostic cartridge configuration, architecture, and performance
 * Based on QuantumScalarCleaningCartridgeHandler pattern for consistency
 */

import {
  BaseComponentHandler,
  TapeLibraryData,
  TapeComponentType,
  TapeArchitectureItem
} from '../../../tape-core';
import { generateQuantumScalarItemId } from '../../utils/QuantumScalarUtils';
import { HealthStatusItem } from '../../../tape-core/base/ComponentHandler';

/**
 * Handler for QuantumScalar diagnostic cartridges
 */
export class QuantumScalarDiagnosticCartridgeHandler extends BaseComponentHandler {
  public readonly componentType: TapeComponentType = 'diagnostic_cartridges';
  private additionalData: any = {};

  constructor(additionalData?: any) {
    super();
    this.additionalData = additionalData || {};
  }

  public setAdditionalData(additionalData: any): void {
    this.additionalData = additionalData || {};
  }

  /**
   * Validate diagnostic cartridge data from processed media
   */
  public validateData(data: TapeLibraryData): boolean {
    if (!super.validateData(data)) return false;

    const processedMedia = this.additionalData?.processedMedia;
    if (!processedMedia || !Array.isArray(processedMedia)) {
      return false;
    }

    return processedMedia.length > 0;
  }

  /**
   * Process diagnostic cartridge configuration from processed media data
   */
  public processComponent(data: TapeLibraryData, hostcfgId: string, timestamp: number): Record<string, any> {
    const result: Record<string, any> = {};

    if (!this.validateData(data)) {
      return result;
    }

    const processedMedia = this.additionalData?.processedMedia || [];

    // Filter for diagnostic cartridges only (cartridgeType=3)
    const diagnosticCartridges = processedMedia.filter((media: any) => media.isDiagnosticCartridge);

    // each diagnostic cartridge will be saved under diagnostic cartridges group
    const diagnosticCartridgesGroup = `diagnostic_cartridges_${hostcfgId}_id`;

    if (!result[diagnosticCartridgesGroup]) {
      result[diagnosticCartridgesGroup] = {};
    }

    diagnosticCartridges.forEach((cartridge: any) => {
      const cartridgeId = `${hostcfgId}_diagnostic_${cartridge.barcode}`;
      result[diagnosticCartridgesGroup][cartridgeId] = {
        timestamp,
        type: 'diagnostic_cartridge',
        ...cartridge // All properties are already flattened and processed by collector
      };
    });

    return result;
  }

  /**
   * Get architecture items for diagnostic cartridges
   */
  public getArchitectureItems(
    data: TapeLibraryData,
    hostcfgId: string,
    hwType: string
  ): TapeArchitectureItem[] {
    return [];
  }


  /**
   * Generate health status for diagnostic cartridges based on processed media data
   */
  public generateHealthStatus(data: TapeLibraryData, hostcfgId: string): HealthStatusItem[] {
    const processedMedia = this.additionalData?.processedMedia || [];

    // Filter for diagnostic cartridges only
    const diagnosticCartridges = processedMedia.filter((media: any) => media.isDiagnosticCartridge);

    return diagnosticCartridges.map((cartridge: any) => {
      let status: 'ok' | 'warning' | 'error' | 'unknown' = 'unknown';
      let statusMessage = 'Diagnostic cartridge status is unknown';

      // Status logic based on Figure 138: media
      if (cartridge.operational && cartridge.accessible) {
        status = 'ok';
        statusMessage = `Diagnostic cartridge ${cartridge.barcode} is operational`;
      } else if (!cartridge.accessible) {
        // Check access status for specific issues
        if (cartridge.accessStatus === 7) { // Defective Element
          status = 'error';
          statusMessage = `Diagnostic cartridge ${cartridge.barcode} is in defective element`;
        } else if (cartridge.accessStatus === 6) { // Inaccessible
          status = 'error';
          statusMessage = `Diagnostic cartridge ${cartridge.barcode} is inaccessible`;
        } else {
          status = 'warning';
          statusMessage = `Diagnostic cartridge ${cartridge.barcode} has access issues (${cartridge.accessStatusText})`;
        }
      } else if (!cartridge.operational) {
        status = 'warning';
        statusMessage = `Diagnostic cartridge ${cartridge.barcode} is not operational`;
      }

      // Add media type info
      if (cartridge.mediaTypeText) {
        statusMessage += ` - ${cartridge.mediaTypeText}`;
      }

      // Add location info
      if (cartridge.coordinate_frame !== undefined) {
        statusMessage += ` at ${cartridge.location}`;
      }

      // Add IE status if relevant
      if (cartridge.ieStatus > 0) {
        statusMessage += ` - IE: ${cartridge.ieStatusText}`;
      }

      return {
        name: `Diagnostic Cartridge ${cartridge.barcode}`,
        item_id: this.generateComponentId(hostcfgId, 'diagnosticcartridge', cartridge.barcode),
        status,
        data: statusMessage,
        location: cartridge.location || 'Unknown'
      };
    });
  }
}