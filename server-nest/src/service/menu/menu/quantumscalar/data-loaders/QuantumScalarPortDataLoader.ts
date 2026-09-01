/**
 * QuantumScalar Port Data Loader
 * Loads and processes port configuration data for Quantum Scalar UI pages
 * Based on processed ports from QuantumScalarCollector.processPorts()
 * Supports SCSI, Fibre Channel, and SAS port types according to Figure 176
 */

import { TapeLibraryRepository } from '../../tapelibrary/repositories/TapeLibraryRepository';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { TapeLibraryConfigurationHelper as Helper } from '../../tapelibrary/helpers/TapeLibraryConfigurationHelper';

/**
 * Data loader for Quantum Scalar port configuration pages
 * Processes flat port objects from collector into UI-friendly format
 */
export class QuantumScalarPortDataLoader {
  private repository: TapeLibraryRepository;
  private hwType = HwTypeKey.QUANTUMSCALAR;

  constructor(repository: TapeLibraryRepository) {
    this.repository = repository;
  }

  /**
   * Parse flat port properties into normalized object
   * Based on processed port structure from QuantumScalarCollector.processPorts()
   */
  private parse(itemId: string, props: Record<string, string>): any {
    const get = (k: string) => props[k];
    const toBool = (v?: string) => Helper.parseBoolean(v);
    const toNumber = (v?: string) => Helper.parseNumber(v);

    return {
      item_id: itemId,

      // Basic identification from Figure 176
      id: get('id'), // "Port 1, Port A, Left, Right ..."
      type: toNumber(get('type')), // 1(SCSI), 2(Fibre), 3(SAS)
      typeText: get('typeText'),
      address: get('address'), // WWPN or other address
      addressFormatted: get('addressFormatted'),
      status: toNumber(get('status')), // 0(N/A), 1(Down), 2(Active), 4(Passive)
      statusText: get('statusText'),

      // Parent drive information from Figure 46
      driveSerialNumber: get('driveSerialNumber'),
      drivePhysicalSerialNumber: get('drivePhysicalSerialNumber'),
      driveNumber: toNumber(get('driveNumber')),

      // Topology information (flattened) - Figure 176
      topology_actual: toNumber(get('topology_actual')),
      topology_actualText: get('topology_actualText'),
      topology_requested: toNumber(get('topology_requested')),
      topology_requestedText: get('topology_requestedText'),
      topology_match: toBool(get('topology_match')),

      // Speed information (flattened) - Figure 176
      speed_actual: toNumber(get('speed_actual')),
      speed_actualText: get('speed_actualText'),
      speed_requested: toNumber(get('speed_requested')),
      speed_requestedText: get('speed_requestedText'),
      speed_match: toBool(get('speed_match')),
      speed_unit: get('speed_unit'),

      // Loop information (flattened) - Figure 176
      loopId: toNumber(get('loopId')),
      loop_actual: toNumber(get('loop_actual')),
      loop_actualText: get('loop_actualText'),
      loop_requested: toNumber(get('loop_requested')),
      loop_requestedText: get('loop_requestedText'),
      loop_match: toBool(get('loop_match')),

      // Computed fields for UI and compatibility
      operational: toBool(get('operational')),
      active: toBool(get('active')),
      down: toBool(get('down')),
      passive: toBool(get('passive')),
      configurationMatch: toBool(get('configurationMatch')),
      portTypeCategory: get('portTypeCategory'),

      // Legacy compatibility fields
      portNumber: toNumber(get('portNumber')),
      parentDrive: get('parentDrive'),

      // Timestamp
      timestamp: Helper.dateToTimestamp(get('timestamp'))
    };
  }

  /**
   * Load configuration data for ports from ports group
   */
  async loadConfigurationData(itemId: string): Promise<any> {
    try {
      // Load data from ports group similar to media loader
      const propertyName = `ports_${itemId}_id`;
      let properties = await this.repository.getPropertiesForItem(propertyName);


      if (typeof properties === 'string') {
        try {
          properties = JSON.parse(properties);
        } catch (error) {
          console.error('[QuantumScalarPortDataLoader] Failed to parse properties JSON:', error);
          properties = {};
        }
      }

      if (!properties || typeof properties !== 'object') {

        return {
          ports: [],
          summary: {
            total: 0,
            active: 0,
            down: 0,
            passive: 0,
            fibreChannel: 0,
            sas: 0,
            scsi: 0,
            operational: 0,
            configurationMismatches: 0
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
            console.error(`[QuantumScalarPortDataLoader] Failed to parse JSON for key ${key}:`, error);
            parsedValue = {};
          }
        }

        return {
          item_id: key,
          ...parsedValue
        };
      });

      // Parse all port items
      const ports = data.map((item: any) => {
        const itemId = item.item_id || `port_${item.driveSerialNumber}_${item.id}`;
        return this.parse(itemId, item);
      });

      // Generate summary statistics
      const summary = this.generateSummary(ports);

      return {
        ports,
        summary
      };
    } catch (error) {
      console.error('[QuantumScalarPortDataLoader] Error loading port data:', error);
      return {
        ports: [],
        summary: {
          total: 0,
          active: 0,
          down: 0,
          passive: 0,
          fibreChannel: 0,
          sas: 0,
          scsi: 0,
          operational: 0,
          configurationMismatches: 0
        }
      };
    }
  }

  /**
   * Generate summary statistics for ports
   */
  private generateSummary(ports: any[]): any {
    const summary = {
      total: ports.length,
      active: 0,
      down: 0,
      passive: 0,
      fibreChannel: 0,
      sas: 0,
      scsi: 0,
      configurationMismatches: 0,
      operational: 0
    };

    ports.forEach(port => {
      // Status counts
      if (port.active) summary.active++;
      if (port.down) summary.down++;
      if (port.passive) summary.passive++;
      if (port.operational) summary.operational++;

      // Type counts
      switch (port.type) {
        case 1: summary.scsi++; break;
        case 2: summary.fibreChannel++; break;
        case 3: summary.sas++; break;
      }

      // Configuration mismatch count
      if (!port.configurationMatch) {
        summary.configurationMismatches++;
      }
    });

    return summary;
  }
}
