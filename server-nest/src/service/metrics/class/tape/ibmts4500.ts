import { UNIT } from "@const/subsystemMetricsResponse.constants";
import { IDefaultSubsystem, IUnitEvidence, IWithheldColumn, ITechnologyHwType } from '../../Classes';
import { UNIT_PREFIX, CHART_TYPE } from "@const/pageResponse.constants";
import { Color } from '@const/color.constants';
import { SubsystemConfigBuilder } from '../SubsystemConfigBuilder';
import { MenuLink } from "@dto/menuResponse.dto";

export const TS4500_REPORT_VOLUME_NOTE = 'The unit is not confirmed. The collector turns the report value from MB into TB by '
  + 'dividing by 1024*1024, a binary step, while the unit says terabytes (TB); which is right depends on the unit of the '
  + 'TS4500 report fields (dataReadByHosts, dataWrittenByHosts, dataWrittenToCartridges). It also stores the volume of '
  + 'one report under the report time without dividing by the report duration, so "per hour" holds only when a report '
  + 'covers exactly one hour. The TS4500 report documentation settles both.';

export const TS4500_REPORT_COUNT_NOTE = 'The count is copied from one TS4500 report, so it covers the report interval, which '
  + 'is not confirmed; without it a count per report cannot be told from a count per hour. The TS4500 report '
  + 'documentation settles it.';

export const TS4500_DEVICE_THROUGHPUT = ['read_max', 'write_max', 'data_rate_max', 'compressed_data_write_max'];

export const TS4500_DEVICE_COUNTS = ['mounts_max', 'imports_max', 'exports_max', 'moves_max'];

export const TS4500_DRIVE_THROUGHPUT = ['read_max', 'write_max', 'data_rate_max', 'compressed_data_write_max'];

export const TS4500_DRIVE_COUNTS = ['mounts_max', 'cleans_max', 'read_error_max', 'write_error_max', 'uncorected_error_max'];

export const TS4500_REPORT_VOLUME_SAID = 'The unit of this value is not confirmed yet.';

export const TS4500_REPORT_COUNT_SAID = 'The period each count covers is not confirmed yet.';

export function notesFor(metrics: string[], evidence: string, said: string): { [metric: string]: IUnitEvidence } {
  return Object.fromEntries(metrics.map(metric => [metric, { said, evidence }]));
}

// Columns stored but not exposed as metrics; `reason` is for devs, `label`/`said` is what a user is told.
export const TS4500_DRIVE_WITHHELD: { [column: string]: IWithheldColumn } = {
  utilization_percent: {
    label: 'Drive utilization',
    said: 'An estimate set from the drive\'s state, not a measurement, so it is not offered as a metric.',
    reason: 'Not measured. The collector sets it from the drive\'s operation state by fixed numbers '
      + '(loading 90, ready 70, unloading 80, unloaded 10, anything else 0), and NG draws no chart of it. Offered as a '
      + 'metric it would pass an estimate off as utilization.',
  },
  drive_cartridge_name: {
    label: 'Loaded cartridge',
    said: 'The name of the loaded cartridge is text, not a measure; the drive property Current Volser shows it.',
    reason: 'Text, not a number: the volser of the loaded cartridge, or an empty string. The hourly and '
      + 'daily tables take MAX over it, which for text is the alphabetically last name, not a value of any measure. The '
      + 'drive property Current Volser (currentVolser) shows the same fact.',
  },
  drive_operation: {
    label: 'Drive state',
    said: 'A state, not a quantity; the drive property Operation shows it in words.',
    reason: 'A state code, not a quantity: 0 not online or unknown, 1 empty, 2 loading, 3 ready, 4 unloading, '
      + '5 unloaded. An unknown state is also stored as 0, so 0 means two things. The drive property Operation '
      + '(operation) shows the state as text.',
  },
};

// Operation values as reported by the drive library; 'unknown' covers no report or an offline drive.
export const TS4500_DRIVE_OPERATIONS = [
  { value: 'empty', meaning: 'No cartridge is present.' },
  { value: 'loading', meaning: 'Cartridge is loading and doing initial optimization after first mount.' },
  { value: 'ready', meaning: 'Cartridge is loaded and ready for host operations.' },
  { value: 'unloading', meaning: 'Cartridge is unloading after eject.' },
  { value: 'unloaded', meaning: 'Cartridge is ejected but still present.' },
  { value: 'unknown', meaning: 'The library reported no state for the drive, or the drive is not online.' },
];

export const ibmts4500: ITechnologyHwType<IDefaultSubsystem> = {
  label: 'TS4500 Tape Library',
  status: { explicit: "device" },
  order: 5,
  topology: {
    menuItem: new MenuLink('TS4500 Tape Library', 'ibmts4500/topology', 'topology'),
    topologies: {
      'tape-topology-v2': {
        label: 'Drives - Ports'
      },
      'switch-tape': {
        label: 'SAN - Tape'
      }
    }
  },
  subsystems: {
    //device: SubsystemConfigBuilder.createStandardSubsystem('Device'),
    device: {
      label: 'Device',
      customLinks: true,
      template: {
        inheritFromSummary: true
      },
      overview: {
        sections: {
          configuration: {
            'Library Information': { keys: ['model', 'name', 'serialNumber', 'firmwareVersion', 'totalDrives'] },
            'Cartridge Count': { keys: ['totalCapacity', 'licensedCapacity', 'assignedCartridges', 'totalCartridges'] },
            'System Status': { keys: ['cartridgeAccess', 'activeAccessors', 'elasticCapacity', 'secureCommunications', 'vioStatus', 'ntpMode', 'nmaDetection', 'time'] }
          },
          capacity: {
            showTotal: true,
            showUsed: false,
            showFree: false
          },
          healthStatus: true
        },
        sectionsOrder: ['healthStatus', 'capacity', 'configuration'],
        graphs: [
          // Device throughput metrics with 1h data
          {
            label: "Device Write",
            partialMetrics: [{
              metric: 'write_max',
              color: Color.metric.primary,
              type: CHART_TYPE.line,
              stacked: false
            }],
            overrideInterval: 60
          },
          {
            label: "Device Read",
            partialMetrics: [{
              metric: 'read_max',
              color: Color.metric.primary,
              type: CHART_TYPE.line,
              stacked: false
            }],
            overrideInterval: 60
          },
          {
            label: "Device Compressed Write",
            partialMetrics: [{
              metric: 'compressed_data_write_max',
              color: Color.metric.primary,
              type: CHART_TYPE.line,
              stacked: false
            }],
            overrideInterval: 60
          },
          {
            label: "Device Compression Ratio",
            partialMetrics: [{
              metric: 'compression_ratio_max',
              color: Color.metric.primary,
              type: CHART_TYPE.line,
              stacked: false
            }],
            overrideInterval: 60
          },
          // Drives aggregated metrics with 1h data
          {
            label: "Drives Write",
            partialMetrics: [{
              metric: 'write_max',
              color: Color.metric.primary,
              type: CHART_TYPE.line,
              stacked: false
            }],
            childSubsystem: ['drive'],
            overrideInterval: 60
          },
          {
            label: "Drives Read",
            partialMetrics: [{
              metric: 'read_max',
              color: Color.metric.primary,
              type: CHART_TYPE.line,
              stacked: false
            }],
            childSubsystem: ['drive'],
            overrideInterval: 60
          },
          {
            label: "Drives Compressed Write",
            partialMetrics: [{
              metric: 'compressed_data_write_max',
              color: Color.metric.primary,
              type: CHART_TYPE.line,
              stacked: false
            }],
            childSubsystem: ['drive'],
            overrideInterval: 60
          },
          {
            label: "Drives Compression Ratio",
            partialMetrics: [{
              metric: 'compression_ratio_max',
              color: Color.metric.primary,
              type: CHART_TYPE.line,
              stacked: false
            }],
            childSubsystem: ['drive'],
            overrideInterval: 60
          },
          {
            label: "Drive Statistics",
            partialMetrics: [{
              metric: 'drives_total',
              color: Color.metric.total,
              type: CHART_TYPE.line,
              stacked: false
            },
            {
              metric: 'drives_with_cartridge',
              color: Color.metric.used,
              type: CHART_TYPE.line,
              stacked: false
            }]
          }
        ]
      },
      configuration: {
        name: {
          label: 'Library Name'
        },
        serialNumber: {
          label: 'Serial Number'
        },
        firmwareVersion: {
          label: 'Firmware Version'
        },
        model: {
          label: 'Model'
        },
        mtm: {
          label: 'MTM'
        },
        statusDescription: {
          label: 'Status Description'
        },
        requiresAttention: {
          label: 'Requires Attention'
        },
        totalSlots: {
          label: 'Total Slots'
        },
        usedSlots: {
          label: 'Used Slots'
        },
        totalDrives: {
          label: 'Total Drives'
        },
        assignedDrives: {
          label: 'Assigned Drives'
        },
        totalCapacity: {
          label: 'Total'
        },
        licensedCapacity: {
          label: 'Licensed'
        },
        totalCartridges: {
          label: 'Total Cartridges'
        },
        assignedCartridges: {
          label: 'Assigned'
        },
        capacityUtilization: {
          label: 'Capacity Utilization'
        },
        // Access and operational settings
        cartridgeAccess: { label: 'Cartridge Access' },
        activeAccessors: { label: 'Active Accessors' },
        elasticCapacity: { label: 'Elastic Capacity' },
        secureCommunications: { label: 'Secure Communications' },
        vioStatus: { label: 'VIO Status' },
        ntpMode: { label: 'NTP Mode' },
        nmaDetection: { label: 'NMA Detection' },
        time: { label: 'Server Time' }
      },
      metrics: { ...SubsystemConfigBuilder.standardMetrics(), ...SubsystemConfigBuilder.libraryMetrics() },
      metadata: {
        unitNeedsEvidence: {
          ...notesFor(TS4500_DEVICE_THROUGHPUT, TS4500_REPORT_VOLUME_NOTE, TS4500_REPORT_VOLUME_SAID),
          ...notesFor(TS4500_DEVICE_COUNTS, TS4500_REPORT_COUNT_NOTE, TS4500_REPORT_COUNT_SAID),
        },
      },
    },
    logicallibrary: {
      label: 'Logical Library',
      configuration: {
        name: { label: 'Library Name' },
        mediaType: { label: 'Media Type' },
        drives: { label: 'Total Drives', number: true },
        virtualSlots: { label: 'Virtual Slots', number: true },
        virtualIOSlots: { label: 'Virtual I/O Slots', number: true },
        assignedCartridges: { label: 'Assigned Cartridges', number: true },
        encryptionMethod: { label: 'Encryption Method' },
        encryptionTypeDescription: { label: 'Encryption Type Description' },
        timestamp: { label: 'Last Update', number: true, unit: UNIT.timestamp }
      },
      views: {
        overview: {
          title: 'Logical Libraries Overview',
          keys: ['name', 'mediaType', 'drives', 'virtualSlots', 'virtualIOSlots', 'assignedCartridges', 'encryptionTypeDescription']
        }
      },
      metrics: {
        ...SubsystemConfigBuilder.standardMetrics(),
      }
    },
    // Drive with specific metrics
    drive: {
      ...SubsystemConfigBuilder.withLabel('Drive').withMetrics([
        SubsystemConfigBuilder.driveMetrics(),
        SubsystemConfigBuilder.driveOperationsMetrics(),
        SubsystemConfigBuilder.driveThroughputMetrics(),
        SubsystemConfigBuilder.driveErrorsMetrics()]).withConfiguration({
          location: { label: 'Location' },
          frameId: { label: 'Frame' },
          column: { label: 'Column', number: true },
          row: { label: 'Row', number: true },
          serialNumber: { label: 'Serial Number' },
          model: { label: 'Model' },
          mtm: { label: 'MTM' },
          firmware: { label: 'Firmware' },
          logicalLibrary: { label: 'Logical Library' },
          interfaceType: { label: 'Interface Type' },
          interfaceMode: { label: 'Interface Mode' },
          wwnn: { label: 'WWNN' },
          operation: { label: 'Operation', values: TS4500_DRIVE_OPERATIONS },
          currentVolser: { label: 'Current Volser' },
          powerStatus: { label: 'Power Status' },
          presenceStatus: { label: 'Presence Status' },
          cartridgeLoaded: { label: 'Cartridge Loaded' },
          encryptionCapable: { label: 'Encryption Capable' },
          compressionCapable: { label: 'Compression Capable' },

          // Drive Report Metrics (from drive reports API)
          reportTime: { label: 'Time', number: true, unit: UNIT.timestamp },
          reportDuration: { label: 'Duration (seconds)', number: true },
          reportMounts: { label: 'Mounts', number: true },
          reportCleans: { label: 'Cleans', number: true },
          reportDataReadByHostBytes: { label: 'Data Read by Host', number: true, unit: UNIT.bytes, prefix: UNIT_PREFIX.tera, decimal: 0, multiplier: 1024 },
          reportDataWrittenByHostBytes: { label: 'Data Written by Host', number: true, unit: UNIT.bytes, prefix: UNIT_PREFIX.tera, decimal: 0, multiplier: 1024 },
          reportDataWrittenToCartridgesBytes: { label: 'Data Written to Cartridges', number: true, unit: UNIT.bytes, prefix: UNIT_PREFIX.tera, decimal: 0, multiplier: 1024 },
          reportErrorsCorrectedRead: { label: 'Corrected Read Errors', number: true },
          reportErrorsCorrectedWrite: { label: 'Corrected Write Errors', number: true },
          reportErrorsUncorrected: { label: 'Uncorrected Errors', number: true },
          reportCompressionRatio: { label: 'Compression Ratio', string: true },
          reportTemperatureAverage: { label: 'Average Temperature', number: true, unit: UNIT.temperature },
          reportTemperatureMin: { label: 'Minimum Temperature', number: true, unit: UNIT.temperature },
          reportTemperatureMax: { label: 'Maximum Temperature', number: true, unit: UNIT.temperature },
          reportHumidityAverage: { label: 'Average Humidity', number: true, unit: UNIT.percent },
          reportHumidityMin: { label: 'Minimum Humidity', number: true, unit: UNIT.percent },
          reportHumidityMax: { label: 'Maximum Humidity', number: true, unit: UNIT.percent },

          timestamp: { label: 'Last Update', number: true, unit: UNIT.timestamp }
        }).build(),
      views: {
        basic: {
          title: 'Basic Information',
          keys: ['location', 'frameId', 'column', 'row', 'serialNumber', 'model', 'mtm', 'firmware', 'logicalLibrary', 'timestamp']
        },
        technical: {
          title: 'Technical Details',
          keys: ['location', 'interfaceType', 'interfaceMode', 'wwnn', 'operation', 'currentVolser', 'powerStatus', 'presenceStatus', 'cartridgeLoaded', 'encryptionCapable', 'compressionCapable']
        },
        performance: {
          title: 'Performance Reports',
          keys: ['location', 'reportTime', 'reportDuration', 'reportMounts', 'reportCleans', 'reportDataReadByHostBytes', 'reportDataWrittenByHostBytes', 'reportDataWrittenToCartridgesBytes', 'reportCompressionRatio']
        },
        errors: {
          title: 'Error Reports',
          keys: ['location', 'reportErrorsCorrectedRead', 'reportErrorsCorrectedWrite', 'reportErrorsUncorrected']
        },
        environment: {
          title: 'Environmental Reports',
          keys: ['location', 'reportTemperatureAverage', 'reportTemperatureMin', 'reportTemperatureMax', 'reportHumidityAverage', 'reportHumidityMin', 'reportHumidityMax']
        }
      },
      metadata: {
        withheld: TS4500_DRIVE_WITHHELD,
        unitNeedsEvidence: {
          ...notesFor(TS4500_DRIVE_THROUGHPUT, TS4500_REPORT_VOLUME_NOTE, TS4500_REPORT_VOLUME_SAID),
          ...notesFor(TS4500_DRIVE_COUNTS, TS4500_REPORT_COUNT_NOTE, TS4500_REPORT_COUNT_SAID),
        },
      },
    },
    // Frame subsystem with comprehensive configuration
    frame: SubsystemConfigBuilder.withoutMetrics('Frame')
      .withExcludedTools({
        alerting: true,
        customGroup: true,
        reporter: {
          performance: true
        },
        exporter: {
          performance: true
        }
      })
      .withConfiguration({
        // Basic identification
        location: { label: 'Location' },
        frameIdentifier: { label: 'Frame Identifier' },
        frameId: { label: 'Frame ID' },
        serialNumber: { label: 'Serial Number' },
        mtm: { label: 'MTM' },
        mediaType: { label: 'Media Type' },

        // Status information
        state: { label: 'State' },
        normalizedStatus: { label: 'Normalized Status' },
        statusSeverity: { label: 'Status Severity' },
        statusDescription: { label: 'Status Description' },
        requiresAttention: { label: 'Requires Attention' },

        // Frame type information
        frameType: { label: 'Frame Type' },
        frameTypeDescription: { label: 'Frame Type Description' },

        // Capacity and utilization
        slots: { label: 'Slots', number: true },
        cartridges: { label: 'Cartridges', number: true },
        slotUtilization: { label: 'Slot Utilization', number: true, unit: UNIT.percent },
        drives: { label: 'Drives', number: true },
        ioStations: { label: 'I/O Stations', number: true },
        powerSupplies: { label: 'Power Supplies', number: true },
        ethernetPorts: { label: 'Ethernet Ports', number: true },

        // Door status
        frontDoor: { label: 'Front Door' },
        frontDoorLastChanged: { label: 'Front Door Last Changed' },
        rearDoor: { label: 'Rear Door' },
        rearDoorLastChanged: { label: 'Rear Door Last Changed' },
        sideDoor: { label: 'Side Door' },
        sideDoorLastChanged: { label: 'Side Door Last Changed' },

        // Calculated fields
        driveCount: { label: 'Drive Count', number: true },
        totalSlots: { label: 'Total Slots', number: true },
        usedSlots: { label: 'Used Slots', number: true },
        freeSlots: { label: 'Free Slots', number: true },
        utilizationPercentage: { label: 'Utilization Percentage', number: true, unit: UNIT.percent },

        // Byte capacity metrics
        totalNativeCapacityTB: { label: 'Total Native Capacity', number: true, unit: UNIT.tebibytes },
        usedCapacityTB: { label: 'Used Capacity', number: true, unit: UNIT.tebibytes },
        freeCapacityTB: { label: 'Free Capacity', number: true, unit: UNIT.tebibytes },
        capacityUtilization: { label: 'Capacity Utilization', number: true, unit: UNIT.percent },
        cartridgeCount: { label: 'Cartridge Count', number: true },
        averageCapacityPerSlot: { label: 'Average Capacity Per Slot', number: true },
        averageCapacityPerSlotTB: { label: 'Average Capacity Per Slot', number: true, unit: UNIT.tebibytes },

        timestamp: { label: 'Timestamp', number: true, unit: UNIT.timestamp }
      }).withViews({
        overview: {
          title: 'Frame Overview',
          keys: ['frameId', 'serialNumber', 'state', 'slots', 'cartridges', 'drives']
        },
        capacity: {
          title: 'Capacity Details',
          keys: ['totalSlots', 'usedSlots', 'freeSlots', 'totalNativeCapacityTB', 'usedCapacityTB', 'freeCapacityTB', 'cartridgeCount', 'averageCapacityPerSlotTB']
        },
        components: {
          title: 'Components',
          keys: ['drives', 'ioStations', 'powerSupplies', 'ethernetPorts']
        },
        doors: {
          title: 'Door Status',
          keys: ['frontDoor', 'frontDoorLastChanged', 'rearDoor', 'rearDoorLastChanged', 'sideDoor', 'sideDoorLastChanged']
        }
      }).build(),
    // I/O Station subsystem
    iostation: SubsystemConfigBuilder.withoutMetrics('I/O Station')
      .withExcludedTools({
        alerting: true,
        customGroup: true,
        reporter: {
          performance: true
        },
        exporter: {
          performance: true
        }
      })
      .withConfiguration({
        location: { label: 'Location' },
        frameId: { label: 'Frame ID' },
        state: { label: 'State' },

        // Door status
        doorOpened: { label: 'Door Opened' },
        doorLastChanged: { label: 'Door Last Changed' },

        // Magazine details
        ioSlots: { label: 'I/O Slots', number: true },
        mediaType: { label: 'Media Type' },
        contentsVolser: { label: 'Contents VOLSERs' },
        contentsInternalAddress: { label: 'Contents Internal Address' },

        timestamp: { label: 'Last Update', number: true, unit: UNIT.timestamp }
      }).withViews({
        overview: {
          title: 'I/O Stations Overview',
          keys: ['location', 'frameId', 'state', 'doorOpened', 'doorLastChanged', 'ioSlots', 'mediaType']
        }
      }).build(),
    // Power Supply subsystem
    powersupply: SubsystemConfigBuilder.withoutMetrics('Power Supply')
      .withExcludedTools({
        alerting: true,
        customGroup: true,
        reporter: {
          performance: true
        },
        exporter: {
          performance: true
        }
      })
      .withConfiguration({
        location: { label: 'Location' },
        frameId: { label: 'Frame ID' },
        state: { label: 'State' },

        timestamp: { label: 'Last Update', number: true, unit: UNIT.timestamp }
      }).withViews({
        overview: {
          title: 'Power Supplies Overview',
          keys: ['location', 'frameId', 'state']
        }
      }).build(),
    // Ethernet Port subsystem
    ethernetport: SubsystemConfigBuilder.withoutMetrics('Ethernet Port')
      .withExcludedTools({
        alerting: true,
        customGroup: true,
        reporter: {
          performance: true
        },
        exporter: {
          performance: true
        }
      })
      .withConfiguration({
        location: { label: 'Location' },
        frameId: { label: 'Frame ID' },
        state: { label: 'State' },
        macAddress: { label: 'MAC Address' },
        ipv4: { label: 'IPv4 Configuration' },
        ipv6: { label: 'IPv6 Configuration' },

        timestamp: { label: 'Last Update', number: true, unit: UNIT.timestamp }
      }).withViews({
        overview: {
          title: 'Ethernet Ports Overview',
          keys: ['location', 'frameId', 'macAddress', 'state']
        }
      }).build(),
    fcport: SubsystemConfigBuilder.withoutMetrics('FC Port')
      .withExcludedTools({
        alerting: true,
        customGroup: true,
        reporter: {
          performance: true
        },
        exporter: {
          performance: true
        }
      })
      .withConfiguration({
        location: { label: 'Location' },
        frameId: { label: 'Frame ID' },
        driveLocation: { label: 'Drive Location' },
        driveSn: { label: 'Drive Serial Number' },
        portNumber: { label: 'Port Number', number: true },
        wwpn: { label: 'WWPN' },
        wwnn: { label: 'WWNN' },
        state: { label: 'State' },
        topologyActual: { label: 'Topology Actual' },
        topologySetting: { label: 'Topology Setting' },
        speedActual: { label: 'Speed Actual' },
        speedSetting: { label: 'Speed Setting' },
        loopId: { label: 'Loop ID' },
        logicalLibrary: { label: 'Logical Library' },
        timestamp: { label: 'Last Update', number: true, unit: UNIT.timestamp }
      }).withViews({
        overview: {
          title: 'FC Ports Overview',
          keys: ['location', 'frameId', 'driveLocation', 'driveSn', 'portNumber', 'wwpn', 'state', 'speedActual', 'topologyActual', 'loopId', 'logicalLibrary']
        }
      }).build(),
    sasport: SubsystemConfigBuilder.withoutMetrics('SAS Port')
      .withExcludedTools({
        alerting: true,
        customGroup: true,
        reporter: {
          performance: true
        },
        exporter: {
          performance: true
        }
      })
      .withConfiguration({
        location: { label: 'Location' },
        frameId: { label: 'Frame ID' },
        driveLocation: { label: 'Drive Location' },
        driveSn: { label: 'Drive Serial Number' },
        portNumber: { label: 'Port Number', number: true },
        wwpn: { label: 'WWPN' },
        wwnn: { label: 'WWNN' },
        state: { label: 'State' },
        topologyActual: { label: 'Topology Actual' },
        topologySetting: { label: 'Topology Setting' },
        speedActual: { label: 'Speed Actual' },
        speedSetting: { label: 'Speed Setting' },
        loopId: { label: 'Loop ID' },
        logicalLibrary: { label: 'Logical Library' },
        timestamp: { label: 'Last Update', number: true, unit: UNIT.timestamp }
      }).withViews({
        overview: {
          title: 'SAS Ports Overview',
          keys: ['location', 'frameId', 'driveLocation', 'driveSn', 'portNumber', 'wwpn', 'state', 'speedActual', 'topologyActual', 'loopId', 'logicalLibrary']
        }
      }).build(),
    iostations: SubsystemConfigBuilder.withoutMetrics('I/O Stations')
      .withExcludedTools({
        alerting: true,
        customGroup: true,
        reporter: {
          performance: true
        },
        exporter: {
          performance: true
        }
      })
      .build(),
    // Device/Library with comprehensive configuration and metrics
    library: {
      ...SubsystemConfigBuilder.withoutMetrics('Library').withConfiguration({

        // Basic identification
        name: { label: 'Library Name' },
        serialNumber: { label: 'Serial Number' },
        firmwareVersion: { label: 'Firmware Version' },
        model: { label: 'Model' },
        mtm: { label: 'MTM' },

        // Status information
        status: { label: 'Status' },
        normalizedStatus: { label: 'Normalized Status' },
        statusSeverity: { label: 'Status Severity' },
        statusDescription: { label: 'Status Description' },
        requiresAttention: { label: 'Requires Attention' },

        // Capacity information
        totalSlots: { label: 'Total Slots', number: true },
        usedSlots: { label: 'Used Slots', number: true },
        totalDrives: { label: 'Total Drives', number: true },
        assignedDrives: { label: 'Assigned Drives', number: true },
        totalCapacity: { label: 'Total Capacity', number: true },
        licensedCapacity: { label: 'Licensed Capacity', number: true },
        totalCartridges: { label: 'Total Cartridges', number: true },
        assignedCartridges: { label: 'Assigned Cartridges', number: true },

        // Utilization metrics
        slotUtilization: { label: 'Slot Utilization', number: true, unit: UNIT.percent },
        capacityUtilization: { label: 'Capacity Utilization', number: true, unit: UNIT.percent },
        capacityUtilizationBytes: { label: 'Capacity Utilization (Bytes)', number: true, unit: UNIT.percent },

        // Byte capacity metrics
        totalNativeCapacityTB: { label: 'Total Native Capacity', number: true, unit: UNIT.tebibytes },
        totalCompressedCapacityTB: { label: 'Total Compressed Capacity', number: true, unit: UNIT.tebibytes },
        usedCapacityTB: { label: 'Used Capacity', number: true, unit: UNIT.tebibytes },
        freeCapacityTB: { label: 'Free Capacity', number: true, unit: UNIT.tebibytes },
        monthlyGrowthTB: { label: 'Monthly Growth', number: true, unit: UNIT.tebibytes },

        // Compression analysis
        averageCompressionRatio: { label: 'Average Compression Ratio', number: true },
        theoreticalCompressionRatio: { label: 'Theoretical Compression Ratio', number: true },
        compressionEfficiency: { label: 'Compression Efficiency', number: true, unit: UNIT.percent },

        // Growth projections
        projectedFullDate: { label: 'Projected Full Date' },
        estimatedMonthsToFull: { label: 'Estimated Months to Full', number: true },

        // Capacity status summary
        capacitySummaryStatus: { label: 'Capacity Summary Status' },
        capacitySummaryMessage: { label: 'Capacity Summary Message' },
        capacityRecommendsExpansion: { label: 'Recommends Expansion' },
        capacityCompressionOptimal: { label: 'Compression Optimal' },

        // Access and operational settings
        cartridgeAccess: { label: 'Cartridge Access' },
        activeAccessors: { label: 'Active Accessors' },
        elasticCapacity: { label: 'Elastic Capacity' },

        // Security and communications
        secureCommunications: { label: 'Secure Communications' },
        autoEjectCleaningCartridges: { label: 'Auto Eject Cleaning Cartridges' },

        // Monitoring and detection
        vioStatus: { label: 'VIO Status' },
        nmaDetection: { label: 'NMA Detection' },

        // Threshold settings
        capacityUtilThresh: { label: 'Capacity Utilization Threshold', number: true, unit: UNIT.percent },
        dualAccessorUtilThresh: { label: 'Dual Accessor Utilization Threshold', number: true, unit: UNIT.percent },

        // Time and NTP configuration
        timezone: { label: 'Timezone' },
        ntpMode: { label: 'NTP Mode' },
        primaryNtpAddress: { label: 'Primary NTP Address' },
        secondaryNtpAddress: { label: 'Secondary NTP Address' },

        // Physical location information
        location: { label: 'Location' },
        address: { label: 'Address' },
        city: { label: 'City' },
        state: { label: 'State' },
        country: { label: 'Country' },

        // Contact information
        contact: { label: 'Contact' },
        telephone: { label: 'Telephone' },
        secondaryTelephone: { label: 'Secondary Telephone' },
        // Performance Report Metrics (from library reports API)
        reportTime: { label: 'Report Time', number: true, unit: UNIT.timestamp },
        reportDuration: { label: 'Duration (seconds)', number: true },
        mounts: { label: 'Cartridge Mounts', number: true },
        imports: { label: 'Cartridge Imports', number: true },
        exports: { label: 'Cartridge Exports', number: true },
        moves: { label: 'Cartridge Moves', number: true },
        dataReadByHostsBytes: { label: 'Data Read by Host', number: true, unit: UNIT.bytes, prefix: UNIT_PREFIX.tera, decimal: 0, multiplier: 1024 },
        dataWrittenByHostsBytes: { label: 'Data Written by Host', number: true, unit: UNIT.bytes, prefix: UNIT_PREFIX.tera, decimal: 0, multiplier: 1024 },
        dataWrittenToCartridgesBytes: { label: 'Data Written to Cartridges', number: true, unit: UNIT.bytes, prefix: UNIT_PREFIX.tera, decimal: 0, multiplier: 1024 },
        compressionRatio: { label: 'Compression Ratio', string: true },
        temperatureAverage: { label: 'Average Temperature', number: true, unit: UNIT.temperature },
        temperatureMin: { label: 'Minimum Temperature', number: true, unit: UNIT.temperature },
        temperatureMax: { label: 'Maximum Temperature', number: true, unit: UNIT.temperature },
        humidityAverage: { label: 'Average Humidity', number: true, unit: UNIT.percent },
        humidityMin: { label: 'Minimum Humidity', number: true, unit: UNIT.percent },
        humidityMax: { label: 'Maximum Humidity', number: true, unit: UNIT.percent },

        timestamp: { label: 'Last Update', number: true, unit: UNIT.timestamp }
      }).build(),
      views: {
        overview: {
          title: 'Library Overview',
          keys: ['name', 'serialNumber', 'firmwareVersion', 'model', 'status', 'totalSlots', 'usedSlots', 'totalDrives', 'assignedDrives']
        },
        settings: {
          title: 'System Settings',
          keys: ['cartridgeAccess', 'activeAccessors', 'elasticCapacity', 'secureCommunications', 'autoEjectCleaningCartridges', 'vioStatus', 'nmaDetection']
        },
        location: {
          title: 'Location & Contact',
          keys: ['location', 'address', 'city', 'state', 'country', 'contact', 'telephone']
        },
        performance: {
          title: 'Performance & Operations',
          keys: ['reportTime', 'reportDuration', 'mounts', 'imports', 'exports', 'moves', 'dataReadByHostsBytes', 'dataWrittenByHostsBytes', 'dataWrittenToCartridgesBytes', 'compressionRatio']
        },
        environment: {
          title: 'Environmental Conditions',
          keys: ['temperatureAverage', 'temperatureMin', 'temperatureMax', 'humidityAverage', 'humidityMin', 'humidityMax']
        }
      },
      // No own metrics: the library is a device sub-group, its performance is stored under the device kind.
    },
    event: SubsystemConfigBuilder.withoutMetrics('Events')
      .withExcludedTools({
        alerting: true,
        customGroup: true,
        reporter: {
          performance: true
        },
        exporter: {
          performance: true
        }
      })
      .withConfiguration({
        timestamp: { label: 'Time', number: true, unit: UNIT.timestamp },
        eventId: { label: 'Event ID' },
        errorCode: { label: 'Error Code' },
        errorCodeDescription: { label: 'Error Code Description' },
        location: { label: 'Location' },
        user: { label: 'User' },
        description: { label: 'Description' },
        category: { label: 'Category' },
        severity: { label: 'Severity', colorFn: 'severity' },
        relatedComponent: { label: 'Component' },
        requiresAttention: { label: 'Requires Attention' }
      }).withViews({
        overview: {
          title: 'Events Statistics',
          keys: ['category']
        },
        details: {
          title: 'All Events',
          keys: ['timestamp', 'eventId', 'errorCode', 'errorCodeDescription', 'location', 'user', 'description', 'category', 'severity']
        },
        components: {
          title: 'Events by Components',
          keys: ['relatedComponent']
        },
        recentComponents: {
          title: 'Recent Component Events (Last 24h)',
          keys: ['timestamp', 'relatedComponent', 'severity', 'description', 'location']
        }
      }).build(),
    accessor: SubsystemConfigBuilder.withoutMetrics('Robotic Accessors')
      .withExcludedTools({
        alerting: true,
        customGroup: true,
        reporter: {
          performance: true
        },
        exporter: {
          performance: true
        }
      })
      .withConfiguration({
        location: { label: 'Location', trim: true },
        type: { label: 'Type', trim: true },
        cartridgeAccess: { label: 'Cartridge Access', trim: true },
        driveAccess: { label: 'Drive Access', trim: true },
        cartridgeAccessDescription: { label: 'Cartridge Access Description', trim: true },
        driveAccessDescription: { label: 'Drive Access Description', trim: true },
        velocityScalingPivot: { label: 'Pivot Velocity %', number: true, colorFn: 'percentage' },
        velocityScalingXY: { label: 'XY Velocity %', number: true, colorFn: 'percentage' },
        barCodeScans: { label: 'Barcode Scans', number: true },
        getsGripper1: { label: 'Gets Gripper 1', number: true },
        getsGripper2: { label: 'Gets Gripper 2', number: true },
        putsGripper1: { label: 'Puts Gripper 1', number: true },
        putsGripper2: { label: 'Puts Gripper 2', number: true },
        totalMoves: { label: 'Total Moves', number: true },
        totalTravel: { label: 'Total Travel', number: true },
        totalOperations: { label: 'Total Operations', number: true },
        totalTravelDistance: { label: 'Travel Distance', number: true },
        avgOperationsPerDay: { label: 'Operations/Day', number: true },
        avgTravelPerDay: { label: 'Travel/Day', number: true },
        operationalEfficiency: { label: 'Efficiency %', number: true },
        gripper1Active: { label: 'Gripper 1 Active' },
        gripper2Active: { label: 'Gripper 2 Active' },
        bothGrippersOperational: { label: 'Both Operational' },
        gripper1Percentage: { label: 'Gripper 1 %', number: true, colorFn: 'gripperBalance' },
        gripper2Percentage: { label: 'Gripper 2 %', number: true, colorFn: 'gripperBalance' },
        imbalancePercentage: { label: 'Imbalance %', number: true, colorFn: 'imbalance' },
        timestamp: { label: 'Last Update', number: true, unit: UNIT.timestamp }
      }).withViews({
        information: {
          title: 'Accessors Information',
          keys: ['location', 'type', 'timestamp']
        },
        accessSettings: {
          title: 'Access Settings',
          keys: ['location', 'cartridgeAccess', 'driveAccess', 'cartridgeAccessDescription', 'driveAccessDescription']
        },
        velocity: {
          title: 'Velocity & Performance Settings',
          keys: ['location', 'velocityScalingPivot', 'velocityScalingXY']
        },
        movementStatistics: {
          title: 'Movement Statistics',
          keys: ['location', 'barCodeScans', 'getsGripper1', 'getsGripper2', 'putsGripper1', 'putsGripper2', 'totalMoves', 'totalTravel']
        },
        performanceMetrics: {
          title: 'Performance Metrics',
          keys: ['location', 'totalOperations', 'totalTravelDistance', 'avgOperationsPerDay', 'avgTravelPerDay', 'operationalEfficiency']
        },
        gripperAnalysis: {
          title: 'Gripper Usage',
          keys: ['location', 'gripper1Active', 'gripper2Active', 'bothGrippersOperational', 'gripper1Percentage', 'gripper2Percentage', 'imbalancePercentage']
        }
      }).build()
  }
};
