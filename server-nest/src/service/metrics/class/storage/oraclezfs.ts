import { CHART_TYPE, METRIC_AGGREGATE } from '@const/pageResponse.constants';
import { StoragePages } from '@xormon/service/menu/menu/Stor';
import { ITechnologyHwType } from '../../Classes';
import { Color } from '@const/color.constants';
import { IStorageSubsystem } from './common/types';
import { storageDefaultConfiguration, storagePages } from './common/configurations';
import { storageMetrics } from './common/metrics';
import { defaultOverview } from './common/shared';
import { storageTabs } from './common/tabs';

export const oraclezfs: ITechnologyHwType<IStorageSubsystem> = {
  label: 'Oracle ZFS',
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
      single: {},
      configuration: {
        ...storageDefaultConfiguration,
      },
      metrics: {
        io_rate: storageMetrics.io_rate,
        data_rate: storageMetrics.data_rate,
        resp_t: storageMetrics.resp_t,
        capacity_total: storageMetrics.capacity_total,
        capacity_used: storageMetrics.capacity_used,
        capacity_free: storageMetrics.capacity_free,
        capacity_used_percent: storageMetrics.capacity_used_percent,
        // snapshot_capacity_used: this.metrics.snapshot_capacity_used,
        // replication_capacity_used: this.metrics.replication_capacity_used
      },
      overview: {
        ...defaultOverview,
        // the device has no read/write split, only totals
        simpleGraphs: [
          { metric: 'io_rate', label: 'IO Rate' },
          { metric: 'data_rate', label: 'Data Rate' },
          { metric: 'resp_t', label: 'Latency' },
        ],
        performanceTable: {
          subsystem: 'volume',
          metrics: ['io_rate', 'data_rate']
        },
        graphs: [
          {
            label: "Node - CPU %",
            partialMetrics: [{
              metric: 'cpu_system',
              type: 'line',
              stacked: false
            }],
            childSubsystem: 'node'
          }, {
            label: "Node - IO",
            partialMetrics: [{
              metric: 'io_rate',
              type: 'area',
              stacked: true
            }],
            childSubsystem: 'node'
          }, {
            label: "Node - Data",
            partialMetrics: [{
              metric: 'data_rate',
              type: 'area',
              stacked: true
            },
            ],
            childSubsystem: 'node'
          }
        ],
      },
      template: {
        label: 'Oracle ZFS Overview',
        graphs: [
          {
            label: 'IO', partialMetrics: [
              { metric: 'io_rate', type: CHART_TYPE.line }
            ]
          },
          {
            label: 'Data', partialMetrics: [
              { metric: 'data_rate', type: CHART_TYPE.line }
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
            label: 'Nodes IO', partialMetrics: [
              { metric: 'io_rate', type: CHART_TYPE.area, stacked: true, aggregate: METRIC_AGGREGATE.items }
            ],
            childSubsystem: 'node'
          }
        ]
      }
    },
    cpu: {
      label: 'CPU',
      totals: {
        cpu: {
          label: 'CPU',
          tabs: {
            sys: storageTabs.totals.cpu.sys,
          },
        },
      },
      single: {
        cpu_system: storageTabs.single.cpu.cpu_system,
      },
    },
    node: {
      label: 'Node',
      metrics: {
        cpu_system: storageMetrics.cpu_system,
        io_rate: storageMetrics.io_rate,
        data_rate: storageMetrics.data_rate,
        read: storageMetrics.read,
        write: storageMetrics.write,
      },
      totals: {
        cpu: {
          label: 'CPU',
          tabs: {
            sys: storageTabs.totals.cpu.sys,
          },
        },
        io: storagePages.totals.io,
        data: storagePages.totals.data,
        resp_t: {
          label: 'Latency',
          tabs: {
            iscsitotal: storageTabs.totals.iscsi_resp_t.total,
            iscsiread: storageTabs.totals.iscsi_resp_t.read,
            iscsiwrite: storageTabs.totals.iscsi_resp_t.write,
            total: storageTabs.totals.fc_resp_t.total,
            read: storageTabs.totals.fc_resp_t.read,
            write: storageTabs.totals.fc_resp_t.write,
          },
        },
        //capacity: {
        //  label: 'Capacity',
        //  tabs: {
        //    used: this.tabs.totals.capacity.used,
        //  },
        //},
      },
      single: {
        io_rate: storageTabs.single.io.io_rate,
        read_io: storageTabs.single.io.read_io,
        write_io: storageTabs.single.io.write_io,
        iscsi_resp_t: storageTabs.totals.iscsi_resp_t.total,
        iscsi_resp_t_r: storageTabs.totals.iscsi_resp_t.read,
        iscsi_resp_t_w: storageTabs.totals.iscsi_resp_t.write,
        fc_resp_t: storageTabs.totals.fc_resp_t.total,
        fc_resp_t_r: storageTabs.totals.fc_resp_t.read,
        fc_resp_t_w: storageTabs.totals.fc_resp_t.write,
      },
    },
    pool: {
      label: 'Pool',
      metrics: {
        read: storageMetrics.read,
        write: storageMetrics.write,
      },
      totals: {
        io: {
          label: 'IO',
          tabs: {
            total: storageTabs.totals.io.aggregated,
          },
        },
        data: {
          label: 'Data',
          tabs: {
            total: storageTabs.totals.data.total,
          },
        },
        capacity: {
          label: 'Capacity',
          tabs: {
            used: storageTabs.totals.capacity.OZFScapacity,
          },
        },
      },
      single: {
        io_rate: storageTabs.single.io.io_rate,
        data_rate: storageTabs.single.data.data_rate,
        capacity: storageTabs.single.capacity.sum_capacity,
      },
    },
    volume: {
      label: 'Volume',
      parent: 'pool',
      totals: {
        io: {
          label: 'IO',
          tabs: {
            total: storageTabs.totals.io.aggregated,
          },
        },
        data: {
          label: 'Data',
          tabs: {
            total: storageTabs.totals.data.total,
          },
        },
      },
      single: {
        io_rate: storageTabs.single.io.io_rate,
        data_rate: storageTabs.single.data.data_rate,
      },
    },
    drive: {
      label: 'Drive',
      totals: {
        io: {
          label: 'IO',
          tabs: {
            aggregated: storageTabs.totals.io.aggregated,
          },
        },
        data: {
          label: 'Data',
          tabs: {
            aggregated: {
              ...storageTabs.totals.data.total,
              label: 'Aggregated',
            },
          },
        },
      },
      single: {
        io_rate: storageTabs.single.io.io_rate,
        data_rate: storageTabs.single.data.data_rate,
      },
    },
    port: {
      label: 'Port (ETH)',
      totals: {
        data: {
          label: 'Data',
          tabs: {
            total: storageTabs.totals.data.total,
          },
        },
      },
      single: {
        data_rate: storageTabs.single.data.data_rate,
      },
    },
    fcport: {
      label: 'Port (FC)',
      totals: {
        io: {
          label: 'IO',
          tabs: {
            total: storageTabs.totals.io.aggregated,
          },
        },
        data: {
          label: 'Data',
          tabs: {
            total: storageTabs.totals.data.total,
          },
        },
      },
      single: {
        io_rate: storageTabs.single.io.io_rate,
        data_rate: storageTabs.single.data.data_rate,
      },
    },
    host: {
      label: 'Host',
      totals: {},
      single: {
        io_rate: storageTabs.single.io.io_rate,
        data_rate: storageTabs.single.data.data_rate,
      },
    },
    fs: {
      label: 'FS',
      totals: {
        data: {
          label: 'Data',
          tabs: {
            total: storageTabs.totals.data.total,
          },
        },
      },
      single: {
        data_rate: storageTabs.single.data.data_rate,
      },
    },
  },
};
