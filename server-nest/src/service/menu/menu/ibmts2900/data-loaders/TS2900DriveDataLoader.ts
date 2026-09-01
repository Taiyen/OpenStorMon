import { DriveDataLoader } from '../../tapelibrary/base/UnifiedDrivesConfigurationPage';
import { TapeLibraryRepository } from '../../tapelibrary/repositories/TapeLibraryRepository';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { UNIT } from '@xormon/common/constants/subsystemMetricsResponse.constants';
import { URL } from '../../URL';
import { TapeLibraryConfigurationHelper as Helper } from '../../tapelibrary/helpers/TapeLibraryConfigurationHelper';

/**
 * TS2900-specific implementation of DriveDataLoader
 * Handles data loading and formatting for IBM TS2900 drives configuration
 */
export class TS2900DriveDataLoader implements DriveDataLoader {
  private repository: TapeLibraryRepository;
  private hwType = HwTypeKey.IBMTS2900;

  constructor(repository: TapeLibraryRepository) {
    this.repository = repository;
  }

  /**
   * Load raw drive data from repository for TS2900
   */
  async loadData(itemId: string): Promise<any> {
    try {
      const flat = await this.loadAllByParentDevice(itemId);
      if (flat && Object.keys(flat).length > 0) {
        return flat;
      }
      return null;
    } catch (error) {
      console.error('[TS2900DriveDataLoader] loadData error', error);
      return null;
    }
  }

  /**
   * Parse and filter drive data for TS2900
   */
  parseData(data: any): any {
    if (!data || typeof data !== 'object') {
      return {};
    }
    return data;
  }

  /**
   * Get basic information table headers for TS2900
   */
  getBasicHeaders(): any[] {
    return [
      { value: 'Element Address', property: 'elementAddress', trim: true },
      { value: 'Serial Number', property: 'serialNumber', trim: true },
      { value: 'Model', property: 'model', trim: true },
      { value: 'Firmware Version', property: 'firmwareVersion', trim: true },
      { value: 'Status', property: 'status', trim: true },
      { value: 'Location', property: 'location', trim: true },
      { value: 'Barcode', property: 'barcode', trim: true },
      { value: 'Volser', property: 'volser', trim: true },
      { value: 'Loaded', property: 'loaded', trim: true }
    ];
  }


  /**
   * Format drive data for basic information table
   */
  formatBasicRow(driveKey: string, drive: any): any[] {
    // Format: "Drive {elementAddress} - {model}"
    const driveLabel = `Drive ${drive.elementAddress || '?'} - ${drive.model || 'Unknown'}`;

    return [
      { order: 0, value: Helper.getSafeValue(drive.elementAddress) },
      {
        order: 1,
        value: driveLabel,
        url: URL.generate(this.hwType, 'drive', drive.item_id || driveKey)
      },
      { order: 2, value: Helper.getSafeValue(drive.model) },
      { order: 3, value: Helper.getSafeValue(drive.firmwareVersion) },
      { order: 4, value: Helper.getSafeValue(drive.status) },
      { order: 5, value: Helper.getSafeValue(drive.location) },
      { order: 6, value: Helper.getSafeValue(drive.barcode) },
      { order: 7, value: Helper.getSafeValue(drive.volser) },
      { order: 8, value: Helper.booleanToYesNo(drive.loaded) }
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
    const toBool = (v?: string) => Helper.parseBoolean(v);

    return {
      item_id: itemId,
      timestamp: get('timestamp'),
      elementAddress: get('elementAddress'),  // Keep as string (formatted label)
      elementAddressNumber: Helper.parseNumber(get('elementAddressNumber')),
      serialNumber: get('serialNumber'),
      model: get('model'),
      firmwareVersion: get('firmwareVersion'),
      status: get('status'),
      location: get('location'),
      barcode: get('barcode'),
      volser: get('volser'),
      loaded: toBool(get('loaded'))
    };
  }
}

