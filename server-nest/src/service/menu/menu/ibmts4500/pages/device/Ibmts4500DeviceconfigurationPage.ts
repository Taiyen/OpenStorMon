import { TapeLibraryConfigurationBasePage } from '../../../tapelibrary/base/TapeLibraryConfigurationBasePage';
import { TapeLibraryMenuType } from '../../../tapelibrary/constants/types';
import { Tab, Box, TextBox } from '@xormon/common/pageResponse.dto';
import { Table } from '@xormon/service/menu/menu/Table';
import { Request } from 'express';
import { UNIT } from '@xormon/common/constants/subsystemMetricsResponse.constants';
import { BOX_TYPE, TEXT_STYLE_CLASS, TABLE_STYLE_CLASS } from '@xormon/common/constants/pageResponse.constants';
import { STATUS } from '@xormon/common/constants/healthStatus.constants';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { TS4500DeviceDataLoader } from '../../data-loaders/TS4500DeviceDataLoader';
import { TapeSubsystemConfigurationHelper } from '../../../tapelibrary/helpers/TapeSubsystemConfigurationHelper';

/**
 * IBM TS4500 Device Configuration Page
 */
export class Ibmts4500DeviceconfigurationPage extends TapeLibraryConfigurationBasePage {
  public readonly hwType = HwTypeKey.IBMTS4500;
  private dataLoader: TS4500DeviceDataLoader;

  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, TapeLibraryMenuType.CONFIGURATION, group_id);
    this.dataLoader = new TS4500DeviceDataLoader(this.repository);
  }

  protected getSectionTitle(): string {
    return 'Device Configuration';
  }

  /**
   * Load configuration data specific to IBM TS4500 from item properties
   */
  protected async loadConfigurationData(): Promise<any> {
    try {
      return await this.dataLoader.loadOne(this.itemId);
    } catch (error) {
      //console.error('Error loading IBM TS4500 configuration data:', error);
      return null;
    }
  }

  /**
   * Create configuration table for fallback single-tab mode
   */
  protected async createConfigurationTable(): Promise<Table> {
    const configData = await this.loadConfigurationData();

    if (!configData) {
      const table = this.createStandardTable('IBM TS4500 Device Configuration');
      table.addHeader({ value: 'Information', property: 'info', trim: false });
      this.addNoDataRow(table, 1, 'No configuration data available');
      return table;
    }

    // Use TapeSubsystemConfigurationHelper for generic rendering
    const view = TapeSubsystemConfigurationHelper.getView(this.hwType, 'library', 'overview');
    const columns = TapeSubsystemConfigurationHelper.getColumnsByKeys(this.hwType, 'library', view.keys);

    const table = this.createStandardTable('IBM TS4500 Device Configuration');
    TapeSubsystemConfigurationHelper.addHeaders(table, columns);

    // Add single row with device data
    const row = TapeSubsystemConfigurationHelper.buildRow(configData, columns);
    table.addRow(row);

    return table;
  }

  /**
   * Create configuration tabs based on actual JSON data structure
   */
  protected async createConfigurationTabs(configData: any): Promise<Tab<Box>[]> {
    const tabs: Tab<Box>[] = [];

    try {
      if (!configData) {
        tabs.push(this.createNoDataTab('No configuration data available'));
        return tabs;
      }

      // Use TapeSubsystemConfigurationHelper for generic rendering. TODO get from view keys (Tape.technology.views)
      const views = ['overview', 'settings', 'location', 'performance', 'environment'];

      for (const viewName of views) {
        try {
          const view = TapeSubsystemConfigurationHelper.getView(this.hwType, 'library', viewName);
          const columns = TapeSubsystemConfigurationHelper.getColumnsByKeys(this.hwType, 'library', view.keys);

          const table = new Table();
          TapeSubsystemConfigurationHelper.addHeaders(table, columns);

          // Add single row with device data
          const row = TapeSubsystemConfigurationHelper.buildRow(configData, columns);
          table.addRow(row);

          tabs.push({ title: view.title, content: [table.generateBox()] });
        } catch (error) {
          // Skip views that don't exist or have errors
          //console.warn(`[Ibmts4500DeviceconfigurationPage] Error creating ${viewName} tab:`, error);
        }
      }

      return tabs;
    } catch (error) {
      //console.error('Error creating TS4500 device configuration tabs:', error);
      return [this.createErrorTab(error)];
    }
  }




}