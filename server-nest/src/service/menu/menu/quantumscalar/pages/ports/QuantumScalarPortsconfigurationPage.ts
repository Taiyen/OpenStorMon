/**
 * QuantumScalar Ports Configuration Page
 * Displays SCSI, Fibre Channel, and SAS port configuration
 * Based on Figure 176 port documentation and processed port data
 */

import { TapeLibraryConfigurationBasePage } from '../../../tapelibrary/base/TapeLibraryConfigurationBasePage';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { TapeLibraryMenuType } from '../../../tapelibrary/constants/types';
import { Table } from '../../../Table';
import { Request } from 'express';
import { Tab, Box } from '@xormon/common/pageResponse.dto';
import { TapeSubsystemConfigurationHelper } from '../../../tapelibrary/helpers/TapeSubsystemConfigurationHelper';
import { QuantumScalarPortDataLoader } from '../../data-loaders/QuantumScalarPortDataLoader';

/**
 * Configuration page for Quantum Scalar ports
 * Shows all port types in dynamic tabs based on Tape.ts views
 */
export class QuantumScalarPortsconfigurationPage extends TapeLibraryConfigurationBasePage {
  public readonly hwType = HwTypeKey.QUANTUMSCALAR;
  private dataLoader: QuantumScalarPortDataLoader;

  constructor(itemId: string, request: Request, groupId?: string) {
    super(itemId, request, TapeLibraryMenuType.CONFIGURATION, groupId);
    this.dataLoader = new QuantumScalarPortDataLoader(this.repository);
  }

  protected async loadConfigurationData(): Promise<any> {
    try {
      console.log(`[QuantumScalarPortsconfigurationPage] Loading configuration data for itemId: ${this.itemId}`);
      // Load port data using data loader
      const portData = await this.dataLoader.loadConfigurationData(this.itemId);
      return portData;
    } catch (error) {
      console.error('[QuantumScalarPortsconfigurationPage] Error loading port data:', error);
      return {
        ports: [],
        summary: { total: 0, active: 0, down: 0, passive: 0, fibreChannel: 0, sas: 0, scsi: 0 }
      };
    }
  }

  protected async createConfigurationTabs(configData: any): Promise<Tab[]> {
    const tabs: Tab[] = [];

    try {
      const ports = configData?.ports || [];

      if (!configData || ports.length === 0) {
        // Return single tab with no data message
        const table = new Table();
        table.setLabel('Ports Configuration');
        table.addHeader({ value: 'Information', property: 'info', trim: false });
        this.addNoDataRow(table, 1, 'No ports found');
        tabs.push({ title: 'Ports', content: [table.generateBox()] });
        return tabs;
      }

      // Create overview tab with summary
      tabs.push(this.createOverviewTab(configData));

      // Get available views from Tape.ts configuration
      const availableViews = this.getAvailableViews();

      availableViews.forEach(viewName => {
        const view = TapeSubsystemConfigurationHelper.getView(this.hwType, 'port', viewName);
        if (view && view.keys && view.keys.length > 0) {
          const table = new Table();
          table.setLabel(`${view.title}`);

          const columns = TapeSubsystemConfigurationHelper.getColumnsByKeys(this.hwType, 'port', view.keys);
          TapeSubsystemConfigurationHelper.addHeaders(table, columns);

          // Add rows for each port
          ports.forEach((port: any) => {
            const row = TapeSubsystemConfigurationHelper.buildRow(port, columns);
            table.addRow(row);
          });

          tabs.push({ title: view.title, content: [table.generateBox()] });
        }
      });

    } catch (error) {
      console.error('[QuantumScalarPortsconfigurationPage] Error creating tabs:', error);
      // Return error tab
      const table = new Table();
      table.setLabel('Ports Configuration');
      table.addHeader({ value: 'Error', property: 'error', trim: false });
      this.addErrorRow(table, 1, 'Error loading ports data');
      tabs.push({ title: 'Error', content: [table.generateBox()] });
    }

    return tabs;
  }

  protected async createConfigurationTable(): Promise<Table> {
    // Fallback method - not used when tabs are available
    const table = new Table();
    table.setLabel('Ports Configuration');
    table.addHeader({ value: 'Information', property: 'info', trim: false });
    this.addNoDataRow(table, 1, 'Configuration not available');
    return table;
  }

  protected getSectionTitle(): string {
    return 'Quantum Scalar Ports Configuration';
  }

  protected getTabTitle(): string {
    return 'Ports Configuration';
  }

  /**
   * Create overview tab with summary statistics
   */
  private createOverviewTab(configData: any): Tab {
    const table = new Table();
    const summary = configData?.summary || {};

    table.setLabel('Port Summary');
    table.addHeader({ value: 'Metric', property: 'metric', trim: false });
    table.addHeader({ value: 'Count', property: 'count', trim: false });

    // Add summary rows
    table.addRow([
      { order: 0, value: 'Total Ports' },
      { order: 1, value: summary.total?.toString() || '0' }
    ]);
    table.addRow([
      { order: 0, value: 'Operational Ports' },
      { order: 1, value: summary.operational?.toString() || '0' }
    ]);
    table.addRow([
      { order: 0, value: 'Active Ports' },
      { order: 1, value: summary.active?.toString() || '0' }
    ]);
    table.addRow([
      { order: 0, value: 'Down Ports' },
      { order: 1, value: summary.down?.toString() || '0' }
    ]);
    table.addRow([
      { order: 0, value: 'Passive Ports' },
      { order: 1, value: summary.passive?.toString() || '0' }
    ]);
    table.addRow([
      { order: 0, value: 'Fibre Channel Ports' },
      { order: 1, value: summary.fibreChannel?.toString() || '0' }
    ]);
    table.addRow([
      { order: 0, value: 'SAS Ports' },
      { order: 1, value: summary.sas?.toString() || '0' }
    ]);
    table.addRow([
      { order: 0, value: 'SCSI Ports' },
      { order: 1, value: summary.scsi?.toString() || '0' }
    ]);
    table.addRow([
      { order: 0, value: 'Configuration Mismatches' },
      { order: 1, value: summary.configurationMismatches?.toString() || '0' }
    ]);

    return { title: 'Overview', content: [table.generateBox()] };
  }

  /**
   * Get list of available view names for ports from Tape.ts configuration
   * Uses dynamic discovery instead of hardcoded list
   */
  private getAvailableViews(): string[] {
    const availableViews: string[] = [];

    try {
      // Try to get all view names dynamically from Tape.ts configuration
      // Based on the views defined in quantumscalar.port.views
      const possibleViewNames = [
        'overview', 'identification', 'status', 'topology', 'speed', 'loop', 'parent'
      ];

      possibleViewNames.forEach(viewName => {
        const view = TapeSubsystemConfigurationHelper.getView(this.hwType, 'port', viewName);
        if (view && view.keys && view.keys.length > 0) {
          availableViews.push(viewName);
        }
      });

    } catch (error) {
      console.error('Error getting available views for ports:', error);
      // Fallback to basic overview if configuration fails
      return ['overview'];
    }

    return availableViews.length > 0 ? availableViews : ['overview'];
  }
}
