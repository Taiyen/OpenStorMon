import { TapeLibraryConfigurationBasePage } from '../../../tapelibrary/base/TapeLibraryConfigurationBasePage';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { TapeLibraryMenuType } from '../../../tapelibrary/constants/types';
import { Table } from '../../../Table';
import { Request } from 'express';
import { Tab, Box } from '@xormon/common/pageResponse.dto';
import { TapeSubsystemConfigurationHelper } from '../../../tapelibrary/helpers/TapeSubsystemConfigurationHelper';
import { QuantumScalarRobotDataLoader } from '../../data-loaders/QuantumScalarRobotDataLoader';
import { URL } from '../../../URL';

/**
 * Quantum Scalar Robots Configuration Page
 * Simple configuration page that loads robots data and creates tables from views defined in Tape.ts
 */
export class QuantumScalarRobotsconfigurationPage extends TapeLibraryConfigurationBasePage {
  public readonly hwType = HwTypeKey.QUANTUMSCALAR;
  private dataLoader: QuantumScalarRobotDataLoader;

  constructor(itemId: string, request: Request, groupId?: string) {
    super(itemId, request, TapeLibraryMenuType.CONFIGURATION, groupId);
    this.dataLoader = new QuantumScalarRobotDataLoader(this.repository);
  }

  protected async loadConfigurationData(): Promise<any> {
    try {
      // Load robot data using data loader
      const robotData = await this.dataLoader.loadData(this.itemId);
      return robotData;
    } catch (error) {
      console.error(`[QuantumScalarRobotsconfigurationPage] Error loading configuration data:`, error);
      return null;
    }
  }

  protected async createConfigurationTabs(configData: any): Promise<Tab<Box>[]> {
    const tabs: Tab<Box>[] = [];

    try {
      if (!configData || Object.keys(configData).length === 0) {
        // Return single tab with no data message
        const table = new Table();
        table.setLabel('Robots Configuration');
        table.addHeader({ value: 'Information', property: 'info', trim: false });
        this.addNoDataRow(table, 1, 'No robots found');
        tabs.push({ title: 'Robots', content: [table.generateBox()] });
        return tabs;
      }

      // Get available views from Tape.ts configuration
      const availableViews = this.getAvailableViews();

      availableViews.forEach(viewName => {
        const view = TapeSubsystemConfigurationHelper.getView(this.hwType, 'robot', viewName);
        if (view && view.keys && view.keys.length > 0) {
          const table = new Table();
          table.setLabel(`${view.title}`);

          const columns = TapeSubsystemConfigurationHelper.getColumnsByKeys(this.hwType, 'robot', view.keys);
          TapeSubsystemConfigurationHelper.addHeaders(table, columns);

          // Add rows for each robot
          Object.entries(configData).forEach(([robotKey, robot]: [string, any]) => {
            const row = TapeSubsystemConfigurationHelper.buildRow(robot, columns);
            // if (row[0]) {
            //   row[0].url = URL.generate(this.hwType, 'robot', robot.item_id);
            // }
            table.addRow(row);
          });

          tabs.push({ title: view.title, content: [table.generateBox()] });
        }
      });

    } catch (error) {
      console.error(`[QuantumScalarRobotsconfigurationPage] Error creating configuration tabs:`, error);
      // Return error tab
      const table = new Table();
      table.setLabel('Robots Configuration');
      table.addHeader({ value: 'Error', property: 'error', trim: false });
      this.addErrorRow(table, 1, 'Error loading robots data');
      tabs.push({ title: 'Error', content: [table.generateBox()] });
    }

    return tabs;
  }

  protected async createConfigurationTable(): Promise<Table> {
    // Fallback method - not used when tabs are available
    const table = new Table();
    table.setLabel('Robots Configuration');
    table.addHeader({ value: 'Information', property: 'info', trim: false });
    this.addNoDataRow(table, 1, 'Configuration not available');
    return table;
  }

  protected getSectionTitle(): string {
    return 'Quantum Scalar Robots Configuration';
  }

  protected getTabTitle(): string {
    return 'Robots Configuration';
  }

  /**
   * Get list of available view names for robots
   */
  private getAvailableViews(): string[] {
    const commonViewNames = ['basic', 'status', 'technical', 'summary'];
    const availableViews: string[] = [];

    commonViewNames.forEach(viewName => {
      const view = TapeSubsystemConfigurationHelper.getView(this.hwType, 'robot', viewName);
      if (view && view.keys && view.keys.length > 0) {
        availableViews.push(viewName);
      }
    });

    return availableViews;
  }
}
