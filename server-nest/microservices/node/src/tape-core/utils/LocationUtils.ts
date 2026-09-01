/**
 * Location Utilities for Tape Libraries
 * Centralized functionality for parsing location information across different tape library components
 */

export interface LocationInfo {
  frame: string;
  frameNumber: number | null;
  column?: number | null;
  row?: number | null;
  tier?: number | null;
  port?: string | null;
  portNumber?: number | null;
  portLetter?: string | null;
  powerSupply?: string | null;
  ioUnit?: string | null;
}

/**
 * Location utilities class for tape library components
 */
export class LocationUtils {

  /**
   * Extract frame ID from location string
   */
  static extractFrameFromLocation(location: string): string {
    const match = location.match(/F(\d+)/);
    return match ? `F${match[1]}` : '';
  }

  /**
   * Parse location information for slots
   */
  static parseSlotLocation(location: string): LocationInfo {
    const frameMatch = location.match(/F(\d+)/);
    const columnMatch = location.match(/C(\d+)/);
    const rowMatch = location.match(/R(\d+)/);
    const tierMatch = location.match(/T(\d+)/);

    return {
      frame: frameMatch ? `Frame ${frameMatch[1]}` : 'Unknown',
      frameNumber: frameMatch ? parseInt(frameMatch[1]) : null,
      column: columnMatch ? parseInt(columnMatch[1]) : null,
      row: rowMatch ? parseInt(rowMatch[1]) : null,
      tier: tierMatch ? parseInt(tierMatch[1]) : null
    };
  }

  /**
   * Parse location information for drives
   */
  static parseDriveLocation(location: string): LocationInfo {
    const frameMatch = location.match(/F(\d+)/);
    const columnMatch = location.match(/C(\d+)/);
    const rowMatch = location.match(/R(\d+)/);

    return {
      frame: frameMatch ? `Frame ${frameMatch[1]}` : 'Unknown',
      frameNumber: frameMatch ? parseInt(frameMatch[1]) : null,
      column: columnMatch ? parseInt(columnMatch[1]) : null,
      row: rowMatch ? parseInt(rowMatch[1]) : null
    };
  }

  /**
   * Parse location information for ethernet ports
   */
  static parseEthernetPortLocation(location: string): LocationInfo {
    const frameMatch = location.match(/F(\d+)/);
    const portMatch = location.match(/P([ab])/);

    return {
      frame: frameMatch ? `Frame ${frameMatch[1]}` : 'Unknown',
      frameNumber: frameMatch ? parseInt(frameMatch[1]) : null,
      port: portMatch ? `Port ${portMatch[1].toUpperCase()}` : 'Unknown',
      portLetter: portMatch ? portMatch[1].toUpperCase() : null
    };
  }

  /**
   * Parse location information for FC ports
   */
  static parseFCPortLocation(location: string): LocationInfo {
    const frameMatch = location.match(/F(\d+)/);
    const columnMatch = location.match(/C(\d+)/);
    const rowMatch = location.match(/R(\d+)/);
    const portMatch = location.match(/P(\d+)/);

    return {
      frame: frameMatch ? `Frame ${frameMatch[1]}` : 'Unknown',
      frameNumber: frameMatch ? parseInt(frameMatch[1]) : null,
      column: columnMatch ? parseInt(columnMatch[1]) : null,
      row: rowMatch ? parseInt(rowMatch[1]) : null,
      port: portMatch ? `Port ${portMatch[1]}` : 'Unknown',
      portNumber: portMatch ? parseInt(portMatch[1]) : null
    };
  }

  /**
   * Parse location information for SAS ports
   */
  static parseSASPortLocation(location: string): LocationInfo {
    const frameMatch = location.match(/F(\d+)/);
    const columnMatch = location.match(/C(\d+)/);
    const rowMatch = location.match(/R(\d+)/);
    const portMatch = location.match(/P(\d+)/);

    return {
      frame: frameMatch ? `Frame ${frameMatch[1]}` : 'Unknown',
      frameNumber: frameMatch ? parseInt(frameMatch[1]) : null,
      column: columnMatch ? parseInt(columnMatch[1]) : null,
      row: rowMatch ? parseInt(rowMatch[1]) : null,
      port: portMatch ? `Port ${portMatch[1]}` : 'Unknown',
      portNumber: portMatch ? parseInt(portMatch[1]) : null
    };
  }

  /**
   * Parse location information for power supplies
   */
  static parsePowerSupplyLocation(location: string): LocationInfo {
    const frameMatch = location.match(/F(\d+)/);
    const powerSupplyMatch = location.match(/PS([ab])/);

    return {
      frame: frameMatch ? `Frame ${frameMatch[1]}` : 'Unknown',
      frameNumber: frameMatch ? parseInt(frameMatch[1]) : null,
      powerSupply: powerSupplyMatch ? `Power Supply ${powerSupplyMatch[1].toUpperCase()}` : 'Unknown',
      portLetter: powerSupplyMatch ? powerSupplyMatch[1].toUpperCase() : null
    };
  }

  /**
   * Parse location information for IO stations
   */
  static parseIOStationLocation(location: string): LocationInfo {
    const frameMatch = location.match(/F(\d+)/);
    const ioMatch = location.match(/IO([a-z])/);

    return {
      frame: frameMatch ? `Frame ${frameMatch[1]}` : 'Unknown',
      frameNumber: frameMatch ? parseInt(frameMatch[1]) : null,
      ioUnit: ioMatch ? `IO Unit ${ioMatch[1].toUpperCase()}` : 'Unknown',
      portLetter: ioMatch ? ioMatch[1].toUpperCase() : null
    };
  }

  /**
   * Parse location information for cartridges (slots)
   */
  static parseCartridgeLocation(location: string): LocationInfo {
    return this.parseSlotLocation(location);
  }

  /**
   * Get human-readable location description
   */
  static getLocationDescription(location: string, componentType: string): string {
    const info = this.parseLocationByType(location, componentType);
    const parts: string[] = [];

    if (info.frame !== 'Unknown') parts.push(info.frame);
    if (info.column !== null && info.column !== undefined) parts.push(`Column ${info.column}`);
    if (info.row !== null && info.row !== undefined) parts.push(`Row ${info.row}`);
    if (info.tier !== null && info.tier !== undefined) parts.push(`Tier ${info.tier}`);
    if (info.port) parts.push(info.port);
    if (info.powerSupply) parts.push(info.powerSupply);
    if (info.ioUnit) parts.push(info.ioUnit);

    return parts.length > 0 ? parts.join(', ') : location;
  }

  /**
   * Parse location by component type
   */
  static parseLocationByType(location: string, componentType: string): LocationInfo {
    switch (componentType.toLowerCase()) {
      case 'slots':
      case 'cartridges':
      case 'data_cartridges':
      case 'cleaning_cartridges':
      case 'diagnostic_cartridges':
      case 'data_cartridges_unassigned':
        return this.parseSlotLocation(location);
      case 'drives':
        return this.parseDriveLocation(location);
      case 'ethernetports':
        return this.parseEthernetPortLocation(location);
      case 'fcports':
        return this.parseFCPortLocation(location);
      case 'sasports':
        return this.parseSASPortLocation(location);
      case 'powersupplies':
        return this.parsePowerSupplyLocation(location);
      case 'iostations':
        return this.parseIOStationLocation(location);
      default:
        return {
          frame: this.extractFrameFromLocation(location) || 'Unknown',
          frameNumber: null
        };
    }
  }
}