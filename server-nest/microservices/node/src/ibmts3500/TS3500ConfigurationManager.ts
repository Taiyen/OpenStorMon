/**
 * IBM TS3500 Configuration Manager
 * Generates configuration data output for TS3500 tape library
 * Configuration includes drives, FC ports, frames (with power supplies), I/O stations, accessors
 */

import { TS3500StatusMapper } from './TS3500StatusMapper';
import { UtilityFunctions } from '../ts-modules/UtilityFunctions';
import { TapeUtils } from '../tape-core/utils/TapeUtils';

export interface TS3500ConfigurationConfig {
  hostcfg_id: string;
  hw_type: string;
}

/**
 * TS3500 Configuration Manager
 * Processes SNMP data and generates configuration output
 */
export class TS3500ConfigurationManager {
  private config: TS3500ConfigurationConfig;

  constructor(config: TS3500ConfigurationConfig) {
    this.config = config;
  }

  /**
   * Generate complete configuration output
   * All configuration generation functions use safe fallbacks for missing data
   *
   * NOTE: storageLocations contains ALL media locations (slots, drives, I/E ports)
   * This data is ONLY in configuration, NOT in architecture (per user requirement)
   */
  public generateConfiguration(data: {
    library: any;
    frames: any[];
    drives: any[];
    fcPorts: any[];
    storageLocations: any[]; // ALL storage locations - only in config, not in architecture
    logicalLibraries: any[];
  }): Record<string, any> {
    const timestamp = Date.now();
    const result: Record<string, any> = {};

    // 1. Library Level Configuration
    result[this.config.hostcfg_id] = this.generateLibraryConfig(data.library || {}, timestamp);

    // 2. Drives Configuration
    for (const drive of data.drives || []) {
      if (!drive || !drive.name) continue; // Skip invalid drives

      const driveId = `${this.config.hostcfg_id}_drive_${TapeUtils.sanitizeItemId(drive.name)}`;
      result[driveId] = this.generateDriveConfig(drive, timestamp);

      // 2a. Drive FC Ports Configuration (drive-level FC ports)
      // Only create if drive has FC ports with WWPNs (LTO drives)
      if (drive.fcPorts && Array.isArray(drive.fcPorts) && drive.fcPorts.length > 0) {
        for (const port of drive.fcPorts) {
          if (port && port.wwpn) {
            const portId = `${this.config.hostcfg_id}_fcport_${TapeUtils.sanitizeItemId(drive.name)}_Port${port.portNumber}`;
            result[portId] = this.generateDriveFCPortConfig(drive, port, timestamp);
          }
        }
      }
    }

    // 3. Library-level FC Ports - DISABLED (duplicates drive-level FC ports)
    // Library-level SNIA FC Port table (.14851.3.1.15.2.1) returns the same WWPNs
    // as drive-level FC ports, creating duplicate entries in configuration.
    // Drive-level FC ports (from .2.6.257.1.5.2.1 + media access device table)
    // provide more complete information (state, speed, topology).
    // See git history for original generateLibraryFCPortConfig() implementation.

    // 4. Frames Configuration (includes power supply status)
    for (const frame of data.frames || []) {
      if (!frame || !frame.frameId) continue;

      const frameId = `${this.config.hostcfg_id}_frame_${frame.frameId}`;
      result[frameId] = this.generateFrameConfig(frame, timestamp);

      // 4a. Power Supplies Configuration (from frame data)
      // Only create if power supply is installed (status >= 2: 1=notInstalled, 2=ok, 3=notOk)
      if (frame.ps1StatusRaw && frame.ps1StatusRaw >= 2 && frame.ps1Status !== 'notInstalled' && frame.ps1Status !== 'unknown') {
        const ps1Id = `${this.config.hostcfg_id}_powerSupply_${frame.frameId}PSa`;
        result[ps1Id] = this.generatePowerSupplyConfig(frame, 'A', frame.ps1Status, frame.ps1StatusRaw, timestamp);
      }
      if (frame.ps2StatusRaw && frame.ps2StatusRaw >= 2 && frame.ps2Status !== 'notInstalled' && frame.ps2Status !== 'unknown') {
        const ps2Id = `${this.config.hostcfg_id}_powerSupply_${frame.frameId}PSb`;
        result[ps2Id] = this.generatePowerSupplyConfig(frame, 'B', frame.ps2Status, frame.ps2StatusRaw, timestamp);
      }
    }

    // 5. Storage Media Locations - DISABLED (heavy walk replaced by GETBULK + scalars)
    // Summary comes from SNIA scalars (totalLocations, mediaCount) already in library config
    // Drive media detection comes from GETBULK in drive config (mediaLoaded, loadedBarcode)
    // Original per-slot walk code commented out - see git history for full implementation
    // if (data.storageLocations && data.storageLocations.length > 0) {
    //   const locationSummary = this.generateStorageLocationSummary(data.storageLocations, timestamp);
    //   Object.assign(result[this.config.hostcfg_id], locationSummary);
    //   for (const location of data.storageLocations) { ... }
    // }

    // 6. Logical Libraries (Partitions) Configuration
    // NOTE: In TS3500, changerDevices represent logical libraries (partitions)
    // Each partition includes medium changer operational status
    for (const logLib of data.logicalLibraries || []) {
      if (!logLib || logLib.index == null) continue;
      const logLibId = `${this.config.hostcfg_id}_loglib_${logLib.index}`;
      result[logLibId] = this.generateLogicalLibraryConfig(logLib, timestamp);
    }

    return result;
  }

  /**
   * Generate library-level configuration
   * Uses safe fallbacks for all properties
   */
  private generateLibraryConfig(library: any, timestamp: number): any {
    const totalSlots = library.totalSlots || 0;
    const occupiedSlots = library.occupiedSlots || 0;

    return {
      timestamp: new Date(timestamp).toISOString(),
      type: 'tape_library',

      // Basic identification
      model: library.model || 'TS3500',
      serialNumber: library.serialNumber || 'Unknown',
      firmwareVersion: library.firmwareVersion || 'Unknown',
      location: library.location || '',

      // SNIA Product Group info (.14851.3.1.3)
      productName: library.productName || '',
      productId: library.productId || '',
      productVendor: library.productVendor || '',
      productVersion: library.productVersion || '',
      productElementName: library.productElementName || '',

      // Status
      status: TS3500StatusMapper.mapOperationalStatus(library.statusRaw),
      statusRaw: library.statusRaw ?? 2,

      // Frames/Chassis
      frameCount: library.frameCount || 0,
      logicalLibraries: library.logicalLibraries || 0,

      // Storage Slots
      totalSlots: totalSlots,
      occupiedSlots: occupiedSlots,
      availableSlots: library.availableSlots || totalSlots,
      slotUsagePercent: totalSlots > 0
        ? Math.round((occupiedSlots / totalSlots) * 100)
        : 0,

      // Drives (capacity vs installed)
      driveSlotCapacity: library.driveSlotCapacity || 0,
      installedDrives: library.installedDrives || 0,
      emptyDriveSlots: library.emptyDriveSlots || 0,

      // Import/Export Stations
      ieStationCapacity: library.ieStationCapacity || 0,

      // Robots
      robotCount: library.robotCount || 0,

      // Media (from SNIA scalars - no table walk needed)
      mediaCount: library.mediaCount || 0,
      totalLocations: library.totalLocations || 0,

      // Features
      vioEnabled: library.vioEnabled || false,
      encryptionLicensed: library.encryptionLicensed || false,
      pathFailoverLicensed: library.pathFailoverLicensed || false
    };
  }

  /**
   * Generate drive configuration
   * Uses safe fallbacks for all properties
   */
  private generateDriveConfig(drive: any, timestamp: number): any {
    return {
      timestamp: new Date(timestamp).toISOString(),
      type: 'tape_drive',

      // Identification
      name: drive.name || 'Unknown',
      index: drive.index ?? 0,
      elementAddress: drive.elementAddress ?? 0,
      serialNumber: drive.serialNumber || '',
      wwn: drive.wwn || '',

      // Drive type
      driveType: drive.type || 'Unknown',
      driveTypeRaw: drive.typeRaw ?? 0,

      // Status
      status: TS3500StatusMapper.mapOperationalStatus(drive.statusRaw),
      statusRaw: drive.statusRaw ?? 2,

      // Health status (SNIA MIB)
      healthStatus: TS3500StatusMapper.mapOperationalStatus(drive.healthStatusRaw),
      healthStatusRaw: drive.healthStatusRaw ?? 2,

      // Media/Cartridge status (from GETBULK on storageMediaLocation for drive positions)
      hasCartridge: drive.mediaLoaded === true ? 'yes' : (drive.mediaLoaded === false ? 'no' : 'unknown'),
      loadedBarcode: drive.loadedBarcode || '',

      // SNIA Media Access Device properties
      objectType: drive.objectType ?? 3, // 3=tapeDrive
      availability: drive.availability ?? 0,

      // Maintenance
      needsCleaning: drive.needsCleaning ? 'yes' : 'no',
      mountCount: drive.mountCount || 0,
      powerOnHours: drive.powerOnHours || 0,
      totalPowerOnHours: drive.totalPowerOnHours || 0,

      // Location
      frameNumber: drive.frameNumber || 0,
      rowNumber: drive.rowNumber || 0,
      locationTag: drive.locationTag || '',

      // FC Ports count
      fcPortCount: (drive.fcPorts && Array.isArray(drive.fcPorts)) ? drive.fcPorts.length : 0
    };
  }

  /**
   * DISABLED: Generate library-level FC port configuration (SNIA FC Port table)
   * These library-level FC ports (.14851.3.1.15.2.1) duplicate drive-level FC ports.
   * Same WWPNs, but less information (no state, speed, topology).
   * Kept for reference only - see git history for usage.
   */
  // private generateLibraryFCPortConfig(fcPort: any, timestamp: number): any {
  //   return {
  //     timestamp: new Date(timestamp).toISOString(),
  //     type: 'fc_port_library',
  //     
  //     // Identification
  //     name: fcPort.name || 'Unknown',
  //     index: fcPort.index ?? 0,
  //     deviceId: fcPort.deviceId || '',
  //     elementName: fcPort.elementName || '',
  //     caption: fcPort.caption || '',
  //     description: fcPort.description || '',
  //     wwpn: fcPort.wwpn || '',
  //     
  //     // Status
  //     operationalStatus: fcPort.operationalStatus || 'unknown',
  //     operationalStatusRaw: fcPort.operationalStatusRaw ?? 2,
  //     
  //     // Association
  //     scsiProtocolControllerIdx: fcPort.scsiProtocolControllerIdx ?? 0
  //   };
  // }

  /**
   * Generate drive-level FC port configuration
   * Uses safe fallbacks for all properties
   */
  private generateDriveFCPortConfig(drive: any, port: any, timestamp: number): any {
    return {
      timestamp: new Date(timestamp).toISOString(),
      type: 'fc_port_drive',

      // Port identification
      portNumber: port.portNumber ?? 0,
      wwpn: port.wwpn || '',

      // Associated drive info
      driveName: drive.name || 'Unknown',
      driveIndex: drive.index ?? 0,
      driveSerialNumber: drive.serialNumber || '',
      driveWWN: drive.wwn || '',

      // Port status
      state: port.state || 'unknown',
      stateRaw: port.stateRaw ?? 0,
      speed: port.speed ?? 0,
      speedRaw: port.speedRaw ?? 0,
      topology: port.topology || 'unknown',
      topologyRaw: port.topologyRaw ?? 0
    };
  }

  /**
   * Generate frame configuration (includes power supply status)
   * Uses safe fallbacks for all properties
   */
  private generateFrameConfig(frame: any, timestamp: number): any {
    return {
      timestamp: new Date(timestamp).toISOString(),
      type: 'frame',

      // Identification
      frameId: frame.frameId || 'Unknown',
      name: frame.name || 'Unknown',
      serialNumber: frame.serialNumber || '',

      // Status
      operationalStatus: frame.operationalStatus || 'unknown',
      operationalStatusRaw: frame.operationalStatusRaw ?? 2,

      // Slot range
      slotStart: frame.slotStart || 0,
      slotEnd: frame.slotEnd || 0,

      // Power supplies
      powerSupply1Status: frame.ps1Status || 'unknown',
      powerSupply1StatusRaw: frame.ps1StatusRaw ?? 0,
      powerSupply2Status: frame.ps2Status || 'unknown',
      powerSupply2StatusRaw: frame.ps2StatusRaw ?? 0,

      // Extended properties (may not be available on all devices)
      groupWWNN: frame.groupWWNN || '',
      frameType: frame.type || 'unknown',
      ethernetIP: frame.ethernetIP || ''
    };
  }

  /**
   * Generate power supply configuration
   * Uses safe fallbacks for all properties
   */
  private generatePowerSupplyConfig(frame: any, psLabel: string, status: string, statusRaw: number, timestamp: number): any {
    return {
      timestamp: new Date(timestamp).toISOString(),
      type: 'power_supply',

      // Location
      frameId: frame.frameId || 'Unknown',
      frameName: frame.name || 'Unknown',
      powerSupplyLabel: psLabel,

      // Status
      status: status || 'unknown',
      statusRaw: statusRaw ?? 0
    };
  }

  // DISABLED: Storage location summary and per-location config generation
  // Replaced by SNIA scalars (totalLocations, mediaCount) in library config
  // and GETBULK drive media detection in drive config.
  // See git history for original generateStorageLocationSummary() and generateStorageLocationConfig().
  //
  // private generateStorageLocationSummary(locations: any[], timestamp: number): Record<string, any> { ... }
  // public generateStorageLocationConfig(location: any, timestamp: number): any { ... }

  /**
   * Generate logical library (partition) configuration
   * Uses safe fallbacks for all properties
   */
  private generateLogicalLibraryConfig(logLib: any, timestamp: number): any {
    // Format deviceId (WWN)
    const formattedDeviceId = UtilityFunctions.formatWWN(logLib.deviceId);

    return {
      timestamp: new Date(timestamp).toISOString(),
      type: 'logical_library',

      // Identification
      name: logLib.name || 'Unknown',
      fullName: logLib.fullName || '',
      index: logLib.index ?? 0,
      deviceId: formattedDeviceId || '',

      // Resource allocation
      allocatedDrives: logLib.allocatedDrives || 0,
      allocatedCartridges: logLib.allocatedCartridges || 0,
      description: logLib.description || '',

      // Status
      operationalStatus: logLib.operationalStatus || 'unknown',
      operationalStatusRaw: logLib.operationalStatusRaw ?? 2,
      availability: logLib.availabilityStatus || 'unknown',
      availabilityRaw: logLib.availability ?? 0,

      // Features
      mediaFlipSupported: logLib.mediaFlipSupported ? 'yes' : 'no'
    };
  }

}

