import { BaseComponentHandler, TapeLibraryData, TapeComponentType, TapeArchitectureItem } from '../../../tape-core';
import { HealthStatusItem } from '../../../tape-core/base/ComponentHandler';
import { LocationUtils } from '../../../tape-core/utils/LocationUtils';

export class TS4500IOStationHandler extends BaseComponentHandler {
  public readonly componentType: TapeComponentType = 'iostations';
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
      this.additionalData.ioStations &&
      Array.isArray(this.additionalData.ioStations);
  }

  public processComponent(data: TapeLibraryData, hostcfgId: string, timestamp: number): Record<string, any> {
    const result: Record<string, any> = {};
    const ioStations = this.additionalData.ioStations || [];

    for (const station of ioStations) {
      if (station.location) {
        const config = this.createIOStationConfiguration(station, timestamp);
        const stationId = `${hostcfgId}_${station.location}`;
        result[stationId] = config;
      }
    }

    return result;
  }

  public getArchitectureItems(data: TapeLibraryData, hostcfgId: string, hwType: string): TapeArchitectureItem[] {
    const items: TapeArchitectureItem[] = [];
    const ioStations = this.additionalData.ioStations || [];
    const libraryGroupId = `library_${hostcfgId}_id`;
    const frameGroupId = `frames_${hostcfgId}_id`;

    // Create architecture items for IO stations
    ioStations.forEach(station => {
      if (station.location) {
        const stationId = `${hostcfgId}_${station.location}`; // eg: 12345-6xxxx-x7890_iostation_F4_C1
        const frameNumber = LocationUtils.extractFrameFromLocation(station.location);
        const frameId = frameNumber ? `${hostcfgId}_frame_${frameNumber}` : null;

        items.push({
          hostcfg_id: hostcfgId,
          hw_type: hwType,
          item_id: stationId,
          label: `IO Station ${station.location}`,
          parents: frameId ? [hostcfgId, libraryGroupId, frameGroupId, frameId, `iostations_${hostcfgId}_id`] : [hostcfgId, libraryGroupId, `iostations_${hostcfgId}_id`],
          subsystem: 'iostation'
        });
      }
    });

    return items;
  }

  private createIOStationConfiguration(station: any, timestamp: number): any {
    const contentsVolser = (station.magazine?.contentsVolser || []).filter((v: any) => v !== null);
    const contentsInternalAddress = (station.magazine?.contentsInternalAddress || []).filter((a: any) => a !== null);

    return {
      timestamp,
      type: 'io_station',
      location: station.location,
      frameId: LocationUtils.extractFrameFromLocation(station.location),
      locationInfo: LocationUtils.parseIOStationLocation(station.location),
      state: station.state,

      // Door status (flattened)
      doorOpened: station.door?.opened === 'yes',
      doorLastChanged: station.door?.lastChanged,

      // Magazine details (flattened)
      ioSlots: station.magazine?.ioSlots,
      mediaType: station.magazine?.mediaType,
      contentsVolser,
      contentsInternalAddress
    };
  }

  private determineOperationalStatus(station: any): string {
    if (station.status === 'online' && station.accessible) {
      return 'operational';
    }
    if (station.status === 'offline') {
      return 'offline';
    }
    return 'unknown';
  }

  /**
   * Generate IO stations health status based on IBM TS4500 documentation
   */
  public generateHealthStatus(data: TapeLibraryData, hostcfgId: string): HealthStatusItem[] {
    const ioStations = this.additionalData?.ioStations || [];

    return ioStations.map((station, index) => {
      let status: 'ok' | 'warning' | 'error' | 'unknown' = 'unknown';
      let statusMessage = 'IO station status is unknown';

      // Map IBM TS4500 IO station states to internal status according to documentation
      switch (station.state) {
        case 'normal':
          status = 'ok';
          statusMessage = 'IO station status is normal';
          break;

        case 'closedNoMagazine':
          status = 'warning';
          statusMessage = 'IO station door was closed without a magazine';
          break;

        case 'failedToClose':
          status = 'error';
          statusMessage = 'IO station door failed to close - verify magazine is fully inserted';
          break;

        case 'doorOpenTooLong':
          status = 'warning';
          statusMessage = 'IO station door open too long - verify magazine is inserted properly';
          break;

        case 'unknown':
          status = 'unknown';
          statusMessage = 'IO station state is unknown - reset LCC node card if issue persists';
          break;

        default:
          status = 'unknown';
          statusMessage = `Unknown IO station state: ${station.state} - verify station status`;
          break;
      }

      // Generate item_id using same logic as in architecture
      const stationId = `${hostcfgId}_${station.location}`;

      return {
        name: `IO Station ${station.location || index + 1}`,
        item_id: stationId,
        status,
        data: statusMessage,
        location: LocationUtils.getLocationDescription(station.location, 'iostations') || undefined,
      };
    });
  }
}