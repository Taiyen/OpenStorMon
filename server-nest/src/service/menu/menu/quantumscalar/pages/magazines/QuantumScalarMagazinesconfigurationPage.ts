import { TapeLibraryConfigurationBasePage } from '../../../tapelibrary/base/TapeLibraryConfigurationBasePage';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { TapeLibraryMenuType } from '../../../tapelibrary/constants/types';
import { Table } from '../../../Table';
import { Request } from 'express';
import { Tab, Box } from '@xormon/common/pageResponse.dto';
import { TapeSubsystemConfigurationHelper } from '../../../tapelibrary/helpers/TapeSubsystemConfigurationHelper';
import { QuantumScalarMagazineDataLoader } from '../../data-loaders/QuantumScalarMagazineDataLoader';
import { URL } from '../../../URL';

/**
 * Quantum Scalar Magazines Configuration Page
 * Simple configuration page that loads magazines data and creates tables from views defined in Tape.ts
 */
export class QuantumScalarMagazinesconfigurationPage extends TapeLibraryConfigurationBasePage {
  public readonly hwType = HwTypeKey.QUANTUMSCALAR;
  private dataLoader: QuantumScalarMagazineDataLoader;

  constructor(itemId: string, request: Request, groupId?: string) {
    super(itemId, request, TapeLibraryMenuType.CONFIGURATION, groupId);
    this.dataLoader = new QuantumScalarMagazineDataLoader(this.repository);
  }

  protected async loadConfigurationData(): Promise<any> {
    try {
      // Load magazine data using data loader
      const magazineData = await this.dataLoader.loadData(this.itemId);
      return magazineData;
    } catch (error) {
      console.error(`[QuantumScalarMagazinesconfigurationPage] Error loading configuration data:`, error);
      return null;
    }
  }

  protected async createConfigurationTabs(configData: any): Promise<Tab<Box>[]> {
    const tabs: Tab<Box>[] = [];

    try {
      if (!configData || Object.keys(configData).length === 0) {
        // Return single tab with no data message
        const table = new Table();
        table.setLabel('Magazines Configuration');
        table.addHeader({ value: 'Information', property: 'info', trim: false });
        this.addNoDataRow(table, 1, 'No magazines found');
        tabs.push({ title: 'Magazines', content: [table.generateBox()] });
        return tabs;
      }

      // Get available views from Tape.ts configuration
      const availableViews = this.getAvailableViews();

      availableViews.forEach(viewName => {
        const view = TapeSubsystemConfigurationHelper.getView(this.hwType, 'magazine', viewName);
        if (view && view.keys && view.keys.length > 0) {
          const table = new Table();
          table.setLabel(`${view.title}`);

          const columns = TapeSubsystemConfigurationHelper.getColumnsByKeys(this.hwType, 'magazine', view.keys);
          TapeSubsystemConfigurationHelper.addHeaders(table, columns);

          // Add rows for each magazine
          Object.entries(configData).forEach(([magazineKey, magazine]: [string, any]) => {
            const row = TapeSubsystemConfigurationHelper.buildRow(magazine, columns);
            // if (row[0]) {
            //   row[0].url = URL.generate(this.hwType, 'magazine', magazine.item_id);
            // }
            table.addRow(row);
          });

          tabs.push({ title: view.title, content: [table.generateBox()] });
        }
      });

    } catch (error) {
      console.error(`[QuantumScalarMagazinesconfigurationPage] Error creating configuration tabs:`, error);
      // Return error tab
      const table = new Table();
      table.setLabel('Magazines Configuration');
      table.addHeader({ value: 'Error', property: 'error', trim: false });
      this.addErrorRow(table, 1, 'Error loading magazines data');
      tabs.push({ title: 'Error', content: [table.generateBox()] });
    }

    return tabs;
  }

  protected async createConfigurationTable(): Promise<Table> {
    // Fallback method - not used when tabs are available
    const table = new Table();
    table.setLabel('Magazines Configuration');
    table.addHeader({ value: 'Information', property: 'info', trim: false });
    this.addNoDataRow(table, 1, 'Configuration not available');
    return table;
  }

  protected getSectionTitle(): string {
    return 'Quantum Scalar Magazines Configuration';
  }

  protected getTabTitle(): string {
    return 'Magazines Configuration';
  }

  /**
   * Get list of available view names for magazines
   */
  private getAvailableViews(): string[] {
    const commonViewNames = ['basic', 'capacity', 'technical', 'summary'];
    const availableViews: string[] = [];

    commonViewNames.forEach(viewName => {
      const view = TapeSubsystemConfigurationHelper.getView(this.hwType, 'magazine', viewName);
      if (view && view.keys && view.keys.length > 0) {
        availableViews.push(viewName);
      }
    });

    return availableViews;
  }
}
