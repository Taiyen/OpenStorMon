/**
 * IBM TS3500 Architecture Builder
 * Builds hierarchical multi-frame architecture for TS3500 tape library
 * Similar to TS4500 with Logical Libraries from SNIA changerDevice
 */

import { UtilityFunctions } from '../ts-modules/UtilityFunctions';
import { TapeUtils } from '../tape-core/utils/TapeUtils';

export interface TS3500ArchitectureConfig {
  hostcfg_id: string;
  hostalias: string;
  hw_type: string;
}

export interface ArchitectureItem {
  hostcfg_id: string;
  hw_type: string;
  item_id: string;
  label: string;
  parents: string[];
  subsystem: string;
  wwn?: string;
  target_wwn?: string;
}

/**
 * TS3500 Architecture Builder
 * Builds flat array architecture similar to TS4500 format
 */
export class TS3500ArchitectureBuilder {
  private config: TS3500ArchitectureConfig;
  private architecture: ArchitectureItem[] = [];

  constructor(config: TS3500ArchitectureConfig) {
    this.config = config;
  }

  /**
   * Build complete architecture from collected data
   *
   * NOTE: Storage locations (slots, media) are NOT included in architecture
   * They are only in configuration (per user requirement)
   */
  public build(data: {
    library: any;
    frames: any[];
    drives: any[];
    fcPorts: any[];
    logicalLibraries: any[];
  }): ArchitectureItem[] {
    this.architecture = [];

    // 1. Device Root
    this.buildDeviceRoot();

    // 2. Library Group
    this.buildLibraryGroup();

    // 3. Frames Group and Individual Frames
    this.buildFramesGroup(data.frames);

    // 4. Logical Libraries (Partitions) Group
    // NOTE: Must be built BEFORE drives so drives can reference logicallibraries group
    // In TS3500, changerDevices represent logical libraries (partitions)
    // Physical medium changers (robots) are internal and not separately exposed
    this.buildLogicalLibrariesGroup(data.logicalLibraries);

    // 5. Drives Group and Individual Drives
    // Pass frames and logicalLibraries for existence validation
    this.buildDrivesGroup(data.drives, data.frames, data.logicalLibraries);

    // 6. FC Ports Group container (individual ports are created per drive in buildDrivesGroup)
    this.buildFCPortsGroup();

    // 7. Power Supplies Group (from frames data)
    this.buildPowerSuppliesGroup(data.frames);

    return this.architecture;
  }

  /**
   * Build device root item
   */
  private buildDeviceRoot(): void {
    this.architecture.push({
      hostcfg_id: this.config.hostcfg_id,
      hw_type: this.config.hw_type,
      item_id: this.config.hostcfg_id,
      label: this.config.hostalias,
      parents: [],
      subsystem: 'device'
    });
  }

  /**
   * Build library group
   */
  private buildLibraryGroup(): void {
    const libraryGroupId = `library_${this.config.hostcfg_id}_id`;
    this.architecture.push({
      hostcfg_id: this.config.hostcfg_id,
      hw_type: this.config.hw_type,
      item_id: libraryGroupId,
      label: 'Library',
      parents: [this.config.hostcfg_id],
      subsystem: 'library'
    });
  }

  /**
   * Build frames group and individual frames
   * Uses safe fallbacks for frame identification
   */
  private buildFramesGroup(frames: any[]): void {
    const framesGroupId = `frames_${this.config.hostcfg_id}_id`;
    const libraryGroupId = `library_${this.config.hostcfg_id}_id`;

    // Frames Group
    this.architecture.push({
      hostcfg_id: this.config.hostcfg_id,
      hw_type: this.config.hw_type,
      item_id: framesGroupId,
      label: 'Frames',
      parents: [this.config.hostcfg_id],
      subsystem: 'frames'
    });

    // Individual Frames
    for (const frame of frames) {
      if (!frame || !frame.frameId) continue; // Skip invalid frames

      const frameItemId = `${this.config.hostcfg_id}_frame_${frame.frameId}`;
      const frameLabel = frame.name || `Frame ${frame.frameId}`;

      this.architecture.push({
        hostcfg_id: this.config.hostcfg_id,
        hw_type: this.config.hw_type,
        item_id: frameItemId,
        label: frameLabel,
        parents: [
          this.config.hostcfg_id,
          libraryGroupId,
          framesGroupId
        ],
        subsystem: 'frame'
      });
    }
  }

  /**
   * Build drives group and individual drives
   * Handles drives with and without FC ports gracefully
   * Validates frame and logical library existence before adding parent references
   */
  private buildDrivesGroup(drives: any[], frames: any[], logicalLibraries: any[]): void {
    const drivesGroupId = `drives_${this.config.hostcfg_id}_id`;
    const libraryGroupId = `library_${this.config.hostcfg_id}_id`;
    const framesGroupId = `frames_${this.config.hostcfg_id}_id`;

    // Drives Group
    this.architecture.push({
      hostcfg_id: this.config.hostcfg_id,
      hw_type: this.config.hw_type,
      item_id: drivesGroupId,
      label: 'Drives',
      parents: [this.config.hostcfg_id],
      subsystem: 'drives'
    });

    // Build frame lookup map for fast existence check
    const frameMap = new Map<string, any>();
    for (const frame of frames) {
      if (frame && frame.frameId) {
        frameMap.set(frame.frameId, frame);
      }
      // Also check frame.index if frameId is missing
      if (frame && frame.index != null) {
        frameMap.set(`Frame-${frame.index}`, frame);
      }
    }

    // Build logical library lookup map for fast existence check
    const logLibMap = new Map<number, any>();
    for (const logLib of logicalLibraries) {
      if (logLib && logLib.index != null) {
        logLibMap.set(logLib.index, logLib);
      }
    }

    // Individual Drives
    for (const drive of drives) {
      if (!drive || !drive.name) continue; // Skip invalid drives

      const driveItemId = `${this.config.hostcfg_id}_drive_${TapeUtils.sanitizeItemId(drive.name)}`;

      // Build parents list - include frameItemId ONLY if frame actually exists
      const parents = [
        this.config.hostcfg_id,
        drivesGroupId,
        libraryGroupId,
        framesGroupId
      ];

      let frameItemId: string | null = null;
      // Check both frameId and frameNumber (frameNumber comes from location data)
      const frameIdentifier = drive.frameId || (drive.frameNumber ? `Frame-${drive.frameNumber}` : null);
      if (frameIdentifier && frameMap.has(frameIdentifier)) {
        // Frame exists - add to parents
        frameItemId = `${this.config.hostcfg_id}_frame_${frameIdentifier}`;
        parents.push(frameItemId);
      }

      // Add logical library to parents ONLY if it actually exists
      let logicalLibraryId: string | null = null;
      if (drive.logicalLibrary && drive.logicalLibrary > 0 && logLibMap.has(drive.logicalLibrary)) {
        // Logical library exists - add to parents
        logicalLibraryId = `${this.config.hostcfg_id}_loglib_${drive.logicalLibrary}`;
        parents.push(`logicallibraries_${this.config.hostcfg_id}_id`);
        parents.push(logicalLibraryId);
      }

      // Format WWN
      const formattedWWN = UtilityFunctions.formatWWN(drive.wwn);

      // Drive architecture item
      // Drive uses wwn (WWN of the drive itself), FC ports use target_wwn (WWPN of the port)
      // This establishes the WWN topology: LogicalLibrary WWN -> Drive WWN -> FC Port target_wwn
      const archItem: ArchitectureItem = {
        hostcfg_id: this.config.hostcfg_id,
        hw_type: this.config.hw_type,
        item_id: driveItemId,
        label: drive.name,
        parents: parents,
        subsystem: 'drive'
      };

      // Drive always uses wwn (WWN of the drive itself)
      // FC Ports connected to drive use target_wwn (WWPN of the port)
      if (formattedWWN) {
        archItem.wwn = formattedWWN;
      }

      this.architecture.push(archItem);

      // Build FC ports for this drive (drive-level FC ports)
      this.buildDriveFCPorts(drive, driveItemId, frameItemId, libraryGroupId, framesGroupId, drivesGroupId);
    }
  }

  /**
   * Build FC ports for a specific drive (drive-level ports)
   * Similar to TS4500 approach - ports connected to drives use target_wwn
   * Only creates FC ports if drive has FC port data with WWPNs (LTO drives)
   */
  private buildDriveFCPorts(
    drive: any,
    driveItemId: string,
    frameItemId: string | null,
    libraryGroupId: string,
    framesGroupId: string,
    drivesGroupId: string
  ): void {
    const fcPortsGroupId = `fcports_${this.config.hostcfg_id}_id`;

    // Check if drive has FC ports data
    if (!drive || !drive.fcPorts || !Array.isArray(drive.fcPorts) || drive.fcPorts.length === 0) {
      return;
    }

    // Create FC port items for each port
    for (const port of drive.fcPorts) {
      // Skip invalid ports or ports without valid WWPN
      if (!port || typeof port.portNumber !== 'number' || !UtilityFunctions.isValidWWN(port.wwpn)) {
        continue;
      }

      const portItemId = `${this.config.hostcfg_id}_fcport_${TapeUtils.sanitizeItemId(drive.name)}_Port${port.portNumber}`;

      // Build parents list - include frameItemId only if it exists
      const parents = [
        this.config.hostcfg_id,
        libraryGroupId,
        framesGroupId
      ];

      if (frameItemId) {
        parents.push(frameItemId);
      }

      parents.push(fcPortsGroupId, drivesGroupId, driveItemId);

      this.architecture.push({
        hostcfg_id: this.config.hostcfg_id,
        hw_type: this.config.hw_type,
        item_id: portItemId,
        label: `${drive.name} Port ${port.portNumber}`,
        parents: parents,
        subsystem: 'fcport',
        target_wwn: port.wwpn // Use target_wwn for drive FC ports (similar to TS4500)
      });
    }
  }

  /**
   * Build FC Ports group container only.
   * Individual FC ports are created per-drive in buildDriveFCPorts().
   * Library-level SNIA FC ports are NOT created here because they duplicate
   * the drive-level FC ports (same WWPNs). The correct topology is:
   *   Drive (wwn) -> FC Port 0/1 (target_wwn)
   */
  private buildFCPortsGroup(): void {
    const fcPortsGroupId = `fcports_${this.config.hostcfg_id}_id`;

    // FC Ports group container - individual ports are children created per drive
    this.architecture.push({
      hostcfg_id: this.config.hostcfg_id,
      hw_type: this.config.hw_type,
      item_id: fcPortsGroupId,
      label: 'FC Ports',
      parents: [this.config.hostcfg_id],
      subsystem: 'fcports'
    });
  }

  /**
   * Build I/O Stations group
   */
  /**
   * NOTE: Storage locations (slots, I/E ports, media) are NOT included in architecture
   * They are only available in configuration JSON (per user requirement)
   * This keeps the architecture focused on hardware components (frames, drives, FC ports)
   */

  /**
   * Build logical libraries (partitions) group
   *
   * IMPORTANT: In TS3500 SNMP/SNIA terminology:
   * - changerDevice = Logical Library (partition with allocated resources)
   * - Each logical library has allocated drives and cartridge slots
   * - Operational status includes medium changer (robot) health
   * - Physical medium changers are internal and not separately exposed via SNMP
   */
  private buildLogicalLibrariesGroup(logicalLibraries: any[]): void {
    const logLibsGroupId = `logicallibraries_${this.config.hostcfg_id}_id`;
    const libraryGroupId = `library_${this.config.hostcfg_id}_id`;

    // Logical Libraries Group
    this.architecture.push({
      hostcfg_id: this.config.hostcfg_id,
      hw_type: this.config.hw_type,
      item_id: logLibsGroupId,
      label: 'Logical Libraries',
      parents: [this.config.hostcfg_id],
      subsystem: 'logicallibraries'
    });

    // Individual Logical Libraries
    for (const logLib of logicalLibraries) {
      if (!logLib || logLib.index == null) continue; // Skip invalid entries

      const logLibItemId = `${this.config.hostcfg_id}_loglib_${logLib.index}`;

    // NOTE: Logical library WWN/deviceId is NOT included in architecture
    // deviceId often duplicates drive WWNs and is not useful for topology
    // Logical libraries are identified by name and index instead

      this.architecture.push({
        hostcfg_id: this.config.hostcfg_id,
        hw_type: this.config.hw_type,
        item_id: logLibItemId,
        label: logLib.name || `LogicalLib-${logLib.index}`,
        parents: [
          this.config.hostcfg_id,
          libraryGroupId,
          logLibsGroupId
        ],
        subsystem: 'logicallibrary'
        // No WWN - logical libraries are virtual partitions, not physical components
      });
    }
  }

  /**
   * Build power supplies group from frames data
   * Only creates power supply items if they exist and are not 'notPresent'
   */
  private buildPowerSuppliesGroup(frames: any[]): void {
    const powerSuppliesGroupId = `powersupplies_${this.config.hostcfg_id}_id`;
    const framesGroupId = `frames_${this.config.hostcfg_id}_id`;

    // Power Supplies Group
    this.architecture.push({
      hostcfg_id: this.config.hostcfg_id,
      hw_type: this.config.hw_type,
      item_id: powerSuppliesGroupId,
      label: 'Power Supplies',
      parents: [this.config.hostcfg_id],
      subsystem: 'powersupplies'
    });

    // Individual Power Supplies per frame
    for (const frame of frames) {
      if (!frame || !frame.frameId) continue; // Skip invalid frames

      const frameItemId = `${this.config.hostcfg_id}_frame_${frame.frameId}`;
      const frameLabel = frame.name || frame.frameId;

      // Power Supply 1 - create only if installed (status >= 2: 1=notInstalled, 2=ok, 3=notOk)
      if (frame.ps1StatusRaw && frame.ps1StatusRaw >= 2 &&
        frame.ps1Status !== 'notInstalled' && frame.ps1Status !== 'unknown') {
        const ps1ItemId = `${this.config.hostcfg_id}_powerSupply_${frame.frameId}PSa`;
        this.architecture.push({
          hostcfg_id: this.config.hostcfg_id,
          hw_type: this.config.hw_type,
          item_id: ps1ItemId,
          label: `${frameLabel} Power Supply A`,
          parents: [
            this.config.hostcfg_id,
            powerSuppliesGroupId,
            framesGroupId,
            frameItemId
          ],
          subsystem: 'powersupply'
        });
      }

      // Power Supply 2 - create only if installed (status >= 2: 1=notInstalled, 2=ok, 3=notOk)
      if (frame.ps2StatusRaw && frame.ps2StatusRaw >= 2 &&
        frame.ps2Status !== 'notInstalled' && frame.ps2Status !== 'unknown') {
        const ps2ItemId = `${this.config.hostcfg_id}_powerSupply_${frame.frameId}PSb`;
        this.architecture.push({
          hostcfg_id: this.config.hostcfg_id,
          hw_type: this.config.hw_type,
          item_id: ps2ItemId,
          label: `${frameLabel} Power Supply B`,
          parents: [
            this.config.hostcfg_id,
            powerSuppliesGroupId,
            framesGroupId,
            frameItemId
          ],
          subsystem: 'powersupply'
        });
      }
    }
  }
}

