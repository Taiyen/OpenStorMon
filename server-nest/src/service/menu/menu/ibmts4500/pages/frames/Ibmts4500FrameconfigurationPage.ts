import { TapeLibraryConfigurationBasePage } from '../../../tapelibrary/base/TapeLibraryConfigurationBasePage';
import { Tab, Box } from '@dto/pageResponse.dto';
import { Table } from '@xormon/service/menu/menu/Table';
import { Request } from 'express';
import { UNIT } from '@const/subsystemMetricsResponse.constants';
import { HwTypeKey } from '@const/hwTypeKey.constants';
import { TapeLibraryMenuType } from '../../../tapelibrary/constants/types';
import { TS4500FrameComponentDataLoader } from '../../data-loaders/TS4500FrameComponentDataLoader';
import { TS4500FrameDataLoader } from '../../data-loaders/TS4500FrameDataLoader';
import { TapeSubsystemConfigurationHelper } from '../../../tapelibrary/helpers/TapeSubsystemConfigurationHelper';

/**
 * IBM TS4500 Frame Configuration Page
 * Displays detailed configuration information for a specific frame in tabs
 */
export class Ibmts4500FrameconfigurationPage extends TapeLibraryConfigurationBasePage {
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
    return 'Frame Configuration';
  }

  /**
   * Create configuration table (required by base class)
   */
  protected async createConfigurationTable(): Promise<Table> {
    return this.createFrameOverviewTable();
  }

  // Override to use multi-tab mode for single frame
  async getContent(): Promise<Tab<Box>[]> {
    const tabs: Tab<Box>[] = [];

    try {
      // Overview tab with frame summary
      const overviewTable = await this.createFrameOverviewTable();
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
      //console.error('[Ibmts4500FrameconfigurationPage] Error creating tabs:', error);
      // Fallback to single tab with error message
      const errorTable = this.createStandardTable('Error');
      this.addNoDataRow(errorTable, 1, 'Error loading frame configuration data');
      tabs.push({
        title: 'Error',
        content: [errorTable.generateBox()]
      });
    }

    return tabs;
  }

  /**
   * Create frame overview table for specific frame using loader
   */
  private async createFrameOverviewTable(): Promise<Table> {
    const parentId = await this.findParentDeviceId();
    const frameId = await this.getFrameIdFromRepository();

    if (!parentId || !frameId) {
      const table = this.createStandardTable(`TS4500 Frame Overview`);
      table.addHeader({ value: 'Information', property: 'info', trim: false });
      this.addNoDataRow(table, 1, 'No frame data available');
      return table;
    }

    // Load all frames and filter by frameId
    const allFrames = await this.frameLoader.loadAllByParentDevice(parentId);
    const frameData = allFrames.filter(frame => frame.frameId === frameId);

    if (!frameData || frameData.length === 0) {
      const table = this.createStandardTable(`TS4500 Frame ${frameId} Overview`);
      table.addHeader({ value: 'Information', property: 'info', trim: false });
      this.addNoDataRow(table, 1, `No data found for frame ${frameId}`);
      return table;
    }

    // Use TapeSubsystemConfigurationHelper for generic rendering
    const view = TapeSubsystemConfigurationHelper.getView(this.hwType, 'frame', 'overview');
    const columns = TapeSubsystemConfigurationHelper.getColumnsByKeys(this.hwType, 'frame', view.keys);

    const table = this.createStandardTable(`TS4500 Frame ${frameId} Overview`);
    TapeSubsystemConfigurationHelper.addHeaders(table, columns);

    frameData.forEach(frame => {
      const row = TapeSubsystemConfigurationHelper.buildRow(frame, columns);
      table.addRow(row);
    });

    return table;
  }

  /**
   * Get frame ID from repository
   */
  private async getFrameIdFromRepository(): Promise<string | null> {
    try {
      return await this.repository.getFrameId(this.itemId);
    } catch (error) {
      return null;
    }
  }

  private async createSlotsTable(): Promise<Table> {
    const parentId = await this.findParentDeviceId();
    const frameId = await this.getFrameIdFromRepository();
    const title = `Slots Configuration - Frame ${frameId || ''}`.trim();

    const noData = (message: string) => {
      const table = this.createStandardTable(title);
      table.addHeader({ value: 'Information', property: 'info', trim: false });
      this.addNoDataRow(table, 1, message);
      return table;
    };

    if (!parentId || !frameId) {
      return noData('No parent device or frame ID found');
    }

    try {
      const prop = await this.repository.getPropertiesForItem(`slots_${parentId}_id`);
      if (!prop?.data) {
        return noData('No slots data available');
      }

      const parsed = typeof prop.data === 'string' ? JSON.parse(prop.data) : prop.data;
      const source = parsed?.data && typeof parsed.data === 'object' ? parsed.data : parsed;
      const slots = Object.values(source || {}).filter((slot: any) => slot?.frameId === frameId) as any[];

      if (slots.length === 0) {
        return noData(`No slots found for frame ${frameId}`);
      }

      slots.sort((a, b) => {
        const col = (a.locationInfo?.column ?? 0) - (b.locationInfo?.column ?? 0);
        return col !== 0 ? col : (a.locationInfo?.row ?? 0) - (b.locationInfo?.row ?? 0);
      });

      const table = this.createStandardTable(title);
      table.addHeader({ value: 'Location', property: 'location', trim: false });
      table.addHeader({ value: 'Cartridge', property: 'cartridge', trim: true });
      table.addHeader({ value: 'Put Operations', property: 'puts', number: true, trim: true });
      table.addHeader({ value: 'Get Operations', property: 'gets', number: true, trim: true });
      table.addHeader({ value: 'Tier', property: 'tier', trim: true });

      for (const slot of slots) {
        const loc = slot.locationInfo;
        const location = loc?.column != null && loc?.row != null
          ? `${loc.frame || `Frame ${loc.frameNumber}`}, Column ${loc.column}, Row ${loc.row}`
          : (slot.location || 'Unknown');

        table.addRow([
          { order: 0, value: location },
          { order: 1, value: slot.cartridge || 'Empty' },
          { order: 2, value: slot.puts || 0 },
          { order: 3, value: slot.gets || 0 },
          { order: 4, value: slot.tiers ?? loc?.tier ?? 'N/A' }
        ]);
      }

      return table;
    } catch (error) {
      console.error('[Ibmts4500FrameconfigurationPage] Error loading slots:', error);
      return noData('Error loading slots data');
    }
  }

  /**
   * Create Ethernet Ports table for this frame
   */
  private async createEthernetPortsTable(): Promise<Table> {
    const parentId = await this.findParentDeviceId();
    const frameId = await this.getFrameIdFromRepository();

    if (!parentId || !frameId) {
      const table = this.createStandardTable('Ethernet Ports Configuration');
      table.addHeader({ value: 'Information', property: 'info', trim: false });
      this.addNoDataRow(table, 1, 'No Ethernet ports data available');
      return table;
    }

    const ethernetData = await this.ethernetPortLoader.loadByFrameId(parentId, 'ethernetport', frameId);

    if (!ethernetData || ethernetData.length === 0) {
      const table = this.createStandardTable('Ethernet Ports Configuration');
      table.addHeader({ value: 'Information', property: 'info', trim: false });
      this.addNoDataRow(table, 1, 'No Ethernet ports found for this frame');
      return table;
    }

    const view = TapeSubsystemConfigurationHelper.getView(this.hwType, 'ethernetport', 'overview');
    const columns = TapeSubsystemConfigurationHelper.getColumnsByKeys(this.hwType, 'ethernetport', view.keys);

    const table = this.createStandardTable(view.title);
    TapeSubsystemConfigurationHelper.addHeaders(table, columns);

    ethernetData.forEach(port => {
      const row = TapeSubsystemConfigurationHelper.buildRow(port, columns);
      table.addRow(row);
    });

    return table;
  }

  /**
   * Create I/O Stations table for this frame
   */
  private async createIOStationsTable(): Promise<Table> {
    const parentId = await this.findParentDeviceId();
    const frameId = await this.getFrameIdFromRepository();

    if (!parentId || !frameId) {
      const table = this.createStandardTable('I/O Stations Configuration');
      table.addHeader({ value: 'Information', property: 'info', trim: false });
      this.addNoDataRow(table, 1, 'No I/O stations data available');
      return table;
    }

    const ioData = await this.ioStationLoader.loadByFrameId(parentId, 'iostation', frameId);

    if (!ioData || ioData.length === 0) {
      const table = this.createStandardTable('I/O Stations Configuration');
      table.addHeader({ value: 'Information', property: 'info', trim: false });
      this.addNoDataRow(table, 1, 'No I/O stations found for this frame');
      return table;
    }

    const view = TapeSubsystemConfigurationHelper.getView(this.hwType, 'iostation', 'overview');
    const columns = TapeSubsystemConfigurationHelper.getColumnsByKeys(this.hwType, 'iostation', view.keys);

    const table = this.createStandardTable(view.title);
    TapeSubsystemConfigurationHelper.addHeaders(table, columns);

    ioData.forEach(iostation => {
      const row = TapeSubsystemConfigurationHelper.buildRow(iostation, columns);
      table.addRow(row);
    });

    return table;
  }

  /**
   * Create Power Supplies table for this frame
   */
  private async createPowerSuppliesTable(): Promise<Table> {
    const parentId = await this.findParentDeviceId();
    const frameId = await this.getFrameIdFromRepository();

    if (!parentId || !frameId) {
      const table = this.createStandardTable('Power Supplies Configuration');
      table.addHeader({ value: 'Information', property: 'info', trim: false });
      this.addNoDataRow(table, 1, 'No power supplies data available');
      return table;
    }

    const psData = await this.powerSupplyLoader.loadByFrameId(parentId, 'powersupply', frameId);

    if (!psData || psData.length === 0) {
      const table = this.createStandardTable('Power Supplies Configuration');
      table.addHeader({ value: 'Information', property: 'info', trim: false });
      this.addNoDataRow(table, 1, 'No power supplies found for this frame');
      return table;
    }

    const view = TapeSubsystemConfigurationHelper.getView(this.hwType, 'powersupply', 'overview');
    const columns = TapeSubsystemConfigurationHelper.getColumnsByKeys(this.hwType, 'powersupply', view.keys);

    const table = this.createStandardTable(view.title);
    TapeSubsystemConfigurationHelper.addHeaders(table, columns);

    psData.forEach(psu => {
      const row = TapeSubsystemConfigurationHelper.buildRow(psu, columns);
      table.addRow(row);
    });

    return table;
  }
}