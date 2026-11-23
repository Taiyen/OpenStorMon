import { CHART_TYPE, METRIC_AGGREGATE } from '@const/pageResponse.constants';
import { StoragePages } from '@xormon/service/menu/menu/Stor';
import { ITechnologyHwType } from '../../Classes';
import { Color } from '@const/color.constants';
import { IStorageSubsystem } from './common/types';
import { storageTabs } from './common/tabs';
import { storageDefaultConfiguration, storagePages } from './common/configurations';
import { storageMetrics } from './common/metrics';

export const scalityring: ITechnologyHwType<IStorageSubsystem> = {
  label: 'Scality RING',
  pages: [
    StoragePages.totals,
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
      single: {
        s3_total: storageTabs.single.data.s3_total,
        s3_rx: storageTabs.single.data.s3_rx,
        s3_tx: storageTabs.single.data.s3_tx,
        sofs_data_rate: storageTabs.single.data.sofs_data_rate,
        sofs_read: storageTabs.single.data.sofs_read,
        sofs_write: storageTabs.single.data.sofs_write,
      },
      configuration: {
        ...storageDefaultConfiguration,
      },
      overview: {
        sections: {
          configuration: {
            'System': { keys: ['version', 'serial', '<vendor>'] },
            'Network': { keys: ['ip_address'] }
          },
          healthStatus: true,
          capacity: true,
          environment: ['pool', 'volume']
        },
        simpleGraphs: [
          { metric: 's3_total', label: 'S3' },
          { metric: 's3_rx', label: 'S3 Rx' },
          { metric: 's3_tx', label: 'S3 Tx' },
          { metric: 'sofs_data_rate', label: 'SOFS Data' },
          { metric: 'sofs_read', label: 'SOFS Read' },
          { metric: 'sofs_write', label: 'SOFS Write' },
        ],
        performanceTable: {
          subsystem: 'pool',
          metrics: ['ops_rate', 'data_rate', 'resp_t']
        }
      },
      metrics: {
        s3_total: storageMetrics.s3_total,
        s3_rx: storageMetrics.s3_rx,
        s3_tx: storageMetrics.s3_tx,
        sofs_data_rate: storageMetrics.sofs_data_rate,
        sofs_read: storageMetrics.sofs_read,
        sofs_write: storageMetrics.sofs_write,
        capacity_total: storageMetrics.capacity_total,
        capacity_used: storageMetrics.capacity_used,
        capacity_used_percent: storageMetrics.capacity_used_percent,
        capacity_free: storageMetrics.capacity_free,
      },
      template: {
        label: 'Scality RING Overview',
        graphs: [
          {
            label: 'S3 Data', partialMetrics: [
              { metric: 's3_rx', type: CHART_TYPE.line },
              { metric: 's3_tx', type: CHART_TYPE.line }
            ]
          },
          {
            label: 'SOFS Data', partialMetrics: [
              { metric: 'sofs_read', type: CHART_TYPE.line },
              { metric: 'sofs_write', type: CHART_TYPE.line }
            ]
          },
          {
            label: 'Capacity', partialMetrics: [
              { metric: 'capacity_used', type: CHART_TYPE.area, stacked: true, order: 1, color: Color.metric.data.capacity.used },
              { metric: 'capacity_free', type: CHART_TYPE.area, stacked: true, order: 2, color: Color.metric.data.capacity.free }
            ]
          },
          {
            label: 'Rings Requests', partialMetrics: [
              { metric: 'ops_rate', type: CHART_TYPE.area, stacked: true, aggregate: METRIC_AGGREGATE.items }
            ],
            childSubsystem: 'pool'
          },
          {
            label: 'Rings Data', partialMetrics: [
              { metric: 'data_rate', type: CHART_TYPE.area, stacked: true, aggregate: METRIC_AGGREGATE.items }
            ],
            childSubsystem: 'pool'
          },
          {
            label: 'Rings Latency', partialMetrics: [
              { metric: 'resp_t', type: CHART_TYPE.area, stacked: true }
            ],
            childSubsystem: 'pool'
          }
        ]
      }
    },
    pool: {
      label: 'Ring',
      totals: {
        request: {
          label: 'Requests',
          tabs: {
            total: storageTabs.totals.ops.sum_ops_request,
            agg: storageTabs.totals.ops.aggregated,
            get: storageTabs.totals.ops.get_ops_rate,
            put: storageTabs.totals.ops.put_ops_rate,
            delete: storageTabs.totals.ops.delete_ops_rate,
          }
        },
        data: {
          label: 'Data',
          tabs: {
            data: storageTabs.totals.data.sum_data_request,
            aggregated: storageTabs.totals.data.aggregated,
            get: storageTabs.totals.data.get_data_rate,
            put: storageTabs.totals.data.put_data_rate,
          }
        },
        latency: {
          label: 'Latency',
          tabs: {
            total: storageTabs.totals.resp_t.total,
            get: storageTabs.totals.resp_t.get_resp_t,
            put: storageTabs.totals.resp_t.put_resp_t,
            delete: storageTabs.totals.resp_t.delete_resp_t,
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
      },
      single: {
        ops_rate: storageTabs.single.ops.ops_rate,
        get_ops_rate: storageTabs.single.ops.get_ops_rate,
        put_ops_rate: storageTabs.single.ops.put_ops_rate,
        delete_ops_rate: storageTabs.single.ops.delete_ops_rate,
        data_rate: storageTabs.single.data.data_rate,
        get_data: storageTabs.single.data.get_data_rate,
        put_data: storageTabs.single.data.put_data_rate,
        resp_t: storageTabs.single.resp_t.resp_t,
        get_resp_t: storageTabs.single.resp_t.get,
        put_resp_t: storageTabs.single.resp_t.put,
        delete_resp_t: storageTabs.single.resp_t.delete,
        sum_capacity: storageTabs.single.capacity.sum_capacity,
        used: storageTabs.single.capacity.capacity_used,
        capacity_used_percent: storageTabs.single.capacity.capacity_used_percent
      }
    },
    server: {
      label: 'Server',
      totals: {
        cpu: {
          label: 'CPU',
          tabs: {
            cpu_system: {
              ...storageTabs.totals.cpu.sys,
              label: 'CPU %',
            },
            load_5: storageTabs.totals.cpu.cpu_load_5m,
          }
        },
        memory: {
          label: 'Memory',
          tabs: {
            memory_used_percent: storageTabs.totals.memory.memory,
          }
        },
        task: {
          label: 'Tasks',
          tabs: {
            relocation: storageTabs.totals.ops.relocation_ops_rate,
            reclaim_size: storageTabs.totals.ops.reclaim_size,
            rebuild_scanned: storageTabs.totals.rebuild.rebuild_scanned,
            rebuild: storageTabs.totals.rebuild.rebuild,
            repair_scanned: storageTabs.totals.rebuild.repair_scanned,
            repaired: storageTabs.totals.rebuild.repaired,
            balance_scanned: storageTabs.totals.rebalance.balance_scanned,
            balanced: storageTabs.totals.rebalance.balanced,
            purge_scanned: storageTabs.totals.rebuild.purge_scanned,
          }
        },
        network: {
          label: 'Network',
          tabs: {
            total: storageTabs.totals.network.sum_network,
            network_rate: storageTabs.totals.network.network_rate,
            rx: storageTabs.totals.network.network_rx,
            tx: storageTabs.totals.network.network_tx,
          },
        },
        error: {
          label: 'Error',
          tabs: {
            total: storageTabs.totals.network.sum_packet_error,
            sum: storageTabs.totals.network.error_packet_rate,
            rx: storageTabs.totals.network.error_packet_rx,
            tx: storageTabs.totals.network.error_packet_tx,
          }
        },
      },
      single: {
        cpu_system: storageTabs.single.cpu.cpu_system,
        load_5: storageTabs.single.cpu.cpu_load_5m,
        memory_used_percent: storageTabs.single.memory.memory,
        relocation_ops_rate: storageTabs.single.ops.relocation_ops_rate,
        reclaim_size: storageTabs.single.ops.reclaim_size,
        rebuild_scanned: storageTabs.single.rebuild.rebuild_scanned,
        rebuild: storageTabs.single.rebuild.rebuild,
        repair_scanned: storageTabs.single.rebuild.repair_scanned,
        repaired: storageTabs.single.rebuild.repaired,
        balance_scanned: storageTabs.single.rebalance.balance_scanned,
        balanced: storageTabs.single.rebalance.balanced,
        purge_scanned: storageTabs.single.rebuild.purge_scanned,
        network_rate: storageTabs.single.network.network_rate,
        network_rx: storageTabs.single.network.network_rx,
        network_tx: storageTabs.single.network.network_tx,
        error_packet_rate: storageTabs.single.network.error_packet_rate,
        error_packet_rx: storageTabs.single.network.error_packet_rx,
        error_packet_tx: storageTabs.single.network.error_packet_tx,
        drop_packet_rate: storageTabs.single.network.drop_packet_rate,
        drop_packet_rx: storageTabs.single.network.drop_packet_rx,
        drop_packet_tx: storageTabs.single.network.drop_packet_tx,
      }
    },
    s3_connector: {
      label: 'S3 Connector',
      totals: {
        request: {
          label: 'Requests',
          tabs: {
            total: storageTabs.totals.count.sum_request_rate,
            sum: storageTabs.totals.count.request_rate,
            get: storageTabs.totals.count.get_request_rate,
            post: storageTabs.totals.count.post_request_rate,
            unknown: storageTabs.totals.count.unknown_request_rate,
          },
        },
        data: storagePages.totals.data,
        resp_t: {
          label: 'Latency',
          tabs: {
            total: storageTabs.totals.resp_t.total,
            get: storageTabs.totals.resp_t.get_resp_t,
            post: storageTabs.totals.resp_t.post_resp_t,
            unknown: storageTabs.totals.resp_t.unknown_resp_t,
          }
        },
        ttfb: {
          label: 'Time to First Byte',
          tabs: {
            total: storageTabs.totals.resp_t.sum_s3_ttfb,
            s3_ttfb: storageTabs.totals.resp_t.s3_ttfb,
            s3_ttfb_ro: storageTabs.totals.resp_t.s3_ttfb_ro,
          }
        },
        error: {
          label: 'Error',
          tabs: {
            total: storageTabs.totals.error.sum_error_code,
            request_error_rate: storageTabs.totals.error.request_error_rate,
            error_code_4xx: storageTabs.totals.error.error_code_4xx,
            error_code_5xx: storageTabs.totals.error.error_code_5xx,
          }
        }
      },
      single: {
        request_rate: storageTabs.single.count.request_rate,
        get_request_rate: storageTabs.single.count.get_request_rate,
        post_request_rate: storageTabs.single.count.post_request_rate,
        unknown_request_rate: storageTabs.single.count.unknown_request_rate,
        data_rate: storageTabs.single.data.data_rate,
        read: storageTabs.single.data.read,
        write: storageTabs.single.data.write,
        resp_t: storageTabs.single.resp_t.resp_t,
        get_resp_t: storageTabs.single.resp_t.get,
        post_resp_t: storageTabs.single.resp_t.post,
        unknown_resp_t: storageTabs.single.resp_t.unknown,
        s3_ttfb: storageTabs.single.resp_t.s3_ttfb,
        s3_ttfb_ro: storageTabs.single.resp_t.s3_ttfb_ro,
        request_error_rate: storageTabs.single.error.request_error_rate,
        error_code_4xx: storageTabs.single.error.error_code_4xx,
        error_code_5xx: storageTabs.single.error.error_code_5xx,
      }
    },
    node: {
      label: 'Storage Node',
      totals: {
        io: {
          label: 'IO',
          tabs: {
            total: storageTabs.totals.ops.sum_ops,
            aggregated: storageTabs.totals.ops.aggregated,
            read: storageTabs.totals.ops.read,
            write: storageTabs.totals.ops.write,
          },
        },
        data: storagePages.totals.data,
        resp_t: storagePages.totals.resp_t,
        error: {
          label: 'Error',
          tabs: {
            total: storageTabs.totals.network.sum_error,
            error_rate: {
              ...storageTabs.totals.network.error_rate,
              label: 'Sum',
            },
            read_error: {
              ...storageTabs.totals.network.read_error,
              label: 'Read',
            },
            write_error: {
              ...storageTabs.totals.network.write_error,
              label: 'Write',
            },
          }
        },
        task: {
          label: 'Tasks',
          tabs: {
            rebuild_scanned: storageTabs.totals.rebuild.rebuild_scanned,
            rebuild: storageTabs.totals.rebuild.rebuild,
            repair_scanned: storageTabs.totals.rebuild.repair_scanned,
            repaired: storageTabs.totals.rebuild.repaired,
            balance_scanned: storageTabs.totals.rebalance.balance_scanned,
            balanced: storageTabs.totals.rebalance.balanced,
            purge_scanned: storageTabs.totals.rebuild.purge_scanned,
          }
        },
      },
      single: {
        ops_rate: storageTabs.single.ops.ops_rate,
        read_ops: storageTabs.single.ops.read_ops,
        write_ops: storageTabs.single.ops.write_ops,
        data_rate: storageTabs.single.data.data_rate,
        read: storageTabs.single.data.read,
        write: storageTabs.single.data.write,
        resp_t: storageTabs.single.resp_t.resp_t,
        resp_t_r: storageTabs.single.resp_t.resp_t_r,
        resp_t_w: storageTabs.single.resp_t.resp_t_w,
        error_rate: storageTabs.single.network.error_rate,
        read_error: storageTabs.single.network.read_error,
        write_error: storageTabs.single.network.write_error,
        rebuild_scanned: storageTabs.single.rebuild.rebuild_scanned,
        rebuild: storageTabs.single.rebuild.rebuild,
        repair_scanned: storageTabs.single.rebuild.repair_scanned,
        repaired: storageTabs.single.rebuild.repaired,
        balance_scanned: storageTabs.single.rebalance.balance_scanned,
        balanced: storageTabs.single.rebalance.balanced,
        purge_scanned: storageTabs.single.rebuild.purge_scanned,
      }
    },
    volume: {
      label: 'Volume',
      totals: {
        io: {
          label: 'IO',
          tabs: {
            total: storageTabs.totals.ops.sum_ops_other,
            aggregated: storageTabs.totals.ops.aggregated,
            read: storageTabs.totals.ops.read,
            write: storageTabs.totals.ops.write,
            other: storageTabs.totals.ops.other,
          },
        },
        data: storagePages.totals.data,
        resp_t: {
          label: 'Latency',
          tabs: {
            total: storageTabs.totals.resp_t.total,
            read: storageTabs.totals.resp_t.read,
            write: storageTabs.totals.resp_t.write,
            other: storageTabs.totals.resp_t.other,
          },
        },
        error: {
          label: 'Error',
          tabs: {
            error_rate: storageTabs.totals.error.total,
          },
        },
      },
      single: {
        ops_rate: storageTabs.single.ops.ops_rate,
        read_ops: storageTabs.single.ops.read_ops,
        write_ops: storageTabs.single.ops.write_ops,
        other_ops: storageTabs.single.ops.other_ops_rate,
        data_rate: storageTabs.single.data.data_rate,
        read: storageTabs.single.data.read,
        write: storageTabs.single.data.write,
        resp_t: storageTabs.single.resp_t.resp_t,
        resp_t_r: storageTabs.single.resp_t.resp_t_r,
        resp_t_w: storageTabs.single.resp_t.resp_t_w,
        other_resp_t: storageTabs.single.resp_t.other,
        error_rate: storageTabs.single.error.total,
      }
    },
  },
};
