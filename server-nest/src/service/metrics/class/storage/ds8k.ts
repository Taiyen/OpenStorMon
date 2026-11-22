import { StoragePages } from '@xormon/service/menu/menu/Stor';
import { ITechnologyHwType } from '../../Classes';
import { IStorageSubsystem } from './common/types';
import { storageTabs } from './common/tabs';
import { storageConfigurations, storageDefaultConfiguration, storagePages } from './common/configurations';
import { storageMetrics } from './common/metrics';
import { defaultOverview, defaultTemplate } from './common/shared';

export const ds8k: ITechnologyHwType<IStorageSubsystem> = {
  label: 'IBM DS8k',
  heatmap: true,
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
      single: {
        logical_capacity: storageTabs.single.capacity.sum_capacity_logical,
        logical_capacity_used_percent: storageTabs.single.capacity.logical_capacity_used_percent,
      },
      configuration: {
        id: storageConfigurations.id,
        node_name: storageConfigurations.node_name,
        ...storageDefaultConfiguration,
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
        virtual_capacity_total: storageMetrics.virtual_capacity_total,
        logical_capacity_total: storageMetrics.logical_capacity_total,
        logical_capacity_used: storageMetrics.logical_capacity_used,
        logical_capacity_free: storageMetrics.logical_capacity_free,
        logical_capacity_used_percent: storageMetrics.logical_capacity_used_percent,
      },
      overview: defaultOverview,
      template: defaultTemplate,
    },
    rank: {
      label: 'Rank',
      totals: {
        io: storagePages.totals.io,
        data: storagePages.totals.data,
        resp_t: storagePages.totals.resp_t,
        block_size: storagePages.totals.block_size,
      },
      single: {
        io_rate: storageTabs.single.io.io_rate,
        data_rate: storageTabs.single.data.data_rate,
        read: storageTabs.single.data.read,
        write: storageTabs.single.data.write,
        read_io: storageTabs.single.io.read_io,
        write_io: storageTabs.single.io.write_io,
        resp_t: storageTabs.single.resp_t.resp_t,
        resp_t_r: storageTabs.single.resp_t.resp_t_r,
        resp_t_w: storageTabs.single.resp_t.resp_t_w,
        block_size: storageTabs.single.block_size.block_size,
        block_size_r: storageTabs.single.block_size.block_size_r,
        block_size_w: storageTabs.single.block_size.block_size_w,
      },
    },
    tier: {
      label: "Tier",
      totals: {},
      single: {
        sum_capacity: storageTabs.single.capacity.sum_capacity
      }
    },
    pool: {
      label: 'Pool',
      totals: {
        io: {
          label: 'IO',
          tabs: {
            total: storageTabs.totals.io.sum_io,
            aggregated: storageTabs.totals.io.aggregated,
            read: storageTabs.totals.io.read,
            write: storageTabs.totals.io.write,
            total_b: storageTabs.totals.io.sum_io_b,
            aggregated_b: storageTabs.totals.io.aggregated_b,
            read_b: storageTabs.totals.io.read_b,
            write_b: storageTabs.totals.io.write_b,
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
            write: storageTabs.totals.data.write,
            total_b: storageTabs.totals.data.sum_data_b,
            aggregated_b: {
              ...storageTabs.totals.data.total_b,
              label: 'Aggregated Back-end',
            },
            read_b: storageTabs.totals.data.read_b,
            write_b: storageTabs.totals.data.write_b,
          },
        },
        resp_t: {
          label: 'Latency',
          tabs: {
            total: storageTabs.totals.resp_t.total,
            read: storageTabs.totals.resp_t.read,
            write: storageTabs.totals.resp_t.write,
            total_b: storageTabs.totals.resp_t.total_b,
            read_b: storageTabs.totals.resp_t.read_b,
            write_b: storageTabs.totals.resp_t.write_b,
          },
        },
        capacity: {
          label: 'Capacity',
          tabs: {
            capacity: storageTabs.totals.capacity.sum_capacity_virtual,
            total: {
              ...storageTabs.totals.capacity.total,
              label: 'Aggregated',
            },
            used: storageTabs.totals.capacity.used,
            used_percent: storageTabs.totals.capacity.used_percent,
            free: storageTabs.totals.capacity.free,
            logical_capacity: storageTabs.totals.capacity.sum_capacity_logical,
            logical_capacity_used: storageTabs.totals.capacity.logical_capacity_used,
            logical_capacity_used_percent: storageTabs.totals.capacity.logical_capacity_used_percent,
            compression_ratio: storageTabs.totals.capacity.compression_ratio,
          },
        },
        block_size: storagePages.totals.block_size,
      },
      single: {
        io_rate: storageTabs.single.io.io_rate,
        data_rate: storageTabs.single.data.data_rate,
        read: storageTabs.single.data.read,
        write: storageTabs.single.data.write,
        read_io: storageTabs.single.io.read_io,
        write_io: storageTabs.single.io.write_io,
        io_rate_b: storageTabs.single.io.io_rate_b,
        read_io_b: storageTabs.single.io.read_io_b,
        write_io_b: storageTabs.single.io.write_io_b,
        data_rate_b: storageTabs.single.data.data_rate_b,
        read_b: storageTabs.single.data.read_b,
        write_b: storageTabs.single.data.write_b,
        resp_t: storageTabs.single.resp_t.resp_t,
        resp_t_r: storageTabs.single.resp_t.resp_t_r,
        resp_t_w: storageTabs.single.resp_t.resp_t_w,
        resp_t_b: storageTabs.single.resp_t.resp_t_b,
        resp_t_r_b: storageTabs.single.resp_t.resp_t_r_b,
        resp_t_w_b: storageTabs.single.resp_t.resp_t_w_b,
        capacity: {
          label: 'Capacity',
          subTabs: [
            { ...storageTabs.single.capacity.sum_capacity_virtual, label: 'Total' },
            { ...storageTabs.single.capacity.capacity_used },
            { ...storageTabs.single.capacity.capacity_used_percent },
            { ...storageTabs.single.capacity.sum_capacity_logical },
            { ...storageTabs.single.capacity.logical_capacity_used },
            { ...storageTabs.single.capacity.logical_capacity_used_percent },
            { ...storageTabs.single.capacity.compression_ratio },
          ],

        },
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
            write: storageTabs.totals.io.write,
            total_b: storageTabs.totals.io.sum_io_b,
            aggregated_b: storageTabs.totals.io.aggregated_b,
            read_b: storageTabs.totals.io.read_b,
            write_b: storageTabs.totals.io.write_b,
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
            write: storageTabs.totals.data.write,
            total_b: storageTabs.totals.data.sum_data_b,
            aggregated_b: {
              ...storageTabs.totals.data.total_b,
              label: 'Aggregated Back-end',
            },
            read_b: storageTabs.totals.data.read_b,
            write_b: storageTabs.totals.data.write_b,
          },
        },
        resp_t: {
          label: 'Latency',
          tabs: {
            total: storageTabs.totals.resp_t.total,
            read: storageTabs.totals.resp_t.read,
            write: storageTabs.totals.resp_t.write,
            total_b: storageTabs.totals.resp_t.total_b,
            read_b: storageTabs.totals.resp_t.read_b,
            write_b: storageTabs.totals.resp_t.write_b,
          },
        },
        cache: {
          label: 'Cache',
          tabs: {
            r_cache_hit: storageTabs.totals.cache.read_hit,
            w_cache_hit: storageTabs.totals.cache.write_hit,

          },
        },
        capacity: {
          label: 'Capacity',
          tabs: {
            capacity: storageTabs.totals.capacity.sum_capacity,
            total: {
              ...storageTabs.totals.capacity.total,
              label: 'Aggregated',
            },
            used: storageTabs.totals.capacity.used,
            used_percent: storageTabs.totals.capacity.used_percent,
            free: storageTabs.totals.capacity.free,
            logical_capacity: storageTabs.totals.capacity.sum_capacity_logical,
            logical_capacity_used: storageTabs.totals.capacity.logical_capacity_used,
            logical_capacity_free: storageTabs.totals.capacity.logical_capacity_free,
            logical_capacity_used_percent: storageTabs.totals.capacity.logical_capacity_used_percent,
          },
        },
        block_size: storagePages.totals.block_size,
      },
      single: {
        io_rate: storageTabs.single.io.io_rate,
        data_rate: storageTabs.single.data.data_rate,
        read: storageTabs.single.data.read,
        write: storageTabs.single.data.write,
        read_io: storageTabs.single.io.read_io,
        write_io: storageTabs.single.io.write_io,
        io_rate_b: storageTabs.single.io.io_rate_b,
        read_io_b: storageTabs.single.io.read_io_b,
        write_io_b: storageTabs.single.io.write_io_b,
        data_rate_b: storageTabs.single.data.data_rate_b,
        read_b: storageTabs.single.data.read_b,
        write_b: storageTabs.single.data.write_b,
        resp_t: storageTabs.single.resp_t.resp_t,
        resp_t_r: storageTabs.single.resp_t.resp_t_r,
        resp_t_w: storageTabs.single.resp_t.resp_t_w,
        resp_t_b: storageTabs.single.resp_t.resp_t_b,
        resp_t_r_b: storageTabs.single.resp_t.resp_t_r_b,
        resp_t_w_b: storageTabs.single.resp_t.resp_t_w_b,
        r_cache_hit: storageTabs.single.cache.r_cache_hit,
        w_cache_hit: storageTabs.single.cache.w_cache_hit,
        block_size: storageTabs.single.block_size.block_size,
        block_size_r: storageTabs.single.block_size.block_size_r,
        block_size_w: storageTabs.single.block_size.block_size_w,
        capacity: {
          label: 'Capacity',
          subTabs: [
            { ...storageTabs.single.capacity.sum_capacity },
            { ...storageTabs.single.capacity.capacity_used },
            { ...storageTabs.single.capacity.capacity_used_percent },
            { ...storageTabs.single.capacity.free },
            { ...storageTabs.single.capacity.sum_capacity_logical },
            { ...storageTabs.single.capacity.logical_capacity_used },
            { ...storageTabs.single.capacity.logical_capacity_used_percent },
            { ...storageTabs.single.capacity.logical_capacity_free },
          ],
        }
      }
    },
    volume: {
      label: 'Volume',
      totals: {
        io: {
          label: 'IO',
          tabs: {
            total: storageTabs.totals.io.sum_io,
            aggregated: storageTabs.totals.io.aggregated,
            read: storageTabs.totals.io.read,
            write: storageTabs.totals.io.write,
            total_b: storageTabs.totals.io.sum_io_b,
            aggregated_b: storageTabs.totals.io.aggregated_b,
            read_b: storageTabs.totals.io.read_b,
            write_b: storageTabs.totals.io.write_b,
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
            write: storageTabs.totals.data.write,
            total_b: storageTabs.totals.data.sum_data_b,
            aggregated_b: {
              ...storageTabs.totals.data.total_b,
              label: 'Aggregated Back-end',
            },
            read_b: storageTabs.totals.data.read_b,
            write_b: storageTabs.totals.data.write_b,
          },
        },
        resp_t: {
          label: 'Latency',
          tabs: {
            total: storageTabs.totals.resp_t.total,
            read: storageTabs.totals.resp_t.read,
            write: storageTabs.totals.resp_t.write,
            total_b: storageTabs.totals.resp_t.total_b,
            read_b: storageTabs.totals.resp_t.read_b,
            write_b: storageTabs.totals.resp_t.write_b,
          },
        },
        cache: {
          label: 'Cache',
          tabs: {
            r_cache_hit: storageTabs.totals.cache.read_hit,
            w_cache_hit: storageTabs.totals.cache.write_hit,

          },
        },
        capacity: {
          label: 'Capacity',
          tabs: {
            capacity: storageTabs.totals.capacity.sum_capacity,
            total: {
              ...storageTabs.totals.capacity.total,
              label: 'Aggregated',
            },
            used: storageTabs.totals.capacity.used,
            used_percent: storageTabs.totals.capacity.used_percent,
            free: storageTabs.totals.capacity.free,
            logical_capacity: storageTabs.totals.capacity.sum_capacity_logical,
            logical_capacity_used: storageTabs.totals.capacity.logical_capacity_used,
            logical_capacity_free: storageTabs.totals.capacity.logical_capacity_free,
            logical_capacity_used_percent: storageTabs.totals.capacity.logical_capacity_used_percent,
          },
        },
        block_size: storagePages.totals.block_size,
      },
      single: {
        io_rate: storageTabs.single.io.io_rate,
        data_rate: storageTabs.single.data.data_rate,
        read: storageTabs.single.data.read,
        write: storageTabs.single.data.write,
        read_io: storageTabs.single.io.read_io,
        write_io: storageTabs.single.io.write_io,
        io_rate_b: storageTabs.single.io.io_rate_b,
        read_io_b: storageTabs.single.io.read_io_b,
        write_io_b: storageTabs.single.io.write_io_b,
        data_rate_b: storageTabs.single.data.data_rate_b,
        read_b: storageTabs.single.data.read_b,
        write_b: storageTabs.single.data.write_b,
        resp_t: storageTabs.single.resp_t.resp_t,
        resp_t_r: storageTabs.single.resp_t.resp_t_r,
        resp_t_w: storageTabs.single.resp_t.resp_t_w,
        resp_t_b: storageTabs.single.resp_t.resp_t_b,
        resp_t_r_b: storageTabs.single.resp_t.resp_t_r_b,
        resp_t_w_b: storageTabs.single.resp_t.resp_t_w_b,
        r_cache_hit: storageTabs.single.cache.r_cache_hit,
        w_cache_hit: storageTabs.single.cache.w_cache_hit,
        block_size: storageTabs.single.block_size.block_size,
        block_size_r: storageTabs.single.block_size.block_size_r,
        block_size_w: storageTabs.single.block_size.block_size_w,
        capacity: {
          label: 'Capacity',
          subTabs: [
            { ...storageTabs.single.capacity.sum_capacity },
            { ...storageTabs.single.capacity.capacity_used },
            { ...storageTabs.single.capacity.capacity_used_percent },
            { ...storageTabs.single.capacity.free },
            { ...storageTabs.single.capacity.sum_capacity_logical },
            { ...storageTabs.single.capacity.logical_capacity_used },
            { ...storageTabs.single.capacity.logical_capacity_used_percent },
            { ...storageTabs.single.capacity.logical_capacity_free },
          ],
        }
      }
    },
    port: {
      label: 'Port',
      totals: {
        io: {
          label: 'IO',
          tabs: {
            total: storageTabs.totals.io.aggregated
          },
        },
        data: {
          label: 'Data',
          tabs: {
            total: storageTabs.totals.data.total
          },
        },
        resp_t: {
          label: 'Latency',
          tabs: {
            total: storageTabs.totals.resp_t.total
          },
        },
        pprc: {
          label: 'PPRC',
          tabs: {
            io_rate: storageTabs.totals.pprc.pprc_io_rate,
            read_io: storageTabs.totals.pprc.pprc_read_io,
            write_io: storageTabs.totals.pprc.pprc_write_io,
            data_rate: storageTabs.totals.pprc.pprc_data_rate,
            read: storageTabs.totals.pprc.pprc_data_read,
            write: storageTabs.totals.pprc.pprc_data_write,
            resp_t: storageTabs.totals.pprc.pprc_resp_t,
            resp_t_r: storageTabs.totals.pprc.pprc_resp_t_r,
            resp_t_w: storageTabs.totals.pprc.pprc_resp_t_w

          }
        },
        error: {
          label: "Error",
          tabs: {
            error: storageTabs.totals.error.sum_error
          }
        },
        sfp: {
          label: "SFP",
          tabs: {
            sfp_power_rx: storageTabs.totals.sfp.sfp_power_rx,
            sfp_power_tx: storageTabs.totals.sfp.sfp_power_tx
          }
        },
        block_size: {
          label: 'Block Size',
          tabs: {
            total: storageTabs.totals.block_size.total
          },
        },
      },
      single: {
        io_rate: storageTabs.single.io.io_rate,
        data_rate: storageTabs.single.data.data_rate,
        resp_t: storageTabs.single.resp_t.resp_t,
        pprc_io_rate: storageTabs.single.pprc.pprc_io_rate,
        pprc_read_io: storageTabs.single.pprc.pprc_read_io,
        pprc_write_io: storageTabs.single.pprc.pprc_write_io,
        pprc_data_rate: storageTabs.single.pprc.pprc_data_rate,
        pprc_read: storageTabs.single.pprc.pprc_data_read,
        pprc_write: storageTabs.single.pprc.pprc_data_write,
        pprc_resp_t: storageTabs.single.pprc.pprc_resp_t,
        pprc_resp_t_r: storageTabs.single.pprc.pprc_resp_t_r,
        pprc_resp_t_w: storageTabs.single.pprc.pprc_resp_t_w,
        error: storageTabs.single.error.sum_error,
        sfp_power_rx: storageTabs.single.sfp.sfp_power_rx,
        sfp_power_tx: storageTabs.single.sfp.sfp_power_tx,
        block_size: storageTabs.single.block_size.block_size,
      },
    },
    host: {
      label: 'Host',
      totals: {
        //do not show totals/aggregates when host data is aggregated from volumes
        //io: this.pages.totals.io,
        //data: this.pages.totals.data,
        //resp_t: this.pages.totals.resp_t,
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
        block_size: storageTabs.single.block_size.block_size,
        block_size_r: storageTabs.single.block_size.block_size_r,
        block_size_w: storageTabs.single.block_size.block_size_w,
      },
    },
  },
};
