import { TapeLibraryConfigurationBasePage } from '../../../tapelibrary/base/TapeLibraryConfigurationBasePage';
import { TapeLibraryMenuType } from '../../../tapelibrary/constants/types';
import { Tab, Box, TextBox } from '@xormon/common/pageResponse.dto';
import { Table } from '../../../Table';
import { Request } from 'express';
import { BOX_TYPE, TEXT_STYLE_CLASS } from '@xormon/common/constants/pageResponse.constants';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { QuantumScalarPartitionDataLoader } from '../../data-loaders/QuantumScalarPartitionDataLoader';
import { TapeSubsystemConfigurationHelper } from '../../../tapelibrary/helpers/TapeSubsystemConfigurationHelper';

/**
 * Quantum Scalar Logical Library Configuration Page
 * Displays detailed configuration information for Quantum Scalar logical library (partition)
 */
export class QuantumScalarLogicallibraryconfigurationPage extends TapeLibraryConfigurationBasePage {
  public readonly hwType = HwTypeKey.QUANTUMSCALAR;

  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, TapeLibraryMenuType.CONFIGURATION, group_id);
  }

  /**
   * Get the hardware type for Quantum Scalar
   * @returns HwTypeKey.QUANTUMSCALAR
   */
  protected getHwType(): HwTypeKey {
    return HwTypeKey.QUANTUMSCALAR;
  }

  /**
   * Get the section title for Quantum Scalar logical library configuration
   * @returns 'Logical Library Configuration'
   */
  protected getSectionTitle(): string {
    return 'Logical Library Configuration';
  }

  /**
   * Load configuration data for Quantum Scalar logical library (partition)
   */
  protected async loadConfigurationData(): Promise<any> {
    try {
      // Find parent device ID first
      const parentDeviceId = await this.findParentDeviceId();
      if (!parentDeviceId) {
        return null;
      }

      const loader = new QuantumScalarPartitionDataLoader(this.repository);
      const partitionData = await loader.loadData(parentDeviceId);

      // Find the specific partition by itemId
      const partition = Object.values(partitionData).find((p: any) =>
        p.item_id === this.itemId || p.name === this.itemId
      );

      return partition || null;

    } catch (error) {
      console.error('[QuantumScalarLogicallibraryconfigurationPage] Error loading configuration data:', error);
      return null;
    }
  }

  /**
   * Create configuration tabs for Quantum Scalar logical library detail view
   */
  protected async createConfigurationTabs(configData: any): Promise<Tab<Box>[]> {
    const tabs: Tab<Box>[] = [];
    if (!configData) return tabs;

    // Get available views from Tape.ts configuration
    const availableViews = this.getAvailableViews();

    availableViews.forEach(viewName => {
      const view = TapeSubsystemConfigurationHelper.getView(this.hwType, 'logicallibrary', viewName);
      if (view && view.keys && view.keys.length > 0) {
        const table = new Table();
        table.setLabel(`${view.title}`);

        const columns = TapeSubsystemConfigurationHelper.getColumnsByKeys(this.hwType, 'logicallibrary', view.keys);
        TapeSubsystemConfigurationHelper.addHeaders(table, columns);

        // Add single row with partition data
        const row = TapeSubsystemConfigurationHelper.buildRow(configData, columns);
        table.addRow(row);

        tabs.push({ title: view.title, content: [table.generateBox()] });
      }
    });

    return tabs;
  }

  // Implementation of createConfigurationTable for fallback single-tab mode
  protected async createConfigurationTable(): Promise<Table> {
    const table = this.createStandardTable('Quantum Scalar Logical Library Configuration');
    table.addHeader({ value: 'Information', property: 'info', trim: false });
    this.addNoDataRow(table, 1, 'This page uses tabbed layout. Please use the tabs above.');
    return table;
  }

  /**
   * Find parent device ID for this logical library
   */
  protected async findParentDeviceId(): Promise<string | null> {
    try {
      const parents = await this.repository.getParents(this.itemId);
      const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

      for (let parent of parents) {
        let clean = parent.replace(/^(logicallibraries_|library_|partition_)/, '').replace(/_id$/, '');
        if (uuidRegex.test(clean)) {
          return clean;
        }
      }
      return null;
    } catch (error) {
      console.error(`[QuantumScalarLogicallibraryconfigurationPage] Error finding parent device ID:`, error);
      return null;
    }
  }

  /**
   * Get list of available view names for logical library
   */
  private getAvailableViews(): string[] {
    const commonViewNames = ['overview', 'capacity', 'policies', 'technical', 'elements'];
    const availableViews: string[] = [];

    commonViewNames.forEach(viewName => {
      const view = TapeSubsystemConfigurationHelper.getView(this.hwType, 'logicallibrary', viewName);
      if (view && view.keys && view.keys.length > 0) {
        availableViews.push(viewName);
      }
    });

    return availableViews;
  }
}