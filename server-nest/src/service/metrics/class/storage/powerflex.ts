import { StoragePages } from '@xormon/service/menu/menu/Stor';
import { ITechnologyHwType } from '../../Classes';
import { IStorageSubsystem } from './common/types';
import { storageDefaultConfiguration, storageConfigurations, storageDefaultPoolConfiguration, storagePages } from './common/configurations';
import { storageMetrics } from './common/metrics';
import { defaultOverview, defaultTemplate, defaultStorageTops } from './common/shared';
import { storageTabs } from './common/tabs';

export const powerflex: ITechnologyHwType<IStorageSubsystem> = {
  label: 'EMC PowerFlex',
  heatmap: true,
  pages: [
    StoragePages.totals,
    StoragePages.heatmap,
    StoragePages.configuration,
    StoragePages.capacity,
    StoragePages.healthStatus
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
        id: storageConfigurations.id,
        name: storageConfigurations.name,
        clusterMode: storageConfigurations.clusterMode,
        numOfDevices: storageConfigurations.numOfDevices,
        numOfMappedToAllVolumes: storageConfigurations.numOfMappedToAllVolumes,
        numOfProtectionDomains: storageConfigurations.numOfProtectionDomains,
        numOfSdc: storageConfigurations.numOfSdc,
        numOfSds: storageConfigurations.numOfSds,
        numOfSnapshots: storageConfigurations.numOfSnapshots,
        numOfStoragePools: storageConfigurations.numOfStoragePools,
        numOfThickBaseVolumes: storageConfigurations.numOfThickBaseVolumes,
        numOfThinBaseVolumes: storageConfigurations.numOfThinBaseVolumes,
        numOfUnmappedVolumes: storageConfigurations.numOfUnmappedVolumes,
        numOfVolumes: storageConfigurations.numOfVolumes,
        numOfVolumesInDeletion: storageConfigurations.numOfVolumesInDeletion,
        numOfVtrees: storageConfigurations.numOfVtrees,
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
        rebalance_rate: storageMetrics.rebalance_rate,
        rebuild_rate: storageMetrics.rebuild_rate,
      },
      overview: defaultOverview,
      template: defaultTemplate,
    },
    system: {
      label: "System",
      metrics: {
        read_io: storageMetrics.read_io,
        write_io: storageMetrics.write_io,
        read: storageMetrics.read,
        write: storageMetrics.write,
        resp_t_r: storageMetrics.resp_t_r,
        resp_t_w: storageMetrics.resp_t_w,
        r_cache_hit: storageMetrics.r_cache_hit,
        rebuild_rate: storageMetrics.rebuild_rate,
        rebuild_pending: storageMetrics.rebuild_pending,
        rebalance_rate: storageMetrics.rebalance_rate,
        rebalance_pending: storageMetrics.rebalance_pending,
        capacity_used: storageMetrics.capacity_used,
        capacity_free: storageMetrics.capacity_free,
        capacity_used_percent: storageMetrics.capacity_used_percent,
        raw_capacity_used: storageMetrics.raw_capacity_used,
        raw_capacity_free: storageMetrics.raw_capacity_free,
        replication_in: storageMetrics.replication_in,
        replication_out: storageMetrics.replication_out,
        replication_app_resp_t: storageMetrics.replication_app_resp_t,
        replication_in_resp_t: storageMetrics.replication_in_resp_t,
        replication_out_resp_t: storageMetrics.replication_out_resp_t,
        replication_journal_total: storageMetrics.replication_journal_total,
        replication_journal_used: storageMetrics.replication_journal_used,
      },
      single: {},
      totals: {}
    },
    pool: {
      label: "Pool",
      configuration: {
        ...storageDefaultPoolConfiguration,
        mediatype: storageConfigurations.mediatype,
        pd_name: storageConfigurations.pd_name,
      },
      totals: {
        io: storagePages.totals.io,
        data: storagePages.totals.data,
        resp_t: storagePages.totals.resp_t,
        cache: {
          label: 'Cache',
          tabs: {
            r_cache_hit: storageTabs.totals.cache.read_hit,
          },
        },
        capacity: {
          label: 'Capacity',
          tabs: {
            net_used: {
              ...storageTabs.totals.capacity.used,
              label: 'Net used',
            },
            raw_capacity_used: {
              ...storageTabs.totals.capacity.raw_capacity_used,
              label: 'Raw used',
            },
            used_percent: storageTabs.totals.capacity.used_percent,
          },
        },
        block_size: storagePages.totals.block_size,
        rebalance: {
          label: 'Rebalance',
          tabs: {
            rebalance_rate: storageTabs.totals.rebalance.rebalance_rate,
            rebalance_pending: storageTabs.totals.rebalance.rebalance_pending
          },
        },
        rebuild: {
          label: 'Rebuild',
          tabs: {
            rebuild_rate: storageTabs.totals.rebuild.rebuild_rate,
            rebuild_pending: storageTabs.totals.rebuild.rebuild_pending,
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
        r_cache_hit: storageTabs.single.cache.r_cache_hit,
        rebalance_rate: storageTabs.single.rebalance.rebalance_rate,
        rebalance_pending: storageTabs.single.rebalance.rebalance_pending,
        rebuild_rate: storageTabs.single.rebuild.rebuild_rate,
        rebuild_pending: storageTabs.single.rebuild.rebuild_pending,
        sum_capacity: storageTabs.single.capacity.sum_capacity,
        capacity_used_percent: storageTabs.single.capacity.capacity_used_percent,
        raw_capacity_used: {
          ...storageTabs.single.capacity.raw_capacity_used,
          label: 'Raw Used',
        },
      },
    },
    volume: {
      parent: 'pool',
      label: "Volume",
      top: defaultStorageTops,
      totals: {
        io: storagePages.totals.io,
        data: storagePages.totals.data,
        resp_t: storagePages.totals.resp_t,
        block_size: storagePages.totals.block_size,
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
        capacity_total: storageTabs.single.capacity.total
      },
    },
    drive: {
      label: "Drive",
      totals: {
        io: storagePages.totals.io,
        data: storagePages.totals.data,
        resp_t: storagePages.totals.resp_t,
        cache: {
          label: 'Cache',
          tabs: {
            r_cache_hit: storageTabs.totals.cache.read_hit,
          },
        },
        rebalance: {
          label: 'Rebalance',
          tabs: {
            rebalance_rate: storageTabs.totals.rebalance.rebalance_rate,
          },
        },
        rebuild: {
          label: 'Rebuild',
          tabs: {
            rebuild_rate: storageTabs.totals.rebuild.rebuild_rate,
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
        r_cache_hit: storageTabs.single.cache.r_cache_hit,
        rebalance_rate: storageTabs.single.rebalance.rebalance_rate,
        rebuild_rate: storageTabs.single.rebuild.rebuild_rate,
      },
    },
    sdc: {
      label: "SDC",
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
    sds: {
      label: "SDS",
      totals: {
        io: storagePages.totals.io,
        data: storagePages.totals.data,
        cache: {
          label: 'Cache',
          tabs: {
            r_cache_hit: storageTabs.totals.cache.read_hit,
          },
        },
        rebalance: {
          label: 'Rebalance',
          tabs: {
            rebalance_rate: storageTabs.totals.rebalance.rebalance_rate,
          },
        },
        rebuild: {
          label: 'Rebuild',
          tabs: {
            rebuild_rate: storageTabs.totals.rebuild.rebuild_rate,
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
        r_cache_hit: storageTabs.single.cache.r_cache_hit,
        rebalance_rate: storageTabs.single.rebalance.rebalance_rate,
        rebuild_rate: storageTabs.single.rebuild.rebuild_rate,
      },
    },
    protection_domain: {
      label: "Protection Domain",
      totals: {
        io: storagePages.totals.io,
        data: storagePages.totals.data,
        resp_t: storagePages.totals.resp_t,
        cache: {
          label: 'Cache',
          tabs: {
            r_cache_hit: storageTabs.totals.cache.read_hit,
          },
        },
        rebalance: {
          label: 'Rebalance',
          tabs: {
            rebalance_rate: storageTabs.totals.rebalance.rebalance_rate,
            rebalance_pending: storageTabs.totals.rebalance.rebalance_pending
          },
        },
        rebuild: {
          label: 'Rebuild',
          tabs: {
            rebuild_rate: storageTabs.totals.rebuild.rebuild_rate,
            rebuild_pending: storageTabs.totals.rebuild.rebuild_pending,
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
        r_cache_hit: storageTabs.single.cache.r_cache_hit,
        rebalance_rate: storageTabs.single.rebalance.rebalance_rate,
        rebalance_pending: storageTabs.single.rebalance.rebalance_pending,
        rebuild_rate: storageTabs.single.rebuild.rebuild_rate,
        rebuild_pending: storageTabs.single.rebuild.rebuild_pending,
      },
    },
  }
};
