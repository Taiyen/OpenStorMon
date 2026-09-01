/**
 * QuantumScalar Tower Data Loader
 * Loads and processes Tower configuration data for Quantum Scalar UI pages
 * Based on processed Towers from QuantumScalarCollector.processTowers()
 * Handles High-Density Expansion Modules (HDEM) according to Figure 225/226
 * NOTE: Towers are ONLY supported on Scalar i6000 models
 */

import { TapeLibraryRepository } from '../../tapelibrary/repositories/TapeLibraryRepository';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { TapeLibraryConfigurationHelper as Helper } from '../../tapelibrary/helpers/TapeLibraryConfigurationHelper';

/**
 * Data loader for Quantum Scalar Tower configuration pages
 * Processes flat Tower objects from collector into UI-friendly format
 */
export class QuantumScalarTowerDataLoader {
  private repository: TapeLibraryRepository;
  private hwType = HwTypeKey.QUANTUMSCALAR;

  constructor(repository: TapeLibraryRepository) {
    this.repository = repository;
  }

  /**
   * Parse flat Tower properties into normalized object
   * Based on processed Tower structure from QuantumScalarCollector.processTowers()
   */
  private parse(itemId: string, props: Record<string, string>): any {
    const get = (k: string) => props[k];
    const toBool = (v?: string) => Helper.parseBoolean(v);
    const toNumber = (v?: string) => Helper.parseNumber(v);

    return {
      item_id: itemId,

      // Basic identification from Figure 226
      id: toNumber(get('id')),
      serialNumber: get('serialNumber'),
      firmwareVersion: get('firmwareVersion'),
      scannerPresent: toBool(get('scannerPresent')),
      doorOpened: toBool(get('doorOpened')),
      mode: toNumber(get('mode')), // 1(Online), 2(Offline)
      modeText: get('modeText'),
      state: toNumber(get('state')), // 1(Varied On), 2(Varied Off)
      stateText: get('stateText'),
      status: toNumber(get('status')), // 1(Not Present), 2(Failed), 3(Not Ready), 4(Initializing), 5(Ready/Operational)
      statusText: get('statusText'),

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
      variedOn: toBool(get('variedOn')),
      variedOff: toBool(get('variedOff')),
      ready: toBool(get('ready')),
      failed: toBool(get('failed')),
      notReady: toBool(get('notReady')),
      initializing: toBool(get('initializing')),
      notPresent: toBool(get('notPresent')),

      // Tower specific features
      hasScannerPresent: toBool(get('hasScannerPresent')),
      isDoorOpened: toBool(get('isDoorOpened')),
      doorStatus: get('doorStatus'),
      scannerStatus: get('scannerStatus'),

      // Legacy compatibility fields
      towerId: toNumber(get('towerId')),
      towerSerial: get('towerSerial'),
      name: get('name'),
      label: get('label'),

      // Health and status summary
      healthStatus: get('healthStatus'),
      summary: get('summary'),

      // Timestamp
      timestamp: Helper.dateToTimestamp(get('timestamp'))
    };
  }

  /**
   * Load configuration data for Towers
   */
  async loadConfigurationData(itemId: string): Promise<any> {

    const towerIds = await this.repository.getItemIdsBySubsystem(itemId, 'tower', this.hwType);

    if (!towerIds || towerIds.length === 0) return {};

    const propsByItem = await this.repository.getPropertiesForItems(towerIds);


    const towers = Object.entries(propsByItem).map(([id, obj]) => this.parse(id, obj as Record<string, any>));

    if (!towers || !Array.isArray(towers)) {

      return {
        towers: [],
        summary: {
          total: 0,
          operational: 0,
          online: 0,
          offline: 0,
          ready: 0,
          failed: 0,
          notReady: 0,
          initializing: 0,
          notPresent: 0,
          withScanner: 0,
          doorOpened: 0
        }
      };
    }

    // Generate summary statistics
    const summary = this.generateSummary(towers);

    return {
      towers,
      summary
    };
  }

  /**
   * Generate summary statistics for Towers
   */
  private generateSummary(towers: any[]): any {
    const summary = {
      total: towers.length,
      operational: 0,
      online: 0,
      offline: 0,
      ready: 0,
      failed: 0,
      notReady: 0,
      initializing: 0,
      notPresent: 0,
      withScanner: 0,
      doorOpened: 0
    };

    towers.forEach(tower => {
      // Status counts
      if (tower.operational) summary.operational++;
      if (tower.online) summary.online++;
      if (tower.offline) summary.offline++;
      if (tower.ready) summary.ready++;
      if (tower.failed) summary.failed++;
      if (tower.notReady) summary.notReady++;
      if (tower.initializing) summary.initializing++;
      if (tower.notPresent) summary.notPresent++;
      if (tower.hasScannerPresent) summary.withScanner++;
      if (tower.isDoorOpened) summary.doorOpened++;
    });

    return summary;
  }
}
