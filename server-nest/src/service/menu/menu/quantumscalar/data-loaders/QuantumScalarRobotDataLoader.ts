import { TapeLibraryRepository } from '../../tapelibrary/repositories/TapeLibraryRepository';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { TapeLibraryConfigurationHelper as Helper } from '../../tapelibrary/helpers/TapeLibraryConfigurationHelper';

/**
 * Quantum Scalar specific implementation for Robot data loading
 * Handles data loading and formatting for Quantum Scalar robots configuration
 */
export class QuantumScalarRobotDataLoader {
  private repository: TapeLibraryRepository;
  private hwType = HwTypeKey.QUANTUMSCALAR;

  constructor(repository: TapeLibraryRepository) {
    this.repository = repository;
  }

  /**
   * Load raw robot data from repository
   * @param itemId Item identifier
   * @returns Promise with raw robot data
   */
  async loadData(itemId: string): Promise<any> {
    try {
      const robotIds = await this.repository.getItemIdsBySubsystem(itemId, 'robot', this.hwType);
      if (!robotIds || robotIds.length === 0) return {};

      const propsByItem = await this.repository.getPropertiesForItems(robotIds);
      const mapped: Record<string, any> = {};

      Object.entries(propsByItem).forEach(([id, props]) => {
        mapped[id] = this.parse(id, props as Record<string, string>);
      });

      return mapped;
    } catch (error) {
      console.error(`[QuantumScalarRobotDataLoader] Error loading data:`, error);
      return {};
    }
  }

  /**
   * Map flat item_properties to a normalized Quantum Scalar robot object
   * Based on the configuration fields defined in Tape.ts and QuantumScalarRobotHandler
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
      id: get('id'), 
      firmwareVersion: get('firmwareVersion'),
      generation: get('generation'),

      // Status information
      state: toNumber(get('state')),
      status: toNumber(get('status')),
      stateText: get('stateText'),
      statusText: get('statusText'),
      parked: toBool(get('parked')),
      present: toBool(get('present')),
      operational: toBool(get('operational')),

      // Coordinate information
      coordinate_frame: toNumber(get('coordinate_frame')),
      coordinate_rack: toNumber(get('coordinate_rack')),
      coordinate_section: toNumber(get('coordinate_section')),
      coordinate_column: toNumber(get('coordinate_column')),
      coordinate_row: toNumber(get('coordinate_row')),
      coordinate_type: toNumber(get('coordinate_type')),
      coordinate_position: toNumber(get('coordinate_position')),
      locationFormatted: get('locationFormatted'),

      // Summary field
      summary_message: get('summary_message'),

      // Timestamp
      timestamp: Helper.dateToTimestamp(get('timestamp'))
    };
  }
}
