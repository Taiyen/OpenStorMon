import { CHART_TYPE, METRIC_AGGREGATE } from '@const/pageResponse.constants';
import { StoragePages } from '@xormon/service/menu/menu/Stor';
import { ITechnologyHwType } from '../../Classes';
import { IStorageSubsystem } from './common/types';
import { storageConfigurations, storagePages } from './common/configurations';
import { storageMetrics } from './common/metrics';
import { defaultTemplate } from './common/shared';
import { storageTabs } from './common/tabs';

export const cohesity: ITechnologyHwType<IStorageSubsystem> = {
  // should be something like:
  // cohesity: CohesityMenuCall...
  // whateverCore[storageName] = getStorageMenu(storageName)
  // whateverCore[storageName] = StorageMenu[storageName]
  // whateverCore.storageName = StorageMenu.storageName
  label: 'Cohesity',
  heatmap: true,
  pages: [
    StoragePages.totals,
    StoragePages.heatmap,
    StoragePages.healthStatus,
    StoragePages.configuration,
    StoragePages.capacity,
  ],
  subsystems: {
    device: {
      label: "Device",
      pingable: true,
      healthStatus: true,
      totals: {},
      single: {},
      configuration: {
        name: storageConfigurations.name,
        model: storageConfigurations.model,
        version: storageConfigurations.version,
        node_count: storageConfigurations.node_count,
        metadata_available: storageConfigurations.metadata_available,
        metadata_used: storageConfigurations.metadata_used,
        ip_address: storageConfigurations.ip_address,
      },
      metrics: {
        io_rate: storageMetrics.io_rate,
        read_io: storageMetrics.read_io,
        write_io: storageMetrics.write_io,
        data_rate: storageMetrics.data_rate,
        read: storageMetrics.read,
        write: storageMetrics.write,
        resp_t: storageMetrics.resp_t,
        resp_t_r: storageMetrics.resp_t_r,
        resp_t_w: storageMetrics.resp_t_w,
        capacity_total: storageMetrics.capacity_total,
        capacity_used: storageMetrics.capacity_used,
        capacity_free: storageMetrics.capacity_free,
        capacity_used_percent: storageMetrics.capacity_used_percent,
        capacity_data_in: storageMetrics.capacity_data_in,
        capacity_data_written: storageMetrics.capacity_data_written,
        capacity_data_reduction: storageMetrics.capacity_data_reduction,
        capacity_logical_usage: storageMetrics.capacity_logical_usage,
        capacity_storage_consumed: storageMetrics.capacity_storage_consumed,
      },
      overview: {
        sections: {
          configuration: {
            'System': { keys: ['model', 'version', 'serial', '<vendor>'] },
            'Network': { keys: ['ip_address'] }
          },
          healthStatus: true,
          capacity: true,
          environment: ['pool']
        },
        simpleGraphs: [
          { metric: 'io_rate', label: 'IO Rate' },
          { metric: 'read_io', label: 'IO Read' },
          { metric: 'write_io', label: 'IO Write' },
          { metric: 'data_rate', label: 'Data Rate' },
          { metric: 'read', label: 'Data Read' },
          { metric: 'write', label: 'Data Write' },
          { metric: 'resp_t', label: 'Latency' },
          { metric: 'resp_t_r', label: 'Latency Read' },
          { metric: 'resp_t_w', label: 'Latency Write' },
        ],
        performanceTable: {
          subsystem: 'pool',
          metrics: ['io_rate', 'read_io', 'write_io', 'data_rate', 'read', 'write', 'resp_t', 'resp_t_r', 'resp_t_w']
        }
      },
      template: defaultTemplate
    },
    cluster: {
      label: "Cluster",
      configuration: {
        name: storageConfigurations.name,
        model: storageConfigurations.model,
        version: storageConfigurations.version,
        node_count: storageConfigurations.node_count,
        metadata_available: storageConfigurations.metadata_available,
        metadata_used: storageConfigurations.metadata_used,
      },
      single: {},
      totals: {
        capacity: {
          label: 'Capacity',
          single: true,
          tabs: {
            capacity: {
              ...storageTabs.totals.capacity.sum_capacity,
              metrics: [
                {
                  ...storageMetrics.capacity_used,
                  type: CHART_TYPE.area,
                  aggregate: METRIC_AGGREGATE.sum,
                  stacked: true,
                  order: 0,
                },
                {
                  ...storageMetrics.capacity_free,
                  type: CHART_TYPE.area,
                  aggregate: METRIC_AGGREGATE.sum,
                  stacked: true,
                  order: 1,
                },
              ],
            },
            capacity_used_percent: storageTabs.totals.capacity.used_percent,
            capacity_data_in: storageTabs.totals.capacity.capacity_data_in,
            capacity_data_written: storageTabs.totals.capacity.capacity_data_written,
            capacity_data_reduction: storageTabs.totals.capacity.capacity_data_reduction,
            capacity_logical_usage: storageTabs.totals.capacity.capacity_logical_usage,
          },
        },
        io: {
          label: 'IO',
          single: true,
          tabs: {
            total: storageTabs.totals.io.sum_io,
            io_rate: storageTabs.totals.io.aggregated,
            read: storageTabs.totals.io.read,
            write: storageTabs.totals.io.write,
          }
        },
        data: {
          label: 'Data',
          single: true,
          tabs: {
            total: storageTabs.totals.data.sum_data,
            data_rate: {
              ...storageTabs.totals.data.aggregated,
              label: 'Data Rate',
            },
            read: storageTabs.totals.data.read,
            write: storageTabs.totals.data.write,
          },
        },
        resp_t: {
          label: 'Latency',
          single: true,
          tabs: {
            resp_t: storageTabs.totals.resp_t.total,
            resp_t_r: storageTabs.totals.resp_t.read,
            resp_t_w: storageTabs.totals.resp_t.write,
          },
        },
      }
    },
    node: {
      label: "Node",
      configuration: {
        // MADE IN StorageCustomPages.ts
        //export class CohesityConfigurationPage extends StorConfigurationPage
        sw_version: storageConfigurations.sw_version,
        node_type: storageConfigurations.node_type,
        disk_count: storageConfigurations.disk_count,
        removal_state: storageConfigurations.removal_state,
        capacity_node_total: storageConfigurations.capacity_node_total,
      },
      totals: {
        io: storagePages.totals.io,
        data: storagePages.totals.data,
        resp_t: storagePages.totals.resp_t,
        cpu: {
          label: 'CPU',
          tabs: {
            total: storageTabs.totals.cpu.sys,
          },
        },
        memory: {
          label: 'Memory',
          tabs: {
            total: storageTabs.totals.memory.memory,
          },
        },
      },
      single: {
        cpu_system: storageTabs.single.cpu.cpu_system,
        memory: storageTabs.single.memory.memory,
        read_io: storageTabs.single.io.read_io,
        write_io: storageTabs.single.io.write_io,
        io_rate: storageTabs.single.io.io_rate,
        read: storageTabs.single.data.read,
        write: storageTabs.single.data.write,
        data_rate: storageTabs.single.data.data_rate,
        resp_t: storageTabs.single.resp_t.resp_t,
        resp_t_r: storageTabs.single.resp_t.resp_t_r,
        resp_t_w: storageTabs.single.resp_t.resp_t_w,
      }
    },
    pool: {
      label: "Pool",
      configuration: {
        // pool total not found: pool could rise to capacity of ( node - other pools )
        // graph would not be very informative
        //...this.defaultPoolConfiguration,
        capacity_used: storageConfigurations.capacity_used,
        capacity_storage_consumed: storageConfigurations.capacity_storage_consumed,
        capacity_data_in: storageConfigurations.capacity_data_in,
        capacity_data_written: storageConfigurations.capacity_data_written,
        capacity_physical_usage: storageConfigurations.capacity_physical_usage,
        capacity_logical_usage: storageConfigurations.capacity_logical_usage,
      },
      totals: {
        io: storagePages.totals.io,
        data: storagePages.totals.data,
        resp_t: storagePages.totals.resp_t,
        capacity: {
          label: 'Capacity',
          tabs: {
            sum_capacity: storageTabs.totals.capacity.sum_capacity,
            capacity_storage_consumed: storageTabs.totals.capacity.capacity_storage_consumed,
            capacity_data_in: storageTabs.totals.capacity.capacity_data_in,
            capacity_data_written: storageTabs.totals.capacity.capacity_data_written,
            capacity_data_reduction: storageTabs.totals.capacity.capacity_data_reduction,
            capacity_logical_usage: storageTabs.totals.capacity.capacity_logical_usage,
          },
        },
      },
      single: {
        io_rate: storageTabs.single.io.io_rate,
        read_io: storageTabs.single.io.read_io,
        write_io: storageTabs.single.io.write_io,
        read: storageTabs.single.data.read,
        write: storageTabs.single.data.write,
        resp_t: storageTabs.single.resp_t.resp_t,
        resp_t_r: storageTabs.single.resp_t.resp_t_r,
        resp_t_w: storageTabs.single.resp_t.resp_t_w,
        sum_capacity: storageTabs.single.capacity.sum_capacity,
        capacity_storage_consumed: storageTabs.single.capacity.capacity_storage_consumed,
        capacity_data_in: storageTabs.single.capacity.capacity_data_in,
        capacity_data_written: storageTabs.single.capacity.capacity_data_written,
        capacity_data_reduction: storageTabs.single.capacity.capacity_data_reduction,
        capacity_logical_usage: storageTabs.single.capacity.capacity_logical_usage,
      },
    },
    drive: {
      label: "Drive",
      totals: {
        io: storagePages.totals.io,
        data: storagePages.totals.data,
        resp_t: storagePages.totals.resp_t,
        cpu: {
          label: 'Utilization',
          tabs: {
            total: storageTabs.totals.cpu.utilization,
          },
        },
      },
      single: {
        io_rate: storageTabs.single.io.io_rate,
        read_io: storageTabs.single.io.read_io,
        write_io: storageTabs.single.io.write_io,
        data_rate: storageTabs.single.data.data_rate,
        read: storageTabs.single.data.read,
        write: storageTabs.single.data.write,
        resp_t: storageTabs.single.resp_t.resp_t,
        resp_t_r: storageTabs.single.resp_t.resp_t_r,
        resp_t_w: storageTabs.single.resp_t.resp_t_w,
        utilization: storageTabs.single.cpu.utilization,
      },
    },
    port: {
      label: "Port",
      totals: {
        data: storagePages.totals.data,
        error: {
          label: 'Error',
          tabs: {
            read_error: storageTabs.totals.network.read_error,
            write_error: storageTabs.totals.network.write_error,
          },
        },
        packet: {
          label: 'Packet',
          tabs: {
            packet_rate: storageTabs.totals.network.packet_rate,
            read_packet: storageTabs.totals.network.read_packet,
            write_packet: storageTabs.totals.network.write_packet,
          },
        },
      },
      single: {
        read_io: storageTabs.single.data.read,
        write_io: storageTabs.single.data.write,
        read_packet: storageTabs.single.network.read_packet,
        write_packet: storageTabs.single.network.write_packet,
        read_error: storageTabs.single.network.read_error,
        write_error: storageTabs.single.network.write_error,
      },
    }
  }
};
