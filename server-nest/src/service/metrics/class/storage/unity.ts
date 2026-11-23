import { CHART_TYPE, METRIC_AGGREGATE } from '@const/pageResponse.constants';
import { StoragePages } from '@xormon/service/menu/menu/Stor';
import { ITechnologyHwType } from '../../Classes';
import { Color } from '@const/color.constants';
import { IStorageSubsystem } from './common/types';
import { storageDefaultConfiguration, storageConfigurations, storagePages } from './common/configurations';
import { storageMetrics } from './common/metrics';
import { defaultOverview } from './common/shared';
import { storageTabs } from './common/tabs';

export const unity: ITechnologyHwType<IStorageSubsystem> = {
  label: 'EMC Unity',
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
        ...storageDefaultConfiguration,
        system_name: storageConfigurations.system_name,
        platform_type: storageConfigurations.platform_type,
        system_uuid: storageConfigurations.system_uuid,
        health_state: storageConfigurations.health_state,
        health_details: storageConfigurations.health_details,
        license_activation_key: storageConfigurations.license_activation_key,
        ip_address: storageConfigurations.ip_address,
      },
      metrics: {
        io_rate: storageMetrics.io_rate,
        read: storageMetrics.read,
        write: storageMetrics.write,
        capacity_total: storageMetrics.capacity_total,
        write_io: storageMetrics.write_io,
        read_io: storageMetrics.read_io,
        capacity_used: storageMetrics.capacity_used,
        capacity_free: storageMetrics.capacity_free,
        capacity_used_percent: storageMetrics.capacity_used_percent,
        block_size: storageMetrics.block_size,
        block_size_r: storageMetrics.block_size_r,
        block_size_w: storageMetrics.block_size_w,
        data_rate: storageMetrics.data_rate,
        resp_t: storageMetrics.resp_t,
        capacity_oversubscr: storageMetrics.capacity_oversubscr,
        capacity_oversubscr_percent: storageMetrics.capacity_oversubscr_percent,
      },
      overview: defaultOverview,
      template: {
        label: 'Unity Overview',
        graphs: [
          {
            label: 'IO', partialMetrics: [
              { metric: 'read_io', type: CHART_TYPE.line },
              { metric: 'write_io', type: CHART_TYPE.line }
            ]
          },
          {
            label: 'Data', partialMetrics: [
              { metric: 'read', type: CHART_TYPE.line },
              { metric: 'write', type: CHART_TYPE.line }
            ]
          },
          {
            label: 'Latency', partialMetrics: [
              { metric: 'resp_t', type: CHART_TYPE.line }
            ]
          },
          {
            label: 'Capacity', partialMetrics: [
              { metric: 'capacity_used', type: CHART_TYPE.area, stacked: true, order: 1, color: Color.metric.data.capacity.used },
              { metric: 'capacity_free', type: CHART_TYPE.area, stacked: true, order: 2, color: Color.metric.data.capacity.free }
            ]
          },
          {
            label: 'Pools IO', partialMetrics: [
              { metric: 'io_rate', type: CHART_TYPE.area, stacked: true, aggregate: METRIC_AGGREGATE.items }
            ],
            childSubsystem: 'pool'
          },
          {
            label: 'Pools Data', partialMetrics: [
              { metric: 'data_rate', type: CHART_TYPE.area, stacked: true, aggregate: METRIC_AGGREGATE.items }
            ],
            childSubsystem: 'pool'
          },
          {
            label: 'Pools Latency', partialMetrics: [
              { metric: 'resp_t', type: CHART_TYPE.area, stacked: true }
            ],
            childSubsystem: 'pool'
          }
        ]
      },
    },
    node: {
      label: "Node",
      totals: {
        cpu: {
          label: 'CPU',
          tabs: {
            sys: storageTabs.totals.cpu.sys,
          },
        },
        data: {
          label: 'Data',
          tabs: {
            total: storageTabs.totals.data.sum_data,
          },
        },
        protocol: {
          label: 'Protocol',
          tabs: {
            nfs_read_ops: storageTabs.totals.protocol.nfs_read_ops,
            nfs_write_ops: storageTabs.totals.protocol.nfs_write_ops,
            nfs_read: storageTabs.totals.protocol.nfs_read,
            nfs_write: storageTabs.totals.protocol.nfs_write,
            cifs_read_ops: storageTabs.totals.protocol.cifs_read_ops,
            cifs_write_ops: storageTabs.totals.protocol.cifs_write_ops,
            cifs_read: storageTabs.totals.protocol.cifs_read,
            cifs_write: storageTabs.totals.protocol.cifs_write,
            cifs_resp_t: storageTabs.totals.protocol.cifs_resp_t,
            cifs_resp_t_r: storageTabs.totals.protocol.cifs_resp_t_r,
            cifs_resp_t_w: storageTabs.totals.protocol.cifs_resp_t_w,
            nfs_resp_t: storageTabs.totals.protocol.nfs_resp_t,
            nfs_resp_t_r: storageTabs.totals.protocol.nfs_resp_t_r,
            nfs_resp_t_w: storageTabs.totals.protocol.nfs_resp_t_w,
          }
        },
        cache: {
          label: 'Cache',
          tabs: {
            r_cache_hit_sec: storageTabs.totals.cache.r_cache_hit_sec,
            w_cache_hit_sec: storageTabs.totals.cache.w_cache_hit_sec,
            r_cache_miss_sec: storageTabs.totals.cache.r_cache_miss_sec,
            w_cache_miss_sec: storageTabs.totals.cache.w_cache_miss_sec,
            cache_dirty: storageTabs.totals.cache.cache_dirty,
          },
        },
      },
      single: {
        read: storageTabs.single.data.read,
        write: storageTabs.single.data.write,
        cpu_system: {
          ...storageTabs.single.cpu.cpu_system,
          label: 'CPU',
        },
        nfs_read: storageTabs.single.protocol.nfs_read,
        nfs_write: storageTabs.single.protocol.nfs_write,
        nfs_read_ops: storageTabs.totals.protocol.nfs_read_ops,
        nfs_write_ops: storageTabs.totals.protocol.nfs_write_ops,
        cifs_read_ops: storageTabs.single.protocol.cifs_read_ops,
        cifs_write_ops: storageTabs.single.protocol.cifs_write_ops,
        cifs_read: storageTabs.single.protocol.cifs_read,
        cifs_write: storageTabs.single.protocol.cifs_write,
        cifs_resp_t: storageTabs.single.protocol.cifs_resp_t,
        cifs_resp_t_r: storageTabs.single.protocol.cifs_resp_t_r,
        cifs_resp_t_w: storageTabs.single.protocol.cifs_resp_t_w,
        nfs_resp_t: storageTabs.single.protocol.nfs_resp_t,
        nfs_resp_t_r: storageTabs.single.protocol.nfs_resp_t_r,
        nfs_resp_t_w: storageTabs.single.protocol.nfs_resp_t_w,
        cache_hits_misses_sec: storageTabs.single.cache.cache_hits_misses_sec,
        cache_dirty: storageTabs.single.cache.cache_dirty,
      },
      configuration: {},
      metrics: {
        read: storageMetrics.read,
        write: storageMetrics.write,
        cpu_system: storageMetrics.cpu_system,
        nfs_read: storageMetrics.nfs_read,
        nfs_write: storageMetrics.nfs_write,
        nfs_read_ops: storageMetrics.nfs_read_ops,
        nfs_write_ops: storageMetrics.nfs_write_ops,
        cifs_read: storageMetrics.cifs_read,
        cifs_write: storageMetrics.cifs_write,
        cifs_write_ops: storageMetrics.cifs_write_ops,
        cifs_read_ops: storageMetrics.cifs_read_ops,
        cifs_resp_t: storageMetrics.cifs_resp_t,
        cifs_resp_t_r: storageMetrics.cifs_resp_t_r,
        cifs_resp_t_w: storageMetrics.cifs_resp_t_w,
        nfs_resp_t: storageMetrics.nfs_resp_t,
        nfs_resp_t_r: storageMetrics.nfs_resp_t_r,
        nfs_resp_t_w: storageMetrics.nfs_resp_t_w,
        w_cache_hit_io: storageMetrics.w_cache_hit_io,
        r_cache_hit_io: storageMetrics.r_cache_hit_io,
        cache_dirty: storageMetrics.cache_dirty,
      },
    },
    pool: {
      label: "Pool",
      totals: {
        io: {
          label: 'IO',
          tabs: {
            total: storageTabs.totals.io.sum_io,
            agg: storageTabs.totals.io.aggregated,
            read: storageTabs.totals.io.read,
            write: storageTabs.totals.io.write,
          }
        },
        data: {
          label: 'Data',
          tabs: {
            total: storageTabs.totals.data.sum_data,
            aggregated: storageTabs.totals.data.aggregated,
            read: storageTabs.totals.data.read,
            write: storageTabs.totals.data.write,
          }
        },
        resp_t: {
          label: 'Latency',
          tabs: {
            total: storageTabs.totals.resp_t.total
          }
        },
        block_size: {
          label: 'Block Size',
          tabs: {
            total: storageTabs.totals.block_size.total,
            read: storageTabs.totals.block_size.read,
            write: storageTabs.totals.block_size.write,
          },
        },
        capacity: {
          label: 'Capacity',
          tabs: {
            capacity: storageTabs.totals.capacity.sum_capacity,
            used: storageTabs.totals.capacity.used,
            virtual: storageTabs.totals.capacity.virtual,
            capacity_oversubscr: storageTabs.totals.capacity.oversubscr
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
        resp_t: storageTabs.single.resp_t.resp_t,
        block_size: storageTabs.single.block_size.block_size,
        block_size_r: storageTabs.single.block_size.block_size_r,
        block_size_w: storageTabs.single.block_size.block_size_w,
        sum_capacity: storageTabs.single.capacity.sum_capacity,
        capacity_used_percent: storageTabs.single.capacity.capacity_used_percent,
        virtual_capacity_total: storageTabs.single.capacity.virtual_capacity_total,
        capacity_oversubscr: storageTabs.single.capacity.oversubscr,
      },
      metrics: {
        data_rate: storageMetrics.data_rate,
        io_rate: storageMetrics.io_rate,
        read: storageMetrics.read,
        write: storageMetrics.write,
        read_io: storageMetrics.read_io,
        write_io: storageMetrics.write_io,
        resp_t: storageMetrics.resp_t,
        block_size: storageMetrics.block_size,
        block_size_r: storageMetrics.block_size_r,
        block_size_w: storageMetrics.block_size_w,
        capacity_total: storageMetrics.capacity_total,
        capacity_used: storageMetrics.capacity_used,
        capacity_used_percent: storageMetrics.capacity_used_percent,
        capacity_free: storageMetrics.capacity_free,
        virtual_capacity_total: storageMetrics.virtual_capacity_total,
        capacity_oversubscr: storageMetrics.capacity_oversubscr,
      },
    },
    volume: {
      label: "Volume",
      top: {
        'IO': ['read_io', 'write_io', 'io_rate'],
        'Data': ['read', 'write', 'data_rate'],
      },
      totals: {
        io: {
          label: 'IO',
          tabs: {
            total: storageTabs.totals.io.sum_io,
            aggregated: storageTabs.totals.io.aggregated,
            read: storageTabs.totals.io.read,
            write: storageTabs.totals.io.write,
          },
        },
        data: {
          label: 'Data',
          tabs: {
            total: storageTabs.totals.data.sum_data,
            aggregated: storageTabs.totals.data.aggregated,
            read: storageTabs.totals.data.read,
            write: storageTabs.totals.data.write,
          },
        },
        resp_t: {
          label: 'Latency',
          tabs: {
            total: storageTabs.totals.resp_t.total
          }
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
        resp_t: storageTabs.single.resp_t.resp_t,
        block_size: storageTabs.single.block_size.block_size,
        block_size_r: storageTabs.single.block_size.block_size_r,
        block_size_w: storageTabs.single.block_size.block_size_w,
        capacity_total: storageTabs.single.capacity.capacity_total,
        capacity_used: storageTabs.single.capacity.capacity_used,
        capacity_used_percent: storageTabs.single.capacity.capacity_used_percent,
        capacity_free: storageTabs.single.capacity.free,
      },
      configuration: {
      },
      metrics: {
        io_rate: storageMetrics.io_rate,
        data_rate: storageMetrics.data_rate,
        read: storageMetrics.read,
        write: storageMetrics.write,
        read_io: storageMetrics.read_io,
        write_io: storageMetrics.write_io,
        resp_t: storageMetrics.resp_t,
        block_size: storageMetrics.block_size,
        block_size_r: storageMetrics.block_size_r,
        block_size_w: storageMetrics.block_size_w,
        capacity_total: storageMetrics.capacity_total,
        capacity_used: storageMetrics.capacity_used,
        capacity_free: storageMetrics.capacity_free,
      },
    },
    drive: {
      label: "Drive",
      totals: {
        io: {
          label: 'IO',
          tabs: {
            total: storageTabs.totals.io.sum_io,
            agg: storageTabs.totals.io.aggregated,
            read: storageTabs.totals.io.read,
            write: storageTabs.totals.io.write,
          }
        },
        data: {
          label: 'Data',
          tabs: {
            total: storageTabs.totals.data.sum_data,
            aggregated: storageTabs.totals.data.aggregated,
            read: storageTabs.totals.data.read,
            write: storageTabs.totals.data.write,
          }
        },
        resp_t: {
          label: 'Latency',
          tabs: {
            total: storageTabs.totals.resp_t.total
          }
        },
        capacity: {
          label: 'Capacity',
          tabs: {
            capacity: storageTabs.totals.capacity.sum_capacity,
            used: storageTabs.totals.capacity.used,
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
        resp_t: storageTabs.single.resp_t.resp_t,
        capacity_total: storageTabs.single.capacity.capacity_total,
      },
      configuration: {
      },
      metrics: {
        io_rate: storageMetrics.io_rate,
        data_rate: storageMetrics.data_rate,
        read: storageMetrics.read,
        write: storageMetrics.write,
        read_io: storageMetrics.read_io,
        write_io: storageMetrics.write_io,
        resp_t: storageMetrics.resp_t,
        capacity_total: storageMetrics.capacity_total,
      },
    },
    fcport: {
      label: "FC port",
      totals: {
        io: {
          label: 'IO',
          tabs: {
            total: storageTabs.totals.io.sum_io,
            agg: storageTabs.totals.io.aggregated,
            read: storageTabs.totals.io.read,
            write: storageTabs.totals.io.write,
          }
        },
        data: {
          label: 'Data',
          tabs: {
            total: storageTabs.totals.data.sum_data,
            aggregated: storageTabs.totals.data.aggregated,
            read: storageTabs.totals.data.read,
            write: storageTabs.totals.data.write,
          }
        },
      },
      single: {
        io_rate: storageTabs.single.io.io_rate,
        data_rate: storageTabs.single.data.data_rate,
        read: storageTabs.single.data.read,
        write: storageTabs.single.data.write,
        read_io: storageTabs.single.io.read_io,
        write_io: storageTabs.single.io.write_io,
      },
      configuration: {
      },
      metrics: {
        read_io: storageMetrics.read_io,
        data_rate: storageMetrics.data_rate,
        read: storageMetrics.read,
        write: storageMetrics.write,
        write_io: storageMetrics.write_io,
        io_rate: storageMetrics.io_rate,
      },
    },
    ethport: {
      label: "ETH port ",
      totals: {
        io: {
          label: 'IO',
          tabs: {
            total: storageTabs.totals.io.sum_io,
            agg: storageTabs.totals.io.aggregated,
            read: storageTabs.totals.io.read,
            write: storageTabs.totals.io.write,
          }
        },
        data: {
          label: 'Data',
          tabs: {
            total: storageTabs.totals.data.sum_data,
            aggregated: storageTabs.totals.data.aggregated,
            read: storageTabs.totals.data.read,
            write: storageTabs.totals.data.write,
          }
        },
        packet: {
          label: 'Packet',
          tabs: {
            packet_rate: storageTabs.totals.network.packet_rate,
            read_packet: storageTabs.totals.network.read_packet,
            write_packet: storageTabs.totals.network.write_packet,
          },
        },
      },
      single: {
        io_rate: storageTabs.single.io.io_rate,
        data_rate: storageTabs.single.data.data_rate,
        packet_rate: storageTabs.single.network.packet_rate,
        read: storageTabs.single.data.read,
        write: storageTabs.single.data.write,
        read_io: storageTabs.single.io.read_io,
        write_io: storageTabs.single.io.write_io,
        read_packet: storageTabs.single.network.read_packet,
        write_packet: storageTabs.single.network.write_packet,
      },
      configuration: {
        name: storageConfigurations.name,
        id: storageConfigurations.id,
        sp: storageConfigurations.sp,
        mac_address: storageConfigurations.mac_address,
        health_state: storageConfigurations.health_state,
        protocols: storageConfigurations.protocols,
        speed: storageConfigurations.speed,
        mtu_size: storageConfigurations.mtu_size,
      },
      metrics: {
        read_io: storageMetrics.read_io,
        data_rate: storageMetrics.data_rate,
        packet_rate: storageMetrics.packet_rate,
        read: storageMetrics.read,
        write: storageMetrics.write,
        write_io: storageMetrics.write_io,
        io_rate: storageMetrics.io_rate,
        read_packet: storageMetrics.read_packet,
        write_packet: storageMetrics.write_packet,
      },
    },
    iscsifeport: {
      label: "ISCSI port",
      totals: {
        io: {
          label: 'IO',
          tabs: {
            total: storageTabs.totals.io.sum_io,
            agg: storageTabs.totals.io.aggregated,
            read: storageTabs.totals.io.read,
            write: storageTabs.totals.io.write,
          }
        },
        data: {
          label: 'Data',
          tabs: {
            total: storageTabs.totals.data.sum_data,
            aggregated: storageTabs.totals.data.aggregated,
            read: storageTabs.totals.data.read,
            write: storageTabs.totals.data.write,
          }
        },
      },
      single: {
        io_rate: storageTabs.single.io.io_rate,
        data_rate: storageTabs.single.data.data_rate,
        read: storageTabs.single.data.read,
        write: storageTabs.single.data.write,
        read_io: storageTabs.single.io.read_io,
        write_io: storageTabs.single.io.write_io,
      },
      configuration: {
      },
      metrics: {
        read_io: storageMetrics.read_io,
        data_rate: storageMetrics.data_rate,
        read: storageMetrics.read,
        write: storageMetrics.write,
        write_io: storageMetrics.write_io,
        io_rate: storageMetrics.io_rate,
      },
    },
    host: {
      label: "Host",
      totals: {
        io: {
          label: 'IO',
          tabs: {
            total: storageTabs.totals.io.sum_io,
            agg: storageTabs.totals.io.aggregated,
            read: storageTabs.totals.io.read,
            write: storageTabs.totals.io.write,
          }
        },
        data: {
          label: 'Data',
          tabs: {
            total: storageTabs.totals.data.sum_data,
            aggregated: storageTabs.totals.data.aggregated,
            read: storageTabs.totals.data.read,
            write: storageTabs.totals.data.write,
          }
        },
        resp_t: {
          label: 'Latency',
          tabs: {
            total: storageTabs.totals.resp_t.total
          }
        },
      },
      single: {
        io_rate: storageTabs.single.io.io_rate,
        data_rate: storageTabs.single.data.data_rate,
        read: storageTabs.single.data.read,
        write: storageTabs.single.data.write,
        read_io: storageTabs.single.io.read_io,
        write_io: storageTabs.single.io.write_io,
        resp_t: storageTabs.single.resp_t.resp_t,
      },
      configuration: {
      },
      metrics: {
        io_rate: storageMetrics.io_rate,
        data_rate: storageMetrics.data_rate,
        read: storageMetrics.read,
        write: storageMetrics.write,
        read_io: storageMetrics.read_io,
        write_io: storageMetrics.write_io,
        resp_t: storageMetrics.resp_t,
      },
    }, naspool: {
      label: "NAS pool",
      totals: {
        io: {
          label: 'IO',
          tabs: {
            total: storageTabs.totals.io.sum_io,
            agg: storageTabs.totals.io.aggregated,
            read: storageTabs.totals.io.read,
            write: storageTabs.totals.io.write,
          }
        },
        data: {
          label: 'Data',
          tabs: {
            total: storageTabs.totals.data.sum_data,
            aggregated: storageTabs.totals.data.aggregated,
            read: storageTabs.totals.data.read,
            write: storageTabs.totals.data.write,
          }
        },
        resp_t: {
          label: 'Latency',
          tabs: {
            total: storageTabs.totals.resp_t.total,
            read: storageTabs.totals.resp_t.read,
            write: storageTabs.totals.resp_t.write,
          }
        },
        capacity: {
          label: 'Capacity',
          tabs: {
            capacity: storageTabs.totals.capacity.sum_capacity,
            used: storageTabs.totals.capacity.used,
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
        resp_t: storageTabs.single.resp_t.resp_t,
        resp_t_r: storageTabs.single.resp_t.resp_t_r,
        resp_t_w: storageTabs.single.resp_t.resp_t_w,
        capacity_total: storageTabs.single.capacity.capacity_total,
        capacity_used: storageTabs.single.capacity.capacity_used,
      },
      configuration: {
      },
      metrics: {
        io_rate: storageMetrics.io_rate,
        data_rate: storageMetrics.data_rate,
        read: storageMetrics.read,
        write: storageMetrics.write,
        read_io: storageMetrics.read_io,
        write_io: storageMetrics.write_io,
        resp_t: storageMetrics.resp_t,
        resp_t_r: storageMetrics.resp_t_r,
        resp_t_w: storageMetrics.resp_t_w,
        capacity_total: storageMetrics.capacity_total,
        capacity_used: storageMetrics.capacity_used,
        capacity_free: storageMetrics.capacity_free,
      },
    },
    nas: {
      label: "NAS",
      totals: {
        io: {
          label: 'IO',
          tabs: {
            total: storageTabs.totals.io.sum_io,
            agg: storageTabs.totals.io.aggregated,
            read: storageTabs.totals.io.read,
            write: storageTabs.totals.io.write,
          }
        },
        data: {
          label: 'Data',
          tabs: {
            total: storageTabs.totals.data.sum_data,
            aggregated: storageTabs.totals.data.aggregated,
            read: storageTabs.totals.data.read,
            write: storageTabs.totals.data.write,
          }
        },
        resp_t: {
          label: 'Latency',
          tabs: {
            total: storageTabs.totals.resp_t.total,
            read: storageTabs.totals.resp_t.read,
            write: storageTabs.totals.resp_t.write,
          }
        },
        capacity: {
          label: 'Capacity',
          tabs: {
            capacity: storageTabs.totals.capacity.sum_capacity,
            used: storageTabs.totals.capacity.used,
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
        resp_t: storageTabs.single.resp_t.resp_t,
        resp_t_r: storageTabs.single.resp_t.resp_t_r,
        resp_t_w: storageTabs.single.resp_t.resp_t_w,
        capacity_used: storageTabs.single.capacity.capacity_used,
        capacity_total: storageTabs.single.capacity.capacity_total,
      },
      configuration: {
      },
      metrics: {
        io_rate: storageMetrics.io_rate,
        data_rate: storageMetrics.data_rate,
        read: storageMetrics.read,
        write: storageMetrics.write,
        read_io: storageMetrics.read_io,
        write_io: storageMetrics.write_io,
        resp_t: storageMetrics.resp_t,
        resp_t_r: storageMetrics.resp_t_r,
        resp_t_w: storageMetrics.resp_t_w,
        capacity_total: storageMetrics.capacity_total,
        capacity_used: storageMetrics.capacity_used,
        capacity_free: storageMetrics.capacity_free,
      },
    },

    fs: {
      label: "File system",
      totals: {
        io: {
          label: 'IO',
          tabs: {
            total: storageTabs.totals.io.sum_io,
            agg: storageTabs.totals.io.aggregated,
            read: storageTabs.totals.io.read,
            write: storageTabs.totals.io.write,
          }
        },
        data: {
          label: 'Data',
          tabs: {
            total: storageTabs.totals.data.sum_data,
            aggregated: storageTabs.totals.data.aggregated,
            read: storageTabs.totals.data.read,
            write: storageTabs.totals.data.write,
          }
        },
        resp_t: {
          label: 'Latency',
          tabs: {
            total: storageTabs.totals.resp_t.total,
            read: storageTabs.totals.resp_t.read,
            write: storageTabs.totals.resp_t.write,
          }
        },
        capacity: {
          label: 'Capacity',
          tabs: {
            capacity: storageTabs.totals.capacity.sum_capacity,
            used: storageTabs.totals.capacity.used,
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
        resp_t: storageTabs.single.resp_t.resp_t,
        resp_t_r: storageTabs.single.resp_t.resp_t_r,
        resp_t_w: storageTabs.single.resp_t.resp_t_w,
        capacity_used: storageTabs.single.capacity.capacity_used,
        capacity_total: storageTabs.single.capacity.capacity_total,
      },
      configuration: {
        id: storageConfigurations.id,
        name: storageConfigurations.name,
        format: storageConfigurations.format,
        protocol: storageConfigurations.protocol,
        health_state: storageConfigurations.health_state,
        access_policy: storageConfigurations.access_policy,
        storage_pool: storageConfigurations.storage_pool,
        storage_pool_id: storageConfigurations.storage_pool_id,
        file_system: storageConfigurations.file_system,
        maximum_size: storageConfigurations.maximum_size,
        protection_size_used: storageConfigurations.protection_size_used,
        capacity_total: storageConfigurations.capacity_total,
        capacity_used: storageConfigurations.capacity_use
      },
      metrics: {
        io_rate: storageMetrics.io_rate,
        data_rate: storageMetrics.data_rate,
        read: storageMetrics.read,
        write: storageMetrics.write,
        read_io: storageMetrics.read_io,
        write_io: storageMetrics.write_io,
        resp_t: storageMetrics.resp_t,
        resp_t_r: storageMetrics.resp_t_r,
        resp_t_w: storageMetrics.resp_t_w,
        capacity_total: storageMetrics.capacity_total,
        capacity_used: storageMetrics.capacity_used,
        capacity_free: storageMetrics.capacity_free,
      },
    },
  },
};
