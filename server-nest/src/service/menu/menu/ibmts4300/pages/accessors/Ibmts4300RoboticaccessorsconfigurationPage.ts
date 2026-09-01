import { TapeLibraryConfigurationBasePage } from '../../../tapelibrary/base/TapeLibraryConfigurationBasePage';
import { TapeLibraryMenuType } from '../../../tapelibrary/constants/types';
import { Tab, Box } from '@xormon/common/pageResponse.dto';
import { Table } from '@xormon/service/menu/menu/Table';
import { Request } from 'express';
import { UNIT } from '@xormon/common/constants/subsystemMetricsResponse.constants';
import { TapeLibraryConfigurationHelper } from "../../../tapelibrary/helpers/TapeLibraryConfigurationHelper";
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { TapeLibraryRepository } from '../../../tapelibrary/repositories/TapeLibraryRepository';
import { TS4300AccessorDataLoader } from '../../../ibmts4300/data-loaders/TS4300AccessorDataLoader';

/**
 * IBM TS4300 Robotic Accessors Configuration Page
 * Displays detailed configuration information for TS4300 robotic accessors
 */
export class Ibmts4300RoboticaccessorsconfigurationPage extends TapeLibraryConfigurationBasePage {
  hwType: string = HwTypeKey.IBMTS4300;
  protected repository: TapeLibraryRepository;
  private loader: TS4300AccessorDataLoader;

  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, TapeLibraryMenuType.CONFIGURATION, group_id);
    this.repository = new TapeLibraryRepository();
    this.loader = new TS4300AccessorDataLoader(this.repository);
  }

  protected getSectionTitle(): string {
    return 'Robotic Accessor Configuration';
  }

  /**
   * Load configuration data for robotic accessors
   */
  protected async loadConfigurationData(): Promise<any[]> {
    try {
      if (this.itemId) {
        const all = await this.loader.loadAllByParentDevice(this.itemId);
        return Object.values(all);
      }
      return [];
    } catch (error) {
      return [];
    }
  }

  // Implementation of createConfigurationTable for single-tab mode
  protected async createConfigurationTable(): Promise<Table> {
    const configData = await this.loadConfigurationData();

    if (!configData || configData.length === 0) {
      const table = this.createStandardTable('TS4300 Robotic Accessor Configuration');
      table.addHeader({ value: 'Information', property: 'info', trim: false });
      this.addNoDataRow(table, 1, 'No configuration data available');
      return table;
    }

    // Create a combined table with accessor information
    const table = this.createStandardTable('TS4300 Robotic Accessors Configuration');
    table.addHeader({ value: 'Name', property: 'location', trim: false });
    table.addHeader({ value: 'Total Moves', property: 'moves', number: true, trim: false });
    table.addHeader({ value: 'Last Update', property: 'timestamp', number: true, unit: UNIT.timestamp, trim: true });

    // Add data for each accessor
    configData.forEach((accessor, index) => {
      if (accessor.location) {
        table.addRow([
          { order: 0, value: accessor.location },
          { order: 1, value: accessor.moves || 0 },
          { order: 2, value: this.dateToTimestamp(accessor.timestamp) }
        ]);
      }
    });
    return table;
  }

  /**
   * Override to disable ethernet ports tab for robotic accessors
   * Ethernet ports are not relevant for accessor configuration
   */
  protected async createEthernetPortsTab(): Promise<Tab<Box> | null> {
    // Ethernet ports are not relevant for robotic accessors
    return null;
  }

  /**
   * Create error tab
   */
  protected createErrorTab(error: any): Tab<Box> {
    return TapeLibraryConfigurationHelper.createErrorTab(error);
  }
}