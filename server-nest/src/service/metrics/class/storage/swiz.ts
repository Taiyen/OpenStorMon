import { UNIT_PREFIX } from '@const/pageResponse.constants';
import { StoragePages } from '@xormon/service/menu/menu/Stor';
import { ITechnologyHwType } from '../../Classes';
import { IStorageSubsystem } from './common/types';
import { storageTabs } from './common/tabs';
import { storageDefaultConfiguration, storageConfigurations, storagePages } from './common/configurations';
import { storageMetrics } from './common/metrics';
import { defaultOverview, defaultTemplate, defaultStorageTops } from './common/shared';

export const swiz: ITechnologyHwType<IStorageSubsystem> = {
  label: 'Storwize',
  heatmap: true,
  pages: [
    StoragePages.totals,
    StoragePages.heatmap,
    StoragePages.configuration,
    StoragePages.capacity,
    StoragePages.healthStatus,
    StoragePages.copyData,
    StoragePages.mapping,
  ],
  subsystems: {
    device: {
      label: "Device",
      pingable: true,
      healthStatus: true,
      totals: {},
      // Totals renders these as tabs with subTabs; the generic Capacity / Used %
      // tabs are prepended to "capacity", see StorDevicetotalPage
      single: {
        capacity: {
          label: 'Capacity',
          subTabs: [
            { ...storageTabs.single.capacity.sum_capacity_logical_child_pool, tabId: 'logical' },
            { ...storageTabs.single.capacity.logical_capacity_used_percent, tabId: 'logical-used-percent' },
            { ...storageTabs.single.capacity.logical_capacity_provisioned, tabId: 'logical-provisioned' },
            { ...storageTabs.single.capacity.logical_capacity_overprovisioned, tabId: 'logical-overprovisioned' },
            { ...storageTabs.single.capacity.capacity_overallocation_percent, label: 'Overallocation', tabId: 'overallocation' },
          ],
        },
        data_reduction: {
          label: 'Data Reduction',
          subTabs: [
            { ...storageTabs.single.capacity.sw_compression_ratio, tabId: 'sw-compression-ratio' },
            { ...storageTabs.single.capacity.sw_compression_saving, tabId: 'sw-compression-saving' },
            { ...storageTabs.single.capacity.hw_compression_ratio, tabId: 'hw-compression-ratio' },
            { ...storageTabs.single.capacity.hw_compression_saving, tabId: 'hw-compression-saving' },
            { ...storageTabs.single.data.dedupe_ratio, label: 'Deduplication', tabId: 'dedupe-ratio' },
            { ...storageTabs.single.capacity.dedupe_saving_percent, tabId: 'dedupe-saving-percent' },
            { ...storageTabs.single.capacity.thin_saving, tabId: 'thin-saving' },
            { ...storageTabs.single.capacity.total_saving, tabId: 'total-saving' },
          ],
        },
      },
      configuration: {
        ...storageDefaultConfiguration,
        machine_name: storageConfigurations.machine_name,
        product_name: storageConfigurations.product_name,
        performance_statistic_status: storageConfigurations.performance_statistic_status,
        performance_statistic_frequency: storageConfigurations.performance_statistic_frequency,
        last_conf_date: storageConfigurations.last_conf_date,
        capacity_pools: storageConfigurations.capacity_pools,
        volumes_allocated_capacity: storageConfigurations.volumes_allocated_capacity,
        total_overallocation: storageConfigurations.total_overallocation,
        total_mdisk_capacity: storageConfigurations.total_mdisk_capacity,
        total_volumecopy_capacity: storageConfigurations.total_volumecopy_capacity,
        total_free_capacity: storageConfigurations.total_free_capacity,
        total_allocated_extent_capacity: storageConfigurations.total_allocated_extent_capacity,
        total_used_capacity: storageConfigurations.total_used_capacity,
        total_volume_capacity: storageConfigurations.total_volume_capacity,
        sw_compression_active: storageConfigurations.sw_compression_active,
        hw_compression_active: storageConfigurations.hw_compression_active,
        data_deduplication_active: storageConfigurations.data_deduplication_active,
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
        cache_usage: storageMetrics.cache_usage,
        r_cache_hit: storageMetrics.r_cache_hit,
        w_cache_hit: storageMetrics.w_cache_hit,
        capacity_total: storageMetrics.capacity_total,
        capacity_used: storageMetrics.capacity_used,
        capacity_used_percent: storageMetrics.capacity_used_percent,
        capacity_free: storageMetrics.capacity_free,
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
            sys: storageTabs.totals.cpu.sys,
            compress: storageTabs.totals.cpu.compress,
          },
        },
      },
      single: {
        cpu_system: storageTabs.single.cpu.cpu_system,
        cpu_compress: storageTabs.single.cpu.cpu_compress,
      },
    },
    node: {
      label: 'Node',
      totals: {
        cpu: {
          label: 'CPU',
          tabs: {
            sys: storageTabs.totals.cpu.sys,
            compress: storageTabs.totals.cpu.compress,
          },
        },
      },
      single: {
        cpu_system: storageTabs.single.cpu.cpu_system,
        cpu_compress: storageTabs.single.cpu.cpu_compress,
      },
    },
    tier: {
      label: 'Tier',
      totals: {
        capacity: {
          label: 'Capacity',
          tabs: {
            logical_capacity: storageTabs.totals.capacity.sum_capacity_logical,
            logical_capacity_used: storageTabs.totals.capacity.logical_capacity_used,
            logical_capacity_used_percent: storageTabs.totals.capacity.logical_capacity_used_percent,
          },
        },
      },
      single: {
        logical_capacity: storageTabs.single.capacity.sum_capacity_logical,
        logical_capacity_used: storageTabs.single.capacity.logical_capacity_used,
        logical_capacity_used_percent: storageTabs.single.capacity.logical_capacity_used_percent,
      },
    },
    pool: {
      label: 'Pool',
      configuration: {
        sw_compression_active: storageConfigurations.sw_compression_active,
        hw_compression_active: storageConfigurations.hw_compression_active,
        data_deduplication_active: storageConfigurations.data_deduplication_active,
      },
      totals: {
        io: storagePages.totals.io,
        data: storagePages.totals.data,
        resp_t: storagePages.totals.resp_t,
        block_size: storagePages.totals.block_size,
        capacity: {
          label: 'Capacity',
          tabs: {
            capacity: storageTabs.totals.capacity.sum_capacity_virtual, //physical
            used: storageTabs.totals.capacity.used,
            used_percent: storageTabs.totals.capacity.used_percent,
            logical_capacity: storageTabs.totals.capacity.sum_capacity_logical_child_pool,
            logical_capacity_used: storageTabs.totals.capacity.logical_capacity_used,
            logical_capacity_used_percent: storageTabs.totals.capacity.logical_capacity_used_percent,
            logical_capacity_provisioned: storageTabs.totals.capacity.logical_capacity_provisioned,
            logical_capacity_overprovisioned: storageTabs.totals.capacity.logical_capacity_overprovisioned,
            sw_compression_ratio: storageTabs.totals.capacity.sw_compression_ratio,
            sw_compression_saving: storageTabs.totals.capacity.sw_compression_saving,
            hw_compression_ratio: storageTabs.totals.capacity.hw_compression_ratio,
            hw_compression_saving: storageTabs.totals.capacity.hw_compression_saving,
            dedupe_ratio: {
              ...storageTabs.totals.data.dedupe_ratio,
              label: "Deduplication",
            },
            dedupe_saving_percent: storageTabs.totals.capacity.dedupe_saving_percent,
            thin_saving: storageTabs.totals.capacity.thin_saving,
            total_saving: storageTabs.totals.capacity.total_saving,
            capacity_overallocation_percent: storageTabs.totals.capacity.capacity_overallocation_percent,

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
        capacity: {
          label: 'Capacity',
          subTabs: [
            { ...storageTabs.single.capacity.sum_capacity_virtual, label: 'Total' },
            { ...storageTabs.single.capacity.capacity_used },
            { ...storageTabs.single.capacity.capacity_used_percent },
            { ...storageTabs.single.capacity.sum_capacity_logical_child_pool },
            { ...storageTabs.single.capacity.logical_capacity_used },
            { ...storageTabs.single.capacity.logical_capacity_used_percent },
            { ...storageTabs.totals.capacity.logical_capacity_used, label: 'Logical Used Tier Aggregated', childSubsystem: 'pool_tier' },
            { ...storageTabs.totals.capacity.logical_capacity_used, label: 'Volume Copy Used', childSubsystem: 'volume_copy' },
            { ...storageTabs.single.capacity.logical_capacity_provisioned },
            { ...storageTabs.single.capacity.logical_capacity_overprovisioned },
            { ...storageTabs.single.capacity.sw_compression_ratio },
            { ...storageTabs.single.capacity.sw_compression_saving },
            { ...storageTabs.single.capacity.hw_compression_ratio },
            { ...storageTabs.single.capacity.hw_compression_saving },
            { ...storageTabs.single.data.dedupe_ratio, label: 'Deduplication' },
            { ...storageTabs.single.capacity.dedupe_saving_percent },
            { ...storageTabs.single.capacity.thin_saving },
            { ...storageTabs.single.capacity.total_saving },
            { ...storageTabs.single.capacity.capacity_overallocation_percent, label: 'Overallocation' },
          ],
        },
      },
    },
    child_pool: {
      label: 'Child Pool',
      //configuration: {
      //  sw_compression_active: this.configurations.sw_compression_active,
      //  data_deduplication_active: this.configurations.data_deduplication_active,
      //},
      totals: {
        io: storagePages.totals.io,
        data: storagePages.totals.data,
        resp_t: storagePages.totals.resp_t,
        block_size: storagePages.totals.block_size,
        capacity: {
          label: 'Capacity',
          tabs: {
            logical_capacity: storageTabs.totals.capacity.sum_capacity_logical,
            logical_capacity_used: storageTabs.totals.capacity.logical_capacity_used,
            logical_capacity_used_percent: storageTabs.totals.capacity.logical_capacity_used_percent,
            logical_capacity_provisioned: storageTabs.totals.capacity.logical_capacity_provisioned,
            logical_capacity_overprovisioned: storageTabs.totals.capacity.logical_capacity_overprovisioned,

            thin_saving: storageTabs.totals.capacity.thin_saving,
            total_saving: storageTabs.totals.capacity.total_saving,
            capacity_overallocation_percent: storageTabs.totals.capacity.capacity_overallocation_percent,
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
        capacity: {
          label: 'Capacity',
          subTabs: [
            { ...storageTabs.single.capacity.sum_capacity_logical },
            { ...storageTabs.single.capacity.logical_capacity_used },
            { ...storageTabs.single.capacity.logical_capacity_used_percent },
            {
              ...storageTabs.totals.capacity.logical_capacity_used,
              label: 'Logical Used Tier Aggregated',
              childSubsystem: 'child_pool_tier',
            },
            {
              ...storageTabs.totals.capacity.logical_capacity_used,
              label: 'Volume Copy Used',
              childSubsystem: 'volume_copy',
            },
            { ...storageTabs.single.capacity.logical_capacity_provisioned },
            { ...storageTabs.single.capacity.logical_capacity_overprovisioned },
            { ...storageTabs.single.capacity.thin_saving },
            { ...storageTabs.single.capacity.total_saving },
            { ...storageTabs.single.capacity.capacity_overallocation_percent, label: 'Overallocation' },
          ],
        },
      },
    },
    io_group: {
      label: 'IO group',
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
    mdisk: {
      label: 'Managed disk',
      parent: 'pool',
      totals: {
        io: storagePages.totals.io,
        data: storagePages.totals.data,
        resp_t: storagePages.totals.resp_t,
        // capacity_* = physical (same as pool)
        capacity: {
          label: 'Capacity',
          tabs: {
            capacity: storageTabs.totals.capacity.sum_capacity,
            free: storageTabs.totals.capacity.free,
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
        read: storageTabs.single.data.read,
        write: storageTabs.single.data.write,
        resp_t: storageTabs.single.resp_t.resp_t,
        resp_t_r: storageTabs.single.resp_t.resp_t_r,
        resp_t_w: storageTabs.single.resp_t.resp_t_w,
        capacity: {
          label: 'Capacity',
          subTabs: [
            { ...storageTabs.single.capacity.sum_capacity },
            { ...storageTabs.single.capacity.free },
            { ...storageTabs.single.capacity.capacity_used },
            { ...storageTabs.single.capacity.capacity_used_percent },
          ],
        },
      },
      configuration: {
        id: storageConfigurations.id,
        status: storageConfigurations.status,
        tier: storageConfigurations.tier,
        mode: storageConfigurations.mode,
        capacity_total: storageConfigurations.capacity_total,
        remote_lun_id: storageConfigurations.remote_lun_id,
      },
    },
    volume_group: {
      label: 'Volume group',
      totals: {
        io: storagePages.totals.io,
        data: storagePages.totals.data,
        resp_t: storagePages.totals.resp_t,
        capacity: {
          label: 'Capacity',
          tabs: {
            snapshot_capacity_allocated: {
              ...storageTabs.totals.capacity.snapshot_capacity_allocated,
              label: 'Snapshots Allocated',
            },
            snapshot_capacity_used: {
              ...storageTabs.totals.capacity.snapshot_capacity_used,
              label: 'Snapshots Used',
            }
          }
        }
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
        snapshot_capacity_allocated: {
          ...storageTabs.totals.capacity.snapshot_capacity_allocated,
          label: 'Snapshots Allocated'
        },
        snapshot_capacity_used: {
          ...storageTabs.totals.capacity.snapshot_capacity_used,
          label: 'Snapshots Used'
        },
        volume: {
          label: 'Volume',
          subTabs: [
            {
              ...storageTabs.totals.capacity.snapshot_capacity_used,
              label: 'Snapshots Used',
              childSubsystem: 'volume',
            },
            {
              ...storageTabs.totals.io.aggregated,
              label: 'IO',
              childSubsystem: 'volume',
            },
            {
              ...storageTabs.totals.io.read,
              label: 'IO Read',
              childSubsystem: 'volume',
            },
            {
              ...storageTabs.totals.io.write,
              label: 'IO Write',
              childSubsystem: 'volume',
            },
            {
              ...storageTabs.totals.data.aggregated,
              label: 'Data',
              childSubsystem: 'volume',
            },
            {
              ...storageTabs.totals.data.read,
              label: 'Read',
              childSubsystem: 'volume',
            },
            {
              ...storageTabs.totals.data.write,
              label: 'Write',
              childSubsystem: 'volume',
            },
            {
              ...storageTabs.totals.resp_t.total,
              label: 'Latency',
              childSubsystem: 'volume',
            },
            {
              ...storageTabs.totals.resp_t.read,
              label: 'Latency Read',
              childSubsystem: 'volume',
            },
            {
              ...storageTabs.totals.resp_t.write,
              label: 'Latency Write',
              childSubsystem: 'volume',
            },
          ],
        },
      },
    },
    volume: {
      label: 'Volume',
      parent: 'pool',
      top: defaultStorageTops,
      configuration: {
        capacity_total: storageConfigurations.capacity_total,
        capacity_free: storageConfigurations.capacity_free,
        capacity_used: storageConfigurations.capacity_used,
        capacity_used_percent: storageConfigurations.capacity_used_percent,
        logical_capacity_provisioned: storageConfigurations.logical_capacity_provisioned,
        logical_capacity_total: storageConfigurations.logical_capacity_total,
        logical_capacity_real: storageConfigurations.logical_capacity_real,
        logical_capacity_free: storageConfigurations.logical_capacity_free,
        logical_capacity_used: storageConfigurations.logical_capacity_used,
        logical_capacity_used_percent: storageConfigurations.logical_capacity_used_percent,
        thin_saving_bytes: storageConfigurations.thin_saving_bytes,
        logical_capacity_used_before_reduction: storageConfigurations.logical_capacity_used_before_reduction,
      },
      totals: {
        io: storagePages.totals.io,
        data: storagePages.totals.data,
        resp_t: storagePages.totals.resp_t,
        block_size: storagePages.totals.block_size,
        cache: {
          label: 'Cache',
          tabs: {
            r_cache_hit: storageTabs.totals.cache.read_hit,
            w_cache_hit: storageTabs.totals.cache.write_hit,
            cache_usage: storageTabs.totals.cache.cache_usage_total,
          },
        },
        capacity: {
          label: 'Capacity',
          tabs: {
            capacity: storageTabs.totals.capacity.sum_capacity_volume,
            capacity_free: storageTabs.totals.capacity.free,
            capacity_used: storageTabs.totals.capacity.used,
            capacity_used_percent: storageTabs.totals.capacity.used_percent,
            logical_capacity: storageTabs.totals.capacity.sum_capacity_logical_swiz_volume,
            logical_capacity_total_aggregated: storageTabs.totals.capacity.logical_capacity_total_aggregated,
            logical_capacity_free: storageTabs.totals.capacity.logical_capacity_free,
            logical_capacity_used: storageTabs.totals.capacity.logical_capacity_used,
            logical_capacity_used_percent: storageTabs.totals.capacity.logical_capacity_used_percent,
            logical_capacity_provisioned: storageTabs.totals.capacity.logical_capacity_provisioned,
            snapshot_capacity_used: {
              ...storageTabs.totals.capacity.snapshot_capacity_used,
              label: 'Snapshots Used'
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
        //r_cache_hit: this.tabs.single.cache.read_hit,
        //w_cache_hit: this.tabs.single.cache.write_hit,
        //r_cache_usage: this.tabs.single.cache.read_usage,
        //w_cache_usage: this.tabs.single.cache.write_usage,
        cache_hit: storageTabs.single.cache.cache_hit,
        cache_usage: storageTabs.single.cache.cache_usage_total,
        capacity: {
          label: 'Capacity',
          subTabs: [
            { ...storageTabs.single.capacity.sum_capacity_volume },
            { ...storageTabs.single.capacity.free },
            { ...storageTabs.single.capacity.capacity_used },
            { ...storageTabs.single.capacity.capacity_used_percent },
            { ...storageTabs.single.capacity.sum_capacity_logical_swiz_volume },
            { ...storageTabs.single.capacity.logical_capacity_used },
            { ...storageTabs.single.capacity.logical_capacity_used_percent },
            { ...storageTabs.single.capacity.logical_capacity_provisioned },
            { ...storageTabs.single.capacity.snapshot_capacity_used, label: 'Snapshots Used' },
            {
              ...storageTabs.totals.capacity.snapshot_capacity_used,
              label: 'Snapshots Used Aggregated',
              childSubsystem: 'volume_snapshot',
            },
            {
              ...storageTabs.totals.capacity.logical_capacity_used,
              label: 'Volume Copy Used',
              childSubsystem: 'volume_copy',
            },
          ],
        },
      },
    },
    volume_copy: {
      label: 'Volume Copy',
      parent: 'pool',
      configuration: {
        lun_id: storageConfigurations.lun_id,
        capacity_total: {
          ...storageConfigurations.capacity_total,
          defaultPrefix: UNIT_PREFIX.gibi,
        },
        capacity_free: {
          ...storageConfigurations.capacity_free,
          defaultPrefix: UNIT_PREFIX.gibi,
        },
        capacity_used: {
          ...storageConfigurations.capacity_used,
          defaultPrefix: UNIT_PREFIX.gibi,
        },
        capacity_used_percent: storageConfigurations.capacity_used_percent,
        logical_capacity_provisioned: storageConfigurations.logical_capacity_provisioned,
        logical_capacity_total: storageConfigurations.logical_capacity_total,
        logical_capacity_real: storageConfigurations.logical_capacity_real,
        logical_capacity_free: storageConfigurations.logical_capacity_free,
        logical_capacity_used: storageConfigurations.logical_capacity_used,
        logical_capacity_used_percent: storageConfigurations.logical_capacity_used_percent,
        thin_saving_bytes: storageConfigurations.thin_saving_bytes,
        logical_capacity_used_before_reduction: storageConfigurations.logical_capacity_used_before_reduction,
      },
      cmdbConf: {
        parentSubsystem: ["volume", "pool", "child_pool"],
      },
      totals: {
        capacity: {
          label: 'Capacity',
          tabs: {
            capacity: storageTabs.totals.capacity.sum_capacity_volume,
            capacity_free: storageTabs.totals.capacity.free,
            capacity_used: storageTabs.totals.capacity.used,
            capacity_used_percent: storageTabs.totals.capacity.used_percent,
            logical_capacity: storageTabs.totals.capacity.sum_capacity_logical_swiz_volume,
            logical_capacity_free: storageTabs.totals.capacity.logical_capacity_free,
            logical_capacity_used: storageTabs.totals.capacity.logical_capacity_used,
            logical_capacity_used_percent: storageTabs.totals.capacity.logical_capacity_used_percent,
            logical_capacity_provisioned: storageTabs.totals.capacity.logical_capacity_provisioned,
          },
        },
      },
      single: {
        capacity: storageTabs.single.capacity.sum_capacity_volume,
        capacity_free: storageTabs.single.capacity.free,
        capacity_used: storageTabs.single.capacity.capacity_used,
        capacity_used_percent: storageTabs.single.capacity.capacity_used_percent,
        logical_capacity: storageTabs.single.capacity.sum_capacity_logical_swiz_volume,
        logical_capacity_used: storageTabs.single.capacity.logical_capacity_used,
        logical_capacity_used_percent: storageTabs.single.capacity.logical_capacity_used_percent,
        logical_capacity_provisioned: storageTabs.single.capacity.logical_capacity_provisioned,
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
    port: {
      label: 'Port',
      totals: {
        io: storagePages.totals.io,
        data: storagePages.totals.data,
        others: {
          label: 'Other',
          tabs: {
            crc: storageTabs.totals.other.crc,
            b2b: storageTabs.totals.other.b2b,
          },
        },
        sfp: {
          label: "SFP",
          tabs: {
            sfp_power_rx: {
              ...storageTabs.totals.sfp.sfp_power_rx,
              skipNull: true
            },
            sfp_power_tx: {
              ...storageTabs.totals.sfp.sfp_power_tx,
              skipNull: true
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
        crc: storageTabs.single.other.crc,
        b2b: storageTabs.single.other.b2b,
        sfp_power_rx: storageTabs.single.sfp.sfp_power_rx,
        sfp_power_tx: storageTabs.single.sfp.sfp_power_tx,
      },
    },
    cluster: {
      label: 'Host Cluster',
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
        io_rate_volume: {
          ...storageTabs.totals.io.aggregated,
          label: 'Volume IO',
          childSubsystem: 'volume',
        },
        read_io_volume: {
          ...storageTabs.totals.io.read,
          label: 'Volume IO Read',
          childSubsystem: 'volume',
        },
        write_io_volume: {
          ...storageTabs.totals.io.write,
          label: 'Volume IO Write',
          childSubsystem: 'volume',
        },
        data_rate_volume: {
          ...storageTabs.totals.data.aggregated,
          label: 'Volume Data',
          childSubsystem: 'volume',
        },
        read_volume: {
          ...storageTabs.totals.data.read,
          label: 'Volume Read',
          childSubsystem: 'volume',
        },
        write_volume: {
          ...storageTabs.totals.data.write,
          label: 'Volume Write',
          childSubsystem: 'volume',
        },
        resp_t_volume: {
          ...storageTabs.totals.resp_t.total,
          label: 'Volume Latency',
          childSubsystem: 'volume',
        },
        resp_t_r_volume: {
          ...storageTabs.totals.resp_t.read,
          label: 'Volume Latency Read',
          childSubsystem: 'volume',
        },
        resp_t_w_volume: {
          ...storageTabs.totals.resp_t.write,
          label: 'Volume Latency Write',
          childSubsystem: 'volume',
        },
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
      },
    },
  },
  topology: {
    topologies: {
      'storage-backend-topology': {
        label: 'Storage - Backend Storage/Volume',
        subsystems: ['device', 'mdisk'],
      },
    },
  },
};
