import { TapeLibraryRepository } from '../../tapelibrary/repositories/TapeLibraryRepository';
import { TapeLibraryConfigurationHelper as Helper } from '../../tapelibrary/helpers/TapeLibraryConfigurationHelper';

export class TS4500DeviceDataLoader {
  private repository: TapeLibraryRepository;

  constructor(repository: TapeLibraryRepository) {
    this.repository = repository;
  }

  async loadOne(deviceId: string): Promise<any> {
    const props = await this.repository.getPropertiesForItem(deviceId);
    return this.parse(deviceId, props);
  }

  private parse(itemId: string, props: Record<string, string>): any {
    const get = (k: string) => props[k];

    return {
      item_id: itemId,
      timestamp: get('timestamp'),
      type: get('type'),

      // Basic identification
      name: get('name'),
      serialNumber: get('serialNumber'),
      firmwareVersion: get('firmwareVersion'),
      model: get('model'),
      mtm: get('mtm'),

      // Status information
      status: get('status'),
      normalizedStatus: get('normalizedStatus'),
      statusSeverity: get('statusSeverity'),
      statusDescription: get('statusDescription'),
      requiresAttention: Helper.parseBoolean(get('requiresAttention')),

      // Capacity information
      totalSlots: Helper.parseNumber(get('totalSlots')),
      usedSlots: Helper.parseNumber(get('usedSlots')),
      totalDrives: Helper.parseNumber(get('totalDrives')),
      assignedDrives: Helper.parseNumber(get('assignedDrives')),
      totalCapacity: Helper.parseNumber(get('totalCapacity')),
      licensedCapacity: Helper.parseNumber(get('licensedCapacity')),
      totalCartridges: Helper.parseNumber(get('totalCartridges')),
      assignedCartridges: Helper.parseNumber(get('assignedCartridges')),

      // Utilization metrics
      slotUtilization: Helper.parseNumber(get('slotUtilization')),
      capacityUtilization: Helper.parseNumber(get('capacityUtilization')),

      // Byte capacity metrics
      totalNativeCapacityBytes: Helper.parseNumber(get('totalNativeCapacityBytes')),
      totalCompressedCapacityBytes: Helper.parseNumber(get('totalCompressedCapacityBytes')),
      usedCapacityBytes: Helper.parseNumber(get('usedCapacityBytes')),
      freeCapacityBytes: Helper.parseNumber(get('freeCapacityBytes')),
      capacityUtilizationBytes: Helper.parseNumber(get('capacityUtilizationBytes')),

      // Compression analysis
      averageCompressionRatio: Helper.parseNumber(get('averageCompressionRatio')),
      theoreticalCompressionRatio: Helper.parseNumber(get('theoreticalCompressionRatio')),
      compressionEfficiency: Helper.parseNumber(get('compressionEfficiency')),

      // Growth projections
      projectedFullDate: get('projectedFullDate'),
      monthlyGrowthBytes: Helper.parseNumber(get('monthlyGrowthBytes')),
      estimatedMonthsToFull: Helper.parseNumber(get('estimatedMonthsToFull')),

      // Readable formats for UI
      totalNativeCapacityTB: Helper.parseNumber(get('totalNativeCapacityTB')),
      totalCompressedCapacityTB: Helper.parseNumber(get('totalCompressedCapacityTB')),
      usedCapacityTB: Helper.parseNumber(get('usedCapacityTB')),
      freeCapacityTB: Helper.parseNumber(get('freeCapacityTB')),
      monthlyGrowthTB: Helper.parseNumber(get('monthlyGrowthTB')),

      // Capacity status summary
      capacitySummaryStatus: get('capacitySummaryStatus'),
      capacitySummaryMessage: get('capacitySummaryMessage'),
      capacityRecommendsExpansion: Helper.parseBoolean(get('capacityRecommendsExpansion')),
      capacityCompressionOptimal: Helper.parseBoolean(get('capacityCompressionOptimal')),

      // Access and operational settings
      cartridgeAccess: get('cartridgeAccess'),
      activeAccessors: get('activeAccessors'),
      elasticCapacity: get('elasticCapacity'),

      // Security and communications
      secureCommunications: get('secureCommunications'),
      autoEjectCleaningCartridges: get('autoEjectCleaningCartridges'),

      // Monitoring and detection
      vioStatus: get('vioStatus'),
      nmaDetection: get('nmaDetection'),

      // Threshold settings
      capacityUtilThresh: Helper.parseNumber(get('capacityUtilThresh')),
      dualAccessorUtilThresh: Helper.parseNumber(get('dualAccessorUtilThresh')),

      // Time and NTP configuration
      time: get('time'),
      timezone: get('timezone'),
      ntpMode: get('ntpMode'),
      primaryNtpAddress: get('primaryNtpAddress'),
      secondaryNtpAddress: get('secondaryNtpAddress'),

      // Physical location information
      location: get('location'),
      address: get('address'),
      city: get('city'),
      state: get('state'),
      country: get('country'),

      // Contact information
      contact: get('contact'),
      telephone: get('telephone'),
      secondaryTelephone: get('secondaryTelephone'),

      // Performance Report Metrics (raw API data)
      reportTime: Helper.dateToTimestamp(get('reportTime')),
      reportDuration: Helper.parseNumber(get('reportDuration')),
      mounts: Helper.parseNumber(get('mounts')),
      imports: Helper.parseNumber(get('imports')),
      exports: Helper.parseNumber(get('exports')),
      moves: Helper.parseNumber(get('moves')),
      dataReadByHostsBytes: Helper.parseNumber(get('dataReadByHostsBytes')),
      dataWrittenByHostsBytes: Helper.parseNumber(get('dataWrittenByHostsBytes')),
      dataWrittenToCartridgesBytes: Helper.parseNumber(get('dataWrittenToCartridgesBytes')),
      compressionRatio: Helper.formatCompressionRatio(Helper.parseNumber(get('compressionRatio'))),
      temperatureAverage: Helper.parseNumber(get('temperatureAverage')),
      temperatureMin: Helper.parseNumber(get('temperatureMin')),
      temperatureMax: Helper.parseNumber(get('temperatureMax')),
      humidityAverage: Helper.parseNumber(get('humidityAverage')),
      humidityMin: Helper.parseNumber(get('humidityMin')),
      humidityMax: Helper.parseNumber(get('humidityMax'))
    };
  }
}
