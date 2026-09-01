import { DriveDataLoader } from '../../tapelibrary/base/UnifiedDrivesConfigurationPage';
import { TapeLibraryRepository } from '../../tapelibrary/repositories/TapeLibraryRepository';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { UNIT } from '@xormon/common/constants/subsystemMetricsResponse.constants';
import { URL } from '../../URL';
import { TapeLibraryConfigurationHelper as Helper } from '../../tapelibrary/helpers/TapeLibraryConfigurationHelper';

/**
 * TS4300-specific implementation of DriveDataLoader
 * Handles data loading and formatting for IBM TS4300 drives configuration
 */
export class TS4300DriveDataLoader implements DriveDataLoader {
  private repository: TapeLibraryRepository;
  private hwType = HwTypeKey.IBMTS4300;

  constructor(repository: TapeLibraryRepository) {
    this.repository = repository;
  }

  /**
   * Load raw drive data from repository for TS4300
   * @param itemId Item identifier
   * @returns Promise with raw drive data
   */
  async loadData(itemId: string): Promise<any> {
    try {
      // Preferred: load flat drive items under the parent device (itemId)
      const flat = await this.loadAllByParentDevice(itemId);
      if (flat && Object.keys(flat).length > 0) {
        return flat;
      }
      return null;
    } catch (error) {
      // console.error(`[TS4300DriveDataLoader] Error loading data:`, error);
      return null;
    }
  }

  /**
   * Parse and filter drive data for TS4300
   * @param data Raw drive data
   * @returns Processed drive data
   */
  parseData(data: any): any {
    if (!data || typeof data !== 'object') {
      //console.warn(`[TS4300DriveDataLoader] Invalid data format`);
      return {};
    }
    //console.log(`[TS4300DriveDataLoader] Parsed ${Object.keys(data).length} drives`);
    return data;
  }

  /**
   * Get basic information table headers for TS4300
   * @returns Array of table headers
   */
  getBasicHeaders(): any[] {
    return [
      { value: 'Location', property: 'location', trim: true },
      { value: 'Serial Number', property: 'serialNumber', trim: true },
      { value: 'Model', property: 'model', trim: true },
      { value: 'Vendor', property: 'vendor', trim: true },
      { value: 'Manufacturer Serial Number', property: 'mfgSerialNumber', trim: true },
      { value: 'Firmware', property: 'firmware', trim: true },
      { value: 'Logical Library', property: 'logicalLibrary', trim: true },
      { value: 'Generation', property: 'generation', number: true, trim: true },
      { value: 'Logical Number', property: 'logicalNumber', number: true, trim: true },
      { value: 'Physical Number', property: 'physicalNumber', number: true, trim: true },
      { value: 'Last Update', property: 'timestamp', number: true, unit: UNIT.timestamp, trim: true }
    ];
  }

  /**
   * Get technical details table headers for TS4300
   * @returns Array of table headers
   */
  getTechnicalHeaders(): any[] {
    return [
      { value: 'Location', property: 'location', trim: true },
      { value: 'Interface', property: 'interface', trim: true },
      { value: 'WWNN', property: 'wwnn', trim: true },
      { value: 'Power Status', property: 'powerStatus', trim: true },
      { value: 'Presence Status', property: 'presenceStatus', trim: true },
      { value: 'Encryption', property: 'encryption', trim: true },
      { value: 'Cartridge Loaded', property: 'cartridgeLoaded', trim: true },
      { value: 'Mounts', property: 'mounts', number: true, trim: true }
    ];
  }

  /**
   * Format drive data for basic information table
   * @param driveKey Drive identifier key
   * @param drive Drive data object
   * @returns Array of table row data
   */
  formatBasicRow(driveKey: string, drive: any): any[] {
    return [
      {
        order: 0,
        value: Helper.getSafeValue(drive.location),
        url: URL.generate(this.hwType, 'drive', driveKey)
      },
      { order: 1, value: Helper.getSafeValue(drive.serialNumber) },
      { order: 2, value: Helper.getSafeValue(drive.model) },
      { order: 3, value: Helper.getSafeValue(drive.vendor) },
      { order: 4, value: Helper.getSafeValue(drive.mfgSerialNumber) },
      { order: 5, value: Helper.getSafeValue(drive.firmwareVersion) },
      { order: 6, value: Helper.getSafeValue(drive.logicalLibrary) },
      { order: 7, value: Helper.getSafeValue(drive.generation) },
      { order: 8, value: Helper.getSafeValue(drive.logicalNumber) },
      { order: 9, value: Helper.getSafeValue(drive.physicalNumber) },
      { order: 10, value: Helper.dateToTimestamp(drive.timestamp) }
    ];
  }

  /**
   * Format drive data for technical details table
   * @param driveKey Drive identifier key
   * @param drive Drive data object
   * @returns Array of table row data
   */
  formatTechnicalRow(driveKey: string, drive: any): any[] {
    return [
      {
        order: 0,
        value: Helper.getSafeValue(drive.location),
        url: URL.generate(this.hwType, 'drive', driveKey)
      },
      { order: 1, value: Helper.getSafeValue(drive.interface) },
      { order: 2, value: Helper.getSafeValue(drive.wwnn) },
      { order: 3, value: Helper.booleanToYesNo(drive.powerStatus) },
      { order: 4, value: Helper.booleanToYesNo(drive.presenceStatus) },
      { order: 5, value: Helper.getSafeValue(drive.encryption) },
      { order: 6, value: Helper.booleanToYesNo(drive.cartridgeLoaded) },
      { order: 7, value: Helper.getSafeValue(drive.mounts) }
    ];
  }

  /**
   * Load all flat drive items under parent device and map to object keyed by item_id
   */
  private async loadAllByParentDevice(parentDeviceId: string): Promise<Record<string, any>> {
    const driveIds = await this.repository.getItemIdsBySubsystem(parentDeviceId, 'drive');
    if (!driveIds || driveIds.length === 0) return {};
    const propsByItem = await this.repository.getPropertiesForItems(driveIds);
    const mapped: Record<string, any> = {};
    Object.entries(propsByItem).forEach(([id, props]) => {
      mapped[id] = this.mapFlatDriveProperties(id, props);
    });
    return mapped;
  }

  /**
   * Map flat item_properties to a normalized drive object
   */
  private mapFlatDriveProperties(itemId: string, props: Record<string, string>): any {
    const get = (k: string) => props[k];
    const toBool = (v?: string) => Helper.parseBoolean(v);
    const toNum = (v?: string) => Helper.parseNumber(v);

    return {
      item_id: itemId,
      timestamp: get('timestamp'),
      location: get('location'),
      serialNumber: get('serialNumber'),
      model: get('model'),
      vendor: get('vendor'),
      mfgSerialNumber: get('mfgSerialNumber'),
      firmwareVersion: get('firmwareVersion'),
      logicalLibrary: get('logicalLibrary'),
      generation: get('generation'),
      logicalNumber: toNum(get('logicalNumber')),
      physicalNumber: toNum(get('physicalNumber')),
      interface: get('interface'),
      wwnn: get('wwnn'),
      powerStatus: toBool(get('powerStatus')),
      presenceStatus: toBool(get('presenceStatus')),
      encryption: get('encryption'),
      cartridgeLoaded: toBool(get('cartridgeLoaded')),
      mounts: toNum(get('mounts')),
      module: get('module'),
      row: get('row'),
      position: get('position'),
      status: get('status'),
      elementAddress: toNum(get('elementAddress')),
      barcode: get('barcode')
    };
  }

  // Removed local helpers in favor of shared Helper
}
