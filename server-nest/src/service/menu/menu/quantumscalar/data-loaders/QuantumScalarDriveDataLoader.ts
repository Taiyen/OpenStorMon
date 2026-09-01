import { DriveDataLoader } from '../../tapelibrary/base/UnifiedDrivesConfigurationPage';
import { TapeLibraryRepository } from '../../tapelibrary/repositories/TapeLibraryRepository';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { TapeLibraryConfigurationHelper as Helper } from '../../tapelibrary/helpers/TapeLibraryConfigurationHelper';

/**
 * Quantum Scalar specific implementation of DriveDataLoader
 * Handles data loading and formatting for Quantum Scalar drives configuration
 */
export class QuantumScalarDriveDataLoader implements DriveDataLoader {
  private repository: TapeLibraryRepository;
  private hwType = HwTypeKey.QUANTUMSCALAR;

  constructor(repository: TapeLibraryRepository) {
    this.repository = repository;
  }

  /**
   * Load raw drive data from repository
   * @param itemId Item identifier
   * @returns Promise with raw drive data
   */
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
      console.error(`[QuantumScalarDriveDataLoader] Error loading data:`, error);
      return null;
    }
  }

  /**
   * Parse and filter drive data for Quantum Scalar
   * @param data Raw drive data
   * @returns Processed drive data
   */
  parseData(data: any): any {
    if (!data || typeof data !== 'object') return {};
    return data;
  }

  /**
   * Map flat item_properties to a normalized Quantum Scalar drive object
   * Based on processed drive structure from QuantumScalarCollector.processDrives()
   * Matches Figure 36 documentation
   */
  private parse(itemId: string, props: Record<string, string>): any {
    const get = (k: string) => props[k];
    const toBool = (v?: string) => Helper.parseBoolean(v);
    const toNumber = (v?: string) => Helper.parseNumber(v);

    return {
      item_id: itemId,

      // Basic identification from Figure 36
      physicalSerialNumber: get('physicalSerialNumber'),
      logicalSerialNumber: get('logicalSerialNumber'),
      address: get('address'), // WWPN
      elementAddress: toNumber(get('elementAddress')),
      firmwareVersion: get('firmwareVersion'),
      driveNumber: toNumber(get('driveNumber')),

      // Coordinate information (flattened)
      coordinate_frame: toNumber(get('coordinate_frame')),
      coordinate_rack: toNumber(get('coordinate_rack')),
      coordinate_section: toNumber(get('coordinate_section')),
      coordinate_column: toNumber(get('coordinate_column')),
      coordinate_row: toNumber(get('coordinate_row')),
      coordinate_type: toNumber(get('coordinate_type')),
      location: get('location'),

      // Type information (flattened) - Figure 36
      type_domainType: toNumber(get('type_domainType')),
      type_domainTypeText: get('type_domainTypeText'),
      type_vendor: get('type_vendor'),
      type_productId: get('type_productId'),
      type_sledType: toNumber(get('type_sledType')),
      type_sledTypeText: get('type_sledTypeText'),
      type_interface: toNumber(get('type_interface')),
      type_interfaceText: get('type_interfaceText'),
      type_formFactor: get('type_formFactor'),

      // Status and mode from Figure 36
      mode: toNumber(get('mode')),
      modeText: get('modeText'),
      state: toNumber(get('state')),
      stateText: get('stateText'),
      status: toNumber(get('status')),
      statusText: get('statusText'),
      cleaningStatus: toNumber(get('cleaningStatus')),
      cleaningStatusText: get('cleaningStatusText'),

      // Ownership and media from Figure 36
      owner: get('owner'),
      barcode: get('barcode'),

      // Media home coordinate (flattened)
      mediaHomeCoordinate_frame: toNumber(get('mediaHomeCoordinate_frame')),
      mediaHomeCoordinate_rack: toNumber(get('mediaHomeCoordinate_rack')),
      mediaHomeCoordinate_section: toNumber(get('mediaHomeCoordinate_section')),
      mediaHomeCoordinate_column: toNumber(get('mediaHomeCoordinate_column')),
      mediaHomeCoordinate_row: toNumber(get('mediaHomeCoordinate_row')),
      mediaHomeCoordinate_type: toNumber(get('mediaHomeCoordinate_type')),
      mediaHomeFormatted: get('mediaHomeFormatted'),

      // Sled information from Figure 36
      sledSerialNumber: get('sledSerialNumber'),
      sledBootFirmwareVersion: get('sledBootFirmwareVersion'),
      sledAppFirmwareVersion: get('sledAppFirmwareVersion'),
      portCount: toNumber(get('portCount')),
      fipsCapable: toBool(get('fipsCapable')),

      // Settings information (flattened) - Figure 36
      settings_controlPath_primary: toBool(get('settings_controlPath_primary')),
      settings_controlPath_type: toNumber(get('settings_controlPath_type')),
      settings_controlPath_typeText: get('settings_controlPath_typeText'),
      settings_controlPath_subType: toNumber(get('settings_controlPath_subType')),
      settings_controlPath_subTypeText: get('settings_controlPath_subTypeText'),
      settings_dataPath: toNumber(get('settings_dataPath')),
      settings_dataPathText: get('settings_dataPathText'),
      settings_encryption_method: toNumber(get('settings_encryption_method')),
      settings_encryption_methodText: get('settings_encryption_methodText'),
      settings_encryption_fips: toBool(get('settings_encryption_fips')),
      settings_ipAddress: get('settings_ipAddress'),
      settings_bladeAttachedType: toNumber(get('settings_bladeAttachedType')),
      settings_bladeAttachedTypeText: get('settings_bladeAttachedTypeText'),
      settings_license: toNumber(get('settings_license')),
      settings_licenseText: get('settings_licenseText'),

      // Computed fields
      operational: toBool(get('operational')),
      loaded: toBool(get('loaded')),
      encrypted: toBool(get('encrypted')),
      generation: get('generation'),

      // Legacy compatibility fields
      id: get('id'),
      serialNumber: get('serialNumber'),
      model: get('model'),
      type: get('type'),
      driveType: get('driveType'),
      logicalLibrary: get('logicalLibrary'),
      interface: get('interface'),
      operation: get('operation'),
      accessible: get('accessible'),
      encryption: get('encryption'),
      wwnn: get('wwnn'),
      module: get('module'),
      row: get('row'),
      position: get('position'),
      powerStatus: toBool(get('powerStatus')),
      presenceStatus: toBool(get('presenceStatus')),
      errorState: toBool(get('errorState')),
      cartridgeLoaded: toBool(get('cartridgeLoaded')),
      partition: get('partition'),

      // Formatted location information
      locationFormatted: get('locationFormatted'),

      // Overall status
      overallStatus: get('overallStatus'),

      // Timestamp
      timestamp: Helper.dateToTimestamp(get('timestamp'))
    };
  }
}
