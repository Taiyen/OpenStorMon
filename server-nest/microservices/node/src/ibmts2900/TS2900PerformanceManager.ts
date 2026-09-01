/**
 * IBM TS2900 Performance Manager
 * Generates performance metrics for TS2900 tape library
 */

import { BasePerformanceManager } from '../tape-core/base/PerformanceManager';
import {
  TapeLibraryData,
  TapeLibraryConfig,
  TapeComponentType
} from '../tape-core/interfaces/TapeTypes';

export class TS2900PerformanceManager extends BasePerformanceManager {

  constructor(config: TapeLibraryConfig) {
    super(config);
  }

  /**
   * Initialize handlers (not used for simple TS2900 architecture)
   */
  protected initializeHandlers(): void {
    // TS2900 uses direct performance generation
  }

  /**
   * Initialize result structure for TS2900
   */
  protected initializeResultStructure(): Record<string, any> {
    return {
      [this.config.libraryType]: {}
    };
  }

  /**
   * Get main result key
   */
  protected getResultKey(): string {
    return this.config.libraryType;
  }

  /**
   * Map component type to section name
   */
  protected getSectionName(componentType: TapeComponentType): string {
    const sectionMap: Record<string, string> = {
      'drives': 'drive'
    };
    return sectionMap[componentType] || componentType;
  }

  /**
   * Generate performance metrics
   * Uses same metric names as TS4500 for consistency:
   * - drive_cartridge_name: loaded cartridge barcode
   * - drive_operation: drive state (based on IBM 3572-TL MIB)
   * - drive_has_cartridge: cartridge presence (0=empty, 1=loaded)
   *
   * TS2900 drive states (from MIB):
   * 1=unknown, 2=empty, 3=cartridgeIn, 4=writing, 5=reading, 6=rewinding, 7=locating, 8=cleaning
   *
   * Note: drive.state = activity (reading/writing/empty), drive.status = health (ok/warning/error)
   * Note: Slots do not have performance metrics - only configuration
   */
  public generatePerformance(data: TapeLibraryData): Record<string, any> {
    const timestamp = Math.floor(Date.now() / 1000).toString();
    const result = this.initializeResultStructure();

    // Drive performance metrics
    const drivePerformance: Record<string, any> = {};
    for (const drive of data.drives) {
      const driveKey = `${this.config.hostcfg_id}_drive_${drive.elementAddress}`;

      const driveState = drive.state || 'unknown';
      const driveOperation = this.mapStateToOperation(driveState);

      // Performance data structure - using same metric names as TS4500 for consistency
      drivePerformance[driveKey] = {
        [timestamp]: {
          // Cartridge information
          drive_cartridge_name: drive.barcode || '',

          // Drive state/operation (based on IBM 3572-TL MIB values)
          // Use drive.state (activity) not drive.status (health)
          drive_operation: driveOperation,

          // Has cartridge loaded (0=empty, 1=loaded)
          drive_has_cartridge: drive.barcode ? 1 : 0
        }
      };

      // Debug logging
      console.log(`[TS2900] Drive ${drive.elementAddress}: state="${driveState}" → operation=${driveOperation}, status="${drive.status}", barcode="${drive.barcode || 'none'}"`);
    }

    // Add drive performance if any
    if (Object.keys(drivePerformance).length > 0) {
      result[this.getResultKey()]['drive'] = drivePerformance;
    }

    return result;
  }

  /**
   * Map drive state string to operation number for performance metrics
   * Based on IBM 3572-TL MIB drive state values:
   * 1=unknown, 2=empty, 3=cartridgeIn (loaded), 4=writing, 5=reading, 6=rewinding, 7=locating, 8=cleaning
   */
  private mapStateToOperation(state: string): number {
    const operationMap: Record<string, number> = {
      'unknown': 1,
      'empty': 2,
      'loaded': 3,        // cartridgeIn
      'cartridgein': 3,   // alternative
      'writing': 4,
      'reading': 5,
      'rewinding': 6,
      'locating': 7,
      'cleaning': 8
    };

    const normalizedState = state?.toLowerCase() || 'unknown';
    return operationMap[normalizedState] || 1;
  }
}

