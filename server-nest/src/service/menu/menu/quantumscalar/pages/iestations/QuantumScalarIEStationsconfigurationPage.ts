/**
 * QuantumScalar IE Stations Configuration Page
 * Displays Import/Export station configuration
 * Based on Figure 110/111 IE Station documentation and processed IE Station data
 */

import { TapeLibraryConfigurationBasePage } from '../../../tapelibrary/base/TapeLibraryConfigurationBasePage';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { TapeLibraryMenuType } from '../../../tapelibrary/constants/types';
import { Table } from '../../../Table';
import { Request } from 'express';
import { Tab, Box } from '@xormon/common/pageResponse.dto';
import { TapeSubsystemConfigurationHelper } from '../../../tapelibrary/helpers/TapeSubsystemConfigurationHelper';
import { QuantumScalarIEStationDataLoader } from '../../data-loaders/QuantumScalarIEStationDataLoader';

/**
 * Configuration page for Quantum Scalar IE Stations
 * Shows Import/Export station configuration in dynamic tabs based on Tape.ts views
 */
export class QuantumScalarIEStationsconfigurationPage extends TapeLibraryConfigurationBasePage {
  public readonly hwType = HwTypeKey.QUANTUMSCALAR;
  private dataLoader: QuantumScalarIEStationDataLoader;

  constructor(itemId: string, request: Request, groupId?: string) {
    super(itemId, request, TapeLibraryMenuType.CONFIGURATION, groupId);
    this.dataLoader = new QuantumScalarIEStationDataLoader(this.repository);
  }

  protected async loadConfigurationData(): Promise<any> {
    try {

      // Load IE Station data using data loader
      const ieStationData = await this.dataLoader.loadConfigurationData(this.itemId);
      return ieStationData;
    } catch (error) {
      console.error('[QuantumScalarIEStationsconfigurationPage] Error loading IE Station data:', error);
      return {
        ieStations: [],
        summary: { total: 0, operational: 0, online: 0, offline: 0, locked: 0, unlocked: 0, opened: 0, totalSlots: 0 }
      };
    }
  }

  protected async createConfigurationTabs(configData: any): Promise<Tab[]> {
    const tabs: Tab[] = [];

    try {
      const ieStations = configData?.ieStations || [];

      if (!configData || ieStations.length === 0) {
        // Return single tab with no data message
        const table = new Table();
        table.setLabel('IE Stations Configuration');
        table.addHeader({ value: 'Information', property: 'info', trim: false });
        this.addNoDataRow(table, 1, 'No IE Stations found');
        tabs.push({ title: 'IE Stations', content: [table.generateBox()] });
        return tabs;
      }

      // Create overview tab with summary
      tabs.push(this.createOverviewTab(configData));

      // Get available views from Tape.ts configuration
      const availableViews = this.getAvailableViews();

      availableViews.forEach(viewName => {
        const view = TapeSubsystemConfigurationHelper.getView(this.hwType, 'iestation', viewName);
        if (view && view.keys && view.keys.length > 0) {
          const table = new Table();
          table.setLabel(`${view.title}`);

          const columns = TapeSubsystemConfigurationHelper.getColumnsByKeys(this.hwType, 'iestation', view.keys);
          TapeSubsystemConfigurationHelper.addHeaders(table, columns);

          // Add rows for each IE Station
          ieStations.forEach((ieStation: any) => {
            const row = TapeSubsystemConfigurationHelper.buildRow(ieStation, columns);
            table.addRow(row);
          });

          tabs.push({ title: view.title, content: [table.generateBox()] });
        }
      });

    } catch (error) {
      console.error('[QuantumScalarIEStationsconfigurationPage] Error creating tabs:', error);
      // Return error tab
      const table = new Table();
      table.setLabel('IE Stations Configuration');
      table.addHeader({ value: 'Error', property: 'error', trim: false });
      this.addErrorRow(table, 1, 'Error loading IE Stations data');
      tabs.push({ title: 'Error', content: [table.generateBox()] });
    }

    return tabs;
  }

  protected async createConfigurationTable(): Promise<Table> {
    // Fallback method - not used when tabs are available
    const table = new Table();
    table.setLabel('IE Stations Configuration');
    table.addHeader({ value: 'Information', property: 'info', trim: false });
    this.addNoDataRow(table, 1, 'Configuration not available');
    return table;
  }

  protected getSectionTitle(): string {
    return 'Quantum Scalar IE Stations Configuration';
  }

  protected getTabTitle(): string {
    return 'IE Stations Configuration';
  }

  /**
   * Create overview tab with summary statistics
   */
  private createOverviewTab(configData: any): Tab {
    const table = new Table();
    const summary = configData?.summary || {};

    table.setLabel('IE Station Summary');
    table.addHeader({ value: 'Metric', property: 'metric', trim: false });
    table.addHeader({ value: 'Count', property: 'count', trim: false });

    // Add summary rows
    table.addRow([
      { order: 0, value: 'Total IE Stations' },
      { order: 1, value: summary.total?.toString() || '0' }
    ]);
    table.addRow([
      { order: 0, value: 'Online Stations' },
      { order: 1, value: summary.online?.toString() || '0' }
    ]);
    table.addRow([
      { order: 0, value: 'Offline Stations' },
      { order: 1, value: summary.offline?.toString() || '0' }
    ]);
    table.addRow([
      { order: 0, value: 'Locked Stations' },
      { order: 1, value: summary.locked?.toString() || '0' }
    ]);
    table.addRow([
      { order: 0, value: 'Unlocked Stations' },
      { order: 1, value: summary.unlocked?.toString() || '0' }
    ]);
    table.addRow([
      { order: 0, value: 'Opened Stations' },
      { order: 1, value: summary.opened?.toString() || '0' }
    ]);
    table.addRow([
      { order: 0, value: 'Total Slots' },
      { order: 1, value: summary.totalSlots?.toString() || '0' }
    ]);

    return { title: 'Overview', content: [table.generateBox()] };
  }

  /**
   * Get list of available view names for IE Stations from Tape.ts configuration
   * Uses dynamic discovery instead of hardcoded list
   */
  private getAvailableViews(): string[] {
    const availableViews: string[] = [];

    try {
      // Try to get all view names dynamically from Tape.ts configuration
      // Based on the views defined in quantumscalar.iestation.views
      const possibleViewNames = [
        'overview', 'identification', 'status', 'configuration', 'location', 'operational'
      ];

      possibleViewNames.forEach(viewName => {
        const view = TapeSubsystemConfigurationHelper.getView(this.hwType, 'iestation', viewName);
        if (view && view.keys && view.keys.length > 0) {
          availableViews.push(viewName);
        }
      });

    } catch (error) {
      console.error('Error getting available views for IE stations:', error);
      // Fallback to basic overview if configuration fails
      return ['overview'];
    }

    return availableViews.length > 0 ? availableViews : ['overview'];
  }
}
