import { TapeLibraryConfigurationBasePage } from '../../../tapelibrary/base/TapeLibraryConfigurationBasePage';
import { Tab, Box, TextBox } from '@xormon/common/pageResponse.dto';
import { Table } from '../../../Table';
import { Request } from 'express';
import { UNIT } from '@xormon/common/constants/subsystemMetricsResponse.constants';
import { BOX_TYPE, TEXT_STYLE_CLASS, TABLE_STYLE_CLASS } from '@xormon/common/constants/pageResponse.constants';
import { TapeLibraryConfigurationHelper } from '../../../tapelibrary/helpers/TapeLibraryConfigurationHelper';
import { TapeLibraryMenuType } from '../../../tapelibrary/constants/types';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { URL } from '../../../URL';
import { QuantumScalarPartitionDataLoader } from '../../data-loaders/QuantumScalarPartitionDataLoader';
import { TapeSubsystemConfigurationHelper } from '../../../tapelibrary/helpers/TapeSubsystemConfigurationHelper';

/**
 * Quantum Scalar Logical Libraries Configuration Page
 * Displays configuration information for all logical libraries (partitions) in the system
 */
export class QuantumScalarLogicallibrariesconfigurationPage extends TapeLibraryConfigurationBasePage {
  public readonly hwType = HwTypeKey.QUANTUMSCALAR;

  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, TapeLibraryMenuType.CONFIGURATION, group_id);
  }

  /**
   * Load configuration data for all logical libraries (partitions)
   */
  protected async loadConfigurationData(): Promise<any> {
    try {
      const loader = new QuantumScalarPartitionDataLoader(this.repository);
      return await loader.loadData(this.itemId);

    } catch (error) {
      console.error('[QuantumScalarLogicallibrariesconfigurationPage] Error loading logical libraries configuration:', error);
      return null;
    }
  }

  /**
   * Create fallback configuration table (not used - this page uses tabs)
   */
  protected async createConfigurationTable(): Promise<Table> {
    const table = this.createStandardTable('Quantum Scalar Logical Libraries Configuration');
    table.addHeader({ value: 'Information', property: 'info', trim: false });
    this.addNoDataRow(table, 1, 'This page uses tabbed layout. Please use the tabs above.');
    return table;
  }

  /**
   * Create configuration tabs for all logical libraries overview
   */
  protected async createConfigurationTabs(configData: any): Promise<Tab<Box>[]> {
    const tabs: Tab<Box>[] = [];

    try {
      // Overview Tab - List of all logical libraries (from views)
      const overviewTab = this.createOverviewTab(configData);
      if (overviewTab) tabs.push(overviewTab);

      return tabs;
    } catch (error) {
      console.error('Error creating logical libraries configuration tabs:', error);
      return [];
    }
  }

  /**
   * Create Overview Tab with summary table of all logical libraries
   */
  protected createOverviewTab(configData: any): Tab<Box> | null {
    try {
      const content: Box[] = [];

      // Logical Libraries Overview Table
      const overviewTable = this.createLogicalLibrariesOverviewTable(configData);
      if (overviewTable) {
        content.push(
          {
            type: BOX_TYPE.TextBox,
            text: 'Logical Libraries Overview',
            styleClass: TEXT_STYLE_CLASS.h3
          } as TextBox,
          overviewTable
        );
      }

      return {
        title: 'Summary',
        content: content
      };
    } catch (error) {
      console.error('Error creating overview tab:', error);
      return null;
    }
  }

  /**
   * Create Logical Libraries Overview table
   */
  protected createLogicalLibrariesOverviewTable(configData: any): Box | null {
    try {
      if (!configData) return null;

      const view = TapeSubsystemConfigurationHelper.getView(this.hwType, 'logicallibrary', 'overview');
      const keys = view ? (view.keys.includes('name') ? view.keys : ['name', ...view.keys]) : [];
      const columns = TapeSubsystemConfigurationHelper.getColumnsByKeys(this.hwType, 'logicallibrary', keys);
      const table = new Table();
      TapeSubsystemConfigurationHelper.addHeaders(table, columns);

      Object.entries(configData).forEach(([key, partition]: [string, any]) => {
        if (!partition?.name) return;
        const row = TapeSubsystemConfigurationHelper.buildRow(partition, columns);
        if (row[0]) row[0].url = URL.generate(this.hwType, 'logical-library-configuration', partition.item_id, undefined, undefined, this.group_id);
        table.addRow(row);
      });

      return table.generateBox();
    } catch (error) {
      console.error('Error creating logical libraries overview table:', error);
      return null;
    }
  }
}