import { SHORTCUT, UNIT } from "@xormon/common/constants/subsystemMetricsResponse.constants";
import { IDefaultSubsystem, IConfiguration, ITechnology } from '../Classes';
import { MetricGranularity } from '@xormon/common/constants/metricGranularity.constants';
import { metricTypes } from '../Definitions';
import { UNIT_PREFIX } from "@xormon/common/constants/pageResponse.constants";
import { Color } from "@const/color.constants";
import { MenuLink } from "@xormon/common/menuResponse.dto";
import { c } from "tar";
import { morpheusTechnologyDefinition } from '@xormon/service/menu/menu/morpheus/config/technology';

// Capacity metrics for predictions and capacity table generation
export interface IVirtualizationSubsystem extends IDefaultSubsystem {
  capacity?: {
    free: string;
    used: string;
    total: string;
    tabName?: string; // optional tab name with item capacity for URL generation
  };
}
export class Virtualization {
  static label: string = "Server";
  static order: number = 0;
  static technology: ITechnology<IVirtualizationSubsystem> = {
    xenserver: {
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
              properties: ['power_state', 'vcpu_number', 'memory_actual', 'os']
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
          configuration: {
            power_state: {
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
          overview: {
            sections: {
              configuration: {
                'System': {
                  keys: ['power_state', 'vcpu_number', 'vcpu_max', 'memory_actual', 'os']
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
            }
          },
          capacity: {
            free: 'physical_capacity_free',
            used: 'physical_capacity_used',
            total: 'physical_capacity_total',
            tabName: 'Capacity %'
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
            mtu: {
              label: 'MTU',
              unit: UNIT.bytes,
              decimal: 0,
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
    },
    proxmox: {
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
          capacity: {
            free: 'free',
            total: 'total',
            used: 'used',
            tabName: 'Capacity %',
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
    },
    nutanix: {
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
          capacity: {
            free: 'ssd_capacity_free',
            total: 'ssd_capacity_total',
            used: 'ssd_capacity_used',
            tabName: 'Capacity %',
          }
        },
        host: {
          label: "Host",
          customLinks: true,
          parent: 'cluster',
          healthStatus: true,
          top: {
            "CPU": ['cpu_utilization_percent'],
            "Memory": ['memory_usage']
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
          overview: {
            sections: {
              configuration: {
                'System': { keys: ['version', 'cpu_model', 'socket_count', 'cpu_count', 'memory', 'capacity_total', 'ssd_capacity_total'] },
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
          },
          capacity: {
            free: 'capacity_free',
            total: 'capacity_total',
            used: 'capacity_used',
            tabName: 'Capacity %',
          },
          configuration: {
            ip_address: {
              label: "IP Address"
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
            key: 'memory_usage',
            total: 'memory_total',
            used: 'memory_used'
          }],
          overview: {
            sections: {
              configuration: {
                'System': { keys: ['os', 'hypervisor', 'cpu_count', 'memory'] },
                'Network': { keys: ['ip_address'] },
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
          capacity: {
            free: 'capacity_free',
            used: 'capacity_used',
            total: 'capacity_total',
            tabName: 'Capacity %',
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
          capacity: {
            free: 'capacity_free',
            total: 'capacity_total',
            used: 'capacity_used',
            tabName: 'Capacity %',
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
          capacity: {
            free: 'capacity_free',
            used: 'capacity_used',
            total: 'capacity_total',
            tabName: 'Capacity %',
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
    },
    linux: {
      label: 'OS Agent',
      //label: 'Linux',
      order: 55,
      cmdbConf: {
        excludedSubsystems: ["job", "wlm", "sea"]
      },
      subsystems: {
        group: {
          label: 'Linux Group',
          excludedTools: {
            all: true
          },
        },
        server: {
          label: 'Server',
          pingable: true,
          customLinks: true,
          aliases: true,
          top: {
            'CPU': ['cpu_util'],
            'Memory': ['mem_used', "mem_util"],
            //'IO': ['read_iops', 'write_iops'],
            //'Data': ['read_data', 'write_data'],
            'LAN': ['send_bytes', 'received_bytes'],
          },
          advisor: {
            metrics: ['pgs1', 'pgs2', 'cpu_core', 'mem_used', 'mem_util', 'cpu_wait', 'pgs4'],
            summedMetrics:
            {
              pagingRate: ['pgs1', 'pgs2'], // these metrics must also be in metrics otherwise the whole generation fails
            },
          },
          heatmap: [{
            label: 'CPU',
            key: 'cpu_util',
            percent: 'cpu_util'
          },
          {
            label: 'Memory',
            key: 'mem_util',
            total: 'mem_total',
            used: 'mem_used'
          }],
          configuration: {
            version: {
              label: "Version",
              detection: true
            },
            model_name: {
              label: "Model name"
            },
            OS: {
              label: "OS",
              detection: true
            },
            architecture: {
              label: "Architecture"
            },
            cpu_count: {
              label: "CPU(s)",
              detection: true
            },
            threads_per_core: {
              label: "Thread(s) per core",
              wrappedLabel: "Thread(s)\nper core",
              detection: true
            },
            cores_per_socket: {
              label: "Core(s) per socket",
              wrappedLabel: "Core(s)\nper socket",
              detection: true
            },
            sockets: {
              label: "Sockets",
              detection: true
            },
            cpu_mhz: {
              label: "CPU MHz",
            },
            hypervisor_vendor: {
              label: "Hypervisor vendor",
              wrappedLabel: "Hypervisor\nvendor"
            },
            mem_total: {
              label: "Current Memory",
              wrappedLabel: "Current\nMemory\n",
              ...metricTypes.memory,
              decimal: 1,
              detection: true
            },
            ip_address: {
              label: "IP Address",
              detection: true
            },
            uptime: {
              label: "Uptime"
            },
            hostname: {
              label: "Hostname",
              detection: true
            },
            disk_space: {
              label: "Disk space",
              wrappedLabel: "Disk\nspace\n",
              ...metricTypes.memory,
              decimal: 1,
              detection: true
            },
          },
          overview: {
            // NOTE: used variants section = different overview for standalone LPAR
            sections: {
              configuration: {
                'System': { keys: ['OS', 'cpu_count', 'sockets', 'mem_total', 'disk_space', 'hypervisor_vendor'] },
                'CPU': { keys: ['model_name', 'threads_per_core', 'sockets', 'cores_per_socket', 'cpu_mhz', 'architecture'], collapse: true },
                'Network': { keys: ['ip_address'] },
                'Agent': { keys: ['version', 'uptime', 'hostname'] },
              },
            },
            graphs: [
              {
                label: "CPU core",
                partialMetrics: [
                  {
                    metric: 'cpu_core',
                    type: 'line',
                    color: Color.palette.redDark,
                    stacked: false
                  },
                  {
                    metric: 'logical_processors',
                    type: 'line',
                    color: Color.palette.black,
                    stacked: false
                  }
                ]
              },
              {
                label: "CPU OS",
                partialMetrics: [
                  {
                    metric: 'cpu_sys',
                    type: 'line',
                    color: Color.palette.blue,
                    stacked: true,
                    order: 0
                  },
                  {
                    metric: 'cpu_usr',
                    type: 'line',
                    color: Color.palette.yellow,
                    stacked: true,
                    order: 1
                  },
                  {
                    metric: 'cpu_wait',
                    type: 'line',
                    color: Color.palette.red,
                    stacked: true,
                    order: 2
                  },
                  {
                    metric: 'cpu_stolen',
                    type: 'line',
                    color: Color.palette.blueDark,
                    stacked: true,
                    order: 3
                  },
                  {
                    metric: 'cpu_idle',
                    type: 'area',
                    color: Color.palette.green,
                    stacked: true,
                    order: 4
                  },
                ]
              },
              {
                label: "Memory",
                partialMetrics: [
                  {
                    metric: 'mem_used',
                    type: 'area',
                    color: Color.palette.red,
                    stacked: true,
                    order: 0
                  },
                  {
                    metric: 'mem_fs_cache',
                    type: 'area',
                    color: Color.palette.blue,
                    stacked: true,
                    order: 1
                  },
                  {
                    metric: 'mem_free',
                    type: 'area',
                    color: Color.palette.green,
                    stacked: true,
                    order: 2
                  },
                ]
              },
              {
                label: "Paging",
                partialMetrics: [
                  {
                    metric: 'pgs2',
                    type: 'line',
                    color: Color.palette.blueDark,
                    stacked: false
                  },
                  {
                    metric: 'pgs1',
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
                    metric: 'write_iops',
                    type: 'line',
                    color: Color.palette.blueDark,
                    stacked: false
                  },
                  {
                    metric: 'read_iops',
                    type: 'line',
                    order: -1,
                    color: Color.palette.redDark,
                    stacked: false
                  }
                ]
              },
              {
                label: "Data",
                partialMetrics: [
                  {
                    metric: 'write_data',
                    type: 'line',
                    color: Color.palette.blueDark,
                    stacked: false
                  },
                  {
                    metric: 'read_data',
                    type: 'line',
                    order: -1,
                    color: Color.palette.redDark,
                    stacked: false
                  }
                ]
              },
              {
                label: "Latency",
                partialMetrics: [
                  {
                    metric: 'write_latency',
                    type: 'line',
                    color: Color.palette.blueDark,
                    stacked: false
                  },
                  {
                    metric: 'read_latency',
                    type: 'line',
                    order: -1,
                    color: Color.palette.redDark,
                    stacked: false
                  }
                ]
              },
              {
                label: "LAN",
                partialMetrics: [
                  {
                    metric: 'send_bytes',
                    type: 'line',
                    color: Color.palette.blueDark,
                    stacked: false
                  },
                  {
                    metric: 'received_bytes',
                    type: 'line',
                    order: -1,
                    color: Color.palette.redDark,
                    stacked: false
                  }
                ]
              },
            ],
            variants: {
              "standalone-power-lpar": {
                // difference: no System section (only)
                // Section might change later (alternative todos: add skip empty/reuse shared graphs)
                sections: {
                  configuration: {
                    //'System': { keys: ['OS', 'cpu_count', 'sockets', 'mem_total', 'disk_space', 'hypervisor_vendor'] },
                    'CPU': { keys: ['model_name', 'cpu_count', 'threads_per_core', 'sockets', 'cores_per_socket', 'cpu_mhz', 'architecture'] },
                    'Network': { keys: ['ip_address'] },
                    'Agent': { keys: ['version', 'uptime', 'hostname'] },
                  },
                },
                graphs: [
                  {
                    label: "CPU core",
                    partialMetrics: [
                      {
                        metric: 'cpu_core',
                        type: 'line',
                        color: Color.palette.redDark,
                        stacked: false
                      },
                      {
                        metric: 'logical_processors',
                        type: 'line',
                        color: Color.palette.black,
                        stacked: false
                      }
                    ]
                  },
                  {
                    label: "CPU OS",
                    partialMetrics: [
                      {
                        metric: 'cpu_sys',
                        type: 'line',
                        color: Color.palette.blue,
                        stacked: true,
                        order: 0
                      },
                      {
                        metric: 'cpu_usr',
                        type: 'line',
                        color: Color.palette.yellow,
                        stacked: true,
                        order: 1
                      },
                      {
                        metric: 'cpu_wait',
                        type: 'line',
                        color: Color.palette.red,
                        stacked: true,
                        order: 2
                      },
                      {
                        metric: 'cpu_stolen',
                        type: 'line',
                        color: Color.palette.blueDark,
                        stacked: true,
                        order: 3
                      },
                      {
                        metric: 'cpu_idle',
                        type: 'area',
                        color: Color.palette.green,
                        stacked: true,
                        order: 4
                      },
                    ]
                  },
                  {
                    label: "Memory",
                    partialMetrics: [
                      {
                        metric: 'mem_used',
                        type: 'area',
                        color: Color.palette.red,
                        stacked: true,
                        order: 0
                      },
                      {
                        metric: 'mem_fs_cache',
                        type: 'area',
                        color: Color.palette.blue,
                        stacked: true,
                        order: 1
                      },
                      {
                        metric: 'mem_free',
                        type: 'area',
                        color: Color.palette.green,
                        stacked: true,
                        order: 2
                      },
                    ]
                  },
                  {
                    label: "Paging",
                    partialMetrics: [
                      {
                        metric: 'pgs2',
                        type: 'line',
                        color: Color.palette.blueDark,
                        stacked: false
                      },
                      {
                        metric: 'pgs1',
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
                        metric: 'write_iops',
                        type: 'line',
                        color: Color.palette.blueDark,
                        stacked: false
                      },
                      {
                        metric: 'read_iops',
                        type: 'line',
                        order: -1,
                        color: Color.palette.redDark,
                        stacked: false
                      }
                    ]
                  },
                  {
                    label: "Data",
                    partialMetrics: [
                      {
                        metric: 'write_data',
                        type: 'line',
                        color: Color.palette.blueDark,
                        stacked: false
                      },
                      {
                        metric: 'read_data',
                        type: 'line',
                        order: -1,
                        color: Color.palette.redDark,
                        stacked: false
                      }
                    ]
                  },
                  {
                    label: "Latency",
                    partialMetrics: [
                      {
                        metric: 'write_latency',
                        type: 'line',
                        color: Color.palette.blueDark,
                        stacked: false
                      },
                      {
                        metric: 'read_latency',
                        type: 'line',
                        order: -1,
                        color: Color.palette.redDark,
                        stacked: false
                      }
                    ]
                  },
                  {
                    label: "LAN",
                    partialMetrics: [
                      {
                        metric: 'send_bytes',
                        type: 'line',
                        color: Color.palette.blueDark,
                        stacked: false
                      },
                      {
                        metric: 'received_bytes',
                        type: 'line',
                        order: -1,
                        color: Color.palette.redDark,
                        stacked: false
                      }
                    ]
                  },
                ],
              }
            },
          },
          excluded: {
            all: [
              'mem2',
              'mem4',
              'mem_fs_cache',
              'pgs3',
              'blocked_processes',
              'blocked_raw',
              'blocked_direct',
              'logical_processors',
              'wtsize',
              'send_bytes',
              'received_bytes',
              'san_send_bytes',
              'san_received_bytes',
              'ame_compres',
              'ame_deficit',
              'ame_ratio'
            ]
          },
          metrics: {
            cpu_util: { // Linux, Power, AIX
              ...metricTypes.percent,
              metric: 'cpu_util',
              longLabel: 'CPU OS',
              label: 'Usage',
              validFor: ['linux', 'power', 'aix']
            },
            cpu_core: { // Linux, Power, AIX
              ...metricTypes.cpu_core,
              metric: 'cpu_core',
              longLabel: 'CPU cores',
              label: 'Usage',
              validFor: ['linux', 'power', 'aix']
            },
            cpu_usr: { // Linux, Power, AIX
              ...metricTypes.percent,
              metric: 'cpu_usr',
              longLabel: 'CPU User',
              label: 'User',
              stackable: true,
              validFor: ['linux', 'power', 'aix']
            },
            cpu_sys: { // Linux, Power, AIX
              ...metricTypes.percent,
              metric: 'cpu_sys',
              longLabel: 'CPU System',
              label: 'System',
              stackable: true,
              validFor: ['linux', 'power', 'aix']
            },
            cpu_wait: { // Linux, Power, AIX
              ...metricTypes.percent,
              metric: 'cpu_wait',
              longLabel: 'CPU IO Wait',
              label: 'IO Wait',
              stackable: true,
              validFor: ['linux', 'power', 'aix']
            },
            cpu_idle: { // Linux, Power, AIX
              ...metricTypes.percent,
              metric: 'cpu_idle',
              longLabel: 'CPU Idle',
              label: 'Idle',
              stackable: true,
              validFor: ['linux', 'power', 'aix']
            },
            cpu_stolen: { // Linux, Power
              ...metricTypes.percent,
              metric: 'st_cpu',
              longLabel: 'CPU Stolen',
              label: 'Stolen',
              stackable: true,
              validFor: ['linux', 'power']
            },
            load_avrg: { // Linux, Power, AIX
              unit: UNIT.count,
              shortcut: SHORTCUT.count,
              defaultPrecision: 1,
              metric: 'load_avrg',
              longLabel: 'Load Average',
              label: 'Load Average',
              color: Color.palette.brownDark,
              validFor: ['linux', 'power', 'aix']
            },
            load_avrg_perc: { // Linux, Power, AIX
              ...metricTypes.cpu_percent,
              metric: 'load_avrg_perc',
              longLabel: 'Load Average %',
              label: 'Load Average %',
              color: Color.palette.redDark,
              validFor: ['linux', 'power', 'aix']

            },
            cpu_physical: { // Power, AIX
              ...metricTypes.cpu_core,
              metric: 'cpu_physical',
              longLabel: 'CPU Phys',
              label: 'Phys',
              validFor: ['power', 'aix']
            },
            phys_processors: { // Power, AIX
              ...metricTypes.cpu_core,
              metric: 'phys_processors',
              longLabel: 'Phys Processors',
              label: 'PhysProc',
              validFor: ['power', 'aix']
            },
            send_bytes: { // Linux, Power, AIX
              ...metricTypes.throughput,
              metric: 'send_bytes',
              longLabel: 'Bytes Out',
              label: 'Out',
              validFor: ['linux', 'power', 'aix']
            },
            received_bytes: { // Linux, Power, AIX
              ...metricTypes.throughput,
              metric: 'received_bytes',
              longLabel: 'Bytes In',
              label: 'In',
              validFor: ['linux', 'power', 'aix']

            },
            mem_total: { // Linux, Power, AIX
              ...metricTypes.memory,
              metric: 'mem_total',
              longLabel: 'Memory Total',
              label: 'Total',
              defaultPrecision: 1,
              validFor: ['linux', 'power', 'aix']
            },
            mem2: { // Linux, Power, AIX
              ...metricTypes.memory,
              metric: 'mem2',
              label: 'Pinned',
              defaultPrecision: 1,
              validFor: ['linux', 'power', 'aix']
            },
            mem_free: { // Linux, Power, AIX
              ...metricTypes.memory,
              metric: 'mem_free',
              longLabel: 'Memory Free',
              label: 'Free',
              defaultPrecision: 1,
              color: Color.palette.green,
              validFor: ['linux', 'power', 'aix']
            },
            mem4: { // Linux, Power
              ...metricTypes.memory,
              metric: 'mem4',
              label: 'mem4',
              defaultPrecision: 1,
              validFor: ['linux', 'power']
            },
            mem_used: { // Linux, Power, AIX
              ...metricTypes.memory,
              metric: 'mem_used',
              longLabel: 'Memory Used',
              label: 'Used',
              defaultPrecision: 1,
              color: Color.palette.red,
              validFor: ['linux', 'power', 'aix']
            },
            mem_fs_cache: { // Linux, Power, AIX
              ...metricTypes.memory,
              metric: 'mem_fs_cache',
              label: 'FS Cache',
              defaultPrecision: 1,
              color: Color.palette.blue,
              validFor: ['linux', 'power', 'aix']
            },
            mem_util: { // Linux, Power, AIX
              ...metricTypes.percent,
              metric: 'mem_util',
              longLabel: 'Memory Used %',
              label: 'Memory %',
              validFor: ['linux', 'power', 'aix']
            },
            pgs1: { // Linux, Power, AIX
              ...metricTypes.throughput,
              metric: 'pgs1',
              label: 'Page In',
              validFor: ['linux', 'power', 'aix']
            },
            pgs2: { // Linux, Power, AIX
              ...metricTypes.throughput,
              metric: 'pgs2',
              label: 'Page Out',
              validFor: ['linux', 'power', 'aix']
            },
            pgs3: { // Linux, Power, AIX
              ...metricTypes.memory,
              metric: 'pgs3',
              label: 'Usage',
              longLabel: 'Page Usage',
              validFor: ['linux', 'power', 'aix']
            },
            pgs4: { // Linux, Power, AIX
              ...metricTypes.percent,
              metric: 'pgs4',
              label: 'Usage',
              longLabel: 'Page Usage %',
              validFor: ['linux', 'power', 'aix']
            },
            paging_usage_percent: { // Linux, Power, AIX
              ...metricTypes.percent,
              metric: 'paging_usage_percent',
              label: 'Usage Device %',
              longLabel: 'Page Usage Device %'
            },
            logical_processors: { // Linux, Power, AIX
              unit: UNIT.count,
              shortcut: SHORTCUT.count,
              defaultPrecision: 1,
              metric: 'logical_processors',
              label: 'Virtual',
              color: Color.palette.redDark,
              validFor: ['linux', 'power', 'aix']
            },
            blocked_processes: { // Linux, Power, AIX
              unit: UNIT.count,
              shortcut: SHORTCUT.count,
              defaultPrecision: 1,
              metric: 'blocked_processes',
              label: 'Blocked Processes',
              color: Color.palette.blueDark,
              validFor: ['linux', 'power', 'aix']
            },
            blocked_raw: { // Power, AIX
              unit: UNIT.count,
              shortcut: SHORTCUT.count,
              defaultPrecision: 1,
              metric: 'blocked_raw',
              label: 'Blocked Raw',
              color: Color.palette.greenDark,
              validFor: ['power', 'aix']
            },
            blocked_direct: { // Power, AIX
              unit: UNIT.count,
              shortcut: SHORTCUT.count,
              defaultPrecision: 1,
              metric: 'blocked_direct',
              label: 'Blocked Direct IO',
              longLabel: 'Blocked Direct IO',
              color: Color.palette.orangeDark,
              validFor: ['power', 'aix']
            },
            read_iops: { // Linux, Power
              ...metricTypes.iops,
              metric: 'read_iops',
              longLabel: 'IO Read',
              label: 'Read',
              validFor: ['linux', 'power']
            },
            write_iops: { // Linux, Power
              ...metricTypes.iops,
              metric: 'write_iops',
              longLabel: 'IO Write',
              label: 'Write',
              defaultPrecision: 0,
              validFor: ['linux', 'power']
            },
            read_data: { // Linux, Power
              ...metricTypes.throughput,
              metric: 'read_data',
              longLabel: 'Data Read',
              label: 'Read',
              validFor: ['linux', 'power']
            },
            write_data: { // Linux, Power
              ...metricTypes.throughput,
              metric: 'write_data',
              longLabel: 'Data Write',
              label: 'Write',
              validFor: ['linux', 'power']
            },
            read_latency: { // Linux, Power
              ...metricTypes.latency,
              metric: 'read_latency',
              longLabel: 'Latency Read',
              label: 'Read',
              defaultPrecision: 1,
              validFor: ['linux', 'power']
            },
            write_latency: { // Linux, Power
              ...metricTypes.latency,
              metric: 'write_latency',
              longLabel: 'Latency Write',
              label: 'Write',
              defaultPrecision: 1,
              validFor: ['linux', 'power']
            },
            ame_compres: { // Power
              ...metricTypes.memory,
              metric: 'ame_compres',
              longLabel: 'Compressed Memory',
              label: 'Compressed Memory',
              defaultPrecision: 1,
              color: Color.palette.green,
              validFor: ['power']
            },
            ame_deficit: { // Power
              ...metricTypes.memory,
              metric: 'ame_deficit',
              label: 'Deficit Memory',
              defaultPrecision: 1,
              color: Color.palette.red,
              validFor: ['power']
            },
            ame_ratio: { // Power
              unit: UNIT.count,
              shortcut: SHORTCUT.count,
              defaultPrecision: 1,
              metric: 'ame_ratio',
              label: 'Compression Ratio',
              color: Color.palette.black,
              validFor: ['power']
            },
            san_send_bytes: { // Linux, Power, AIX
              ...metricTypes.throughput,
              metric: 'san_send_bytes',
              longLabel: 'SAN Bytes Out',
              label: 'Out',
              validFor: ['linux', 'power', 'aix']
            },
            san_received_bytes: { // Linux, Power, AIX
              ...metricTypes.throughput,
              metric: 'san_received_bytes',
              longLabel: 'SAN Bytes In',
              label: 'In',
              validFor: ['linux', 'power', 'aix']
            },
            hit_percent: { // Linux
              ...metricTypes.percent,
              metric: 'hit_percent',
              label: 'Hit',
              color: Color.palette.red,
              validFor: ['linux']
            },
            ioh_percent: { // Linux
              ...metricTypes.percent,
              metric: 'ioh_percent',
              label: 'Ioh',
              color: Color.palette.blue,
              validFor: ['linux']
            },
            miss_percent: { // Linux
              ...metricTypes.percent,
              metric: 'miss_percent',
              label: 'Miss',
              color: Color.palette.green,
              validFor: ['linux']
            },
            l2hit_percent: { // Linux
              ...metricTypes.percent,
              metric: 'l2hit_percent',
              label: 'L2 Hit',
              color: Color.palette.yellow,
              validFor: ['linux']
            },
            l2miss_percent: { // Linux
              ...metricTypes.percent,
              metric: 'l2miss_percent',
              label: 'L2 Miss',
              color: Color.palette.purple,
              validFor: ['linux']
            },
            l2miss_pref: { // Linux
              ...metricTypes.percent,
              metric: 'l2miss_pref',
              label: 'L2 Miss Prefetch',
              color: Color.palette.black,
              validFor: ['linux']
            },
            psi_cpu_full: { // Linux, Power
              ...metricTypes.percent,
              metric: 'psi_cpu_full',
              label: 'CPU Full',
              longLabel: 'CPU Pressure Full',
              validFor: ['linux', 'power']
            },
            psi_cpu_some: { // Linux, Power
              ...metricTypes.percent,
              metric: 'psi_cpu_some',
              label: 'CPU Some',
              longLabel: 'CPU Pressure Some',
              validFor: ['linux', 'power']
            },
            psi_io_full: { // Linux, Power
              ...metricTypes.percent,
              metric: 'psi_io_full',
              label: 'IO Full',
              longLabel: 'IO Pressure Full',
              validFor: ['linux', 'power']
            },
            psi_io_some: { // Linux, Power
              ...metricTypes.percent,
              metric: 'psi_io_some',
              label: 'IO Some',
              longLabel: 'IO Pressure Some',
              validFor: ['linux', 'power']
            },
            psi_memory_full: { // Linux, Power
              ...metricTypes.percent,
              metric: 'psi_memory_full',
              label: 'Memory Full',
              longLabel: 'Memory Pressure Full',
              validFor: ['linux', 'power']
            },
            psi_memory_some: { // Linux, Power
              ...metricTypes.percent,
              metric: 'psi_memory_some',
              label: 'Memory Some',
              longLabel: 'Memory Pressure Some',
              validFor: ['linux', 'power']
            },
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
            time_1_sec: { // Linux, Power, AIX
              ...metricTypes.cpu_core,
              metric: 'time_1_sec',
              label: 'time_1_sec',
              validFor: ['linux', 'power', 'aix']
            },
            time_difference: { // Linux, Power, AIX
              ...metricTypes.cpu_core,
              metric: 'time_difference',
              label: 'CPU',
              validFor: ['linux', 'power', 'aix']
            },
            rss: { // Linux, Power, AIX
              ...metricTypes.memory,
              defaultPrecision: 2,
              metric: 'rss',
              label: 'Used',
              validFor: ['linux', 'power', 'aix']
            },
            vzs: { // Linux, Power, AIX
              ...metricTypes.memory,
              defaultPrecision: 2,
              metric: 'vzs',
              label: 'vzs',
              validFor: ['linux', 'power', 'aix']
            },
          },
        },
        wlm: {
          label: 'Wlm',
          excludedTools: {
            all: true
          },
          configuration: {
            ip: {
              label: "IP"
            },
          },
          metrics: {
            wlm_cpu: {
              ...metricTypes.cpu_percent,
              defaultPrecision: 2,
              metric: 'wlm_cpu',
              label: 'Class',
            },
            wlm_mem: {
              ...metricTypes.memory,
              defaultPrecision: 2,
              metric: 'wlm_mem',
              label: 'Class',
            },
            wlm_dkio: {
              ...metricTypes.cpu_percent,
              defaultPrecision: 2,
              metric: 'wlm_dkio',
              minY: undefined,
              label: 'Class'
            },
          },
        },
        lan: {
          label: 'LAN interface',
          excludedTools: {
            alerting: true,
            customGroup: true
          },
          configuration: {
            ip: {
              label: "IP"
            },
          },
          metrics: {
            recv_bytes: { // Linux, Power
              ...metricTypes.throughput,
              metric: 'recv_bytes',
              longLabel: 'LAN In',
              label: 'In',
              validFor: ['linux', 'power']
            },
            trans_bytes: { // Linux, Power
              ...metricTypes.throughput,
              metric: 'trans_bytes',
              longLabel: 'LAN Out',
              label: 'Out',
              validFor: ['linux', 'power']
            },
            recv_packets: { // Linux, Power
              ...metricTypes.packets_per_second,
              metric: 'recv_packets',
              longLabel: 'Packets In',
              label: 'In',
              defaultPrecision: 0,
              validFor: ['linux', 'power']
            },
            trans_packets: { // Linux, Power
              ...metricTypes.packets_per_second,
              metric: 'trans_packets',
              longLabel: 'Packets Out',
              label: 'Out',
              defaultPrecision: 0,
              validFor: ['linux', 'power'],
            },
            lan_error: { // Linux, Power
              metric: 'lan_error',
              label: 'Error',
              unit: UNIT.count,
              shortcut: SHORTCUT.count,
              defaultPrecision: 1,
              validFor: ['linux', 'power'],
            },
          },
          cmdbConf: {
            parentSubsystem: ["server"]
          }
        },
        san: {
          label: 'SAN interface',
          excludedTools: {
            alerting: true,
            customGroup: true
          },
          configuration: {
            ip: {
              label: "IP"
            },
            wwn: {
              label: "WWN"
            }
          },
          cmdbConf: {
            parentSubsystem: ["server"]
          },
          metrics: {
            recv_bytes: { // Power
              ...metricTypes.throughput,
              metric: 'recv_bytes',
              longLabel: 'Data Read', // SAN Received bytes
              label: 'Read',
              validFor: ['power']
            },
            trans_bytes: { // Power
              ...metricTypes.throughput,
              metric: 'trans_bytes',
              longLabel: 'Data Write', // SAN Sent bytes
              label: 'Write',
              validFor: ['power']
            },
            iops_in: { // Power
              unit: UNIT.frames,
              shortcut: UNIT.frames,
              metric: 'iops_read',
              longLabel: 'Frames Read', //SAN Received IOPS
              label: 'Read',
              defaultPrecision: 0,
              validFor: ['power']
            },
            iops_out: { // Power
              unit: UNIT.frames,
              shortcut: UNIT.frames,
              metric: 'iops_write',
              longLabel: 'Frames Write', //SAN Send IOPS
              label: 'Write',
              defaultPrecision: 0,
              validFor: ['power']
            },
            san_error: { // Power
              metric: 'san_error',
              label: 'Error',
              unit: UNIT.count,
              shortcut: SHORTCUT.count,
              defaultPrecision: 1,
              validFor: ['power']
            },
            resp_t_r: { // Power
              ...metricTypes.latency,
              metric: 'resp_t_r',
              longLabel: 'Latency Read',
              label: 'Read',
              validFor: ['power']
            },
            resp_t_w: { // Power
              ...metricTypes.latency,
              metric: 'resp_t_w',
              longLabel: 'Latency Write',
              label: 'Write',
              validFor: ['power']
            },
            rx_power: { // Power
              ...metricTypes.sfp_power,
              metric: 'rx_power',
              label: 'RX Power',
              validFor: ['power']
            },
            tx_power: { // Power
              ...metricTypes.sfp_power,
              metric: 'tx_power',
              label: 'TX Power',
              validFor: ['power']
            },
          },
        },
        sea: {
          label: 'SEA',
          excludedTools: {
            alerting: true,
            customGroup: true
          },
          configuration: {
            LocalPartitionLabel: {
              label: 'LPAR'
            },
            VirtualSwitchID: {
              label: 'Virtual Switch'
            },
            ip: {
              label: "IP"
            },
          },
          metrics: {
            recv_bytes: { // Power
              ...metricTypes.throughput,
              metric: 'recv_bytes',
              longLabel: 'Bytes In',
              label: 'In',
              validFor: ['power']
            },
            trans_bytes: { // Power
              ...metricTypes.throughput,
              metric: 'trans_bytes',
              longLabel: 'Bytes Out',
              label: 'Out',
              validFor: ['power']
            },
            recv_packets: { // Power
              ...metricTypes.packets_per_second,
              metric: 'recv_packets',
              longLabel: 'Packets In',
              label: 'In',
              defaultPrecision: 0,
              validFor: ['power']
            },
            trans_packets: { // Power
              ...metricTypes.packets_per_second,
              metric: 'trans_packets',
              longLabel: 'Packets Out',
              label: 'Out',
              defaultPrecision: 0,
              validFor: ['power']
            },
          },
        },
        fs: {
          label: 'FS',
          metrics: {
            fs_total: { // Linux, Power, AIX
              ...metricTypes.memory,
              metric: 'fs_total',
              label: 'Total',
              color: Color.palette.blue,
              validFor: ['linux', 'power', 'aix']
            },
            fs_used: { // Linux, Power, AIX
              ...metricTypes.memory,
              metric: 'fs_used',
              label: 'Used',
              color: Color.palette.green,
              validFor: ['linux', 'power', 'aix']
            },
            fs_available: { // Linux, Power, AIX
              ...metricTypes.memory,
              metric: 'fs_available',
              label: 'Available',
              color: Color.palette.red,
              validFor: ['linux', 'power', 'aix']
            },
            fs_usage: { // Linux, Power, AIX
              ...metricTypes.percent,
              metric: 'fs_usage',
              label: 'Usage',
              color: Color.palette.blue,
              validFor: ['linux', 'power', 'aix']
            },
          },
        },
        nfs_iostat: {
          label: 'NFS',
          metrics: {
            read_iops: { // Linux, Power
              ...metricTypes.iops,
              metric: 'read_iops',
              label: 'Read',
              color: Color.palette.red,
              validFor: ['linux', 'power']
            },
            read_data: { // Linux, Power
              ...metricTypes.throughput,
              metric: 'read_data',
              label: 'Read',
              color: Color.palette.red,
              validFor: ['linux', 'power']
            },
            read_retrans: { // Linux, Power
              metric: 'read_retrans',
              label: 'Read',
              longLabel: 'Retrans Read',
              color: Color.palette.red,
              unit: UNIT.count,
              shortcut: SHORTCUT.count,
              defaultPrecision: 1,
              validFor: ['linux', 'power']
            },
            read_exec_ms: { // Linux, Power
              ...metricTypes.latency,
              metric: 'read_exec_ms',
              label: 'Read',
              longLabel: 'Exec Read',
              color: Color.palette.red,
              validFor: ['linux', 'power']
            },
            read_queue_ms: { // Linux, Power
              ...metricTypes.latency,
              metric: 'read_queue_ms',
              label: 'Read',
              longLabel: 'Queue Read',
              color: Color.palette.red,
              validFor: ['linux', 'power']
            },
            read_errors: { // Linux, Power
              ...metricTypes.percent,
              metric: 'read_errors',
              label: 'Read',
              longLabel: 'Errors Read',
              color: Color.palette.red,
              unit: UNIT.count,
              shortcut: SHORTCUT.count,
              defaultPrecision: 1,
              validFor: ['linux', 'power']
            },
            write_iops: { // Linux, Power
              ...metricTypes.iops,
              metric: 'write_iops',
              label: 'Write',
              color: Color.palette.blue,
              validFor: ['linux', 'power']
            },
            write_data: { // Linux, Power
              ...metricTypes.throughput,
              metric: 'write_data',
              label: 'Write',
              color: Color.palette.blue,
              validFor: ['linux', 'power']
            },
            write_retrans: { // Linux, Power
              metric: 'write_retrans',
              label: 'Write',
              longLabel: 'Retrans Write',
              color: Color.palette.blue,
              unit: UNIT.count,
              shortcut: SHORTCUT.count,
              defaultPrecision: 1,
              validFor: ['linux', 'power']
            },
            write_exec_ms: { // Linux, Power
              ...metricTypes.latency,
              metric: 'write_exec_ms',
              label: 'Write',
              longLabel: 'Exec Write',
              color: Color.palette.blue,
              validFor: ['linux', 'power']
            },
            write_queue_ms: { // Linux, Power
              ...metricTypes.latency,
              metric: 'write_queue_ms',
              label: 'Write',
              longLabel: 'Queue Write',
              color: Color.palette.blue,
              validFor: ['linux', 'power']
            },
            write_errors: { // Linux, Power
              metric: 'write_errors',
              label: 'Write',
              longLabel: 'Errors Write',
              color: Color.palette.blue,
              unit: UNIT.count,
              shortcut: SHORTCUT.count,
              defaultPrecision: 1,
              validFor: ['linux', 'power']
            },
          },
        },
        zfs_pool: {
          label: 'ZFS Pool',
          metrics: {
            memory_size: { // Linux
              ...metricTypes.memory,
              metric: 'memory_size',
              label: 'Size',
              color: Color.palette.red,
              validFor: ['linux']
            },
            memory_allocated: { // Linux
              ...metricTypes.memory,
              metric: 'memory_allocated',
              label: 'Allocated',
              color: Color.palette.red,
              validFor: ['linux']
            },
            memory_free: { // Linux
              ...metricTypes.memory,
              metric: 'memory_free',
              label: 'Free',
              color: Color.palette.green,
              validFor: ['linux']
            },
            capacity_used_percent: { // Linux
              ...metricTypes.percent,
              metric: 'capacity_used_percent',
              label: 'Usage',
              color: Color.palette.red,
              validFor: ['linux']
            },
            fragmentation_percent: { // Linux
              ...metricTypes.percent,
              metric: 'fragmentation_percent',
              label: 'Usage',
              color: Color.palette.blue,
              validFor: ['linux']
            },
            read_iops: { // Linux
              ...metricTypes.iops,
              metric: 'read_iops',
              label: 'Read',
              color: Color.palette.red,
              validFor: ['linux']
            },
            read_data: { // Linux
              ...metricTypes.throughput,
              metric: 'read_data',
              label: 'Read',
              color: Color.palette.red,
              validFor: ['linux']
            },
            write_iops: { // Linux
              ...metricTypes.iops,
              metric: 'write_iops',
              label: 'Write',
              color: Color.palette.blue,
              validFor: ['linux']
            },
            write_data: { // Linux
              ...metricTypes.throughput,
              metric: 'write_data',
              label: 'Write',
              color: Color.palette.blue,
              validFor: ['linux']
            },
          },
        },
        zfs_volume: {
          label: 'ZFS Volume',
          metrics: {
            memory_allocated: { // Linux
              ...metricTypes.memory,
              metric: 'memory_allocated',
              label: 'Allocated',
              color: Color.palette.red,
              validFor: ['linux']
            },
            memory_free: { // Linux
              ...metricTypes.memory,
              metric: 'memory_free',
              label: 'Free',
              color: Color.palette.green,
              validFor: ['linux']
            },
            read_iops: { // Linux
              ...metricTypes.iops,
              metric: 'read_iops',
              label: 'Read',
              color: Color.palette.red,
              validFor: ['linux']
            },
            read_data: { // Linux
              ...metricTypes.throughput,
              metric: 'read_data',
              label: 'Read',
              color: Color.palette.red,
              validFor: ['linux']
            },
            write_iops: { // Linux
              ...metricTypes.iops,
              metric: 'write_iops',
              label: 'Write',
              color: Color.palette.blue,
              validFor: ['linux']
            },
            write_data: { // Linux
              ...metricTypes.throughput,
              metric: 'write_data',
              label: 'Write',
              color: Color.palette.blue,
              validFor: ['linux']
            },
          },
        },
        zfs_disk: {
          label: 'ZFS Disk',
          metrics: {
            read_iops: { // Linux
              ...metricTypes.iops,
              metric: 'read_iops',
              label: 'Read',
              color: Color.palette.red,
              validFor: ['linux']
            },
            read_data: { // Linux
              ...metricTypes.throughput,
              metric: 'read_data',
              label: 'Read',
              color: Color.palette.red,
              validFor: ['linux']
            },
            write_iops: { // Linux
              ...metricTypes.iops,
              metric: 'write_iops',
              label: 'Write',
              color: Color.palette.blue,
              validFor: ['linux']
            },
            write_data: { // Linux
              ...metricTypes.throughput,
              metric: 'write_data',
              label: 'Write',
              color: Color.palette.blue,
              validFor: ['linux']
            },
          },
        },
        pgs_device: {
          label: 'PGS Usage Device %',
          metrics: {
            paging_usage_percent: { // Linux, Power
              ...metricTypes.percent,
              metric: 'paging_usage_percent',
              label: 'Usage Device',
              color: Color.palette.red
            },
          },
        },
      },
    },
    gpu: {
      label: 'Linux GPU',
      order: 56,
      subsystems: {
        gpu: {
          label: "GPU",
          configuration: {
            architecture: {
              label: "Architecture",
              type: "string",
            },
            brand: {
              label: "Brand",
              type: "string",
            },
            bus_type: {
              label: "Bus Type",
              type: "string",
            },
            cuda_capability_major: {
              label: "CUDA Capability Major",
              type: "number",
            },
            cuda_capability_minor: {
              label: "CUDA Capability Minor",
              type: "number",
            },
            cuda_driver_version: {
              label: "CUDA Driver Version",
              type: "string",
            },
            driver_version: {
              label: "Driver Version",
              type: "string",
            },
            pcie_link_gen: {
              label: "PCIe Link Gen",
              type: "number",
            },
            pcie_link_width: {
              label: "PCIe Link Width",
              type: "number",
            },
            pcie_link_speed: {
              label: "PCIe Link Speed",
              type: "number",
            },
            operation_mode: {
              label: "Operation Mode",
              type: "string",
            },
            cuda_cores: {
              label: "CUDA Cores",
              type: "number",
            },
            num_fans: {
              label: "Number of Fans",
              type: "number",
            },
            power_source: {
              label: "Power Source",
              type: "string",
            },
            serial: {
              label: "Serial",
              type: "string",
            },
            temperature_threshold: {
              label: "Temperature Threshold",
              type: "string",
            },
            vbios_version: {
              label: "VBIOS Version",
              type: "string",
            }
          },
          metrics: {
            fan_speed: {
              metric: "fan_speed",
              label: "Fan Speed",
              unit: UNIT.percent,
              shortcut: "FS"
            },
            encoder_utilization: {
              metric: "encoder_utilization",
              label: "Encoder Utilization",
              unit: UNIT.percent,
              shortcut: "EU"
            },
            decoder_utilization: {
              metric: "decoder_utilization",
              label: "Decoder Utilization",
              unit: UNIT.percent,
              shortcut: "DU"
            },
            memory_total: {
              ...metricTypes.memory,
              metric: "memory_total",
              label: "Memory Total",
            },
            memory_free: {
              ...metricTypes.memory,
              metric: "memory_free",
              label: "Memory Free",
            },
            memory_used: {
              ...metricTypes.memory,
              metric: "memory_used",
              label: "Memory Used",
            },
            memory_reserved: {
              ...metricTypes.memory,
              metric: "memory_reserved",
              label: "Memory Reserved",
            },
            gpu_util: {
              ...metricTypes.percent,
              metric: "gpu_util",
              label: "GPU Utilization",
            },
            memory_util_gpu: {
              ...metricTypes.percent,
              metric: "memory_util_gpu",
              label: "Memory Utilization",
            },
            memory_activity: {
              ...metricTypes.percent,
              metric: "memory_activity",
              label: "Memory Activity",
            },
            temperature: {
              ...metricTypes.temperature,
              metric: "temperature",
              label: "Temperature",
            },
            power_usage: {
              ...metricTypes.power,
              metric: "power_usage",
              label: "Power Usage",
            },
            power_usage_cap: {
              ...metricTypes.power,
              metric: "power_usage_cap",
              label: "Power Cap",
            },
            pcie_linkgen: {
              metric: "pcie_linkgen",
              label: "PCIe Link Gen",
              unit: UNIT.count,
              shortcut: "PCIE_LG"
            },
            pcie_linkwidth: {
              metric: "pcie_linkwidth",
              label: "PCIe Link Width",
              unit: UNIT.count,
              shortcut: "PCIE_LW"
            },
            graphics_clock: {
              metric: "graphics_clock",
              label: "Graphics Clock",
              unit: UNIT.hertz,
              shortcut: "GC"
            },
            sm_clock: {
              metric: "sm_clock",
              label: "SM Clock",
              unit: UNIT.hertz,
              shortcut: "SMC"
            },
            memory_clock: {
              metric: "memory_clock",
              label: "Memory Clock",
              unit: UNIT.hertz,
              shortcut: "MC"
            },
            pcie_rx: {
              metric: "pcie_rx",
              label: "PCIe RX",
              unit: UNIT.megabytes_per_second,
              shortcut: "PCIE_RX"
            },
            pcie_tx: {
              metric: "pcie_tx",
              label: "PCIe TX",
              unit: UNIT.megabytes_per_second,
              shortcut: "PCIE_TX"
            }
          },
          heatmap: [
            {
              label: "GPU Utilization",
              key: "gpu_util",
              percent: "gpu_util",
            },
            {
              label: "Memory Utilization",
              key: "memory_util_gpu",
              percent: "memory_util_gpu",
            },
          ],
          top: {
            'GPU Utilization': ['gpu_util'],
            'GPU Memory': ['memory_util_gpu'],
          },
          overview: {
            sections: {
              configuration: {
                GPU: {
                  keys: [
                    "architecture",
                    "brand",
                    "driver_version",
                    "cuda_driver_version",
                    "cuda_cores",
                    "operation_mode",
                  ],
                },
              },
              healthStatus: true,
              tags: true,
            },
            graphs: [
              {
                label: "GPU [%]",
                partialMetrics: [
                  {
                    metric: "gpu_util",
                    type: "line",
                    stacked: false,
                    color: Color.metric.primary,
                  },
                ],
              },
              {
                label: "Memory [%]",
                partialMetrics: [
                  {
                    metric: "memory_util_gpu",
                    type: "line",
                    stacked: false,
                    color: Color.metric.primary,
                  },
                ],
              },
              {
                label: "Memory",
                partialMetrics: [
                  {
                    metric: "memory_total",
                    type: "line",
                    stacked: false,
                    color: Color.metric.memory.total,
                    order: 0,
                  },
                  {
                    metric: "memory_used",
                    type: "area",
                    stacked: true,
                    color: Color.metric.memory.used,
                    order: 1,
                  },
                  {
                    metric: "memory_reserved",
                    type: "area",
                    stacked: true,
                    color: Color.metric.memory.reserved,
                    order: 2,
                  },
                  {
                    metric: "memory_free",
                    type: "area",
                    stacked: true,
                    color: Color.metric.memory.free,
                    order: 3,
                  },
                ],
              },
              {
                label: "Power",
                partialMetrics: [
                  {
                    metric: "power_usage",
                    type: "area",
                    stacked: false,
                    color: Color.palette.red,
                    order: 0,
                  },
                  {
                    metric: "power_usage_cap",
                    type: "line",
                    stacked: false,
                    color: Color.palette.black,
                    order: 1,
                  },
                ],
              },
              {
                label: "Temperature",
                partialMetrics: [
                  {
                    metric: "temperature",
                    type: "line",
                    stacked: false,
                    color: Color.metric.primary,
                  },
                ],
              },
            ],
          },
        },
        process: {
          label: "GPU Process",
          configuration: {

          },
          metrics: {
          },
        }
      }
    },
    power: {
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
          heatmap: [
            {
              label: 'CPU',
              key: 'cpu_utilization_percent',
              percent: 'cpu_utilization_percent'
            },
          ],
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
            AssociatedResourceGroupName: {
              label: 'Resource Group',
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
    },
    vmware: {
      label: 'VMware',
      order: 21,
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
              label: 'Memory',
              wrappedLabel: 'Memory\n',
              unit: UNIT.bytes,
              defaultPrefix: UNIT_PREFIX.gibi,
              decimal: 0,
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
          capacity: {
            free: 'free_space',
            used: 'disk_used',
            total: 'disk_capacity',
            tabName: 'Capacity Used %'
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
          heatmap: [{
            label: 'CPU',
            key: 'cpu_utilization_percent',
            percent: 'cpu_utilization_percent'
          }],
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
          excluded: {
            all: [
              'cpu_total',
              'memory_total',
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
    },
    ovirt: {
      label: 'oVirt',
      order: 15,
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
          heatmap: [{
            label: 'CPU',
            key: 'cpu_utilization_percent',
            percent: 'cpu_utilization_percent'
          }, {
            label: 'Memory',
            key: 'mem_percent',
            percent: 'mem_percent'
          }],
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
          }
        },
        vm: {
          label: 'VM',
          customLinks: true,
          pingable: true,
          aliases: true,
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
          },
          capacity: {
            used: 'used',
            total: 'total',
            free: 'capacity_free',
            tabName: 'Disk Capacity %'
          }
        }
      }
    },
    windows: {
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
              label: "OS Version"
            },
            TotalVisibleMemory: {
              label: "Total Visible Memory",
              ...metricTypes.memory,
              decimal: 1
            },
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
            Enabled_state_or_Uptime: {
              label: "Uptime"
            },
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
    },
    solaris: {
      label: 'Solaris',
      order: 19,
      subsystems: {
        cdom: {
          label: 'CDOM',
          heatmap: [{
            label: 'CPU',
            key: 'cpu_utilization',
            percent: 'cpu_utilization'
          }],
          top: {
            "CPU": ["cpu_utilization"]
          },
          configuration: {
            version: {
              label: "Version",
              detection: true
            },
            ip_address: {
              label: "IP Address",
            },
            uptime: {
              label: "Uptime"
            },
            cpu_count: {
              label: "vCPU"
            },
            mem_total: {
              label: "Current Memory",
              ...metricTypes.memory
            },
          },
          overview: {
            sections: {
              configuration: {
                'Agent': { keys: ['version', 'cpu_count', 'uptime', 'mem_total'] },
                'Network': { keys: ['ip_address'] },
              },
            },
          },
          metrics: {
            cpu_utilization: {
              ...metricTypes.percent,
              metric: 'cpu_utilization',
              label: 'Usage',
            },
            memory_allocated: {
              ...metricTypes.memory,
              defaultPrecision: 1,
              metric: 'memory_allocated',
              label: 'Allocated memory',
            },
          },
        },
        ldom: {
          label: 'LDOM',
          heatmap: [{
            label: 'CPU',
            key: 'cpu_utilization',
            percent: 'cpu_utilization'
          }],
          top: {
            "CPU": ["cpu_utilization"]
          },
          configuration: {
            version: {
              label: "Version",
              detection: true
            },
            ip_address: {
              label: "IP Address",
            },
            uptime: {
              label: "Uptime",
            },
            cpu_count: {
              label: "vCPU"
            },
            mem_total: {
              label: "Current Memory",
              ...metricTypes.memory
            },
          },
          overview: {
            sections: {
              configuration: {
                'Agent': { keys: ['version','cpu_count','uptime','mem_total'] },
                'Network': { keys: ['ip_address'] },
              },
            },
          },
          metrics: {
            cpu_utilization: {
              ...metricTypes.percent,
              metric: 'cpu_utilization',
              label: 'Usage',
            },
            memory_allocated: {
              ...metricTypes.memory,
              defaultPrecision: 1,
              metric: 'memory_allocated',
              label: 'Allocated memory',
            },
          },
        },
        sanldom: {
          label: 'SAN LDOM',
          parent: 'osagent',
          metrics: {
            bytes_read: {
              ...metricTypes.throughput,
              metric: 'bytes_read',
              longLabel: 'Data Read',
              label: 'Read',
            },
            bytes_write: {
              ...metricTypes.throughput,
              metric: 'bytes_write',
              longLabel: 'Data Write',
              label: 'Write',
            },
            io_read: {
              unit: UNIT.frames,
              shortcut: UNIT.frames,
              metric: 'io_read',
              longLabel: 'Frames Read',
              label: 'Read',
              defaultPrecision: 0
            },
            io_write: {
              unit: UNIT.frames,
              shortcut: UNIT.frames,
              metric: 'io_write',
              longLabel: 'Frames Write',
              label: 'Write',
              defaultPrecision: 0
            },
            resp_time: {
              ...metricTypes.latency,
              metric: 'resp_time',
              label: 'Latency',
            },
          },
        },
        sancdom: {
          label: 'SAN CDOM',
          parent: 'cdom',
          metrics: {
            bytes_read: {
              ...metricTypes.throughput,
              metric: 'bytes_read',
              longLabel: 'Data Read',
              label: 'Read',
            },
            bytes_write: {
              ...metricTypes.throughput,
              metric: 'bytes_write',
              longLabel: 'Data Write',
              label: 'Write',
            },
            io_read: {
              unit: UNIT.frames,
              shortcut: UNIT.frames,
              metric: 'io_read',
              longLabel: 'Frames Read',
              label: 'Read',
              defaultPrecision: 0
            },
            io_write: {
              unit: UNIT.frames,
              shortcut: UNIT.frames,
              metric: 'io_write',
              longLabel: 'Frames Write',
              label: 'Write',
              defaultPrecision: 0
            },
            resp_time: {
              ...metricTypes.latency,
              metric: 'resp_time',
              label: 'Latency',
            },
          },
        },
        osagent: {
          label: 'OS Agent',
          configuration: {
            version: { label: 'Version', detection: true },
            ip_address: { label: 'IP Address' },
            cpu_count: { label: 'vCPU' },
            uptime: { label: 'Uptime' },
            mem_total: { label: 'Current Memory', ...metricTypes.memory },
          },
          overview: {
            sections: {
              configuration: {
                'Agent': { keys: ['version','cpu_count','uptime','mem_total'] },
                'Network': { keys: ['ip_address'] },
              },
            },
          },
          metrics: {
            cpu_idle: {
              ...metricTypes.percent,
              metric: 'cpu_idle',
              longLabel: 'CPU Idle',
              label: 'Idle',
            },
            cpu_system: {
              ...metricTypes.percent,
              metric: 'cpu_system',
              longLabel: 'CPU System',
              label: 'System',
            },
            cpu_user: {
              ...metricTypes.percent,
              metric: 'cpu_user',
              longLabel: 'CPU User',
              label: 'User',
            },
            cpu_wait: {
              ...metricTypes.percent,
              metric: 'cpu_wait',
              longLabel: 'CPU IO Wait',
              label: 'IO Wait',
            },
            mem_free: {
              ...metricTypes.memory,
              metric: 'mem_free',
              longLabel: 'Memory Free',
              label: 'Free',
              defaultPrecision: 1,
              color: Color.palette.green
            },
            mem_used: {
              ...metricTypes.memory,
              metric: 'mem_used',
              longLabel: 'Memory Used',
              label: 'Used',
              defaultPrecision: 1,
              color: Color.palette.red
            },
            mem_in_use_client: {
              ...metricTypes.memory,
              metric: 'mem_in_use_client',
              label: 'FS Cache',
              defaultPrecision: 1,
              color: Color.palette.blue
            },
            mem_percent: {
              ...metricTypes.percent,
              metric: 'mem_percent',
              label: 'Usage',
              defaultPrecision: 1,
              color: Color.palette.red
            },
            pgs1: {
              ...metricTypes.throughput,
              metric: 'pgs1',
              label: 'Page In',
            },
            pgs2: {
              ...metricTypes.throughput,
              metric: 'pgs2',
              label: 'Page Out',
            },
            pgs4: {
              ...metricTypes.percent,
              metric: 'pgs4',
              label: 'Usage',
              longLabel: 'Page Usage'
            },
            virtual_p: {
              unit: UNIT.count,
              shortcut: SHORTCUT.count,
              defaultPrecision: 1,
              metric: 'virtual_p',
              label: 'Logical Processors',
              color: Color.palette.black,
            },
            load: {
              unit: UNIT.count,
              shortcut: SHORTCUT.count,
              defaultPrecision: 1,
              metric: 'load',
              longLabel: 'Load Average',
              label: 'Load Average',
              color: Color.palette.red,
            },
            load_avrg_perc: {
              ...metricTypes.cpu_percent,
              metric: 'load_avrg_perc',
              longLabel: 'Load Average %',
              label: 'Load Average %',
              color: Color.palette.red,
            },
            blocked_p: {
              unit: UNIT.count,
              shortcut: SHORTCUT.count,
              defaultPrecision: 1,
              metric: 'blocked_p',
              label: 'Blocked Processes',
              color: Color.palette.blueDark,
            },
          },
        },
        netldom: {
          label: 'NET LDOM',
          parent: 'ldom',
          metrics: {
            read_bytes: {
              ...metricTypes.throughput,
              metric: 'read_bytes',
              label: 'Read',
            },
            write_bytes: {
              ...metricTypes.throughput,
              metric: 'write_bytes',
              label: 'Write',
            },
          },
        },
        netcdom: {
          label: 'NET CDOM',
          parent: 'cdom',
          metrics: {
            read_bytes: {
              ...metricTypes.throughput,
              metric: 'read_bytes',
              label: 'Read',
            },
            write_bytes: {
              ...metricTypes.throughput,
              metric: 'write_bytes',
              label: 'Write',
            },
          },
        },
        vnetldom: {
          label: 'VNET LDOM',
          parent: 'ldom',
          metrics: {
            read_bytes: {
              ...metricTypes.throughput,
              metric: 'read_bytes',
              label: 'Read',
            },
            write_bytes: {
              ...metricTypes.throughput,
              metric: 'write_bytes',
              label: 'Write',
            },
          },
        },
        vnetcdom: {
          label: 'VNET CDOM',
          parent: 'cdom',
          metrics: {
            read_bytes: {
              ...metricTypes.throughput,
              metric: 'read_bytes',
              label: 'Read',
            },
            write_bytes: {
              ...metricTypes.throughput,
              metric: 'write_bytes',
              label: 'Write',
            },
          },
        },
        pool: {
          label: 'Pool LDOM',
          parent: 'osagent',
          metrics: {
            size: {
              ...metricTypes.cpu_core,
              metric: 'size',
              label: 'Size CPU',
            },
            used: {
              ...metricTypes.cpu_core,
              metric: 'used',
              label: 'Used CPU',
            },
          },
        },
        pool_cdom: {
          label: 'Pool CDOM',
          parent: 'cdom',
          metrics: {
            size: {
              ...metricTypes.cpu_core,
              metric: 'size',
              label: 'Size CPU',
            },
            used: {
              ...metricTypes.cpu_core,
              metric: 'used',
              label: 'Used CPU',
            },
          },
        },
        zone: {
          label: 'Zone LDOM',
          parent: 'osagent',
          metrics: {
            cpu_used_in_cores: {
              ...metricTypes.cpu_core,
              metric: 'cpu_used_in_cores',
              label: 'Usage',
            },
            cpu_used_in_perc: {
              ...metricTypes.percent,
              metric: 'cpu_used_in_perc',
              label: 'Usage',
              longLabel: 'CPU %',
            },
            total_memory: {
              ...metricTypes.memory,
              defaultPrecision: 1,
              metric: 'total_memory',
              label: 'Allocated memory',
            },
            used_memory: {
              ...metricTypes.memory,
              defaultPrecision: 1,
              metric: 'used_memory',
              label: 'Used memory',
            },
            net_used_in_perc: {
              ...metricTypes.percent,
              metric: 'net_used_in_perc',
              label: 'Usage %',
            },
          },
        },
        zone_cdom: {
          label: 'Zone CDOM',
          parent: 'cdom',
          metrics: {
            cpu_used_in_cores: {
              ...metricTypes.cpu_core,
              metric: 'cpu_used_in_cores',
              label: 'Usage',
            },
            cpu_used_in_perc: {
              ...metricTypes.percent,
              metric: 'cpu_used_in_perc',
              label: 'Usage',
              longLabel: 'CPU %',
            },
            total_memory: {
              ...metricTypes.memory,
              defaultPrecision: 1,
              metric: 'total_memory',
              label: 'Allocated memory',
            },
            used_memory: {
              ...metricTypes.memory,
              defaultPrecision: 1,
              metric: 'used_memory',
              label: 'Used memory',
            },
            net_used_in_perc: {
              ...metricTypes.percent,
              metric: 'net_used_in_perc',
              label: 'Usage %',
            },
          },
        },
        osagent_zone: {
          label: 'Zone OS Agent',
          metrics: {
            cpu_idle: {
              ...metricTypes.percent,
              metric: 'cpu_idle',
              longLabel: 'CPU Idle',
              label: 'Idle',
            },
            cpu_system: {
              ...metricTypes.percent,
              metric: 'cpu_system',
              longLabel: 'CPU System',
              label: 'System',
            },
            cpu_user: {
              ...metricTypes.percent,
              metric: 'cpu_user',
              longLabel: 'CPU User',
              label: 'User',
            },
            cpu_wait: {
              ...metricTypes.percent,
              metric: 'cpu_wait',
              longLabel: 'CPU IO Wait',
              label: 'IO Wait',
            },
            mem_free: {
              ...metricTypes.memory,
              metric: 'mem_free',
              longLabel: 'Memory Free',
              label: 'Free',
              defaultPrecision: 1,
              color: Color.palette.green
            },
            mem_used: {
              ...metricTypes.memory,
              metric: 'mem_used',
              longLabel: 'Memory Used',
              label: 'Used',
              defaultPrecision: 1,
              color: Color.palette.red
            },
            mem_in_use_client: {
              ...metricTypes.memory,
              metric: 'mem_in_use_client',
              label: 'FS Cache',
              defaultPrecision: 1,
              color: Color.palette.blue
            },
            pgs1: {
              ...metricTypes.throughput,
              metric: 'pgs1',
              label: 'Page In',
            },
            pgs2: {
              ...metricTypes.throughput,
              metric: 'pgs2',
              label: 'Page Out',
            },
            pgs4: {
              ...metricTypes.percent,
              metric: 'pgs4',
              label: 'Usage',
              longLabel: 'Page Usage'
            },
            virtual_p: {
              unit: UNIT.count,
              shortcut: SHORTCUT.count,
              defaultPrecision: 1,
              metric: 'virtual_p',
              label: 'Logical Processors',
              color: Color.palette.black,
            },
            load: {
              unit: UNIT.count,
              shortcut: SHORTCUT.count,
              defaultPrecision: 1,
              metric: 'load',
              longLabel: 'Load Average',
              label: 'Load Average',
              color: Color.palette.red,
            },
            blocked_p: {
              unit: UNIT.count,
              shortcut: SHORTCUT.count,
              defaultPrecision: 1,
              metric: 'blocked_p',
              label: 'Blocked Processes',
              color: Color.palette.blueDark,
            },
            load_avrg_perc: {
              ...metricTypes.cpu_percent,
              metric: 'load_avrg_perc',
              longLabel: 'Load Average %',
              label: 'Load Average %',
              color: Color.palette.red,
            },
          },
        },
        fs: {
          label: 'FS',
          parent: 'cdom',
          metrics: {
            fs_total: {
              ...metricTypes.memory,
              metric: 'fs_total',
              label: 'Total',
              color: Color.palette.blue
            },
            fs_used: {
              ...metricTypes.memory,
              metric: 'fs_used',
              label: 'Used',
              color: Color.palette.green
            },
            fs_available: {
              ...metricTypes.memory,
              metric: 'fs_available',
              label: 'Available',
              color: Color.palette.red
            },
            fs_usage: {
              ...metricTypes.percent,
              metric: 'fs_usage',
              label: 'Usage',
              color: Color.palette.blue
            },
          },
        },
      },
    },
    oraclevm: {
      label: 'OracleVM',
      order: 13,
      subsystems: {
        server: {
          pingable: true,
          customLinks: true,
          label: 'Server',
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
    },
    cloudstack: {
      label: 'Apache CloudStack',
      order: 1
    },
    mainframe: {
      label: 'IBM Z Mainframe',
      order: 9,
      subsystems: {
        cpc: {
          label: 'CPC',
          aliases: true,
          heatmap: [
            {
              label: 'CPU',
              key: 'cpc_processor_usage',
              percent: 'cpc_processor_usage'
            },
          ],
          overview: {
            variants: {
              "dpm": {
                sections: {
                  configuration: {
                    'System': {
                      keys: [
                        'status',
                        'machine_type',
                        'machine_model',
                        'machine_serial_number',

                        'software_model_permanent',
                        'iml_mode_uc',

                        'additional_status',

                        'msu_permanent',

                        'storage_total_installed',
                        'storage_customer_central',
                        'storage_hardware_system_area',
                      ]
                    },
                    'Processor': {
                      keys: [
                        'processor_count_general_purpose',
                        'processor_count_ifl',
                        'processor_count_iip',
                        'processor_count_aap',
                        'processor_count_icf',
                        'processor_count_spare',
                      ]
                    },
                  },
                  environment: ['lpar'],
                },
                graphs: [
                  {
                    label: "CPC Processor Usage",
                    partialMetrics: [
                      {
                        metric: 'cpc_processor_usage',
                        type: 'line',
                        color: Color.palette.redDark,
                        stacked: false
                      },
                    ]
                  },
                  //{
                  //  label: "Channel Usage %",
                  //  partialMetrics: [
                  //    {
                  //      metric: 'channel_usage',
                  //      type: 'line',
                  //      color: Color.palette.redDark,
                  //      stacked: false
                  //    },
                  //  ]
                  //},
                  // DEV: temporary switch for DPM
                  {
                    label: "Network Adapter Usage",
                    partialMetrics: [
                      {
                        metric: 'network_usage',
                        type: 'line',
                        color: Color.palette.redDark,
                        stacked: false
                      },
                    ]
                  },
                  {
                    label: "Storage Adapter Usage",
                    partialMetrics: [
                      {
                        metric: 'storage_usage',
                        type: 'line',
                        color: Color.palette.redDark,
                        stacked: false
                      },
                    ]
                  },
                  {
                    label: "LPAR CPU %",
                    partialMetrics: [
                      {
                        metric: 'processor_usage',
                        type: 'line',
                        stacked: false
                      }
                    ],
                    childSubsystem: 'lpar'
                  },
                ],
                configurationTable: {
                  label: 'LPAR Configuration',
                  subsystem: 'lpar',
                  properties: [
                    //'status',
                    //'activation_mode',
                    //'current_processing_weight',
                    //'defined_capacity',
                    //'storage_central_allocation_current',
                    //'os_type',
                    //'os_name',
                    'status',
                    'current_cp_processing_weight',
                    'current_ifl_processing_weight',
                    'initial_memory',
                    'os_current_memory',
                    'reserved_memory',
                    'maximum_memory',
                    'os_type',
                    'os_name',
                    'description',
                  ]
                },
                performanceTable: {
                  label: 'LPAR Utilization (for selected time period on the top right)',
                  subsystem: 'lpar',
                  metrics: [
                    'processor_usage',
                    'network_usage',
                    'storage_usage',
                    'accelerator_usage',
                    'crypto_usage',
                    //'cp_processor_usage',
                    //'ifl_processor_usage',
                    //'icf_processor_usage',
                    //'iip_processor_usage',
                  ]
                }
              }
            },
            sections: {
              configuration: {
                'System': {
                  keys: [
                    'status',
                    'machine_type',
                    'machine_model',
                    'machine_serial_number',

                    'software_model_permanent',
                    'iml_mode_uc',

                    'additional_status',

                    'msu_permanent',

                    'storage_total_installed',
                    'storage_customer_central',
                    'storage_hardware_system_area',
                  ]
                }
              },
              environment: ['lpar'],
            },
            graphs: [
              {
                label: "CPC Processor Usage",
                partialMetrics: [
                  {
                    metric: 'cpc_processor_usage',
                    type: 'line',
                    color: Color.palette.redDark,
                    stacked: false
                  },
                ]
              },
              {
                label: "Channel Usage %",
                partialMetrics: [
                  {
                    metric: 'channel_usage',
                    type: 'line',
                    color: Color.palette.redDark,
                    stacked: false
                  },
                ]
              },
              {
                label: "LPAR CPU %",
                partialMetrics: [
                  {
                    metric: 'processor_usage',
                    type: 'line',
                    stacked: false
                  }
                ],
                childSubsystem: 'lpar'
              },
            ],
            configurationTable: {
              label: 'LPAR Configuration',
              subsystem: 'lpar',
              properties: [
                'status',
                'activation_mode',
                'current_processing_weight',
                'defined_capacity',
                'storage_central_allocation_current',
                'os_type',
                'os_name',
              ]
            },
            performanceTable: {
              label: 'LPAR Utilization (for selected time period on the top right)',
              subsystem: 'lpar',
              metrics: [
                'processor_usage',
                'cp_processor_usage',
                'ifl_processor_usage',
                'icf_processor_usage',
                'iip_processor_usage',
              ]
            }
          },
          configuration: {
            name: {
              label: "name",
            },
            status: {
              label: "Status",
            },
            iml_mode: {
              label: "IML Mode",
            },
            iml_mode_uc: {
              label: "IML Mode",
            },
            machine_type: {
              type: 'string',
              label: "Machine Type",
            },
            machine_model: {
              type: 'string',
              label: "Model",
            },
            machine_serial_number: {
              type: 'string',
              label: "Serial",
            },
            se_version: {
              label: "SE Version",
            },
            cpc_node_descriptor: {
              label: "CPC Node Descriptor",
            },
            on_off_cod_activation_date: {
              label: "On/Off COD Activation Date",
            },
            description: {
              label: "Description",
            },
            cbu_expiration_date: {
              label: "CBU Expiration Date",
            },
            class: {
              label: "Class",
            },
            last_used_activation_profile: {
              label: "Last Used Activation Profile",
            },
            does_wait_state_end_time_slice: {
              label: "Does Wait State End Time Slice",
            },
            object_id: {
              label: "Object ID",
            },
            additional_status: {
              label: "Additional Status",
            },
            object_uri: {
              label: "Object URI",
            },
            cbu_number_of_tests_left: {
              label: "CBU Number of Tests Left",
            },
            cpc_serial_number: {
              label: "CPC Serial Number",
            },
            cbu_activation_date: {
              label: "CBU Activation Date",
            },
            //parent: {
            //  label: "Parent"
            //},
            next_activation_profile_name: {
              label: "Next Activation Profile Name",
            },
            management_enablement_level: {
              label: "Management Enablement Level",
            },
            //
            // MSU + SW Model
            msu_permanent: {
              label: "MSU Permanent",
            },
            msu_permanent_plus_billable: {
              label: "MSU Permanent + Billable",
            },
            msu_permanent_plus_temporary: {
              label: "MSU Permanent + Temporary",
            },
            software_model_permanent: {
              label: "SW Model",
            },
            software_model_permanent_plus_temporary: {
              label: "software_model_permanent_plus_temporary",
            },
            software_model_permanent_plus_billable: {
              label: "software_model_permanent_plus_billable",
            },
            //
            // POWER
            cpc_power_saving_state: {
              label: "CPC Power Saving State",
            },
            cpc_power_saving: {
              label: "CPC Power Saving",
            },
            cpc_power_save_allowed: {
              label: "CPC Power Save Allowed",
            },
            cpc_power_rating: {
              label: "CPC Power Rating",
            },
            zcpc_power_rating: {
              label: "zCPC Power Rating",
            },
            zcpc_power_saving_state: {
              label: "zCPC Power Saving State",
            },
            cpc_power_cap_allowed: {
              label: "CPC Power Cap Allowed",
            },
            cpc_power_consumption: {
              ...metricTypes.power,
              label: "CPC Power Consumption",
            },
            zcpc_maximum_potential_power: {
              label: "zCPC Maximum Potential Power",
            },
            cpc_power_capping_state: {
              label: "CPC Power Capping State",
            },
            zcpc_power_capping_state: {
              label: "zCPC Power Capping State",
            },
            zcpc_power_cap_allowed: {
              label: "zCPC Power Cap Allowed",
            },
            zcpc_power_consumption: {
              ...metricTypes.power,
              label: "zCPC Power Consumption",
            },
            zcpc_power_save_allowed: {
              label: "zCPC Power Save Allowed",
            },
            zcpc_power_saving: {
              label: "zCPC Power Saving",
            },
            //
            // Environmentals
            zcpc_humidity: {
              //...metricTypes.percent,
              label: "Humidity [%]",
            },
            zcpc_heat_load: {
              ...metricTypes.power,
              label: "zCPC Heat Load",
            },
            zcpc_ambient_temperature: {
              ...metricTypes.temperature,
              label: "zCPC Ambient Temperature",
            },
            zcpc_exhaust_temperature: {
              ...metricTypes.temperature,
              label: "zCPC Exhaust Temperature",
            },
            zcpc_heat_load_forced_air: {
              ...metricTypes.power,
              label: "zCPC Heat Load Forced Air",
            },
            zcpc_heat_load_water: {
              ...metricTypes.power,
              label: "Heat Load Water",
            },
            zcpc_maximum_potential_heat_load: {
              ...metricTypes.power,
              label: "zCPC Max Potential Heat Load",
            },
            zcpc_dew_point: {
              ...metricTypes.temperature,
              label: "zCPC Dew Point",
            },
            //
            // Central Storage
            storage_customer_central: {
              ...metricTypes.memory,
              decimal: 0,
              label: "Storage Customer Central"
            },
            storage_hardware_system_area: {
              ...metricTypes.memory,
              decimal: 0,
              label: "Storage HSA"
            },
            storage_customer_available: {
              ...metricTypes.memory,
              decimal: 0,
              label: "Storage Customer Available"
            },
            storage_customer_expanded: {
              ...metricTypes.memory,
              decimal: 0,
              label: "Storage Customer Expanded"
            },
            storage_total_installed: {
              ...metricTypes.memory,
              decimal: 0,
              label: "Storage Total Installed" //NOTE - cap
            },
            storage_customer: {
              ...metricTypes.memory,
              decimal: 0,
              label: "Storage Customer"
            },
            //
            // PROCESSOR
            processor_count_general_purpose: {
              label: "General Purpose"
            },
            processor_count_ifl: {
              label: "IFL"
            },
            processor_count_iip: {
              label: "IIP"
            },
            processor_count_aap: {
              label: "AAP"
            },
            processor_count_icf: {
              label: "ICF"
            },
            processor_count_pending_general_purpose: {
              label: "General Purpose Pending"
            },
            processor_count_pending_aap: {
              label: "AAP Pending"
            },
            processor_count_spare: {
              label: "Spare"
            },
            processor_count_pending: {
              label: "Pending"
            },
            processor_count_pending_icf: {
              label: "ICF Pending"
            },
            processor_running_time_type: {
              label: "Processor Running Time Type"
            },
            processor_count_pending_service_assist: {
              label: "Service Assist Pending"
            },
            processor_count_service_assist: {
              label: "Service Assist"
            },
            processor_count_pending_iip: {
              label: "IIP Pending"
            },
            processor_count_defective: {
              label: "Defective"
            },
            processor_count_pending_ifl: {
              label: "IFL Pending"
            },
            processor_running_time: {
              label: "Running Time"
            },
            //
            // NETWORK
            network2_ipv4_alt_ipaddr: {
              label: "network2_ipv4_alt_ipaddr"
            },
            network1_ipv4_pri_ipaddr: {
              label: "network1_ipv4_pri_ipaddr"
            },
            lan_interface2_type: {
              label: "lan_interface2_type"
            },
            network1_ipv4_mask: {
              label: "network1_ipv4_mask"
            },
            network2_ipv4_mask: {
              label: "network2_ipv4_mask"
            },
            lan_interface1_type: {
              label: "lan_interface1_type"
            },
            network2_ipv4_pri_ipaddr: {
              label: "network2_ipv4_pri_ipaddr"
            },
            lan_interface1_address: {
              label: "lan_interface1_address"
            },
            lan_interface2_address: {
              label: "lan_interface2_address"
            },
            network1_ipv4_alt_ipaddr: {
              label: "network1_ipv4_alt_ipaddr"
            },

          },
          metrics: {
            cpc_processor_usage: {
              ...metricTypes.cpu_percent,
              metric: 'cpc_processor_usage',
              longLabel: 'CPC Processor Usage',
              label: 'Processor Usage'
            },
            channel_usage: {
              ...metricTypes.percent,
              metric: 'channel_usage',
              longLabel: 'Channel Usage',
              label: 'Channel Usage'
            },
            power_consumption_watts: {
              ...metricTypes.power,
              metric: 'power_consumption_watts',
              longLabel: 'Power Consumption',
              label: 'Power Consumption'
            },
            temperature_celsius: {
              ...metricTypes.temperature,
              metric: 'temperature_celsius',
              longLabel: 'Temperature',
              label: 'Temperature'
            },
            // DPM only
            network_usage: {
              ...metricTypes.percent,
              metric: 'network_usage',
              longLabel: 'Network Adapter Usage',
              label: 'Network Adapter Usage'
            },
            storage_usage: {
              ...metricTypes.percent,
              metric: 'storage_usage',
              longLabel: 'Storage Adapter Usage',
              label: 'Storage Adapter Usage'
            },
            accelerator_usage: {
              ...metricTypes.percent,
              metric: 'accelerator_usage',
              longLabel: 'Accelerator Adapter Usage',
              label: 'Accelerator Adapter Usage'
            },
            crypto_usage: {
              ...metricTypes.percent,
              metric: 'crypto_usage',
              longLabel: 'Crypto Adapter Usage',
              label: 'Crypto Adapter Usage'
            },
            // Processor usage (processor type, shared/ded)
            cp_shared_processor_usage: {
              ...metricTypes.cpu_percent,
              metric: 'cp_shared_processor_usage',
              longLabel: 'CP Shared Processor Usage',
              label: 'CP'
            },
            cp_dedicated_processor_usage: {
              ...metricTypes.cpu_percent,
              metric: 'cp_dedicated_processor_usage',
              longLabel: 'CP Dedicated Processor Usage',
              label: 'CP'
            },
            ifl_shared_processor_usage: {
              ...metricTypes.cpu_percent,
              metric: 'ifl_shared_processor_usage',
              longLabel: 'IFL Shared Processor Usage',
              label: 'IFL'
            },
            ifl_dedicated_processor_usage: {
              ...metricTypes.cpu_percent,
              metric: 'ifl_dedicated_processor_usage',
              longLabel: 'IFL Dedicated Processor Usage',
              label: 'IFL'
            },
            icf_shared_processor_usage: {
              ...metricTypes.cpu_percent,
              metric: 'icf_shared_processor_usage',
              longLabel: 'ICF Shared Processor Usage',
              label: 'ICF'
            },
            icf_dedicated_processor_usage: {
              ...metricTypes.cpu_percent,
              metric: 'icf_dedicated_processor_usage',
              longLabel: 'ICF Dedicated Processor Usage',
              label: 'ICF'
            },
            iip_shared_processor_usage: {
              ...metricTypes.cpu_percent,
              metric: 'iip_shared_processor_usage',
              longLabel: 'IIP Shared Processor Usage',
              label: 'IIP'
            },
            iip_dedicated_processor_usage: {
              ...metricTypes.cpu_percent,
              metric: 'iip_dedicated_processor_usage',
              longLabel: 'IIP Dedicated Processor Usage',
              label: 'IIP'
            },
            aap_shared_processor_usage: {
              ...metricTypes.cpu_percent,
              metric: 'aap_shared_processor_usage',
              longLabel: 'AAP Shared Processor Usage',
              label: 'AAP'
            },
            aap_dedicated_processor_usage: {
              ...metricTypes.cpu_percent,
              metric: 'aap_dedicated_processor_usage',
              longLabel: 'AAP Dedicated Processor Usage',
              label: 'AAP'
            },
            // All shared/ded
            all_shared_processor_usage: {
              ...metricTypes.cpu_percent,
              metric: 'all_shared_processor_usage',
              longLabel: 'All Shared Processor Usage',
              label: 'All Shared Usage'
            },
            all_dedicated_processor_usage: {
              ...metricTypes.cpu_percent,
              metric: 'all_dedicated_processor_usage',
              longLabel: 'All Dedicated Processor Usage',
              label: 'All Dedicated Usage'
            },
            // All processor usage
            cp_all_processor_usage: {
              ...metricTypes.cpu_percent,
              metric: 'cp_all_processor_usage',
              longLabel: 'CP All Processor Usage',
              label: 'CP'
            },
            ifl_all_processor_usage: {
              ...metricTypes.cpu_percent,
              metric: 'ifl_all_processor_usage',
              longLabel: 'IFL All Processor Usage',
              label: 'IFL'
            },
            icf_all_processor_usage: {
              ...metricTypes.cpu_percent,
              metric: 'icf_all_processor_usage',
              longLabel: 'ICF All Processor Usage',
              label: 'ICF'
            },
            iip_all_processor_usage: {
              ...metricTypes.cpu_percent,
              metric: 'iip_all_processor_usage',
              longLabel: 'IIP All Processor Usage',
              label: 'IIP'
            },
          },
          excluded: {
            reporter: [
              'cp_shared_processor_usage',
              'cp_dedicated_processor_usage',
              'ifl_shared_processor_usage',
              'ifl_dedicated_processor_usage',
              'icf_shared_processor_usage',
              'icf_dedicated_processor_usage',
              'iip_shared_processor_usage',
              'iip_dedicated_processor_usage',
              'aap_shared_processor_usage',
              'aap_dedicated_processor_usage',

            ],
            alerting: [
              'cp_shared_processor_usage',
              'cp_dedicated_processor_usage',
              'ifl_shared_processor_usage',
              'ifl_dedicated_processor_usage',
              'icf_shared_processor_usage',
              'icf_dedicated_processor_usage',
              'iip_shared_processor_usage',
              'iip_dedicated_processor_usage',
              'aap_shared_processor_usage',
              'aap_dedicated_processor_usage',
            ],
            customGroup: [
              'cp_shared_processor_usage',
              'cp_dedicated_processor_usage',
              'ifl_shared_processor_usage',
              'ifl_dedicated_processor_usage',
              'icf_shared_processor_usage',
              'icf_dedicated_processor_usage',
              'iip_shared_processor_usage',
              'iip_dedicated_processor_usage',
              'aap_shared_processor_usage',
              'aap_dedicated_processor_usage',
            ]
          },
        },
        channel: {
          label: 'Channel',
          parent: 'cpc',
          aliases: true,
          configuration: {
          },
          metrics: {
            channel_usage: {
              ...metricTypes.percent,
              metric: 'channel_usage',
              longLabel: 'Channel Usage',
              label: 'Channel Usage'
            },
          },
          //// CPC has channel total metric
          //excludedTools: [
          //  'all'
          //],
        },
        // "hipersockets",
        // "osa",
        // "ficon",
        // "roce",
        // "crypto",
        // "accelerator",
        adapter: {
          label: 'Adapter',
          parent: 'cpc',
          aliases: true,
          configuration: {
            // shared + crypto
            object_uri: {
              label: "object_uri"
            },
            adapter_family: {
              label: "adapter_family"
            },
            class: {
              label: "class"
            },
            card_location: {
              label: "Card Location"
            },
            tke_commands_enabled: {
              label: "tke_commands_enabled"
            },
            io_domain: {
              label: "io_domain"
            },
            status: {
              label: "Status"
            },
            crypto_number: {
              label: "crypto_number"
            },
            udx_loaded: {
              label: "udx_loaded"
            },
            drawer: {
              label: "Drawer"
            },
            name: {
              label: "Name"
            },
            detected_card_type: {
              label: "Detected Card Type"
            },
            type: {
              label: "Type"
            },
            parent: {
              label: "parent"
            },
            state: {
              label: "State"
            },
            adapter_id: {
              label: "ID"
            },
            object_id: {
              label: "object_id"
            },
            description: {
              label: "Description"
            },
            crypto_type: {
              label: "Crypto Type"
            },
            physical_channel_status: {
              label: "Physical Channel Status"
            },
            port_count: {
              label: "Port Count"
            },
            used_capacity: {
              label: "Used Capacity"
            },
            allowed_capacity: {
              label: "Allowed Capacity"
            },
            // RoCE, FICON
            maximum_total_capacity: {
              label: "Max Total Capacity"
            },
            configured_capacity: {
              label: "Configured Capacity"
            },
            // OSA
            channel_path_id: {
              label: "Channel Path ID"
            },
            module_type: {
              label: "Module Type"
            },
          },
          metrics: {
            adapter_usage: {
              ...metricTypes.percent,
              metric: 'adapter_usage',
              longLabel: 'Adapter Usage',
              label: 'Adapter Usage'
            },
          },
        },
        storage_group: {
          label: 'Storage Group',
          parent: 'cpc',
          excludedTools: {
            all: true
          },
          configuration: {
            direct_connection_count: {
              label: "Direct Connection Count"
            },
            parent: {
              label: "parent"
            },
            class: {
              label: "class"
            },
            max_partitions: {
              label: "Max LPARs"
            },
            object_uri: {
              label: "object_uri"
            },
            cpc_uri: {
              label: "cpc_uri"
            },
            type: {
              label: "Type"
            },
            associated_lpar_name: {
              label: "LPAR"
            },
            associated_lpar_id: {
              label: "LPAR",
              type: 'item'
            },
            connectivity: {
              label: "Connectivity"
            },
            fulfillment_state: {
              label: "Fulfillment State"
            },
            active_max_partitions: {
              label: "Active Max Partitions"
            },
            description: {
              label: "Description"
            },
            active_connectivity: {
              label: "Active Connectivity"
            },
            name: {
              label: "name"
            },
            object_id: {
              label: "object_id"
            },
          },
        },
        storage_volume: {
          label: 'Volume',
          parent: 'cpc',
          excludedTools: {
            all: true
          },
          configuration: {
            name: {
              label: "name"
            },
            description: {
              label: "Description"
            },
            uuid: {
              label: "uuid"
            },
            associated_lpar_name: {
              label: "LPAR"
            },
            associated_lpar_id: {
              label: "LPAR",
              type: 'item'
            },
            element_id: {
              label: "element_id"
            },
            parent: {
              label: "parent"
            },
            size: {
              ...metricTypes.memory,
              decimal: 0,
              label: "Size"
            },
            active_size: {
              ...metricTypes.memory,
              decimal: 0,
              label: "Active Size"
            },
            class: {
              label: "class"
            },
            fulfillment_state: {
              label: "Fulfillment State"
            },
            usage: {
              label: "Usage"
            },
            element_uri: {
              label: "element_uri"
            },
          },
        },
        nic: {
          label: 'NIC',
          parent: 'lpar',
          aliases: true,
          configuration: {
            class: {
              label: "class"
            },
            function_number: {
              label: "function_number"
            },
            vlan_type: {
              label: "vlan_type"
            },
            function_range: {
              label: "function_range"
            },
            parent: {
              label: "parent"
            },
            mac_address: {
              label: "mac_address"
            },
            network_adapter_port_uri: {
              label: "network_adapter_port_uri"
            },
            ssc_ip_address: {
              label: "ssc_ip_address"
            },
            vlan_id: {
              label: "vlan_id"
            },
            ssc_ip_address_type: {
              label: "ssc_ip_address_type"
            },
            name: {
              label: "name"
            },
            description: {
              label: "description"
            },
            ssc_mask_prefix: {
              label: "ssc_mask_prefix"
            },
            type: {
              label: "type"
            },
            device_number: {
              label: "device_number"
            },
            element_id: {
              label: "element_id"
            },
            element_uri: {
              label: "element_uri"
            },
          },
          metrics: {
            bytes_per_second_sent: {
              ...metricTypes.throughput,
              metric: 'bytes_per_second_sent',
              longLabel: 'Data Out',
              label: 'Data Out'
            },
            bytes_per_second_received: {
              ...metricTypes.throughput,
              metric: 'bytes_per_second_received',
              longLabel: 'Data In',
              label: 'Data In'
            },
          },
        },
        processor: {
          label: 'Processor',
          parent: 'cpc',
          aliases: true,
          configuration: {
          },
          metrics: {
            processor_usage: {
              ...metricTypes.percent,
              metric: 'processor_usage',
              longLabel: 'Processor Usage',
              label: 'Processor Usage'
            },
            smt_usage: {
              ...metricTypes.percent,
              metric: 'smt_usage',
              longLabel: 'SMT Usage',
              label: 'SMT Usage'
            },
            thread_0_usage: {
              ...metricTypes.percent,
              metric: 'thread_0_usage',
              longLabel: 'Thread 0 Usage',
              label: 'Thread 0 Usage'
            },
            thread_1_usage: {
              ...metricTypes.percent,
              metric: 'thread_1_usage',
              longLabel: 'Thread 1 Usage',
              label: 'Thread 1 Usage'
            },
          },
          excludedTools: {
            all: true
          },
        },
        lpar: {
          label: 'LPAR',
          parent: 'cpc',
          aliases: true,
          heatmap: [
            {
              label: 'CPU',
              key: 'processor_usage',
              percent: 'processor_usage'
            },
          ],
          configuration: {
            cluster_name: {
              label: "Cluster"
            },
            current_cf_processing_weight: {
              label: "Weight"
            },
            //parent: {
            //  label: "Parent"
            //},
            status: {
              label: "Status"
            },
            initial_ziip_processing_weight: {
              label: "Initial zIIP Processing Weight"
            },
            maximum_ifl_processing_weight: {
              label: "Maximum IFL Processing Weight"
            },
            last_used_activation_profile: {
              label: "Last Used Activation Profile"
            },
            os_level: {
              label: "OS Level"
            },
            activation_mode: {
              label: "Activation Mode"
            },
            minimum_ziip_processing_weight: {
              label: "Minimum zIIP Processing Weight"
            },
            os_type: {
              label: "OS Type"
            },
            initial_aap_processing_weight: {
              label: "Initial AAP Processing Weight"
            },
            partition_identifier: {
              label: "Partition Identifier"
            },
            initial_aap_processing_weight_capped: {
              label: "Initial AAP Processing Weight Capped"
            },
            minimum_cf_processing_weight: {
              label: "Minimum CF Processing Weight"
            },
            name: {
              label: "Name"
            },
            maximum_processing_weight: {
              label: "Maximum Processing Weight"
            },
            object_uri: {
              label: "Object URI"
            },
            description: {
              label: "Description"
            },
            current_ziip_processing_weight: {
              label: "Current zIIP Processing Weight"
            },
            defined_capacity: {
              label: "Defined Capacity [MSU/hour]"
            },
            initial_ifl_processing_weight: {
              label: "Initial IFL Processing Weight"
            },
            partition_number: {
              label: "Partition Number"
            },
            initial_processing_weight: {
              label: "Initial Processing Weight"
            },
            minimum_aap_processing_weight: {
              label: "Minimum AAP Processing Weight"
            },
            minimum_ifl_processing_weight: {
              label: "Minimum IFL Processing Weight"
            },
            current_aap_processing_weight: {
              label: "Current AAP Processing Weight"
            },
            current_aap_processing_weight_capped: {
              label: "Current AAP Processing Weight Capped"
            },
            maximum_aap_processing_weight: {
              label: "Maximum AAP Processing Weight"
            },
            current_ifl_processing_weight_capped: {
              label: "Current IFL Processing Weight Capped"
            },
            next_activation_profile_name: {
              label: "Next Activation Profile Name"
            },
            additional_status: {
              label: "Additional Status"
            },
            initial_cf_processing_weight: {
              label: "Initial CF Processing Weight"
            },
            sysplex_name: {
              label: "Sysplex Name"
            },
            object_id: {
              label: "Object ID"
            },
            maximum_ziip_processing_weight: {
              label: "Maximum zIIP Processing Weight"
            },
            os_ipl_token: {
              label: "OS IPL Token"
            },
            os_name: {
              label: "OS Name"
            },
            initial_ifl_processing_weight_capped: {
              label: "Initial IFL Processing Weight Capped"
            },
            group_profile_uri: {
              label: "Group Profile URI"
            },
            initial_cf_processing_weight_capped: {
              label: "Initial CF Processing Weight Capped"
            },
            current_ifl_processing_weight: {
              label: "IFL Weight"
            },
            current_ziip_processing_weight_capped: {
              label: "Current zIIP Processing Weight Capped"
            },
            class: {
              label: "Class"
            },
            maximum_cf_processing_weight: {
              label: "Maximum CF Processing Weight"
            },
            minimum_processing_weight: {
              label: "Minimum Processing Weight"
            },
            current_processing_weight: {
              label: "Current Processing Weight"
            },
            initial_ziip_processing_weight_capped: {
              label: "Initial zIIP Processing Weight Capped"
            },
            current_cf_processing_weight_capped: {
              label: "Current CF Processing Weight Capped"
            },
            group_profile_capacity: {
              label: "Group Profile Capacity"
            },
            storage_central_allocation_current: {
              ...metricTypes.memory,
              decimal: 0,
              label: "Central Storage Allocation"
            },

            //
            // HMC 2.15+
            //
            storage_central_allocation: {
              ...metricTypes.memory,
              decimal: 0,
              label: "Storage Central Allocation"
            },
            number_ifl_processors: {
              label: "Number IFL Processors"
            },
            number_reserved_ziip_processors: {
              label: "Number Reserved zIIP Processors"
            },
            is_ziip_capacity_boost_active: {
              label: "Is zIIP Capacity Boost Active"
            },
            initial_cbp_processing_weight_capped: {
              label: "Initial CBP Processing Weight Capped"
            },
            current_processing_weight_capped: {
              label: "Current Processing Weight Capped"
            },
            number_general_purpose_cores: {
              label: "General Purpose [Cores]"
            },
            number_reserved_ifl_cores: {
              label: "IFL Res [Cores]"
            },
            number_reserved_ziip_cores: {
              label: "IIP Res [Cores]"
            },
            number_ifl_cores: {
              label: "IFL [Cores]"
            },
            number_reserved_icf_cores: {
              label: "ICF Res [Cores]"
            },
            number_icf_cores: {
              label: "ICF [Cores]"
            },
            number_ziip_cores: {
              label: "IIP [Cores]"
            },
            number_reserved_general_purpose_cores: {
              label: "General Purpose Res [Cores]"
            },
            last_used_load_parameter: {
              label: "Last Used Load Parameter"
            },
            last_used_logical_unit_number: {
              label: "Last Used Logical Unit Number"
            },
            maximum_vfm_storage: {
              label: "Maximum VFM Storage"
            },
            number_ziip_processors: {
              label: "IIP"
            },
            number_reserved_icf_processors: {
              label: "ICF Res"
            },
            last_used_world_wide_port_name: {
              label: "Last Used WWPN"
            },
            program_status_word_information: {
              label: "Program Status Word Information"
            },
            initial_cbp_processing_weight: {
              label: "Initial CBP Processing Weight"
            },
            maximum_cbp_processing_weight: {
              label: "Maximum CBP Processing Weight"
            },
            number_reserved_ifl_processors: {
              label: "IFL Res"
            },
            last_used_boot_record_logical_block_address: {
              label: "last_used_boot_record_logical_block_address"
            },
            last_used_disk_partition_id: {
              label: "last_used_disk_partition_id"
            },
            number_icf_processors: {
              label: "ICF",
            },
            last_used_operating_system_specific_load_parameters: {
              label: "last_used_operating_system_specific_load_parameters"
            },
            current_vfm_storage: {
              label: "current_vfm_storage"
            },
            number_reserved_general_purpose_processors: {
              label: "General Purpose Res"
            },
            initial_processing_weight_capped: {
              label: "initial_processing_weight_capped"
            },
            has_operating_system_messages: {
              label: "has_operating_system_messages"
            },
            is_secure_execution_enabled: {
              label: "is_secure_execution_enabled"
            },
            last_used_load_type: {
              label: "last_used_load_type"
            },
            storage_expanded_allocation: {
              label: "storage_expanded_allocation"
            },
            workload_manager_enabled: {
              label: "workload_manager_enabled"
            },
            minimum_cbp_processing_weight: {
              label: "minimum_cbp_processing_weight"
            },
            processor_usage: {
              label: "processor_usage"
            },
            current_cbp_processing_weight: {
              label: "current_cbp_processing_weight"
            },
            number_general_purpose_processors: {
              label: "number_general_purpose_processors"
            },
            last_used_load_address: {
              label: "last_used_load_address"
            },
            current_cbp_processing_weight_capped: {
              label: "current_cbp_processing_weight_capped"
            },
            initial_vfm_storage: {
              label: "initial_vfm_storage"
            },
            is_sub_capacity_boost_active: {
              label: "is_sub_capacity_boost_active"
            },
            has_important_unviewed_operating_system_messages: {
              label: "has_important_unviewed_operating_system_messages"
            },
            // DPM only
            initial_memory: {
              ...metricTypes.memory,
              decimal: 0,
              label: "Initial Memory"
            },
            os_current_memory: {
              ...metricTypes.memory,
              decimal: 0,
              label: "OS Current Memory"
            },
            reserved_memory: {
              ...metricTypes.memory,
              decimal: 0,
              label: "Reserved Memory"
            },
            maximum_memory: {
              ...metricTypes.memory,
              decimal: 0,
              label: "Max Memory"
            },
            current_cp_processing_weight: {
              label: "CP Weight"
            },
            //current_ifl_processing_weight: {
          },
          metrics: {
            processor_usage: {
              ...metricTypes.cpu_percent,
              metric: 'processor_usage',
              longLabel: 'Processor Usage',
              label: 'Processor Usage'
            },
            zvm_paging_rate: {
              ...metricTypes.cpu_percent,
              metric: 'zvm_paging_rate',
              longLabel: 'zVM Paging Rate',
              label: 'zVM Paging Rate'
            },
            cp_processor_usage: {
              ...metricTypes.cpu_percent,
              metric: 'cp_processor_usage',
              longLabel: 'CP Processor Usage',
              label: 'CP Processor Usage'
            },
            ifl_processor_usage: {
              ...metricTypes.cpu_percent,
              metric: 'ifl_processor_usage',
              longLabel: 'IFL Processor Usage',
              label: 'IFL Processor Usage'
            },
            icf_processor_usage: {
              ...metricTypes.cpu_percent,
              metric: 'icf_processor_usage',
              longLabel: 'ICF Processor Usage',
              label: 'ICF Processor Usage'
            },
            iip_processor_usage: {
              ...metricTypes.cpu_percent,
              metric: 'iip_processor_usage',
              longLabel: 'zIIP Processor Usage',
              label: 'zIIP Processor Usage'
            },
            // DPM only
            network_usage: {
              ...metricTypes.percent,
              metric: 'network_usage',
              longLabel: 'Network Adapter Usage',
              label: 'Network Adapter Usage'
            },
            storage_usage: {
              ...metricTypes.percent,
              metric: 'storage_usage',
              longLabel: 'Storage Adapter Usage',
              label: 'Storage Adapter Usage'
            },
            accelerator_usage: {
              ...metricTypes.percent,
              metric: 'accelerator_usage',
              longLabel: 'Accelerator Adapter Usage',
              label: 'Accelerator Adapter Usage'
            },
            crypto_usage: {
              ...metricTypes.percent,
              metric: 'crypto_usage',
              longLabel: 'Crypto Adapter Usage',
              label: 'Crypto Adapter Usage'
            },
          },
        },
      },
    },
    fusioncompute: {
      label: 'FusionCompute',
      order: 5
    },
    morpheus: {
      ...morpheusTechnologyDefinition,
      granularity: MetricGranularity.FIVE_MINUTES,
    },
    as400: {
      label: 'OS Agent (IBM i)',
      order: 44,
      subsystems: {
        server: {
          customLinks: true,
          pingable: true,
          label: 'Server',
          metrics: {
            jobs_in_system: {
              unit: UNIT.count,
              shortcut: SHORTCUT.count,
              defaultPrecision: 0,
              metric: 'jobs_in_system',
              label: 'JOBS total',
              longLabel: 'JOBS total',
            },
            active_jobs_in_system: {
              metric: 'active_jobs_in_system',
              unit: UNIT.count,
              shortcut: SHORTCUT.count,
              defaultPrecision: 0,
              label: 'JOBS active',
              longLabel: 'JOBS active',
            },
            active_threads_in_system: {
              unit: UNIT.count,
              shortcut: SHORTCUT.count,
              defaultPrecision: 0,
              metric: 'active_threads_in_system',
              longLabel: 'THREADS',
              label: 'THREADS',
            },
          },
          configuration: {
            version: {
              label: 'version',
              detection: true
            },
            version_date: {
              label: 'version_date'
            },
            ip_address: {
              label: 'Address'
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
              'cpu_utilization_percent_max',
              'cpu_cores'
            ]
          }
        },
        shrpool: {
          label: 'Shared Pool',
          parent: `server`,
          metrics: {
            threads: {
              unit: UNIT.count,
              shortcut: SHORTCUT.count,
              defaultPrecision: 0,
              metric: 'threads',
              longLabel: 'Threads',
              label: 'Threads',
            },
            database_pages: {
              unit: UNIT.count,
              shortcut: SHORTCUT.count,
              defaultPrecision: 0,
              metric: 'database_pages',
              longLabel: 'Database Pages',
              label: 'Database Pages',
            },
            non_database_pages: {
              unit: UNIT.count,
              shortcut: SHORTCUT.count,
              defaultPrecision: 0,
              metric: 'non_database_pages',
              longLabel: 'Non Database Pages',
              label: 'Non Database Pages',
            },
            database_faults: {
              unit: UNIT.count,
              shortcut: SHORTCUT.count,
              defaultPrecision: 0,
              metric: 'database_faults',
              longLabel: 'Database Faults',
              label: 'Database Faults',
            },
            non_database_faults: {
              unit: UNIT.count,
              shortcut: SHORTCUT.count,
              defaultPrecision: 0,
              metric: 'non_database_faults',
              longLabel: 'Non Database Faults',
              label: 'Non Database Faults',
            },
            size: {
              ...metricTypes.memory,
              metric: 'size',
              defaultPrecision: 1,
              defaultPrefix: UNIT_PREFIX.giga,
              longLabel: 'Memory Used',
              label: 'Memory Used',
            },
          },
          configuration: {
            paging_option: {
              label: 'paging_option'
            },
          },
        },
        lan: {
          label: 'LAN',
          parent: `server`,
          metrics: {
            total_bytes_recv: {
              ...metricTypes.throughput,
              metric: 'total_bytes_recv',
              label: 'Read',
            },
            total_bytes_sent: {
              ...metricTypes.throughput,
              metric: 'total_bytes_sent',
              label: 'Write',
            },
            total_packets_recv: {
              ...metricTypes.packets_per_second,
              metric: 'total_packets_recv',
              label: 'Read Packets',
            },
            total_packets_sent: {
              ...metricTypes.packets_per_second,
              metric: 'total_packets_sent',
              longLabel: 'Write Packets',
              label: 'Write',
            },
            total_inbound_packets_discarded: {
              ...metricTypes.packets_per_second,
              metric: 'total_inbound_packets_discarded',
              longLabel: 'Read Discarded',
              label: 'Read',
            },
            total_outbound_packets_discarded: {
              ...metricTypes.packets_per_second,
              metric: 'total_outbound_packets_discarded',
              longLabel: 'Write Discarded',
              label: 'Write',
            },
          },
          configuration: {
            line_type: {
              label: 'line_type'
            },
            mac_addr: {
              label: 'mac_addr'
            },
            status: {
              label: 'status'
            },
          },
        },
        asp: {
          label: 'ASP',
          parent: `server`,
          metrics: {
            mem_alloc: {
              ...metricTypes.memory,
              metric: 'mem_alloc',
              longLabel: 'ASP Used',
              label: 'ASP Used',
            },
            mem_free: {
              ...metricTypes.memory,
              metric: 'mem_free',
              longLabel: 'ASP FREE',
              label: 'ASP Free',
            },
            mem_alloc_perc: {
              ...metricTypes.percent,
              metric: 'mem_alloc_perc',
              longLabel: 'ASP MEM PERC',
              label: 'ASP MEM PERC',
            },
            io_to_memory: {
              ...metricTypes.iops,
              metric: 'io_to_memory',
              label: 'Read',
            },
            io_from_memory: {
              ...metricTypes.iops,
              metric: 'io_from_memory',
              label: 'Write',
            },
            data_to_memory: {
              ...metricTypes.throughput,
              metric: 'data_to_memory',
              label: 'Read',
            },
            data_from_memory: {
              ...metricTypes.throughput,
              metric: 'data_from_memory',
              label: 'Write',
            },
            disk_busy: {
              ...metricTypes.percent,
              metric: 'disk_busy',
              longLabel: 'Disk busy',
              label: 'Disk busy',
            },
            disk_io_aggreg: {
              unit: UNIT.count,
              shortcut: SHORTCUT.count,
              defaultPrecision: 0,
              metric: 'disk_io_aggreg',
              longLabel: 'Disk IO aggregated',
              label: 'Disk IO aggregated',
            },
            svc_time: {
              ...metricTypes.latency,
              metric: 'svc_time',
              longLabel: 'Disk service',
              label: 'SVC',
            },
            wait_time: {
              ...metricTypes.latency,
              metric: 'wait_time',
              longLabel: 'Disk wait',
              label: 'Wait',
            },
            latency_time: {
              ...metricTypes.latency,
              metric: 'latency_time',
              longLabel: 'Disk latency',
              label: 'Latency Total',
            },
          },
          configuration: {
            bubble: {
              label: 'bubble'
            },
            disk_serial: {
              label: 'disk_serial'
            },
          },
        },
        job: {
          label: 'JOB',
          parent: `server`,
          excludedTools: {
            all: true
          },
          metrics: {
            percent_used: {
              ...metricTypes.percent,
              metric: 'percent_used',
              defaultPrecision: 1,
              longLabel: 'CPU aggreg',
              label: 'CPU aggreg',
              minY: undefined
            },
            diskIO_total: {
              unit: UNIT.count,
              shortcut: SHORTCUT.count,
              defaultPrecision: 0,
              metric: 'diskIO_total',
              longLabel: 'IO TOP',
              label: 'IO TOP',
            },
            proctime_total: {
              ...metricTypes.cpu_core,
              defaultPrecision: 1,
              metric: 'proctime_total',
              longLabel: 'CPU TOP',
              label: 'CPU TOP',
            },
          },
          configuration: {
            jobtype: {
              label: 'jobtype'
            },
            job_user: {
              label: 'job_user'
            },
            jobfunction: {
              label: 'jobfunction'
            },
            jobstatus: {
              label: 'jobstatus'
            },
            jobnumber: {
              label: 'jobnumber'
            },
            jobname: {
              label: 'jobname'
            },
          },
        },
      },
    },
  };
}
