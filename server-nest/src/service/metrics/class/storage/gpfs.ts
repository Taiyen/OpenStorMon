import { CHART_TYPE, METRIC_AGGREGATE } from '@const/pageResponse.constants';
import { StoragePages } from '@xormon/service/menu/menu/Stor';
import { ITechnologyHwType } from '../../Classes';
import { Color } from '@const/color.constants';
import { IStorageSubsystem } from './common/types';
import { storageConfigurations } from './common/configurations';
import { storageMetrics } from './common/metrics';
import { storageTabs } from './common/tabs';

export const gpfs: ITechnologyHwType<IStorageSubsystem> = {
  label: "IBM Spectrum Scale",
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
      template: {
        label: 'GPFS Overview',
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
            label: 'Capacity', partialMetrics: [
              { metric: 'capacity_used', type: CHART_TYPE.area, stacked: true, order: 1, color: Color.metric.data.capacity.used },
              { metric: 'capacity_free', type: CHART_TYPE.area, stacked: true, order: 2, color: Color.metric.data.capacity.free }
            ]
          },
          {
            label: 'Filesystems IO', partialMetrics: [
              { metric: 'io_rate', type: CHART_TYPE.area, stacked: true, aggregate: METRIC_AGGREGATE.items }
            ],
            childSubsystem: 'filesystem'
          },
          {
            label: 'Filesystems Data', partialMetrics: [
              { metric: 'data_rate', type: CHART_TYPE.area, stacked: true, aggregate: METRIC_AGGREGATE.items }
            ],
            childSubsystem: 'filesystem'
          },
          {
            label: 'Filesystems Capacity Used', partialMetrics: [
              { metric: 'capacity_used_percent', type: CHART_TYPE.line }
            ],
            childSubsystem: 'filesystem'
          },
          {
            label: 'Pools Latency', partialMetrics: [
              { metric: 'resp_t', type: CHART_TYPE.area, stacked: true }
            ],
            childSubsystem: 'pool'
          }
        ]
      },
      pingable: true,
      healthStatus: true,
      totals: {},
      single: {},
      configuration: {
        // ...this.defaultConfiguration,
        name: storageConfigurations.name,
        cluster_guid: storageConfigurations.cluster_guid,
        ip_address: storageConfigurations.ip_address,
        ces_protocols: storageConfigurations.ces_protocols,
      },
      metrics: {
        io_rate: storageMetrics.io_rate,
        data_rate: storageMetrics.data_rate,
        read: storageMetrics.read,
        write: storageMetrics.write,
        read_io: storageMetrics.read_io,
        write_io: storageMetrics.write_io,
      },
      overview: {
        sections: {
          configuration: {
            'System': { keys: ['name', 'cluster_guid', '<vendor>'] },
            'Network': { keys: ['ip_address'] }
          },
          healthStatus: true,
          capacity: true,
          environment: ['node', 'pool', 'filesystem', 'filesystemset']
        },
        simpleGraphs: [
          { metric: 'io_rate', label: 'IO Rate' },
          { metric: 'read_io', label: 'IO Read' },
          { metric: 'write_io', label: 'IO Write' },
          { metric: 'data_rate', label: 'Data Rate' },
          { metric: 'read', label: 'Data Read' },
          { metric: 'write', label: 'Data Write' },
        ],
      }
    },
    cluster: {
      label: "Cluster",
      totals: {
        client: {
          label: 'Client',
          tabs: {
            total: storageTabs.totals.data.sum_data,
            aggregated: storageTabs.totals.data.aggregated,
            read: storageTabs.totals.data.read,
            write: storageTabs.totals.data.write,
            sum_io: {
              ...storageTabs.totals.io.sum_io,
              label: 'IO Total',
            },
            io_agg: {
              ...storageTabs.totals.io.aggregated,
              label: 'IO Sum',
            },
            io_read: {
              ...storageTabs.totals.io.read,
              label: 'IO Read',
            },
            io_write: {
              ...storageTabs.totals.io.write,
              label: 'IO Write',
            },
          },
        },
        nsd: {
          label: 'NSD',
          tabs: {
            nsd_data_total: storageTabs.totals.data.nsd_total,
            nsd_data_read: storageTabs.totals.data.nsd_read,
            nsd_data_write: storageTabs.totals.data.nsd_write,
            nsd_io_rate: storageTabs.totals.io.nsd_io_rate,
            nsd_read_io: storageTabs.totals.io.nsd_read_io,
            nsd_write_io: storageTabs.totals.io.nsd_write_io,
            nsd_resp_t_total: storageTabs.totals.resp_t.nsd_total,
            nsd_resp_t_r: storageTabs.totals.resp_t.nsd_resp_t_r,
            nsd_resp_t_w: storageTabs.totals.resp_t.nsd_resp_t_w,
          }
        },
        filesystem: {
          label: 'Filesystem',
          tabs: {
            fs_data_total: storageTabs.totals.data.fs_total,
            fs_data_read: storageTabs.totals.data.fs_read,
            fs_data_write: storageTabs.totals.data.fs_write,
            fs_io_rate: storageTabs.totals.io.fs_io_rate,
            fs_read_io: storageTabs.totals.io.fs_read_io,
            fs_write_io: storageTabs.totals.io.fs_write_io,
          }
        },
        network: {
          label: 'Network',
          tabs: {
            network_rate: storageTabs.totals.network.network_rate,
            network_tx: storageTabs.totals.network.network_tx,
            network_rx: storageTabs.totals.network.network_rx,
          }
        },
      },
      single: {},
      configuration: {},
      metrics: {
        nsd_io_rate: storageMetrics.nsd_io_rate,
        nsd_data_rate: storageMetrics.nsd_data_rate,
        nsd_read: storageMetrics.nsd_read,
        nsd_write: storageMetrics.nsd_write,
        nsd_read_io: storageMetrics.nsd_read_io,
        nsd_write_io: storageMetrics.nsd_write_io,
        nsd_resp_t_r: storageMetrics.nsd_resp_t_r,
        nsd_resp_t_w: storageMetrics.nsd_resp_t_w,
      },
    },
    node: {
      label: "Node",
      configuration: {
        name: storageConfigurations.name,
        os: storageConfigurations.os,
        license: storageConfigurations.license,
        ip_address: storageConfigurations.ip_address,
        ces: storageConfigurations.ces,
        nfs_state: storageConfigurations.nfs_state,
        smb_state: storageConfigurations.smb_state,
        ces_address: storageConfigurations.ces_address,
        gpfsStatus: storageConfigurations.gpfsStatus,
        nsd: storageConfigurations.nsd,
        quorum: storageConfigurations.quorum,
        status: storageConfigurations.status,
      },
      totals: {
        // menu order follows the other storages: IO, Data, Latency, then the
        // host-level pages. Client / Disk / NSD are the three GPFS I/O sources,
        // each with the same Total (summed over nodes) / Sum (per node) / Read / Write.
        io: {
          label: 'IO',
          tabs: {
            client: {
              label: 'Client',
              subTabs: [
                { tabId: 'total', label: 'Total', metrics: storageTabs.totals.io.sum_io.metrics },
                { tabId: 'sum', label: 'Sum', metrics: storageTabs.totals.io.aggregated.metrics },
                { tabId: 'read', label: 'Read', metrics: storageTabs.totals.io.read.metrics },
                { tabId: 'write', label: 'Write', metrics: storageTabs.totals.io.write.metrics },
              ],
            },
            disk: {
              label: 'Disk',
              subTabs: [
                { tabId: 'total', label: 'Total', metrics: storageTabs.totals.disk.sum_disk_io.metrics },
                { tabId: 'sum', label: 'Sum', metrics: storageTabs.totals.disk.disk_io_rate_agg.metrics },
                { tabId: 'read', label: 'Read', metrics: storageTabs.totals.disk.disk_read_io.metrics },
                { tabId: 'write', label: 'Write', metrics: storageTabs.totals.disk.disk_write_io.metrics },
              ],
            },
            nsd: {
              label: 'NSD',
              subTabs: [
                { tabId: 'total', label: 'Total', metrics: storageTabs.totals.io.sum_nsd_io.metrics },
                { tabId: 'sum', label: 'Sum', metrics: storageTabs.totals.io.nsd_io_rate.metrics },
                { tabId: 'read', label: 'Read', metrics: storageTabs.totals.io.nsd_read_io.metrics },
                { tabId: 'write', label: 'Write', metrics: storageTabs.totals.io.nsd_write_io.metrics },
              ],
            },
          }
        },
        data: {
          label: 'Data',
          tabs: {
            client: {
              label: 'Client',
              subTabs: [
                { tabId: 'total', label: 'Total', metrics: storageTabs.totals.data.sum_data.metrics },
                { tabId: 'sum', label: 'Sum', metrics: storageTabs.totals.data.aggregated.metrics },
                { tabId: 'read', label: 'Read', metrics: storageTabs.totals.data.read.metrics },
                { tabId: 'write', label: 'Write', metrics: storageTabs.totals.data.write.metrics },
              ],
            },
            disk: {
              label: 'Disk',
              subTabs: [
                { tabId: 'total', label: 'Total', metrics: storageTabs.totals.disk.sum_disk_data.metrics },
                { tabId: 'sum', label: 'Sum', metrics: storageTabs.totals.disk.disk_data_rate.metrics },
                { tabId: 'read', label: 'Read', metrics: storageTabs.totals.disk.disk_read.metrics },
                { tabId: 'write', label: 'Write', metrics: storageTabs.totals.disk.disk_write.metrics },
              ],
            },
            nsd: {
              label: 'NSD',
              subTabs: [
                { tabId: 'total', label: 'Total', metrics: storageTabs.totals.data.sum_nsd_data.metrics },
                { tabId: 'sum', label: 'Sum', metrics: storageTabs.totals.data.nsd_total.metrics },
                { tabId: 'read', label: 'Read', metrics: storageTabs.totals.data.nsd_read.metrics },
                { tabId: 'write', label: 'Write', metrics: storageTabs.totals.data.nsd_write.metrics },
              ],
            },
          }
        },
        resp_t: {
          label: 'Latency',
          tabs: {
            // no Sum subTab - latency is not additive over nodes, and the
            // client source (gpfs_is_*) carries no wait time at all
            disk: {
              label: 'Disk',
              subTabs: [
                { tabId: 'total', label: 'Total', metrics: storageTabs.totals.resp_t.total_rw.metrics },
                { tabId: 'read', label: 'Read', metrics: storageTabs.totals.resp_t.resp_t_r.metrics },
                { tabId: 'write', label: 'Write', metrics: storageTabs.totals.resp_t.resp_t_w.metrics },
              ],
            },
            nsd: {
              label: 'NSD',
              subTabs: [
                { tabId: 'total', label: 'Total', metrics: storageTabs.totals.resp_t.nsd_total.metrics },
                { tabId: 'read', label: 'Read', metrics: storageTabs.totals.resp_t.nsd_resp_t_r.metrics },
                { tabId: 'write', label: 'Write', metrics: storageTabs.totals.resp_t.nsd_resp_t_w.metrics },
              ],
            },
          }
        },
        cpu: {
          label: 'CPU',
          tabs: {
            cpu_used: storageTabs.totals.cpu.cpu_used,
            load_1: storageTabs.totals.cpu.cpu_load_1m,
            load_5: storageTabs.totals.cpu.cpu_load_5m,
          }
        },
        memory: {
          label: 'Memory',
          tabs: {
            memory: {
              ...storageTabs.totals.memory.memory,
              label: 'Used',
            },
            swap_free: storageTabs.totals.swap.swap_free,
            swap_used: storageTabs.totals.swap.swap_used,
          }
        },
        network: {
          label: 'Network',
          tabs: {
            network_rate: storageTabs.totals.network.network_rate,
            network_tx: storageTabs.totals.network.network_tx,
            network_rx: storageTabs.totals.network.network_rx,
            packet_rate: storageTabs.totals.network.packet_rate,
            read_packet: storageTabs.totals.network.read_packet,
            write_packet: storageTabs.totals.network.write_packet,
          }
        },
      },
      single: {
        io_rate: storageTabs.single.io.io_rate,
        read_io: storageTabs.single.io.read_io,
        write_io: storageTabs.single.io.write_io,
        data_rate: storageTabs.single.data.data_rate,
        read: storageTabs.single.data.read,
        write: storageTabs.single.data.write,
        disk_io_rate: storageTabs.single.disk.disk_io_rate,
        disk_read_io: storageTabs.single.disk.disk_read_io,
        disk_write_io: storageTabs.single.disk.disk_write_io,
        disk_data_rate: storageTabs.single.disk.disk_data_rate,
        disk_read: storageTabs.single.disk.disk_read,
        disk_write: storageTabs.single.disk.disk_write,
        resp_t: {
          ...storageTabs.single.resp_t.resp_t,
          label: 'Disk Latency',
        },
        resp_t_r: {
          ...storageTabs.single.resp_t.resp_t_r,
          label: 'Disk Latency Read',
        },
        resp_t_w: {
          ...storageTabs.single.resp_t.resp_t_w,
          label: 'Disk Latency Write',
        },
        cpu_gpfs: storageTabs.single.cpu.cpu_gpfs,
        cpu_load_1m: storageTabs.single.cpu.cpu_load_1m,
        cpu_load_5m: storageTabs.single.cpu.cpu_load_5m,
        sum_memory_gpfs: storageTabs.single.memory.sum_memory_gpfs,
        swap_total: storageTabs.single.swap.swap_total,
        network_rate: storageTabs.single.network.network_rate,
        network_tx: storageTabs.single.network.network_tx,
        network_rx: storageTabs.single.network.network_rx,
        packet_rate: storageTabs.single.network.packet_rate,
        read_packet: storageTabs.single.network.read_packet,
        write_packet: storageTabs.single.network.write_packet,
      },
      metrics: {
        io_rate: storageMetrics.io_rate,
        data_rate: storageMetrics.data_rate,
        read: storageMetrics.read,
        write: storageMetrics.write,
        read_io: storageMetrics.read_io,
        write_io: storageMetrics.write_io,
        resp_t_r: storageMetrics.resp_t_r,
        resp_t_w: storageMetrics.resp_t_w,

        network_rate: storageMetrics.network_rate,
        network_tx: storageMetrics.network_tx,
        network_rx: storageMetrics.network_rx,
        packet_rate: storageMetrics.packet_rate,
        read_packet: storageMetrics.read_packet,
        write_packet: storageMetrics.write_packet,

        disk_io_rate: storageMetrics.disk_io_rate,
        disk_data_rate: storageMetrics.disk_data_rate,
        disk_read: storageMetrics.disk_read,
        disk_write: storageMetrics.disk_write,
        disk_read_io: storageMetrics.disk_read_io,
        disk_write_io: storageMetrics.disk_write_io,

        nsd_io_rate: storageMetrics.nsd_io_rate,
        nsd_data_rate: storageMetrics.nsd_data_rate,
        nsd_read: storageMetrics.nsd_read,
        nsd_write: storageMetrics.nsd_write,
        nsd_read_io: storageMetrics.nsd_read_io,
        nsd_write_io: storageMetrics.nsd_write_io,
        nsd_resp_t_r: storageMetrics.nsd_resp_t_r,
        nsd_resp_t_w: storageMetrics.nsd_resp_t_w,
      },
    },
    drive: {
      label: "NSD",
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
        capacity: {
          label: 'Capacity',
          tabs: {
            capacity: storageTabs.totals.capacity.sum_capacity,
            used: storageTabs.totals.capacity.used,
            free: storageTabs.totals.capacity.free,
            used_percent: storageTabs.totals.capacity.used_percent,
            total: storageTabs.totals.capacity.total,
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
        capacity_used: storageTabs.single.capacity.capacity_used,
        capacity_used_percent: storageTabs.single.capacity.capacity_used_percent,
      },
      configuration: {},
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
        capacity_free: storageMetrics.capacity_free,
        capacity_used: storageMetrics.capacity_used,
        capacity_used_percent: storageMetrics.capacity_used_percent,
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
            total: storageTabs.totals.resp_t.total,
            resp_t_r: storageTabs.totals.resp_t.resp_t_r,
            resp_t_w: storageTabs.totals.resp_t.resp_t_w,
          }
        },
        capacity: {
          label: 'Capacity',
          tabs: {
            capacity: storageTabs.totals.capacity.sum_capacity,
            used: storageTabs.totals.capacity.used,
            free: storageTabs.totals.capacity.free,
            used_percent: storageTabs.totals.capacity.used_percent,
            total: storageTabs.totals.capacity.total,
            metadata_capacity: storageTabs.totals.capacity.sum_metadata_capacity,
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
        capacity_used: storageTabs.single.capacity.sum_capacity,
        capacity_used_percent: storageTabs.single.capacity.capacity_used_percent,
        metadata_capacity: storageTabs.single.capacity.sum_metadata_capacity,
      },
      configuration: {},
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
        capacity_free: storageMetrics.capacity_free,
        capacity_used: storageMetrics.capacity_used,
        capacity_used_percent: storageMetrics.capacity_used_percent,
        metadata_capacity_total: storageMetrics.metadata_capacity_total,
        metadata_capacity_free: storageMetrics.metadata_capacity_free,
        metadata_capacity_used: storageMetrics.metadata_capacity_used,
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
        drop: {
          label: 'Drop',
          tabs: {
            drop_rate: storageTabs.totals.network.drop_rate,
            read_drop: storageTabs.totals.network.read_drop,
            write_drop: storageTabs.totals.network.write_drop,
          },
        },
      },
      single: {
        data_rate: storageTabs.single.data.data_rate,
        read: storageTabs.single.data.read,
        write: storageTabs.single.data.write,

        packet_rate: storageTabs.single.network.packet_rate,
        read_packet: storageTabs.single.network.read_packet,
        write_packet: storageTabs.single.network.write_packet,
        error_rate: storageTabs.single.network.error_rate,
        read_error: storageTabs.single.network.read_error,
        write_error: storageTabs.single.network.write_error,
        drop_rate: storageTabs.single.network.drop_rate,
        read_drop: storageTabs.single.network.read_drop,
        write_drop: storageTabs.single.network.write_drop,
      },
      metrics: {
        data_rate: storageMetrics.data_rate,
        read: storageMetrics.read,
        write: storageMetrics.write,
        packet_rate: storageMetrics.packet_rate,
        read_packet: storageMetrics.read_packet,
        write_packet: storageMetrics.write_packet,
        read_error: storageMetrics.read_error,
        write_error: storageMetrics.write_error,
        error_rate: storageMetrics.error_rate,
        drop_rate: storageMetrics.drop_rate,
        read_drop: storageMetrics.read_drop,
        write_drop: storageMetrics.write_drop,
      },
    },
    filesystem: {
      label: "Filesystem",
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
        client_disk: {
          label: 'Client Disk',
          tabs: {
            disk_data_rate: {
              ...storageTabs.totals.disk.disk_data_rate,
              label: 'Data Total',
            },
            disk_read: {
              ...storageTabs.totals.disk.disk_read,
              label: 'Data Read',
            },
            disk_write: {
              ...storageTabs.totals.disk.disk_write,
              label: 'Data Write',
            },
            disk_io_rate: {
              ...storageTabs.totals.disk.disk_io_rate,
              label: 'IO Total',
            },
            disk_read_io: {
              ...storageTabs.totals.disk.disk_read_io,
              label: 'IO Read',
            },
            disk_write_io: {
              ...storageTabs.totals.disk.disk_write_io,
              label: 'IO Write',
            },
            disk_resp_t_r: storageTabs.totals.resp_t.disk_resp_t_r,
            disk_resp_t_w: storageTabs.totals.resp_t.disk_resp_t_w,
          },
        },
        capacity: {
          label: 'Capacity',
          tabs: {
            capacity: storageTabs.totals.capacity.sum_capacity,
            used: storageTabs.totals.capacity.used,
            free: storageTabs.totals.capacity.free,
            used_percent: storageTabs.totals.capacity.used_percent,
            total: storageTabs.totals.capacity.total,
            metadata_capacity: storageTabs.totals.capacity.sum_metadata_capacity,
          },
        },
        inode: {
          label: 'inode',
          tabs: {
            sum_inodes_gpfs: storageTabs.totals.count.sum_inodes_gpfs,
            inodes_max: storageTabs.totals.count.inodes_max,
            inodes_allocated: storageTabs.totals.count.inodes_allocated,
            inodes_free: storageTabs.totals.count.inodes_free,
          }
        },
      },
      single: {
        io_rate: storageTabs.single.io.io_rate,
        read_io: storageTabs.single.io.read_io,
        write_io: storageTabs.single.io.write_io,
        data_rate: storageTabs.single.data.data_rate,
        read: storageTabs.single.data.read,
        write: storageTabs.single.data.write,
        disk_io_rate: storageTabs.single.disk.disk_io_rate,
        disk_read_io: storageTabs.single.disk.disk_read_io,
        disk_write_io: storageTabs.single.disk.disk_write_io,
        disk_data_rate: storageTabs.single.disk.disk_data_rate,
        disk_read: storageTabs.single.disk.disk_read,
        disk_write: storageTabs.single.disk.disk_write,
        disk_resp_t_r: storageTabs.single.resp_t.disk_resp_t_r,
        disk_resp_t_w: storageTabs.single.resp_t.disk_resp_t_w,
        capacity_used: storageTabs.single.capacity.sum_capacity,
        capacity_used_percent: storageTabs.single.capacity.capacity_used_percent,
        metadata_capacity: storageTabs.single.capacity.sum_metadata_capacity,
        inodes_max_gpfs: storageTabs.single.count.inodes_gpfs,
      },
      metrics: {
        io_rate: storageMetrics.io_rate,
        data_rate: storageMetrics.data_rate,
        read: storageMetrics.read,
        write: storageMetrics.write,
        read_io: storageMetrics.read_io,
        write_io: storageMetrics.write_io,
        capacity_total: storageMetrics.capacity_total,
        capacity_free: storageMetrics.capacity_free,
        capacity_used: storageMetrics.capacity_used,
        capacity_used_percent: storageMetrics.capacity_used_percent,
        metadata_capacity_total: storageMetrics.metadata_capacity_total,
        metadata_capacity_free: storageMetrics.metadata_capacity_free,
        metadata_capacity_used: storageMetrics.metadata_capacity_used,
        inodes_allocated: storageMetrics.inodes_allocated,
        inodes_free: storageMetrics.inodes_free,
        inodes_max: storageMetrics.inodes_max,
      },
    },
    filesystemset: {
      label: "Fileset",
      totals: {
        inode: {
          label: 'inode',
          tabs: {
            sum_inodes_gpfs: storageTabs.totals.count.sum_inodes_gpfs,
            inodes_max: storageTabs.totals.count.inodes_max,
            inodes_allocated: storageTabs.totals.count.inodes_allocated,
            inodes_free: storageTabs.totals.count.inodes_free,
          }
        },
      },
      single: {
        inodes_max_gpfs: storageTabs.single.count.inodes_gpfs,
      },
      metrics: {
        inodes_allocated: storageMetrics.inodes_allocated,
        inodes_free: storageMetrics.inodes_free,
        inodes_max: storageMetrics.inodes_max,
      },
    }
  }
};
