import { UNIT } from "@const/subsystemMetricsResponse.constants";
import { ITechnologyHwType } from '../../Classes';
import { metricTypes } from '../../Definitions';
import { UNIT_PREFIX } from "@const/pageResponse.constants";
import { Color } from "@const/color.constants";
import { MenuLink } from "@dto/menuResponse.dto";
import { IVirtualizationSubsystem } from './common/types';

export const nutanix: ITechnologyHwType<IVirtualizationSubsystem> = {
  label: 'Nutanix',
  order: 11,
  subsystems: {
    cluster: {
      label: "Cluster",
      healthStatus: true,
      customLinks: true,
      eventTables: [{
        label: 'Events',
        type: 'nutanix_event',
        columns: ['Severity', 'Message']
      }],
      metrics: {
        capacity_total: {
          ...metricTypes.capacity,
          metric: 'capacity_total',
          label: 'Total',
          longLabel: 'Capacity Total',
        },
        capacity_used: {
          ...metricTypes.capacity,
          metric: 'capacity_used',
          label: 'Used',
          longLabel: 'Capacity Used',
        },
        capacity_free: {
          ...metricTypes.capacity,
          metric: 'capacity_free',
          label: 'Free',
          longLabel: 'Capacity Free',
        },
        ssd_capacity_total: {
          ...metricTypes.capacity,
          metric: 'ssd_capacity_total',
          label: 'Total',
          longLabel: 'SSD Capacity Total',
        },
        ssd_capacity_used: {
          ...metricTypes.capacity,
          metric: 'ssd_capacity_used',
          label: 'Used',
          longLabel: 'SSD Capacity Used',
        },
        ssd_capacity_free: {
          ...metricTypes.capacity,
          metric: 'ssd_capacity_free',
          label: 'Free',
          longLabel: 'SSD Capacity Free',
        },
        capacity_used_percent: {
          ...metricTypes.percent,
          metric: 'capacity_used_percent',
          label: 'Used %',
          longLabel: 'Capacity used %',
        },
        ssd_capacity_used_percent: {
          ...metricTypes.percent,
          metric: 'ssd_capacity_used_percent',
          label: 'Used %',
          longLabel: 'SSD Capacity used %',
        },
      },
      configuration: {
        capacity_total: {
          ...metricTypes.capacity,
          label: 'Capacity Total'
        },
        capacity_used: {
          ...metricTypes.capacity,
          label: 'Capacity Used',
        },
        capacity_free: {
          ...metricTypes.capacity,
          label: 'Capacity Free',
        },
        ssd_capacity_total: {
          ...metricTypes.capacity,
          label: 'SSD Capacity Total',
        },
        ssd_capacity_used: {
          ...metricTypes.capacity,
          label: 'SSD Capacity Used',
        },
        ssd_capacity_free: {
          ...metricTypes.capacity,
          label: 'SSD Capacity Free',
        }
      },
      prediction: {
        trendLevel: 'cluster',
        cpu: {
          metric: 'cpu_utilization_cores',
          maxMetric: 'cpu_cores',
        },
        capacity: {
          free: 'capacity_free',
          total: 'capacity_total',
          used: 'capacity_used',
          tabName: 'Capacity %',
        }
      },
    },
    host: {
      label: "Host",
      customLinks: true,
      parent: 'cluster',
      healthStatus: true,
      top: {
        "CPU": ['cpu_utilization_percent'],
        "Memory": ['memory_usage'],
        "Net": ['received', 'transmitted']
      },
      heatmap: [{
        label: 'CPU',
        key: 'cpu_utilization_percent',
        percent: 'cpu_utilization_percent'
      },
      {
        label: 'Memory',
        key: 'memory_usage',
        percent: 'memory_usage'
      }],
      template: {
        inheritFromSummary: true
      },
      overview: {
        sections: {
          configuration: {
            'System': { keys: ['version', 'cpu_model', 'socket_count', 'cpu_count', 'memory', 'capacity_total', 'ssd_capacity_total'] },
            // MAC lives in the Interfaces section (per host NIC); this
            // section keeps the host IP, which the API does not tie to a NIC
            'Network': { keys: ['ip_address'] }
          },
        },
        graphs: [{
          label: "CPU",
          partialMetrics: [{
            metric: 'cpu_utilization_cores',
            type: 'line',
            stacked: false,
            color: Color.palette.redDark
          }, {
            metric: 'cpu_cores',
            type: 'line',
            stacked: false,
            order: 1,
            color: Color.metric.total
          }]
        }, {
          label: "CPU %",
          partialMetrics: [{
            metric: 'cpu_utilization_percent',
            type: 'line',
            stacked: false,
            color: Color.palette.redDark
          }]
        }, {
          label: "Memory",
          partialMetrics: [{
            metric: 'memory_free',
            type: 'area',
            stacked: true,
            color: Color.palette.green,
            order: 1
          }, {
            metric: 'memory_used',
            type: 'area',
            stacked: true,
            color: Color.palette.red,
            order: 0
          }]
        }, {
          label: "Network",
          partialMetrics: [{
            metric: 'received',
            type: 'line',
            stacked: false,
            color: Color.metric.network.throughput.read
          }, {
            metric: 'transmitted',
            type: 'line',
            stacked: false,
            color: Color.metric.network.throughput.write
          }]
        }, {
          label: "VMs CPU",
          partialMetrics: [{
            metric: 'cpu_utilization_cores',
            type: 'area',
            stacked: true
          }],
          childSubsystem: 'vm'
        }, {
          label: "VMs CPU %",
          partialMetrics: [{
            metric: 'cpu_utilization_percent',
            type: 'line'
          }],
          childSubsystem: 'vm'
        }, {
          label: "VMs Used Memory",
          partialMetrics: [{
            metric: 'memory_used',
            type: 'area',
            stacked: true
          }],
          childSubsystem: 'vm'
        }],
        configurationTable: {
          subsystem: 'vm',
          properties: ['cpu_count', 'memory', 'hypervisor', 'os', 'ip_address']
        },
        performanceTable: {
          subsystem: 'vm',
          metrics: ['cpu_utilization_percent', 'cpu_utilization_cores', 'memory_free', 'memory_used', 'read_io', 'write_io', 'read_io_bandwidth', 'write_io_bandwidth', 'read_io_latency', 'write_io_latency', 'received', 'transmitted']
        }
      },
      metrics: {
        cpu_utilization_cores: {
          ...metricTypes.cpu_core,
          metric: 'cpu_utilization_cores',
          longLabel: 'CPU',
          label: 'CPU',
        },
        cpu_utilization_cores_max: {
          ...metricTypes.cpu_core,
          metric: 'cpu_utilization_cores_max',
          longLabel: 'CPU (Peak)',
          label: 'CPU (Peak)',
        },
        cpu_utilization_percent: {
          ...metricTypes.cpu_percent,
          metric: 'cpu_utilization_percent',
          label: 'CPU %',
          longLabel: 'CPU %',
        },
        cpu_utilization_percent_max: {
          ...metricTypes.cpu_percent,
          metric: 'cpu_utilization_percent_max',
          label: 'CPU',
          longLabel: 'CPU % (Peak)',
        },
        cpu_cores: {
          ...metricTypes.cpu_core,
          metric: 'cpu_cores',
          longLabel: 'CPU Cores',
          label: 'Cores',
        },
        memory_free: {
          ...metricTypes.memory,
          metric: 'memory_free',
          longLabel: 'Memory Free',
          label: 'Free',
        },
        memory_usage: {
          ...metricTypes.percent,
          metric: 'memory_usage',
          longLabel: 'Memory Usage',
          label: 'Usage',
        },
        memory_used: {
          ...metricTypes.memory,
          metric: 'memory_used',
          longLabel: 'Memory Used',
          label: 'Used',
        },
        capacity_total: {
          ...metricTypes.capacity,
          metric: 'capacity_total',
          label: 'Total',
          longLabel: 'Capacity Total',
        },
        capacity_used: {
          ...metricTypes.capacity,
          metric: 'capacity_used',
          label: 'Used',
          longLabel: 'Capacity Used',
        },
        capacity_free: {
          ...metricTypes.capacity,
          metric: 'capacity_free',
          label: 'Free',
          longLabel: 'Capacity Free',
        },
        capacity_used_percent: {
          ...metricTypes.percent,
          metric: 'capacity_used_percent',
          label: 'Used %',
          longLabel: 'Capacity used %',
        },
        received: {
          ...metricTypes.throughput,
          metric: 'received',
          label: 'In',
          longLabel: 'LAN In'
        },
        transmitted: {
          ...metricTypes.throughput,
          metric: 'transmitted',
          label: 'Out',
          longLabel: 'LAN Out'
        },
      },
      prediction: {
        trendLevel: 'node',
        cpu: {
          metric: 'cpu_utilization_cores',
          maxMetric: 'cpu_cores',
        },
        memory: {
          metric: 'memory_used',
          maxMetric: 'memory_total',
        },
        capacity: {
          free: 'capacity_free',
          total: 'capacity_total',
          used: 'capacity_used',
          tabName: 'Capacity %',
        },
      },
      configuration: {
        ip_address: {
          label: "IP Address"
        },
        mac_address: {
          label: "MAC Address"
        },
        cpu_count: {
          label: "CPU Count"
        },
        socket_count: {
          label: "Socket Count"
        },
        cpu_model: {
          label: "CPU Model"
        },
        version: {
          label: "Version"
        },
        capacity_total: {
          ...metricTypes.capacity,
          label: 'Capacity Total',
        },
        capacity_used: {
          ...metricTypes.capacity,
          label: 'Capacity Used',
        },
        capacity_free: {
          ...metricTypes.capacity,
          label: 'Capacity Free',
        },
        capacity_used_logical: {
          ...metricTypes.capacity_volume,
          label: 'Capacity Used Logical',
        },
        ssd_capacity_total: {
          ...metricTypes.capacity,
          label: 'SSD Capacity Total',
        },
        ssd_capacity_used: {
          ...metricTypes.capacity,
          label: 'SSD Capacity Used',
        },
        ssd_capacity_free: {
          ...metricTypes.capacity,
          label: 'SSD Capacity Free',
        },
        memory: {
          ...metricTypes.memory,
          label: "Memory",
        }
      },
      excluded: {
        reporter: [
          'cpu_utilization_cores_max',
          'cpu_utilization_percent_max'
        ],
        alerting: [
          'cpu_utilization_cores_max',
          'cpu_utilization_percent_max'
        ],
        customGroup: [
          'cpu_utilization_cores_max',
          'cpu_utilization_percent_max'
        ]
      }
    },
    vm_nic: {
      label: "VM Network Interface",
      parent: 'vm',
      // Configuration only -- there is no per-vNIC stats resource, and the
      // legacy /vms/<id>/virtual_nics stats block reads -1 on AHV
      excludedTools: {
        all: true
      },
      configuration: {
        name: {
          label: 'Interface',
        },
        mac_address: {
          label: 'MAC address',
        },
        ip_address: {
          label: 'IP Address',
        },
        connected: {
          label: 'Connected',
        },
        nic_type: {
          label: 'Type',
        },
        vlan_mode: {
          label: 'VLAN mode',
        },
      },
    },
    host_nic: {
      label: "Network Interface",
      parent: 'host',
      // Configuration only -- Nutanix exposes no per-NIC stats resource
      // (v4 has none, the legacy route is Prism Element scoped and empty on
      // AHV). Host level throughput lives on the host subsystem instead.
      excludedTools: {
        all: true
      },
      configuration: {
        name: {
          label: 'Interface',
        },
        mac_address: {
          label: 'MAC address',
        },
        interface_status: {
          label: 'State',
        },
        link_speed: {
          label: 'Speed',
          ...metricTypes.network_speed,
          decimal: 0,
        },
        link_capacity: {
          label: 'Capacity',
          ...metricTypes.network_speed,
          decimal: 0,
        },
        mtu: {
          label: 'MTU',
        },
        ip_address: {
          label: 'IP Address',
        },
      },
    },
    host_vm: {
      label: "VM",
      excludedTools: {
        all: true
      },
      metrics: {
        cpu_utilization_cores: {
          ...metricTypes.cpu_core,
          metric: 'cpu_utilization_cores',
          longLabel: 'CPU',
          label: 'CPU',
        },
        cpu_utilization_percent: {
          ...metricTypes.cpu_percent,
          metric: 'cpu_utilization_percent',
          longLabel: 'CPU %',
          label: 'CPU',
        },
      }
    },
    storage_container_vm: {
      label: 'Storage Container VM',
      excludedTools: {
        all: true
      },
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
      metrics: {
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
    vm: {
      label: "VM",
      aliases: true,
      customLinks: true,
      parent: 'cluster',
      prediction: {
        trendLevel: 'vm',
        cpu: {
          metric: 'cpu_utilization_cores',
          maxMetric: 'cpu_cores',
        },
        memory: {
          metric: 'memory_used',
          maxMetric: 'memory_total',
        },
      },
      top: {
        'CPU': ['cpu_utilization_percent', 'cpu_utilization_cores'],
        'Memory': ['memory_used'],
        'IO': ['total_io'],
        'Data': ['total_io_bandwidth'],
        'Net': ['received', 'transmitted']
      },
      advisor: {
        metrics: ['pgs1', 'pgs2', 'cpu_utilization_cores_max', 'cpu_utilization_cores', 'mem_util', 'cpu_wait', 'pgs4', 'mem_used'],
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
        key: 'memory_usage_percent',
        total: 'memory_total',
        used: 'memory_used'
      }],
      template: {
        inheritFromSummary: true
      },
      overview: {
        sections: {
          configuration: {
            'System': { keys: ['os', 'hypervisor', 'cpu_count', 'memory'] },
            'Network': { keys: ['ip_address', 'mac_address'] },
            'Snapshots': { keys: ['snapshot_count', 'total_snapshots_size_cfg'] }
          },
        },
        graphs: [{
          label: "CPU",
          partialMetrics: [{
            metric: 'cpu_utilization_cores',
            type: 'line',
            stacked: false,
            color: Color.palette.redDark
          }, {
            metric: 'cpu_cores',
            type: 'line',
            stacked: false,
            order: 1,
            color: Color.metric.total
          }]
        }, {
          label: "CPU %",
          partialMetrics: [{
            metric: 'cpu_utilization_percent',
            type: 'line',
            stacked: false,
            color: Color.palette.redDark
          }]
        }, {
          label: "Memory",
          partialMetrics: [{
            metric: 'memory_free',
            type: 'area',
            stacked: true,
            color: Color.palette.green,
            order: 1
          }, {
            metric: 'memory_used',
            type: 'area',
            stacked: true,
            color: Color.palette.red,
            order: 0
          }]
        }, {
          label: "Network",
          partialMetrics: [{
            metric: 'received',
            type: 'line',
            stacked: false,
            color: Color.metric.network.throughput.read
          }, {
            metric: 'transmitted',
            type: 'line',
            stacked: false,
            color: Color.metric.network.throughput.write
          }]
        }, {
          label: 'IO',
          partialMetrics: [{
            metric: 'read_io',
            type: 'line',
            stacked: false,
            order: -1,
            color: Color.metric.read
          }, {
            metric: 'write_io',
            type: 'line',
            stacked: false,
            order: 1,
            color: Color.metric.write
          }],
        }, {
          label: 'Data',
          partialMetrics: [{
            metric: 'total_io_bandwidth',
            type: 'line',
            stacked: false,
            order: 0,
            color: Color.metric.used
          }],
        }, {
          label: 'Latency',
          partialMetrics: [{
            metric: 'read_io_latency',
            type: 'line',
            stacked: false,
            order: -1,
            color: Color.metric.read
          }, {
            metric: 'write_io_latency',
            type: 'line',
            stacked: false,
            order: 1,
            color: Color.metric.write
          }],
        }]
      },
      excluded: {
        reporter: [
          'cpu_utilization_cores_max',
          'cpu_utilization_percent_max'
        ],
        customGroup: [
          'memory_total',
          'cpu_utilization_cores_max',
          'cpu_utilization_percent_max'
        ],
        all: [
          'memory_usage_percent',
          'cpu_cores',
        ],
        alerting: [
          'cpu_utilization_cores_max',
          'cpu_utilization_percent_max'
        ],
      },
      metrics: {
        cpu_utilization_cores: {
          ...metricTypes.cpu_core,
          metric: 'cpu_utilization_cores',
          longLabel: 'CPU',
          label: 'CPU',
        },
        cpu_utilization_cores_max: {
          ...metricTypes.cpu_core,
          metric: 'cpu_utilization_cores_max',
          longLabel: 'CPU (Peak)',
          label: 'CPU (Peak)',
        },
        cpu_utilization_percent: {
          ...metricTypes.cpu_percent,
          metric: 'cpu_utilization_percent',
          longLabel: 'CPU %',
          label: 'CPU %',
        },
        cpu_utilization_percent_max: {
          ...metricTypes.cpu_percent,
          metric: 'cpu_utilization_percent_max',
          longLabel: 'CPU % (Peak)',
          label: 'CPU (Peak)',
        },
        cpu_cores: {
          ...metricTypes.cpu_core,
          metric: 'cpu_cores',
          longLabel: 'CPU Virtual',
          label: 'Virtual',
        },
        memory_free: {
          ...metricTypes.memory,
          metric: 'memory_free',
          longLabel: 'Memory Free',
          label: 'Free',
        },
        memory_total: {
          ...metricTypes.memory,
          metric: 'memory_total',
          longLabel: 'Memory Total',
          label: 'Total',
        },
        memory_used: {
          ...metricTypes.memory,
          metric: 'memory_used',
          longLabel: 'Memory Used',
          label: 'Used',
        },
        memory_usage_percent: {
          ...metricTypes.percent,
          metric: 'memory_usage_percent',
          longLabel: 'Memory Usage',
          label: 'Usage',
        },
        total_io: {
          ...metricTypes.iops,
          metric: 'total_io',
          longLabel: 'IO',
          label: 'Total',
        },
        read_io: {
          ...metricTypes.iops,
          metric: 'read_io',
          longLabel: 'IO Read',
          label: 'Read',
        },
        write_io: {
          ...metricTypes.iops,
          metric: 'write_io',
          longLabel: 'IO Write',
          label: 'Write',
        },
        total_io_bandwidth: {
          ...metricTypes.throughput,
          metric: 'total_io_bandwidth',
          longLabel: 'Data',
          label: 'Total',
        },
        read_io_bandwidth: {
          ...metricTypes.throughput,
          metric: 'read_io_bandwidth',
          longLabel: 'Data Read',
          label: 'Read',
        },
        write_io_bandwidth: {
          ...metricTypes.throughput,
          metric: 'write_io_bandwidth',
          longLabel: 'Data Write',
          label: 'Write',
        },
        total_io_latency: {
          ...metricTypes.latency,
          metric: 'total_io_latency',
          longLabel: 'Latency',
          label: 'Total',
        },
        read_io_latency: {
          ...metricTypes.latency,
          metric: 'read_io_latency',
          longLabel: 'Latency Read',
          label: 'Read',
        },
        write_io_latency: {
          ...metricTypes.latency,
          metric: 'write_io_latency',
          longLabel: 'Latency Write',
          label: 'Write',
        },
        received: {
          ...metricTypes.throughput,
          metric: 'received',
          label: 'In',
          longLabel: 'LAN In'
        },
        transmitted: {
          ...metricTypes.throughput,
          metric: 'transmitted',
          label: 'Out',
          longLabel: 'LAN Out'
        },
        total_snapshots_size: {
          ...metricTypes.memory,
          metric: 'total_snapshots_size',
          longLabel: 'Snapshots Size',
          label: 'Snapshots',
        },
      },
      configuration: {
        ip_address: {
          label: "IP Address",
          detection: true
        },
        mac_address: {
          label: "MAC Address"
        },
        cpu_count: {
          label: "vCPU",
          detection: true
        },
        hypervisor: {
          label: "Hypervisor"
        },
        os: {
          label: "OS",
          type: 'string'
        },
        memory: {
          label: "Memory",
          ...metricTypes.memory,
          detection: true
        },
        snapshot_count: {
          label: "Snapshot Count",
        },
        total_snapshots_size_cfg: {
          label: "Snapshots Size",
          ...metricTypes.memory,
        },
        power_state: {
          label: 'Power State',
        }
      }
    },
    disk: {
      label: 'Disk',
      parent: 'cluster',
      excludedTools: {
        customGroup: true
      },
      configuration: {
        type: {
          label: "Type"
        },
        physical_size: {
          label: "Size",
          ...metricTypes.capacity_volume
        },
        capacity_total: {
          ...metricTypes.capacity_volume,
          label: 'Capacity Total',
        },
        capacity_used: {
          ...metricTypes.capacity_volume,
          label: 'Capacity Used',
        },
        capacity_free: {
          ...metricTypes.capacity_volume,
          label: 'Capacity Free',
        },
        capacity_used_logical: {
          ...metricTypes.capacity_volume,
          label: 'Capacity Used Logical',
        },
      },
      prediction: {
        capacity: {
          free: 'capacity_free',
          used: 'capacity_used',
          total: 'capacity_total',
          tabName: 'Capacity %',
        },
      },
      metrics: {
        read_io_bandwidth: {
          ...metricTypes.throughput,
          metric: 'read_io_bandwidth',
          label: 'Read',
        },
        write_io_bandwidth: {
          ...metricTypes.throughput,
          metric: 'write_io_bandwidth',
          label: 'Write',
        },
        read_io: {
          ...metricTypes.iops,
          metric: 'read_io',
          longLabel: 'IO Read',
          label: 'Read',
        },
        write_io: {
          ...metricTypes.iops,
          metric: 'write_io',
          longLabel: 'IO Write',
          label: 'Write',
        },
        total_io: {
          ...metricTypes.iops,
          metric: 'total_io',
          longLabel: 'IO Total',
          label: 'Total',
        },
        total_io_latency: {
          ...metricTypes.latency,
          metric: 'total_io_latency',
          longLabel: 'Latency Total',
          label: 'Total',
        },
        capacity_total: {
          ...metricTypes.capacity_volume,
          metric: 'capacity_total',
          label: 'Total',
          longLabel: 'Capacity Total',
        },
        capacity_used: {
          ...metricTypes.capacity_volume,
          metric: 'capacity_used',
          label: 'Used',
          longLabel: 'Capacity Used',
        },
        capacity_free: {
          ...metricTypes.capacity_volume,
          metric: 'capacity_free',
          label: 'Free',
          longLabel: 'Capacity Free',
        },
        capacity_used_percent: {
          ...metricTypes.percent,
          metric: 'capacity_used_percent',
          label: 'Used %',
          longLabel: 'Capacity used %',
        },
      }
    },
    vdisk: {
      label: 'Virtual disk',
      parent: 'cluster',
      excludedTools: {
        customGroup: true
      },
      configuration: {
        capacity: {
          label: "Capacity",
          ...metricTypes.capacity_volume
        }
      },
      metrics: {
        read_io_bandwidth: {
          ...metricTypes.throughput,
          metric: 'read_io_bandwidth',
          label: 'Read',
        },
        write_io_bandwidth: {
          ...metricTypes.throughput,
          metric: 'write_io_bandwidth',
          label: 'Write',
        },
        read_io: {
          ...metricTypes.iops,
          metric: 'read_io',
          longLabel: 'IO Read',
          label: 'Read',
        },
        write_io: {
          ...metricTypes.iops,
          metric: 'write_io',
          longLabel: 'IO Write',
          label: 'Write',
        },
        total_io: {
          ...metricTypes.iops,
          metric: 'total_io',
          longLabel: 'IO Total',
          label: 'Total',
        },
        total_io_latency: {
          ...metricTypes.latency,
          metric: 'total_io_latency',
          longLabel: 'Latency Total',
          label: 'Total',
        }
      }
    },
    volume_group: {
      label: 'Volume group',
      parent: 'cluster',
      configuration: {
        capacity_total: {
          label: "Capacity",
          ...metricTypes.capacity_volume
        },
        capacity_used: {
          label: "Used",
          ...metricTypes.capacity_volume
        },
        capacity_free: {
          label: "Free",
          ...metricTypes.capacity_volume
        },
        sharing_status: {
          label: "Sharing"
        },
        iscsi_target_name: {
          label: "iSCSI Target"
        },
        usage_type: {
          label: "Usage Type"
        }
      },
      metrics: {
        read_io_bandwidth: {
          ...metricTypes.throughput,
          metric: 'read_io_bandwidth',
          label: 'Read',
        },
        write_io_bandwidth: {
          ...metricTypes.throughput,
          metric: 'write_io_bandwidth',
          label: 'Write',
        },
        read_io: {
          ...metricTypes.iops,
          metric: 'read_io',
          longLabel: 'IO Read',
          label: 'Read',
        },
        write_io: {
          ...metricTypes.iops,
          metric: 'write_io',
          longLabel: 'IO Write',
          label: 'Write',
        },
        total_io: {
          ...metricTypes.iops,
          metric: 'total_io',
          longLabel: 'IO Total',
          label: 'Total',
        },
        total_io_latency: {
          ...metricTypes.latency,
          metric: 'total_io_latency',
          longLabel: 'Latency Total',
          label: 'Total',
        },
        read_io_latency: {
          ...metricTypes.latency,
          metric: 'read_io_latency',
          longLabel: 'Latency Read',
          label: 'Read',
        },
        write_io_latency: {
          ...metricTypes.latency,
          metric: 'write_io_latency',
          longLabel: 'Latency Write',
          label: 'Write',
        },
        total_io_bandwidth: {
          ...metricTypes.throughput,
          metric: 'total_io_bandwidth',
          longLabel: 'Throughput Total',
          label: 'Total',
        },
        capacity_used: {
          ...metricTypes.capacity_volume,
          metric: 'capacity_used',
          label: 'Used',
        },
        capacity_free: {
          ...metricTypes.capacity_volume,
          metric: 'capacity_free',
          label: 'Free',
        },
        capacity_total: {
          ...metricTypes.capacity_volume,
          metric: 'capacity_total',
          label: 'Total',
        },
        capacity_used_percent: {
          ...metricTypes.percent,
          metric: 'capacity_used_percent',
          label: 'Used %',
          longLabel: 'Capacity used %',
        }
      }
    },
    storage_pool: {
      label: 'Storage pool',
      parent: 'cluster',
      configuration: {
        capacity_size: {
          label: "Capacity",
          ...metricTypes.capacity_volume
        },
        capacity_used: {
          label: "Used",
          ...metricTypes.capacity_volume
        },
        capacity_free: {
          label: "Free",
          ...metricTypes.capacity_volume
        }
      },
      prediction: {
        capacity: {
          free: 'capacity_free',
          total: 'capacity_total',
          used: 'capacity_used',
          tabName: 'Capacity %',
        },
      },
      metrics: {
        read_io_bandwidth: {
          ...metricTypes.throughput,
          metric: 'read_io_bandwidth',
          label: 'Read',
        },
        write_io_bandwidth: {
          ...metricTypes.throughput,
          metric: 'write_io_bandwidth',
          label: 'Write',
        },
        read_io: {
          ...metricTypes.iops,
          metric: 'read_io',
          longLabel: 'IO Read',
          label: 'Read',
        },
        write_io: {
          ...metricTypes.iops,
          metric: 'write_io',
          longLabel: 'IO Write',
          label: 'Write',
        },
        total_io: {
          ...metricTypes.iops,
          metric: 'total_io',
          longLabel: 'IO Total',
          label: 'Read',
        },
        total_io_latency: {
          ...metricTypes.latency,
          metric: 'total_io_latency',
          longLabel: 'Latency Total',
          label: 'Total',
        },
        capacity_used: {
          ...metricTypes.capacity,
          metric: 'capacity_used',
          longLabel: 'Capacity used',
          label: 'Used',
        },
        capacity_free: {
          ...metricTypes.capacity,
          metric: 'capacity_free',
          longLabel: 'Capacity free',
          label: 'Free',
        },
        capacity_total: {
          ...metricTypes.capacity,
          metric: 'capacity_total',
          longLabel: 'Capacity total',
          label: 'Total',
        },
        capacity_used_percent: {
          ...metricTypes.percent,
          metric: 'capacity_used_percent',
          longLabel: 'Capacity used %',
          label: 'Used %',
        }
      }
    },
    storage_container: {
      label: 'Storage container',
      parent: 'cluster',
      configuration: {
        capacity_size: {
          label: "Capacity",
          ...metricTypes.capacity_volume
        },
        capacity_used: {
          label: "Used",
          ...metricTypes.capacity_volume
        },
        capacity_free: {
          label: "Free",
          ...metricTypes.capacity_volume
        },
        compression_enabled: {
          label: "Compression"
        },
        is_nutanix_managed: {
          label: "Nutanix Management"
        }
      },
      prediction: {
        capacity: {
          free: 'capacity_free',
          used: 'capacity_used',
          total: 'capacity_total',
          tabName: 'Capacity %',
        },
      },
      metrics: {
        read_io_bandwidth: {
          ...metricTypes.throughput,
          metric: 'read_io_bandwidth',
          label: 'Read',
        },
        write_io_bandwidth: {
          ...metricTypes.throughput,
          metric: 'write_io_bandwidth',
          label: 'Write',
        },
        read_io: {
          ...metricTypes.iops,
          metric: 'read_io',
          longLabel: 'IO Read',
          label: 'Read',
        },
        write_io: {
          ...metricTypes.iops,
          metric: 'write_io',
          longLabel: 'IO Write',
          label: 'Write',
        },
        total_io: {
          ...metricTypes.iops,
          metric: 'total_io',
          longLabel: 'IO Total',
          label: 'Total',
        },
        total_io_latency: {
          ...metricTypes.latency,
          metric: 'total_io_latency',
          longLabel: 'Latency Total',
          label: 'Total',
        },
        capacity_used: {
          ...metricTypes.capacity,
          metric: 'capacity_used',
          longLabel: 'Capacity used',
          label: 'Used',
        },
        capacity_free: {
          ...metricTypes.capacity,
          metric: 'capacity_free',
          longLabel: 'Capacity free',
          label: 'Free',
        },
        capacity_total: {
          ...metricTypes.capacity,
          metric: 'capacity_total',
          longLabel: 'Capacity total',
          label: 'Total',
        },
        capacity_used_percent: {
          ...metricTypes.percent,
          metric: 'capacity_used_percent',
          longLabel: 'Capacity used %',
          label: 'Used %',
        }
      }
    }
  },
  topology: {
    isRootLevel: true,
    menuItem: new MenuLink('Nutanix', 'nutanix' + '/topology', 'topology'),
    topologies: {
      'nutanix-topology': {
        label: 'Topology',
        subsystems: ['vm', 'storage_container', 'storage_pool', 'vdisk', 'volume_group']
      }
    },
  }
};
