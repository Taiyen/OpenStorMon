import { CHART_TYPE, METRIC_AGGREGATE } from '@const/pageResponse.constants';
import { StoragePages } from '@xormon/service/menu/menu/Stor';
import { ITechnologyHwType } from '../../Classes';
import { IStorageSubsystem } from './common/types';
import { storageDefaultConfiguration, storageConfigurations, storagePages } from './common/configurations';
import { storageMetrics } from './common/metrics';
import { defaultOverview, defaultTemplate, defaultStorageTops } from './common/shared';
import { storageTabs } from './common/tabs';

export const infinibox: ITechnologyHwType<IStorageSubsystem> = {
  label: 'Infinidat',
  pages: [
    StoragePages.totals,
    StoragePages.heatmap,
    StoragePages.configuration,
    StoragePages.capacity,
    StoragePages.healthStatus,
    StoragePages.mapping,
  ],
  subsystems: {
    device: {
      label: "Device",
      pingable: true,
      healthStatus: true,
      totals: {},
      single: {},
      configuration: {
        ...storageDefaultConfiguration,
        wwnn: storageConfigurations.wwnn,
        name: storageConfigurations.name,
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
        capacity_free: storageMetrics.capacity_free

      },
      overview: defaultOverview,
      template: defaultTemplate,
    },
    system: {
      label: 'System',
      totals: {
        io: {
          label: 'IO',
          tabs: {
            total: {
              label: 'Total',
              metrics: [
                {
                  ...storageMetrics.io_rate,
                  type: CHART_TYPE.line,
                  aggregate: METRIC_AGGREGATE.items,
                  stacked: false,
                  order: 0,
                },
              ],
            },
            read: {
              label: 'Read',
              metrics: [
                {
                  ...storageMetrics.read_io,
                  type: CHART_TYPE.line,
                  aggregate: METRIC_AGGREGATE.items,
                  stacked: false,
                  order: 0,
                },
              ],
            },
            write: {
              label: 'Write',
              metrics: [
                {
                  ...storageMetrics.write_io,
                  type: CHART_TYPE.line,
                  aggregate: METRIC_AGGREGATE.items,
                  stacked: false,
                  order: 0,
                },
              ],
            },
          },
        },
        data: storagePages.totals.data,
        resp_t: storagePages.totals.resp_t,
        cache: {
          label: 'Cache',
          tabs: {
            r_cache_hit: storageTabs.totals.cache.read_hit,
          }
        },
      },
      single: {
        io_rate: storageTabs.single.io.io_rate,
        read_io: storageTabs.single.io.read_io,
        write_io: storageTabs.single.io.write_io,
        data_rate: storageTabs.single.data.data_rate,
        data_read: storageTabs.single.data.read,
        data_write: storageTabs.single.data.write,
        resp_t: storageTabs.single.resp_t.resp_t,
        resp_t_r: storageTabs.single.resp_t.resp_t_r,
        resp_t_w: storageTabs.single.resp_t.resp_t_w,
        r_cache_hit: storageTabs.single.cache.r_cache_hit,
      }
    },
    pool: {
      label: 'Pool',
      totals: {
        io: storagePages.totals.io,
        data: storagePages.totals.data,
        resp_t: storagePages.totals.resp_t,
        cache: {
          label: 'Cache',
          tabs: {
            r_cache_hit: storageTabs.totals.cache.read_hit,
          }
        },
        capacity: {
          label: 'Capacity',
          tabs: {
            total: storageTabs.totals.capacity.sum_capacity,
            used: storageTabs.totals.capacity.used,
            used_percent: storageTabs.totals.capacity.used_percent,
            capacity_virtual: {
              label: 'Virtual Capacity',
              metrics: [
                {
                  ...storageMetrics.virtual_capacity_used,
                  type: CHART_TYPE.area,
                  aggregate: METRIC_AGGREGATE.sum,
                  stacked: true,
                  order: 0,
                },
                {
                  ...storageMetrics.virtual_capacity_free,
                  type: CHART_TYPE.area,
                  aggregate: METRIC_AGGREGATE.sum,
                  stacked: true,
                  order: 1,
                },
              ],
            },
            used_virtual: storageTabs.totals.capacity.used_virtual,
          },
        },
        block_size: storagePages.totals.block_size,
      },
      single: {
        io_rate: storageTabs.single.io.io_rate,
        read_io: storageTabs.single.io.read_io,
        write_io: storageTabs.single.io.write_io,
        data_rate: storageTabs.single.data.data_rate,
        data_read: storageTabs.single.data.read,
        data_write: storageTabs.single.data.write,
        resp_t: storageTabs.single.resp_t.resp_t,
        resp_t_r: storageTabs.single.resp_t.resp_t_r,
        resp_t_w: storageTabs.single.resp_t.resp_t_w,
        r_cache_hit: storageTabs.single.cache.r_cache_hit,
        sum_capacity_virtual: storageTabs.single.capacity.sum_capacity_virtual,
        // capacity_used: this.tabs.single.capacity.capacity_used,
        used_virtual: storageTabs.single.capacity.used_virtual,
        capacity_used_percent: storageTabs.single.capacity.capacity_used_percent,
      }
    },
    volume: {
      label: 'Volume',
      top: defaultStorageTops,
      totals: {
        io: storagePages.totals.io,
        data: storagePages.totals.data,
        resp_t: storagePages.totals.resp_t,
        cache: {
          label: 'Cache',
          tabs: {
            r_cache_hit: storageTabs.totals.cache.read_hit,
          }
        },
        capacity: {
          label: 'Capacity',
          tabs: {
            total: storageTabs.totals.capacity.sum_capacity,
            used: storageTabs.totals.capacity.used,
            used_percent: storageTabs.totals.capacity.used_percent,
          },
        },
        block_size: storagePages.totals.block_size,
      },
      single: {
        io_rate: storageTabs.single.io.io_rate,
        read_io: storageTabs.single.io.read_io,
        write_io: storageTabs.single.io.write_io,
        data_rate: storageTabs.single.data.data_rate,
        data_read: storageTabs.single.data.read,
        data_write: storageTabs.single.data.write,
        resp_t: storageTabs.single.resp_t.resp_t,
        resp_t_r: storageTabs.single.resp_t.resp_t_r,
        resp_t_w: storageTabs.single.resp_t.resp_t_w,
        r_cache_hit: storageTabs.single.cache.r_cache_hit,
        sum_capacity: storageTabs.single.capacity.sum_capacity,
        // capacity_used: this.tabs.single.capacity.capacity_used,
        capacity_used_percent: storageTabs.single.capacity.capacity_used_percent,
      }
    },
    port: {
      label: 'Port',
      totals: {
        io: storagePages.totals.io,
        data: storagePages.totals.data,
        resp_t: storagePages.totals.resp_t,
      },
      single: {
        io_rate: storageTabs.single.io.io_rate,
        read_io: storageTabs.single.io.read_io,
        write_io: storageTabs.single.io.write_io,
        data: storageTabs.totals.data.total,
        read: storageTabs.totals.data.read,
        write: storageTabs.totals.data.write,
        resp_t: storageTabs.single.resp_t.resp_t,
        resp_t_r: storageTabs.single.resp_t.resp_t_r,
        resp_t_w: storageTabs.single.resp_t.resp_t_w,
      },
    },
    iscsiport: {
      label: 'Port (iSCSI)',
      totals: {
        io: storagePages.totals.io,
        data: storagePages.totals.data,
        resp_t: storagePages.totals.resp_t,
      },
      single: {
        io_rate: storageTabs.single.io.io_rate,
        read_io: storageTabs.single.io.read_io,
        write_io: storageTabs.single.io.write_io,
        data: storageTabs.totals.data.total,
        read: storageTabs.totals.data.read,
        write: storageTabs.totals.data.write,
        resp_t: storageTabs.single.resp_t.resp_t,
        resp_t_r: storageTabs.single.resp_t.resp_t_r,
        resp_t_w: storageTabs.single.resp_t.resp_t_w,
      },
    },
    host: {
      label: 'Host',
      totals: {
        io: storagePages.totals.io,
        data: storagePages.totals.data,
        resp_t: storagePages.totals.resp_t,
      },
      single: {
        io_rate: storageTabs.single.io.io_rate,
        read_io: storageTabs.single.io.read_io,
        write_io: storageTabs.single.io.write_io,
        data_rate: storageTabs.single.data.data_rate,
        data_read: storageTabs.single.data.read,
        data_write: storageTabs.single.data.write,
        resp_t: storageTabs.single.resp_t.resp_t,
        resp_t_r: storageTabs.single.resp_t.resp_t_r,
        resp_t_w: storageTabs.single.resp_t.resp_t_w,
      }
    },
    naspool: {
      label: 'NASpool',
      totals: {
        io: storagePages.totals.io,
        data: storagePages.totals.data,
        resp_t: storagePages.totals.resp_t,
        cache: {
          label: 'Cache',
          tabs: {
            r_cache_hit: storageTabs.totals.cache.read_hit,
          }
        },
      },
      single: {
        io_rate: storageTabs.single.io.io_rate,
        read_io: storageTabs.single.io.read_io,
        write_io: storageTabs.single.io.write_io,
        data_rate: storageTabs.single.data.data_rate,
        data_read: storageTabs.single.data.read,
        data_write: storageTabs.single.data.write,
        resp_t: storageTabs.single.resp_t.resp_t,
        resp_t_r: storageTabs.single.resp_t.resp_t_r,
        resp_t_w: storageTabs.single.resp_t.resp_t_w,
        r_cache_hit: storageTabs.single.cache.r_cache_hit,
      }
    },
    fs: {
      label: 'FS',
      totals: {
        io: storagePages.totals.io,
        data: storagePages.totals.data,
        resp_t: storagePages.totals.resp_t,
        cache: {
          label: 'Cache',
          tabs: {
            r_cache_hit: storageTabs.totals.cache.read_hit,
          }
        },
        capacity: {
          label: 'Capacity',
          tabs: {
            total: storageTabs.totals.capacity.sum_capacity,
            used: storageTabs.totals.capacity.used,
            used_percent: storageTabs.totals.capacity.used_percent,
          },
        },
      },
      single: {
        io_rate: storageTabs.single.io.io_rate,
        read_io: storageTabs.single.io.read_io,
        write_io: storageTabs.single.io.write_io,
        data_rate: storageTabs.single.data.data_rate,
        data_read: storageTabs.single.data.read,
        data_write: storageTabs.single.data.write,
        resp_t: storageTabs.single.resp_t.resp_t,
        resp_t_r: storageTabs.single.resp_t.resp_t_r,
        resp_t_w: storageTabs.single.resp_t.resp_t_w,
        r_cache_hit: storageTabs.single.cache.r_cache_hit,
        capacity_used: storageTabs.single.capacity.capacity_used,
        capacity_used_percent: storageTabs.single.capacity.capacity_used_percent,
      }
    },
  }
};
