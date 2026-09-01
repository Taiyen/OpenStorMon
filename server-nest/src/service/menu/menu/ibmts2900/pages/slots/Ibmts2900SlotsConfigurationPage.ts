import { TapeLibrarySlotsBasePage } from '../../../tapelibrary/base/TapeLibrarySlotsBasePage';
import { Request } from 'express';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';

/**
 * IBM TS2900 Slots Configuration Page
 * Displays all slots configuration in table format
 */
export class Ibmts2900SlotsConfigurationPage extends TapeLibrarySlotsBasePage {
  hwType: string = HwTypeKey.IBMTS2900;

  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, group_id);
  }

  protected getSlotType(): string {
    return 'all';
  }

  /**
   * Load all slots data from item properties
   */
  protected async loadSlotsData(): Promise<any[]> {
    try {
      const propertyKey = `slots_${this.itemId}_id`;
      const itemProperties = await this.repository.getPropertiesForItem(propertyKey);

      if (!itemProperties || typeof itemProperties.data !== 'string') {
        return [];
      }

      let parsedData: any;
      try {
        parsedData = JSON.parse(itemProperties.data);
      } catch (e) {
        console.error('[Ibmts2900SlotsConfigurationPage] JSON parse error', e);
        return [];
      }

      const slots: any[] = [];
      Object.values(parsedData).forEach((slotData: any) => {
        if (slotData) {
          slots.push(slotData);
        }
      });

      return slots;
    } catch (error) {
      throw error;
    }
  }

  /**
   * Table headers for TS2900 slots
   */
  protected addTableHeaders(table: any): void {
    table
      .addHeader({ value: 'Slot Index', property: 'elementAddress', trim: true })
      .addHeader({ value: 'Status', property: 'status', trim: true })
      .addHeader({ value: 'Media Type', property: 'mediaType', trim: true })
      .addHeader({ value: 'Barcode', property: 'barcode', trim: true });
  }

  /**
   * Format slot row for TS2900
   */
  protected createTableRow(slot: any): any[] {
    return [
      { order: 0, value: this.getSafeValue(slot.elementAddress) },
      { order: 1, value: this.getSafeValue(slot.status) },
      { order: 2, value: this.getSafeValue(slot.mediaType) },
      { order: 3, value: this.getSafeValue(slot.barcode) }
    ];
  }
}
