/**
 * IBM TS2900 Architecture Builder
 * Builds hierarchical architecture for TS2900 tape library
 */

import { BaseArchitectureBuilder } from '../tape-core/base/BaseArchitectureBuilder';
import {
  TapeLibraryData,
  TapeLibraryConfig,
  TapeArchitectureItem
} from '../tape-core/interfaces/TapeTypes';
import { TapeArchitecture } from '../tape-core/models/TapeModels';

export class TS2900ArchitectureBuilder extends BaseArchitectureBuilder {

  constructor(config: TapeLibraryConfig) {
    super(config);
    this.initializeHandlers();
  }

  /**
   * Initialize component handlers for TS2900
   * TS2900 has simple architecture: device -> drives, slots
   */
  private initializeHandlers(): void {
    // TS2900 uses simple architecture without complex handlers
    // We'll build it directly in buildArchitecture method
  }

  /**
   * Build complete architecture for TS2900
   * Hierarchy: device -> drives_id -> drive items
   *                   -> slots_id -> slot items
   */
  public buildArchitecture(data: TapeLibraryData): TapeArchitecture {
    const items: TapeArchitectureItem[] = [];

    // 1. Add main library/device item
    items.push({
      hostcfg_id: this.config.hostcfg_id,
      hw_type: this.config.libraryType,
      item_id: this.config.hostcfg_id,
      label:  this.config.hostalias,
      parents: [],
      subsystem: 'device'
    });

    // 2. Add drives group
    const drivesGroupId = `drives_${this.config.hostcfg_id}_id`;
    items.push({
      hostcfg_id: this.config.hostcfg_id,
      hw_type: this.config.libraryType,
      item_id: drivesGroupId,
      label: `Drives (${data.drives.length})`,
      parents: [this.config.hostcfg_id],
      subsystem: 'drives'
    });

    // 3. Add individual drives
    for (const drive of data.drives) {
      const driveItemId = `${this.config.hostcfg_id}_drive_${drive.elementAddress}`;
      items.push({
        hostcfg_id: this.config.hostcfg_id,
        hw_type: this.config.libraryType,
        item_id: driveItemId,
        label: `Drive ${drive.elementAddress} - ${drive.model}`,
        parents: [this.config.hostcfg_id, drivesGroupId],
        subsystem: 'drive'
      });
    }

    // 4. Add slots group
    const slotsGroupId = `slots_${this.config.hostcfg_id}_id`;
    items.push({
      hostcfg_id: this.config.hostcfg_id,
      hw_type: this.config.libraryType,
      item_id: slotsGroupId,
      label: `Slots (${data.library.totalSlots})`,
      parents: [this.config.hostcfg_id],
      subsystem: 'slots'
    });

    // 5. Add individual occupied slots (media/cartridges)
    for (const media of data.media) {
      const slotItemId = `${this.config.hostcfg_id}_slot_${media.elementAddress}`;
      items.push({
        hostcfg_id: this.config.hostcfg_id,
        hw_type: this.config.libraryType,
        item_id: slotItemId,
        label: `Slot ${media.elementAddress} - ${media.barcode}`,
        parents: [this.config.hostcfg_id, slotsGroupId],
        subsystem: 'slot'
      });
    }

    return items;
  }
}

