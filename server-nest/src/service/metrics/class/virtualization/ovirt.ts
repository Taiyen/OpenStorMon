import { UNIT } from "@const/subsystemMetricsResponse.constants";
import { ITechnologyHwType } from '../../Classes';
import { metricTypes } from '../../Definitions';
import { UNIT_PREFIX } from "@const/pageResponse.constants";
import { Color } from "@const/color.constants";
import { MenuLink } from "@dto/menuResponse.dto";
import { IVirtualizationSubsystem } from './common/types';

export const ovirt: ITechnologyHwType<IVirtualizationSubsystem> = {
  label: 'oVirt',
  order: 15,
  topology: {
    isRootLevel: true,
    menuItem: new MenuLink('oVirt', 'ovirt' + '/topology', 'topology'),
    topologies: {
      'storage-vm-topology': {
        label: 'VM - Storage',
        subsystems: ['datacenter', 'cluster', 'vm', 'storage_domain', 'disk']
      },
      'ovirt-vm-disk-topology': {
        label: 'VM - Disk - Storage Domain - Storage',
        subsystems: ['datacenter', 'cluster', 'vm', 'storage_domain', 'disk']
      },
      'ovirt-host-storage-topology': {
        label: 'Storage Domain - Host - Storage',
        subsystems: ['datacenter', 'cluster', 'host', 'storage_domain']
      },
      'ovirt-storagedomain-topology': {
        label: 'Storage Domain - Storage',
        subsystems: ['datacenter', 'cluster', 'storage_domain']
      }
    },
  },
  subsystems: {
    datacenter: {
      label: 'Datacenter',
      excludedTools: {
        all: true
      },
    },
    cluster: {
      customLinks: true,
      label: 'Cluster',
      excludedTools: {
        all: true
      },
    },
    host: {
      label: 'Host',
      customLinks: true,
      prediction: {
        trendLevel: 'node',
        cpu: {
          metric: 'cpu_utilization_cores',
          maxMetric: 'cpu_cores',
        },
      },
      heatmap: [{
        label: 'CPU',
        key: 'cpu_utilization_percent',
        percent: 'cpu_utilization_percent'
      }, {
        label: 'Memory',
        key: 'mem_percent',
        percent: 'mem_percent'
      }],
      template: {
        inheritFromSummary: true
      },
      overview: {
        sections: {
          configuration: {
            'System': { keys: ['host_os', 'kernel_version', 'kvm_version', 'hardware_product_name', 'hardware_serial_number'] },
            'CPU': { keys: ['cpu_model', 'cpu_speed', 'number_of_cores', 'number_of_sockets', 'threads_per_core'] },
            'Memory': { keys: ['memory_size', 'swap_size'] },
            'Network': { keys: ['fqdn_or_ip'] },
          },
          healthStatus: true
        },
        graphs: [
          {
            label: "CPU",
            partialMetrics: [
              {
                metric: 'cpu_cores',
                type: 'line',
                stacked: false,
                color: Color.palette.black
              },
              {
                metric: 'cpu_utilization_cores',
                type: 'line',
                stacked: false,
                color: Color.palette.redDark
              },
            ]
          },
          {
            label: "CPU %",
            partialMetrics: [
              {
                metric: 'cpu_utilization_percent',
                type: 'line',
                stacked: false,
                color: Color.palette.redDark
              }
            ]
          },
          {
            label: "VM CPU",
            childSubsystem: 'vm',
            partialMetrics: [{
              metric: 'cpu_utilization_cores',
              type: 'area',
              stacked: true,
            }]
          },
          {
            label: "CPU max",
            partialMetrics: [
              {
                metric: 'cpu_cores',
                type: 'line',
                stacked: false,
                color: Color.palette.black
              },
              {
                metric: 'cpu_utilization_cores_max',
                type: 'line',
                stacked: false,
                color: Color.palette.redDark
              }
            ]
          },
          {
            label: "CPU % max",
            partialMetrics: [{
              metric: 'cpu_utilization_percent_max',
              type: 'line',
              stacked: false,
              color: Color.palette.redDark
            }]
          },
          {
            label: "VM CPU %",
            childSubsystem: 'vm',
            partialMetrics: [{
              metric: 'cpu_utilization_percent',
              type: 'line',
              stacked: false,
            }]
          },
          {
            label: "Memory",
            partialMetrics: [
              {
                metric: 'used_mem',
                type: 'line',
                stacked: true,
                color: Color.palette.red,
                order: 0,
              },
              {
                metric: 'free_mem',
                type: 'line',
                stacked: true,
                color: Color.palette.green,
                order: 1,
              }
            ]
          },
          {
            label: "VM Memory Used",
            childSubsystem: 'vm',
            partialMetrics: [{
              metric: 'used_mem',
              type: 'area',
              stacked: true,
            }]
          },
          {
            label: "VM Memory Free",
            childSubsystem: 'vm',
            partialMetrics: [{
              metric: 'free_mem',
              type: 'area',
              stacked: true,
            }]
          },
        ],
      },
      metrics: {
        cpu_utilization_percent: {
          ...metricTypes.cpu_percent,
          metric: 'cpu_utilization_percent',
          longLabel: 'CPU %',
          label: 'CPU %',
        },
        cpu_utilization_cores: {
          ...metricTypes.cpu_core,
          metric: 'cpu_utilization_cores',
          longLabel: 'CPU usage',
          label: 'Usage',
        },
        cpu_utilization_cores_max: {
          ...metricTypes.cpu_core,
          metric: 'cpu_utilization_cores_max',
          longLabel: 'CPU usage (Peak)',
          label: 'Usage (Peak)',
        },
        cpu_utilization_percent_max: {
          ...metricTypes.cpu_percent,
          metric: 'cpu_utilization_percent_max',
          label: 'CPU (Peak)',
          longLabel: 'CPU % (Peak)',
        },
        user_cpu_utilization_percent: {
          ...metricTypes.cpu_percent,
          metric: 'user_cpu_utilization_percent',
          longLabel: 'CPU user',
          label: 'User',
        },
        system_cpu_utilization_percent: {
          ...metricTypes.cpu_percent,
          metric: 'system_cpu_utilization_percent',
          longLabel: 'CPU system',
          label: 'System',
        },
        ksm_cpu_utilization_percent: {
          ...metricTypes.cpu_percent,
          metric: 'ksm_cpu_utilization_percent',
          longLabel: 'CPU KSM',
          label: 'KSM',
        },
        cpu_load: {
          ...metricTypes.cpu_percent,
          metric: 'cpu_load',
          longLabel: 'CPU load',
          label: 'Load',
        },
        totals_vms_vcpus: {
          ...metricTypes.cpu_core,
          metric: 'totals_vms_vcpus',
          longLabel: 'Total VM vCPU',
          label: 'VM vCPU',
        },
        cpu_cores: {
          ...metricTypes.cpu_core,
          metric: 'cpu_cores',
          longLabel: 'CPU total',
          label: 'Total',
        },
        mem_percent: {
          ...metricTypes.percent,
          metric: 'mem_percent',
          longLabel: 'Memory Used %',
          label: 'Used %',
        },
        used_mem: {
          ...metricTypes.memory,
          metric: 'used_mem',
          longLabel: 'Memory used',
          label: 'Used',
        },
        free_mem: {
          ...metricTypes.memory,
          metric: 'free_mem',
          longLabel: 'Memory free',
          label: 'Free',
        },
        ksm_mem: {
          ...metricTypes.memory,
          metric: 'ksm_mem',
          longLabel: 'Memory KSM',
          label: 'KSM',
        },
        used_swap: {
          ...metricTypes.memory,
          metric: 'used_swap',
          longLabel: 'Swap used',
          label: 'Swap used',
        },
        active_vms: {
          ...metricTypes.load,
          metric: 'active_vms',
          longLabel: 'Active VMs',
          label: 'Active VMs',
          defaultPrecision: 0,
        }
      },
      configuration: {
        fqdn_or_ip: {
          label: 'Hostname/IP'
        },
        memory_size: {
          label: 'Memory',
          unit: UNIT.bytes,
          defaultPrefix: UNIT_PREFIX.gibi,
          decimal: 1,
          detection: true
        },
        swap_size: {
          label: 'Swap',
          unit: UNIT.bytes,
          defaultPrefix: UNIT_PREFIX.gibi,
          decimal: 1,
          detection: true
        },
        cpu_model: {
          label: 'CPU model'
        },
        cpu_speed: {
          label: 'CPU speed',
          wrappedLabel: 'CPU\nspeed',
          unit: UNIT.hertz,
          defaultPrefix: UNIT_PREFIX.mega,
          decimal: 0
        },
        number_of_cores: {
          label: 'Number of cores',
          wrappedLabel: 'Number of\ncores',
          decimal: 1
        },
        number_of_sockets: {
          label: 'Number of sockets',
          wrappedLabel: 'Number of\nsockets',
          decimal: 1
        },
        host_os: {
          label: 'OS',
          detection: true
        },
        kernel_version: {
          label: 'Kernel version',
          detection: true
        },
        kvm_version: {
          label: 'KVM version',
          detection: true
        },
        threads_per_core: {
          label: 'Threads per core',
          wrappedLabel: 'Threads\nper core',
        },
        hardware_product_name: {
          label: 'Hardware product name'
        },
        hardware_serial_number: {
          label: 'Hardware serial number'
        },
        spm: {
          label: 'SPM'
        },
        iscsi_initiator: {
          label: 'iSCSI initiator'
        },
        lun_count: {
          label: 'LUNs seen',
          wrappedLabel: 'LUNs\nseen'
        },
        lun_paths_min: {
          label: 'Min LUN paths',
          wrappedLabel: 'Min LUN\npaths',
          // a dropping path count is the point of collecting this
          detection: true
        }
      },
      excluded: {
        all: [
          'totals_vms_vcpus'
        ],
        reporter: [
          'cpu_utilization_cores_max',
          'cpu_utilization_percent_max',
        ],
        alerting: [
          'cpu_utilization_cores_max',
          'cpu_utilization_percent_max',
        ],
        customGroup: [
          'cpu_utilization_cores_max',
          'cpu_utilization_percent_max',
        ]
      }
    },
    host_nic: {
      label: 'Host NIC',
      excludedTools: {
        customGroup: true
      },
      metrics: {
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
        network_received_percent: {
          ...metricTypes.percent,
          metric: 'network_received_percent',
          longLabel: 'LAN In utilization',
          label: 'In %',
        },
        network_transmitted_percent: {
          ...metricTypes.percent,
          metric: 'network_transmitted_percent',
          longLabel: 'LAN Out utilization',
          label: 'Out %',
        },
        network_received_dropped: {
          ...metricTypes.packets_per_second,
          metric: 'network_received_dropped',
          longLabel: 'LAN In dropped',
          label: 'In drop',
        },
        network_transmitted_dropped: {
          ...metricTypes.packets_per_second,
          metric: 'network_transmitted_dropped',
          longLabel: 'LAN Out dropped',
          label: 'Out drop',
        },
      }
    },
    vm: {
      label: 'VM',
      customLinks: true,
      pingable: true,
      aliases: true,
      prediction: {
        trendLevel: 'vm',
        cpu: {
          metric: 'cpu_utilization_cores',
          maxMetric: 'cpu_cores',
        },
      },
      top: {
        'CPU': ['cpu_utilization_cores', 'cpu_utilization_percent'],
        'Memory': ['used_mem'],
      },
      advisor: {
        metrics: ['mem_percent', 'pgs1', 'pgs2', 'cpu_utilization_cores_max', 'cpu_utilization_cores', 'mem_util', 'cpu_wait', 'pgs4'],
        summedMetrics:
        {
          pagingRate: ['pgs1', 'pgs2'], // these metrics must also be in metrics otherwise the whole generation fails
        },
      },
      heatmap: [{
        label: 'CPU',
        key: 'cpu_utilization_percent',
        percent: 'cpu_utilization_percent'
      }, {
        label: 'Memory',
        key: 'mem_percent',
        percent: 'mem_percent'
      }],
      template: {
        inheritFromSummary: true
      },
      overview: {
        sections: {
          configuration: {
            'System': { keys: ['power_state', 'status', 'operating_system', 'vm_type', 'cpu_per_socket', 'number_of_sockets', 'memory_size'] },
          },
          healthStatus: true
        }, graphs: [{
          label: 'CPU',
          partialMetrics: [{
            metric: 'cpu_cores',
            type: 'line',
            stacked: false,
            color: Color.palette.black,
          }, {
            metric: 'cpu_utilization_cores',
            type: 'line',
            stacked: false,
            color: Color.palette.redDark,
          }],
        },
        {
          label: 'CPU max',
          partialMetrics: [{
            metric: 'cpu_cores',
            type: 'line',
            stacked: false,
            color: Color.palette.black,
          }, {
            metric: 'cpu_utilization_cores_max',
            type: 'line',
            stacked: false,
            color: Color.palette.redDark,
          }],
        },
        {
          label: 'CPU %',
          partialMetrics: [{
            metric: 'cpu_utilization_percent',
            type: 'line',
            stacked: false,
            color: Color.palette.redDark,
          }],
        },
        {
          label: 'CPU % max',
          partialMetrics: [{
            metric: 'cpu_utilization_percent_max',
            type: 'line',
            stacked: false,
            color: Color.palette.redDark,
          }],
        },
        {
          label: 'Memory',
          partialMetrics: [
            {
              metric: 'free_mem',
              type: 'area',
              stacked: true,
              color: Color.palette.green,
              order: 3,
            },
            {
              metric: 'buffered_mem',
              type: 'area',
              stacked: true,
              color: Color.palette.blue,
              order: 2,
            },
            {
              metric: 'cached_mem',
              type: 'area',
              stacked: true,
              color: Color.palette.orange,
              order: 1,
            },
            {
              metric: 'used_mem',
              type: 'area',
              stacked: true,
              color: Color.palette.red,
              order: 0,
            },
          ],
        },
        {
          label: 'LAN',
          partialMetrics: [{
            metric: 'network_received',
            type: 'line',
            stacked: true
          }, {
            metric: 'network_transmitted',
            type: 'line',
            stacked: true
          }],
          childSubsystem: 'vm_nic',
        },
        {
          label: 'IO',
          partialMetrics: [{
            metric: 'disk_read_iops',
            type: 'area',
            stacked: true,
            order: -1
          }, {
            metric: 'disk_write_iops',
            type: 'area',
            stacked: true,
            order: 1
          }],
          childSubsystem: 'disk',
        },
        {
          label: 'Data',
          partialMetrics: [{
            metric: 'disk_read',
            type: 'area',
            stacked: true,
            order: -1
          }, {
            metric: 'disk_write',
            type: 'area',
            stacked: true,
            order: 1
          }],
          childSubsystem: 'disk',
        },
        {
          label: 'Latency',
          partialMetrics: [{
            metric: 'disk_read_latency',
            type: 'line',
            stacked: false
          }, {
            metric: 'disk_write_latency',
            type: 'line',
            stacked: false
          }],
          childSubsystem: 'disk',
        },
        ],

      },
      metrics: {
        cpu_utilization_percent: {
          ...metricTypes.cpu_percent,
          metric: 'cpu_utilization_percent',
          longLabel: 'CPU %',
          label: 'CPU %',
        },
        cpu_utilization_cores: {
          ...metricTypes.cpu_core,
          metric: 'cpu_utilization_cores',
          longLabel: 'CPU usage',
          label: 'Usage',
        },
        cpu_utilization_cores_max: {
          ...metricTypes.cpu_core,
          metric: 'cpu_utilization_cores_max',
          longLabel: 'CPU usage (Peak)',
          label: 'Usage (Peak)',
        },
        cpu_utilization_percent_max: {
          ...metricTypes.cpu_percent,
          metric: 'cpu_utilization_percent_max',
          label: 'CPU (Peak)',
          longLabel: 'CPU % (Peak)',
        },
        user_cpu_utilization_percent: {
          ...metricTypes.cpu_percent,
          metric: 'user_cpu_utilization_percent',
          longLabel: 'CPU user',
          label: 'User',
        },
        system_cpu_utilization_percent: {
          ...metricTypes.cpu_percent,
          metric: 'system_cpu_utilization_percent',
          longLabel: 'CPU System',
          label: 'System',
        },
        cpu_cores: {
          ...metricTypes.cpu_core,
          metric: 'cpu_cores',
          longLabel: 'CPU total',
          label: 'Total',
        },
        mem_percent: {
          ...metricTypes.percent,
          metric: 'mem_percent',
          label: 'Used %',
          longLabel: 'Memory Used %',
        },
        used_mem: {
          ...metricTypes.memory,
          metric: 'used_mem',
          longLabel: 'Memory used',
          label: 'Used',
        },
        free_mem: {
          ...metricTypes.memory,
          metric: 'free_mem',
          longLabel: 'Memory free',
          label: 'Free',
        },
        buffered_mem: {
          ...metricTypes.memory,
          metric: 'buffered_mem',
          longLabel: 'Memory buffered',
          label: 'Buffered',
        },
        cached_mem: {
          ...metricTypes.memory,
          metric: 'cached_mem',
          longLabel: 'Memory cached',
          label: 'Cached',
        },
      },
      configuration: {
        power_state: {
          label: 'Power State',
          detection: true
        },
        status: {
          label: 'Status',
          detection: true
        },
        vm_type: {
          label: 'VM type'
        },
        memory_size: {
          label: 'Memory',
          unit: UNIT.bytes,
          defaultPrefix: UNIT_PREFIX.gibi,
          detection: true
        },
        cpu_per_socket: {
          label: 'CPU per socket',
          detection: true
        },
        number_of_sockets: {
          label: 'Number of sockets',
          detection: true
        },
        operating_system: {
          label: 'OS',
          detection: true
        },
        ip_address: {
          label: 'IP address',
          detection: true
        },
        high_availability: {
          label: 'HA'
        },
        stateless: {
          label: 'Stateless'
        },
        template_name: {
          label: 'Template',
          detection: true
        },
        time_zone: {
          label: 'Time zone'
        },
        vm_pool_name: {
          label: 'VM pool'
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
          'cpu_utilization_percent_max',
          'cpu_cores'
        ]
      }
    },
    vm_nic: {
      label: 'VM NIC',
      excludedTools: {
        customGroup: true
      },
      metrics: {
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
        network_received_percent: {
          ...metricTypes.percent,
          metric: 'network_received_percent',
          longLabel: 'LAN In utilization',
          label: 'In %',
        },
        network_transmitted_percent: {
          ...metricTypes.percent,
          metric: 'network_transmitted_percent',
          longLabel: 'LAN Out utilization',
          label: 'Out %',
        },
        network_received_dropped: {
          ...metricTypes.packets_per_second,
          metric: 'network_received_dropped',
          longLabel: 'LAN In dropped',
          label: 'In drop',
        },
        network_transmitted_dropped: {
          ...metricTypes.packets_per_second,
          metric: 'network_transmitted_dropped',
          longLabel: 'LAN Out dropped',
          label: 'Out drop',
        },
      }
    },
    disk: {
      label: 'Disk',
      metrics: {
        disk_write: {
          ...metricTypes.throughput,
          metric: 'disk_write',
          longLabel: 'Disk write',
          label: 'Write',
        },
        disk_read: {
          ...metricTypes.throughput,
          metric: 'disk_read',
          longLabel: 'Disk read',
          label: 'Read',
        },
        disk_write_iops: {
          ...metricTypes.iops,
          metric: 'disk_write_iops',
          longLabel: 'Disk write IOPS',
          label: 'Write IOPS',
        },
        disk_read_iops: {
          ...metricTypes.iops,
          metric: 'disk_read_iops',
          longLabel: 'Disk read IOPS',
          label: 'Read IOPS',
        },
        disk_write_latency: {
          ...metricTypes.latency,
          metric: 'disk_write_latency',
          longLabel: 'Disk write latency',
          label: 'Write latency',
        },
        disk_read_latency: {
          ...metricTypes.latency,
          metric: 'disk_read_latency',
          longLabel: 'Disk read latency',
          label: 'Read latency',
        },
        size: {
          ...metricTypes.capacity,
          metric: 'size',
          longLabel: 'Capacity used',
          label: 'Used',
        },
        capacity_total: {
          ...metricTypes.capacity,
          metric: 'capacity_total',
          longLabel: 'Capacity total',
          label: 'Total',
        },
        capacity_free: {
          ...metricTypes.capacity,
          metric: 'capacity_free',
          longLabel: 'Capacity free',
          label: 'Free',
        },
        capacity_used_percent: {
          ...metricTypes.percent,
          metric: 'capacity_used_percent',
          longLabel: 'Capacity used %',
          label: 'Used %',
        },
      },
      configuration: {
        vm_disk_size: {
          label: 'Size',
          unit: UNIT.bytes,
          defaultPrefix: UNIT_PREFIX.gibi,
          detection: true
        },
        vm_disk_format: {
          label: 'Format',
          detection: true
        },
        is_shared: {
          label: 'Shared'
        }
      }
    },
    storage_domain: {
      label: 'Storage domain',
      metrics: {
        used: {
          ...metricTypes.capacity,
          metric: 'used',
          longLabel: 'Capacity used',
          label: 'Used',
        },
        total: {
          ...metricTypes.capacity,
          metric: 'total',
          longLabel: 'Capacity total',
          label: 'Total',
        },
        capacity_free: {
          ...metricTypes.capacity,
          metric: 'capacity_free',
          longLabel: 'Capacity free',
          label: 'Free',
        },
        capacity_used_percent: {
          ...metricTypes.percent,
          metric: 'capacity_used_percent',
          longLabel: 'Capacity used %',
          label: 'Used %',
        },
      },
      configuration: {
        free_disk_size: {
          label: 'Free',
          unit: UNIT.bytes,
          defaultPrefix: UNIT_PREFIX.gibi
        },
        used_disk_size: {
          label: 'Used',
          unit: UNIT.bytes,
          defaultPrefix: UNIT_PREFIX.gibi
        },
        total_disk_size: {
          label: 'Size',
          unit: UNIT.bytes,
          defaultPrefix: UNIT_PREFIX.gibi,
          detection: true
        },
        storage_domain_type: {
          label: 'Type'
        },
        storage_type: {
          label: 'Storage type',
          detection: true
        },
        lun_serial: {
          label: 'LUN serial'
        },
      },
      prediction: {
        capacity: {
          used: 'used',
          total: 'total',
          free: 'capacity_free',
          tabName: 'Disk Capacity %'
        }
      },
    }
  }
};
