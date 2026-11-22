import { UNIT } from "@const/subsystemMetricsResponse.constants";
import { IDefaultSubsystem, ITechnologyHwType } from '../../Classes';
import { metricTypes } from '../../Definitions';
import { CHART_TYPE } from "@const/pageResponse.constants";
import { Color } from '@const/color.constants';
import { SubsystemConfigBuilder } from '../SubsystemConfigBuilder';
import { MenuLink } from "@dto/menuResponse.dto";

export const quantumscalar: ITechnologyHwType<IDefaultSubsystem> = {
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
      template: {
        inheritFromSummary: true
      },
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
};
