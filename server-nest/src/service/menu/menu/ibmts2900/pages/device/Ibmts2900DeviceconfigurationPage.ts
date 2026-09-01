import { TapeLibraryConfigurationBasePage } from '../../../tapelibrary/base/TapeLibraryConfigurationBasePage';
import { TapeLibraryMenuType } from '../../../tapelibrary/constants/types';
import { Tab, Box } from '@xormon/common/pageResponse.dto';
import { Table } from '@xormon/service/menu/menu/Table';
import { Request } from 'express';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { TS2900DeviceDataLoader } from '../../data-loaders/TS2900DeviceDataLoader';

/**
 * IBM TS2900 Device Configuration Page
 */
export class Ibmts2900DeviceconfigurationPage extends TapeLibraryConfigurationBasePage {
  hwType: string = HwTypeKey.IBMTS2900;
  private dataLoader: TS2900DeviceDataLoader;

  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, TapeLibraryMenuType.CONFIGURATION, group_id);
    this.dataLoader = new TS2900DeviceDataLoader(this.repository);
  }

  protected getSectionTitle(): string {
    return 'Device Configuration';
  }

  protected async loadConfigurationData(): Promise<any> {
    try {
      const result = await this.dataLoader.loadOne(this.itemId);
      return result;
    } catch (error) {
      console.error('[Ibmts2900DeviceconfigurationPage] loadConfigurationData error', error);
      return null;
    }
  }

  protected async createConfigurationTabs(configData: any): Promise<Tab<Box>[]> {
    const tabs: Tab<Box>[] = [];
    if (!configData) return tabs;

    const table = new Table();
    table
      .addHeader({ value: 'Property', property: 'property', trim: true })
      .addHeader({ value: 'Value', property: 'value', trim: true });

    table.addRow([{ order: 0, value: 'Model' }, { order: 1, value: this.getSafeValue(configData.model) }]);
    table.addRow([{ order: 0, value: 'Serial Number' }, { order: 1, value: this.getSafeValue(configData.serialNumber) }]);
    table.addRow([{ order: 0, value: 'Firmware Version' }, { order: 1, value: this.getSafeValue(configData.firmwareVersion) }]);
    table.addRow([{ order: 0, value: 'Total Slots' }, { order: 1, value: this.getSafeValue(configData.totalSlots) }]);
    table.addRow([{ order: 0, value: 'Used Slots' }, { order: 1, value: this.getSafeValue(configData.usedSlots) }]);
    table.addRow([{ order: 0, value: 'Last Update' }, { order: 1, value: this.getSafeValue(configData.lastUpdateTime) }]);

    tabs.push({ title: 'Configuration', content: [table.generateBox()] });
    return tabs;
  }

  protected async createConfigurationTable(): Promise<Table> {
    const configData = await this.loadConfigurationData();
    if (!configData) {
      const table = this.createStandardTable('IBM TS2900 Device Configuration');
      table.addHeader({ value: 'Information', property: 'info', trim: false });
      this.addNoDataRow(table, 1, 'No configuration data available');
      return table;
    }

    const table = this.createStandardTable('IBM TS2900 Device Configuration');
    table.addHeader({ value: 'Property', property: 'property', trim: false });
    table.addHeader({ value: 'Value', property: 'value', trim: false });

    if (configData.serialNumber) {
      table.addRow(this.createTableRowData('Serial Number', this.getSafeValue(configData.serialNumber)));
    }
    if (configData.firmwareVersion) {
      table.addRow(this.createTableRowData('Firmware Version', this.getSafeValue(configData.firmwareVersion)));
    }

    return table;
  }
}
