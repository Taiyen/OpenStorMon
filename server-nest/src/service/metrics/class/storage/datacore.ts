import { StoragePages } from '@xormon/service/menu/menu/Stor';
import { ITechnologyHwType } from '../../Classes';
import { IStorageSubsystem } from './common/types';
import { storageDefaultConfiguration, storagePages } from './common/configurations';
import { storageMetrics } from './common/metrics';
import { defaultOverview, defaultTemplate } from './common/shared';
import { storageTabs } from './common/tabs';

export const datacore: ITechnologyHwType<IStorageSubsystem> = {
  label: 'Datacore',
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
      },
      overview: defaultOverview,
      template: defaultTemplate,
    },
    node: {
      label: 'Node',
      totals: {
        io: storagePages.totals.io,
        data: storagePages.totals.data,
        cache: {
          label: 'Cache',
          tabs: {
            r_cache_hit: storageTabs.totals.cache.read_hit,
            w_cache_hit: storageTabs.totals.cache.write_hit,
          },
        },
      },
      single: {
        io_rate: storageTabs.single.io.io_rate,
        data_rate: storageTabs.single.data.data_rate,
        read: storageTabs.single.data.read,
        write: storageTabs.single.data.write,
        read_io: storageTabs.single.io.read_io,
        write_io: storageTabs.single.io.write_io,
        r_cache_hit: storageTabs.single.cache.read_hit,
        w_cache_hit: storageTabs.single.cache.write_hit,
      },
    },
    pool: {
      label: 'Pool',
      totals: {
        io: storagePages.totals.io,
        data: storagePages.totals.data,
        resp_t: storagePages.totals.resp_t,
        capacity: {
          label: 'Capacity',
          tabs: {
            sum_capacity_virtual: storageTabs.totals.capacity.sum_capacity_virtual,
            used_percent: storageTabs.totals.capacity.used_percent,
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
        resp_t: storageTabs.single.resp_t.resp_t,
        resp_t_r: storageTabs.single.resp_t.resp_t_r,
        resp_t_w: storageTabs.single.resp_t.resp_t_w,
        sum_capacity_virtual: storageTabs.single.capacity.sum_capacity_virtual,
        capacity_used_percent: storageTabs.single.capacity.capacity_used_percent,
        block_size: storageTabs.single.block_size.block_size,
        block_size_r: storageTabs.single.block_size.block_size_r,
        block_size_w: storageTabs.single.block_size.block_size_w
      },
    },
    volume: {
      label: 'Volume',
      parent: 'pool',
      top: {
        'IO': ['read_io', 'write_io', 'io_rate'],
        'Data': ['read', 'write', 'data_rate']
      },
      totals: {
        io: storagePages.totals.io,
        data: storagePages.totals.data,
        resp_t: storagePages.totals.resp_t,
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
            capacity_total: storageTabs.totals.capacity.total,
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
        resp_t: storageTabs.single.resp_t.resp_t,
        resp_t_r: storageTabs.single.resp_t.resp_t_r,
        resp_t_w: storageTabs.single.resp_t.resp_t_w,
        r_cache_hit: storageTabs.single.cache.read_hit,
        w_cache_hit: storageTabs.single.cache.write_hit,
        capacity_total: storageTabs.single.capacity.capacity_total,
        block_size: storageTabs.single.block_size.block_size,
        block_size_r: storageTabs.single.block_size.block_size_r,
        block_size_w: storageTabs.single.block_size.block_size_w
      },
    },
    volume_folder: {
      label: 'Volume Folder',
      totals: {
        io: storagePages.totals.io,
        data: storagePages.totals.data,
        cache: {
          label: 'Cache',
          tabs: {
            r_cache_hit: storageTabs.totals.cache.read_hit,
            w_cache_hit: storageTabs.totals.cache.write_hit,
          },
        },
      },
      single: {
        io_rate: storageTabs.single.io.io_rate,
        data_rate: storageTabs.single.data.data_rate,
        read: storageTabs.single.data.read,
        write: storageTabs.single.data.write,
        read_io: storageTabs.single.io.read_io,
        write_io: storageTabs.single.io.write_io,
        r_cache_hit: storageTabs.single.cache.read_hit,
        w_cache_hit: storageTabs.single.cache.write_hit,
      },
    },
    drive: {
      label: 'Drive',
      totals: {
        io: storagePages.totals.io,
        data: storagePages.totals.data,
        resp_t: storagePages.totals.resp_t,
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
      },
    },
    fcport: {
      label: 'Port (FC)',
      totals: {
        io: storagePages.totals.io,
        data: storagePages.totals.data,
        // resp_t: this.pages.totals.resp_t,
      },
      single: {
        io_rate: storageTabs.single.io.io_rate,
        data_rate: storageTabs.single.data.data_rate,
        read: storageTabs.single.data.read,
        write: storageTabs.single.data.write,
        read_io: storageTabs.single.io.read_io,
        write_io: storageTabs.single.io.write_io,
        // resp_t: this.tabs.single.resp_t.resp_t,
        // resp_t_r: this.tabs.single.resp_t.resp_t_r,
        // resp_t_w: this.tabs.single.resp_t.resp_t_w,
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
        data_rate: storageTabs.single.data.data_rate,
        read: storageTabs.single.data.read,
        write: storageTabs.single.data.write,
        read_io: storageTabs.single.io.read_io,
        write_io: storageTabs.single.io.write_io,
        resp_t: storageTabs.single.resp_t.resp_t,
        resp_t_r: storageTabs.single.resp_t.resp_t_r,
        resp_t_w: storageTabs.single.resp_t.resp_t_w,
      },
    },
    scsiport: {
      label: 'Port (SCSI)',
      totals: {
        io: storagePages.totals.io,
        data: storagePages.totals.data,
        resp_t: storagePages.totals.resp_t,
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
      },
    },
    loopbackport: {
      label: 'Port (Loopback)',
      totals: {
        io: storagePages.totals.io,
        data: storagePages.totals.data,
        // resp_t: this.pages.totals.resp_t,
      },
      single: {
        io_rate: storageTabs.single.io.io_rate,
        data_rate: storageTabs.single.data.data_rate,
        read: storageTabs.single.data.read,
        write: storageTabs.single.data.write,
        read_io: storageTabs.single.io.read_io,
        write_io: storageTabs.single.io.write_io,
        // resp_t: this.tabs.single.resp_t.resp_t,
        // resp_t_r: this.tabs.single.resp_t.resp_t_r,
        // resp_t_w: this.tabs.single.resp_t.resp_t_w,
      },
    },
    host: {
      label: 'Host',
      totals: {
        io: storagePages.totals.io,
        data: storagePages.totals.data,
      },
      single: {
        io_rate: storageTabs.single.io.io_rate,
        data_rate: storageTabs.single.data.data_rate,
        read: storageTabs.single.data.read,
        write: storageTabs.single.data.write,
        read_io: storageTabs.single.io.read_io,
        write_io: storageTabs.single.io.write_io,
      },
    },
    host_group: {
      label: 'Host Group',
      totals: {
        io: storagePages.totals.io,
        data: storagePages.totals.data,
      },
      single: {
        io_rate: storageTabs.single.io.io_rate,
        data_rate: storageTabs.single.data.data_rate,
        read: storageTabs.single.data.read,
        write: storageTabs.single.data.write,
        read_io: storageTabs.single.io.read_io,
        write_io: storageTabs.single.io.write_io,
      },
    },
  },
};
