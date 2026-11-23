import { CHART_TYPE, METRIC_AGGREGATE } from '@const/pageResponse.constants';
import { StoragePages } from '@xormon/service/menu/menu/Stor';
import { ITechnologyHwType } from '../../Classes';
import { Color } from '@const/color.constants';
import { IStorageSubsystem } from './common/types';
import { storageMetrics } from './common/metrics';
import { storageTabs } from './common/tabs';
import { storageDefaultConfiguration, storagePages } from './common/configurations';
import { defaultOverview } from './common/shared';

export const hcp: ITechnologyHwType<IStorageSubsystem> = {
  label: 'HDS HCP',
  heatmap: false,
  pages: [
    StoragePages.totals,
    StoragePages.configuration,
    StoragePages.capacity,
    StoragePages.healthStatus,
  ],
  subsystems: {
    device: {
      label: "Device",
      pingable: true,
      healthStatus: true,
      totals: {},
      single: {
        sum_cpu: {
          label: 'CPU',
          metrics: [
            {
              ...storageMetrics.cpu_system,
              type: CHART_TYPE.area,
              stacked: true,
              order: 0,
              color: Color.palette.gray,
            },
            {
              ...storageMetrics.cpu_user,
              type: CHART_TYPE.area,
              stacked: true,
              order: 1,
              color: Color.palette.yellow,
            },
            {
              ...storageMetrics.cpu_wait,
              type: CHART_TYPE.area,
              stacked: true,
              order: 2,
              color: Color.palette.blue,
            },
          ],
        },
        ...storageTabs.single.lun,
        network_rate: storageTabs.single.network.network_rate,
        network_rx: storageTabs.single.network.network_rx,
        network_tx: storageTabs.single.network.network_tx,
        network_rate_b: storageTabs.single.network.network_rate_b,
        network_rx_b: storageTabs.single.network.network_rx_b,
        network_tx_b: storageTabs.single.network.network_tx_b,
        swap_out: storageTabs.single.swap.swap_out,
        object_total: storageTabs.single.object.total,
        capacity_ingested: storageTabs.single.capacity.capacity_ingested,
      },
      configuration: {
        ...storageDefaultConfiguration,
      },
      metrics: {
        capacity_total: storageMetrics.capacity_total,
        capacity_used: storageMetrics.capacity_used,
        capacity_used_percent: storageMetrics.capacity_used_percent,
        capacity_free: storageMetrics.capacity_free,
      },
      overview: {
        sections: {
          ...defaultOverview.sections,
          environment: ['node', 'tenant']
        },
        simpleGraphs: [
          { metric: 'lun_data_rate', label: 'LUN Data' },
          { metric: 'lun_read', label: 'LUN Read' },
          { metric: 'lun_write', label: 'LUN Write' },
          { metric: 'network_rate', label: 'Net' },
          { metric: 'network_rx', label: 'Net In' },
          { metric: 'network_tx', label: 'Net Out' },
        ],
        performanceTable: {
          subsystem: 'tenant',
          metrics: ['io_rate', 'read_io', 'write_io', 'data_rate', 'read', 'write']
        }
      },
      template: {
        label: 'HCP Overview',
        graphs: [
          {
            label: 'LUN Data', partialMetrics: [
              { metric: 'lun_read', type: CHART_TYPE.line },
              { metric: 'lun_write', type: CHART_TYPE.line }
            ]
          },
          {
            label: 'Network', partialMetrics: [
              { metric: 'network_rx', type: CHART_TYPE.line },
              { metric: 'network_tx', type: CHART_TYPE.line }
            ]
          },
          {
            label: 'Capacity', partialMetrics: [
              { metric: 'capacity_used', type: CHART_TYPE.area, stacked: true, order: 1, color: Color.metric.data.capacity.used },
              { metric: 'capacity_free', type: CHART_TYPE.area, stacked: true, order: 2, color: Color.metric.data.capacity.free }
            ]
          }
        ]
      }
    },
    node: {
      label: "Node",
      totals: {
        cpu: {
          label: 'CPU',
          tabs: {
            sys: storageTabs.totals.cpu.sys,
            user: storageTabs.totals.cpu.user,
            wait: storageTabs.totals.cpu.cpu_wait
          },
        },
        lun: {
          label: 'LUN',
          tabs: {
            aggregated: {
              label: 'Sum',
              metrics: [
                {
                  ...storageMetrics.lun_data_rate,
                  type: CHART_TYPE.area,
                  aggregate: METRIC_AGGREGATE.items,
                  stacked: true,
                  order: 0,
                }
              ]
            },
            sum_data: {
              label: 'Total',
              metrics: [
                {
                  ...storageMetrics.lun_read,
                  type: CHART_TYPE.line,
                  aggregate: METRIC_AGGREGATE.sum,
                  stacked: false,
                  order: 0,
                },
                {
                  ...storageMetrics.lun_write,
                  type: CHART_TYPE.line,
                  aggregate: METRIC_AGGREGATE.sum,
                  stacked: false,
                  order: 1,
                },
              ],
            },
            read: {
              label: 'Read',
              metrics: [
                {
                  ...storageMetrics.lun_read,
                  type: CHART_TYPE.line,
                  aggregate: METRIC_AGGREGATE.items,
                  stacked: true,
                  order: 0,
                },
              ],
            },
            write: {
              label: 'Write',
              metrics: [
                {
                  ...storageMetrics.lun_write,
                  type: CHART_TYPE.line,
                  aggregate: METRIC_AGGREGATE.items,
                  stacked: true,
                  order: 0,
                },
              ],
            },
            util: {
              label: 'Utilization',
              metrics: [
                {
                  ...storageMetrics.lun_utilization,
                  type: CHART_TYPE.line,
                  aggregate: METRIC_AGGREGATE.items,
                  stacked: false,
                  order: 0,
                },
              ],
            },
          },
        },
        network: {
          label: 'Network',
          tabs: {
            total: storageTabs.totals.network.sum_network,
            network_rate: storageTabs.totals.network.network_rate,
            rx: storageTabs.totals.network.network_rx,
            tx: storageTabs.totals.network.network_tx,
            total_b: storageTabs.totals.network.sum_network_b,
            network_rate_b: storageTabs.totals.network.network_rate_b,
            rx_b: storageTabs.totals.network.network_rx_b,
            tx_b: storageTabs.totals.network.network_tx_b,
          },
        },
        memory: {
          label: 'Memory',
          tabs: {
            swap_out: {
              label: 'Swap Out',
              metrics: [
                {
                  ...storageMetrics.swap_out,
                  type: CHART_TYPE.line,
                  aggregate: METRIC_AGGREGATE.items,
                  stacked: false,
                  order: 0,
                },
              ],
            },
          },
        },
        capacity: {
          label: 'Capacity',
          tabs: {
            capacity: storageTabs.totals.capacity.sum_capacity,
            used: storageTabs.totals.capacity.used,
            used_percent: storageTabs.totals.capacity.used_percent,
          },
        },
      },
      single: {
        sum_cpu: {
          label: 'CPU',
          metrics: [
            {
              ...storageMetrics.cpu_system,
              type: CHART_TYPE.area,
              stacked: true,
              order: 0,
              color: Color.palette.gray,
            },
            {
              ...storageMetrics.cpu_user,
              type: CHART_TYPE.area,
              stacked: true,
              order: 1,
              color: Color.palette.yellow,
            },
            {
              ...storageMetrics.cpu_wait,
              type: CHART_TYPE.area,
              stacked: true,
              order: 2,
              color: Color.palette.blue,
            },
          ],
        },
        ...storageTabs.single.lun,
        network_rate: storageTabs.single.network.network_rate,
        network_rx: storageTabs.single.network.network_rx,
        network_tx: storageTabs.single.network.network_tx,
        network_rate_b: storageTabs.single.network.network_rate_b,
        network_rx_b: storageTabs.single.network.network_rx_b,
        network_tx_b: storageTabs.single.network.network_tx_b,
        swap_out: storageTabs.single.swap.swap_out,
        sum_capacity: storageTabs.single.capacity.sum_capacity,
        capacity_used_percent: storageTabs.single.capacity.capacity_used_percent,
      },
    },
    volume: {
      label: "Volume",
      totals: {
        lun: {
          label: 'LUN',
          tabs: {
            sum_data: {
              label: 'Total',
              metrics: [
                {
                  ...storageMetrics.lun_read,
                  type: CHART_TYPE.line,
                  aggregate: METRIC_AGGREGATE.sum,
                  stacked: false,
                  order: 0,
                },
                {
                  ...storageMetrics.lun_write,
                  type: CHART_TYPE.line,
                  aggregate: METRIC_AGGREGATE.sum,
                  stacked: false,
                  order: 1,
                },
              ],
            },
            aggregated: {
              label: 'Sum',
              metrics: [
                {
                  ...storageMetrics.lun_data_rate,
                  type: CHART_TYPE.area,
                  aggregate: METRIC_AGGREGATE.items,
                  stacked: true,
                  order: 0,
                }
              ]
            },
            read: {
              label: 'Read',
              metrics: [
                {
                  ...storageMetrics.lun_read,
                  type: CHART_TYPE.line,
                  aggregate: METRIC_AGGREGATE.items,
                  stacked: true,
                  order: 0,
                },
              ],
            },
            write: {
              label: 'Write',
              metrics: [
                {
                  ...storageMetrics.lun_write,
                  type: CHART_TYPE.line,
                  aggregate: METRIC_AGGREGATE.items,
                  stacked: true,
                  order: 0,
                },
              ],
            },
            util: {
              label: 'Utilization',
              metrics: [
                {
                  ...storageMetrics.lun_utilization,
                  type: CHART_TYPE.line,
                  aggregate: METRIC_AGGREGATE.items,
                  stacked: false,
                  order: 0,
                },
              ],
            },
          },
        },
        capacity: {
          label: 'Capacity',
          tabs: {
            capacity: storageTabs.totals.capacity.sum_capacity,
            used: storageTabs.totals.capacity.used,
            used_percent: storageTabs.totals.capacity.used_percent,
          },
        },
      },
      single: {
        ...storageTabs.single.lun,
        sum_capacity: storageTabs.single.capacity.sum_capacity,
        capacity_used_percent: storageTabs.single.capacity.capacity_used_percent,
      },
      metrics: {}
    },
    tenant: {
      label: 'Tenant',
      totals: {
        io: storagePages.totals.io,
        data: storagePages.totals.data,
        object: {
          label: 'Object',
          tabs: {
            total: storageTabs.totals.object.total
          }
        },
        capacity: {
          label: 'Capacity',
          tabs: {
            ...storageTabs.totals.size,
            ingested: storageTabs.totals.capacity.capacity_ingested,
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
        object_total: storageTabs.single.object.total,
        ...storageTabs.single.size,
        capacity_ingested: storageTabs.single.capacity.capacity_ingested,
      },
      metrics: {
        capacity_free: storageMetrics.capacity_free
      },
      prediction: {
        capacity: {
          free: 'capacity_free',
          used: 'size',
          total: 'hard_quota',
        }
      },
    },
    namespace: {
      label: 'Namespace',
      parent: 'tenant',
      totals: {
        io: storagePages.totals.io,
        data: storagePages.totals.data,
        object: {
          label: 'Object',
          tabs: {
            total: storageTabs.totals.object.total
          }
        },
        capacity: {
          label: 'Capacity',
          tabs: {
            ...storageTabs.totals.size,
            ingested: storageTabs.totals.capacity.capacity_ingested,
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
        object_total: storageTabs.single.object.total,
        ...storageTabs.single.size,
        capacity_ingested: storageTabs.single.capacity.capacity_ingested,
      },
      metrics: {
        capacity_free: storageMetrics.capacity_free
      },
      prediction: {
        capacity: {
          free: 'capacity_free',
          used: 'size',
          total: 'hard_quota',
        }
      },
    },
  },
};
