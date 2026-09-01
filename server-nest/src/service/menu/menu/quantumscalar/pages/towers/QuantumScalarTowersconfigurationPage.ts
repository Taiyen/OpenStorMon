/**
 * QuantumScalar Towers Configuration Page
 * Displays High-Density Expansion Module (HDEM) tower configuration
 * Based on Figure 225/226 Tower documentation and processed Tower data
 * NOTE: Towers are ONLY supported on Scalar i6000 models
 */

import { TapeLibraryConfigurationBasePage } from '../../../tapelibrary/base/TapeLibraryConfigurationBasePage';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { TapeLibraryMenuType } from '../../../tapelibrary/constants/types';
import { Table } from '../../../Table';
import { Request } from 'express';
import { Tab, Box } from '@xormon/common/pageResponse.dto';
import { TapeSubsystemConfigurationHelper } from '../../../tapelibrary/helpers/TapeSubsystemConfigurationHelper';
import { QuantumScalarTowerDataLoader } from '../../data-loaders/QuantumScalarTowerDataLoader';

/**
 * Configuration page for Quantum Scalar Towers (HDEM)
 * Shows tower configuration in dynamic tabs based on Tape.ts views
 */
export class QuantumScalarTowersconfigurationPage extends TapeLibraryConfigurationBasePage {
  public readonly hwType = HwTypeKey.QUANTUMSCALAR;
  private dataLoader: QuantumScalarTowerDataLoader;

  constructor(itemId: string, request: Request, groupId?: string) {
    super(itemId, request, TapeLibraryMenuType.CONFIGURATION, groupId);
    this.dataLoader = new QuantumScalarTowerDataLoader(this.repository);
  }

  protected async loadConfigurationData(): Promise<any> {
    try {
      // Load Tower data using data loader
      const towerData = await this.dataLoader.loadConfigurationData(this.itemId);
      return towerData;
    } catch (error) {
      //console.error('[QuantumScalarTowersconfigurationPage] Error loading Tower data:', error);
      return {
        towers: [],
        summary: { total: 0, operational: 0, online: 0, offline: 0, ready: 0, failed: 0, notReady: 0, initializing: 0, notPresent: 0, withScanner: 0, doorOpened: 0 }
      };
    }
  }

  protected async createConfigurationTabs(configData: any): Promise<Tab[]> {
    const tabs: Tab[] = [];

    try {
      const towers = configData?.towers || [];
      //console.log('[QuantumScalarTowersconfigurationPage] Towers:', JSON.stringify(towers, null, 2));

      if (!configData || towers.length === 0) {
        // Return single tab with no data message
        const table = new Table();
        table.setLabel('Towers Configuration');
        table.addHeader({ value: 'Information', property: 'info', trim: false });
        this.addNoDataRow(table, 1, 'No Towers found (Towers are only available on Scalar i6000 models)');
        tabs.push({ title: 'Towers', content: [table.generateBox()] });
        return tabs;
      }

      // Create overview tab with summary
      tabs.push(this.createOverviewTab(configData));

      // Get available views from Tape.ts configuration
      const availableViews = this.getAvailableViews();

      availableViews.forEach(viewName => {
        const view = TapeSubsystemConfigurationHelper.getView(this.hwType, 'tower', viewName);
        if (view && view.keys && view.keys.length > 0) {
          const table = new Table();
          table.setLabel(`${view.title}`);

          const columns = TapeSubsystemConfigurationHelper.getColumnsByKeys(this.hwType, 'tower', view.keys);
          TapeSubsystemConfigurationHelper.addHeaders(table, columns);

          // Add rows for each Tower
          towers.forEach((tower: any) => {
            const row = TapeSubsystemConfigurationHelper.buildRow(tower, columns);
            table.addRow(row);
          });

          tabs.push({ title: view.title, content: [table.generateBox()] });
        }
      });

    } catch (error) {
      //console.error('[QuantumScalarTowersconfigurationPage] Error creating tabs:', error);
      // Return error tab
      const table = new Table();
      table.setLabel('Towers Configuration');
      table.addHeader({ value: 'Error', property: 'error', trim: false });
      this.addErrorRow(table, 1, 'Error loading Towers data');
      tabs.push({ title: 'Error', content: [table.generateBox()] });
    }

    return tabs;
  }

  protected async createConfigurationTable(): Promise<Table> {
    // Fallback method - not used when tabs are available
    const table = new Table();
    table.setLabel('Towers Configuration');
    table.addHeader({ value: 'Information', property: 'info', trim: false });
    this.addNoDataRow(table, 1, 'Configuration not available');
    return table;
  }

  protected getSectionTitle(): string {
    return 'Quantum Scalar Towers Configuration';
  }

  protected getTabTitle(): string {
    return 'Towers Configuration';
  }

  /**
   * Create overview tab with summary statistics
   */
  private createOverviewTab(configData: any): Tab {
    const table = new Table();
    const summary = configData?.summary || {};

    table.setLabel('Tower Summary');
    table.addHeader({ value: 'Metric', property: 'metric', trim: false });
    table.addHeader({ value: 'Count', property: 'count', trim: false });

    // Add summary rows
    table.addRow([
      { order: 0, value: 'Total Towers' },
      { order: 1, value: summary.total?.toString() || '0' }
    ]);
    table.addRow([
      { order: 0, value: 'Operational Towers' },
      { order: 1, value: summary.operational?.toString() || '0' }
    ]);
    table.addRow([
      { order: 0, value: 'Online Towers' },
      { order: 1, value: summary.online?.toString() || '0' }
    ]);
    table.addRow([
      { order: 0, value: 'Offline Towers' },
      { order: 1, value: summary.offline?.toString() || '0' }
    ]);
    table.addRow([
      { order: 0, value: 'Ready Towers' },
      { order: 1, value: summary.ready?.toString() || '0' }
    ]);
    table.addRow([
      { order: 0, value: 'Failed Towers' },
      { order: 1, value: summary.failed?.toString() || '0' }
    ]);
    table.addRow([
      { order: 0, value: 'Not Ready Towers' },
      { order: 1, value: summary.notReady?.toString() || '0' }
    ]);
    table.addRow([
      { order: 0, value: 'Initializing Towers' },
      { order: 1, value: summary.initializing?.toString() || '0' }
    ]);
    table.addRow([
      { order: 0, value: 'Not Present Towers' },
      { order: 1, value: summary.notPresent?.toString() || '0' }
    ]);
    table.addRow([
      { order: 0, value: 'Towers with Scanner' },
      { order: 1, value: summary.withScanner?.toString() || '0' }
    ]);
    table.addRow([
      { order: 0, value: 'Towers with Door Open' },
      { order: 1, value: summary.doorOpened?.toString() || '0' }
    ]);

    return { title: 'Overview', content: [table.generateBox()] };
  }

  /**
   * Get list of available view names for Towers
   */
  private getAvailableViews(): string[] {
    const commonViewNames = ['overview', 'identification', 'status', 'operational', 'features', 'location', 'summary'];
    const availableViews: string[] = [];

    commonViewNames.forEach(viewName => {
      const view = TapeSubsystemConfigurationHelper.getView(this.hwType, 'tower', viewName);
      if (view && view.keys && view.keys.length > 0) {
        availableViews.push(viewName);
      }
    });

    return availableViews;
  }
}
