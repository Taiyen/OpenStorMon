import { TapeLibraryRepository } from '../../tapelibrary/repositories/TapeLibraryRepository';
import { TapeLibraryConfigurationHelper as Helper } from '../../tapelibrary/helpers/TapeLibraryConfigurationHelper';

/**
 * TS2900 Device Data Loader
 * Loads and parses device configuration data from item properties
 */
export class TS2900DeviceDataLoader {
  private repository: TapeLibraryRepository;

  constructor(repository: TapeLibraryRepository) {
    this.repository = repository;
  }

  /**
   * Load device configuration for single item
   */
  async loadOne(deviceId: string): Promise<any> {
    const props = await this.repository.getPropertiesForItem(deviceId);
    return this.parse(deviceId, props);
  }

  /**
   * Parse item properties into device configuration object
   */
  private parse(itemId: string, props: Record<string, string>): any {
    const get = (k: string) => props[k];

    return {
      item_id: itemId,
      timestamp: get('timestamp'),
      type: get('type'),

      // Basic identification
      model: get('model'),
      serialNumber: get('serialNumber'),
      firmwareVersion: get('firmwareVersion'),
      status: get('status'),

      // Capacity information
      totalSlots: Helper.parseNumber(get('totalSlots')),
      usedSlots: Helper.parseNumber(get('usedSlots')),
      totalDrives: Helper.parseNumber(get('totalDrives')),
      slotUsagePercent: Helper.parseNumber(get('slotUsagePercent'))
    };
  }
}

