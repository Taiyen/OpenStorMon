import { StoragePages } from '@xormon/service/menu/menu/Stor';
import { ITechnologyHwType } from '../../Classes';
import { IStorageSubsystem } from './common/types';
import { storageDefaultConfiguration, storageConfigurations, storagePages } from './common/configurations';
import { storageMetrics } from './common/metrics';
import { defaultOverview, defaultTemplate, defaultStorageTops } from './common/shared';
import { storageTabs } from './common/tabs';

export const nimble: ITechnologyHwType<IStorageSubsystem> = {
  label: 'HPE Nimble',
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
      single: {},
      configuration: {
        ...storageDefaultConfiguration,
        array_name: storageConfigurations.array_name,
        extended_model: storageConfigurations.extended_model,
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
            sum_capacity: storageTabs.totals.capacity.sum_capacity,
            used: storageTabs.totals.capacity.used,
            used_percent: storageTabs.totals.capacity.used_percent,
          }
        },
        block_size: storagePages.totals.block_size,
      },
      single: {
        io_rate: storageTabs.single.io.io_rate,
        data_rate: storageTabs.single.data.data_rate,
        resp_t: storageTabs.single.resp_t.resp_t,
        read_io: storageTabs.single.io.read_io,
        write_io: storageTabs.single.io.write_io,
        read: storageTabs.single.data.read,
        write: storageTabs.single.data.write,
        r_cache_hit: storageTabs.single.cache.r_cache_hit,
        resp_t_r: storageTabs.single.resp_t.resp_t_r,
        resp_t_w: storageTabs.single.resp_t.resp_t_w,
        block_size: storageTabs.single.block_size.block_size,
        block_size_r: storageTabs.single.block_size.block_size_r,
        block_size_w: storageTabs.single.block_size.block_size_w,
        sum_capacity: storageTabs.single.capacity.sum_capacity,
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
        block_size: storagePages.totals.block_size,
      },
      single: {
        io_rate: storageTabs.single.io.io_rate,
        data_rate: storageTabs.single.data.data_rate,
        resp_t: storageTabs.single.resp_t.resp_t,
        read_io: storageTabs.single.io.read_io,
        write_io: storageTabs.single.io.write_io,
        read: storageTabs.single.data.read,
        write: storageTabs.single.data.write,
        r_cache_hit: storageTabs.single.cache.r_cache_hit,
        resp_t_r: storageTabs.single.resp_t.resp_t_r,
        resp_t_w: storageTabs.single.resp_t.resp_t_w,
        block_size: storageTabs.single.block_size.block_size,
        block_size_r: storageTabs.single.block_size.block_size_r,
        block_size_w: storageTabs.single.block_size.block_size_w,
        capacity_total: storageTabs.single.capacity.total
      }
    },
    drive: {
      label: 'Drive',
      totals: {
        io: storagePages.totals.io,
        data: storagePages.totals.data,
        resp_t: {
          label: 'Latency',
          tabs: {
            read: storageTabs.totals.resp_t.read,
            write: storageTabs.totals.resp_t.write,
          }
        },
      },
      single: {
        io_rate: storageTabs.single.io.io_rate,
        data_rate: storageTabs.single.data.data_rate,
        read_io: storageTabs.single.io.read_io,
        write_io: storageTabs.single.io.write_io,
        read: storageTabs.single.data.read,
        write: storageTabs.single.data.write,
        resp_t_r: storageTabs.single.resp_t.resp_t_r,
        resp_t_w: storageTabs.single.resp_t.resp_t_w,
      }
    },
    ethport: {
      label: 'Port (ETH)',
      totals: {
        data: storagePages.totals.data,
        packet: {
          label: 'Packet',
          tabs: {
            packet_rate: storageTabs.totals.network.packet_rate,
            read_packet: storageTabs.totals.network.read_packet,
            write_packet: storageTabs.totals.network.write_packet,
          }
        },
        error: {
          label: 'Error',
          tabs: {
            read_error: storageTabs.totals.network.read_error,
            write_error: storageTabs.totals.network.write_error,
          }
        },
      },
      single: {
        data_rate: storageTabs.single.data.data_rate,
        packet_rate: storageTabs.single.network.packet_rate,
        read: storageTabs.single.data.read,
        write: storageTabs.single.data.write,
        read_packet: storageTabs.single.network.read_packet,
        write_packet: storageTabs.single.network.write_packet,
        read_error: storageTabs.single.network.read_error,
        write_error: storageTabs.single.network.write_error,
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
      }
    },
    host: {
      label: 'Host',
      totals: {
      },
      single: {
        io_rate: storageTabs.single.io.io_rate,
        data_rate: storageTabs.single.data.data_rate,
        resp_t: storageTabs.single.resp_t.resp_t,
        read_io: storageTabs.single.io.read_io,
        write_io: storageTabs.single.io.write_io,
        read: storageTabs.single.data.read,
        write: storageTabs.single.data.write,
        resp_t_r: storageTabs.single.resp_t.resp_t_r,
        resp_t_w: storageTabs.single.resp_t.resp_t_w,
      }
    },
  }
};
