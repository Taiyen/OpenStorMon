import { DriveDataLoader } from '../../tapelibrary/base/UnifiedDrivesConfigurationPage';
import { TapeLibraryRepository } from '../../tapelibrary/repositories/TapeLibraryRepository';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { UNIT } from '@xormon/common/constants/subsystemMetricsResponse.constants';
import { URL } from '../../URL';
import { TapeLibraryConfigurationHelper as Helper } from '../../tapelibrary/helpers/TapeLibraryConfigurationHelper';

/**
 * TS3500-specific implementation of DriveDataLoader
 * Handles data loading and formatting for IBM TS3500 drives configuration
 */
export class TS3500DriveDataLoader implements DriveDataLoader {
  private repository: TapeLibraryRepository;
  private hwType = HwTypeKey.IBMTS3500;

  constructor(repository: TapeLibraryRepository) {
    this.repository = repository;
  }

  /**
   * Load raw drive data from repository for TS3500
   */
  async loadData(itemId: string): Promise<any> {
    try {
      const flat = await this.loadAllByParentDevice(itemId);
      if (flat && Object.keys(flat).length > 0) {
        return flat;
      }
      return null;
    } catch (error) {
      console.error('[TS3500DriveDataLoader] loadData error', error);
      return null;
    }
  }

  /**
   * Parse and filter drive data for TS3500
   */
  parseData(data: any): any {
    if (!data || typeof data !== 'object') {
      return {};
    }
    return data;
  }

  /**
   * Get basic information table headers for TS3500
   */
  getBasicHeaders(): any[] {
    return [
      { value: 'Name', property: 'name', trim: true },
      { value: 'Index', property: 'index', number: true, trim: true },
      { value: 'Element Address', property: 'elementAddress', number: true, trim: true },
      { value: 'Serial Number', property: 'serialNumber', trim: true },
      { value: 'WWN', property: 'wwn', trim: true },
      { value: 'Drive Type', property: 'driveType', trim: true },
      { value: 'Status', property: 'status', trim: true },
      { value: 'Has Cartridge', property: 'hasCartridge', trim: true },
      { value: 'Loaded Barcode', property: 'loadedBarcode', trim: true },
      { value: 'Needs Cleaning', property: 'needsCleaning', trim: true },
      { value: 'Last Update', property: 'timestamp', number: true, unit: UNIT.timestamp, trim: true }
    ];
  }

  /**
   * Format drive data for basic information table
   */
  formatBasicRow(driveKey: string, drive: any): any[] {
    return [
      {
        order: 0,
        value: Helper.getSafeValue(drive.name),
        url: URL.generate(this.hwType, 'drive', drive.item_id || driveKey)
      },
      { order: 1, value: Helper.getSafeValue(drive.index) },
      { order: 2, value: Helper.getSafeValue(drive.elementAddress) },
      { order: 3, value: Helper.getSafeValue(drive.serialNumber) },
      { order: 4, value: Helper.getSafeValue(drive.wwn) },
      { order: 5, value: Helper.getSafeValue(drive.driveType) },
      { order: 6, value: Helper.getSafeValue(drive.status) },
      { order: 7, value: Helper.getSafeValue(drive.hasCartridge) },
      { order: 8, value: Helper.getSafeValue(drive.loadedBarcode) },
      { order: 8, value: Helper.getSafeValue(drive.needsCleaning) },
      { order: 9, value: Helper.dateToTimestamp(drive.timestamp) }
    ];
  }

  /**
   * Load all flat drive items under parent device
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
    const toNum = (v?: string) => Helper.parseNumber(v);
    const toBool = (v?: string) => Helper.parseBoolean(v);

    return {
      item_id: itemId,
      timestamp: get('timestamp'),
      type: get('type'),
      name: get('name'),
      index: toNum(get('index')),
      elementAddress: toNum(get('elementAddress')),
      serialNumber: get('serialNumber'),
      wwn: get('wwn'),
      driveType: get('driveType'),
      status: get('status'),
      healthStatus: get('healthStatus'),
      hasCartridge: toBool(get('hasCartridge')),
      mediaLoaded: toBool(get('mediaLoaded')),
      loadedBarcode: get('loadedBarcode'),
      needsCleaning: toBool(get('needsCleaning')),
      mountCount: toNum(get('mountCount')),
      fcPortCount: toNum(get('fcPortCount'))
    };
  }
}
