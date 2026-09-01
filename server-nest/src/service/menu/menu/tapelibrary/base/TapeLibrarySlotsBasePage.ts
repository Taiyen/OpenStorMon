import { TapeLibraryPage } from './TapeLibraryPage';
import { TapeLibraryRepository } from '../repositories/TapeLibraryRepository';
import { Request } from 'express';
import { Box, Tab } from '@xormon/common/pageResponse.dto';
import { Table } from '@xormon/service/menu/menu/Table';
import { validate as validateUUID } from 'uuid';

/**
 * Base class for all slot types (unassigned, logical library slots)
 * Provides common functionality for displaying slot data in table format
 */
export abstract class TapeLibrarySlotsBasePage extends TapeLibraryPage {
  protected repository: TapeLibraryRepository;

  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, group_id);
    this.repository = new TapeLibraryRepository(this.objectItemsRepository);
  }

  /**
   * Find parent device ID among parents (removes prefixes/suffixes and validates UUID)
   */
  protected async findParentDeviceId(): Promise<string | null> {
    try {
      const parents = await this.repository.getParents(this.itemId);
      const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

      for (let parent of parents) {
        let clean = parent.replace(/^(logicallibraries_|library_)/, '').replace(/_id$/, '');
        if (uuidRegex.test(clean)) {
          return clean;
        }
      }
      return null;
    } catch (error) {
      //console.error(`[TapeLibrarySlotsBasePage] Error finding parent device ID:`, error);
      return null;
    }
  }

  /**
   * Load slots data from item properties
   * Must be implemented by subclasses to handle different data sources
   */
  protected abstract loadSlotsData(): Promise<any[]>;

  /**
   * Get slot type for display purposes
   * Must be implemented by subclasses
   */
  protected abstract getSlotType(): string;

  /**
   * Get slot type display name
   */
  protected getSlotTypeDisplayName(): string {
    const typeMap = {
      'unassigned': 'Unassigned Slots',
      'logical_library': 'Logical Library Slots',
      'all': 'All Slots'
    };
    return typeMap[this.getSlotType()] || this.getSlotType();
  }

  /**
   * Add table headers for slots configuration table
   * Can be overridden by subclasses to customize columns
   */
  protected addTableHeaders(table: Table): void {
    table
      .addHeader({ value: 'Physical Number', property: 'physicalNumber', trim: true })
      .addHeader({ value: 'Module', property: 'module', trim: true })
      .addHeader({ value: 'Logical Number', property: 'logicalNumber', trim: true })
      .addHeader({ value: 'Barcode', property: 'barcode', trim: true })
      .addHeader({ value: 'Cartridge Type', property: 'cartridgeType', trim: true })
      .addHeader({ value: 'Cartridge Generation', property: 'cartridgeGeneration', trim: true })
      .addHeader({ value: 'Cartridge Encrypted', property: 'cartridgeEncrypted', trim: true })
      .addHeader({ value: 'Logical Library', property: 'logicalLibrary', trim: true })
      .addHeader({ value: 'Access', property: 'access', trim: true })
      .addHeader({ value: 'Blocked', property: 'blocked', trim: true })
      .addHeader({ value: 'Mailslot', property: 'mailslot', trim: true });
  }

  /**
   * Create table row for slot
   * Can be overridden by subclasses to customize data display
   */
  protected createTableRow(slot: any): any[] {
    return [
      { order: 0, value: this.getSafeValue(slot.PhysicalNumber) },
      { order: 1, value: this.getSafeValue(slot.Module) },
      { order: 2, value: this.getSafeValue(slot.LogicalNumber) },
      { order: 3, value: this.getSafeValue(slot.Barcode) },
      { order: 4, value: this.getSafeValue(slot.CartridgeType) },
      { order: 5, value: this.getSafeValue(slot.CartridgeGeneration) },
      { order: 6, value: this.getSafeValue(slot.CartridgeEncrypted) },
      { order: 7, value: this.getSafeValue(slot.LogicalLibrary) },
      { order: 8, value: this.getSafeValue(slot.Access) },
      { order: 9, value: this.getSafeValue(slot.Blocked) },
      { order: 10, value: this.getSafeValue(slot.Mailslot) }
    ];
  }

  /**
   * Create slots table with rich information
   * Subclasses can override to customize columns
   */
  protected createSlotsTable(data: any[]): Box {
    const table = new Table();
    table.setLabel(`${this.getSlotTypeDisplayName()} Configuration`);

    // Add headers - subclasses can override
    this.addTableHeaders(table);

    // Add data rows
    data.forEach(slot => {
      table.addRow(this.createTableRow(slot));
    });

    return table.generateBox();
  }

  /**
   * Get page title
   */
  async getPageTitle(): Promise<string> {
    return `${this.getSlotTypeDisplayName()} Configuration`;
  }

  /**
   * Get page content - single tab with slots table
   */
  async getContent(): Promise<Tab<Box>[]> {
    try {
      const data = await this.loadSlotsData();

      const tab: Tab<Box> = {
        title: `${this.getSlotTypeDisplayName()} Configuration`,
        content: [this.createSlotsTable(data)]
      };

      return [tab];
    } catch (error) {
      console.error(`[${this.constructor.name}.getContent] Error:`, error);
      return [this.createErrorTab(error)];
    }
  }

  /**
   * Get safe value for display
   */
  protected getSafeValue(value: any): string {
    if (value === null || value === undefined || value === '') {
      return 'N/A';
    }
    return String(value);
  }

  /**
   * Create error tab for displaying errors
   */
  protected createErrorTab(error: any): Tab<Box> {
    const errorTable = new Table();
    errorTable.setLabel('Error Loading Data');
    errorTable.addHeader({ value: 'Error Message', property: 'error', trim: false });
    errorTable.addRow([
      { order: 0, value: error?.message || 'Unknown error occurred' }
    ]);

    return {
      title: 'Error',
      content: [errorTable.generateBox()]
    };
  }

  /**
   * Format boolean values as YES/NO/N/A
   */
  protected formatBoolean(val: any): string {
    if (val === true) return 'Yes';
    if (val === false) return 'No';
    return 'N/A';
  }
}