/**
 * QuantumScalar Data Cartridge Handler
 * Processes data cartridge configuration, architecture, and performance
 * Based on TS4500DataCartridgeHandler pattern for consistency
 */

import {
  BaseComponentHandler,
  TapeLibraryData,
  TapeComponentType,
  TapeArchitectureItem
} from '../../../tape-core';
import { HealthStatusItem } from '../../../tape-core/base/ComponentHandler';
import { ParentManager } from './QuantumScalarRobotHandler';

/**
 * Handler for QuantumScalar data cartridges
 */
export class QuantumScalarDataCartridgeHandler extends BaseComponentHandler {
  public readonly componentType: TapeComponentType = 'data_cartridges';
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
   * Validate media data from processed media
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
   * Get architecture items for data cartridges
   */
  public getArchitectureItems(
    data: TapeLibraryData,
    hostcfgId: string,
    hwType: string
  ): TapeArchitectureItem[] {
    return [];
  }

  /**
   * Process data cartridge configuration from processed media data
   */
  public processComponent(data: TapeLibraryData, hostcfgId: string, timestamp: number): Record<string, any> {
    const result: Record<string, any> = {};

    if (!this.validateData(data)) {
      return result;
    }

    const processedMedia = this.additionalData?.processedMedia || [];

    // Filter for data cartridges only (cartridgeType=0)
    const dataCartridges = processedMedia.filter((media: any) => media.isDataCartridge);

    // each data cartridge will be saved under data cartridges group
    const dataCartridgesGroup = `data_cartridges_${hostcfgId}_id`;

    if (!result[dataCartridgesGroup]) {
      result[dataCartridgesGroup] = {};
    }

    dataCartridges.forEach((cartridge: any) => {
      const cartridgeId = `${hostcfgId}_media_${cartridge.barcode}`;
      result[dataCartridgesGroup][cartridgeId] = {
        timestamp,
        type: 'data_cartridge',
        ...cartridge // All properties are already flattened and processed by collector
      };
    });

    return result;
  }

  /**
   * Generate performance metrics for data cartridges
   */
  public generatePerformance(data: TapeLibraryData, hostcfgId: string, timestamp: string): Record<string, any> {
    // Performance metrics generation disabled - returning empty object
    return {};
  }

  /**
   * Format cartridge label for architecture
   */
  private formatCartridgeLabel(cartridge: any): string {
    const mediaType = cartridge.type || 'Unknown';
    const capacity = cartridge.capacity ? ` ${cartridge.capacity}TB` : '';
    const partition = cartridge.logicalLibrary ? ` - ${cartridge.logicalLibrary}` : '';

    return `${cartridge.barcode} (${mediaType}${capacity})${partition}`;
  }

  /**
   * Generate realistic message for cartridge
   */
  protected generateRealisticMessage(cartridge: any): string {
    if (cartridge.blocked) {
      return `Cartridge ${cartridge.barcode} is blocked and cannot be accessed`;
    }

    if (!cartridge.access) {
      return `Cartridge ${cartridge.barcode} is not accessible`;
    }

    const partition = cartridge.logicalLibrary ? ` in ${cartridge.logicalLibrary}` : '';
    const encryption = cartridge.encrypted ? ' (encrypted)' : '';
    const capacity = cartridge.capacity ? ` ${cartridge.capacity}TB` : '';

    return `${cartridge.type} cartridge${capacity} available${partition}${encryption}`;
  }

  /**
   * Generate health status for data cartridges based on processed media data
   */
  public generateHealthStatus(data: TapeLibraryData, hostcfgId: string): HealthStatusItem[] {
    const processedMedia = this.additionalData?.processedMedia || [];

    // Filter for data cartridges only
    const dataCartridges = processedMedia.filter((media: any) => media.isDataCartridge);

    return dataCartridges.map((cartridge: any) => {
      let status: 'ok' | 'warning' | 'error' | 'unknown' = 'unknown';
      let statusMessage = 'Data cartridge status is unknown';

      // Status logic based on Figure 138: media
      if (cartridge.operational && cartridge.accessible) {
        status = 'ok';
        statusMessage = `Data cartridge ${cartridge.barcode} is operational`;
      } else if (!cartridge.accessible) {
        // Check access status for specific issues
        if (cartridge.accessStatus === 7) { // Defective Element
          status = 'error';
          statusMessage = `Data cartridge ${cartridge.barcode} is in defective element`;
        } else if (cartridge.accessStatus === 6) { // Inaccessible
          status = 'error';
          statusMessage = `Data cartridge ${cartridge.barcode} is inaccessible`;
        } else {
          status = 'warning';
          statusMessage = `Data cartridge ${cartridge.barcode} has access issues (${cartridge.accessStatusText})`;
        }
      } else if (!cartridge.operational) {
        status = 'warning';
        statusMessage = `Data cartridge ${cartridge.barcode} is not operational`;
      }

      // Add media type and generation info
      if (cartridge.mediaTypeText) {
        statusMessage += ` - ${cartridge.mediaTypeText}`;
      }

      // Add encryption status if encrypted
      if (cartridge.isEncrypted) {
        statusMessage += ' (Encrypted)';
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
        name: this.formatCartridgeLabel(cartridge),
        item_id: this.generateComponentId(hostcfgId, 'datacartridge', cartridge.barcode),
        status,
        data: statusMessage,
        location: cartridge.location || 'Unknown'
      };
    });
  }
}