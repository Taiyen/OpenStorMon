import { CHART_TYPE, METRIC_AGGREGATE } from '@const/pageResponse.constants';
import { StoragePages } from '@xormon/service/menu/menu/Stor';
import { ITechnologyHwType } from '../../Classes';
import { IStorageSubsystem } from './common/types';
import { truenasTemplate } from './common/shared';
import { storageDefaultConfiguration, storageConfigurations, storagePages } from './common/configurations';
import { storageMetrics } from './common/metrics';
import { storageTabs } from './common/tabs';

export const truenascale: ITechnologyHwType<IStorageSubsystem> = {
  label: 'TrueNAS',
  pages: [
    StoragePages.totals,
    StoragePages.heatmap,
    StoragePages.configuration,
    StoragePages.capacity,
    StoragePages.healthStatus,
  ],
  subsystems: {
    device: {
      label: "Device",
      template: truenasTemplate,
      pingable: true,
      healthStatus: true,
      totals: {},
      single: {},
      configuration: {
        ...storageDefaultConfiguration,
        hostname: storageConfigurations.hostname,
        model: storageConfigurations.model,
        serial: storageConfigurations.serial,
        system_manufacturer: storageConfigurations.system_manufacturer,
        system_product: storageConfigurations.system_product,
        version: storageConfigurations.version,
        boottime: storageConfigurations.boottime,
        uptime: storageConfigurations.uptime,
        ip_address: storageConfigurations.ip_address,
        cert_next_expiry: storageConfigurations.cert_next_expiry,
        cert_expiring_soon: storageConfigurations.cert_expiring_soon,
      },
      // Device-level PERF is aggregated from the pools by the collector
      // (Truenas.pm::agregate_device), so the whole storage metric set is available here.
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
        disk_busy: storageMetrics.disk_busy,
        disk_queue: storageMetrics.disk_queue,
      },
      overview: {
        sections: {
          configuration: {
            'System': { keys: ['model', 'version', 'serial', 'uptime', 'boottime', '<vendor>'] },
            'Network': { keys: ['ip_address'] },
            'Security': { keys: ['cert_next_expiry', 'cert_expiring_soon'] }
          },
          healthStatus: true,
          capacity: true,
          environment: ['pool']
        },
        simpleGraphs: [
          { metric: 'io_rate', label: 'IO Rate' },
          { metric: 'read_io', label: 'IO Read' },
          { metric: 'write_io', label: 'IO Write' },
          { metric: 'data_rate', label: 'Data Rate' },
          { metric: 'read', label: 'Data Read' },
          { metric: 'write', label: 'Data Write' },
          { metric: 'resp_t', label: 'Latency' },
          { metric: 'resp_t_r', label: 'Latency Read' },
          { metric: 'resp_t_w', label: 'Latency Write' },
        ],
      }
    },
    system: {
      label: "System",
      totals: {
        total: {
          label: 'Total',
          tabs: {
            memory_total: storageTabs.totals.memory.sum_memory,
            memory_used_percent: {
              label: 'Memory Used %',
              metrics: [
                { ...storageMetrics.memory_used_percent, type: CHART_TYPE.line, aggregate: METRIC_AGGREGATE.avg, stacked: false, order: 0, minY: [100] },
              ],
            },
            swap_total: storageTabs.totals.swap.swap_total,
            load: {
              label: 'Load',
              metrics: [
                { ...storageMetrics.cpu_load_1m, type: CHART_TYPE.line, aggregate: METRIC_AGGREGATE.avg, stacked: false, order: 0 },
                { ...storageMetrics.cpu_load_5m, type: CHART_TYPE.line, aggregate: METRIC_AGGREGATE.avg, stacked: false, order: 1 },
              ],
            },
            cache_hit_ratio: {
              label: 'Cache Hit Ratio',
              metrics: [
                { ...storageMetrics.cache_hit_ratio, type: CHART_TYPE.line, aggregate: METRIC_AGGREGATE.avg, stacked: false, order: 0 },
              ],
            },
            cache_size: {
              label: 'Cache Size',
              metrics: [
                { ...storageMetrics.cache_size, type: CHART_TYPE.line, aggregate: METRIC_AGGREGATE.avg, stacked: false, order: 0 },
              ],
            },
            data: {
              label: 'Data Access',
              metrics: [
                { ...storageMetrics.cache_hit, type: CHART_TYPE.line, aggregate: METRIC_AGGREGATE.avg, stacked: false, order: 0 },
                { ...storageMetrics.cache_miss, type: CHART_TYPE.line, aggregate: METRIC_AGGREGATE.avg, stacked: false, order: 1 },
              ],
            },
            data_prefetch: {
              label: 'Prefetch Data Access',
              metrics: [
                { ...storageMetrics.cache_prefetch_hit, type: CHART_TYPE.line, aggregate: METRIC_AGGREGATE.avg, stacked: false, order: 0 },
                { ...storageMetrics.cache_prefetch_miss, type: CHART_TYPE.line, aggregate: METRIC_AGGREGATE.avg, stacked: false, order: 1 },
              ],
            },
            cache_l2_size: {
              label: 'L2 Cache Size',
              metrics: [
                { ...storageMetrics.cache_l2_size, type: CHART_TYPE.line, aggregate: METRIC_AGGREGATE.avg, stacked: false, order: 0 },
              ],
            },
            cache_l2_data: {
              label: 'L2 Cache Data',
              metrics: [
                { ...storageMetrics.cache_l2_read, type: CHART_TYPE.line, aggregate: METRIC_AGGREGATE.avg, stacked: false, order: 0 },
                { ...storageMetrics.cache_l2_write, type: CHART_TYPE.line, aggregate: METRIC_AGGREGATE.avg, stacked: false, order: 1 },
              ],
            },
          },
        },
      },
      single: {},
      configuration: {},
      metrics: {
        cache_size: storageMetrics.cache_size,
        cache_hit: storageMetrics.cache_hit,
        cache_hit_ratio: storageMetrics.cache_hit_ratio,
        cache_miss: storageMetrics.cache_miss,
        cache_prefetch_hit: storageMetrics.cache_prefetch_hit,
        cache_prefetch_miss: storageMetrics.cache_prefetch_miss,
        cache_l2_read: storageMetrics.cache_l2_read,
        cache_l2_size: storageMetrics.cache_l2_size,
        cache_l2_write: storageMetrics.cache_l2_write,
        memory_total: storageMetrics.memory_total,
        memory_used: storageMetrics.memory_used,
        memory_free: storageMetrics.memory_free,
        memory_active: storageMetrics.memory_active,
        memory_inactive: storageMetrics.memory_inactive,
        cpu_load_1m: storageMetrics.cpu_load_1m,
        cpu_load_5m: storageMetrics.cpu_load_5m,
      },
    },
    iscsi: {
      label: 'iSCSI',
      totals: {
        io: storagePages.totals.io,
        data: storagePages.totals.data,
        block_size: {
          label: 'Block Size',
          tabs: {
            total: storageTabs.totals.block_size.total,
            read: storageTabs.totals.block_size.read,
            write: storageTabs.totals.block_size.write,
          }
        },
      },
      single: {}
    },
    cpu: {
      label: 'CPU',
      totals: {
        total: {
          label: 'Total',
          tabs: {
            cpu_system: storageTabs.totals.cpu.sys,
            cpu_user: storageTabs.totals.cpu.user,
            cpu_idle: storageTabs.totals.cpu.idle,
            cpu_nice: storageTabs.totals.cpu.nice,
            cpu_interrupt: storageTabs.totals.cpu.interrupt,
          }
        },
      },
      single: {
        sum_cpu_truenas: storageTabs.single.cpu.sum_cpu_truenas,
      },
      metrics: {
        cpu_system: storageMetrics.cpu_system,
        cpu_user: storageMetrics.cpu_user,
        cpu_idle: storageMetrics.cpu_idle,
        cpu_nice: storageMetrics.cpu_nice,
        cpu_interrupt: storageMetrics.cpu_interrupt,
      },
    },
    pool: {
      label: "Pool",
      totals: {
        io: {
          label: 'IO',
          tabs: {
            total: storageTabs.totals.io.sum_io_b,
            agg: storageTabs.totals.io.aggregated_b,
            read: storageTabs.totals.io.read_b,
            write: storageTabs.totals.io.write_b,
          }
        },
        data: {
          label: 'Data',
          tabs: {
            total: storageTabs.totals.data.sum_data_b,
            aggregated: storageTabs.totals.data.aggregated_b,
            read: storageTabs.totals.data.read_b,
            write: storageTabs.totals.data.write_B,
          }
        },
        resp_t: {
          label: 'Latency',
          tabs: {
            total: storageTabs.totals.resp_t.total_b,
            resp_t_r_b: storageTabs.totals.resp_t.resp_t_r_b,
            resp_t_w_B: storageTabs.totals.resp_t.resp_t_w_b,
          },
        },
        block_size: {
          label: 'Block Size',
          tabs: {
            total_b: storageTabs.totals.block_size.total_b,
            read_b: storageTabs.totals.block_size.read_b,
            write_b: storageTabs.totals.block_size.write_b,
          }
        },
        capacity: {
          label: 'Capacity',
          tabs: {
            capacity: storageTabs.totals.capacity.sum_capacity,
            used: storageTabs.totals.capacity.used,
            used_percent: storageTabs.totals.capacity.used_percent,
            free: storageTabs.totals.capacity.free,
            compression: {
              label: 'Compression',
              metrics: [{ ...storageMetrics.compression_ratio, type: CHART_TYPE.line, aggregate: METRIC_AGGREGATE.items, stacked: false, order: 0 }],
            },
            compression_saving: {
              label: 'Compression Saving',
              metrics: [{ ...storageMetrics.compression_saving, type: CHART_TYPE.line, aggregate: METRIC_AGGREGATE.items, stacked: false, order: 0 }],
            },
            snapshot_capacity_used: {
              label: 'Snapshot Capacity',
              metrics: [{ ...storageMetrics.snapshot_capacity_used, type: CHART_TYPE.line, aggregate: METRIC_AGGREGATE.items, stacked: false, order: 0 }],
            },
          },
        },
        rebuild: {
          label: 'Scrub / Resilver',
          tabs: {
            rate: {
              label: 'Rate',
              metrics: [{ ...storageMetrics.rebuild_rate, type: CHART_TYPE.line, aggregate: METRIC_AGGREGATE.sum, stacked: false, order: 0 }],
            },
            pending: {
              label: 'Pending',
              metrics: [{ ...storageMetrics.rebuild_pending, type: CHART_TYPE.line, aggregate: METRIC_AGGREGATE.sum, stacked: false, order: 0 }],
            },
          },
        },
      },
      single: {
        io_rate: storageTabs.single.io.io_rate_b,
        data_rate: storageTabs.single.data.data_rate_b,
        read: storageTabs.single.data.read_b,
        write: storageTabs.single.data.write_b,
        read_io: storageTabs.single.io.read_io_b,
        write_io: storageTabs.single.io.write_io_b,
        resp_t: storageTabs.single.resp_t.resp_t_b,
        resp_t_w_b: storageTabs.single.resp_t.resp_t_w_b,
        resp_t_r_b: storageTabs.single.resp_t.resp_t_r_b,
        block_size_b: storageTabs.single.block_size.block_size_b,
        block_size_r_b: storageTabs.single.block_size.block_size_r_b,
        block_size_w_b: storageTabs.single.block_size.block_size_w_b,
        sum_capacity: storageTabs.single.capacity.sum_capacity,
        capacity_used_percent: storageTabs.single.capacity.capacity_used_percent,
        compression: {
          label: 'Compression',
          metrics: [{ ...storageMetrics.compression_ratio, type: CHART_TYPE.line, stacked: false, order: 0 }],
        },
        compression_saving: {
          label: 'Compression Saving',
          metrics: [{ ...storageMetrics.compression_saving, type: CHART_TYPE.line, stacked: false, order: 0 }],
        },
        snapshot_capacity_used: {
          label: 'Snapshot Capacity',
          metrics: [{ ...storageMetrics.snapshot_capacity_used, type: CHART_TYPE.line, stacked: false, order: 0 }],
        },
        rebuild: {
          label: 'Scrub / Resilver',
          metrics: [
            { ...storageMetrics.rebuild_rate, type: CHART_TYPE.line, stacked: false, order: 0 },
            { ...storageMetrics.rebuild_pending, type: CHART_TYPE.line, stacked: false, order: 1 },
          ],
        },
      },
      metrics: {
        data_rate_b: storageMetrics.data_rate_b,
        io_rate_b: storageMetrics.io_rate_b,
        read_b: storageMetrics.read_b,
        write_b: storageMetrics.write_b,
        read_io_b: storageMetrics.read_io_b,
        write_io_b: storageMetrics.write_io_b,
        resp_t_b: storageMetrics.resp_t_b,
        resp_t_w_b: storageMetrics.resp_t_w_b,
        resp_t_r_b: storageMetrics.resp_t_r_b,
        capacity_total: storageMetrics.capacity_total,
        capacity_used: storageMetrics.capacity_used,
        capacity_used_percent: storageMetrics.capacity_used_percent,
        capacity_free: storageMetrics.capacity_free,
        block_size_b: storageMetrics.block_size_b,
        block_size_r_b: storageMetrics.block_size_r_b,
        block_size_w_b: storageMetrics.block_size_w_b,
        compression_ratio: storageMetrics.compression_ratio,
        compression_saving: storageMetrics.compression_saving,
        snapshot_capacity_used: storageMetrics.snapshot_capacity_used,
        rebuild_rate: storageMetrics.rebuild_rate,
        rebuild_pending: storageMetrics.rebuild_pending,
      },
    },
    volume: {
      label: "Volume",
      totals: {
        capacity: {
          label: 'Capacity',
          tabs: {
            // Per-item (not summed): ZFS datasets/zvols share the pool's free space,
            // so summing capacity_free/total across them double-counts. One series per
            // item shows how much each dataset/zvol actually holds.
            used: storageTabs.totals.capacity.used,
            used_percent: storageTabs.totals.capacity.used_percent,
            compression: {
              label: 'Compression',
              metrics: [{ ...storageMetrics.compression_ratio, type: CHART_TYPE.line, aggregate: METRIC_AGGREGATE.items, stacked: false, order: 0 }],
            },
            compression_saving: {
              label: 'Compression Saving',
              metrics: [{ ...storageMetrics.compression_saving, type: CHART_TYPE.line, aggregate: METRIC_AGGREGATE.items, stacked: false, order: 0 }],
            },
            snapshot_capacity_used: {
              label: 'Snapshot Capacity',
              metrics: [{ ...storageMetrics.snapshot_capacity_used, type: CHART_TYPE.line, aggregate: METRIC_AGGREGATE.items, stacked: false, order: 0 }],
            },
          },
        },
      },
      single: {
        sum_capacity: storageTabs.single.capacity.sum_capacity,
        capacity_used_percent: storageTabs.single.capacity.capacity_used_percent,
        compression: {
          label: 'Compression',
          metrics: [{ ...storageMetrics.compression_ratio, type: CHART_TYPE.line, stacked: false, order: 0 }],
        },
        compression_saving: {
          label: 'Compression Saving',
          metrics: [{ ...storageMetrics.compression_saving, type: CHART_TYPE.line, stacked: false, order: 0 }],
        },
        snapshot_capacity_used: {
          label: 'Snapshot Capacity',
          metrics: [{ ...storageMetrics.snapshot_capacity_used, type: CHART_TYPE.line, stacked: false, order: 0 }],
        },
      },
      metrics: {
        capacity_total: storageMetrics.capacity_total,
        capacity_used: storageMetrics.capacity_used,
        capacity_used_percent: storageMetrics.capacity_used_percent,
        capacity_free: storageMetrics.capacity_free,
        compression_ratio: storageMetrics.compression_ratio,
        compression_saving: storageMetrics.compression_saving,
        snapshot_capacity_used: storageMetrics.snapshot_capacity_used,
      },
    },
    filesystem: {
      label: "Filesystem",
      totals: {
        capacity: {
          label: 'Capacity',
          tabs: {
            // Per-item (not summed): ZFS datasets/zvols share the pool's free space,
            // so summing capacity_free/total across them double-counts. One series per
            // item shows how much each dataset/zvol actually holds.
            used: storageTabs.totals.capacity.used,
            used_percent: storageTabs.totals.capacity.used_percent,
            compression: {
              label: 'Compression',
              metrics: [{ ...storageMetrics.compression_ratio, type: CHART_TYPE.line, aggregate: METRIC_AGGREGATE.items, stacked: false, order: 0 }],
            },
            compression_saving: {
              label: 'Compression Saving',
              metrics: [{ ...storageMetrics.compression_saving, type: CHART_TYPE.line, aggregate: METRIC_AGGREGATE.items, stacked: false, order: 0 }],
            },
            snapshot_capacity_used: {
              label: 'Snapshot Capacity',
              metrics: [{ ...storageMetrics.snapshot_capacity_used, type: CHART_TYPE.line, aggregate: METRIC_AGGREGATE.items, stacked: false, order: 0 }],
            },
          },
        },
      },
      single: {
        sum_capacity: storageTabs.single.capacity.sum_capacity,
        capacity_used_percent: storageTabs.single.capacity.capacity_used_percent,
        compression: {
          label: 'Compression',
          metrics: [{ ...storageMetrics.compression_ratio, type: CHART_TYPE.line, stacked: false, order: 0 }],
        },
        compression_saving: {
          label: 'Compression Saving',
          metrics: [{ ...storageMetrics.compression_saving, type: CHART_TYPE.line, stacked: false, order: 0 }],
        },
        snapshot_capacity_used: {
          label: 'Snapshot Capacity',
          metrics: [{ ...storageMetrics.snapshot_capacity_used, type: CHART_TYPE.line, stacked: false, order: 0 }],
        },
      },
      metrics: {
        capacity_total: storageMetrics.capacity_total,
        capacity_used: storageMetrics.capacity_used,
        capacity_used_percent: storageMetrics.capacity_used_percent,
        capacity_free: storageMetrics.capacity_free,
        compression_ratio: storageMetrics.compression_ratio,
        compression_saving: storageMetrics.compression_saving,
        snapshot_capacity_used: storageMetrics.snapshot_capacity_used,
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
            total: storageTabs.totals.resp_t.total,
            resp_t_r: storageTabs.totals.resp_t.resp_t_r,
            resp_t_w: storageTabs.totals.resp_t.resp_t_w,
          }
        },
        disk_busy: {
          label: 'Busy',
          tabs: {
            // total: this.tabs.totals.disk.disk_busy.sum_drive_busy,
            aggregated: {
              ...storageTabs.totals.disk.disk_busy,
              label: 'Aggregated',
            },
          },
        },
        disk_queue: {
          label: 'Queue',
          tabs: {
            // total: this.tabs.totals.disk_queue.sum_drive_queue,
            aggregated: {
              ...storageTabs.totals.disk.disk_queue,
              label: 'Aggregated',
            },
          },
        },
        error: {
          label: 'Errors',
          tabs: {
            error_rate: {
              label: 'Total',
              metrics: [{ ...storageMetrics.error_rate, type: CHART_TYPE.line, aggregate: METRIC_AGGREGATE.sum, stacked: false, order: 0 }],
            },
            read: {
              label: 'Read',
              metrics: [{ ...storageMetrics.read_error, type: CHART_TYPE.line, aggregate: METRIC_AGGREGATE.sum, stacked: false, order: 0 }],
            },
            write: {
              label: 'Write',
              metrics: [{ ...storageMetrics.write_error, type: CHART_TYPE.line, aggregate: METRIC_AGGREGATE.sum, stacked: false, order: 0 }],
            },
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
        disk_busy: storageTabs.single.disk.disk_busy,
        disk_queue: storageTabs.single.disk.disk_queue,
        temperature: {
          label: 'Temperature',
          metrics: [{ ...storageMetrics.temperature, type: CHART_TYPE.line, stacked: false, order: 0 }],
        },
        error: {
          label: 'Errors',
          metrics: [
            { ...storageMetrics.read_error, type: CHART_TYPE.line, stacked: false, order: 0 },
            { ...storageMetrics.write_error, type: CHART_TYPE.line, stacked: false, order: 1 },
            { ...storageMetrics.error_rate, type: CHART_TYPE.line, stacked: false, order: 2 },
          ],
        },
      },
      configuration: {
        ...storageDefaultConfiguration,
      },
      metrics: {
        io_rate: storageMetrics.io_rate,
        data_rate: storageMetrics.data_rate,
        read: storageMetrics.read,
        write: storageMetrics.write,
        read_io: storageMetrics.read_io,
        write_io: storageMetrics.write_io,
        resp_t: storageMetrics.resp_t,
        busy: storageMetrics.disk_busy,
        queue: storageMetrics.disk_queue,
        temperature: storageMetrics.temperature,
        read_error: storageMetrics.read_error,
        write_error: storageMetrics.write_error,
        error_rate: storageMetrics.error_rate,
      },
    },
    port: {
      label: "Port",
      totals: {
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
        error: {
          label: 'Error',
          tabs: {
            error_rate: storageTabs.totals.network.error_rate,
            read_error: storageTabs.totals.network.read_error,
            write_error: storageTabs.totals.network.write_error,
          },
        },
      },
      single: {
        // data_rate: this.tabs.single.data.data_rate,
        packet_rate: storageTabs.single.network.packet_rate,
        read: storageTabs.single.data.read,
        write: storageTabs.single.data.write,
        read_packet: storageTabs.single.network.read_packet,
        write_packet: storageTabs.single.network.write_packet,
        read_error: storageTabs.single.network.read_error,
        write_error: storageTabs.single.network.write_error,
        error_rate: storageTabs.single.network.error_rate,
        drop: {
          label: 'Drop',
          metrics: [
            { ...storageMetrics.read_drop, type: CHART_TYPE.line, stacked: false, order: 0 },
            { ...storageMetrics.write_drop, type: CHART_TYPE.line, stacked: false, order: 1 },
          ],
        },
      },
      configuration: {
        ...storageDefaultConfiguration,
        name: storageConfigurations.name,
        id: storageConfigurations.id,
        mac_address: storageConfigurations.mac_address,
        speed: storageConfigurations.speed,
        operational_status: storageConfigurations.operational_status,
        mtu: storageConfigurations.mtu,
      },
      metrics: {
        // data_rate: this.metrics.data_rate,
        packet_rate: storageMetrics.packet_rate,
        read: storageMetrics.read,
        write: storageMetrics.write,
        read_packet: storageMetrics.read_packet,
        write_packet: storageMetrics.write_packet,
        read_error: storageMetrics.read_error,
        write_error: storageMetrics.write_error,
        error_rate: storageMetrics.error_rate,
        read_drop: storageMetrics.read_drop,
        write_drop: storageMetrics.write_drop,
      },
    },
    share: {
      label: "Share",
      totals: {},
      single: {},
      configuration: {
        name: storageConfigurations.name,
        id: storageConfigurations.id,
        type: storageConfigurations.type,
        path: storageConfigurations.path,
        enabled: storageConfigurations.enabled,
      },
      metrics: {},
    },
    service: {
      label: "Service",
      totals: {},
      single: {},
      configuration: {
        name: storageConfigurations.name,
        id: storageConfigurations.id,
        status: storageConfigurations.status,
        enabled: storageConfigurations.enabled,
      },
      metrics: {},
    },
  },
};
