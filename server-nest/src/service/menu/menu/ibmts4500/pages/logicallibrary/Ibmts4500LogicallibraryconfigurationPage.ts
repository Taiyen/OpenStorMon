import { TapeLibraryConfigurationBasePage } from '../../../tapelibrary/base/TapeLibraryConfigurationBasePage';
import { TapeLibraryMenuType } from '../../../tapelibrary/constants/types';
import { Tab, Box, TextBox } from '@xormon/common/pageResponse.dto';
import { Table } from '@xormon/service/menu/menu/Table';
import { Request } from 'express';
import { BOX_TYPE, TEXT_STYLE_CLASS } from '@xormon/common/constants/pageResponse.constants';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { TS4500LogicalLibraryDataLoader } from '../../data-loaders/TS4500LogicalLibraryDataLoader';
import { TapeSubsystemConfigurationHelper } from '../../../tapelibrary/helpers/TapeSubsystemConfigurationHelper';

/**
 * IBM TS4500 Logical Library Configuration Page
 * Displays detailed configuration information for TS4500 logical library
 */
export class Ibmts4500LogicallibraryconfigurationPage extends TapeLibraryConfigurationBasePage {
  public readonly hwType = HwTypeKey.IBMTS4500;

  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, TapeLibraryMenuType.CONFIGURATION, group_id);
    // console.log('[Ibmts4500LogicallibraryconfigurationPage] Library name:', this.libraryName);
  }

  /**
 * Get the hardware type for TS4500
 * @returns HwTypeKey.IBMTS4500
 */
  protected getHwType(): HwTypeKey {
    return HwTypeKey.IBMTS4500;
  }

  /**
   * Get the section title for TS4500 logical library configuration
   * @returns 'Logical Library Configuration'
   */
  protected getSectionTitle(): string {
    return 'Logical Library Configuration';
  }

  /**
   * Load configuration data for TS4500 logical library
   */
  protected async loadConfigurationData(): Promise<any> {
    try {
      // console.log('[Ibmts4500LogicallibraryconfigurationPage] itemId', this.itemId);
      const deviceInfo = await this.repository.getDeviceInfo(this.itemId);
      // console.log('[Ibmts4500LogicallibraryconfigurationPage] deviceInfo', deviceInfo);

      const deviceId = deviceInfo?.device_id || this.itemId;
      // console.log('[Ibmts4500LogicallibraryconfigurationPage] deviceId', deviceId);

      const loader = new TS4500LogicalLibraryDataLoader(this.repository);
      return await loader.loadOne(deviceId, this.itemId);

    } catch (error) {
      return null;
    }
  }

  /**
   * Create configuration tabs for TS4500 logical library detail view
   */
  protected async createConfigurationTabs(configData: any): Promise<Tab<Box>[]> {
    const tabs: Tab<Box>[] = [];
    if (!configData) return tabs;

    const view = TapeSubsystemConfigurationHelper.getView(this.hwType, 'logicallibrary', 'overview');
    const keys = view ? (view.keys.includes('name') ? view.keys : ['name', ...view.keys]) : [];
    const columns = TapeSubsystemConfigurationHelper.getColumnsByKeys(this.hwType, 'logicallibrary', keys);
    if (!columns.length) return tabs;

    const table = new Table();
    TapeSubsystemConfigurationHelper.addHeaders(table, columns);
    table.addRow(TapeSubsystemConfigurationHelper.buildRow(configData, columns));

    tabs.push({ title: 'Overview', content: [table.generateBox()] });
    return tabs;
  }

  // Implementation of createConfigurationTable for fallback single-tab mode
  protected async createConfigurationTable(): Promise<Table> {
    const table = this.createStandardTable('TS4500 Logical Library Configuration');
    table.addHeader({ value: 'Information', property: 'info', trim: false });
    this.addNoDataRow(table, 1, 'This page uses tabbed layout. Please use the tabs above.');
    return table;
  }

  protected async findParentDeviceId(): Promise<string | null> {
    try {
      const parents = await this.repository.getParents(this.itemId);
      // console.log('[Ibmts4500LogicallibraryconfigurationPage] parents', parents);
      const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

      for (let parent of parents) {
        let clean = parent.replace(/^(logicallibraries_|library_)/, '').replace(/_id$/, '');
        if (uuidRegex.test(clean)) {
          return clean;
        }
      }
      return null;
    } catch (error) {
      // console.error(`[Ibmts4500LogicallibraryconfigurationPage] Error finding parent device ID:`, error);
      return null;
    }
  }
}