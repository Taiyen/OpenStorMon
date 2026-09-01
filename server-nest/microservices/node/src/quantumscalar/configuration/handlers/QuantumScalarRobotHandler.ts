/**
 * QuantumScalar Robot/Accessor Handler
 * Processes robot and accessor configuration, architecture, and performance
 * Based on TS4500AccessorHandler pattern for consistency
 */

import {
  BaseComponentHandler,
  TapeLibraryData,
  TapeComponentType,
  TapeArchitectureItem
} from '../../../tape-core';
import { HealthStatusItem } from '../../../tape-core/base/ComponentHandler';
import { TapeUtils } from '../../../tape-core/utils/TapeUtils';

/**
 * Interface for parent management functions
 */
export interface ParentManager {
  getComponentParents(
    componentType: TapeComponentType | string,
    hostcfgId: string,
    location?: any,
    additionalParams?: any
  ): string[];
}

/**
 * Handler for QuantumScalar robots and accessors
 */
export class QuantumScalarRobotHandler extends BaseComponentHandler {
  public readonly componentType: TapeComponentType = 'robotic_accessors';
  private additionalData: any = {};
  private parentManager?: ParentManager;

  constructor(additionalData?: any) {
    super();
    this.additionalData = additionalData || {};
  }

  public setAdditionalData(additionalData: any): void {
    this.additionalData = additionalData || {};
  }

  public setParentManager(parentManager: ParentManager): void {
    this.parentManager = parentManager;
  }

  /**
* Validate robot data with improved
*/
  public validateData(data: TapeLibraryData): boolean {
    if (!super.validateData(data)) return false;
    if (!Array.isArray(this.additionalData.processedRobots)) return false;

    // Add structure validation according to PDF Figure 196 - only validate required fields that exist in API
    return this.additionalData.processedRobots.every(robot =>
      robot.serialNumber &&
      robot.name &&
      robot.state !== undefined &&
      robot.status !== undefined
    );
  }

  /**
 * Get architecture items for robots
 */
  public getArchitectureItems(
    data: TapeLibraryData,
    hostcfgId: string,
    hwType: string
  ): TapeArchitectureItem[] {
    const items: TapeArchitectureItem[] = [];
    const robots = this.additionalData.processedRobots || [];

    if (robots.length === 0) {
      return items;
    }

    const getParents = (componentType: TapeComponentType | string, location?: any, additionalParams?: any) => {
      if (this.parentManager) {
        return this.parentManager.getComponentParents(componentType, hostcfgId, location, additionalParams);
      }
      return [];
    };

    // Create individual robot items
    robots.forEach(robot => {
      // Use generateComponentId for consistent ID generation
      const robotId = this.generateComponentId(hostcfgId, 'robot', robot.serialNumber);

      const robotLabel = this.formatRobotLabel(robot);

      const robotParents = getParents('robot');

      items.push({
        hostcfg_id: hostcfgId,
        hw_type: hwType,
        item_id: robotId,
        label: robotLabel,
        parents: robotParents,
        subsystem: 'robot'
      });
    });

    return items;
  }

  /**
   * Process robot configuration
   */
  public processComponent(data: TapeLibraryData, hostcfgId: string, timestamp: number): Record<string, any> {
    const result: Record<string, any> = {};

    if (!this.validateData(data)) {
      return result;
    }

    this.additionalData.processedRobots?.forEach(robot => {
      const robotId = this.generateComponentId(hostcfgId, 'robot', robot.serialNumber);

      result[robotId] = {
        timestamp,
        type: 'robot',

        // Basic robot information from Figure 196: robot - only fields that exist in API
        serialNumber: robot.serialNumber, // Robot controller serial number
        name: robot.name, // Robot name
        firmwareVersion: robot.firmwareVersion, // Robot firmware version
        state: robot.state, // State: 0(Unknown), 1(Varied On), 2(Varied Off)
        status: robot.status, // Status: 0(Unknown), 1(Active), 2(NotInstalled), 3(Initializing), 4(Failed), 5(N/A), 6(Active Media Present), 7(Failed Media Present), 8(Inoperable)
        parked: robot.parked, // Robot parked status
        present: robot.present, // Robot present status
        generation: robot.generation, // Robot generation

        // Coordinate information (flattened from coordinate object) - Figure 29: coordinate - added in versions 820(i6000), 220(i3/i6/i6H)
        coordinate_frame: robot.coordinate_frame, // Frame: I3/i6/i6H – Always 1, I6000 – 0 through number of frames/modules
        coordinate_rack: robot.coordinate_rack, // Rack: I3/i6/i6H - Always 1, i6000: 1 back side, 2 door side
        coordinate_section: robot.coordinate_section, // Section: I3/i6/i6H - vertical location within library module stack, i6000 – row of magazines/drives (1-10/1-2)
        coordinate_column: robot.coordinate_column, // Column: I3/i6/i6H - magazine/bay column location, i6000 – column of magazines/drives
        coordinate_row: robot.coordinate_row, // Row: I3/i6/i6H - magazine slot/drive location within column, i6000 – magazine slots/drive location
        coordinate_type: robot.coordinate_type, // Type: 0(N/A), 1(Robot), 2(Storage), 3(IE), 4(Drive), 5(XIE), 6(Cleaning)
        coordinate_position: robot.coordinate_position, // Position within coordinate
        locationFormatted: TapeUtils.formatCoordinate(robot.coordinate),

        // Operational status
        operational: robot.operational, // Varied On + Active
        statusText: robot.statusText,
        stateText: robot.stateText,


        // Customer-focused summary
        summary_message: this.generateRealisticMessage(robot, {
          componentType: 'Robot',
          identifier: robot.name || robot.serialNumber,
          location: robot.location,
          operational: robot.operational
        })
      };
    });

    return result;
  }

  /**
   * Format robot label for architecture
   */
  private formatRobotLabel(robot: any): string {
    return robot.name || robot.serialNumber || 'Robot';
  }

  /**
   * Map robot status according to PDF Figure 196
   */
  private mapRobotStatus(state: string, status: string): string {
    // State: 0=Unknown, 1=Varied On, 2=Varied Off
    // Status: 0=Unknown, 1=Active, 2=NotInstalled, 3=Initializing, 4=Failed, 5=N/A, 6=Active Media Present, 7=Failed Media Present, 8=Inoperable

    if (state === '1' && status === '1') return 'ok';           // Varied On + Active
    if (state === '2') return 'offline';                        // Varied Off
    if (state === '0') return 'unknown';                        // Unknown state
    if (status === '4' || status === '7' || status === '8') return 'error';  // Failed/Failed Media Present/Inoperable
    if (status === '2') return 'not_installed';                 // Not Installed
    if (status === '3') return 'initializing';                  // Initializing
    if (status === '6') return 'active_media';                  // Active Media Present
    if (status === '0' || status === '5') return 'unknown';     // Unknown/N/A

    return 'unknown';
  }

  /**
   * Map robot state to text for UI display
   */
  private mapRobotStateText(state: string): string {
    const stateTexts = {
      '0': 'Unknown',
      '1': 'Varied On',
      '2': 'Varied Off'
    };
    return stateTexts[state] || 'Unknown';
  }

  /**
   * Map robot status to text for UI display
   */
  private mapRobotStatusText(status: string): string {
    const statusTexts = {
      '0': 'Unknown',
      '1': 'Active',
      '2': 'Not Installed',
      '3': 'Initializing',
      '4': 'Failed',
      '5': 'N/A',
      '6': 'Active Media Present',
      '7': 'Failed Media Present',
      '8': 'Inoperable'
    };
    return statusTexts[status] || 'Unknown';
  }

  /**
   * Generate health status - robots weren't part of original health status in QuantumScalar
   */
  public generateHealthStatus(data: TapeLibraryData, hostcfgId: string): HealthStatusItem[] {
    //stateText: this.mapRobotStateText(robot.state),
    //    statusText: this.mapRobotStatusText(robot.status),
    /*

     const items: HealthStatusItem[] = [];

  if (!this.validateData(data)) {
    return items;
  }

  const physicalLibrary = this.additionalData.physicalLibrary || {};
  const libraryStatus = this.additionalData.physicalLibraryStatus || {};
  const libraryId = generateQuantumScalarItemId(hostcfgId, 'physical_library', 'main');

  const operational = this.isLibraryOperational(physicalLibrary, libraryStatus);

  items.push({
    item_id: libraryId,
    status: operational ? 'ok' : 'warning',
    data: this.generateRealisticMessage(physicalLibrary, libraryStatus),
    name: 'Physical Library'
  });

  return items;
}
    */

    const items: HealthStatusItem[] = [];

    if (!this.validateData(data)) {
      return items;
    }

    const robots = this.additionalData.robots || [];

    robots.forEach(robot => {
      const robotStatus = this.mapRobotStatus(robot.state, robot.status);

      items.push({
        name: this.formatRobotLabel(robot),
        item_id: this.generateComponentId(hostcfgId, 'robot', robot.serialNumber),
        status: robotStatus === 'ok' ? 'ok' : 'error',
        location: TapeUtils.formatCoordinate(robot.location || robot.coordinate),
        data: this.generateRealisticMessage(robot, {
          componentType: 'Robot',
          identifier: robot.name || robot.serialNumber,
          location: TapeUtils.formatCoordinate(robot.location || robot.coordinate),
          operational: robotStatus === 'ok'
        })
      });
    });

    return items;
  }
}