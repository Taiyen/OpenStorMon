import { TapeLibraryConfigurationBasePage } from '../../../tapelibrary/base/TapeLibraryConfigurationBasePage';
import { TapeLibraryMenuType } from '../../../tapelibrary/constants/types';
import { Tab, Box } from '@xormon/common/pageResponse.dto';
import { Table } from '@xormon/service/menu/menu/Table';
import { Request } from 'express';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { TapeSubsystemConfigurationHelper } from '../../../tapelibrary/helpers/TapeSubsystemConfigurationHelper';
import { TS3500DeviceDataLoader } from '../../data-loaders/TS3500DeviceDataLoader';

/**
 * IBM TS3500 Device Configuration Page
 * Displays library configuration using automatic view detection from Tape.ts
 */
export class Ibmts3500DeviceconfigurationPage extends TapeLibraryConfigurationBasePage {
  hwType: string = HwTypeKey.IBMTS3500;
  private dataLoader: TS3500DeviceDataLoader;

  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, TapeLibraryMenuType.CONFIGURATION, group_id);
    this.dataLoader = new TS3500DeviceDataLoader(this.repository);
  }

  protected getSectionTitle(): string {
    return 'Device Configuration';
  }

  protected async loadConfigurationData(): Promise<any> {
    try {
      const result = await this.dataLoader.loadOne(this.itemId);
      return result;
    } catch (error) {
      console.error('[Ibmts3500DeviceconfigurationPage] loadConfigurationData error', error);
      return null;
    }
  }

  protected async createConfigurationTabs(configData: any): Promise<Tab<Box>[]> {
    const tabs: Tab<Box>[] = [];

    try {
      if (!configData) {
        tabs.push(this.createNoDataTab('No configuration data available'));
        return tabs;
      }

      // Tab 1: Library Information
      const view = TapeSubsystemConfigurationHelper.getView(this.hwType, 'device', 'overview');
      if (view && view.keys) {
        const columns = TapeSubsystemConfigurationHelper.getColumnsByKeys(this.hwType, 'device', view.keys);

        const table = new Table();
        table.setLabel(view.title);
        TapeSubsystemConfigurationHelper.addHeaders(table, columns);

        // Add single row with device data (horizontal layout)
        const row = TapeSubsystemConfigurationHelper.buildRow(configData, columns);
        table.addRow(row);

        tabs.push({ title: view.title, content: [table.generateBox()] });
      }

    } catch (error) {
      console.error('[Ibmts3500DeviceconfigurationPage] Error creating tabs:', error);
      return [this.createErrorTab(error)];
    }

    return tabs;
  }

  protected async createConfigurationTable(): Promise<Table> {
    const table = this.createStandardTable('IBM TS3500 Device Configuration');
    table.addHeader({ value: 'Information', property: 'info', trim: false });
    this.addNoDataRow(table, 1, 'No configuration data available');
    return table;
  }
}
