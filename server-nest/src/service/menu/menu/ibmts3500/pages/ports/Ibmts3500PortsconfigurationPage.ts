import { TapeLibraryConfigurationBasePage } from '../../../tapelibrary/base/TapeLibraryConfigurationBasePage';
import { TapeLibraryMenuType } from '../../../tapelibrary/constants/types';
import { Tab, Box } from '@xormon/common/pageResponse.dto';
import { Table } from '@xormon/service/menu/menu/Table';
import { Request } from 'express';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { TapeSubsystemConfigurationHelper } from '../../../tapelibrary/helpers/TapeSubsystemConfigurationHelper';

/**
 * IBM TS3500 Ports Configuration Page
 * Displays FC ports configuration using automatic view detection from Tape.ts
 */
export class Ibmts3500PortsconfigurationPage extends TapeLibraryConfigurationBasePage {
  hwType: string = HwTypeKey.IBMTS3500;

  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, TapeLibraryMenuType.CONFIGURATION, group_id);
  }

  protected getSectionTitle(): string {
    return 'FC Ports Configuration';
  }

  protected async loadConfigurationData(): Promise<any> {
    try {
      // Load all FC ports for this device
      const portIds = await this.repository.getItemIdsBySubsystem(this.itemId, 'fcport');
      if (!portIds || portIds.length === 0) return null;

      const propsByItem = await this.repository.getPropertiesForItems(portIds);

      // Convert to array of port objects
      const ports: any[] = [];
      Object.entries(propsByItem).forEach(([id, props]) => {
        ports.push({
          item_id: id,
          ...props
        });
      });

      return { ports };
    } catch (error) {
      console.error('[Ibmts3500PortsconfigurationPage] loadConfigurationData error', error);
      return null;
    }
  }

  protected async createConfigurationTabs(configData: any): Promise<Tab<Box>[]> {
    const tabs: Tab<Box>[] = [];
    if (!configData || !configData.ports || configData.ports.length === 0) {
      return tabs;
    }

    // Get available views from Tape.ts configuration
    const availableViews = this.getAvailableViews();

    availableViews.forEach(viewName => {
      const view = TapeSubsystemConfigurationHelper.getView(this.hwType, 'fcport', viewName);
      if (view && view.keys && view.keys.length > 0) {
        const table = new Table();
        table.setLabel(`${view.title}`);

        const columns = TapeSubsystemConfigurationHelper.getColumnsByKeys(this.hwType, 'fcport', view.keys);
        TapeSubsystemConfigurationHelper.addHeaders(table, columns);

        // Add rows for each port
        configData.ports.forEach((port: any) => {
          const row = TapeSubsystemConfigurationHelper.buildRow(port, columns);
          table.addRow(row);
        });

        tabs.push({ title: view.title, content: [table.generateBox()] });
      }
    });

    return tabs;
  }

  protected async createConfigurationTable(): Promise<Table> {
    const table = this.createStandardTable('IBM TS3500 Ports Configuration');
    table.addHeader({ value: 'Information', property: 'info', trim: false });
    this.addNoDataRow(table, 1, 'Ports configuration');
    return table;
  }

  /**
   * Get list of available view names for fcport from Tape.ts configuration
   */
  private getAvailableViews(): string[] {
    const availableViews: string[] = [];

    try {
      // Try to get all view names dynamically from Tape.ts configuration
      const possibleViewNames = ['overview', 'library', 'drive', 'identification', 'status'];

      possibleViewNames.forEach(viewName => {
        const view = TapeSubsystemConfigurationHelper.getView(this.hwType, 'fcport', viewName);
        if (view && view.keys && view.keys.length > 0) {
          availableViews.push(viewName);
        }
      });

    } catch (error) {
      console.error('[Ibmts3500PortsconfigurationPage] Error getting available views:', error);
      return ['overview'];
    }

    return availableViews.length > 0 ? availableViews : ['overview'];
  }
}
