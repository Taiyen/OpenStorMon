import { UNIT } from "@const/subsystemMetricsResponse.constants";
import { ITechnologyHwType } from '../../Classes';
import { metricTypes } from '../../Definitions';
import { UNIT_PREFIX } from "@const/pageResponse.constants";
import { Color } from "@const/color.constants";
import { MenuLink } from "@dto/menuResponse.dto";
import { IVirtualizationSubsystem } from './common/types';

export const proxmox: ITechnologyHwType<IVirtualizationSubsystem> = {
  label: 'Proxmox',
  order: 17,
  // proxmox-service.pl writes `memory` + `cpu_utilization_percent` heatmap entries
  // that would collide with Linux agent's `mem_util`/`cpu_util` — hide the
  // microservice rows so agent data wins when an agent_mapping exists.
  agentHeatmapOverride: { hideMicroserviceData: true },
  subsystems: {
    cluster: {
      label: "Cluster",
      excludedTools: {
        alerting: true,
        customGroup: true,
      }
    },
    vm: {
      label: 'VM',
      aliases: true,
      customLinks: true,
      pingable: true,
      parent: 'node',
      prediction: {
        trendLevel: 'vm',
        cpu: {
          metric: 'cpu_utilization_cores',
          maxMetric: 'maxcpu',
        },
        memory: {
          metric: 'mem',
          maxMetric: 'maxmem',
        },
      },
      template: {
        inheritFromSummary: true
      },
      overview: {
        sections: {
          configuration: {
            'System': { keys: ['status', 'cpus', 'maxmem', 'maxdisk'] },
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
              metric: 'maxcpu',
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
              metric: 'mem',
              type: 'area',
              stacked: true,
              color: Color.palette.red,
              order: 0
            }, {
              metric: 'memfree',
              type: 'area',
              stacked: true,
              color: Color.palette.green,
              order: 1,
            }, {
              metric: 'maxmem',
              type: 'line',
              stacked: false,
              color: Color.metric.total,
              order: 2
            }, {
              metric: 'memhost',
              type: 'line',
              stacked: false,
              color: Color.palette.orange,
              order: 3
            }],
          },
          {
            label: 'Data',
            partialMetrics: [{
              metric: 'diskread',
              type: 'line',
              stacked: false,
              order: -1,
              color: Color.metric.read
            }, {
              metric: 'diskwrite',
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
          {
            label: 'CPU Pressure',
            partialMetrics: [{
              metric: 'psi_cpu_full',
              type: 'line',
              stacked: false,
              order: 0,
              color: Color.palette.redDark
            }, {
              metric: 'psi_cpu_some',
              type: 'line',
              stacked: false,
              order: 1,
              color: Color.palette.blue
            }],
          },
          {
            label: 'IO Pressure',
            partialMetrics: [{
              metric: 'psi_io_full',
              type: 'line',
              stacked: false,
              order: 0,
              color: Color.palette.redDark
            }, {
              metric: 'psi_io_some',
              type: 'line',
              stacked: false,
              order: 1,
              color: Color.palette.blue
            }],
          },
          {
            label: 'Memory Pressure',
            partialMetrics: [{
              metric: 'psi_memory_full',
              type: 'line',
              stacked: false,
              order: 0,
              color: Color.palette.redDark
            }, {
              metric: 'psi_memory_some',
              type: 'line',
              stacked: false,
              order: 1,
              color: Color.palette.blue
            }],
          },
        ]
      },
      top: {
        'CPU': ['cpu_utilization_percent'],
        'Memory': ['mem'],
        'Data': ['diskread', 'diskwrite'],
        'LAN': ['netin', 'netout']
      },
      advisor: {
        metrics: ['pgs1', 'pgs2', 'cpu_utilization_cores_max', 'cpu_utilization_cores', 'mem_util', 'mem_util_host', 'cpu_wait', 'pgs4', 'mem', 'mem_used'],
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
        key: 'memory',
        total: 'maxmem',
        free: 'memfree'
      }],
      configuration: {
        name: {
          label: 'VM Label'
        },
        cluster: {
          label: 'Cluster'
        },
        status: {
          label: 'Status',
          detection: true
        },
        power_state: {
          label: 'Power State',
        },
        uptime: {
          label: 'Uptime'
        },
        cpus: {
          label: 'CPUs',
          unit: UNIT.cpu_core,
          decimal: 0,
          detection: true
        },
        maxdisk: {
          label: 'Disk size',
          unit: UNIT.bytes,
          defaultPrefix: UNIT_PREFIX.gibi,
          decimal: 0,
          detection: true
        },
        maxmem: {
          label: 'Memory',
          unit: UNIT.bytes,
          defaultPrefix: UNIT_PREFIX.gibi,
          decimal: 0,
          detection: true
        },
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
          label: 'CPU (Peak)',
          longLabel: 'CPU % (Peak)',
        },
        maxcpu: {
          ...metricTypes.cpu_core,
          metric: 'maxcpu',
          longLabel: 'CPU Virtual',
          label: 'Virtual',
        },
        mem: {
          ...metricTypes.memory,
          metric: 'mem',
          longLabel: 'Memory Used',
          label: 'Used'
        },
        memfree: {
          ...metricTypes.memory,
          metric: 'memfree',
          longLabel: 'Memory Free',
          label: 'Free'
        },
        maxmem: {
          ...metricTypes.memory,
          metric: 'maxmem',
          longLabel: 'Memory Total',
          label: 'Total'
        },
        memhost: {
          ...metricTypes.memory,
          metric: 'memhost',
          longLabel: 'Memory Host (cgroup view)',
          label: 'Host'
        },
        mem_util_host: {
          ...metricTypes.percent,
          metric: 'mem_util_host',
          longLabel: 'Memory Used % (hypervisor view)',
          label: 'Memory % (HV)'
        },
        diskread: {
          ...metricTypes.throughput,
          metric: 'diskread',
          longLabel: 'Disk Read',
          label: 'Read',
        },
        diskwrite: {
          ...metricTypes.throughput,
          metric: 'diskwrite',
          longLabel: 'Disk Write',
          label: 'Write',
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
        psi_cpu_full: {
          ...metricTypes.psi_percent,
          metric: 'psi_cpu_full',
          label: 'CPU Full',
          longLabel: 'CPU Pressure Full'
        },
        psi_cpu_some: {
          ...metricTypes.psi_percent,
          metric: 'psi_cpu_some',
          label: 'CPU Some',
          longLabel: 'CPU Pressure Some'
        },
        psi_io_full: {
          ...metricTypes.psi_percent,
          metric: 'psi_io_full',
          label: 'IO Full',
          longLabel: 'IO Pressure Full'
        },
        psi_io_some: {
          ...metricTypes.psi_percent,
          metric: 'psi_io_some',
          label: 'IO Some',
          longLabel: 'IO Pressure Some'
        },
        psi_memory_full: {
          ...metricTypes.percent,
          metric: 'psi_memory_full',
          label: 'Memory Full',
          longLabel: 'Memory Pressure Full'
        },
        psi_memory_some: {
          ...metricTypes.psi_percent,
          metric: 'psi_memory_some',
          label: 'Memory Some',
          longLabel: 'Memory Pressure Some'
        },
        snapshot_count: {
          ...metricTypes.load,
          metric: 'snapshot_count',
          longLabel: 'Snapshot Count',
          label: 'Snapshots',
          defaultPrecision: 0,
        },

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
          'maxcpu',
          'cpu_utilization_cores_max',
          'cpu_utilization_percent_max'
        ]
      }
    },
    node_vm: {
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
    lxc: {
      label: 'LXC',
      template: {
        inheritFromSummary: true
      },
      overview: {
        sections: {
          configuration: {
            'System': { keys: ['status', 'cpus', 'maxmem', 'maxdisk'] },
          },
        },
        graphs: [
          {
            label: 'CPU',
            partialMetrics: [{
              metric: 'cpucores',
              type: 'line',
              stacked: false,
              color: Color.palette.redDark
            }, {
              metric: 'maxcpu',
              type: 'line',
              stacked: false,
              color: Color.palette.black
            }],
          },
          {
            label: 'CPU %',
            partialMetrics: [{
              metric: 'cpu',
              type: 'line',
              stacked: false,
              color: Color.palette.redDark
            }],
          },
          {
            label: 'Memory',
            partialMetrics: [{
              metric: 'mem',
              type: 'area',
              stacked: true,
              color: Color.palette.red,
              order: 0
            }, {
              metric: 'memfree',
              type: 'area',
              stacked: true,
              color: Color.palette.green,
              order: 1,
            }, {
              metric: 'maxmem',
              type: 'line',
              stacked: false,
              color: Color.metric.total,
              order: 2
            }],
          },
          {
            label: 'Data',
            partialMetrics: [{
              metric: 'diskread',
              type: 'line',
              stacked: false,
              order: -1,
              color: Color.metric.read
            }, {
              metric: 'diskwrite',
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
          {
            label: 'CPU Pressure',
            partialMetrics: [{
              metric: 'psi_cpu_full',
              type: 'line',
              stacked: false,
              order: 0,
              color: Color.palette.redDark
            }, {
              metric: 'psi_cpu_some',
              type: 'line',
              stacked: false,
              order: 1,
              color: Color.palette.blue
            }],
          },
          {
            label: 'IO Pressure',
            partialMetrics: [{
              metric: 'psi_io_full',
              type: 'line',
              stacked: false,
              order: 0,
              color: Color.palette.redDark
            }, {
              metric: 'psi_io_some',
              type: 'line',
              stacked: false,
              order: 1,
              color: Color.palette.blue
            }],
          },
          {
            label: 'Memory Pressure',
            partialMetrics: [{
              metric: 'psi_memory_full',
              type: 'line',
              stacked: false,
              order: 0,
              color: Color.palette.redDark
            }, {
              metric: 'psi_memory_some',
              type: 'line',
              stacked: false,
              order: 1,
              color: Color.palette.blue
            }],
          },
        ]
      },
      configuration: {
        name: {
          label: 'LXC Label'
        },
        cluster: {
          label: 'Cluster'
        },
        status: {
          label: 'Status'
        },
        power_state: {
          label: 'Power State',
        },
        uptime: {
          label: 'Uptime'
        }
      },
      parent: 'node',
      metrics: {
        cpucores: {
          ...metricTypes.cpu_core,
          metric: 'cpucores',
          longLabel: 'CPU',
          label: 'CPU',
        },
        maxcpu: {
          ...metricTypes.cpu_core,
          metric: 'maxcpu',
          longLabel: 'CPU Virtual',
          label: 'Virtual',
        },
        cpu: {
          ...metricTypes.cpu_percent,
          metric: 'cpu',
          label: 'CPU %',
          longLabel: 'CPU %',
        },
        diskread: {
          ...metricTypes.throughput,
          metric: 'diskread',
          longLabel: 'Disk Read',
          label: 'Read',
        },
        diskwrite: {
          ...metricTypes.throughput,
          metric: 'diskwrite',
          longLabel: 'Disk Write',
          label: 'Write',
        },
        netin: {
          ...metricTypes.throughput,
          metric: 'netin',
          longLabel: 'LAN In',
          label: 'In',
        },
        netout: {
          ...metricTypes.throughput,
          metric: 'netout',
          longLabel: 'LAN Out',
          label: 'Out',
        },
        mem: {
          ...metricTypes.memory,
          metric: 'mem',
          longLabel: 'Memory Used (RSS, excludes page cache)',
          label: 'Used',
        },
        maxmem: {
          ...metricTypes.memory,
          metric: 'maxmem',
          longLabel: 'Memory Total',
          label: 'Total'
        },
        memfree: {
          ...metricTypes.memory,
          metric: 'memfree',
          longLabel: 'Memory Free',
          label: 'Free'
        },
        memused: {
          ...metricTypes.memory,
          metric: 'memused',
          longLabel: 'Memory Used',
          label: 'Used',
        },
        mem_util_host: {
          ...metricTypes.percent,
          metric: 'mem_util_host',
          longLabel: 'Memory Used % (hypervisor view)',
          label: 'Memory % (HV)'
        },
        psi_cpu_full: {
          ...metricTypes.psi_percent,
          metric: 'psi_cpu_full',
          label: 'CPU Full',
          longLabel: 'CPU Pressure Full'
        },
        psi_cpu_some: {
          ...metricTypes.psi_percent,
          metric: 'psi_cpu_some',
          label: 'CPU Some',
          longLabel: 'CPU Pressure Some'
        },
        psi_io_full: {
          ...metricTypes.psi_percent,
          metric: 'psi_io_full',
          label: 'IO Full',
          longLabel: 'IO Pressure Full'
        },
        psi_io_some: {
          ...metricTypes.psi_percent,
          metric: 'psi_io_some',
          label: 'IO Some',
          longLabel: 'IO Pressure Some'
        },
        psi_memory_full: {
          ...metricTypes.psi_percent,
          metric: 'psi_memory_full',
          label: 'Memory Full',
          longLabel: 'Memory Pressure Full'
        },
        psi_memory_some: {
          ...metricTypes.psi_percent,
          metric: 'psi_memory_some',
          label: 'Memory Some',
          longLabel: 'Memory Pressure Some'
        },
        snapshot_count: {
          ...metricTypes.load,
          metric: 'snapshot_count',
          longLabel: 'Snapshot Count',
          label: 'Snapshots',
          defaultPrecision: 0,
        },
      },
    },
    node: {
      label: 'Node',
      parent: 'cluster',
      prediction: {
        trendLevel: 'node',
        cpu: {
          metric: 'cpu_utilization_cores',
          maxMetric: 'maxcpu',
        },
        memory: {
          metric: 'memused',
          maxMetric: 'memtotal',
        },
      },
      template: {
        inheritFromSummary: true
      },
      overview: {
        sections: {
          configuration: {
            'System': { keys: ['cluster', 'status', 'maxcpu', 'maxmem', 'maxdisk'] },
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
              metric: 'maxcpu',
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
            label: 'CPU IO Wait',
            partialMetrics: [{
              metric: 'iowait',
              type: 'line',
              stacked: false,
              color: Color.palette.redDark
            }],
          },
          {
            label: 'Memory',
            partialMetrics: [{
              metric: 'memused',
              type: 'area',
              stacked: true,
              color: Color.palette.red,
              order: 0,
            }, {
              metric: 'memfree',
              type: 'area',
              stacked: true,
              color: Color.palette.green,
              order: 1,
            }, {
              metric: 'memtotal',
              type: 'line',
              stacked: false,
              color: Color.metric.total,
              order: 2
            }, {
              metric: 'memshared',
              type: 'line',
              stacked: false,
              color: Color.palette.blue,
              order: 3
            }, {
              metric: 'arcsize',
              type: 'line',
              stacked: false,
              color: Color.palette.orange,
              order: 4
            }],
          },
          {
            label: 'Swap',
            partialMetrics: [{
              metric: 'swapused',
              type: 'line',
              stacked: false,
              color: Color.palette.red
              // }, {
              //  metric: 'swapfree',
              //  type: 'area',
              //  stacked: true,
              //  color: Color.palette.green
            }, {
              metric: 'swaptotal',
              type: 'line',
              stacked: false,
              color: Color.metric.total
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
          {
            label: 'CPU Pressure',
            partialMetrics: [{
              metric: 'psi_cpu_full',
              type: 'line',
              stacked: false,
              order: 0,
              color: Color.palette.redDark
            }, {
              metric: 'psi_cpu_some',
              type: 'line',
              stacked: false,
              order: 1,
              color: Color.palette.blue
            }],
          },
          {
            label: 'IO Pressure',
            partialMetrics: [{
              metric: 'psi_io_full',
              type: 'line',
              stacked: false,
              order: 0,
              color: Color.palette.redDark
            }, {
              metric: 'psi_io_some',
              type: 'line',
              stacked: false,
              order: 1,
              color: Color.palette.blue
            }],
          },
          {
            label: 'Memory Pressure',
            partialMetrics: [{
              metric: 'psi_memory_full',
              type: 'line',
              stacked: false,
              order: 0,
              color: Color.palette.redDark
            }, {
              metric: 'psi_memory_some',
              type: 'line',
              stacked: false,
              order: 1,
              color: Color.palette.blue
            }],
          },

        ],
        configurationTable: {
          label: 'VM Configuration',
          subsystem: 'vm',
          properties: ['status', 'cpus', 'maxmem', 'maxdisk']
        },
        performanceTable: {
          label: 'VM Utilization (for selected time period on the top right)',
          subsystem: 'vm',
          metrics: ['cpu_utilization_percent', 'cpu_utilization_cores', 'mem', 'memfree', 'diskread', 'diskwrite', 'netin', 'netout'],
        }
      },
      heatmap: [{
        label: 'CPU',
        key: 'cpu_utilization_percent',
        percent: 'cpu_utilization_percent'
      },
      {
        label: 'Memory',
        key: 'memory',
        total: 'memtotal',
        used: 'memused'
      }],
      configuration: {
        name: {
          label: 'Node Label'
        },
        cluster: {
          label: 'Cluster'
        },
        status: {
          label: 'Status'
        },
        uptime: {
          label: 'Uptime',
          unit: UNIT.timestamp
        },
        maxcpu: {
          label: 'CPUs',
          unit: UNIT.cpu_core,
          decimal: 0
        },
        maxdisk: {
          label: 'Disk size',
          unit: UNIT.bytes,
          defaultPrefix: UNIT_PREFIX.gibi,
          decimal: 0
        },
        maxmem: {
          label: 'Memory',
          unit: UNIT.bytes,
          defaultPrefix: UNIT_PREFIX.gibi,
          decimal: 0
        }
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
          label: 'CPU %',
          longLabel: 'CPU %',
        },
        cpu_utilization_percent_max: {
          ...metricTypes.cpu_percent,
          metric: 'cpu_utilization_percent_max',
          label: 'CPU (Peak)',
          longLabel: 'CPU % (Peak)',
        },
        maxcpu: {
          ...metricTypes.cpu_core,
          metric: 'maxcpu',
          longLabel: 'CPU Virtual',
          label: 'Virtual',
        },
        cpu_utilization_cores_max: {
          ...metricTypes.cpu_core,
          metric: 'cpu_utilization_cores_max',
          longLabel: 'CPU (Peak)',
          label: 'CPU (Peak)',
        },
        iowait: {
          ...metricTypes.cpu_percent,
          metric: 'iowait',
          longLabel: 'IO Delay',
          label: 'Delay',
        },
        rootfree: {
          ...metricTypes.capacity_volume,
          metric: 'rootfree',
          longLabel: 'OS Disk Free',
          label: 'Free',
        },
        roottotal: {
          ...metricTypes.capacity_volume,
          metric: 'roottotal',
          longLabel: 'OS Disk Total',
          label: 'Total',
        },
        rootused: {
          ...metricTypes.capacity_volume,
          metric: 'rootused',
          longLabel: 'OS Disk Used',
          label: 'Used',
        },
        rootused_percent: {
          ...metricTypes.percent,
          metric: 'rootused_percent',
          longLabel: 'OS Disk Used %',
          label: 'Used %',
        },
        swapfree: {
          ...metricTypes.capacity_volume,
          metric: 'swapfree',
          longLabel: 'Swap Free',
          label: 'Free',
        },
        swaptotal: {
          ...metricTypes.capacity_volume,
          metric: 'swaptotal',
          longLabel: 'Swap Total',
          label: 'Total',
        },
        swapused: {
          ...metricTypes.capacity_volume,
          metric: 'swapused',
          longLabel: 'Swap Used',
          label: 'Used',
        },
        netin: {
          ...metricTypes.throughput,
          metric: 'netin',
          longLabel: 'LAN In',
          label: 'In',
        },
        netout: {
          ...metricTypes.throughput,
          metric: 'netout',
          longLabel: 'LAN Out',
          label: 'Out',
        },
        memtotal: {
          ...metricTypes.memory,
          metric: 'memtotal',
          longLabel: 'Memory Total',
          label: 'Total'
        },
        memfree: {
          ...metricTypes.memory,
          metric: 'memfree',
          longLabel: 'Memory Free',
          label: 'Free'
        },
        memused: {
          ...metricTypes.memory,
          metric: 'memused',
          longLabel: 'Memory Used',
          label: 'Used'
        },
        memshared: {
          ...metricTypes.memory,
          metric: 'memshared',
          longLabel: 'Memory Shared (KSM)',
          label: 'KSM'
        },
        arcsize: {
          ...metricTypes.memory,
          metric: 'arcsize',
          longLabel: 'ZFS ARC Size',
          label: 'ARC'
        },
        mem_util_host: {
          ...metricTypes.percent,
          metric: 'mem_util_host',
          longLabel: 'Memory Used % (hypervisor view)',
          label: 'Memory % (HV)'
        },
        swap_util: {
          ...metricTypes.percent,
          metric: 'swap_util',
          longLabel: 'Swap Used %',
          label: 'Swap %'
        },
        psi_cpu_full: {
          ...metricTypes.psi_percent,
          metric: 'psi_cpu_full',
          label: 'CPU Full',
          longLabel: 'CPU Pressure Full'
        },
        psi_cpu_some: {
          ...metricTypes.psi_percent,
          metric: 'psi_cpu_some',
          label: 'CPU Some',
          longLabel: 'CPU Pressure Some'
        },
        psi_io_full: {
          ...metricTypes.psi_percent,
          metric: 'psi_io_full',
          label: 'IO Full',
          longLabel: 'IO Pressure Full'
        },
        psi_io_some: {
          ...metricTypes.psi_percent,
          metric: 'psi_io_some',
          label: 'IO Some',
          longLabel: 'IO Pressure Some'
        },
        psi_memory_full: {
          ...metricTypes.psi_percent,
          metric: 'psi_memory_full',
          label: 'Memory Full',
          longLabel: 'Memory Pressure Full'
        },
        psi_memory_some: {
          ...metricTypes.psi_percent,
          metric: 'psi_memory_some',
          label: 'Memory Some',
          longLabel: 'Memory Pressure Some'
        },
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
    storage: {
      label: 'Storage',
      parent: 'node',
      configuration: {
        name: {
          label: 'Storage Label'
        },
        cluster: {
          label: 'Cluster'
        },
        active: {
          label: 'Active'
        },
        shared: {
          label: 'Shared'
        },
        type: {
          label: 'Type'
        },
        enabled: {
          label: 'Enabled'
        }
      },
      prediction: {
        capacity: {
          free: 'free',
          total: 'total',
          used: 'used',
          tabName: 'Capacity %',
        },
      },
      metrics: {
        free: {
          ...metricTypes.capacity,
          metric: 'free',
          longLabel: 'Free Capacity',
          label: 'Free',
        },
        total: {
          ...metricTypes.capacity,
          metric: 'total',
          longLabel: 'Total Capacity',
          label: 'Total',
        },
        used: {
          ...metricTypes.capacity,
          metric: 'used',
          longLabel: 'Used Capacity',
          label: 'Used',
        },
        used_percent: {
          ...metricTypes.percent,
          metric: 'used_percent',
          longLabel: 'Used Capacity %',
          label: 'Used %',
        },
      },
    },
  },
  topology: {
    isRootLevel: true,
    menuItem: new MenuLink('Proxmox', 'proxmox' + '/topology', 'topology'),
    topologies: {
      'proxmox-topology': {
        label: 'VM - Storage',
        subsystems: ['node', 'vm', 'lxc', 'storage', 'cluster']
      },
    },
  }
};
