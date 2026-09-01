import { TapeLibraryConfigurationBasePage } from '../../../tapelibrary/base/TapeLibraryConfigurationBasePage';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { TapeLibraryMenuType } from '../../../tapelibrary/constants/types';
import { Table } from '../../../Table';
import { Request } from 'express';
import { Tab, Box } from '@xormon/common/pageResponse.dto';
import { TapeSubsystemConfigurationHelper } from '../../../tapelibrary/helpers/TapeSubsystemConfigurationHelper';
import { QuantumScalarPartitionDataLoader } from '../../data-loaders/QuantumScalarPartitionDataLoader';

/**
 * Quantum Scalar Partitions Configuration Page
 * Configuration page that loads partition data and creates tables from views defined in Tape.ts
 * Includes assigned elements and segments for each partition
 */
export class QuantumScalarPartitionsconfigurationPage extends TapeLibraryConfigurationBasePage {
  public readonly hwType = HwTypeKey.QUANTUMSCALAR;
  private dataLoader: QuantumScalarPartitionDataLoader;

  constructor(itemId: string, request: Request, groupId?: string) {
    super(itemId, request, TapeLibraryMenuType.CONFIGURATION, groupId);
    this.dataLoader = new QuantumScalarPartitionDataLoader(this.repository);
  }

  protected async loadConfigurationData(): Promise<any> {
    try {
      //console.log(`[QuantumScalarPartitionsconfigurationPage] Loading configuration data for itemId: ${this.itemId}`);
      // Load partition data using data loader
      const partitionData = await this.dataLoader.loadData(this.itemId);
      return partitionData;
    } catch (error) {
      console.error(`[QuantumScalarPartitionsconfigurationPage] Error loading configuration data:`, error);
      return null;
    }
  }

  protected async createConfigurationTabs(configData: any): Promise<Tab<Box>[]> {
    const tabs: Tab<Box>[] = [];

    try {
      if (!configData || Object.keys(configData).length === 0) {
        // Return single tab with no data message
        const table = new Table();
        table.setLabel('Partitions Configuration');
        table.addHeader({ value: 'Information', property: 'info', trim: false });
        this.addNoDataRow(table, 1, 'No partitions found');
        tabs.push({ title: 'Partitions', content: [table.generateBox()] });
        return tabs;
      }

      // Get available views from Tape.ts configuration
      const availableViews = this.getAvailableViews();

      availableViews.forEach(viewName => {
        const view = TapeSubsystemConfigurationHelper.getView(this.hwType, 'partition', viewName);
        if (view && view.keys && view.keys.length > 0) {
          const table = new Table();
          table.setLabel(`${view.title}`);

          const columns = TapeSubsystemConfigurationHelper.getColumnsByKeys(this.hwType, 'partition', view.keys);
          TapeSubsystemConfigurationHelper.addHeaders(table, columns);

          // Add rows for each partition
          Object.entries(configData).forEach(([partitionKey, partition]: [string, any]) => {
            const row = TapeSubsystemConfigurationHelper.buildRow(partition, columns);
            table.addRow(row);
          });

          tabs.push({ title: view.title, content: [table.generateBox()] });
        }
      });

    } catch (error) {
      console.error(`[QuantumScalarPartitionsconfigurationPage] Error creating configuration tabs:`, error);
      // Return error tab
      const table = new Table();
      table.setLabel('Partitions Configuration');
      table.addHeader({ value: 'Error', property: 'error', trim: false });
      this.addErrorRow(table, 1, 'Error loading partitions data');
      tabs.push({ title: 'Error', content: [table.generateBox()] });
    }

    return tabs;
  }

  protected async createConfigurationTable(): Promise<Table> {
    // Fallback method - not used when tabs are available
    const table = new Table();
    table.setLabel('Partitions Configuration');
    table.addHeader({ value: 'Information', property: 'info', trim: false });
    this.addNoDataRow(table, 1, 'Configuration not available');
    return table;
  }

  protected getSectionTitle(): string {
    return 'Quantum Scalar Partitions Configuration';
  }

  protected getTabTitle(): string {
    return 'Partitions Configuration';
  }

  /**
   * Get list of available view names for partitions
   */
  private getAvailableViews(): string[] {
    const commonViewNames = ['overview', 'capacity', 'policies', 'technical', 'elements'];
    const availableViews: string[] = [];

    commonViewNames.forEach(viewName => {
      const view = TapeSubsystemConfigurationHelper.getView(this.hwType, 'partition', viewName);
      if (view && view.keys && view.keys.length > 0) {
        availableViews.push(viewName);
      }
    });

    return availableViews;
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

  /**
   * Add an error row to table
   */
  protected addErrorRow(table: Table, columnCount: number, message: string): void {
    const row: any[] = [];
    for (let i = 0; i < columnCount; i++) {
      if (i === 0) {
        row.push({ order: i, value: message });
      } else {
        row.push({ order: i, value: 'N/A' });
      }
    }
    table.addRow(row);
  }
}
