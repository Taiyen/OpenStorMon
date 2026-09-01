import { TapeLibraryRepository } from '../../tapelibrary/repositories/TapeLibraryRepository';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { TapeLibraryConfigurationHelper as Helper } from '../../tapelibrary/helpers/TapeLibraryConfigurationHelper';

/**
 * Quantum Scalar specific implementation for Device data loading
 * Handles data loading and formatting for Quantum Scalar device configuration
 */
export class QuantumScalarDeviceDataLoader {
  private repository: TapeLibraryRepository;
  private hwType = HwTypeKey.QUANTUMSCALAR;

  constructor(repository: TapeLibraryRepository) {
    this.repository = repository;
  }

  /**
   * Load raw device data from repository
   * @param itemId Item identifier
   * @returns Promise with raw device data
   */
  async loadData(itemId: string): Promise<any> {
    try {
      // const deviceIds = await this.repository.getItemIdsBySubsystem(itemId, 'device', this.hwType);
      // console.log('deviceIds', deviceIds);
      // if (!deviceIds || deviceIds.length === 0) return {};

      const propsByItem = await this.repository.getPropertiesForItems([itemId]);
      //console.log('propsByItem', JSON.stringify(propsByItem));
      const mapped: Record<string, any> = {};

      Object.entries(propsByItem).forEach(([id, props]) => {
        mapped[id] = this.parse(id, props as Record<string, string>);
      });

      return mapped;
    } catch (error) {
      console.error(`[QuantumScalarDeviceDataLoader] Error loading data:`, error);
      return {};
    }
  }

  /**
   * Map flat item_properties to a normalized Quantum Scalar device object
   * Based on the configuration fields defined in Tape.ts and QuantumScalarDeviceHandler
   */
  private parse(itemId: string, props: Record<string, string>): any {
    const get = (k: string) => props[k];
    const toBool = (v?: string) => Helper.parseBoolean(v);
    const toNumber = (v?: string) => Helper.parseNumber(v);

    return {
      item_id: itemId,

      // Basic identification - Figure 170: physicalLibrary
      name: get('name'),
      serialNumber: get('serialNumber'),
      logicalSerialNumber: get('logicalSerialNumber'),
      vendorId: get('vendorId'),
      productId: get('productId'),
      firmwareVersion: get('firmwareVersion'),

      // Library mode and state - Figure 170: physicalLibrary
      mode: toNumber(get('mode')),
      modeText: get('modeText'),
      state: toNumber(get('state')),
      stateText: get('stateText'),
      operational: toBool(get('operational')),

      // Media counts - Figure 170: physicalLibrary
      mediaInStorageCount: toNumber(get('mediaInStorageCount')),
      mediaInDriveCount: toNumber(get('mediaInDriveCount')),
      mediaInIeCount: toNumber(get('mediaInIeCount')),

      // Slot counts - Figure 170: physicalLibrary
      storageSlotCount: toNumber(get('storageSlotCount')),
      assignedStorageSlotCount: toNumber(get('assignedStorageSlotCount')),
      ieSlotCount: toNumber(get('ieSlotCount')),
      assignedIeSlotCount: toNumber(get('assignedIeSlotCount')),

      // Drive counts - Figure 170: physicalLibrary
      driveCount: toNumber(get('driveCount')),
      assignedDriveCount: toNumber(get('assignedDriveCount')),

      // Library structure - Figure 170: physicalLibrary
      ieAreaCount: toNumber(get('ieAreaCount')),
      moduleCount: toNumber(get('moduleCount')),
      towerCount: toNumber(get('towerCount')),
      parkingModules: toBool(get('parkingModules')),

      // Cleaning information - Figure 170: physicalLibrary
      cleaningSlotCount: toNumber(get('cleaningSlotCount')),
      cleaningMediaCount: toNumber(get('cleaningMediaCount')),
      systemMediaCount: toNumber(get('systemMediaCount')),

      // System information - Figure 170: physicalLibrary
      libraryController: get('libraryController'),
      roboticController: get('roboticController'),
      roboticsGeneration: toNumber(get('roboticsGeneration')),
      libraryUpTime: get('libraryUpTime'),

      // Status information - Figure 127: libraryStatus
      systemStatus: toNumber(get('systemStatus')),
      systemStatusText: get('systemStatusText'),
      saveConfigurationRequired: toBool(get('saveConfigurationRequired')),
      time: get('time'),
      timeZoneOffset: toNumber(get('timeZoneOffset')),
      timeSinceEPOC: toNumber(get('timeSinceEPOC')),
      snmpStarted: toBool(get('snmpStarted')),

      // RAS information - Figure 127: libraryStatus + Figure 179: RASGroupStatus
      ras_group: toNumber(get('ras_group')),
      ras_status: toNumber(get('ras_status')),
      ras_openedTickets: toNumber(get('ras_openedTickets')),
      rasStatusText: get('rasStatusText'),

      // License information - Figure 129: license
      licensesCount: toNumber(get('licensesCount')),
      licensesInstalled: toNumber(get('licensesInstalled')),
      licensesExpired: toNumber(get('licensesExpired')),
      licensesActive: toNumber(get('licensesActive')),

      // Additional computed metrics from TapeLibraryData
      totalDrives: toNumber(get('totalDrives')),
      onlineDrives: toNumber(get('onlineDrives')),
      totalMedia: toNumber(get('totalMedia')),
      dataCartridges: toNumber(get('dataCartridges')),
      cleaningCartridges: toNumber(get('cleaningCartridges')),
      diagnosticCartridges: toNumber(get('diagnosticCartridges')),

      // Utilization calculations
      slotUtilization: toNumber(get('slotUtilization')),
      driveUtilization: toNumber(get('driveUtilization')),

      // Component counts
      elementsCount: toNumber(get('elementsCount')),
      elementsAccessible: toNumber(get('elementsAccessible')),
      elementsNotAccessible: toNumber(get('elementsNotAccessible')),
      segmentsCount: toNumber(get('segmentsCount')),

      // Summary fields
      summary_name: get('summary_name'),
      summary_model: get('summary_model'),
      summary_serialNumber: get('summary_serialNumber'),
      summary_status: get('summary_status'),
      summary_operational: toBool(get('summary_operational')),
      summary_message: get('summary_message'),

      // Timestamp
      timestamp: Helper.dateToTimestamp(get('timestamp'))
    };
  }
}
