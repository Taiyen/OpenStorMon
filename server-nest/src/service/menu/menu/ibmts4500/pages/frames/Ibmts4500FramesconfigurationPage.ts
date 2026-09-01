import { TapeLibraryConfigurationBasePage } from '../../../tapelibrary/base/TapeLibraryConfigurationBasePage';
import { Tab, Box } from '@xormon/common/pageResponse.dto';
import { Table } from '@xormon/service/menu/menu/Table';
import { Request } from 'express';
import { UNIT } from '@xormon/common/constants/subsystemMetricsResponse.constants';
import { TS4500FrameComponentDataLoader } from '../../data-loaders/TS4500FrameComponentDataLoader';
import { TS4500FrameDataLoader } from '../../data-loaders/TS4500FrameDataLoader';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { TapeLibraryMenuType } from '../../../tapelibrary/constants/types';
import { TapeSubsystemConfigurationHelper } from '../../../tapelibrary/helpers/TapeSubsystemConfigurationHelper';

/**
 * IBM TS4500 Frames Configuration Page
 * Displays detailed configuration information for all TS4500 frames in tabs
 */
export class Ibmts4500FramesconfigurationPage extends TapeLibraryConfigurationBasePage {
  public readonly hwType: string = HwTypeKey.IBMTS4500;
  private frameLoader: TS4500FrameDataLoader;
  private ioStationLoader: TS4500FrameComponentDataLoader;
  private powerSupplyLoader: TS4500FrameComponentDataLoader;
  private ethernetPortLoader: TS4500FrameComponentDataLoader;

  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, TapeLibraryMenuType.CONFIGURATION, group_id);
    this.frameLoader = new TS4500FrameDataLoader(this.repository);
    this.ioStationLoader = new TS4500FrameComponentDataLoader(this.repository);
    this.powerSupplyLoader = new TS4500FrameComponentDataLoader(this.repository);
    this.ethernetPortLoader = new TS4500FrameComponentDataLoader(this.repository);
  }

  protected getSectionTitle(): string {
    return 'Frames Configuration';
  }

  /**
   * Create configuration table (required by base class)
   */
  protected async createConfigurationTable(): Promise<Table> {
    return this.createFramesOverviewTable();
  }

  // Override to use multi-tab mode instead of single table
  async getContent(): Promise<Tab<Box>[]> {
    const tabs: Tab<Box>[] = [];

    try {
      // Overview tab with frames summary
      const overviewTable = await this.createFramesOverviewTable();
      tabs.push({
        title: 'Summary',
        content: [overviewTable.generateBox()]
      });

      // Slots configuration tab
      const slotsTable = await this.createSlotsTable();
      tabs.push({
        title: 'Slots',
        content: [slotsTable.generateBox()]
      });

      // TEMPORARILY DISABLED - Moving drives to logical libraries
      // // Drives configuration tab
      // const drivesTable = await FrameConfigurationFactory.createDrivesTable(this);
      // tabs.push({
      //   title: 'Drives',
      //   content: [drivesTable.generateBox()]
      // });

      // Ethernet Ports configuration tab
      const ethernetTable = await this.createEthernetPortsTable();
      tabs.push({
        title: 'Ethernet Ports',
        content: [ethernetTable.generateBox()]
      });

      // TEMPORARILY DISABLED - Moving fcports to logical libraries
      // // FC Ports configuration tab
      // const fcTable = await FrameConfigurationFactory.createFCPortsTable(this);
      // tabs.push({
      //   title: 'FC Ports',
      //   content: [fcTable.generateBox()]
      // });

      // I/O Stations configuration tab
      const ioTable = await this.createIOStationsTable();
      tabs.push({
        title: 'I/O Stations',
        content: [ioTable.generateBox()]
      });

      // Power Supplies configuration tab
      const psTable = await this.createPowerSuppliesTable();
      tabs.push({
        title: 'Power Supplies',
        content: [psTable.generateBox()]
      });

      // TEMPORARILY DISABLED - Moving sasports to logical libraries
      // // SAS Ports configuration tab
      // const sasTable = await FrameConfigurationFactory.createSASPortsTable(this);
      // tabs.push({
      //   title: 'SAS Ports',
      //   content: [sasTable.generateBox()]
      // });

    } catch (error) {
      //console.error('[Ibmts4500FramesconfigurationPage] Error creating tabs:', error);
      // Fallback to single tab with error message
      const errorTable = this.createStandardTable('Error');
      this.addNoDataRow(errorTable, 1, 'Error loading frames configuration data');
      tabs.push({
        title: 'Error',
        content: [errorTable.generateBox()]
      });
    }

    return tabs;
  }

  /**
   * Create frames overview table using TapeSubsystemConfigurationHelper
   */
  private async createFramesOverviewTable(): Promise<Table> {
    const parentId = await this.findParentDeviceId();
    const framesData = parentId ? await this.frameLoader.loadAllByParentDevice(parentId) : [];


    if (!framesData || framesData.length === 0) {
      const table = this.createStandardTable('TS4500 Frames Overview');
      table.addHeader({ value: 'Information', property: 'info', trim: false });
      this.addNoDataRow(table, 1, 'No frames data available');
      return table;
    }

    // Use TapeSubsystemConfigurationHelper for generic rendering
    const view = TapeSubsystemConfigurationHelper.getView(this.hwType, 'frame', 'overview');
    const columns = TapeSubsystemConfigurationHelper.getColumnsByKeys(this.hwType, 'frame', view.keys);

    const table = this.createStandardTable(view.title);
    TapeSubsystemConfigurationHelper.addHeaders(table, columns);

    // Sort by frame ID
    framesData.sort((a, b) => {
      const frameA = a.frameId || '';
      const frameB = b.frameId || '';
      return frameA.localeCompare(frameB);
    });

    framesData.forEach(frame => {
      const row = TapeSubsystemConfigurationHelper.buildRow(frame, columns);
      table.addRow(row);
    });

    return table;
  }

  /**
   * Create slots table (simplified placeholder)
   */
  private async createSlotsTable(): Promise<Table> {
    const parentId = await this.findParentDeviceId();
    if (!parentId) {
      const table = this.createStandardTable('Slots Configuration');
      table.addHeader({ value: 'Information', property: 'info', trim: false });
      this.addNoDataRow(table, 1, 'No parent device found');
      return table;
    }

    try {
      // Load slots data from grouped configuration
      const fullKey = `slots_${parentId}_id`;
      const prop = await this.repository.getPropertiesForItem(fullKey);

      if (!prop || typeof prop.data !== 'string') {
        const table = this.createStandardTable('Slots Configuration');
        table.addHeader({ value: 'Information', property: 'info', trim: false });
        this.addNoDataRow(table, 1, 'No slots data available');
        return table;
      }

      const data = JSON.parse(prop.data);
      //console.log('[Ibmts4500FramesconfigurationPage] Slots data:', JSON.stringify(data, null, 2));
      let slotsData: any[] = [];

      if (data && data.data && typeof data.data === 'object') {
        slotsData = Object.values(data.data);
      }

      // Handle direct data structure: { ... }
      if (data && typeof data === 'object') {
        slotsData = Object.values(data);
      }

      if (!slotsData || slotsData.length === 0) {
        const table = this.createStandardTable('Slots Configuration');
        table.addHeader({ value: 'Information', property: 'info', trim: false });
        this.addNoDataRow(table, 1, 'No slots found');
        return table;
      }

      // Create table with headers
      const table = this.createStandardTable('Slots Configuration');
      table.addHeader({ value: 'Frame', property: 'frameId', trim: true });
      table.addHeader({ value: 'Location', property: 'location', trim: false });
      table.addHeader({ value: 'Cartridge', property: 'cartridge', trim: true });
      table.addHeader({ value: 'Put Operations', property: 'puts', number: true, trim: true });
      table.addHeader({ value: 'Get Operations', property: 'gets', number: true, trim: true });
      table.addHeader({ value: 'Tier', property: 'tiers', trim: true });

      // Sort by frame and location
      slotsData.sort((a, b) => {
        const frameA = a.frameId || '';
        const frameB = b.frameId || '';
        const locationA = a.location || '';
        const locationB = b.location || '';

        if (frameA !== frameB) {
          return frameA.localeCompare(frameB);
        }
        return locationA.localeCompare(locationB);
      });

      // Add rows
      slotsData.forEach(slot => {
        const rowData = [
          { order: 0, value: slot.frameId || 'Unknown' },
          { order: 1, value: slot.location || 'Unknown' },
          { order: 2, value: slot.cartridge || 'Empty' },
          { order: 3, value: slot.puts || 0 },
          { order: 4, value: slot.gets || 0 },
          { order: 5, value: slot.tiers || 'Unknown' }
        ];
        table.addRow(rowData);
      });

      return table;

    } catch (error) {
      console.error('[Ibmts4500FramesconfigurationPage] Error loading slots:', error);
      const table = this.createStandardTable('Slots Configuration');
      table.addHeader({ value: 'Information', property: 'info', trim: false });
      this.addNoDataRow(table, 1, 'Error loading slots data');
      return table;
    }
  }

  /**
   * Create Ethernet Ports table using loader
   */
  private async createEthernetPortsTable(): Promise<Table> {
    const parentId = await this.findParentDeviceId();
    const ethernetData = parentId ? await this.ethernetPortLoader.loadAllByParentDevice(parentId, 'ethernetport') : [];

    if (!ethernetData || ethernetData.length === 0) {
      const table = this.createStandardTable('Ethernet Ports Configuration');
      table.addHeader({ value: 'Information', property: 'info', trim: false });
      this.addNoDataRow(table, 1, 'No Ethernet ports data available');
      return table;
    }

    const view = TapeSubsystemConfigurationHelper.getView(this.hwType, 'ethernetport', 'overview');
    const columns = TapeSubsystemConfigurationHelper.getColumnsByKeys(this.hwType, 'ethernetport', view.keys);

    const table = this.createStandardTable(view.title);
    TapeSubsystemConfigurationHelper.addHeaders(table, columns);

    ethernetData.sort((a, b) => {
      const frameA = a.frameId || '';
      const frameB = b.frameId || '';
      const locationA = a.location || '';
      const locationB = b.location || '';

      if (frameA !== frameB) {
        return frameA.localeCompare(frameB);
      }
      return locationA.localeCompare(locationB);
    });

    ethernetData.forEach(port => {
      const row = TapeSubsystemConfigurationHelper.buildRow(port, columns);
      table.addRow(row);
    });

    return table;
  }

  /**
   * Create I/O Stations table using loader
   */
  private async createIOStationsTable(): Promise<Table> {
    const parentId = await this.findParentDeviceId();
    const ioData = parentId ? await this.ioStationLoader.loadAllByParentDevice(parentId, 'iostation') : [];

    if (!ioData || ioData.length === 0) {
      const table = this.createStandardTable('I/O Stations Configuration');
      table.addHeader({ value: 'Information', property: 'info', trim: false });
      this.addNoDataRow(table, 1, 'No I/O stations data available');
      return table;
    }

    const view = TapeSubsystemConfigurationHelper.getView(this.hwType, 'iostation', 'overview');
    const columns = TapeSubsystemConfigurationHelper.getColumnsByKeys(this.hwType, 'iostation', view.keys);

    const table = this.createStandardTable(view.title);
    TapeSubsystemConfigurationHelper.addHeaders(table, columns);

    ioData.sort((a, b) => {
      const frameA = a.frameId || '';
      const frameB = b.frameId || '';
      const locationA = a.location || '';
      const locationB = b.location || '';

      if (frameA !== frameB) {
        return frameA.localeCompare(frameB);
      }
      return locationA.localeCompare(locationB);
    });

    ioData.forEach(iostation => {
      const row = TapeSubsystemConfigurationHelper.buildRow(iostation, columns);
      table.addRow(row);
    });

    return table;
  }

  /**
   * Create Power Supplies table using loader
   */
  private async createPowerSuppliesTable(): Promise<Table> {
    const parentId = await this.findParentDeviceId();
    const psData = parentId ? await this.powerSupplyLoader.loadAllByParentDevice(parentId, 'powersupply') : [];

    if (!psData || psData.length === 0) {
      const table = this.createStandardTable('Power Supplies Configuration');
      table.addHeader({ value: 'Information', property: 'info', trim: false });
      this.addNoDataRow(table, 1, 'No power supplies data available');
      return table;
    }

    const view = TapeSubsystemConfigurationHelper.getView(this.hwType, 'powersupply', 'overview');
    const columns = TapeSubsystemConfigurationHelper.getColumnsByKeys(this.hwType, 'powersupply', view.keys);

    const table = this.createStandardTable(view.title);
    TapeSubsystemConfigurationHelper.addHeaders(table, columns);

    psData.sort((a, b) => {
      const frameA = a.frameId || '';
      const frameB = b.frameId || '';
      const locationA = a.location || '';
      const locationB = b.location || '';

      if (frameA !== frameB) {
        return frameA.localeCompare(frameB);
      }
      return locationA.localeCompare(locationB);
    });

    psData.forEach(psu => {
      const row = TapeSubsystemConfigurationHelper.buildRow(psu, columns);
      table.addRow(row);
    });

    return table;
  }

  protected async findParentDeviceId(): Promise<string | null> {
    try {
      const deviceInfo = await this.repository.getDeviceInfo(this.itemId);
      return deviceInfo?.device_id || this.itemId;
    } catch (error) {
      console.error(`[Ibmts4500FramesconfigurationPage] Error getting device info:`, error);
      return this.itemId; // fallback to itemId
    }
  }
}