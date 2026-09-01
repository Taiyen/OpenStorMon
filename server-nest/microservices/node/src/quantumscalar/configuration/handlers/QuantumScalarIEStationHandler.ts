/**
 * QuantumScalar IE Station Handler
 * Processes IE Station configuration, architecture, and health status
 * Based on IE Station data structure according to Figure 110/111 documentation
 * Handles Import/Export stations with slot counts and operational status
 */

import { BaseComponentHandler, TapeLibraryData, TapeComponentType, TapeArchitectureItem } from '../../../tape-core';
import { HealthStatusItem } from '../../../tape-core/base/ComponentHandler';

/**
 * Handler for QuantumScalar IE Stations (Import/Export stations)
 * Processes IE Station data according to Figure 110/111 documentation
 */
export class QuantumScalarIEStationHandler extends BaseComponentHandler {
  public readonly componentType: TapeComponentType = 'ie_stations';
  private additionalData: any = {};

  constructor(additionalData?: any) {
    super();
    this.additionalData = additionalData || {};
  }

  /**
   * Set additional data for handler (processed IE Stations from collector)
   */
  public setAdditionalData(additionalData: any): void {
    this.additionalData = additionalData;
  }

  /**
   * Validate IE Station data from processed IE Stations
   */
  public validateData(data: TapeLibraryData): boolean {
    if (!super.validateData(data)) return false;

    const processedIEStations = this.additionalData?.processedIEStations;
    if (!processedIEStations || !Array.isArray(processedIEStations)) {

      return false;
    }


    return processedIEStations.every((ieStation: any) =>
      ieStation.number !== undefined &&
      ieStation.status !== undefined &&
      ieStation.mode !== undefined &&
      ieStation.state !== undefined
    );
  }

  /**
   * Process IE Station components from processed IE Stations data
   * Groups IE stations under ie_stations group similar to events
   */
  public processComponent(data: TapeLibraryData, hostcfgId: string, timestamp: number): Record<string, any> {
    const result: Record<string, any> = {};

    if (!this.validateData(data)) {
      return result;
    }

    const processedIEStations = this.additionalData?.processedIEStations || [];

    const ieStationsGroup = `ie_stations_${hostcfgId}_id`;

    if (!result[ieStationsGroup]) {
      result[ieStationsGroup] = {};
    }

    processedIEStations.forEach((ieStation: any) => {
      const ieStationId = this.generateComponentId(hostcfgId, 'iestation', ieStation.number.toString());
      result[ieStationsGroup][ieStationId] = {
        timestamp,
        type: 'iestation',
        ...ieStation // All properties are already flattened and processed by collector
      };
    });

    return result;
  }

  /**
   * Get architecture items for IE Stations with proper parent relationships
   */
  public getArchitectureItems(data: TapeLibraryData, hostcfgId: string, hwType: string): TapeArchitectureItem[] {
    const items: TapeArchitectureItem[] = [];
    const processedIEStations = this.additionalData?.processedIEStations || [];
    const libraryGroupId = `library_${hostcfgId}_id`;

    if (processedIEStations.length === 0) {
      return items;
    }

    processedIEStations.forEach((ieStation: any) => {
      const ieStationId = this.generateComponentId(hostcfgId, 'iestation', ieStation.number.toString());

      // IE Stations are grouped under ieStations container
      const ieStationsGroupId = `ie_stations_${hostcfgId}_id`;
      const parents = [hostcfgId, libraryGroupId, ieStationsGroupId];

      const ieStationLabel = this.formatIEStationLabel(ieStation);

      items.push({
        hostcfg_id: hostcfgId,
        hw_type: hwType,
        item_id: ieStationId,
        label: ieStationLabel,
        parents: parents,
        subsystem: 'ie_station'
      });
    });

    return items;
  }

  /**
   * Format IE Station label
   */
  private formatIEStationLabel(ieStation: any): string {
    const stationNumber = ieStation.number || 'Unknown';
    return `IE Station ${stationNumber}`;
  }

  /**
   * Generate IE Station health status according to Figure 111
   */
  public generateHealthStatus(data: TapeLibraryData, hostcfgId: string): HealthStatusItem[] {
    const processedIEStations = this.additionalData?.processedIEStations || [];

    return processedIEStations.map((ieStation: any) => {
      let status: 'ok' | 'warning' | 'error' | 'unknown' = 'unknown';
      let statusMessage = 'IE Station status is unknown';

      // Determine health based on mode, state, and status
      if (ieStation.operational) {
        status = 'ok';
        statusMessage = `IE Station ${ieStation.number} is operational (${ieStation.statusText}, ${ieStation.slotCount} slots)`;
      } else if (ieStation.offline) {
        status = 'warning';
        statusMessage = `IE Station ${ieStation.number} is offline`;
      } else if (ieStation.variedOff) {
        status = 'warning';
        statusMessage = `IE Station ${ieStation.number} is varied off`;
      } else {
        status = 'error';
        statusMessage = `IE Station ${ieStation.number} has issues (${ieStation.statusText})`;
      }

      // Add opened status if relevant
      if (ieStation.opened) {
        statusMessage += ' - Station is opened';
        if (status === 'ok') {
          status = 'warning';
        }
      }

      // Generate item_id using same logic as in architecture
      const ieStationId = this.generateComponentId(hostcfgId, 'iestation', ieStation.number.toString());

      return {
        name: this.formatIEStationLabel(ieStation),
        item_id: ieStationId,
        status,
        data: statusMessage,
        location: ieStation.location || 'Unknown'
      };
    });
  }
}