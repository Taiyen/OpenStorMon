/**
 * QuantumScalar Tower Handler
 * Processes tower configuration for High-Density Expansion Modules (HDEM)
 * Based on Figure 225: towerList and Figure 226: tower schemas
 * Uses /aml/devices/towers endpoint data
 *
 * NOTE: Towers are ONLY supported on Scalar i6000 models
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
 * Handler for QuantumScalar towers (High-Density Expansion Modules)
 * Only available on Scalar i6000 models
 */
export class QuantumScalarTowerHandler extends BaseComponentHandler {
  public readonly componentType: TapeComponentType = 'towers';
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
   * Validate tower data from processed towers
   */
  public validateData(data: TapeLibraryData): boolean {
    if (!super.validateData(data)) return false;

    const processedTowers = this.additionalData?.processedTowers;
    if (!processedTowers || !Array.isArray(processedTowers)) {

      return false;
    }


    return processedTowers.every((tower: any) =>
      tower.id !== undefined &&
      tower.status !== undefined &&
      tower.mode !== undefined &&
      tower.state !== undefined
    );
  }

  /**
   * Process tower configuration from processed towers data
   */
  public processComponent(data: TapeLibraryData, hostcfgId: string, timestamp: number): Record<string, any> {
    const result: Record<string, any> = {};

    if (!this.validateData(data)) {
      return result;
    }

    const processedTowers = this.additionalData?.processedTowers || [];

    processedTowers.forEach((tower: any) => {
      const towerId = this.generateComponentId(hostcfgId, 'tower', tower.id.toString());
      result[towerId] = {
        timestamp,
        type: 'tower',
        ...tower // All properties are already flattened and processed by collector
      };
    });

    return result;
  }

  /**
   * Get architecture items for towers with proper parent relationships
   */
  public getArchitectureItems(
    data: TapeLibraryData,
    hostcfgId: string,
    hwType: string
  ): TapeArchitectureItem[] {
    const items: TapeArchitectureItem[] = [];
    const processedTowers = this.additionalData?.processedTowers || [];
    const libraryGroupId = `library_${hostcfgId}_id`;

    if (processedTowers.length === 0) {
      return items;
    }

    processedTowers.forEach((tower: any) => {
      const towerId = this.generateComponentId(hostcfgId, 'tower', tower.id.toString());

      // Towers are grouped under towers container
      const towersGroupId = `towers_${hostcfgId}_id`;
      const parents = [hostcfgId, libraryGroupId, towersGroupId];

      const towerLabel = this.formatTowerLabel(tower);

      items.push({
        hostcfg_id: hostcfgId,
        hw_type: hwType,
        item_id: towerId,
        label: towerLabel,
        parents: parents,
        subsystem: 'tower'
      });
    });

    return items;
  }

  /**
   * Format Tower label
   */
  private formatTowerLabel(tower: any): string {
    const towerId = tower.id || 'Unknown';
    const serialNumber = tower.serialNumber || 'Unknown';
    const statusText = tower.statusText || 'Unknown';

    return `HDEM Tower ${towerId} (${serialNumber}, ${statusText})`;
  }

  /**
   * Generate performance metrics for towers
   * Only basic operational status, no advanced analytics
   */
  public generatePerformance(data: TapeLibraryData, hostcfgId: string, timestamp: string): Record<string, any> {
    // Performance metrics generation disabled - returning empty object
    return {};
  }



  /**
   * Generate Tower health status according to Figure 226
   */
  public generateHealthStatus(data: TapeLibraryData, hostcfgId: string): HealthStatusItem[] {
    const processedTowers = this.additionalData?.processedTowers || [];

    return processedTowers.map((tower: any) => {
      let status: 'ok' | 'warning' | 'error' | 'unknown' = 'unknown';
      let statusMessage = 'Tower status is unknown';

      // Determine health based on status, mode, and state
      if (tower.operational) {
        status = 'ok';
        statusMessage = `Tower ${tower.id} is operational (${tower.statusText}, ${tower.scannerStatus}, ${tower.doorStatus})`;
      } else if (tower.failed) {
        status = 'error';
        statusMessage = `Tower ${tower.id} has failed and needs service`;
      } else if (tower.notReady) {
        status = 'warning';
        statusMessage = `Tower ${tower.id} is not ready`;
      } else if (tower.initializing) {
        status = 'warning';
        statusMessage = `Tower ${tower.id} is initializing`;
      } else if (tower.notPresent) {
        status = 'error';
        statusMessage = `Tower ${tower.id} is not present`;
      } else if (tower.offline) {
        status = 'warning';
        statusMessage = `Tower ${tower.id} is offline`;
      } else if (tower.variedOff) {
        status = 'warning';
        statusMessage = `Tower ${tower.id} is varied off`;
      }

      // Add door status if relevant
      if (tower.isDoorOpened) {
        statusMessage += ' - Door is open';
      }

      // Generate item_id using same logic as in architecture
      const towerId = this.generateComponentId(hostcfgId, 'tower', tower.id.toString());

      return {
        name: this.formatTowerLabel(tower),
        item_id: towerId,
        status,
        data: statusMessage,
        location: tower.location || 'Unknown'
      };
    });
  }
}