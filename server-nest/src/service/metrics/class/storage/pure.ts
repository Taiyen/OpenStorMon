import { CHART_TYPE, METRIC_AGGREGATE } from '@const/pageResponse.constants';
import { StoragePages } from '@xormon/service/menu/menu/Stor';
import { ITechnologyHwType } from '../../Classes';
import { IStorageSubsystem } from './common/types';
import { storageConfigurations, storageDefaultConfiguration, storagePages } from './common/configurations';
import { storageMetrics } from './common/metrics';
import { defaultOverview, defaultTemplate, defaultStorageTops } from './common/shared';
import { storageTabs } from './common/tabs';

export const pure: ITechnologyHwType<IStorageSubsystem> = {
  label: 'PureStorage',
  heatmap: true,
  pages: [
    StoragePages.totals,
    StoragePages.heatmap,
    StoragePages.configuration,
    StoragePages.capacity,
    StoragePages.healthStatus,
    StoragePages.mapping
  ],
  subsystems: {
    device: {
      label: "Device",
      pingable: true,
      healthStatus: true,
      totals: {},
      single: {},
      configuration: {
        node_name: storageConfigurations.node_name,
        id: storageConfigurations.id,
        ...storageDefaultConfiguration,
        apiVersion: storageConfigurations.apiVersion,
        ip_address: storageConfigurations.ip_address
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
        capacity_used_percent: storageMetrics.capacity_used_percent,
        capacity_free: storageMetrics.capacity_free,
        local_write_io: storageMetrics.local_write_io,
        mirrored_write_io: storageMetrics.mirrored_write_io,
        local_write: storageMetrics.local_write,
        mirrored_write: storageMetrics.mirrored_write,
        local_resp_t_w: storageMetrics.local_resp_t_w,
        mirrored_resp_t_w: storageMetrics.mirrored_resp_t_w,
        // total_reduction: this.metrics.total_reduction,
        //data_reduction: this.metrics.data_reduction,
        shared_space_capacity_used: storageMetrics.shared_space_capacity_used,
        volumes_capacity_used: storageMetrics.volumes_capacity_used,
        system_capacity_used: storageMetrics.system_capacity_used,
        virtual_capacity_total: storageMetrics.virtual_capacity_total,
        snapshot_capacity_used: storageMetrics.snapshot_capacity_used,
        // replication_capacity_used: this.metrics.replication_capacity_used,
      },
      overview: {
        ...defaultOverview,
        sections: {
          ...defaultOverview.sections,
          configuration: {
            ...defaultOverview.sections.configuration,
            'System': { keys: ['model', 'version', 'id', 'serial', 'apiVersion', '<vendor>'] },
          }
        }
      },
      template: defaultTemplate
    },
    pool: {
      label: 'Pool',
      totals: {
        io: {
          label: 'IO',
          tabs: {
            total: storageTabs.totals.io.sum_io,
            read: storageTabs.totals.io.read,
            write: storageTabs.totals.io.write_total_pure,
            local_write: storageTabs.totals.io.local_write,
            mirrored_write: storageTabs.totals.io.mirrored_write,

          },
        },
        data: {
          label: 'Data',
          tabs: {
            total: storageTabs.totals.data.sum_data,
            read: storageTabs.totals.data.read,
            write: storageTabs.totals.data.write_total_pure,
            local_write: storageTabs.totals.data.local_write,
            mirrored_write: storageTabs.totals.data.mirrored_write,

          }
        },
        resp_t: {
          label: 'Latency',
          tabs: {
            total: storageTabs.totals.resp_t.total,
            read: storageTabs.totals.resp_t.read,
            write: storageTabs.totals.resp_t.write,
            local_write: storageTabs.totals.resp_t.local_write,
            mirrored_write: storageTabs.totals.resp_t.mirrored_write
          },
        },
        capacity: {
          label: 'Capacity',
          tabs: {
            capacity: storageTabs.totals.capacity.sum_capacity_virtual,
            used: storageTabs.totals.capacity.used,
            used_percent: storageTabs.totals.capacity.used_percent,
            aggregated: {
              ...storageTabs.totals.capacity.sum_capacity,
              metrics: [
                {
                  ...storageMetrics.volumes_capacity_used,
                  type: CHART_TYPE.area,
                  aggregate: METRIC_AGGREGATE.sum,
                  stacked: true,
                  order: 0,
                },
                {
                  ...storageMetrics.snapshot_capacity_used,
                  type: CHART_TYPE.area,
                  aggregate: METRIC_AGGREGATE.sum,
                  stacked: true,
                  order: 1,
                },
                {
                  ...storageMetrics.shared_space_capacity_used,
                  type: CHART_TYPE.area,
                  aggregate: METRIC_AGGREGATE.sum,
                  stacked: true,
                  order: 2,
                },
                {
                  ...storageMetrics.system_capacity_used,
                  type: CHART_TYPE.area,
                  aggregate: METRIC_AGGREGATE.sum,
                  stacked: true,
                  order: 3,
                },
              ],
              label: 'Aggregated'
            },
            free: storageTabs.totals.capacity.free,
            virtual: storageTabs.totals.capacity.virtual,
            logical_capacity_used: storageTabs.totals.capacity.logical_capacity_used,
            data_reduction: storageTabs.totals.capacity.data_reduction_ratio,
            total_reduction: storageTabs.totals.capacity.total_reduction_ratio,
          },
        },
        block_size: {
          label: 'Block size',
          tabs: {
            total: storageTabs.totals.block_size.total
          },
        }
      },
      single: {
        io_rate: storageTabs.single.io.io_rate,
        data_rate: storageTabs.single.data.data_rate,
        read: storageTabs.single.data.read,
        write: storageTabs.single.data.write,
        local_write: storageTabs.single.data.local_write,
        mirrored_write: storageTabs.single.data.mirrored_write,
        read_io: storageTabs.single.io.read_io,
        write_io: storageTabs.single.io.write_io,
        local_write_io: storageTabs.single.io.local_write,
        mirrored_write_io: storageTabs.single.io.mirrored_write_io,
        resp_t: storageTabs.single.resp_t.resp_t,
        resp_t_r: storageTabs.single.resp_t.resp_t_r,
        resp_t_w: storageTabs.single.resp_t.resp_t_w,
        local_resp_t_w: storageTabs.single.resp_t.local_write,
        mirrored_resp_t_w: storageTabs.single.resp_t.mirrored_resp_t_w,
        capacity: storageTabs.single.capacity.sum_capacity_virtual,
        // capacity_used: this.tabs.single.capacity.capacity_used,
        capacity_used_percent: storageTabs.single.capacity.capacity_used_percent,
        logical_capacity_used: storageTabs.single.capacity.logical_capacity_used,
        data_reduction: storageTabs.single.capacity.data_reduction_ratio,
        total_reduction: storageTabs.single.capacity.total_reduction_ratio,
        //free: this.tabs.single.capacity.free,
        block_size: storageTabs.single.block_size.block_size,
        block_size_r: storageTabs.single.block_size.block_size_r,
        block_size_w: storageTabs.single.block_size.block_size_w,
      }
    },
    volume: {
      label: 'Volume',
      parent: 'pool',
      top: defaultStorageTops,
      totals: {
        io: {
          label: 'IO',
          tabs: {
            total: storageTabs.totals.io.sum_io,
            aggregated: storageTabs.totals.io.aggregated,
            read: storageTabs.totals.io.read,
            write: storageTabs.totals.io.write_total_pure,
            local_write: storageTabs.totals.io.local_write,
            mirrored_write: storageTabs.totals.io.mirrored_write,
          },
        },
        data: {
          label: 'Data',
          tabs: {
            total: storageTabs.totals.data.sum_data,
            aggregated: {
              ...storageTabs.totals.data.total,
              label: 'Aggregated',
            },
            read: storageTabs.totals.data.read,
            write: storageTabs.totals.data.write_total_pure,
            local_write: storageTabs.totals.data.local_write,
            mirrored_write: storageTabs.totals.data.mirrored_write,
          }
        },
        resp_t: {
          label: 'Latency',
          tabs: {
            total: storageTabs.totals.resp_t.total,
            //aggregated: {
            //  ...this.tabs.totals.resp_t.total,
            //  label: 'Aggregated',
            //},
            read: storageTabs.totals.resp_t.read,
            write: storageTabs.totals.resp_t.write,
            local_write: storageTabs.totals.resp_t.local_write,
            mirrored_write: storageTabs.totals.resp_t.mirrored_write,
            san_resp_t_r: storageTabs.totals.resp_t.san_resp_t_r,
            san_resp_t_w: storageTabs.totals.resp_t.san_resp_t_w,
            san_local_resp_t_w: storageTabs.totals.resp_t.san_local_resp_t_w,
            san_mirrored_resp_t_w: storageTabs.totals.resp_t.san_mirrored_resp_t_w,
            service_resp_t_r: storageTabs.totals.resp_t.service_resp_t_r,
            service_resp_t_w: storageTabs.totals.resp_t.service_resp_t_w,
            service_local_resp_t_w: storageTabs.totals.resp_t.service_local_resp_t_w,
            service_mirrored_resp_t_w: storageTabs.totals.resp_t.service_mirrored_resp_t_w,
            queue_resp_t_r: storageTabs.totals.resp_t.queue_resp_t_r,
            queue_resp_t_w: storageTabs.totals.resp_t.queue_resp_t_w,
            queue_local_resp_t_w: storageTabs.totals.resp_t.queue_local_resp_t_w,
            queue_mirrored_resp_t_w: storageTabs.totals.resp_t.queue_mirrored_resp_t_w,
            san_pure: storageTabs.totals.resp_t.san_pure,
            service_pure: storageTabs.totals.resp_t.service_pure,
            queue_pure: storageTabs.totals.resp_t.queue_pure,
          },
        },
        capacity: {
          label: 'Capacity',
          tabs: {
            total: storageTabs.totals.capacity.sum_capacity,
            used: storageTabs.totals.capacity.used,
            used_percent: storageTabs.totals.capacity.used_percent,
            free: storageTabs.totals.capacity.free,
            logical_capacity_used: storageTabs.totals.capacity.logical_capacity_used,
            data_reduction: storageTabs.totals.capacity.data_reduction_ratio,
          },
        },
        block_size: storagePages.totals.block_size,
      },
      single: {
        io_rate: storageTabs.single.io.io_rate,
        read_io: storageTabs.single.io.read_io,
        write_io: storageTabs.single.io.write_io,
        local_write_io: storageTabs.single.io.local_write,
        mirrored_write_io: storageTabs.single.io.mirrored_write_io,
        data_rate: storageTabs.single.data.data_rate,
        read: storageTabs.single.data.read,
        write: storageTabs.single.data.write,
        local_write: storageTabs.single.data.local_write,
        mirrored_write: storageTabs.single.data.mirrored_write,
        resp_t: storageTabs.single.resp_t.resp_t,
        resp_t_r: storageTabs.single.resp_t.resp_t_r,
        resp_t_w: storageTabs.single.resp_t.resp_t_w,
        local_resp_t_w: storageTabs.single.resp_t.local_write,
        mirrored_resp_t_w: storageTabs.single.resp_t.mirrored_resp_t_w,
        san_resp_t_r: storageTabs.single.resp_t.san_resp_t_r,
        san_resp_t_w: storageTabs.single.resp_t.san_resp_t_w,
        san_local_resp_t_w: storageTabs.single.resp_t.san_local_resp_t_w,
        san_mirrored_resp_t_w: storageTabs.single.resp_t.san_mirrored_resp_t_w,
        service_resp_t_r: storageTabs.single.resp_t.service_resp_t_r,
        service_resp_t_w: storageTabs.single.resp_t.service_resp_t_w,
        service_local_resp_t_w: storageTabs.single.resp_t.service_local_resp_t_w,
        service_mirrored_resp_t_w: storageTabs.single.resp_t.service_mirrored_resp_t_w,
        queue_resp_t_r: storageTabs.single.resp_t.queue_resp_t_r,
        queue_resp_t_w: storageTabs.single.resp_t.queue_resp_t_w,
        queue_local_resp_t_w: storageTabs.single.resp_t.queue_local_resp_t_w,
        queue_mirrored_resp_t_w: storageTabs.single.resp_t.queue_mirrored_resp_t_w,
        capacity: storageTabs.single.capacity.sum_capacity,
        capacity_used_percent: storageTabs.single.capacity.capacity_used_percent,
        logical_capacity_used: storageTabs.single.capacity.logical_capacity_used,
        data_reduction: storageTabs.single.capacity.data_reduction_ratio,
        block_size: storageTabs.single.block_size.block_size,
        block_size_r: storageTabs.single.block_size.block_size_r,
        block_size_w: storageTabs.single.block_size.block_size_w,
      }
    },
    volume_group: {
      label: 'Volume Group',
      totals: {
        io: {
          label: 'IO',
          tabs: {
            total: storageTabs.totals.io.sum_io,
            aggregated: storageTabs.totals.io.aggregated,
            read: storageTabs.totals.io.read,
            write: storageTabs.totals.io.write_total_pure,
            local_write: storageTabs.totals.io.local_write,
            mirrored_write: storageTabs.totals.io.mirrored_write,
          },
        },
        data: {
          label: 'Data',
          tabs: {
            total: storageTabs.totals.data.sum_data,
            aggregated: {
              ...storageTabs.totals.data.total,
              label: 'Aggregated',
            },
            read: storageTabs.totals.data.read,
            write: storageTabs.totals.data.write_total_pure,
            local_write: storageTabs.totals.data.local_write,
            mirrored_write: storageTabs.totals.data.mirrored_write,
          }
        },
        resp_t: {
          label: 'Latency',
          tabs: {
            total: storageTabs.totals.resp_t.total,
            read: storageTabs.totals.resp_t.read,
            write: storageTabs.totals.resp_t.write,
            local_write: storageTabs.totals.resp_t.local_write,
            mirrored_write: storageTabs.totals.resp_t.mirrored_write
          },
        },
        capacity: {
          label: 'Capacity',
          tabs: {
            capacity: storageTabs.totals.capacity.sum_capacity,
            used: storageTabs.totals.capacity.used,
            used_percent: storageTabs.totals.capacity.used_percent,
            free: storageTabs.totals.capacity.free,
            logical_capacity_used: storageTabs.totals.capacity.logical_capacity_used,
            data_reduction: storageTabs.totals.capacity.data_reduction_ratio,
          },
        },
        block_size: storagePages.totals.block_size,
      },
      single: {
        io_rate: storageTabs.single.io.io_rate,
        data_rate: storageTabs.single.data.data_rate,
        read: storageTabs.single.data.read,
        write: storageTabs.single.data.write,
        local_write: storageTabs.single.data.local_write,
        mirrored_write: storageTabs.single.data.mirrored_write,
        read_io: storageTabs.single.io.read_io,
        write_io: storageTabs.single.io.write_io,
        local_write_io: storageTabs.single.io.local_write,
        mirrored_write_io: storageTabs.single.io.mirrored_write_io,
        resp_t: storageTabs.single.resp_t.resp_t,
        resp_t_r: storageTabs.single.resp_t.resp_t_r,
        resp_t_w: storageTabs.single.resp_t.resp_t_w,
        local_resp_t_w: storageTabs.single.resp_t.local_write,
        mirrored_resp_t_w: storageTabs.single.resp_t.mirrored_resp_t_w,
        capacity: storageTabs.single.capacity.sum_capacity,
        capacity_used_percent: storageTabs.single.capacity.capacity_used_percent,
        logical_capacity_used: storageTabs.single.capacity.logical_capacity_used,
        data_reduction: storageTabs.single.capacity.data_reduction_ratio,
        block_size: storageTabs.single.block_size.block_size,
        block_size_r: storageTabs.single.block_size.block_size_r,
        block_size_w: storageTabs.single.block_size.block_size_w,
      }
    },
    fcport: {
      label: 'Port (FC)',
      totals: {
        data: storagePages.totals.data,
      },
      single: {
        data_rate: storageTabs.single.data.data_rate,
        read: storageTabs.single.data.read,
        write: storageTabs.single.data.write,
      },
    },
    ethport: {
      label: 'Port (ETH)',
      totals: {
        data: storagePages.totals.data,
      },
      single: {
        data_rate: storageTabs.single.data.data_rate,
        read: storageTabs.single.data.read,
        write: storageTabs.single.data.write,
      },
    },
    host: {
      label: 'Host',
      totals: {
        io: {
          label: 'IO',
          tabs: {
            total: storageTabs.totals.io.sum_io,
            aggregated: storageTabs.totals.io.aggregated,
            read: storageTabs.totals.io.read,
            write: storageTabs.totals.io.write_total_pure,
            local_write: storageTabs.totals.io.local_write,
            mirrored_write: storageTabs.totals.io.mirrored_write,
          },
        },
        data: {
          label: 'Data',
          tabs: {
            total: storageTabs.totals.data.sum_data,
            aggregated: {
              ...storageTabs.totals.data.total,
              label: 'Aggregated',
            },
            read: storageTabs.totals.data.read,
            write: storageTabs.totals.data.write_total_pure,
            local_write: storageTabs.totals.data.local_write,
            mirrored_write: storageTabs.totals.data.mirrored_write,
          }
        },
        resp_t: {
          label: 'Latency',
          tabs: {
            total: storageTabs.totals.resp_t.total,
            //aggregated: {
            //  ...this.tabs.totals.resp_t.total,
            //  label: 'Aggregated',
            //},
            read: storageTabs.totals.resp_t.read,
            write: storageTabs.totals.resp_t.write,
            local_write: storageTabs.totals.resp_t.local_write,
            mirrored_write: storageTabs.totals.resp_t.mirrored_write
          },
        },
        block_size: storagePages.totals.block_size,

      },
      single: {
        io_rate: storageTabs.single.io.io_rate,
        data_rate: storageTabs.single.data.data_rate,
        read: storageTabs.single.data.read,
        write: storageTabs.single.data.write,
        local_write: storageTabs.single.data.local_write,
        mirrored_write: storageTabs.single.data.mirrored_write,
        read_io: storageTabs.single.io.read_io,
        write_io: storageTabs.single.io.write_io,
        local_write_io: storageTabs.single.io.local_write,
        mirrored_write_io: storageTabs.single.io.mirrored_write_io,
        resp_t: storageTabs.single.resp_t.resp_t,
        resp_t_r: storageTabs.single.resp_t.resp_t_r,
        resp_t_w: storageTabs.single.resp_t.resp_t_w,
        local_resp_t_w: storageTabs.single.resp_t.local_write,
        mirrored_resp_t_w: storageTabs.single.resp_t.mirrored_resp_t_w,
        block_size: storageTabs.single.block_size.block_size,
        block_size_r: storageTabs.single.block_size.block_size_r,
        block_size_w: storageTabs.single.block_size.block_size_w,
      }
    },
    host_group: {
      label: 'Host Group',
      totals: {
        io: {
          label: 'IO',
          tabs: {
            total: storageTabs.totals.io.sum_io,
            aggregated: storageTabs.totals.io.aggregated,
            read: storageTabs.totals.io.read,
            write: storageTabs.totals.io.write_total_pure,
            local_write: storageTabs.totals.io.local_write,
            mirrored_write: storageTabs.totals.io.mirrored_write,
          },
        },
        data: {
          label: 'Data',
          tabs: {
            total: storageTabs.totals.data.sum_data,
            aggregated: {
              ...storageTabs.totals.data.total,
              label: 'Aggregated',
            },
            read: storageTabs.totals.data.read,
            write: storageTabs.totals.data.write_total_pure,
            local_write: storageTabs.totals.data.local_write,
            mirrored_write: storageTabs.totals.data.mirrored_write,
          }
        },
        resp_t: {
          label: 'Latency',
          tabs: {
            total: storageTabs.totals.resp_t.total,
            //aggregated: {
            //  ...this.tabs.totals.resp_t.total,
            //  label: 'Aggregated',
            //},
            read: storageTabs.totals.resp_t.read,
            write: storageTabs.totals.resp_t.write,
            local_write: storageTabs.totals.resp_t.local_write,
            mirrored_write: storageTabs.totals.resp_t.mirrored_write
          },
        },
        block_size: storagePages.totals.block_size,
      },
      single: {
        io_rate: storageTabs.single.io.io_rate,
        data_rate: storageTabs.single.data.data_rate,
        read: storageTabs.single.data.read,
        write: storageTabs.single.data.write,
        local_write: storageTabs.single.data.local_write,
        mirrored_write: storageTabs.single.data.mirrored_write,
        read_io: storageTabs.single.io.read_io,
        write_io: storageTabs.single.io.write_io,
        local_write_io: storageTabs.single.io.local_write,
        mirrored_write_io: storageTabs.single.io.mirrored_write_io,
        resp_t: storageTabs.single.resp_t.resp_t,
        resp_t_r: storageTabs.single.resp_t.resp_t_r,
        resp_t_w: storageTabs.single.resp_t.resp_t_w,
        local_resp_t_w: storageTabs.single.resp_t.local_write,
        mirrored_resp_t_w: storageTabs.single.resp_t.mirrored_resp_t_w,
        block_size: storageTabs.single.block_size.block_size,
        block_size_r: storageTabs.single.block_size.block_size_r,
        block_size_w: storageTabs.single.block_size.block_size_w,
      }
    },
    pod: {
      label: 'Pod',
      totals: {
        io: {
          label: 'IO',
          tabs: {
            total: storageTabs.totals.io.sum_io,
            aggregated: storageTabs.totals.io.aggregated,
            read: storageTabs.totals.io.read,
            write: storageTabs.totals.io.write_total_pure,
            local_write: storageTabs.totals.io.local_write,
            mirrored_write: storageTabs.totals.io.mirrored_write,
          },
        },
        data: {
          label: 'Data',
          tabs: {
            total: storageTabs.totals.data.sum_data,
            aggregated: {
              ...storageTabs.totals.data.total,
              label: 'Aggregated',
            },
            read: storageTabs.totals.data.read,
            write: storageTabs.totals.data.write_total_pure,
            local_write: storageTabs.totals.data.local_write,
            mirrored_write: storageTabs.totals.data.mirrored_write,
          }
        },
        replication: {
          label: 'Replication',
          tabs: {
            total: storageTabs.totals.replication.replication_total,
            read: storageTabs.totals.replication.replication_in,
            write: storageTabs.totals.replication.replication_out,
            lag: storageTabs.totals.replication.replication_lag
          },
        },
        resp_t: {
          label: 'Latency',
          tabs: {
            total: storageTabs.totals.resp_t.total,
            read: storageTabs.totals.resp_t.read,
            write: storageTabs.totals.resp_t.write,
            local_write: storageTabs.totals.resp_t.local_write,
            mirrored_write: storageTabs.totals.resp_t.mirrored_write
          },
        },
        block_size: storagePages.totals.block_size,
        capacity: {
          label: 'Capacity',
          tabs: {
            total: storageTabs.totals.capacity.sum_capacity,
            used: storageTabs.totals.capacity.used,
            used_percent: storageTabs.totals.capacity.used_percent,
            logical_capacity_used: storageTabs.totals.capacity.logical_capacity_used,
            data_reduction: storageTabs.totals.capacity.data_reduction_ratio,
          },
        },
      },
      single: {
        io_rate: storageTabs.single.io.io_rate,
        data_rate: storageTabs.single.data.data_rate,
        read: storageTabs.single.data.read,
        write: storageTabs.single.data.write,
        local_write: storageTabs.single.data.local_write,
        mirrored_write: storageTabs.single.data.mirrored_write,
        read_io: storageTabs.single.io.read_io,
        write_io: storageTabs.single.io.write_io,
        local_write_io: storageTabs.single.io.local_write,
        mirrored_write_io: storageTabs.single.io.mirrored_write_io,
        resp_t: storageTabs.single.resp_t.resp_t,
        resp_t_r: storageTabs.single.resp_t.resp_t_r,
        resp_t_w: storageTabs.single.resp_t.resp_t_w,
        local_resp_t_w: storageTabs.single.resp_t.local_write,
        mirrored_resp_t_w: storageTabs.single.resp_t.mirrored_resp_t_w,
        capacity: storageTabs.single.capacity.sum_capacity,
        capacity_used_percent: storageTabs.single.capacity.capacity_used_percent,
        logical_capacity_used: storageTabs.single.capacity.logical_capacity_used,
        data_reduction: storageTabs.single.capacity.data_reduction_ratio,
        replication_total: storageTabs.single.replication.replication_total,
        replication_out: storageTabs.single.replication.replication_in,
        replication_in: storageTabs.single.replication.replication_out,
        replication_lag: storageTabs.single.replication.replication_lag,
        block_size: storageTabs.single.block_size.block_size,
        block_size_r: storageTabs.single.block_size.block_size_r,
        block_size_w: storageTabs.single.block_size.block_size_w,
      }
    },
    protection_group: {
      label: 'Protection Group',
      totals: {
        data: {
          label: 'Data',
          tabs: {
            total: storageTabs.totals.data.total,
          }
        },
      },
      single: {
        data_rate: storageTabs.single.data.data_rate,
      }
    },
    snapshot: {
      label: "Snapshot",
      configuration: {
        name: storageConfigurations.name,
        source_volume: storageConfigurations.source_volume,
        start_time: storageConfigurations.start_time,
        logical_capacity_total: storageConfigurations.logical_capacity_total,
        physical_capacity_used: storageConfigurations.physical_capacity_used
      },
      totals: {},
      single: {},
      metrics: {},
    },
  }
};
