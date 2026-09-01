import { DriveDataLoader } from '../../tapelibrary/base/UnifiedDrivesConfigurationPage';
import { TapeLibraryRepository } from '../../tapelibrary/repositories/TapeLibraryRepository';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { UNIT } from '@xormon/common/constants/subsystemMetricsResponse.constants';
import { URL } from '../../URL';
import { TapeLibraryConfigurationHelper as Helper } from '../../tapelibrary/helpers/TapeLibraryConfigurationHelper';

/**
 * TS4500-specific implementation of DriveDataLoader
 * Handles data loading and formatting for IBM TS4500 drives configuration
 */
export class TS4500DriveDataLoader implements DriveDataLoader {
  private repository: TapeLibraryRepository;
  private hwType = HwTypeKey.IBMTS4500;

  constructor(repository: TapeLibraryRepository) {
    this.repository = repository;
  }

  async loadData(itemId: string): Promise<any> {
    try {
      const driveIds = await this.repository.getItemIdsBySubsystem(itemId, 'drive', this.hwType);
      if (!driveIds || driveIds.length === 0) return {};
      const propsByItem = await this.repository.getPropertiesForItems(driveIds);
      const mapped: Record<string, any> = {};
      Object.entries(propsByItem).forEach(([id, props]) => {
        mapped[id] = this.parse(id, props as Record<string, string>);
      });
      return mapped;
    } catch (error) {
      // console.error(`[TS4500DriveDataLoader] Error loading data:`, error);
      return null;
    }
  }

  parseData(data: any): any {
    if (!data || typeof data !== 'object') return {};
    //console.log(`[TS4500DriveDataLoader] Parsed ${Object.keys(data).length} drives`);
    return data;
  }

  getBasicHeaders(): any[] { return []; }
  getTechnicalHeaders(): any[] { return []; }
  formatBasicRow(_driveKey: string, _drive: any): any[] { return []; }
  formatTechnicalRow(_driveKey: string, _drive: any): any[] { return []; }

  /**
   * Map flat item_properties to a normalized TS4500 drive object
   */
  private parse(itemId: string, props: Record<string, string>): any {
    const get = (k: string) => props[k];
    const toBool = (v?: string) => Helper.parseBoolean(v);

    return {
      item_id: itemId,
      timestamp: get('timestamp'),
      location: get('location'),
      column: get('column'),
      row: get('row'),
      frameId: get('frameId'),
      serialNumber: get('serialNumber'),
      model: get('model'),
      mtm: get('mtm'),
      firmware: get('firmware'),
      interfaceType: get('interfaceType'),
      interfaceMode: get('interfaceMode'),
      wwnn: get('wwnn'),
      mediaType: get('mediaType'),
      encryptionCapable: toBool(get('encryptionCapable')),
      compressionCapable: toBool(get('compressionCapable')),
      operation: get('operation'),
      powerStatus: get('powerStatus'),
      presenceStatus: get('presenceStatus'),
      cartridgeLoaded: toBool(get('cartridgeLoaded')),
      currentVolser: get('currentVolser'),
      status: get('status'),
      logicalLibrary: get('logicalLibrary'),
      logicalLibraryId: get('logicalLibraryId'),
      reportTime: Helper.dateToTimestamp(get('reportTime')),
      reportDuration: get('reportDuration'),
      reportMounts: get('reportMounts'),
      reportCleans: get('reportCleans'),
      reportDataReadByHostBytes: get('reportDataReadByHostBytes'),
      reportDataWrittenByHostBytes: get('reportDataWrittenByHostBytes'),
      reportDataWrittenToCartridgesBytes: get('reportDataWrittenToCartridgesBytes'),
      reportErrorsCorrectedRead: get('reportErrorsCorrectedRead'),
      reportErrorsCorrectedWrite: get('reportErrorsCorrectedWrite'),
      reportErrorsUncorrected: get('reportErrorsUncorrected'),
      reportCompressionRatio: Helper.formatCompressionRatio(Helper.parseNumber(get('reportCompressionRatio'))),
      reportTemperatureAverage: get('reportTemperatureAverage'),
      reportTemperatureMin: get('reportTemperatureMin'),
      reportTemperatureMax: get('reportTemperatureMax'),
      reportHumidityAverage: get('reportHumidityAverage'),
      reportHumidityMin: get('reportHumidityMin'),
      reportHumidityMax: get('reportHumidityMax')
    };
  }
}
