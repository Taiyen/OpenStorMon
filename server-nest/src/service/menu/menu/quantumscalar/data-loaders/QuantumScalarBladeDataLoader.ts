import { TapeLibraryRepository } from '../../tapelibrary/repositories/TapeLibraryRepository';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { TapeLibraryConfigurationHelper as Helper } from '../../tapelibrary/helpers/TapeLibraryConfigurationHelper';

/**
 * Quantum Scalar specific implementation for Blade data loading
 * Handles data loading and formatting for Quantum Scalar blades configuration
 */
export class QuantumScalarBladeDataLoader {
  private repository: TapeLibraryRepository;
  private hwType = HwTypeKey.QUANTUMSCALAR;

  constructor(repository: TapeLibraryRepository) {
    this.repository = repository;
  }

  /**
   * Load raw blade data from repository
   * @param itemId Item identifier
   * @returns Promise with raw blade data
   */
  async loadData(itemId: string): Promise<any> {
    try {
      const bladeIds = await this.repository.getItemIdsBySubsystem(itemId, 'blade', this.hwType);

      if (!bladeIds || bladeIds.length === 0) return {};

      const propsByItem = await this.repository.getPropertiesForItems(bladeIds);

      const mapped: Record<string, any> = {};

      Object.entries(propsByItem).forEach(([id, props]) => {
        mapped[id] = this.parse(id, props as Record<string, string>);
      });

      return mapped;
    } catch (error) {
      console.error(`[QuantumScalarBladeDataLoader] Error loading data:`, error);
      return {};
    }
  }

  /**
   * Map flat item_properties to a normalized Quantum Scalar blade object
   * Based on the configuration fields defined in Tape.ts and QuantumScalarBladeHandler
   */
  private parse(itemId: string, props: Record<string, string>): any {
    const get = (k: string) => props[k];
    const toBool = (v?: string) => Helper.parseBoolean(v);
    const toNumber = (v?: string) => Helper.parseNumber(v);

    return {
      item_id: itemId,

      // Basic identification
      serialNumber: get('serialNumber'),
      name: get('name'),
      bladeType: toNumber(get('bladeType')),
      firmwareVersion: get('firmwareVersion'),
      typeDescription: get('typeDescription'),

      // Coordinate information
      coordinate_frame: toNumber(get('coordinate_frame')),
      coordinate_rack: toNumber(get('coordinate_rack')),
      coordinate_section: toNumber(get('coordinate_section')),
      coordinate_column: toNumber(get('coordinate_column')),
      coordinate_row: toNumber(get('coordinate_row')),
      coordinate_type: toNumber(get('coordinate_type')),
      locationFormatted: get('locationFormatted'),

      // Operational status
      operational: toBool(get('operational')),

      // Summary fields
      summary_status: get('summary_status'),
      summary_operational: toBool(get('summary_operational')),
      summary_type: get('summary_type'),
      summary_firmwareVersion: get('summary_firmwareVersion'),
      summary_location: get('summary_location'),
      summary_message: get('summary_message'),

      // Timestamp
      timestamp: Helper.dateToTimestamp(get('timestamp'))
    };
  }
}
