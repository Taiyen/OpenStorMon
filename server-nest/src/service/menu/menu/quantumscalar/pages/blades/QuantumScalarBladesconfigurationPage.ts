import { TapeLibraryConfigurationBasePage } from '../../../tapelibrary/base/TapeLibraryConfigurationBasePage';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { TapeLibraryMenuType } from '../../../tapelibrary/constants/types';
import { Table } from '../../../Table';
import { Request } from 'express';
import { Tab, Box } from '@xormon/common/pageResponse.dto';
import { TapeSubsystemConfigurationHelper } from '../../../tapelibrary/helpers/TapeSubsystemConfigurationHelper';
import { QuantumScalarBladeDataLoader } from '../../data-loaders/QuantumScalarBladeDataLoader';
import { URL } from '../../../URL';

/**
 * Quantum Scalar Blades Configuration Page
 * Simple configuration page that loads blades data and creates tables from views defined in Tape.ts
 */
export class QuantumScalarBladesconfigurationPage extends TapeLibraryConfigurationBasePage {
  public readonly hwType = HwTypeKey.QUANTUMSCALAR;
  private dataLoader: QuantumScalarBladeDataLoader;

  constructor(itemId: string, request: Request, groupId?: string) {
    super(itemId, request, TapeLibraryMenuType.CONFIGURATION, groupId);
    this.dataLoader = new QuantumScalarBladeDataLoader(this.repository);
  }

  protected async loadConfigurationData(): Promise<any> {
    try {
      // Load blade data using data loader
      const bladeData = await this.dataLoader.loadData(this.itemId);
      return bladeData;
    } catch (error) {
      console.error(`[QuantumScalarBladesconfigurationPage] Error loading configuration data:`, error);
      return null;
    }
  }

  protected async createConfigurationTabs(configData: any): Promise<Tab<Box>[]> {
    const tabs: Tab<Box>[] = [];

    try {
      if (!configData || Object.keys(configData).length === 0) {
        // Return single tab with no data message
        const table = new Table();
        table.setLabel('Blades Configuration');
        table.addHeader({ value: 'Information', property: 'info', trim: false });
        this.addNoDataRow(table, 1, 'No blades found');
        tabs.push({ title: 'Blades', content: [table.generateBox()] });
        return tabs;
      }

      // Get available views from Tape.ts configuration
      const availableViews = this.getAvailableViews();

      availableViews.forEach(viewName => {
        const view = TapeSubsystemConfigurationHelper.getView(this.hwType, 'blade', viewName);
        if (view && view.keys && view.keys.length > 0) {
          const table = new Table();
          table.setLabel(`${view.title}`);

          const columns = TapeSubsystemConfigurationHelper.getColumnsByKeys(this.hwType, 'blade', view.keys);
          TapeSubsystemConfigurationHelper.addHeaders(table, columns);

          // Add rows for each blade
          Object.entries(configData).forEach(([bladeKey, blade]: [string, any]) => {
            const row = TapeSubsystemConfigurationHelper.buildRow(blade, columns);
            // if (row[0]) {
            //   row[0].url = URL.generate(this.hwType, 'blade', blade.item_id);
            // }
            table.addRow(row);
          });

          tabs.push({ title: view.title, content: [table.generateBox()] });
        }
      });

    } catch (error) {
      console.error(`[QuantumScalarBladesconfigurationPage] Error creating configuration tabs:`, error);
      // Return error tab
      const table = new Table();
      table.setLabel('Blades Configuration');
      table.addHeader({ value: 'Error', property: 'error', trim: false });
      this.addErrorRow(table, 1, 'Error loading blades data');
      tabs.push({ title: 'Error', content: [table.generateBox()] });
    }

    return tabs;
  }

  protected async createConfigurationTable(): Promise<Table> {
    // Fallback method - not used when tabs are available
    const table = new Table();
    table.setLabel('Blades Configuration');
    table.addHeader({ value: 'Information', property: 'info', trim: false });
    this.addNoDataRow(table, 1, 'Configuration not available');
    return table;
  }

  protected getSectionTitle(): string {
    return 'Quantum Scalar Blades Configuration';
  }

  protected getTabTitle(): string {
    return 'Blades Configuration';
  }

  /**
   * Get list of available view names for blades
   */
  private getAvailableViews(): string[] {
    const commonViewNames = ['basic', 'technical', 'status', 'summary'];
    const availableViews: string[] = [];

    commonViewNames.forEach(viewName => {
      const view = TapeSubsystemConfigurationHelper.getView(this.hwType, 'blade', viewName);
      if (view && view.keys && view.keys.length > 0) {
        availableViews.push(viewName);
      }
    });

    return availableViews;
  }
}
