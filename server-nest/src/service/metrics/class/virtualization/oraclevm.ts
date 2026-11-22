import { UNIT } from "@const/subsystemMetricsResponse.constants";
import { ITechnologyHwType } from '../../Classes';
import { metricTypes } from '../../Definitions';
import { UNIT_PREFIX } from "@const/pageResponse.constants";
import { IVirtualizationSubsystem } from './common/types';

export const oraclevm: ITechnologyHwType<IVirtualizationSubsystem> = {
  label: 'OracleVM',
  order: 13,
  subsystems: {
    server: {
      pingable: true,
      customLinks: true,
      label: 'Server',
      prediction: {
        trendLevel: 'vm',
        cpu: {
          metric: 'cpu_utilization_percent',
          maxValue: 100,
        },
      },
      heatmap: [{
        label: 'CPU',
        key: 'cpu_utilization_percent',
        percent: 'cpu_utilization_percent'
      }, {
        label: 'Memory',
        key: 'mem_perc',
        percent: 'mem_perc'
      }],
      metrics: {
        cpu_utilization_cores: {
          ...metricTypes.cpu_core,
          metric: 'cpu_utilization_cores',
          label: 'Usage',
          longLabel: 'CPU',
        },
        cpu_utilization_percent: {
          ...metricTypes.percent,
          metric: 'cpu_utilization_percent',
          label: 'Usage',
          longLabel: 'CPU %',
        },
        cpu_utilization_cores_max: {
          ...metricTypes.cpu_core,
          metric: 'cpu_utilization_cores_max',
          longLabel: 'CPU (Peak)',
          label: 'CPU (Peak)',
        },
        cpu_utilization_percent_max: {
          ...metricTypes.cpu_percent,
          metric: 'cpu_utilization_percent_max',
          label: 'CPU (Peak)',
          longLabel: 'CPU % (Peak)',
        },
        cpu_cores: {
          ...metricTypes.cpu_core,
          metric: 'cpu_cores',
          longLabel: 'CPU Total',
          label: 'Total',
        },
        free_mem: {
          ...metricTypes.memory,
          metric: 'free_mem',
          longLabel: 'Memory Free',
          label: 'Free',
        },
        used_mem: {
          ...metricTypes.memory,
          metric: 'used_mem',
          longLabel: 'Memory Used',
          label: 'Used',
        },
        free_swap: {
          ...metricTypes.memory,
          metric: 'free_swap',
          longLabel: 'Memory Swap',
          label: 'Swap',
        },
        total_mem: {
          ...metricTypes.memory,
          metric: 'total_mem',
          longLabel: 'Memory Total',
          label: 'Total',
        },
        mem_perc: {
          ...metricTypes.percent,
          metric: 'mem_perc',
          label: 'Used',
          longLabel: 'Memory Used %',
        },
      },
      configuration: {
        serverpool_name: {
          label: 'Server Pool'
        },
        server_name: {
          label: 'Server'
        },
        hostname: {
          label: 'Hostname'
        },
        ip_address: {
          label: 'Address'
        },
        total_memory: {
          label: 'Total Memory',
          unit: UNIT.bytes,
          defaultPrefix: UNIT_PREFIX.gibi
        },
        cpu_sockets: {
          label: 'Socket count'
        },
        cpu_type: {
          label: 'CPU model'
        },
        hypervisor_type: {
          label: 'Hypervisor type'
        },
        hypervisor_version: {
          label: 'Hypervisor name',
          type: 'string'
        },
        product_name: {
          label: 'Product name'
        },
        bios_version: {
          label: 'Bios version',
          type: 'string',
          detection: true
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
    vm: {
      label: 'VM',
      aliases: true,
      customLinks: true,
      top: {
        'CPU': ['cpu_utilization_percent']
      },
      heatmap: [{
        label: 'CPU',
        key: 'cpu_utilization_percent',
        percent: 'cpu_utilization_percent'
      }],
      metrics: {
        cpu_utilization_cores: {
          ...metricTypes.cpu_core,
          metric: 'cpu_utilization_cores',
          label: 'CPU',
          longLabel: 'CPU',
        },
        cpu_utilization_percent: {
          ...metricTypes.percent,
          metric: 'cpu_utilization_percent',
          label: 'CPU %',
          longLabel: 'CPU %',
        },
        cpu_cores: {
          ...metricTypes.cpu_core,
          metric: 'cpu_cores',
          longLabel: 'CPU Virtual',
          label: 'Virtual',
        },
        cpu_utilization_percent_max: {
          ...metricTypes.cpu_percent,
          metric: 'cpu_utilization_percent_max',
          label: 'CPU % (Peak)',
          longLabel: 'CPU % (Peak)',
        },
        cpu_utilization_cores_max: {
          ...metricTypes.cpu_core,
          metric: 'cpu_utilization_cores_max',
          label: 'Usage (Peak)',
          longLabel: 'CPU (Peak)',
        },
        used_mem: {
          ...metricTypes.memory,
          metric: 'used_mem',
          longLabel: 'Memory Used',
          label: 'Used',
        },
      },
      configuration: {
        serverpool_name: {
          label: 'Server Pool'
        },
        server_name: {
          label: 'Server'
        },
        vm_name: {
          label: 'VM'
        },
        total_memory: {
          label: 'Memory',
          unit: UNIT.bytes,
          defaultPrefix: UNIT_PREFIX.gibi,
          detection: true
        },
        cpu_count: {
          label: 'CPU count',
          detection: true
        },
        os_type: {
          label: 'Operating system',
          detection: true
        },
        domain_type: {
          label: 'Domain type',
          detection: true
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
    server_interface: {
      label: 'Server Interface',
      parent: `server`,
      excludedTools: {
        customGroup: true
      },
      metrics: {
        network_received: {
          ...metricTypes.throughput,
          metric: 'network_received',
          label: 'Read',
        },
        network_transmitted: {
          ...metricTypes.throughput,
          metric: 'network_transmitted',
          label: 'Write',
        },
      }
    },
    server_disk: {
      label: 'Server Disk',
      parent: `server`,
      excludedTools: {
        customGroup: true
      },
      metrics: {
        disk_read: {
          ...metricTypes.throughput,
          metric: 'disk_read',
          label: 'Read',
        },
        disk_write: {
          ...metricTypes.throughput,
          metric: 'disk_write',
          label: 'Write',
        },
      }
    },
    vm_interface: {
      label: 'VM Interface',
      parent: `vm`,
      excludedTools: {
        customGroup: true
      },
      metrics: {
        network_received: {
          ...metricTypes.throughput,
          metric: 'network_received',
          label: 'Read',
        },
        network_transmitted: {
          ...metricTypes.throughput,
          metric: 'network_transmitted',
          label: 'Write',
        },
      }
    },
    vm_disk: {
      label: 'VM Disk',
      parent: `vm`,
      excludedTools: {
        customGroup: true
      },
      metrics: {
        disk_read: {
          ...metricTypes.throughput,
          metric: 'disk_read',
          label: 'Read',
        },
        disk_write: {
          ...metricTypes.throughput,
          metric: 'disk_write',
          label: 'Write',
        },
      }
    },
    manager: {
      label: "Manager",
      excludedTools: {
        all: true
      },
    }
  }
};
