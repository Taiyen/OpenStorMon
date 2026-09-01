import { TapeLibraryRepository } from '../../tapelibrary/repositories/TapeLibraryRepository';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { TapeLibraryConfigurationHelper as Helper } from '../../tapelibrary/helpers/TapeLibraryConfigurationHelper';

/**
 * Quantum Scalar specific implementation for Magazine data loading
 * Handles data loading and formatting for Quantum Scalar magazines configuration
 */
export class QuantumScalarMagazineDataLoader {
  private repository: TapeLibraryRepository;
  private hwType = HwTypeKey.QUANTUMSCALAR;

  constructor(repository: TapeLibraryRepository) {
    this.repository = repository;
  }

  /**
   * Load raw magazine data from repository
   * @param itemId Item identifier
   * @returns Promise with raw magazine data
   */
  async loadData(itemId: string): Promise<any> {
    try {
      const magazineIds = await this.repository.getItemIdsBySubsystem(itemId, 'magazine', this.hwType);

      if (!magazineIds || magazineIds.length === 0) return {};

      const propsByItem = await this.repository.getPropertiesForItems(magazineIds);

      const mapped: Record<string, any> = {};

      Object.entries(propsByItem).forEach(([id, props]) => {
        mapped[id] = this.parse(id, props as Record<string, string>);
      });

      return mapped;
    } catch (error) {
      console.error(`[QuantumScalarMagazineDataLoader] Error loading data:`, error);
      return {};
    }
  }

  /**
   * Map flat item_properties to a normalized Quantum Scalar magazine object
   * Based on the configuration fields defined in Tape.ts and QuantumScalarMagazineHandler
   */
  private parse(itemId: string, props: Record<string, string>): any {
    const get = (k: string) => props[k];
    const toBool = (v?: string) => Helper.parseBoolean(v);
    const toNumber = (v?: string) => Helper.parseNumber(v);

    return {
      item_id: itemId,

      // Basic identification
      id: get('id'),
      name: get('name'),
      magazineType: toNumber(get('magazineType')),

      // Coordinate information
      coordinate_frame: toNumber(get('coordinate_frame')),
      coordinate_rack: toNumber(get('coordinate_rack')),
      coordinate_section: toNumber(get('coordinate_section')),
      coordinate_column: toNumber(get('coordinate_column')),
      coordinate_row: toNumber(get('coordinate_row')),
      coordinate_type: toNumber(get('coordinate_type')),
      locationFormatted: get('locationFormatted'),

      // Magazine specific fields
      storageSlotCount: toNumber(get('storageSlotCount')),
      ieSlotCount: toNumber(get('ieSlotCount')),
      mediaInStorageCount: toNumber(get('mediaInStorageCount')),
      mediaInIECount: toNumber(get('mediaInIECount')),
      status: toNumber(get('status')),
      state: toNumber(get('state')),
      enabledRelease: toBool(get('enabledRelease')),
      removable: toBool(get('removable')),
      airgapEligible: get('airgapEligible'),
      useType: get('useType'),

      // Computed fields
      emptySlots: toNumber(get('emptySlots')),
      utilization: toNumber(get('utilization')),
      operational: toBool(get('operational')),
      statusText: get('statusText'),
      stateText: get('stateText'),

      // Summary fields
      summary_status: get('summary_status'),
      summary_operational: toBool(get('summary_operational')),
      summary_online: toBool(get('summary_online')),
      summary_variedOn: toBool(get('summary_variedOn')),
      summary_cartridgeCount: toNumber(get('summary_cartridgeCount')),
      summary_maxCartridges: toNumber(get('summary_maxCartridges')),
      summary_utilization: toNumber(get('summary_utilization')),
      summary_message: get('summary_message'),

      // Timestamp
      timestamp: Helper.dateToTimestamp(get('timestamp'))
    };
  }
}
