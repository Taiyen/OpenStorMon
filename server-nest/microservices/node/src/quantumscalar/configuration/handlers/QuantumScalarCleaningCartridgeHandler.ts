/**
 * QuantumScalar Cleaning Cartridge Handler
 * Processes cleaning cartridge configuration, architecture, and performance
 * Based on TS4500CleaningCartridgeHandler pattern for consistency
 */

import {
  BaseComponentHandler,
  TapeLibraryData,
  TapeComponentType,
  TapeArchitectureItem
} from '../../../tape-core';
import { generateQuantumScalarItemId } from '../../utils/QuantumScalarUtils';
import { HealthStatusItem } from '../../../tape-core/base/ComponentHandler';
import { ParentManager } from './QuantumScalarRobotHandler';

/**
 * Handler for QuantumScalar cleaning cartridges
 */
export class QuantumScalarCleaningCartridgeHandler extends BaseComponentHandler {
  public readonly componentType: TapeComponentType = 'cleaning_cartridges';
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
   * Validate cleaning cartridge data from processed media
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
   * Process cleaning cartridge configuration from processed media data
   */
  public processComponent(data: TapeLibraryData, hostcfgId: string, timestamp: number): Record<string, any> {
    const result: Record<string, any> = {};

    if (!this.validateData(data)) {
      return result;
    }

    const processedMedia = this.additionalData?.processedMedia || [];

    // Filter for cleaning cartridges only (cartridgeType=1 or mediaType=20), Cartridge type element is not supported on the i6000 !!
    const cleaningCartridges = processedMedia.filter((media: any) =>
      media.isCleaningCartridge || media.isCleaningMedia);

    // each cleaning cartridge will be saved under cleaning cartridges group
    const cleaningCartridgesGroup = `cleaning_cartridges_${hostcfgId}_id`;

    if (!result[cleaningCartridgesGroup]) {
      result[cleaningCartridgesGroup] = {};
    }

    cleaningCartridges.forEach((cartridge: any) => {
      const cartridgeId = `${hostcfgId}_cleaning_${cartridge.barcode}`;
      result[cleaningCartridgesGroup][cartridgeId] = {
        timestamp,
        type: 'cleaningcartridge',
        ...cartridge // All properties are already flattened and processed by collector
      };
    });

    return result;
  }

  public generateHealthStatus(data: TapeLibraryData, hostcfgId: string): HealthStatusItem[] {
    return []; // Cleaning Cartridges don't have health status in original QuantumScalar collector
  }

  /**
   * Get architecture items for cleaning cartridges
   */
  public getArchitectureItems(
    data: TapeLibraryData,
    hostcfgId: string,
    hwType: string
  ): TapeArchitectureItem[] {
    return [];
    // const items: TapeArchitectureItem[] = [];

    // if (!this.validateData(data)) {
    //   return items;
    // }

    // data.cleaningCartridges.forEach(cartridge => {
    //   const cartridgeId = generateQuantumScalarItemId(hostcfgId, 'cleaningcartridge', cartridge.barcode);
    //   const label = `${cartridge.cartridgeType} (${cartridge.barcode})`;
    //   // Use centralized parent management if available, fallback to cleaning cartridges structure
    //   const parents = this.parentManager
    //     ? this.parentManager.getComponentParents('cleaning_cartridge', hostcfgId, cartridge)
    //     : [hostcfgId, `library_${hostcfgId}_id`, `cartridges_${hostcfgId}_id`, `cleaning_cartridges_${hostcfgId}_id`]; // Fallback

    //   items.push(this.createArchitectureItem(
    //     hostcfgId,
    //     hwType,
    //     cartridgeId,
    //     label,
    //     parents,
    //     'cleaningcartridge'
    //   ));
    // });

    // return items;
  }

  /**
   * Generate performance metrics for cleaning cartridges
   */
  public generatePerformance(data: TapeLibraryData, hostcfgId: string, timestamp: string): Record<string, any> {
    // Performance metrics generation disabled - returning empty object
    return {};
  }

  /**
   * Map cleaning state according to real API enum
   */
  private mapCleaningState(state: number): string {
    const states = {
      0: 'unknown',
      1: 'valid',      // Functional cleaning cartridge
      2: 'invalid',    // Non-functional
      3: 'expired'     // Past expiration
    };
    return states[state] || 'unknown';
  }

  /**
   * Generate realistic cleaning cartridge summary message
   */
  protected generateRealisticMessage(cartridge: any): string {
    switch (cartridge.state) {
      case 1: return `Cleaning cartridge ${cartridge.barcode} is available`;
      case 2: return `Cleaning cartridge ${cartridge.barcode} is invalid`;
      case 3: return `Cleaning cartridge ${cartridge.barcode} is expired`;
      default: return `Cleaning cartridge ${cartridge.barcode} status unknown`;
    }
  }

  /**
   * Calculate realistic cleaning cartridge performance level
   */
  private calculateRealisticPerformanceLevel(cartridge: any): string {
    if (cartridge.state === 2 || cartridge.state === 3) {
      return 'poor';
    } else if (cartridge.state === 0) {
      return 'unknown';
    } else if (cartridge.accessible && cartridge.state === 1) {
      return 'excellent';
    } else {
      return 'good';
    }
  }

  /**
   * Calculate realistic cleaning cartridge health score (0-100)
   */
  private calculateRealisticHealthScore(cartridge: any): number {
    let score = 100;

    // Deduct points for state issues
    if (cartridge.state === 2) score -= 50; // Invalid
    else if (cartridge.state === 3) score -= 40; // Expired
    else if (cartridge.state === 0) score -= 30; // Unknown

    // Deduct points for accessibility issues
    if (!cartridge.accessible) score -= 20;

    return Math.max(0, Math.round(score));
  }

  /**
   * Generate realistic cleaning cartridge recommendations
   */
  private generateRealisticRecommendations(cartridge: any): string[] {
    const recommendations: string[] = [];

    if (cartridge.state === 2) {
      recommendations.push('Replace cleaning cartridge - invalid state');
    }

    if (cartridge.state === 3) {
      recommendations.push('Replace cleaning cartridge - expired');
    }

    if (cartridge.state === 0) {
      recommendations.push('Check cleaning cartridge status - unknown state');
    }

    if (!cartridge.accessible) {
      recommendations.push('Check cleaning cartridge accessibility');
    }

    if (recommendations.length === 0) {
      recommendations.push('Cleaning cartridge is operating normally');
    }

    return recommendations;
  }

  // /**
  //  * Generate health status for cleaning cartridges based on processed media data
  //  */
  // public generateHealthStatus(data: TapeLibraryData, hostcfgId: string): HealthStatusItem[] {
  //   const processedMedia = this.additionalData?.processedMedia || [];

  //   // Filter for cleaning cartridges only
  //   const cleaningCartridges = processedMedia.filter((media: any) =>
  //     media.isCleaningCartridge || media.isCleaningMedia
  //   );

  //   return cleaningCartridges.map((cartridge: any) => {
  //     let status: 'ok' | 'warning' | 'error' | 'unknown' = 'unknown';
  //     let statusMessage = 'Cleaning cartridge status is unknown';

  //     // Status logic based on Figure 138: media
  //     if (cartridge.operational && cartridge.accessible) {
  //       status = 'ok';
  //       statusMessage = `Cleaning cartridge ${cartridge.barcode} is operational`;
  //     } else if (!cartridge.accessible) {
  //       // Check access status for specific issues
  //       if (cartridge.accessStatus === 7) { // Defective Element
  //         status = 'error';
  //         statusMessage = `Cleaning cartridge ${cartridge.barcode} is in defective element`;
  //       } else if (cartridge.accessStatus === 6) { // Inaccessible
  //         status = 'error';
  //         statusMessage = `Cleaning cartridge ${cartridge.barcode} is inaccessible`;
  //       } else {
  //         status = 'warning';
  //         statusMessage = `Cleaning cartridge ${cartridge.barcode} has access issues (${cartridge.accessStatusText})`;
  //       }
  //     } else if (!cartridge.operational) {
  //       status = 'warning';
  //       statusMessage = `Cleaning cartridge ${cartridge.barcode} is not operational`;
  //     }

  //     // Add media type info
  //     if (cartridge.mediaTypeText) {
  //       statusMessage += ` - ${cartridge.mediaTypeText}`;
  //     }

  //     // Add location info
  //     if (cartridge.coordinate_frame !== undefined) {
  //       statusMessage += ` at ${cartridge.location}`;
  //     }

  //     // Add IE status if relevant
  //     if (cartridge.ieStatus > 0) {
  //       statusMessage += ` - IE: ${cartridge.ieStatusText}`;
  //     }

  //     return {
  //       name: `Cleaning Cartridge ${cartridge.barcode}`,
  //       item_id: this.hashId(this.generateComponentId(hostcfgId, 'cleaningcartridge', cartridge.barcode)),
  //       status,
  //       data: statusMessage,
  //       location: cartridge.location || 'Unknown'
  //     };
  //   });
  // }
}