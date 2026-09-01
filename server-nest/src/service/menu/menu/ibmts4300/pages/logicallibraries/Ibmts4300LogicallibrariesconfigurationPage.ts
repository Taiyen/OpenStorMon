import { TapeLibraryConfigurationBasePage } from '../../../tapelibrary/base/TapeLibraryConfigurationBasePage';
import { TapeLibraryMenuType } from '../../../tapelibrary/constants/types';
import { Tab, Box } from '@xormon/common/pageResponse.dto';
import { Table } from '@xormon/service/menu/menu/Table';
import { Request } from 'express';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';

/**
 * IBM TS4300 Logical Libraries Configuration Page

 */
export class Ibmts4300LogicallibrariesconfigurationPage extends TapeLibraryConfigurationBasePage {
  hwType: string = HwTypeKey.IBMTS4300;

  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, TapeLibraryMenuType.CONFIGURATION, group_id);
  }

  protected getSectionTitle(): string {
    return 'Logical Libraries Configuration';
  }

  /**
   * Load configuration data for TS4300 logical libraries
   */
  protected async loadConfigurationData(): Promise<any> {
    return this.loadJsonProperty(`logicallibraries_${this.itemId}_id`);
  }

  /**
   * Create configuration tabs for TS4300 logical libraries detail view
   */
  protected async createConfigurationTabs(configData: any): Promise<Tab<Box>[]> {
    const tabs: Tab<Box>[] = [];
    if (!configData) return tabs;

    // Logical Libraries Info Tab
    const table = new Table();
    table
      .addHeader({ value: 'Logical Library Number', property: 'logicalLibraryNumber', trim: true })
      .addHeader({ value: 'Serial Number', property: 'serialNumber', trim: true })
      .addHeader({ value: 'Num Drives', property: 'numDrives', trim: true })
      .addHeader({ value: 'Num Slots', property: 'numSlots', trim: true })
      .addHeader({ value: 'Num IO Slots', property: 'numIOSlots', trim: true })
      .addHeader({ value: 'Auto Clean', property: 'autoClean', trim: true })
      .addHeader({ value: 'Encryption Mode', property: 'encryptionMode', trim: true });

    if (typeof configData === 'object') {
      Object.entries(configData).forEach(([libKey, lib]: [string, any]) => {
        if (typeof lib === 'object' && lib !== null) {
          table.addRow([
            { order: 0, value: this.getSafeValue(lib.logicalLibraryNumber || lib.LogicalLibraryNumber) },
            { order: 1, value: this.getSafeValue(lib.serialNumber || lib.SerialNumber) },
            { order: 2, value: this.getSafeValue(lib.numDrives || lib.NumDrives) },
            { order: 3, value: this.getSafeValue(lib.numSlots || lib.NumSlots) },
            { order: 4, value: this.getSafeValue(lib.numIOSlots || lib.NumIOSlots) },
            { order: 5, value: this.booleanToYesNo(lib.autoClean || lib.AutoClean) },
            { order: 6, value: this.getSafeValue(lib.encryptionMode || lib.EncryptionMode) }
          ]);
        }
      });
    }

    tabs.push({ title: 'Logical Libraries Configuration', content: [table.generateBox()] });
    return tabs;
  }

  // Implementation of createConfigurationTable for fallback single-tab mode
  protected async createConfigurationTable(): Promise<Table> {
    const configData = await this.loadConfigurationData();

    if (!configData) {
      const table = this.createStandardTable('TS4300 Logical Libraries Configuration');
      table.addHeader({ value: 'Information', property: 'info', trim: false });
      this.addNoDataRow(table, 1, 'No logical libraries configuration data available');
      return table;
    }

    // Create a combined table with basic information
    const table = this.createStandardTable('TS4300 Logical Libraries Configuration');
    table.addHeader({ value: 'Property', property: 'property', trim: false });
    table.addHeader({ value: 'Value', property: 'value', trim: false });

    // Count logical libraries
    const libCount = typeof configData === 'object' ? Object.keys(configData).length : 0;
    table.addRow(this.createTableRowData('Total Logical Libraries', libCount.toString()));

    return table;
  }
}