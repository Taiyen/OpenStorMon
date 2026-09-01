/**
 * QuantumScalar Cartridges Configuration Page
 * Unified page for all cartridge types with tabs: Data, Cleaning, FUP, Diagnostic, Unassigned
 * Based on processed Media from QuantumScalarCollector.processMedia()
 * Uses QuantumScalarMediaDataLoader for data loading and Tape.ts for UI configuration
 */

import { TapeLibraryConfigurationBasePage } from '../../../tapelibrary/base/TapeLibraryConfigurationBasePage';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { TapeLibraryMenuType } from '../../../tapelibrary/constants/types';
import { Table } from '../../../Table';
import { Request } from 'express';
import { Tab, Box } from '@xormon/common/pageResponse.dto';
import { TapeSubsystemConfigurationHelper } from '../../../tapelibrary/helpers/TapeSubsystemConfigurationHelper';
import { QuantumScalarMediaDataLoader } from '../../data-loaders/QuantumScalarMediaDataLoader';

/**
 * Unified Cartridges Configuration Page with tabs for different cartridge types
 * Displays Data, Cleaning, FUP, Diagnostic, and Unassigned cartridges in separate tabs
 */
export class QuantumScalarCartridgesconfigurationPage extends TapeLibraryConfigurationBasePage {
  public readonly hwType = HwTypeKey.QUANTUMSCALAR;
  private dataLoader: QuantumScalarMediaDataLoader;

  constructor(itemId: string, request: Request, groupId?: string) {
    super(itemId, request, TapeLibraryMenuType.CONFIGURATION, groupId);
    this.dataLoader = new QuantumScalarMediaDataLoader(this.repository);
  }

  protected async loadConfigurationData(): Promise<any> {
    try {
      // Load all media data
      const allMediaData = await this.dataLoader.loadConfigurationData(this.itemId);

      // Load data for each cartridge type separately for tab-specific summaries
      const dataCartridges = await this.dataLoader.loadConfigurationData(this.itemId, 'data');
      const cleaningCartridges = await this.dataLoader.loadConfigurationData(this.itemId, 'cleaning');
      const fupCartridges = await this.dataLoader.loadConfigurationData(this.itemId, 'fup');
      const diagnosticCartridges = await this.dataLoader.loadConfigurationData(this.itemId, 'diagnostic');
      const unassignedCartridges = await this.dataLoader.loadConfigurationData(this.itemId, 'unassigned');

      return {
        allMedia: allMediaData,
        dataCartridges,
        cleaningCartridges,
        fupCartridges,
        diagnosticCartridges,
        unassignedCartridges
      };
    } catch (error) {
      console.error(`[QuantumScalarCartridgesconfigurationPage] Error loading configuration data:`, error);
      return {};
    }
  }

  protected async createConfigurationTabs(configData: any): Promise<Tab<Box>[]> {
    const tabs: Tab<Box>[] = [];

    try {
      if (!configData || Object.keys(configData).length === 0) {
        // Return single tab with no data message
        const table = new Table();
        table.setLabel('Cartridges Configuration');
        table.addHeader({ value: 'Information', property: 'info', trim: false });
        this.addNoDataRow(table, 1, 'No cartridges found');
        tabs.push({ title: 'Cartridges', content: [table.generateBox()] });
        return tabs;
      }

      // Overview Tab - Summary of all cartridges
      if (configData.allMedia && configData.allMedia.summary) {
        tabs.push(this.createOverviewTab(configData.allMedia.summary));
      }

      // Data Cartridges Tab
      if (configData.dataCartridges && configData.dataCartridges.media.length > 0) {
        tabs.push(this.createCartridgeTypeTab('Data Cartridges', configData.dataCartridges, 'data'));
      }

      // Cleaning Cartridges Tab
      if (configData.cleaningCartridges && configData.cleaningCartridges.media.length > 0) {
        tabs.push(this.createCartridgeTypeTab('Cleaning Cartridges', configData.cleaningCartridges, 'cleaning'));
      }

      // FUP Cartridges Tab
      if (configData.fupCartridges && configData.fupCartridges.media.length > 0) {
        tabs.push(this.createCartridgeTypeTab('FUP Cartridges', configData.fupCartridges, 'fup'));
      }

      // Diagnostic Cartridges Tab
      if (configData.diagnosticCartridges && configData.diagnosticCartridges.media.length > 0) {
        tabs.push(this.createCartridgeTypeTab('Diagnostic Cartridges', configData.diagnosticCartridges, 'diagnostic'));
      }

      // Unassigned Cartridges Tab
      if (configData.unassignedCartridges && configData.unassignedCartridges.media.length > 0) {
        tabs.push(this.createCartridgeTypeTab('Unassigned Cartridges', configData.unassignedCartridges, 'unassigned'));
      }

      // Additional detailed views as tabs using available views from Tape.ts
      const availableViews = this.getAvailableViews();
      availableViews.forEach(viewName => {
        if (configData.allMedia && configData.allMedia.media && configData.allMedia.media.length > 0) {
          tabs.push(this.createDetailedViewTab(viewName, configData.allMedia.media));
        }
      });

    } catch (error) {
      console.error('[QuantumScalarCartridgesconfigurationPage] Error creating tabs:', error);
      const table = new Table();
      table.setLabel('Cartridges Configuration');
      table.addHeader({ value: 'Information', property: 'info', trim: false });
      this.addNoDataRow(table, 1, 'Configuration not available');
      tabs.push({ title: 'Cartridges', content: [table.generateBox()] });
    }

    return tabs;
  }

  /**
   * Create overview tab with summary statistics
   */
  private createOverviewTab(summary: any): Tab<Box> {
    const table = new Table();
    table.setLabel('Cartridges Overview');

    // Add summary information
    table.addHeader({ value: 'Category', property: 'category', trim: false });
    table.addHeader({ value: 'Count', property: 'count', trim: false });

    const summaryRows = [
      { category: 'Total Cartridges', count: summary.total },
      { category: 'Data Cartridges', count: summary.dataCartridges },
      { category: 'Cleaning Cartridges', count: summary.cleaningCartridges },
      { category: 'FUP Cartridges', count: summary.fupCartridges },
      { category: 'Diagnostic Cartridges', count: summary.diagnosticCartridges },
      { category: 'Unassigned Cartridges', count: summary.unassignedCartridges },
      { category: 'Operational', count: summary.operational },
      { category: 'Accessible', count: summary.accessible },
      { category: 'Encrypted', count: summary.encrypted },
      { category: 'Not Encrypted', count: summary.notEncrypted },
      { category: 'Assigned', count: summary.assigned },
      { category: 'Unassigned', count: summary.unassigned },
      { category: 'WORM Media', count: summary.wormMedia }
    ];

    summaryRows.forEach(row => {
      table.addRow([
        { value: row.category, order: 0 },
        { value: row.count, order: 1 }
      ]);
    });

    return { title: 'Overview', content: [table.generateBox()] };
  }

  /**
   * Create tab for specific cartridge type
   */
  private createCartridgeTypeTab(title: string, cartridgeData: any, viewName: string): Tab<Box> {
    const view = TapeSubsystemConfigurationHelper.getView(this.hwType, 'media', viewName);

    if (!view || !view.keys || view.keys.length === 0) {
      // Fallback to basic view
      const table = new Table();
      table.setLabel(title);
      table.addHeader({ value: 'Barcode', property: 'barcode', trim: false });
      table.addHeader({ value: 'Type', property: 'cartridgeTypeText', trim: false });
      table.addHeader({ value: 'Owner', property: 'currentOwner', trim: false });

      cartridgeData.media.forEach((cartridge: any) => {
        table.addRow([
          { value: cartridge.barcode || 'N/A', order: 0 },
          { value: cartridge.cartridgeTypeText || 'N/A', order: 1 },
          { value: cartridge.currentOwner || 'N/A', order: 2 }
        ]);
      });

      return { title, content: [table.generateBox()] };
    }

    const table = new Table();
    table.setLabel(title);

    const columns = TapeSubsystemConfigurationHelper.getColumnsByKeys(this.hwType, 'media', view.keys);
    TapeSubsystemConfigurationHelper.addHeaders(table, columns);

    // Add rows for each cartridge
    cartridgeData.media.forEach((cartridge: any) => {
      const row = TapeSubsystemConfigurationHelper.buildRow(cartridge, columns);
      table.addRow(row);
    });

    return { title, content: [table.generateBox()] };
  }

  /**
   * Create detailed view tab
   */
  private createDetailedViewTab(viewName: string, mediaData: any[]): Tab<Box> {
    const view = TapeSubsystemConfigurationHelper.getView(this.hwType, 'media', viewName);

    if (!view || !view.keys || view.keys.length === 0) {
      // Skip this view if not available
      return null as any;
    }

    const table = new Table();
    table.setLabel(`${view.title || viewName}`);

    const columns = TapeSubsystemConfigurationHelper.getColumnsByKeys(this.hwType, 'media', view.keys);
    TapeSubsystemConfigurationHelper.addHeaders(table, columns);

    // Add rows for each cartridge
    mediaData.forEach((cartridge: any) => {
      const row = TapeSubsystemConfigurationHelper.buildRow(cartridge, columns);
      table.addRow(row);
    });

    return { title: view.title || viewName, content: [table.generateBox()] };
  }

  /**
   * Get list of available view names for media
   */
  private getAvailableViews(): string[] {
    const commonViewNames = ['identification', 'location', 'security', 'access', 'ownership'];
    const availableViews: string[] = [];

    commonViewNames.forEach(viewName => {
      const view = TapeSubsystemConfigurationHelper.getView(this.hwType, 'media', viewName);
      if (view && view.keys && view.keys.length > 0) {
        availableViews.push(viewName);
      }
    });

    return availableViews;
  }

  protected getSectionTitle(): string {
    return 'Quantum Scalar Cartridges Configuration';
  }

  protected getTabTitle(): string {
    return 'Cartridges Configuration';
  }

  protected async createConfigurationTable(): Promise<Table> {
    const table = new Table();
    table.setLabel('Cartridges Configuration');
    table.addHeader({ value: 'Information', property: 'info', trim: false });
    this.addNoDataRow(table, 1, 'Configuration not available');
    return table;
  }
}
