import { UNIT } from '@xormon/common/constants/subsystemMetricsResponse.constants';
import { TapeLibraryConfigurationBasePage } from '../../../tapelibrary/base/TapeLibraryConfigurationBasePage';
import { TapeLibraryMenuType } from '../../../tapelibrary/constants/types';
import { Tab, Box } from '@xormon/common/pageResponse.dto';
import { Table } from '@xormon/service/menu/menu/Table';
import { Request } from 'express';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { TS4500PortDataLoader } from '../../data-loaders/TS4500PortDataLoader';
import { TapeSubsystemConfigurationHelper } from '../../../tapelibrary/helpers/TapeSubsystemConfigurationHelper';

/**
 * IBM TS4500 SAS Ports Configuration Page
 * Displays detailed configuration information for TS4500 SAS ports
 */
export class Ibmts4500SasportsconfigurationPage extends TapeLibraryConfigurationBasePage {
  public readonly hwType = HwTypeKey.IBMTS4500;
  private dataLoader: TS4500PortDataLoader;

  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, TapeLibraryMenuType.CONFIGURATION, group_id);
    this.dataLoader = new TS4500PortDataLoader(this.repository);
  }

  protected getSectionTitle(): string {
    return 'SAS Ports Configuration';
  }

  /**
   * Load configuration data for TS4500 SAS ports
   */
  protected async loadConfigurationData(): Promise<any> {
    const parentId = await this.findParentDeviceId();
    if (!parentId) return null;
    return this.dataLoader.loadAllByParentDevice(parentId, 'sasport');
  }

  /**
   * Create configuration tabs for TS4500 SAS ports detail view
   */
  protected async createConfigurationTabs(configData: any[]): Promise<Tab<Box>[]> {
    const tabs: Tab<Box>[] = [];
    if (!configData || !Array.isArray(configData)) return tabs;

    // Get logical library name for filtering
    const logicalLibraryName = await this.repository.getLogicalLibraryName(this.itemId);

    // Filter SAS ports for this specific logical library
    const filteredPorts = configData.filter(port => {
      const portLogicalLibrary = port.logicalLibrary || port.logicalLibraryId;
      return portLogicalLibrary === logicalLibraryName;
    });

    // Sort ports by frame and location
    filteredPorts.sort((portA, portB) => {
      const frameA = portA.frameId || '';
      const frameB = portB.frameId || '';
      const locationA = portA.location || '';
      const locationB = portB.location || '';

      if (frameA !== frameB) {
        return frameA.localeCompare(frameB);
      }
      return locationA.localeCompare(locationB);
    });

    // Use TapeSubsystemConfigurationHelper for generic rendering
    const view = TapeSubsystemConfigurationHelper.getView(this.hwType, 'sasport', 'overview');
    const columns = TapeSubsystemConfigurationHelper.getColumnsByKeys(this.hwType, 'sasport', view.keys);

    const table = new Table();
    TapeSubsystemConfigurationHelper.addHeaders(table, columns);

    filteredPorts.forEach(port => {
      const row = TapeSubsystemConfigurationHelper.buildRow(port, columns);
      table.addRow(row);
    });

    tabs.push({ title: view.title, content: [table.generateBox()] });
    return tabs;
  }

  // Implementation of createConfigurationTable for fallback single-tab mode
  protected async createConfigurationTable(): Promise<Table> {
    const configData = await this.loadConfigurationData();

    if (!configData || !Array.isArray(configData)) {
      const table = this.createStandardTable('TS4500 SAS Ports Configuration');
      table.addHeader({ value: 'Information', property: 'info', trim: false });
      this.addNoDataRow(table, 1, 'No SAS ports configuration data available');
      return table;
    }

    // Create a combined table with basic information
    const table = this.createStandardTable('TS4500 SAS Ports Configuration');
    table.addHeader({ value: 'Property', property: 'property', trim: false });
    table.addHeader({ value: 'Value', property: 'value', trim: false });

    // Get logical library name from repository first
    const logicalLibraryName = await this.repository.getLogicalLibraryName(this.itemId);

    // Count SAS ports for this logical library
    const filteredPorts = configData.filter(port => {
      const portLogicalLibrary = port.logicalLibrary || port.logicalLibraryId;
      return portLogicalLibrary === logicalLibraryName;
    });

    const portCount = filteredPorts.length;

    // Count ports by frame
    const frameCounts: { [key: string]: number } = {};
    filteredPorts.forEach(port => {
      const frameId = port.frameId || 'Unknown';
      frameCounts[frameId] = (frameCounts[frameId] || 0) + 1;
    });

    table.addRow(this.createTableRowData('Total SAS Ports', portCount.toString()));

    // Add frame breakdown
    Object.entries(frameCounts).forEach(([frameId, count]) => {
      table.addRow(this.createTableRowData(`SAS Ports in ${frameId}`, count.toString()));
    });

    return table;
  }



  protected async findParentDeviceId(): Promise<string | null> {
    try {
      const parents = await this.repository.getParents(this.itemId);
      const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

      for (let parent of parents) {
        let clean = parent.replace(/^(logicallibraries_|library_)/, '').replace(/_id$/, '');
        if (uuidRegex.test(clean)) {
          return clean;
        }
      }
      return null;
    } catch (error) {
      // console.error(`[Ibmts4500SASPortsconfigurationPage] Error finding parent device ID:`, error);
      return null;
    }
  }
}