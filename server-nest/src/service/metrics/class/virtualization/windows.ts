import { SHORTCUT, UNIT } from "@const/subsystemMetricsResponse.constants";
import { ITechnologyHwType } from '../../Classes';
import { MetricGranularity } from '@const/metricGranularity.constants';
import { metricTypes } from '../../Definitions';
import { UNIT_PREFIX } from "@const/pageResponse.constants";
import { Color } from "@const/color.constants";
import { MenuLink } from "@dto/menuResponse.dto";
import { IVirtualizationSubsystem } from './common/types';

export const windows: ITechnologyHwType<IVirtualizationSubsystem> = {
  label: 'Windows / Hyper-V',
  order: 23,
  granularity: MetricGranularity.FIVE_MINUTES,
  cmdbConf: {
    excludedSubsystems: ["job"]
  },
  subsystems: {
    server: {
      pingable: true,
      customLinks: true,
      label: 'Server',
      aliases: true,
      prediction: {
        trendLevel: 'node',
        cpu: {
          metric: 'cpu_usage',
          maxMetric: 'vCPU',
        },
        memory: {
          metric: 'used_bytes',
          maxMetric: 'memory_total',
        },
      },
      heatmap: [{
        label: 'CPU',
        key: 'cpu_usage_perc',
        total: 'vCPU',
        used: 'cpu_usage'
      },
      {
        label: 'Memory',
        key: 'memory_percent',
        percent: 'memory_percent'
      }],
      configuration: {
        version: {
          label: "Version",
          detection: true
        },
        ip_address: {
          label: "IP Address"
        },
        Cores: {
          label: "Cores"
        },
        OS: {
          label: "OS"
        },
        OS_version: {
          label: "OS version"
        },
        Licence: {
          label: "Licence"
        },
        Last_Boot: {
          label: "Last Boot"
        },
        Log_processors: {
          label: "Log processors"
        },
        Processor_status: {
          label: "Processor status",
			  detection: true
        },
        IdentifyingNumber: {
          label: "Identifying Number"
        },
        TotalVisibleMemory: {
          label: "Total Visible Memory",
          ...metricTypes.memory,
          decimal: 1
        },
      },
      template: {
        inheritFromSummary: true
      },
      overview: {
        sections: {
          configuration: {
            'System': { keys: ['Cores', 'OS', 'OS_version', 'TotalVisibleMemory'] },
            'Network': { keys: ['ip_address'] },
            'Agent': { keys: ['version'] }
          },
        },
        graphs: [
          {
            label: "CPU",
            partialMetrics: [
              {
                metric: 'cpu_usage',
                type: 'line',
                color: Color.palette.redDark,
                stacked: false
              },
              {
                metric: 'vCPU',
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
                metric: 'cpu_usage_perc',
                type: 'line',
                color: Color.palette.red,
                stacked: false
              }
            ]
          },
          {
            label: "CPU queue",
            partialMetrics: [
              {
                metric: 'ProcessorQueueLength',
                type: 'line',
                color: Color.palette.redDark,
                stacked: false
              }
            ]
          },
          {
            label: "Process",
            partialMetrics: [
              {
                metric: 'processes',
                type: 'line',
                color: Color.palette.redDark,
                stacked: false
              },
              {
                metric: 'threads',
                type: 'line',
                color: Color.palette.blueDark,
                stacked: false
              }
            ]
          },
          {
            label: "Memory",
            partialMetrics: [
              {
                metric: 'cache_bytes',
                type: 'area',
                color: Color.palette.blue,
                stacked: true,
                order: 1,
              },
              {
                metric: 'avail_m_bytes',
                type: 'area',
                color: Color.palette.green,
                stacked: true,
                order: 2
              },
              {
                metric: 'used_bytes',
                type: 'area',
                color: Color.palette.red,
                stacked: true,
                order: 0,
              },
            ]
          },
          {
            label: "Paging",
            partialMetrics: [
              {
                metric: 'pages_output_persec',
                type: 'line',
                color: Color.palette.blueDark,
                stacked: false
              },
              {
                metric: 'pages_input_persec',
                type: 'line',
                order: -1,
                color: Color.palette.redDark,
                stacked: false
              }
            ]
          },
          {
            label: "IO",
            partialMetrics: [
              {
                metric: 'disk_reads_persec',
                type: 'line',
                order: -1,
                color: Color.palette.redDark,
                stacked: false
              },
              {
                metric: 'disk_writes_persec',
                type: 'line',
                color: Color.palette.blueDark,
                stacked: false
              }
            ]
          },
          {
            label: "Data",
            partialMetrics: [
              {
                metric: 'disk_read_bytes_persec',
                type: 'line',
                order: -1,
                color: Color.palette.redDark,
                stacked: false
              },
              {
                metric: 'disk_write_bytes_persec',
                type: 'line',
                color: Color.palette.blueDark,
                stacked: false
              }
            ]
          },
          {
            label: "LAN",
            partialMetrics: [
              {
                metric: 'bytes_received_persec',
                type: 'line',
                order: -1,
                color: Color.palette.redDark,
                stacked: false
              },
              {
                metric: 'bytes_sent_persec',
                type: 'line',
                color: Color.palette.blueDark,
                stacked: false
              }
            ]
          },
        ],
      },
      metrics: {
        cpu_usage: {
          ...metricTypes.cpu_core,
          metric: 'cpu_usage',
          longLabel: 'CPU',
          label: 'Usage',
        },
        cpu_usage_perc: {
          ...metricTypes.cpu_percent,
          metric: 'cpu_usage_perc',
          longLabel: 'CPU %',
          label: 'Usage',
          minY: [100],
        },
        host_hz: {
          ...metricTypes.cpu_ghz,
          metric: 'host_hz',
          longLabel: 'CPU Host Usage Hz',
          label: 'Host Usage',
        },
        memory_total: {
          ...metricTypes.memory,
          metric: 'memory_total',
          longLabel: 'Memory Host Size',
          label: 'Host Size',
        },
        avail_m_bytes: {
          ...metricTypes.memory,
          metric: 'avail_m_bytes',
          longLabel: 'Memory Free',
          label: 'Free',
          defaultPrecision: 1,
        },
        memory_available: {
          ...metricTypes.memory,
          metric: 'memory_available',
          longLabel: 'Memory Available',
          label: 'Available',
        },
        memory_percent: {
          ...metricTypes.percent,
          metric: 'memory_percent',
          longLabel: 'Memory %',
          label: 'Usage',
        },
        cache_bytes: {
          ...metricTypes.memory,
          metric: 'cache_bytes',
          longLabel: 'Memory Cache',
          label: 'Cache',
          defaultPrecision: 1,
        },
        used_bytes: {
          ...metricTypes.memory,
          metric: 'used_bytes',
          longLabel: 'Memory Used',
          label: 'Used',
          defaultPrecision: 1,
        },
        disk_bytes_persec: {
          ...metricTypes.throughput,
          metric: 'disk_bytes_persec',
          longLabel: 'Data Rate',
          label: 'Data Rate',
        },
        disk_read_bytes_persec: {
          ...metricTypes.throughput,
          metric: 'disk_read_bytes_persec',
          defaultPrecision: 2,
          longLabel: 'Data Read',
          label: 'Read',
        },
        disk_write_bytes_persec: {
          ...metricTypes.throughput,
          metric: 'disk_write_bytes_persec',
          defaultPrecision: 2,
          longLabel: 'Data Write',
          label: 'Write',
        },
        disk_reads_persec: {
          ...metricTypes.iops,
          metric: 'disk_reads_persec',
          longLabel: 'IO Read',
          label: 'Read',
        },
        disk_writes_persec: {
          ...metricTypes.iops,
          metric: 'disk_writes_persec',
          longLabel: 'IO Write',
          label: 'Write',
        },
        bytes_total_persec: {
          ...metricTypes.throughput,
          metric: 'bytes_total_persec',
          longLabel: 'LAN',
          label: 'Usage',
        },
        bytes_received_persec: {
          ...metricTypes.throughput,
          metric: 'bytes_received_persec',
          longLabel: 'LAN In',
          label: 'In',
        },
        bytes_sent_persec: {
          ...metricTypes.throughput,
          metric: 'bytes_sent_persec',
          longLabel: 'LAN Out',
          label: 'Out',
        },
        disk_tranfers_persec: {
          ...metricTypes.percent,
          metric: 'disk_tranfers_persec',
          longLabel: 'Paging 2',
          label: 'Paging 2',
        },
        pages_input_persec: {
          ...metricTypes.throughput,
          metric: 'pages_input_persec',
          longLabel: 'Page in',
          label: 'In',
        },
        pages_output_persec: {
          ...metricTypes.throughput,
          metric: 'pages_output_persec',
          longLabel: 'Page out',
          label: 'Out',
        },
        vCPU: {
          unit: UNIT.count,
          shortcut: SHORTCUT.count,
          defaultPrecision: 1,
          metric: 'vCPU',
          label: 'Logical Processors',
        },
        ProcessorQueueLength: {
          unit: UNIT.count,
          shortcut: SHORTCUT.count,
          defaultPrecision: 0,
          metric: 'ProcessorQueueLength',
          label: 'Processor Queue Length',
        },
        processes: {
          unit: UNIT.count,
          shortcut: SHORTCUT.count,
          defaultPrecision: 0,
          metric: 'processes',
          label: 'Processes',
        },
        threads: {
          unit: UNIT.count,
          shortcut: SHORTCUT.count,
          defaultPrecision: 0,
          metric: 'threads',
          label: 'Threads',
        },
        SystemCallsPersec: {
          unit: UNIT.count,
          shortcut: SHORTCUT.count,
          defaultPrecision: 1,
          metric: 'SystemCallsPersec',
          label: 'SystemCallsPersec',
        },
      },
      excluded: {
        reporter: [
          'cpu_usage_max',
          'cpu_usage_perc_max'
        ],
        alerting: [
          'cpu_usage_max',
          'cpu_usage_perc_max'
        ],
        customGroup: [
          'cpu_usage_max',
          'cpu_usage_perc_max',
          'vCPU',
          'ProcessorQueueLength',
          'processes',
          'threads',
          'SystemCallsPersec'
        ],
      }
    },
    vm: {
      label: 'VM',
      customLinks: true,
      aliases: true,
      prediction: {
        trendLevel: 'vm',
        cpu: {
          metric: 'cpu_utilization_cores',
          maxMetric: 'vmCPU',
        },
        memory: {
          metric: 'memory_used',
          maxMetric: 'memory_total',
        },
      },
      heatmap: [
        {
          label: 'CPU',
          key: 'cpu_usage_proc',
          total: 'vmCPU',
          used: 'cpu_utilization_cores'
        },
        {
          label: 'Memory',
          key: 'memory_proc',
          total: 'memory_total',
          used: 'memory_used'
        }
      ],
      configuration: {
        version: {
          label: "version",
          detection: true
        },
        ip_address: {
          label: "IP Address"
        },
        vCPU: {
          label: "Virtual CPU"
        },
        Reservation: {
          label: "Reservation"
        },
        Max_Limit: {
          label: "Max Limit"
        },
        Weight: {
          label: "Weight"
        },
        Enabled_state_or_Uptime: {
          label: "Up time"
        },
        HeartBeat: {
          label: "Heart Beat"
        },
        MacAddr: {
          label: "MAC Address"
        },
        DynamicMem: {
          label: "Dynamic Mem"
        },
        Memory: {
          label: "Memory",
			  wrappedLabel: 'Memory\n',
          unit: UNIT.bytes,
          defaultPrefix: UNIT_PREFIX.mebi,
          decimal: 0,
          detection: true,
        },
        Volume_total: {
          label: "Volume Total",
              wrappedLabel: 'Volume total\n',
          unit: UNIT.bytes,
          defaultPrefix: UNIT_PREFIX.gibi,
          decimal: 0,
          detection: true,
        },
        Volume_used: {
          label: "Volume used",
              wrappedLabel: 'Volume used\n',
          unit: UNIT.bytes,
          defaultPrefix: UNIT_PREFIX.gibi,
          decimal: 0,
          detection: true,
        },
		TimeSync: {
          label: "Time Sync"
        },
        Vss_Status: {
          label: "VSS Status"
        },
      },
      template: {
        inheritFromSummary: true
      },
      overview: {
        sections: {
          configuration: {
            'System': { keys: ['vCPU', 'Enabled_state_or_Uptime'] },
          },
        },
        graphs: [
          {
            label: "CPU",
            partialMetrics: [
              {
                metric: 'cpu_utilization_cores',
                type: 'line',
                color: Color.palette.redDark,
                stacked: false
              },
              {
                metric: 'vmCPU',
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
                metric: 'cpu_usage_perc',
                type: 'line',
                color: Color.palette.red,
                stacked: false
              }
            ]
          },
          {
            label: "Memory",
            partialMetrics: [
              {
                metric: 'memory_total',
                type: 'line',
                color: Color.palette.black,
                stacked: false
              },
              {
                metric: 'memory_used',
                type: 'line',
                color: Color.palette.redDark,
                stacked: false
              }
            ]
          },
          {
            label: "Memory %",
            partialMetrics: [
              {
                metric: 'memory_usage_perc',
                type: 'line',
                color: Color.palette.red,
                stacked: false
              }
            ]
          },
          {
            label: "Disk",
            partialMetrics: [
              {
                metric: 'disk_read_bytes_persec',
                type: 'line',
                order: -1,
                color: Color.palette.redDark,
                stacked: false
              },
              {
                metric: 'disk_write_bytes_persec',
                type: 'line',
                color: Color.palette.blueDark,
                stacked: false
              }
            ]
          },
          {
            label: "LAN",
            partialMetrics: [
              {
                metric: 'bytes_received_persec',
                type: 'line',
                order: -1,
                color: Color.palette.redDark,
                stacked: false
              },
              {
                metric: 'bytes_sent_persec',
                type: 'line',
                color: Color.palette.blueDark,
                stacked: false
              }
            ]
          },
        ],
      },
      top: {
        'CPU': ['cpu_utilization_cores'],
        'Memory': ['memory_used', 'memory_total'],
        'Data': ['disk_bytes_persec'],
        'LAN': ['bytes_total_persec']
      },
      metrics: {
        cpu_utilization_cores: {
          ...metricTypes.cpu_core,
          metric: 'cpu_utilization_cores',
          longLabel: 'CPU',
          label: 'Usage',
        },
        cpu_usage_perc: {
          ...metricTypes.cpu_percent,
          metric: 'cpu_usage_perc',
          longLabel: 'CPU %',
          label: 'CPU %',
          minY: [100],
        },
        host_hz: {
          ...metricTypes.cpu_ghz,
          metric: 'host_hz',
          longLabel: 'CPU Host Hz',
          label: 'Host Usage',
        },
        memory_total: {
          ...metricTypes.memory,
          metric: 'memory_total',
          longLabel: 'Memory Total',
          label: 'Total',
          defaultPrecision: 1,
        },
        memory_used: {
          ...metricTypes.memory,
          metric: 'memory_used',
          longLabel: 'Memory Used',
          label: 'Used',
          defaultPrecision: 1,
        },
        memory_usage_perc: {
          ...metricTypes.percent,
          metric: 'memory_usage_perc',
          longLabel: 'Memory %',
          label: 'Usage',
        },
        disk_bytes_persec: {
          ...metricTypes.throughput,
          metric: 'disk_bytes_persec',
          longLabel: 'Data Rate',
          label: 'Data Rate',
        },
        disk_read_bytes_persec: {
          ...metricTypes.throughput,
          metric: 'disk_read_bytes_persec',
          defaultPrecision: 2,
          longLabel: 'Data Read',
          label: 'Read',
        },
        disk_write_bytes_persec: {
          ...metricTypes.throughput,
          metric: 'disk_write_bytes_persec',
          defaultPrecision: 2,
          longLabel: 'Data Write',
          label: 'Write',
        },
        disk_reads_persec: {
          ...metricTypes.iops,
          metric: 'disk_reads_persec',
          longLabel: 'IO Read',
          label: 'Read',
        },
        disk_writes_persec: {
          ...metricTypes.iops,
          metric: 'disk_writes_persec',
          longLabel: 'IO Write',
          label: 'Write',
        },
        bytes_total_persec: {
          ...metricTypes.throughput,
          metric: 'bytes_total_persec',
          longLabel: 'LAN',
          label: 'Usage',
        },
        bytes_received_persec: {
          ...metricTypes.throughput,
          metric: 'bytes_received_persec',
          longLabel: 'LAN In',
          label: 'In',
        },
        bytes_sent_persec: {
          ...metricTypes.throughput,
          metric: 'bytes_sent_persec',
          longLabel: 'LAN Out',
          label: 'Out',
        },
        disk_tranfers_persec: {
          ...metricTypes.percent,
          metric: 'disk_tranfers_persec',
          longLabel: 'Paging 2',
          label: 'Paging 2',
        },
        vmCPU: {
          unit: UNIT.count,
          shortcut: SHORTCUT.count,
          defaultPrecision: 1,
          metric: 'vmCPU',
          label: 'Logical Processors',
        },
      },
      excluded: {
        exporter: [
          'cpu_utilization_cores_max',
          'disk_bytes_persec'
        ],
        reporter: [
          'cpu_utilization_cores_max',
          'disk_bytes_persec'
        ],
        alerting: [
          'cpu_utilization_cores_max',
          'disk_bytes_persec'
        ],
        customGroup: [
          'cpu_utilization_cores_max',
          'vmCPU'
        ]
      }
    },
    net_adapter: {
      label: 'Net adapter',
      excludedTools: {
        all: true
      },
      configuration: {
        Description: {
          label: "Description"
        },
        DHCPServer: {
          label: "DHCP Server"
        },
        DNSHostName: {
          label: "DNS Host Name"
        },
        IPAddress: {
          label: "IP Address"
        },
        MACAddress: {
          label: "MAC Address"
        },
        ServiceName: {
          label: "Service Name"
        },
      },
      metrics: {
      },
    },
    controller: {
      label: 'Net adapter',
      excludedTools: {
        all: true
      },
      configuration: {
        Controller: {
          label: "Controller"
        },
        Location: {
          label: "Location"
        },
        Path: {
          label: "Path"
        },
      },
      metrics: {
      },
    },
    job: {
      label: 'Job',
      excludedTools: {
        all: true
      },
      configuration: {
        ip: {
          label: "IP"
        },
      },
      metrics: {
        time_1_sec: {
          ...metricTypes.cpu_core,
          metric: 'time_1_sec',
          label: 'time_1_sec',
        },
        time_difference: {
          ...metricTypes.cpu_core,
          metric: 'time_difference',
          label: 'CPU',
        },
        rss: {
          ...metricTypes.memory,
          metric: 'rss',
          label: 'Used'
        },
        vzs: {
          ...metricTypes.memory,
          metric: 'vzs',
          label: 'vzs'
        },
      },
    },
    fixed_disk: {
      label: 'Disk',
      //  excludedTools: [
      //    'all',
      //  ],
      configuration: {
        ip: {
          label: "IP"
        },
        TotalSpace: {
          label: "Total",
          unit: UNIT.bytes,
          defaultPrefix: UNIT_PREFIX.gibi
        },
        FreeSpace: {
          label: "Free",
          unit: UNIT.bytes,
          defaultPrefix: UNIT_PREFIX.gibi
        },
        UsedSpace: {
          label: "Used",
          unit: UNIT.bytes,
          defaultPrefix: UNIT_PREFIX.gibi
        },
        wwns: {
          label: "WWNS"
        },
        FriendlyName: {
          label: "FriendlyName"
        }
      },
      metrics: {
        UsedSpace: {
          ...metricTypes.memory,
          metric: 'UsedSpace',
          label: 'Used',
        },
        Size: {
          ...metricTypes.memory,
          metric: 'Size',
          label: 'Total',
        },
        disk_percent_used: {
          ...metricTypes.percent,
          metric: 'disk_percent_used',
          label: 'Used %',
        },
        DiskReadBytesPersec: {
          ...metricTypes.throughput,
          metric: 'DiskReadBytesPersec',
          longLabel: 'Data Read',
          label: 'Read',
        },
        DiskWriteBytesPerse: {
          ...metricTypes.throughput,
          metric: 'DiskWriteBytesPerse',
          longLabel: 'Data Write',
          label: 'Write',
        },
        DiskReadsPersec: {
          ...metricTypes.iops,
          metric: 'DiskReadsPersec',
          longLabel: 'IO Read',
          label: 'Read',
        },
        DiskWritesPersec: {
          ...metricTypes.iops,
          metric: 'DiskWritesPersec',
          longLabel: 'IO Write',
          label: 'Write',
        },
        AvgDisksecPerRead: {
          ...metricTypes.latency,
          metric: 'AvgDisksecPerRead',
          longLabel: 'Read Latency',
          label: 'Read',
        },
        AvgDisksecPerReadB: {
          ...metricTypes.latency,
          metric: 'AvgDisksecPerReadB',
          label: 'AvgDisksecPerReadB' // ?
        },
        AvgDisksecPerWrite: {
          ...metricTypes.latency,
          metric: 'AvgDisksecPerWrite',
          longLabel: 'Write Latency',
          label: 'Write',
        },
        AvgDisksecPerWriteB: {
          ...metricTypes.latency,
          metric: 'AvgDisksecPerWriteB',
          label: 'AvgDisksecPerWriteB' // ?
        },
      },
    },
    cluster: {
      label: 'Cluster',
      customLinks: true,
      configuration: {
        version: {
          label: "version"
        },
      },
      excluded: {
        'customGroup': [
          'vCPU'
        ]
      },
      metrics: {
        cpu_usage: {
          ...metricTypes.cpu_core,
          metric: 'cpu_usage',
          longLabel: 'CPU',
          label: 'Usage',
        },
        used_bytes: {
          ...metricTypes.memory,
          metric: 'used_bytes',
          longLabel: 'Memory Used',
          label: 'Used',
          defaultPrecision: 1,
        },
        avail_m_bytes: {
          ...metricTypes.memory,
          metric: 'avail_m_bytes',
          longLabel: 'Memory Free',
          label: 'Free',
          defaultPrecision: 2,
        },
        cache_bytes: {
          ...metricTypes.memory,
          metric: 'cache_bytes',
          longLabel: 'Memory Cache',
          label: 'Cache',
          defaultPrecision: 2,
        },
        vCPU: {
          unit: UNIT.count,
          shortcut: SHORTCUT.count,
          defaultPrecision: 1,
          metric: 'vCPU',
          longLabel: 'CPUs total available',
          label: 'Total available',
        },
        memory_percent: {
          ...metricTypes.percent,
          metric: 'memory_percent',
          longLabel: 'Memory %',
          label: 'Usage',
        },
      },
    },
    s2d_cluster: {
      label: 'S2D Cluster',
      metrics: {
        read_io: {
          ...metricTypes.iops,
          metric: 'read_io',
          label: 'IO Read',
        },
        write_io: {
          ...metricTypes.iops,
          metric: 'write_io',
          label: 'IO Write',
        },
        read: {
          ...metricTypes.throughput,
          metric: 'read',
          label: 'Data Read',
        },
        write: {
          ...metricTypes.throughput,
          metric: 'write',
          label: 'Data Write',
        },
        resp_t_r: {
          ...metricTypes.latency,
          metric: 'resp_t_r',
          label: 'Latency Read',
        },
        resp_t_w: {
          ...metricTypes.latency,
          metric: 'resp_t_w',
          label: 'Latency Write',
        },
        capacity_total: {
          ...metricTypes.capacity,
          metric: 'capacity_total',
          label: 'Capacity Total',
        },
        capacity_used: {
          ...metricTypes.capacity,
          metric: 'capacity_used',
          label: 'Capacity Used',
        },
        capacity_free: {
          ...metricTypes.capacity,
          metric: 'capacity_free',
          label: 'Capacity Free',
        },
      },
    },
    s2d_disk: {
      label: 'S2D Disk',
      metrics: {
        read_io: {
          ...metricTypes.iops,
          metric: 'read_io',
          label: 'IO Read',
        },
        write_io: {
          ...metricTypes.iops,
          metric: 'write_io',
          label: 'IO Write',
        },
        read: {
          ...metricTypes.throughput,
          metric: 'read',
          label: 'Data Read',
        },
        write: {
          ...metricTypes.throughput,
          metric: 'write',
          label: 'Data Write',
        },
        resp_t_r: {
          ...metricTypes.latency,
          metric: 'resp_t_r',
          label: 'Latency Read',
        },
        resp_t_w: {
          ...metricTypes.latency,
          metric: 'resp_t_w',
          label: 'Latency Write',
        },
      },
    },
    s2d_volume: {
      label: 'S2D Volume',
      metrics: {
        read_io: {
          ...metricTypes.iops,
          metric: 'read_io',
          label: 'IO Read',
        },
        write_io: {
          ...metricTypes.iops,
          metric: 'write_io',
          label: 'IO Write',
        },
        read: {
          ...metricTypes.throughput,
          metric: 'read',
          label: 'Data Read',
        },
        write: {
          ...metricTypes.throughput,
          metric: 'write',
          label: 'Data Write',
        },
        resp_t_r: {
          ...metricTypes.latency,
          metric: 'resp_t_r',
          label: 'Latency Read',
        },
        resp_t_w: {
          ...metricTypes.latency,
          metric: 'resp_t_w',
          label: 'Latency Write',
        },
        capacity_total: {
          ...metricTypes.capacity,
          metric: 'capacity_total',
          label: 'Capacity Total',
        },
        capacity_used: {
          ...metricTypes.capacity,
          metric: 'capacity_used',
          label: 'Capacity Used',
        },
        capacity_free: {
          ...metricTypes.capacity,
          metric: 'capacity_free',
          label: 'Capacity Free',
        },
      },
    },
  },
  topology: {
    isRootLevel: true,
    menuItem: new MenuLink('Windows', 'windows' + '/topology', 'topology'),
    topologies: {
      'windows-topology': {
        label: 'Disk - Storage',
        subsystems: ['server', 'disk']
      },
      'windows-vm-topology': {
        label: 'VM - Storage',
        subsystems: ['server']
      },
    },
  }
};
