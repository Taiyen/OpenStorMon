import { TapeLibraryRepository } from '../../tapelibrary/repositories/TapeLibraryRepository';
import { TapeLibraryConfigurationHelper as Helper } from '../../tapelibrary/helpers/TapeLibraryConfigurationHelper';

/**
 * TS3500 Device Data Loader
 * Loads and parses device configuration data from item properties
 */
export class TS3500DeviceDataLoader {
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
      location: get('location'),
      status: get('status'),

      // Frame and library information
      frameCount: Helper.parseNumber(get('frameCount')),
      logicalLibraries: Helper.parseNumber(get('logicalLibraries')),

      // Slot information
      totalSlots: Helper.parseNumber(get('totalSlots')),
      occupiedSlots: Helper.parseNumber(get('occupiedSlots')),
      availableSlots: Helper.parseNumber(get('availableSlots')),
      slotUsagePercent: Helper.parseNumber(get('slotUsagePercent')),

      // Drive information
      driveSlotCapacity: Helper.parseNumber(get('driveSlotCapacity')),
      installedDrives: Helper.parseNumber(get('installedDrives')),
      emptyDriveSlots: Helper.parseNumber(get('emptyDriveSlots')),

      // I/E Station information
      ieStationCapacity: Helper.parseNumber(get('ieStationCapacity')),

      // Other counts
      robotCount: Helper.parseNumber(get('robotCount')),
      mediaCount: Helper.parseNumber(get('mediaCount')),

      // Features (parse booleans)
      vioEnabled: Helper.parseBoolean(get('vioEnabled')),
      encryptionLicensed: Helper.parseBoolean(get('encryptionLicensed')),
      pathFailoverLicensed: Helper.parseBoolean(get('pathFailoverLicensed'))
    };
  }
}
