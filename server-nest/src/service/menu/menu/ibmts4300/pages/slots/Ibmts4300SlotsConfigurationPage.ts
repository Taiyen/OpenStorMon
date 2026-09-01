import { TapeLibrarySlotsBasePage } from '../../../tapelibrary/base/TapeLibrarySlotsBasePage';
import { Request } from 'express';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';

/**
 * IBM TS4300 Slots Configuration Page
 * Displays all slots configuration in table format
 * Loads data from hostcfg (itemId) structure
 */
export class Ibmts4300SlotsConfigurationPage extends TapeLibrarySlotsBasePage {
  hwType: string = HwTypeKey.IBMTS4300;

  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, group_id);
  }

  protected getSlotType(): string {
    return 'all';
  }

  /**
   * Load all slots data from item properties
   * Data structure: slots_{hostcfg_id}_id -> { hashId: { slot_xxx: {...} } }
   * Shows all slots (both assigned and unassigned)
   */
  protected async loadSlotsData(): Promise<any[]> {
    try {
      //console.log(`[${this.constructor.name}.loadSlotsData] Loading all slots for itemId: ${this.itemId}`);

      const itemProperties = await this.repository.getPropertiesForItem(`slots_${this.itemId}_id`);
      //console.log(`[${this.constructor.name}.loadSlotsData] Item properties:`, itemProperties);

      if (!itemProperties || typeof itemProperties.data !== 'string') {
        //console.warn(`[${this.constructor.name}.loadSlotsData] No valid data property found for itemId: ${this.itemId}`);
        return [];
      }

      let parsedData: any;
      try {
        parsedData = JSON.parse(itemProperties.data);
      } catch (e) {
        //console.error(`[${this.constructor.name}.loadSlotsData] Error parsing data property:`, e);
        return [];
      }

      const slots: any[] = [];
      Object.values(parsedData).forEach((logicalLibObj: any) => {
        Object.values(logicalLibObj).forEach((slotData: any) => {
          if (slotData) {
            slots.push(slotData);
          }
        });
      });

      //console.log(`[${this.constructor.name}.loadSlotsData] Found ${slots.length} total slots`);
      return slots;

    } catch (error) {
      //    console.error(`[${this.constructor.name}.loadSlotsData] Error loading slots:`, error);
      throw error;
    }
  }

  /**
   * Override table headers for TS4300 all slots
   */
  protected addTableHeaders(table: any): void {
    table
      .addHeader({ value: 'Physical Number', property: 'physicalNumber', trim: true })
      .addHeader({ value: 'Module', property: 'module', trim: true })
      .addHeader({ value: 'Logical Number', property: 'logicalNumber', trim: true })
      .addHeader({ value: 'Barcode', property: 'barcode', trim: true })
      .addHeader({ value: 'Cartridge Type', property: 'cartridgeType', trim: true })
      .addHeader({ value: 'Cartridge Generation', property: 'cartridgeGeneration', trim: true })
      .addHeader({ value: 'Cartridge Encrypted', property: 'cartridgeEncrypted', trim: true })
      .addHeader({ value: 'Access', property: 'access', trim: true })
      .addHeader({ value: 'Blocked', property: 'blocked', trim: true })
      .addHeader({ value: 'Mailslot', property: 'mailslot', trim: true });
  }

  /**
   * Override row creation for TS4300 all slots
   */
  protected createTableRow(slot: any): any[] {
    return [
      { order: 0, value: this.getSafeValue(slot.PhysicalNumber) },
      { order: 1, value: this.getSafeValue(slot.Module) },
      { order: 2, value: this.getSafeValue(slot.LogicalNumber) },
      { order: 3, value: this.getSafeValue(slot.Barcode) },
      { order: 4, value: this.getSafeValue(slot.CartridgeType) },
      { order: 5, value: this.getSafeValue(slot.CartridgeGeneration) },
      { order: 6, value: this.formatBoolean(slot.CartridgeEncrypted) },
      { order: 7, value: this.formatBoolean(slot.Access) },
      { order: 8, value: this.formatBoolean(slot.Blocked) },
      { order: 9, value: this.formatBoolean(slot.Mailslot) }
    ];
  }
}