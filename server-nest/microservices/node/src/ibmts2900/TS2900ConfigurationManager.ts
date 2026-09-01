/**
 * IBM TS2900 Configuration Manager
 * Generates configuration data for TS2900 tape library
 */

import { BaseConfigurationManager } from '../tape-core/base/ConfigurationManager';
import { TapeLibraryData, TapeLibraryConfig } from '../tape-core/interfaces/TapeTypes';

export class TS2900ConfigurationManager extends BaseConfigurationManager {

  constructor(config: TapeLibraryConfig) {
    super(config);
  }

  /**
   * Initialize handlers (not used for simple TS2900 architecture)
   */
  protected initializeHandlers(): void {
    // TS2900 uses direct configuration generation
  }

  /**
   * Generate library-level configuration
   */
  protected generateLibraryConfiguration(data: TapeLibraryData, timestamp: number): Record<string, any> {
    const result: Record<string, any> = {};

    // Device configuration
    result[this.config.hostcfg_id] = {
      timestamp: new Date(timestamp * 1000).toISOString(),
      type: 'tape_library',
      model: data.library.model,
      serialNumber: data.library.serialNumber,
      firmwareVersion: data.library.firmwareVersion,
      status: data.library.status,
      totalSlots: data.library.totalSlots,
      usedSlots: data.media.length,
      totalDrives: data.library.totalDrives,
      slotUsagePercent: data.library.totalSlots > 0
        ? Math.round((data.media.length / data.library.totalSlots) * 100)
        : 0
    };

    return result;
  }

  /**
   * Override generateConfiguration to add drives and slots
   */
  public generateConfiguration(data: TapeLibraryData): Record<string, any> {
    const timestamp = Math.floor(Date.now() / 1000);
    const result: Record<string, any> = {};

    // 1. Library configuration
    const libraryConfig = this.generateLibraryConfiguration(data, timestamp);
    Object.assign(result, libraryConfig);

    // 2. Drives configuration - save each drive as separate property (like TS4500)
    for (const drive of data.drives) {
      const driveId = `${this.config.hostcfg_id}_drive_${drive.elementAddress}`;
      // Format: "Drive {elementAddress} - {model}" for display
      const driveLabel = `Drive ${drive.elementAddress} - ${drive.model}`;

      result[driveId] = {
        timestamp: new Date(timestamp * 1000).toISOString(),
        type: 'tape_drive',
        elementAddress: driveLabel,  // Display label with link
        elementAddressNumber: drive.elementAddress,  // Keep numeric value
        serialNumber: drive.serialNumber,
        model: drive.model,
        firmwareVersion: drive.firmwareVersion || null,
        status: drive.status,
        driveType: drive.type,
        location: drive.location,
        barcode: drive.barcode || null,
        volser: drive.volser || null,
        loaded: drive.barcode ? true : false
      };
    }

    // 3. Slots configuration (only occupied slots)
    const slotsConfig: Record<string, any> = {};
    for (const media of data.media) {
      const slotId = `${this.config.hostcfg_id}_slot_${media.elementAddress}`;
      slotsConfig[slotId] = {
        timestamp: new Date(timestamp * 1000).toISOString(),
        type: 'tape_slot',
        elementAddress: media.elementAddress,
        barcode: media.barcode,
        volser: media.volser,
        mediaType: media.type,
        status: media.status,
        location: media.location
      };
    }

    // Add slots as group
    if (Object.keys(slotsConfig).length > 0) {
      result[`slots_${this.config.hostcfg_id}_id`] = {
        data: slotsConfig
      };
    }

    return result;
  }
}

