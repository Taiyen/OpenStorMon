import { UNIT } from "@const/subsystemMetricsResponse.constants";
import { ITechnologyHwType } from '../../Classes';
import { metricTypes } from '../../Definitions';
import { UNIT_PREFIX } from "@const/pageResponse.constants";
import { Color } from "@const/color.constants";
import { MenuLink } from "@dto/menuResponse.dto";
import { IVirtualizationSubsystem } from './common/types';

export const xenserver: ITechnologyHwType<IVirtualizationSubsystem> = {
  label: 'XenServer',
  subsystems: {
    pool: {
      label: 'Pool',
      excludedTools: {
        all: true
      }
    },
    host: {
      label: 'Host',
      customLinks: true,
      aliases: true,
      prediction: {
        trendLevel: 'node',
        cpu: {
          metric: 'cpu_utilization_cores',
          maxMetric: 'cpu_cores',
        },
      },
      configuration: {
        ip_address: {
          label: 'IP Address',
        },
        memory_actual: {
          label: 'Memory',
          unit: UNIT.bytes,
          defaultPrefix: UNIT_PREFIX.gibi,
          decimal: 0,
          detection: true,
        },
        cpu_count: {
          label: 'CPU',
          decimal: 0,
          detection: true,
        },
        socket_count: {
          label: 'Socket',
          decimal: 0,
          detection: true,
        },
        cpu_model: {
          label: 'CPU Model',
          detection: true,
        },
        xen_version: {
          label: 'XenServer Version',
          detection: true,
        },
      },
      metrics: {
        cpu_cores: {
          ...metricTypes.cpu_core,
          longLabel: 'CPU Cores',
          label: 'Cores',
          unit: UNIT.cpu_core,
          metric: "cpu_cores"
        },
        cpu_utilization_cores: {
          ...metricTypes.cpu_core,
          metric: 'cpu_utilization_cores',
          longLabel: 'CPU Usage',
          label: 'Usage',
        },
        cpu_utilization_percent: {
          ...metricTypes.percent,
          metric: 'cpu_utilization_percent',
          label: 'Usage',
          longLabel: 'CPU Usage %',
        },
        memory_free: {
          ...metricTypes.memory,
          metric: 'memory_free',
          longLabel: 'Memory Free',
          label: 'Free'
        },
        memory_used: {
          ...metricTypes.memory,
          metric: 'memory_used',
          longLabel: 'Memory Used',
          label: 'Used',
        },
        memory_total: {
          ...metricTypes.memory,
          metric: 'memory_total',
          longLabel: 'Memory Total',
          label: 'Total',
        },
        memory_used_percent: {
          ...metricTypes.percent,
          metric: 'memory_used_percent',
          label: 'Used',
          longLabel: 'Memory Used %',
        },
        netin: {
          ...metricTypes.throughput,
          metric: 'netin',
          label: 'In',
          longLabel: 'LAN In'
        },
        netout: {
          ...metricTypes.throughput,
          metric: 'netout',
          label: 'Out',
          longLabel: 'LAN Out'
        },
      },
      template: {
        inheritFromSummary: true
      },
      overview: {
        sections: {
          configuration: {
            'System': {
              keys: ['ip_address', 'cpu_count', 'socket_count', 'memory_actual', 'xen_version']
            }
          },
        },
        graphs: [
          {
            label: 'CPU',
            partialMetrics: [{
              metric: 'cpu_utilization_cores',
              type: 'line',
              stacked: false,
              color: Color.palette.redDark
            }, {
              metric: 'cpu_cores',
              type: 'line',
              stacked: false,
              color: Color.palette.black
            }],
          },
          {
            label: 'CPU %',
            partialMetrics: [{
              metric: 'cpu_utilization_percent',
              type: 'line',
              stacked: false,
              color: Color.palette.redDark
            }],
          },
          {
            label: 'Memory %',
            partialMetrics: [{
              metric: 'memory_used_percent',
              type: 'line',
              stacked: false,
              color: Color.palette.redDark
            }],
          },
          {
            label: 'Memory',
            partialMetrics: [{
              metric: 'memory_used',
              type: 'area',
              stacked: true,
              color: Color.palette.red,
              order: 0
            }, {
              metric: 'memory_free',
              type: 'area',
              stacked: true,
              color: Color.palette.green,
              order: 1,
            }, {
              metric: 'memory_total',
              type: 'line',
              stacked: false,
              color: Color.metric.total,
              order: 2
            }],
          },
          {
            label: 'LAN',
            partialMetrics: [{
              metric: 'netin',
              type: 'line',
              stacked: false,
              order: -1,
              color: Color.metric.read
            }, {
              metric: 'netout',
              type: 'line',
              stacked: false,
              order: 1,
              color: Color.metric.write,
            }],
          },
        ],
        configurationTable: {
          label: 'VM Configuration',
          subsystem: 'vm',
          properties: ['power_state_vm', 'vcpu_number', 'memory_actual', 'os']
        },
        performanceTable: {
          label: 'VM Utilization (for selected time period on the top right)',
          subsystem: 'vm',
          metrics: ['cpu_utilization_percent', 'cpu_utilization_cores', 'memory_used', 'memory_internal_free', 'netin', 'netout'],
        }
      },
      heatmap: [{
        label: 'CPU',
        key: 'cpu_utilization_percent',
        percent: 'cpu_utilization_percent'
      },
      {
        label: 'Memory',
        key: 'memory_used',
        total: 'memory_total',
        free: 'memory_free'
      }],

    },
    vm: {
      label: 'VM',
      aliases: true,
      customLinks: true,
      prediction: {
        trendLevel: 'vm',
        cpu: {
          metric: 'cpu_utilization_cores',
          maxMetric: 'cpu_cores',
        },
      },
      configuration: {
        power_state_vm: {
          label: 'Power State',
          detection: true,
        },
        ip_address: {
          label: 'IP Address',
        },
        memory_actual: {
          label: 'Memory',
          unit: UNIT.bytes,
          defaultPrefix: UNIT_PREFIX.gibi,
          decimal: 0,
          detection: true,
        },
        vcpu_number: {
          label: 'vCPU',
          decimal: 0,
          detection: true,
        },
        vcpu_at_startup: {
          label: 'vCPU at startup',
          decimal: 0,
          detection: true,
        },
        vcpu_max: {
          label: 'vCPU max',
          //unit: UNIT.bytes,
          //defaultPrefix: UNIT_PREFIX.gibi,
          decimal: 0,
          detection: true,
        },
        os: {
          label: 'OS',
          detection: true,
        },
      },
      metrics: {
        cpu_cores: {
          ...metricTypes.cpu_core,
          metric: 'cpu_cores',
          longLabel: 'CPU Cores',
          label: 'Cores',
        },
        cpu_utilization_cores: {
          /* ...metricTypes.cpu_core,
          metric: 'cpu_utilization_cores',
          label: 'CPU',
          longLabel: 'CPU Utilization', */
          ...metricTypes.cpu_core,
          metric: 'cpu_utilization_cores',
          longLabel: 'CPU Usage',
          label: 'Usage',
        },
        cpu_utilization_percent: {
          ...metricTypes.percent,
          metric: 'cpu_utilization_percent',
          label: 'Usage',
          longLabel: 'CPU Usage %',
        },
        /* memory_used: {
          ...metricTypes.memory,
          metric: 'memory_used',
          label: 'Used',
          longLabel: 'Memory Used',
        },
        memory_internal_free: {
          ...metricTypes.memory,
          metric: 'memory_internal_free',
          label: 'Free',
          longLabel: 'Memory Free',
        },
        memory: {
          ...metricTypes.memory,
          metric: 'memory',
          label: 'Total',
          longLabel: 'Memory Total',
        }, */
        memory_internal_free: {
          ...metricTypes.memory,
          metric: 'memory_internal_free',
          longLabel: 'Memory Free',
          label: 'Free',
        },
        memory: {
          ...metricTypes.memory,
          metric: 'memory',
          longLabel: 'Memory Total',
          label: 'Total',
        },
        memory_used: {
          ...metricTypes.memory,
          metric: 'memory_used',
          longLabel: 'Memory Used',
          label: 'Used',
        },
        memory_used_percent: {
          ...metricTypes.percent,
          metric: 'memory_used_percent',
          label: 'Used',
          longLabel: 'Memory Used %',
        },
        vbd_read: {
          ...metricTypes.throughput,
          metric: 'vbd_read',
          label: 'Read',
        },
        vbd_write: {
          ...metricTypes.throughput,
          metric: 'vbd_write',
          label: 'Write',
        },
        vbd_iops_read: {
          ...metricTypes.iops,
          metric: 'vbd_iops_read',
          label: 'Read',
          longLabel: 'IOPS Read',
        },
        vbd_iops_write: {
          ...metricTypes.iops,
          metric: 'vbd_iops_write',
          label: 'Write',
          longLabel: 'IOPS Write',
        },
        vbd_read_latency: {
          ...metricTypes.latency,
          metric: 'vbd_read_latency',
          label: 'Read',
          longLabel: 'Read Latency',
        },
        vbd_write_latency: {
          ...metricTypes.latency,
          metric: 'vbd_write_latency',
          label: 'Write',
          longLabel: 'Write Latency',
        },
        vbd_iowait: {
          ...metricTypes.latency,
          metric: 'vbd_iowait',
          label: 'IO Wait',
          longLabel: 'IO Wait',
        },
        netin: {
          ...metricTypes.throughput,
          metric: 'netin',
          label: 'In',
          longLabel: 'LAN In'
        },
        netout: {
          ...metricTypes.throughput,
          metric: 'netout',
          label: 'Out',
          longLabel: 'LAN Out'
        },
      },
      template: {
        inheritFromSummary: true
      },
      overview: {
        sections: {
          configuration: {
            'System': {
              keys: ['power_state_vm', 'vcpu_number', 'vcpu_max', 'memory_actual', 'os']
            }
          },
        },
        graphs: [
          {
            label: 'CPU',
            partialMetrics: [{
              metric: 'cpu_utilization_cores',
              type: 'line',
              stacked: false,
              color: Color.palette.redDark
            }, {
              metric: 'cpu_cores',
              type: 'line',
              stacked: false,
              color: Color.palette.black
            }],
          },
          {
            label: 'CPU %',
            partialMetrics: [{
              metric: 'cpu_utilization_percent',
              type: 'line',
              stacked: false,
              color: Color.palette.redDark
            }],
          },
          {
            label: 'Memory',
            partialMetrics: [{
              metric: 'memory_used',
              type: 'area',
              stacked: true,
              color: Color.palette.red,
              order: 0
            }, {
              metric: 'memory_internal_free',
              type: 'area',
              stacked: true,
              color: Color.palette.green,
              order: 1,
            }, {
              metric: 'memory',
              type: 'line',
              stacked: false,
              color: Color.metric.total,
              order: 2
            }],
          },
          {
            label: 'Data',
            partialMetrics: [{
              metric: 'vbd_read',
              type: 'line',
              stacked: false,
              order: -1,
              color: Color.metric.read
            }, {
              metric: 'vbd_write',
              type: 'line',
              stacked: false,
              order: 1,
              color: Color.metric.write
            }],
          },
          {
            label: 'IO',
            partialMetrics: [{
              metric: 'vbd_iops_read',
              type: 'line',
              stacked: false,
              order: -1,
              color: Color.metric.read
            }, {
              metric: 'vbd_iops_write',
              type: 'line',
              stacked: false,
              order: 1,
              color: Color.metric.write
            }],
          },
          {
            label: 'Latency',
            partialMetrics: [{
              metric: 'vbd_read_latency',
              type: 'line',
              stacked: false,
              order: -1,
              color: Color.metric.read
            }, {
              metric: 'vbd_write_latency',
              type: 'line',
              stacked: false,
              order: 1,
              color: Color.metric.write
            }],
          },
          {
            label: 'LAN',
            partialMetrics: [{
              metric: 'netin',
              type: 'line',
              stacked: false,
              order: -1,
              color: Color.metric.read
            }, {
              metric: 'netout',
              type: 'line',
              stacked: false,
              order: 1,
              color: Color.metric.write
            }],
          },
        ]
      },
      top: {
        'CPU': ['cpu_utilization_percent'],
        'Memory': ['memory_used'],
        'Data': ['vbd_read', 'vbd_write'],
        'IO': ['vbd_iops_read', 'vbd_iops_write'],
        'LAN': ['netin', 'netout']
      },
      heatmap: [{
        label: 'CPU',
        key: 'cpu_utilization_percent',
        percent: 'cpu_utilization_percent'
      },
      {
        label: 'Memory',
        key: 'memory_used',
        total: 'memory',
        free: 'memory_internal_free'
      }],
    },
    storage: {
      label: 'Storage',
      configuration: {
        type: {
          label: 'Type',
        },
        physical_utilisation: {
          label: 'Physical Usage',
          unit: UNIT.bytes,
          defaultPrefix: UNIT_PREFIX.gibi,
          decimal: 0,
          detection: true,
        },
        physical_size: {
          label: 'Physical Size',
          unit: UNIT.bytes,
          defaultPrefix: UNIT_PREFIX.gibi,
          decimal: 0,
          detection: true,
        },
        virtual_allocation: {
          label: 'Virtual Allocation',
          unit: UNIT.bytes,
          defaultPrefix: UNIT_PREFIX.gibi,
          decimal: 0,
          detection: true,
        },
        shared: {
          label: 'Shared',
        },
        scsi_id: {
          label: 'Volume ID (SCSIid)',
        },
      },
      prediction: {
        capacity: {
          free: 'physical_capacity_free',
          used: 'physical_capacity_used',
          total: 'physical_capacity_total',
          tabName: 'Capacity %'
        },
      },
      metrics: {
        read: {
          ...metricTypes.throughput,
          metric: 'read',
          label: 'Read',
        },
        write: {
          ...metricTypes.throughput,
          metric: 'write',
          label: 'Write',
        },
        iops_read: {
          ...metricTypes.iops,
          metric: 'iops_read',
          label: 'Read',
          longLabel: 'IOPS Read'
        },
        iops_write: {
          ...metricTypes.iops,
          metric: 'iops_write',
          label: 'Write',
          longLabel: 'IOPS Write'
        },
        read_latency: {
          ...metricTypes.latency,
          metric: 'read_latency',
          label: 'Read',
          longLabel: 'Read Latency',
        },
        write_latency: {
          ...metricTypes.latency,
          metric: 'write_latency',
          label: 'Write',
          longLabel: 'Write Latency',
        },
        physical_capacity_total: {
          ...metricTypes.capacity,
          metric: 'physical_capacity_total',
          label: 'Total',
          longLabel: 'Physical Capacity Total',
        },
        physical_capacity_used: {
          ...metricTypes.capacity,
          metric: 'physical_capacity_used',
          label: 'Used',
          longLabel: 'Physical Capacity Used',
        },
        physical_capacity_free: {
          ...metricTypes.capacity,
          metric: 'physical_capacity_free',
          label: 'Free',
          longLabel: 'Physical Capacity Free',
        },
        physical_capacity_used_percent: {
          ...metricTypes.percent,
          metric: 'physical_capacity_used_percent',
          label: 'Used %',
          longLabel: 'Physical Capacity Used %',
        },
      }
    },
    volume: {
      excludedTools: {
        all: true
      },
      label: 'Volume',
      configuration: {
        virtual_size: {
          label: 'Virtual Size',
          unit: UNIT.bytes,
          defaultPrefix: UNIT_PREFIX.gibi,
          decimal: 0,
          detection: true,
        },
        physical_utilisation: {
          label: 'Physical Usage',
          unit: UNIT.bytes,
          defaultPrefix: UNIT_PREFIX.gibi,
          decimal: 0,
          detection: true,
        },
        sharable: {
          label: 'Sharable',
        },
        read_only: {
          label: 'Read Only',
        },
      },
    },
    lan: {
      label: 'LAN',
      excludedTools: {
        all: true
      },
      configuration: {
        mac_address: {
          label: 'MAC Address',
        },
        ip_address: {
          label: 'IP Address',
        },
        netmask: {
          label: 'Netmask',
        },
        gateway: {
          label: 'Gateway',
        },
        dns: {
          label: 'DNS',
        },
        ip_configuration_mode: {
          label: 'IP Mode',
        },
        vlan_id: {
          label: 'VLAN ID',
          type: 'string',
        },
        mtu: {
          label: 'MTU',
          unit: UNIT.bytes,
          decimal: 0,
        },
        speed: {
          label: 'Speed',
          ...metricTypes.network_speed,
          decimal: 0,
        },
        duplex: {
          label: 'Duplex',
        },
        carrier: {
          label: 'Carrier',
        },
        nic_type: {
          label: 'Type',
        },
        management: {
          label: 'Management',
        },
        attached: {
          label: 'Attached',
        },
        device_name: {
          label: 'Device',
        },
        vendor_name: {
          label: 'Vendor',
        },
      },
      metrics: {
        netin: {
          ...metricTypes.throughput,
          metric: 'netin',
          label: 'In',
          longLabel: 'LAN In'
        },
        netout: {
          ...metricTypes.throughput,
          metric: 'netout',
          label: 'Out',
          longLabel: 'LAN Out'
        },
      }
    },
  },
  topology: {
    isRootLevel: true,
    menuItem: new MenuLink('XenServer', 'xenserver' + '/topology', 'topology'),
    topologies: {
      'xenserver-topology': {
        label: 'VM - Storage',
        subsystems: ['vm', 'storage']
      },
    },
  }
};
