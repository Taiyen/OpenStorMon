import { Table } from '@xormon/service/menu/menu/Table';
import { Ibmts4500FrameConfigurationBase } from '../base/Ibmts4500FrameConfigurationBase';
import { EthernetPortsConfigurationHelper, EthernetPortsTableConfig } from '@xormon/service/menu/menu/tapelibrary/helpers/EthernetPortsConfigurationHelper';

/**
 * Factory for creating frame configuration tables
 * Allows sharing code between individual frame pages and frames overview
 */
export class FrameConfigurationFactory {

  /**
   * Format location information to text
   */
  private static formatLocationInfo(item: any): string {
    // Try to get locationInfo from different possible paths
    const locationInfo = item.locationInfo || item.physicalConfig?.locationInfo;

    if (!locationInfo) {
      return item.location || 'Unknown';
    }

    // Format based on the type of location
    if (locationInfo.column !== undefined && locationInfo.row !== undefined) {
      // For slots and drives: "Frame 1, Column 3, Row 1"
      const frame = locationInfo.frame || `Frame ${locationInfo.frameNumber}`;
      const column = `Column ${locationInfo.column}`;
      const row = `Row ${locationInfo.row}`;
      const tier = locationInfo.tier ? `, Tier ${locationInfo.tier}` : '';
      return `${frame}, ${column}, ${row}${tier}`;
    } else if (locationInfo.port) {
      // For ethernet/FC ports: "Frame 1, Port A"
      const frame = locationInfo.frame || `Frame ${locationInfo.frameNumber}`;
      const port = locationInfo.port;
      return `${frame}, ${port}`;
    } else if (locationInfo.powerSupply) {
      // For power supplies: "Frame 1, Power Supply A"
      const frame = locationInfo.frame || `Frame ${locationInfo.frameNumber}`;
      const powerSupply = locationInfo.powerSupply;
      return `${frame}, ${powerSupply}`;
    } else if (locationInfo.ioUnit) {
      // For I/O stations: "Frame 2, IO Unit U"
      const frame = locationInfo.frame || `Frame ${locationInfo.frameNumber}`;
      const ioUnit = locationInfo.ioUnit;
      const port = locationInfo.portLetter ? ` (Port ${locationInfo.portLetter})` : '';
      return `${frame}, ${ioUnit}${port}`;
    } else {
      // Generic format: "Frame 1"
      return locationInfo.frame || `Frame ${locationInfo.frameNumber}` || item.location || 'Unknown';
    }
  }

  /**
   * Create slots configuration table for all frames
   */
  static async createSlotsTable(basePage: Ibmts4500FrameConfigurationBase): Promise<Table> {
    const rawData = await basePage['loadRawData']('slots');
    const isMultiFramePage = basePage['isMultiFramePage']();

    // Filter data based on page type
    const filteredData = await basePage['filterByFrame'](rawData, 'frameId');

    const tableName = isMultiFramePage ? 'Slots Configuration' : `Slots Configuration - Frame ${basePage['frameId']}`;
    const table = basePage['createStandardTable'](tableName);

    // Add headers - exclude Frame column for individual pages
    if (isMultiFramePage) {
      table.addHeader({ value: 'Frame', property: 'frameId', trim: true });
    }
    table.addHeader({ value: 'Location', property: 'location', trim: false });
    table.addHeader({ value: 'Cartridge', property: 'cartridge', trim: true });
    table.addHeader({ value: 'Put Operations', property: 'puts', number: true, trim: true });
    table.addHeader({ value: 'Get Operations', property: 'gets', number: true, trim: true });
    table.addHeader({ value: 'Tier', property: 'tier', trim: true });

    if (!filteredData || filteredData.length === 0) {
      const columnCount = isMultiFramePage ? 8 : 7;
      const message = isMultiFramePage ? 'No slots data available' : `No slots found for frame ${basePage['frameId']}`;
      basePage['addNoDataRow'](table, columnCount, message);
      return table;
    }

    for (const slot of filteredData) {
      const rowData = [];
      let order = 0;

      if (isMultiFramePage) {
        rowData.push({ order: order++, value: basePage['getSafeValue'](slot.frameId) });
      }

      rowData.push(
        { order: order++, value: this.formatLocationInfo(slot) },
        { order: order++, value: basePage['getSafeValue'](slot.cartridge || 'Empty') },
        { order: order++, value: slot.puts || 0 },
        { order: order++, value: slot.gets || 0 },
        { order: order++, value: basePage['getSafeValue'](slot.tiers || slot.locationInfo?.tier || 'N/A') }
      );

      table.addRow(rowData);
    }

    return table;
  }

  /**
   * Create drives configuration table for all frames
   */
  static async createDrivesTable(basePage: Ibmts4500FrameConfigurationBase): Promise<Table> {
    const rawData = await basePage['loadRawData']('drives');
    const isMultiFramePage = basePage['isMultiFramePage']();

    // Filter data based on page type
    const filteredData = await basePage['filterByFrame'](rawData, 'frameId');

    const tableName = isMultiFramePage ? 'Drives Configuration' : `Drives Configuration - Frame ${basePage['frameId']}`;
    const table = basePage['createStandardTable'](tableName);

    // Add headers - exclude Frame column for individual pages
    if (isMultiFramePage) {
      table.addHeader({ value: 'Frame', property: 'frameId', trim: true });
    }
    table.addHeader({ value: 'Location', property: 'location', trim: false });
    table.addHeader({ value: 'Serial Number', property: 'serialNumber', trim: true });
    table.addHeader({ value: 'Model', property: 'model', trim: true });
    table.addHeader({ value: 'Type', property: 'type', trim: true });
    table.addHeader({ value: 'Encryption', property: 'encryption', trim: true });
    table.addHeader({ value: 'Compression', property: 'compression', trim: true });

    if (!filteredData || filteredData.length === 0) {
      const columnCount = isMultiFramePage ? 8 : 7;
      const message = isMultiFramePage ? 'No drives data available' : `No drives found for frame ${basePage['frameId']}`;
      basePage['addNoDataRow'](table, columnCount, message);
      return table;
    }

    for (const drive of filteredData) {
      // Extract frame from location if frameId not available
      const frameId = drive.frameId || drive.physicalConfig?.frameId || basePage['extractFrameFromLocation'](drive.location);

      // Extract drive information from nested structure
      const serialNumber = drive.serialNumber || drive.physicalConfig?.serialNumber;
      const model = drive.model || drive.physicalConfig?.model;
      const type = drive.type || drive.interfaceConfig?.type;
      const state = drive.state || drive.operationalStatus?.state;
      const encryption = drive.capabilityConfig?.encryptionCapable ? 'Yes' : 'No';
      const compression = drive.capabilityConfig?.compressionCapable ? 'Yes' : 'No';

      const rowData = [];
      let order = 0;

      if (isMultiFramePage) {
        rowData.push({ order: order++, value: basePage['getSafeValue'](frameId) });
      }

      rowData.push(
        { order: order++, value: this.formatLocationInfo(drive) },
        { order: order++, value: basePage['getSafeValue'](serialNumber) },
        { order: order++, value: basePage['getSafeValue'](model) },
        { order: order++, value: basePage['getSafeValue'](type) },
        { order: order++, value: encryption },
        { order: order++, value: compression }
      );

      table.addRow(rowData);
    }

    return table;
  }

  /**
 * Create ethernet ports configuration table for all frames
 */
  static async createEthernetPortsTable(basePage: Ibmts4500FrameConfigurationBase): Promise<Table> {
    const rawData = await basePage['loadRawData']('ethernetports');
    const isMultiFramePage = basePage['isMultiFramePage']();

    // Filter data based on page type
    const filteredData = await basePage['filterByFrame'](rawData, 'frameId');

    const tableName = isMultiFramePage ? 'Ethernet Ports Configuration' : `Ethernet Ports Configuration - Frame ${basePage['frameId']}`;

    // Configure table using shared helper
    const config: EthernetPortsTableConfig = {
      showFrameColumn: isMultiFramePage,
      tableLabel: tableName,
      showPortNumber: false,        // Frame pages don't show port numbers
      showTimestamp: false,         // Frame pages don't show timestamps
      showIPv6Address: false,       // Frame style doesn't show IPv6 address
      useIPv4Assignment: false,     // Frame style uses status, not assignment
      locationFormatter: this.formatLocationInfo,
      safeValueFormatter: basePage['getSafeValue'].bind(basePage)
    };

    return EthernetPortsConfigurationHelper.createCompleteEthernetPortsTable(filteredData, config);
  }

  /**
 * Create FC ports configuration table for all frames
 */
  static async createFCPortsTable(basePage: Ibmts4500FrameConfigurationBase): Promise<Table> {
    const rawData = await basePage['loadRawData']('fcports');
    const isMultiFramePage = basePage['isMultiFramePage']();

    // Filter data based on page type
    const filteredData = await basePage['filterByFrame'](rawData, 'frameId');

    const tableName = isMultiFramePage ? 'FC Ports Configuration' : `FC Ports Configuration - Frame ${basePage['frameId']}`;
    const table = basePage['createStandardTable'](tableName);

    // Add comprehensive headers based on documentation
    if (isMultiFramePage) {
      table.addHeader({ value: 'Frame', property: 'frameId', trim: true });
    }
    table.addHeader({ value: 'Location', property: 'location', trim: false });
    table.addHeader({ value: 'Drive Location', property: 'driveLocation', trim: false });
    table.addHeader({ value: 'Drive S/N', property: 'driveSn', trim: true });
    table.addHeader({ value: 'Port #', property: 'portNumber', number: true, trim: true });
    table.addHeader({ value: 'WWPN', property: 'wwpn', trim: true });
    table.addHeader({ value: 'Speed (Setting/Actual)', property: 'speed', trim: true });
    table.addHeader({ value: 'Topology (Setting/Actual)', property: 'topology', trim: true });
    table.addHeader({ value: 'Loop ID', property: 'loopId', number: true, trim: true });

    if (!filteredData || filteredData.length === 0) {
      const columnCount = isMultiFramePage ? 10 : 9;
      const message = isMultiFramePage ? 'No FC ports data available' : `No FC ports found for frame ${basePage['frameId']}`;
      basePage['addNoDataRow'](table, columnCount, message);
      return table;
    }

    for (const fc of filteredData) {
      // Format speed information (setting/actual)
      const speedSetting = fc.speed?.setting || 'N/A';
      const speedActual = fc.speed?.actual || 'N/A';
      const speedDisplay = speedSetting === speedActual ?
        speedActual : `${speedSetting}/${speedActual}`;

      // Format topology information (setting/actual)
      const topologySetting = fc.topology?.setting || 'N/A';
      const topologyActual = fc.topology?.actual || 'N/A';
      const topologyDisplay = topologySetting === topologyActual ?
        topologyActual : `${topologySetting}/${topologyActual}`;

      const rowData = [];
      let order = 0;

      if (isMultiFramePage) {
        rowData.push({ order: order++, value: basePage['getSafeValue'](fc.frameId) });
      }

      rowData.push(
        { order: order++, value: this.formatLocationInfo(fc) },
        { order: order++, value: basePage['getSafeValue'](fc.driveLocation) },
        { order: order++, value: basePage['getSafeValue'](fc.driveSn) },
        { order: order++, value: fc.portNumber !== undefined ? fc.portNumber : 'N/A' },
        { order: order++, value: basePage['getSafeValue'](fc.wwpn) },
        { order: order++, value: speedDisplay },
        { order: order++, value: topologyDisplay },
        { order: order++, value: fc.loopId || fc.loopID || 'N/A' }
      );

      table.addRow(rowData);
    }

    return table;
  }

  /**
   * Format FC port state with description according to documentation
   */
  private static formatFCPortState(state: string): string {
    if (!state) return 'Unknown';

    const stateDescriptions: { [key: string]: string } = {
      'unknown': 'Unknown',
      'noLightDetected': 'No Light Detected',
      'communicationNotEstablished': 'Communication Not Established',
      'communicationEstablished': 'Communication Established'
    };

    return stateDescriptions[state] || state;
  }

  /**
 * Create I/O stations configuration table for all frames
 */
  static async createIOStationsTable(basePage: Ibmts4500FrameConfigurationBase): Promise<Table> {
    const rawData = await basePage['loadRawData']('iostations');
    const isMultiFramePage = basePage['isMultiFramePage']();

    // Filter data based on page type
    const filteredData = await basePage['filterByFrame'](rawData, 'frameId');

    const tableName = isMultiFramePage ? 'I/O Stations Configuration' : `I/O Stations Configuration - Frame ${basePage['frameId']}`;
    const table = basePage['createStandardTable'](tableName);

    // Add comprehensive headers based on documentation
    if (isMultiFramePage) {
      table.addHeader({ value: 'Frame', property: 'frameId', trim: true });
    }
    table.addHeader({ value: 'Location', property: 'location', trim: false });
    table.addHeader({ value: 'Door Status', property: 'doorStatus', trim: true });
    table.addHeader({ value: 'Door Last Changed', property: 'doorLastChanged', trim: true });
    table.addHeader({ value: 'Magazine Status', property: 'magazineStatus', trim: true });
    table.addHeader({ value: 'Media Type', property: 'mediaType', trim: true });
    table.addHeader({ value: 'Total Slots', property: 'totalSlots', number: true, trim: true });
    table.addHeader({ value: 'Cartridges Count', property: 'cartridgesCount', number: true, trim: true });
    table.addHeader({ value: 'Cartridge VOLSERs', property: 'cartridgeVolsers', trim: false });

    if (!filteredData || filteredData.length === 0) {
      const columnCount = isMultiFramePage ? 10 : 9;
      const message = isMultiFramePage ? 'No I/O stations data available' : `No I/O stations found for frame ${basePage['frameId']}`;
      basePage['addNoDataRow'](table, columnCount, message);
      return table;
    }

    for (const io of filteredData) {
      // Format door status with more detail
      const doorStatus = io.door?.opened ? 'Open' : 'Closed';
      const doorLastChanged = io.door?.lastChanged ?
        new Date(io.door.lastChanged).toLocaleString() : 'N/A';

      // Magazine information
      const magazineStatus = io.magazine ? 'Inserted' : 'No Magazine';
      const mediaType = io.magazine?.mediaType || 'N/A';
      const totalSlots = io.magazine?.ioSlots || 0;

      // Cartridge contents information
      const cartridgesCount = io.magazine?.contentsVolser?.length || 0;
      const cartridgeVolsers = this.formatCartridgeVolsers(io.magazine?.contentsVolser);

      const rowData = [];
      let order = 0;

      if (isMultiFramePage) {
        rowData.push({ order: order++, value: basePage['getSafeValue'](io.frameId) });
      }

      rowData.push(
        { order: order++, value: this.formatLocationInfo(io) },
        { order: order++, value: doorStatus },
        { order: order++, value: doorLastChanged },
        { order: order++, value: magazineStatus },
        { order: order++, value: mediaType },
        { order: order++, value: totalSlots },
        { order: order++, value: cartridgesCount },
        { order: order++, value: cartridgeVolsers }
      );

      table.addRow(rowData);
    }

    return table;
  }

  /**
   * Format I/O station state with description
   */
  private static formatIOStationState(state: string): string {
    if (!state) return 'Unknown';

    const stateDescriptions: { [key: string]: string } = {
      'normal': 'Normal',
      'closedNoMagazine': 'Closed (No Magazine)',
      'failedToClose': 'Failed to Close',
      'doorOpenTooLong': 'Door Open Too Long',
      'unknown': 'Unknown'
    };

    return stateDescriptions[state] || state;
  }

  /**
   * Format cartridge VOLSERs for display
   */
  private static formatCartridgeVolsers(volsers: string[]): string {
    if (!volsers || volsers.length === 0) {
      return 'Empty';
    }

    // Show first few VOLSERs and indicate if there are more
    const maxDisplay = 5;
    if (volsers.length <= maxDisplay) {
      return volsers.join(', ');
    } else {
      const displayed = volsers.slice(0, maxDisplay).join(', ');
      return `${displayed} (+${volsers.length - maxDisplay} more)`;
    }
  }

  /**
 * Create power supplies configuration table for all frames
 */
  static async createPowerSuppliesTable(basePage: Ibmts4500FrameConfigurationBase): Promise<Table> {
    const rawData = await basePage['loadRawData']('powersupplies');
    const isMultiFramePage = basePage['isMultiFramePage']();

    // Filter data based on page type
    const filteredData = await basePage['filterByFrame'](rawData, 'frameId');

    const tableName = isMultiFramePage ? 'Power Supplies Configuration' : `Power Supplies Configuration - Frame ${basePage['frameId']}`;
    const table = basePage['createStandardTable'](tableName);

    // Add headers for power supply information
    if (isMultiFramePage) {
      table.addHeader({ value: 'Frame', property: 'frameId', trim: true });
    }
    table.addHeader({ value: 'Location', property: 'location', trim: false });


    if (!filteredData || filteredData.length === 0) {
      const columnCount = isMultiFramePage ? 7 : 6;
      const message = isMultiFramePage ? 'No power supplies data available' : `No power supplies found for frame ${basePage['frameId']}`;
      basePage['addNoDataRow'](table, columnCount, message);
      return table;
    }

    for (const ps of filteredData) {
      const rowData = [];
      let order = 0;

      if (isMultiFramePage) {
        rowData.push({ order: order++, value: basePage['getSafeValue'](ps.frameId) });
      }

      rowData.push(
        { order: order++, value: this.formatLocationInfo(ps) }
      );

      table.addRow(rowData);
    }

    return table;
  }

  /**
   * Format power supply state
   */
  private static formatPowerSupplyState(state: string): string {
    if (!state) return 'Unknown';

    const stateDescriptions: { [key: string]: string } = {
      'online': 'Online',
      'offline': 'Offline',
      'failed': 'Failed',
      'unknown': 'Unknown'
    };

    return stateDescriptions[state] || state;
  }

  /**
 * Create SAS ports configuration table for all frames
 */
  static async createSASPortsTable(basePage: Ibmts4500FrameConfigurationBase): Promise<Table> {
    const rawData = await basePage['loadRawData']('sasports');
    const isMultiFramePage = basePage['isMultiFramePage']();

    // Filter data based on page type
    const filteredData = await basePage['filterByFrame'](rawData, 'frameId');

    const tableName = isMultiFramePage ? 'SAS Ports Configuration' : `SAS Ports Configuration - Frame ${basePage['frameId']}`;
    const table = basePage['createStandardTable'](tableName);

    // Add comprehensive headers based on documentation
    if (isMultiFramePage) {
      table.addHeader({ value: 'Frame', property: 'frameId', trim: true });
    }
    table.addHeader({ value: 'Location', property: 'location', trim: false });
    table.addHeader({ value: 'Drive Location', property: 'driveLocation', trim: false });
    table.addHeader({ value: 'Drive S/N', property: 'driveSn', trim: true });
    table.addHeader({ value: 'Port #', property: 'portNumber', number: true, trim: true });
    table.addHeader({ value: 'Address', property: 'address', trim: true });
    table.addHeader({ value: 'Hashed Address', property: 'hashedAddress', number: true, trim: true });
    table.addHeader({ value: 'Speed', property: 'speedActual', trim: true });

    if (!filteredData || filteredData.length === 0) {
      const columnCount = isMultiFramePage ? 9 : 8;
      const message = isMultiFramePage ? 'No SAS ports data available' : `No SAS ports found for frame ${basePage['frameId']}`;
      basePage['addNoDataRow'](table, columnCount, message);
      return table;
    }

    for (const sas of filteredData) {
      const rowData = [];
      let order = 0;

      if (isMultiFramePage) {
        rowData.push({ order: order++, value: basePage['getSafeValue'](sas.frameId) });
      }

      rowData.push(
        { order: order++, value: this.formatLocationInfo(sas) },
        { order: order++, value: basePage['getSafeValue'](sas.driveLocation) },
        { order: order++, value: basePage['getSafeValue'](sas.driveSn) },
        { order: order++, value: sas.portNumber !== undefined ? sas.portNumber : 'N/A' },
        { order: order++, value: basePage['getSafeValue'](sas.address || 'N/A') },
        { order: order++, value: sas.hashedAddress !== undefined ? sas.hashedAddress : 'N/A' },
        { order: order++, value: basePage['getSafeValue'](sas.speedActual || 'N/A') }
      );

      table.addRow(rowData);
    }

    return table;
  }

  /**
   * Format SAS port state with description according to documentation
   */
  private static formatSASPortState(state: string): string {
    if (!state) return 'Unknown';

    const stateDescriptions: { [key: string]: string } = {
      'unknown': 'Unknown',
      'noDeviceDetected': 'No Device Detected',
      'communicationEstablished': 'Communication Established'
    };

    return stateDescriptions[state] || state;
  }
}