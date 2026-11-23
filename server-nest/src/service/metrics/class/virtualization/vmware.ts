import { SHORTCUT, UNIT } from "@const/subsystemMetricsResponse.constants";
import { ITechnologyHwType } from '../../Classes';
import { metricTypes } from '../../Definitions';
import { UNIT_PREFIX } from "@const/pageResponse.constants";
import { Color } from "@const/color.constants";
import { MenuLink } from "@dto/menuResponse.dto";
import { IVirtualizationSubsystem } from './common/types';

export const vmware: ITechnologyHwType<IVirtualizationSubsystem> = {
  label: 'VMware',
  order: 21,
  cmdbConf: {
    excludedSubsystems: ["cluster"]
  },
  subsystems: {
    datacenter: {
      label: 'Datacenter',
      excludedTools: {
        all: true
      }
    },
    vm: {
      label: 'VM',
      customLinks: true,
      pingable: true,
      aliases: true,
      parent: 'vcenter',
      isMappable: true,
      prediction: {
        trendLevel: 'vm',
        cpu: {
          metric: 'cpu_utilization_cores',
          maxMetric: 'vcpu',
        },
        memory: {
          // OS agent metrics (same source as Advisor); VMs without a mapped agent have no data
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
            'System': { keys: ['OS', 'vCPU', 'Memory_size', 'Provisioned_Space_GB', 'powerState', 'esxi'] },
            'Network': { keys: ['ip_address', 'mac_address'] },
          },
          healthStatus: true
        }, graphs: [{
          label: 'CPU %',
          partialMetrics: [{
            metric: 'cpu_utilization_percent',
            type: 'line',
            stacked: false,
            color: Color.palette.redDark
          }, {
            metric: 'vm_cpu_ready',
            type: 'line',
            stacked: false,
            color: Color.palette.blueDark
          }],
        }, {
          label: 'CPU Hz',
          partialMetrics: [{
            metric: 'cpu_alloc',
            type: 'line',
            stacked: false,
            color: Color.palette.black,
            order: 0
          }, {
            metric: 'cpu_usage',
            type: 'line',
            stacked: false,
            color: Color.palette.redDark,
            order: 1
          }, {
            metric: 'cpu_usage_max',
            type: 'line',
            stacked: false,
            color: Color.palette.blueDark,
            order: 2
          }],
        }, {
          label: 'Memory',
          partialMetrics: [{
            metric: 'memory_total',
            type: 'line',
            stacked: false,
            color: Color.palette.black,
          }, {
            metric: 'memory_granted',
            type: 'line',
            stacked: false,
            color: Color.palette.greenDark,
          }, {
            metric: 'memory_baloon',
            type: 'line',
            stacked: false,
            color: Color.palette.blueDark,
          }, {
            metric: 'memory_active',
            type: 'line',
            stacked: false,
            color: Color.palette.redDark,
          }],
        }, {
          label: 'Disk',
          partialMetrics: [{
            metric: 'disk_read',
            type: 'line',
            stacked: false,
            color: Color.palette.redDark
          }, {
            metric: 'disk_write',
            type: 'line',
            stacked: false,
            color: Color.palette.blueDark
          }],
        }, {
          label: 'IO',
          partialMetrics: [{
            metric: 'iops_read',
            type: 'line',
            stacked: false,
          }, {
            metric: 'iops_write',
            type: 'line',
            stacked: false,
          }],
          childSubsystem: 'datastore_vm',
        }, {
          label: 'LAN',
          partialMetrics: [{
            metric: 'network_received',
            type: 'line',
            stacked: false,
            color: Color.palette.redDark,
            order: -1
          }, {
            metric: 'network_transmitted',
            type: 'line',
            stacked: false,
            color: Color.palette.blueDark,
            order: 1
          }],
        }]
      },
      top: {
        'CPU': ['cpu_usage', 'cpu_utilization_percent'],
        'Memory': ['memory_active', 'memory_granted', 'mem_util'],
        'Data': ['disk_usage'],
        'LAN': ['network_usage'],
      },
      advisor: {
        metrics: ['pgs1', 'pgs2', 'cpu_utilization_cores_max', 'cpu_utilization_cores', 'mem_util', 'cpu_wait', 'pgs4', 'cpu_ready', 'mem_used'],
        summedMetrics:
        {
          pagingRate: ['pgs1', 'pgs2'], // these metrics must also be in metrics otherwise the whole generation fails
        },
      },
      heatmap: [{
        label: 'CPU',
        key: 'cpu_utilization_percent',
        percent: 'cpu_utilization_percent'
      },
      {
        label: 'Memory',
        key: 'memory_proc',
        total: 'memory_granted',
        used: 'memory_active'
      }],
      configuration: {
        ip_address: {
          label: 'IP Address',
        },
        mac_address: {
          label: 'MAC Address',
        },
        vCPU: {
          label: 'vCPU',
          detection: true,
        },
        Reserved_MHz: {
          label: 'Reserved',
          wrappedLabel: 'Reserved\n',
          unit: UNIT.hertz,
          defaultPrefix: UNIT_PREFIX.mega,
          decimal: 0,
          detection: true
        },
        Limit_MHz: {
          label: 'Limit',
          wrappedLabel: 'Limit\n',
          unit: UNIT.hertz,
          defaultPrefix: UNIT_PREFIX.mega,
          decimal: 0,
          detection: true
        },
        Shares: {
          label: 'Shares',
          detection: true
        },
        Shares_value: {
          label: 'Shares value',
          detection: true
        },
        Memory_size: {
          ...metricTypes.memory,
          label: 'Memory',
          wrappedLabel: 'Memory\n',
          detection: true,
        },
        Provisioned_Space_GB: {
          label: 'Disk Provisioned',
          wrappedLabel: 'Disk\nProvisioned',
          unit: UNIT.bytes,
          defaultPrefix: UNIT_PREFIX.gibi,
          decimal: 1
        },
        Used_Space_GB: {
          label: 'Disk Used',
          wrappedLabel: 'Disk\nUsed',
          unit: UNIT.bytes,
          defaultPrefix: UNIT_PREFIX.gibi,
          decimal: 1
        },
        powerState: {
          label: 'Power State',
          detection: true,
        },
        toolsStatus: {
          label: 'Tools Status',
        },
        OS: {
          label: 'OS',
        },
        esxi: {
          label: 'ESXi',
          detection: true,
        }
      },
      excluded: {
        reporter: [
          'cpu_utilization_cores_max',
          'cpu_utilization_percent_max',
          'cpu_usage_max',
        ],
        all: [
          'cpu_alloc',
          'host_hz',
          'memory_compres',
          'memory_decompres',
          'vcpu'
        ],
        alerting: [
          'cpu_utilization_cores_max',
          'cpu_utilization_percent_max',
          'cpu_usage_max',
          'memory_granted'
        ],
        customGroup: [
          'cpu_utilization_cores_max',
          'cpu_utilization_percent_max',
          'cpu_usage_max',
          'memory_granted'
        ]
      },
      metrics: {
        cpu_utilization_cores: {
          ...metricTypes.cpu_core,
          metric: 'cpu_utilization_cores',
          longLabel: 'CPU',
          label: 'Usage',
        },
        cpu_utilization_cores_max: {
          ...metricTypes.cpu_core,
          metric: 'cpu_utilization_cores_max',
          longLabel: 'CPU (Peak)',
          label: 'Usage (Peak)',
        },
        cpu_utilization_percent: {
          ...metricTypes.cpu_percent,
          metric: 'cpu_utilization_percent',
          label: 'Usage',
          longLabel: 'CPU %',
        },
        cpu_utilization_percent_max: {
          ...metricTypes.cpu_percent,
          metric: 'cpu_utilization_percent_max',
          label: 'Usage (Peak)',
          longLabel: 'CPU % (Peak)',
        },
        cpu_usage: {
          ...metricTypes.cpu_ghz,
          metric: 'cpu_usage',
          label: 'Usage',
          longLabel: 'CPU Hz',
        },
        cpu_usage_max: {
          ...metricTypes.cpu_ghz,
          metric: 'cpu_usage_max',
          label: 'Usage (Peak)',
          longLabel: 'CPU Hz (Peak)',
        },
        vcpu: {
          ...metricTypes.cpu_core,
          metric: 'vcpu',
          label: 'vCPU',
        },
        vm_cpu_ready: {
          ...metricTypes.percent,
          metric: 'vm_cpu_ready',
          longLabel: 'CPU Ready/VM',
          label: 'Ready/VM',
          minY: [10, 100]
        },
        cpu_ready: {
          ...metricTypes.percent,
          metric: 'cpu_ready',
          longLabel: 'CPU Ready/vCPU',
          label: 'Ready/vCPU',
          minY: [10, 100]
        },
        cpu_costop_sec: {
          ...metricTypes.latency,
          metric: 'cpu_costop_sec',
          label: 'CPU Co-Stop',
        },
        cpu_costop_percent: {
          metric: 'cpu_costop_percent',
          longLabel: 'CPU Co-Stop%',
          label: 'CPU Co-Stop%',
          unit: UNIT.percent,
          shortcut: SHORTCUT.percent,
        },
        cpu_alloc: {
          ...metricTypes.cpu_ghz,
          metric: 'cpu_alloc',
          longLabel: 'CPU Reserved',
          label: 'Reserved',
        },
        host_hz: {
          ...metricTypes.cpu_ghz,
          metric: 'host_hz',
          label: 'Host',
        },
        memory_active: {
          ...metricTypes.memory,
          metric: 'memory_active',
          label: 'Active',
          longLabel: 'Memory Active'
        },
        memory_granted: {
          ...metricTypes.memory,
          metric: 'memory_granted',
          label: 'Granted',
          longLabel: 'Memory Granted'
        },
        memory_baloon: {
          ...metricTypes.memory,
          metric: 'memory_baloon',
          label: 'Baloon',
          longLabel: 'Memory Baloon'
        },
        memory_total: {
          ...metricTypes.memory,
          metric: 'memory_total',
          label: 'Total',
          longLabel: 'Memory Total'
        },
        disk_usage: {
          ...metricTypes.throughput,
          metric: 'disk_usage',
          longLabel: 'Data Rate', // DISK usage
          label: 'Data',
        },
        disk_read: {
          ...metricTypes.throughput,
          metric: 'disk_read',
          longLabel: 'Data Read', // Bytes read
          label: 'Read',
        },
        disk_write: {
          ...metricTypes.throughput,
          metric: 'disk_write',
          longLabel: 'Data Write', // Bytes write
          label: 'Write',
        },
        network_usage: {
          ...metricTypes.throughput,
          metric: 'network_usage',
          longLabel: 'LAN', //LAN usage
          label: 'Usage',
        },
        network_received: {
          ...metricTypes.throughput,
          metric: 'network_received',
          longLabel: 'LAN In', // Received
          label: 'In',
        },
        network_transmitted: {
          ...metricTypes.throughput,
          metric: 'network_transmitted',
          longLabel: 'LAN Out', // Transmitted
          label: 'Out',
        },
        memory_swapin: {
          metric: 'memory_swapin',
          longLabel: 'Swap In',
          label: 'In',
          unit: UNIT.bytes_per_second,
          shortcut: SHORTCUT.bytes_per_second,
        },
        memory_swapout: {
          metric: 'memory_swapout',
          longLabel: 'Swap Out',
          label: 'Out',
          unit: UNIT.bytes_per_second,
          shortcut: SHORTCUT.bytes_per_second,
        },
        memory_compres: {
          metric: 'memory_compres',
          longLabel: 'Memory Compress',
          label: 'Compress',
          unit: UNIT.bytes_per_second,
          shortcut: SHORTCUT.bytes_per_second,
        },
        memory_decompres: {
          metric: 'memory_decompres',
          longLabel: 'Memory Decompress',
          label: 'Decompress',
          unit: UNIT.bytes_per_second,
          shortcut: SHORTCUT.bytes_per_second,
        },
        total_snapshots_size: {
          ...metricTypes.memory,
          metric: 'total_snapshots_size',
          longLabel: 'Snapshots Size',
          label: 'Snapshots',
        },
      }
    },
    vm_folder: {
      label: "VM Folder",
      excludedTools: {
        all: true
      },
    },
    fibrechannel: {
      label: "FibreChannel",
      excludedTools: {
        all: true
      },
      cmdbConf: {
        parentSubsystem: ["vcenter", "cluster", "esxi"]
      },
      configuration: {
        bus: {
          label: 'Bus',
        },
        driver: {
          label: 'Driver',
        },
        pci: {
          label: 'PCI',
        },
        portType: {
          label: 'Port Type',
        },
			speed: {
          label: 'Speed',
          ...metricTypes.network_speed,
          decimal: 0,
        },
        status: {
          label: 'Status',
        },
        nodeWorldWideName: {
          label: 'Node WWN',
        },
        portWorldWideName: {
          label: 'Port WWN',
        },
        storageProtocol: {
          label: 'Storage Protocol',
        },
      },
    },
    datastore_vm: {
      label: 'Datastore VM',
      configuration: {
        provisioned: {
          label: 'Provisioned Space',
          unit: UNIT.bytes,
          defaultPrefix: UNIT_PREFIX.gibi,
          decimal: 0
        },
        used: {
          label: 'Used Space',
          unit: UNIT.bytes,
          defaultPrefix: UNIT_PREFIX.gibi,
          decimal: 0
        },
      },
      excludedTools: {
        all: true
      },
      metrics: {
        iops_read: {
          ...metricTypes.iops,
          metric: 'iops_read',
          longLabel: 'IO Read',
          label: 'Read',
        },
        iops_write: {
          ...metricTypes.iops,
          metric: 'iops_write',
          longLabel: 'IO Write',
          label: 'Write',
        },
        provisioned_space: {
          ...metricTypes.memory,
          metric: 'provisioned_space',
          label: 'Provisioned',
          longLabel: 'Provisioned Space'
        },
        used_space: {
          ...metricTypes.memory,
          metric: 'used_space',
          label: 'Used',
          longLabel: 'Used Space'
        }
      }
    },
    esxi_vm: {
      label: 'ESXI VM',
      excludedTools: {
        all: true
      },
      metrics: {
        cpu_usage_proc: {
          ...metricTypes.cpu_percent,
          metric: 'cpu_usage_proc',
          longLabel: 'CPU %',
          label: 'Usage',
        },
        start_or_vmotion: {
          ...metricTypes.iops,
          metric: 'start_or_vmotion',
          label: 'start_or_vmotion',
        }
      },
      excluded: {
        reporter: [
          'cpu_utilization_percent_max',
          'cpu_usage_max',
        ],
        alerting: [
          'cpu_utilization_percent_max',
          'cpu_usage_max',
        ],
        customGroup: [
          'cpu_utilization_percent_max',
          'cpu_usage_max',
        ]
      }
    },
    vcenter: {
      label: 'vCenter',
      customLinks: true,
      excludedTools: {
        customGroup: true,
        alerting: true
      },
      configuration: {
        alias: {
          label: 'Alias'
        },
        clusters: {
          label: 'Clusters'
        },
        esxis: {
          label: 'ESXi'
        },
        fullName_top: {
          label: 'Version',
          detection: true
        },
        host: {
          label: 'Host'
        },
        vcenter_ghz: {
          label: 'CPU total',
          wrappedLabel: 'CPU total\n',
          unit: UNIT.hertz,
          defaultPrefix: UNIT_PREFIX.giga,
          decimal: 0
        },
        vcenter_last_update: {
          label: 'Last updated'
        },
        vcenter_memorySize_gb: {
          label: 'Memory\ntotal',
          unit: UNIT.bytes,
          defaultPrefix: UNIT_PREFIX.gibi,
          decimal: 0,
          detection: true
        },
        vcenter_overallCpuUsage_ghz: {
          label: 'CPU used\n',
          unit: UNIT.hertz,
          defaultPrefix: UNIT_PREFIX.giga,
          decimal: 0
        },
        vcenter_vms_count: {
          label: 'VM'
        },
        vcenter_overallMemoryUsage_gb: {
          label: 'Memory\nused',
          unit: UNIT.bytes,
          defaultPrefix: UNIT_PREFIX.gibi,
          decimal: 0
        }
      },
    },
    datastore: {
      label: 'Datastore',
      aliases: true,
      top: {
        'IO': ['read', 'write'],
        'Data': ['read_avg', 'write_avg']
      },
      configuration: {
        ds_used: {
          label: 'DS Used',
          wrappedLabel: 'DS Used\n',
          unit: UNIT.bytes,
          defaultPrefix: UNIT_PREFIX.gibi,
          decimal: 0
        },
        ds_freeSpace: {
          label: 'Free',
          wrappedLabel: 'Free\n',
          unit: UNIT.bytes,
          defaultPrefix: UNIT_PREFIX.gibi,
          decimal: 0
        },
        ds_capacity: {
          label: 'Total',
          wrappedLabel: 'Total\n',
          unit: UNIT.bytes,
          defaultPrefix: UNIT_PREFIX.gibi,
          decimal: 0
        },
        ds_provisioned: {
          label: 'Provisioned',
          wrappedLabel: 'Provisioned\n',
          unit: UNIT.bytes,
          defaultPrefix: UNIT_PREFIX.gibi,
          decimal: 0
        },
        disk_uids: {
          label: 'Volume ID'
        }
      },
      prediction: {
        capacity: {
          free: 'free_space',
          used: 'disk_used',
          total: 'disk_capacity',
          tabName: 'Capacity Used %'
        },
      },
      metrics: {
        read: {
          ...metricTypes.throughput,
          metric: 'read',
          longLabel: 'Data Read',
          label: 'Read',
        },
        write: {
          ...metricTypes.throughput,
          metric: 'write',
          longLabel: 'Data Write',
          label: 'Write',
        },
        read_avg: {
          ...metricTypes.iops,
          metric: 'read_avg',
          longLabel: 'IO Read',
          label: 'Read',
        },
        write_avg: {
          ...metricTypes.iops,
          metric: 'write_avg',
          longLabel: 'IO Write',
          label: 'Write',
        },
        read_latency: {
          ...metricTypes.latency,
          metric: 'read_latency',
          longLabel: 'Latency Read',
          label: 'Read',
        },
        write_latency: {
          ...metricTypes.latency,
          metric: 'write_latency',
          longLabel: 'Latency Write',
          label: 'Write',
        },
        disk_capacity: {
          ...metricTypes.capacity,
          metric: 'disk_capacity',
          longLabel: 'Disk Total',
          label: 'Total',
        },
        disk_used: {
          ...metricTypes.capacity,
          metric: 'disk_used',
          longLabel: 'Disk Used',
          label: 'Used',
        },
        free_space: {
          ...metricTypes.capacity,
          metric: 'free_space',
          longLabel: 'Disk Free',
          label: 'Free',
        },
        disk_provisioned: {
          ...metricTypes.capacity,
          metric: 'disk_provisioned',
          longLabel: 'Disk Provisioned',
          label: 'Provisioned',
        },
        disk_percent_used: {
          ...metricTypes.percent,
          metric: 'disk_percent_used',
          longLabel: 'Disk Used Percent',
          label: 'Used Percent',
        },
        disk_percent_provisioned: {
          ...metricTypes.percent,
          metric: 'disk_percent_provisioned',
          longLabel: 'Disk Provisioned Percent',
          label: 'Provisioned Percent',
          minY: [100],
          maxY: true
        },
      }
    },
    esxi: {
      label: 'ESXi',
      customLinks: true,
      prediction: {
        trendLevel: 'node',
        cpu: {
          metric: 'cpu_utilization_cores',
          maxMetric: 'cpu_total_cores',
        },
        memory: {
          metric: 'memory_active',
          maxMetric: 'memory_host_size',
        },
      },
      heatmap: [{
        label: 'CPU',
        key: 'cpu_utilization_percent',
        percent: 'cpu_utilization_percent'
      }],
      template: {
        inheritFromSummary: true
      },
      overview: {
        sections: {
          configuration: {
            'System': { keys: ['sw_fullName', 'hw_vendor', 'hw_model', 'hw_cpuModel', 'esxi_uptime_days', 'hw_numCpuCores', 'hw_numCpuThreads', 'host_ghz', 'host_memorySize_gb'] }
          },
          environment: ['vm']
        },
        graphs: [{
          label: "CPU",
          partialMetrics: [{
            metric: 'cpu_alloc',
            type: 'line',
            stacked: false,
            color: Color.palette.black
          }, {
            metric: 'cpu_usage',
            type: 'line',
            stacked: false,
            color: Color.palette.redDark
          }, {
            metric: 'cpu_usage_max',
            type: 'line',
            stacked: false,
            color: Color.palette.blueDark
          }]
        }, {
          label: "Memory",
          partialMetrics: [{
            metric: 'memory_host_size',
            type: 'line',
            stacked: false,
            color: Color.palette.black
          }, {
            metric: 'memory_granted',
            type: 'line',
            stacked: false,
            color: Color.palette.greenDark
          }, {
            metric: 'memory_active',
            type: 'line',
            stacked: false,
            color: Color.palette.redDark
          }, {
            metric: 'memory_baloon',
            type: 'line',
            stacked: false,
            color: Color.palette.blueDark
          }]
        }, {
          label: "LAN",
          partialMetrics: [{
            metric: 'network_received',
            type: 'line',
            stacked: false,
            order: -1,
            color: Color.palette.redDark
          }, {
            metric: 'network_transmitted',
            type: 'line',
            stacked: false,
            order: 1,
            color: Color.palette.blueDark
          }]
        }, {
          label: "VMs CPU",
          partialMetrics: [{
            metric: 'cpu_usage',
            type: 'area',
            stacked: true
          }],
          childSubsystem: 'vm'
        }, {
          label: "VMs Memory",
          partialMetrics: [{
            metric: 'memory_granted',
            type: 'area',
            stacked: true
          }],
          childSubsystem: 'vm'
        }, {
          label: "VMs LAN",
          partialMetrics: [{
            metric: 'network_received',
            type: 'line',
            stacked: false,
            order: -1
          }, {
            metric: 'network_transmitted',
            type: 'line',
            stacked: false,
            order: 1
          }],
          childSubsystem: 'vm'
        }],
        configurationTable: {
          subsystem: 'vm',
          properties: ['ip_address', 'vCPU', 'Limit_MHz', 'Memory_size', 'Provisioned_Space_GB', 'Used_Space_GB', 'powerState', 'OS']
        },
        performanceTable: {
          subsystem: 'vm',
          metrics: ['cpu_utilization_percent', 'cpu_utilization_cores', 'cpu_usage', 'vm_cpu_ready', 'cpu_ready', 'disk_usage', 'network_usage']
        }
      },
      configuration: {
        vcente_name: {
          label: 'vCenter'
        },
        cluste_name: {
          label: 'Cluster'
        },
        host_ghz: {
          label: 'CPU total',
          wrappedLabel: 'CPU total\n',
          unit: UNIT.hertz,
          defaultPrefix: UNIT_PREFIX.giga,
          decimal: 0
        },
        overallCpuUsage_ghz: {
          label: 'CPU used',
          wrappedLabel: 'CPU used\n',
          unit: UNIT.hertz,
          defaultPrefix: UNIT_PREFIX.giga,
          decimal: 0
        },
        host_memorySize_gb: {
          label: 'Memory total',
          wrappedLabel: 'Memory\ntotal',
          unit: UNIT.bytes,
          defaultPrefix: UNIT_PREFIX.gibi,
          decimal: 0,
          detection: true
        },
        overallMemoryUsage_gb: {
          label: 'Memory used',
          wrappedLabel: 'Memory\nused',
          unit: UNIT.bytes,
          defaultPrefix: UNIT_PREFIX.gibi,
          decimal: 0
        },
        hw_numCpuCores: {
          label: 'Cores'
        },
        hw_numCpuThreads: {
          label: 'Threads'
        },
        sw_fullName: {
          label: 'Version',
          detection: true
        },
        esxi_uptime_days: {
          label: 'Uptime',
          wrappedLabel: 'Uptime\n',
          decimal: 0,
          unit: UNIT.days
        },
        hw_vendor: {
          label: 'Vendor'
        },
        hw_model: {
          label: 'Model'
        },
        hw_cpuModel: {
          label: 'Processor'
        },
        config_status: {
          label: 'Config Status'
        },
        overall_status: {
          label: 'Overall Status'
        },
        serial: {
          label: 'Serial'
        }
      },
      excluded: {
        all: [
          'cpu_alloc',
          'host_hz',
          'memory_host_size',
          'memory_granted'
        ]
      },
      metrics: {
        cpu_alloc: {
          ...metricTypes.cpu_ghz,
          defaultPrecision: 0,
          metric: 'cpu_alloc',
          longLabel: 'CPU Total',
          label: 'Total',
        },
        cpu_utilization_percent: {
          ...metricTypes.cpu_percent,
          metric: 'cpu_utilization_percent',
          longLabel: 'CPU %',
          label: 'Usage',
        },
        cpu_utilization_percent_max: {
          ...metricTypes.cpu_percent,
          metric: 'cpu_utilization_percent_max',
          longLabel: 'CPU % (Peak)',
          label: 'Usage (Peak)',
        },
        cpu_usage: {
          ...metricTypes.cpu_ghz,
          defaultPrecision: 0,
          metric: 'cpu_usage',
          longLabel: 'CPU Hz',
          label: 'Usage',
        },
        cpu_usage_max: {
          ...metricTypes.cpu_ghz,
          defaultPrecision: 0,
          metric: 'cpu_usage_max',
          longLabel: 'CPU (Peak)',
          label: 'Usage (Peak)',
        },
        host_hz: {
          ...metricTypes.cpu_ghz,
          defaultPrecision: 0,
          metric: 'host_hz',
          longLabel: 'CPU Host',
          label: 'Host',
        },
        memory_active: {
          ...metricTypes.memory,
          metric: 'memory_active',
          longLabel: 'Memory Active',
          label: 'Active',
        },
        memory_host_size: {
          ...metricTypes.memory,
          metric: 'memory_host_size',
          longLabel: 'Memory Host Size',
          label: 'Host Size',
        },
        memory_granted: {
          ...metricTypes.memory,
          metric: 'memory_granted',
          label: 'Granted',
          longLabel: 'Memory Granted',
        },
        memory_baloon: {
          ...metricTypes.memory,
          metric: 'memory_baloon',
          label: 'Baloon',
          longLabel: 'Memory Baloon',
        },
        disk_read: {
          ...metricTypes.throughput,
          metric: 'disk_read',
          longLabel: 'Data Read',
          label: 'Read',
        },
        disk_write: {
          ...metricTypes.throughput,
          metric: 'disk_write',
          longLabel: 'Data Write',
          label: 'Write',
        },
        network_received: {
          ...metricTypes.throughput,
          metric: 'network_received',
          longLabel: 'LAN In',
          label: 'In',
        },
        network_transmitted: {
          ...metricTypes.throughput,
          metric: 'network_transmitted',
          longLabel: 'LAN Out',
          label: 'Out',
        },
        power_usage: {
          ...metricTypes.power,
          metric: 'power_usage',
          longLabel: 'Power Usage',
          label: 'Usage',
        },
        cpu_utilization_cores: {
          ...metricTypes.cpu_core,
          metric: 'cpu_utilization_cores',
          longLabel: 'Usage',
          label: 'Usage',
        },
        cpu_total_cores: {
          ...metricTypes.cpu_core,
          metric: 'cpu_total_cores',
          longLabel: 'Total',
          label: 'Total',
        },
      }
    },
    cluster: {
      label: 'Cluster',
      customLinks: true,
      prediction: {
        trendLevel: 'cluster',
        cpu: {
          metric: 'cpu_utilization_cores',
          maxMetric: 'total_cluster_cores',
        },
        memory: {
          metric: 'memory_active',
          maxMetric: 'memory_total',
        },
      },
      configuration: {
        vcente_name: {
          label: 'vCenter'
        },
        Total_MD_Capacity: {
          label: 'MD Capacity',
          unit: UNIT.bytes,
          defaultPrefix: UNIT_PREFIX.tebi,
          decimal: 1,
          detection: true
        },
        Total_MD_Capacity_Reserved: {
          label: 'MD Capacity Reserved',
          unit: UNIT.bytes,
          defaultPrefix: UNIT_PREFIX.tebi,
          decimal: 1,
          detection: true
        },
        Total_MD_Capacity_Reserved_Proc: {
          label: 'MD Capacity Reserved',
          unit: UNIT.percent,
          decimal: 1,
          detection: true
        },
        Total_MD_Capacity_Used: {
          label: 'MD Capacity Used',
          unit: UNIT.bytes,
          defaultPrefix: UNIT_PREFIX.tebi,
          decimal: 1,
          detection: true
        },
        Total_MD_Capacity_Used_Proc: {
          label: 'MD Capacity Used',
          unit: UNIT.percent,
          decimal: 1,
          detection: true
        },
        Total_SSD_Capacity: {
          label: 'SSD Capacity',
          unit: UNIT.bytes,
          defaultPrefix: UNIT_PREFIX.tebi,
          decimal: 1,
          detection: true
        },
        Total_SSD_Capacity_Reserved: {
          label: 'SSD Capacity Reserved',
          unit: UNIT.bytes,
          defaultPrefix: UNIT_PREFIX.tebi,
          decimal: 1,
          detection: true
        },
        Total_SSD_Capacity_Reserved_Proc: {
          label: 'SSD Capacity Reserved',
          unit: UNIT.percent,
          decimal: 1,
          detection: true
        },
        Total_SSD_Capacity_Used: {
          label: 'SSD Capacity Used',
          unit: UNIT.bytes,
          defaultPrefix: UNIT_PREFIX.tebi,
          decimal: 1,
          detection: true
        },
        Total_SSD_Capacity_Used_Proc: {
          label: 'SSD Capacity Used',
          unit: UNIT.percent,
          decimal: 1,
          detection: true
        }
      },
		  // 'memory_total',
      excluded: {
        all: [
          'cpu_total',
          'total_cluster_cores'
        ],
      },
      metrics: {
        cpu_utilization_cores: {
          ...metricTypes.cpu_core,
          metric: 'cpu_utilization_cores',
          longLabel: 'CPU',
          label: 'Usage',
        },
        total_cluster_cores: {
          ...metricTypes.cpu_core,
          metric: 'total_cluster_cores',
          longLabel: 'Total',
          label: 'Total',
        },
        cpu_usage_proc: {
          ...metricTypes.cpu_percent,
          metric: 'cpu_usage_proc',
          longLabel: 'CPU %',
          label: 'Usage',
        },
        cpu_usage: {
          ...metricTypes.cpu_ghz,
          metric: 'cpu_usage',
          longLabel: 'CPU Hz',
          label: 'Usage',
        },
        cpu_total_eff: {
          ...metricTypes.cpu_ghz,
          metric: 'cluster_eff_cpu',
          longLabel: 'CPU Total Effective',
          label: 'Total Effective',
        },
        cpu_total: {
          ...metricTypes.cpu_ghz,
          metric: 'cpu_total',
          longLabel: 'CPU Total',
          label: 'Total',
        },
        memory_consumed: {
          ...metricTypes.memory,
          metric: 'memory_consumed',
          longLabel: 'Memory Consumed',
          label: 'Consumed',
        },
        memory_total: {
          ...metricTypes.memory,
          metric: 'memory_total',
          label: 'Total',
          longLabel: 'Memory Total'
        },
        memory_active: {
          ...metricTypes.memory,
          metric: 'memory_active',
          label: 'Active',
          longLabel: 'Memory Active'
        },
        memory_granted: {
          ...metricTypes.memory,
          metric: 'memory_granted',
          label: 'Granted',
          longLabel: 'Memory Granted'
        },
        memory_baloon: {
          ...metricTypes.memory,
          metric: 'memory_baloon',
          label: 'Baloon',
          longLabel: 'Memory Baloon'
        },
        memory_swap: {
          ...metricTypes.memory,
          metric: 'memory_swap',
          label: 'Swap Out',
          longLabel: 'Memory Swap Out'
        },
        md_capacity: {
          ...metricTypes.memory,
          metric: 'md_capacity',
          longLabel: 'MD Total',
          label: 'MD Total',
          defaultPrefix: UNIT_PREFIX.tebi,
        },
        md_capacity_reserved: {
          ...metricTypes.memory,
          metric: 'md_capacity_reserved',
          longLabel: 'MD Reserved',
          label: 'MD Reserved',
          defaultPrefix: UNIT_PREFIX.tebi,
        },
        md_capacity_reserved_proc: {
          ...metricTypes.percent,
          metric: 'md_capacity_reserved_proc',
          longLabel: 'MD Reserved Perc',
          label: 'MD Reserved',
        },
        md_capacity_used: {
          ...metricTypes.memory,
          metric: 'md_capacity_used',
          longLabel: 'MD Used',
          label: 'MD Used',
          defaultPrefix: UNIT_PREFIX.tebi,
        },
        md_capacity_used_proc: {
          ...metricTypes.percent,
          metric: 'md_capacity_used_proc',
          longLabel: 'MD Used Perc',
          label: 'MD Used',
        },
        ssd_capacity: {
          ...metricTypes.memory,
          metric: 'ssd_capacity',
          longLabel: 'SSD Total',
          label: 'SSD Total',
          defaultPrefix: UNIT_PREFIX.tebi,
        },
        ssd_capacity_reserved: {
          ...metricTypes.memory,
          metric: 'ssd_capacity_reserved',
          longLabel: 'SSD Reserved',
          label: 'SSD Reserved',
          defaultPrefix: UNIT_PREFIX.tebi,
        },
        ssd_capacity_reserved_proc: {
          ...metricTypes.percent,
          metric: 'ssd_capacity_reserved_proc',
          longLabel: 'SSD Reserved Perc',
          label: 'SSD Reserved',
        },
        ssd_capacity_used: {
          ...metricTypes.memory,
          metric: 'ssd_capacity_used',
          longLabel: 'SSD Used',
          label: 'SSD Used',
          defaultPrefix: UNIT_PREFIX.tebi,
        },
        ssd_capacity_used_proc: {
          ...metricTypes.percent,
          metric: 'ssd_capacity_used_proc',
          longLabel: 'SSD Used Perc',
          label: 'SSD Used',
        },
        vsan_iops_read: {
          ...metricTypes.iops,
          metric: 'vsan_iops_read',
          longLabel: 'IO Read',
          label: 'IO Read',
        },
        vsan_iops_write: {
          ...metricTypes.iops,
          metric: 'vsan_iops_write',
          longLabel: 'IO Write',
          label: 'IO Write',
        },
        vsan_congestion: {
          metric: 'vsan_congestion',
          longLabel: 'Congestion',
          label: 'Congestion',
          unit: UNIT.count,
          shortcut: SHORTCUT.count,
        },
        vsan_latency_avg_read: {
          ...metricTypes.latency,
          metric: 'vsan_latency_avg_read',
          longLabel: 'Latency Read',
          label: 'Latency Read',
        },
        vsan_latency_avg_write: {
          ...metricTypes.latency,
          metric: 'vsan_latency_avg_write',
          longLabel: 'Latency Write',
          label: 'Latency Write',
        },
        vsan_oio: {
          metric: 'vsan_oio',
          longLabel: 'Outstanding IO',
          label: 'Outstanding IO',
          unit: UNIT.count,
          shortcut: SHORTCUT.count,
        },
        vsan_throughput_read: {
          ...metricTypes.throughput,
          metric: 'vsan_throughput_read',
          longLabel: 'Data Read',
          label: 'Data Read',
        },
        vsan_throughput_write: {
          ...metricTypes.throughput,
          metric: 'vsan_throughput_write',
          longLabel: 'Data Write',
          label: 'Data Write',
        },
      }
    },
    respool: {
      label: 'Resource pool',
      parent: 'cluster',
      configuration: {
        cpu_reservation: {
          label: 'CPU Reservation',
          unit: UNIT.hertz,
          defaultPrefix: UNIT_PREFIX.mega,
          decimal: 0,
          detection: true
        },
        cpu_limit: {
          label: 'CPU Limit',
          unit: UNIT.hertz,
          defaultPrefix: UNIT_PREFIX.mega,
          decimal: 0,
          detection: true
        },
        cpu_alloc_type: {
          label: 'CPU Allocation Type'
        },
        cpu_shares: {
          label: 'CPU Shares',
          detection: true
        },
        cpu_value: {
          label: 'CPU Shares Value',
          detection: true
        },
        mem_reservation: {
          label: 'Memory Reservation',
          unit: UNIT.bytes,
          defaultPrefix: UNIT_PREFIX.mega,
          decimal: 0,
          detection: true
        },
        mem_limit: {
          label: 'Memory Limit',
          unit: UNIT.bytes,
          defaultPrefix: UNIT_PREFIX.mega,
          decimal: 0,
          detection: true
        },
        mem_alloc_type: {
          label: 'Memory Allocation Type',
          detection: true
        },
        mem_shares: {
          label: 'Memory Shares',
          detection: true
        },
        mem_value: {
          label: 'Memory Shares Value',
          detection: true
        }
      },
      excluded: {
        all: [
          'cpu_reservation',
          'cpu_limit',
          'memory_reservation',
          'memory_limit',
          'memory_granted'
        ]
      },
      metrics: {
        cpu_usage: {
          ...metricTypes.cpu_ghz,
          metric: 'cpu_usage',
          longLabel: 'CPU usage',
          label: 'Usage',
        },
        cpu_reservation: {
          ...metricTypes.cpu_ghz,
          metric: 'cpu_reservation',
          longLabel: 'CPU reservation',
          label: 'Reservation',
        },
        cpu_limit: {
          ...metricTypes.cpu_ghz,
          metric: 'cpu_limit',
          longLabel: 'CPU limit',
          label: 'Limit',
        },
        memory_reservation: {
          ...metricTypes.memory,
          metric: 'memory_reservation',
          label: 'Reservation',
          longLabel: 'Memory Reservation',
        },
        memory_limit: {
          ...metricTypes.memory,
          metric: 'memory_limit',
          label: 'Limit',
          longLabel: 'Memory Limit',
        },
        memory_consumed: {
          ...metricTypes.memory,
          metric: 'memory_consumed',
          label: 'Consumed',
          longLabel: 'Memory Consumed',
        },
        memory_active: {
          ...metricTypes.memory,
          metric: 'memory_active',
          label: 'Active',
          longLabel: 'Memory Active'
        },
        memory_granted: {
          ...metricTypes.memory,
          metric: 'memory_granted',
          label: 'Granted',
          longLabel: 'Memory Granted',
        },
        memory_baloon: {
          ...metricTypes.memory,
          metric: 'memory_baloon',
          label: 'Baloon',
          longLabel: 'Memory Baloon',
        },
        memory_swap: {
          ...metricTypes.memory,
          metric: 'memory_swap',
          label: 'Swap Out',
          longLabel: 'Memory Swap out',
        }
      }
    }
  },
  topology: {
    isRootLevel: true,
    menuItem: new MenuLink('VMware', 'vmware' + '/topology', 'topology'),
    topologies: {
      'vmware-esxi-topology': {
        label: 'ESXi - SAN Switch',
        subsystems: ['esxi', 'vcenter', 'cluster']
      },
      'vmware-vm-topology': {
        label: 'VM - Storage',
        subsystems: ['vcenter', 'cluster', 'vm', 'datastore']
      },
      'vmware-datastore-topology': {
        label: 'Datastore - Storage',
        subsystems: ['datastore']
      },
      'vmware-rdm-topology': {
        label: 'RDM - Storage',
        subsystems: ['vm', 'vcenter', 'cluster']
      }
    },
  }
};
