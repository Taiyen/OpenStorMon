import { SHORTCUT, UNIT } from "@xormon/common/constants/subsystemMetricsResponse.constants";
import { IDefaultSubsystem, ITechnology } from '../Classes';
import { MetricGranularity } from "@xormon/common/constants/metricGranularity.constants";
import { metricTypes } from '../Definitions';
import { UNIT_PREFIX, CHART_TYPE } from "@xormon/common/constants/pageResponse.constants";
import { Color } from '@const/color.constants';
import { SubsystemConfigBuilder } from './SubsystemConfigBuilder';
import { MenuLink } from "@xormon/common/menuResponse.dto";
import { HwTypeKey } from "@xormon/common/constants/hwTypeKey.constants";

export interface TapeGlobalOverviewColumn {
  key: string;
  label: string;
  /** Field names tried in order on the merged device record (first non-empty wins). */
  sources: string[];
  number?: boolean;
  format?: 'timestamp';
  link?: boolean;
}

export interface TapeGlobalConfigurationSource {
  load?: 'properties' | 'jsonProperty';
  jsonPropertyKey?: string;
}

export class Tape {
  static label: string = "Tape";
  static order: number = 9;
  static defaultGranularity = MetricGranularity.FIVE_MINUTES;

  // Get all supported hw types from Tape technology config
  static get supportedHwTypes(): HwTypeKey[] {
    return Object.keys(this.technology) as HwTypeKey[];
  }

  /** Unified columns for the global Tape > Configuration overview page */
  static globalOverview: { columns: TapeGlobalOverviewColumn[] } = {
    columns: [
      { key: 'device', label: 'Device', sources: ['deviceLabel'], link: true },
      { key: 'type', label: 'Type', sources: ['deviceType'] },
      { key: 'libraryName', label: 'Library Name', sources: ['name', 'deviceLabel'] },
      { key: 'serialNumber', label: 'Serial Number', sources: ['serialNumber'] },
      { key: 'firmwareVersion', label: 'Firmware Version', sources: ['firmwareVersion'] },
      { key: 'model', label: 'Model', sources: ['model', 'productId'] },
      { key: 'totalSlots', label: 'Total Slots', sources: ['totalSlots', 'storageSlotCount'], number: true },
      { key: 'usedSlots', label: 'Used Slots', sources: ['usedSlots', 'occupiedSlots', 'assignedStorageSlotCount'], number: true },
      { key: 'totalDrives', label: 'Total Drives', sources: ['totalDrives', 'installedDrives', 'driveCount'], number: true },
      { key: 'lastUpdate', label: 'Last Update', sources: ['timestamp', 'lastUpdateTime', 'time'], format: 'timestamp' },
    ],
  };

  /**
   * Per-hwType data source overrides for the global configuration overview.
   * Default is flat item_properties on the device item_id.
   */
  static globalConfigurationSources: Partial<Record<HwTypeKey, TapeGlobalConfigurationSource>> = {
    ibmts4300: {
      load: 'jsonProperty',
      jsonPropertyKey: 'library_{itemId}_id',
    },
  };

  static technology: ITechnology<IDefaultSubsystem> = {
    ibmts4300: {
      label: 'TS4300 Tape Library',
      status: {
        explicit: "device",
      },
      order: 4,
      topology: {
        menuItem: new MenuLink('TS4300 Tape Library', 'ibmts4300/topology', 'topology'),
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
        device: {
          label: 'Device',
          customLinks: true,
          overview: {
            sections: {
              configuration: {
                'Library Information': { keys: ['name', 'serialNumber', 'firmwareVersion', 'totalDrives'] },
                'Cartridge Count': { keys: ['totalCapacity', 'licensedCapacity', 'assignedCartridges', 'totalCartridges'] },
                'System Status': { keys: ['secureCommunications', 'lastUpdateTime'] }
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
            totalSlots: {
              label: 'Total Slots'
            },
            usedSlots: {
              label: 'Used Slots'
            },
            totalDrives: {
              label: 'Total Drives'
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
            secureCommunications: {
              label: 'Secure Communications'
            },
            lastUpdateTime: {
              label: 'Last Update'
            }
          },
          metrics: {
            capacity_total: {
              metric: 'capacity_total',
              label: 'Total',
              longLabel: 'Capacity Total',
              ...metricTypes.capacity,
            },
            capacity_compressed_total: {
              metric: 'capacity_compressed_total',
              label: 'Total',
              longLabel: 'Capacity Compressed Total',
              ...metricTypes.capacity,
            },
            drives_total: {
              metric: 'drives_total',
              label: 'Total Drives',
              longLabel: 'Total Drives',
              ...metricTypes.load,
            },
            drives_with_cartridge: {
              metric: 'drives_with_cartridge',
              label: 'Used Drives',
              longLabel: 'Used Drives',
              ...metricTypes.load,
            }
          }
        },
        logicallibrary: {
          label: 'Logical Library',
          configuration: {
            name: {
              label: 'Library Name'
            },
            logicalLibraryNumber: {
              label: 'Logical Library Number'
            },
            SerialNumber: {
              label: 'Serial Number'
            },
            NumSlots: {
              label: 'Number of Slots'
            },
            NumIOSlots: {
              label: 'Number of I/O Slots'
            },
            NumDrives: {
              label: 'Number of Drives'
            },
            AutoClean: {
              label: 'Auto Clean'
            },
            BarcodeLength: {
              label: 'Barcode Length'
            },
            BarcodeAlign: {
              label: 'Barcode Alignment'
            },
            EncryptionMode: {
              label: 'Encryption Mode'
            },
            WWNode: {
              label: 'WW Node'
            }
          },
          metrics: {
            capacity_total: {
              metric: 'capacity_total',
              label: 'Total',
              longLabel: 'Capacity Total',
              ...metricTypes.capacity,
            },
            capacity_compressed_total: {
              metric: 'capacity_compressed_total',
              label: 'Total',
              longLabel: 'Capacity Compressed Total',
              ...metricTypes.capacity,
            },
            // Drive metrics
            drives_total: {
              metric: 'drives_total',
              label: 'Total Drives',
              longLabel: 'Total Drives',
              ...metricTypes.load,
            },
            drives_with_cartridge: {
              metric: 'drives_with_cartridge',
              label: 'Used Drives',
              longLabel: 'Used Drives',
              ...metricTypes.load,
            }
          }
        },
        drive: {
          label: 'Drive',
          configuration: {
            location: { label: 'Location' },
            serialNumber: { label: 'Serial Number' },
            model: { label: 'Model' },
            vendor: { label: 'Vendor' },
            type: { label: 'Type' },
            barcode: { label: 'Barcode' },
            mfgSerialNumber: { label: 'Manufacturer Serial Number' },
            firmwareVersion: { label: 'Firmware' },
            logicalLibrary: { label: 'Logical Library' },
            mediaType: { label: 'Media Type' },
            generation: { label: 'Generation' },
            logicalNumber: { label: 'Logical Number' },
            physicalNumber: { label: 'Physical Number' },
            interface: { label: 'Interface' },
            wwnn: { label: 'WWNN' },
            powerStatus: { label: 'Power Status' },
            presenceStatus: { label: 'Presence Status' },
            errorState: { label: 'Error State' },
            encryption: { label: 'Encryption' },
            encryptionCapable: { label: 'Encryption Capable' },
            compressionCapable: { label: 'Compression Capable' },
            mounts: { label: 'Mounts' },
            module: { label: 'Module' },
            row: { label: 'Row' },
            position: { label: 'Position' },
            status: { label: 'Status' }
          },
          views: {
            basic: {
              title: 'Basic Information',
              keys: ['location', 'serialNumber', 'model', 'vendor', 'powerStatus', 'presenceStatus', 'logicalLibrary', 'firmwareVersion']
            },
            technical: {
              title: 'Technical Details',
              keys: ['location', 'interface', 'mediaType', 'generation', 'mfgSerialNumber', 'logicalNumber', 'physicalNumber', 'wwnn', 'encryptionCapable', 'compressionCapable', 'encryption', 'module', 'row', 'position', 'errorState', 'mounts', 'barcode']
            }
          },
          metrics: {
            /*...SubsystemConfigBuilder.standardMetrics(),*/
            ...SubsystemConfigBuilder.driveMetrics(),
          }
        },
        accessor: SubsystemConfigBuilder.withoutMetrics('Robotics')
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
            moves: { label: 'Moves' },
            state: { label: 'State' },
            timestamp: { label: 'Last Update' }
          }).build(),
        event: SubsystemConfigBuilder.withoutMetrics('Event')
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
            time: { label: 'Time' },
            eventId: { label: 'Event ID' },
            errorCode: { label: 'Error Code' },
            errorCodeDescription: { label: 'Error Code Description' },
            location: { label: 'Location' },
            user: { label: 'User' },
            description: { label: 'Description' },
            category: { label: 'Category' },
            severity: { label: 'Severity' },
            normalizedSeverity: { label: 'Normalized Severity' },
            requiresAttention: { label: 'Requires Attention' }
          }).build()
      }
    },
    ibmts4500: {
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
          metrics: { ...SubsystemConfigBuilder.standardMetrics(), ...SubsystemConfigBuilder.libraryMetrics() }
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
              operation: { label: 'Operation' },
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
          }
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
          metrics: SubsystemConfigBuilder.standardMetrics()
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
    },
    quantumscalar: {
      label: 'Quantum Scalar Tape Library',
      status: { explicit: "device" },
      order: 1,
      topology: {
        menuItem: new MenuLink('Quantum Scalar Tape Library', 'quantumscalar/topology', 'topology'),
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
        // Device with metrics
        device: {
          label: 'Device',
          customLinks: true,
          overview: {
            sections: {
              configuration: {
                // get information from configuration
                'Library Information': { keys: ['productId', 'vendorId', 'name', 'serialNumber', 'firmwareVersion', 'totalDrives'] },
                'System Status': { keys: ['systemStatusText', 'time', 'libraryUpTime', 'saveConfigurationRequired', 'snmpStarted'] },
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
                label: "Mounts",
                partialMetrics: [{
                  metric: 'mounts_max',
                  color: Color.metric.primary,
                  type: CHART_TYPE.line,
                  stacked: false
                }],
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
            // Basic identification - Figure 170: physicalLibrary
            name: { label: 'Library Name', trim: true },
            serialNumber: { label: 'Serial Number', trim: true },
            logicalSerialNumber: { label: 'Logical Serial Number', trim: true },
            vendorId: { label: 'Vendor', trim: true },
            productId: { label: 'Product ID', trim: true },
            firmwareVersion: { label: 'Firmware Version', trim: true },

            // Library mode and state - Figure 170: physicalLibrary
            mode: { label: 'Mode', number: true },
            modeText: { label: 'Mode Description', trim: true },
            state: { label: 'State', number: true },
            stateText: { label: 'State Description', trim: true },
            operational: { label: 'Operational' },

            // Media counts - Figure 170: physicalLibrary
            mediaInStorageCount: { label: 'Media in Storage', number: true },
            mediaInDriveCount: { label: 'Media in Drives', number: true },
            mediaInIeCount: { label: 'Media in IE', number: true },

            // Slot counts - Figure 170: physicalLibrary
            storageSlotCount: { label: 'Storage Slots', number: true },
            assignedStorageSlotCount: { label: 'Assigned Storage Slots', number: true },
            ieSlotCount: { label: 'IE Slots', number: true },
            assignedIeSlotCount: { label: 'Assigned IE Slots', number: true },

            // Drive counts - Figure 170: physicalLibrary
            driveCount: { label: 'Total Drives', number: true },
            assignedDriveCount: { label: 'Assigned Drives', number: true },

            // Library structure - Figure 170: physicalLibrary
            ieAreaCount: { label: 'IE Areas', number: true },
            moduleCount: { label: 'Modules/Frames', number: true },
            towerCount: { label: 'Towers', number: true },
            parkingModules: { label: 'Parking Modules' },

            // Cleaning information - Figure 170: physicalLibrary
            cleaningSlotCount: { label: 'Cleaning Slots', number: true },
            cleaningMediaCount: { label: 'Cleaning Media', number: true },
            systemMediaCount: { label: 'System Media', number: true },

            // System information - Figure 170: physicalLibrary
            libraryController: { label: 'Library Controller', trim: true },
            roboticController: { label: 'Robotic Controller', trim: true },
            roboticsGeneration: { label: 'Robotics Generation', number: true },
            libraryUpTime: { label: 'Library Uptime', trim: true },

            // Status information - Figure 127: libraryStatus
            systemStatus: { label: 'System Status', number: true },
            systemStatusText: { label: 'System Status Description', trim: true },
            saveConfigurationRequired: { label: 'Save Config Required' },
            time: { label: 'Library Time', trim: true },
            timeZoneOffset: { label: 'Timezone Offset', number: true },
            timeSinceEPOC: { label: 'Time Since EPOC', number: true },
            snmpStarted: { label: 'SNMP Started' },

            // RAS information - Figure 127: libraryStatus + Figure 179: RASGroupStatus
            ras_group: { label: 'RAS Group', number: true },
            ras_status: { label: 'RAS Status', number: true },
            ras_openedTickets: { label: 'RAS Opened Tickets', number: true },
            rasStatusText: { label: 'RAS Status Description', trim: true },

            // License information - Figure 129: license
            licensesCount: { label: 'Total Licenses', number: true },
            licensesInstalled: { label: 'Installed Licenses', number: true },
            licensesExpired: { label: 'Expired Licenses', number: true },
            licensesActive: { label: 'Active Licenses', number: true },

            // Additional computed metrics from TapeLibraryData
            totalDrives: { label: 'Total Drives (Actual)', number: true },
            onlineDrives: { label: 'Online Drives', number: true },
            totalMedia: { label: 'Total Media (Actual)', number: true },
            dataCartridges: { label: 'Data Cartridges', number: true },
            cleaningCartridges: { label: 'Cleaning Cartridges', number: true },
            diagnosticCartridges: { label: 'Diagnostic Cartridges', number: true },

            // Utilization calculations
            slotUtilization: { label: 'Slot Utilization', number: true, unit: UNIT.percent },
            driveUtilization: { label: 'Drive Utilization', number: true, unit: UNIT.percent },

            // Component counts
            elementsCount: { label: 'Elements Count', number: true },
            elementsAccessible: { label: 'Accessible Elements', number: true },
            elementsNotAccessible: { label: 'Not Accessible Elements', number: true },
            segmentsCount: { label: 'Segments Count', number: true },

            // Summary fields
            summary_name: { label: 'Name', trim: true },
            summary_model: { label: 'Model', trim: true },
            summary_serialNumber: { label: 'Serial Number', trim: true },
            summary_status: { label: 'Status', trim: true },
            summary_operational: { label: 'Operational' },
            summary_message: { label: 'Status Message', trim: true },

            // Timestamp
            timestamp: { label: 'Last Update', number: true, unit: UNIT.timestamp }
          },
          views: {
            overview: {
              title: 'Library Overview',
              keys: ['name', 'serialNumber', 'logicalSerialNumber', 'productId', 'firmwareVersion', 'modeText']
            },
            identification: {
              title: 'Identification & Version',
              keys: ['name', 'serialNumber', 'logicalSerialNumber', 'vendorId', 'productId', 'firmwareVersion', 'libraryController', 'roboticController', 'roboticsGeneration']
            },
            capacity: {
              title: 'Capacity & Media',
              keys: ['storageSlotCount', 'assignedStorageSlotCount', 'ieSlotCount', 'assignedIeSlotCount', 'mediaInStorageCount', 'mediaInDriveCount', 'mediaInIeCount']
            },
            drives: {
              title: 'Drive Information',
              keys: ['driveCount', 'assignedDriveCount', 'totalDrives', 'onlineDrives']
            },
            media: {
              title: 'Media Types',
              keys: ['totalMedia', 'dataCartridges', 'cleaningCartridges', 'diagnosticCartridges', 'cleaningMediaCount', 'systemMediaCount']
            },
            structure: {
              title: 'Physical Structure',
              keys: ['moduleCount', 'towerCount', 'ieAreaCount', 'parkingModules', 'cleaningSlotCount', 'elementsCount', 'segmentsCount']
            },
            system: {
              title: 'System Status',
              keys: ['time', 'libraryUpTime', 'timeZoneOffset', 'saveConfigurationRequired', 'snmpStarted']
            },
            ras: {
              title: 'RAS (Reliability, Availability, Serviceability)',
              keys: ['rasStatusText', 'ras_group', 'ras_openedTickets']
            },
            licenses: {
              title: 'License Information',
              keys: ['licensesCount', 'licensesInstalled', 'licensesActive', 'licensesExpired']
            }
          },
          metrics: {
            ...SubsystemConfigBuilder.standardMetrics(),
            ...SubsystemConfigBuilder.mountMetrics(),
            ...SubsystemConfigBuilder.transfersMetrics()
          }
        },
        drive: {
          ...SubsystemConfigBuilder.withLabel('Drive').withMetrics([
            SubsystemConfigBuilder.driveMetrics(),
            SubsystemConfigBuilder.driveMountMetrics(),
            SubsystemConfigBuilder.driveTransferMetrics()
          ]).withConfiguration({
            // Basic identification from Figure 36
            physicalSerialNumber: { label: 'Physical Serial Number', trim: true },
            logicalSerialNumber: { label: 'Logical Serial Number', trim: true },
            address: { label: 'WWPN Address', trim: true },
            elementAddress: { label: 'Element Address', number: true },
            firmwareVersion: { label: 'Firmware Version', trim: true },
            driveNumber: { label: 'Drive Number', number: true },

            // Coordinate information (flattened)
            coordinate_frame: { label: 'Frame', number: true },
            coordinate_rack: { label: 'Rack', number: true },
            coordinate_section: { label: 'Section', number: true },
            coordinate_column: { label: 'Column', number: true },
            coordinate_row: { label: 'Row', number: true },
            coordinate_type: { label: 'Coordinate Type', number: true },
            location: { label: 'Location', trim: true },

            // Type information (flattened) - Figure 36
            type_domainType: { label: 'Domain Type', number: true },
            type_domainTypeText: { label: 'Domain Type Description', trim: true },
            type_vendor: { label: 'Vendor', trim: true },
            type_productId: { label: 'Product ID', trim: true },
            type_sledType: { label: 'Sled Type', number: true },
            type_sledTypeText: { label: 'Sled Type Description', trim: true },
            type_interface: { label: 'Interface Type', number: true },
            type_interfaceText: { label: 'Interface Description', trim: true },
            type_formFactor: { label: 'Form Factor', trim: true },

            // Status and mode from Figure 36
            mode: { label: 'Mode', number: true },
            modeText: { label: 'Mode Description', trim: true },
            state: { label: 'State', number: true },
            stateText: { label: 'State Description', trim: true },
            status: { label: 'Status', number: true },
            statusText: { label: 'Status Description', trim: true },
            cleaningStatus: { label: 'Cleaning Status', number: true },
            cleaningStatusText: { label: 'Cleaning Status Description', trim: true },

            // Ownership and media from Figure 36
            owner: { label: 'Owner', trim: true },
            barcode: { label: 'Media Barcode', trim: true },

            // Media home coordinate (flattened)
            mediaHomeCoordinate_frame: { label: 'Media Home Frame', number: true },
            mediaHomeCoordinate_rack: { label: 'Media Home Rack', number: true },
            mediaHomeCoordinate_section: { label: 'Media Home Section', number: true },
            mediaHomeCoordinate_column: { label: 'Media Home Column', number: true },
            mediaHomeCoordinate_row: { label: 'Media Home Row', number: true },
            mediaHomeCoordinate_type: { label: 'Media Home Type', number: true },
            mediaHomeFormatted: { label: 'Media Home Location', trim: true },

            // Sled information from Figure 36
            sledSerialNumber: { label: 'Sled Serial Number', trim: true },
            sledBootFirmwareVersion: { label: 'Sled Boot Firmware', trim: true },
            sledAppFirmwareVersion: { label: 'Sled App Firmware', trim: true },
            portCount: { label: 'Port Count', number: true },
            fipsCapable: { label: 'FIPS Capable' },

            // Settings information (flattened) - Figure 36
            settings_controlPath_primary: { label: 'Primary Control Path' },
            settings_controlPath_type: { label: 'Control Path Type', number: true },
            settings_controlPath_typeText: { label: 'Control Path Type Description', trim: true },
            settings_controlPath_subType: { label: 'Control Path Sub Type', number: true },
            settings_controlPath_subTypeText: { label: 'Control Path Sub Type Description', trim: true },
            settings_dataPath: { label: 'Data Path', number: true },
            settings_dataPathText: { label: 'Data Path Description', trim: true },
            settings_encryption_method: { label: 'Encryption Method', number: true },
            settings_encryption_methodText: { label: 'Encryption Method Description', trim: true },
            settings_encryption_fips: { label: 'FIPS Encryption' },
            settings_ipAddress: { label: 'IP Address', trim: true },
            settings_bladeAttachedType: { label: 'Blade Attached Type', number: true },
            settings_bladeAttachedTypeText: { label: 'Blade Attached Type Description', trim: true },
            settings_license: { label: 'License', number: true },
            settings_licenseText: { label: 'License Description', trim: true },

            // Computed fields for UI and compatibility
            operational: { label: 'Operational' },
            loaded: { label: 'Media Loaded' },
            encrypted: { label: 'Encrypted' },
            generation: { label: 'LTO Generation', trim: true },

            // Legacy compatibility fields
            id: { label: 'ID', trim: true },
            serialNumber: { label: 'Serial Number', trim: true },
            model: { label: 'Model', trim: true },
            type: { label: 'Type', trim: true },
            driveType: { label: 'Drive Type', trim: true },
            logicalLibrary: { label: 'Logical Library', trim: true },
            interface: { label: 'Interface', trim: true },
            operation: { label: 'Operation', trim: true },
            accessible: { label: 'Accessible', trim: true },
            encryption: { label: 'Encryption', trim: true },
            wwnn: { label: 'WWNN', trim: true },
            module: { label: 'Module', trim: true },
            row: { label: 'Row', trim: true },
            position: { label: 'Position', trim: true },
            powerStatus: { label: 'Power Status' },
            presenceStatus: { label: 'Presence Status' },
            errorState: { label: 'Error State' },
            cartridgeLoaded: { label: 'Cartridge Loaded' },
            partition: { label: 'Partition', trim: true },

            // Formatted location information
            locationFormatted: { label: 'Location Formatted', trim: true },

            // Overall status
            overallStatus: { label: 'Overall Status', trim: true },

            // Timestamp
            timestamp: { label: 'Last Update', number: true, unit: UNIT.timestamp }
          }).build(),
          views: {
            overview: {
              title: 'Overview',
              keys: ['physicalSerialNumber', 'logicalSerialNumber', 'driveNumber', 'locationFormatted', 'firmwareVersion', 'modeText', 'stateText', 'loaded', 'barcode', 'encrypted']
            },
            identification: {
              title: 'Identification',
              keys: ['physicalSerialNumber', 'logicalSerialNumber', 'address', 'elementAddress', 'driveNumber', 'sledSerialNumber', 'firmwareVersion', 'sledBootFirmwareVersion', 'sledAppFirmwareVersion']
            },
            type: {
              title: 'Drive Type',
              keys: ['physicalSerialNumber', 'type_domainTypeText', 'type_vendor', 'type_productId', 'type_sledTypeText', 'type_interfaceText', 'type_formFactor', 'generation']
            },
            status: {
              title: 'Status & Health',
              keys: ['physicalSerialNumber', 'modeText', 'stateText', 'cleaningStatusText']
            },
            settings: {
              title: 'Configuration Settings',
              keys: ['physicalSerialNumber', 'owner', 'settings_licenseText', 'settings_controlPath_primary', 'settings_controlPath_typeText', 'settings_controlPath_subTypeText', 'settings_dataPathText', 'settings_encryption_methodText', 'settings_encryption_fips']
            },
            network: {
              title: 'Network & Blade',
              keys: ['physicalSerialNumber', 'settings_ipAddress', 'settings_bladeAttachedTypeText', 'portCount', 'fipsCapable']
            },
            media: {
              title: 'Media & Home Location',
              keys: ['physicalSerialNumber', 'barcode', 'loaded', 'mediaHomeCoordinate_frame', 'mediaHomeCoordinate_rack', 'mediaHomeCoordinate_section', 'mediaHomeCoordinate_column', 'mediaHomeCoordinate_row', 'mediaHomeFormatted']
            }
          }
        },
        // Port subsystem - SCSI, Fibre Channel, SAS ports
        port: SubsystemConfigBuilder.withoutMetrics('Port')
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
            // Basic identification from Figure 176
            id: { label: 'Port ID', trim: true },
            type: { label: 'Port Type', number: true },
            typeText: { label: 'Port Type Description', trim: true },
            address: { label: 'Port Address', trim: true },
            addressFormatted: { label: 'Formatted Address', trim: true },
            status: { label: 'Port Status', number: true },
            statusText: { label: 'Status Description', trim: true },

            // Parent drive information from Figure 46
            driveSerialNumber: { label: 'Drive Serial Number', trim: true },
            drivePhysicalSerialNumber: { label: 'Drive Physical Serial', trim: true },
            driveNumber: { label: 'Drive Number', number: true },

            // Topology information (flattened) - Figure 176
            topology_actual: { label: 'Actual Topology', number: true },
            topology_actualText: { label: 'Actual Topology Description', trim: true },
            topology_requested: { label: 'Requested Topology', number: true },
            topology_requestedText: { label: 'Requested Topology Description', trim: true },
            topology_match: { label: 'Topology Configuration Match' },

            // Speed information (flattened) - Figure 176
            speed_actual: { label: 'Actual Speed', number: true },
            speed_actualText: { label: 'Actual Speed Description', trim: true },
            speed_requested: { label: 'Requested Speed', number: true },
            speed_requestedText: { label: 'Requested Speed Description', trim: true },
            speed_match: { label: 'Speed Configuration Match' },
            speed_unit: { label: 'Speed Unit', trim: true },

            // Loop information (flattened) - Figure 176
            loopId: { label: 'Loop ID', number: true },
            loop_actual: { label: 'Actual Loop ID', number: true },
            loop_actualText: { label: 'Actual Loop ID Description', trim: true },
            loop_requested: { label: 'Requested Loop ID', number: true },
            loop_requestedText: { label: 'Requested Loop ID Description', trim: true },
            loop_match: { label: 'Loop Configuration Match' },

            // Computed fields for UI and compatibility
            operational: { label: 'Operational' },
            active: { label: 'Active' },
            down: { label: 'Down' },
            passive: { label: 'Passive' },
            configurationMatch: { label: 'Configuration Match' },
            portTypeCategory: { label: 'Port Type Category', trim: true },

            // Legacy compatibility fields
            portNumber: { label: 'Port Number', number: true },

            // Timestamp
            timestamp: { label: 'Last Update', number: true, unit: UNIT.timestamp }
          }).withViews({
            overview: {
              title: 'Port Overview',
              keys: ['id', 'typeText', 'driveSerialNumber', 'statusText', 'active', 'configurationMatch']
            },
            identification: {
              title: 'Port Identification',
              keys: ['id', 'type', 'typeText', 'address', 'addressFormatted', 'driveSerialNumber', 'driveNumber', 'portNumber']
            },
            status: {
              title: 'Port Status',
              keys: ['status', 'statusText', 'active', 'down', 'passive', 'configurationMatch']
            },
            topology: {
              title: 'Topology Configuration',
              keys: ['topology_actualText', 'topology_requestedText', 'topology_match']
            },
            speed: {
              title: 'Speed Configuration',
              keys: ['speed_actualText', 'speed_requestedText', 'speed_match']
            },
            loop: {
              title: 'Loop Configuration',
              keys: ['loop_actualText', 'loop_requestedText', 'loop_match', 'loopId']
            },
            parent: {
              title: 'Parent Drive',
              keys: ['driveSerialNumber', 'drivePhysicalSerialNumber', 'driveNumber']
            }
          }).build(),
        // IE Station subsystem - Import/Export stations
        iestation: SubsystemConfigBuilder.withoutMetrics('IE Station')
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
            // Basic identification from Figure 111
            number: { label: 'Station Number', number: true },
            slotCount: { label: 'Slot Count', number: true },
            opened: { label: 'Opened' },
            status: { label: 'Status', number: true },
            statusText: { label: 'Status Description', trim: true },
            mode: { label: 'Mode', number: true },
            modeText: { label: 'Mode Description', trim: true },
            state: { label: 'State', number: true },
            stateText: { label: 'State Description', trim: true },

            // Coordinate information (flattened) - Figure 29
            coordinate_frame: { label: 'Frame', number: true },
            coordinate_rack: { label: 'Rack', number: true },
            coordinate_section: { label: 'Section', number: true },
            coordinate_column: { label: 'Column', number: true },
            coordinate_row: { label: 'Row', number: true },
            coordinate_type: { label: 'Coordinate Type', number: true },
            location: { label: 'Location', trim: true },

            // Computed fields for UI and compatibility
            operational: { label: 'Operational' },
            online: { label: 'Online' },
            offline: { label: 'Offline' },
            locked: { label: 'Locked' },
            unlocked: { label: 'Unlocked' },
            variedOn: { label: 'Varied On' },
            variedOff: { label: 'Varied Off' },

            // Legacy compatibility fields
            id: { label: 'ID', trim: true },
            name: { label: 'Name', trim: true },
            stationNumber: { label: 'Station Number', number: true },
            totalSlots: { label: 'Total Slots', number: true },
            isOpened: { label: 'Is Opened' },

            // Timestamp
            timestamp: { label: 'Last Update', number: true, unit: UNIT.timestamp }
          }).withViews({
            overview: {
              title: 'IE Station Overview',
              keys: ['number', 'name', 'variedOn', 'slotCount', 'totalSlots', 'statusText']
            }
          }).build(),
        // Tower subsystem - High-Density Expansion Modules (HDEM), i6000 only
        tower: SubsystemConfigBuilder.withoutMetrics('Tower')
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
            // Basic identification from Figure 226
            id: { label: 'Tower ID', number: true },
            serialNumber: { label: 'Serial Number', trim: true },
            firmwareVersion: { label: 'Firmware Version', trim: true },
            scannerPresent: { label: 'Scanner Present' },
            doorOpened: { label: 'Door Opened' },
            mode: { label: 'Mode', number: true },
            modeText: { label: 'Mode Description', trim: true },
            state: { label: 'State', number: true },
            stateText: { label: 'State Description', trim: true },
            status: { label: 'Status', number: true },
            statusText: { label: 'Status Description', trim: true },

            // Coordinate information (flattened) - Figure 29
            coordinate_frame: { label: 'Frame', number: true },
            coordinate_rack: { label: 'Rack', number: true },
            coordinate_section: { label: 'Section', number: true },
            coordinate_column: { label: 'Column', number: true },
            coordinate_row: { label: 'Row', number: true },
            coordinate_type: { label: 'Coordinate Type', number: true },
            location: { label: 'Location', trim: true },

            // Computed fields for UI and compatibility
            operational: { label: 'Operational' },
            online: { label: 'Online' },
            offline: { label: 'Offline' },
            variedOn: { label: 'Varied On' },
            variedOff: { label: 'Varied Off' },
            ready: { label: 'Ready' },
            failed: { label: 'Failed' },
            notReady: { label: 'Not Ready' },
            initializing: { label: 'Initializing' },
            notPresent: { label: 'Not Present' },

            // Tower specific features
            hasScannerPresent: { label: 'Has Scanner Present' },
            isDoorOpened: { label: 'Is Door Opened' },
            doorStatus: { label: 'Door Status', trim: true },
            scannerStatus: { label: 'Scanner Status', trim: true },

            // Legacy compatibility fields
            towerId: { label: 'Tower ID', number: true },
            towerSerial: { label: 'Tower Serial', trim: true },
            name: { label: 'Name', trim: true },
            label: { label: 'Label', trim: true },

            // Health and status summary
            healthStatus: { label: 'Health Status', trim: true },
            summary: { label: 'Summary', trim: true },

            // Timestamp
            timestamp: { label: 'Last Update', number: true, unit: UNIT.timestamp }
          }).withViews({
            overview: {
              title: 'Tower Overview',
              keys: ['id', 'name', 'location', 'serialNumber', 'modeText', 'scannerStatus', 'doorStatus']
            },
            identification: {
              title: 'Tower Identification',
              keys: ['id', 'name', 'label', 'serialNumber', 'towerSerial', 'firmwareVersion']
            },
            features: {
              title: 'Tower Features',
              keys: ['id', 'scannerPresent', 'hasScannerPresent', 'scannerStatus', 'doorOpened', 'isDoorOpened', 'doorStatus']
            }
          }).build(),
        // Event subsystem - RAS (Reliability, Availability, Serviceability) Events
        event: SubsystemConfigBuilder.withoutMetrics('RAS Event')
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
            // Basic identification from Figure 184
            ticketId: { label: 'Ticket ID', number: true },
            name: { label: 'Name', trim: true },
            description: { label: 'Description', trim: true },
            eventCode: { label: 'Event Code', number: true },
            serialNumber: { label: 'Serial Number', trim: true },

            // Timestamps
            opened: { label: 'Opened', trim: true },
            closed: { label: 'Closed', trim: true },
            lastUpdate: { label: 'Last Update', trim: true },

            // RAS Group Status (Figure 179) - flattened
            groupStatus_group: { label: 'Group', number: true },
            groupStatus_groupText: { label: 'Group Description', trim: true },
            groupStatus_status: { label: 'Group Status', number: true },
            groupStatus_statusText: { label: 'Group Status Description', trim: true },

            // RAS Ticket State (Figure 185) - flattened
            state: { label: 'State', number: true },
            stateText: { label: 'State Description', trim: true },

            // Additional properties from Figure 184
            duplicates: { label: 'Duplicates', number: true },
            powerOnHours: { label: 'Power On Hours', number: true },
            moveCount: { label: 'Move Count', number: true },
            temperature: { label: 'Temperature', number: true, unit: UNIT.temperature },
            humidity: { label: 'Humidity', number: true },
            repairLink: { label: 'Repair Link', trim: true },
            keyReportId: { label: 'Key Report ID', number: true },
            serviceUser: { label: 'Service User' },
            severity: { label: 'Severity', number: true },
            severityText: { label: 'Severity Description', trim: true },
            fruLocation: { label: 'FRU Location', trim: true },

            // RAS Ticket Details (array of strings)
            rasTicketDetails: { label: 'Ticket Details', trim: true },

            // Computed fields for UI and compatibility
            isCritical: { label: 'Is Critical' },
            isDegraded: { label: 'Is Degraded' },
            isOpen: { label: 'Is Open' },
            isClosed: { label: 'Is Closed' },
            isVerified: { label: 'Is Verified' },
            needsAttention: { label: 'Needs Attention' },

            // Group type classification
            isConnectivityIssue: { label: 'Connectivity Issue' },
            isControlIssue: { label: 'Control Issue' },
            isMediaIssue: { label: 'Media Issue' },
            isDriveIssue: { label: 'Drive Issue' },
            isPowerIssue: { label: 'Power Issue' },
            isRoboticsIssue: { label: 'Robotics Issue' },
            isLibraryIssue: { label: 'Library Issue' },

            // Legacy compatibility fields
            id: { label: 'ID', trim: true },
            eventId: { label: 'Event ID', number: true },
            ticketNumber: { label: 'Ticket Number', number: true },
            title: { label: 'Title', trim: true },

            // Summary and health
            summary: { label: 'Summary', trim: true },
            healthImpact: { label: 'Health Impact', trim: true },

            // Timestamp
            timestamp: { label: 'Last Update', number: true, unit: UNIT.timestamp }
          }).withViews({
            overview: {
              title: 'Event Overview',
              keys: ['ticketId', 'title', 'severityText', 'stateText', 'groupStatus_groupText', 'needsAttention', 'opened', 'isCritical', 'isDegraded']
            },
            details: {
              title: 'Event Details',
              keys: ['ticketId', 'eventId', 'ticketNumber', 'name', 'eventCode', 'serialNumber', 'description', 'summary', 'rasTicketDetails', 'repairLink', 'keyReportId']
            },
            technical: {
              title: 'Technical Information',
              keys: ['ticketId', 'powerOnHours', 'moveCount', 'temperature', 'humidity', 'serviceUser', 'fruLocation', 'isConnectivityIssue', 'isControlIssue', 'isMediaIssue', 'isDriveIssue', 'isPowerIssue', 'isRoboticsIssue', 'isLibraryIssue', 'opened', 'closed', 'lastUpdate', 'duplicates']
            }
          }).build(),
        // Media subsystem - All cartridge types: Data, Cleaning, FUP, Diagnostic
        media: SubsystemConfigBuilder.withoutMetrics('Media Cartridge')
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
            // Basic identification from Figure 138
            barcode: { label: 'Barcode', trim: true },
            mediaType: { label: 'Media Type', number: true },
            mediaTypeText: { label: 'Media Type Description', trim: true },
            cartridgeType: { label: 'Cartridge Type', number: true },
            cartridgeTypeText: { label: 'Cartridge Type Description', trim: true },
            currentOwner: { label: 'Current Owner', trim: true },
            previousOwner: { label: 'Previous Owner', trim: true },
            encryption: { label: 'Encryption', trim: true },
            encryptionText: { label: 'Encryption Status', trim: true },

            // Coordinate information (flattened) - Figure 29
            coordinate_frame: { label: 'Frame', number: true },
            coordinate_rack: { label: 'Rack', number: true },
            coordinate_section: { label: 'Section', number: true },
            coordinate_column: { label: 'Column', number: true },
            coordinate_row: { label: 'Row', number: true },
            coordinate_type: { label: 'Coordinate Type', number: true },
            location: { label: 'Location', trim: true },

            // Additional properties from Figure 138
            shared: { label: 'Shared (Deprecated)' },
            ieStatus: { label: 'IE Status', number: true },
            ieStatusText: { label: 'IE Status Description', trim: true },
            elementAddress: { label: 'Element Address', number: true },
            accessible: { label: 'Accessible' },
            isWorm: { label: 'Is WORM' },
            accessStatus: { label: 'Access Status', number: true },
            accessStatusText: { label: 'Access Status Description', trim: true },

            // Computed fields for UI and compatibility
            isDataCartridge: { label: 'Is Data Cartridge' },
            isCleaningCartridge: { label: 'Is Cleaning Cartridge' },
            isFUPCartridge: { label: 'Is FUP Cartridge' },
            isDiagnosticCartridge: { label: 'Is Diagnostic Cartridge' },
            isEncrypted: { label: 'Is Encrypted' },
            isNotEncrypted: { label: 'Is Not Encrypted' },
            isShared: { label: 'Is Shared' },
            isSystemPartition: { label: 'Is System Partition' },
            isAccessible: { label: 'Is Accessible' },
            isWormMedia: { label: 'Is WORM Media' },

            // Access status classification
            isAccessibleStatus: { label: 'Is Accessible Status' },
            isLoadedInUnavailableDrive: { label: 'Loaded in Unavailable Drive' },
            isLoadedInUnavailableRobot: { label: 'Loaded in Unavailable Robot' },
            isEjected: { label: 'Is Ejected/Open IE' },
            isSequestered: { label: 'Is Sequestered' },
            isLogicallyBlocked: { label: 'Is Logically Blocked' },
            isVariedOff: { label: 'Is Varied Off' },
            isDefectiveElement: { label: 'Is Defective Element' },

            // LTO generation classification
            isLTO1: { label: 'Is LTO1' },
            isLTO2: { label: 'Is LTO2' },
            isLTO3: { label: 'Is LTO3' },
            isLTO4: { label: 'Is LTO4' },
            isLTO5: { label: 'Is LTO5' },
            isLTO6: { label: 'Is LTO6' },
            isLTO7: { label: 'Is LTO7' },
            isLTO8: { label: 'Is LTO8' },
            isLTO9: { label: 'Is LTO9' },
            isCleaningMedia: { label: 'Is Cleaning Media' },

            // Legacy compatibility fields
            id: { label: 'ID', trim: true },
            mediaId: { label: 'Media ID', trim: true },
            type: { label: 'Type', trim: true },
            status: { label: 'Status', trim: true },

            // Summary and operational status
            operational: { label: 'Operational' },
            summary: { label: 'Summary', trim: true },

            // Timestamp
            timestamp: { label: 'Last Update', number: true, unit: UNIT.timestamp }
          }).withViews({
            // Data Cartridges Tab
            data: {
              title: 'Data Cartridges',
              keys: ['currentOwner', 'barcode', 'mediaTypeText', 'encryptionText', 'location', 'accessible']
            },
            // Cleaning Cartridges Tab
            cleaning: {
              title: 'Cleaning Cartridges',
              keys: ['currentOwner', 'barcode', 'mediaTypeText', 'location', 'accessible']
            },
            // FUP Cartridges Tab
            fup: {
              title: 'FUP Cartridges',
              keys: ['currentOwner', 'barcode', 'mediaTypeText', 'location', 'accessible']
            },
            // Diagnostic Cartridges Tab
            diagnostic: {
              title: 'Diagnostic Cartridges',
              keys: ['currentOwner', 'barcode', 'mediaTypeText', 'location', 'accessible']
            },
            // Unassigned Cartridges Tab
            unassigned: {
              title: 'Unassigned Cartridges',
              keys: ['barcode', 'cartridgeTypeText', 'mediaTypeText', 'location', 'accessible']
            },
            // All Cartridges Overview
            overview: {
              title: 'All Cartridges Overview',
              keys: ['currentOwner', 'barcode', 'cartridgeTypeText', 'mediaTypeText', 'encryptionText', 'location']
            },
            // Detailed Identification
            identification: {
              title: 'Cartridge Identification',
              keys: ['barcode', 'mediaId', 'cartridgeType', 'cartridgeTypeText', 'mediaType', 'mediaTypeText', 'elementAddress']
            },
            // Security and Encryption
            security: {
              title: 'Security & Encryption',
              keys: ['barcode', 'encryption', 'isEncrypted', 'isWormMedia', 'isShared', 'ieStatusText']
            },
            // Access and Status
            access: {
              title: 'Access Status',
              keys: ['barcode', 'accessible', 'isAccessibleStatus', 'isLoadedInUnavailableDrive', 'isEjected', 'isLogicallyBlocked']
            },
            // Ownership and Assignment
            ownership: {
              title: 'Ownership & Assignment',
              keys: ['currentOwner', 'previousOwner', 'barcode', 'isSystemPartition']
            }
          }).build(),
        // Blade subsystem
        blade: SubsystemConfigBuilder.withoutMetrics('Blade')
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
            serialNumber: { label: 'Serial Number', trim: true },
            name: { label: 'Name', trim: true },
            bladeType: { label: 'Blade Type', number: true },
            firmwareVersion: { label: 'Firmware Version', trim: true },
            typeDescription: { label: 'Type Description', trim: true },

            // Coordinate information
            coordinate_frame: { label: 'Frame', number: true },
            coordinate_rack: { label: 'Rack', number: true },
            coordinate_section: { label: 'Section', number: true },
            coordinate_column: { label: 'Column', number: true },
            coordinate_row: { label: 'Row', number: true },
            coordinate_type: { label: 'Coordinate Type', number: true },
            locationFormatted: { label: 'Location', trim: true },

            // Operational status
            operational: { label: 'Operational' },

            // Summary fields
            summary_status: { label: 'Status', trim: true },
            summary_operational: { label: 'Operational Status' },
            summary_type: { label: 'Type', trim: true },
            summary_firmwareVersion: { label: 'Firmware', trim: true },
            summary_location: { label: 'Location', trim: true },
            summary_message: { label: 'Message', trim: true },

            // Timestamp
            timestamp: { label: 'Last Update', number: true, unit: UNIT.timestamp }
          }).withViews({
            basic: {
              title: 'Basic Information',
              keys: ['serialNumber', 'name', 'typeDescription', 'locationFormatted', 'firmwareVersion', 'typeDescription']
            }
          }).build(),
        // Magazine subsystem
        magazine: SubsystemConfigBuilder.withoutMetrics('Magazine')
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
            id: { label: 'ID', trim: true },
            name: { label: 'Name', trim: true },
            magazineType: { label: 'Magazine Type', number: true },

            // Coordinate information
            coordinate_frame: { label: 'Frame', number: true },
            coordinate_rack: { label: 'Rack', number: true },
            coordinate_section: { label: 'Section', number: true },
            coordinate_column: { label: 'Column', number: true },
            coordinate_row: { label: 'Row', number: true },
            coordinate_type: { label: 'Coordinate Type', number: true },
            locationFormatted: { label: 'Location', trim: true },

            // Magazine specific fields
            storageSlotCount: { label: 'Storage Slots', number: true },
            ieSlotCount: { label: 'IE Slots', number: true },
            mediaInStorageCount: { label: 'Media in Storage', number: true },
            mediaInIECount: { label: 'Media in IE', number: true },
            status: { label: 'Status', number: true },
            state: { label: 'State', number: true },
            enabledRelease: { label: 'Enabled Release' },
            removable: { label: 'Removable' },
            airgapEligible: { label: 'Airgap Eligible' },
            useType: { label: 'Use Type' },

            // Computed fields
            emptySlots: { label: 'Empty Slots', number: true },
            utilization: { label: 'Utilization', number: true, unit: UNIT.percent },
            operational: { label: 'Operational' },
            statusText: { label: 'Status Text', trim: true },
            stateText: { label: 'State Text', trim: true },

            // Summary fields
            summary_status: { label: 'Status', trim: true },
            summary_operational: { label: 'Operational Status' },
            summary_online: { label: 'Online' },
            summary_variedOn: { label: 'Varied On' },
            summary_cartridgeCount: { label: 'Cartridge Count', number: true },
            summary_maxCartridges: { label: 'Max Cartridges', number: true },
            summary_utilization: { label: 'Utilization %', number: true, unit: UNIT.percent },
            summary_message: { label: 'Message', trim: true },

            // Timestamp
            timestamp: { label: 'Last Update', number: true, unit: UNIT.timestamp }
          }).withViews({
            basic: {
              title: 'Basic Information',
              keys: ['name', 'locationFormatted', 'stateText', 'enabledRelease', 'removable', 'airgapEligible', 'useType']
            },
            capacity: {
              title: 'Capacity Information',
              keys: ['name', 'storageSlotCount', 'ieSlotCount', 'mediaInStorageCount', 'mediaInIECount', 'emptySlots']
            }
          }).build(),
        // Robot subsystem
        robot: SubsystemConfigBuilder.withoutMetrics('Robot')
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
            serialNumber: { label: 'Serial Number', trim: true },
            name: { label: 'Name', trim: true },
            id: { label: 'ID', trim: true },
            firmwareVersion: { label: 'Firmware Version', trim: true },
            generation: { label: 'Generation', trim: true },

            // Status information
            state: { label: 'State', number: true },
            status: { label: 'Status', number: true },
            stateText: { label: 'State Text', trim: true },
            statusText: { label: 'Status Text', trim: true },
            parked: { label: 'Parked' },
            present: { label: 'Present' },
            operational: { label: 'Operational' },

            // Coordinate information
            coordinate_frame: { label: 'Frame', number: true },
            coordinate_rack: { label: 'Rack', number: true },
            coordinate_section: { label: 'Section', number: true },
            coordinate_column: { label: 'Column', number: true },
            coordinate_row: { label: 'Row', number: true },
            coordinate_type: { label: 'Coordinate Type', number: true },
            coordinate_position: { label: 'Position', number: true },
            locationFormatted: { label: 'Location', trim: true },

            summary_message: { label: 'Message', trim: true },

            // Timestamp
            timestamp: { label: 'Last Update', number: true, unit: UNIT.timestamp }
          }).withViews({
            basic: {
              title: 'Basic Information',
              keys: ['serialNumber', 'name', 'locationFormatted', 'firmwareVersion', 'generation', 'parked', 'present']
            }
          }).build(),
        // Partition subsystem
        logicallibrary: {
          label: 'Logical Library',
          configuration: {
            // Basic identification from Figure 166: partition
            id: { label: 'ID', number: true },
            name: { label: 'Partition Name', trim: true },
            serialNumber: { label: 'Serial Number', trim: true },
            type: { label: 'Type', number: true },
            typeText: { label: 'Type', trim: true },
            mode: { label: 'Mode', number: true },
            modeText: { label: 'Mode', trim: true },
            state: { label: 'State', number: true },
            stateText: { label: 'State', trim: true },
            operational: { label: 'Operational' },

            // Capacity information from Figure 166: partition
            storageSlotCount: { label: 'Storage Slots', number: true },
            driveCount: { label: 'Drives', number: true },
            ieSlotCount: { label: 'IE Slots', number: true },
            xieSlotCount: { label: 'XIE Slots', number: true },
            ampExtensionsCount: { label: 'AMP Extensions', number: true },
            mediaCount: { label: 'Media Count', number: true },
            sharedIEMediaCount: { label: 'Shared IE Media', number: true },
            utilization: { label: 'Utilization', number: true, unit: UNIT.percent },

            // Drive domain and configuration
            driveDomainType: { label: 'Drive Domain Type', number: true },
            driveDomainTypeText: { label: 'Drive Domain Type', trim: true },
            barcodeReporting: { label: 'Barcode Reporting', number: true },
            barcodeReportingText: { label: 'Barcode Reporting', trim: true },
            mediaTypeChecking: { label: 'Media Type Checking', number: true },
            mediaTypeCheckingText: { label: 'Media Type Checking', trim: true },
            vendorId: { label: 'Vendor ID', number: true },
            vendorText: { label: 'Vendor', trim: true },
            productId: { label: 'Product ID', number: true },
            productText: { label: 'Product', trim: true },
            controlPathProvider: { label: 'Control Path Provider', number: true },
            controlPathProviderText: { label: 'Control Path Provider', trim: true },

            // Policy settings (flattened from policySettings object)
            policy_driveFirmwareLevelingEnabled: { label: 'Drive Firmware Leveling' },
            policy_driveCleaningEnabled: { label: 'Drive Cleaning' },
            policy_driveSpoofingEnabled: { label: 'Drive Spoofing' },
            policy_encryptionEnabled: { label: 'Encryption' },
            policy_activeVaultEnabled: { label: 'Active Vault' },
            policy_autoImportEnabled: { label: 'Auto Import' },
            policy_autoExportEnabled: { label: 'Auto Export' },
            policy_edlmEnabled: { label: 'EDLM' },

            // Assigned elements and segments based on owner property
            assignedElementsCount: { label: 'Elements', number: true },
            assignedSegmentsCount: { label: 'Segments', number: true },
            assignedElementsAccessible: { label: 'Accessible Elements', number: true },
            assignedElementsNotAccessible: { label: 'Inaccessible Elements', number: true },

            // Summary fields
            summary_message: { label: 'Status Message', trim: true },

            // Timestamp
            timestamp: { label: 'Last Update', number: true, unit: UNIT.timestamp }
          },
          views: {
            overview: {
              title: 'Partition Overview',
              keys: ['name', 'typeText', 'modeText', 'stateText']
            },
            capacity: {
              title: 'Capacity & Media',
              keys: ['storageSlotCount', 'mediaCount', 'driveCount', 'ieSlotCount', 'xieSlotCount', 'sharedIEMediaCount']
            },
            policies: {
              title: 'Policy Settings',
              keys: ['policy_encryptionEnabled', 'policy_driveCleaningEnabled', 'policy_driveSpoofingEnabled', 'policy_activeVaultEnabled', 'policy_autoImportEnabled', 'policy_autoExportEnabled', 'policy_edlmEnabled', 'policy_driveFirmwareLevelingEnabled']
            },
            technical: {
              title: 'Technical Details',
              keys: ['serialNumber', 'id', 'driveDomainTypeText', 'barcodeReportingText', 'mediaTypeCheckingText', 'controlPathProviderText', 'vendorText', 'productText']
            },
            elements: {
              title: 'Elements & Segments',
              keys: ['assignedElementsCount', 'assignedElementsAccessible', 'assignedElementsNotAccessible', 'assignedSegmentsCount']
            }
          },
          metrics: {
            capacity_total: {
              metric: 'capacity_total',
              label: 'Total',
              longLabel: 'Capacity Total',
              ...metricTypes.capacity,
            },
            capacity_compressed_total: {
              metric: 'capacity_compressed_total',
              label: 'Total',
              longLabel: 'Capacity Compressed Total',
              ...metricTypes.capacity,
            },
            drives_total: {
              metric: 'drives_total',
              label: 'Total Drives',
              longLabel: 'Total Drives',
              ...metricTypes.load,
            },
            drives_with_cartridge: {
              metric: 'drives_with_cartridge',
              label: 'Used Drives',
              longLabel: 'Used Drives',
              ...metricTypes.load,
            }
          }
        }
      }
    },
    ibmts3500: {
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
    },
    ibmts2900: {
      label: 'TS2900 Tape Library',
      status: { explicit: "device" },
      order: 2,
      subsystems: {
        device: {
          label: 'Device',
          customLinks: true,
          overview: {
            sections: {
              configuration: {
                'Library Information': { keys: ['model', 'serialNumber', 'firmwareVersion', 'totalDrives', 'totalSlots', 'usedSlots'] }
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
          },
          configuration: {
            model: { label: 'Model' },
            serialNumber: { label: 'Serial Number' },
            firmwareVersion: { label: 'Firmware Version' },
            status: { label: 'Status' },
            totalSlots: { label: 'Total Slots' },
            usedSlots: { label: 'Used Slots' },
            totalDrives: { label: 'Total Drives' },
            slotUsagePercent: { label: 'Slot Usage (%)' }
          },
          metrics: {}
        },
        drive: {
          label: 'Drive',
          configuration: {
            elementAddress: { label: 'Element Address' },
            serialNumber: { label: 'Serial Number' },
            model: { label: 'Model' },
            firmwareVersion: { label: 'Firmware Version' },
            status: { label: 'Status' },
            driveType: { label: 'Drive Type' },
            location: { label: 'Location' },
            barcode: { label: 'Barcode' },
            volser: { label: 'Volser' },
            loaded: { label: 'Loaded' }
          },
          views: {
            basic: {
              title: 'Configuration',
              keys: ['elementAddress', 'serialNumber', 'model', 'firmwareVersion', 'status', 'location', 'barcode', 'volser', 'loaded']
            }
          },
          metrics: {
            drive_has_cartridge: {
              metric: 'drive_has_cartridge',
              label: 'Has Cartridge',
              longLabel: 'Drive Has Cartridge',
              ...metricTypes.load,
            }
          }
        },
        slot: SubsystemConfigBuilder.withoutMetrics('Slot')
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
            elementAddress: { label: 'Element Address' },
            barcode: { label: 'Barcode' },
            volser: { label: 'Volser' },
            mediaType: { label: 'Media Type' },
            status: { label: 'Status' },
            location: { label: 'Location' }
          }).build()
      }
    }
  };
}