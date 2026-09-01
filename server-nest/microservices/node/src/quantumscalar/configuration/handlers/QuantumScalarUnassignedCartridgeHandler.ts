/**
 * QuantumScalar Unassigned Cartridge Handler
 * Processes unassigned cartridge configuration, architecture, and performance
 * Based on QuantumScalarDataCartridgeHandler pattern for consistency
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
 * Handler for QuantumScalar unassigned cartridges
 */
export class QuantumScalarUnassignedCartridgeHandler extends BaseComponentHandler {
  public readonly componentType: TapeComponentType = 'unassigned_cartridges';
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
   * Get architecture items for unassigned cartridges
   */
  public getArchitectureItems(
    data: TapeLibraryData,
    hostcfgId: string,
    hwType: string
  ): TapeArchitectureItem[] {
    return [];
  }

  /**
   * Process unassigned cartridge configuration from processed media data
   */
  public processComponent(data: TapeLibraryData, hostcfgId: string, timestamp: number): Record<string, any> {
    const result: Record<string, any> = {};

    if (!this.validateData(data)) {
      return result;
    }

    const processedMedia = this.additionalData?.processedMedia || [];

    // Filter for unassigned cartridges (currentOwner is 'N/A' or empty)
    const unassignedCartridges = processedMedia.filter((media: any) =>
      !media.currentOwner || media.currentOwner === 'N/A' || media.currentOwner === ''
    );

    // each unassigned cartridge will be saved under unassigned cartridges group
    const unassignedCartridgesGroup = `unassigned_cartridges_${hostcfgId}_id`;

    if (!result[unassignedCartridgesGroup]) {
      result[unassignedCartridgesGroup] = {};
    }

    unassignedCartridges.forEach((cartridge: any) => {
      const cartridgeId = `${hostcfgId}_unassigned_${cartridge.barcode}`;
      result[unassignedCartridgesGroup][cartridgeId] = {
        timestamp,
        type: 'unassigned_cartridge',
        ...cartridge // All properties are already flattened and processed by collector
      };
    });

    return result;
  }

  /**
   * Generate performance metrics for unassigned cartridges
   */
  public generatePerformance(data: TapeLibraryData, hostcfgId: string, timestamp: string): Record<string, any> {
    // Performance metrics generation disabled - returning empty object
    return {};
  }

  /**
   * Generate health status for unassigned cartridges based on processed media data
   */
  public generateHealthStatus(data: TapeLibraryData, hostcfgId: string): HealthStatusItem[] {
    const processedMedia = this.additionalData?.processedMedia || [];

    // Filter for unassigned cartridges
    const unassignedCartridges = processedMedia.filter((media: any) =>
      !media.currentOwner || media.currentOwner === 'N/A' || media.currentOwner === ''
    );

    return unassignedCartridges.map((cartridge: any) => {
      let status: 'ok' | 'warning' | 'error' | 'unknown' = 'unknown';
      let statusMessage = 'Unassigned cartridge status is unknown';

      // Status logic based on Figure 138: media
      if (cartridge.operational && cartridge.accessible) {
        status = 'ok';
        statusMessage = `Unassigned cartridge ${cartridge.barcode} is operational`;
      } else if (!cartridge.accessible) {
        // Check access status for specific issues
        if (cartridge.accessStatus === 7) { // Defective Element
          status = 'error';
          statusMessage = `Unassigned cartridge ${cartridge.barcode} is in defective element`;
        } else if (cartridge.accessStatus === 6) { // Inaccessible
          status = 'error';
          statusMessage = `Unassigned cartridge ${cartridge.barcode} is inaccessible`;
        } else {
          status = 'warning';
          statusMessage = `Unassigned cartridge ${cartridge.barcode} has access issues (${cartridge.accessStatusText})`;
        }
      } else if (!cartridge.operational) {
        status = 'warning';
        statusMessage = `Unassigned cartridge ${cartridge.barcode} is not operational`;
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
        name: `Unassigned Cartridge ${cartridge.barcode}`,
        item_id: this.generateComponentId(hostcfgId, 'unassignedcartridge', cartridge.barcode),
        status,
        data: statusMessage,
        location: cartridge.location || 'Unknown'
      };
    });
  }
}
