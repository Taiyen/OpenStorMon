/**
 * QuantumScalar IE Station Data Loader
 * Loads and processes IE Station configuration data for Quantum Scalar UI pages
 * Based on processed IE Stations from QuantumScalarCollector.processIEStations()
 * Handles Import/Export stations according to Figure 110/111
 */

import { TapeLibraryRepository } from '../../tapelibrary/repositories/TapeLibraryRepository';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { TapeLibraryConfigurationHelper as Helper } from '../../tapelibrary/helpers/TapeLibraryConfigurationHelper';

/**
 * Data loader for Quantum Scalar IE Station configuration pages
 * Processes flat IE Station objects from collector into UI-friendly format
 */
export class QuantumScalarIEStationDataLoader {
  private repository: TapeLibraryRepository;
  private hwType = HwTypeKey.QUANTUMSCALAR;

  constructor(repository: TapeLibraryRepository) {
    this.repository = repository;
  }

  /**
   * Parse flat IE Station properties into normalized object
   * Based on processed IE Station structure from QuantumScalarCollector.processIEStations()
   */
  private parse(itemId: string, props: Record<string, string>): any {
    const get = (k: string) => props[k];
    const toBool = (v?: string) => Helper.parseBoolean(v);
    const toNumber = (v?: string) => Helper.parseNumber(v);

    return {
      item_id: itemId,

      // Basic identification from Figure 111
      number: toNumber(get('number')),
      slotCount: toNumber(get('slotCount')),
      opened: toBool(get('opened')),
      status: toNumber(get('status')), // 1(locked), 2(unlocked)
      statusText: get('statusText'),
      mode: toNumber(get('mode')), // 1(Online), 2(Offline)
      modeText: get('modeText'),
      state: toNumber(get('state')), // 1(Varied On), 2(Varied Off)
      stateText: get('stateText'),

      // Coordinate information (flattened) - Figure 29
      coordinate_frame: toNumber(get('coordinate_frame')),
      coordinate_rack: toNumber(get('coordinate_rack')),
      coordinate_section: toNumber(get('coordinate_section')),
      coordinate_column: toNumber(get('coordinate_column')),
      coordinate_row: toNumber(get('coordinate_row')),
      coordinate_type: toNumber(get('coordinate_type')),
      location: get('location'),

      // Computed fields for UI and compatibility
      operational: toBool(get('operational')),
      online: toBool(get('online')),
      offline: toBool(get('offline')),
      locked: toBool(get('locked')),
      unlocked: toBool(get('unlocked')),
      variedOn: toBool(get('variedOn')),
      variedOff: toBool(get('variedOff')),

      // Legacy compatibility fields
      id: get('id'),
      name: get('name'),
      stationNumber: toNumber(get('stationNumber')),
      totalSlots: toNumber(get('totalSlots')),
      isOpened: toBool(get('isOpened')),

      // Timestamp
      timestamp: Helper.dateToTimestamp(get('timestamp'))
    };
  }

  /**
   * Load configuration data for IE Stations from ie_stations group
   */
  async loadConfigurationData(itemId: string): Promise<any> {
    try {
      // Load data from ie_stations group similar to media loader
      const propertyName = `ie_stations_${itemId}_id`;
      let properties = await this.repository.getPropertiesForItem(propertyName);


      if (typeof properties === 'string') {
        try {
          properties = JSON.parse(properties);
        } catch (error) {
          console.error('[QuantumScalarIEStationDataLoader] Failed to parse properties JSON:', error);
          properties = {};
        }
      }

      if (!properties || typeof properties !== 'object') {

        return {
          ieStations: [],
          summary: {
            total: 0,
            operational: 0,
            online: 0,
            offline: 0,
            locked: 0,
            unlocked: 0,
            opened: 0,
            totalSlots: 0
          }
        };
      }

      // Convert properties object to array of items
      const data = Object.entries(properties).map(([key, value]) => {
        // Parse JSON string value if needed
        let parsedValue: any = value;
        if (typeof value === 'string') {
          try {
            parsedValue = JSON.parse(value);
          } catch (error) {
            console.error(`[QuantumScalarIEStationDataLoader] Failed to parse JSON for key ${key}:`, error);
            parsedValue = {};
          }
        }

        return {
          item_id: key,
          ...parsedValue
        };
      });

      // Parse all IE Station items
      const ieStations = data.map((item: any) => {
        const itemId = item.item_id || `iestation_${item.number}`;
        return this.parse(itemId, item);
      });

      // Generate summary statistics
      const summary = this.generateSummary(ieStations);

      return {
        ieStations,
        summary
      };
    } catch (error) {
      console.error('[QuantumScalarIEStationDataLoader] Error loading IE Station data:', error);
      return {
        ieStations: [],
        summary: {
          total: 0,
          operational: 0,
          online: 0,
          offline: 0,
          locked: 0,
          unlocked: 0,
          opened: 0,
          totalSlots: 0
        }
      };
    }
  }

  /**
   * Generate summary statistics for IE Stations
   */
  private generateSummary(ieStations: any[]): any {
    const summary = {
      total: ieStations.length,
      operational: 0,
      online: 0,
      offline: 0,
      locked: 0,
      unlocked: 0,
      opened: 0,
      totalSlots: 0
    };

    ieStations.forEach(ieStation => {
      // Status counts
      if (ieStation.operational) summary.operational++;
      if (ieStation.online) summary.online++;
      if (ieStation.offline) summary.offline++;
      if (ieStation.locked) summary.locked++;
      if (ieStation.unlocked) summary.unlocked++;
      if (ieStation.opened) summary.opened++;

      // Total slots count
      summary.totalSlots += ieStation.slotCount || 0;
    });

    return summary;
  }
}
