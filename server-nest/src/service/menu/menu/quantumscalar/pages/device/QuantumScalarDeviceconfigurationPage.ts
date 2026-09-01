import { TapeLibraryConfigurationBasePage } from '../../../tapelibrary/base/TapeLibraryConfigurationBasePage';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { TapeLibraryMenuType } from '../../../tapelibrary/constants/types';
import { Table } from '../../../Table';
import { Request } from 'express';
import { Tab, Box } from '@xormon/common/pageResponse.dto';
import { TapeSubsystemConfigurationHelper } from '../../../tapelibrary/helpers/TapeSubsystemConfigurationHelper';
import { QuantumScalarDeviceDataLoader } from '../../data-loaders/QuantumScalarDeviceDataLoader';

/**
 * Quantum Scalar Device Configuration Page
 * Configuration page that loads device data and creates tables from views defined in Tape.ts
 */
export class QuantumScalarDeviceconfigurationPage extends TapeLibraryConfigurationBasePage {
  public readonly hwType = HwTypeKey.QUANTUMSCALAR;
  private dataLoader: QuantumScalarDeviceDataLoader;

  constructor(itemId: string, request: Request, groupId?: string) {
    super(itemId, request, TapeLibraryMenuType.CONFIGURATION, groupId);
    this.dataLoader = new QuantumScalarDeviceDataLoader(this.repository);
  }

  protected async loadConfigurationData(): Promise<any> {
    try {
      //console.log(`[QuantumScalarDeviceconfigurationPage] Loading configuration data for itemId: ${this.itemId}`);
      // Load device data using data loader
      const deviceData = await this.dataLoader.loadData(this.itemId);
      return deviceData;
    } catch (error) {
      //console.error(`[QuantumScalarDeviceconfigurationPage] Error loading configuration data:`, error);
      return null;
    }
  }

  protected async createConfigurationTabs(configData: any): Promise<Tab<Box>[]> {
    const tabs: Tab<Box>[] = [];

    try {
      if (!configData || Object.keys(configData).length === 0) {
        // Return single tab with no data message
        const table = new Table();
        table.setLabel('Device Configuration');
        table.addHeader({ value: 'Information', property: 'info', trim: false });
        this.addNoDataRow(table, 1, 'No device configuration found');
        tabs.push({ title: 'Device', content: [table.generateBox()] });
        return tabs;
      }

      // Get available views from Tape.ts configuration
      const availableViews = this.getAvailableViews();

      availableViews.forEach(viewName => {
        const view = TapeSubsystemConfigurationHelper.getView(this.hwType, 'device', viewName);
        if (view && view.keys && view.keys.length > 0) {
          const table = new Table();
          table.setLabel(`${view.title}`);

          const columns = TapeSubsystemConfigurationHelper.getColumnsByKeys(this.hwType, 'device', view.keys);
          TapeSubsystemConfigurationHelper.addHeaders(table, columns);

          // Add rows for each device
          Object.entries(configData).forEach(([deviceKey, device]: [string, any]) => {
            const row = TapeSubsystemConfigurationHelper.buildRow(device, columns);
            table.addRow(row);
          });

          tabs.push({ title: view.title, content: [table.generateBox()] });
        }
      });

    } catch (error) {
      console.error(`[QuantumScalarDeviceconfigurationPage] Error creating configuration tabs:`, error);
      // Return error tab
      const table = new Table();
      table.setLabel('Device Configuration');
      table.addHeader({ value: 'Error', property: 'error', trim: false });
      this.addErrorRow(table, 1, 'Error loading device data');
      tabs.push({ title: 'Error', content: [table.generateBox()] });
    }

    return tabs;
  }

  /**
   * Get list of available view names for device
   */
  private getAvailableViews(): string[] {
    const commonViewNames = ['overview', 'identification', 'capacity', 'drives', 'media', 'structure', 'system', 'ras', 'licenses', 'components'];
    const availableViews: string[] = [];

    commonViewNames.forEach(viewName => {
      const view = TapeSubsystemConfigurationHelper.getView(this.hwType, 'device', viewName);
      if (view && view.keys && view.keys.length > 0) {
        availableViews.push(viewName);
      }
    });

    return availableViews;
  }

  protected async createConfigurationTable(): Promise<Table> {
    // Fallback method - not used when tabs are available
    const table = new Table();
    table.setLabel('Device Configuration');
    table.addHeader({ value: 'Information', property: 'info', trim: false });
    this.addNoDataRow(table, 1, 'Configuration not available');
    return table;
  }

  protected getSectionTitle(): string {
    return 'Quantum Scalar Device Configuration';
  }

  protected getTabTitle(): string {
    return 'Device Configuration';
  }

  /**
   * Add a "no data" row to table
   */
  protected addNoDataRow(table: Table, columnCount: number, message: string): void {
    const row: any[] = [];
    for (let i = 0; i < columnCount; i++) {
      if (i === 0) {
        row.push({ order: i, value: message });
      } else {
        row.push({ order: i, value: '-' });
      }
    }
    table.addRow(row);
  }
}