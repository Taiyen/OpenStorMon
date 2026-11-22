import { CHART_TYPE, METRIC_AGGREGATE } from '@const/pageResponse.constants';
import { StoragePages } from '@xormon/service/menu/menu/Stor';
import { ITechnologyHwType } from '../../Classes';
import { IStorageSubsystem } from './common/types';
import { storageDefaultConfiguration, storageConfigurations } from './common/configurations';
import { storageMetrics } from './common/metrics';
import { defaultTotalsTemplate } from './common/shared';
import { storageTabs } from './common/tabs';

export const qnap: ITechnologyHwType<IStorageSubsystem> = {
  label: "QNAP",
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
        agent_version: storageConfigurations.agent_version,
        cluster_uuid: storageConfigurations.cluster_uuid,
        nas_uuid: storageConfigurations.nas_uuid,
        ip_address: storageConfigurations.ip_address,
      },
      metrics: {
        io_rate: storageMetrics.io_rate,
        data_rate: storageMetrics.data_rate,
        resp_t: storageMetrics.resp_t,
        capacity_total: storageMetrics.capacity_total,
        capacity_used: storageMetrics.capacity_used,
        capacity_free: storageMetrics.capacity_free,
        capacity_used_percent: storageMetrics.capacity_used_percent,
      },
      overview: {
        sections: {
          configuration: {
            'System': { keys: ['model', 'version', 'serial', '<vendor>'] },
            'Network': { keys: ['ip_address'] }
          },
          healthStatus: true,
          capacity: true,
          environment: ['pool', 'volume']
        },
        simpleGraphs: [
          { metric: 'io_rate', label: 'IO Rate' },
          { metric: 'data_rate', label: 'Data Rate' },
          { metric: 'resp_t', label: 'Latency' },
        ],
        performanceTable: {
          subsystem: 'volume',
          metrics: ['io_rate', 'data_rate', 'resp_t']
        }
      },
      template: defaultTotalsTemplate
    },
    cpu: {
      label: 'System',
      totals: {
        io: {
          label: 'Totals',
          tabs: {
            sys: {
              label: 'CPU',
              metrics: [
                {
                  ...storageMetrics.cpu_system,
                  type: CHART_TYPE.line,
                  aggregate: METRIC_AGGREGATE.sum,
                  stacked: false,
                  order: 0,
                },
              ],
            },
            mem: storageTabs.totals.memory.sum_memory,
          }
        },
      },
      single: {
        cpu: storageTabs.single.cpu.cpu_system
      }
    },
    pool: {
      label: 'Pool',
      totals: {
        io: {
          label: 'IO',
          tabs: {
            total: storageTabs.totals.io.sum_io_rate,
            agg: storageTabs.totals.io.aggregated,
          }
        },
        data: {
          label: 'Data',
          tabs: {
            total: storageTabs.totals.data.sum_data_rate,
            agg: storageTabs.totals.data.aggregated,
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
            used_percent: storageTabs.totals.capacity.used_percent,
          },
        },
      },
      single: {
        io_rate: storageTabs.single.io.io_rate,
        data_rate: storageTabs.single.data.data_rate,
        resp_t: storageTabs.single.resp_t.resp_t,
        sum_capacity: storageTabs.single.capacity.sum_capacity,
        // capacity_used: this.tabs.single.capacity.capacity_used,
        capacity_used_percent: storageTabs.single.capacity.capacity_used_percent,
        // free: this.tabs.single.capacity.capacity_free,
        // total: this.tabs.single.capacity.capacity_total
      }
    },
    raid_group: {
      label: 'Raid Group',
      totals: {
        io: {
          label: 'IO',
          tabs: {
            total: storageTabs.totals.io.aggregated,
          }
        },
        data: {
          label: 'Data',
          tabs: {
            total: storageTabs.totals.data.total,
          }
        },
      },
      single: {
        io_rate: storageTabs.single.io.io_rate,
        data_rate: storageTabs.single.data.data_rate,
      }
    },
    port: {
      label: 'Port',
      totals: {
        data: {
          label: 'Data',
          tabs: {
            read: storageTabs.totals.data.read,
            write: storageTabs.totals.data.write,
          }
        },
      },
      single: {
        read: storageTabs.single.data.read,
        write: storageTabs.single.data.write,
      }
    },
    drive: {
      label: 'Drive',
      totals: {
        io: {
          label: 'IO',
          tabs: {
            total: storageTabs.totals.io.aggregated,
          }
        },
        data: {
          label: 'Data',
          tabs: {
            total: storageTabs.totals.data.total,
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
        resp_t: storageTabs.single.resp_t.resp_t,
      }
    },
    volume: {
      label: 'Volume',
      parent: 'pool',
      totals: {
        io: {
          label: 'IO',
          tabs: {
            total: storageTabs.totals.io.aggregated,
          }
        },
        data: {
          label: 'Data',
          tabs: {
            total: storageTabs.totals.data.total,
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
            used_percent: storageTabs.totals.capacity.used_percent,
          }
        },
      },
      single: {
        io_rate: storageTabs.single.io.io_rate,
        data_rate: storageTabs.single.data.data_rate,
        resp_t: storageTabs.single.resp_t.resp_t,
        sum_capacity: storageTabs.single.capacity.sum_capacity,
        capacity_used_percent: storageTabs.single.capacity.capacity_used_percent,
      }
    },
  },
};
