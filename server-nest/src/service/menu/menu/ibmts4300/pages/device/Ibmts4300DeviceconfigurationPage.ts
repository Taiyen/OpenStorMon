import { TapeLibraryConfigurationBasePage } from '../../../tapelibrary/base/TapeLibraryConfigurationBasePage';
import { TapeLibraryMenuType } from '../../../tapelibrary/constants/types';
import { Tab, Box, TextBox } from '@xormon/common/pageResponse.dto';
import { Table } from '@xormon/service/menu/menu/Table';
import { Request } from 'express';
import { UNIT } from '@xormon/common/constants/subsystemMetricsResponse.constants';
import { BOX_TYPE, TEXT_STYLE_CLASS } from '@xormon/common/constants/pageResponse.constants';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';

/**
 * IBM TS4300 Device Configuration Page
 * Displays detailed configuration information for TS4300 tape library device
 */
export class Ibmts4300DeviceconfigurationPage extends TapeLibraryConfigurationBasePage {
  hwType: string = HwTypeKey.IBMTS4300;

  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, TapeLibraryMenuType.CONFIGURATION, group_id);
  }

  protected getSectionTitle(): string {
    return 'Device Configuration';
  }

  /**
   * Load configuration data for TS4300 device
   */
  protected async loadConfigurationData(): Promise<any> {
    const propertyKey = `library_${this.itemId}_id`;
    //console.log(`[Ibmts4300DeviceconfigurationPage.loadConfigurationData] Loading property: ${propertyKey} for itemId: ${this.itemId}`);

    const result = await this.loadJsonProperty(propertyKey);
    //console.log(`[Ibmts4300DeviceconfigurationPage.loadConfigurationData] Result:`, JSON.stringify(result, null, 2));
    // check if result is an object and has the itemId as a key
    if (typeof result === 'object' && result[this.itemId]) {
      return result[this.itemId];
    }
    // if not, return the result
    return result;

  }

  /**
   * Create configuration tabs using the new base class approach
   */
  protected async createConfigurationTabs(configData: any): Promise<Tab<Box>[]> {
    const tabs: Tab<Box>[] = [];
    if (!configData) return tabs;

    // Basic Info Tab
    const table = new Table();
    table
      .addHeader({ value: 'Property', property: 'property', trim: true })
      .addHeader({ value: 'Value', property: 'value', trim: true });
    table.addRow([{ order: 0, value: 'Model' }, { order: 1, value: this.getSafeValue(configData.model) }]);
    table.addRow([{ order: 0, value: 'Serial Number' }, { order: 1, value: this.getSafeValue(configData.serialNumber) }]);
    table.addRow([{ order: 0, value: 'Firmware Version' }, { order: 1, value: this.getSafeValue(configData.firmwareVersion) }]);
    table.addRow([{ order: 0, value: 'Total Slots' }, { order: 1, value: this.getSafeValue(configData.totalSlots) }]);
    table.addRow([{ order: 0, value: 'Used Slots' }, { order: 1, value: this.getSafeValue(configData.usedSlots) }]);
    table.addRow([{ order: 0, value: 'Total Drives' }, { order: 1, value: this.getSafeValue(configData.totalDrives) }]);
    table.addRow([{ order: 0, value: 'Total Capacity' }, { order: 1, value: this.getSafeValue(configData.totalCapacity) }]);
    table.addRow([{ order: 0, value: 'Licensed Capacity' }, { order: 1, value: this.getSafeValue(configData.licensedCapacity) }]);
    table.addRow([{ order: 0, value: 'Assigned Cartridges' }, { order: 1, value: this.getSafeValue(configData.assignedCartridges) }]);
    table.addRow([{ order: 0, value: 'Secure Communications' }, { order: 1, value: this.getSafeValue(configData.secureCommunications) }]);
    table.addRow([{ order: 0, value: 'Last Update', }, { order: 1, value: this.getSafeValue(configData.lastUpdateTime) }]);
    tabs.push({ title: 'Configuration', content: [table.generateBox()] });
    return tabs;
  }

  // Implementation of createConfigurationTable for fallback single-tab mode
  protected async createConfigurationTable(): Promise<Table> {
    const configData = await this.loadConfigurationData();
    //  console.log(`[Ibmts4300DeviceconfigurationPage] configData: ${JSON.stringify(configData)}`);

    if (!configData) {
      const table = this.createStandardTable('IBM TS4300 Device Configuration');
      table.addHeader({ value: 'Information', property: 'info', trim: false });
      this.addNoDataRow(table, 1, 'No configuration data available');
      return table;
    }

    // Create a combined table with basic information
    const table = this.createStandardTable('IBM TS4300 Device Configuration');
    table.addHeader({ value: 'Property', property: 'property', trim: false });
    table.addHeader({ value: 'Value', property: 'value', trim: false });

    // Add basic library information
    if (configData.libraryName) {
      table.addRow(this.createTableRowData('Library Name', this.getSafeValue(configData.libraryName)));
    }
    if (configData.serialNumber) {
      table.addRow(this.createTableRowData('Serial Number', this.getSafeValue(configData.serialNumber)));
    }
    if (configData.firmwareVersion) {
      table.addRow(this.createTableRowData('Firmware Version', this.getSafeValue(configData.firmwareVersion)));
    }

    return table;
  }


}