import { StoragePages } from '@xormon/service/menu/menu/Stor';
import { ITechnologyHwType } from '../../Classes';
import { IStorageSubsystem } from './common/types';
import { storageConfigurations, storagePages } from './common/configurations';
import { storageMetrics } from './common/metrics';
import { defaultOverview, defaultTemplate } from './common/shared';
import { storageTabs } from './common/tabs';

export const dothill: ITechnologyHwType<IStorageSubsystem> = {
  label: 'HPE MSA',
  heatmap: false,
  pages: [
    StoragePages.totals,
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
        machine_name: storageConfigurations.machine_name,
        PrimaryOwnerName: {
          label: 'Primary Owner Name',
        },
        PrimaryOwnerContact: {
          label: 'Primary Owner Contact',
        },
        OtherIdentifyingInfo: {
          label: 'Other Identifying Info',
        },
        NumberOfDrives: {
          label: 'Number of Drives',
        },
        NumberOfStoragePools: {
          label: 'Number of Storage Pools',
        },
        serial: storageConfigurations.serial,
        wwn: storageConfigurations.wwn,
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
      },
      overview: {
        ...defaultOverview,
        sections: {
          ...defaultOverview.sections,
          configuration: {
            ...defaultOverview.sections.configuration,
            'System': { keys: ['machine_name', 'serial', 'wwn', '<vendor>'] }
          }
        }
      },
      template: {
        ...defaultTemplate,
        label: 'HPE MSA Overview',
        graphs: defaultTemplate.graphs!.filter(g => g.label !== 'Pools Latency') // pool.single has no resp_t
      }
    },
    node: {
      label: 'Node',
      totals: {
        io: storagePages.totals.io,
        data: storagePages.totals.data,
        cache: {
          label: 'Cache',
          tabs: {
            read_hit: storageTabs.totals.cache.read_hit,
            write_hit: storageTabs.totals.cache.write_hit,
            read_hit_io: storageTabs.totals.cache.read_hit_io,
            write_hit_io: storageTabs.totals.cache.write_hit_io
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
        r_cache_hit: storageTabs.single.cache.r_cache_hit,
        w_cache_hit: storageTabs.single.cache.w_cache_hit,
        r_cache_hit_io: storageTabs.single.cache.r_cache_hit_io,
        w_cache_hit_io: storageTabs.single.cache.w_cache_hit_io,
        block_size: storageTabs.single.block_size.block_size,
        block_size_r: storageTabs.single.block_size.block_size_r,
        block_size_w: storageTabs.single.block_size.block_size_w,

      },
    },
    pool: {
      label: 'Pool',
      totals: {
        io: storagePages.totals.io,
        data: storagePages.totals.data,
        cache: {
          label: 'Cache',
          tabs: {
            read_hit: storageTabs.totals.cache.read_hit,
            write_hit: storageTabs.totals.cache.write_hit,
            read_hit_io: storageTabs.totals.cache.read_hit_io,
            write_hit_io: storageTabs.totals.cache.write_hit_io
          },
        },
        capacity: {
          label: 'Capacity',
          tabs: {
            capacity: storageTabs.totals.capacity.sum_capacity,
            used: storageTabs.totals.capacity.used,
            used_percent: storageTabs.totals.capacity.used_percent,
            free: storageTabs.totals.capacity.free,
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
        r_cache_hit: storageTabs.single.cache.r_cache_hit,
        w_cache_hit: storageTabs.single.cache.w_cache_hit,
        r_cache_hit_io: storageTabs.single.cache.r_cache_hit_io,
        w_cache_hit_io: storageTabs.single.cache.w_cache_hit_io,
        block_size: storageTabs.single.block_size.block_size,
        block_size_r: storageTabs.single.block_size.block_size_r,
        block_size_w: storageTabs.single.block_size.block_size_w,
        sum_capacity: storageTabs.single.capacity.sum_capacity,
        capacity_used_percent: storageTabs.single.capacity.capacity_used_percent,
      },
    },
    raid_group: {
      label: 'RAID Group',
      totals: {
        io: storagePages.totals.io,
        data: storagePages.totals.data,
        resp_t: {
          label: 'Latency',
          tabs: {
            total: storageTabs.totals.resp_t.total,
            //aggregated: {
            //  ...this.tabs.totals.resp_t.total,
            //  label: 'Aggregated',
            //},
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
        block_size: storageTabs.single.block_size.block_size,
        block_size_r: storageTabs.single.block_size.block_size_r,
        block_size_w: storageTabs.single.block_size.block_size_w,
      },
    },
    volume: {
      label: 'Volume',
      parent: 'pool',
      top: {
        'IO': ['read_io', 'write_io', 'io_rate'],
        'Data': ['read', 'write', 'data_rate'],
        'Cache': ['r_cache_hit', 'w_cache_hit']
      },
      totals: {
        io: storagePages.totals.io,
        data: storagePages.totals.data,
        cache: {
          label: 'Cache',
          tabs: {
            read_hit: storageTabs.totals.cache.read_hit,
            write_hit: storageTabs.totals.cache.write_hit,
            read_hit_io: storageTabs.totals.cache.read_hit_io,
            write_hit_io: storageTabs.totals.cache.write_hit_io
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
            used: storageTabs.totals.capacity.used,
            used_percent: storageTabs.totals.capacity.used_percent,
            free: storageTabs.totals.capacity.free,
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
        r_cache_hit: storageTabs.single.cache.r_cache_hit,
        w_cache_hit: storageTabs.single.cache.w_cache_hit,
        r_cache_hit_io: storageTabs.single.cache.r_cache_hit_io,
        w_cache_hit_io: storageTabs.single.cache.w_cache_hit_io,
        block_size: storageTabs.single.block_size.block_size,
        block_size_r: storageTabs.single.block_size.block_size_r,
        block_size_w: storageTabs.single.block_size.block_size_w,
        sum_capacity: storageTabs.single.capacity.sum_capacity,
        capacity_used_percent: storageTabs.single.capacity.capacity_used_percent,
      },
    },
    drive: {
      label: 'Drive',
      totals: {
        io: storagePages.totals.io,
        data: storagePages.totals.data,
        resp_t: {
          label: 'Latency',
          tabs: {
            total: storageTabs.totals.resp_t.total
          },
        },
        block_size: storagePages.totals.block_size,
        capacity: {
          label: 'Capacity',
          tabs: {
            capacity: storageTabs.totals.capacity.total
          }
        }
      },
      single: {
        io_rate: storageTabs.single.io.io_rate,
        data_rate: storageTabs.single.data.data_rate,
        read: storageTabs.single.data.read,
        write: storageTabs.single.data.write,
        read_io: storageTabs.single.io.read_io,
        write_io: storageTabs.single.io.write_io,
        resp_t: storageTabs.single.resp_t.resp_t,
        block_size: storageTabs.single.block_size.block_size,
        block_size_r: storageTabs.single.block_size.block_size_r,
        block_size_w: storageTabs.single.block_size.block_size_w,
        capacity: {
          ...storageTabs.single.capacity.capacity_total,
          label: 'Capacity Total',
        }
      },
    },
    fcport: {
      label: 'Port (FC)',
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
    sasport: {
      label: 'Port (SAS)',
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
    iscsiport: {
      label: 'Port (iSCSI)',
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
    host: {
      label: 'Host',
      totals: {
        //io: this.pages.totals.io,
        //data: this.pages.totals.data,
        //block_size: this.pages.totals.block_size,
      },
      single: {
        io_rate: storageTabs.single.io.io_rate,
        data_rate: storageTabs.single.data.data_rate,
        read: storageTabs.single.data.read,
        write: storageTabs.single.data.write,
        read_io: storageTabs.single.io.read_io,
        write_io: storageTabs.single.io.write_io,
        block_size: storageTabs.single.block_size.block_size,
        block_size_r: storageTabs.single.block_size.block_size_r,
        block_size_w: storageTabs.single.block_size.block_size_w,
      },
    },
    snapshot: {
      label: "Snapshot",
      configuration: {
        name: storageConfigurations.name,
        source_volume: storageConfigurations.source_volume,
        status: storageConfigurations.status,
        status_reason: storageConfigurations.status_reason,
        start_time: storageConfigurations.start_time,
        logical_capacity_total: storageConfigurations.logical_capacity_total,
        physical_capacity_used: storageConfigurations.physical_capacity_used
      },
      totals: {},
      single: {},
      metrics: {},
    },
  },
};
