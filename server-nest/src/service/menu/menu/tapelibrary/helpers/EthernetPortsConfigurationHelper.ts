import { Table } from '@xormon/service/menu/menu/Table';
import { UNIT } from '@xormon/common/constants/subsystemMetricsResponse.constants';

/**
 * Configuration options for ethernet ports table
 */
export interface EthernetPortsTableConfig {
  /** Whether to show Frame column */
  showFrameColumn?: boolean;
  /** Table label/title */
  tableLabel: string;
  /** Whether to show port number column */
  showPortNumber?: boolean;
  /** Whether to show timestamp column */
  showTimestamp?: boolean;
  /** Whether to show IPv6 address column (library style) */
  showIPv6Address?: boolean;
  /** Use assignment vs status for IPv4 (library uses assignment, frame uses status) */
  useIPv4Assignment?: boolean;
  /** Custom location formatter function */
  locationFormatter?: (item: any) => string;
  /** Safe value formatter function */
  safeValueFormatter?: (value: any) => string;
}

/**
 * Shared helper for creating ethernet ports configuration tables
 */
export class EthernetPortsConfigurationHelper {

  /**
   * Create standardized ethernet ports table
   */
  static createEthernetPortsTable(
    data: any[],
    config: EthernetPortsTableConfig
  ): Table {
    const table = new Table();
    table.setLabel(config.tableLabel);

    // Add headers based on configuration
    let headerOrder = 0;

    if (config.showFrameColumn) {
      table.addHeader({ value: 'Frame', property: 'frameId', trim: true });
      headerOrder++;
    }

    table.addHeader({ value: 'Location', property: 'location', trim: false });
    headerOrder++;

    if (config.showPortNumber) {
      table.addHeader({ value: 'Port Number', property: 'portNumber', trim: true });
      headerOrder++;
    }

    table.addHeader({ value: 'MAC Address', property: 'macAddress', trim: true });
    table.addHeader({ value: 'IPv4 Address', property: 'ipv4Address', trim: true });

    // IPv4 Status vs Assignment
    if (config.useIPv4Assignment) {
      table.addHeader({ value: 'IPv4 Assignment', property: 'ipv4Assignment', trim: true });
      table.addHeader({ value: 'IPv4 Subnet', property: 'ipv4Subnet', trim: true });
      table.addHeader({ value: 'IPv4 Gateway', property: 'ipv4Gateway', trim: true });
    } else {
      table.addHeader({ value: 'IPv4 Status', property: 'ipv4Status', trim: true });
      table.addHeader({ value: 'IPv6 Status', property: 'ipv6Status', trim: true });
      table.addHeader({ value: 'Gateway', property: 'gateway', trim: true });
      table.addHeader({ value: 'Subnet Mask', property: 'subnet', trim: true });
    }

    // IPv6 Address (library style) vs IPv6 Status (frame style)
    if (config.showIPv6Address) {
      table.addHeader({ value: 'IPv6 Address', property: 'ipv6Address', trim: true });
    }

    if (config.showTimestamp) {
      table.addHeader({ value: 'Last Update', property: 'lastUpdate', number: true, unit: UNIT.timestamp, trim: true });
    }

    return table;
  }

  /**
   * Add ethernet ports data to table
   */
  static populateEthernetPortsTable(
    table: Table,
    data: any[],
    config: EthernetPortsTableConfig
  ): void {
    if (!data || data.length === 0) {
      const columnCount = this.calculateColumnCount(config);
      const message = 'No ethernet ports data available';
      this.addNoDataRow(table, columnCount, message);
      return;
    }

    for (const eth of data) {
      const rowData = [];
      let order = 0;

      // Frame column (optional)
      if (config.showFrameColumn) {
        const frameValue = config.safeValueFormatter ?
          config.safeValueFormatter(eth.frameId) : (eth.frameId || 'N/A');
        rowData.push({ order: order++, value: frameValue });
      }

      // Location column (always show)
      const locationValue = config.locationFormatter ?
        config.locationFormatter(eth) :
        (eth.location || eth.Location || 'Unknown');
      rowData.push({ order: order++, value: locationValue });

      // Port Number column (optional)
      if (config.showPortNumber) {
        // Extract port number from different possible sources
        let portNumber = eth.physicalConfig?.portNumber || eth.portNumber;

        // Try to extract from locationInfo
        if (!portNumber && eth.locationInfo) {
          portNumber = eth.locationInfo.portLetter || eth.locationInfo.port;
        }

        // Try to extract from location string (e.g., "ethernetPort_F1Pa" -> "Pa")
        if (!portNumber && eth.location) {
          const match = eth.location.match(/P([a-zA-Z0-9]+)$/);
          if (match) {
            portNumber = match[1];
          }
        }

        rowData.push({ order: order++, value: portNumber || 'N/A' });
      }

      // Standard ethernet port columns
      const ipv4Address = this.formatIPv4Address(eth.ipv4?.address || eth.ipv4Address);
      const macAddress = this.formatValue(eth.macAddress);

      // MAC Address and IPv4 Address (always present)
      rowData.push(
        { order: order++, value: config.safeValueFormatter ? config.safeValueFormatter(macAddress) : macAddress },
        { order: order++, value: ipv4Address }
      );

      // IPv4 Status/Assignment variants
      if (config.useIPv4Assignment) {
        // Library style: Assignment, Subnet, Gateway
        const ipv4Assignment = this.formatAssignmentValue(eth.ipv4Assignment || eth.ipv4?.assignment, eth.ipv4?.enabled);
        const ipv4Subnet = this.formatValue(eth.ipv4Subnet || eth.ipv4?.subnet);
        const ipv4Gateway = this.formatValue(eth.ipv4Gateway || eth.ipv4?.gateway);

        rowData.push(
          { order: order++, value: ipv4Assignment },
          { order: order++, value: ipv4Subnet },
          { order: order++, value: ipv4Gateway }
        );
      } else {
        // Frame style: Status, IPv6 Status, Gateway, Subnet
        const ipv4Status = this.formatIPv4Status(eth.ipv4);
        const ipv6Status = this.formatIPv6Status(eth.ipv6);
        const gateway = this.formatValue(eth.ipv4?.gateway || eth.ipv4Gateway);
        const subnet = this.formatValue(eth.ipv4?.subnet || eth.ipv4Subnet);

        rowData.push(
          { order: order++, value: ipv4Status },
          { order: order++, value: ipv6Status },
          { order: order++, value: gateway },
          { order: order++, value: subnet }
        );
      }

      // IPv6 Address (library style only)
      if (config.showIPv6Address) {
        const ipv6Address = this.formatIPv6Address(eth.ipv6Address || eth.ipv6?.address);
        rowData.push({ order: order++, value: ipv6Address });
      }

      // Timestamp column (optional)
      if (config.showTimestamp) {
        const timestamp = this.dateToTimestamp(eth.timestamp);
        rowData.push({ order: order++, value: timestamp });
      }

      table.addRow(rowData);
    }
  }

  /**
   * Complete ethernet ports table creation (create + populate)
   */
  static createCompleteEthernetPortsTable(
    data: any[],
    config: EthernetPortsTableConfig
  ): Table {
    const table = this.createEthernetPortsTable(data, config);
    this.populateEthernetPortsTable(table, data, config);
    return table;
  }

  // ===============================
  // UTILITY METHODS
  // ===============================

  /**
   * Format IPv4 status from different possible formats
   */
  private static formatIPv4Status(ipv4: any): string {
    if (!ipv4) return 'N/A';
    if (typeof ipv4.enabled === 'boolean') {
      return ipv4.enabled ? 'Enabled' : 'Disabled';
    }
    if (ipv4.assignment) {
      return ipv4.assignment; // e.g., "DHCP", "Static"
    }
    return 'N/A';
  }

  /**
   * Format IPv6 status from different possible formats
   */
  private static formatIPv6Status(ipv6: any): string {
    if (!ipv6) return 'N/A';
    if (typeof ipv6.enabled === 'boolean') {
      return ipv6.enabled ? 'Enabled' : 'Disabled';
    }
    if (ipv6.address) {
      return 'Enabled'; // If there's an address, assume enabled
    }
    return 'Disabled';
  }

  /**
   * Convert date string to timestamp
   */
  private static dateToTimestamp(date: string | undefined): number | null {
    if (!date) return null;
    try {
      return new Date(date).getTime() / 1000;
    } catch (error) {
      return null;
    }
  }

  /**
   * Calculate column count based on configuration
   */
  private static calculateColumnCount(config: EthernetPortsTableConfig): number {
    let count = 3; // Base columns: Location, MAC, IPv4 Addr

    if (config.showFrameColumn) count++;
    if (config.showPortNumber) count++;

    if (config.useIPv4Assignment) {
      count += 3; // Assignment, Subnet, Gateway
    } else {
      count += 4; // Status, IPv6 Status, Gateway, Subnet
    }

    if (config.showIPv6Address) count++;
    if (config.showTimestamp) count++;

    return count;
  }

  /**
   * Add no data row to table
   */
  private static addNoDataRow(table: Table, columnCount: number, message: string): void {
    const row = [{ order: 0, value: message }];
    for (let i = 1; i < columnCount; i++) {
      row.push({ order: i, value: '-' });
    }
    table.addRow(row);
  }

  /**
   * Format location information into user-friendly text
   * Unified location formatter that works for both Frame and Library contexts
   */
  static formatLocationInfo(item: any): string {
    // Try to get locationInfo from different possible paths
    const locationInfo = item.locationInfo || item.physicalConfig?.locationInfo;

    if (!locationInfo) {
      return item.location || item.Location || 'Unknown';
    }

    // Format based on the type of location
    if (locationInfo.column !== undefined && locationInfo.row !== undefined) {
      // For slots and drives: "Frame 1, Column 3, Row 1"
      const frame = locationInfo.frame || `Frame ${locationInfo.frameNumber}`;
      const column = `Column ${locationInfo.column}`;
      const row = `Row ${locationInfo.row}`;
      const tier = locationInfo.tier ? `, Tier ${locationInfo.tier}` : '';
      return `${frame}, ${column}, ${row}${tier}`;
    } else if (locationInfo.port || locationInfo.portLetter) {
      // For ethernet/FC ports: "Frame 1, Port A"
      const frame = locationInfo.frame || `Frame ${locationInfo.frameNumber}`;
      const port = locationInfo.port || `Port ${locationInfo.portLetter}`;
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
      return locationInfo.frame || `Frame ${locationInfo.frameNumber}` || item.location || item.Location || 'Unknown';
    }
  }

  /**
   * Safe value formatter with fallback
   */
  static getSafeValue(value: any): string {
    if (value === null || value === undefined || value === '') {
      return 'N/A';
    }
    return String(value);
  }

  /**
   * Format value handling special cases like "disabled"
   */
  private static formatValue(value: any): string {
    if (value === null || value === undefined || value === '') {
      return 'N/A';
    }
    if (typeof value === 'string' && value.toLowerCase() === 'disabled') {
      return 'Disabled';
    }
    return String(value);
  }

  /**
   * Format IPv4 address specifically - don't show "disabled" or placeholders
   */
  private static formatIPv4Address(value: any): string {
    if (value === null || value === undefined || value === '') {
      return 'N/A';
    }
    if (typeof value === 'string') {
      const lowerValue = value.toLowerCase();
      // Handle disabled/placeholder values
      if (lowerValue === 'disabled' || value === 'IP-Address') {
        return 'N/A';
      }
      // Check if it looks like a real IP address (contains dots and numbers)
      if (/^\d+\.\d+\.\d+\.\d+$/.test(value)) {
        return value;
      }
      // Other string values that aren't real IPs
      return 'N/A';
    }
    return String(value);
  }

  /**
   * Format assignment value based on enabled state
   */
  private static formatAssignmentValue(assignment: any, enabled?: boolean): string {
    if (assignment === null || assignment === undefined || assignment === '') {
      return enabled === false ? 'Disabled' : 'N/A';
    }
    if (typeof assignment === 'string' && assignment.toLowerCase() === 'disabled') {
      return 'Disabled';
    }
    if (enabled === false) {
      return 'Disabled';
    }
    return String(assignment);
  }

  /**
   * Format IPv6 address specifically - don't show "disabled" or placeholders
   */
  private static formatIPv6Address(value: any): string {
    if (value === null || value === undefined || value === '') {
      return 'N/A';
    }
    if (typeof value === 'string') {
      const lowerValue = value.toLowerCase();
      // Handle disabled values
      if (lowerValue === 'disabled') {
        return 'N/A';
      }
      // Check if it looks like a real IPv6 address (contains colons)
      if (value.includes(':') && /^[0-9a-fA-F:]+$/.test(value)) {
        return value;
      }
      // Other string values that aren't real IPv6 addresses
      return 'N/A';
    }
    return String(value);
  }
}