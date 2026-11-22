import { UNIT } from "@const/subsystemMetricsResponse.constants";
import { ITechnologyHwType } from '../../Classes';
import { metricTypes } from '../../Definitions';
import { Color } from "@const/color.constants";
import { MenuLink } from "@dto/menuResponse.dto";
import { IVirtualizationSubsystem } from './common/types';

export const power: ITechnologyHwType<IVirtualizationSubsystem> = {
  label: 'IBM Power Systems',
  order: 7,
  // Memory heatmap key in Power LPAR config is `mem_util` which is not produced
  // by the power microservice — Linux agent's `mem_util` fills it via remap.
  // No conflict with microservice data, additive only.
  agentHeatmapOverride: { hideMicroserviceData: false, includeOnlyAgentMetrics: ['mem_util'] },
  subsystems: {
    server: {
      label: 'Server',
      healthStatus: true,
      customLinks: true,
      prediction: {
        trendLevel: 'node',
        cpu: {
          metric: 'cpu_utilization_cores',
          maxMetric: 'totalProcUnits',
        },
        memory: {
          metric: 'assignedMemToLpars',
          maxMetric: 'totalMem',
        },
      },
      heatmap: [
        {
          label: 'CPU',
          key: 'cpu_utilization_percent',
          percent: 'cpu_utilization_percent'
        },
      ],
      template: {
        inheritFromSummary: true
      },
      overview: {
        sections: {
          configuration: {
            'System': {
              keys: [
                'State',
                'Model',
                'MachineType',
                'SerialNumber',
                'SystemFirmware',
                'ConfigurableSystemProcessorUnits',
                'ConfigurableSystemMemory'
              ]
            }
          },
          environment: ['vm']
        },
        graphs: [
          {
            label: "CPU",
            partialMetrics: [
              {
                metric: 'cpu_utilization_cores',
                type: 'line',
                color: Color.palette.blueDark,
                stacked: false
              },
              {
                metric: 'cpu_physical_cores',
                type: 'line',
                color: Color.palette.redDark,
                stacked: false
              },
              {
                metric: 'assignedProcUnits',
                type: 'line',
                color: Color.palette.greenDark,
                stacked: false
              },
              {
                metric: 'configurableProcUnits',
                type: 'line',
                color: Color.palette.black,
                stacked: false
              }
            ]
          },
          {
            label: "CPU %",
            partialMetrics: [
              {
                metric: 'cpu_utilization_percent',
                type: 'line',
                color: Color.palette.blueDark,
                stacked: false
              },
              {
                metric: 'cpu_physical_percent',
                type: 'line',
                color: Color.palette.redDark,
                stacked: false
              }
            ]
          },
          {
            label: "CPU pool phys",
            partialMetrics: [
              {
                metric: 'utilizedProcUnitsPhysicalProcessor',
                type: 'line',
                color: Color.palette.redDark,
                stacked: false
              },
              {
                metric: 'assignedProcUnitsPhysicalProcessor',
                type: 'line',
                color: Color.palette.black,
                stacked: false
              }
            ]
          },
          {
            label: "LPAR CPU",
            partialMetrics: [
              {
                metric: 'cpu_utilization_cores',
                type: 'area',
                stacked: true
              }
            ],
            childSubsystem: 'vm'
          },
          {
            label: "LPAR CPU %",
            partialMetrics: [
              {
                metric: 'cpu_utilization_percent',
                type: 'line',
                stacked: false
              }
            ],
            childSubsystem: 'vm'
          },
          {
            label: "LPAR Memory",
            partialMetrics: [
              {
                metric: 'logicalMem',
                type: 'area',
                stacked: true
              }
            ],
            childSubsystem: 'vm'
          }
        ],
        configurationTable: {
          label: 'LPAR Configuration',
          subsystem: 'vm',
          properties: ['PartitionState', 'CurrentProcessingUnits', 'CurrentProcessors', 'AllocatedVirtualProcessors', 'RunProcessors', 'CurrentMemory', 'CurrentSharingMode', 'SharedPoolLabel', 'OperatingSystemVersion']
        },
        performanceTable: {
          label: 'LPAR Utilization (for selected time period on the top right)',
          subsystem: 'vm',
          displayShortMetricLabel: true,
          metrics: ['cpu_utilization_cores', 'cpu_utilization_percent', 'cpu_physical_cores', 'cpu_physical_percent']
        }
      },
      configuration: {
        ServertotalProcUnitsMetric: {
          ...metricTypes.cpu_core,
          label: "CPU Configured",
        },
        assignedMemToLpars: {
          ...metricTypes.memory,
          label: "Used Mem",
        },
        availableMem: {
          ...metricTypes.memory,
          label: "Free Mem",
        },
        systemFirmwareUtilAssignedMem: {
          ...metricTypes.memory,
          label: "Firmware Mem",
        },
        State: {
          label: "State"
        },
        MachineType: {
          label: "Machine Type",
          type: 'string'
        },
        SerialNumber: {
          label: "Serial",
          type: 'string'
        },
        InstalledSystemProcessorUnits: {
          ...metricTypes.cpu_core,
          label: "CPU Installed",
          decimal: 0
        },
        CurrentAvailableSystemProcessorUnits: {
          ...metricTypes.cpu_core,
          label: "CPU Free",
        },
        InstalledSystemMemory: {
          ...metricTypes.memory,
          label: "Mem Installed",
          wrappedLabel: "Mem\nInstalled",
          decimal: 0
        },
        CurrentAvailableSystemMemory: {
          ...metricTypes.memory,
          label: "Mem Free",
          wrappedLabel: "Mem\nFree",
          decimal: 0
        },
        ConfigurableSystemMemory: {
          ...metricTypes.memory,
          label: "Mem Configurable",
          wrappedLabel: "Mem\nConfigurable",
          decimal: 0
        },
        ConfigurableSystemProcessorUnits: {
          ...metricTypes.cpu_core,
          label: "CPU Configurable",
          wrappedLabel: "CPU\nConfigurable",
          decimal: 0
        },
        SystemTime: {
          label: "Time",
          unit: UNIT.timestamp
        },
        SystemFirmware: {
          label: "Firmware"
        },
        Model: {
          label: "Model"
        }
      },
      metrics: {
        assignedMinusBorrowed: {
          ...metricTypes.cpu_core,
          metric: 'assignedMinusBorrowed',
          longLabel: 'CPU Pool Configured',
          label: 'Configured'
        },
        cpu_utilization_cores: {
          ...metricTypes.cpu_core,
          metric: 'cpu_utilization_cores',
          longLabel: 'CPU Usage',
          label: 'Usage'
        },
        cpu_utilization_cores_max: {
          ...metricTypes.cpu_core,
          metric: 'cpu_utilization_cores_max',
          longLabel: 'CPU Usage (Peak)',
          label: 'Usage (Peak)'
        },
        cpu_utilization_percent: {
          ...metricTypes.cpu_percent,
          metric: 'cpu_utilization_percent',
          longLabel: 'CPU Usage %',
          label: 'Usage'
        },
        cpu_utilization_percent_max: {
          ...metricTypes.cpu_percent,
          metric: 'cpu_utilization_percent_max',
          longLabel: 'CPU % (Peak)',
          label: 'Usage (Peak)'
        },
        cpu_physical_cores: {
          ...metricTypes.cpu_core,
          metric: 'cpu_physical_cores',
          longLabel: 'CPU Phys',
          label: 'Phys'
        },
        cpu_physical_cores_max: {
          ...metricTypes.cpu_core,
          metric: 'cpu_physical_cores_max',
          longLabel: 'CPU Phys (Peak)',
          label: 'Phys (Peak)'
        },
        cpu_physical_percent: {
          ...metricTypes.cpu_percent,
          metric: 'cpu_physical_percent',
          longLabel: 'CPU Phys %',
          label: 'Phys'
        },
        cpu_physical_percent_max: {
          ...metricTypes.cpu_percent,
          metric: 'cpu_physical_percent_max',
          longLabel: 'CPU Phys % (Peak)',
          label: 'Phys'
        },
        assignedProcUnitsPhysicalProcessor: {
          ...metricTypes.cpu_core,
          metric: 'assignedProcUnitsPhysicalProcessor',
          longLabel: 'CPU Pool Assigned',
          label: 'Assigned'
        },
        utilizedProcUnitsPhysicalProcessor: {
          ...metricTypes.cpu_core,
          metric: 'utilizedProcUnitsPhysicalProcessor',
          longLabel: 'CPU Pool Phys',
          label: 'Phys'
        },
        configuredProcUnitsPhysicalProcessor: {
          ...metricTypes.cpu_core,
          metric: 'configuredProcUnitsPhysicalProcessor',
          longLabel: 'CPU Pool Configured',
          label: 'Pool Configured'
        },
        borrowedProcUnitsPhysicalProcessor: {
          ...metricTypes.cpu_core,
          metric: 'borrowedProcUnitsPhysicalProcessor',
          longLabel: 'CPU Pool Borrowed',
          label: 'Borrowed'
        },
        availableProcUnitsPhysicalProcessor: {
          ...metricTypes.cpu_core,
          metric: 'availableProcUnitsPhysicalProcessor',
          longLabel: 'CPU Pool Available',
          label: 'Available'
        },
        totalProcUnits: {
          ...metricTypes.cpu_core,
          metric: 'totalProcUnits',
          longLabel: 'CPU Configured',
          label: 'Configured'
        },
        totalProcUnits_max: {
          ...metricTypes.cpu_core,
          metric: 'totalProcUnits_max',
          longLabel: 'CPU Configured (max)',
          label: 'Configured (max)'
        },
        assignedProcUnits: {
          ...metricTypes.cpu_core,
          metric: 'assignedProcUnits',
          longLabel: 'CPU Allocated',
          label: 'Allocated' // Allocated == LPAR2RRD notation
          // In Power.pm:
          // assignedProcUnits = (configurableProcUnits - availableProcUnits) || assignedProcUnits
        },
        configurableProcUnits: {
          ...metricTypes.cpu_core,
          metric: 'configurableProcUnits',
          longLabel: 'CPU Configured',
          label: 'Configured'
        },
        availableProcUnits: {
          ...metricTypes.cpu_core,
          metric: 'availableProcUnits',
          longLabel: 'CPU Available',
          label: 'Available'
        },
        powerReading: {
          ...metricTypes.power,
          metric: 'powerReading',
          longLabel: 'Power Consumption',
          label: 'Consumption'
        },
        totalMem: {
          ...metricTypes.memory,
          metric: 'totalMem',
          longLabel: 'Total Memory',
          label: 'Total'
        },
        availableMem: {
          ...metricTypes.memory,
          metric: 'availableMem',
          longLabel: 'Free Memory',
          label: 'Free'
        },
        configurableMem: {
          ...metricTypes.memory,
          metric: 'configurableMem',
          longLabel: 'Configurable Memory',
          label: 'Configurable'
        },
        assignedMemToLpars: {
          ...metricTypes.memory,
          metric: 'assignedMemToLpars',
          longLabel: 'Used Memory',
          label: 'Used'
        },
        systemFirmwareUtilAssignedMem: {
          ...metricTypes.memory,
          metric: 'systemFirmwareUtilAssignedMem',
          longLabel: 'Firmware Memory',
          label: 'Firmware'
        },
        cpu_rperf: { // CWE
          ...metricTypes.cpu_rperf,
          metric: 'cpu_rperf',
          longLabel: 'CPU rPerf',
          label: 'CPU rPerf'
        },
        cpu_cpw: { // CWE
          ...metricTypes.cpu_cpw,
          metric: 'cpu_cpw',
          longLabel: 'CPU CPW',
          label: 'CPU CPW'
        },
      },
      excluded: {
        reporter: [
          'cpu_physical_cores_max',
          'cpu_physical_percent_max',
          'cpu_utilization_cores_max',
          'cpu_utilization_percent_max',
          'totalProcUnits_max'
        ],
        all: [
          'assignedMinusBorrowed',
          'configuredProcUnitsPhysicalProcessor',
          'cpu_rperf',
          'cpu_cpw',
        ],
        alerting: [
          'cpu_physical_cores_max',
          'cpu_physical_percent_max',
          'cpu_utilization_cores_max',
          'cpu_utilization_percent_max',
          'totalProcUnits_max'
        ],
        customGroup: [
          'cpu_physical_cores_max',
          'cpu_physical_percent_max',
          'cpu_utilization_cores_max',
          'cpu_utilization_percent_max',
          'assignedMinusBorrowed',
          'assignedProcUnitsPhysicalProcessor',
          'utilizedProcUnitsPhysicalProcessor',
          'borrowedProcUnitsPhysicalProcessor',
          'configuredProcUnitsPhysicalProcessor',
          'availableProcUnitsPhysicalProcessor',
          'totalProcUnits',
          'totalProcUnits_max',
          'assignedProcUnits',
          'configurableProcUnits',
          'availableProcUnits',
          'totalProcUnits_max',
        ]
      },
      autoConfiguration: [
        'State',
        'MachineType',
        'Model',
        'SerialNumber',
        'InstalledSystemProcessorUnits',
        'CurrentAvailableSystemProcessorUnits',
        'InstalledSystemMemory',
        'ConfigurableSystemMemory',
        'CurrentAvailableSystemMemory',
        'ConfigurableSystemProcessorUnits',
        //'SystemTime',
        'SystemFirmware'
      ]
    },
    cmc: {
      label: 'CMC',
      excludedTools: {
        all: true
      },
    },
    cmcpool: {
      label: 'PEP 2.0',
      parent: 'cmc',
      //'proc_available', 'proc_installed',
      //'mem_available', 'mem_installed',
      //'base_anyoscores',
      //'utilizedProcUnits', 'totalProcUnits',
      //excludedTools: {
      //  all: true
      //},
      customTables: {
        credit_usage_daily: {
          label: "Daily Credit Usage",
          properties: [
            {
              start_date: {
                label: 'Start Date',
              },
            }, {
              Total: {
                label: 'Total',
              },
            }, {
              memory: {
                label: 'Memory',
              },
            }, {
              AIX: {
                label: 'AIX',
              },
            }, {
              IBMi: {
                label: 'IBMi',
              },
            }, {
              SLES: {
                label: 'SLES',
              },
            }, {
              AnyOS: {
                label: 'AnyOS',
              },
            }, {
              RHEL: {
                label: 'RHEL',
              },
            }, {
              LinuxVIOS: {
                label: 'LinuxVIOS',
              },
            }, {
              RHELCoreOS: {
                label: 'RHELCoreOS',
              },
            },
          ],
        },
        credit_usage_weekly: {
          label: "Weekly Credit Usage",
          properties: [
            {
              start_date: {
                label: 'Start Date',
              },
            }, {
              Total: {
                label: 'Total',
              },
            }, {
              memory: {
                label: 'Memory',
              },
            }, {
              AIX: {
                label: 'AIX',
              },
            }, {
              IBMi: {
                label: 'IBMi',
              },
            }, {
              SLES: {
                label: 'SLES',
              },
            }, {
              AnyOS: {
                label: 'AnyOS',
              },
            }, {
              RHEL: {
                label: 'RHEL',
              },
            }, {
              LinuxVIOS: {
                label: 'LinuxVIOS',
              },
            }, {
              RHELCoreOS: {
                label: 'RHELCoreOS',
              },
            },
          ],
        },
        credit_usage_monthly: {
          label: "Monthly Credit Usage",
          properties: [
            {
              start_date: {
                label: 'Start Date',
              },
            }, {
              Total: {
                label: 'Total',
              },
            }, {
              memory: {
                label: 'Memory',
              },
            }, {
              AIX: {
                label: 'AIX',
              },
            }, {
              IBMi: {
                label: 'IBMi',
              },
            }, {
              SLES: {
                label: 'SLES',
              },
            }, {
              AnyOS: {
                label: 'AnyOS',
              },
            }, {
              RHEL: {
                label: 'RHEL',
              },
            }, {
              LinuxVIOS: {
                label: 'LinuxVIOS',
              },
            }, {
              RHELCoreOS: {
                label: 'RHELCoreOS',
              },
            },
          ],
        },
      },
      configuration: {
        /*
        TODO: add units

        useful template: VScode regex:
        ---------------------------------------
        '(.*)'.*=>.*'(.*)',
        ---------------------------------------
        $1: {
          label: '$2'
        },
        ---------------------------------------

        */

        hmc_uuid: {
          label: 'HMC UUID'
        },
        hmc_names: {
          label: 'HMC'
        },
        CurrentRemainingCreditBalance: {
          decimal: 2,
          label: 'Remaining Credits'
        },
        base_anyoscores: {
          ...metricTypes.cpu_core,
          label: 'Base'
          //label: 'Base Processor Units'
        },
        system_uuid: {
          label: 'System UUID'
        },
        system_name: {
          label: 'System'
        },
        pool_id: {
          label: 'PEP2 ID'
        },
        base_memory: {
          ...metricTypes.memory,
          decimal: 0,
          label: 'Base'
          //label: 'Base Memory'
        },
        pool_name: {
          label: 'PEP2'
        },
        pool_name_href: {
          label: 'PEP2'
        },
        tag_id: {
          label: 'Tag ID'
        },
        tag_name: {
          label: 'Tag'
        },
        number_of_lpars: {
          label: 'Number of LPARs'
        },
        proc_installed: {
          ...metricTypes.cpu_core,
          decimal: 0,
          label: 'Installed'
          //label: 'Installed Processor Units'
        },
        proc_available: {
          ...metricTypes.cpu_core,
          label: 'Available Entitled'
          //label: 'Available Entitled Processor Units'
        },
        mem_installed: {
          ...metricTypes.memory,
          decimal: 0,
          label: 'Installed'
          //label: 'Installed Memory'
        },
        mem_available: {
          ...metricTypes.memory,
          decimal: 0,
          label: 'Available'
          //label: 'Available Memory'
        },
        number_of_partitions: {
          label: 'Number of Partitions'
        },
        //
        // BASE Cores
        base_core_any_os: {
          ...metricTypes.cpu_core,
          decimal: 0,
          label: 'Base Any OS'
        },
        base_core_linuxvios: {
          ...metricTypes.cpu_core,
          decimal: 0,
          label: 'Base Linux/VIOS'
        },
        base_core_rhel: {
          ...metricTypes.cpu_core,
          decimal: 0,
          label: 'RHEL'
        },
        base_core_rhcos: {
          ...metricTypes.cpu_core,
          decimal: 0,
          label: 'RHCOS'
        },
        base_core_sles: {
          ...metricTypes.cpu_core,
          decimal: 0,
          label: 'SLES'
        },
        base_core_aix: {
          ...metricTypes.cpu_core,
          decimal: 0,
          label: 'AIX'
        },
        base_core_ibmi: {
          ...metricTypes.cpu_core,
          decimal: 0,
          label: 'IBMi'
        },
        Name: {
          label: "Name"
        },
        //ServertotalProcUnitsMetric: {
        //  ...metricTypes.cpu_core,
        //  label: "CPU Configured",
        //},
      },
      metrics: {
        //utilizedProcUnits: {
        //  ...metricTypes.cpu_core,
        //  metric: 'utilizedProcUnits',
        //  longLabel: 'CPU Utilization',
        //  label: 'Utilized'
        //},
        cm_total: {
          ...metricTypes.cpu_core,
          metric: 'cm_total',
          longLabel: 'CPU Utilization',
          label: 'Utilized'
        },
        base_core_any_os: {
          ...metricTypes.cpu_core,
          metric: 'base_core_any_os',
          longLabel: 'Base Any OS Cores',
          label: 'Base'
        },
        //baseAnyOS: {
        //  ...metricTypes.cpu_core,
        //  metric: 'base_anyoscores',
        //  longLabel: 'Base Any OS Cores',
        //  label: 'Base'
        //},
        //mem_total: {
        //  ...metricTypes.memory,
        //  metric: 'mem_total',
        //  longLabel: 'Memory Total',
        //  label: 'Memory'
        //},
        //base_memory: {
        //  ...metricTypes.memory,
        //  metric: 'base_memory',
        //  longLabel: 'Base Memory',
        //  label: 'Base'
        //},
        mm_total: { // memory minutes total = memory usage
          ...metricTypes.memory,
          metric: 'mm_total',
          longLabel: 'Memory Minute Usage',
          label: 'Memory Usage'
        },
        mm_minutes: { // metered memory minutes
          ...metricTypes.memory, // keep bytes (collected minutely)
          metric: 'mm_minutes',
          longLabel: 'Metered Memory Minutes',
          label: 'Metered Memory Minutes'
        },
        //
        // AIX
        cm_aix: {
          ...metricTypes.cpu_core,
          metric: 'cm_aix',
          longLabel: 'AIX',
          label: 'AIX'
        },
        base_core_aix: {
          ...metricTypes.cpu_core,
          metric: 'base_core_aix',
          longLabel: 'Base AIX',
          label: 'Base'
        },
        cmm_aix: {
          ...metricTypes.cpu_core,
          metric: 'cmm_aix',
          longLabel: 'AIX Metered Core Minutes',
          label: 'AIX'
        },
        mmm_aix: {
          ...metricTypes.memory,
          metric: 'mmm_aix',
          longLabel: 'AIX Metered Memory Minutes',
          label: 'AIX'
        },
        //
        // IBMi
        cm_ibmi: {
          ...metricTypes.cpu_core,
          metric: 'cm_ibmi',
          longLabel: 'IBMi',
          label: 'IBMi'
        },
        base_core_ibmi: {
          ...metricTypes.cpu_core,
          metric: 'base_core_ibmi',
          longLabel: 'Base IBMi',
          label: 'Base'
        },
        cmm_ibmi: {
          ...metricTypes.cpu_core,
          metric: 'cmm_ibmi',
          longLabel: 'IBMi Metered Core Minutes',
          label: 'IBMi'
        },
        mmm_ibmi: {
          ...metricTypes.memory,
          metric: 'mmm_ibmi',
          longLabel: 'IBMi Metered Memory Minutes',
          label: 'IBMi'
        },
        //
        // Linux
        cm_otherlinux: {
          ...metricTypes.cpu_core,
          metric: 'cm_otherlinux',
          longLabel: 'Other Linux',
          label: 'Other Linux'
        },
        base_core_linuxvios: {
          ...metricTypes.cpu_core,
          metric: 'base_core_linuxvios',
          longLabel: 'Base Linux/VIOS',
          label: 'Base'
        },
        cmm_linux: {
          ...metricTypes.cpu_core,
          metric: 'cmm_linux',
          longLabel: 'Linux Metered Core Minutes',
          label: 'Linux'
        },
        mmm_linux: {
          ...metricTypes.memory,
          metric: 'mmm_linux',
          longLabel: 'Linux Metered Memory Minutes',
          label: 'Linux'
        },
        cmm_linuxvios: {
          ...metricTypes.cpu_core,
          metric: 'cmm_linuxvios',
          longLabel: 'Linux/VIOS Metered Core Minutes',
          label: 'Linux/VIOS'
        },
        //
        // VIOS
        // NOTE: no base, together with linux
        cm_vios: {
          ...metricTypes.cpu_core,
          metric: 'cm_vios',
          longLabel: 'VIOS',
          label: 'VIOS'
        },
        cmm_vios: {
          ...metricTypes.cpu_core,
          metric: 'cmm_vios',
          longLabel: 'VIOS Metered Core Minutes',
          label: 'VIOS'
        },
        mmm_vios: {
          ...metricTypes.memory,
          metric: 'mmm_vios',
          longLabel: 'VIOS Metered Memory Minutes',
          label: 'VIOS'
        },
        //
        // RHEL
        cm_rhel: {
          ...metricTypes.cpu_core,
          metric: 'cm_rhel',
          longLabel: 'RHEL',
          label: 'RHEL'
        },
        base_core_rhel: {
          ...metricTypes.cpu_core,
          metric: 'base_core_rhel',
          longLabel: 'Base RHEL',
          label: 'Base'
        },
        cmm_rhel: {
          ...metricTypes.cpu_core,
          metric: 'cmm_rhel',
          longLabel: 'RHEL Metered Core Minutes',
          label: 'RHEL'
        },
        mmm_rhel: {
          ...metricTypes.memory,
          metric: 'mmm_rhel',
          longLabel: 'RHEL Metered Memory Minutes',
          label: 'RHEL'
        },
        //
        // RHCOS
        cm_rhelcoreos: {
          ...metricTypes.cpu_core,
          metric: 'cm_rhelcoreos',
          longLabel: 'RHCOS',
          label: 'RHCOS'
        },
        base_core_rhcos: {
          ...metricTypes.cpu_core,
          metric: 'base_core_rhcos',
          longLabel: 'Base RHCOS',
          label: 'Base'
        },
        cmm_rhelcoreos: {
          ...metricTypes.cpu_core,
          metric: 'cmm_rhelcoreos',
          longLabel: 'RHCOS Metered Core Minutes',
          label: 'RHCOS'
        },
        mmm_rhcos: {
          ...metricTypes.memory,
          metric: 'mmm_rhcos',
          longLabel: 'RHCOS Metered Memory Minutes',
          label: 'RHCOS'
        },
        //
        // SLES
        cm_sles: {
          ...metricTypes.cpu_core,
          metric: 'cm_sles',
          longLabel: 'SLES',
          label: 'SLES'
        },
        base_core_sles: {
          ...metricTypes.cpu_core,
          metric: 'base_core_sles',
          longLabel: 'Base Core SLES',
          label: 'Base'
        },
        cmm_sles: {
          ...metricTypes.cpu_core,
          metric: 'cmm_sles',
          longLabel: 'SLES Metered Core Minutes',
          label: 'SLES'
        },
        mmm_sles: {
          ...metricTypes.memory,
          metric: 'mmm_sles',
          longLabel: 'SLES Metered Memory Minutes',
          label: 'SLES'
        },
      }

    },
    cmcserver: {
      label: 'Server',
      excludedTools: {
        all: true
      },
      cmdbConf: {
        cmdbLabel: "CMC Server"
      },
      configuration: {
        /*

        useful template: VScode regex:
        ---------------------------------------
        '(.*)'.*=>.*'(.*)',
        ---------------------------------------
        $1: {
          label: '$2'
        },
        ---------------------------------------

        'system_name_href',
        'pool_name_href',
        'hmc_names',
        'state',
        'number_of_partitions',
        'proc_available',
        'base_core_any_os',
        'base_core_linuxvios',
        'proc_installed',
        'mem_available',
        'mem_installed',
        'base_memory',

        */
        Name: {
          label: "Name"
        },
        State: {
          label: "State"
        },

        hmc_uuid: {
          label: 'HMC UUID'
        },
        hmc_names: {
          label: 'HMC'
        },
        system_uuid: {
          label: 'System UUID'
        },
        CurrentRemainingCreditBalance: {
          decimal: 2,
          label: 'Current Remaining Credit Balance'
        },


        system_name: {
          label: 'System'
        },
        pool_id: {
          label: 'PEP2 ID'
        },
        pool_name: {
          label: 'PEP2'
        },

        pool_name_href: {
          label: 'PEP2'
        },
        tag_id: {
          label: 'Tag ID'
        },
        tag_name: {
          label: 'Tag'
        },
        //
        // CPU
        proc_installed: {
          ...metricTypes.cpu_core,
          decimal: 0,
          label: 'Installed'
          //label: 'Installed Processor Units'
        },
        proc_available: {
          ...metricTypes.cpu_core,
          label: 'Available Entitled'
          //label: 'Available Entitled Processor Units'
        },
        //
        // Memory
        mem_installed: {
          ...metricTypes.memory,
          decimal: 0,
          label: 'Installed'
          //label: 'Installed Memory [GB]'
        },
        mem_available: {
          ...metricTypes.memory,
          decimal: 0,
          label: 'Available'
          //label: 'Available Memory [GB]'
        },
        base_memory: {
          ...metricTypes.memory,
          decimal: 0,
          label: 'Base'
          //label: 'Base Memory [GB]'
        },

        number_of_partitions: {
          label: 'Number of Partitions'
        },
        number_of_lpars: {
          label: 'Number of LPARs'
        },
        //
        // BASE
        base_anyoscores: {
          ...metricTypes.cpu_core,
          decimal: 0,
          label: 'Base'
          //label: 'Base Processor Units'
        },
        base_cores: {
          ...metricTypes.cpu_core,
          decimal: 0,
          label: 'Base',
          //label: 'Base Processor Units',
        },
        base_core_any_os: {
          ...metricTypes.cpu_core,
          decimal: 0,
          label: 'Any OS Base'
          //label: 'Any OS Base Cores'
        },
        base_core_linuxvios: {
          ...metricTypes.cpu_core,
          decimal: 0,
          label: 'Linux/VIOS Base'
        },

        //ServertotalProcUnitsMetric: {
        //  ...metricTypes.cpu_core,
        //  label: "CPU Configured",
        //},
      },
      //'proc_available', 'proc_installed',
      //'mem_available', 'mem_installed',
      //'base_anyoscores',
      //'utilizedProcUnits', 'totalProcUnits',

      metrics: {
        utilizedProcUnits: {
          ...metricTypes.cpu_core,
          metric: 'utilizedProcUnits',
          longLabel: 'CPU Pool Configured',
          label: 'Utilized'
        },
        baseAnyOS: {
          ...metricTypes.cpu_core,
          metric: 'base_anyoscores',
          longLabel: 'Base Any OS Cores',
          label: 'Base'
        },
        proc_installed: {
          ...metricTypes.cpu_core,
          metric: 'proc_installed',
          longLabel: 'CPU Installed',
          label: 'Installed'
        },
        base_memory: {
          ...metricTypes.memory,
          metric: 'base_memory',
          longLabel: 'Base Memory',
          label: 'Base'
        },
        mem_installed: {
          ...metricTypes.memory,
          metric: 'mem_installed',
          longLabel: 'Installed Memory',
          label: 'Installed'
        },
        mem_total: {
          ...metricTypes.memory,
          metric: 'mem_total',
          longLabel: 'Memory Total',
          label: 'Memory'
        },
        //

        //
        // AIX
        core_aix: {
          ...metricTypes.cpu_core,
          metric: 'core_aix',
          longLabel: 'AIX',
          label: 'AIX'
        },
        base_core_aix: {
          ...metricTypes.cpu_core,
          metric: 'base_core_aix',
          longLabel: 'Base AIX',
          label: 'Base'
        },
        //
        // IBMi
        core_ibmi: {
          ...metricTypes.cpu_core,
          metric: 'core_ibmi',
          longLabel: 'IBMi',
          label: 'IBMi'
        },
        base_core_ibmi: {
          ...metricTypes.cpu_core,
          metric: 'base_core_ibmi',
          longLabel: 'Base IBMi',
          label: 'Base'
        },
        //
        // Linux
        core_other_linux: {
          ...metricTypes.cpu_core,
          metric: 'core_other_linux',
          longLabel: 'Other Linux',
          label: 'Other Linux'
        },
        //
        // VIOS
        core_vios: {
          ...metricTypes.cpu_core,
          metric: 'core_vios',
          longLabel: 'VIOS',
          label: 'VIOS'
        },
        base_core_linuxvios: {
          ...metricTypes.cpu_core,
          metric: 'base_core_linuxvios',
          longLabel: 'Base Linux/VIOS',
          label: 'Base'
        },
        //
        // RHEL
        core_rhel: {
          ...metricTypes.cpu_core,
          metric: 'core_rhel',
          longLabel: 'RHEL',
          label: 'RHEL'
        },
        base_core_rhel: {
          ...metricTypes.cpu_core,
          metric: 'base_core_rhel',
          longLabel: 'Base Core RHEL',
          label: 'Base'
        },
        //
        // RHCOS
        core_rhelcoreos: {
          ...metricTypes.cpu_core,
          metric: 'core_rhelcoreos',
          longLabel: 'RHCOS',
          label: 'RHCOS'
        },
        base_core_rhcos: {
          ...metricTypes.cpu_core,
          metric: 'base_core_rhcos',
          longLabel: 'Base Core RHCOS',
          label: 'Base'
        },
        //
        // SLES
        core_sles: {
          ...metricTypes.cpu_core,
          metric: 'core_sles',
          longLabel: 'SLES',
          label: 'SLES'
        },
        base_core_sles: {
          ...metricTypes.cpu_core,
          metric: 'base_core_sles',
          longLabel: 'Base Core SLES',
          label: 'Base'
        },

      }

    },
    vm: {
      parent: 'server',
      pingable: true,
      aliases: true,
      customLinks: true,
      isMappable: true,
      healthStatus: true,
      prediction: {
        trendLevel: 'vm',
        cpu: {
          metric: 'cpu_utilization_cores',
          maxMetric: 'currentVirtualProcessors',
        },
        memory: {
          // OS agent metrics (same source as Advisor); LPARs without a mapped agent have no data
          metric: 'mem_used',
          maxMetric: 'mem_total',
          viaAgent: true,
        },
      },
      template: {
        inheritFromSummary: true
      },
      overview: {
        sections: {
          configuration: {
            'System': {
              keys: [
                'OperatingSystemVersion',
                'PartitionState',
                'SharedPoolLabel',
                'CurrentProcessors',
                'CurrentProcessingUnits',
                'DesiredProcessors',
                'CurrentMemory',
                'ip_address'
              ]
            }
          },
        },
        graphs: [
          {
            label: "CPU",
            partialMetrics: [
              {
                metric: 'cpu_utilization_cores',
                type: 'line',
                color: Color.palette.blueDark,
                stacked: false
              },
              {
                metric: 'cpu_physical_cores',
                type: 'line',
                color: Color.palette.redDark,
                stacked: false
              },
              {
                metric: 'entitledProcUnits',
                type: 'line',
                color: Color.palette.greenDark,
                stacked: false
              },
              {
                metric: 'currentVirtualProcessors',
                type: 'line',
                color: Color.palette.black,
                stacked: false
              },
            ]
          },
          {
            label: "CPU Peak",
            partialMetrics: [
              {
                metric: 'cpu_utilization_cores_max',
                type: 'line',
                color: Color.palette.blueDark,
                stacked: false
              },
              {
                metric: 'cpu_physical_cores_max',
                type: 'line',
                color: Color.palette.redDark,
                stacked: false
              },
              {
                metric: 'entitledProcUnits',
                type: 'line',
                color: Color.palette.greenDark,
                stacked: false
              },
              {
                metric: 'currentVirtualProcessors',
                type: 'line',
                color: Color.palette.black,
                stacked: false
              },
            ]
          },
          {
            label: "CPU %",
            partialMetrics: [
              {
                metric: 'cpu_utilization_percent',
                type: 'line',
                color: Color.palette.blueDark,
                stacked: false
              },
              {
                metric: 'cpu_physical_percent',
                type: 'line',
                color: Color.palette.redDark,
                stacked: false
              },
            ]
          }
        ],
      },
      configuration: {
        SharedPoolLabel: {
          label: 'Shared\nCPU Pool',
          detection: true
        },
        AssociatedResourceGroup: {
          label: 'Resource\nGroup',
          type: 'item'
        },
        CurrentProcessingUnits: {
          ...metricTypes.cpu_core,
          label: 'CPU Entitled',
          detection: true
        },
        CurrentProcessors: {
          ...metricTypes.cpu_core,
          label: 'Processors',
          decimal: 0,
          detection: true
        },
        DesiredProcessors: {
          ...metricTypes.cpu_core,
          label: 'Desired',
          decimal: 0,
          detection: true
        },
        DesiredVirtualProcessors: {
          ...metricTypes.cpu_core,
          label: 'Desired Virt',
          decimal: 0,
          detection: true
        },
        AllocatedVirtualProcessors: {
          ...metricTypes.cpu_core,
          label: 'Allocated Virt',
          decimal: 0,
          detection: true
        },
        RunProcessors: {
          ...metricTypes.cpu_core,
          label: 'CPU Run',
          decimal: 0,
          detection: true
        },
        CurrentSharingMode: {
          label: 'Mode',
          detection: true
        },
        CurrentUncappedWeight: {
          label: 'Weight',
          detection: true
        },
        CurrentSharedProcessorPoolID: {
          label: 'Pool ID'
        },
        PartitionState: {
          label: 'State',
          detection: true
        },
        SharingMode: {
          label: 'Mode',
          detection: true
        },
        OperatingSystemVersion: {
          label: 'OS'
        },
        // AIX decomposition for #2635
        OperatingSystemAIXVersion: {
          label: 'AIX version'
        },
        OperatingSystemAIXTechnologyLevel: {
          label: 'AIX Technology Level'
        },
        OperatingSystemAIXServicePack: {
          label: 'AIX Service Pack'
        },
        CurrentMemory: {
          ...metricTypes.memory,
          label: 'Current Mem',
          decimal: 1,
          detection: true
        },
        MinimumMemory: {
          ...metricTypes.memory,
          label: 'Min Mem',
          decimal: 1,
          detection: true
        },
        MaximumMemory: {
          ...metricTypes.memory,
          label: 'Max Mem',
          decimal: 1,
          detection: true
        },
        SystemTime: {
          label: 'System Time',
          unit: UNIT.timestamp
        },
        SerialNumber: {
          label: 'Serial',
          type: 'string'
        },
        ResourceMonitoringControlState: {
          label: 'RMC State',
          detection: true
        },
        ResourceMonitoringIPAddress: {
          label: 'RMC IP'
        },
        ip_address: {
          label: 'IP Address'
        },
        ResourceMonitoringControlOperatingSystemShutdownCapable: {
          label: 'RMC OS Shutdown Capable'
        },
        uptime: {
          label: 'Uptime'
        },
        hostname: {
          label: 'Hostname'
        },
        SimplifiedRemoteRestartCapable: {
          label: "SRR"
        }
      },
      autoConfiguration: [
        'PartitionState',
        'SimplifiedRemoteRestartCapable',
        'CurrentProcessingUnits',
        'CurrentProcessors',
        'DesiredProcessors',
        'DesiredVirtualProcessors',
        'AllocatedVirtualProcessors',
        'RunProcessors',
        'CurrentMemory',
        'MinimumMemory',
        'MaximumMemory',
        'CurrentSharingMode',
        'CurrentUncappedWeight',
        'SharedPoolLabel',
        'OperatingSystemVersion'
      ],
      cmdbConf: {
        parentSubsystem: ["server"]
      },
      label: 'LPAR',
      heatmap: [
        {
          label: 'CPU',
          key: 'cpu_utilization_percent',
          percent: 'cpu_utilization_percent'
        },
        {
          label: 'Memory',
          key: 'mem_util', // from linux server (mapped)
        },
      ],
      top: {
        'CPU': ['cpu_utilization_cores', 'cpu_utilization_percent'],
        'Memory': ['mem_used', "mem_util"],
        'LAN': ['send_bytes', 'received_bytes'],
        'SAN': ['san_send_bytes', 'san_received_bytes'],
      },
      advisor: {
        metrics: ['pgs1', 'pgs2', 'cpu_physical_cores', 'cpu_physical_cores_max', 'logicalMem', 'mem_util', 'cpu_wait', 'pgs4', 'cpu_utilization_cores', 'cpu_utilization_cores_max', 'mem_used'],
        summedMetrics:
        {
          pagingRate: ['pgs1', 'pgs2'],
        },
      },
      excluded: {
        reporter: [
          'cpu_physical_cores_max',
          'cpu_physical_percent_max',
          'cpu_utilization_cores_max',
          'cpu_utilization_percent_max'
        ],
        all: [
          'entitledProcUnitsPercent',
          'logicalMem',
          'backedPhysicalMem',
          'currentVirtualProcessors',
          'entitledProcUnits',
          'maxProcUnits',
          'maxVirtualProcessors',
          'assignedMem',
          'utilizedMem',
          'virtualPersistentMem',
        ],
        alerting: [
          'cpu_physical_cores_max',
          'cpu_physical_percent_max',
          'cpu_utilization_cores_max',
          'cpu_utilization_percent_max'
        ],
        customGroup: [
          'cpu_physical_cores_max',
          'cpu_physical_percent_max',
          'cpu_utilization_cores_max',
          'cpu_utilization_percent_max'
        ]
      },
      metrics: {
        //CPU usage (deduct idle)
        cpu_utilization_cores: {
          ...metricTypes.cpu_core,
          metric: 'cpu_utilization_cores',
          longLabel: 'CPU Usage',
          label: 'Usage'
        },
        cpu_utilization_cores_max: {
          ...metricTypes.cpu_core,
          metric: 'cpu_utilization_cores_max',
          longLabel: 'CPU Usage (Peak)',
          label: 'Usage (Peak)'
        },
        // LPAR CPU percent (issue 3287)
        // - capped: Utilization / Entitlement
        // - else: Utilization / Virtual Cores
        cpu_utilization_percent: {
          ...metricTypes.cpu_percent,
          metric: 'cpu_utilization_percent',
          longLabel: 'CPU Usage %',
          label: 'Usage'
        },
        cpu_utilization_percent_max: {
          ...metricTypes.cpu_percent,
          metric: 'cpu_utilization_percent_max',
          longLabel: 'CPU Usage % (Peak)',
          label: 'Usage (Peak)'
        },
        //CPU phys (with idle)
        cpu_physical_cores: {
          ...metricTypes.cpu_core,
          metric: 'cpu_physical_cores',
          longLabel: 'CPU Phys',
          label: 'Phys'
        },
        cpu_physical_cores_max: {
          ...metricTypes.cpu_core,
          metric: 'cpu_physical_cores_max',
          longLabel: 'CPU Phys (Peak)',
          label: 'Phys (Peak)'
        },
        // LPAR CPU percent (issue 3287)
        // - capped: Utilization / Entitlement
        // - else: Utilization / Virtual Cores
        cpu_physical_percent: {
          ...metricTypes.cpu_percent,
          metric: 'cpu_physical_percent',
          longLabel: 'CPU Phys %',
          label: 'Phys'
        },
        cpu_physical_percent_max: {
          ...metricTypes.cpu_percent,
          metric: 'cpu_physical_percent_max',
          longLabel: 'CPU Phys % (Peak)',
          label: 'Phys (Peak)'
        },
        //others
        entitledProcUnitsPercent: {
          ...metricTypes.cpu_percent,
          metric: 'entitledProcUnitsPercent',
          longLabel: 'CPU Entitled %',
          label: 'Entitled'
        },
        logicalMem: {
          ...metricTypes.memory,
          metric: 'logicalMem',
          longLabel: 'Allocated Memory',
          label: 'Allocated'
        },
        backedPhysicalMem: {
          ...metricTypes.memory,
          metric: 'backedPhysicalMem',
          longLabel: 'Phys Memory',
          label: 'Phys'
        },
        currentVirtualProcessors: {
          ...metricTypes.cpu_core,
          metric: 'currentVirtualProcessors',
          longLabel: 'CPU Virtual',
          label: 'Virtual'
        },
        entitledProcUnits: {
          ...metricTypes.cpu_core,
          metric: 'entitledProcUnits',
          longLabel: 'CPU Entitled',
          label: 'Entitled'
        },
        maxProcUnits: {
          ...metricTypes.cpu_core,
          metric: 'maxProcUnits',
          longLabel: 'CPU Max',
          label: 'Max'
        },
        maxVirtualProcessors: {
          ...metricTypes.cpu_core,
          metric: 'maxVirtualProcessors',
          longLabel: 'CPU Virtual max',
          label: 'Virtual Max'
        },
        assignedMem: {
          ...metricTypes.memory,
          metric: 'assignedMem',
          longLabel: 'Assigned Memory',
          label: 'Assigned'
        },
        utilizedMem: {
          ...metricTypes.memory,
          metric: 'utilizedMem',
          longLabel: 'Utilized Memory',
          label: 'Utilized'
        },
        virtualPersistentMem: {
          ...metricTypes.memory,
          metric: 'virtualPersistentMem',
          longLabel: 'Virtual Persistent Memory',
          label: 'Virtual Persistent'
        },

      },
    },
    server_vm: {
      label: "VM",
      excludedTools: {
        all: true
      },
      metrics: {
        cpu_physical_cores: {
          ...metricTypes.cpu_core,
          metric: 'cpu_physical_cores',
          longLabel: 'CPU Physical',
          label: 'Phys',
        },
        cpu_utilization_cores: {
          ...metricTypes.cpu_core,
          metric: 'cpu_utilization_cores',
          longLabel: 'CPU Usage',
          label: 'Usage',
        },
        cpu_physical_percent: {
          ...metricTypes.cpu_percent,
          metric: 'cpu_physical_percent',
          longLabel: 'CPU Physical %',
          label: 'Phys',
        },
        cpu_utilization_percent: {
          ...metricTypes.cpu_percent,
          metric: 'cpu_utilization_percent',
          longLabel: 'CPU Usage %',
          label: 'Usage',
        },
      }
    },
    pool: {
      label: 'Shared CPU Pool',
      parent: 'server',
      configuration: {
        PoolName: {
          label: 'Name',
        },
        PoolID: {
          label: 'ID',
        },
        PendingReservedProcessingUnits: {
          ...metricTypes.cpu_core,
          label: 'Pending Reserved',
        },
        MaximumProcessingUnits: {
          ...metricTypes.cpu_core,
          label: 'Max',
        },
        CurrentReservedProcessingUnits: {
          ...metricTypes.cpu_core,
          label: 'Reserved',
        },
        AvailableProcUnits: {
          ...metricTypes.cpu_core,
          label: 'Available',
        },
        AssignedProcUnits: {
          ...metricTypes.cpu_core,
          label: 'Allocated',
        },
        ConfiguredProcUnits: {
          ...metricTypes.cpu_core,
          label: 'LPAR Entitled',
        },
      },
      autoConfiguration: [
        'AvailableProcUnits',
        'ConfiguredProcUnits',
        'AssignedProcUnits',
        'MaximumProcessingUnits',
        'CurrentReservedProcessingUnits',
        'PendingReservedProcessingUnits',
      ],
      cmdbConf: {
        parentSubsystem: ["server"]
      },
      advisor: {
        metrics: ['utilizedProcUnits', 'utilizedProcUnits_max'],
      },
      metrics: {
        utilizedProcUnits: {
          ...metricTypes.cpu_core,
          metric: 'utilizedProcUnits',
          longLabel: 'CPU Phys',
          label: 'Phys'
        },
        /*
        utilizedProcUnitsPercent: {
          ...metricTypes.cpu_percent,
          metric: 'utilizedProcUnitsPercent',
          longLabel: 'CPU phys %',
          label: 'Phys'
        },
        */
        totalUtilizedProcUnitsPercent: {
          ...metricTypes.cpu_percent,
          metric: 'totalUtilizedProcUnitsPercent',
          longLabel: 'CPU Phys %',
          label: 'Phys'
        },
        totalUtilizedProcUnitsPercent_max: {
          ...metricTypes.cpu_percent,
          metric: 'totalUtilizedProcUnitsPercent_max',
          longLabel: 'CPU Phys % (Peak)',
          label: 'Phys (Peak)'
        },
        utilizedProcUnits_max: {
          ...metricTypes.cpu_core,
          metric: 'utilizedProcUnits_max',
          longLabel: 'CPU Phys (Peak)',
          label: 'Phys (Peak)'
        },
        assignedProcUnits: {
          ...metricTypes.cpu_core,
          metric: 'assignedProcUnits',
          longLabel: 'CPU Allocated',
          label: 'Allocated'
        },
        availableProcUnits: {
          ...metricTypes.cpu_core,
          metric: 'availableProcUnits',
          longLabel: 'CPU Free',
          label: 'Free'
        },
        configuredProcUnits: {
          ...metricTypes.cpu_core,
          metric: 'configuredProcUnits',
          longLabel: 'CPU LPAR Entitled',
          label: 'LPAR Entitled'
        },
        borrowedProcUnits: {
          ...metricTypes.cpu_core,
          metric: 'borrowedProcUnits',
          longLabel: 'CPU Borrowed',
          label: 'Borrowed'
        },
        reservedProcessingUnits: {
          ...metricTypes.cpu_core,
          metric: 'reservedProcessingUnits',
          longLabel: 'CPU Reserved',
          label: 'Reserved'
        },
        maximumProcessingUnits: {
          ...metricTypes.cpu_core,
          metric: 'maximumProcessingUnits',
          longLabel: 'CPU Max',
          label: 'Max'
        },

      },
      excluded: {
        reporter: [
          'totalUtilizedProcUnitsPercent_max',
          'utilizedProcUnits_max'
        ],
        alerting: [
          'totalUtilizedProcUnitsPercent_max',
          'utilizedProcUnits_max'
        ],
        customGroup: [
          'totalUtilizedProcUnitsPercent_max',
          'utilizedProcUnits_max',
          'borrowedProcUnits',
          'configuredProcUnits',
          'availableProcUnits',
          'assignedProcUnits',
        ]
      }
    },
    mempool: {
      label: 'Shared Memory Pool',
      excludedTools: {
        all: true
      },
      metrics: {
        mappedIOMemToLpars: {
          ...metricTypes.memory,
          metric: 'mappedIOMemToLpars',
          longLabel: 'Memory Mapped To LPAR',
          label: 'LPAR mem'
        },
        totalMem: {
          ...metricTypes.memory,
          metric: 'totalMem',
          longLabel: 'Memory Total',
          label: 'Total'
        },
        totalIOMem: {
          ...metricTypes.memory,
          metric: 'totalIOMem',
          longLabel: 'Memory IO Total',
          label: 'IO total'
        },
        assignedMemToLpars: {
          ...metricTypes.memory,
          metric: 'assignedMemToLpars',
          longLabel: 'Memory Assigned To LPAR',
          label: 'Assigned LPAR'
        },
        assignedMemToSysFirmware: {
          ...metricTypes.memory,
          metric: 'assignedMemToSysFirmware',
          longLabel: 'Memory Assigned To Firmware',
          label: 'Assigned FW'
        },
      },
    },
    virtual_network: {
      label: 'Virtual Network',
      excludedTools: {
        all: true
      },
      overview: {
        sections: {
          configuration: {
            'Network': {
              keys: [
                'NetworkName',
                'NetworkVLANID',
                'TaggedNetwork',
                'VirtualSwitchName',
                'VswitchID',
                'AssociatedSwitch',
              ]
            }
          },
        },
      },
      configuration: {
        NetworkName: {
          label: 'Name',
        },
        NetworkVLANID: {
          label: 'VLAN ID',
        },
        TaggedNetwork: {
          label: 'Tagged Network',
        },
        VirtualSwitchName: {
          label: 'vSwitch Name',
        },
        VswitchID: {
          label: 'vSwitch ID',
        },
        AssociatedSwitch: {
          label: 'Associated vSwitch',
        },
        related_virtual_switch: {
          label: 'vSwitch',
          type: 'item'
        }
      },
      autoConfiguration: [
        //'NetworkName',
        'NetworkVLANID',
        'TaggedNetwork',
        'related_virtual_switch',
        'VswitchID',
      ],
      cmdbConf: {
        parentSubsystem: ["server"]
      },
    },
    virtual_switch: {
      label: 'vSwitch',
      excludedTools: {
        all: true
      },
      overview: {
        sections: {
          configuration: {
            'vSwitch': {
              keys: [
                'SwitchID',
                'SwitchMode',
              ]
            }
          },
        },
      },
      configuration: {
        SwitchID: {
          label: 'ID',
        },
        SwitchMode: {
          label: 'Mode',
        },
      },
      autoConfiguration: [
        'SwitchID',
        'SwitchMode',
      ],
      cmdbConf: {
        parentSubsystem: ["server"]
      },
    },
    resourcegroup: {
      label: 'Resource Group',
      excludedTools: {
        all: true
      },
      configuration: {
        availableProcUnits: {
          ...metricTypes.cpu_core,
          label: 'availableProcUnits',
        },
        configuredProcUnits: {
          ...metricTypes.cpu_core,
          label: 'Configured',
        },
        borrowedProcUnits: {
          ...metricTypes.cpu_core,
          label: 'Borrowed',
        },
        assignedProcUnits: {
          ...metricTypes.cpu_core,
          label: 'Assigned',
        },
        AffinityPriority: {
          label: 'Affinity\nPriority',
        },
        CurrentAvailableProcessors: {
          ...metricTypes.cpu_core,
          label: 'Available',
        },
        CurrentProcessors: {
          ...metricTypes.cpu_core,
          label: 'Current\nProcessors',
        },
        CurrentProcessorsForAllOS: {
          ...metricTypes.cpu_core,
          label: 'All OS\nProcessors',
        },
        CurrentProcessorsPerLinuxOrVIOS: {
          ...metricTypes.cpu_core,
          label: 'Linux/VIOS\nProcessors',
        },
        CurrentStealableProcessors: {
          ...metricTypes.cpu_core,
          label: 'Stealable',
        },
        DeconfiguredProcessors: {
          ...metricTypes.cpu_core,
          label: 'Deconfigured',
        },
        PendingProcessors: {
          ...metricTypes.cpu_core,
          label: 'Pending',
        },
        PendingProcessorsForAllOS: {
          ...metricTypes.cpu_core,
          label: 'Pending\nAll OS',
        },
        PendingProcessorsPerLinuxOrVIOS: {
          ...metricTypes.cpu_core,
          label: 'Pending\nLinux/VIOS',
        },
        ResourceGroupID: {
          label: 'ID',
        },
      },
      metrics: {
        utilizedProcUnits: {
          ...metricTypes.cpu_core,
          metric: 'utilizedProcUnits',
          longLabel: 'Utilized Processor Units',
          label: 'Utilized'
        },
        utilizedProcUnitsPercent: {
          ...metricTypes.percent,
          metric: 'utilizedProcUnitsPercent',
          longLabel: 'Utilized Processor Units',
          label: 'Utilized'
        },
        availableProcUnits: {
          ...metricTypes.cpu_core,
          metric: 'availableProcUnits',
          longLabel: 'Available Processor Units',
          label: 'Available'
        },
        configuredProcUnits: {
          ...metricTypes.cpu_core,
          metric: 'configuredProcUnits',
          longLabel: 'Configured Processor Units',
          label: 'Configured'
        },
        borrowedProcUnits: {
          ...metricTypes.cpu_core,
          metric: 'borrowedProcUnits',
          longLabel: 'Borrowed Processor Units',
          label: 'Borrowed'
        },
        assignedProcUnits: {
          ...metricTypes.cpu_core,
          metric: 'assignedProcUnits',
          longLabel: 'Assigned Processor Units',
          label: 'Assigned'
        },
      }
    },
    client_network_adapter: { // conf version of virtual Ethernet
      // TODO: combine
      label: 'Client Network Adapter',
      excludedTools: {
        all: true
      },
      overview: {
        sections: {
          configuration: {
            'Adapter': {
              keys: [
                'MACAddress',
                'PortVLANID',
                'TaggedVLANSupported',
                'VirtualSwitchName',
                'VirtualSwitchID',
                'VirtualSlotNumber',
                'LocationCode',
                'VariedOn',
                'QualityOfServicePriorityEnabled',
                'AllowedOperatingSystemMACAddresses',
              ]
            }
          },
        },
      },
      configuration: {
        AllowedOperatingSystemMACAddresses: {
          label: "Allowed MACs",
        },
        DynamicReconfigurationConnectorName: {
          label: "DynamicReconfigurationConnectorName",
          wrappedLabel: 'Dynamic Reconfiguration\nConnector Name'
        },
        HCNID: {
          label: "HCNID",
        },
        LocalPartitionID: {
          label: "LocalPartitionID",
          wrappedLabel: 'Local\nPartition ID'
        },
        LocationCode: {
          label: "Location Code",
        },
        MACAddress: {
          label: "MAC Address",
        },
        PortVLANID: {
          label: "PVID",
        },
        QualityOfServicePriorityEnabled: {
          label: "QoS Priority",
          wrappedLabel: 'QoS\nPriority'
        },
        RequiredAdapter: {
          label: "Req. Adapter",
          wrappedLabel: 'Required\nAdapter'
        },
        TaggedVLANSupported: {
          label: "Tagged VLAN Support",
          wrappedLabel: 'Tagged VLAN\nSupport'
        },
        VariedOn: {
          label: "Varied On",
        },
        VirtualSlotNumber: {
          label: "vSlot Num",
          wrappedLabel: 'vSlot\nNumber'
        },
        VirtualSwitchID: {
          label: "vSwitch ID",
          wrappedLabel: 'vSwitch\nID'
        },
        VirtualSwitchName: {
          label: "vSwitch",
        },
        related_virtual_switch: {
          label: 'vSwitch',
          type: 'item'
        }
      }
    },
    sea: {
      label: 'SEA',
      excludedTools: {
        customGroup: true
      },
      metrics: {
        receivedBytes: {
          ...metricTypes.throughput,
          metric: 'receivedBytes',
          label: 'In',
          longLabel: 'Data In', // Bytes received
        },
        sentBytes: {
          ...metricTypes.throughput,
          metric: 'sentBytes',
          label: 'Out',
          longLabel: 'Data Out', // Bytes sent
        },
        receivedPackets: {
          ...metricTypes.packets_per_second,
          metric: 'receivedPackets',
          longLabel: 'Packets In',
          label: 'In',
        },
        sentPackets: {
          ...metricTypes.packets_per_second,
          metric: 'sentPackets',
          label: 'Out',
          longLabel: 'Packets Out',
        },
      },
    },
    hea: {
      label: 'HEA',
      excludedTools: {
        all: true
      },
      metrics: {
        receivedBytes: {
          ...metricTypes.throughput,
          metric: 'receivedBytes',
          label: 'In',
          longLabel: 'Data In', // Bytes received
        },
        sentBytes: {
          ...metricTypes.throughput,
          metric: 'sentBytes',
          label: 'Out',
          longLabel: 'Data Out', // Bytes sent
        },
        receivedPackets: {
          ...metricTypes.packets_per_second,
          metric: 'receivedPackets',
          label: 'In',
          longLabel: 'Packets In',
        },
        sentPackets: {
          ...metricTypes.packets_per_second,
          metric: 'sentPackets',
          label: 'Out',
          longLabel: 'Packets Out',
        },
      },
    },
    generic: {
      label: 'LAN',
      excludedTools: {
        customGroup: true
      },
      metrics: {
        receivedBytes: {
          ...metricTypes.throughput,
          metric: 'receivedBytes',
          label: 'In',
          longLabel: 'Data In', // Bytes received
        },
        sentBytes: {
          ...metricTypes.throughput,
          metric: 'sentBytes',
          label: 'Out',
          longLabel: 'Data Out', // Bytes sent
        },
        receivedPackets: {
          ...metricTypes.packets_per_second,
          metric: 'receivedPackets',
          label: 'In',
          longLabel: 'Packets In',
        },
        sentPackets: {
          ...metricTypes.packets_per_second,
          metric: 'sentPackets',
          label: 'Out',
          longLabel: 'Packets Out',
        },
      },
    },
    genericv: {
      label: 'vLAN',
      excludedTools: {
        customGroup: true
      },
      metrics: {
        receivedBytes: {
          ...metricTypes.throughput,
          metric: 'receivedBytes',
          label: 'In',
          longLabel: 'Data In', // Bytes received
        },
        sentBytes: {
          ...metricTypes.throughput,
          metric: 'sentBytes',
          label: 'Out',
          longLabel: 'Data Out', // Bytes sent
        },
        receivedPackets: {
          ...metricTypes.packets_per_second,
          metric: 'receivedPackets',
          label: 'In',
          longLabel: 'Packets In',
        },
        sentPackets: {
          ...metricTypes.packets_per_second,
          metric: 'sentPackets',
          label: 'Out',
          longLabel: 'Packets Out',
        },
      },
    },
    fiber: {
      label: 'SAN',
      excludedTools: {
        customGroup: true
      },
      metrics: {
        readBytes: {
          ...metricTypes.throughput,
          metric: 'readBytes',
          longLabel: 'Data Read', // Bytes sent
          label: 'Read',
        },
        writeBytes: {
          ...metricTypes.throughput,
          metric: 'writeBytes',
          label: 'Write', // Bytes received
          longLabel: 'Data Received'
        },
        numOfReads: {
          ...metricTypes.iops,
          metric: 'numOfReads',
          label: 'Read',
          longLabel: 'IO Read',
        },
        numOfWrites: {
          ...metricTypes.iops,
          metric: 'numOfWrites',
          label: 'Write',
          longLabel: 'IO Write',
        },
      },
    },
    genericphysical: {
      label: 'SAS',
      excludedTools: {
        customGroup: true
      },
      metrics: {
        readBytes: {
          ...metricTypes.throughput,
          metric: 'readBytes',
          label: 'Read',
          longLabel: 'Bytes Read',
        },
        writeBytes: {
          ...metricTypes.throughput,
          metric: 'writeBytes',
          label: 'Write',
          longLabel: 'Bytes Write',
        },
        numOfReads: {
          ...metricTypes.iops,
          metric: 'numOfReads',
          label: 'Read',
          longLabel: 'IO Read',
        },
        numOfWrites: {
          ...metricTypes.iops,
          metric: 'numOfWrites',
          label: 'Write',
          longLabel: 'IO Write',
        },
      },
    },
    genericvirtual: {
      label: 'vSCSI',
      excludedTools: {
        customGroup: true
      },
      excluded: {
        // TODO: check usage -> remove
        exporter: [
          'AssociatedLogicalPartition',
          'PartitionName',
        ],
        reporter: [
          'AssociatedLogicalPartition',
          'PartitionName',
        ],
      },
      configuration: {
        related_vios: {
          label: "VIOS",
          type: "item"
        },
        related_lpar: {
          label: "LPAR",
          type: "item"
        },
        AssociatedLogicalPartition: { // same as above, remove in the next version
          label: "LPAR",
          type: "item"
        },
        BackingDeviceName: {
          label: 'Backing Device'
        },
        AdapterName: {
          label: 'Adapter'
        },
        VirtualSlotNumber: {
          label: 'Virtual Slot',
          wrappedLabel: 'Virtual\nSlot',
          type: 'number'
        },
        DiskCapacity: {
          ...metricTypes.capacity_volume,
          label: 'Disk Capacity',
          wrappedLabel: 'Disk\nCapacity\n'
        },
        DiskLabel: {
          label: 'Disk Label'
        },
        DiskName: {
          label: 'Disk Name'
        },
        LocalPartitionID: {
          label: 'LPAR ID',
          wrappedLabel: 'LPAR\nID'
        },
        LocationCode: {
          label: 'Location Code'
        },
        RemoteLogicalPartitionID: {
          label: 'Remote LPAR ID',
          wrappedLabel: 'Remote\nLPAR ID',
          //type: 'string'
        },
        RemoteSlotNumber: {
          label: 'Remote Slot',
          wrappedLabel: 'Remote\nSlot',
          type: 'number'
        },
        RequiredAdapter: {
          label: 'Req. Adapter',
          wrappedLabel: 'Required\nAdapter'
        },
        ServerLocationCode: {
          label: 'Server Location Code'
        },
        TargetName: {
          label: 'Target Name'
        },
        PartitionName: {
          label: 'LPAR'
        }
      },
      metrics: {
        readBytes: {
          ...metricTypes.throughput,
          metric: 'readBytes',
          label: 'Read',
          longLabel: 'Bytes Read',
        },
        writeBytes: {
          ...metricTypes.throughput,
          metric: 'writeBytes',
          label: 'Write',
          longLabel: 'Bytes Write',
        },
        numOfReads: {
          ...metricTypes.iops,
          metric: 'numOfReads',
          label: 'Read',
          longLabel: 'IO Read',
        },
        numOfWrites: {
          ...metricTypes.iops,
          metric: 'numOfWrites',
          label: 'Write',
          longLabel: 'IO Write',
        },
      },
    },
    virtualfibrenpiv: {
      label: 'NPIV',
      excludedTools: {
        all: true
      },
      cleanup: 60 * 60 * 2, // 2 hours
      configuration: {
        related_vios: {
          label: "VIOS",
          type: "item"
        },
        related_lpar: {
          label: "LPAR",
          type: "item"
        },
        AdapterName: {
          label: 'Adapter'
        },
        ConnectingPartitionID: {
          label: 'LPAR ID'
        },
        RequiredAdapter: {
          label: 'Required Adapter'
        },
        AdapterType: {
          label: 'Adapter Type'
        },
        LocationCode: {
          label: 'Location Code'
        },
        MapPort: {
          label: 'Port'
        },
        DynamicReconfigurationConnectorName: {
          label: "Dynamic reconfiguration connector"
        },
        VariedOn: {
          label: 'Varied On'
        },
        LocalPartitionID: {
          label: 'Local LPAR'
        },
        UniqueDeviceID: {
          label: 'Device ID'
        },
        VirtualSlotNumber: {
          label: 'Virtual Slot',
          wrappedLabel: 'Virtual\nSlot',
          type: 'number'
        },
        ConnectingVirtualSlotNumber: {
          label: 'Connecting Slot',
          wrappedLabel: 'Connecting\nSlot',
        },
        AvailablePorts: {
          label: 'Available Ports',
          wrappedLabel: 'Available\nPorts',
        },
        TotalPorts: {
          label: 'Total Ports',
          wrappedLabel: 'Total\nPorts',
        },
        PortName: {
          label: 'Port'
        },
        PartitionName: {
          label: "LPAR"
        },
        WWPNs: {
          label: 'NPIV WWPNs'
        },
        WWPN: {
          label: 'Physical WWPN'
        },
        viosName: {
          label: 'VIOS'
        },

      },
      autoConfiguration: [
        'related_lpar',
        //'PartitionName', //assigned partition = LPAR
        //'ConnectingPartitionID',//to lpar name ideally
        'VirtualSlotNumber',
        'ConnectingVirtualSlotNumber',
        'related_vios',
        //'viosName',
        //REMOVED: 'LocationCode', - not useful, keep comment for reference
        'WWPNs',
        'PortName',
        'AvailablePorts',//phys port available ports
        'TotalPorts',//phys port total ports
        'WWPN',
      ],
      cmdbConf: {
        parentSubsystem: ["server"]
      },
    },
    sriov: {
      label: 'SR-IOV',
      excludedTools: {
        all: true
      },
      configuration: {
        Personality: {
          label: 'Personality',
        },
        Description: {
          label: 'Description',
        },
        PhysicalLocation: {
          label: 'Location',
        },
        IsFunctional: {
          label: 'Functional',
        },
        AdapterState: {
          label: 'State',
        },
        MaximumLogicalPortsSupported: {
          label: 'Max LP',
        },
        MaximumHugeDMALogicalPorts: {
          label: 'Max Huge DMA LP',
        },
        AdapterID: { // unique id
          label: 'ID',
        },
        SRIOVAdapterID: { // digit id
          label: 'ID',
        },
        AdapterMode: {
          label: 'Mode',
        },
      },
      autoConfiguration: [
        //'PhysicalLocation',
        'AdapterState',
        //'IsFunctional',
        //'AdapterID' ,
        //'SRIOVAdapterID',
        //'MaximumLogicalPortsSupported',
        //'MaximumHugeDMALogicalPorts',
        //'AdapterMode',
        //'Personality',
        'Description',
      ],
      cmdbConf: {
        parentSubsystem: ["server"]
      },
    },
    sriovphysical: {
      label: 'SR-IOV Physical',
      excludedTools: {
        customGroup: true
      },
      configuration: {
        MinimumFCoECapacityGranularity: {
          label: "Min FCoE Capacity Granularity",
        },
        SupportedPriorityAccessControlList: {
          label: "Supported Priority ACL",
        },
        MaxDiagnosticEthVFs: {
          label: "MaxDiagnosticEthVFs",
        },
        MaximumDiagnosticsLogicalPorts: {
          label: "Max Diagnostics LP",
        },
        LocationCode: {
          label: "Location",
        },
        MaxPromiscousEthVFs: {
          label: "MaxPromiscousEthVFs",
        },
        MaximumVLANID: {
          label: "Max VLAN ID",
        },
        MinimumVLANID: {
          label: "Min VLAN ID",
        },
        ConfiguredRoCELogicalPorts: {
          label: "Configured RoCE LP",
        },
        MaxAllowedRoCEVLANs: {
          label: "Max Allowed RoCE VLANs",
        },
        PortType: {
          label: "Port Type",
        },
        ConfiguredFiberChannelOverEthernetLogicalPorts: {
          label: "Configured FCoE LP",
        },
        MaxDiagnosticRoCEVFs: {
          label: "Max Diagnostic RoCE VFs",
        },
        CurrentConnectionSpeed: {
          label: "Current Conn Speed",
        },
        MaximumPortVLANID: {
          label: "Max Port VLAN ID",
        },
        ConfiguredConnectionSpeed: {
          label: "Configured Conn Speed",
        },
        MinimumRoCECapacityGranularity: {
          label: "Min RoCE Capacity Granularity",
        },
        MaxAllowedRoCEMACs: {
          label: "Max Allowed RoCE MACs",
        },
        FiberChannelTargetsRoundingValue: {
          label: "FiberChannel Targets Rounding Value",
        },
        ConfiguredMaxEthernetLogicalPorts: {
          label: "Configured Max Eth LP",
        },
        MaxPromiscousRoCEVFs: {
          label: "Max Promiscous RoCE VFs",
        },
        DefaultFiberChannelTargetsForNonBackingDevice: {
          label: "DefaultFiberChannelTargetsForNonBackingDevice",
        },
        ConfiguredMaxRoCELogicalPorts: {
          label: "Configured Max RoCE LP",
        },
        DefaultFiberChannelTargetsForBackingDevice: {
          label: "DefaultFiberChannelTargetsForBackingDevice",
        },
        MaximumAllowedEthVLANs: {
          label: "Max Allowed Eth VLANs",
        },
        ConfiguredEthernetLogicalPorts: {
          label: "Config LP",
        },
        LinkStatus: {
          label: "Link Status",
        },
        ConfiguredMTU: {
          label: "Configured MTU",
        },
        MaximumPromiscuousLogicalPorts: {
          label: "MaximumPromiscuousLogicalPorts",
        },
        MaximumFiberChannelTargets: {
          label: "MaximumFiberChannelTargets",
        },
        MinimumEthernetCapacityGranularity: {
          label: "MinimumEthernetCapacityGranularity",
        },
        PortLogicalPortLimit: {
          label: "LP Limit",
        },
        MinimumPortVLANID: {
          label: "Min Port VLANID",
        },
        PhysicalPortID: {
          label: "ID",
        },
        AllocatedCapacity: {
          label: "Allocated Capacity",
        },
        MaximumAllowedEthMACs: {
          label: "Max Allowed Eth MACs",
        },
        related_sriov: { // SR-IOV should be parent, problem with collection, remove if resolved
          label: "SR-IOV Adapter",
          type: "item",
        },
      },
      autoConfiguration: [
        'CurrentConnectionSpeed',
        'PhysicalPortID',
        'ConfiguredEthernetLogicalPorts',
        'LinkStatus',
        'ConfiguredMTU',
        'AllocatedCapacity',
      ],
      cmdbConf: {
        parentSubsystem: ["server"]
      },
      metrics: {
        receivedBytes: {
          ...metricTypes.throughput,
          metric: 'receivedBytes',
          label: 'In',
          longLabel: 'Data In', // Bytes received
        },
        sentBytes: {
          ...metricTypes.throughput,
          metric: 'sentBytes',
          label: 'Out',
          longLabel: 'Data Out', // Bytes sent
        },
        receivedPackets: {
          ...metricTypes.packets_per_second,
          metric: 'receivedPackets',
          label: 'In',
          longLabel: 'Packets In',
        },
        sentPackets: {
          ...metricTypes.packets_per_second,
          metric: 'sentPackets',
          label: 'Out',
          longLabel: 'Packets Out',
        },
      },
    },
    sriovlogical: {
      label: 'SR-IOV Logical',
      excludedTools: {
        customGroup: true
      },
      configuration: {
        related_vios: {
          label: "VIOS",
          type: "item",
        },
        related_lpar: {
          label: "LPAR",
          type: "item",
        },
        related_sriov: {
          label: "SR-IOV Adapter",
          type: "item",
        },
        related_sriov_physical: {
          label: "Physical Port",
          type: "item",
        },
      },
      autoConfiguration: [
        'related_vios',
        'related_lpar',
        'related_sriov',
        'related_sriov_physical',
      ],
      cmdbConf: {
        parentSubsystem: ["server"]
      },
      metrics: {
        receivedBytes: {
          ...metricTypes.throughput,
          metric: 'receivedBytes',
          label: 'In',
          longLabel: 'Data In', // Bytes received
        },
        sentBytes: {
          ...metricTypes.throughput,
          metric: 'sentBytes',
          label: 'Out',
          longLabel: 'Data Out', // Bytes sent
        },
        receivedPackets: {
          ...metricTypes.packets_per_second,
          metric: 'receivedPackets',
          label: 'In',
          longLabel: 'Packets In',
        },
        sentPackets: {
          ...metricTypes.packets_per_second,
          metric: 'sentPackets',
          label: 'Out',
          longLabel: 'Packets Out',
        },
      },
    },
    dedicated_vnic: {
      label: 'vNIC',
      excludedTools: {
        all: true
      },
      configuration: {
        PortVLANID: {
          label: "PVID",
        },
        PortVLANIDPriority: {
          label: "PVID Priority",
        },
        AllowedVLANIDs: {
          label: "Allowed VLAN IDs",
        },
        MACAddress: {
          label: "MAC Address",
        },
        AllowedOperatingSystemMACAddresses: {
          label: "Allowed OS MAC",
        },
        OSDeviceName: {
          label: "OS Device Name",
        },
        DesiredMode: {
          label: "Desired Mode",
        },
        LparName: {
          label: "Lpar Name",
        },
        AutoPriorityFailover: {
          label: "Auto Priority Failover",
        },
        DesiredCapacityPercentage: {
          label: "Desired Capacity %",
        },
        DesiredMaxCapacityPercentage: {
          label: "Desired Max Capacity %",
        },
      },
      autoConfiguration: [
        "PortVLANID",
        "PortVLANIDPriority",
        "AllowedVLANIDs",
        "MACAddress",
        "AllowedOperatingSystemMACAddresses",
        "DesiredMode",
        "AutoPriorityFailover",
        "DesiredCapacityPercentage",
        "DesiredMaxCapacityPercentage",
      ],
      cmdbConf: {
        parentSubsystem: ["server"]
      },
    },
    virtualethernet: {
      label: 'Virtual Ethernet',
      excludedTools: {
        customGroup: true
      },
      metrics: {
        receivedBytes: {
          ...metricTypes.throughput,
          metric: 'receivedBytes',
          label: 'In',
          longLabel: 'Data In', // Bytes received
        },
        sentBytes: {
          ...metricTypes.throughput,
          metric: 'sentBytes',
          label: 'Out',
          longLabel: 'Data Out', // Bytes sent
        },
        receivedPackets: {
          ...metricTypes.packets_per_second,
          metric: 'receivedPackets',
          label: 'In',
          longLabel: 'Packets In',
        },
        sentPackets: {
          ...metricTypes.packets_per_second,
          metric: 'sentPackets',
          label: 'Out',
          longLabel: 'Packets Out',
        },
        receivedPhysicalBytes: {
          ...metricTypes.throughput,
          metric: 'receivedPhysicalBytes',
          label: 'In',
          longLabel: 'Bytes Physical In',
        },
        sentPhysicalBytes: {
          ...metricTypes.throughput,
          metric: 'sentPhysicalBytes',
          label: 'Out',
          longLabel: 'Bytes Physical Out',
        },
        receivedPhysicalPackets: {
          ...metricTypes.packets_per_second,
          metric: 'receivedPhysicalPackets',
          label: 'In',
          longLabel: 'Packets Physical In',
        },
        sentPhysicalPackets: {
          ...metricTypes.packets_per_second,
          metric: 'sentPhysicalPackets',
          label: 'Out',
          longLabel: 'Packets Physical Out',
        },
      },
    },
    sharedstoragepool: {
      label: "Shared Storage Pool",
      excludedTools: {
        customGroup: true
      },
      metrics: {
        readBytes: {
          ...metricTypes.throughput,
          metric: 'readBytes',
          label: 'Read',
          longLabel: 'Bytes Read',
        },
        writeBytes: {
          ...metricTypes.throughput,
          metric: 'writeBytes',
          label: 'Write',
          longLabel: 'Bytes Write',
        },
        numOfReads: {
          ...metricTypes.iops,
          metric: 'numOfReads',
          label: 'Read',
          longLabel: 'IO Read',
        },
        numOfWrites: {
          ...metricTypes.iops,
          metric: 'numOfWrites',
          label: 'Write',
          longLabel: 'IO Write',
        },
      },
    },
    physicalvolume: {
      excludedTools: {
        all: true
      },
      label: 'Physical Volume',
      configuration: {
        related_vios: {
          label: "VIOS",
          type: "item"
        },
        VolumeName: {
          label: "Disk name"
        },
        VolumeState: {
          label: "Disk state"
        },
        VolumeCapacity: {
          ...metricTypes.capacity_volume,
          label: "Disk capacity",
          wrappedLabel: "Disk\ncapacity\n"
        },
        LocationCode: {
          label: "Location"
        },
        Description: {
          label: "Description"
        },
      },
      autoConfiguration: [
        'related_vios',
        'VolumeState',
        'VolumeCapacity',
        'LocationCode',
        'Description'
      ],
      cmdbConf: {
        parentSubsystem: ["server"]
      },
    },
    sea_cfg: {
      // This is duplication (it is SEA), problem: perf UUID vs real UUID
      // keep separate until resolution, exclude tools!
      label: 'SEA',
      excludedTools: {
        all: true
      },
      autoConfiguration: [
        'related_vios',
        'related_ethernet_adapter',
        'ConfigurationState',
        'PortVLANID',
        'ThreadModeEnabled',
        'QualityOfServiceMode',
        'JumboFramesEnabled',
        'HighAvailabilityMode',
        //'DeviceName',
        'UniqueDeviceID',
        'LargeSend',
        'QueueSize',
      ],
      cmdbConf: {
        parentSubsystem: ["server"]
      },
      overview: {
        sections: {
          configuration: {
            'SEA': {
              keys: [
                'ConfigurationState',
                'PortVLANID',
                'HighAvailabilityMode',
                'ThreadModeEnabled',
                'QualityOfServiceMode',
                'JumboFramesEnabled',
                'LargeSend',
                'QueueSize',
                'DeviceName',
                'UniqueDeviceID',
              ]
            }
          },
        },
      },
      configuration: {
        related_vios: {
          label: "VIOS",
          type: "item"
        },
        related_ethernet_adapter: {
          label: "SEA Phys",
          type: "item"
        },
        LargeSend: {
          label: "Large Send",
        },
        PortVLANID: {
          label: "PVID",
        },
        ThreadModeEnabled: {
          label: "Thread",
        },
        QualityOfServiceMode: {
          label: "QoS Mode",
        },
        JumboFramesEnabled: {
          label: "Jumbo Frames",
        },
        HighAvailabilityMode: {
          label: "HA Mode",
        },
        ConfigurationState: {
          label: "State",
        },
        DeviceName: {
          label: "Device Name",
        },
        UniqueDeviceID: {
          label: "ID",
        },
        QueueSize: {
          label: "Queue Size",
        },
      },
    },
    sea_trunk: {
      excludedTools: {
        all: true
      },
      label: 'Trunk',
      overview: {
        sections: {
          configuration: {
            'Trunk': {
              keys: [
                'DeviceName',
                'LocalPartitionLabel',
                'PortVLANID',
                'TaggedVLANIDs',
                'VirtualSwitchID',
                'MACAddress',
                'AllowedOperatingSystemMACAddresses',
                'LocationCode',
                'VirtualSlotNumber',
                'LocalPartitionID',
              ]
            }
          },
        },
      },
      configuration: {
        related_sea: {
          label: "SEA",
          type: "item"
        },
        related_ethernet_adapter: {
          label: "SEA Phys",
          type: "item"
        },
        DeviceName: {
          label: "Device name"
        },
        LocationCode: {
          label: "Location code"
        },
        LocalPartitionID: {
          label: "Local partition"
        },
        VirtualSlotNumber: {
          label: "Virtual slot",
          type: 'number'
        },
        PortVLANID: {
          label: "PVID"
          //type: 'string'
        },
        VirtualSwitchID: {
          label: "Switch ID"
          //type: 'string'
        },
        MACAddress: {
          label: "MAC Address"
        },
        AllowedOperatingSystemMACAddresses: {
          label: "Allowed MACs"
        },
        LocalPartitionLabel: {
          label: "LPAR"
        },
        TaggedVLANIDs: {
          label: "Tagged VLANs"
        },
        related_vios: {
          label: "VIOS",
          type: "item"
        }
      },
      autoConfiguration: [
        'related_vios',
        'related_sea',
        'related_ethernet_adapter',
        //'DeviceName',
        //'VirtualSlotNumber',
        'PortVLANID',
        'VirtualSwitchID',
        'MACAddress',
        'AllowedOperatingSystemMACAddresses',
        'LocationCode',
      ],
      cmdbConf: {
        parentSubsystem: ["server"]
      },
    },
    sea_physical: {
      excludedTools: {
        all: true
      },
      label: 'Backing SEA',
      overview: {
        sections: {
          configuration: {
            'Backing Device': {
              keys: [
                'DeviceName',
                'InterfaceName',
                'State',
                'DeviceType',
                'AdapterID',
                'PhysicalLocation',
                'Description',
                'IPInterfaceIPAddress',
                'IPInterfaceSubnetMask',
                'IPInterfaceState',
              ]
            }
          },
        },
      },
      configuration: {
        related_sea: {
          label: "SEA",
          type: "item"
        },
        related_vios: {
          label: "VIOS",
          type: "item"
        },
        DeviceName: {
          label: "Device name"
        },
        InterfaceName: {
          label: "Interface name"
        },
        AdapterID: {
          label: "Adapter ID"
        },
        State: {
          label: "State"
        },
        DeviceType: {
          label: "Device type"
        },
        PhysicalLocation: {
          label: "Physical location"
        },
        Description: {
          label: "Description"
        },
        UniqueDeviceID: {
          label: "Device ID"
        },
        DynamicReconfigurationConnectorName: {
          label: "DynamicReconfigurationConnectorName",
        },
        IPInterfaceInterfaceName: {
          label: "Interface",
        },
        IPInterfaceSubnetMask: {
          label: "Subnet Mask",
        },
        IPInterfaceState: {
          label: "Int State",
        },
        IPInterfaceIPAddress: {
          label: "IP",
        },
      },
      autoConfiguration: [
        //'DeviceType',
        'related_vios',
        'related_sea',
        'State',
        //'IPInterfaceInterfaceName',
        'IPInterfaceIPAddress',
        'IPInterfaceSubnetMask',
        //'IPInterfaceState',
        'AdapterID',
        'PhysicalLocation',
        //'UniqueDeviceID',
        'Description',
      ],
      cmdbConf: {
        parentSubsystem: ["server"]
      },
    },
    linkaggregation: {
      excludedTools: {
        all: true
      },
      label: 'Link Aggregation',
      configuration: {
        IPInterfaceName: {
          label: "Interface"
        },
        IPInterfaceState: {
          label: "Interface State",
          wrappedLabel: "Interface\nState"
        },
        RetryTime: {
          label: "RetryTime",
          wrappedLabel: "Retry\nTime"
        },
        DeviceName: {
          label: "DeviceName",
        },
        Mode: {
          label: "Mode",
        },
        JumboFrameEnabled: {
          label: "Jumbo Frame",
          wrappedLabel: "Jumbo\nFrame"
        },
        HashMode: {
          label: "HashMode",
          wrappedLabel: "Hash\nMode"
        },
        UseAlternateAddress: {
          label: "Use Alternate Address",
          wrappedLabel: "Use Alternate\nAddress"
        },
        RetryCount: {
          label: "RetryCount",
          wrappedLabel: "Retry\nCount"
        },
        AlternateAddress: {
          label: "Alternate Address",
          wrappedLabel: "Alternate\nAddress"
        },
        AutoRecoveryEnabled: {
          label: "AutoRecovery",
          wrappedLabel: "Auto\nRecovery"
        },
        ConfigurationState: {
          label: "State",
        },
        Description: {
          label: "Description",
        },
        NoLossFailoverEnabled: {
          label: "NoLossFailover",
          wrappedLabel: "No Loss\nFailover"
        },
      },
      autoConfiguration: [
        'ConfigurationState',
        'IPInterfaceName',
        'IPInterfaceState',
        'Mode',
        'HashMode',
        //'DeviceName',
        'JumboFrameEnabled',
        'NoLossFailoverEnabled',
        'Description',

        'RetryTime',
        'RetryCount',
        'UseAlternateAddress',
        'AlternateAddress',
        'AutoRecoveryEnabled',
      ],
      cmdbConf: {
        parentSubsystem: ["server"]
      },
    },
    freelinkaggregation: {
      excludedTools: {
        all: true
      },
      label: 'Free Link Aggregation',
      configuration: {
        DeviceName: {
          label: "Device name"
        },
        AdapterID: {
          label: "Adapter ID"
        },
        DeviceType: {
          label: "Device type"
        },
        DynamicReconfigurationConnectorName: {
          label: "Dynamic reconfiguration connector"
        },
        Description: {
          label: "Description"
        },
        UniqueDeviceID: {
          label: "Device ID"
        },
        PhysicalLocation: {
          label: "Physical location"
        },
      },
      autoConfiguration: [
        'DeviceName',
        'DeviceType',
        'PhysicalLocation',
        'UniqueDeviceID',
        'Description'
      ],
      cmdbConf: {
        parentSubsystem: ["server"]
      },
    },
    ioadapter: {
      excludedTools: {
        all: true
      },
      label: 'IO Adapter',
      configuration: {
        DeviceName: {
          label: "Device name"
        },
        AdapterID: {
          label: "Adapter ID"
        },
        DeviceType: {
          label: "Device type"
        },
        DynamicReconfigurationConnectorName: {
          label: "Dynamic reconfiguration connector"
        },
        Description: {
          label: "Description"
        },
        UniqueDeviceID: {
          label: "Device ID"
        },
        PhysicalLocation: {
          label: "Physical location"
        },
      }
    },
    //'Description', 'IOUnitPhysicalLocation', 'PCAdapterID', 'PCIDeviceID', 'PartitionName', 'PartitionType', 'SlotDynamicReconfigurationConnectorName', 'SlotPhysicalLocationCode'
    ioslot: {
      excludedTools: {
        all: true
      },
      label: 'IO slot',
      configuration: {
        Description: {
          label: "Description"
        },
        IOUnitPhysicalLocation: {
          label: "IO physical location"
        },
        SlotPhysicalLocationCode: {
          label: "Slot physical location",
          wrappedLabel: "Slot\nphysical\nlocation"
        },
        PCAdapterID: {
          label: "Adapter ID",
          wrappedLabel: "Adapter\nID"
        },
        PCIDeviceID: {
          label: "Device ID",
          wrappedLabel: "Device\nID"
        },
        PartitionName: {
          label: "Partition"
        },
        PartitionType: {
          label: "Partition Type"
        },
        SlotDynamicReconfigurationConnectorName: {
          label: "Connector name"
        },
      }
    },
    //['BackplanePhysicalLocation', 'BusDynamicReconfigurationConnectorIndex', 'BusDynamicReconfigurationConnectorName', 'IOBusID' ],
    iobus: {
      excludedTools: {
        all: true
      },
      label: 'IO Bus',
      configuration: {
        BackplanePhysicalLocation: {
          label: "Physical location"
        },
        BusDynamicReconfigurationConnectorIndex: {
          label: "Connector index"
        },
        BusDynamicReconfigurationConnectorName: {
          label: "Connector name"
        },
        IOBusID: {
          label: "Bus ID"
        },
      }
    },
    profileioslot: {
      excludedTools: {
        all: true
      },
      label: 'Profile IO slot',
      configuration: {
        //'IOUnitPhysicalLocation', 'SlotPhysicalLocationCode', 'PCAdapterID', 'PartitionName', 'PartitionType', 'SlotDynamicReconfigurationConnectorIndex', 'SlotDynamicReconfigurationConnectorName', 'Description'
        IOUnitPhysicalLocation: {
          label: "Physical location"
        },
        SlotPhysicalLocationCode: {
          label: "Location code"
        },
        PCAdapterID: {
          label: "Adapter ID"
        },
        PartitionName: {
          label: "LPAR"
        },
        SlotDynamicReconfigurationConnectorIndex: {
          label: "Connector index"
        },
        SlotDynamicReconfigurationConnectorName: {
          label: "Connector name"
        },
        Description: {
          label: "Description"
        }
      }
    },
  },
  topology: {
    isRootLevel: true,
    menuItem: new MenuLink('IBM Power Systems', 'power' + '/topology', 'topology')
  }
};
