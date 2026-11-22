import { UNIT } from "@const/subsystemMetricsResponse.constants";
import { IDefaultSubsystem, ITechnologyHwType } from '../../Classes';
import { metricTypes } from '../../Definitions';
import { CHART_TYPE } from "@const/pageResponse.constants";
import { Color } from '@const/color.constants';
import { SubsystemConfigBuilder } from '../SubsystemConfigBuilder';

export const ibmts3500: ITechnologyHwType<IDefaultSubsystem> = {
  label: 'TS3500 Tape Library',
  status: { explicit: "device" },
  order: 3,
  subsystems: {
    device: SubsystemConfigBuilder.withLabel('Device').withConfiguration({
      model: { label: 'Model' },
      serialNumber: { label: 'Serial Number' },
      firmwareVersion: { label: 'Firmware Version' },
      location: { label: 'Location' },
      status: { label: 'Status' },
      frameCount: { label: 'Frame Count', number: true },
      logicalLibraries: { label: 'Logical Libraries', number: true },
      totalSlots: { label: 'Total Slots', number: true },
      occupiedSlots: { label: 'Occupied Slots', number: true },
      availableSlots: { label: 'Available Slots', number: true },
      slotUsagePercent: { label: 'Slot Usage (%)', number: true, unit: UNIT.percent },
      driveSlotCapacity: { label: 'Drive Slot Capacity', number: true },
      installedDrives: { label: 'Installed Drives', number: true },
      emptyDriveSlots: { label: 'Empty Drive Slots', number: true },
      ieStationCapacity: { label: 'I/E Station Capacity', number: true },
      robotCount: { label: 'Robot Count', number: true },
      mediaCount: { label: 'Media Count', number: true },
      vioEnabled: { label: 'VIO Enabled', trim: true, transform: 'booleanToYesNo' },
      encryptionLicensed: { label: 'Encryption Licensed', trim: true, transform: 'booleanToYesNo' },
      pathFailoverLicensed: { label: 'Path Failover Licensed', trim: true, transform: 'booleanToYesNo' },
      timestamp: { label: 'Last Update', number: true, unit: UNIT.timestamp }
    }).withViews({
      overview: {
        title: 'Library Information',
        keys: ['model', 'serialNumber', 'firmwareVersion', 'location', 'frameCount', 'logicalLibraries', 'totalSlots', 'driveSlotCapacity', 'installedDrives', 'vioEnabled', 'encryptionLicensed', 'pathFailoverLicensed']
      }
    })
    .withCustomLinks()
    .withOverview({
      sections: {
        configuration: {
          'Library Information': { keys: ['model', 'serialNumber', 'firmwareVersion', 'installedDrives', 'totalSlots'] }
        },
        healthStatus: true
      },
      sectionsOrder: ['healthStatus', 'configuration'],
      graphs: [
        {
          label: "Drive Statistics",
          partialMetrics: [
            {
              metric: 'drive_has_cartridge',
              color: Color.metric.primary,
              type: CHART_TYPE.line,
              stacked: false
            }],
          childSubsystem: ['drive']
        }
      ]
    }).withMetrics({
      drives_total: {
        metric: 'drives_total',
        label: 'Total Drives',
        longLabel: 'Total Drives',
        ...metricTypes.load,
      },
      drives_with_cartridge: {
        metric: 'drives_with_cartridge',
        label: 'Used Drives',
        longLabel: 'Drives With Cartridge',
        ...metricTypes.load,
      }
    }).build(),
    drive: SubsystemConfigBuilder.withoutMetrics('Drive').withConfiguration({
      name: { label: 'Name' },
      index: { label: 'Index' },
      elementAddress: { label: 'Element Address' },
      serialNumber: { label: 'Serial Number' },
      wwn: { label: 'WWN' },
      driveType: { label: 'Drive Type' },
      status: { label: 'Status' },
      hasCartridge: { label: 'Has Cartridge', trim: true, transform: 'booleanToYesNo' },
      loadedBarcode: { label: 'Loaded Barcode' },
      needsCleaning: { label: 'Needs Cleaning', trim: true, transform: 'booleanToYesNo' }
    }).withViews({
      basic: {
        title: 'Configuration',
        keys: ['name', 'index', 'serialNumber', 'wwn', 'driveType', 'hasCartridge', 'loadedBarcode', 'needsCleaning']
      }
    }).withMetrics({
      drive_has_cartridge: {
        metric: 'drive_has_cartridge',
        label: 'Has Cartridge',
        longLabel: 'Drive Has Cartridge',
        ...metricTypes.load,
      }
    }).build(),
    powersupply: SubsystemConfigBuilder.withoutMetrics('Power Supply').withConfiguration({
      frameId: { label: 'Frame ID' },
      frameName: { label: 'Frame Name' },
      powerSupplyLabel: { label: 'Label' },
      status: { label: 'Status' },
      timestamp: { label: 'Last Update', number: true, unit: UNIT.timestamp }
    }).withViews({
      overview: {
        title: 'Power Supplies Overview',
        keys: ['frameId', 'frameName', 'powerSupplyLabel']
      }
    }).build(),
    fcport: SubsystemConfigBuilder.withoutMetrics('FC Port').withConfiguration({
      type: { label: 'Type' },
      name: { label: 'Name' },
      portId: { label: 'Port ID', number: true },
      portNumber: { label: 'Port Number', number: true },
      wwpn: { label: 'WWPN' },
      serialNumber: { label: 'Serial Number' },
      driveName: { label: 'Drive Name' },
      driveIndex: { label: 'Drive Index', number: true },
      driveSerialNumber: { label: 'Drive Serial Number' },
      driveWWN: { label: 'Drive WWN' },
      state: { label: 'State' },
      status: { label: 'Status' },
      speed: { label: 'Speed' },
      topology: { label: 'Topology' },
      timestamp: { label: 'Last Update', number: true, unit: UNIT.timestamp }
    }).withViews({
      overview: {
        title: 'All FC Ports',
        keys: ['type', 'name', 'driveName', 'portId', 'portNumber', 'wwpn', 'state', 'speed', 'topology']
      }
    }).build(),
    logicallibrary: SubsystemConfigBuilder.withoutMetrics('Logical Library').withConfiguration({
      name: { label: 'Name' },
      fullName: { label: 'Full Name' },
      index: { label: 'Index', number: true },
      deviceId: { label: 'Device ID (WWN)' },
      allocatedDrives: { label: 'Allocated Drives', number: true },
      allocatedCartridges: { label: 'Allocated Cartridges', number: true },
      description: { label: 'Description' },
      operationalStatus: { label: 'Operational Status' },
      availability: { label: 'Availability' },
      mediaFlipSupported: { label: 'Media Flip Supported', transform: 'booleanToYesNo' },
      timestamp: { label: 'Last Update', number: true, unit: UNIT.timestamp }
    }).withViews({
      overview: {
        title: 'Logical Libraries Overview',
        keys: ['name', 'index', 'deviceId', 'allocatedDrives', 'allocatedCartridges', 'operationalStatus', 'description']
      }
    }).build()
  }
};
