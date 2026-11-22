import { UNIT_PREFIX } from '@const/pageResponse.constants';
import { StoragePages } from '@xormon/service/menu/menu/Stor';
import { ITechnologyHwType } from '../../Classes';
import { IStorageSubsystem } from './common/types';
import { storageDefaultConfiguration, storageConfigurations, storagePages } from './common/configurations';
import { storageMetrics } from './common/metrics';
import { defaultOverview, defaultTemplate } from './common/shared';
import { storageTabs } from './common/tabs';

export const vmax: ITechnologyHwType<IStorageSubsystem> = {
  label: 'EMC VMAX/PowerMAX',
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
        symmetrix_id: storageConfigurations.symmetrix_id,
        ucode: storageConfigurations.ucode,
        microcode: storageConfigurations.microcode,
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
      },
      overview: defaultOverview,
      template: defaultTemplate,
    },
    fedirector: {
      label: 'FE Director',
      totals: {
        io: storagePages.totals.io,
        data: {
          label: 'Data',
          tabs: {
            aggregated: {
              ...storageTabs.totals.data.total,
              label: 'Aggregated',
            },
          },
        },
        resp_t: storagePages.totals.resp_t,
        cache: {
          label: 'Cache',
          tabs: {
            r_cache_hit: storageTabs.totals.cache.read_hit,
            w_cache_hit: storageTabs.totals.cache.write_hit,
          },
        },
        busy: {
          label: 'Busy',
          tabs: {
            total: storageTabs.totals.busy.sum_busy,
            aggregated: {
              ...storageTabs.totals.busy.total,
              label: 'Aggregated',
            },
          },
        },
      },
      single: {
        io_rate: storageTabs.single.io.io_rate,
        read_io: storageTabs.single.io.read_io,
        write_io: storageTabs.single.io.write_io,
        data_rate: storageTabs.single.data.data_rate,
        resp_t: storageTabs.single.resp_t.resp_t,
        resp_t_r: storageTabs.single.resp_t.resp_t_r,
        resp_t_w: storageTabs.single.resp_t.resp_t_w,
        cache_hit: storageTabs.single.cache.cache_hit,
        cpu_busy: storageTabs.single.cpu.cpu_busy,
      },
    },
    bedirector: {
      label: 'BE Director',
      totals: {
        io: storagePages.totals.io,
        data: storagePages.totals.data,
        busy: {
          label: 'Busy',
          tabs: {
            total: storageTabs.totals.busy.sum_busy,
            aggregated: {
              ...storageTabs.totals.busy.total,
              label: 'Aggregated',
            },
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
        cpu_busy: storageTabs.single.cpu.cpu_busy,
      },
    },
    rdfdirector: {
      label: 'RDF Director',
      totals: {
        io: storagePages.totals.io,
        data: storagePages.totals.data,
        busy: {
          label: 'Busy',
          tabs: {
            total: storageTabs.totals.busy.sum_busy,
            aggregated: {
              ...storageTabs.totals.busy.total,
              label: 'Aggregated',
            },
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
        cpu_busy: storageTabs.single.cpu.cpu_busy,
      },
    },
    tier: {
      label: 'Tier',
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
            capacity: {
              ...storageTabs.totals.capacity.sum_capacity,
              label: 'Total',
            },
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
        cache_hit: storageTabs.single.cache.cache_hit,
        // capacity_used: this.tabs.single.capacity.capacity_used,
        sum_capacity: storageTabs.single.capacity.sum_capacity,
        capacity_used_percent: storageTabs.single.capacity.capacity_used_percent,
      },
    },
    slo: {
      label: 'SLO',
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
            capacity: {
              ...storageTabs.totals.capacity.sum_capacity,
              label: 'Total',
            },
            total: {
              ...storageTabs.totals.capacity.total,
              label: 'Aggregated',
            },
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
        cache_hit: storageTabs.single.cache.cache_hit,
        sum_capacity: storageTabs.single.capacity.sum_capacity,
      },
    },
    pool: {
      label: 'Pool',
      totals: {
        io: storagePages.totals.io,
        data: storagePages.totals.data,
        resp_t: storagePages.totals.resp_t,
        block_size: storagePages.totals.block_size,
        capacity: {
          label: 'Capacity',
          tabs: {
            capacity: storageTabs.totals.capacity.sum_capacity_virtual,
            used: storageTabs.totals.capacity.used,
            used_percent: storageTabs.totals.capacity.used_percent,
            virtual: storageTabs.totals.capacity.virtual,
            effective_capacity: storageTabs.totals.capacity.sum_capacity_effective,
            effective_used: storageTabs.totals.capacity.effective_used,
            effective_used_percent: storageTabs.totals.capacity.effective_used_percent,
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
        // capacity_used: this.tabs.single.capacity.capacity_used,
        sum_capacity_virtual: storageTabs.single.capacity.sum_capacity_virtual,
        capacity_used_percent: storageTabs.single.capacity.capacity_used_percent,
        virtual_capacity_total: storageTabs.single.capacity.virtual_capacity_total,
        sum_capacity_effective: storageTabs.single.capacity.sum_capacity_effective,
        effective_capacity_used: storageTabs.single.capacity.effective_capacity_used,
        effective_capacity_used_percent: storageTabs.single.capacity.effective_capacity_used_percent,
      },
    },
    volume: {
      //label: 'Storage group',
      label: 'Volume',
      configuration: {
        volume_item_id: storageConfigurations.volume_item_id,
        pool_item_id: storageConfigurations.pool_item_id,
        service_level: storageConfigurations.service_level,
        num_of_vols: storageConfigurations.num_of_vols,
        type: storageConfigurations.type,
        slo_compliance: storageConfigurations.slo_compliance,
        capacity_total: {
          ...storageConfigurations.capacity_total,
          type: 'number',
          defaultPrefix: UNIT_PREFIX.gibi,
        },
      },
      customTables: {
        volume: {
          label: 'Detail volume',
          properties: [
            { volume_item_id: storageConfigurations.volume_item_id },
            { slo_compliance: storageConfigurations.slo_compliance },
            { pool_item_id: storageConfigurations.pool_item_id },
            { service_level: storageConfigurations.service_level },
            { capacity_total: storageConfigurations.capacity_total },
            { num_of_vols: storageConfigurations.num_of_vols },
            { type: storageConfigurations.type },
          ],
        },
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
          },
        },
        capacity: {
          label: 'Capacity',
          tabs: {
            capacity: {
              ...storageTabs.totals.capacity.sum_capacity,
              label: 'Total',
            },
            total: {
              ...storageTabs.totals.capacity.total,
              label: 'Aggregated',
            },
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
        cache_hit: storageTabs.single.cache.cache_hit,
        sum_capacity: storageTabs.single.capacity.sum_capacity,
        capacity_used_percent: storageTabs.single.capacity.capacity_used_percent,
        tdev: {
          label: 'TDEV',
          customTableSubsystem: 'tdev',
        },
      },
    },
    tdev: {
      label: 'TDEV',
      configuration: {
        tdev_item_id: storageConfigurations.tdev_item_id,
        volume_item_id: storageConfigurations.volume_item_id,
        type: storageConfigurations.type,
        capacity_total: {
          ...storageConfigurations.capacity_total,
          type: 'number',
          defaultPrefix: UNIT_PREFIX.gibi,
        },
        capacity_unreducible: {
          ...storageConfigurations.capacity_unreducible,
          type: 'number',
          defaultPrefix: UNIT_PREFIX.gibi,
        },
        capacity_allocated: {
          ...storageConfigurations.capacity_allocated,
          type: 'number',
          defaultPrefix: UNIT_PREFIX.gibi,
        },
        capacity_allocated_percent: storageConfigurations.capacity_allocated_percent,
        num_of_front_end_paths: storageConfigurations.num_of_front_end_paths,
        status: storageConfigurations.status,
        emulation: storageConfigurations.emulation,
        wwn: storageConfigurations.wwn,
        effective_wwn: storageConfigurations.effective_wwn,
      },
      customTables: {
        tdev: {
          label: 'TDEV',
          properties: [
            { tdev_item_id: storageConfigurations.tdev_item_id },
            { volume_item_id: storageConfigurations.volume_item_id },
            { type: storageConfigurations.type },
            { capacity_total: storageConfigurations.capacity_total },
            { capacity_unreducible: storageConfigurations.capacity_unreducible },
            { capacity_allocated: storageConfigurations.capacity_allocated },
            { capacity_allocated_percent: storageConfigurations.capacity_allocated_percent },
            { num_of_front_end_paths: storageConfigurations.num_of_front_end_paths },
            { status: storageConfigurations.status },
            { emulation: storageConfigurations.emulation },
            { wwn: storageConfigurations.wwn },
            { effective_wwn: storageConfigurations.effective_wwn },
          ],
        },
      },
      totals: {
        capacity: {
          label: 'Capacity',
          tabs: {
            capacity: {
              ...storageTabs.totals.capacity.total,
              metrics: storageTabs.totals.capacity.total.metrics?.map(m => ({ ...m, defaultPrefix: UNIT_PREFIX.gibi })),
            },
            capacity_allocated: {
              ...storageTabs.totals.capacity.allocated,
              metrics: storageTabs.totals.capacity.allocated.metrics?.map(m => ({ ...m, defaultPrefix: UNIT_PREFIX.gibi })),
            },
          },
        },
      },
      single: {
        capacity_total: {
          ...storageTabs.single.capacity.capacity_total,
          metrics: storageTabs.single.capacity.capacity_total.metrics?.map(m => ({ ...m, defaultPrefix: UNIT_PREFIX.gibi })),
        },
        capacity_allocated: {
          ...storageTabs.single.capacity.capacity_allocated,
          metrics: storageTabs.single.capacity.capacity_allocated.metrics?.map(m => ({ ...m, defaultPrefix: UNIT_PREFIX.gibi })),
        },
        volume: {
          label: 'Volume',
          customTableParentSubsystem: 'volume',
        },
      },
    },
    drive: {
      label: 'Drive',
      totals: {
        io: storagePages.totals.io,
        data: storagePages.totals.data,
        resp_t: storagePages.totals.resp_t,
        busy: {
          label: 'Busy',
          tabs: {
            total: storageTabs.totals.busy.sum_busy,
            aggregated: {
              ...storageTabs.totals.busy.total,
              label: 'Aggregated',
            },
          },
        },
        capacity: {
          label: 'Capacity',
          tabs: {
            capacity: storageTabs.totals.capacity.sum_capacity_virtual,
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
        cpu_busy: storageTabs.single.cpu.cpu_busy,
        capacity_used: storageTabs.single.capacity.capacity_used,
        capacity_used_percent: storageTabs.single.capacity.capacity_used_percent,
      },
    },
    feport: {
      label: 'FE Port',
      totals: {
        io: storagePages.totals.io,
        data: storagePages.totals.data,
        resp_t: storagePages.totals.resp_t,
        busy: {
          label: 'Busy',
          tabs: {
            total: storageTabs.totals.busy.sum_busy,
            aggregated: {
              ...storageTabs.totals.busy.total,
              label: 'Aggregated',
            },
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
        cpu_busy: storageTabs.single.cpu.cpu_busy,
      },
    },
    beport: {
      label: 'BE Port',
      totals: {
        io: storagePages.totals.io,
        data: storagePages.totals.data,
        busy: {
          label: 'Busy',
          tabs: {
            total: storageTabs.totals.busy.sum_busy,
            aggregated: {
              ...storageTabs.totals.busy.total,
              label: 'Aggregated',
            },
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
        cpu_busy: storageTabs.single.cpu.cpu_busy,
      },
    },
    rdfport: {
      label: 'RDF Port',
      totals: {
        io: storagePages.totals.io,
        data: storagePages.totals.data,
        busy: {
          label: 'Busy',
          tabs: {
            total: storageTabs.totals.busy.sum_busy,
            aggregated: {
              ...storageTabs.totals.busy.total,
              label: 'Aggregated',
            },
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
        cpu_busy: storageTabs.single.cpu.cpu_busy,
      },
    },
    rdfa: {
      label: 'RDFA',
      totals: {
        replication: {
          label: 'Replication',
          tabs: {
            replication_out_io: storageTabs.totals.replication.replication_out_io,
            replication_out: storageTabs.totals.replication.replication_out,
            replication_cycle_time: storageTabs.totals.replication.replication_cycle_time,
            replication_resp_t: storageTabs.totals.replication.replication_resp_t,
            replication_pending: storageTabs.totals.replication.replication_pending,
          },
        },
      },
      single: {
        replication_out_io: storageTabs.single.replication.replication_out_io,
        replication_out: storageTabs.single.replication.replication_out,
        replication_cycle_time: storageTabs.single.replication.replication_cycle_time,
        replication_resp_t: storageTabs.single.replication.replication_resp_t,
        replication_pending: storageTabs.single.replication.replication_pending,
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

  },
};
