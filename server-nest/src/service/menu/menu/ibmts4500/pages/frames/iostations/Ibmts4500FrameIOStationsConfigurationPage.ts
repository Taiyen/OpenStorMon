import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { TapeLibraryConfigurationBasePage } from '../../../../tapelibrary/base/TapeLibraryConfigurationBasePage';
import { TapeLibraryMenuType } from '../../../../tapelibrary/constants/types';
import { Table } from '@xormon/service/menu/menu/Table';
import { Request } from 'express';
import { TS4500FrameComponentDataLoader } from '../../../data-loaders/TS4500FrameComponentDataLoader';
import { TapeSubsystemConfigurationHelper } from '../../../../tapelibrary/helpers/TapeSubsystemConfigurationHelper';

/**
 * IBM TS4500 Frame I/O Stations Configuration Page
 * Shows all I/O stations belonging to a specific frame
 */
export class Ibmts4500FrameIOStationsConfigurationPage extends TapeLibraryConfigurationBasePage {
  public readonly hwType = HwTypeKey.IBMTS4500;
  private dataLoader: TS4500FrameComponentDataLoader;

  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, TapeLibraryMenuType.CONFIGURATION, group_id);
    this.dataLoader = new TS4500FrameComponentDataLoader(this.repository);
  }

  protected getSectionTitle(): string {
    return 'I/O Stations Configuration';
  }

  /**
   * Load configuration data for TS4500 I/O stations
   */
  protected async loadConfigurationData(): Promise<any[]> {
    const parentId = await this.findParentDeviceId();
    if (!parentId) return [];

    // Get frame ID from repository and filter by frame
    const frameId = await this.repository.getFrameId(this.itemId);
    if (frameId) {
      return this.dataLoader.loadByFrameId(parentId, 'iostation', frameId);
    } else {
      return this.dataLoader.loadAllByParentDevice(parentId, 'iostation');
    }
  }

  /**
   * Create configuration table using TapeSubsystemConfigurationHelper
   */
  protected async createConfigurationTable(): Promise<Table> {
    const configData = await this.loadConfigurationData();

    if (!configData || !Array.isArray(configData) || configData.length === 0) {
      const table = this.createStandardTable('TS4500 I/O Stations Configuration');
      table.addHeader({ value: 'Information', property: 'info', trim: false });
      this.addNoDataRow(table, 1, 'No I/O stations configuration data available');
      return table;
    }

    // Use TapeSubsystemConfigurationHelper for generic rendering
    const view = TapeSubsystemConfigurationHelper.getView(this.hwType, 'iostation', 'overview');
    const columns = TapeSubsystemConfigurationHelper.getColumnsByKeys(this.hwType, 'iostation', view.keys);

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

    configData.forEach(iostation => {
      const row = TapeSubsystemConfigurationHelper.buildRow(iostation, columns);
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