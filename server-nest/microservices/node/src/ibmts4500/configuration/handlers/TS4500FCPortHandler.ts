
import { BaseComponentHandler, TapeLibraryData, TapeComponentType, TapeArchitectureItem } from '../../../tape-core';
import { HealthStatusItem } from '../../../tape-core/base/ComponentHandler';
import { LocationUtils } from '../../../tape-core/utils/LocationUtils';
import { UtilityFunctions } from '../../../ts-modules/UtilityFunctions';

export class TS4500FCPortHandler extends BaseComponentHandler {
  public readonly componentType: TapeComponentType = 'fcports';
  private additionalData: any;

  constructor(additionalData?: any) {
    super();
    this.additionalData = additionalData || {};
  }

  public setAdditionalData(additionalData: any): void {
    this.additionalData = additionalData;
  }

  public validateData(data: TapeLibraryData): boolean {
    return super.validateData(data) &&
      this.additionalData.fcPorts &&
      Array.isArray(this.additionalData.fcPorts);
  }

  public processComponent(data: TapeLibraryData, hostcfgId: string, timestamp: number): Record<string, any> {
    const result: Record<string, any> = {};
    const fcPorts = this.additionalData.fcPorts || [];
    const logicalLibraries = this.additionalData?.logicalLibraries || [];

    // Create mapping for logical libraries
    const logicalLibraryMapping = this.createLogicalLibraryMapping(logicalLibraries, data);

    for (const port of fcPorts) {
      if (port.location) {
        const config = this.createFCPortConfiguration(port, timestamp, logicalLibraryMapping, data);
        const finalPortId = `${hostcfgId}_${port.location}`;
        result[finalPortId] = config;
      }
    }

    return result;
  }

  public getArchitectureItems(data: TapeLibraryData, hostcfgId: string, hwType: string): TapeArchitectureItem[] {
    const items: TapeArchitectureItem[] = [];
    const fcPorts = this.additionalData.fcPorts || [];
    const logicalLibraries = this.additionalData?.logicalLibraries || [];
    const libraryGroupId = `library_${hostcfgId}_id`;
    const frameGroupId = `frames_${hostcfgId}_id`;

    // Create mapping for logical libraries
    const logicalLibraryMapping = this.createLogicalLibraryMapping(logicalLibraries, data);

    // Create architecture items for all FC ports
    // Note: Drive-tied FC ports are handled here, not by TS4500DriveHandler
    fcPorts.forEach(port => {
      if (port.location) {
        const portId = `${hostcfgId}_${port.location}`; // eg: 12345-6xxxx-x7890_fcport_F4_C1
        const frameId = LocationUtils.extractFrameFromLocation(port.location);

        // Determine parent logical library if port is associated with a drive
        let parentLL = null;
        let drive = null;
        if (port.driveLocation) {
          // First try to find the drive in data.drives
          drive = data.drives?.find(d => d.location === port.driveLocation);

          if (drive?.logicalLibrary) {
            parentLL = this.findLogicalLibraryName(drive.logicalLibrary, logicalLibraryMapping);
          }
        }

        const parents = parentLL
          ? [hostcfgId, libraryGroupId, frameGroupId, `${hostcfgId}_frame_${frameId}`, `fcports_${hostcfgId}_id`, `drives_${hostcfgId}_id`, `${hostcfgId}_${drive.id}`, `${hostcfgId}_${parentLL}`]
          : [hostcfgId, libraryGroupId, frameGroupId, `${hostcfgId}_frame_${frameId}`, `fcports_${hostcfgId}_id`];

        const formattedWWN = port.wwpn ? UtilityFunctions.formatWWN(port.wwpn) : undefined;

        // Debug: Log port WWPN availability
        //console.log(`[TS4500FCPortHandler] Port ${port.location}: wwpn=${port.wwpn}, formattedWWN=${formattedWWN}, drive=${drive?.location || 'none'}`);

        const archItem: any = {
          hostcfg_id: hostcfgId,
          hw_type: hwType,
          item_id: portId,
          label: `FC Port ${port.location}`,
          parents: parents,
          subsystem: 'fcport'
        };

        // Use target_wwn for ports connected to drives (target: true)
        // Use wwn for standalone ports (target: false)
        if (drive && formattedWWN) {
          archItem.target_wwn = formattedWWN;
          //console.log(`[TS4500FCPortHandler] Setting target_wwn=${formattedWWN} for port ${port.location} (connected to drive ${drive.location})`);
        } else if (formattedWWN) {
          archItem.wwn = formattedWWN;
          //console.log(`[TS4500FCPortHandler] Setting wwn=${formattedWWN} for standalone port ${port.location}`);
        } else {
          //console.warn(`[TS4500FCPortHandler] Port ${port.location} has no WWPN - will not be included in topology!`);
        }

        items.push(archItem);
      }
    });

    return items;
  }

  /**
   * Create logical library mapping for port assignment
   */
  private createLogicalLibraryMapping(logicalLibraries: any[], data: TapeLibraryData): Map<string, string> {
    const mapping = new Map<string, string>();
    logicalLibraries.forEach(ll => {
      if (ll.name) {
        mapping.set(ll.name, ll.name);
      }
    });
    return mapping;
  }

  /**
   * Find logical library name for a given reference
   */
  private findLogicalLibraryName(reference: string | null | undefined, mapping: Map<string, string>): string | null {
    if (!reference) return null;
    return mapping.get(reference) || null;
  }

  private createFCPortConfiguration(port: any, timestamp: number, logicalLibraryMapping?: Map<string, string>, data?: TapeLibraryData): any {
    // Determine logical library if port is associated with a drive
    let logicalLibrary = null;
    let logicalLibraryId = null;

    if (port.driveLocation && logicalLibraryMapping && data) {
      // First try to find the drive in data.drives
      let drive = data.drives?.find((d: any) => d.location === port.driveLocation);

      // If not found in data.drives, try to find it in additionalData.drives (raw API data)
      if (!drive) {
        drive = this.additionalData?.drives?.find((d: any) => d.location === port.driveLocation);
      }

      if (drive?.logicalLibrary) {
        logicalLibrary = this.findLogicalLibraryName(drive.logicalLibrary, logicalLibraryMapping);
        logicalLibraryId = drive.logicalLibrary;
      }
    }

    return {
      timestamp,
      type: 'fcport',

      // Identification
      location: port.location,
      frameId: LocationUtils.extractFrameFromLocation(port.location),
      locationInfo: LocationUtils.parseFCPortLocation(port.location),
      driveLocation: port.driveLocation,
      driveSn: port.driveSn,
      portNumber: port.portNumber,
      wwpn: port.wwpn,
      wwnn: port.wwnn,

      // Logical library association
      logicalLibrary: logicalLibrary,
      logicalLibraryId: logicalLibraryId,

      // Status and Topology (flattened)
      state: port.state,
      topologyActual: port.topologyActual,
      topologySetting: port.topologySetting,

      // Speed settings (flattened)
      speedActual: port.speedActual,
      speedSetting: port.speedSetting,

      // FC Loop information
      loopId: port.loopID
    };
  }

  /**
   * Generate FC ports health status based on IBM TS4500 documentation
   */
  public generateHealthStatus(data: TapeLibraryData, hostcfgId: string): HealthStatusItem[] {
    const fcPorts = this.additionalData?.fcPorts || [];

    return fcPorts.map((port, index) => {
      let status: 'ok' | 'warning' | 'error' | 'unknown' = 'unknown';
      let statusMessage = 'FC port status is unknown';

      // Map IBM TS4500 FC port states to internal status according to documentation
      switch (port.state) {
        case 'communicationEstablished':
          status = 'ok';
          statusMessage = 'Device is connected and at least one WWPN is logged in';
          break;

        case 'communicationNotEstablished':
          status = 'warning';
          statusMessage = 'Device is connected but no WWPNs are logged in';
          break;

        case 'noLightDetected':
          status = 'warning';
          statusMessage = 'No light detected - no device connected to FC port';
          break;

        case 'unknown':
          status = 'unknown';
          statusMessage = 'Drive or LCC Node Card may be unreachable - reset LCC node card if issue persists';
          break;

        default:
          status = 'unknown';
          statusMessage = `Unknown FC port state: ${port.state} - verify port status`;
          break;
      }

      // Generate item_id using same logic as in architecture
      const portId = `${hostcfgId}_${port.location}`;

      return {
        name: `FC Port ${port.location || index + 1}`,
        item_id: portId,
        status,
        data: statusMessage,
        location: LocationUtils.getLocationDescription(port.location, 'fcports') || undefined,
      };
    });
  }
}