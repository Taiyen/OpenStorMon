import { StoragePages } from '@xormon/service/menu/menu/Stor';
import { ITechnologyHwType } from '../../Classes';
import { IStorageSubsystem } from './common/types';
import { storageTabs } from './common/tabs';
import { storageDefaultConfiguration, storageConfigurations, storagePages, storageDefaultPoolConfiguration } from './common/configurations';
import { storageMetrics } from './common/metrics';
import { defaultOverview, defaultTemplate, defaultStorageTops } from './common/shared';

export const _3par: ITechnologyHwType<IStorageSubsystem> = {
  label: '3PAR',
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
        data_reduction: storageTabs.single.capacity.data_reduction_ratio,
        compaction_ratio: storageTabs.single.capacity.compaction_ratio,
        compression_ratio: storageTabs.single.capacity.compression_ratio,
        dedupe_ratio: {
          ...storageTabs.single.data.dedupe_ratio,
          label: "Deduplication",
        }
      },
      configuration: {
        ...storageDefaultConfiguration,
        id: storageConfigurations.id,
        node_name: storageConfigurations.node_name,
        patches: storageConfigurations.patches,
        capacity_total: storageConfigurations.capacity_total,
        capacity_free: storageConfigurations.capacity_free,
        capacity_allocated: storageConfigurations.capacity_allocated,
        capacity_failed: storageConfigurations.capacity_failed,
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
    cpu: {
      label: 'CPU',
      totals: {
        cpu: {
          label: 'CPU',
          tabs: {
            sum_cpu_system_user: storageTabs.totals.cpu.sum_cpu_system_user,
          },
        },
      },
      single: {
        cpu_system: storageTabs.single.cpu.cpu_system,
        cpu_user: storageTabs.single.cpu.cpu_user,
      },
    },
    tier: {
      label: 'Tier',
      totals: {
        io: storagePages.totals.io,
        data: storagePages.totals.data,
        resp_t: storagePages.totals.resp_t,
        block_size: storagePages.totals.block_size,
        capacity: {
          label: 'Capacity',
          tabs: {
            sum_capacity: storageTabs.totals.capacity.sum_capacity,
            used: storageTabs.totals.capacity.used,
            used_percent: storageTabs.totals.capacity.used_percent,
            data_reduction: storageTabs.totals.capacity.data_reduction_ratio,
            compaction_ratio: storageTabs.totals.capacity.compaction_ratio,
            compression_ratio: storageTabs.totals.capacity.compression_ratio,
            dedupe_ratio: {
              ...storageTabs.totals.data.dedupe_ratio,
              label: "Deduplication",
            }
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
        block_size: storageTabs.single.block_size.block_size,
        block_size_r: storageTabs.single.block_size.block_size_r,
        block_size_w: storageTabs.single.block_size.block_size_w,
        sum_capacity: storageTabs.single.capacity.sum_capacity,
        capacity_used_percent: storageTabs.single.capacity.capacity_used_percent,
        data_reduction: storageTabs.single.capacity.data_reduction_ratio,
        compaction_ratio: storageTabs.single.capacity.compaction_ratio,
        compression_ratio: storageTabs.single.capacity.compression_ratio,
        dedupe_ratio: {
          ...storageTabs.single.data.dedupe_ratio,
          label: "Deduplication",
        },
      },
    },
    pool: {
      label: 'Pool',
      configuration: {
        ...storageDefaultPoolConfiguration,
      },
      totals: {
        io: storagePages.totals.io,
        data: storagePages.totals.data,
        resp_t: storagePages.totals.resp_t,
        block_size: storagePages.totals.block_size,
        capacity: {
          label: 'Capacity',
          tabs: {
            allocated: storageTabs.totals.capacity.allocated,
            sum_capacity_used: storageTabs.totals.capacity.sum_capacity_used,
            sum_capacity_used_percent: storageTabs.totals.capacity.sum_capacity_used_percent,
            user_capacity_allocated: storageTabs.totals.capacity.user_capacity_allocated,
            snapshot_capacity_allocated: storageTabs.totals.capacity.snapshot_capacity_allocated,
            user_capacity_used: storageTabs.totals.capacity.user_capacity_used,
            snapshot_capacity_used: storageTabs.totals.capacity.snapshot_capacity_used,
            data_reduction: storageTabs.totals.capacity.data_reduction_ratio,
            compaction_ratio: storageTabs.totals.capacity.compaction_ratio,
            compression_ratio: storageTabs.totals.capacity.compression_ratio,
            dedupe_ratio: {
              ...storageTabs.totals.data.dedupe_ratio,
              label: "Deduplication",
            }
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
        block_size: storageTabs.single.block_size.block_size,
        block_size_r: storageTabs.single.block_size.block_size_r,
        block_size_w: storageTabs.single.block_size.block_size_w,
        capacity_allocated: storageTabs.single.capacity.capacity_allocated,
        sum_capacity_used: storageTabs.single.capacity.sum_capacity_used,
        sum_capacity_used_percent: storageTabs.single.capacity.sum_capacity_used_percent,
        user_capacity_allocated: storageTabs.single.capacity.user_capacity_allocated,
        snapshot_capacity_allocated: storageTabs.single.capacity.snapshot_capacity_allocated,
        user_capacity_used: storageTabs.single.capacity.user_capacity_used,
        snapshot_capacity_used: storageTabs.single.capacity.snapshot_capacity_used,
        sum_capacity_user_allocated: {
          ...storageTabs.single.capacity.sum_capacity_user_allocated,
          label: 'User Capacity',
        },
        sum_capacity_snapshot: {
          ...storageTabs.single.capacity.sum_capacity_snapshot,
          label: 'Snapshot Capacity',
        },
        data_reduction: storageTabs.single.capacity.data_reduction_ratio,
        compaction_ratio: storageTabs.single.capacity.compaction_ratio,
        compression_ratio: storageTabs.single.capacity.compression_ratio,
        dedupe_ratio: {
          ...storageTabs.single.data.dedupe_ratio,
          label: "Deduplication",
        },
      },
    },
    volume: {
      label: 'Volume',
      parent: 'pool',
      top: defaultStorageTops,
      totals: {
        io: storagePages.totals.io,
        data: storagePages.totals.data,
        resp_t: storagePages.totals.resp_t,
        block_size: storagePages.totals.block_size,
        capacity: {
          label: 'Capacity',
          tabs: {
            capacity: storageTabs.totals.capacity.sum_capacity,
            used: {
              ...storageTabs.totals.capacity.used,
              label: 'Used User',
            },
            used_percent: {
              ...storageTabs.totals.capacity.used_percent,
              label: 'Used User %',
            },
            snapshot_capacity_used: storageTabs.totals.capacity.snapshot_capacity_used,
            sum_capacity_used: storageTabs.totals.capacity.sum_capacity_used,
            compaction_ratio: storageTabs.totals.capacity.compaction_ratio,
            compression_ratio: storageTabs.totals.capacity.compression_ratio,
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
        block_size: storageTabs.single.block_size.block_size,
        block_size_r: storageTabs.single.block_size.block_size_r,
        block_size_w: storageTabs.single.block_size.block_size_w,
        sum_capacity: {
          ...storageTabs.single.capacity.sum_capacity,
          label: 'Capacity User',
        },
        used_percent: {
          ...storageTabs.single.capacity.capacity_used_percent,
          label: 'Used User %',
        },
        snapshot_capacity_used: storageTabs.single.capacity.snapshot_capacity_used,
        sum_capacity_used: storageTabs.single.capacity.sum_capacity_used,
        compaction_ratio: storageTabs.single.capacity.compaction_ratio,
        compression_ratio: storageTabs.single.capacity.compression_ratio,
      },
    },
    vvol: {
      label: 'Virtual volume',
      totals: {
        io: storagePages.totals.io,
        data: storagePages.totals.data,
        resp_t: storagePages.totals.resp_t,
      },
      single: {
        io_rate: storageTabs.single.io.io_rate,
        read_io: storageTabs.single.io.read_io,
        write_io: storageTabs.single.io.write_io,
        resp_t: storageTabs.single.resp_t.resp_t,
        resp_t_r: storageTabs.single.resp_t.resp_t_r,
        resp_t_w: storageTabs.single.resp_t.resp_t_w,
      },
    },
    drive: {
      label: 'Drive',
      totals: {
        io: storagePages.totals.io,
        data: storagePages.totals.data,
        resp_t: storagePages.totals.resp_t,
        capacity: {
          label: 'Capacity',
          tabs: {
            capacity_used_percent: storageTabs.totals.capacity.used_percent,
            user_capacity_used_percent: storageTabs.totals.capacity.user_used_percent,
            spare_capacity_used_percent: storageTabs.totals.capacity.spare_used_percent,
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
        sum_capacity: storageTabs.single.capacity.sum_capacity,
        capacity_used_percent: storageTabs.single.capacity.capacity_used_percent,
        sum_capacity_user: storageTabs.single.capacity.sum_capacity_user,
        user_capacity_used_percent: storageTabs.single.capacity.user_used_percent,
        sum_capacity_spare: storageTabs.single.capacity.sum_capacity_spare,
        spare_capacity_used_percent: storageTabs.single.capacity.spare_used_percent,
      },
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
        data_rate: storageTabs.single.data.data_rate,
        read: storageTabs.single.data.read,
        write: storageTabs.single.data.write,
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
        read: storageTabs.single.data.read,
        write: storageTabs.single.data.write,
        resp_t: storageTabs.single.resp_t.resp_t,
        resp_t_r: storageTabs.single.resp_t.resp_t_r,
        resp_t_w: storageTabs.single.resp_t.resp_t_w,
      },
    },
    cache: {
      label: 'Cache',
      totals: {
        cache: {
          label: 'Cache',
          tabs: {
            read_hit: storageTabs.totals.cache.read_hit,
            write_hit: storageTabs.totals.cache.write_hit,
          },
        },
        tier: {
          label: 'Tier',
          tabs: {
            cfc_dirty: storageTabs.totals.cache.cfc_dirty,
            del_ack: storageTabs.totals.cache.del_ack,
          },
        },
      },
      single: {
        r_cache_hit: storageTabs.single.cache.r_cache_hit,
        w_cache_hit: storageTabs.single.cache.w_cache_hit,
        cfc_dirty: storageTabs.single.cache.cfc_dirty,
        del_ack: storageTabs.single.cache.del_ack,
      },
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
