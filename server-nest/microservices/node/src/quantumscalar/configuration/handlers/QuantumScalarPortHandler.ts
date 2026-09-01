/**
 * QuantumScalar Port Handler
 * Processes port configuration, architecture, and health status for all port types
 * Based on port data structure according to Figure 176 documentation
 * Supports SCSI, Fibre Channel, and SAS port types with topology and speed configuration
 */

import { BaseComponentHandler, TapeLibraryData, TapeComponentType, TapeArchitectureItem } from '../../../tape-core';
import { HealthStatusItem } from '../../../tape-core/base/ComponentHandler';
import { UtilityFunctions } from '../../../ts-modules/UtilityFunctions';
import { TapeUtils } from '../../../tape-core/utils/TapeUtils';

/**
 * Handler for QuantumScalar ports (SCSI, Fibre Channel, SAS)
 * Processes all port types according to Figure 176 documentation
 */
export class QuantumScalarPortHandler extends BaseComponentHandler {
  public readonly componentType: TapeComponentType = 'fcports'; // Using fcports as primary type, but handler supports all port types
  private additionalData: any = {};

  constructor(additionalData?: any) {
    super();
    this.additionalData = additionalData || {};
  }

  /**
   * Set additional data for handler (ports from /aml/drives/ports)
   */
  public setAdditionalData(additionalData: any): void {
    this.additionalData = additionalData;
  }

  /**
   * Validate port data from processed ports
   */
  public validateData(data: TapeLibraryData): boolean {
    if (!super.validateData(data)) return false;

    const processedPorts = this.additionalData?.processedPorts;
    if (!processedPorts || !Array.isArray(processedPorts)) {

      return false;
    }


    return processedPorts.every((port: any) =>
      port.id &&
      port.type !== undefined &&
      port.status !== undefined &&
      port.driveSerialNumber
    );
  }

  /**
   * Process port components from processed ports data
   * Groups ports under ports group similar to events
   */
  public processComponent(data: TapeLibraryData, hostcfgId: string, timestamp: number): Record<string, any> {
    const result: Record<string, any> = {};

    if (!this.validateData(data)) {
      return result;
    }

    const processedPorts = this.additionalData?.processedPorts || [];

    const portsGroup = `ports_${hostcfgId}_id`;

    if (!result[portsGroup]) {
      result[portsGroup] = {};
    }

    processedPorts.forEach((port: any) => {
      const portId = this.generateComponentId(hostcfgId, 'port', `${port.driveSerialNumber}_${port.address || port.id}`);
      result[portsGroup][portId] = {
        timestamp,
        type: 'port',
        ...port // All properties are already flattened and processed by collector
      };
    });

    return result;
  }

  /**
   * Get architecture items for ports with proper parent relationships
   * Groups ports by type into appropriate containers (fcports, sasports, scsiports)
   * Includes WWPN formatting similar to TS4500 handlers
   */
  public getArchitectureItems(data: TapeLibraryData, hostcfgId: string, hwType: string): TapeArchitectureItem[] {
    const items: TapeArchitectureItem[] = [];
    const processedPorts = this.additionalData?.processedPorts || [];
    const libraryGroupId = `library_${hostcfgId}_id`;

    if (processedPorts.length === 0) {
      return items;
    }

    processedPorts.forEach((port: any) => {
      const portId = this.generateComponentId(hostcfgId, 'port', `${port.driveSerialNumber}_${port.address || port.id}`);

      // Determine port type container based on port type
      const portsGroupId = this.getPortsGroupId(hostcfgId, port.type);

      // Find the corresponding drive for parent relationship
      let parents = [hostcfgId, libraryGroupId, portsGroupId];
      let drive = null;

      if (port.driveSerialNumber) {
        // Try to find the drive in data.drives first
        drive = data.drives?.find((d: any) =>
          d.logicalSerialNumber === port.driveSerialNumber ||
          d.physicalSerialNumber === port.driveSerialNumber ||
          d.serialNumber === port.driveSerialNumber
        );

        // If not found in data.drives, try additionalData.processedDrives
        if (!drive && this.additionalData?.processedDrives) {
          drive = this.additionalData.processedDrives.find((d: any) =>
            d.logicalSerialNumber === port.driveSerialNumber ||
            d.physicalSerialNumber === port.driveSerialNumber ||
            d.serialNumber === port.driveSerialNumber
          );
        }

        // Add drive as parent for port
        const driveId = this.generateComponentId(hostcfgId, 'drive', port.driveSerialNumber);
        parents.push(driveId);

        // Add drives group to parents if drive exists
        if (drive) {
          const drivesGroupId = `drives_${hostcfgId}_id`;
          parents.splice(2, 0, drivesGroupId); // Insert drives group after library group
        }
      }

      const portLabel = this.formatPortLabel(port);
      const subsystem = this.getPortSubsystem(port.type);

      // Create architecture item with basic properties
      const archItem: any = {
        hostcfg_id: hostcfgId,
        hw_type: hwType,
        item_id: portId,
        label: portLabel,
        parents: parents,
        subsystem: subsystem
      };

      // Add WWPN/address information based on port type - similar to TS4500 handlers
      if (port.address) {
        const formattedAddress = this.formatPortAddress(port);

        if (formattedAddress) {
          // For Fibre Channel ports, use WWPN formatting
          //if (port.type === 2) { // Fibre Channel
          // Use target_wwn for ports connected to drives, wwn for standalone ports
          if (drive) {
            archItem.target_wwn = formattedAddress;
          } else {
            archItem.wwn = formattedAddress;
          }
          //} else {
          // // For SAS and SCSI ports, store address as-is
          // archItem.address = formattedAddress;
          // if (drive) {
          //   archItem.target_address = formattedAddress;
          // }
          //}
        }
      }

      items.push(archItem);
    });

    return items;
  }



  /**
   * Get port subsystem for architecture - matching TS4500 naming convention
   */
  private getPortSubsystem(type: any): string {
    const typeValue = String(type);
    switch (typeValue) {
      case '1': return 'scsiport';  // SCSI port
      case '2': return 'fcport';    // Fibre Channel port
      case '3': return 'sasport';   // SAS port
      default: return 'port';
    }
  }

  /**
   * Get ports group ID based on port type for architecture hierarchy
   */
  private getPortsGroupId(hostcfgId: string, type: any): string {
    const typeValue = String(type);
    switch (typeValue) {
      case '2': return `fcports_${hostcfgId}_id`;     // Fibre Channel ports
      case '3': return `sasports_${hostcfgId}_id`;    // SAS ports
      case '1': return `scsiports_${hostcfgId}_id`;   // SCSI ports get their own container
      default: return `fcports_${hostcfgId}_id`;      // Default to FC ports container
    }
  }

  /**
   * Format port address based on type - similar to TS4500 handlers
   */
  private formatPortAddress(port: any): string | null {
    if (!port.address) return null;

    const typeNum = parseInt(String(port.type));
    switch (typeNum) {
      case 2: // Fibre Channel - format as WWPN like TS4500
        return UtilityFunctions.formatWWN(port.address);
      case 1: // SCSI
      case 3: // SAS
      default:
        return port.address; // Return address as-is for SAS and SCSI
    }
  }

  /**
   * Format port label - simple label without brackets
   */
  private formatPortLabel(port: any): string {
    // Simple port type based on Figure 176: 1(SCSI), 2(Fibre), 3(SAS)
    const portType = this.getSimplePortType(port.type);

    // Use port id
    const portInfo = `${port.id || ''}`;

    return `${portType} ${portInfo}`;
  }





  /**
   * Get simple port type for labels
   */
  private getSimplePortType(type: any): string {
    const typeValue = String(type);
    switch (typeValue) {
      case '1': return 'SCSI Port';
      case '2': return 'FC Port';
      case '3': return 'SAS Port';
      default: return 'Port';
    }
  }



  /**
   * Generate port health status according to Figure 176
   */
  public generateHealthStatus(data: TapeLibraryData, hostcfgId: string): HealthStatusItem[] {
    const processedPorts = this.additionalData?.processedPorts || [];

    return processedPorts.map((port: any) => {
      let status: 'ok' | 'warning' | 'error' | 'unknown' = 'unknown';
      let statusMessage = 'Port status is unknown';

      // Map port status according to Figure 176: 0(N/A), 1(Down), 2(Active), 4(Passive)
      const portStatus = String(port.status);
      switch (portStatus) {
        case '2': // Active
          status = 'ok';
          statusMessage = `Port is active`;
          // Add speed information if available
          if (port.speed_actualText) {
            statusMessage += ` at ${port.speed_actualText}`;
          }
          // Add topology information for FC ports
          if (port.topology_actualText && String(port.type) === '2') {
            statusMessage += ` (${port.topology_actualText})`;
          }
          break;

        case '1': // Down
          status = 'error';
          statusMessage = 'Port is down';
          break;

        case '4': // Passive
          status = 'warning';
          statusMessage = 'Port is passive';
          break;

        case '0': // N/A
          status = 'unknown';
          statusMessage = 'Port status is N/A';
          break;

        default:
          status = 'unknown';
          statusMessage = `Port status unknown (${port.status})`;
          break;
      }

      // Add configuration mismatch warnings
      const configIssues = [];
      if (!port.speed_match) {
        configIssues.push(`Speed mismatch: ${port.speed_actualText} vs ${port.speed_requestedText}`);
      }
      if (!port.topology_match) {
        configIssues.push(`Topology mismatch: ${port.topology_actualText} vs ${port.topology_requestedText}`);
      }
      if (!port.loop_match) {
        configIssues.push(`Loop mismatch: ${port.loop_actualText} vs ${port.loop_requestedText}`);
      }

      if (configIssues.length > 0 && status === 'ok') {
        status = 'warning';
        statusMessage += ` - ${configIssues.join(', ')}`;
      }

      // Generate item_id using same logic as in architecture
      const portId = this.generateComponentId(hostcfgId, 'port', `${port.driveSerialNumber}_${port.address || port.id}`);

      return {
        name: `${port.typeText} Port Drive ${port.driveNumber || port.driveSerialNumber} ${port.id}`,
        item_id: portId,
        status,
        data: statusMessage,
        location: port.location || `Drive ${port.driveNumber || port.driveSerialNumber}`
      };
    });
  }
}