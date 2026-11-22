import { IDefaultSubsystem, ITechnologyHwType } from '../../Classes';
import { metricTypes } from '../../Definitions';
import { CHART_TYPE } from "@const/pageResponse.constants";
import { Color } from '@const/color.constants';
import { SubsystemConfigBuilder } from '../SubsystemConfigBuilder';
import { MenuLink } from "@dto/menuResponse.dto";

export const ibmts4300: ITechnologyHwType<IDefaultSubsystem> = {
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
      template: {
        inheritFromSummary: true
      },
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
};
