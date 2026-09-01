import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { TapeLibraryConfigurationBasePage } from '../../../../tapelibrary/base/TapeLibraryConfigurationBasePage';
import { TapeLibraryMenuType } from '../../../../tapelibrary/constants/types';
import { Table } from '@xormon/service/menu/menu/Table';
import { Request } from 'express';
import { TS4500FrameComponentDataLoader } from '../../../data-loaders/TS4500FrameComponentDataLoader';
import { TapeSubsystemConfigurationHelper } from '../../../../tapelibrary/helpers/TapeSubsystemConfigurationHelper';

/**
 * IBM TS4500 Frame Ethernet Ports Configuration Page
 * Shows all ethernet ports belonging to a specific frame
 */
export class Ibmts4500FrameEthernetPortsConfigurationPage extends TapeLibraryConfigurationBasePage {
  public readonly hwType = HwTypeKey.IBMTS4500;
  private dataLoader: TS4500FrameComponentDataLoader;

  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, TapeLibraryMenuType.CONFIGURATION, group_id);
    this.dataLoader = new TS4500FrameComponentDataLoader(this.repository);
  }

  protected getSectionTitle(): string {
    return 'Ethernet Ports Configuration';
  }

  /**
   * Load configuration data for TS4500 Ethernet ports
   */
  protected async loadConfigurationData(): Promise<any[]> {
    const parentId = await this.findParentDeviceId();
    if (!parentId) return [];

    // Get frame ID from repository and filter by frame
    const frameId = await this.repository.getFrameId(this.itemId);
    if (frameId) {
      return this.dataLoader.loadByFrameId(parentId, 'ethernetport', frameId);
    } else {
      return this.dataLoader.loadAllByParentDevice(parentId, 'ethernetport');
    }
  }

  /**
   * Create configuration table using TapeSubsystemConfigurationHelper
   */
  protected async createConfigurationTable(): Promise<Table> {
    const configData = await this.loadConfigurationData();

    if (!configData || !Array.isArray(configData) || configData.length === 0) {
      const table = this.createStandardTable('TS4500 Ethernet Ports Configuration');
      table.addHeader({ value: 'Information', property: 'info', trim: false });
      this.addNoDataRow(table, 1, 'No Ethernet ports configuration data available');
      return table;
    }

    // Use TapeSubsystemConfigurationHelper for generic rendering
    const view = TapeSubsystemConfigurationHelper.getView(this.hwType, 'ethernetport', 'overview');
    const columns = TapeSubsystemConfigurationHelper.getColumnsByKeys(this.hwType, 'ethernetport', view.keys);

    const table = this.createStandardTable(view.title);
    TapeSubsystemConfigurationHelper.addHeaders(table, columns);

    // Sort by frame and location
    configData.sort((a, b) => {
      const frameA = a.frameId || '';
      const frameB = b.frameId || '';
      const locationA = a.location || '';
      const locationB = b.location || '';

      if (frameA !== frameB) {
        return frameA.localeCompare(frameB);
      }
      return locationA.localeCompare(locationB);
    });

    configData.forEach(port => {
      const row = TapeSubsystemConfigurationHelper.buildRow(port, columns);
      table.addRow(row);
    });

    return table;
  }

  protected async findParentDeviceId(): Promise<string | null> {
    try {
      const deviceInfo = await this.repository.getDeviceInfo(this.itemId);
      return deviceInfo?.device_id || this.itemId;
    } catch (error) {
      return this.itemId;
    }
  }
}